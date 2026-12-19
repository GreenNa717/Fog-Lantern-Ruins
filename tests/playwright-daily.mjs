import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createEncounters} from '../src/encounters.js';
import {dailyChallenge} from '../src/daily.js';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.FOG_BROWSER_MODULE||'/opt/codex/cua_node/lib/node_modules/playwright-core');
const url=process.env.FOG_URL||'http://127.0.0.1:5592/?qa=1&flat=1';
if(new URL(url).hostname!=='127.0.0.1')throw new Error('Run this synthetic local acceptance test against loopback Vite.');
const browser=await chromium.launch({executablePath:process.env.FOG_CHROMIUM||'/usr/bin/chromium',headless:true,args:[
  '--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'
]});
const campaign={'fog-lantern:v5':JSON.stringify({clears:8,bestMs:9000,unlocked:['silver','weave','core'],equipped:['silver','weave','core']}),
                'fog-lantern-v3-camp':JSON.stringify({xp:999,coins:200,owned:['guard'],equipped:'guard'})};
const date=new Date('2026-12-18T23:58:00.000Z');
const key='fog-lantern.daily-clear.v1.2026-12-18';
const pb='180000';
const expected=createEncounters(dailyChallenge(date).seed);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const state=page=>page.evaluate(()=>window.__fogLanternQA());
const player=async page=>{const {world,localId}=await state(page);return world.players[localId];};
const errors=[],outside=[];

async function setup(page){
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(target=>/^https?:$/.test(target.protocol)&&target.origin!==new URL(url).origin,route=>{
    outside.push(route.request().url());return route.abort();
  });
  await page.clock.setFixedTime(date);
  await page.goto(url,{waitUntil:'commit',timeout:45000});
  await page.waitForFunction(()=>typeof window.__fogLanternQA==='function').catch(error=>{
    throw new Error('Daily QA entry not loaded: '+errors.join('; ')+'; blocked requests: '+outside.join(', '),{cause:error});
  });
  await page.evaluate(entries=>{for(const [k,v] of Object.entries(entries))localStorage.setItem(k,v);},{...campaign,[key]:pb});
  await page.reload({waitUntil:'commit',timeout:45000});
  await page.waitForFunction(()=>typeof window.__fogLanternQA==='function');
}

async function move(page,x,y,eps=17){
  const started=performance.now();
  while(performance.now()-started<21000){
    const p=await player(page);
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
  const p=await player(page);
  assert.ok(Math.hypot(x-p.x,y-p.y)<eps+13,'Route blocked: '+JSON.stringify([p.x,p.y,x,y]));
}
async function moveAll(page,points){for(const p of points)await move(page,...p);}
async function use(page){
  await page.locator('#useHint').waitFor({timeout:6000});
  await page.keyboard.press('e');await wait(150);
}
async function gear(page,name,slot,id){
  await page.getByRole('button',{name:new RegExp(name+'.*装备')}).click();
  await page.waitForFunction(([slot,id])=>window.__fogLanternQA().world.players['local-keeper'].eq[slot]===id,[slot,id]);
}

try{
  const page=await browser.newPage({viewport:{width:1280,height:790}});
  await setup(page);
  await page.locator('#soloBotTarget').selectOption('4');
  await page.locator('#tabDaily').click();
  assert.match(await page.locator('#dailyInfo').innerText(),/12-18 UTC.*本机最快 3:00\.0/);
  await page.locator('#daily').click();
  const p=await player(page),w=(await state(page)).world;
  assert.equal(w.assisted,false);assert.equal(w.botTarget,0);assert.equal(Object.keys(w.players).length,1);
  assert.equal(p.maxHp,100);assert.deepEqual(p.build,{});assert.deepEqual(p.owned,['ash']);
  assert.deepEqual(w.encounters,expected);
  assert.match(await page.locator('#dailyPace').innerText(),/距最佳剩/);
  if(process.env.FOG_DAILY_SMOKE!=='1'){
    await page.keyboard.down('j');
    await moveAll(page,[[326,639],[362,596],[402,564]]);await use(page);
    assert.equal((await state(page)).world.torches[0].lit,true);
    await moveAll(page,[[462,482],[515,411]]);await use(page);
    assert.equal((await state(page)).world.chest,true);
    console.log('Daily route: west lantern and first cache.');
    await page.keyboard.up('j');await page.locator('#bagButton').click();
    await gear(page,'雾银短刃','weapon','silver');await gear(page,'石纹灯袍','armor','weave');
    await page.locator('#bagClose').click();await page.keyboard.down('j');
    await moveAll(page,[[526,688],[518,902],[522,1015]]);
    await page.keyboard.press('q');await use(page);
    assert.equal((await state(page)).world.chest2,true);
    console.log('Daily route: south cache.');
    await page.keyboard.up('j');await page.locator('#bagButton').click();
    await gear(page,'潮汐镜片','charm','lens');await page.locator('#bagClose').click();
    await page.keyboard.down('j');
    await moveAll(page,[[522,838,24],[524,606,24],[661,391,24],[652,270,54]]);await use(page);
    assert.equal((await state(page)).world.gate,true);
    console.log('Daily route: both lanterns, gate opened.');
    await moveAll(page,[[654,591,24],[656,840,24],[673,960,22],[923,960,22],[918,509,24],[1062,376,28]]);
    await page.locator('#bossHud').waitFor();await page.keyboard.press('q');
    await page.waitForFunction(()=>window.__fogLanternQA().world.phase==='won',undefined,{timeout:25000});
    await page.keyboard.up('j');await page.locator('#summary').waitFor();
    assert.match(await page.locator('#endRank').innerText(),/刷新个人纪录.*已存本机/);
    const result=await page.evaluate(keys=>Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)])),[key,...Object.keys(campaign)]);
    assert.equal(Number(result[key]),(await state(page)).world.clearMs);
    for(const [k,v] of Object.entries(campaign))assert.equal(result[k],v);
    // A run opened before UTC midnight retains its seed on retry, even after midnight.
    await page.clock.setFixedTime(new Date('2026-12-19T00:00:00.000Z'));
    await page.locator('#retry').click();
    assert.deepEqual((await state(page)).world.encounters,expected);
    assert.match(await page.locator('#dailyPace').innerText(),/距最佳剩/);
    console.log('Full daily win: actual keyboard route, persisted PB, campaign unchanged, same-seed retry after UTC midnight.');
  }
  await page.close();
  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await setup(mobile);await mobile.locator('#tabDaily').tap();await mobile.locator('#daily').tap();
  await mobile.locator('#dailyPace').waitFor();
  assert.deepEqual((await state(mobile)).world.encounters,expected);
  assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await mobile.locator('#dailyPace').isVisible(),true);
  assert.equal(await mobile.locator('#joystick').isVisible(),true);
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  console.log('Daily entry, seed, unassisted standard loadout, PB timer and mobile portrait checked. No external requests.');
}finally{await browser.close();}
