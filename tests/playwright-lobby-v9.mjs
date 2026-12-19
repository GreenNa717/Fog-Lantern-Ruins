import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {preview} from 'vite';
const {chromium}=createRequire(import.meta.url)(process.env.FOG_BROWSER_MODULE||'/opt/codex/cua_node/lib/node_modules/playwright-core');
const app=await preview({configFile:false,preview:{host:'127.0.0.1',port:0}});
const base='http://127.0.0.1:'+app.httpServer.address().port;
const resultPath=process.env.FOG_SCREENSHOTS;
const errors=[],failed=[];
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.FOG_CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 if(resultPath)await mkdir(resultPath,{recursive:true});
 for(const [width,height] of [[320,640],[390,844],[1366,768]]){
  const mobile=width<600;
  const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400)failed.push(r.status()+' '+r.url())});
  await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
  await page.addInitScript(()=>localStorage.setItem('fog-lantern:render:v2','flat'));
  await page.goto(base);
  await page.locator('#mapOptions .map-face').first().waitFor();
  assert.equal(await page.locator('#mapOptions .map-card-art').count(),3);
  assert.equal(await page.evaluate(async()=>{
   const art=[...document.querySelectorAll('.map-card-art')];
   return (await Promise.all(art.map(el=> {
    const url=getComputedStyle(el).backgroundImage.match(/url\("(data:image\/webp;base64,[^"]+)"\)/)?.[1];
    if(!url)return false;
    const img=new Image();img.src=url;return img.decode().then(()=>img.width>=300,()=>false);
   }))).every(Boolean);
  }),true,'all three actual WebP scene captures decode');
  const maps=await page.locator('.featured-maps').boundingBox();
  assert.ok(maps.y+maps.height<height-55,'three full map cards above the fold');
  await page.locator('#mapOptions label:has(input[value=frost])').click();
  const frost=page.locator('#roleOptions label:has(input[value=frost])');
  await frost.click();
  assert.equal(await page.locator('#roleDemo').getAttribute('data-role'),'frost');
  assert.match(await page.locator('#campaignSelection').innerText(),/霜纹封路.*先在远处铺冰/s);
  assert.match(await page.locator('#soloSummary').innerText(),/冻钟院 · 霜纹术士/);
  assert.equal(await frost.locator('input').isChecked(),true);
  if(mobile){
   const button=await page.locator('#solo').boundingBox();
   assert.ok(button.y+button.height<=height,'mobile action fully in viewport');
   assert.ok(button.height>=44,'touch target');
  }
  if(resultPath&&width!==320){
   await page.locator('#lobby').evaluate(el=>el.scrollTop=0);
   await page.screenshot({path:resultPath+(mobile?'/雾灯遗迹-v9-手机.png':'/雾灯遗迹-v9-电脑.png')});
  }
  await page.locator('#friendShortcut').click();
  assert.equal(await page.locator('#codeInput').evaluate(el=>el===document.activeElement),true);
  await page.locator('#tabSolo').click();
  assert.equal(await page.locator('#stageOptions').isVisible(),false);
  await page.locator('.legacy-maps summary').click();
  await page.locator('#stageOptions .campaign-card').first().click();
  assert.match(await page.locator('#soloSummary').innerText(),/苔阶.*霜纹术士/);
  await page.locator('#mapOptions label:has(input[value=frost])').click();
  await page.locator('#solo').click();
  await page.locator('#hud').waitFor();
  assert.match(await page.locator('#briefHud').textContent(),/冻钟院.*霜纹术士/);
  assert.match(await page.locator('#objective').textContent(),/线索|伊温|盏灯/);
  assert.equal(await page.locator('#lobby').isVisible(),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.close();
 }
 assert.deepEqual(errors,[]);
 assert.deepEqual(failed,[]);
 console.log('v9 built lobby passed at 320×640 / 390×844 / 1366×768: artwork, role, launch, invite focus, legacy stage, first objective.');
}finally{
 await browser?.close();
 await new Promise(resolve=>app.httpServer.close(resolve));
}
