import test from 'node:test';
import assert from 'node:assert/strict';
import {newWorld,addPlayer,step,TECHNIQUES,stat,willCollide} from '../src/game.js';
import {createEncounters,ENCOUNTER_TYPES} from '../src/encounters.js';
const tick=(w,n=1,i={})=>{for(let j=0;j<n;j++)step(w,{p:i});};
function run(seed=4){
 const w=newWorld('offline',seed);addPlayer(w,'p','练习');w.enemies=[];
 return [w,w.players.p];
}
function eventOf(kind){
 for(let seed=0;seed<200;seed++){
  const [w,p]=run(seed),e=w.encounters.find(x=>x.kind===kind);
  if(e){p.x=e.x;p.y=e.y;return [w,p,e];}
 }
 throw Error(kind);
}
function dummy(w,x,y,id='dummy'){
 const d={id,kind:'shade',x,y,homeX:x,homeY:y,hp:150,maxHp:150,cd:99,wind:0,flash:0,vulnerable:0};
 w.enemies.push(d);return d;
}
test('same seed stays reproducible, five locations and kinds unique, all nine encountered',()=>{
 const seq=new Set(),kinds=new Set(),safe=['supply','omen','apothecary','forge'];
 for(let seed=0;seed<700;seed++){
  const es=createEncounters(seed);assert.deepEqual(es,createEncounters(seed));assert.equal(es.length,5);
  assert.equal(new Set(es.map(e=>e.kind)).size,5);assert.equal(new Set(es.map(e=>e.id)).size,5);
  assert.ok(safe.includes(es[0].kind));seq.add(JSON.stringify(es));es.forEach(e=>kinds.add(e.kind));
 }
 assert.equal(kinds.size,Object.keys(ENCOUNTER_TYPES).length);assert.ok(seq.size>650);
 assert.deepEqual(newWorld('online',4).encounters,[]);
});
test('no event resources spent by merely approaching, pressing E, or trying a disabled purchase',()=>{
 const [w,p,e]=eventOf('apothecary');p.hp=72;
 tick(w,1,{interact:true});tick(w,1,{encounter:'primary'});assert.equal(e.status,'ready');assert.equal(p.hp,72);assert.equal(p.coins,0);
 p.coins=4;tick(w,1,{encounter:'primary'});assert.equal(e.status,'resolved');assert.equal(p.coins,0);assert.equal(p.hp,100);
 tick(w,10,{encounter:'other'});assert.equal(w.events.filter(x=>x.kind==='encounterResult').length,1);
});
test('supply choice resolves once and cannot heal and award coins together',()=>{
 const [w,p,e]=eventOf('supply');p.hp=40;tick(w,3,{encounter:'other'});assert.equal(e.status,'resolved');
 assert.equal(p.coins,0);assert.equal(p.hp,62+e.tier*4);tick(w,2,{encounter:'primary'});assert.equal(p.coins,0);
});
test('altar choice cannot kill and does not spend HP when declined',()=>{
 const [w,p,e]=eventOf('altar');p.hp=4;tick(w,1,{encounter:'primary'});assert.equal(e.status,'ready');assert.equal(p.hp,4);
 tick(w,1,{encounter:'other'});assert.equal(e.status,'resolved');assert.equal(p.hp,4);assert.equal(p.coins,0);
});
test('rescue and duel rewards follow a successful fight and can never be claimed twice',()=>{
 for(const kind of ['duel','rescue']){
  const [w,p,e]=eventOf(kind);tick(w,1,{encounter:'primary'});
  assert.equal(e.status,'active');assert.equal(p.coins,0);assert.ok(e.enemies.length>0&&e.enemies.length<=2);
  assert.ok(w.enemies.every(f=>!willCollide(w,f.x,f.y)));
  tick(w,12);assert.equal(p.coins,0);for(const f of w.enemies)f.hp=0;tick(w,1);
  const expected=(kind==='rescue'?10:16)+e.tier*2;assert.equal(p.coins,expected);
  tick(w,120,{encounter:'primary'});assert.equal(p.coins,expected);
 }
});
test('courier destination is reachable, pays early delivery and not expired pickup',()=>{
 const [w,p,e]=eventOf('courier');tick(w,1,{encounter:'primary'});assert.equal(e.status,'active');assert.equal(p.coins,0);
 assert.ok(!willCollide(w,e.target.x,e.target.y));
 p.x=e.target.x;p.y=e.target.y;tick(w,1);assert.equal(e.status,'resolved');assert.equal(p.coins,11+e.tier*2);
 const [u,q,f]=eventOf('courier');tick(u,1,{encounter:'primary'});tick(u,1301);
 assert.equal(f.status,'resolved');assert.equal(q.coins,0);
});
test('rift reveals three warnings, can take damage and pays only after staying',()=>{
 const [w,p,e]=eventOf('rift');tick(w,1,{encounter:'primary'});assert.equal(e.status,'active');
 tick(w,90);assert.equal(e.pulses,0);assert.ok(e.warning);
 tick(w,330);assert.equal(e.pulses,3);assert.equal(e.status,'resolved');assert.ok(p.hp<100&&p.hp>0);assert.equal(p.coins,12+e.tier*2);
 const [u,q,f]=eventOf('rift');tick(u,1,{encounter:'primary'});q.x-=130;tick(u,1);assert.equal(f.status,'resolved');assert.equal(q.coins,0);
});
test('temporary omen modifies combat stats without writing gear or surviving a reset',()=>{
 const [w,p,e]=eventOf('omen');tick(w,1,{encounter:'primary'});
 assert.equal(stat(p,'damage'),7);assert.equal(p.boon,'ember');assert.equal(p.boonTime,27+e.tier*4);
 tick(w,2110);assert.equal(stat(p,'damage'),0);
 assert.equal(run()[1].boon,null);
});
test('forge changes real cooldown or attack reach then expires',()=>{
 const [w,p,e]=eventOf('forge');tick(w,1,{encounter:'other'});assert.equal(p.forge,'long');assert.equal(p.forgeTime,40+e.tier*5);
 tick(w,1,{technique:true,ax:1});tick(w,24);
 assert.equal(w.events.find(x=>x.kind==='cleave').reach,TECHNIQUES.cleave.reach+18);
 const [u,q]=eventOf('forge');tick(u,1,{encounter:'primary'});tick(u,1,{technique:true});
 assert.ok(Math.abs(q.cd-(TECHNIQUES.cleave.cd-.14))<.001);
});
test('cleave commits to windup and hits a wide arc but not directly behind',()=>{
 const [w,p]=run();p.x=449;p.y=681;
 const a=dummy(w,489,641,'a'),b=dummy(w,489,725,'b'),c=dummy(w,388,681,'c');
 tick(w,1,{technique:true,ax:1});tick(w,7);
 assert.equal(a.hp,150);assert.equal(p.techMove,'cleave');
 tick(w,15);assert.equal(a.hp,107);assert.equal(b.hp,107);assert.equal(c.hp,150);
 const release=w.events.find(x=>x.kind==='cleave');
 assert.equal(release.contact,true);
 for(const hit of w.events.filter(x=>x.kind==='hit')){assert.equal(hit.t,release.t);assert.equal(hit.attackId,release.attackId);}
});
test('dash action gives a narrow long thrust rather than a round AOE',()=>{
 const [w,p]=run();p.x=355;p.y=689;
 const along=dummy(w,584,689,'along'),side=dummy(w,527,738,'side');
 tick(w,1,{dash:true,mx:1,ax:1,technique:true});assert.equal(p.techMove,'lunge');
 tick(w,9);assert.equal(along.hp,116);assert.equal(side.hp,150);
 assert.ok(p.x>=501);
});
test('air attack lands immediately and interrupts an ordinary cast around the player',()=>{
 const [w,p]=run();p.x=452;p.y=685;
 const d=dummy(w,408,687);Object.assign(d,{wind:.68,impact:{kind:'bite',x:452,y:685,r:30}});
 tick(w,1,{jump:true});tick(w,12);assert.ok(p.jumpHeight>19);
 tick(w,1,{technique:true});assert.equal(p.techMove,'plunge');
 tick(w,12);assert.equal(p.jumpHeight,0);assert.equal(d.hp,119);assert.equal(d.wind,0);
 assert.ok(w.events.some(x=>x.kind==='plunge'));
});
test('dash can cancel grounded commitment; air lunge and heavy cannot hit through a gate',()=>{
 const [w,p]=run();p.x=724;p.y=403;const d=dummy(w,869,403);
 tick(w,1,{technique:true,ax:1});tick(w,22);assert.equal(d.hp,150);
 assert.equal(w.events.find(x=>x.kind==='cleave').contact,false);assert.ok(!w.events.some(x=>x.kind==='hit'));
 tick(w,58);tick(w,1,{technique:true,ax:1});tick(w,1,{dash:true,mx:1});
 tick(w,30);assert.equal(w.events.filter(x=>x.kind==='cleave').length,1);assert.ok(p.x<779-12);
});
