export const LEVELS = Object.freeze([
  { xp:0, label:'见习', bonus:{} },
  { xp:65, label:'照雾', bonus:{ hp:6 } },
  { xp:150, label:'深行', bonus:{ hp:6, damage:2 } },
  { xp:255, label:'开路', bonus:{ hp:10, damage:2 } },
  { xp:390, label:'守灯', bonus:{ hp:10, damage:4 } },
  { xp:550, label:'灰苔远征官', bonus:{ hp:14, damage:4 } },
]);
export const BUILDS = Object.freeze({
  scout: { name:'游灯', style:'均衡 · 起始流派', hint:'无属性取舍。适合第一次远征。', symbol:'✦', cost:0, effect:{} },
  wind: { name:'逐风', style:'机动 · 拉扯', hint:'跑速 +22；闪避冷却缩短 0.22 秒；体力上限 −8。', symbol:'↗', cost:26, effect:{ speed:22,dash:.22,hp:-8 } },
  guard: { name:'护火', style:'坚守 · 近身', hint:'体力上限 +18、减伤 +8 个百分点；跑速 −22。', symbol:'⬟', cost:34, effect:{ hp:18,reduction:.08,speed:-22 } },
  flare: { name:'炽灯', style:'控场 · 灯焰', hint:'震击伤害 +12，冷却缩短 1 秒；普通攻击伤害 −3、攻击距离 −5。', symbol:'✷', cost:42, effect:{ burst:12,skill:1,damage:-3,reach:-5 } },
});
const validBuild = key => typeof key === 'string' && Object.hasOwn(BUILDS,key);
const clamp = (n,min,max)=>Math.min(max,Math.max(min,n));
const int = (v,min,max)=>Number.isFinite(v)?clamp(Math.floor(v),min,max):min;
function plain(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function validReceipt(v){return typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,96}$/.test(v);}
export function normalizeProgress(v){
  if(!plain(v))v={};
  const owned=Array.from(new Set(['scout',...(Array.isArray(v.owned)?v.owned.filter(validBuild):[])]));
  const receipts=Array.from(new Set(Array.isArray(v.receipts)?v.receipts.filter(validReceipt).slice(-32):[]));
  return {version:1,xp:int(v.xp,0,9999999),coins:int(v.coins,0,999999),expeditions:int(v.expeditions,0,999999),wins:int(v.wins,0,999999),owned,equipped:owned.includes(v.equipped)?v.equipped:'scout',receipts};
}
export function progressionStage(v){
  const p=normalizeProgress(v);
  let level=LEVELS.findLastIndex(x=>p.xp>=x.xp)+1;
  if(level<1)level=1;
  const current=LEVELS[level-1],next=LEVELS[level]??null;
  return {level,current,next,fraction:next?(p.xp-current.xp)/(next.xp-current.xp):1,needed:next?next.xp-p.xp:0};
}
export function buildEffects(v){
  const p=normalizeProgress(v),s=progressionStage(p);
  const out={...s.current.bonus};
  for(const [k,n] of Object.entries(BUILDS[p.equipped].effect))out[k]=(out[k]??0)+n;
  return out;
}
export function purchaseBuild(v,id){
  const profile=normalizeProgress(v);
  if(!validBuild(id)||id==='scout')return {ok:false,reason:'unavailable',profile};
  if(profile.owned.includes(id))return {ok:false,reason:'owned',profile};
  const price=BUILDS[id].cost;
  if(profile.coins<price)return {ok:false,reason:'funds',profile};
  return {ok:true,reason:'purchased',profile:{...profile,coins:profile.coins-price,owned:[...profile.owned,id]}};
}
export function selectBuild(v,id){
  const profile=normalizeProgress(v);
  if(!profile.owned.includes(id))return {ok:false,reason:'locked',profile};
  return {ok:true,reason:'equipped',profile:{...profile,equipped:id}};
}
export function grantRun(v,run={}){
  const profile=normalizeProgress(v),won=run?.won===true;
  const receipt=validReceipt(run?.runId)?run.runId:null;
  if(receipt&&profile.receipts.includes(receipt))return {ok:false,reason:'duplicate',profile,xp:0,coins:0};
  const kills=int(run?.kills,0,45),collected=int(run?.coins,0,150),seconds=int((run?.elapsedMs??0)/1000,0,7200);
  if(!won&&kills===0&&collected===0)return {ok:false,reason:'practice',profile,xp:0,coins:0};
  const xp=(won?60:0)+kills*7+Math.min(10,Math.floor(seconds/30));
  const coins=(won?18:0)+kills*2+Math.floor(collected/5);
  const next=normalizeProgress({...profile,xp:profile.xp+xp,coins:profile.coins+coins,expeditions:profile.expeditions+1,wins:profile.wins+Number(won),receipts:receipt?[...profile.receipts,receipt]:profile.receipts});
  return {ok:true,reason:'reward',profile:next,xp:next.xp-profile.xp,coins:next.coins-profile.coins};
}
