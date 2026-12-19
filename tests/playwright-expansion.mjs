// Browser acceptance for v8 additions through the public lobby and controls.
// No game-state injection, no external requests, no online room/rank writes.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'vite';
const {chromium}=createRequire(import.meta.url)(process.env.FOG_BROWSER_MODULE||'/opt/codex/cua_node/lib/node_modules/playwright-core');
const app=await createServer({configFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,watch:null},optimizeDeps:{include:['@iuiu-game/sdk','@iuiu-game/ui']}});
let browser;
try{
 await app.listen();
 const origin='http://127.0.0.1:'+app.httpServer.address().port;
 const url=origin+'/?qa=1&flat=1';
 browser=await chromium.launch({executablePath:process.env.FOG_CHROMIUM||'/usr/bin/chromium',headless:true,args:[
   '--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-timer-throttling'
 ]});
 const errors=[],external=[],blocked=[];
 function watch(page){
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('data:'))external.push(r.url());});
   page.on('response',r=>{if(r.status()>=400)blocked.push(r.url()+':'+r.status());});
 }
 async function launch(page){
   await page.addInitScript(()=>{
     localStorage.setItem('fog-lantern:render:v2','flat');
     window.__audibleStarts=0;
     const proto=window.AudioBufferSourceNode?.prototype;
     if(proto){
       const start=proto.start;
       proto.start=function(...args){
         const data=this.buffer?.getChannelData(0);
         if(data?.some(v=>Math.abs(v)>.0005))window.__audibleStarts++;
         return start.apply(this,args);
       };
     }
   });
   watch(page);
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>typeof window.__fogLanternQA==='function');
 }
 const state=p=>p.evaluate(()=>window.__fogLanternQA());
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 await launch(page);
 assert.equal(await page.locator('#mapOptions .campaign-card').count(),3);
 assert.equal(await page.locator('#stageOptions input').count(),4);
 assert.equal(await page.locator('#roleOptions .campaign-card').count(),8);
 assert.equal(await page.locator('#lobbyVolume').inputValue(),'58');
 assert.equal(await page.locator('#lobbyAudio').getAttribute('aria-pressed'),'true');
 await page.locator('#mapOptions label:has(input[value="frost"])').click();
 await page.locator('#roleOptions label:has(input[value="frost"])').click();
 await page.locator('#solo').click();
 await page.locator('#hud').waitFor();
 assert.match(await page.locator('#briefHud').innerText(),/冻钟院.*霜纹术士/);
 const start=await state(page);
 assert.equal(start.world.stageId,'frost');
 assert.equal(start.world.players[start.localId].roleId,'frost');
 assert.ok(start.world.torches[1].x>1780);
 await page.waitForFunction(()=>document.querySelector('#soundButton').getAttribute('aria-pressed')==='true',undefined,{timeout:12000});
 await page.keyboard.press('q');
 await page.waitForFunction(()=>window.__fogLanternQA().world.events.some(e=>e.roleId==='frost'&&e.kind==='skill'),undefined,{timeout:7500});
 await page.waitForFunction(()=>window.__audibleStarts>0,undefined,{timeout:12000});
 await page.keyboard.down('d');
 try{
   await page.waitForFunction(()=>{const q=window.__fogLanternQA(),p=q.world.players[q.localId];return p.x>360;},undefined,{timeout:10000,polling:20});
 }finally{await page.keyboard.up('d');}
 await page.locator('#useHint').waitFor({timeout:5000});
 assert.match(await page.locator('#useHint').innerText(),/伊温/);
 await page.keyboard.press('e');
 await page.locator('#storyModal').waitFor({timeout:6000});
 assert.match(await page.locator('#storyTitle').innerText(),/伊温/);
 const paused=(await state(page)).world.time;
 await page.waitForTimeout(260);
 assert.equal((await state(page)).world.time,paused,'reading does not advance battle or a timed lock');
 await page.locator('#storyClose').click();
 await page.locator('#storyModal').waitFor({state:'hidden'});
 await page.locator('#mapButton').click();
 await page.locator('#mapModal').waitFor();
 assert.match(await page.locator('#mapTitle').innerText(),/冻钟院/);
 assert.match(await page.locator('#storyJournal').innerText(),/伊温/);
 await page.locator('#mapClose').click();
 await page.locator('#mapModal').waitFor({state:'hidden'});
 await page.locator('#soundButton').click();
 assert.equal(await page.locator('#soundButton').getAttribute('aria-pressed'),'false');
 await page.reload({waitUntil:'domcontentloaded'});
 await page.locator('#tabOptions').click();
 await page.locator('#lobbyAudio').waitFor();
 assert.equal(await page.locator('#lobbyAudio').getAttribute('aria-pressed'),'false','explicit opt-out persists');
 await page.close();
 const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await launch(mobile);
 await mobile.locator('#mapOptions label:has(input[value="docks"])').tap();
 await mobile.locator('#roleOptions label:has(input[value="trapper"])').tap();
 await mobile.locator('#solo').tap();
 await mobile.locator('#hud').waitFor();
 assert.match(await mobile.locator('#briefHud').innerText(),/沉潮港.*陷阵工匠/);
 const second=await state(mobile),q=second.world.players[second.localId];
 assert.equal(second.world.stageId,'docks');
 assert.equal(q.roleId,'trapper');
 assert.ok(q.x>3000);
 assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await mobile.locator('#touchSkill').tap();
 await mobile.waitForFunction(()=>window.__fogLanternQA().world.events.some(e=>e.roleId==='trapper'&&e.kind==='skill'),undefined,{timeout:7000});
 assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('v8 browser: desktop 8 professions and 3 large maps, first-click sound, Q, real NPC reading/paused simulation, journal and mute persistence; mobile real dock/trapper selection and Q. No online traffic.');
}finally{
 await browser?.close();
 await app.close();
}
