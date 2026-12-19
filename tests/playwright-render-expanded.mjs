// Optional standalone Chromium smoke of real UI -> selected renderer.
// FOG_CHECK_WEBGL=1 uses WebGL2 via SwiftShader (otherwise Canvas).
// FOG_RENDER_SHOTS=/some/dir preserves one image for each checked expedition.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
const req=createRequire(import.meta.url);
const {chromium}=req(process.env.FOG_BROWSER_MODULE||'/opt/codex/cua_node/lib/node_modules/playwright-core');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const chromiumBin=resolve(root,'../.fog-browser/chrome-headless-shell-linux64/chrome-headless-shell');
const executablePath=process.env.FOG_CHROMIUM||(existsSync(chromiumBin)?chromiumBin:'/usr/bin/chromium');
const cacheDir=await mkdtemp(join(tmpdir(),'fog8-render-'));
const server=await createServer({root,cacheDir,configFile:false,server:{host:'127.0.0.1',port:0,hmr:false,watch:null},optimizeDeps:{include:['@iuiu-game/sdk','@iuiu-game/ui']}});
let app;
try{
 await server.listen();
 const origin='http://127.0.0.1:'+server.httpServer.address().port;
 const three=process.env.FOG_CHECK_WEBGL==='1';
 app=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage', ...(three?['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']:['--disable-gpu'])]});
 if(process.env.FOG_RENDER_SHOTS)await mkdir(process.env.FOG_RENDER_SHOTS,{recursive:true});
 const page=await app.newPage({viewport:{width:960,height:720}});
 const errors=[],consoleErrors=[];
 if(three)await page.addInitScript(()=>{
   window.__signTextureUploads=[];
   for(const Ctor of [window.WebGLRenderingContext,window.WebGL2RenderingContext]){
     if(!Ctor)continue;
     const original=Ctor.prototype.texImage2D;
     Ctor.prototype.texImage2D=function(...args){
       const image=args.at(-1);
       if(image instanceof HTMLCanvasElement&&image.width===384&&image.height===78){
         window.__signTextureUploads.push(Boolean(this.getParameter(this.UNPACK_FLIP_Y_WEBGL)));
       }
       return Reflect.apply(original,this,args);
     };
   }
 });
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',msg=>{if(msg.type()==='error')consoleErrors.push(msg.text())});
 await page.route(u=>u.origin!==origin, r=>r.abort('blockedbyclient'));
 await page.goto(origin+'/?qa=1&seed=321'+(three?'':'&flat=1'),{waitUntil:'domcontentloaded',timeout:60000});
 console.log('lobby page loaded',three?'WebGL2':'Canvas');
 await page.waitForFunction(()=>typeof window.__fogLanternQA==='function',null,{timeout:95000});
 if(three)await page.waitForFunction(()=>document.querySelector('#world3d').classList.contains('active'),null,{timeout:110000});
 const canv=three?'#world3d':'#world';
 for(const [stage,role,variant] of [['frost','frost','chill'],['docks','trapper','plant'],['mines','lancer','charge'],['grove','frost','chill'],['canal','trapper','plant'],['kiln','lancer','charge']]){
   const pick=(group,id)=>page.locator('#'+group+'Options label').filter({has:page.locator('input[value="'+id+'"]')});
   await pick('map',stage).click({timeout:20000});await pick('role',role).click({timeout:20000});
   await page.locator('#solo').click({timeout:20000});
   await page.waitForFunction(([sel,value])=>document.querySelector(sel).dataset.map===value,[canv,stage],{timeout:18000});
   if(three)assert.equal(await page.locator(canv).getAttribute('data-renderer'),'babylon-webgl2');
   const qa=await page.evaluate(()=>window.__fogLanternQA());
   assert.equal(qa.world.stageId,stage);assert.equal(qa.world.players[qa.localId].roleId,role);
   await page.keyboard.press('q');
   await page.waitForFunction(role=>window.__fogLanternQA().world.events.some(e=>e.kind==='skill'&&e.roleId===role),role,{timeout:5000});
   const used=(await page.evaluate(()=>window.__fogLanternQA())).world.events.find(e=>e.kind==='skill'&&e.roleId===role);
   assert.equal(used.variant,variant);
   if(process.env.FOG_RENDER_SHOTS)await page.screenshot({path:join(process.env.FOG_RENDER_SHOTS,'fog8-'+(three?'3d':'2d')+'-'+stage+'.png')});
   console.log(stage,'renderer map and Q effect verified',role,variant);
   await page.locator('#menuButton').click();
   await page.locator('[data-hub-action="leave"]').click();
   await page.waitForFunction(sel=>document.querySelector(sel).dataset.map==='ruins',canv,{timeout:18000});
 }
 if(three){
   const uploads=await page.evaluate(()=>window.__signTextureUploads);
   assert.ok(uploads.length>0,'Chinese billboard canvas reached the WebGL texture upload');
   assert.ok(uploads.every(Boolean),'Every billboard canvas must upload bottom-up to match plane UVs');
   console.log('Verified upright billboard texture uploads:',uploads.length);
 }
 assert.deepEqual(errors,[]);console.log('No page errors after map switches. Console errors:',consoleErrors.slice(0,3));
}finally{
 await app?.close();await server.close();await rm(cacheDir,{recursive:true,force:true});
}
