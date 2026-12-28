import { Lobby, pruneRooms, proxyAudio } from '../worker/index.js';
const MAX_ROOMS = 5; // 與 worker 內上限一致（Worker 入口不可 export 常數）
import assert from 'node:assert';

// mock DO storage
function mockLobby() {
  const store = new Map();
  const state = { storage: {
    get: async k => store.get(k),
    put: async (k, v) => store.set(k, v),
  } };
  return { lobby: new Lobby(state, {}), store };
}
const post = (lobby, path, body) => lobby.fetch(new Request('https://lobby' + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
}));
const list = async lobby => (await (await lobby.fetch(new Request('https://lobby/rooms'))).json());

// 1) 上限 5：第 6 房被擋（409 rooms_full）
{
  const { lobby } = mockLobby();
  const ids = new Set();
  for (let i = 0; i < MAX_ROOMS; i++) {
    const r = await post(lobby, '/rooms', { owner: 'owner' + i, name: '玩家' + i });
    assert.equal(r.status, 200);
    ids.add((await r.json()).id);
  }
  assert.equal(ids.size, MAX_ROOMS);
  const sixth = await post(lobby, '/rooms', { owner: 'ownerX', name: '第六人' });
  assert.equal(sixth.status, 409);
  const body = await sixth.json();
  assert.equal(body.error, 'rooms_full');
  assert.equal(body.rooms.length, MAX_ROOMS);
  assert.equal((await list(lobby)).count, MAX_ROOMS);
  console.log('lobby cap-5 ok');
}
// 2) 同一 owner 重複開房 → 回傳既有房，不新增
{
  const { lobby } = mockLobby();
  const a = await (await post(lobby, '/rooms', { owner: 'me', name: '我' })).json();
  const b = await (await post(lobby, '/rooms', { owner: 'me', name: '我' })).json();
  assert.equal(b.id, a.id);
  assert.equal(b.reused, true);
  assert.equal((await list(lobby)).count, 1);
  console.log('lobby owner-reuse ok');
}
// 3) 空房回報立即回收；有人房保留；close 刪除
{
  const { lobby } = mockLobby();
  const a = await (await post(lobby, '/rooms', { owner: 'o1', name: '甲' })).json();
  await post(lobby, '/report', { id: a.id, name: a.name, host: '甲', players: 2, phase: 'waiting' });
  let d = await list(lobby);
  assert.equal(d.rooms[0].players, 2);
  assert.equal(d.rooms[0].name, a.name);
  await post(lobby, '/report', { id: a.id, players: 0, phase: 'waiting' });
  assert.equal((await list(lobby)).count, 0);
  const b = await (await post(lobby, '/rooms', { owner: 'o2', name: '乙' })).json();
  await post(lobby, '/close', { id: b.id });
  assert.equal((await list(lobby)).count, 0);
  console.log('lobby empty-cleanup ok');
}
// 4) pruneRooms：空房逾時、殭屍房、gameover 逾時、壞資料去重
{
  const now = Date.now();
  const rooms = {
    fresh: { id: 'fresh', players: 1, phase: 'waiting', updated: now },
    emptyOld: { id: 'emptyOld', players: 0, phase: 'waiting', updated: now - 2 * 60 * 1000 },
    emptyFresh: { id: 'emptyFresh', players: 0, phase: 'waiting', updated: now - 10 * 1000 },
    zombie: { id: 'zombie', players: 2, phase: 'playing', updated: now - 20 * 60 * 1000 },
    overOld: { id: 'overOld', players: 2, phase: 'gameover', updated: now - 3 * 60 * 1000 },
    bad: { id: 'other', players: 1, phase: 'waiting', updated: now },
  };
  const out = pruneRooms(rooms, now);
  assert.deepEqual(Object.keys(out).sort(), ['emptyFresh', 'fresh']);
  console.log('pruneRooms ok');
}
console.log('lobby ok');

// 5) 音檔代理：改 audio/mpeg inline、Range 轉發、上游失敗回 502
{
  const origFetch = globalThis.fetch;
  let seenRange = null;
  globalThis.fetch = async (url, opts) => { seenRange = opts.headers.Range;
    return new Response(new Uint8Array([1,2,3]), { status: 206,
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Range': 'bytes 0-2/100', 'Content-Length': '3' } }); };
  const r = await proxyAudio(new Request('https://x/audio/guzheng-city.mp3', { headers: { Range: 'bytes=0-2' } }), 'https://upstream/x.mp3');
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('Content-Type'), 'audio/mpeg');
  assert.equal(r.headers.get('Content-Disposition'), 'inline');
  assert.equal(seenRange, 'bytes=0-2');
  globalThis.fetch = async () => { throw new Error('down'); };
  const r2 = await proxyAudio(new Request('https://x/audio/wood.mp3'), 'https://upstream/y.mp3');
  assert.equal(r2.status, 502);
  globalThis.fetch = origFetch;
  console.log('audio proxy ok');
}
