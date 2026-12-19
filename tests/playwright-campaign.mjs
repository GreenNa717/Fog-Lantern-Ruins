// Offline campaign acceptance using the real lobby, controls and campaign.
// Starts local Vite, blocks external traffic, and only reads the DEV QA snapshot.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'vite';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.FOG_BROWSER_MODULE||'/opt/codex/cua_node/lib/node_modules/playwright-core');
const cd=resolve(root,'../.fog-browser/chrome-headless-shell-linux64/chrome-headless-shell');
const exe=process.env.FOG_CHROMIUM||(existsSync(cd)?cd:'/usr/bin/chromium');
const screenshots=process.env.FOG_CAMPAIGN_SHOTS;
const cacheDir=await mkdtemp(join(tmpdir(),'fog-campaign-vite-'));
const labels={
  stage:{classic:'苔阶',marsh:'湿地',relay:'石庭',siege:'余火'},
  role:{keeper:'守灯人',guardian:'铁壁卫士',ranger:'巡雾游侠',mender:'燃灯医师',frost:'霜纹术士',trapper:'陷阵工匠',lancer:'破阵枪骑',tide:'潮环行者'}
};
const started=state=>state.view==='play'&&state.world.phase==='active';
const read=page=>page.evaluate(()=>window.__fogLanternQA());
const getPlayer=async page=>{const s=await read(page);return s.world.players[s.localId];};
const options=(page,group)=>page.locator('#'+group+'Options');
const inputs=(page,group)=>options(page,group).locator('input[name='+group+']');
const input=(page,group,id)=>inputs(page,group).locator('xpath=self::*[@value="'+id+'"]');
const labelFor=(page,group,id)=>options(page,group).locator('label').filter({has:page.locator('input[value='+id+']')});
const objective=page=>page.locator('#objective').innerText();
const noErrors=[],outside=[],lost=[];
let server,browser,origin;
try{
  server=await createServer({root,configFile:false,cacheDir,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,ws:false,watch:null},optimizeDeps:{include:['@iuiu-game/sdk','@iuiu-game/ui']}});
  await server.listen();
  origin='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await chromium.launch({executablePath:exe,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--no-zygote']});
  if(screenshots)await mkdir(screenshots,{recursive:true});

  async function goLobby(page){
    await page.goto(origin+'/?qa=1&flat=1&seed=321',{waitUntil:'commit',timeout:60000});
    await page.waitForFunction(()=>typeof window.__fogLanternQA==='function',null,{timeout:75000}).catch(error=>{throw new Error('QA entry not loaded: '+noErrors.join('; ')+'; lost sources: '+lost.join('; '),{cause:error});});
    await options(page,'stage').waitFor();
    await options(page,'role').waitFor();
  }
  async function makePage(name,opts){
    const context=await browser.newContext({...opts,serviceWorkers:'block'});
    await context.addInitScript(()=>{if(!localStorage.getItem('fog-lantern:campaign:v8'))localStorage.setItem('fog-lantern:campaign:v8',JSON.stringify({stage:'classic',role:'keeper'}));});
    if(name==='desktop'&&process.env.FOG_CAMPAIGN_WIN==='1')await context.addInitScript(()=>{
      // Legitimate returning-player gear; no active world state is mutated.
      if(!localStorage.getItem('fog-lantern:v5'))localStorage.setItem('fog-lantern:v5',JSON.stringify({clears:2,bestMs:93000,unlocked:['ash','silver','weave','lens'],equipped:['silver','weave','lens']}));
    });
    await context.route(target=>/^https?:$/.test(target.protocol)&&target.origin!==origin,route=>{
      outside.push(route.request().url());return route.abort('blockedbyclient');
    });
    await context.routeWebSocket(target=>target.origin!==origin.replace(/^http/,'ws'),socket=>{
      if(new URL(socket.url()).hostname!=='127.0.0.1')outside.push(socket.url());
      socket.close();
    });
    const page=await context.newPage();
    page.on('pageerror',e=>noErrors.push(name+': '+e.message));
    page.on('response',res=>{if(res.status()>=400&&res.url().startsWith(origin))lost.push(res.status()+' '+res.url());});
    await goLobby(page);
    return page;
  }
  async function inspectLobby(page,{mobile=false}={}){
    for(const group of ['stage','role']){
      assert.deepEqual(await inputs(page,group).evaluateAll(nodes=>nodes.map(node=>node.value)),Object.keys(labels[group]),group+' choices are listed in order');
      for(const id of Object.keys(labels[group])){
        const card=labelFor(page,group,id);
        assert.equal(await card.count(),1,group+'/'+id+' has exactly one tappable, labeled card');
        assert.equal(await card.isVisible(),true,group+'/'+id+' without a hidden second screen');
        const cardText=(await card.innerText()).trim();
        if(labels[group][id])assert.ok(cardText.includes(labels[group][id]),group+'/'+id+' displays its stage title');
        assert.ok(cardText.length>=4,group+'/'+id+' has human-readable display text');
      }
    }
    assert.equal(await input(page,'stage','classic').isChecked(),true);
    assert.equal(await input(page,'role','keeper').isChecked(),true);
    const layout=await page.evaluate(()=>({screen:innerWidth,root:document.documentElement.scrollWidth,lobby:document.querySelector('#lobby').scrollWidth,height:innerHeight,stage:document.querySelector('#stageOptions').getBoundingClientRect().top,role:document.querySelector('#roleOptions').getBoundingClientRect().top,go:document.querySelector('#solo').getBoundingClientRect().top}));
    assert.ok(layout.root<=layout.screen+1&&layout.lobby<=layout.screen+1,'no horizontal page overflow: '+JSON.stringify(layout));
    assert.ok(layout.stage>=0&&layout.stage<layout.height,'chapter selector starts in first viewport');
    assert.ok(layout.role>=0&&layout.role<layout.height&&(!mobile?layout.go<layout.height:layout.go>layout.role),'role selector and start button visible in first viewport: '+JSON.stringify({mobile,...layout}));
    return layout;
  }
  async function assertRun(page,stage,role){
    await page.waitForFunction(({stage,role})=>{
      const s=window.__fogLanternQA?.();
      return s?.view==='play'&&s.world.phase==='active'&&s.world.stageId===stage&&s.world.players[s.localId]?.roleId===role;
    },{stage,role},{timeout:10000});
    const s=await read(page);
    assert.ok(started(s));
    assert.equal(s.world.mode,'offline');
    assert.equal(s.world.stageId,stage);
    assert.equal(s.world.players[s.localId].roleId,role);
    assert.ok(await page.locator('#hud').isVisible());
    return s;
  }
  async function move(page,x,y,eps=19,timeout=21000){
    const until=performance.now()+timeout;
    while(performance.now()<until){
      const p=await getPlayer(page),d=Math.hypot(x-p.x,y-p.y);
      assert.ok(p?.hp>0,'Player down before target '+JSON.stringify([x,y,p?.x,p?.y]));
      if(d<eps)return;
      const keys=[];
      if(x-p.x>eps*.51)keys.push('d');
      if(p.x-x>eps*.51)keys.push('a');
      if(y-p.y>eps*.51)keys.push('s');
      if(p.y-y>eps*.51)keys.push('w');
      for(const k of keys)await page.keyboard.down(k);
      await wait(Math.min(190,Math.max(30,Math.floor(d*2.4))));
      for(const k of keys)await page.keyboard.up(k);
    }
    const p=await getPlayer(page);
    assert.ok(Math.hypot(x-p.x,y-p.y)<eps+12,'Route blocked: '+JSON.stringify([p.x,p.y,x,y]));
  }
  async function use(page){await page.locator('#useHint').waitFor({timeout:5000});await page.keyboard.press('e');await wait(125);}
  async function clearMarsh(page){
    const s=await read(page);
    assert.equal(s.world.stageId,'marsh');
    assert.equal(s.world.torches.length,2);
    await page.keyboard.down('j');
    try{
      await move(page,522,1012);await use(page);
      await page.waitForFunction(()=>window.__fogLanternQA().world.chest2,null,{timeout:4000});
      for(const [i,target] of s.world.torches.entries()){
        if(i===1)await move(page,549,969);
        await move(page,target.x,target.y,22);await use(page);
        await page.waitForFunction(i=>window.__fogLanternQA().world.torches[i].lit,i,{timeout:4000});
      }
      await page.waitForFunction(()=>window.__fogLanternQA().world.gate,null,{timeout:5000});
      await move(page,718,961,21);await move(page,936,961,24);
      const b=(await read(page)).world.boss;
      await move(page,b.x-70,b.y,22);
      await page.locator('#bossHud').waitFor({timeout:6500});
      const until=performance.now()+34000;
      while(performance.now()<until){
        const w=(await read(page)).world;
        if(w.phase==='won')break;
        assert.equal(w.phase,'active','survive until boss is defeated');
        await page.keyboard.press('q');
        await wait(450);
      }
    }finally{await page.keyboard.up('j');}
    await page.waitForFunction(()=>window.__fogLanternQA().world.phase==='won',null,{timeout:5000});
    await page.locator('#summary').waitFor({timeout:5000});
    assert.ok((await read(page)).world.clearMs>0,'clear resulted from played run');
  }

  const desktop=await makePage('desktop',{viewport:{width:1280,height:800}});
  const desktopLayout=await inspectLobby(desktop);
  if(screenshots)await desktop.screenshot({path:join(screenshots,'campaign-desktop.png')});
  await input(desktop,'stage','classic').focus();
  await desktop.keyboard.press('ArrowRight');
  assert.equal(await input(desktop,'stage','marsh').isChecked(),true,'native chapter radio keyboard navigation');
  await input(desktop,'role','keeper').focus();
  await desktop.keyboard.press('ArrowRight');await desktop.keyboard.press('ArrowRight');
  assert.equal(await input(desktop,'role','ranger').isChecked(),true,'native role radio keyboard navigation');

  await desktop.locator('#solo').click();
  const marsh=await assertRun(desktop,'marsh','ranger');
  const marshObjective=await objective(desktop);
  assert.match(marshObjective,/开启回音藏匣/);
  assert.match(await desktop.locator('#briefHud').innerText(),/湿地.*巡雾游侠/);
  assert.equal(await desktop.locator('#skillName').innerText(),'穿雾箭');
  assert.ok(marsh.world.torches.some(t=>t.y>900),'marsh state has wetland objectives, not a label-only switch');
  assert.ok(marsh.world.players[marsh.localId].y>750,'marsh moved the spawn to wetland');
  await desktop.keyboard.press('q');
  await desktop.waitForFunction(()=>{const {world,localId}=window.__fogLanternQA();return world.players[localId].skillCd>0&&world.events.some(event=>event.kind==='skill'&&event.roleId==='ranger');},null,{timeout:5000});
  if(process.env.FOG_CAMPAIGN_WIN==='1'){
    await clearMarsh(desktop);
    assert.ok(Number(await desktop.evaluate(()=>localStorage.getItem('fog-lantern:stage-clear:v7:marsh')))>0);
    assert.equal(await desktop.locator('#retry').isVisible(),true);
    if(process.env.FOG_CAMPAIGN_REPLAY==='1'){
      await desktop.locator('#retry').click();
      await assertRun(desktop,'marsh','ranger');
      await clearMarsh(desktop);
      console.log('Same-stage, same-career retry also cleared.');
    }
    assert.equal(await desktop.locator('#nextStage').isVisible(),true);
    await desktop.locator('#nextStage').click();
    await assertRun(desktop,'relay','ranger');
    assert.notEqual(await objective(desktop),marshObjective,'next stage shows its own objective');
    console.log('Real Marsh clear and Next Stage retained the selected Ranger.');
  }
  await desktop.locator('#menuButton').click();
  await desktop.locator('[data-hub-action=leave]').click();
  await desktop.locator('#lobby').waitFor({timeout:10000});
  if(process.env.FOG_CAMPAIGN_WIN==='1')assert.ok(await labelFor(desktop,'stage','marsh').getByText('已通关',{exact:true}).isVisible());
  await labelFor(desktop,'stage','siege').click();
  await labelFor(desktop,'role','guardian').click();
  await desktop.locator('#soloBotTarget').selectOption('4');
  await desktop.locator('#tabDaily').click();
  await desktop.locator('#daily').click();
  const trial=await assertRun(desktop,'classic','keeper');
  assert.equal(trial.world.botTarget,0,'Daily explicitly opts out of lobby AI');
  assert.equal(Object.keys(trial.world.players).length,1);
  assert.deepEqual(trial.world.players[trial.localId].owned,['ash']);
  assert.equal(trial.world.players[trial.localId].maxHp,100);
  assert.ok(await desktop.locator('#dailyPace').isVisible());
  await desktop.close();

  const mobile=await makePage('mobile',{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const mobileLayout=await inspectLobby(mobile,{mobile:true});
  if(screenshots)await mobile.screenshot({path:join(screenshots,'campaign-mobile.png')});
  await labelFor(mobile,'stage','relay').tap();
  await labelFor(mobile,'role','mender').tap();
  assert.equal(await input(mobile,'stage','relay').isChecked(),true);
  assert.equal(await input(mobile,'role','mender').isChecked(),true);
  await mobile.locator('#solo').tap();
  await assertRun(mobile,'relay','mender');
  assert.notEqual(await objective(mobile),marshObjective,'relay objective differs from marsh');
  assert.ok(await mobile.locator('#joystick').isVisible());
  assert.match(await mobile.locator('#briefHud').innerText(),/石庭.*燃灯医师/);
  assert.match(await mobile.locator('#touchSkill').getAttribute('aria-label'),/灯焰疗愈/);
  await mobile.locator('#touchSkill').tap();
  await mobile.waitForFunction(()=>window.__fogLanternQA().world.events.some(e=>e.kind==='skill'&&e.roleId==='mender'),null,{timeout:7500});
  console.log('Desktop and phone:',JSON.stringify({desktop:desktopLayout,mobile:mobileLayout}));
  assert.deepEqual(noErrors,[],'no browser script errors');
  assert.deepEqual(lost,[],'all local resources load');
  assert.deepEqual(outside,[],'no service requests; this is an offline acceptance run');
  console.log('PASS: four labeled stages and careers on each screen; keyboard/touch launch, genuine stage and character state, Daily isolated.');
}finally{
  try{await browser?.close();}finally{await server?.close();await rm(cacheDir,{recursive:true,force:true});}
}
