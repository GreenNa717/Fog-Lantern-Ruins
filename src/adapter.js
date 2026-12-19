import { createGameClient, createInterpolator } from '@iuiu-game/sdk';
import { WORLD_VERSION } from './game.js';
import { isBotId,humanIdOk,normalizeBotTarget,rankedRoom } from './allies.js';
import { mountGameOverlay } from '@iuiu-game/ui';

const SLOT = 'fog-lantern-profile-v5';
const BOARD = 'expedition-v5';
const SNAPSHOT_EVENT = 'fog-lantern/snapshot/v6';
const ACTION_EVENT = 'fog-lantern/action/v6';
const EDGE = 'https://11i.xyz';
const MAX_PACKET = 40_000;

const ownObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const clampAxis = (value) => Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
const roomCode = (value) => String(value ?? '').trim().toUpperCase();
const cleanName = (value) => Array.from(String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim()).slice(0, 20).join('') || '照雾人';
const safeId = (value) => typeof value === 'string' && /^[\w.:-]{1,128}$/.test(value) && !['__proto__', 'prototype', 'constructor'].includes(value);
const validKey = (value) => typeof value === 'string' && /^[\w.-]{6,160}$/.test(value) && !/^(iuiu_pat_|iuiu_sec_|iuiu_pub_)/i.test(value);

export function resolveIuiuConfig(win = globalThis.window, env = import.meta.env ?? {}) {
  const hosted = win?.IUIU_CONFIG;
  const local = {
    projectId: env.VITE_IUIU_PROJECT_ID,
    publishableKey: env.VITE_IUIU_KEY,
    endpoint: env.VITE_IUIU_ENDPOINT || EDGE,
  };
  // Never accept an account/publish credential in a browser bundle.
  const valid = (c) => validKey(c?.publishableKey)
    && typeof c.projectId === 'string' && /^proj_[\w-]{1,128}$/.test(c.projectId)
    && String(c.endpoint || EDGE).replace(/\/$/, '') === EDGE;
  const config = valid(hosted) ? hosted : valid(local) ? local : null;
  return config && {
    projectId: config.projectId,
    publishableKey: config.publishableKey,
    endpoint: EDGE,
    hosted: config === hosted && typeof win?.iuiu?.getSession === 'function',
  };
}

export function normalizeInput(value) {
  if (!ownObject(value) || !Number.isSafeInteger(value.seq) || value.seq < 0) return null;
  return {
    seq: value.seq,
    mx: clampAxis(value.mx), my: clampAxis(value.my),
    ax: clampAxis(value.ax), ay: clampAxis(value.ay),
    attack: value.attack === true, interact: value.interact === true, dash: value.dash === true, jump: value.jump === true, technique: value.technique === true, skill: value.skill === true,
    equip: typeof value.equip === 'string' && /^[\w-]{1,40}$/.test(value.equip) ? value.equip : null,
  };
}

export function checkSnapshot(value) {
  if (!ownObject(value) || value.version !== WORLD_VERSION || value.encounters!=null&&(!Array.isArray(value.encounters)||value.encounters.length!==0) || !Number.isSafeInteger(value.tick) || value.tick < 0 || value.round!=null&&(!Number.isSafeInteger(value.round)||value.round<0) || !ownObject(value.players)) return false;
  if(![0,2,3,4].includes(value.botTarget)||typeof value.assisted!=='boolean'||(value.botTarget>0)!==value.assisted)return false;
  const players = Object.entries(value.players);
  if (players.length > 4 || players.some(([id, p]) => !safeId(id) || !ownObject(p) || !Number.isFinite(p.x) || !Number.isFinite(p.y) || (p.bot===true)!==isBotId(id) || (p.bot===true&&!value.assisted) || (!humanIdOk(id)&&!isBotId(id)))) return false;
  for (const key of ['enemies', 'drops', 'torches', 'events', 'projectiles']) {
    if (value[key] !== undefined && (!Array.isArray(value[key]) || value[key].length > 100)) return false;
  }
  try { return new TextEncoder().encode(JSON.stringify(value)).byteLength <= MAX_PACKET; }
  catch { return false; }
}

function normalizeProfile(value) {
  if (!ownObject(value)) return null;
  const strings = (a) => Array.isArray(a)
    ? [...new Set(a.filter((s) => typeof s === 'string' && /^[\w-]{1,40}$/.test(s)))].slice(0, 80)
    : [];
  const n = Number.isSafeInteger(value.clears) ? value.clears : 0;
  const best = Number.isSafeInteger(value.bestMs) && value.bestMs > 0 ? value.bestMs : null;
  return { clears: Math.max(0, n), bestMs: best, unlocked: strings(value.unlocked), equipped: strings(value.equipped) };
}

function connectError(error) {
  const s = String(error?.message ?? '');
  if (s.includes('RPG_ROOM_VERSION')) return '这个房间不是雾灯遗迹 v6；请让房主用同版本重新创建房间。';
  if (/\b404\b/.test(s)) return '没找到房间，请检查邀请码。';
  if (/\b409\b/.test(s)) return '房间已满，或房间状态发生变化。';
  if (/\b401\b|\b403\b/.test(s)) return 'iuiu 登录或项目授权未通过。';
  if (/\b429\b/.test(s)) return '连接太频繁，请稍后再试。';
  return '连接 iuiu 失败，请检查网络后重试。';
}

function interpolatedEntities(value, registry, prefix, interpolationFactory) {
  const changed = new Set();
  const update = (item, id) => {
    if (!Number.isFinite(item?.x) || !Number.isFinite(item?.y) || !safeId(id)) return;
    const key = prefix + id;
    changed.add(key);
    const position = { x: item.x, y: item.y };
    if (registry.has(key)) registry.get(key).push(position);
    else registry.set(key, interpolationFactory(position, { smoothSpeed: 23, snapDistance: 150 }));
  };
  if (prefix === 'p:') for (const [id, player] of Object.entries(value.players)) update(player, id);
  if (prefix === 'm:') for (const mob of value.enemies ?? []) update(mob, String(mob?.id ?? ''));
  if (prefix === 'b:' && value.boss) update(value.boss, 'boss');
  for (const key of registry.keys()) if (key.startsWith(prefix) && !changed.has(key)) registry.delete(key);
}

export function createTransport({
  onState = () => {}, onEvent = () => {}, onStatus = () => {},
  config = resolveIuiuConfig(),
  // Dependency injection for protocol tests only; production uses the pinned SDK/UI.
  clientFactory = createGameClient, interpolationFactory = createInterpolator,
  overlayFactory = mountGameOverlay, win = globalThis.window,
  now = Date.now,
} = {}) {
  let clientPromise;
  let room;
  let roomBotTarget=0;
  let pendingRoom = false;
  let generation = 0;
  let unsubscribe = [];
  let overlay;
  let timer;
  let pendingSnapshot;
  let lastSendAt = -Infinity;
  let lastLocalInput;
  let outboundSeq = 0;
  let incomingSeq = -1;
  let incomingHost;
  let currentSnapshot;
  let rosterKey;
  let runGeneration = 0;
  let currentRun;
  let pendingRun;
  let profileVersion = null;
  let profileOwner = null;
  let saveQueue = Promise.resolve();
  const inputSeq = new Map();
  const actionSeq = new Map();
  const smoothed = new Map();

  const status = (state, error) => onStatus({ state, ...(error ? { error } : {}) });

  async function getClient() {
    if (!config) throw new Error('尚未配置 iuiu 联机；仍可离线训练。');
    if (!clientPromise) {
      clientPromise = (async () => {
        // A hosted iframe should keep the host-supplied player session when possible.
        let initialSession;
        if (config.hosted) {
          try {
            initialSession = await Promise.race([
              win.iuiu.getSession(),
              new Promise((resolve) => setTimeout(resolve, 1500)),
            ]);
          } catch { /* Direct SDK guest mode is available if the host did not supply a session. */ }
          if (!initialSession?.token || initialSession?.player?.projectId !== config.projectId) initialSession = undefined;
        }
        return clientFactory({
          projectId: config.projectId,
          publishableKey: config.publishableKey,
          endpoint: config.endpoint,
          // Prevent the SDK from retrying an authenticated write with a
          // newly minted guest when an existing session receives HTTP 401.
          autoGuest: false,
          analytics: { autoFlushMs: 0 },
          ...(initialSession ? { initialSession } : {}),
        });
      })().catch((error) => { clientPromise = undefined; throw error; });
    }
    return clientPromise;
  }

  function clearRun() {
    runGeneration++;
    currentRun = undefined;
    pendingRun = undefined;
  }

  function announce(r, players = r.players) {
    const list = players.filter((p) => p.connected !== false && safeId(p.playerId) && humanIdOk(p.playerId)).slice(0, 4);
    const roster = list.map((p) => ({
      id: p.playerId,
      name: cleanName(p.displayName),
    }));
    const key = JSON.stringify([r.hostPlayerId, roster]);
    if (key !== rosterKey) {
      rosterKey = key;
      for (const id of inputSeq.keys()) if (!roster.some((p) => p.id === id)) inputSeq.delete(id);
      for (const id of actionSeq.keys()) if (!roster.some((p) => p.id === id)) actionSeq.delete(id);
      onEvent({ type: 'roster', players: roster, hostId: r.hostPlayerId, isHost: r.isHost, botTarget:roomBotTarget });
    }
    if (!r.isHost) return;
    for (const p of list) {
      if (p.playerId === r.myPlayerId) continue;
      const input = normalizeInput(p.state?.input);
      if (!input || input.seq <= (inputSeq.get(p.playerId) ?? -1)) continue;
      inputSeq.set(p.playerId, input.seq);
      // Position/health are never accepted from a peer. Peers submit only intention.
      // Edge-triggered actions also get a reliable event (see sendInput); dedupe cross-channel.
      if (input.seq <= (actionSeq.get(p.playerId) ?? -1)) {
        input.dash = false;
        input.jump = false;
        input.interact = false;
        input.skill = false;
        input.technique = false;
        input.equip = null;
      } else if (input.dash || input.interact || input.jump || input.skill || input.technique || input.equip) actionSeq.set(p.playerId, input.seq);
      onEvent({ type: 'input', playerId: p.playerId, input });
    }
  }

  function acceptSnapshot(r, payload, senderId) {
    if (r.isHost || senderId !== r.hostPlayerId || !safeId(senderId)) return false;
    if (!ownObject(payload) || payload.hostId !== senderId || !Number.isSafeInteger(payload.seq) || payload.seq < 1) return false;
    if (incomingHost === senderId && payload.seq <= incomingSeq) return false;
    if (!checkSnapshot(payload.snapshot)||payload.snapshot.botTarget!==roomBotTarget) return false;
    const reset = senderId !== incomingHost || currentSnapshot && (payload.snapshot.tick < currentSnapshot.tick || (payload.snapshot.round??0)!==(currentSnapshot.round??0));
    if (reset) smoothed.clear();
    incomingHost = senderId;
    incomingSeq = payload.seq;
    currentSnapshot = payload.snapshot;
    for (const prefix of ['p:', 'm:', 'b:']) interpolatedEntities(currentSnapshot, smoothed, prefix, interpolationFactory);
    onState(currentSnapshot);
    return true;
  }

  function connectRoom(r) {
    room = r;
    // The SDK provides authenticated fromPlayerId for events. Do not accept a
    // purported host ID inside a peer's payload as proof of authorship.
    unsubscribe.push(r.on(SNAPSHOT_EVENT, (payload, sender) => {
      if (room === r) acceptSnapshot(r, payload, sender);
    }));
    unsubscribe.push(r.on(ACTION_EVENT, (payload, sender) => {
      if (room !== r || !r.isHost || sender === r.myPlayerId
        || !r.players.some((p) => p.playerId === sender && p.connected !== false && humanIdOk(sender))) return;
      const input = normalizeInput(payload);
      if (!input || input.seq <= (inputSeq.get(sender) ?? -1) || input.seq <= (actionSeq.get(sender) ?? -1)) return;
      if (!input.interact && !input.dash && !input.jump && !input.skill && !input.technique && !input.equip) return;
      inputSeq.set(sender, input.seq);
      actionSeq.set(sender, input.seq);
      onEvent({ type: 'input', playerId: sender, input });
    }));
    unsubscribe.push(r.onPlayersChange((players) => {
      if (room === r) announce(r, players);
    }));
    unsubscribe.push(r.onHostChange(() => {
      if (room === r) announce(r);
    }));
    unsubscribe.push(r.onStatusChange((state) => {
      if (room === r) status(state);
    }));
    overlay?.setRoom(r);
    status('connected');
    return { roomCode: r.roomCode, playerId: r.myPlayerId, isHost: r.isHost, botTarget:roomBotTarget };
  }

  async function open(mode, { code, name, botTarget } = {}) {
    const requestedTarget=normalizeBotTarget(botTarget);
    if (pendingRoom || room) throw new Error('请先退出当前房间。');
    code = roomCode(code);
    if (mode === 'join' && !/^[A-Z0-9_-]{3,32}$/.test(code)) throw new Error('请输入有效的房间邀请码。');
    const epoch = ++generation;
    pendingRoom = true;
    status('connecting');
    const active = () => generation === epoch;
    let timeout;
    try {
      const connection = (async () => {
        const client = await getClient();
        if (!active()) return null;
        await client.auth.ensureSession({ displayName: cleanName(name) });
        if (!active()) return null;
        const options = { stateThrottleMs: 50, autoReconnect: true };
        const next = mode === 'create'
          ? await client.rooms.create({ maxPlayers: 4, isPublic: false, name: '雾灯遗迹 v6 · 组队副本', initialState: { fogLantern: { protocol: WORLD_VERSION, tick: 0, botTarget:requestedTarget } } }, options)
          : await client.rooms.join(code, options);
        if (!active()) { next.leave(); return null; }
        if (mode === 'join' && next.state?.fogLantern?.protocol !== WORLD_VERSION) { next.leave(); throw new Error('RPG_ROOM_VERSION'); }
        roomBotTarget=mode==='create'?requestedTarget:normalizeBotTarget(next.state?.fogLantern?.botTarget);
        return next;
      })();
      const r = await Promise.race([
        connection,
        new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('iuiu room connect timeout')), 45000); }),
      ]);
      if (!r || !active()) throw new Error('已取消连接。');
      return connectRoom(r);
    } catch (error) {
      const message = config ? connectError(error) : '尚未配置 iuiu 联机；仍可离线训练。';
      if (active()) { generation++; pendingRoom = false; status('error', message); }
      throw new Error(message);
    } finally {
      clearTimeout(timeout);
      if (active()) pendingRoom = false;
    }
  }

  function leave() {
    generation++;
    pendingRoom = false;
    clearTimeout(timer);
    timer = undefined;
    pendingSnapshot = undefined;
    currentSnapshot = undefined;
    lastSendAt = -Infinity;
    lastLocalInput = undefined;
    outboundSeq = 0;
    incomingSeq = -1;
    incomingHost = undefined;
    rosterKey = undefined;
    smoothed.clear();
    inputSeq.clear();
    actionSeq.clear();
    clearRun();
    for (const fn of unsubscribe.splice(0)) fn();
    const old = room;
    room = undefined;roomBotTarget=0;
    overlay?.setRoom(null);
    old?.leave();
    status('disconnected');
  }

  function sendInput(value) {
    if (!room?.connected || room.isHost) return false;
    const input = normalizeInput(value);
    if (!input || lastLocalInput && input.seq <= lastLocalInput.seq) return false;
    const edge = input.dash && !lastLocalInput?.dash || input.interact && !lastLocalInput?.interact
      || input.skill && !lastLocalInput?.skill || input.technique && !lastLocalInput?.technique || input.jump && !lastLocalInput?.jump || input.equip && input.equip !== lastLocalInput?.equip;
    lastLocalInput = input;
    room.setMyState({ input });
    if (edge && room.hostPlayerId) room.emit(ACTION_EVENT, input, room.hostPlayerId);
    return true;
  }

  function flushSnapshot() {
    clearTimeout(timer);
    timer = undefined;
    if (!room?.isHost || !room.connected || !pendingSnapshot) return;
    const payload = { hostId: room.myPlayerId, seq: ++outboundSeq, snapshot: pendingSnapshot };
    pendingSnapshot = undefined;
    lastSendAt = now();
    // Persist only metadata to shared room state. Working world snapshots travel
    // via authenticated host events, including the first snapshot a joiner sees.
    if (outboundSeq === 1 || outboundSeq % 10 === 0) {
      room.setRoomState({ fogLantern: { protocol: WORLD_VERSION, tick: payload.snapshot.tick, botTarget:roomBotTarget } });
    }
    room.emit(SNAPSHOT_EVENT, payload);
  }

  function sendSnapshot(snapshot) {
    if (!room?.connected || !room.isHost || !checkSnapshot(snapshot)||snapshot.botTarget!==roomBotTarget) return false;
    // rAF may mutate the same object before a delayed send; capture the state now.
    pendingSnapshot = structuredClone(snapshot);
    const delay = 100 - (now() - lastSendAt);
    if (delay <= 0) flushSnapshot();
    else if (timer === undefined) timer = setTimeout(flushSnapshot, delay);
    return true;
  }

  function sampleSnapshot(dtSeconds) {
    if (!currentSnapshot) return undefined;
    const dt = Math.min(0.1, Math.max(0, Number(dtSeconds) || 0));
    const sample = (item, key) => {
      const filter = smoothed.get(key);
      return filter ? { ...item, ...filter.sample(dt) } : item;
    };
    const snapshot = currentSnapshot;
    return {
      ...snapshot,
      players: Object.fromEntries(Object.entries(snapshot.players).map(([id, p]) => [id, sample(p, 'p:' + id)])),
      ...(Array.isArray(snapshot.enemies) ? { enemies: snapshot.enemies.map((p) => sample(p, 'm:' + p.id)) } : {}),
      ...(snapshot.boss ? { boss: sample(snapshot.boss, 'b:boss') } : {}),
    };
  }

  async function loadProfile() {
    const client = await getClient();
    const who = (await client.auth.ensureSession()).player.id;
    const slot = await client.storage.get(SLOT);
    const actual = client.auth.getCachedPlayer?.()?.id ?? who;
    if (actual !== who) throw new Error('登录账号已变化，请重新加载存档。');
    profileOwner = who;
    profileVersion = Number.isSafeInteger(slot.version) ? slot.version : 0;
    return normalizeProfile(slot.data);
  }

  function saveProfile(value) {
    const data = normalizeProfile(value);
    if (!data) return Promise.reject(new Error('存档数据无效。'));
    const savedBy = profileOwner;
    const save = saveQueue.then(async () => {
      const client = await getClient();
      const who = (await client.auth.ensureSession()).player.id;
      if (savedBy && savedBy !== who) throw new Error('登录账号已变化，未覆盖其他账号的存档。');
      if (profileOwner !== who || profileVersion === null) await loadProfile();
      if (profileOwner !== who) throw new Error('登录账号已变化，未写入存档。');
      let slot;
      try {
        slot = await client.storage.set(SLOT, data, { expectedVersion: profileVersion });
      } catch (error) {
        if (/\b409\b|\b412\b/.test(String(error?.message))) throw new Error('另一设备更新了存档，未覆盖；请重新载入。');
        throw new Error('云存档写入失败。');
      }
      if ((client.auth.getCachedPlayer?.()?.id ?? who) !== who) throw new Error('登录账号已变化，请重新加载存档。');
      profileVersion = Number.isSafeInteger(slot.version) ? slot.version : null;
      return normalizeProfile(slot.data) ?? data;
    });
    saveQueue = save.catch(() => {});
    return save;
  }

  function startRun() {
    if (!room?.connected) return Promise.reject(new Error('离线训练不上传成绩。'));
    if (!rankedRoom(roomBotTarget)) return Promise.reject(new Error('AI 补位房不参加排行榜。'));
    const activeRoom = room;
    const epoch = ++runGeneration;
    currentRun = undefined;
    pendingRun = (async () => {
      const client = await getClient();
      const who = (await client.auth.ensureSession()).player.id;
      const run = await client.leaderboards.startRun(BOARD);
      if (room !== activeRoom || epoch !== runGeneration) return null;
      if (typeof run?.token !== 'string' || !run.token) throw new Error('排行榜未返回本轮令牌。');
      currentRun = { ...run, who, room: activeRoom };
      return { startedAt: run.startedAt, expiresAt: run.expiresAt };
    })();
    return pendingRun;
  }

  async function submitScore({ score, clearMs } = {}) {
    if (!room?.connected || !rankedRoom(roomBotTarget) || !Number.isSafeInteger(score) || score < 0 || score > 10_000_000
      || !Number.isSafeInteger(clearMs) || clearMs <= 0) throw new Error('当前没有可提交的有效联机成绩。');
    const requested = pendingRun;
    await requested;
    if (requested !== pendingRun) throw new Error('通关轮次已变化，未上榜。');
    const run = currentRun;
    const expiry = run?.expiresAt < 1e12 ? run.expiresAt * 1000 : run?.expiresAt;
    if (!run || run.room !== room || Number.isFinite(expiry) && expiry < now()) throw new Error('本轮排行榜令牌失效，未上榜。');
    currentRun = undefined; // One submit per token, even if transport response is uncertain.
    const client = await getClient();
    if ((await client.auth.ensureSession()).player.id !== run.who) throw new Error('登录账号已变化，未上榜。');
    const reply = await client.leaderboards.submit(BOARD, score, { runToken: run.token, metadata: { clearMs } });
    if (!reply.accepted || reply.flagged) throw new Error('iuiu 未接纳本轮成绩。');
    return reply;
  }

  async function enablePush() {
    const client = await getClient();
    if (!client.push.isSupported()) throw new Error('此浏览器或当前嵌入页不支持 Web Push。请在受支持的 HTTPS 页面或 PWA 中打开。');
    if (win?.Notification && win.Notification.permission !== 'granted') {
      // Callers must use this method from their click handler.
      const permission = await win.Notification.requestPermission();
      if (permission !== 'granted') throw new Error('没有开启浏览器通知。');
    }
    await client.auth.ensureSession();
    return client.push.subscribe({ tags: ['room-invite'] });
  }

  async function mountOverlay() {
    if (config?.hosted) return null; // The platform mounts the requested overlay; do not duplicate it.
    const client = await getClient();
    await client.auth.ensureSession();
    if (!overlay) {
      overlay = overlayFactory(client, {
        position: 'top-right', locale: 'zh-CN', leaderboardBoard: BOARD,
        tabs: ['profile', 'friends', 'leaderboard'], theme: 'dark',
      });
      if (room) overlay.setRoom(room);
    }
    return overlay;
  }

  function destroy() {
    leave();
    overlay?.destroy();
    overlay = undefined;
  }

  return {
    isOnlineAvailable: () => Boolean(config),
    createRoom: (value) => open('create', value),
    joinRoom: (value) => open('join', value),
    sendInput, sendSnapshot, sampleSnapshot, leave, destroy,
    loadProfile, saveProfile, startRun, submitScore, enablePush, mountOverlay,
  };
}

