import './style.css';
import './lobby-v9.css';
import {mapArt,routePoster} from './lobby-v9.js';
import {mountHub} from './hub.js';
import * as net from './adapter.js';
import {newWorld,addPlayer,fillAllies,syncRoster,startWorld,step,cleanInput,cleanName,sanitizeProfile,extractProgress,nearbyHint,equip,stat,ITEMS,EMPTY,playerIdOk,ZONES,WORLD_VERSION,TECHNIQUES,nextTechnique,nearEncounter,mapFor} from './game.js';
import {BOT_NAMES,isBotId,humanIdOk,normalizeBotTarget,rankedRoom} from './allies.js';
import {dailyChallenge,readDailyBest,dailyPace,recordDailyBest} from './daily.js';
import {EXPANDED_MAPS} from './maps.js';
import {STAGES,STAGE_IDS,stageFor} from './stages.js';
import {hudObjective} from './hud-objectives.js';
import {ROLE_LIST,DEFAULT_ROLE,getRole,skillCooldown} from './roles.js';
import {describeEncounter} from './encounters.js';
import {makePainter as makeFlatPainter,drawMinimap} from './art.js';
import {createGameAudio} from './sound.js';
import './hud-v9.css';
import './camp-shell.css';
import {mountCampShell} from './camp-shell.js';

const $=id=>document.getElementById(id);
const camp=mountCampShell($('lobby'));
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
let painter=flatPainter, modernPainter=null, graphics='2D', preference='auto', graphicsJob=0, gfxNote='';
try{preference=localStorage.getItem('fog-lantern:render:v2')||'auto';}catch{}
if(import.meta.env.DEV&&new URLSearchParams(location.search).get('flat')==='1')preference='flat';
const cover=new URL(import.meta.env.BASE_URL+'art/ruins-cover.webp',location.href);
document.documentElement.style.setProperty('--fog-cover','url("'+cover.href+'")');
const SLOT='fog-lantern:v5';
const botChoice=(mode='party')=>normalizeBotTarget(Number($(mode==='solo'?'soloBotTarget':'botTarget').value));
const toggle=(el,on)=>el.classList.toggle('hidden',!on);
const set=(el,text)=>{const out=String(text);if(el.textContent!==out)el.textContent=out;};
function getLocal(){try{return sanitizeProfile(JSON.parse(localStorage.getItem(SLOT)||localStorage.getItem('fog-lantern:v4')||localStorage.getItem('fog-lantern:v3')||localStorage.getItem('fog-lantern:v2')||localStorage.getItem('fog-lantern:v1')||'{}'))}catch{return sanitizeProfile({})}}
let localStore=null;try{localStore=localStorage;}catch{}
const CAMPAIGN_SELECTION='fog-lantern:campaign:v8';
const NEW_MAPS=STAGE_IDS.filter(id=>Object.hasOwn(EXPANDED_MAPS,id));
const icons={classic:'diamond',marsh:'rift',relay:'courier',siege:'omen',keeper:'chain',guardian:'altar',ranger:'lunge',mender:'apothecary',frost:'rift',docks:'courier',mines:'forge',trapper:'supply',lancer:'lunge',tide:'plunge'};
let selection={stage:stageFor('frost').id,role:DEFAULT_ROLE};
try{
  const old=JSON.parse(localStore?.getItem(CAMPAIGN_SELECTION)||'null');
  if(old)selection={stage:stageFor(old.stage).id,role:getRole(old.role).id};
}catch{}
function savedSelection(){
  try{localStore?.setItem(CAMPAIGN_SELECTION,JSON.stringify(selection));}catch{}
}
function campaignRecord(stageId){
  try{
    const raw=Number(localStore?.getItem('fog-lantern:stage-clear:v7:'+stageId));
    return Number.isSafeInteger(raw)&&raw>0&&raw<=86400000?raw:null;
  }catch{return null;}
}
function saveCampaignRecord(world){
  const old=campaignRecord(world.stageId),ms=world.clearMs;
  if(world.phase!=='won'||world.assisted||!Number.isSafeInteger(ms)||ms<=0||ms>86400000||old!==null&&old<=ms)return;
  try{localStore?.setItem('fog-lantern:stage-clear:v7:'+world.stageId,String(ms));}catch{}
}
function updateSelection(){
  const stage=stageFor(selection.stage),role=getRole(selection.role);
  for(const [kind,id] of Object.entries(selection)){
    const controls=document.querySelectorAll('input[name="'+kind+'"]');
    for(const radio of controls)radio.checked=radio.value===id;
  }
  for(const radio of document.querySelectorAll('input[name=stage]')){
    const flag=radio.parentElement.querySelector('.campaign-cleared');
    if(flag)toggle(flag,campaignRecord(radio.value)!==null);
  }
  const detail=$('campaignSelection'),name=document.createElement('strong'),description=document.createElement('span'), q=document.createElement('kbd');
  name.textContent=role.skillName;
  description.className='role-mechanics';description.textContent=role.skillDescription;
  q.setAttribute('data-key','skill');q.textContent=label('skill');
  const header=document.createElement('div');header.append(q,name);
  if($('roleDemo').dataset.role!==role.id||!detail.childElementCount)detail.replaceChildren(header,description);
  else set(detail.querySelector('kbd'),label('skill'));
  $('roleDemo').dataset.role=role.id;
  $('rolePreview').style.setProperty('--demo-tint',role.color);
  if(!NEW_MAPS.includes(stage.id))$('stageOptions').closest('details').open=true;
  set($('soloSummary'),stage.name+' · '+role.name+(botChoice('solo')>0?' · AI 补位':''));
}
function buildSelection(){
  const svgNS='http://www.w3.org/2000/svg';
  const oldStageIds=STAGE_IDS.filter(id=>!NEW_MAPS.includes(id));
  for(const [kind,root,items] of [['stage',$('mapOptions'),NEW_MAPS.map(id=>STAGES[id]).filter(Boolean)],['stage',$('stageOptions'),oldStageIds.map(id=>STAGES[id])],['role',$('roleOptions'),ROLE_LIST]]){
    for(const item of items){
      const card=document.createElement('label'),radio=document.createElement('input'),face=document.createElement('span');
      card.className='campaign-card';
      card.style.setProperty('--pick-tint',item.accent||item.color||'#e9be77');
      radio.type='radio';radio.name=kind;radio.value=item.id;radio.className='sr-only';
      radio.checked=selection[kind]===item.id;
      const icon=document.createElementNS(svgNS,'svg'),use=document.createElementNS(svgNS,'use');
      icon.setAttribute('class','exp-icon');icon.setAttribute('aria-hidden','true');icon.setAttribute('viewBox','0 0 32 32');use.setAttribute('href','#exp-'+(kind==='role'&&item.id==='frost'?'omen':icons[item.id]||'diamond'));icon.append(use);
      face.className='campaign-card-face';
      const title=document.createElement('strong'),brief=document.createElement('small');
      title.textContent=item.name;brief.textContent=kind==='stage'?item.subtitle:item.tag;
      face.append(icon,title,brief);
      if(kind==='stage'){
        if(NEW_MAPS.includes(item.id)){
          face.classList.add('map-face');
          const illustration=document.createElement('span');
          illustration.className='map-card-art';illustration.setAttribute('aria-hidden','true');
          illustration.style.backgroundImage='url("'+(mapArt[item.id]||routePoster(EXPANDED_MAPS[item.id]))+'")';
          face.prepend(illustration);
        }
        const cleared=document.createElement('span');cleared.className='campaign-cleared hidden';cleared.textContent='已通关';face.append(cleared);
      }
      radio.addEventListener('change',()=>{if(radio.checked){selection[kind]=item.id;savedSelection();updateSelection();}});
      card.append(radio,face);root.append(card);
    }
  }
}

let dailyRun=null,dailyBest=null,scorePending=false,worldRound=0;
let profile=getLocal(), onlineProfile=null, runStart=null, registeredRun=false, finalRecorded=false, lastProfileSignature='';
function storeLocal(value){profile=sanitizeProfile(value);try{localStorage.setItem(SLOT,JSON.stringify(profile))}catch{}}
function timeText(ms){const seconds=Math.floor((ms||0)/1000);return (seconds>=60?Math.floor(seconds/60)+' 分 ':'')+(seconds%60)+' 秒'}
function clockText(ms){
  const tenth=Math.floor(Math.abs(ms)/100);
  return Math.floor(tenth/600)+':'+String(Math.floor(tenth/10)%60).padStart(2,'0')+'.'+tenth%10;
}
function updateLobby(){
  const online=Boolean(net.resolveIuiuConfig?.());
  screen.host.disabled=!online;screen.join.disabled=!online;
  $('onlineHint').classList.toggle('offline-notice',!online);
  showError(screen.onlineHint,online?'经典关卡 · 最多 4 人 · 真人局计入排行':'联机仅在 iuiu 版开放。',false);
  updateSelection();
  const challenge=dailyChallenge(), best=readDailyBest(localStore,challenge);
  set($('dailyInfo'),challenge.day.slice(5)+' UTC · '+(best===null?'固定事件 / 标准装备':'本机最快 '+clockText(best)));
  set(screen.stats,profile.clears?('通关 '+profile.clears+' 次 · 最佳 '+timeText(profile.bestMs)):'未通关');
}
$('friendShortcut').addEventListener('click',()=>{
  camp.show('party');
  $('codeInput').focus();
});
function showError(el,s,error=true){set(el,s);el.classList.toggle('error',error);}
let soloRunId=null;
let world=newWorld(), localId='local-keeper', view='menu', room=null, transport=null, host=false, generation=0, roster=[], received=false;
let previousRendered=-1, lastSim=0, lastFrame=0, acc=0, sendAt=0, inputSeq=0, toastUntil=0, lastEvent=0, lastHud=0;
let cinematic=0, teamSignature='', waitingKey='', bagSignature='', pendingReconnect=false, readyNotice=false, joining=false;
let mapOpen=false,storyKey='';
const lessonsSeen=new Set();const remoteInputs=new Map();const keys=new Set();const held={attack:false};
let pointerAim=null, stick={x:0,y:0,id:null}, pulse={dash:false,interact:false,skill:false,jump:false,technique:false,encounter:null,storyChoice:null,equip:null,attack:false};

function flushControls(){keys.clear();held.attack=false;pointerAim=null;pulse={dash:false,interact:false,skill:false,jump:false,technique:false,encounter:null,storyChoice:null,equip:null,attack:false};stick={x:0,y:0,id:null};$('stick').style.transform=''}
let bindingCache={};
const hub=mountHub({
  root:$('shell'),
  onAction(action){
    if(action==='solo')offline();
    else if(action==='leave')leave();
    else if(action==='toggle-audio')toggleAudio();
    else if(action==='toggle-graphics')toggleGraphics();
    else if(action==='resume')hub.close();
  },
  onPauseChange(open){
    flushControls();acc=0;
    if(open&&view==='play')toggle(screen.bag,false);
    updateControlLabels();
  }
});
$('campBindings').addEventListener('click',()=>hub.open('settings'));
$('campGraphics').addEventListener('click',toggleGraphics);
$('soloBotTarget').addEventListener('change',updateSelection);
function updateControlLabels(){
  bindingCache=hub.settings().bindings;
  for(const el of document.querySelectorAll('[data-key]'))set(el,hub.bindingLabel(el.dataset.key));
  set($('moveKeys'),['up','left','down','right'].map(a=>hub.bindingLabel(a).split('/')[0]).join(' '));
}
function boundKeyDown(a){return (bindingCache[a]||[]).some(code=>keys.has(code));}
function label(a){return hub.bindingLabel(a);}
function canPlay(){return view==='play'&&world.phase==='active'&&!world.storyOpen&&!mapOpen&&!hub.isOpen()&&screen.bag.classList.contains('hidden');}
function resetRun(sameRoom=false){
  lastEvent=0;lastHud=0;lastProfileSignature='';bagSignature='';teamSignature='';waitingKey='';
  finalRecorded=false;registeredRun=false;runStart=null;pendingReconnect=false;readyNotice=false;lastSim=0;acc=0;sendAt=0;scorePending=false;
  if(!sameRoom)inputSeq=0;
  audio?.resetEvents?.();toastUntil=0;set(screen.toast,'');
  remoteInputs.clear();lessonsSeen.clear();flushControls();
}
function setView(next){
  if(hub.isOpen())hub.close();
  view=next;
  if(next!=='play'){mapOpen=false;toggle($('mapModal'),false);storyKey='';toggle($('storyModal'),false);}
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
  if(!s||s.version!==WORLD_VERSION||s.mode!=='online'||s.stageId!=null&&s.stageId!=='classic'||s.botTarget!==room?.botTarget||s.assisted!==(s.botTarget>0)||!Array.isArray(s.encounters)||s.encounters.length!==0||!['waiting','active','won','defeat'].includes(s.phase)||!Number.isSafeInteger(s.tick)||s.tick<0||s.round!=null&&(!Number.isSafeInteger(s.round)||s.round<0)||!Number.isFinite(s.time)||!s.players||!Array.isArray(s.torches)||s.torches.length!==2||!Array.isArray(s.enemies)||!Array.isArray(s.events)||!Array.isArray(s.drops)||!Array.isArray(s.projectiles)||!s.boss)return false;
  const entries=Object.entries(s.players);
  if(entries.length>4||entries.some(([k,p])=>!playerIdOk(k)||!p||(p.bot===true)!==isBotId(k)||typeof p.name!=='string'||!Number.isFinite(p.hp)||!Number.isFinite(p.maxHp)||!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isFinite(p.jumpHeight)||p.jumpHeight<0||p.jumpHeight>50||!p.eq||!Array.isArray(p.owned)))return false;
  return s.enemies.length<=20&&s.events.length<=45&&s.drops.length<50&&s.projectiles.length<=24;
}
function roomSnapshot(s){
  if(host||!validWorld(s)||(received&&s.tick<world.tick))return;
  const nextRound=s.round??0;
  if(nextRound<worldRound||nextRound>worldRound&&scorePending)return;
  if(nextRound>worldRound){worldRound=nextRound;resetRun(true);}
  world=s;received=true;
  if(room&&world.phase==='active'&&(view==='waiting'||view==='finished')){setView('play');beginRankedRun();}
  if(room&&world.phase==='waiting'&&view!=='waiting'){setView('waiting');}
  if(room&&world.phase!=='waiting'&&world.phase!=='active'&&view!=='finished')showEnd();
}
function handleStatus(s){
  const state=typeof s==='string'?s:s?.state;
  if(state==='reconnecting'){pendingReconnect=true;if(room&&view==='finished')$('retry').disabled=true;showError(screen.roomError,'连接中断，正在重连…');message('正在重新连接房间…',3);}
  if(state==='connected'){
    if(pendingReconnect)message('已重新连接。');
    pendingReconnect=false;if(room&&view==='finished')$('retry').disabled=scorePending;showError(screen.roomError,'',false);
  }
  if(state==='disconnected'&&!joining){
    pendingReconnect=true;if(room&&view==='finished')$('retry').disabled=true;const note='连接已断开。可返回入口，重新加入房间。';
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
  set(screen.roomState,joining?'正在连接 iuiu，首次可能需要等待。':target?'补至 '+target+' 人 · 真人优先 · 不上榜':host?'分享房间码，满 2 位真人即可出发。':'等待房主开始远征。');
  toggle(screen.roomStart,Boolean(host&&room));screen.roomStart.disabled=list.length<(target?1:2);
  $('shareInvite').disabled=!room;
  toggle($('inviteText'),false);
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
  if(typeof transport.saveProfile==='function'){
    const g=generation;
    Promise.resolve(transport.saveProfile(onlineProfile)).catch(()=>{
      if(g===generation)message('云存档暂时未同步，已保留本地记录。',4);
    });
  }
  if(won&&rankedRoom(room.botTarget,world.assisted)){
    if(!runStart||typeof transport.submitScore!=='function'){set($('endRank'),'本局未上传联机榜。');return;}
    const t=transport, round=worldRound, ms=world.clearMs, score=p.kills*20+100+Math.floor(180000/(ms||1000));
    const same=()=>t===transport&&round===worldRound;
    scorePending=true;set($('endRank'),'联机成绩上传中…');
    runStart.then(ok=>{
      if(!same())return;
      if(!ok)throw new Error('No ranked run');
      return t.submitScore({score,clearMs:ms});
    }).then(()=>{if(same())set($('endRank'),'已提交联机榜 · '+score+' 分');})
    .catch(()=>{if(same())set($('endRank'),'联机成绩未确认，本地记录已保留。');})
    .finally(()=>{if(same()){scorePending=false;$('retry').disabled=pendingReconnect;}});
  }
}
function beginRankedRun(){
  if(!room||!transport||registeredRun)return;
  registeredRun=true;
  const t=transport,g=generation,r=worldRound;
  runStart=rankedRoom(room.botTarget,world.assisted)&&typeof t.startRun==='function'?Promise.resolve(t.startRun()).then(()=>true,()=>false):null;
  if(!onlineProfile&&typeof t.loadProfile==='function')Promise.resolve(t.loadProfile()).then(p=>{if(g===generation&&r===worldRound&&p&&!finalRecorded)onlineProfile=sanitizeProfile(p);}).catch(()=>{});
}
function dispose(t){
  try{return Promise.resolve(typeof t.destroy==='function'?t.destroy():t.leave()).catch(()=>{});}
  catch{return Promise.resolve();}
}
async function connect(create){
  if(joining||!net.resolveIuiuConfig?.())return;
  const code=screen.code.value.trim();
  if(!create&&!/^[A-Za-z0-9_-]{3,32}$/.test(code)){showError(screen.onlineHint,'请输入 3–32 位字母、数字、下划线或短横线组成的房间码。');screen.code.focus();return;}
  requestAudioFromGesture();
  joining=true;generation++;const g=generation;resetRun();worldRound=0;dailyRun=null;
  const target=create?botChoice():0;
  world=newWorld('online',undefined,target); room=null; roster=[]; onlineProfile=null; host=false; received=false; localId='';
  showError(screen.roomError,'',false);setView('waiting');
  try{
    const t=net.createTransport({onState:s=>{if(g===generation)roomSnapshot(s);},onEvent:e=>{if(g===generation)roomEvent(e);},onStatus:s=>{if(g===generation)handleStatus(s);}});
    transport=t;
    const name=cleanName(screen.name.value);
    const res=await (create?t.createRoom({name,botTarget:target}):t.joinRoom({code,name}));
    if(g!==generation){await dispose(t);return;}
    if(!res||!playerIdOk(res.playerId))throw new Error('平台没有返回有效的房间成员身份。');
    room={roomCode:String(res.roomCode).slice(0,32),botTarget:normalizeBotTarget(res.botTarget)};screen.code.value=room.roomCode;localId=res.playerId;host=Boolean(res.isHost);joining=false;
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
  world=newWorld();localId='local-keeper';dailyRun=null;dailyBest=null;worldRound=0;resetRun();setView('menu');
  if(t)dispose(t);
}
function offline(challenge=null,stageId=selection.stage,roleId=selection.role){
  if(transport)leave();
  requestAudioFromGesture(challenge?DEFAULT_ROLE:roleId, challenge?'classic':stageId);
  dailyRun=challenge;
  dailyBest=challenge?readDailyBest(localStore,challenge):null;
  generation++;resetRun();room=null;transport=null;host=true;received=false;localId='local-keeper';
  const qaSeed=import.meta.env.DEV&&new URLSearchParams(location.search).has('qa')?new URLSearchParams(location.search).get('seed'):null;
  world=newWorld('offline',challenge?.seed??(qaSeed==null?undefined:Number(qaSeed)),challenge?0:botChoice('solo'),challenge?'classic':stageFor(stageId).id);soloRunId=globalThis.crypto?.randomUUID?.()||('solo-'+Date.now()+'-'+Math.random().toString(36).slice(2));
  addPlayer(world,localId,cleanName(screen.name.value||'守灯人'),challenge?null:profile,challenge?null:hub.getBuild(),challenge?DEFAULT_ROLE:getRole(roleId).id);fillAllies(world);
  setView('play');message(challenge?'固定事件 · 标准装备 · 单人计时。':stageFor(world.stageId).entryHint,5);
}
function startRoom(){
  requestAudioFromGesture();
  if(!host||!room||joining||!startWorld(world))return;
  setView('play');beginRankedRun();
  try{transport?.sendSnapshot(world)}catch{}
}
async function copyCode(){
  if(!room?.roomCode)return;
  try{await navigator.clipboard.writeText(room.roomCode);showError(screen.roomError,'房间码已复制。',false);}
  catch{showError(screen.roomError,'房间码：'+room.roomCode,false);}
}
async function shareInvite(){
  if(!room?.roomCode)return;
  const invite='一起玩《雾灯遗迹》：https://11i.xyz/greenna717/fog-lantern-ruins\n打开游戏后输入房间码：'+room.roomCode;
  try{await navigator.clipboard.writeText(invite);showError(screen.roomError,'邀请已复制，可以发给朋友。',false);}
  catch{const field=$('inviteText');field.value=invite;toggle(field,true);field.focus();field.select();showError(screen.roomError,'请手动复制这段邀请。',false);}
}
function retryRun(){
  if(view!=='finished')return;
  if(!room){offline(dailyRun,world.stageId,world.players[localId]?.roleId);return;}
  if(!host||pendingReconnect||scorePending)return;
  const previous=world,r=worldRound+1;
  const next=newWorld('online',undefined,room.botTarget);
  next.tick=previous.tick+1;next.round=r;
  syncRoster(next,roster);
  if(!Object.hasOwn(next.players,localId))addPlayer(next,localId,cleanName(screen.name.value));
  world=next;worldRound=r;resetRun(true);setView('waiting');
  try{transport?.sendSnapshot(world);}catch{}
}
function showEnd(){
  if(view==='finished')return;
  const won=world.phase==='won',p=world.players[localId];
  set($('endRank'),'');
  if(!finalRecorded){
    finalRecorded=true;
    if(dailyRun){
      const record=recordDailyBest(localStore,dailyRun,world);
      const note=won?(!record.eligible?'本局未计入试炼记录。':record.improved?(record.previousMs===null?'首次完成':'刷新个人纪录')+(record.saved?' · 已存本机':' · 无法写入本机'):'个人最佳 '+clockText(record.bestMs)):'未完成；可用相同种子再挑战。';
      set($('endRank'),note);
    }else {
      const updated=extractProgress(profile,p,world);
      if(!room&&world.stageId!=='classic')updated.bestMs=profile.bestMs;
      if(!room)saveCampaignRecord(world);
      storeLocal(updated);
    }
    if(room)saveOnlineProgress(won);
    else if(!dailyRun&&p&&soloRunId){
      try{const reward=hub.awardRun({runId:soloRunId,won,elapsedMs:won?world.clearMs:Math.round((world.time-world.startedAt)*1000),kills:p.kills,coins:p.coins});
        Promise.resolve(reward).catch(()=>message('营地进度暂未保存。',3));
      }catch{message('营地进度暂未保存。',3);}
    }
  }
  setView('finished');toggle(screen.summary,true);toggle($('retry'),!room||host);
  const stage=stageFor(world.stageId),next=STAGE_IDS[STAGE_IDS.indexOf(stage.id)+1];
  toggle($('nextStage'),Boolean(!room&&!dailyRun&&won&&next));
  if(next)set($('nextStage'),'下一关 · '+STAGES[next].name);
  $('retry').disabled=scorePending||Boolean(room&&pendingReconnect);
  set($('retry'),room?'原队再来一局':dailyRun?'重试同一试炼':'再来一局');
  if(!dailyRun&&!$('endRank').textContent)set($('endRank'),world.assisted?'AI 补位练习 · 不计联机排名':room?(host?'可和原队再开一局。':'房主可发起下一局。'):'离线训练 · 不计联机排名');
  set($('endTitle'),won?'雾灯重燃':'远征失利');
  set($('endNote'),won?(dailyRun?'试炼装备仅在本局有效；通关时间与普通远征分开记录。':stage.winText):'别急着冲进红圈。找到宝箱、换好装备后，再试一次。');
  $('endStats').replaceChildren();
  for(const cell of [won?'用时 '+(dailyRun?clockText(world.clearMs):timeText(world.clearMs)):'未通关',...(world.assisted?['AI 协助 · 不上榜']:[]),...(!room&&!dailyRun?[stage.name,getRole(p?.roleId).name]:[]),'击败 '+(p?.kills||0)+' 只','雾银 '+(p?.coins||0)]){
    const el=document.createElement('span');el.textContent=cell;$('endStats').append(el);
  }
  requestAnimationFrame(()=>(!$('nextStage').classList.contains('hidden')?$('nextStage'):room&&(!host||$('retry').disabled)?$('endLeave'):$('retry')).focus());
}
let journalKey='';
const journalSeen=new WeakMap();
function journalContent(){
  const entries=Array.isArray(world.storyJournal)?world.storyJournal:[];
  return JSON.stringify(entries);
}
function journalBadge(){
  const button=$('mapButton');
  const content=journalContent(),hasNew=content!=='[]'&&journalSeen.get(world)!==content;
  if(button.classList.contains('new-journal')!==hasNew){
    button.classList.toggle('new-journal',hasNew);
    button.setAttribute('aria-label','打开地图与线索'+(hasNew?'（有新记录）':''));
  }
}
function renderFieldMap(){
  const map=mapFor(world),stage=stageFor(world.stageId),canvas=$('bigMap');
  const height=Math.max(260,Math.round(canvas.width*map.h/map.w));
  if(canvas.height!==height)canvas.height=height;
  drawMinimap(canvas,world,localId);
  set($('mapTitle'),stage.name+' · 地图与线索');
  set($('mapGoal'),hudObjective(world,world.players[localId]));
  const entries=Array.isArray(world.storyJournal)?world.storyJournal:[];
  const key=JSON.stringify([world.stageId,entries]);
  if(key===journalKey)return;
  journalKey=key;const list=$('storyJournal');list.replaceChildren();
  for(const entry of entries.length?entries:[{name:'尚无记录',text:'靠近地图上的人物或碑文，按 '+label('interact')+' 查看。'}]){
    const li=document.createElement('li'),name=document.createElement('strong');
    name.textContent=entry.name+'：';li.append(name,entry.text);list.append(li);
  }
}
function toggleFieldMap(force){
  const next=typeof force==='boolean'?force:!mapOpen;
  if(next&&(view!=='play'||hub.isOpen()||world.storyOpen||!screen.bag.classList.contains('hidden')))return;
  if(mapOpen===next)return;
  mapOpen=next;flushControls();acc=0;toggle($('mapModal'),next);
  if(next){journalSeen.set(world,journalContent());journalBadge();journalKey='';renderFieldMap();$('mapTitle').focus();}else $('mapButton').focus();
}
function chooseStory(id){
  if(view!=='play'||!world.storyOpen||pulse.storyChoice)return;
  if(id!=='close'&&!world.storyOpen.choices?.some(c=>c.id===id))return;
  pulse.storyChoice=id;
}
function renderStory(){
  const panel=$('storyModal'),story=view==='play'&&!room?world.storyOpen:null;
  if(!story){
    if(storyKey){storyKey='';toggle(panel,false);const target=screen.hint.classList.contains('hidden')?$('mapButton'):screen.hint;target.focus({preventScroll:true});}
    return;
  }
  const key=JSON.stringify(story);
  if(key===storyKey)return;
  if(!storyKey)flushControls();
  storyKey=key;
  set($('storyTitle'),story.name);
  set($('storyText'),story.text);
  set($('storyResult'),story.result||'');
  set($('storyPrompt'),story.prompt||'');
  set($('storyKind'),story.kind==='npc'?'旅人对话':story.kind==='clue'?'线索发现':'遗迹机关');
  const actions=$('storyChoices');actions.replaceChildren();
  for(const choice of story.choices||[]){
    if(choice.id==='close')continue;
    const b=document.createElement('button');b.type='button';b.className='button secondary';
    const label=document.createElement('strong');label.textContent=choice.label;b.append(label);
    if(choice.hint){const desc=document.createElement('small');desc.textContent=choice.hint;b.append(desc);}
    b.addEventListener('click',()=>chooseStory(choice.id));actions.append(b);
  }
  toggle(panel,true);$('storyTitle').focus({preventScroll:true});
}
$('mapButton').addEventListener('click',()=>toggleFieldMap());
$('mapClose').addEventListener('click',()=>toggleFieldMap(false));
$('storyClose').addEventListener('click',()=>chooseStory('close'));
function openBag(){
  if(view!=='play'||hub.isOpen()||mapOpen||world.storyOpen)return;
  const on=screen.bag.classList.contains('hidden');toggle(screen.bag,on);
  if(on){flushControls();renderBag(true);$('bagClose').focus();}
}
function renderBag(force=false){
  const p=world.players[localId];if(!p)return;
  const k=JSON.stringify([p.owned,p.eq]);
  if(k===bagSignature&&!force)return;
  bagSignature=k;
  set($('bagStats'),'伤害 '+(22+stat(p,'damage'))+' · 体力 '+p.maxHp+' · '+getRole(p.roleId).skillName+' '+skillCooldown(p,stat(p,'skill')).toFixed(2)+'秒 · '+(room?'联机不暂停':'离线已暂停'));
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
function showNearbyLesson(){
  const p=world.players[localId];
  if(!p||p.hp<=0)return;
  const close=(e,r)=>e.hp>0&&Math.hypot(e.x-p.x,e.y-p.y)<r;
  const enemies=world.enemies;
  const tip=(!lessonsSeen.has('plunge')&&enemies.some(e=>e.kind==='charger'&&close(e,155)))?['plunge','冲锋怪开始蓄力时，'+label('jump')+' 跳起再按 '+label('technique')+'，坠斩可打断。']
    :(!lessonsSeen.has('lunge')&&enemies.some(e=>e.kind==='weaver'&&close(e,160)))?['lunge','远程怪拉开距离了。用 '+label('dash')+' 闪避接 '+label('technique')+'，直线突刺追上。']
    :(!lessonsSeen.has('cleave')&&enemies.filter(e=>close(e,155)).length>=2)?['cleave','两只怪靠近时，地面按 '+label('technique')+'，用横扫同时命中。']:null;
  if(tip){lessonsSeen.add(tip[0]);message(tip[1],4);}
}
screen.objective.closest('.hud-left').append($('encounterTask'));
const hudNotices=document.createElement('div');
hudNotices.className='hud-notices';
screen.hud.append(hudNotices);
hudNotices.append($('encounterPanel'),screen.hint,screen.toast);
function updateHud(now,force=false){
  if(!force&&now-lastHud<100)return;
  lastHud=now;
  if(canPlay()&&!room&&!dailyRun&&now>toastUntil)showNearbyLesson();
  const p=world.players[localId], stage=stageFor(world.stageId), role=getRole(p?.roleId), lit=world.torches.reduce((n,t)=>n+(t.lit?1:0),0);
  const crew=Object.values(world.players), botCount=crew.filter(q=>q.bot).length;
  set(screen.mode,room?(world.assisted?'联机 · AI 协助':'联机 '+crew.length+'/4'):dailyRun?'每日试炼':(botCount?'离线 + '+botCount+' AI':'离线训练'));
  set(screen.objective,hudObjective(world,p));
  journalBadge();
  set($('bossName'),stage.finale.name);
  toggle($('briefHud'),view==='play');
  set($('briefHud'),stage.name+' · '+role.name);
  set(screen.torch,lit+' / 2 灯');
  toggle($('dailyPace'),Boolean(dailyRun)&&view==='play');
  if(dailyRun){
    const elapsed=Math.max(0,Math.round((world.time-world.startedAt)*1000)), pace=dailyPace(dailyBest,elapsed);
    set($('dailyPace'),'试炼 '+clockText(elapsed)+(pace?' · '+(pace.deltaMs>0?'已超出 '+clockText(pace.deltaMs):'距最佳剩 '+clockText(pace.remainingMs)):' · 本机暂无纪录'));
  }
  if(p){
    const ratio=Math.max(0,Math.min(100,Math.round(100*p.hp/p.maxHp)));
    screen.healthFill.style.width=ratio+'%'; screen.health.setAttribute('aria-valuemax',p.maxHp);screen.health.setAttribute('aria-valuenow',p.hp);
    set(screen.hpText,p.hp+' / '+p.maxHp);
    const zone=(mapFor(world).zones||ZONES).reduce((best,z)=>!best||Math.hypot(z.x-p.x,z.y-p.y)<Math.hypot(best.x-p.x,best.y-p.y)?z:best,null);
    set($('areaName'),zone?.name||'雾灯遗迹');
    const cooldown=Math.max(0,p.skillCd||0),cap=skillCooldown(p,stat(p,'skill'));
    set($('skillName'),role.skillName);set($('keySkill'),role.skillName);
    set($('touchSkill'),role.skillShort||role.skillName);
    $('skillFill').style.width=(100*(1-Math.min(1,cooldown/cap)))+'%';
    set($('skillText'),cooldown>.02?cooldown.toFixed(1)+'秒':'可用');
    $('touchSkill').classList.toggle('cooldown',cooldown>.02);
    $('touchSkill').setAttribute('aria-label',role.skillName+(cooldown>.02?'冷却中':'可用'));
    set($('comboText'),p.comboFor>0&&p.combo>1?p.combo+' 连击':'');
    const move=Object.hasOwn(TECHNIQUES,p.techMove)?p.techMove:nextTechnique(p),spec=TECHNIQUES[move];
    const readout=$('techReadout');
    if(readout){
      readout.dataset.move=move;
      toggle(readout,Boolean(view==='play'&&(p.techMove||move!=='cleave'||p.boonTime>0||p.forgeTime>0)));
    }
    const techniqueText=p.techMove?'准备 '+spec.name:spec.name;
    set($('techniqueLabel'),techniqueText+(p.boonTime>0?' · '+(p.boon==='ember'?'赤焰':'雾纱')+' '+Math.ceil(p.boonTime)+'秒':'')+(p.forgeTime>0?' · '+(p.forge==='quick'?'疾锋':'远锋')+' '+Math.ceil(p.forgeTime)+'秒':''));
    const techButton=$('touchTechnique');
    techButton.dataset.move=move;
    set(techButton,p.techMove?'蓄势':move==='plunge'?'坠斩':move==='lunge'?'突刺':move==='riposte'?'回旋斩':'重斩');
    toggle($('attackTip'),false); // Keyboard tutorials only when a lesson is relevant.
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
  if(mapOpen)renderFieldMap();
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
  const hint=canPlay()?nearbyHint(world,p):'';
  toggle(screen.hint,Boolean(hint));
  toggle($('touchUse'),Boolean(hint));
  if(hint){
    set(screen.hint.lastElementChild,hint);
    $('touchUse').setAttribute('aria-label',hint);
  }
  if(!screen.bag.classList.contains('hidden'))renderBag();
}
const AUDIO_PREF='fog-lantern:audio:v8';
let audioPrefs={enabled:true,volume:.58};
try{
  const previous=JSON.parse(localStore?.getItem(AUDIO_PREF)||'null');
  if(previous&&typeof previous.enabled==='boolean'&&Number.isFinite(previous.volume))
    audioPrefs={enabled:previous.enabled,volume:Math.max(0,Math.min(1,previous.volume))};
}catch{}
const audio=createGameAudio({volume:audioPrefs.volume});
let sound=false, lastScene='', audioPending=false, audioRevision=0, audioBlocked=false;
function soundPrefsUi(){
  $('lobbyAudio').setAttribute('aria-pressed',String(audioPrefs.enabled));
  set($('lobbyAudio'),audioPrefs.enabled?(audioPrefs.volume>0?'开局开启声音':'音量为 0'):'开局静音');
  $('lobbyVolume').value=String(Math.round(audioPrefs.volume*100));
  set($('volumeLabel'),Math.round(audioPrefs.volume*100)+'%');
  $('soundButton').setAttribute('aria-pressed',String(sound));
  set($('soundButton').firstElementChild,sound?(audioPrefs.volume>0?'静音':'音量 0'):audioBlocked?'启声':'声音');
  $('soundButton').title=sound?'点击静音；音量可在大厅调整':'点击开启声音';
}
function persistAudio(){try{localStore?.setItem(AUDIO_PREF,JSON.stringify(audioPrefs));}catch{}}
function requestAudioFromGesture(roleId,stageId){
  if(!audioPrefs.enabled||audioPrefs.volume<=0)return;
  audio.prime?.({roleId:roleId||world.players[localId]?.roleId||DEFAULT_ROLE,stageId:stageId||world.stageId});
  if(audioPending||sound)return;
  const rev=++audioRevision;audioPending=true;
  audio.setEnabled(true);
  // Call within the trusted button gesture, before waiting for a room or fetching assets.
  void audio.unlock().then(ok=>{
    if(rev!==audioRevision)return;
    audioPending=false;
    sound=ok===true&&audioPrefs.enabled;
    audioBlocked=!sound&&audioPrefs.enabled;
    if(!sound)audio.setEnabled(false);
    else audio.prime?.({roleId:roleId||world.players[localId]?.roleId||DEFAULT_ROLE,stageId:stageId||world.stageId});
    lastScene='';soundScene();soundPrefsUi();
    if(audioBlocked&&view==='play')message('浏览器还未启声，点右上角「启声」重试。',4);
  }).catch(()=>{
    if(rev!==audioRevision)return;
    audioPending=false;audioBlocked=true;sound=false;audio.setEnabled(false);soundPrefsUi();
  });
}
function soundScene(){
  if(!sound)return;
  const state=view==='menu'||view==='waiting'?'lobby':world.phase==='won'?'victory':world.phase==='defeat'?'defeat':world.bossActive?'boss':'field';
  const key=state+':'+world.stageId;
  if(key!==lastScene){lastScene=key;audio.setScene(state,world.stageId);}
}
function playEvent(e){
  if(!sound||!audio)return;
  if(!['torch','loot','hit','sweep','hurt','kill','victory','revive','dash','heal','equip','coin','telegraph','skill','bossPhase','bolt','combo','defeat','jump','land','impact','cleave','lunge','plunge','riposte','techReady','encounterAlarm','encounterResult','storyOpen','puzzleStep','puzzleWrong','puzzleSolved','npcTrade'].includes(e.kind))return;
  if((e.kind==='loot'||e.kind==='equip'||e.kind==='coin')&&e.id!==localId)return;
  const p=world.players[localId];
  const dx=p&&Number.isFinite(e.x)?e.x-p.x:0,dy=p&&Number.isFinite(e.y)?e.y-p.y:0,d=Math.hypot(dx,dy);
  if(d>660&&!['victory','bossPhase','defeat'].includes(e.kind))return;
  const pan=Math.max(-1,Math.min(1,dx/350));
  audio.play(e.kind,{pan,roleId:e.roleId,variant:e.variant,storyKind:e.storyKind,weapon:e.move,foe:e.foe,combo:e.combo,direction:e.direction,material:e.material,attackId:e.attackId,attackerId:e.id,eventId:e.eid,hitConfirmed:e.contact,interrupted:e.interrupted,gain:Math.max(.18,1-d/700)});
}
function updateGraphics(){
  const t=graphics==='3D'?'3D 场景':graphics==='loading'?'载入 3D…':'2D 场景';
  set($('gfxLabel'),t);set($('campGfxStatus'),'当前：'+t);set($('gfxButton').firstElementChild,graphics==='3D'?'3D':'2D');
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
    if(e.kind==='riposte'&&e.id===localId)message('回旋斩！',1.1);
    if(e.kind==='hit'&&e.move==='plunge'&&e.interrupted&&e.id===localId)message('坠斩打断了蓄力！',1.35);
    if(e.kind==='victory')message('雾灯重燃，远征完成！');
    playEvent(e);
  }
  const p=world.players[localId];
  if(p&&!finalRecorded&&!dailyRun){
    const sig=JSON.stringify([p.owned,p.eq]);
    if(sig!==lastProfileSignature&&world.phase==='active'){
      lastProfileSignature=sig;
      storeLocal(extractProgress(profile,p,world));
    }
  }
}
function input(){
  if(!canPlay())return {...EMPTY,seq:++inputSeq,equip:pulse.equip,storyChoice:pulse.storyChoice};
  const mx=Number(boundKeyDown('right'))-Number(boundKeyDown('left'))+stick.x;
  const my=Number(boundKeyDown('down'))-Number(boundKeyDown('up'))+stick.y;
  const p=world.players[localId];
  let ax=0,ay=0;
  if(pointerAim&&p){
    const wx=painter.toWorld(pointerAim.x,pointerAim.y);
    const dx=wx.x-p.x,dy=wx.y-p.y,d=Math.hypot(dx,dy);if(d>4){ax=dx/d;ay=dy/d;}
  }
  return cleanInput({seq:++inputSeq,mx,my,ax,ay,attack:boundKeyDown('attack')||held.attack||pulse.attack,interact:pulse.interact,dash:pulse.dash,skill:pulse.skill,jump:pulse.jump,technique:pulse.technique,encounter:pulse.encounter,storyChoice:pulse.storyChoice,equip:pulse.equip});
}
function consume(){pulse.dash=false;pulse.skill=false;pulse.jump=false;pulse.technique=false;pulse.encounter=null;pulse.storyChoice=null;pulse.interact=false;pulse.equip=null;pulse.attack=false;}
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
    if(!room&&view==='play'&&(hub.isOpen()||mapOpen||!screen.bag.classList.contains('hidden'))){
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
  analyzeEvents();renderStory();
  if(view==='play'&&['defeat','won'].includes(world.phase))showEnd();
  if(toastUntil&&now>toastUntil){screen.toast.textContent='';toastUntil=0;}
  if(view!=='waiting')updateHud(now);
  const sample=!host&&typeof transport?.sampleSnapshot==='function'?transport.sampleSnapshot(dt):null;
  paintSafe(sample&&validWorld(sample)?sample:world,cinematic,view==='waiting');
  requestAnimationFrame(run);
}
$('solo').addEventListener('click',()=>offline());
$('daily').addEventListener('click',()=>offline(dailyChallenge()));
$('shareInvite').addEventListener('click',shareInvite);
screen.host.addEventListener('click',()=>connect(true));screen.join.addEventListener('click',()=>connect(false));
screen.code.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();connect(false);}});
$('menuButton').addEventListener('click',()=>hub.open('pause'));$('roomLeave').addEventListener('click',leave);$('endLeave').addEventListener('click',leave);
$('retry').addEventListener('click',retryRun);
$('nextStage').addEventListener('click',()=>{
  if(room||dailyRun||view!=='finished'||world.phase!=='won')return;
  const next=STAGE_IDS[STAGE_IDS.indexOf(world.stageId)+1];if(!next)return;
  selection={stage:next,role:getRole(world.players[localId]?.roleId).id};savedSelection();
  offline(null,selection.stage,selection.role);
});screen.roomStart.addEventListener('click',startRoom);screen.roomCode.addEventListener('click',copyCode);
$('bagButton').addEventListener('click',openBag);$('bagClose').addEventListener('click',openBag);
function toggleAudio(){
  if(sound||audioPending){audioPrefs.enabled=false;audioRevision++;audioPending=false;sound=false;audioBlocked=false;audio.setEnabled(false);}
  else {audioPrefs.enabled=true;if(audioPrefs.volume===0)audioPrefs.volume=.58;audio.setVolume(audioPrefs.volume);requestAudioFromGesture();}
  persistAudio();soundPrefsUi();
}
$('soundButton').addEventListener('click',toggleAudio);
$('lobbyAudio').addEventListener('click',()=>{
  if(audioPrefs.enabled){audioPrefs.enabled=false;audioRevision++;audioPending=false;sound=false;audioBlocked=false;audio.setEnabled(false);}
  else {audioPrefs.enabled=true;if(audioPrefs.volume===0)audioPrefs.volume=.58;audio.setVolume(audioPrefs.volume);requestAudioFromGesture();}
  persistAudio();soundPrefsUi();
});
$('lobbyVolume').addEventListener('input',e=>{
  const volume=Math.max(0,Math.min(1,Number(e.target.value)/100));if(!Number.isFinite(volume))return;
  audioPrefs.volume=volume;audio.setVolume(volume);persistAudio();soundPrefsUi();
});
function toggleGraphics(){
  if(graphics==='3D'||graphics==='loading'){preference='flat';useFlat(true);}
  else {preference='auto';useThree(true);}
  try{localStorage.setItem('fog-lantern:render:v2',preference);}catch{}
}
$('gfxButton').addEventListener('click',toggleGraphics);
function cueSkill(){
  if(!canPlay())return;
  const p=world.players[localId];
  if((p?.skillCd||0)>.09){message(getRole(p.roleId).skillName+'还需 '+p.skillCd.toFixed(1)+' 秒冷却。',1.1);return;}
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
  if(world.storyOpen){
    if(e.key==='Escape'&&!e.repeat){e.preventDefault();chooseStory('close');}
    return;
  }
  if(mapOpen){if(e.key==='Escape'&&!e.repeat){e.preventDefault();toggleFieldMap(false);}return;}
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
buildSelection();updateLobby();soundPrefsUi();updateGraphics();updateControlLabels();requestAnimationFrame(run);
if(preference!=='flat')setTimeout(()=>useThree(),80);

