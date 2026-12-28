// 象棋麻將爭霸 — Cloudflare Worker + Durable Objects
// Static assets serve public/; this worker handles /api/rooms and /ws (room DO).
//
// 房間治理（修「房間一直生成、很難配對」）：
// - Lobby 總數上限 MAX_ROOMS=5，滿了回 409，前端提示加入現有房間。
// - 同一 owner（前端持久 clientId）重複開房回傳既有等待中房間，不重複生成。
// - 空房（0 人）90 秒、殭屍房（15 分鐘無心跳）、結束房（gameover 2 分鐘）自動清理；
//   Room 每 60 秒心跳回報，房主/全員離開立即回報刪除或更新人數。
// - 列表以 id 為鍵去重；等待逾時（10 分鐘未開局）由 Room 主動關閉回收。
const DECK=['帥','仕','仕','相','相','俥','俥','傌','傌','炮','炮','兵','兵','兵','兵','兵','將','士','士','象','象','車','車','馬','馬','包','包','卒','卒','卒','卒','卒'];
const RED=new Set(['帥','仕','相','俥','傌','炮','兵']);
const GROUPS=[{g:['帥','仕','相'],s:4,n:'帥仕相'},{g:['將','士','象'],s:4,n:'將士象'},{g:['俥','傌','炮'],s:3,n:'俥傌炮'},{g:['車','馬','包'],s:3,n:'車馬包'}];
export function checkWin(hand){ if(!hand||hand.length!==5)return null;
 const c={};hand.forEach(t=>c[t]=(c[t]||0)+1);
 const rem=sub=>{const t={...c};for(const x of sub){if(!t[x])return null;t[x]--}const r=[];for(const k in t)for(let i=0;i<t[k];i++)r.push(k);return r};
 const pair=r=>r&&r.length===2?(r[0]===r[1]?'normal':(r.includes('帥')&&r.includes('將')?'special':null)):null;
 let best=null;const upd=(s,n)=>{if(!best||s>best.score)best={score:s,name:n}};
 if(c['兵']===5)upd(10,'五兵'); if(c['卒']===5)upd(10,'五卒');
 if(rem(['帥','將','兵','兵','兵'])||rem(['帥','將','卒','卒','卒']))upd(6,'帥將三兵卒');
 if((c['兵']===2&&c['卒']===3)||(c['兵']===3&&c['卒']===2))upd(4,'兵卒混搭');
 for(const {g,s,n} of GROUPS){const p=pair(rem(g));if(p==='normal')upd(s,n+'＋對子');if(p==='special')upd(6,n+'＋帥將對')}
 for(const t of ['兵','卒'])if(c[t]===3){const p=pair(rem([t,t,t]));if(p==='normal')upd(3,'三'+t+'＋對子');if(p==='special')upd(6,'三'+t+'＋帥將對')}
 if(!best)return null;
 if(hand.every(t=>RED.has(t))){best.score+=1;best.name+='・全紅'}else if(hand.every(t=>!RED.has(t))){best.score+=1;best.name+='・全黑'}
 return best;}
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const ROOM_NAMES=['紅梅小棧','金盞庭園','翠竹居所','碧海閣樓','松鶴軒','蘭亭閣'];

const MAX_ROOMS=5;
const EMPTY_TTL_MS=90*1000;        // 0 人房間保留 90 秒（等開房者連入）
const STALE_TTL_MS=15*60*1000;     // 15 分鐘無心跳視為殭屍房
const GAMEOVER_TTL_MS=2*60*1000;   // 結束後 2 分鐘回收
const WAITING_TTL_MS=10*60*1000;   // 等待 10 分鐘未開局自動關閉
// 純函式（可單元測試）：回傳清理後房間表（不改原物件）
export function pruneRooms(rooms,now=Date.now()){ const out={};
 for(const [id,r] of Object.entries(rooms||{})){ if(!r||r.id!==id)continue; // 去重/壞資料
  const age=now-(r.updated||0);
  if(r.players===0&&age>EMPTY_TTL_MS)continue;
  if(age>STALE_TTL_MS)continue;
  if(r.phase==='gameover'&&age>GAMEOVER_TTL_MS)continue;
  out[id]=r; }
 return out; }
export function pickRoomName(rooms){ const used=new Set(Object.values(rooms).map(r=>r.name));
 return ROOM_NAMES.find(n=>!used.has(n))||ROOM_NAMES[Object.keys(rooms).length%ROOM_NAMES.length]; }

export class Lobby{
 constructor(state,env){this.state=state;this.env=env}
 async load(){ const rooms=pruneRooms((await this.state.storage.get('rooms'))||{});
  await this.state.storage.put('rooms',rooms); return rooms; }
 async fetch(req){ const url=new URL(req.url);
  let rooms=await this.load();
  if(req.method==='POST'&&url.pathname==='/rooms'){
    const b=await req.json().catch(()=>({}));
    const owner=String(b.owner||'').slice(0,64),host=String(b.name||'').slice(0,8);
    if(owner){ const mine=Object.values(rooms).find(r=>r.owner===owner&&r.phase==='waiting');
      if(mine)return Response.json({id:mine.id,name:mine.name,reused:true,rooms:Object.values(rooms),maxRooms:MAX_ROOMS}); }
    if(Object.keys(rooms).length>=MAX_ROOMS)
      return Response.json({error:'rooms_full',message:`房間已滿（${MAX_ROOMS}/${MAX_ROOMS}），請加入現有房間`,
        rooms:Object.values(rooms),maxRooms:MAX_ROOMS},{status:409});
    let id;do{id='r'+Math.random().toString(36).slice(2,8)}while(rooms[id]);
    rooms[id]={id,name:pickRoomName(rooms),host,owner,players:0,phase:'waiting',
      created:Date.now(),updated:Date.now()};
    await this.state.storage.put('rooms',rooms);
    return Response.json({id,name:rooms[id].name,rooms:Object.values(rooms),maxRooms:MAX_ROOMS}); }
  if(url.pathname==='/report'){ const b=await req.json().catch(()=>({}));
    if(!b.id)return Response.json({ok:false},{status:400});
    if(b.players===0&&b.phase==='waiting'){ delete rooms[b.id]; } // 空房立即回收
    else if(rooms[b.id]){ rooms[b.id]={...rooms[b.id],name:(b.name&&b.name!=='房間')?b.name:rooms[b.id].name,
      host:b.host||rooms[b.id].host,players:b.players,phase:b.phase,updated:Date.now()}; }
    else if(b.players>0&&Object.keys(rooms).length<MAX_ROOMS){
      rooms[b.id]={id:b.id,name:b.name||b.id,host:b.host||'',owner:b.owner||'',
        players:b.players,phase:b.phase,created:Date.now(),updated:Date.now()}; }
    rooms=pruneRooms(rooms);
    await this.state.storage.put('rooms',rooms); return Response.json({ok:true}); }
  if(url.pathname==='/close'){ const b=await req.json().catch(()=>({}));
    if(b.id)delete rooms[b.id];
    await this.state.storage.put('rooms',rooms); return Response.json({ok:true}); }
  const list=Object.values(rooms).sort((a,b)=>
    (a.phase==='waiting'?0:1)-(b.phase==='waiting'?0:1)||b.updated-a.updated);
  return Response.json({rooms:list,maxRooms:MAX_ROOMS,count:list.length}); }
}

export class Room{
 constructor(state,env){this.state=state;this.env=env;this.sockets=new Map();
  this.players=[];this.phase='waiting';this.round=1;this.maxRounds=10;this.deck=[];this.pool=[];
  this.turn=0;this.taken=false;this.tookDraw=false;this.lastBy=null;this.nextFirst=0;this.timer=null;this.timeLeft=null;this.claimLeft=null;this.claimPass=new Set();this.id=null;this.name='房間';
  this.createdAt=Date.now();this.owner='';}
 hostName(){ const h=this.players.find(p=>p.connected)||this.players[0];return h?h.name:'' }
 report(){ if(!this.id)return;
  const stub=this.env.LOBBY.get(this.env.LOBBY.idFromName('lobby'));
  stub.fetch('https://lobby/report',{method:'POST',body:JSON.stringify({id:this.id,name:this.name,
    host:this.hostName(),owner:this.owner||undefined,
    players:this.players.filter(p=>p.connected).length,phase:this.phase})}).catch(()=>{}); }
 closeInLobby(){ if(!this.id)return;
  const stub=this.env.LOBBY.get(this.env.LOBBY.idFromName('lobby'));
  stub.fetch('https://lobby/close',{method:'POST',body:JSON.stringify({id:this.id})}).catch(()=>{}); }
 async armAlarm(){ try{await this.state.storage.setAlarm(Date.now()+60*1000)}catch(e){} }
 async alarm(){ // 每分鐘：心跳 + 等待逾時/全員離線回收
  const connected=this.players.filter(p=>p.connected).length;
  if(this.phase==='waiting'&&Date.now()-this.createdAt>WAITING_TTL_MS){
    for(const ws of this.sockets.values()){try{ws.send(JSON.stringify({type:'error',text:'⏰ 房間等待逾時，已自動關閉，請回大廳重新加入'}));ws.close()}catch(e){}}
    this.resetRoom();this.closeInLobby();return; }
  if(connected===0&&(this.phase!=='waiting')){
    if(!this.emptySince)this.emptySince=Date.now();
    if(Date.now()-this.emptySince>2*60*1000){this.resetRoom();this.closeInLobby();return}
  } else this.emptySince=null;
  if(connected>0)this.report();
  if(this.sockets.size||this.phase!=='waiting')await this.armAlarm(); }
 resetRoom(){ clearTimeout(this.timer);this.sockets.clear();this.players=[];this.phase='waiting';
  this.round=1;this.deck=[];this.pool=[];this.turn=0;this.taken=false;this.lastBy=null;
  this.timeLeft=null;this.claimLeft=null;this.createdAt=Date.now();this.emptySince=null; }
 stateFor(pid){ return {round:this.round,maxRounds:this.maxRounds,phase:this.phase,deck:this.deck,pool:this.pool,
   turn:this.turn,taken:this.taken,lastBy:this.lastBy,timeLeft:this.timeLeft,claimLeft:this.claimLeft,
   roomName:this.name,host:this.hostName(),
   players:this.players.map(p=>({id:p.id,name:p.name,score:p.score,hu:p.hu,zimo:p.zimo,fang:p.fang,ready:p.ready,
     connected:p.connected,hand:p.id===pid?p.hand:[],handCount:p.hand.length}))}; }
 broadcast(extra){ for(const [pid,ws] of this.sockets){ try{ws.send(JSON.stringify(extra?{...extra,state:this.stateFor(pid)}:{type:'state',state:this.stateFor(pid)}))}catch(e){} } }
 broadcastTick(){ const m=JSON.stringify({type:'tick',claimLeft:this.claimLeft,timeLeft:this.timeLeft});
  for(const ws of this.sockets.values()){try{ws.send(m)}catch(e){}} }
 msg(pid,text){const ws=this.sockets.get(pid);if(ws)try{ws.send(JSON.stringify({type:'msg',text}))}catch(e){}}
 async fetch(req){ const url=new URL(req.url);this.id=url.searchParams.get('room')||'room';
  if(req.headers.get('Upgrade')!=='websocket')return new Response('expected websocket',{status:426});
  const name=(url.searchParams.get('name')||'玩家').slice(0,8);
  const token=url.searchParams.get('token')||'';
  const rname=url.searchParams.get('rname');if(rname)this.name=rname.slice(0,20);
  const pair=new WebSocketPair();const [client,server]=Object.values(pair);server.accept();
  const reject=text=>{try{server.send(JSON.stringify({type:'error',text}));server.close()}catch(e){}
    return new Response(null,{status:101,webSocket:client})};
  // 重連優先：token 相符座位，其次同暱稱離線座位
  let p=(token&&this.players.find(x=>x.id===token))||this.players.find(x=>!x.connected&&x.name===name);
  if(!p){
    if(this.phase==='playing'||this.phase==='over')return reject('🚫 遊戲已開始，請加入等待中的房間');
    if(this.phase==='gameover')return reject('🏁 本房已結束，請回大廳加入其他房間');
    if(this.players.length>=4)return reject('🚫 房間已滿（4/4），請加入其他房間');
    p={id:crypto.randomUUID(),name,score:0,hu:0,zimo:0,fang:0,hand:[],ready:false,connected:true};
    this.players.push(p);
    if(this.players.length===1)this.createdAt=Date.now(); }
  const old=this.sockets.get(p.id);
  if(old&&old!==server){try{old.close()}catch(e){}} // 同座位舊連線（雙分頁）踢除
  p.connected=true;p.name=name;this.sockets.set(p.id,server);this.emptySince=null;
  server.send(JSON.stringify({type:'welcome',playerId:p.id,token:p.id,roomName:this.name}));
  this.broadcast();this.report();this.armAlarm();
  server.addEventListener('message',ev=>{try{this.onMsg(p,JSON.parse(ev.data))}catch(e){}});
  const onLeave=()=>this.handleLeave(p,server);
  server.addEventListener('close',onLeave);
  server.addEventListener('error',onLeave);
  return new Response(null,{status:101,webSocket:client}); }
 handleLeave(p,server){ if(this.sockets.get(p.id)!==server)return; // 已被新連線接管
  this.sockets.delete(p.id);p.connected=false;
  if(this.phase==='waiting'){ // 等待中離開即釋放座位；全空立即回收房間
    this.players=this.players.filter(x=>x!==p);
    if(!this.players.length){this.resetRoom();this.closeInLobby();return} }
  this.broadcast();this.report();
  if(this.phase==='playing'&&this.players[this.turn]===p)this.armTimer(3); }
 onMsg(p,m){
  if(m.type==='leave'){ const ws=this.sockets.get(p.id);this.handleLeave(p,ws);try{ws&&ws.close()}catch(e){}return; }
  if(m.type==='ready'&&this.phase==='waiting'){p.ready=true;
    const conn=this.players.filter(x=>x.connected);
    if(conn.length>=2&&conn.every(x=>x.ready)){this.round=1;this.players.forEach(x=>{x.score=0;x.hu=0;x.zimo=0;x.fang=0});this.deal(0)}
    else{this.broadcast();this.report()}return;}
  if(m.type==='next'&&this.phase==='over'){p.ready=true;
    if(this.players.filter(x=>x.connected).every(x=>x.ready)){this.round++;this.deal(this.nextFirst)}else this.broadcast();return;}
  if(m.type!=='action'||this.phase!=='playing')return;
  const cur=this.players[this.turn];
  if(m.action==='win'){ const r=this.taken&&cur===p?checkWin(p.hand):
      (!this.taken&&this.pool.length&&this.lastBy!==p.id?checkWin([...p.hand,this.pool[this.pool.length-1]]):null);
    if(r){ if(!(cur===p&&this.taken))p.hand.push(this.pool.pop()); this.settle(p,cur===p&&this.tookDraw); } return; }
  if(m.action==='pass'&&this.claimLeft!=null){ this.claimPass.add(p.id);
    const canRon=this.players.filter(x=>x.id!==this.lastBy&&checkWin([...x.hand,this.pool[this.pool.length-1]]));
    if(canRon.every(x=>this.claimPass.has(x.id)))this.endClaim(); else this.broadcast(); return; }
  if(this.claimLeft!=null)return; // 5s win-decision window: no draw/eat yet
  if(cur!==p)return;
  if(m.action==='draw'&&!this.taken){ if(!this.deck.length)return this.liuju();
    p.hand.push(this.deck.pop());this.taken=true;this.tookDraw=true;this.armTimer(15);this.broadcast(); }
  else if(m.action==='eat'&&!this.taken&&this.pool.length){ p.hand.push(this.pool.pop());this.taken=true;this.tookDraw=false;this.armTimer(15);this.broadcast(); }
  else if(m.action==='discard'&&this.taken&&p.hand.length>4){ const i=m.index|0;if(i<0||i>=p.hand.length)return;
    const[t]=p.hand.splice(i,1);this.pool.push(t);this.lastBy=p.id;
    if(!this.deck.length)return this.liuju(); this.turn=(this.turn+1)%this.players.length;this.taken=false;
    const canRon=this.players.some(x=>x.id!==p.id&&checkWin([...x.hand,t]));
    if(canRon)this.armClaim(5); else this.armTimer(15);
    this.broadcast(); } }
 armClaim(sec){ clearTimeout(this.timer);this.claimLeft=sec;this.claimPass=new Set();this.timeLeft=null;
  const tick=()=>{this.claimLeft=Math.round((this.claimLeft-0.2)*10)/10;
    if(this.claimLeft>0){this.broadcastTick();this.timer=setTimeout(tick,200)} else this.endClaim()};
  this.timer=setTimeout(tick,200); }
 endClaim(){ if(this.phase!=='playing')return; this.claimLeft=null;this.claimPass=new Set();
  this.armTimer(15);this.broadcast(); }
 armTimer(sec){ clearTimeout(this.timer);this.timeLeft=sec;
  const tick=()=>{this.timeLeft--;if(this.timeLeft>0){this.broadcastTick();this.timer=setTimeout(tick,1000)}
    else this.timeoutTurn()}; this.timer=setTimeout(tick,1000); }
 timeoutTurn(){ if(this.phase!=='playing')return;const p=this.players[this.turn];if(!p)return;
  if(!this.taken){ if(!this.deck.length)return this.liuju(); p.hand.push(this.deck.pop());this.taken=true;this.tookDraw=true; }
  if(checkWin(p.hand))return this.settle(p,this.tookDraw);
  const i=Math.floor(Math.random()*p.hand.length);const[t]=p.hand.splice(i,1);
  this.pool.push(t);this.lastBy=p.id;if(!this.deck.length)return this.liuju();
  this.turn=(this.turn+1)%this.players.length;this.taken=false;
  if(this.players.some(x=>x.id!==p.id&&checkWin([...x.hand,t])))this.armClaim(5);else this.armTimer(15);
  this.broadcast(); }
 deal(first){ this.deck=shuffle([...DECK]);this.pool=[];this.turn=first;this.taken=false;this.lastBy=null;this.phase='playing';
  this.players.forEach(p=>{p.hand=this.deck.splice(0,4);p.ready=false});this.armTimer(15);this.broadcast();this.report(); }
 settle(w,isZimo){ clearTimeout(this.timer);this.timeLeft=null;this.claimLeft=null;const r=checkWin(w.hand);if(!r)return;
  this.phase='over';const pts=isZimo?r.score*2:r.score;w.score+=pts;w.hu++;if(isZimo)w.zimo++;
  let desc=`${r.name}・${r.score} 分${isZimo?'・自摸 ×2':''}，+${pts} 分`;
  if(!isZimo&&this.lastBy&&this.lastBy!==w.id){const f=this.players.find(x=>x.id===this.lastBy);if(f){f.score-=r.score;f.fang++;desc+=`，${f.name} 放槍 -${r.score}`}}
  this.nextFirst=Math.max(0,this.players.findIndex(x=>x.id===(isZimo?w.id:this.lastBy)));
  this.players.forEach(p=>p.ready=false);
  if(this.round>=this.maxRounds){this.phase='gameover';
    this.broadcast({type:'game_over',rankings:[...this.players].sort((a,b)=>b.score-a.score).map(p=>({name:p.name,score:p.score}))});}
  else this.broadcast({type:'round_over',title:`🀄 ${w.name}${isZimo?' 自摸！':' 胡牌！'}`,desc,hand:w.hand,winnerId:w.id});
  this.report(); }
 liuju(){ clearTimeout(this.timer);this.timeLeft=null;this.claimLeft=null;this.phase='over';this.nextFirst=this.turn;
  this.players.forEach(p=>p.ready=false);
  if(this.round>=this.maxRounds){this.phase='gameover';
    this.broadcast({type:'game_over',rankings:[...this.players].sort((a,b)=>b.score-a.score).map(p=>({name:p.name,score:p.score}))});}
  else this.broadcast({type:'round_over',title:'🤝 流局',desc:'牌庫摸完，無人胡牌',hand:[],winnerId:null});
  this.report(); }
}

// 音檔代理：incompetech 直連帶 Content-Disposition: attachment，<audio> 無法播放；
// 由 Worker 以 audio/mpeg inline 串流同一授權來源（CC BY 4.0 / CC0，見 CREDITS.md）。
const AUDIO_UPSTREAM={
 '/audio/eastminster.mp3':'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Eastminster.mp3',
 '/audio/guzheng-city.mp3':'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Guzheng%20City.mp3',
 '/audio/wood.mp3':'https://cdn.freesound.org/previews/882/882369_19205925-lq.mp3'};
export async function proxyAudio(req,upstream){
 const headers={};const range=req.headers.get('Range');if(range)headers.Range=range;
 let r;try{r=await fetch(upstream,{headers})}catch(e){return new Response('audio upstream unreachable',{status:502})}
 if(!r.ok&&r.status!==206)return new Response('audio upstream error',{status:502});
 const h=new Headers({'Content-Type':'audio/mpeg','Content-Disposition':'inline',
   'Cache-Control':'public, max-age=86400','Accept-Ranges':'bytes'});
 for(const k of ['Content-Length','Content-Range'])if(r.headers.get(k))h.set(k,r.headers.get(k));
 return new Response(r.body,{status:r.status,headers:h}); }

export default{
 async fetch(req,env){ const url=new URL(req.url);
  if(AUDIO_UPSTREAM[url.pathname])return proxyAudio(req,AUDIO_UPSTREAM[url.pathname]);
  if(url.pathname==='/api/rooms'){ const stub=env.LOBBY.get(env.LOBBY.idFromName('lobby'));
    if(req.method==='POST'){ const body=await req.text();
      return stub.fetch(new Request('https://lobby/rooms',{method:'POST',
        headers:{'Content-Type':'application/json'},body})); }
    return stub.fetch(new Request('https://lobby/rooms')); }
  if(url.pathname==='/ws'){ const room=url.searchParams.get('room')||'room1';
    const stub=env.ROOM.get(env.ROOM.idFromName(room)); return stub.fetch(req); }
  return env.ASSETS.fetch(req); }
};
