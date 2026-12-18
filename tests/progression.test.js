import test from 'node:test';
import assert from 'node:assert/strict';
import {BUILDS,LEVELS,normalizeProgress,progressionStage,buildEffects,purchaseBuild,selectBuild,grantRun} from '../src/progression.js';

test('starting path is always available, and corrupted values are sanitized',()=>{
  const p=normalizeProgress(JSON.parse('{"xp":-20,"coins":-1,"owned":["__proto__","guard","guard",12],"equipped":"constructor","wins":-3}'));
  assert.deepEqual(p,{version:1,xp:0,coins:0,expeditions:0,wins:0,owned:['scout','guard'],equipped:'scout',receipts:[]});
  assert.deepEqual(buildEffects(),{});
});
test('vertical milestones and cumulative perks match exact XP thresholds',()=>{
  assert.equal(progressionStage({xp:64}).level,1);
  assert.equal(progressionStage({xp:64}).needed,1);
  assert.equal(progressionStage({xp:65}).level,2);
  assert.deepEqual(buildEffects({xp:255}),{hp:10,damage:2});
  assert.equal(progressionStage({xp:LEVELS.at(-1).xp}).next,null);
});
test('coin shop atomically gives entitlement, never charges twice or permits debt',()=>{
  let p=normalizeProgress({coins:26});
  assert.equal(purchaseBuild({...p,coins:25},'wind').reason,'funds');
  assert.equal(purchaseBuild(p,'toString').reason,'unavailable');
  const bought=purchaseBuild(p,'wind');
  assert.ok(bought.ok);
  assert.equal(p.coins,26);
  assert.equal(bought.profile.coins,0);
  assert.equal(bought.profile.equipped,'scout');
  assert.deepEqual(bought.profile.owned,['scout','wind']);
  assert.equal(purchaseBuild(bought.profile,'wind').reason,'owned');
  assert.equal(selectBuild(bought.profile,'guard').reason,'locked');
  assert.deepEqual(buildEffects(selectBuild(bought.profile,'wind').profile),BUILDS.wind.effect);
});
test('three lateral choices have opposing trade-offs layered on vertical perks',()=>{
  const p=normalizeProgress({xp:160,owned:['wind','guard','flare']});
  const wind=buildEffects(selectBuild(p,'wind').profile);
  const guard=buildEffects(selectBuild(p,'guard').profile);
  const flare=buildEffects(selectBuild(p,'flare').profile);
  assert.ok(wind.speed>0&&wind.hp<6);
  assert.ok(guard.speed<0&&guard.reduction>0&&guard.hp>6);
  assert.ok(flare.damage<2&&flare.burst>0&&flare.skill>0);
});
test('trained run rewards feed both routes; duplicate results and empty losses do not pay',()=>{
  const first=grantRun({}, {won:true,elapsedMs:80000,kills:5,coins:12,runId:'solo-1'});
  assert.ok(first.ok&&first.xp>=LEVELS[1].xp&&first.coins>=BUILDS.wind.cost);
  assert.equal(first.profile.wins,1);
  assert.equal(grantRun(first.profile,{won:true,runId:'solo-1'}).reason,'duplicate');
  assert.equal(grantRun(first.profile,{elapsedMs:80000,runId:'solo-2'}).reason,'practice');
  const loss=grantRun(first.profile,{kills:2,coins:8,runId:'solo-3'});
  assert.ok(loss.ok&&loss.xp>0&&loss.coins>0);
  assert.equal(loss.profile.wins,1);
});
