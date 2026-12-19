import {createEncounters} from './encounters.js';

// V1 records are deliberately separate from campaign saves and iuiu scores.
// Change the version if daily rules, timing or encounter generation change.
const DAY_MS=86_400_000;
const PREFIX='fog-lantern.daily-clear.v1.';
const validTime=ms=>Number.isSafeInteger(ms)&&ms>=1000&&ms<=DAY_MS;

function seedForDay(utcDay){
  let n=(Math.floor(utcDay/DAY_MS)^0x464c5231)>>>0;
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return (n^(n>>>16))>>>0;
}

export function dailyChallenge(now=new Date()){
  const instant=now instanceof Date?now:new Date(now);
  const iso=instant.toISOString();
  const day=iso.slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new RangeError('Daily challenge date out of range.');
  return Object.freeze({day,seed:seedForDay(instant.getTime())});
}

function recordKey(challenge){
  if(typeof challenge?.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(challenge.day))return null;
  const instant=new Date(challenge.day+'T00:00:00.000Z');
  if(!Number.isFinite(instant.getTime())||instant.toISOString().slice(0,10)!==challenge.day||
     challenge.seed!==seedForDay(instant.getTime()))return null;
  return PREFIX+challenge.day;
}

function storedTime(storage,key){
  const raw=storage?.getItem?.(key);
  if(typeof raw!=='string'||!/^\d{4,8}$/.test(raw))return null;
  const n=Number(raw);
  return validTime(n)&&String(n)===raw?n:null;
}

export function readDailyBest(storage,challenge){
  const key=recordKey(challenge);
  if(!key)return null;
  try{return storedTime(storage,key);}catch{return null;}
}

// Time budget for the whole run, not a split-by-split comparison.
export function dailyPace(bestMs,elapsedMs){
  if(!validTime(bestMs)||!Number.isFinite(elapsedMs)||elapsedMs<0)return null;
  const deltaMs=Math.round(elapsedMs)-bestMs;
  return {deltaMs,remainingMs:Math.max(0,-deltaMs)};
}

function matchesSeed(world,seed){
  if(!Array.isArray(world.encounters))return false;
  const expected=createEncounters(seed);
  return world.encounters.length===expected.length&&expected.every(({id,x,y,kind,tier},i)=>{
    const e=world.encounters[i];
    return e?.id===id&&e.x===x&&e.y===y&&e.kind===kind&&e.tier===tier;
  });
}

export function recordDailyBest(storage,challenge,world){
  const key=recordKey(challenge);
  const players=world?.players&&Object.values(world.players);
  const eligible=Boolean(key&&world?.mode==='offline'&&world.phase==='won'&&
    world.assisted===false&&world.botTarget===0&&validTime(world.clearMs)&&
    players?.length===1&&players[0]&&!players[0].bot&&matchesSeed(world,challenge.seed));
  let previousMs=null,canWrite=true;
  try{if(key)previousMs=storedTime(storage,key);}catch{canWrite=false;}
  if(!eligible||(previousMs!==null&&world.clearMs>=previousMs)){
    return {eligible,previousMs,bestMs:previousMs,improved:false,saved:previousMs!==null};
  }
  const bestMs=world.clearMs;
  let saved=false;
  if(canWrite){
    try{
      if(typeof storage?.setItem==='function'){
        storage.setItem(key,String(bestMs));
        saved=true;
      }
    }catch{} // LocalStorage blocked/full: show the result without promising a save.
  }
  return {eligible,previousMs,bestMs,improved:true,saved};
}
