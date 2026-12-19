// Real standalone lobby + keyboard/Q check for the new role variants.
// Only queries the DEV world snapshot; no gameplay state is injected.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'vite';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.FOG_BROWSER_MODULE||'/opt/codex/cua_node/lib/node_modules/playwright-core');
const localBrowser=resolve(root,'../.fog-browser/chrome-headless-shell-linux64/chrome-headless-shell');
const executablePath=process.env.FOG_CHROMIUM||(existsSync(localBrowser)?localBrowser:'/usr/bin/chromium');
const cacheDir=await mkdtemp(join(tmpdir(),'fog-role-smoke-'));
let server,browser;
const errors=[],outside=[];
try{
 server=await createServer({root,configFile:false,cacheDir,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,ws:false,watch:null},optimizeDeps:{include:['@iuiu-game/sdk','@iuiu-game/ui']}});
 await server.listen();
 const origin='http://127.0.0.1:'+server.httpServer.address().port;
 browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-timer-throttling','--no-zygote']});
 const context=await browser.newContext({viewport:{width:1280,height:850},serviceWorkers:'block'});
 await context.route(url=>/^https?:$/.test(url.protocol)&&url.origin!==origin,route=>{
  outside.push(route.request().url());return route.abort();
 });
 await context.routeWebSocket(url=>url.hostname!=='127.0.0.1',socket=>{
  outside.push(socket.url());socket.close();
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/?qa=1&flat=1&seed=82',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__fogLanternQA==='function',null,{timeout:60000});
 const read=()=>page.evaluate(()=>window.__fogLanternQA());
 const roleInput=id=>page.locator('#roleOptions input[name=role][value='+id+']');
 assert.equal(await page.locator('#roleOptions input[name=role]').count(),8);
 const beforeRoles=await page.locator('#roleOptions label').allTextContents();
 for(const name of ['霜纹术士','陷阵工匠','破阵枪骑','潮环行者'])assert.ok(beforeRoles.some(t=>t.includes(name)));

 async function selectedRadio(el){
  // Switch an actual native radio, including previously collapsed selectable rows.
  const details=el.locator('xpath=ancestor::details[1]');
  if(await details.count()&&!await details.evaluate(node=>node.open))await details.locator('summary').first().click();
  await el.focus();
  await page.keyboard.press('Space');
  assert.equal(await el.isChecked(),true);
 }

 for(const [role,variant,name] of [['frost','chill','霜纹封路'],['trapper','plant','雾雷地雷'],['lancer','charge','裂阵突贯'],['tide','pull','潮环牵引']]){
  if((await read()).view==='play'){
   await page.keyboard.press('Escape');
   const leave=page.locator('[data-hub-action=leave]');
   await leave.focus();await page.keyboard.press('Enter');
  }
  await selectedRadio(page.locator('input[name=stage][value=classic]'));
  await selectedRadio(roleInput(role));
  const start=page.locator('#solo');await start.focus();await page.keyboard.press('Enter');
  await page.waitForFunction(role=>{
   const q=window.__fogLanternQA();return q.view==='play'&&q.world.players[q.localId]?.roleId===role;
  },role,{timeout:12000});
  assert.equal((await page.locator('#skillName').innerText()).trim(),name);
  // A real Right step establishes a reproducible direction; Q is the actual key.
  await page.keyboard.down('d');await wait(95);await page.keyboard.up('d');
  const q0=await read(),p0=q0.world.players[q0.localId];
  await page.keyboard.press('q');
  await page.waitForFunction(([role,variant])=>window.__fogLanternQA().world.events.some(e=>e.kind==='skill'&&e.roleId===role&&e.variant===variant),[role,variant],{timeout:12000});
  const q=await read(),s=q.world, p=s.players[q.localId], e=s.events.find(e=>e.kind==='skill'&&e.roleId===role&&e.variant===variant);
  assert.ok(p.hp>0&&p.skillCd>0,role+' skill enters cooldown');
  if(role==='trapper'){
   assert.equal(s.roleTraps.length,1);assert.ok(s.roleTraps[0].armedAt>s.roleTraps[0].expiresAt-8&&s.roleTraps[0].x===e.x);
  }else if(role==='lancer'){
   assert.ok(p.x-p0.x>100,'lancer actually moves, not an animation only');
   assert.equal(p.x,e.tx);
  }else{
   assert.ok(e.x-p0.x>90&&e.r>80,role+' projects an aimed area');
  }
 }
 assert.deepEqual(errors,[]);
 assert.deepEqual(outside,[]);
 console.log('Eight roles visible. Real offline keyboard input cast frost, mine, lance and tide; role HUD, cooldown, area/placement and movement verified. No external traffic.');
}finally{
 if(browser)await browser.close();
 if(server)await server.close();
 await rm(cacheDir,{recursive:true,force:true});
}
