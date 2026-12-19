// Run with FOG_CHROMIUM=/path/to/chromium. Uses a localhost Vite instance and
// the actual trusted Start/mute/keyboard events, no live iuiu calls.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'vite';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.FOG_BROWSER_MODULE||'/opt/codex/cua_node/lib/node_modules/playwright-core');
const server=await createServer({configFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,watch:null},optimizeDeps:{include:['@iuiu-game/sdk','@iuiu-game/ui']}});
await server.listen();
const origin='http://127.0.0.1:'+server.httpServer.address().port;
const browser=await chromium.launch({executablePath:process.env.FOG_CHROMIUM||'/usr/bin/chromium',headless:true,args:[
 '--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-zygote',
 '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows',
]});

try {
 const context=await browser.newContext({viewport:{width:1280,height:840},serviceWorkers:'block'});
 await context.addInitScript(()=>{
   const bytes=new WeakMap(), decoded=new WeakMap(), meters=[];
   const log={started:[],decoded:[],resumes:[],peak:0};
   window.__fogAudioProbe=log;
   const arr=Response.prototype.arrayBuffer;
   Response.prototype.arrayBuffer=async function (...args){
     const a=await arr.apply(this,args), match=this.url.match(/\/audio\/([\w-]+)\.mp3(?:$|\?)/);
     if(match)bytes.set(a,match[1]);return a;
   };
   const resume=AudioContext.prototype.resume;
   AudioContext.prototype.resume=function (...args){
     log.resumes.push(navigator.userActivation.isActive);
     return resume.apply(this,args);
   };
   const decode=AudioContext.prototype.decodeAudioData;
   AudioContext.prototype.decodeAudioData=async function (a,...rest){
     const b=await decode.call(this,a,...rest), label=bytes.get(a);
     if(label){
       decoded.set(b,label);const v=b.getChannelData(0);
       let max=0;for(let i=0;i<v.length;i++)max=Math.max(max,Math.abs(v[i]));
       log.decoded.push({label,max});
     }
     return b;
   };
   const start=AudioBufferSourceNode.prototype.start;
   AudioBufferSourceNode.prototype.start=function (...args){
     const v=start.apply(this,args);
     log.started.push({label:decoded.get(this.buffer)||'@fallback',loop:this.loop,time:this.context.currentTime,state:this.context.state});
     return v;
   };
   const connect=AudioNode.prototype.connect;
   AudioNode.prototype.connect=function (...args){
     const v=connect.apply(this,args);
     if(args[0]===this.context.destination){
       const meter=this.context.createAnalyser();
       connect.call(this,meter);meters.push(meter);
     }
     return v;
   };
   setInterval(()=>{for(const meter of meters){
     const f=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(f);
     for(const n of f)log.peak=Math.max(log.peak,Math.abs(n));
   }},45);
 });
 const errors=[],outside=[];
 function watch(p){
   p.on('request',r=>{if(!r.url().startsWith(origin)&&!r.url().startsWith('data:'))outside.push(r.url());});
   p.on('pageerror',e=>errors.push(e.message));
 }
 const url=origin+'/?qa=1&flat=1';
 const p=await context.newPage();watch(p);
 await p.goto(url,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>typeof window.__fogLanternQA==='function',undefined,{timeout:30000});
 const before=await p.evaluate(()=>window.__fogAudioProbe);
 assert.deepEqual(before.started,[]);assert.deepEqual(before.decoded,[]);assert.deepEqual(before.resumes,[]);
 const map=p.locator('label:has(input[name=stage][value=frost])');
 await map.click({timeout:15000});
 const frost=p.locator('label:has(input[name=role][value=frost])');
 await frost.click({timeout:15000});
 await p.locator('#solo').click({timeout:15000});
 await p.locator('#hud').waitFor();
 await p.waitForFunction(()=>document.querySelector('#soundButton').getAttribute('aria-pressed')==='true',undefined,{timeout:12000});
 await p.waitForFunction(()=>window.__fogAudioProbe.decoded.some(s=>s.label==='skill-frost')&&window.__fogAudioProbe.decoded.some(s=>s.label==='tech-cleave'),undefined,{timeout:12000});
 const boot=await p.evaluate(()=>window.__fogAudioProbe);
 assert.ok(boot.resumes.every(Boolean),'only trusted Start resume allowed');
 const plays=async cue=>{
   try {await p.waitForFunction(cue=>window.__fogAudioProbe.started.some(s=>s.label===cue&&!s.loop&&s.state==='running'),cue,{timeout:8500});}
   catch(e){const probe=await p.evaluate(()=>({logs:window.__fogAudioProbe.started,files:window.__fogAudioProbe.decoded.map(s=>s.label),world:window.__fogLanternQA().world.events.slice(-7),sound:document.querySelector('#soundButton').getAttribute('aria-pressed')}));throw new Error('Missing '+cue+' '+JSON.stringify(probe),{cause:e});}
 };
 const ready=()=>p.waitForFunction(()=>{const q=window.__fogLanternQA(),u=q.world.players[q.localId];return u.cd===0&&u.sweepWind===0&&!u.techMove;},undefined,{timeout:9000});
 await p.keyboard.press('q');
 await plays('skill-frost');
 await ready();await p.keyboard.press('j');
 await plays('sweep');
 await ready();await p.keyboard.press('k');
 await plays('tech-cleave');
 await p.waitForFunction(()=>window.__fogAudioProbe.peak>.002,undefined,{timeout:7000});
 const booted=await p.evaluate(()=>window.__fogAudioProbe);
 for(const name of ['skill-frost','sweep','tech-cleave'])assert.ok(booted.decoded.some(s=>s.label===name&&s.max>.10&&s.max<.75),name+' sample peak should be actual bounded PCM');
 assert.ok(!booted.started.some(s=>s.label.startsWith('hit-')),'test attack at spawn was a miss, no fake impact should sound');
 // The Frost monk stands just east of the actual spawn. Move and talk
 // through the same controls a player uses, not a synthetic game event.
 await p.keyboard.down('d');
 try {
   await p.waitForFunction(()=>{const q=window.__fogLanternQA();return q.world.players[q.localId].x>365;},undefined,{timeout:9000});
 } finally { await p.keyboard.up('d'); }
 await p.locator('#useHint').waitFor({timeout:8500});
 await p.keyboard.press('e');
 await p.waitForFunction(()=>window.__fogLanternQA().world.storyOpen?.kind==='npc',undefined,{timeout:9000});
 await plays('story-talk');
 await p.keyboard.press('Escape');
 await p.locator('#soundButton').click();
 assert.equal(await p.locator('#soundButton').getAttribute('aria-pressed'),'false');
 const muted=await context.newPage();watch(muted);
 await muted.goto(url,{waitUntil:'domcontentloaded'});
 await muted.waitForFunction(()=>typeof window.__fogLanternQA==='function',undefined,{timeout:25000});
 await muted.locator('#solo').click();
 await muted.locator('#hud').waitFor();await muted.keyboard.press('j');
 await muted.waitForFunction(()=>window.__fogLanternQA().world.events.some(e=>e.kind==='sweep'));
 const optout=await muted.evaluate(()=>window.__fogAudioProbe);
 assert.deepEqual(optout.resumes,[]);assert.deepEqual(optout.started,[]);assert.deepEqual(optout.decoded,[]);
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 console.log('真实 Chromium Web Audio：开始前未播放；可信点击开局后立即启声，冰纹 Q、空挥、重斩播放不同本地 PCM，主音轨有增益但无假命中；走到 NPC 并对话有独立提示声，静音跨重开保留。');
} finally {await browser.close();await server.close();}
