// Local, opt-in RPG audio. No sound or network activity before the first unlock.
const ONE_SHOTS = Object.freeze({
  swing: ['swing', .72, .053], combo: ['combo', .81, .091],
  sweep: ['sweep', .84, .038], hit: ['hit', .77, .054],
  jump: ['jump', .70, .12], land: ['land', .63, .14], impact: ['impact-ground', .74, .097],
  hurt: ['hurt', .72, .085], kill: ['kill', .66, .083], torch: ['torch', .83, .15],
  dash: ['dash', .65, .064], loot: ['loot', .69, .12], heal: ['heal', .66, .12],
  equip: ['equip', .65, .08], coin: ['coin', .62, .085], revive: ['revive', .75, .16],
  telegraph: ['telegraph', .69, .20], bolt: ['bolt', .61, .10], skill: ['skill', .79, .14],
  cleave: ['tech-cleave', .88,.05], lunge: ['tech-lunge',.84,.05], plunge: ['tech-plunge',.88,.06],
  techReady: ['tech-windup', .70,.09], encounterAlarm: ['encounter-alarm', .72,.35], encounterResult: ['encounter-result', .69,.35],
  bossPhase: ['boss-phase', .76, .6], victory: ['victory', .78, .6], defeat: ['defeat', .70, .6],
});
const ALIASES = Object.freeze({
  attack: 'swing', strike: 'swing', ignite: 'torch', notice: 'loot', damage: 'hurt',
  light: 'torch', 'attack-warning': 'telegraph', boss_phase: 'bossPhase',
  'boss-phase': 'bossPhase', death: 'defeat', pickup: 'loot', win: 'victory',
  sweepMiss: 'sweep', 'sweep-miss': 'sweep', slam: 'impact',
});
const WARNING_FILES = Object.freeze({ weaver: 'warn-weaver', charger: 'warn-charger', warden: 'warn-warden' });
const AMBIENCE = Object.freeze({
  lobby: ['ambience-field', .26],
  field: ['ambience-field', .36],
  boss: ['ambience-boss', .41],
  victory: null,
  defeat: null,
});
const PRELOAD = ['sweep', 'hit-flesh', 'sweep-reverse', 'hit-stone', 'sweep-heavy', 'sweep-heavy-reverse', 'hit-metal',
  'jump', 'land', 'impact-ground', 'swing', 'combo', 'hit', 'hurt', 'kill', 'dash', 'torch', 'loot', 'heal', 'equip', 'coin', 'revive',
  'telegraph', 'warn-weaver', 'warn-charger', 'warn-warden', 'bolt', 'skill', 'boss-phase', 'victory', 'defeat', 'ambience-field', 'ambience-boss', 'tech-cleave', 'tech-lunge', 'tech-plunge', 'tech-windup', 'encounter-alarm', 'encounter-result'];
const clamp = (n, min, max, fallback) => Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
const NO_VARIATION = new Set(['combo', 'skill', 'victory', 'defeat', 'boss-phase', 'revive', 'torch',
  'sweep', 'sweep-reverse', 'sweep-heavy', 'sweep-heavy-reverse']);
const WEAPON_RELEASES = new Set(['sweep','cleave','lunge','plunge']);
const HIT_MATERIALS = new Set(['metal','flesh','stone']);
const stableKey = id => Number.isSafeInteger(id) && id>=0 ? String(id)
  : typeof id === 'string' && id.length > 0 && id.length <= 128 ? id : null;
const remember = (map, key, value) => {
  if (key == null) return;
  if (map.size >= 192) map.delete(map.keys().next().value);
  map.set(key,value);
};
const firstPartyRelativeUrl = (name) => {
  const base = import.meta.env?.BASE_URL ?? './';
  return new URL('audio/' + name + '.mp3', new URL(base, document.baseURI)).href;
};

export function createGameAudio({
  AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext,
  fetchAsset = (...args) => globalThis.fetch(...args),
  assetUrl = firstPartyRelativeUrl,
  nowMillis = () => globalThis.performance?.now?.() ?? Date.now(),
  ambient = true,
  volume = .75,
} = {}) {
  let context;
  let master;
  let fxBus;
  let musicBus;
  let limiter;
  let ambienceVoice;
  let enabled = false;
  let disposed = false;
  let unlocked = false;
  let preloadStarted = false;
  let scene = 'lobby';
  let fadeRev = 0;
  let playRev = 0;
  let effectSequence = 0;
  let volumeSetting = clamp(volume, 0, 1, .75);
  let ambientEnabled = !!ambient;
  const buffers = new Map();
  const inFlight = new Map();
  const lastAt = new Map();
  const heardEvents = new Map();
  const releasedAttacks = new Map();
  const recentSweepByAttacker = new Map();
  const voices = new Set();
  const abort = new AbortController();

  function ramp(param, dest, time, seconds = .021) {
    if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(time);
    if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(dest, time, seconds);
    else param.value = dest;
  }

  function makeGraph() {
    context = new AudioContextClass({ latencyHint: 'interactive' });
    master = context.createGain();
    master.gain.value = 0;
    fxBus = context.createGain();
    fxBus.gain.value = .85;
    musicBus = context.createGain();
    musicBus.gain.value = .78;
    limiter = context.createDynamicsCompressor?.() || context.createGain();
    if (limiter.threshold) {
      limiter.threshold.value = -13;
      limiter.knee.value = 13;
      limiter.ratio.value = 5;
      limiter.attack.value = .008;
      limiter.release.value = .14;
    }
    fxBus.connect(limiter);
    musicBus.connect(limiter);
    limiter.connect(master);
    master.connect(context.destination);
  }

  function load(name) {
    if (!context || disposed) return Promise.resolve(null);
    if (buffers.has(name)) return Promise.resolve(buffers.get(name));
    if (inFlight.has(name)) return inFlight.get(name);
    const task = (async () => {
      try {
        const response = await fetchAsset(assetUrl(name), { signal: abort.signal, cache: 'force-cache' });
        if (!response.ok) return null;
        const bytes = await response.arrayBuffer();
        if (disposed) return null;
        const buffer = await context.decodeAudioData(bytes);
        if (disposed || !buffer?.duration) return null;
        buffers.set(name, buffer);
        return buffer;
      } catch { return null; }
    })().finally(() => inFlight.delete(name));
    inFlight.set(name, task);
    return task;
  }

  function startPreload() {
    if (preloadStarted || !enabled || !unlocked || disposed) return;
    preloadStarted = true;
    let next = 0;
    const worker = async () => {
      while (!disposed && next < PRELOAD.length) {
        const i = next++;
        await load(PRELOAD[i]);
      }
    };
    for (let i = 0; i < 3; i++) void worker();
  }

  function startVoice(buffer, { gain, pan, loop = false, playbackRate = 1, startAt = 0 } = {}) {
    if (!buffer || !context || disposed || context.state === 'closed') return null;
    const source = context.createBufferSource();
    const volume = context.createGain();
    const panner = !loop && context.createStereoPanner?.();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = playbackRate;
    volume.gain.value = loop ? 0 : gain;
    source.connect(volume);
    if (panner) {
      panner.pan.value = pan ?? 0;
      volume.connect(panner);
      panner.connect(fxBus);
    } else volume.connect(loop ? musicBus : fxBus);
    const voice = { source, volume, panner, loop };
    const cleanup = () => {
      voices.delete(voice);
      try { source.disconnect(); volume.disconnect(); panner?.disconnect(); } catch { /* Already released. */ }
    };
    source.onended = cleanup;
    try { source.start(Math.max(context.currentTime,startAt)); voices.add(voice); }
    catch { cleanup(); return null; }
    if (loop) ramp(volume.gain, gain, context.currentTime, .13);
    return voice;
  }

  function fadeOut(voice, seconds = .22) {
    if (!voice || !context) return;
    const time = context.currentTime;
    ramp(voice.volume.gain, 0, time, seconds / 4);
    try { voice.source.stop(time + seconds); } catch { /* Natural end or already stopping. */ }
  }

  async function refreshAmbience() {
    const rev = ++fadeRev;
    const target = enabled && unlocked && ambientEnabled ? AMBIENCE[scene] : null;
    if (!target && ambienceVoice) {
      fadeOut(ambienceVoice);
      ambienceVoice = undefined;
    }
    if (!target || disposed) return;
    const [name, level] = target;
    if (ambienceVoice?.name === name) {
      ramp(ambienceVoice.volume.gain, level, context.currentTime, .12);
      return;
    }
    const buffer = await load(name);
    if (!buffer || rev !== fadeRev || disposed) return;
    const prior = ambienceVoice;
    ambienceVoice = startVoice(buffer, { gain: level, loop: true });
    if (ambienceVoice) ambienceVoice.name = name;
    if (prior) fadeOut(prior, .32);
  }

  async function unlock() {
    if (disposed || !AudioContextClass) return false;
    try {
      if (!context) makeGraph();
      // Called synchronously from the user's click path, before any network work.
      if (context.state !== 'running') await context.resume();
      unlocked = !disposed && context.state === 'running';
      if (unlocked && enabled) {
        ramp(master.gain, volumeSetting, context.currentTime);
        startPreload();
        void refreshAmbience();
      }
      return unlocked;
    } catch { return false; }
  }

  function setEnabled(value) {
    if (disposed) return false;
    const next = !!value;
    if (enabled === next) return enabled;
    enabled = next;
    playRev++;
    if (context && unlocked) {
      ramp(master.gain, enabled ? volumeSetting : 0, context.currentTime, .026);
      if (enabled) startPreload();
      void refreshAmbience();
    }
    if (!enabled) {
      lastAt.clear();
      for (const v of voices) if (!v.loop) fadeOut(v, .090);
    }
    return enabled;
  }

  function setScene(name) {
    const next = Object.hasOwn(AMBIENCE, name) ? name : 'field';
    if (disposed || scene === next) return;
    scene = next;
    if (next === 'lobby') {
      heardEvents.clear();
      releasedAttacks.clear();
      recentSweepByAttacker.clear();
    }
    playRev++;
    void refreshAmbience();
  }

  function setAmbientEnabled(value) {
    const next = !!value;
    if (disposed || ambientEnabled === next) return;
    ambientEnabled = next;
    void refreshAmbience();
  }

  function setVolume(value) {
    volumeSetting = clamp(value, 0, 1, volumeSetting);
    if (context && enabled && unlocked && !disposed) ramp(master.gain, volumeSetting, context.currentTime);
  }

  function play(kind, { pan = 0, gain = 1, foe, direction, combo, material,
                          attackId, attackerId, eventId, hitConfirmed, weapon } = {}) {
    if (!enabled || !unlocked || !context || disposed || context.state !== 'running') return false;
    const canonical = Object.hasOwn(ONE_SHOTS, kind) ? kind : Object.hasOwn(ALIASES, kind) ? ALIASES[kind] : null;
    if (!canonical || canonical === 'hit' && hitConfirmed === false || canonical === 'techReady' && weapon !== 'cleave') return false;
    const release=WEAPON_RELEASES.has(canonical);
    const [defaultName, baseGain, minInterval] = ONE_SHOTS[canonical];
    const t = nowMillis();
    const id = stableKey(eventId);
    const actor = stableKey(attackerId);
    const attack = stableKey(attackId ?? (release ? eventId : null));
    const attackKey = attack != null ? (actor ?? '') + '|' + attack : null;
    const eventKey = id != null ? canonical + '|' + id : null;
    if (eventKey != null && t - (heardEvents.get(eventKey) ?? -Infinity) < 2500) return false;
    const byAttack = attackKey == null ? undefined : releasedAttacks.get(attackKey);
    const byActor = actor == null ? undefined : recentSweepByAttacker.get(actor);
    const sameAttack = byAttack ?? (attackKey == null ? byActor : undefined);
    const followingSweep = sameAttack != null && t - sameAttack < 115;
    const followingActor = byActor != null && t - byActor < 115;
    if ((canonical === 'swing' || canonical === 'combo') && (followingSweep || followingActor)) return false;
    if (release && byAttack != null && t - byAttack < 500) return false;
    let file = canonical === 'telegraph' && Object.hasOwn(WARNING_FILES, foe) ? WARNING_FILES[foe] : defaultName;
    if (canonical === 'sweep') {
      const heavy = combo === 3 || weapon === 'heavy';
      const reverse = direction === -1 || direction == null && combo === 2;
      file = 'sweep' + (heavy ? '-heavy' : '') + (reverse ? '-reverse' : '');
    }
    if (canonical === 'hit') {
      const inferred = foe === 'warden' ? 'stone' : foe === 'charger' || foe === 'weaver' || foe === 'shade' ? 'flesh' : null;
      const hitMaterial = HIT_MATERIALS.has(material) ? material : inferred;
      if (hitMaterial) file = 'hit-' + hitMaterial;
    }
    const rateKey = actor == null ? file : file + '|' + actor;
    if (t - (lastAt.get(rateKey) ?? -Infinity) < minInterval * 1000) return false;
    const audible = clamp(gain, 0, 1.5, 1) * baseGain;
    if (audible <= .01) return false;
    remember(lastAt,rateKey,t);
    remember(heardEvents,eventKey,t);
    if (release) {
      remember(releasedAttacks,attackKey,t);
      remember(recentSweepByAttacker,actor,t);
    }
    const rev = playRev;
    const variation = NO_VARIATION.has(file) ? 1 : 1 + (((effectSequence++ * 41) % 17 - 8) * .006);
    // Hit still belongs to the contact frame; this short mix offset keeps its body from
    // masking the leading sweep. A miss never schedules an impact.
    const mixingDelay = canonical === 'hit' && followingSweep && t - sameAttack < 28 ? .018 : 0;
    const startAt = context.currentTime + mixingDelay;
    const stereoPan = clamp(pan, -1, 1, 0) * (canonical === 'sweep' ? .52 : 1);
    const apply = (buffer) => {
      if (!buffer || disposed || !enabled || rev !== playRev || context.state !== 'running') return;
      if ([...voices].filter(v => !v.loop).length >= 14 && !NO_VARIATION.has(file)) return;
      startVoice(buffer, { gain: audible, pan: stereoPan, playbackRate: variation, startAt });
    };
    if (buffers.has(file)) apply(buffers.get(file));
    else void load(file).then(buffer => {
      const maxLatency=release||canonical==='hit'?105:250;
      if (nowMillis() - t < maxLatency) apply(buffer);
    });
    return true;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    enabled = false;
    unlocked = false;
    fadeRev++;
    playRev++;
    abort.abort();
    for (const voice of voices) {
      try { voice.source.stop(); voice.source.disconnect(); voice.volume.disconnect(); voice.panner?.disconnect(); } catch { /* Already stopped. */ }
    }
    voices.clear();
    buffers.clear();
    inFlight.clear();
    if (context?.state !== 'closed') {
      try { void Promise.resolve(context?.close()).catch(() => {}); } catch { /* Optional audio. */ }
    }
  }

  return Object.freeze({
    unlock, setEnabled, setScene, setAmbientEnabled, setVolume, play, dispose,
    isEnabled: () => enabled && !disposed, isUnlocked: () => unlocked && !disposed,
  });
}
