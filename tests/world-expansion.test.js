import {test} from 'node:test';
import assert from 'node:assert/strict';
import {addPlayer,newWorld,step,nearbyHint,mapFor,storyAt,willCollide,WORLD_VERSION} from '../src/game.js';
import {STAGES,STAGE_IDS,stageObjective} from '../src/stages.js';
import {EXPANDED_MAPS} from '../src/maps.js';
import {describeEncounter} from '../src/encounters.js';

const ids=Object.keys(EXPANDED_MAPS),actor='local-keeper';
function world(id){const w=newWorld('offline',41,0,id);addPlayer(w,actor,'实测旅人');return w;}
const p=w=>w.players[actor];
const tick=(w,input={})=>step(w,{[actor]:input});
function stand(w,pt){
 // Unit scenarios place the actor before testing the actual input handler.
 assert.equal(willCollide(w,pt.x,pt.y),false,pt.id??'point');
 Object.assign(p(w),{x:pt.x,y:pt.y});
}
const close=w=>tick(w,{storyChoice:'close'});
function press(w,pt){
 stand(w,pt);tick(w);
 tick(w,{interact:true});
 if(!w.storyOpen)tick(w,{interact:false});
 return w.storyOpen;
}
const lookup=(w,kind)=>mapFor(w).story.find(x=>x.kind===kind);
function answer(w,label){
 const c=w.storyOpen.choices.find(c=>c.label===label);
 assert.ok(c,'visible response '+label);
 tick(w,{storyChoice:c.id});
}
function walkedDistance(w,from,goal){
 const grid=22,sx=Math.round(from.x/grid),sy=Math.round(from.y/grid),
  q=[[sx,sy,0]], seen=new Set([sx+':'+sy]);
 for(let i=0;i<q.length;i++){
  const [x,y,n]=q[i];
  if(Math.hypot(x*grid-goal.x,y*grid-goal.y)<(goal.radius??52))return n*grid;
  for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]){
   const nx=x+dx,ny=y+dy,key=nx+':'+ny;
   if(seen.has(key)||willCollide(w,nx*grid,ny*grid))continue;
   seen.add(key);q.push([nx,ny,n+1]);
  }
 }
 return Infinity;
}

test('six larger handcrafted collision layouts and stable legacy online geometry',()=>{
 const old=mapFor('classic');
 assert.deepEqual(STAGE_IDS,['classic','marsh','relay','siege',...ids]);
 for(const id of STAGE_IDS.slice(0,4))assert.equal(mapFor(id),old);
 for(const id of ids){
  const map=mapFor(id);
  assert.equal(map.id,id);
  assert.ok(map.w*map.h>=old.w*old.h*3.35);
  const w=newWorld('online',41,2,id);
  assert.equal(w.version,WORLD_VERSION);
  assert.equal(w.stageId,'classic');
  assert.equal(mapFor(w),old);
  assert.equal(w.storyOpen,undefined);
  assert.deepEqual(w.encounters,[]);
 }
 assert.equal(mapFor('__proto__'),old);
 assert.equal(new Set(ids.map(id=>JSON.stringify(mapFor(id).walls))).size,ids.length);
 assert.equal(new Set(ids.map(id=>mapFor(id).gates[0].x+':'+mapFor(id).gates[0].y)).size,ids.length);
});

test('every clue, NPC, reward area, elite and optional event fits an accessible route; boss is really gated',()=>{
 for(const id of ids){
  const w=world(id),map=mapFor(w),cfg=STAGES[id],start=cfg.spawn;
  const points=[map.camp,...map.story,...map.chests,...w.torches,...w.encounters,...w.encounters.flatMap(x=>x.goal?[x.goal]:[])];
  assert.equal(willCollide(w,start.x,start.y),false,id+' spawn');
  assert.equal(map.story.filter(o=>o.kind==='npc').length,2);
  assert.equal(map.story.filter(o=>o.kind==='clue').length,2);
  assert.ok(Math.hypot(map.story[0].x-start.x,map.story[0].y-start.y)<160,'safe opening mentor is nearby');
  for(const pt of points){
   assert.equal(willCollide(w,pt.x,pt.y),false,id+'/'+(pt.name??pt.id));
   assert.ok(Number.isFinite(walkedDistance(w,start,pt)),id+'/'+(pt.name??pt.id)+' reachability');
  }
  for(const e of w.enemies)assert.equal(willCollide(w,e.x,e.y,e.kind==='charger'?16:13),false,id+'/'+e.id);
  for(const [x,y] of cfg.finale.adds)assert.equal(willCollide(w,x,y,15),false);
  assert.ok(w.encounters.length>=3);
  assert.ok(w.encounters.every(e=>typeof e.name==='string'&&e.name.length>=3),'authored side event names');
  assert.ok(w.encounters.some(e=>['duel','rift','courier','rescue'].includes(e.kind)));
  assert.equal(walkedDistance(w,start,cfg.finale),Infinity);
  const [a,b]=map.story.filter(o=>o.kind==='clue');
  const startA=walkedDistance(w,start,a),startB=walkedDistance(w,start,b);
  const connect=walkedDistance(w,a,b);
  w.gate=true;
  assert.ok(Number.isFinite(walkedDistance(w,start,cfg.finale)));
  const route=Math.min(startA+walkedDistance(w,b,cfg.finale),startB+walkedDistance(w,a,cfg.finale))+connect;
  assert.ok(route>4000,'substantial mandatory clue circuit '+id+' length='+route);
  // Continuous-space lower bound irrespective of movement angle or actual
  // walls. Both beacons are guarded. Console actions only work after reading
  // both clues, and the finale remains locked until all five visits complete.
  const nodes=[{...start,r:0},{...a,r:83},{...b,r:83},...w.torches.map(t=>({...t,r:69})),{...lookup(w,'puzzle'),r:83},{...cfg.finale,r:cfg.finale.radius}];
  const edge=(i,j)=>Math.max(0,Math.hypot(nodes[i].x-nodes[j].x,nodes[i].y-nodes[j].y)-nodes[i].r-nodes[j].r);
  const minVisit=(at,mask)=>{
   if(mask===31)return edge(at,6);
   let best=Infinity;
   for(let i=1;i<=5;i++){
    const bit=1<<(i-1);
    if((mask&bit)||(i===5&&(mask&3)!==3))continue;
    best=Math.min(best,edge(at,i)+minVisit(i,mask|bit));
   }
   return best;
  };
  assert.ok(minVisit(0,0)>3600,'all-clue, guard, console and boss route lower bound '+id);
  for(const path of map.paths)for(let j=1;j<path.length;j++){
   const [x,y]=path[j-1],[nx,ny]=path[j],segments=Math.ceil(Math.hypot(nx-x,ny-y)/18);
   for(let i=0;i<=segments;i++)assert.equal(willCollide(w,x+(nx-x)*i/segments,y+(ny-y)*i/segments,9),false,id+' main trail marker matches collision');
  }
 }
});

test('NPC talk pauses safely; player choices, journal and aid are bounded to the active actor',()=>{
 for(const id of ids){
  const w=world(id),m=mapFor(w);
  const [guide,trader]=m.story.filter(o=>o.kind==='npc');
  const dialog=press(w,guide);
  assert.equal(dialog.name,guide.name);
  assert.equal(dialog.kind,'npc');
  assert.equal(storyAt(w,p(w)).id,guide.id);
  const time=w.time;
  // Off-dialog actions or another actor cannot advance the dialogue or time.
  step(w,{outsider:{storyChoice:'close'},[actor]:{my:1,attack:true,storyChoice:'gear'}});
  assert.equal(w.storyOpen.id,guide.id);assert.equal(w.time,time);assert.equal(p(w).owned.length,1);
  close(w);assert.equal(w.storyOpen,null);
  assert.equal(w.storyJournal.find(r=>r.id===guide.id).text,guide.text);
  assert.match(nearbyHint(w,p(w)),/交谈/);
  assert.ok(press(w,trader).choices.some(c=>c.id==='rest'));
  tick(w,{storyChoice:'rest'});assert.equal(w.storyGifts.length,0,'do not waste rest gift at full HP');
  p(w).hp=40;
  tick(w,{storyChoice:'rest'});
  assert.equal(p(w).hp,78);
  assert.equal(w.storyGifts.length,1);
  assert.ok(w.storyJournal.some(r=>r.id===trader.id&&r.text.includes('恢复 38')));
  tick(w,{storyChoice:'gear'});
  assert.equal(p(w).owned.length,1,'no second aid');
  close(w);
  assert.deepEqual(press(w,trader).choices.map(c=>c.id),['close']);
 }
});

test('each puzzle needs both clues, allows safe reset and opens the real gate only after all wardens and lights',()=>{
 for(const id of ids){
  const w=world(id),map=mapFor(w),cfg=STAGES[id],puzzle=lookup(w,'puzzle');
  assert.match(stageObjective(w),/线索 0\/2/);
  const open=press(w,puzzle);
  assert.deepEqual(open.choices.map(c=>c.id),['close']);
  tick(w,{storyChoice:'pick-0'});assert.equal(w.storyTrial,0);assert.equal(w.storySolved,false);close(w);
  for(const clue of map.story.filter(x=>x.kind==='clue')){
   assert.ok(press(w,clue).text.length>10);close(w);
  }
  assert.equal(w.storyJournal.length,2);
  assert.match(stageObjective(w),/解谜/);
  assert.ok(press(w,puzzle).choices.length>=4);
  const first=map.puzzle.steps[0];
  answer(w,first.options.find(o=>o.label!==first.answer).label);
  assert.equal(w.storyTrial,0);assert.ok(w.events.some(e=>e.kind==='puzzleWrong'));
  for(const r of map.puzzle.steps)answer(w,r.answer);
  assert.equal(w.storySolved,true);assert.equal(w.gate,false);
  assert.ok(w.events.some(e=>e.kind==='puzzleSolved'));
  close(w);
  for(const t of w.torches){
   press(w,t);assert.equal(t.lit,false);
   assert.match(nearbyHint(w,p(w)),/守卫/);
   // This unit case focuses on the activation gate; fighting is exercised below.
   for(const e of w.enemies.filter(f=>cfg.wardens[t.id].includes(f.id)))e.hp=0;
   press(w,t);assert.equal(t.lit,true);
  }
  assert.equal(w.gate,true);
  assert.match(stageObjective(w),/门已开/);
  assert.equal(willCollide(w,map.gates[0].x+map.gates[0].w/2,map.gates[0].y+map.gates[0].h/2),false);
  stand(w,{x:cfg.finale.x-70,y:cfg.finale.y});tick(w);
  assert.equal(w.bossActive,true);assert.equal(w.boss.maxHp,cfg.finale.hp);
 }
});

test('dock custom delivery uses a real long checkpoint, branches reward once, and has authored copy',()=>{
 const w=world('docks');
 const e=w.encounters.find(x=>x.kind==='courier');
 assert.ok(e.goal&&Math.hypot(e.goal.x-e.x,e.goal.y-e.y)>900);
 assert.equal(describeEncounter(e,p(w)).name,'最后一封泊船信');
 stand(w,e);tick(w,{encounter:'primary'});
 assert.equal(e.status,'active');assert.deepEqual(e.target,e.goal);
 assert.equal(p(w).coins,0,'no reward for accepting before delivery');
 stand(w,e.target);tick(w);
 assert.equal(e.status,'resolved');
 const coins=p(w).coins;assert.ok(coins>=15);
 tick(w);assert.equal(p(w).coins,coins,'reward cannot repeat on checkpoint');
});

test('frost mandatory wardens and final keeper fall through actual combat; clear rewards and no time padding',()=>{
 const w=newWorld('offline',41,0,'frost'),map=mapFor(w),cfg=STAGES.frost;
 addPlayer(w,actor,'实测旅人',{unlocked:['ash','silver','weave','lens'],equipped:['silver','weave','lens']});
 for(const clue of map.story.filter(x=>x.kind==='clue')){press(w,clue);close(w);}
 press(w,lookup(w,'puzzle'));
 for(const row of map.puzzle.steps)answer(w,row.answer);
 close(w);
 for(const t of w.torches){
  for(const id of cfg.wardens[t.id]){
   const enemy=w.enemies.find(x=>x.id===id);
   if(!enemy.hp)continue;
   stand(w,{x:enemy.x-40,y:enemy.y});
   // No invincibility or enemy HP adjustment: act with shipped combat inputs.
   for(let i=0;i<620&&enemy.hp>0&&w.phase==='active';i++){
    const dx=enemy.x-p(w).x,dy=enemy.y-p(w).y,d=Math.hypot(dx,dy);
    tick(w,{mx:d>60?dx/d:0,my:d>60?dy/d:0,ax:dx/70,ay:dy/70,attack:true,skill:i%60===1,technique:i%43===5});
   }
   assert.equal(enemy.hp,0);
  }
  press(w,t);assert.ok(t.lit);
 }
 assert.ok(w.gate);
 stand(w,{x:cfg.finale.x-55,y:cfg.finale.y});tick(w);
 for(let i=0;i<2500&&w.phase==='active';i++){
  const dx=w.boss.x-p(w).x,dy=w.boss.y-p(w).y,d=Math.hypot(dx,dy);
  tick(w,{mx:d>65?dx/d:0,my:d>65?dy/d:0,ax:dx/70,ay:dy/70,attack:true,skill:i%61===1,jump:i%75===18,technique:i%53===12});
 }
 assert.equal(w.phase,'won');
 assert.ok(p(w).owned.includes('core'));
 assert.ok(w.events.some(e=>e.kind==='victory'&&e.text===cfg.winText));
});
