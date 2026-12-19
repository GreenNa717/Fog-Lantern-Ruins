import test from 'node:test';
import assert from 'node:assert/strict';
import {addPlayer,newWorld,step,strikePoseBeat} from '../src/game.js';

function fixture(){
 const world=newWorld('offline',239);addPlayer(world,'keeper','试灯人');
 world.enemies=[];world.encounters=[];const p=world.players.keeper;
 p.x=444;p.y=690;
 return {world,p};
}
function enemy(w,id,dx,dy,kind='shade',bonus={}){
 const base=w.players.keeper,x=base.x+dx,y=base.y+dy;
 const e={id,kind,x,y,homeX:x,homeY:y,hp:180,maxHp:180,dir:0,cd:9,wind:0,impact:null,flash:0,vulnerable:0,...bonus};
 w.enemies.push(e);return e;
}
function tick(w,n,input={}){
 for(let i=0;i<n;i++)step(w,{keeper:input},1/60);
}

test('blade contacts belong to the active frame, with single source, target and distinct material',()=>{
 const {world}=fixture();
 const near=enemy(world,'shade',35,-28),shell=enemy(world,'shell',50,33,'charger');
 enemy(world,'back',-60,0);
 tick(world,1,{attack:true,ax:1});tick(world,8);
 const cut=world.events.find(e=>e.kind==='sweep'),hits=world.events.filter(e=>e.kind==='hit');
 assert.deepEqual(hits.map(e=>[e.targetId,e.material,e.move]),[['shade','flesh','sweep'],['shell','metal','sweep']]);
 assert.ok(hits.every(e=>e.attackId===cut.attackId&&e.t===cut.t&&e.contact===true));
 assert.equal(near.hp,shell.hp);assert.equal(shell.hp,158);
});

test('plunge reports an interruption only when it actually cancels an ordinary enemy cast',()=>{
 const {world}=fixture();
 const caster=enemy(world,'caster',35,38,'weaver',{wind:.58,impact:{kind:'bolt',dir:0}});
 const idle=enemy(world,'idle',-40,30);
 tick(world,1,{jump:true});tick(world,10);
 tick(world,1,{technique:true});tick(world,11);
 const impacts=world.events.filter(e=>e.kind==='hit');
 assert.equal(caster.wind,0);assert.equal(caster.impact,null);
 assert.equal(idle.hp,149);assert.equal(caster.hp,149);
 assert.deepEqual(impacts.map(x=>[x.targetId,x.move,x.interrupted]),[['caster','plunge',true],['idle','plunge',false]]);
});

test('lunge release draws a short wall-clipped ribbon and emits no false hit',()=>{
 const {world,p}=fixture();p.x=551;p.y=468;
 const far=enemy(world,'across',100,0,'charger');
 tick(world,1,{dash:true,mx:1,ax:1,technique:true});tick(world,8);
 const release=world.events.find(e=>e.kind==='lunge');
 assert.ok(release.traceReach<35&&release.traceReach<release.reach);
 assert.equal(release.contact,false);assert.equal(far.hp,180);
 assert.equal(world.events.some(e=>e.kind==='hit'),false);
});

test('brief visual hold differs by move and disappears under reduced motion',()=>{
 for(const move of ['sweep','cleave','lunge','plunge']){
  const frame=strikePoseBeat(.041,move,true);
  assert.equal(strikePoseBeat(.063,move,true),frame);
  assert.ok(strikePoseBeat(.063,move,false)>frame);
  assert.equal(strikePoseBeat(.063,move,true,true),strikePoseBeat(.063,move,false));
  assert.ok(Math.abs(strikePoseBeat(.245,move,true)-1)<1e-9);
 }
 assert.ok(strikePoseBeat(.09,'cleave',true)<strikePoseBeat(.09,'lunge',true));
});

test('large 4-player snapshot with full high-volume combat event buffer remains below 40 KB',()=>{
 const w=newWorld('online',1,0);
 const lead='keeper',uid='e'.repeat(120);
 for(const id of [lead,uid+'1',uid+'2',uid+'3'])addPlayer(w,id,'照雾人十二字照雾人');
 w.phase='active';const p=w.players.keeper;p.x=484;p.y=690;
 // A crowded stress snapshot, not an assertion that normal maps spawn here.
 w.enemies=[];
 for(let i=0;i<20;i++)enemy(w,'crowd-'+i,40+(i%5)*9,(i-10)*3,i%2?'shade':'charger',{hp:10000,maxHp:10000});
 for(let i=0;i<24;i++)w.projectiles.push({id:i,x:1441,y:500,vx:0,vy:0,r:10,kind:'warden',ttl:9,damage:15,owner:'boss'});
 for(let i=0;i<36;i++)w.drops.push({id:i,kind:'coin',x:1557,y:488,value:7,taken:false});
 tick(w,130,{attack:true,ax:1});
 assert.equal(w.events.length,38);
 assert.equal(w.events.filter(e=>e.kind==='hit').length>=33,true);
 const bytes=Buffer.byteLength(JSON.stringify({hostId:uid+'1',seq:324,snapshot:w}));
 assert.ok(bytes<40000,'stress packet exceeds adapter limit: '+bytes);
});
