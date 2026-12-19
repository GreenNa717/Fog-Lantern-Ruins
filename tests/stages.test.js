import assert from 'node:assert/strict';
import test from 'node:test';
import {addPlayer,CHEST,CHEST2,equip,newWorld,nearbyHint,step,willCollide,SPAWN,TORCHES,WORLD_VERSION} from '../src/game.js';
import {stageFor,STAGES,STAGE_IDS,stageObjective} from '../src/stages.js';
import {createEncounters} from '../src/encounters.js';

const pId='stage-runner';
const kit={unlocked:['ash','silver','weave'],equipped:['silver','weave']};
function world(stage,loadout=null){
 const w=newWorld('offline',867,0,stage);assert.ok(addPlayer(w,pId,'行者',loadout));
 return w;
}
const p=w=>w.players[pId];
function arrive(w,point){
 assert.equal(willCollide(w,point.x,point.y),false);
 Object.assign(p(w),{x:point.x,y:point.y});
}
function use(w,point){
 arrive(w,point);
 step(w,{[pId]:{interact:true}});
 step(w,{[pId]:{interact:false}});
}
function rest(w,seconds){
 for(let i=0;i<Math.ceil(60*seconds);i++)step(w);
}
// Coarse breadth-first walkability check on the shipped collision polygons,
// including actual allowable interaction radii rather than assuming markers are reachable.
function reaches(w,start,target,range){
 const grid=14,seen=new Set(),queue=[];
 const put=(gx,gy)=>{
  const x=gx*grid,y=gy*grid,key=gx+':'+gy;
  if(seen.has(key)||willCollide(w,x,y))return;
  seen.add(key);queue.push([gx,gy]);
 };
 put(Math.round(start.x/grid),Math.round(start.y/grid));
 for(let j=0;j<queue.length;j++){
  const [gx,gy]=queue[j];
  if(Math.hypot(gx*grid-target.x,gy*grid-target.y)<range)return true;
  for(const [dx,dy] of [[0,-1],[-1,0],[0,1],[1,0]])put(gx+dx,gy+dy);
 }
 return false;
}

test('four immutable chapter definitions and conventional online/daily worlds',()=>{
 assert.deepEqual(STAGE_IDS.slice(0,4),['classic','marsh','relay','siege']);
 assert.equal(Object.isFrozen(STAGES.marsh.torches[0]),true);
 assert.equal(stageFor('__proto__'),STAGES.classic);
 assert.equal(stageFor('constructor'),STAGES.classic);
 const w=newWorld('online',867,2,'siege');
 assert.equal(w.stageId,'classic');assert.equal(w.version,WORLD_VERSION);
 assert.equal(w.phase,'waiting');assert.deepEqual(w.encounters,[]);
 assert.deepEqual(w.torches,TORCHES.map(t=>({...t,lit:false})));
 const daily=newWorld('offline',867,0);
 assert.deepEqual(daily.encounters,createEncounters(867));
 assert.ok(addPlayer(daily,pId,'旅者'));
 assert.deepEqual({x:p(daily).x,y:p(daily).y},SPAWN);
 assert.equal(daily.boss.maxHp,340);
});
test('all chapter paths, entrances and spawned mobs fit the base collision mesh',()=>{
 for(const id of STAGE_IDS.slice(0,4)){
  const w=world(id),def=stageFor(id),start={x:p(w).x,y:p(w).y};
  assert.equal(willCollide(w,start.x,start.y),false,id+' spawn');
  assert.equal(w.torches.length,2);
  for(const t of w.torches)assert.ok(reaches(w,start,t,64),id+': '+t.name);
  if(id==='marsh')assert.ok(reaches(w,start,CHEST2,60));
  for(const e of w.encounters)assert.ok(reaches(w,start,e,59),id+': '+e.id);
  assert.equal(reaches(w,start,def.finale,def.finale.radius??115),false,id+' finale is gated');
  w.gate=true;
  assert.ok(reaches(w,start,def.finale,def.finale.radius??115),id+' finale is reachable past gate');
  if(id!=='classic'){
   for(const e of w.enemies)assert.equal(willCollide(w,e.x,e.y,e.kind==='charger'?16:12),false,id+' has open ground at '+e.id);
   for(const [x,y] of def.finale.adds??[])assert.equal(willCollide(w,x,y,15),false,id+' boss minion has open ground');
  }
  for(const [kind,x,y] of def.waves?.flat()??[])assert.equal(willCollide(w,x,y,kind==='charger'?16:12),false,'wave spawn must be open ground');
 }
});

test('marsh relights only after obtaining the cache or by no alternative shortcut',()=>{
 const w=world('marsh');
 use(w,w.torches[0]);assert.equal(w.torches[0].lit,false);
 assert.match(nearbyHint(w,p(w)),/缺引火/);
 assert.equal(w.gate,false);
 use(w,CHEST);
 use(w,w.torches[0]);assert.equal(w.torches[0].lit,false,'silver chest is not the key');
 use(w,CHEST2);
 assert.equal(w.chest2,true);assert.ok(p(w).owned.includes('lens'));
 use(w,w.torches[0]);assert.match(stageObjective(w),/1\/2/);
 use(w,w.torches[1]);assert.equal(w.gate,true);assert.match(stageObjective(w),/回音湿地东岸/);
 arrive(w,{x:1080,y:363});step(w);assert.equal(w.bossActive,false,'classic arena does not trigger the marsh boss');
 arrive(w,{x:1025,y:970});step(w);
 assert.equal(w.bossActive,true);assert.equal(w.boss.maxHp,310);
 assert.match(stageObjective(w),/回潮守卫/);
});
test('relay expires one active lamp safely and can be retried in the opposite order',()=>{
 const w=world('relay');
 use(w,w.torches[0]);assert.match(stageObjective(w),/12 秒/);assert.equal(w.torches[0].lit,true);
 arrive(w,{x:289,y:382});rest(w,12.1);
 assert.equal(w.phase,'active');assert.equal(w.stageRelayUntil,null);
 assert.ok(w.torches.every(t=>!t.lit));assert.equal(w.gate,false);
 assert.ok(w.events.some(e=>e.kind==='notice'&&e.text.includes('火种耗尽')));
 use(w,w.torches[1]);use(w,w.torches[0]);assert.equal(w.gate,true);
 rest(w,12.1);assert.ok(w.torches.every(t=>t.lit),'opened lamps stay lit');
});

test('marsh and relay bosses each finish via normal combat with chapter rewards',()=>{
 for(const id of ['marsh','relay']){
  const w=world(id,kit),def=stageFor(id);
  if(id==='marsh')use(w,CHEST2);
  use(w,w.torches[0]);use(w,w.torches[1]);
  assert.equal(w.gate,true);
  arrive(w,{x:def.finale.x-53,y:def.finale.y});
  for(let i=0;i<1120&&w.phase==='active';i++){
   const actor=p(w),b=w.boss;
   const dx=b.x-actor.x,dy=b.y-actor.y;
   step(w,{[pId]:{attack:true,ax:dx/100,ay:dy/100,mx:Math.hypot(dx,dy)>60?.6*dx/100:0,my:Math.hypot(dx,dy)>60?.6*dy/100:0,skill:i%64===3,jump:i%71===18}});
  }
  assert.equal(w.phase,'won',id+' is an actual completable encounter');
  assert.equal(w.boss.hp,0);
  assert.ok(w.enemies.some(e=>e.id.startsWith('warden-spawn-')));
  assert.match(w.events.find(e=>e.kind==='victory').text,new RegExp(def.finale.name));
  assert.ok(p(w).owned.includes('core'));
 }
});
test('siege spawns three waves, waits for surviving foes, and wins only after the last fight',()=>{
 const w=world('siege',kit),def=STAGES.siege;
 use(w,w.torches[0]);use(w,w.torches[1]);assert.equal(w.gate,true);
 arrive(w,def.finale);step(w);
 assert.equal(w.stageSiege.wave,1);assert.equal(w.bossActive,false);
 assert.match(stageObjective(w),/准备迎敌/);
 rest(w,1.8);
 assert.deepEqual(w.stageSiege.ids,['siege-1-0','siege-1-1','siege-1-2']);
 assert.match(stageObjective(w),/剩余 [1-3] 只/);
 const waves=new Set();
 for(let i=0;i<2700&&w.phase==='active';i++){
  const actor=p(w),siege=w.stageSiege;
  const mobs=w.enemies.filter(e=>e.hp>0&&siege.ids.includes(e.id));
  waves.add(siege.wave);
  // Drive the real actions, steering toward live summons in the open arena.
  const target=mobs.sort((a,b)=>Math.hypot(a.x-actor.x,a.y-actor.y)-Math.hypot(b.x-actor.x,b.y-actor.y))[0]??def.finale;
  const dx=target.x-actor.x,dy=target.y-actor.y,d=Math.hypot(dx,dy),m=d>53?d:Infinity;
  step(w,{[pId]:{mx:dx/m,my:dy/m,ax:dx/Math.max(1,d),ay:dy/Math.max(1,d),attack:true,skill:i%56===3,technique:i%48===21,jump:i%69===17}});
 }
 assert.deepEqual([...waves],[1,2,3]);
 assert.equal(w.phase,'won');
 assert.equal(w.bossActive,false);
 assert.equal(w.boss.hp,0);
 assert.match(w.events.find(e=>e.kind==='victory').text,/守阵成功/);
 assert.ok(p(w).owned.includes('core'));
});

test('returning wetland players can open the quest cache with both rewards already owned',()=>{
 const w=world('marsh',{unlocked:['ash','echo','lens'],equipped:['lens']});
 arrive(w,CHEST2);
 assert.match(nearbyHint(w,p(w)),/取得引火/);
 use(w,CHEST2);
 assert.ok(w.chest2);
 assert.equal(nearbyHint(w,p(w)),'');
 use(w,w.torches[0]);use(w,w.torches[1]);
 assert.ok(w.gate);
});
