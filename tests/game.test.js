import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newWorld,addPlayer,syncRoster,startWorld,step,cleanInput,willCollide,equip,stat,sanitizeProfile,
  extractProgress,nearbyHint,TORCHES,CHEST,CHEST2,GATE,ALT_GATE,SPAWN,MAP,RUN_SPEED,SKILL_RANGE,EMPTY,JUMP_PEAK,JUMP_CLEARANCE,SWEEP_WINDUP
} from '../src/game.js';
const ticks=(s,inputs,n)=>{for(let i=0;i<n;i++)step(s,inputs);return s;};
const fresh=()=>{const s=newWorld();addPlayer(s,'p','守灯人');return s;};
function use(s,p,t){p.x=t.x;p.y=t.y;step(s,{[p.id]:{interact:true}});step(s,{});}
function gearAndLight(s,p){use(s,p,CHEST);equip(s,p,'silver');equip(s,p,'weave');for(const t of TORCHES)use(s,p,t);}
test('v3 run speed is >45% faster; full mouse/key and partial analog are deterministic',()=>{
 const a=fresh(),b=fresh();ticks(a,{p:{mx:1}},30);ticks(b,{p:{mx:.5}},30);
 assert.equal(RUN_SPEED,245);
 assert.ok(Math.abs((a.players.p.x-SPAWN.x)-122.5)<.001);
 assert.ok(Math.abs((b.players.p.x-SPAWN.x)-61.25)<.001);
});
test('offline equipped fallback is still honored, never trusted as online combat stats',()=>{
 const a=newWorld(),b=newWorld('online');
 const save={unlocked:['weave','echo'],equipped:['weave','echo']};
 addPlayer(a,'a','守灯人',save);addPlayer(b,'b','守灯人',save);
 assert.equal(a.players.a.hp,124);assert.equal(a.players.a.eq.charm,'echo');assert.equal(b.players.b.hp,100);
 assert.deepEqual(b.players.b.owned,['ash']);
});
test('v3 co-op holds in waiting with fewer than two and caps at four',()=>{
 const s=newWorld('online');assert.equal(s.version,5);
 assert.equal(addPlayer(s,'p','房主'),true);assert.equal(startWorld(s),false);
 syncRoster(s,[{id:'p',name:'房主'},{id:'q',name:'来客'}]);assert.equal(startWorld(s),true);
 const m=id=>({id,name:id});syncRoster(s,[m('p'),m('q'),m('r'),m('s'),m('extra')]);assert.equal(Object.keys(s.players).length,4);
 assert.equal(addPlayer(s,'__proto__',''),false);
});
test('expanded loop has two solid gates; the two torches open both crossings',()=>{
 const s=fresh(),p=s.players.p;
 assert.ok(MAP.w*MAP.h>=1.53*1500*940);
 for(const g of [GATE,ALT_GATE])assert.equal(willCollide(s,g.x+38,g.y+50),true);
 use(s,p,TORCHES[0]);assert.equal(s.gate,false);use(s,p,TORCHES[1]);assert.equal(s.gate,true);
 for(const g of [GATE,ALT_GATE])assert.equal(willCollide(s,g.x+38,g.y+50),false);
 assert.equal(willCollide(s,819,683),true);
 const ids=s.events.map(e=>e.eid);assert.ok(ids.every(Number.isInteger));assert.equal(ids.length,new Set(ids).size);
});
test('optional marsh cache grants a genuine choice between dash and burst gear',()=>{
 const s=fresh(),p=s.players.p;use(s,p,CHEST2);
 assert.equal(s.chest2,true);assert.ok(p.owned.includes('echo')&&p.owned.includes('lens'));
 equip(s,p,'echo');assert.equal(stat(p,'dash'),.45);assert.equal(stat(p,'burst'),0);
 equip(s,p,'lens');assert.equal(stat(p,'dash'),0);assert.equal(stat(p,'skill'),1.15);assert.equal(stat(p,'burst'),12);
});
test('first treasure equips real armor and blade; unknown and boss-only items remain locked',()=>{
 const s=fresh(),p=s.players.p;p.hp=64;use(s,p,CHEST);
 assert.ok(s.chest);assert.deepEqual(p.owned,['ash','silver','weave']);
 assert.equal(equip(s,p,'core'),false);assert.equal(equip(s,p,'weave'),true);
 assert.equal(p.maxHp,124);assert.equal(p.hp,88);assert.equal(stat(p,'reduction'),.22);
 assert.equal(equip(s,p,'silver'),true);assert.equal(stat(p,'damage'),11);
});
test('three connected attacks deal a stronger finisher and preserve readable combat events',()=>{
 const s=fresh(),p=s.players.p,f=s.enemies.find(x=>x.kind==='charger');
 p.x=510;p.y=630;p.dir=0;Object.assign(f,{x:554,y:630,hp:500,maxHp:500,cd:99});
 ticks(s,{p:{attack:true,ax:1}},48);
 assert.equal(p.swings,3);assert.equal(p.combo,3);
 assert.deepEqual(s.events.filter(e=>e.kind==='hit').map(e=>e.amount),[22,22,34]);
 assert.equal(s.events.filter(e=>e.kind==='combo').length,1);
});
test('lantern burst interrupts a caster and destroys bolts; holding it does not retrigger',()=>{
 const s=fresh(),p=s.players.p,e=s.enemies.find(x=>x.kind==='weaver');
 p.x=460;p.y=633;Object.assign(e,{x:p.x+SKILL_RANGE-45,y:p.y,hp:85,maxHp:85,wind:.35,impact:{kind:'bolt',x:p.x,y:p.y,r:23,dir:Math.PI}});
 s.projectiles.push({id:8,x:483,y:640,vx:0,vy:0,r:8,kind:'ember',ttl:2,damage:12});
 step(s,{p:{skill:true}});
 assert.equal(s.projectiles.length,0);assert.equal(e.wind,0);assert.ok(p.skillCd>4.2);assert.equal(e.hp,52);
 ticks(s,{p:{skill:true}},40);assert.equal(s.events.filter(e=>e.kind==='skill').length,1);
});
test('the three non-boss enemy roles act differently: caster projectile and charger rush',()=>{
 const s=fresh(),p=s.players.p;p.x=463;p.y=680;
 const weaver=s.enemies.find(e=>e.kind==='weaver'),charger=s.enemies.find(e=>e.kind==='charger');
 Object.assign(weaver,{x:631,y:680,cd:0});Object.assign(charger,{x:540,y:680,cd:0});
 step(s,{});assert.equal(weaver.impact.kind,'bolt'); assert.equal(charger.impact.kind,'charge');
 ticks(s,{},46);
 assert.ok(s.projectiles.some(x=>x.owner===weaver.id));assert.ok(charger.rushFor>0);
 assert.ok(s.enemies.some(e=>e.kind==='shade'));
});
test('offline complete route has both Boss phases, guaranteed progression and persistent reward',()=>{
 const s=fresh(),p=s.players.p;gearAndLight(s,p);p.x=1130-53;p.y=363;
 for(let j=0;j<900&&s.phase==='active';j++)step(s,{p:{attack:true,skill:j===78}});
 assert.equal(s.phase,'won');assert.equal(s.boss.stage,2);assert.equal(s.boss.hp,0);assert.ok(p.owned.includes('core'));assert.ok(p.owned.includes('echo'));
 assert.ok(s.events.some(e=>e.kind==='bossPhase'));const rec=extractProgress({},p,s);
 assert.equal(rec.clears,1);assert.ok(rec.bestMs>0);assert.ok(rec.unlocked.includes('core'));
});
test('downed allies retain a co-op revive path',()=>{
 const s=newWorld('online');addPlayer(s,'a','甲');addPlayer(s,'b','乙');startWorld(s);
 const a=s.players.a,b=s.players.b;b.hp=0;b.x=a.x+15;b.y=a.y;
 assert.equal(nearbyHint(s,a),'救起队友');step(s,{a:{interact:true}});assert.equal(b.hp,47);assert.ok(b.invul>0);
});
test('strict input and save sanitization disallow unearned equipment and numeric garbage',()=>{
 assert.deepEqual(cleanInput({seq:7,mx:99,my:NaN,ax:-9,ay:.5,attack:'true',dash:true,skill:true,equip:'__proto__'}),{...EMPTY,seq:7,mx:1,ax:-1,ay:.5,dash:true,skill:true});
 assert.deepEqual(sanitizeProfile({clears:-10,bestMs:null,unlocked:['bad','silver','silver',{}],equipped:['unknown','silver']}),{clears:0,bestMs:null,unlocked:['ash','silver'],equipped:['silver']});
});
test('dash avoids a closing telegraph, stays edge-triggered, and has a cooldown',()=>{
 const s=fresh(),p=s.players.p;s.gate=true;s.bossActive=true;p.x=1100;p.y=395;
 s.boss.wind=.012;s.boss.impact={x:p.x,y:p.y,r:90};
 step(s,{p:{mx:1,dash:true}});assert.ok(p.x>1200);assert.equal(p.hp,100);assert.ok(p.dashCd>1.2);
 step(s,{});const x=p.x;step(s,{p:{mx:1,dash:true}});assert.ok(p.x<x+5);
});


test('one horizontal sweep follows anticipation on its active tick, even when it misses',()=>{
 const s=fresh();
 step(s,{p:{attack:true,ax:1}});
 assert.equal(s.players.p.sweepWind,SWEEP_WINDUP);
 assert.equal(s.events.filter(e=>e.kind==='sweep').length,0);
 ticks(s,{},6);
 const sw=s.events.filter(e=>e.kind==='sweep');
 assert.equal(sw.length,1);assert.equal(sw[0].contact,false);assert.equal(sw[0].reach,81);
 assert.ok(!s.events.some(e=>['swing','hit','impact'].includes(e.kind)));
});
test('contact is derived from the sweep reach and shares the actual tick and attack ID',()=>{
 const s=fresh(),p=s.players.p;s.enemies=s.enemies.slice(0,1);
 const e=s.enemies[0];Object.assign(e,{x:p.x+49,y:p.y,homeX:p.x+49,homeY:p.y,cd:99});
 step(s,{p:{attack:true,ax:1}});assert.equal(e.hp,e.maxHp);
 ticks(s,{},6);
 const sw=s.events.find(e=>e.kind==='sweep'),hit=s.events.find(e=>e.kind==='hit');
 assert.ok(sw.contact);assert.equal(sw.t,hit.t);assert.equal(sw.attackId,hit.attackId);
 assert.equal(hit.material,'flesh');assert.equal(e.hp,e.maxHp-22);
});
test('jump is edge-triggered and one arc never walks through a gate or outer collision',()=>{
 const s=fresh(),p=s.players.p;s.enemies=[];p.x=741;p.y=389;
 step(s,{p:{jump:true,mx:1}});
 ticks(s,{p:{jump:true,mx:1}},20);
 assert.ok(p.jumpHeight>JUMP_PEAK*.95);assert.ok(p.x<779-12,'closed gate remains solid in air');
 ticks(s,{p:{jump:true,mx:1}},60);
 assert.equal(p.jumpHeight,0);assert.equal(s.events.filter(e=>e.kind==='jump').length,1);
 assert.equal(s.events.filter(e=>e.kind==='land').length,1);
 step(s,{});step(s,{p:{jump:true,mx:1}});assert.equal(s.events.filter(e=>e.kind==='jump').length,2);
 const a=fresh();a.enemies=[];a.players.p.x=44;
 ticks(a,{p:{jump:true,mx:-1}},14);assert.ok(a.players.p.jumpHeight>JUMP_CLEARANCE);assert.ok(a.players.p.x>=43);
});
test('jump dodges a low ground slam at height without granting projectile invulnerability',()=>{
 const setup=()=>{
  const s=fresh();s.enemies=[];s.gate=true;s.bossActive=true;const p=s.players.p;p.x=1100;p.y=395;
  s.boss.wind=.22;s.boss.impact={kind:'slam',x:p.x,y:p.y,r:90};
  return s;
 };
 const air=setup(),ground=setup();
 step(air,{p:{jump:true}});ticks(air,{},15);ticks(ground,{},16);
 assert.ok(air.players.p.jumpHeight>JUMP_CLEARANCE);assert.equal(air.players.p.hp,100);
 assert.equal(ground.players.p.hp,75);assert.ok(air.events.some(e=>e.kind==='airDodge'));
 const p=air.players.p;air.projectiles.push({id:7,x:p.x,y:p.y,vx:0,vy:0,r:8,ttl:1,damage:12,kind:'ember'});
 step(air,{});assert.equal(p.hp,88);
});
test('an online guest jump travels through the same authoritative world without profile bonuses',()=>{
 const s=newWorld('online');addPlayer(s,'host','房主');addPlayer(s,'guest','来客',null,{hp:24,reduction:.18});assert.ok(startWorld(s));
 step(s,{guest:{jump:true}});ticks(s,{},8);
 const copy=JSON.parse(JSON.stringify(s));
 assert.ok(copy.players.guest.jumpHeight>JUMP_CLEARANCE);assert.equal(copy.players.host.jumpHeight,0);
 assert.deepEqual(copy.players.guest.build,{});assert.equal(copy.players.guest.hp,100);
 assert.equal(s.events.filter(e=>e.kind==='jump'&&e.id==='guest').length,1);
});
test('solo progression applies bounded strength increases and genuine choice tradeoffs',()=>{
 const s=newWorld();addPlayer(s,'p','旅人',null,{hp:24,speed:-21,damage:10000,reduction:Infinity});
 const p=s.players.p;
 assert.equal(p.hp,124);assert.equal(stat(p,'speed'),-21);assert.equal(stat(p,'damage'),12);assert.equal(stat(p,'reduction'),0);
 ticks(s,{p:{mx:1}},30);assert.equal(Math.round(p.x-SPAWN.x),112);
});

test('a mid-air knockout drops the character to ground and cancels queued movement animation',()=>{
 const s=newWorld('online');
 addPlayer(s,'host','房主');addPlayer(s,'guest','来客');startWorld(s);s.enemies=[];
 const p=s.players.guest;
 step(s,{guest:{jump:true}});ticks(s,{},8);assert.ok(p.jumpHeight>JUMP_CLEARANCE);
 p.hp=4;
 const foe={id:7,x:p.x,y:p.y,vx:0,vy:0,r:8,ttl:1,damage:12,kind:'ember'};
 s.projectiles.push(foe);step(s,{guest:{attack:true}});
 assert.equal(p.hp,0);assert.equal(p.jumpHeight,0);assert.equal(p.jumpFor,0);assert.equal(p.sweepWind,0);
 ticks(s,{},9);assert.ok(!s.events.some(e=>e.kind==='sweep'&&e.id==='guest'));
});
