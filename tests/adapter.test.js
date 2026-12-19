import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSnapshot, createTransport, normalizeInput, resolveIuiuConfig } from '../src/adapter.js';

const config = { endpoint: 'https://11i.xyz', projectId: 'proj_test', publishableKey: 'pk_test_1234' };
const state = (tick, guestX = 20) => ({ version: 6, botTarget:0, assisted:false, mode: 'online', phase: 'active', tick, players: { 'p-host': { x: 10, y: 10 }, 'p-guest': { x: guestX, y: 10 } }, enemies: [], drops: [], torches: [], events: [], boss: null });

function fixtures(myPlayerId, hostPlayerId = 'p-host', now) {
  const listeners = new Map();
  const actions = [];
  const reads = [];
  const player = { id: myPlayerId };
  let slot = { version: 0, data: null };
  function listen(channel, cb) {
    if (!listeners.has(channel)) listeners.set(channel, new Set());
    const set = listeners.get(channel);
    set.add(cb);
    return () => set.delete(cb);
  }
  function deliver(channel, ...args) {
    for (const cb of listeners.get(channel) ?? []) cb(...args);
  }
  const room = {
    roomCode: 'FOG1', myPlayerId, hostPlayerId, connected: true, state: { fogLantern: { protocol: 6 } },
    players: [{ playerId: 'p-host', displayName: 'Host', state: {} }, { playerId: 'p-guest', displayName: 'Guest', state: {} }],
    get isHost() { return this.myPlayerId === this.hostPlayerId; },
    on: listen,
    onPlayersChange(cb) { const unsub = listen('players', cb); cb(room.players); return unsub; },
    onHostChange(cb) { const unsub = listen('host', cb); cb(room.hostPlayerId, room.isHost); return unsub; },
    onStatusChange(cb) { return listen('status', cb); },
    setMyState(value) { actions.push(['input', value]); },
    setRoomState(value) { actions.push(['state', value]); },
    emit(name, payload, to) { actions.push([name, payload, to]); },
    leave() { actions.push(['leave']); },
  };
  const client = {
    auth: { ensureSession: async () => ({ player }), getCachedPlayer: () => player },
    rooms: {
      create: async (options) => { actions.push(['create', options]); return room; },
      join: async (code) => { actions.push(['join', code]); return room; },
    },
    storage: {
      get: async (key) => { reads.push(key); return slot; },
      set: async (key, value, { expectedVersion }) => {
        actions.push(['save', key, expectedVersion]);
        if (slot.version !== expectedVersion) throw new Error('iuiu API 409: version conflict');
        slot = { data: value, version: slot.version + 1 };
        return slot;
      },
    },
    leaderboards: {
      startRun: async () => ({ token: 'short-lived-test-run', expiresAt: 9_000_000_000_000 }),
      submit: async (board, score, options) => { actions.push(['score', board, score, options]); return { accepted: true }; },
    },
    push: { isSupported: () => true, subscribe: async (o) => { actions.push(['push', o]); return { subscribed: true }; } },
  };
  const events = [];
  const states = [];
  const statuses = [];
  const adapter = createTransport({
    config, clientFactory: () => client, now,
    onEvent: (e) => events.push(e), onState: (s) => states.push(s), onStatus: (s) => statuses.push(s),
    overlayFactory: (_client, options) => {
      actions.push(['overlay', options]); return { setRoom: (r) => actions.push(['overlayRoom', r?.roomCode]), destroy: () => actions.push(['overlayDestroy']) };
    },
  });
  return { room, client, deliver, events, states, statuses, actions, adapter, reads, mutateSlot: (newSlot) => { slot = newSlot; } };
}

test('anonymous offline mode never invokes the SDK; official public key only', async () => {
  assert.equal(resolveIuiuConfig(null, {}), null);
  assert.equal(resolveIuiuConfig({ IUIU_CONFIG: { ...config, endpoint: 'https://invalid.test' } }, {}), null);
  assert.equal(resolveIuiuConfig({ IUIU_CONFIG: { ...config, publishableKey: 'iuiu_pat_test_secret' } }, {}), null);
  assert.deepEqual(resolveIuiuConfig({ IUIU_CONFIG: config, iuiu: { getSession() {} } }, {}), { ...config, hosted: true });
  assert.deepEqual(resolveIuiuConfig(null, { VITE_IUIU_PROJECT_ID: config.projectId, VITE_IUIU_KEY: config.publishableKey }), { ...config, hosted: false });
  const offline = createTransport({ config: null, clientFactory: () => { throw new Error('must not execute'); } });
  assert.equal(offline.isOnlineAvailable(), false);
  await assert.rejects(offline.createRoom(), /未配置/);
  await assert.rejects(offline.startRun(), /离线训练/);
});

test('input caps and rejects synthesized types; world caps retain only four players', () => {
  assert.deepEqual(normalizeInput({ seq: 2, mx: 20, my: -4, ax: NaN, ay: 0.5, attack: 1, dash: true, equip: '<x>' }),
    { seq: 2, mx: 1, my: -1, ax: 0, ay: 0.5, attack: false, dash: true, interact: false, jump: false, technique: false, skill: false, equip: null });
  assert.equal(normalizeInput({ seq: '2' }), null);
  assert.equal(checkSnapshot(state(1)), true);
  assert.equal(checkSnapshot({ ...state(1), players: JSON.parse('{"__proto__":{"x":0,"y":0}}') }), false);
  assert.equal(checkSnapshot({ ...state(1), players: Object.fromEntries(Array.from({length:5}, (_, i) => ['x'+i,{x:0,y:0}])) }), false);
  assert.equal(checkSnapshot({ ...state(1), data: 'x'.repeat(41000) }), false);
});

test('create private four-seat room and sync roster only with valid sequenced peer inputs', async () => {
  const f = fixtures('p-host');
  assert.deepEqual(await f.adapter.createRoom({ name: 'Host' }), { roomCode: 'FOG1', playerId: 'p-host', isHost: true, botTarget:0 });
  assert.equal(f.actions[0][1].maxPlayers, 4);
  assert.equal(f.actions[0][1].isPublic, false);
  assert.deepEqual(f.events[0].players.map(p => p.id), ['p-host','p-guest']);
  const move = { seq: 5, mx: 0.75, interact: true };
  f.deliver('fog-lantern/action/v6', move, 'p-outsider');
  f.deliver('fog-lantern/action/v6', move, 'p-guest');
  f.room.players[1].state.input = move;
  f.deliver('players', f.room.players);
  f.deliver('players', f.room.players);
  const inputs = f.events.filter(x => x.type === 'input');
  assert.equal(inputs.length, 1);
  assert.equal(inputs[0].input.interact, true);
  assert.equal(inputs[0].playerId, 'p-guest');
  f.adapter.leave();
  f.deliver('players', []);
  assert.equal(f.events.length, 2);
  assert.equal(f.statuses.at(-1).state, 'disconnected');
  assert.equal(f.actions.at(-1)[0], 'leave');
});

test('guest trusts only actual host sender, discards stale state and interpolates positions', async () => {
  const f = fixtures('p-guest');
  await f.adapter.joinRoom({ code: ' fog1 ' });
  assert.deepEqual(f.actions[0], ['join','FOG1']);
  assert.equal(f.adapter.sendSnapshot(state(1)), false);
  const first = { seq: 1, hostId: 'p-host', snapshot: state(1) };
  f.deliver('fog-lantern/snapshot/v6', first, 'p-guest');
  assert.equal(f.states.length, 0);
  f.deliver('fog-lantern/snapshot/v6', first, 'p-host');
  f.deliver('fog-lantern/snapshot/v6', first, 'p-host');
  f.deliver('fog-lantern/snapshot/v6', { ...first, seq: 2, snapshot: state(2, 95) }, 'p-host');
  assert.equal(f.states.length, 2);
  assert.equal(f.states.at(-1).players['p-guest'].x, 95);
  const x = f.adapter.sampleSnapshot(1/60).players['p-guest'].x;
  assert(x > 20 && x < 95);
  f.room.hostPlayerId = 'p-guest';
  f.deliver('host', 'p-guest', true);
  assert.equal(f.events.at(-1).isHost, true);
  f.deliver('fog-lantern/snapshot/v6', { ...first, seq: 3 }, 'p-host');
  assert.equal(f.states.length, 2);
  assert.equal(f.adapter.sendSnapshot(state(3)), true);
  assert.equal(f.actions.at(-1)[1].hostId, 'p-guest');
  f.adapter.leave();
});

test('guest uses SDK player states, and sends one immediate action on the rising edge', async () => {
  const f=fixtures('p-guest');
  await f.adapter.joinRoom({code:'FOG1'});
  f.adapter.sendInput({seq:1, mx:1, interact:true});
  f.adapter.sendInput({seq:2, mx:1, interact:true});
  f.adapter.sendInput({seq:2, mx:1, interact:true});
  assert.equal(f.actions.filter(x=>x[0]==='input').length,2);
  const edges=f.actions.filter(x=>x[0]==='fog-lantern/action/v6');
  assert.equal(edges.length,1);
  assert.equal(edges[0][2],'p-host');
  f.adapter.leave();
});

test('cloud profile is CAS-versioned, and an external update is not overwritten', async () => {
  const f=fixtures('p-host');
  const initial = { clears:1, bestMs:9000, unlocked:['ash'], equipped:['ash'] };
  assert.equal(await f.adapter.loadProfile(), null);
  assert.deepEqual(await f.adapter.saveProfile(initial),initial);
  await f.adapter.saveProfile({...initial,clears:2});
  assert.deepEqual(f.actions.filter(x=>x[0]==='save').map(x=>x[2]),[0,1]);
  f.mutateSlot({version:4,data:{...initial,clears:4}});
  await assert.rejects(f.adapter.saveProfile({...initial,clears:7}),/未覆盖/);
  assert.equal((await f.adapter.loadProfile()).clears,4);
});

test('rank board uses one short-lived token per run and explicit opt-in push', async () => {
  const f=fixtures('p-host');
  await f.adapter.createRoom();
  await assert.rejects(f.adapter.submitScore({score:350,clearMs:20000}),/令牌/);
  assert.equal(f.actions.some(x=>x[0]==='push'),false);
  await f.adapter.startRun();
  await f.adapter.submitScore({score:350,clearMs:20000});
  await assert.rejects(f.adapter.submitScore({score:350,clearMs:20000}),/令牌/);
  assert.deepEqual(f.actions.find(x=>x[0]==='score'), ['score','expedition-v5',350,{runToken:'short-lived-test-run',metadata:{clearMs:20000}}]);
  const overlay = await f.adapter.mountOverlay();
  assert.strictEqual(await f.adapter.mountOverlay(), overlay);
  assert.deepEqual(f.actions.find(x=>x[0]==='overlay')[1].tabs,['profile','friends','leaderboard']);
  assert.equal((await f.adapter.enablePush()).subscribed,true);
  f.adapter.destroy();
  assert.equal(f.actions.at(-1)[0],'overlayDestroy');
});

test('v6 action edge sends a lantern skill once and rejects earlier rooms', async () => {
  const guest=fixtures('p-guest');
  await guest.adapter.joinRoom({ code:'FOG1' });
  guest.adapter.sendInput({ seq:1, skill:true });
  guest.adapter.sendInput({ seq:2, skill:true });
  const actions=guest.actions.filter(row=>row[0]==='fog-lantern/action/v6');
  assert.equal(actions.length,1);
  assert.equal(actions[0][1].skill,true);
  guest.adapter.leave();
  guest.room.state={fogLantern:{protocol:3}};
  await assert.rejects(guest.adapter.joinRoom({ code:'FOG1' }),/不是雾灯遗迹 v6/);
});

test('jump gets one low-latency action and no duplicate when holding or repeating across SDK channels', async () => {
  const g=fixtures('p-guest');
  await g.adapter.joinRoom({code:'FOG1'});
  for (const [seq,jump] of [[1,true],[2,true],[3,false],[4,true]]) g.adapter.sendInput({seq,jump});
  const emitted=g.actions.filter(a=>a[0]==='fog-lantern/action/v6');
  assert.deepEqual(emitted.map(a=>[a[1].seq,a[1].jump]),[[1,true],[4,true]]);
  assert.equal(normalizeInput({seq:1,jump:'on'}).jump,false);
  const h=fixtures('p-host');
  await h.adapter.createRoom();
  const packet={seq:10,jump:true};
  h.deliver('fog-lantern/action/v6',packet,'p-guest');
  h.room.players[1].state.input=packet;
  h.deliver('players',h.room.players);
  assert.equal(h.events.filter(e=>e.type==='input'&&e.input.jump).length,1);
  g.adapter.leave();h.adapter.leave();
});

test('v6 technique sends one reliable action edge, never submits solo choices',async()=>{
 const g=fixtures('p-guest'),h=fixtures('p-host');
 await g.adapter.joinRoom({code:'FOG1'});await h.adapter.createRoom();
 for(const [seq,technique] of [[1,true],[2,true],[3,false],[4,true]])g.adapter.sendInput({seq,technique,encounter:'primary'});
 const actions=g.actions.filter(a=>a[0]==='fog-lantern/action/v6');
 assert.deepEqual(actions.map(a=>[a[1].seq,a[1].technique]),[[1,true],[4,true]]);
 assert.equal(Object.hasOwn(actions[0][1],'encounter'),false);
 h.deliver('fog-lantern/action/v6',actions[0][1],'p-guest');
 h.room.players[1].state.input=actions[0][1];h.deliver('players',h.room.players);
 assert.equal(h.events.filter(e=>e.type==='input'&&e.input.technique).length,1);
 g.adapter.leave();h.adapter.leave();
});

test('AI fill creates a v6 room using game metadata, snapshots only valid ally slots, and disables score tokens', async()=>{
 const f=fixtures('p-host');
 const result=await f.adapter.createRoom({name:'Host',botTarget:4});
 assert.equal(result.botTarget,4);
 const st={...state(1),botTarget:4,assisted:true,players:{'p-host':{x:10,y:10},'fog-ai:1':{x:22,y:18,bot:true}}};
 assert.equal(checkSnapshot(st),true);
 assert.equal(checkSnapshot({...st,players:{'p-host':{x:10,y:10,bot:true}}}),false);
 assert.equal(checkSnapshot({...st,botTarget:0,assisted:false}),false);
 assert.equal(checkSnapshot({...st,players:{'fog-ai:1':{x:10,y:10}}}),false);
 assert.equal(f.adapter.sendSnapshot(st),true);
 await assert.rejects(f.adapter.startRun(),/AI 补位房/);
 await assert.rejects(f.adapter.submitScore({score:1,clearMs:100}),/没有可提交/);
 assert.equal(f.actions.some(x=>x[0]==='score'),false);
 f.adapter.destroy();
});
