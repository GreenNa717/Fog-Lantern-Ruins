import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.FOG_BROWSER_MODULE||'/opt/codex/cua_node/lib/node_modules/playwright-core');
const base=process.env.FOG_URL||'http://127.0.0.1:5589/?qa=1&flat=1';
const browser=await chromium.launch({executablePath:process.env.FOG_CHROMIUM||'/usr/bin/chromium',headless:true,args:[
 '--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'
]});
const errors=[],outside=[],seen=new Set();
async function watch(page){
 await page.addInitScript(()=>{if(!localStorage.getItem('fog-lantern:campaign:v8'))localStorage.setItem('fog-lantern:campaign:v8',JSON.stringify({stage:'classic',role:'keeper'}));if(!localStorage.getItem('fog-lantern:audio:v8'))localStorage.setItem('fog-lantern:audio:v8',JSON.stringify({enabled:false,volume:.58}));});
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{seen.add(new URL(r.url()).pathname);if(!r.url().startsWith('http://127.0.0.1')&&!r.url().startsWith('data:'))outside.push(r.url());});
}
const read=p=>p.evaluate(()=>window.__fogLanternQA());
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function person(page){const q=await read(page);return q.world.players[q.localId];}
async function move(page,x,y,eps=17){
  const started=performance.now();
  while(performance.now()-started<21000){
    const p=await person(page);
    assert.ok(p?.hp>0,'Player lost on route '+x+','+y);
    const dist=Math.hypot(x-p.x,y-p.y);
    if(dist<eps)return;
    const keys=[];
    if(x-p.x>eps*.55)keys.push('d');
    if(p.x-x>eps*.55)keys.push('a');
    if(y-p.y>eps*.55)keys.push('s');
    if(p.y-y>eps*.55)keys.push('w');
    for(const k of keys)await page.keyboard.down(k);
    // Release between steering corrections so busy render workers cannot leave
    // a direction active while an external test waits for the next snapshot.
    await wait(Math.min(180,Math.max(30,Math.floor(dist*2.5))));
    for(const k of keys)await page.keyboard.up(k);
  }
  const p=await person(page);
  assert.ok(Math.hypot(x-p.x,y-p.y)<eps+13,'Route blocked: '+JSON.stringify([p.x,p.y,x,y]));
}
async function use(page){
 // Use button appears only when the character is sufficiently near an interactable.
 await page.locator('#useHint').waitFor({timeout:6000});
 await page.keyboard.press('e');
 await wait(150);
}
async function equip(page,pattern,slot,id){
 await page.getByRole('button',{name:new RegExp(pattern+'.*装备')}).click();
 await page.waitForFunction(([slot,id])=>window.__fogLanternQA().world.players['local-keeper'].eq[slot]===id,[slot,id],{timeout:6500});
}
try{
 if(process.env.FOG_ONLY_MOBILE!=='1'&&process.env.FOG_ONLY_CAMP!=='1'){
  const page=await browser.newPage({viewport:{width:1280,height:790},deviceScaleFactor:1});
  await watch(page);await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof window.__fogLanternQA==='function');
  assert.equal(await page.locator('#host').isDisabled(),true);
  await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--fog-cover').includes('/art/ruins-cover.webp'));
  await wait(300);await page.screenshot({path:'tests/v6-desktop-cover.preview.png'});
  await page.locator('[data-hub-open="progress"]').click();
  await page.locator('nav.fh-tabs [data-hub-page="home"]').click();
  assert.match(await page.locator('[data-fog-hub]').innerText(),/当前流派/);
  await page.locator('nav.fh-tabs [data-hub-page="shop"]').click();
  assert.equal(await page.locator('[data-buy-build="wind"]').isDisabled(),true);
  await page.locator('nav.fh-tabs [data-hub-page="settings"]').click();
  await page.locator('[data-bind-action="jump"]').click();await page.keyboard.press('h');
  assert.match(await page.locator('[data-bind-action="jump"]').innerText(),/H/);
  await page.locator('[data-hub-action="close"]').click();
  assert.equal(await page.locator('[data-hub-open="progress"]').evaluate(e=>e===document.activeElement),true,'close restores opener focus');
  await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>typeof window.__fogLanternQA==='function');
  await page.locator('#solo').click();await page.locator('#hud').waitFor();
  assert.equal((await read(page)).world.version,6);assert.equal(await page.locator('#modeBadge').innerText(),'离线训练');
  await page.keyboard.press('Space');
  await wait(150);assert.equal((await person(page)).jumpHeight,0,'old jump binding no longer fires after remap');
  await page.keyboard.press('h');
  await page.waitForFunction(()=>window.__fogLanternQA().world.players['local-keeper'].jumpHeight>19);
  assert.equal((await person(page)).swings,0,'jump is not an attack');
  await page.locator('#menuButton').click();
  const frozen=(await read(page)).world.tick;await wait(360);assert.equal((await read(page)).world.tick,frozen,'solo Escape menu pauses simulation');
  await page.locator('nav.fh-tabs [data-hub-page="settings"]').click();
  await page.locator('[data-hub-action="reset-bindings"]').click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>window.__fogLanternQA().world.players['local-keeper'].jumpCd<.02);
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>window.__fogLanternQA().world.players['local-keeper'].jumpHeight>19);
  assert.equal((await person(page)).swings,0);
  await page.locator('#soundButton').click();
  await page.waitForFunction(()=>document.getElementById('soundButton').getAttribute('aria-pressed')==='true');
  await page.keyboard.down('j');
  for(const target of [[326,639],[362,596],[402,564]])await move(page,...target);
  await use(page);assert.equal((await read(page)).world.torches[0].lit,true);
  for(const target of [[462,482],[515,411]])await move(page,...target);
  await use(page);assert.equal((await read(page)).world.chest,true);
  await page.keyboard.up('j');
  await page.locator('#bagButton').click();assert.match(await page.locator('#bagStats').innerText(),/离线已暂停/);
  await equip(page,'雾银短刃','weapon','silver');await equip(page,'石纹灯袍','armor','weave');
  assert.equal((await person(page)).maxHp,124);await page.locator('#bagClose').click();
  await page.keyboard.down('j');
  for(const target of [[526,688],[518,902],[522,1015]])await move(page,...target);
  await page.keyboard.press('q');await page.waitForFunction(()=>window.__fogLanternQA().world.players['local-keeper'].skillCd>0);
  await use(page);assert.equal((await read(page)).world.chest2,true);
  console.log('Reached optional southern cache using the expanded map, and cast the Q skill.');
  await page.keyboard.up('j');await page.locator('#bagButton').click();await equip(page,'潮汐镜片','charm','lens');await page.locator('#bagClose').click();
  await page.keyboard.down('j');
  for(const target of [[522,838,24],[524,606,24],[661,391,24],[652,270,54]])await move(page,...target);
  await use(page);
  assert.equal((await read(page)).world.gate,true);
  for(const target of [[654,591,24],[656,840,24],[673,960,22],[923,960,22],[918,509,24],[1062,376,28]])await move(page,...target);
  const p=await person(page);assert.ok(p.x>890);
  await page.locator('#bossHud').waitFor();
  await page.keyboard.press('q');
  await page.waitForFunction(()=>window.__fogLanternQA().world.boss.stage===2,undefined,{timeout:18000});
  await page.screenshot({path:'tests/v5-boss-phase-two.preview.png'});
  await page.waitForFunction(()=>window.__fogLanternQA().world.phase==='won',undefined,{timeout:22000});
  await page.keyboard.up('j');await page.locator('#summary').waitFor();
  assert.equal(await page.locator('#endTitle').innerText(),'雾灯重燃');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('fog-lantern:v5')));
  assert.equal(saved.clears,1);assert.ok(saved.unlocked.includes('core')&&saved.unlocked.includes('lens'));
  await page.screenshot({path:'tests/v5-victory.preview.png'});
  await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>typeof window.__fogLanternQA==='function');
  assert.match(await page.locator('#campaignStat').innerText(),/通关 1 次/);
  await page.locator('[data-hub-open="progress"]').click();
  assert.match(await page.locator('[data-fog-hub]').innerText(),/纵向成长/);
  assert.match(await page.locator('[data-fog-hub]').innerText(),/横向路线/);
  const bank=await page.evaluate(()=>JSON.parse(localStorage.getItem('fog-lantern-v3-camp')));
  assert.ok(bank.wins===1&&bank.xp>=65&&bank.coins>=26,'actual routed win earned progression and shop currency '+JSON.stringify(bank));
  await page.locator('nav.fh-tabs [data-hub-page="shop"]').click();
  await page.locator('[data-buy-build="wind"]').click();
  await page.locator('[data-equip-build="wind"]').click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-lantern-v3-camp')).equipped==='wind');
  const purchased=await page.evaluate(()=>JSON.parse(localStorage.getItem('fog-lantern-v3-camp')));
  assert.equal(purchased.coins,bank.coins-26);
  await page.locator('[data-hub-action="close"]').click();
  await page.locator('#solo').click();
  const personWithBuild=await person(page);
  assert.equal(personWithBuild.build.speed,22);
  assert.equal(personWithBuild.build.hp,(bank.xp>=255?10:6)-8,'apply vertical level bonus and subtract the equipped build’s 8 HP');
  assert.ok(seen.has('/art/ruins-cover.webp'),'cover image actually requested');
  assert.ok([...seen].some(x=>x.startsWith('/audio/')),'locally hosted Web Audio assets requested after opt-in');
  console.log('Desktop: home menu, private coin shop and purchase/equip, unlocks, remapping persists, default Space jump, solo pause, movement, both chests, skill, both shrines, lower crossing, Boss phase 2 and victory, resume after reload, Audio opt-in and cover loaded.');
  await page.close();
 }
 if(process.env.FOG_ONLY_DESKTOP!=='1'&&process.env.FOG_ONLY_CAMP!=='1'){
  const mobile=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  await watch(mobile);await mobile.goto(base,{waitUntil:'domcontentloaded'});await mobile.waitForFunction(()=>typeof window.__fogLanternQA==='function');
  await mobile.screenshot({path:'tests/v6-mobile-cover.preview.png'});
  await mobile.locator('#solo').tap();await mobile.locator('#joystick').waitFor();
  const d=await mobile.locator('#joystick').boundingBox(),client=await mobile.context().newCDPSession(mobile);
  const cx=Math.round(d.x+d.width/2),cy=Math.round(d.y+d.height/2),x=(await person(mobile)).x;
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:cx,y:cy,id:1}]});
  await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:cx+30,y:cy,id:1}]});
  try{await mobile.waitForFunction(x=>window.__fogLanternQA().world.players['local-keeper'].x>x+24,x,{timeout:8500});}
  finally{await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
  let before=(await person(mobile)).swings;
  await mobile.locator('#touchAttack').tap();
  await mobile.waitForFunction(n=>window.__fogLanternQA().world.players['local-keeper'].swings>n,before,{timeout:6500});
  await mobile.locator('#touchJump').tap();
  await mobile.waitForFunction(()=>window.__fogLanternQA().world.events.some(e=>e.kind==='jump'&&e.id==='local-keeper'),undefined,{timeout:9000});
  await mobile.locator('#touchSkill').tap();
  await mobile.waitForFunction(()=>window.__fogLanternQA().world.events.some(e=>e.kind==='skill'&&e.id==='local-keeper'),undefined,{timeout:9000});
  await mobile.locator('#bagButton').tap();await mobile.locator('#items').waitFor();await mobile.locator('#bagClose').tap();
  await mobile.screenshot({path:'tests/v6-mobile-play.preview.png'});
  assert.ok(!await mobile.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'mobile does not overflow');
  console.log('Mobile Chromium: actual touch move, strike, jump, skill, bag pause/open/close, and portrait layout.');
 }
 if(process.env.FOG_ONLY_CAMP==='1'){
   const page=await browser.newPage({viewport:{width:1280,height:790}});
   await watch(page);await page.goto(base,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>typeof window.__fogLanternQA==='function');
   // Isolated synthetic wallet so shop regressions need not replay the entire boss route.
   await page.evaluate(()=>localStorage.setItem('fog-lantern-v3-camp',JSON.stringify({xp:137,coins:38,expeditions:1,wins:1,owned:['scout'],equipped:'scout'})));
   await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>typeof window.__fogLanternQA==='function');
   await page.locator('[data-hub-open="shop"]').click();
   await page.locator('[data-buy-build="wind"]').click();
   await page.locator('[data-equip-build="wind"]').click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-lantern-v3-camp')).equipped==='wind');
   const bank=await page.evaluate(()=>JSON.parse(localStorage.getItem('fog-lantern-v3-camp')));
   assert.equal(bank.coins,12);assert.deepEqual(bank.owned,['scout','wind']);
   await page.screenshot({path:'tests/v6-shop.preview.png'});
   await page.locator('[data-hub-action="close"]').click();await page.locator('#solo').click();
   const p=await person(page);assert.equal(p.maxHp,98);assert.equal(p.build.speed,22);assert.equal(p.build.dash,.22);
   console.log('Shop (isolated test wallet): real browser purchase/equip, 26 coins deducted once, and Lv.2 HP bonus + selected tradeoff applied in next solo run.');
 }
 assert.deepEqual(outside,[],'no external requests in offline play');assert.deepEqual(errors,[]);
} finally {await browser.close();}

