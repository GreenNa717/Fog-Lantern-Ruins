import {createEncounters,describeEncounter,ENCOUNTER_TYPES} from './encounters.js';
import {allyIntent,BOT_NAMES,isBotId,humanIdOk,normalizeBotTarget,dropBotRoute} from './allies.js';
export const MAP={w:1780,h:1220};
export const COLORS=['#e9b568','#79c9bc','#aca5ee','#e88c87'];
export const SPAWN={x:201,y:641};
export const RUN_SPEED=245;
export const DASH_RANGE=118;
export const SKILL_RANGE=149;
export const JUMP_DURATION=.68;
export const JUMP_PEAK=49;
export const JUMP_CLEARANCE=19;
export const JUMP_COOLDOWN=.90;
export const SWEEP_WINDUP=.083;
export const WORLD_VERSION=5;
export const TECHNIQUES=Object.freeze({
 cleave:{name:'破雾重斩',wind:.32,cd:.94,reach:116,damage:43,shape:'arc',color:'#ffd186'},
 lunge:{name:'踏雾突刺',wind:.065,cd:.66,reach:151,damage:34,shape:'line',color:'#95eee3'},
 plunge:{name:'坠灯震斩',wind:.16,cd:.92,reach:94,damage:31,shape:'circle',color:'#d9baff'}
});

export const GATE={id:'high',x:779,y:327,w:80,h:136};
export const ALT_GATE={id:'low',x:779,y:902,w:80,h:135};
export const GATES=[GATE,ALT_GATE];
export const WALLS=[
 {x:779,y:0,w:80,h:327},{x:779,y:463,w:80,h:439},{x:779,y:1037,w:80,h:183},
 {x:371,y:260,w:143,h:27},{x:488,y:168,w:29,h:91},{x:579,y:420,w:28,h:103},
 {x:92,y:330,w:130,h:20},{x:273,y:487,w:21,h:96},{x:1189,y:202,w:138,h:23},
 {x:1324,y:231,w:22,h:108},{x:1059,y:542,w:170,h:23},
 {x:326,y:927,w:151,h:22},{x:596,y:1014,w:21,h:93},{x:1069,y:801,w:166,h:22},
 {x:1262,y:896,w:22,h:115},{x:1490,y:380,w:174,h:24},{x:1558,y:616,w:23,h:148}
];
export const TORCHES=[{id:'west',x:406,y:564,name:'苔阶灯'},{id:'north',x:652,y:259,name:'石庭灯'}];
export const CHEST={id:'silver',x:520,y:394,name:'沉银宝箱'};
export const CHEST2={id:'echo',x:522,y:1035,name:'回音藏匣'};
export const CHESTS=[CHEST,CHEST2];
export const CAMP={x:207,y:750};
export const ZONES=[
 {id:'camp',x:224,y:686,name:'沉灯营地'},{id:'garden',x:634,y:292,name:'石庭'},
 {id:'marsh',x:487,y:1016,name:'回音湿地'},{id:'trail',x:962,y:971,name:'下层回廊'},
 {id:'arena',x:1130,y:363,name:'守灯祭坛'},{id:'east',x:1575,y:595,name:'碎石前庭'}
];
export const ITEMS={
 ash:{name:'守夜短剑',slot:'weapon',symbol:'⚔',detail:'基础武器 · 22 伤害',color:'#8bb4be'},
 silver:{name:'雾银短刃',slot:'weapon',symbol:'⚔',detail:'攻击伤害 +11，斩击距离 +14',color:'#e7b770',damage:11,reach:14},
 weave:{name:'石纹灯袍',slot:'armor',symbol:'◇',detail:'体力上限 +24，受伤减少 22%',color:'#92d4bc',hp:24,reduction:.22},
 echo:{name:'回声护符',slot:'charm',symbol:'✧',detail:'闪避冷却 -0.45 秒，奔跑略快',color:'#b9a9ef',dash:.45,speed:22},
 lens:{name:'潮汐镜片',slot:'charm',symbol:'◈',detail:'震击伤害 +12，震击冷却 -1.15 秒',color:'#93cadd',burst:12,skill:1.15},
 core:{name:'雾灯核心',slot:'charm',symbol:'✦',detail:'通关纪念 · 攻击伤害 +7，体力上限 +14',color:'#f2d493',damage:7,hp:14}
};
export const EMPTY={seq:0,mx:0,my:0,ax:0,ay:0,attack:false,interact:false,dash:false,skill:false,jump:false,technique:false,encounter:null,equip:null};
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const norm=(x,y)=>{const d=Math.hypot(x,y);return d?[x/d,y/d]:[0,0]};
const alive=p=>p.hp>0;
export const playerIdOk=id=>typeof id==='string'&&/^[A-Za-z0-9._:-]{1,128}$/.test(id)&&!['__proto__','constructor','prototype'].includes(id);
export const cleanName=n=>typeof n==='string'?(n.trim().replace(/[\u0000-\u001f\u007f]/g,'').slice(0,14)||'旅人'):'旅人';
export function cleanInput(i){
 const f=n=>Number.isFinite(n)?clamp(n,-1,1):0;
 if(!i||typeof i!=='object')return {...EMPTY};
 return {seq:Number.isSafeInteger(i.seq)&&i.seq>=0?i.seq:0,mx:f(i.mx),my:f(i.my),ax:f(i.ax),ay:f(i.ay),attack:i.attack===true,interact:i.interact===true,dash:i.dash===true,skill:i.skill===true,jump:i.jump===true,technique:i.technique===true,encounter:i.encounter==='primary'||i.encounter==='other'?i.encounter:null,equip:Object.hasOwn(ITEMS,i.equip)?i.equip:null};
}
export function sanitizeProfile(value){
 const v=value&&typeof value==='object'?value:{};
 const unlocked=Array.isArray(v.unlocked)?[...new Set(['ash',...v.unlocked.filter(id=>typeof id==='string'&&Object.hasOwn(ITEMS,id))])]:['ash'];
 const chosen={weapon:'ash',armor:null,charm:null};
 for(const id of Array.isArray(v.equipped)?v.equipped:[])if(unlocked.includes(id))chosen[ITEMS[id].slot]=id;
 return {clears:Number.isSafeInteger(v.clears)?clamp(v.clears,0,1000000):0,bestMs:Number.isFinite(v.bestMs)&&v.bestMs>0?clamp(Math.round(v.bestMs),1,86400000):null,unlocked,equipped:Object.values(chosen).filter(Boolean)};
}
function enemy(id,kind,x,y,hp,bonus={}){
 return {id,kind,x,y,homeX:x,homeY:y,hp,maxHp:hp,dir:0,cd:.6,wind:0,impact:null,flash:0,vulnerable:0,...bonus};
}
const setupEnemies=()=>[
 enemy('shade-1','shade',322,491,35),enemy('shade-2','shade',645,518,44),
 enemy('reed-1','weaver',625,307,48),enemy('horn-1','charger',539,201,66),
 enemy('shade-3','shade',967,455,40),enemy('reed-2','weaver',1219,472,52),
 enemy('marsh-1','shade',454,919,45),enemy('marsh-2','weaver',557,1109,49),enemy('marsh-3','charger',696,1035,70),
 enemy('grotto-1','weaver',1025,918,55),enemy('grotto-2','charger',1385,913,70),
 enemy('east-1','shade',1570,552,45),enemy('east-2','charger',1608,841,75)
];
function freshSeed(){
 const data=new Uint32Array(1);
 return globalThis.crypto?.getRandomValues?.(data)?.[0]??Math.floor(Math.random()*4294967296);
}
export function newWorld(mode='offline', seed=freshSeed(), botTarget=0){
 botTarget=normalizeBotTarget(botTarget);
 return {version:WORLD_VERSION,mode,botTarget,assisted:botTarget>0,downTime:0,encounters:mode==='offline'?createEncounters(seed):[],tick:0,time:0,phase:mode==='online'?'waiting':'active',startedAt:0,clearMs:0,players:{},enemies:setupEnemies(),projectiles:[],drops:[],torches:TORCHES.map(t=>({...t,lit:false})),chest:false,chest2:false,gate:false,boss:enemy('boss','warden',1130,363,340,{stage:1,pattern:0}),bossActive:false,events:[],nextEvent:1,nextDrop:1,nextProjectile:1};
}
const BUILD_MAX={damage:12,hp:40,reduction:.18,reach:14,dash:.25,speed:35,burst:14,skill:1.20};
export function sanitizeBuild(value){
 if(!value||typeof value!=='object')return {};
 return Object.fromEntries(Object.entries(BUILD_MAX).filter(([k])=>Number.isFinite(value[k])).map(([k,max])=>[k,clamp(value[k],-max,max)]));
}
export function addPlayer(s,id,name,profile=null,build=null){
 if(!humanIdOk(id))return false;
 return spawnPlayer(s,id,name,profile,build);
}
function spawnPlayer(s,id,name,profile=null,build=null){
 if(!playerIdOk(id)||Object.hasOwn(s.players,id)||Object.keys(s.players).length>=4)return false;
 const i=Object.keys(s.players).length, pv=sanitizeProfile(profile);
 const eq={weapon:'ash',armor:null,charm:null},owned=s.mode==='offline'?pv.unlocked:['ash'];
 if(s.mode==='offline')for(const k of pv.equipped)eq[ITEMS[k].slot]=k;
 const p={id,name:cleanName(name),x:SPAWN.x+i*29,y:SPAWN.y+(i%2)*35,hp:100,maxHp:100,eq,build:s.mode==='offline'?sanitizeBuild(build):{},owned:[...owned],color:COLORS[i],dir:0,walk:0,cd:0,dashCd:0,dashFor:0,dashChain:0,skillCd:0,skillFor:0,jumpCd:0,jumpFor:0,airChain:0,jumpHeight:0,sweepWind:0,sweepDir:0,sweepAim:false,techWind:0,techMove:null,techDir:0,lastTechnique:null,boon:null,boonTime:0,forge:null,forgeTime:0,prevTech:false,invul:0,hurt:0,coins:0,swings:0,kills:0,combo:0,comboFor:0,prevUse:false,prevDash:false,prevSkill:false,prevJump:false,prevEquip:null};
 p.maxHp=100+stat(p,'hp');p.hp=p.maxHp;s.players[id]=p;return true;
}
const humansIn=s=>Object.values(s.players).filter(p=>!p.bot);
function removeBot(s,p){delete s.players[p.id];dropBotRoute(s,p.id);}
export function fillAllies(s){
 const humans=humansIn(s);
 const want=humans.length?Math.max(0,normalizeBotTarget(s.botTarget)-humans.length):0;
 const bots=Object.values(s.players).filter(p=>p.bot).sort((a,b)=>a.id.localeCompare(b.id));
 for(const p of bots.slice(want))removeBot(s,p);
 if(!want)return;
 s.assisted=true;
 const i0=new Set(Object.values(s.players).filter(p=>p.bot).map(q=>q.id));
 const leader=humans.find(alive)??humans[0];
 for(let i=0;i<want;i++){
  const id='fog-ai:'+(i+1);
  if(!i0.has(id)&&spawnPlayer(s,id,BOT_NAMES[i])){
   const p=s.players[id];p.bot=true;p.aiReviveCd=0;p.aiRescueFor=0;p.aiRescueId=null;
   p.maxHp=p.hp=78;p.build={damage:-8,speed:-17};
   p.color=['#86ddd0','#b8b5ef','#8ebacf'][i];
   if(s.phase==='active'&&leader){
    for(const [dx,dy] of [[-24,-25],[31,27],[0,-48],[0,0]]){
     if(willCollide(s,leader.x+dx,leader.y+dy))continue;
     p.x=leader.x+dx;p.y=leader.y+dy;break;
    }
   }
  }
 }
}
export function syncRoster(s,roster){
 if(!Array.isArray(roster))return;
 const seen=new Set();
 const selected=roster.filter(r=>r&&playerIdOk(r.id)&&humanIdOk(r.id)&&!seen.has(r.id)&&seen.add(r.id)).slice(0,4),keep=new Set(selected.map(r=>r.id));
 for(const p of humansIn(s))if(!keep.has(p.id))delete s.players[p.id];
 const bots=Object.values(s.players).filter(p=>p.bot).sort((a,b)=>b.id.localeCompare(a.id));
 for(const p of bots.slice(0,Math.max(0,bots.length-Math.max(0,s.botTarget-selected.length))))removeBot(s,p);
 for(const {id,name} of selected)if(!Object.hasOwn(s.players,id)){
  const leader=humansIn(s).find(alive);
  if(addPlayer(s,id,name)&&leader&&s.phase==='active'&&s.botTarget>0){
   const p=s.players[id];
   for(const [dx,dy] of [[25,24],[-25,-24],[0,0]]){
    if(willCollide(s,leader.x+dx,leader.y+dy))continue;
    p.x=leader.x+dx;p.y=leader.y+dy;break;
   }
  }
 }else s.players[id].name=cleanName(name);
 if(s.phase==='active')fillAllies(s);
}
export function startWorld(s){
 if(s.phase==='active')return true;
 const canStart=humansIn(s).length>=(s.mode==='online'&&s.botTarget===0?2:1);
 if(s.phase!=='waiting'||!canStart)return false;
 fillAllies(s);
 s.phase='active';s.startedAt=s.time;event(s,'note',{text:'远征开始：点亮两盏雾灯，或先去湿地找藏匣。'});return true;
}
export function stat(p,k){
 const boon=p.boonTime>0?(p.boon==='ember'&&k==='damage'?7:p.boon==='veil'&&k==='reduction'?.15:0):0;
 return Object.values(p.eq).reduce((n,id)=>n+(ITEMS[id]?.[k]||0),boon+(Number.isFinite(p.build?.[k])?p.build[k]:0));
}
export function equip(s,p,id){
 if(!p||!Object.hasOwn(ITEMS,id)||!p.owned.includes(id)||p.eq[ITEMS[id].slot]===id)return false;
 const old=p.maxHp;p.eq[ITEMS[id].slot]=id;p.maxHp=100+stat(p,'hp');
 if(p.hp>0)p.hp=clamp(p.hp+Math.max(0,p.maxHp-old),1,p.maxHp);
 event(s,'equip',{id:p.id,item:id,x:p.x,y:p.y});return true;
}
function grant(s,p,id){
 if(!p.owned.includes(id)){p.owned.push(id);event(s,'loot',{id:p.id,item:id,x:p.x,y:p.y});}
}
function event(s,kind,fields={}){
 s.events.push({eid:s.nextEvent++,kind,t:s.time,...fields});
 if(s.events.length>38)s.events.splice(0,s.events.length-38);
}
export function willCollide(s,x,y,r=13){
 if(x<30+r||x>MAP.w-30-r||y<30+r||y>MAP.h-30-r)return true;
 const hits=b=>x+r>b.x&&x-r<b.x+b.w&&y+r>b.y&&y-r<b.y+b.h;
 return WALLS.some(hits)||(!s.gate&&GATES.some(hits));
}
function move(s,p,dx,dy,r=13){
 const n=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/9));
 for(let i=0;i<n;i++){
  if(!willCollide(s,p.x+dx/n,p.y,r))p.x+=dx/n;
  if(!willCollide(s,p.x,p.y+dy/n,r))p.y+=dy/n;
 }
}
const nearest=(p,ps)=>ps.reduce((b,q)=>!b||dist(p,q)<dist(p,b)?q:b,null);
function hitPlayer(s,p,amount){
 if(p.invul>0||p.hp<=0||s.phase!=='active')return;
 const hit=Math.max(1,Math.round(amount*(1-stat(p,'reduction'))));
 p.hp=Math.max(0,p.hp-hit);p.hurt=.24;p.invul=.52;
 if(!p.hp){p.sweepWind=0;p.techWind=0;p.techMove=null;p.jumpHeight=0;p.jumpFor=0;p.airChain=0;p.dashChain=0;}
 event(s,p.hp?'hurt':'down',{id:p.id,x:p.x,y:p.y,amount:hit});
}
export function nearEncounter(s,p){
 if(s.mode!=='offline'||s.phase!=='active'||!p||p.bot||!alive(p))return null;
 return nearest(p,(s.encounters??[]).filter(e=>e.status==='ready'&&dist(p,e)<61));
}
function finishEncounter(s,p,e,text,kind='encounterResult'){
 event(s,kind,{id:p.id,x:e.x,y:e.y,text,site:e.id,encounter:e.kind});
}
function chooseEncounter(s,p,choice){
 const e=nearEncounter(s,p),d=describeEncounter(e,p);
 if(!e||!d)return false;
 if(choice==='primary'&&d.blocked)return false;
 const primary=choice==='primary';
 let hp=0,coins=0,msg='';
 switch(e.kind){
  case 'supply':
   if(primary)coins=6+e.tier*2;else hp=22+e.tier*4;
   break;
  case 'apothecary':
   if(p.hp>=p.maxHp)return false;
   if(primary){coins=-4;hp=33+e.tier*4;}else hp=8;
   break;
  case 'altar':
   if(primary){hp=-(12+e.tier*2);coins=9+e.tier*2;}
   else msg='你离开了祭台。';
   break;
  case 'omen':
   p.boon=primary?'ember':'veil';p.boonTime=27+e.tier*4;
   msg=(primary?'赤焰：剑技伤害 +7':'雾纱：所受伤害降低 15%')+'，'+p.boonTime+' 秒';
   break;
  case 'courier':
   if(primary){
    // All courier sites are on the accessible west side. Keep checkpoints out of
    // walls and clear of the event itself; collision remains in force for the carrier.
    const shifts=[[112,129],[-118,133],[135,-116],[-131,-123],[175,25],[-170,5]];
    const offset=[...shifts.slice(e.tier),...shifts.slice(0,e.tier)]
     .find(([dx,dy])=>!willCollide(s,e.x+dx,e.y+dy,26)&&e.x+dx<731);
    if(offset){
     e.status='active';e.target={x:e.x+offset[0],y:e.y+offset[1]};e.deadline=s.time+16+e.tier*2;
     finishEncounter(s,p,e,'接力开始 · 寻找地图上发光的金色信灯','encounterAlarm');return true;
    }
    coins=11+e.tier*2;
   }else{coins=2;msg='收下口粮，继续赶路。';}
   break;
  case 'forge':
   p.forge=primary?'quick':'long';p.forgeTime=40+e.tier*5;
   msg=(primary?'疾锋：武技冷却 −0.14 秒':'远锋：武技范围 +18')+'，'+p.forgeTime+' 秒';
   break;
  case 'rift':
   if(primary){
    e.status='active';e.pulses=0;e.pulseAt=s.time+2.15;e.warning=null;
    finishEncounter(s,p,e,'裂隙开启 · 留在紫色大圈，跳过三个小冲击圈','encounterAlarm');return true;
   }
   coins=2;msg='你压下了裂隙机关。';break;
  case 'duel':
   if(primary){
    const xy=[[70,-23],[-70,23],[9,68],[-9,-68]].map(([dx,dy])=>[e.x+dx,e.y+dy])
     .find(([x,y])=>!willCollide(s,x,y,19));
    if(xy){
     const id='duel-'+e.id,kind=e.tier===1?'weaver':'charger';
     e.status='active';e.enemies=[id];
     s.enemies.push(enemy(id,kind,...xy,86+e.tier*13,{cd:.38,elite:true}));
     finishEncounter(s,p,e,'石甲影现身 · 注意较短的反击间隔','encounterAlarm');return true;
    }
    coins=16+e.tier*2;break;
   }
   coins=3;msg='带走碎铭牌。';break;
  case 'rescue':
   if(primary){
    // At most two new mobs. Use nearby free ground and never put them in walls.
    const positions=[[64,-17],[-65,16],[13,66],[0,-68]]
     .map(([dx,dy])=>[e.x+dx,e.y+dy]).filter(([x,y])=>!willCollide(s,x,y,18));
    const kinds=e.tier===2?['shade','charger']:e.tier===1?['weaver']:['shade'];
    for(const [idx,kind] of kinds.entries()){
     const xy=positions[idx];if(!xy)break;
     const id='rescue-'+e.id+'-'+idx;e.enemies.push(id);
     s.enemies.push(enemy(id,kind,...xy,kind==='charger'?49:kind==='weaver'?37:33,{cd:.52}));
    }
    if(e.enemies.length){
     e.status='active';finishEncounter(s,p,e,'驿卒求援 · 清除 '+e.enemies.length+' 只来袭雾兽','encounterAlarm');return true;
    }
    coins=10+e.tier*2;
   }else{coins=2;msg='驿卒沿小路脱险。';}
   break;
 }
 e.status='resolved';
 const old=p.hp;p.hp=clamp(p.hp+hp,1,p.maxHp);p.coins+=coins;
 const change=p.hp-old;
 const bits=[msg,change?(change>0?'+':'')+change+' 体力':'',coins?(coins>0?'+':'')+coins+' 雾银':''].filter(Boolean);
 finishEncounter(s,p,e,ENCOUNTER_TYPES[e.kind].name+' · '+(bits.join(' / ')||'已结清'));
 return true;
}
function progressEncounters(s){
 for(const e of s.encounters??[]){
  if(e.status!=='active')continue;
  const p=humansIn(s).find(alive);if(!p)continue;
  if(e.kind==='rescue'||e.kind==='duel'){
   if(e.enemies.some(id=>s.enemies.some(f=>f.id===id&&f.hp>0)))continue;
   e.status='resolved';const coins=(e.kind==='duel'?16:10)+e.tier*2;p.coins+=coins;
   finishEncounter(s,p,e,(e.kind==='duel'?'石甲影落败':'驿卒成功脱险')+' · +'+coins+' 雾银');
  }else if(e.kind==='courier'){
   if(s.time>=e.deadline){e.status='resolved';finishEncounter(s,p,e,'信灯已经熄灭 · 没有扣除战利品');}
   else if(dist(p,e.target)<43){
    e.status='resolved';const coins=11+e.tier*2;p.coins+=coins;
    event(s,'encounterResult',{id:p.id,x:e.target.x,y:e.target.y,text:'信灯已送达 · +'+coins+' 雾银'});
   }
  }else if(e.kind==='rift'){
   if(dist(p,e)>115){e.status='resolved';finishEncounter(s,p,e,'你离开了净化阵 · 未扣战利品');continue;}
   if(!e.warning&&e.pulseAt-s.time<=.72){
    e.warning={x:p.x,y:p.y,r:52+e.tier*6};
    event(s,'telegraph',{...e.warning,foe:'warden'});
   }
   if(e.warning&&s.time>=e.pulseAt){
    const warning=e.warning;e.warning=null;e.pulses++;
    if(dist(p,warning)<warning.r&&p.jumpHeight<JUMP_CLEARANCE)hitPlayer(s,p,9+e.tier*2);
    event(s,'impact',{...warning,foe:'warden'});
    if(e.pulses>=3){e.status='resolved';if(alive(p)){const coins=12+e.tier*2;p.coins+=coins;finishEncounter(s,p,e,'裂隙已净化 · +'+coins+' 雾银');}}
    else e.pulseAt+=1.89;
   }
  }
 }
}
function interact(s,p){
 const ally=nearest(p,Object.values(s.players).filter(q=>!alive(q)&&dist(p,q)<74&&unobstructed(s,p,q)));
 if(ally){ally.hp=Math.round(ally.maxHp*.47);ally.invul=2;event(s,'revive',{id:ally.id,x:ally.x,y:ally.y});return;}
 const torch=nearest(p,s.torches.filter(t=>!t.lit&&dist(t,p)<69));
 if(torch){
  torch.lit=true;event(s,'torch',{x:torch.x,y:torch.y,text:torch.name+'已点亮'});
  if(s.torches.every(t=>t.lit)){
   s.gate=true;for(const q of Object.values(s.players))if(alive(q))q.hp=Math.min(q.maxHp,q.hp+32);
   event(s,'note',{text:'双雾门已开 · 全队恢复 32 体力',x:819,y:394});
  }
  return;
 }
 if(dist(p,CHEST)<62){
  if(!s.chest){s.chest=true;event(s,'note',{text:'发现沉银宝箱！打开行囊换上装备。',x:CHEST.x,y:CHEST.y});}
  grant(s,p,'silver');grant(s,p,'weave');return;
 }
 if(dist(p,CHEST2)<62){
  if(!s.chest2){s.chest2=true;event(s,'note',{text:'找到回音藏匣，可选护符或强化震击。',x:CHEST2.x,y:CHEST2.y});}
  grant(s,p,'echo');grant(s,p,'lens');return;
 }
 if(dist(p,CAMP)<65&&p.hp<p.maxHp){p.hp=p.maxHp;event(s,'heal',{x:p.x,y:p.y,id:p.id});return;}
}
export function nearbyHint(s,p){
 if(!p||!alive(p)||s.phase!=='active')return '';
 if(Object.values(s.players).some(q=>!alive(q)&&dist(p,q)<74&&unobstructed(s,p,q)))return '救起队友';
 const t=s.torches.find(t=>!t.lit&&dist(t,p)<69);if(t)return '点亮'+t.name;
 if(dist(p,CHEST)<62&&(!p.owned.includes('silver')||!p.owned.includes('weave')))return '打开沉银宝箱';
 if(dist(p,CHEST2)<62&&(!p.owned.includes('echo')||!p.owned.includes('lens')))return '打开回音藏匣';
 if(dist(p,CAMP)<65&&p.hp<p.maxHp)return '在营火恢复体力';
 return '';
}
function pickup(s,p){
 for(const d of s.drops){
  if(d.taken||dist(d,p)>35)continue;
  d.taken=true;
  if(d.item)grant(s,p,d.item);
  else if(d.kind==='heart'){p.hp=Math.min(p.maxHp,p.hp+19);event(s,'heal',{id:p.id,x:d.x,y:d.y});}
  else{p.coins+=d.value;event(s,'coin',{id:p.id,x:d.x,y:d.y,amount:d.value});}
 }
}
function enterPhaseTwo(s,e){
 e.stage=2;e.cd=.30;e.wind=0;e.impact=null;e.vulnerable=.65;
 if(s.enemies.length<18){
  for(let j=0;j<2;j++){
   let x=1088+j*116,y=433+j*14;
   s.enemies.push(enemy('warden-spawn-'+j,'shade',x,y,30,{cd:.8}));
  }
 }
 event(s,'bossPhase',{x:e.x,y:e.y,foe:e.kind,text:'雾壳裂开 · 守卫将投出三道余火！'});
}
function damageEnemy(s,e,p,amount,attackId=null){
 if(e.hp<=0)return;
 e.hp=Math.max(0,e.hp-amount);e.flash=.16;
 event(s,'hit',{id:p.id,x:e.x,y:e.y,amount,foe:e.kind,material:e.kind==='warden'?'stone':'flesh',attackId});
 if(e.hp>0){if(e.kind==='warden'&&e.stage===1&&e.hp<=e.maxHp*.5)enterPhaseTwo(s,e);return;}
 p.kills++;event(s,'kill',{x:e.x,y:e.y,foe:e.kind});
 if(e.kind==='warden'){
  s.projectiles.length=0;for(const q of Object.values(s.players)){grant(s,q,'core');grant(s,q,'echo');}
  s.clearMs=Math.max(1000,Math.round((s.time-s.startedAt)*1000));s.phase='won';
  event(s,'victory',{x:e.x,y:e.y,text:'雾灯重燃，远征完成！'});return;
 }
 s.drops.push({id:s.nextDrop++,kind:'coin',x:e.x,y:e.y-9,value:e.kind==='shade'?4:7,taken:false});
 if(p.kills%2===1||e.kind==='charger')s.drops.push({id:s.nextDrop++,kind:'heart',x:e.x+22,y:e.y+8,taken:false});
 if(e.id==='horn-1')s.drops.push({id:s.nextDrop++,kind:'gear',item:'echo',x:e.x-24,y:e.y-8,taken:false});
}
function litFoes(s){
 const es=s.enemies.filter(f=>f.hp>0);
 if(s.bossActive&&s.boss.hp>0)es.push(s.boss);
 return es;
}
function activeSweep(s,p){
 const foes=litFoes(s),next=(p.combo||0)%3+1,reach=81+stat(p,'reach')+(next===3?10:0);
 let dir=p.sweepDir;
 if(!p.sweepAim){const n=nearest(p,foes.filter(f=>dist(p,f)<reach+18));if(n)dir=Math.atan2(n.y-p.y,n.x-p.x);}
 p.dir=dir;
 const hits=foes.filter(f=>{const d=dist(f,p),[ux,uy]=norm(f.x-p.x,f.y-p.y);return (!p.bot||unobstructed(s,p,f))&&d<=reach+(f.kind==='warden'?19:0)&&(d<=8||ux*Math.cos(dir)+uy*Math.sin(dir)>.01);});
 p.swings++;
 const attackId=s.nextEvent;
 event(s,'sweep',{id:p.id,x:p.x,y:p.y,dir,reach,combo:next,direction:next===2?-1:1,contact:hits.length>0,jumpHeight:p.jumpHeight,attackId});
 if(!hits.length)return;
 p.combo=next;p.comboFor=1.32;
 if(next===3)event(s,'combo',{id:p.id,x:p.x,y:p.y,dir});
 for(const f of hits){
  damageEnemy(s,f,p,22+stat(p,'damage')+(next===3?12:0)+(f.vulnerable>0?7:0),attackId);
  if(s.phase==='won')break;
 }
}
export function nextTechnique(p){
 return p.jumpFor>0?'plunge':p.dashChain>0?'lunge':p.airChain>0?'plunge':'cleave';
}
function unobstructed(s,p,f){
 const length=dist(p,f),n=Math.ceil(length/16);
 for(let i=1;i<n;i++)if(willCollide(s,p.x+(f.x-p.x)*i/n,p.y+(f.y-p.y)*i/n,2))return false;
 return true;
}
function activeTechnique(s,p,id){
 const spec=TECHNIQUES[id];
 if(id==='plunge'){
  p.jumpFor=0;p.jumpHeight=0;
 }else if(id==='lunge'){
  move(s,p,Math.cos(p.techDir)*31,Math.sin(p.techDir)*31);
 }
 const reach=spec.reach+stat(p,'reach')+(p.forge==='long'&&p.forgeTime>0?18:0),dx=Math.cos(p.techDir),dy=Math.sin(p.techDir);
 const hits=litFoes(s).filter(f=>{
  const x=f.x-p.x,y=f.y-p.y,d=Math.hypot(x,y),w=f.kind==='warden'?12:0;
  if(d>reach+w||!unobstructed(s,p,f))return false;
  if(spec.shape==='circle'||d<8)return true;
  const along=x*dx+y*dy;
  if(spec.shape==='line')return along>=0&&Math.abs(x*dy-y*dx)<(25+w);
  return along/d>-.12;
 });
 p.swings++;p.lastTechnique=id;p.combo=0;p.comboFor=0;
 const attackId=s.nextEvent;
 event(s,id,{id:p.id,x:p.x,y:p.y,dir:p.techDir,r:reach,reach,contact:hits.length>0,attackId,combo:3});
 for(const f of hits){
  const interrupted=id==='plunge'&&f.kind!=='warden'&&(f.wind>0||f.rushFor>0);
  if(interrupted){f.wind=0;f.impact=null;f.rushFor=0;f.cd=.78;}
  damageEnemy(s,f,p,spec.damage+stat(p,'damage')+(f.vulnerable>0?7:0),attackId);
  if(s.phase==='won')break;
 }
}
function jumpStep(s,p,pressed,dt){
 if(p.jumpFor>0){
  p.jumpFor=Math.max(0,p.jumpFor-dt);
  if(p.jumpFor<=1e-7){
   p.jumpFor=0;p.jumpHeight=0;event(s,'land',{id:p.id,x:p.x,y:p.y});
  }else{
   const u=1-p.jumpFor/JUMP_DURATION;
   p.jumpHeight=4*JUMP_PEAK*u*(1-u);
  }
 }
 if(pressed&&!p.prevJump&&p.jumpCd<=0&&p.jumpFor<=0){
  p.jumpCd=JUMP_COOLDOWN;p.jumpFor=JUMP_DURATION;p.airChain=1.04;
  event(s,'jump',{id:p.id,x:p.x,y:p.y});
 }
 p.prevJump=pressed;
}
function playerStep(s,p,raw,dt){
 const i=cleanInput(raw);
 for(const k of ['hurt','invul','cd','dashCd','dashFor','dashChain','airChain','skillCd','skillFor','comboFor','jumpCd','boonTime','forgeTime'])p[k]=Math.max(0,(p[k]||0)-dt);
 if(p.comboFor<=0)p.combo=0;
 if(!alive(p)){p.walk=0;p.prevJump=i.jump;return;}
 let [dx,dy]=norm(i.mx,i.my);const speed=RUN_SPEED+stat(p,'speed'), mag=Math.min(1,Math.hypot(i.mx,i.my));
 const hasAim=Math.hypot(i.ax,i.ay)>.14;
 if(hasAim)p.dir=Math.atan2(i.ay,i.ax);else if(dx||dy)p.dir=Math.atan2(dy,dx);
 p.walk=mag;const movementScale=p.techMove==='cleave'?.37:1;move(s,p,dx*speed*mag*dt*movementScale,dy*speed*mag*dt*movementScale);
 jumpStep(s,p,i.jump,dt);
 if(i.dash&&!p.prevDash&&p.dashCd<=0){
  if(!dx&&!dy){dx=Math.cos(p.dir);dy=Math.sin(p.dir);}
  if(p.techMove==='cleave'){p.techMove=null;p.techWind=0;p.cd=Math.min(p.cd,.13);}
  const x=p.x,y=p.y;move(s,p,dx*DASH_RANGE,dy*DASH_RANGE);
  p.dashCd=1.29-stat(p,'dash');p.dashFor=.26;p.dashChain=.74;p.invul=Math.max(p.invul,.34);
  event(s,'dash',{x,y,tx:p.x,ty:p.y,id:p.id});
 }
 if(i.equip&&i.equip!==p.prevEquip)equip(s,p,i.equip);
 if(i.encounter)chooseEncounter(s,p,i.encounter);
 else if(i.interact&&!p.prevUse)interact(s,p);
 if(i.skill&&!p.prevSkill&&p.skillCd<=0){
  p.skillCd=4.35-stat(p,'skill');p.skillFor=.49;
  event(s,'skill',{id:p.id,x:p.x,y:p.y,r:SKILL_RANGE});
  for(const f of litFoes(s)){
   if(dist(p,f)>SKILL_RANGE+(f.kind==='warden'?9:0))continue;
   if(f.kind!=='warden'&&(f.wind>0||f.rushFor>0)){f.wind=0;f.impact=null;f.rushFor=0;f.cd=.83;f.vulnerable=.46;}
   damageEnemy(s,f,p,33+stat(p,'burst'));
  }
  for(const pr of s.projectiles)if(dist(p,pr)<SKILL_RANGE)pr.ttl=0;
 }
 p.prevDash=i.dash;p.prevUse=i.interact;p.prevSkill=i.skill;p.prevEquip=i.equip;
 if(s.phase==='won')return;
 const freshTech=i.technique&&!p.prevTech;
 p.prevTech=i.technique;
 if(p.techMove){
  p.techWind=Math.max(0,p.techWind-dt);
  if(p.techWind<=1e-7){
   const technique=p.techMove;p.techWind=0;p.techMove=null;
   activeTechnique(s,p,technique);
   if(s.phase==='won')return;
  }
 }
 if(freshTech&&p.cd<=0&&p.sweepWind<=0&&!p.techMove){
  const action=nextTechnique(p),def=TECHNIQUES[action];
  p.techDir=p.dir;
  if(!hasAim&&action!=='plunge'){
   const f=nearest(p,litFoes(s).filter(f=>dist(p,f)<def.reach+20&&unobstructed(s,p,f)));
   if(f&&action==='cleave')p.techDir=Math.atan2(f.y-p.y,f.x-p.x);
  }
  p.techMove=action;p.techWind=def.wind;p.cd=def.cd-(p.forge==='quick'&&p.forgeTime>0?.14:0);
  if(action==='plunge'){
   p.airChain=0;
   // A brief follow-up after touchdown makes the contextual button forgiving at
   // touchscreen input rates without keeping the character invulnerable.
   p.jumpFor=Math.max(p.jumpFor,def.wind+.025);
  }
  if(action==='lunge')p.dashChain=0;
  event(s,'techReady',{id:p.id,x:p.x,y:p.y,dir:p.techDir,r:def.reach,move:action});
 }
 if(p.sweepWind>0){
  p.sweepWind=Math.max(0,p.sweepWind-dt);
  if(p.sweepWind<=1e-7){p.sweepWind=0;activeSweep(s,p);if(s.phase==='won')return;}
 }
 if(s.phase==='active'&&i.attack&&p.cd<=0&&p.sweepWind<=0&&!p.techMove){
  p.sweepWind=SWEEP_WINDUP;p.sweepDir=p.dir;p.sweepAim=hasAim;
  p.cd=(p.combo||0)===2?.46:.34;
 }
 if(!p.bot)pickup(s,p);
}
function bolt(s,e,angle,kind='ember'){
 if(s.projectiles.length>=22)return;
 const speed=kind==='warden'?305:268,ux=Math.cos(angle),uy=Math.sin(angle);
 s.projectiles.push({id:s.nextProjectile++,x:e.x+ux*13,y:e.y+uy*13,vx:ux*speed,vy:uy*speed,r:kind==='warden'?10:8,kind,ttl:1.56,damage:kind==='warden'?15:12,owner:e.id});
}
function shootStep(s,ps,dt){
 for(const b of s.projectiles){
  if(b.ttl<=0)continue;
  b.ttl-=dt;b.x+=b.vx*dt;b.y+=b.vy*dt;
  if(willCollide(s,b.x,b.y,3)){b.ttl=0;continue;}
  const hit=ps.find(p=>alive(p)&&dist(p,b)<14+b.r);
  if(hit){b.ttl=0;hitPlayer(s,hit,b.damage);}
 }
 s.projectiles=s.projectiles.filter(b=>b.ttl>0);
}
function foeStep(s,e,ps,dt){
 if(e.hp<=0)return;
 const kind=e.kind,w=kind==='warden',ranged=kind==='weaver',charge=kind==='charger',target=nearest(e,ps);
 if(!target)return;
 e.flash=Math.max(0,e.flash-dt);e.vulnerable=Math.max(0,e.vulnerable-dt);e.cd=Math.max(0,e.cd-dt);
 const d=dist(e,target),aggro=w?376:ranged?264:charge?228:175;
 const [ux,uy]=norm(target.x-e.x,target.y-e.y);
 if((e.rushFor||0)>0){
  e.rushFor-=dt; const a=e.rushDir;move(s,e,Math.cos(a)*360*dt,Math.sin(a)*360*dt,16);
  for(const p of ps)if(p.jumpHeight<JUMP_CLEARANCE&&dist(e,p)<37&&!e.rushHits.includes(p.id)){e.rushHits.push(p.id);hitPlayer(s,p,18);}
  if(e.rushFor<=0){e.vulnerable=.59;e.cd=1.08;e.rushHits=[];}
  return;
 }
 if(e.wind>0){
  e.wind-=dt;
  if(e.wind<=0&&e.impact){
   const p=e.impact;
   if(p.kind==='bolt'||p.kind==='rain'){
    const angles=p.kind==='rain'?[-.28,0,.28]:[0];
    for(const a of angles)bolt(s,e,p.dir+a,w?'warden':'ember');
    event(s,'bolt',{x:e.x,y:e.y,dir:p.dir,foe:kind});
   }else if(p.kind==='charge'){
    e.rushFor=.41;e.rushDir=p.dir;e.rushHits=[];
   }else{
    for(const q of ps)if(dist(q,p)<p.r){
     if(p.kind==='slam'&&q.jumpHeight>=JUMP_CLEARANCE)event(s,'airDodge',{id:q.id,x:q.x,y:q.y});
     else hitPlayer(s,q,w?(e.stage===2?29:25):10);
    }
    event(s,'impact',{x:p.x,y:p.y,r:p.r,boss:w,foe:kind});
   }
   e.impact=null;e.cd=w?(e.stage===2?.91:1.21):(ranged?1.45:1.12);
   if(e.elite)e.cd*=.83;
   e.vulnerable=w?.75:.30;
  }
  return;
 }
 if(d>aggro){
  if(!w&&Math.hypot(e.x-e.homeX,e.y-e.homeY)>14){
   const [hx,hy]=norm(e.homeX-e.x,e.homeY-e.y);move(s,e,hx*43*dt,hy*43*dt,12);
  }
  return;
 }
 e.dir=Math.atan2(uy,ux);
 if(ranged){
  if(d>172)move(s,e,ux*56*dt,uy*56*dt,12);
  else if(d<91)move(s,e,-ux*42*dt,-uy*42*dt,12);
 }else if(d>(w?69:charge?96:29)){
  const speed=w?(e.stage===2?73:62):charge?69:78;
  move(s,e,ux*speed*dt,uy*speed*dt,w?22:charge?15:12);
 }
 const reach=w?(e.stage===2?175:143):ranged?252:charge?192:52;
 if(e.cd>0||d>reach)return;
 if(w){
  e.pattern=(e.pattern||0)+1;
  const rain=e.stage===2&&e.pattern%2===0;
  e.wind=rain?.61:e.stage===2?.76:.88;
  e.impact=rain?{kind:'rain',dir:e.dir,x:e.x+ux*91,y:e.y+uy*91,r:44,fromX:e.x,fromY:e.y}:{kind:'slam',dir:e.dir,x:target.x,y:target.y,r:e.stage===2?105:90};
 }else if(ranged){
  e.wind=e.elite?.49:.66;e.impact={kind:'bolt',dir:e.dir,x:target.x,y:target.y,r:23,fromX:e.x,fromY:e.y};
 }else if(charge){
  e.wind=e.elite?.44:.65;e.impact={kind:'charge',dir:e.dir,fromX:e.x,fromY:e.y,x:e.x+ux*77,y:e.y+uy*77,r:49};
 }else{
  e.wind=.52;e.impact={kind:'bite',dir:e.dir,x:e.x+ux*21,y:e.y+uy*21,r:42};
 }
 event(s,'telegraph',{x:e.impact.x,y:e.impact.y,foe:kind,r:e.impact.r});
}
function allyStep(s,p,humans,foes,dt){
 p.aiReviveCd=Math.max(0,p.aiReviveCd-dt);
 const {rescue,...input}=alive(p)?allyIntent(s,p,humans,foes,willCollide):{};
 if(rescue&&unobstructed(s,p,rescue)){
  p.aiRescueFor=p.aiRescueId===rescue.id?p.aiRescueFor+dt:dt;p.aiRescueId=rescue.id;
  if(p.aiRescueFor>=1.30&&rescue.hp<=0){
   rescue.hp=Math.ceil(rescue.maxHp*.31);rescue.invul=2;
   p.aiReviveCd=36;p.aiRescueId=null;p.aiRescueFor=0;
   event(s,'revive',{id:rescue.id,x:rescue.x,y:rescue.y,by:p.id,text:p.name+'救起了你'});
  }
 }else{p.aiRescueId=null;p.aiRescueFor=0;}
 playerStep(s,p,input,dt);
}
export function step(s,inputs={},dt=1/60){
 dt=clamp(dt,0,.05);s.tick++;s.time+=dt;
 if(s.phase!=='active')return s;
 const ps=Object.values(s.players),humans=humansIn(s);
 for(const p of humans){playerStep(s,p,inputs[p.id]||EMPTY,dt);if(s.phase==='won')return s;}
 if(ps.some(p=>p.bot)){
  const foes=litFoes(s);
  for(const p of ps)if(p.bot){allyStep(s,p,humans,foes,dt);if(s.phase==='won')return s;}
 }
 if(s.phase==='won')return s;
 if(s.gate&&!s.bossActive&&humans.some(p=>alive(p)&&p.x>967&&p.y<541)){
  s.bossActive=true;s.boss.hp=s.boss.maxHp=340+Math.max(0,humans.length-1)*134+ps.filter(p=>p.bot).length*36;
  event(s,'notice',{text:'雾壳守卫苏醒 · 跳过地面红圈，闪开飞弹',x:s.boss.x,y:s.boss.y});
 }
 const living=ps.filter(alive);
 for(const e of s.enemies)foeStep(s,e,living,dt);
 if(s.bossActive)foeStep(s,s.boss,living,dt);shootStep(s,living,dt);
 progressEncounters(s);
 if(humans.some(alive))s.downTime=0;
 else if(humans.length){
  s.downTime+=dt;
  if(!ps.some(p=>p.bot&&alive(p)&&p.aiReviveCd<=.05)||s.downTime>=16){s.phase='defeat';event(s,'defeat',{text:'雾灯熄灭，远征失败。'});}
 }
 if(s.drops.length>36)s.drops=s.drops.filter(d=>!d.taken).slice(-36);
 return s;
}
export function extractProgress(profile,p,s){
 const current=sanitizeProfile(profile);if(!p)return current;
 const won=s.phase==='won';
 return sanitizeProfile({clears:current.clears+(won?1:0),bestMs:won?Math.min(current.bestMs??Infinity,s.clearMs):current.bestMs,unlocked:[...current.unlocked,...p.owned],equipped:Object.values(p.eq).filter(Boolean)});
}

