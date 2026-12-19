// UI acceptance through the public lobby, keyboard and touch. No game
// mutation through the QA hook and no iuiu account activity.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createServer,preview} from 'vite';
const {chromium}=createRequire(import.meta.url)(process.env.FOG_BROWSER_MODULE||'/opt/codex/cua_node/lib/node_modules/playwright-core');
const built=process.env.FOG_BUILT==='1';
const app=built?await preview({configFile:false,preview:{host:'127.0.0.1',port:0}}):await createServer({configFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,watch:null},optimizeDeps:{include:['@iuiu-game/sdk','@iuiu-game/ui']}});
let browser;
try{
  if(!built)await app.listen();
  const origin='http://127.0.0.1:'+app.httpServer.address().port;
  browser=await chromium.launch({executablePath:process.env.FOG_CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
  const screenshots=process.env.FOG_HUD_SHOTS;
  if(screenshots)await mkdir(screenshots,{recursive:true});
  for(const [device,opts] of [
    ['desktop',{viewport:{width:1280,height:800}}],
    ['portrait',{viewport:{width:320,height:640},isMobile:true,hasTouch:true}],
    ['landscape',{viewport:{width:720,height:400},isMobile:true,hasTouch:true}],
  ]){
    const page=await browser.newPage(opts),errors=[],external=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await page.route('**/*',route=>{
      if(route.request().url().startsWith(origin+'/'))return route.continue();
      external.push(route.request().url());return route.abort();
    });
    await page.addInitScript(()=>localStorage.setItem('fog-lantern:render:v2','flat'));
    await page.goto(origin+'/?qa=1&flat=1',{waitUntil:'domcontentloaded'});
    await page.locator('#mapOptions label:has(input[value="frost"])').click();
    await page.locator('#roleOptions label:has(input[value="frost"])').click();
    await page.locator('#solo').click();
    await page.waitForFunction(()=>document.querySelector('#objective').textContent.includes('守碑人伊温'));
    for(const id of ['health','skillText','objective','menuButton','mapButton','bagButton','soundButton','gfxButton']){
      const el=page.locator('#'+id);
      assert.equal(await el.isVisible(),true,device+'/'+id);
      const box=await el.boundingBox();
      assert.ok(box.x>=0&&box.x+box.width<=opts.viewport.width+.5&&box.y+box.height<=opts.viewport.height+.5,device+'/'+id+' in viewport');
    }
    for(const id of ['attackTip','useHint','touchUse','techReadout'])assert.equal(await page.locator('#'+id).isVisible(),false,device+'/'+id+' initially quiet');
    assert.match(await page.locator('#objective').innerText(),/已点亮 0\/2 盏灯.*还差两条线索/);
    const target=await page.locator('.hud-left').boundingBox(),nav=await page.locator('.hud-buttons').boundingBox();
    assert.ok(target.x+target.width<nav.x,device+' objective does not overlap controls');
    if(device==='desktop')await page.keyboard.press('q');
    else await page.locator('#touchSkill').tap();
    await page.waitForFunction(()=>document.querySelector('#skillText').textContent.includes('秒'));
    const passedNpcNear=()=>{
      const hint=document.querySelector('#useHint');
      return !hint.classList.contains('hidden')&&hint.textContent.includes('守碑人伊温');
    };
    if(device==='desktop'){
      await page.keyboard.down('d');
      try{await page.waitForFunction(passedNpcNear,undefined,{timeout:7500});}
      finally{await page.keyboard.up('d');}
    }else{
      const stick=await page.locator('#joystick').boundingBox();
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:stick.x+stick.width/2+36,y:stick.y+stick.height/2}]});
      try{await page.waitForFunction(passedNpcNear,undefined,{timeout:7500});}
      finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
      assert.equal(await page.locator('#touchUse').isVisible(),true);
    }
    const hint=page.locator('#useHint');
    await hint.waitFor();
    assert.match(await hint.innerText(),/守碑人伊温/);
    const hintBox=await hint.boundingBox(),toastBox=await page.locator('#toast').boundingBox();
    if(toastBox)assert.ok(hintBox.y+hintBox.height<=toastBox.y,device+' contextual prompt and toast do not overlap');
    if(screenshots)await page.screenshot({path:join(screenshots,'雾灯遗迹-v9-战斗-'+device+'.png')});
    if(device==='desktop')await page.keyboard.press('e');
    else await hint.tap();
    await page.locator('#storyModal').waitFor();
    assert.match(await page.locator('#storyTitle').innerText(),/守碑人伊温/);
    await page.locator('#storyClose').click();
    await page.locator('#storyModal').waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('#mapButton').classList.contains('new-journal'));
    assert.match(await page.locator('#objective').innerText(),/去找北塔石碑/);
    await page.locator('#mapButton').click();
    await page.locator('#mapModal').waitFor();
    assert.match(await page.locator('#storyJournal').innerText(),/守碑人伊温/);
    assert.equal(await page.locator('#mapButton').getAttribute('aria-label'),'打开地图与线索');
    if(screenshots&&device==='portrait')await page.screenshot({path:join(screenshots,'雾灯遗迹-v9-地图与线索.png')});
    await page.locator('#mapClose').click();
    await page.locator('#bagButton').click();
    await page.locator('#bag').waitFor();
    await page.locator('#bagClose').click();
    await page.locator('#menuButton').click();
    await page.locator('[data-hub-action="resume"]').waitFor({state:'visible',timeout:5000});
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    await page.close();
  }
  console.log('v9 HUD: desktop keyboard and portrait/landscape joystick through real Frost skill, contextual NPC, named objective, journal badge clear, bag and menu.');
}finally{
  await browser?.close();
  if(built)await new Promise(resolve=>app.httpServer.close(resolve));
  else await app.close();
}
