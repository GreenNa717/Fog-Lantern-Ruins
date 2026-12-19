import { EXPANDED_MAPS } from './maps.js';
import { stageFor, stageObjective } from './stages.js';

// A named next action, not just a set of counters. The rules still live in
// game.js; both the compact HUD and the journal read the same progress view.
export function hudObjective(world, player) {
  const stage=stageFor(world.stageId), map=Object.hasOwn(EXPANDED_MAPS,stage.id)?EXPANDED_MAPS[stage.id]:null;
  if(!map||world.gate||world.phase==='won'||world.phase==='defeat')return stageObjective(world);

  const lamps=world.torches;
  const remainingLamps=lamps.filter(lamp=>!lamp.lit);
  const read=new Set(world.storyRead??[]);
  const lampsText='灯 '+(lamps.length-remainingLamps.length)+'/'+lamps.length;
  const landmark=id=>map.story.find(object=>object.id===id)?.name;
  if(!world.storySolved){
    const clues=map.puzzle.clues.filter(id=>!read.has(id));
    const guide=map.story.find(object=>object.kind==='npc');
    if(clues.length){
      const count='线索 '+(map.puzzle.clues.length-clues.length)+'/'+map.puzzle.clues.length;
      const next=clues.length===map.puzzle.clues.length&&guide&&!read.has(guide.id)?'问'+guide.name:'找'+landmark(clues[0]);
      return lampsText+' · '+count+'\n'+next;
    }
    return lampsText+'\n解谜：'+map.story.find(object=>object.kind==='puzzle').name;
  }

  // While between landmarks, list the nearest remaining lamp. Use the authored
  // name even when the map route wraps around an obstacle.
  const lamp=player
    ? remainingLamps.reduce((best,other)=>Math.hypot(other.x-player.x,other.y-player.y)<Math.hypot(best.x-player.x,best.y-player.y)?other:best,remainingLamps[0])
    : remainingLamps[0];
  if(!lamp)return lampsText+' · 机关已解';
  const guards=stage.wardens?.[lamp.id]??[];
  const count=world.enemies.filter(enemy=>enemy.hp>0&&guards.includes(enemy.id)).length;
  return lampsText+'\n'+(count?'清除'+lamp.name+'守卫 ×'+count:'点亮'+lamp.name);
}
