// Browser integration against an intercepted edge fixture. No real iuiu
// account, room, storage, ranking or network request is created by this test.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {createServer} from 'vite';
import {createRoomEdge} from './fixtures/room-edge.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.FOG_BROWSER_MODULE||'/opt/codex/cua_node/lib/node_modules/playwright-core');
const cacheDir=await mkdtemp(join(tmpdir(),'fog-room-vite-'));
let app,browser;
try{
  app=await createServer({configFile:false,cacheDir,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,ws:false,watch:null},optimizeDeps:{include:['@iuiu-game/sdk','@iuiu-game/ui']}});
  await app.listen();
  const address=app.httpServer.address();
  const origin='http://127.0.0.1:'+address.port;
  const base=origin+'/?qa=1&flat=1';
  const fixture=createRoomEdge(origin);
  browser=await chromium.launch({executablePath:process.env.FOG_CHROMIUM||'/usr/bin/chromium',headless:true,args:[
    '--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-timer-throttling',
    '--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--no-zygote'
  ]});
  const errors=[];
  async function makePage(name){
    const context=await browser.newContext({viewport:{width:1120,height:800},serviceWorkers:'block'});
    await fixture.install(context);
    const page=await context.newPage();
    page.on('pageerror',error=>errors.push(name+': '+error.message));
    await page.goto(base,{waitUntil:'commit',timeout:60000});
    await page.waitForFunction(()=>typeof window.__fogLanternQA==='function',null,{timeout:60000});
    return page;
  }
  const state=page=>page.evaluate(()=>window.__fogLanternQA());
  async function until(fn,timeout=12000,hint='condition did not become true'){
    const start=Date.now();
    while(Date.now()-start<timeout){
      if(await fn())return;
      await sleep(35);
    }
    throw new Error(hint);
  }
  async function waitView(page,view,timeout=12000){
    await page.waitForFunction(view=>window.__fogLanternQA().view===view,view,{timeout});
  }
  async function showLobbyFields(page,field){
    if(await page.locator(field).isVisible())return;
    await page.locator('#tabParty').click();
    await page.locator(field).waitFor({state:'visible'});
  }
  const host=await makePage('host'),guest=await makePage('guest');
  await showLobbyFields(host,'#nameInput');
  await host.locator('#nameInput').fill('琥珀灯');
  await host.locator('#host').click();
  await waitView(host,'waiting');
  const cached=fixture.measurements;
  await until(()=>cached.creations.length===1,12000,'new fixture room not observed');
  const {code,options}=cached.creations[0];
  await host.waitForFunction(code=>document.querySelector('#copyCode').textContent.trim()===code,code);
  assert.equal(options.maxPlayers,4);
  assert.equal(options.isPublic,false);
  assert.equal(options.initialState.fogLantern.botTarget,0);
  assert.equal(await host.locator('#roomStart').isDisabled(),true,'one human cannot launch ranked');
  await host.context().grantPermissions(['clipboard-read','clipboard-write'],{origin});
  await host.locator('#shareInvite').click();
  const invite=await host.evaluate(()=>navigator.clipboard.readText());
  assert.match(invite,/https:\/\/11i\.xyz\/greenna717\/fog-lantern-ruins/);
  assert.ok(invite.includes(code),'invite includes the active room code');
  await showLobbyFields(guest,'#nameInput');
  await guest.locator('#nameInput').fill('青苔灯');
  await guest.locator('#codeInput').fill(code);
  await guest.locator('#join').click();
  await guest.locator('#copyCode').waitFor();
  await until(async()=>!(await host.locator('#roomStart').isDisabled()),12000,'two-human roster did not unlock launch');
  assert.equal(await host.locator('#roomRoster .room-member').count(),2);
  await until(async()=>await guest.locator('#roomRoster .room-member').count()===2,12000,'guest roster did not show both humans');
  assert.equal(new Set(cached.guests.map(p=>p.id)).size,2,'separate sessions and identities');
  const hostId=(await state(host)).localId,guestId=(await state(guest)).localId;
  assert.notEqual(hostId,guestId);
  await host.locator('#roomStart').click();
  await Promise.all([waitView(host,'play'),waitView(guest,'play')]);
  await until(()=>cached.runs.length===2,12000,'both humans must independently register this ranked run');
  assert.deepEqual(cached.runs.map(r=>r.player).sort(),[hostId,guestId].sort());

  let before=(await state(host)).world.players[guestId].x;
  await guest.keyboard.down('d');
  await until(async()=>(await state(host)).world.players[guestId]?.x>before+15,12000,'guest movement did not reach authoritative host');
  await guest.keyboard.up('d');
  await guest.keyboard.press('Space');
  await until(async()=>(await state(host)).world.players[guestId]?.jumpHeight>15,2500,'guest jump did not reach authoritative host');

  const beforeReconnect=(await state(guest)).world.tick;
  await fixture.interrupt(code,guestId);
  await guest.waitForFunction(()=>document.querySelector('#toast').textContent.includes('重新连接'));
  await until(()=>cached.sockets.filter(s=>s.code===code&&s.id===guestId).length===2,14000,'SDK did not reopen the interrupted socket');
  await guest.waitForFunction(t=>window.__fogLanternQA().world.tick>t+70,beforeReconnect);
  assert.equal((await state(guest)).localId,guestId);
  assert.equal(cached.guests.length,2,'reconnect should reuse the original session');
  before=(await state(host)).world.players[guestId].x;
  await guest.keyboard.down('d');
  await until(async()=>(await state(host)).world.players[guestId]?.x>before+15,12000,'guest movement broken after reconnect');
  await guest.keyboard.up('d');
  console.log('Room flow: 2 browser contexts independently created/joined, started, sent real movement/jump, restored the interrupted guest socket and sent movement again.');

  if(process.env.FOG_SKIP_WIPE!=='1'){
    async function move(page,targets){
      const id=(await state(page)).localId;
      let pressed=new Set(),last;
      try{
        for(const [x,y] of targets){
          await until(async()=>{
            const q=await state(host),p=q.world.players[id];
            assert.ok(p,'expected an authoritative player');
            last=[Math.round(p.x),Math.round(p.y),p.hp];
            if(p.hp<=0||Math.hypot(x-p.x,y-p.y)<42)return true;
            const active=new Set();
            if(x-p.x>25)active.add('d');if(p.x-x>25)active.add('a');
            if(y-p.y>25)active.add('s');if(p.y-y>25)active.add('w');
            for(const k of pressed)if(!active.has(k))await page.keyboard.up(k);
            for(const k of active)if(!pressed.has(k))await page.keyboard.down(k);
            pressed=active;return false;
          },8000,'blocked while moving to '+x+','+y);
        }
      }catch(error){throw new Error(error.message+'; last observed [x,y,hp] '+last,{cause:error});}
      finally{for(const k of pressed)await page.keyboard.up(k);}
    }
    // Walk into the enemies; do not inject or replace the game result.
    await Promise.all([
      move(host,[[326,645],[470,590],[638,580],[680,352],[605,330]]),
      move(guest,[[355,655],[487,605],[665,585],[697,373],[643,339]])
    ]);
    await Promise.all([waitView(host,'finished',55000),waitView(guest,'finished',55000)]);
    assert.equal((await state(host)).world.phase,'defeat');
    assert.equal((await state(guest)).world.phase,'defeat');
    assert.equal(cached.scores.length,0,'a defeat must never submit a leaderboard score');
    assert.equal(await guest.locator('#retry').isVisible(),false,'only host can initiate same-room rematch');
    const endTick=(await state(guest)).world.tick;
    await host.locator('#retry').click();
    await Promise.all([waitView(host,'waiting'),waitView(guest,'waiting')]);
    assert.equal((await host.locator('#copyCode').innerText()).trim(),code);
    assert.equal((await guest.locator('#copyCode').innerText()).trim(),code);
    assert.equal((await state(guest)).world.tick>=endTick,true,'rematch waiting state must not roll back network tick');
    await host.locator('#roomStart').click();
    await Promise.all([waitView(host,'play'),waitView(guest,'play')]);
    await until(()=>cached.runs.length===4,12000,'the rematch requires distinct run tokens');
    const rematchGuestX=(await state(host)).world.players[guestId].x;
    await guest.keyboard.down('d');
    await until(async()=>(await state(host)).world.players[guestId]?.x>rematchGuestX+15,12000,'guest input sequence regressed on rematch');
    await guest.keyboard.up('d');
    console.log('Room settlement: genuine co-op defeat produced no score. Same code rematch started a fresh pair of ranked runs and guest input still reached the host.');
  }

  for(const page of [guest,host]){
    await page.locator('#menuButton').click();
    await page.locator('[data-hub-action="leave"]').click();
    await waitView(page,'menu');
  }
  const oldRuns=cached.runs.length;
  await showLobbyFields(host,'#botTarget');
  await host.locator('#botTarget').selectOption('2');
  await showLobbyFields(host,'#host');
  await host.locator('#host').click();
  await waitView(host,'waiting');
  await until(()=>cached.creations.length===2,12000,'second fixture room not observed');
  const practice=cached.creations[1].code;
  await until(async()=>!(await host.locator('#roomStart').isDisabled()),12000,'AI room should permit one human to start');
  assert.equal(await host.locator('#roomRoster .room-member').count(),2);
  await host.locator('#roomStart').click();
  await waitView(host,'play');
  assert.equal(Object.values((await state(host)).world.players).filter(p=>p.bot).length,1);
  await showLobbyFields(guest,'#codeInput');
  await guest.locator('#codeInput').fill(practice);
  await guest.locator('#join').click();
  await waitView(guest,'play');
  await until(async()=>{
    const q=(await state(guest)).world;
    return q.assisted&&Object.values(q.players).length===2&&Object.values(q.players).every(p=>!p.bot);
  },12000,'a real human should replace a bot without turning the run into a ranked one');
  assert.equal(cached.runs.length,oldRuns,'AI room must not request even a run token');
  assert.equal(cached.scores.length,0);
  assert.deepEqual(errors,[]);
  assert.deepEqual(cached.faults,[]);
  assert.deepEqual(cached.blocked,[]);
  console.log('Practice room: one human plus an AI companion launched, second human replaced the AI, and no ranking token or score was requested. No outside network traffic.');
}finally{
  try{await browser?.close();}
  finally{await app?.close();await rm(cacheDir,{recursive:true,force:true});}
}
