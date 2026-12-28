// 象棋麻將爭霸 — Cloudflare Worker + Durable Objects
// Static assets serve public/; this worker handles /api/rooms and /ws (room DO).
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

export class Lobby{
 constructor(state,env){this.state=state;this.env=env}
 async fetch(req){ const url=new URL(req.url);
  let rooms=(await this.state.storage.get('rooms'))||{};
  if(req.method==='POST'){ const id='r'+Math.random().toString(36).slice(2,8);
    rooms[id]={id,name:ROOM_NAMES[Object.keys(rooms).length%ROOM_NAMES.length]+' '+id.slice(1,4),players:0,phase:'waiting',updated:Date.now()};
    await this.state.storage.put('rooms',rooms); return Response.json({id}); }
  if(url.pathname==='/report'){ const b=await req.json();
    if(rooms[b.id]){rooms[b.id]={...rooms[b.id],players:b.players,phase:b.phase,updated:Date.now()}}
    else rooms[b.id]={id:b.id,name:b.name||b.id,players:b.players,phase:b.phase,updated:Date.now()};
    // prune empty stale rooms
    for(const k in rooms) if(rooms[k].players===0&&Date.now()-rooms[k].updated>10*60*1000) delete rooms[k];
    await this.state.storage.put('rooms',rooms); return Response.json({ok:true}); }
  return Response.json({rooms:Object.values(rooms).sort((a,b)=>b.updated-a.updated)}); }
}

export class Room{
 constructor(state,env){this.state=state;this.env=env;this.sockets=new Map();
  this.players=[];this.phase='waiting';this.round=1;this.maxRounds=10;this.deck=[];this.pool=[];
  this.turn=0;this.taken=false;this.tookDraw=false;this.lastBy=null;this.nextFirst=0;this.timer=null;this.timeLeft=null;this.claimLeft=null;this.claimPass=new Set();this.id=null;this.name='房間';}
 report(){ const stub=this.env.LOBBY.get(this.env.LOBBY.idFromName('lobby'));
  stub.fetch('https://lobby/report',{method:'POST',body:JSON.stringify({id:this.id,name:this.name,players:this.players.filter(p=>p.connected).length,phase:this.phase})}).catch(()=>{}); }
 stateFor(pid){ return {round:this.round,maxRounds:this.maxRounds,phase:this.phase,deck:this.deck,pool:this.pool,
   turn:this.turn,taken:this.taken,lastBy:this.lastBy,timeLeft:this.timeLeft,claimLeft:this.claimLeft,
   players:this.players.map(p=>({id:p.id,name:p.name,score:p.score,hu:p.hu,zimo:p.zimo,fang:p.fang,ready:p.ready,
     hand:p.id===pid?p.hand:[],handCount:p.hand.length}))}; }
 broadcast(extra){ for(const [pid,ws] of this.sockets){ try{ws.send(JSON.stringify(extra?{...extra,state:this.stateFor(pid)}:{type:'state',state:this.stateFor(pid)}))}catch(e){} } }
 msg(pid,text){const ws=this.sockets.get(pid);if(ws)try{ws.send(JSON.stringify({type:'msg',text}))}catch(e){}}
 async fetch(req){ const url=new URL(req.url);this.id=url.searchParams.get('room')||'room';
  if(req.headers.get('Upgrade')!=='websocket')return new Response('expected websocket',{status:426});
  const name=(url.searchParams.get('name')||'玩家').slice(0,8);
  const pair=new WebSocketPair();const [client,server]=Object.values(pair);server.accept();
  let p=this.players.find(x=>!x.connected&&x.name===name);
  if(!p){ if(this.players.length>=4||this.phase!=='waiting'){server.send(JSON.stringify({type:'msg',text:'房間已滿或遊戲已開始'}));server.close();return new Response(null,{status:101,webSocket:client})}
    p={id:crypto.randomUUID(),name,score:0,hu:0,zimo:0,fang:0,hand:[],ready:false,connected:true};this.players.push(p); }
  p.connected=true;this.sockets.set(p.id,server);
  server.send(JSON.stringify({type:'welcome',playerId:p.id,token:p.id}));
  this.broadcast();this.report();
  server.addEventListener('message',ev=>{try{this.onMsg(p,JSON.parse(ev.data))}catch(e){}});
  server.addEventListener('close',()=>{p.connected=false;this.sockets.delete(p.id);this.broadcast();this.report();
    if(this.phase==='playing'&&this.players[this.turn]===p)this.armTimer(3);});
  return new Response(null,{status:101,webSocket:client}); }
 onMsg(p,m){
  if(m.type==='ready'&&this.phase==='waiting'){p.ready=true;
    if(this.players.length>=2&&this.players.every(x=>x.ready)){this.round=1;this.players.forEach(x=>{x.score=0;x.hu=0;x.zimo=0;x.fang=0});this.deal(0)}
    else this.broadcast();return;}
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
    if(this.claimLeft>0){this.broadcast();this.timer=setTimeout(tick,200)} else this.endClaim()};
  this.timer=setTimeout(tick,200); }
 endClaim(){ if(this.phase!=='playing')return; this.claimLeft=null;this.claimPass=new Set();
  this.armTimer(15);this.broadcast(); }
 armTimer(sec){ clearTimeout(this.timer);this.timeLeft=sec;
  const tick=()=>{this.timeLeft--;if(this.timeLeft>0){this.broadcast();this.timer=setTimeout(tick,1000)}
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

export default{
 async fetch(req,env){ const url=new URL(req.url);
  if(url.pathname==='/api/rooms'){ const stub=env.LOBBY.get(env.LOBBY.idFromName('lobby'));
    return stub.fetch(new Request('https://lobby/rooms',{method:req.method})); }
  if(url.pathname==='/ws'){ const room=url.searchParams.get('room')||'room1';
    const stub=env.ROOM.get(env.ROOM.idFromName(room)); return stub.fetch(req); }
  return env.ASSETS.fetch(req); }
};
