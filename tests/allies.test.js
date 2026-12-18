import test from 'node:test';
import assert from 'node:assert/strict';
import { addPlayer,fillAllies,newWorld,startWorld,syncRoster,step,willCollide } from '../src/game.js';
import { isBotId,rankedRoom } from '../src/allies.js';
const crew=w=>Object.values(w.players);
const bots=w=>crew(w).filter(p=>p.bot);
const run=(w,n,inputs={})=>{for(let i=0;i<n;i++)step(w,inputs);};
test('solo fill is explicit, marked distinctly, bounded, deterministic and excluded from ranking',()=>{
 const a=newWorld('offline',27,4), b=newWorld('offline',27,4);
 for(const w of [a,b]){
  assert.equal(addPlayer(w,'player','守灯人'),true);fillAllies(w);run(w,90);
  assert.equal(crew(w).length,4);assert.equal(bots(w).length,3);assert.equal(w.assisted,true);
  assert.ok(bots(w).every(p=>isBotId(p.id)&&p.maxHp===78&&p.hp<=p.maxHp));
 }
 assert.deepEqual(a,b);assert.equal(rankedRoom(4),false);assert.equal(rankedRoom(0,true),false);
 assert.equal(rankedRoom(0,false),true);
 const w=newWorld('offline',1);addPlayer(w,'p','Owner');fillAllies(w);assert.equal(crew(w).length,1);
 assert.equal(addPlayer(w,'fog-ai:1','Fake'),false);
});
test('lobby requires humans or explicit AI fill; humans replace bots and reconnect retains remaining NPC state',()=>{
 const normal=newWorld('online',1,0);
 syncRoster(normal,[{id:'h',name:'Host'}]);assert.equal(startWorld(normal),false);
 const w=newWorld('online',1,4);
 const members=[{id:'h',name:'Host'},{id:'g',name:'Guest'},{id:'j',name:'J'},{id:'k',name:'K'}];
 syncRoster(w,members.slice(0,1));
 assert.equal(startWorld(w),true);assert.equal(bots(w).length,3);
 w.players['fog-ai:1'].hp=23;
 syncRoster(w,[...members.slice(0,2),{id:'g',name:'Duplicate'},{id:'fog-ai:9',name:'Fake'}]);
 assert.equal(crew(w).length,4);assert.equal(w.players['fog-ai:1'].hp,23);
 assert.equal(w.players.g.name,'Guest');assert.equal(bots(w).length,2);
 syncRoster(w,members);assert.equal(bots(w).length,0);
 assert.equal(crew(w).length,4);assert.equal(w.assisted,true);
 syncRoster(w,members.slice(0,2));assert.equal(bots(w).length,2);
 syncRoster(w,[]);assert.equal(crew(w).length,0);
});
test('an ally navigates around a ruin wall and does not teleport or enter blocked cells',()=>{
 const w=newWorld('offline',1,2);addPlayer(w,'p','Human');fillAllies(w);w.enemies=[];
 const a=bots(w)[0],h=w.players.p;
 Object.assign(a,{x:259,y:520});Object.assign(h,{x:326,y:520,dir:0});
 let last={x:a.x,y:a.y};
 for(let i=0;i<450;i++){
  step(w);
  assert.ok(!willCollide(w,a.x,a.y));
  assert.ok(Math.hypot(a.x-last.x,a.y-last.y)<4.1);
  last={x:a.x,y:a.y};
 }
 assert.ok(a.x>308,JSON.stringify(a));assert.ok(Math.hypot(a.x-h.x,a.y-h.y)<67,JSON.stringify(a));
});
test('AI fights an actual nearby enemy, leaves drops for the player, and rescues a downed human once',()=>{
 const w=newWorld('offline',1,2);addPlayer(w,'p','Human');fillAllies(w);
 const a=bots(w)[0],h=w.players.p;
 const e=w.enemies[0];w.enemies=[e];
 Object.assign(h,{x:200,y:640});Object.assign(a,{x:240,y:642});Object.assign(e,{x:294,y:638,homeX:294,homeY:638,hp:18,cd:10});
 run(w,180);assert.equal(e.hp,0);assert.equal(a.kills,1);
 assert.equal(a.coins,0);assert.ok(w.drops.some(d=>!d.taken&&d.kind==='coin'));
 Object.assign(h,{hp:0,x:208,y:637});Object.assign(a,{x:244,y:637});
 run(w,60);assert.equal(h.hp,0);
 run(w,25);assert.equal(h.hp,31);assert.equal(w.phase,'active');assert.ok(a.aiReviveCd>30);
 h.hp=0;run(w,1);assert.equal(w.phase,'defeat');
});
test('AI cannot collect gear, trigger a gate or boss, or claim a single-player encounter on its own',()=>{
 const w=newWorld('offline',1,2);addPlayer(w,'p','Human');fillAllies(w);w.enemies=[];
 const a=bots(w)[0];w.gate=true;
 Object.assign(a,{x:1020,y:415});w.drops=[{id:1,x:a.x,y:a.y,item:'silver',taken:false}];
 run(w,1,{[a.id]:{interact:true,encounter:'primary'}});
 assert.equal(w.drops[0].taken,false);assert.equal(a.owned.includes('silver'),false);
 assert.equal(w.bossActive,false);assert.equal(w.encounters[0].status,'ready');
});
