// Test the real lobby routes, without contacting iuiu.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {createServer,preview} from 'vite';
const {chromium}=createRequire(import.meta.url)(process.env.FOG_BROWSER_MODULE||'/opt/codex/cua_node/lib/node_modules/playwright-core');
const built=process.env.FOG_BUILT==='1';
const app=built?await preview({configFile:false,preview:{host:'127.0.0.1',port:0}}):await createServer({configFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,watch:null}});
const shots=process.env.FOG_SHOTS;
let browser;
const errors=[],failed=[];
try{
 if(!built)await app.listen();
 const base='http://127.0.0.1:'+app.httpServer.address().port;
 if(shots)await mkdir(shots,{recursive:true});
 browser=await chromium.launch({executablePath:process.env.FOG_CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 for(const [width,height,touch] of [[1366,768,false],[768,980,false],[320,640,true],[390,844,true],[720,400,true]]){
   const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch});
   page.on('pageerror',e=>errors.push(e.stack));
   page.on('response',r=>{if(r.status()>=400)failed.push(r.status()+' '+r.url());});
   await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
   await page.addInitScript(()=>localStorage.setItem('fog-lantern:render:v2','flat'));
   await page.goto(base+'/?qa=1&flat=1');
   const loc=q=>page.locator(q);
   const visible=async(q,on)=>assert.equal(await loc(q).isVisible(),on,q+' @'+width);
   await loc('#mapOptions label').first().waitFor();
   await visible('#campSolo',true);
   for(const mode of ['Party','Daily','Options'])await visible('#camp'+mode,false);
   assert.equal(await loc('#campTabs [aria-selected=true]').count(),1);
   assert.equal(await loc('#mapOptions label').count(),6);
   assert.equal(await loc('#roleOptions label').count(),8);
   assert.ok(await page.evaluate(()=>document.querySelector('#lobby').scrollWidth<=innerWidth),'no horizontal scroll @'+width);
   const launch=await loc('#solo').boundingBox();
   if(width<=650)assert.ok(launch.y+launch.height<=height&&launch.height>=44,'constant mobile launch @'+width);
   if(width>=1000){
     const overview=await loc('.camp-hero').boundingBox(),loadout=await loc('.loadout-column').boundingBox();
     assert.ok(overview.x+overview.width<loadout.x&&Math.abs(overview.y-loadout.y)<4,'aligned desktop regions');
   }
   if(shots)await page.screenshot({path:shots+'/solo-'+width+'.png'});
   if(!touch){
     await loc('#tabSolo').focus();await page.keyboard.press('ArrowRight');
     assert.equal(await loc('#tabParty').evaluate(x=>x===document.activeElement),true);
     await visible('#campParty',true);
     await page.keyboard.press('Home');await visible('#campSolo',true);
   }
   await loc('#friendShortcut').click();
   await visible('#campParty',true);await visible('#solo',false);
   assert.equal(await loc('#codeInput').evaluate(x=>x===document.activeElement),true);
   assert.equal(await loc('#host').isDisabled(),true,'offline build should not make a network connection');
   await loc('#botTarget').selectOption('4');
   assert.equal(await loc('#soloBotTarget').inputValue(),'0','co-op AI setting does not leak into solo');
   if(shots&&width===1366){await loc('#codeInput').blur();await page.screenshot({path:shots+'/party.png'});}
   await loc('#tabDaily').click();
   await visible('#campDaily',true);await visible('#campParty',false);
   assert.match(await loc('#dailyInfo').innerText(),/UTC/);
   await loc('#tabOptions').click();await visible('#campOptions',true);
   assert.equal(await loc('#lobbyAudio').getAttribute('aria-pressed'),'true');
   await loc('#lobbyAudio').click();
   assert.equal(await loc('#lobbyAudio').getAttribute('aria-pressed'),'false');
   await loc('#campBindings').click();
   await loc('.fog-hub').waitFor();
   assert.match(await loc('#fog-hub-title').innerText(),/设置/);
   await locatorClose();
   assert.equal(await loc('#campBindings').evaluate(el=>document.activeElement===el),true);
   await loc('#tabSolo').click();
   const map=width===1366?['grove','鸦林']:width===768?['canal','镜渠']:['kiln','赤炉'];
   const expected=new RegExp(map[1]+'.*破阵枪骑');
   await loc('#mapOptions label:has(input[value='+map[0]+'])').click();
   await loc('#roleOptions label:has(input[value=lancer])').click();
   assert.match(await loc('#soloSummary').innerText(),expected);
   assert.match(await loc('#campaignSelection').innerText(),/裂阵突贯/);
   await loc('#solo').click();await loc('#hud').waitFor();
   assert.match(await loc('#briefHud').textContent(),expected);
   await visible('#lobby',false);
   assert.match(await loc('#objective').innerText(),/线索 0\/2[\s\S]+问/);
   await loc('#menuButton').click();await loc('[data-hub-action=leave]').click();
   await loc('#campSolo').waitFor();
   assert.match(await loc('#soloSummary').innerText(),expected);
   await loc('#tabDaily').click();await loc('#daily').click();
   await loc('#hud').waitFor();
   assert.match(await loc('#modeBadge').innerText(),/每日试炼/);
   if(!built){const q=await page.evaluate(()=>window.__fogLanternQA());assert.equal(q.world.botTarget,0);}
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('fog-lantern:audio:v8')).enabled===false),true);
   await page.close();
   async function locatorClose(){await loc('[data-hub-action=close]').click();await loc('.fog-hub').waitFor({state:'hidden'});}
 }
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 console.log('Camp lobby verified: five viewports, distinct modes, keyboard navigation, invite focus, settings, selected solo and daily launches.');
}finally{
 await browser?.close();
 if(built)await new Promise(resolve=>app.httpServer.close(resolve));else await app.close();
}
