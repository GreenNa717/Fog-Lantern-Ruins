import test from 'node:test';
import assert from 'node:assert/strict';
import {addPlayer,newWorld,step,equip,CHEST,TORCHES} from '../src/game.js';
import {dailyChallenge,dailyPace,readDailyBest,recordDailyBest} from '../src/daily.js';

const day=dailyChallenge('2026-12-18T23:59:59.999Z');
const tomorrow=dailyChallenge('2026-12-19T00:00:00.000Z');
function store(){
  const map=new Map();
  return {
    getItem:key=>map.get(key)??null,
    setItem:(key,value)=>{map.set(key,value);},
    map,
  };
}
function clear(ms=50123,challenge=day){
  const world=newWorld('offline',challenge.seed,0);
  addPlayer(world,'solo','旅人');
  world.phase='won';world.clearMs=ms;
  return world;
}

test('daily seed follows the UTC date regardless of player offset and changes at midnight UTC',()=>{
  assert.equal(day.day,'2026-12-18');
  assert.deepEqual(day,dailyChallenge('2026-12-19T07:59:59.999+08:00'));
  assert.deepEqual(day,dailyChallenge(Date.UTC(2026,11,18,5)));
  assert.ok(Number.isInteger(day.seed)&&day.seed>=0&&day.seed<=0xffffffff);
  assert.equal(Object.isFrozen(day),true);
  assert.notEqual(day.seed,tomorrow.seed);
  assert.throws(()=>dailyChallenge(NaN),RangeError);
});

test('today\'s five seeded encounters repeat on fresh runs without sharing mutable state',()=>{
  const a=newWorld('offline',day.seed,0),b=newWorld('offline',day.seed,0);
  assert.equal(a.encounters.length,5);
  assert.deepEqual(a.encounters,b.encounters);
  assert.notDeepEqual(a.encounters,newWorld('offline',tomorrow.seed,0).encounters);
  a.encounters[0].status='resolved';
  assert.equal(b.encounters[0].status,'ready');
});

test('device best saves only faster completion and remains isolated by UTC day',()=>{
  const storage=store();
  assert.equal(readDailyBest(storage,day),null);
  assert.deepEqual(recordDailyBest(storage,day,clear()),{
    eligible:true,previousMs:null,bestMs:50123,improved:true,saved:true
  });
  assert.deepEqual(recordDailyBest(storage,day,clear(50200)),{
    eligible:true,previousMs:50123,bestMs:50123,improved:false,saved:true
  });
  assert.equal(recordDailyBest(storage,day,clear(50123)).improved,false);
  assert.equal(recordDailyBest(storage,day,clear(49000)).improved,true);
  assert.equal(readDailyBest(storage,day),49000);
  assert.equal(readDailyBest(storage,tomorrow),null);
  assert.equal(recordDailyBest(storage,tomorrow,clear(52000)).eligible,false);
  const secondDayRun=clear(52000,tomorrow);
  secondDayRun.encounters[0].status='resolved';
  assert.equal(recordDailyBest(storage,tomorrow,secondDayRun).bestMs,52000);
  assert.equal(readDailyBest(storage,day),49000);
});

test('a standard-loadout run completed by the game engine creates an eligible daily record',()=>{
  const storage=store(),world=newWorld('offline',day.seed,0);
  addPlayer(world,'solo','旅人');
  const p=world.players.solo;
  for(const target of [CHEST,...TORCHES]){
    // Skip route travel in this model-level test; trigger real interactions/combat.
    Object.assign(p,{x:target.x,y:target.y});
    step(world,{solo:{interact:true}});
    step(world);
  }
  assert.equal(world.gate,true);
  assert.equal(equip(world,p,'silver'),true);
  assert.equal(equip(world,p,'weave'),true);
  Object.assign(p,{x:1077,y:363});
  for(let i=0;i<900&&world.phase==='active';i++)step(world,{solo:{attack:true,skill:i===78}});
  assert.equal(world.phase,'won');
  const result=recordDailyBest(storage,day,world);
  assert.equal(result.eligible,true);
  assert.equal(readDailyBest(storage,day),world.clearMs);
});

test('defeats, online runs, assisted or multi-human worlds and invalid durations do not touch local records',()=>{
  const storage=store();
  const variants=[
    {phase:'defeat'}, {phase:'active'}, {mode:'online'}, {assisted:true}, {botTarget:2},
    {players:{ai:{bot:true}}}, {players:{a:{},b:{}}}, {players:{}},
    {clearMs:Infinity}, {clearMs:0}, {clearMs:999}, {clearMs:55_000.1}, {clearMs:86_400_001}
  ];
  for(const change of variants)assert.equal(recordDailyBest(storage,day,{...clear(),...change}).eligible,false);
  assert.equal(storage.map.size,0);
});

test('bad date/seed and damaged local data cannot alias a valid record',()=>{
  const storage=store();
  assert.equal(recordDailyBest(storage,{...day,seed:day.seed^1},clear()).eligible,false);
  assert.equal(recordDailyBest(storage,{...day,day:'2026-02-31'},clear()).eligible,false);
  assert.equal(storage.map.size,0);
  recordDailyBest(storage,day,clear());
  const [key]=storage.map.keys();
  for(const broken of ['null','999',' 7000','7000.5','07000','Infinity','86400001']){
    storage.map.set(key,broken);
    assert.equal(readDailyBest(storage,day),null);
  }
  assert.equal(recordDailyBest(storage,day,clear()).saved,true);
  assert.equal(readDailyBest(storage,day),50123);
});

test('restricted or unavailable browser storage gives a session result without claiming it persisted',()=>{
  const denied={getItem(){throw new Error('disabled');},setItem(){assert.fail('unsafe write');}};
  const full={getItem:()=>null,setItem(){throw new Error('quota');}};
  for(const storage of [undefined,denied,full]){
    assert.equal(readDailyBest(storage,day),null);
    assert.deepEqual(recordDailyBest(storage,day,clear()),{
      eligible:true,previousMs:null,bestMs:50123,improved:true,saved:false
    });
  }
});

test('pace shows a remaining time budget or precise overtime; no PB means no comparison',()=>{
  assert.deepEqual(dailyPace(51000,48753),{deltaMs:-2247,remainingMs:2247});
  assert.deepEqual(dailyPace(51000,51000),{deltaMs:0,remainingMs:0});
  assert.deepEqual(dailyPace(51000,51053),{deltaMs:53,remainingMs:0});
  assert.equal(dailyPace(null,100),null);
  assert.equal(dailyPace(51000,-1),null);
  assert.equal(dailyPace(51000,NaN),null);
});
