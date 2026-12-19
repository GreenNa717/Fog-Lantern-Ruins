import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameAudio } from '../src/sound.js';

const settle = async (times=4) => {
  for (let i=0;i<times;i++) await new Promise(resolve => setImmediate(resolve));
};
const param = (v=0) => ({
  value: v, cancelScheduledValues() {},
  setTargetAtTime(target) { this.value = target; },
});
function mocks({ unavailable = false, delayed = '', fallback = false } = {}) {
  const requests = [], sources = [], contexts = [];
  const node = () => ({ connect() {}, disconnect() {} });
  class AudioContext {
    constructor() { this.state='suspended'; this.currentTime=1; this.destination=node(); contexts.push(this); }
    resume() { this.state='running'; return Promise.resolve(); }
    close() { this.state='closed'; return Promise.resolve(); }
    createGain() { return Object.assign(node(), {gain:param(1)}); }
    createStereoPanner() { return Object.assign(node(), {pan:param(0)}); }
    createDynamicsCompressor() {
      return Object.assign(node(), {threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()});
    }
    decodeAudioData(bytes) { return Promise.resolve({duration:1, sample:String.fromCharCode(...new Uint8Array(bytes))}); }
    createBufferSource() {
      const me=Object.assign(node(),{
        playbackRate:param(1), loop:false,
        start(time) { this.started = true; this.startTime = time; },
        stop() { this.stopped = true; this.onended?.(); },
      });
      sources.push(me);
      return me;
    }
  }
  let releaseDelayed;
  const delayGate=new Promise(resolve=>{releaseDelayed=resolve;});
  if(fallback)AudioContext.prototype.createBuffer=function(_channels,n,rate){
    const data=new Float32Array(n);
    return {duration:n/rate,sample:'@fallback',getChannelData:()=>data};
  };
  let ms = 1000;
  const sound=createGameAudio({
    AudioContextClass: unavailable ? null : AudioContext,
    fetchAsset: async url => {
      requests.push(url);
      if(delayed&&url===delayed)await delayGate;
      return {ok:true,arrayBuffer:async()=>Uint8Array.from(url,(c)=>c.charCodeAt(0)).buffer};
    },
    assetUrl: name=>name,
    nowMillis: () => ms,
  });
  return {sound,contexts,requests,sources,releaseDelayed,advance:t=>{ms+=t;}};
}

test('starts muted and makes no request or audio context until opt in', async () => {
  const {sound,contexts,requests,sources} = mocks();
  sound.setScene('field');
  for (const k of ['torch','swing','victory']) assert.equal(sound.play(k),false);
  assert.deepEqual([contexts.length,requests.length,sources.length],[0,0,0]);
  assert.equal(await sound.unlock(),true);
  assert.deepEqual([contexts.length,requests.length,sources.length],[1,0,0]);
  assert.equal(sound.isEnabled(),false);
  sound.dispose();
});

test('loads the right layered cues and rate-limits repeated hits', async () => {
  const {sound,sources,requests,advance} = mocks();
  await sound.unlock();
  sound.setEnabled(true);
  await settle();
  assert.equal(sound.play('telegraph',{foe:'weaver',pan:10}),true);
  assert.equal(sound.play('telegraph',{foe:'charger',pan:-8}),true);
  assert.equal(sound.play('telegraph',{foe:'unknown'}),true);
  assert.equal(sound.play('hit'),true);
  assert.equal(sound.play('hit'),false);
  advance(81);
  assert.equal(sound.play('hit'),true);
  assert.equal(sound.play('skill'),true);
  assert.equal(sound.play('bossPhase'),true);
  assert.equal(sound.play('victory'),true);
  assert.equal(sound.play('combo'),true);
  assert.equal(sound.play('bolt'),true);
  assert.equal(sound.play('__proto__'),false);
  await settle();
  const played=sources.filter(n=>!n.loop).map(n=>n.buffer.sample);
  assert.deepEqual(played,['warn-weaver','warn-charger','telegraph','hit','hit','skill','boss-phase','victory','combo','bolt']);
  assert.equal(requests.filter(x=>x==='hit').length,1);
  assert.equal(sources.filter(n=>n.loop).length,1);
  sound.dispose();
});

test('crossfades field and boss ambience and releases voices on mute and dispose', async () => {
  const {sound,contexts,sources} = mocks();
  sound.setScene('field');
  await sound.unlock();
  sound.setEnabled(true);
  await settle();
  const field=sources.find(x=>x.loop);
  assert.equal(field.buffer.sample,'ambience-field');
  sound.setScene('boss');
  await settle();
  const boss=sources.find(x=>x.buffer.sample==='ambience-boss');
  assert.equal(field.stopped,true);
  assert.equal(boss.loop,true);
  sound.setAmbientEnabled(false);
  assert.equal(boss.stopped,true);
  assert.equal(sound.play('bossPhase'),true);
  sound.setEnabled(false);
  assert.equal(sources.at(-1).stopped,true);
  assert.equal(sound.play('dash'),false);
  sound.dispose();
  assert.equal(contexts[0].state,'closed');
  assert.equal(await sound.unlock(),false);
});

test('degrades gracefully if Web Audio is unavailable', async () => {
  const {sound,requests,sources}=mocks({unavailable:true});
  assert.equal(await sound.unlock(),false);
  sound.setEnabled(true);
  assert.equal(sound.play('heal'),false);
  assert.deepEqual([requests.length,sources.length],[0,0]);
  sound.dispose();
});


test('active sweep miss plays only directional air; replayed event and legacy swing are suppressed', async () => {
  const {sound,sources,advance}=mocks(); 
  await sound.unlock(); sound.setEnabled(true); await settle();
  assert.equal(sound.play('sweep',{eventId:500,attackId:500,attackerId:'p1',combo:2,direction:-1,hitConfirmed:false}),true);
  assert.equal(sound.play('sweep',{eventId:500,attackId:500,attackerId:'p1',combo:2,direction:-1}),false);
  assert.equal(sound.play('swing',{eventId:501,attackId:500,attackerId:'p1'}),false);
  assert.equal(sound.play('hit',{eventId:502,attackId:500,attackerId:'p1',hitConfirmed:false}),false);
  advance(130);
  assert.equal(sound.play('sweepMiss',{eventId:503,attackId:503,attackerId:'p1',combo:1}),true);
  assert.deepEqual(sources.filter(v=>!v.loop).map(v=>v.buffer.sample),['sweep-reverse','sweep']);
  sound.dispose();
});

test('confirmed contact plays one material impact after the active sweep, without a second combo whoosh', async () => {
  const {sound,sources}=mocks();
  await sound.unlock(); sound.setEnabled(true); await settle();
  assert.equal(sound.play('sweep',{eventId:600,attackId:600,attackerId:'p1',combo:3,direction:1,hitConfirmed:true}),true);
  assert.equal(sound.play('combo',{eventId:601,attackId:600,attackerId:'p1',combo:3}),false);
  assert.deepEqual(sources.filter(v=>!v.loop).map(v=>v.buffer.sample),['sweep-heavy']);
  assert.equal(sound.play('hit',{eventId:602,attackId:600,attackerId:'p1',material:'metal',hitConfirmed:true}),true);
  assert.equal(sound.play('hit',{eventId:602,attackId:600,attackerId:'p1',material:'metal',hitConfirmed:true}),false);
  const voices=sources.filter(v=>!v.loop);
  assert.deepEqual(voices.map(v=>v.buffer.sample),['sweep-heavy','hit-metal']);
  assert.equal(voices[0].startTime,1);
  assert.ok(Math.abs(voices[1].startTime-voices[0].startTime-.018)<.00001);
  sound.dispose();
});

test('second player and jumps, landings, and slams retain independent cues', async () => {
  const {sound,sources}=mocks();
  await sound.unlock(); sound.setEnabled(true); await settle();
  assert.equal(sound.play('sweep',{eventId:700,attackId:700,attackerId:'p1'}),true);
  assert.equal(sound.play('sweep',{eventId:701,attackId:701,attackerId:'p2'}),true);
  assert.equal(sound.play('hit',{eventId:702,attackId:701,attackerId:'p2',foe:'warden'}),true);
  assert.equal(sound.play('jump',{eventId:703,attackerId:'p2'}),true);
  assert.equal(sound.play('land',{eventId:704,attackerId:'p2'}),true);
  assert.equal(sound.play('impact',{eventId:705}),true);
  assert.deepEqual(sources.filter(v=>!v.loop).map(v=>v.buffer.sample),['sweep','sweep','hit-stone','jump','land','impact-ground']);
  sound.dispose();
});

test('v4 releases choose dedicated SFX, with an extra material impact only on contact', async()=>{
 const {sound,sources,advance}=mocks();
 await sound.unlock();sound.setEnabled(true);await settle();
 const act=(n)=>({eventId:n,attackId:n,attackerId:'p'});
 sound.play('techReady',{...act(10),weapon:'cleave'});
 sound.play('cleave',{...act(11),hitConfirmed:false});
 assert.equal(sound.play('hit',{...act(12),hitConfirmed:false}),false);
 advance(220);
 sound.play('lunge',{...act(13),hitConfirmed:true});
 sound.play('hit',{...act(13),eventId:14,material:'stone',hitConfirmed:true});
 advance(220);
 sound.play('plunge',{...act(15),hitConfirmed:false});
 assert.deepEqual(sources.filter(x=>!x.loop).map(x=>x.buffer.sample),['tech-windup','tech-cleave','tech-lunge','hit-stone','tech-plunge']);
 sound.dispose();
});

test('v6 contact mixes follow release type and cap mixed pack hits at two layers',async()=>{
 const {sound,sources,advance}=mocks();
 await sound.unlock();sound.setEnabled(true);await settle();
 const play=(kind,eventId,attackId,material)=>sound.play(kind,{eventId,attackId,material,attackerId:'keeper',hitConfirmed:true});
 assert.ok(play('cleave',10,10));
 assert.ok(play('hit',11,10,'flesh'));
 assert.ok(play('hit',12,10,'metal'));
 assert.equal(play('hit',13,10,'stone'),false);
 advance(210);
 assert.ok(play('lunge',14,14));
 assert.ok(play('hit',15,14,'flesh'));
 advance(210);
 assert.ok(play('plunge',16,16));
 assert.ok(play('hit',17,16,'flesh'));
 const hits=sources.filter(v=>v.buffer.sample.startsWith('hit-'));
 assert.deepEqual(hits.map(v=>v.buffer.sample),['hit-flesh','hit-metal','hit-flesh','hit-flesh']);
 assert.deepEqual(hits.map(v=>Math.round((v.startTime-1)*1000)),[27,27,8,21]);
 assert.ok(hits[2].playbackRate.value>hits[0].playbackRate.value&&hits[3].playbackRate.value<hits[0].playbackRate.value);
 sound.dispose();
});

test('fresh expedition event stream does not suppress identical early attack indices',async()=>{
 const {sound,sources}=mocks();
 await sound.unlock();sound.setEnabled(true);await settle();
 const attack={eventId:1,attackId:1,attackerId:'keeper',combo:1};
 assert.ok(sound.play('sweep',attack));
 assert.equal(sound.play('sweep',attack),false);
 sound.resetEvents();
 assert.ok(sound.play('sweep',attack));
 assert.equal(sources.filter(v=>v.buffer.sample==='sweep').length,2);
 sound.dispose();
});

test('v8 still has no autoplay requests; trusted-start sequence audibly enables regular cues',async()=>{
 const {sound,contexts,requests,sources}=mocks();
 assert.equal(sound.setEnabled(true),true);
 assert.equal(sound.prime({roleId:'tide',stageId:'docks'}),false);
 assert.equal(sound.play('sweep'),false);
 assert.deepEqual([contexts.length,requests.length,sources.length],[0,0,0]);
 assert.equal(await sound.unlock(),true);
 assert.ok(sound.prime({roleId:'tide',stageId:'docks'}));
 await settle();
 assert.ok(requests.includes('skill-tide'));
 assert.ok(requests.includes('ambience-docks'));
 assert.ok(sound.play('sweep',{eventId:1,hitConfirmed:false}));
 assert.ok(sources.some(v=>v.buffer.sample==='sweep'&&v.started));
 sound.setEnabled(false);
 assert.equal(sound.play('sweep',{eventId:2}),false);
 sound.dispose();
});

test('v8 has audibly distinct role, riposte and puzzle/dialogue cues', async()=>{
 const {sound,sources,advance}=mocks();
 sound.setEnabled(true);await sound.unlock();await settle();
 const variants=[['keeper',undefined,'skill'],['guardian',undefined,'skill-guard'],['ranger',undefined,'skill-arrow'],
  ['mender',undefined,'skill-mend'],['frost','chill','skill-frost'],['trapper','plant','skill-trap-set'],
  ['trapper','blast','skill-trap-blast'],['lancer','charge','skill-lancer'],['tide','pull','skill-tide']];
 let eid=0;
 for(const [roleId,variant] of variants){
  assert.ok(sound.play('skill',{roleId,variant,eventId:++eid,attackId:eid}));await settle();
  sources.filter(v=>!v.loop&&!v.stopped).forEach(v=>v.stop());advance(200);
 }
 assert.ok(sound.play('riposte',{eventId:++eid,attackId:eid,weapon:'riposte',hitConfirmed:false}));
 assert.equal(sound.play('hit',{eventId:++eid,attackId:eid-1,hitConfirmed:false}),false);
 await settle();sources.filter(v=>!v.loop&&!v.stopped).forEach(v=>v.stop());
 const story=[['storyOpen','npc','story-talk'],['storyOpen','clue','story-clue'],['storyOpen','puzzle','story-puzzle'],
  ['puzzleStep',undefined,'puzzle-step'],['puzzleWrong',undefined,'puzzle-wrong'],['puzzleSolved',undefined,'puzzle-solved'],['npcTrade',undefined,'npc-trade']];
 for(const [kind,storyKind] of story){
  assert.ok(sound.play(kind,{storyKind,eventId:++eid}));advance(20);
 }
 // Cold buffers complete out of order; every distinct semantic clip should play exactly once.
 await settle();
 assert.deepEqual(sources.filter(v=>!v.loop).map(v=>v.buffer.sample).sort(),[...variants.map(v=>v[2]),'tech-riposte',...story.map(v=>v[2])].sort());
 sound.dispose();
});

test('campaign field ambience changes with the map, not just entering battle',async()=>{
 const {sound,sources}=mocks();sound.setEnabled(true);await sound.unlock();await settle();
 sound.setScene('field','frost');await settle();
 sound.setScene('field','docks');await settle();
 sound.setScene('field','mines');await settle();
 sound.setScene('boss','mines');await settle();
 const loops=sources.filter(v=>v.loop);
 assert.deepEqual(loops.map(v=>v.buffer.sample),['ambience-field','ambience-frost','ambience-docks','ambience-mines','ambience-boss']);
 assert.ok(loops.slice(0,-1).every(v=>v.stopped));
 assert.equal(Boolean(loops.at(-1).stopped),false);
 sound.dispose();
});

test('a delayed local weapon asset has one timely fallback, never a delayed duplicate',async()=>{
 const {sound,sources,requests,releaseDelayed}=mocks({delayed:'tech-riposte',fallback:true});
 sound.setEnabled(true);await sound.unlock();await settle();
 assert.equal(sound.play('riposte',{eventId:1,attackId:1,hitConfirmed:false}),true);
 await new Promise(resolve=>setTimeout(resolve,70));
 assert.deepEqual(sources.filter(v=>!v.loop).map(v=>v.buffer.sample),['@fallback']);
 releaseDelayed();await settle();
 assert.deepEqual(sources.filter(v=>!v.loop).map(v=>v.buffer.sample),['@fallback']);
 assert.deepEqual(requests.filter(x=>x==='tech-riposte'),['tech-riposte']);
 sound.dispose();
});

test('a soft background scene transition does not swallow a queued actual attack',async()=>{
 const {sound,sources,releaseDelayed}=mocks({delayed:'tech-riposte'});
 sound.setEnabled(true);await sound.unlock();await settle();
 assert.ok(sound.play('riposte',{eventId:99,attackId:99}));
 sound.setScene('boss');releaseDelayed();
 await settle();
 assert.ok(sources.some(v=>v.buffer.sample==='tech-riposte'&&!v.loop));
 sound.dispose();
});
