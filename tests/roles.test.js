import test from 'node:test';
import assert from 'node:assert/strict';
import {ROLE_LIST,DEFAULT_ROLE,getRole,skillCooldown} from '../src/roles.js';
import {newWorld,addPlayer,step,stat,SKILL_RANGE,nextTechnique,willCollide} from '../src/game.js';

function run(role,mode='offline'){
 const s=newWorld(mode,17);
 addPlayer(s,'p','玩家',null,null,role);
 s.enemies=[];
 return [s,s.players.p];
}
function skill(s,p){step(s,{[p.id]:{skill:true,ax:1}});}
function foe(id,x,y){return {id,x,y,homeX:x,homeY:y,kind:'shade',hp:100,maxHp:100,wind:0,cd:99,dir:0,flash:0,vulnerable:0};}
function hazard(s,x,y){s.projectiles.push({id:s.nextProjectile++,x,y,vx:0,vy:0,r:8,kind:'ember',ttl:1,damage:40,owner:'dummy'});}

test('role catalog opens eight distinct, immutable kits, and unknown input falls back to default',()=>{
 assert.equal(ROLE_LIST.length,8);
 assert.equal(new Set(ROLE_LIST.map(x=>x.skillName)).size,8);
 assert.equal(new Set(ROLE_LIST.map(x=>x.skillShort)).size,8);
 assert.ok(ROLE_LIST.every(x=>x.description&&x.skillDescription&&Object.isFrozen(x.stats)));
 assert.equal(getRole('constructor').id,DEFAULT_ROLE);
 assert.equal(getRole({id:'ranger'}).id,DEFAULT_ROLE);
 const ready=Object.fromEntries(ROLE_LIST.map(r=>[r.id,run(r.id)[1]]));
 assert.deepEqual(Object.values(ready).map(p=>p.hp),[100,128,88,104,92,110,115,96]);
 assert.ok(stat(ready.ranger,'speed')>stat(ready.keeper,'speed'));
 assert.ok(stat(ready.guardian,'speed')<stat(ready.keeper,'speed'));
 assert.equal(skillCooldown(ready.guardian,1.15),6.1);
});

test('baseline classic skill keeps exact damage, radius, interrupt and cooldown',()=>{
 const [s,p]=run(), f=foe('near',p.x+80,p.y);
 f.wind=.5;f.impact={x:p.x,y:p.y};
 const far=foe('far',p.x+SKILL_RANGE+10,p.y);
 s.enemies.push(f,far);
 hazard(s,p.x-50,p.y);
 skill(s,p);
 assert.equal(far.hp,100);
 assert.equal(f.hp,67);
 assert.equal(f.wind,0);
 assert.equal(f.impact,null);
 assert.equal(s.projectiles.length,0);
 assert.equal(p.skillCd,4.35);
 assert.equal(s.events.find(e=>e.kind==='skill').r,SKILL_RANGE);
});

test('standard shock honors closed collision on expanded maps',()=>{
 const s=newWorld('offline',17,0,'mines');addPlayer(s,'p','玩家');
 const p=s.players.p;Object.assign(p,{x:886,y:395});
 const near=foe('near',840,395), blocked=foe('blocked',1025,395);
 s.enemies=[near,blocked];
 skill(s,p);assert.equal(near.hp,67);assert.equal(blocked.hp,100);
});

test('online players cannot spawn with an offline role, perks or local armor',()=>{
 for(const r of ROLE_LIST){
  const s=newWorld('online',17);
  assert.equal(addPlayer(s,r.id,r.name,{unlocked:['weave'],equipped:['weave']},{damage:11},r.id),true);
  const p=s.players[r.id];
  assert.ok(p.roleId===undefined&&p.hp===100&&stat(p,'damage')===0&&skillCooldown(p)===4.35);
  p.combo=3;p.comboFor=1;
  assert.equal(nextTechnique(p),'cleave');
 }
});

test('guardian refreshes nearby guards, removes bolts, reduces incoming damage until expiry',()=>{
 const [s,p]=run('guardian');
 addPlayer(s,'buddy','队友');
 addPlayer(s,'far','远处');
 const q=s.players.buddy,far=s.players.far;
 far.x=p.x+220;far.y=p.y;
 hazard(s,p.x+25,p.y);
 skill(s,p);
 assert.equal(s.projectiles.length,0);
 assert.ok(p.roleShieldUntil>s.time);
 assert.equal(q.roleShieldUntil,p.roleShieldUntil);
 assert.equal(far.roleShieldUntil,undefined);
 assert.equal(p.skillCd,7.25);
 hazard(s,p.x,p.y);step(s);
 assert.equal(p.hp,111,'40 points reduced by 6% passive armor, then by 55% guard');
 for(let i=0;i<150;i++)step(s);
 assert.ok(s.time>=p.roleShieldUntil);
 hazard(s,p.x,p.y);step(s);
 assert.equal(p.hp,73,'the expired guard no longer scales passive armor');
});

test('ranger shot is aimed, hits only nearest three in its lane and does not cross stone',()=>{
 const [s,p]=run('ranger');
 const line=[80,105,191,245].map((d,i)=>foe(String(i),p.x+d,p.y));
 const side=foe('side',p.x+110,p.y+48),behind=foe('behind',p.x-80,p.y);
 s.enemies.push(...line,side,behind);
 skill(s,p);
 assert.deepEqual(line.map(f=>f.hp),[58,58,58,100]);
 assert.equal(side.hp,100);assert.equal(behind.hp,100);
 assert.equal(s.events.find(e=>e.kind==='skill').traceReach,295);
 const [w,r]=run('ranger');Object.assign(r,{x:660,y:641});
 const clear=foe('clear',730,641),blocked=foe('blocked',900,641);
 w.enemies.push(clear,blocked);skill(w,r);
 assert.equal(clear.hp,58);assert.equal(blocked.hp,100);
 const shot=w.events.find(e=>e.kind==='skill');
 assert.ok(shot.traceReach>=108&&shot.traceReach<123);
});

test('mender heals wounded allies only, caps health and burns close foes',()=>{
 const [s,p]=run('mender');p.hp=54;
 for(const id of ['wounded','down','far'])addPlayer(s,id,id);
 const q=s.players.wounded,down=s.players.down,far=s.players.far;
 q.hp=85;down.hp=0;
 Object.assign(far,{hp:30,x:p.x+205,y:p.y});
 const near=foe('near',p.x-70,p.y),distant=foe('distant',p.x+135,p.y);
 s.enemies.push(near,distant);skill(s,p);
 assert.equal(p.hp,84);assert.equal(q.hp,100);assert.equal(down.hp,0);assert.equal(far.hp,30);
 assert.equal(near.hp,82);assert.equal(distant.hp,100);
 assert.equal(p.skillCd,9.2);
 assert.deepEqual(s.events.filter(e=>e.kind==='heal').map(e=>[e.id,e.amount]),[['p',30],['wounded',15]]);
 step(s,{p:{skill:true}});assert.equal(p.hp,84,'a held key cannot cast again');
});

test('frost targets the aimed zone, slows actual enemy movement, and stops at a wall',()=>{
 const [s,p]=run('frost'),f=foe('chilled',p.x+170,p.y), side=foe('behind',p.x-70,p.y);
 s.enemies.push(f,side);skill(s,p);
 assert.equal(f.hp,78);assert.ok(f.roleSlowUntil-s.time>2.5);assert.equal(side.hp,100);
 const cast=s.events.find(e=>e.variant==='chill');assert.ok(cast.x>p.x+165&&cast.contact);
 let x=f.x;step(s);const moved=x-f.x;
 f.roleSlowUntil=s.time-1;x=f.x;step(s);
 assert.ok(moved>0&&x-f.x>moved*1.9,'slow reduces real movement rather than only emitting a marker');
 const [w,r]=run('frost');Object.assign(r,{x:666,y:641});
 const blocked=foe('blocked',808,641);w.enemies.push(blocked);skill(w,r);
 assert.equal(blocked.hp,100);assert.ok(w.events.find(e=>e.variant==='chill').x<779);
});

test('trap arms first, then blasts on proximity once and damages nearby enemies',()=>{
 const [s,p]=run('trapper'), f=foe('trigger',p.x+42,p.y), near=foe('splash',p.x+82,p.y);
 f.wind=1;f.impact={x:p.x,y:p.y,r:20,kind:'bite'};
 near.wind=1;near.impact={x:p.x,y:p.y,r:20,kind:'bite'};
 s.enemies.push(f,near);skill(s,p);
 assert.equal(f.hp,100);assert.equal(s.roleTraps.length,1);assert.equal(s.events.find(e=>e.variant==='plant').roleId,'trapper');
 for(let i=0;i<20;i++)step(s);
 assert.equal(f.hp,100,'not armed yet');
 for(let i=0;i<10;i++)step(s);
 assert.equal(f.hp,51);assert.equal(near.hp,51);assert.equal(f.wind,0);
 assert.equal(s.roleTraps.length,0);
 for(let i=0;i<20;i++)step(s);
 assert.equal(s.events.filter(e=>e.variant==='blast').length,1);
});

test('a trap without prey expires instead of generating a false hit or explosion',()=>{
 const [s,p]=run('trapper');skill(s,p);
 for(let i=0;i<490;i++)step(s);
 assert.equal(s.roleTraps.length,0);
 assert.ok(!s.events.some(e=>e.variant==='blast'||e.kind==='hit'));
});

test('lancer commits forward, stops at the first target, and executes only under 40%',()=>{
 const [s,p]=run('lancer'), start=p.x;
 const first=foe('first',p.x+128,p.y),second=foe('second',p.x+154,p.y);
 first.hp=39;s.enemies.push(first,second);skill(s,p);
 assert.equal(first.hp,0);assert.equal(second.hp,100);assert.ok(p.x>start+90&&p.x<first.homeX);
 assert.ok(s.events.find(e=>e.variant==='charge').critical);
 const [w,q]=run('lancer');Object.assign(q,{x:660,y:641});skill(w,q);
 assert.ok(q.x>700&&q.x<779&&!willCollide(w,q.x,q.y));
 assert.equal(w.events.find(e=>e.variant==='charge').contact,false);
});

test('tide moves actual enemies toward the area center, while bosses resist displacement',()=>{
 const [s,p]=run('tide'),left=foe('left',p.x+130,p.y-78),right=foe('right',p.x+130,p.y+78);
 left.wind=1;right.wind=1;
 s.enemies.push(left,right);
 s.boss=foe('boss',p.x+105,p.y+56);s.boss.kind='warden';s.boss.stage=2;s.boss.wind=.9;s.bossActive=true;
 const bossPoint=[s.boss.x,s.boss.y];
 const fullGap=Math.hypot(left.x-right.x,left.y-right.y);
 skill(s,p);
 assert.equal(left.hp,76);assert.equal(right.hp,76);assert.equal(s.boss.hp,76);
 assert.ok(Math.hypot(left.x-right.x,left.y-right.y)<fullGap-85);
 assert.deepEqual([s.boss.x,s.boss.y],bossPoint);
 assert.ok(s.events.find(e=>e.variant==='pull').contact);
});

test('three real hits unlock an expanding rear strike in offline alternate routes only',()=>{
 const s=newWorld('offline',17,0,'siege');
 addPlayer(s,'p','试剑人');
 const p=s.players.p,f=foe('front',p.x+45,p.y);
 f.hp=f.maxHp=720;f.wind=5;s.enemies=[f];
 for(let i=0;i<90&&p.combo<3;i++)step(s,{p:{attack:true,ax:1}});
 assert.equal(p.combo,3);
 assert.equal(nextTechnique(p),'riposte');
 p.jumpFor=.25;assert.equal(nextTechnique(p),'plunge');p.jumpFor=0;
 p.dashChain=.3;assert.equal(nextTechnique(p),'lunge');p.dashChain=0;
 for(let i=0;i<40&&p.cd>0;i++)step(s);
 const rear=foe('rear',p.x-60,p.y), rearX=rear.x;rear.wind=5;s.enemies.push(rear);
 step(s,{p:{technique:true,ax:1}});
 for(let i=0;i<13;i++)step(s);
 assert.equal(rear.hp,64);
 assert.ok(rear.x<rearX);
 assert.ok(s.events.find(e=>e.kind==='riposte'&&e.contact));
 assert.equal(nextTechnique(p),'cleave','the chain payout is consumed');
 const [,classic]=run('keeper');classic.combo=3;classic.comboFor=1;
 assert.equal(nextTechnique(classic),'cleave');
});
