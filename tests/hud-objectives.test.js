import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newWorld,mapFor} from '../src/game.js';
import {stageObjective,stageFor} from '../src/stages.js';
import {EXPANDED_MAPS} from '../src/maps.js';
import {hudObjective} from '../src/hud-objectives.js';

for(const id of Object.keys(EXPANDED_MAPS)){
  test(id+' leads with both lamp and clue progress and names a reachable landmark',()=>{
    const w=newWorld('offline',9,0,id), map=mapFor(w);
    const guide=map.story.find(o=>o.kind==='npc'), [first,last]=map.puzzle.clues;
    const lastName=map.story.find(o=>o.id===last).name;
    const puzzle=map.story.find(o=>o.kind==='puzzle');
    assert.equal(hudObjective(w),'灯 0/2 · 线索 0/2\n问'+guide.name);
    w.torches[0].lit=true;
    w.storyRead.push(guide.id,first);
    assert.equal(hudObjective(w),'灯 1/2 · 线索 1/2\n找'+lastName);
    w.storyRead.push(last);
    assert.equal(hudObjective(w),'灯 1/2\n解谜：'+puzzle.name);
    w.storySolved=true;
    assert.match(hudObjective(w),new RegExp('清除'+w.torches[1].name+'守卫 ×[1-9][0-9]*'));
    for(const enemy of w.enemies)if(stageFor(id).wardens[w.torches[1].id].includes(enemy.id))enemy.hp=0;
    assert.equal(hudObjective(w),'灯 1/2\n点亮'+w.torches[1].name);
    w.torches[1].lit=true;
    w.gate=true;
    assert.equal(hudObjective(w),'门已开 · 前往'+stageFor(id).finale.area);
    w.bossActive=true;
    assert.equal(hudObjective(w),'击败'+stageFor(id).finale.name);
  });
}

test('classic, time-locked lantern relay, siege and online constraints retain their existing status',()=>{
  for(const id of ['classic','marsh','relay','siege']){
    const w=newWorld('offline',9,0,id);
    if(id==='relay'){w.torches[0].lit=true;w.stageRelayUntil=8;}
    assert.equal(hudObjective(w),stageObjective(w));
  }
  const online=newWorld('online',9,0,'frost');
  assert.equal(online.stageId,'classic');
  assert.equal(hudObjective(online),stageObjective(online));
});
