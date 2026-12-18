import './style.css';
import {mountHub} from './hub.js';
import * as net from './adapter.js';
import {newWorld,addPlayer,fillAllies,syncRoster,startWorld,step,cleanInput,cleanName,sanitizeProfile,extractProgress,nearbyHint,equip,stat,ITEMS,EMPTY,playerIdOk,ZONES,WORLD_VERSION,TECHNIQUES,nextTechnique,nearEncounter} from './game.js';
import {BOT_NAMES,isBotId,humanIdOk,normalizeBotTarget,rankedRoom} from './allies.js';
import {describeEncounter} from './encounters.js';
import {makePainter as makeFlatPainter,drawMinimap} from './art.js';

const $=id=>document.getElementById(id);
const screen={
  lobby:$('lobby'),hud:$('hud'),waiting:$('waiting'),bag:$('bag'),summary:$('summary'),objective:$('objective').lastElementChild,
  mode:$('modeBadge'),health:$('health'),healthFill:$('healthFill'),hpText:$('hpText'),map:$('map'),team:$('teamList'),
  torch:$('torchHud'),boss:$('bossHud'),bossFill:$('bossFill'),bossStatus:$('bossStatus'),toast:$('toast'),
  hint:$('useHint'),name:$('nameInput'),code:$('codeInput'),onlineHint:$('onlineHint'),host:$('host'),join:$('join'),
  stats:$('campaignStat'),roomStart:$('roomStart'),roomCode:$('copyCode'),roomState:$('roomState'),roomRoster:$('roomRoster'),roomError:$('roomError')
};
const flatPainter=makeFlatPainter($('world'));
const canvas3d=$('world3d');
const renderLoader=import.meta.glob('./render3d.js')['./render3d.js'];
const soundLoader=import.meta.glob('./sound.js')['./sound.js'];
let painter=flatPainter, modernPainter=null, graphics='2D', preference='auto', graphicsJob=0, gfxNote='';
try{preference=localStorage.getItem('fog-lantern:render:v2')||'auto';}catch{}
if(import.meta.env.DEV&&new URLSearchParams(location.search).get('flat')==='1')preference='flat';
const cover=new URL(import.meta.env.BASE_URL+'art/ruins-cover.webp',location.href);
document.documentElement.style.setProperty('--fog-cover','url("'+cover.href+'")');
const SLOT='fog-lantern:v5';
const botChoice=()=>normalizeBotTarget(Number($('botTarget').value));
const toggle=(el,on)=>el.classList.toggle('hidden',!on);
const set=(el,text)=>{const out=String(text);if(el.textContent!==out)el.textContent=out;};
function getLocal(){try{return sanitizeProfile(JSON.parse(localStorage.getItem(SLOT)||localStorage.getItem('fog-lantern:v4')||localStorage.getItem('fog-lantern:v3')||localStorage.getItem('fog-lantern:v2')||localStorage.getItem('fog-lantern:v1')||'{}'))}catch{return sanitizeProfile({})}}
let profile=getLocal(), onlineProfile=null, profileWrite=null, runStart=null, registeredRun=false, finalRecorded=false, lastProfileSignature='';
function storeLocal(value){profile=sanitizeProfile(value);try{localStorage.setItem(SLOT,JSON.stringify(profile))}catch{}}
function timeText(ms){const seconds=Math.floor((ms||0)/1000);return (seconds>=60?Math.floor(seconds/60)+' 分 ':'')+(seconds%60)+' 秒'}
function updateLobby(){
  const online=Boolean(net.resolveIuiuConfig?.());
  screen.host.disabled=!online;screen.join.disabled=!online;
  showError(screen.onlineHint,online?'V5 同版本可组队；AI 补位房不参与榜单。':'当前预览未连接联机服务，离线训练可直接开始。',false);
  set(screen.stats,profile.clears?('通关 '+profile.clears+' 次 · 最佳 '+timeText(profile.bestMs)):'初次远征');
}
function showError(el,s,error=true){set(el,s);el.classList.toggle('error',error);}
let soloRunId=null;
let world=newWorld(), localId='local-keeper', view='menu', room=null, transport=null, host=false, generation=0, roster=[], received=false;
let previousRendered=-1, lastSim=0, lastFrame=0, acc=0, sendAt=0, inputSeq=0, toastUntil=0, lastEvent=0, lastHud=0;
let cinematic=0, teamSignature='', waitingKey='', bagSignature='', pendingReconnect=false, readyNotice=false, joining=false;
const remoteInputs=new Map();const keys=new Set();const held={attack:false};
let pointerAim=null, stick={x:0,y:0,id:null}, pulse={dash:false,interact:false,skill:false,jump:false,technique:false,encounter:null,equip:null,attack:false};

function flushControls(){keys.clear();held.attack=false;pointerAim=null;pulse={dash:false,interact:false,skill:false,jump:false,technique:false,encounter:null,equip:null,attack:false};stick={x:0,y:0,id:null};$('stick').style.transform=''}
let bindingCache={};
const hub=mountHub({
  root:$('shell'),
  onAction(action){
    if(action==='solo')offline();
    else if(action==='leave')leave();
    else if(action==='toggle-audio')void toggleAudio();
    else if(action==='toggle-graphics')toggleGraphics();
    else if(action==='resume')hub.close();
  },
  onPauseChange(open){
    flushControls();acc=0;
    if(open&&view==='play')toggle(screen.bag,false);
    updateControlLabels();
  }
});
function updateControlLabels(){
  bindingCache=hub.settings().bindings;
  for(const el of document.querySelectorAll('[data-key]'))set(el,hub.bindingLabel(el.dataset.key));
  set($('moveKeys'),['up','left','down','right'].map(a=>hub.bindingLabel(a).split('/')[0]).join(' '));
}
function boundKeyDown(a){return (bindingCache[a]||[]).some(code=>keys.has(code));}
function label(a){return hub.bindingLabel(a);}
function canPlay(){return view==='play'&&world.phase==='active'&&!hub.isOpen()&&screen.bag.classList.contains('hidden');}
function resetRun(){
  lastEvent=0;lastHud=0;lastProfileSignature='';bagSignature='';teamSignature='';waitingKey='';
  finalRecorded=false;registeredRun=false;runStart=null;pendingReconnect=false;readyNotice=false;lastSim=0;acc=0;sendAt=0;inputSeq=0;
  remoteInputs.clear();flushControls();
}
function setView(next){
  if(hub.isOpen())hub.close();
  view=next;
  toggle(screen.lobby,next==='menu');toggle(screen.hud,next!=='menu'&&next!=='waiting');
  toggle(screen.waiting,next==='waiting');
  if(next!=='play')toggle(screen.bag,false);
  if(next!=='finished')toggle(screen.summary,false);
  if(next==='menu')updateLobby();
  if(next==='waiting')renderWaiting();
  if(next==='play')updateHud(0,true);
}
function safeError(e){return typeof e?.message==='string'?e.message.replace(/[\u0000-\u001f]/g,'').slice(0,115):'联机没有响应，请重试。'}
function message(s,sec=3){
  if(!s)return;
  set(screen.toast,s);toastUntil=performance.now()+sec*1000;
}
function roomEvent(e){
  if(!e||typeof e!=='object')return;
  if(e.type==='roster'&&Array.isArray(e.players)){
    roster=e.players.filter(x=>x&&playerIdOk(x.id)&&humanIdOk(x.id)).slice(0,4).map(x=>({id:x.id,name:cleanName(x.name)}));
    if(room&&typeof e.isHost==='boolean'&&e.isHost!==host){
      host=e.isHost;
      if(host){
        // Resume only the last valid host state rather than pretending a run completed.
        if(world.mode!=='online')world=newWorld('online',undefined,normalizeBotTarget(e.botTarget));
        syncRoster(world,roster);
        if(!Object.hasOwn(world.players,localId))addPlayer(world,localId,cleanName(screen.name.value));
        message('房主已离开，你正在接任房主。',3.3);
      }
    }
    if(host){syncRoster(world,roster);if(room&&!Object.hasOwn(world.players,localId))addPlayer(world,localId,cleanName(screen.name.value));}
    renderWaiting();
  }
  if(e.type==='input'&&host&&playerIdOk(e.playerId)&&humanIdOk(e.playerId)&&e.playerId!==localId&&Object.hasOwn(world.players,e.playerId)){
    const i=cleanInput(e.input),old=remoteInputs.get(e.playerId);
    if(old&&i.seq<=old.i.seq)return;
    remoteInputs.set(e.playerId,{i,at:performance.now(),attack:i.attack||Boolean(old?.attack),use:i.interact||Boolean(old?.use),dash:i.dash||Boolean(old?.dash),skill:i.skill||Boolean(old?.skill),jump:i.jump||Boolean(old?.jump),technique:i.technique||Boolean(old?.technique),equip:i.equip||old?.equip||null});
  }
  if(e.type==='error')handleStatus({state:'error',error:e.error});
}
function validWorld(s){
  if(!s||s.version!==WORLD_VERSION||s.mode!=='online'||s.botTarget!==room?.botTarget||s.assisted!==(s.botTarget>0)||!Array.isArray(s.encounters)||s.encounters.length!==0||!['waiting','active','won','defeat'].includes(s.phase)||!Number.isFinite(s.tick)||!Number.isFinite(s.time)||!s.players||!Array.isArray(s.torches)||s.torches.length!==2||!Array.isArray(s.enemies)||!Array.isArray(s.events)||!Array.isArray(s.drops)||!Array.isArray(s.projectiles)||!s.boss)return false;
  const entries=Object.entries(s.players);
  if(entries.length>4||entries.some(([k,p])=>!playerIdOk(k)||!p||(p.bot===true)!==isBotId(k)||typeof p.name!=='string'||!Number.isFinite(p.hp)||!Number.isFinite(p.maxHp)||!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isFinite(p.jumpHeight)||p.jumpHeight<0||p.jumpHeight>50||!p.eq||!Array.isArray(p.owned)))return false;
  return s.enemies.length<=20&&s.events.length<=45&&s.drops.length<50&&s.projectiles.length<=24;
}
function roomSnapshot(s){
  if(host||!validWorld(s)||(received&&s.tick<world.tick))return;
  world=s;received=true;
  if(room&&world.phase==='active'&&view==='waiting'){setView('play');beginRankedRun();}
  if(room&&world.phase==='waiting'&&view!=='waiting'){setView('waiting');}
  if(room&&world.phase!=='waiting'&&world.phase!=='active'&&view!=='finished')showEnd();
}
function handleStatus(s){
  const state=typeof s==='string'?s:s?.state;
  if(state==='reconnecting'){pendingReconnect=true;showError(screen.roomError,'连接中断，正在重连…');message('正在重新连接房间…',3);}
  if(state==='connected'){
    if(pendingReconnect)message('已重新连接。');
    pendingReconnect=false;showError(screen.roomError,'',false);
  }
  if(state==='disconnected'&&!joining){
    pendingReconnect=true;const note='连接已断开。可返回入口，重新加入房间。';
    showError(screen.roomError,note);message(note,6);
  }
  if(state==='error'){
    const note=safeError(s?.error);
    if(joining||view==='waiting')showError(screen.roomError,note);
    else message(note,5);
  }
}
function renderWaiting(){
  if(view!=='waiting')return;
  const list=roster.length?roster:Object.values(world.players).map(p=>({id:p.id,name:p.name}));
  const code=room?.roomCode||'····';
  const target=room?.botTarget||0;
  const k=JSON.stringify([list,code,host,localId,joining,target]);
  if(k===waitingKey)return;
  waitingKey=k;
  set(screen.roomCode,code);screen.roomCode.disabled=!room;
  set(screen.roomState,joining?'正在连接 iuiu，首次可能需要等待。':target?'补至 '+target+' 人 · 真人优先 · 不上榜':host?'分享 V5 房间码，满 2 位真人即可出发。':'等待房主开始远征。');
  toggle(screen.roomStart,Boolean(host&&room));screen.roomStart.disabled=list.length<(target?1:2);
  screen.roomRoster.replaceChildren();
  const withBots=list.concat(BOT_NAMES.slice(0,Math.max(0,target-list.length)).map((name,i)=>({id:'fog-ai:'+(i+1),name,bot:true})));
  for(const p of withBots){
    const row=document.createElement('div');row.className='room-member';
    const icon=document.createElement('span'),name=document.createElement('span'),you=document.createElement('small');
    name.textContent=cleanName(p.name);you.textContent=p.bot?'AI 候补':p.id===localId?'你':'已就绪';row.append(icon,name,you);screen.roomRoster.append(row);
  }
}
function saveOnlineProgress(won){
  if(!room||!transport)return;
  const p=world.players[localId];
  if(!p)return;
  onlineProfile=extractProgress(onlineProfile,p,world);
  if(!profileWrite&&typeof transport.saveProfile==='function'){
    const g=generation;
    profileWrite=Promise.resolve(transport.saveProfile(onlineProfile)).catch(()=>{
      if(g===generation)message('云存档暂时未同步，已保留本地记录。',4);
    }).finally(()=>{if(g===generation)profileWrite=null;});
  }
  if(won&&rankedRoom(room.botTarget,world.assisted)&&runStart&&typeof transport.submitScore==='function'){
    const t=transport, ms=world.clearMs, score=world.players[localId].kills*20+100+Math.floor(180000/(ms||1000));
    runStart.then(ok=>{if(ok&&t===transport)return t.submitScore({score,clearMs:ms});}).catch(()=>message('未写入联机榜，本地通关记录已保存。',4));
  }
}
function beginRankedRun(){
  if(!room||!transport||registeredRun)return;
  registeredRun=true;
  const t=transport,g=generation;
  runStart=rankedRoom(room.botTarget,world.assisted)&&typeof t.startRun==='function'?Promise.resolve(t.startRun()).then(()=>true,()=>false):null;
  if(typeof t.loadProfile==='function')Promise.resolve(t.loadProfile()).then(p=>{if(g===generation&&p)onlineProfile=sanitizeProfile(p);}).catch(()=>{});
}
function dispose(t){
  try{return Promise.resolve(typeof t.destroy==='function'?t.destroy():t.leave()).catch(()=>{});}
  catch{return Promise.resolve();}
}
async function connect(create){
  if(joining||!net.resolveIuiuConfig?.())return;
  const code=screen.code.value.trim();
  if(!create&&!/^[A-Za-z0-9_-]{3,32}$/.test(code)){showError(screen.onlineHint,'请输入 3–32 位字母、数字、下划线或短横线组成的房间码。');screen.code.focus();return;}
  joining=true;generation++;const g=generation; resetRun();
  const target=create?botChoice():0;
  world=newWorld('online',undefined,target); room=null; roster=[]; onlineProfile=null; profileWrite=null; host=false; received=false; localId='';
  showError(screen.roomError,'',false);setView('waiting');
  try{
    const t=net.createTransport({onState:s=>{if(g===generation)roomSnapshot(s);},onEvent:e=>{if(g===generation)roomEvent(e);},onStatus:s=>{if(g===generation)handleStatus(s);}});
    transport=t;
    const name=cleanName(screen.name.value);
    const res=await (create?t.createRoom({name,botTarget:target}):t.joinRoom({code,name}));
    if(g!==generation){await dispose(t);return;}
    if(!res||!playerIdOk(res.playerId))throw new Error('平台没有返回有效的房间成员身份。');
    room={roomCode:String(res.roomCode).slice(0,32),botTarget:normalizeBotTarget(res.botTarget)};localId=res.playerId;host=Boolean(res.isHost);joining=false;
    world.botTarget=room.botTarget;world.assisted=room.botTarget>0;
    if(host){
      syncRoster(world,roster);
      if(!Object.hasOwn(world.players,localId))addPlayer(world,localId,name);
    }
    if(!roster.length)roster=[{id:localId,name}];
    renderWaiting();
    if(world.phase==='active'){setView('play');beginRankedRun();}
    if(typeof t.mountOverlay==='function')Promise.resolve(t.mountOverlay()).catch(()=>{});
  }catch(e){
    if(g!==generation)return;
    const detail=safeError(e);leave();showError(screen.onlineHint,detail);
  }
}
function leave(){
  const t=transport;generation++;transport=null;host=false;room=null;roster=[];received=false;joining=false;
  world=newWorld();localId='local-keeper';resetRun();setView('menu');
  if(t)dispose(t);
}
function offline(){
  if(transport)leave();
  generation++;resetRun();room=null;transport=null;host=true;received=false;localId='local-keeper';
  const qaSeed=import.meta.env.DEV&&new URLSearchParams(location.search).has('qa')?new URLSearchParams(location.search).get('seed'):null;
  world=newWorld('offline',qaSeed==null?undefined:Number(qaSeed),botChoice());soloRunId=globalThis.crypto?.randomUUID?.()||('solo-'+Date.now()+'-'+Math.random().toString(36).slice(2));
  addPlayer(world,localId,cleanName(screen.name.value||'守灯人'),profile,hub.getBuild());fillAllies(world);
  setView('play');message('按 '+label('technique')+' 发动武技。营地下方有首个随机事件；地图上找紫色菱形。',5);
}
function startRoom(){
  if(!host||!room||joining||!startWorld(world))return;
  setView('play');beginRankedRun();
  try{transport?.sendSnapshot(world)}catch{}
}
async function copyCode(){
  if(!room?.roomCode)return;
  try{await navigator.clipboard.writeText(room.roomCode);showError(screen.roomError,'房间码已复制。',false);}
  catch{showError(screen.roomError,'房间码：'+room.roomCode,false);}
}
function showEnd(){
  if(view==='finished')return;
  const won=world.phase==='won',p=world.players[localId];
  if(!finalRecorded){
    finalRecorded=true;
    storeLocal(extractProgress(profile,p,world));
    if(room)saveOnlineProgress(won);
    else if(p&&soloRunId){
      try{const reward=hub.awardRun({runId:soloRunId,won,elapsedMs:won?world.clearMs:Math.round((world.time-world.startedAt)*1000),kills:p.kills,coins:p.coins});
        Promise.resolve(reward).catch(()=>message('营地进度暂未保存。',3));
      }catch{message('营地进度暂未保存。',3);}
    }
  }
  setView('finished');toggle(screen.summary,true);toggle($('retry'),!room);
  set($('endTitle'),won?'雾灯重燃':'远征失利');
  set($('endNote'),won?'最后的守灯者已经倒下。雾灯核心与回声护符已收入你的行囊。':'别急着冲进红圈。找到宝箱、换好装备后，再试一次。');
  $('endStats').replaceChildren();
  for(const cell of [won?'用时 '+timeText(world.clearMs):'未通关',...(world.assisted?['AI 协助 · 不上榜']:[]),'击败 '+(p?.kills||0)+' 只','雾银 '+(p?.coins||0)]){
    const el=document.createElement('span');el.textContent=cell;$('endStats').append(el);
  }
  requestAnimationFrame(()=>(room?$('endLeave'):$('retry')).focus());
}
function openBag(){
  if(view!=='play'||hub.isOpen())return;
  const on=screen.bag.classList.contains('hidden');toggle(screen.bag,on);
  if(on){flushControls();renderBag(true);$('bagClose').focus();}
}
function renderBag(force=false){
  const p=world.players[localId];if(!p)return;
  const k=JSON.stringify([p.owned,p.eq]);
  if(k===bagSignature&&!force)return;
  bagSignature=k;
  set($('bagStats'),'伤害 '+(22+stat(p,'damage'))+' · 体力 '+p.maxHp+' · 震击 '+(4.35-stat(p,'skill')).toFixed(2)+'秒 · '+(room?'联机不暂停':'离线已暂停'));
  const list=$('items');list.replaceChildren();
  for(const [id,g] of Object.entries(ITEMS)){
    const unlocked=p.owned.includes(id),chosen=p.eq[g.slot]===id;
    const row=document.createElement('button');row.type='button';row.className='item '+(unlocked?'':'locked');row.disabled=!unlocked||chosen;
    const icon=document.createElement('i');icon.textContent=g.symbol;icon.style.color=g.color;
    const body=document.createElement('span'), name=document.createElement('strong'), detail=document.createElement('small'), flag=document.createElement('b');
    name.textContent=g.name;detail.textContent=g.detail;flag.textContent=chosen?'已装备':unlocked?'装备':'未发现';body.append(name,detail);row.append(icon,body,flag);
    row.addEventListener('click',()=>{pulse.equip=id;});
    list.append(row);
  }
}
function updateHud(now,force=false){
  if(!force&&now-lastHud<100)return;
  lastHud=now;
  const p=world.players[localId], lit=world.torches.reduce((n,t)=>n+(t.lit?1:0),0);
  const crew=Object.values(world.players), botCount=crew.filter(q=>q.bot).length;
  set(screen.mode,room?(world.assisted?'联机 · AI 协助':'联机 '+crew.length+'/4'):(botCount?'离线 + '+botCount+' AI':'离线训练'));
  set(screen.objective,world.phase==='won'?'雾灯重燃 · 远征完成':world.phase==='defeat'?'远征失利':!world.gate?'点亮两盏古灯 '+lit+'/2':!world.bossActive?'双雾门已开启 · 前往祭坛':'击败雾壳守卫');
  set(screen.torch,lit+' / 2 灯');
  if(p){
    const ratio=Math.max(0,Math.min(100,Math.round(100*p.hp/p.maxHp)));
    screen.healthFill.style.width=ratio+'%'; screen.health.setAttribute('aria-valuemax',p.maxHp);screen.health.setAttribute('aria-valuenow',p.hp);
    set(screen.hpText,p.hp+' / '+p.maxHp);
    const zone=ZONES.reduce((best,z)=>!best||Math.hypot(z.x-p.x,z.y-p.y)<Math.hypot(best.x-p.x,best.y-p.y)?z:best,null);
    set($('areaName'),zone?.name||'雾灯遗迹');
    const cooldown=Math.max(0,p.skillCd||0),cap=4.35-stat(p,'skill');
    $('skillFill').style.width=(100*(1-Math.min(1,cooldown/cap)))+'%';
    set($('skillText'),cooldown>.02?cooldown.toFixed(1)+'秒':'可用');
    $('touchSkill').classList.toggle('cooldown',cooldown>.02);
    $('touchSkill').setAttribute('aria-label','雾灯震击'+(cooldown>.02?'冷却中':'可用'));
    set($('comboText'),p.comboFor>0&&p.combo>1?p.combo+' 连击':'');
    const move=Object.hasOwn(TECHNIQUES,p.techMove)?p.techMove:nextTechnique(p),spec=TECHNIQUES[move];
    const readout=$('techReadout');if(readout)readout.dataset.move=move;
    const techniqueText=p.techMove?'准备 '+spec.name:spec.name;
    set($('techniqueLabel'),techniqueText+(p.boonTime>0?' · '+(p.boon==='ember'?'赤焰':'雾纱')+' '+Math.ceil(p.boonTime)+'秒':'')+(p.forgeTime>0?' · '+(p.forge==='quick'?'疾锋':'远锋')+' '+Math.ceil(p.forgeTime)+'秒':''));
    const techButton=$('touchTechnique');
    techButton.dataset.move=move;
    set(techButton,p.techMove?'蓄势':move==='plunge'?'坠斩':move==='lunge'?'突刺':'重斩');
    techButton.classList.toggle('cooldown',p.cd>.02&&!p.techMove);
    techButton.setAttribute('aria-label',techniqueText);
    $('touchJump').classList.toggle('cooldown',p.jumpCd>.02);
    $('touchJump').setAttribute('aria-label',p.jumpCd>.02?'跳跃冷却中':'跳跃');
  }
  const peers=Object.values(world.players).filter(p=>p.id!==localId);
  const sig=JSON.stringify(peers.map(q=>[q.id,q.name,q.hp,q.color,q.bot,q.aiRescueId]));
  if(teamSignature!==sig){
    teamSignature=sig;screen.team.replaceChildren();
    for(const p of peers){
      const chip=document.createElement('span');chip.className=p.bot?'team-pill ai-pill':'team-pill';
      const icon=document.createElement('i');icon.style.backgroundColor=p.color;
      const label=document.createElement('span');label.textContent=(p.bot?'AI · ':'')+cleanName(p.name)+' '+(p.hp>0?(p.aiRescueId?'救援中':p.hp):'倒地');
      chip.append(icon,label);screen.team.append(chip);
    }
  }
  drawMinimap(screen.map,world,localId);
  toggle(screen.boss,world.bossActive&&world.boss.hp>0);
  if(world.bossActive){
    screen.bossFill.style.width=Math.max(0,100*world.boss.hp/world.boss.maxHp)+'%';
    set($('bossStage'),world.boss.stage===2?'Ⅱ · 雾火外泄':'Ⅰ · 青铜雾壳');
    screen.boss.classList.toggle('stage-two',world.boss.stage===2);
    set(screen.bossStatus,world.boss.vulnerable>0?'露出破绽':world.boss.wind>0?'正在蓄力':world.boss.stage===2?'小心三道余火':'最后的守灯者');
  }
  const encounter=canPlay()?nearEncounter(world,p):null;
  const choice=encounter&&describeEncounter(encounter,p);
  const active=(world.encounters??[]).filter(e=>e.status==='active');
  toggle($('encounterPanel'),Boolean(choice));
  if(choice){
    $('encounterPanel').dataset.kind=encounter.kind;
    set($('encounterName'),choice.name);
    set($('encounterAbout'),choice.description);
    set($('encounterPrimaryName'),choice.offers[0]);
    set($('encounterOutcome'),choice.blocked||choice.primary);
    $('encounterPrimary').disabled=Boolean(choice.blocked);
    $('encounterOther').disabled=encounter.kind==='apothecary'&&p.hp>=p.maxHp;
    set($('encounterOtherName'),choice.offers[1]);
    set($('encounterOtherOutcome'),choice.other);
  }
  toggle($('encounterTask'),active.length>0&&view==='play');
  if(active.length)set($('encounterTask'),active.map(e=>e.kind==='courier'?'晦火接力 · '+Math.max(0,Math.ceil(e.deadline-world.time))+' 秒 · 距标记 '+Math.round(Math.hypot(e.target.x-p.x,e.target.y-p.y)/10)+' 步':e.kind==='rift'?'回潮裂隙 · '+e.pulses+' / 3 次冲击':(e.kind==='duel'?'石面试剑':'驿卒求援')+' · 还剩 '+e.enemies.filter(id=>world.enemies.some(f=>f.id===id&&f.hp>0)).length+' 只雾兽').join(' / '));
  const hint=nearbyHint(world,p);
  toggle(screen.hint,Boolean(hint)&&canPlay());
  if(hint)set(screen.hint.lastElementChild,hint);
  if(!screen.bag.classList.contains('hidden'))renderBag();
}
let audio=null,sound=false,lastScene='';
const audioReady=soundLoader?Promise.resolve(soundLoader()).then(m=>m.createGameAudio()).catch(()=>null):Promise.resolve(null);
function soundScene(){
  if(!audio||!sound)return;
  const stage=view==='menu'||view==='waiting'?'lobby':world.phase==='won'?'victory':world.phase==='defeat'?'defeat':world.bossActive?'boss':'field';
  if(stage!==lastScene){lastScene=stage;audio.setScene(stage);}
}
function playEvent(e){
  if(!sound||!audio)return;
  if(!['torch','loot','hit','sweep','hurt','kill','victory','revive','dash','heal','equip','coin','telegraph','skill','bossPhase','bolt','combo','defeat','jump','land','impact','cleave','lunge','plunge','techReady','encounterAlarm','encounterResult'].includes(e.kind))return;
  if((e.kind==='loot'||e.kind==='equip'||e.kind==='coin')&&e.id!==localId)return;
  const p=world.players[localId];
  const dx=p&&Number.isFinite(e.x)?e.x-p.x:0,dy=p&&Number.isFinite(e.y)?e.y-p.y:0,d=Math.hypot(dx,dy);
  if(d>660&&!['victory','bossPhase','defeat'].includes(e.kind))return;
  const pan=Math.max(-1,Math.min(1,dx/350));
  audio.play(e.kind,{pan,weapon:e.move,foe:e.foe,combo:e.combo,direction:e.direction,material:e.material,attackId:e.attackId,attackerId:e.id,eventId:e.eid,hitConfirmed:e.contact,gain:Math.max(.18,1-d/700)});
}
function updateGraphics(){
  const t=graphics==='3D'?'3D 场景':graphics==='loading'?'载入 3D…':'2D 场景';
  set($('gfxLabel'),t);set($('gfxButton').firstElementChild,graphics==='3D'?'3D':'2D');
  $('gfxButton').setAttribute('aria-label','当前'+t+'，点击切换画质');
  $('gfxButton').title=gfxNote||'切换 2D / 3D 场景';
}
function useFlat(show=false){
  graphicsJob++; painter=flatPainter;graphics='2D';
  canvas3d.classList.remove('active');updateGraphics();
  if(show)message('已切换到轻量 2D 场景。');
}
async function useThree(show=false){
  if(!renderLoader){gfxNote='当前构建仅包含 2D 场景。';useFlat();if(show)message(gfxNote);return;}
  const job=++graphicsJob;graphics='loading';updateGraphics();
  try{
    if(!modernPainter){const mod=await renderLoader();if(job!==graphicsJob)return;modernPainter=await mod.makePainter(canvas3d);}
    if(job!==graphicsJob)return;
    modernPainter.paint(world,localId,cinematic,view==='menu'||view==='waiting');
    painter=modernPainter;graphics='3D';gfxNote='';canvas3d.classList.add('active');updateGraphics();
    if(show)message('已切换到 3D 场景。');
  }catch{
    gfxNote='本设备无法启动 WebGL 3D，已保留轻量 2D 场景。';
    useFlat();if(show)message(gfxNote);
  }
}
function paintSafe(s,t,menu){
  try{painter.paint(s,localId,t,menu);}
  catch(e){if(painter===flatPainter)throw e;gfxNote='3D 场景中断，已自动切回 2D。';useFlat();flatPainter.paint(s,localId,t,menu);if(!menu)message(gfxNote);}
}
canvas3d.addEventListener('webglcontextlost',e=>{e.preventDefault();modernPainter=null;gfxNote='3D 场景中断，已自动切回 2D。';useFlat();if(view==='play')message(gfxNote);});
function analyzeEvents(){
  if(!world.events.length)return;
  for(const e of world.events){
    if(!Number.isSafeInteger(e.eid)||e.eid<=lastEvent)continue;
    lastEvent=Math.max(lastEvent,e.eid);
    if(world.time-e.t>.9)continue;
    if(e.kind==='note'||e.kind==='notice'||e.kind==='torch'||e.kind==='bossPhase'||e.kind==='encounterResult'||e.kind==='encounterAlarm')message(e.text);
    if(e.kind==='loot'&&e.id===localId&&e.item&&world.players[localId]?.owned.includes(e.item))message('获得 '+ITEMS[e.item].name+' · 按 '+label('bag')+' 查看行囊');
    if(e.kind==='equip'&&e.id===localId&&e.item&&world.players[localId]?.eq[ITEMS[e.item]?.slot]===e.item)message('已装备 '+ITEMS[e.item].name);
    if(e.kind==='down'&&e.id===localId&&world.players[localId]?.hp===0)message('你已倒地，队友可以救起你。',4);
    if(e.kind==='revive'&&e.id===localId&&e.by)message(e.text||'AI 队友救起了你。');
    if(e.kind==='airDodge'&&e.id===localId)message('腾空躲过了雾壳冲击！',2);
    if(e.kind==='victory')message('雾灯重燃，远征完成！');
    playEvent(e);
  }
  const p=world.players[localId];
  if(p&&!finalRecorded){
    const sig=JSON.stringify([p.owned,p.eq]);
    if(sig!==lastProfileSignature&&world.phase==='active'){
      lastProfileSignature=sig;
      storeLocal(extractProgress(profile,p,world));
    }
  }
}
function input(){
  if(!canPlay())return {...EMPTY,seq:++inputSeq,equip:pulse.equip};
  const mx=Number(boundKeyDown('right'))-Number(boundKeyDown('left'))+stick.x;
  const my=Number(boundKeyDown('down'))-Number(boundKeyDown('up'))+stick.y;
  const p=world.players[localId];
  let ax=0,ay=0;
  if(pointerAim&&p){
    const wx=painter.toWorld(pointerAim.x,pointerAim.y);
    const dx=wx.x-p.x,dy=wx.y-p.y,d=Math.hypot(dx,dy);if(d>4){ax=dx/d;ay=dy/d;}
  }
  return cleanInput({seq:++inputSeq,mx,my,ax,ay,attack:boundKeyDown('attack')||held.attack||pulse.attack,interact:pulse.interact,dash:pulse.dash,skill:pulse.skill,jump:pulse.jump,technique:pulse.technique,encounter:pulse.encounter,equip:pulse.equip});
}
function consume(){pulse.dash=false;pulse.skill=false;pulse.jump=false;pulse.technique=false;pulse.encounter=null;pulse.interact=false;pulse.equip=null;pulse.attack=false;}
function simulate(now){
  const inputMap=Object.create(null);
  for(const [id,r] of remoteInputs){
    if(!Object.hasOwn(world.players,id)){remoteInputs.delete(id);continue;}
    if(now-r.at>450)inputMap[id]={...EMPTY,seq:r.i.seq};
    else inputMap[id]={...r.i,attack:r.i.attack||r.attack,interact:r.use,dash:r.dash,skill:r.skill,jump:r.jump,technique:r.technique,equip:r.equip};
    r.attack=false;r.use=false;r.dash=false;r.skill=false;r.jump=false;r.technique=false;r.equip=null;
  }
  if(localId)inputMap[localId]=input();
  consume();
  step(world,inputMap,1/60);
}
function run(now){
  const dt=Math.min(.24,Math.max(0,(now-(lastFrame||now))*.001));lastFrame=now;cinematic+=dt;
  soundScene();
  if(view==='menu'){paintSafe(world,cinematic,true);requestAnimationFrame(run);return;}
  if(host){
    if(!room&&view==='play'&&(hub.isOpen()||!screen.bag.classList.contains('hidden'))){
      if(pulse.equip)equip(world,world.players[localId],pulse.equip);
      consume(); acc=0;
    }else{
      acc+=dt;
      while(acc>=1/60){simulate(now);acc-=1/60;}
    }
    if(room&&transport&&now-sendAt>=72){
      sendAt=now;try{transport.sendSnapshot(world)}catch{}
    }
  }else if(room&&transport&&view==='play'&&now-sendAt>=48){
    sendAt=now;try{transport.sendInput(input());consume()}catch{}
  }
  analyzeEvents();
  if(view==='play'&&['defeat','won'].includes(world.phase))showEnd();
  if(toastUntil&&now>toastUntil){screen.toast.textContent='';toastUntil=0;}
  if(view!=='waiting')updateHud(now);
  const sample=!host&&typeof transport?.sampleSnapshot==='function'?transport.sampleSnapshot(dt):null;
  paintSafe(sample&&validWorld(sample)?sample:world,cinematic,view==='waiting');
  requestAnimationFrame(run);
}
$('solo').addEventListener('click',offline);
screen.host.addEventListener('click',()=>connect(true));screen.join.addEventListener('click',()=>connect(false));
screen.code.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();connect(false);}});
$('menuButton').addEventListener('click',()=>hub.open('pause'));$('roomLeave').addEventListener('click',leave);$('endLeave').addEventListener('click',leave);
$('retry').addEventListener('click',offline);screen.roomStart.addEventListener('click',startRoom);screen.roomCode.addEventListener('click',copyCode);
$('bagButton').addEventListener('click',openBag);$('bagClose').addEventListener('click',openBag);
async function toggleAudio(){
  try{
    audio??=await audioReady;if(!audio)throw new Error('audio unavailable');
    if(!sound){await audio.unlock();audio.setEnabled(true);sound=true;lastScene='';soundScene();audio.play('torch',{gain:.4});}
    else {audio.setEnabled(false);sound=false;}
    $('soundButton').setAttribute('aria-pressed',String(sound));set($('soundButton').firstElementChild,sound?'静音':'声音');
  }catch{message('这个浏览器暂不支持游戏声音。');}
}
$('soundButton').addEventListener('click',toggleAudio);
function toggleGraphics(){
  if(graphics==='3D'||graphics==='loading'){preference='flat';useFlat(true);}
  else {preference='auto';useThree(true);}
  try{localStorage.setItem('fog-lantern:render:v2',preference);}catch{}
}
$('gfxButton').addEventListener('click',toggleGraphics);
function cueSkill(){
  if(!canPlay())return;
  const p=world.players[localId];
  if((p?.skillCd||0)>.09){message('震击还需 '+p.skillCd.toFixed(1)+' 秒冷却。',1.1);return;}
  pulse.skill=true;
}
$('useHint').addEventListener('click',()=>{if(canPlay())pulse.interact=true;});
$('encounterPrimary').addEventListener('click',()=>{if(canPlay())pulse.encounter='primary';});
$('encounterOther').addEventListener('click',()=>{if(canPlay())pulse.encounter='other';});
function pressTouchNow(id,action){
 const el=$(id);
 el.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'||!canPlay())return;
  e.preventDefault();pulse[action]=true;
 });
 el.addEventListener('click',e=>{if((e.detail===0||e.pointerType==='mouse'||!e.pointerType)&&canPlay())pulse[action]=true;});
}
pressTouchNow('touchTechnique','technique');
const movement=['up','left','down','right'];
const gameActions=[...movement,'attack','technique','jump','interact','dash','skill','bag','menu'];
window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.target?.matches?.('input,textarea,select,[contenteditable=true]')||view!=='play')return;
  const action=gameActions.find(a=>hub.matches(a,e));
  if(!action)return;
  if(hub.isOpen()){
    if(action==='menu'&&!e.repeat){e.preventDefault();hub.close();}
    return;
  }
  if(!screen.bag.classList.contains('hidden')){
    if((action==='menu'||action==='bag')&&!e.repeat){e.preventDefault();openBag();}
    return;
  }
  e.preventDefault();
  if(action==='menu'&&!e.repeat){hub.open('pause');return;}
  if(action==='bag'&&!e.repeat){openBag();return;}
  if(!canPlay())return;
  keys.add(e.code);if(movement.includes(action))pointerAim=null;
  if(e.repeat)return;
  if(action==='interact'){
    if(nearEncounter(world,world.players[localId])&&!nearbyHint(world,world.players[localId])){
      // E never spends health/coins; it selects a control, not an outcome.
      const choice=['encounterPrimary','encounterOther'].map($).find(el=>!el.disabled);
      choice?.focus({preventScroll:true});
    }else pulse.interact=true;
  }
  else if(action==='dash')pulse.dash=true;
  else if(action==='skill')cueSkill();
  else if(action==='jump')pulse.jump=true;
  else if(action==='technique')pulse.technique=true;
  else if(action==='attack')pulse.attack=true;
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',flushControls);
const cv=$('world');
cv.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'||e.button!==0||!canPlay())return;
  const r=cv.getBoundingClientRect();pointerAim={x:e.clientX-r.left,y:e.clientY-r.top};held.attack=true;pulse.attack=true;
  try{cv.setPointerCapture(e.pointerId)}catch{}
});
cv.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch'||!held.attack||!canPlay())return;
  const r=cv.getBoundingClientRect();pointerAim={x:e.clientX-r.left,y:e.clientY-r.top};
});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])cv.addEventListener(ev,()=>{held.attack=false;pointerAim=null;});
function moveStick(e){
  const r=$('joystick').getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2);
  const len=Math.hypot(dx,dy),scale=len>32?32/len:1;stick.x=dx*scale/32;stick.y=dy*scale/32;
  $('stick').style.transform='translate('+dx*scale+'px,'+dy*scale+'px)';
}
$('joystick').addEventListener('pointerdown',e=>{if(!canPlay()||stick.id!==null)return;e.preventDefault();stick.id=e.pointerId;pointerAim=null;$('joystick').setPointerCapture(e.pointerId);moveStick(e);});
$('joystick').addEventListener('pointermove',e=>{if(stick.id===e.pointerId)moveStick(e);});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])$('joystick').addEventListener(ev,e=>{if(e.pointerId===stick.id){stick={x:0,y:0,id:null};$('stick').style.transform='';}});
$('touchAttack').addEventListener('pointerdown',e=>{if(!canPlay())return;e.preventDefault();$('touchAttack').setPointerCapture(e.pointerId);pointerAim=null;held.attack=true;pulse.attack=true;});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])$('touchAttack').addEventListener(ev,()=>{held.attack=false;});
$('touchUse').addEventListener('click',()=>{if(canPlay())pulse.interact=true;});
pressTouchNow('touchDash','dash');
$('touchSkill').addEventListener('click',cueSkill);
pressTouchNow('touchJump','jump');
window.addEventListener('pagehide',e=>{if(!e.persisted){audio?.dispose();modernPainter?.destroy?.();}});
if(import.meta.env.DEV&&new URLSearchParams(location.search).has('qa')){
  window.__fogLanternQA=()=>({world:structuredClone(world),view,localId,graphics,pointer:innerWidth<700});
}
updateLobby();updateGraphics();updateControlLabels();requestAnimationFrame(run);
if(preference!=='flat')setTimeout(()=>useThree(),80);

