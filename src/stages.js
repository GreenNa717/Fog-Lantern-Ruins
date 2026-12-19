// Four short routes retain their legacy ruins geometry. Expanded chapters own
// their collision layouts, story clues, beacons, bosses and side encounters.
import { EXPANDED_MAPS, EXPANDED_STAGES } from "./maps.js";
function freezeTree(object) {
  for (const value of Object.values(object)) if (value && typeof value === 'object') freezeTree(value);
  return Object.freeze(object);
}

const LEGACY = freezeTree({
  classic: {
    id:'classic', name:'苔阶', subtitle:'点灯破门', difficulty:'入门',
    description:'从营地出发，点亮两盏古灯，在守灯祭坛打倒雾壳守卫。',
    entryHint:'营地下方有随机奇遇。先找两盏雾灯，途中可搜寻藏匣。',
    winText:'雾灯重燃，苔阶完成！', accent:'#dfbd81',
    spawn:{x:201,y:641},
    torches:[{id:'west', x:406, y:564, name:'苔阶灯'},{id:'north',x:652,y:259,name:'石庭灯'}],
    finale:{type:'boss',x:1130,y:363,name:'雾壳守卫',area:'守灯祭坛',hp:340},
  },
  marsh: {
    id:'marsh', name:'湿地', subtitle:'寻匣开灯', difficulty:'进阶',
    description:'从湿地南线出发，先打开回音藏匣，再点亮湿地双灯、从下层雾门迎战。',
    entryHint:'先沿南路找回音藏匣。没有匣中的引火，两盏湿地灯不能点亮。',
    winText:'回潮守卫沉入水下，湿地复归平静！', accent:'#79d2b9',
    spawn:{x:505,y:848},
    torches:[{id:'marsh-west',x:405,y:1048,name:'芦苇渡灯'},{id:'marsh-east',x:713,y:982,name:'潮汐门灯'}],
    finale:{type:'boss',x:1080,y:973,name:'回潮守卫',area:'回音湿地东岸',hp:310,radius:156,
      adds:[[1037,894],[1145,990]]},
    enemies:[
      ['bank-shade','shade',446,999,34],['cache-reed','weaver',567,1091,36],
      ['mist-runner','charger',698,1087,49],['gate-shade','shade',701,906,31],
      ['east-reed','weaver',999,863,39],['drowned-guard','shade',1191,937,39],
      ['silt-guard','charger',1340,1049,56],
    ],
    encounters:[['marsh-supply','supply',430,876,1],['marsh-rift','rift',296,1097,1],['marsh-forge','forge',707,1137,0]],
  },
  relay: {
    id:'relay', name:'石庭', subtitle:'双灯接力', difficulty:'进阶',
    description:'从北侧石庭出发，首灯亮起后 12 秒内点燃另一盏，再进入上层祭坛。',
    entryHint:'清掉路上的远程雾兽再接力。首灯点亮后，另一盏须在 12 秒内点亮。',
    winText:'双灯的火种已接续，逐火守卫落败！', accent:'#b8adf7',
    spawn:{x:656,y:104},
    torches:[{id:'ridge-lamp',x:405,y:129,name:'残碑信灯'},{id:'garden-lamp',x:664,y:312,name:'石庭'}],
    seconds:12,
    finale:{type:'boss',x:1070,y:281,name:'逐火守卫',area:'北侧石庭尽头',hp:370,radius:150,
      adds:[[1037,365],[1135,351]]},
    enemies:[
      ['ridge-reed','weaver',431,207,42],['ridge-shade','shade',348,119,36],
      ['garden-reed','weaver',679,416,48],['garden-horn','charger',700,246,54],
      ['upper-reed','weaver',919,350,42],['upper-elite','weaver',1100,419,58],
      ['arena-shade','shade',969,272,38],['altar-rim','charger',1168,387,59],
    ],
    encounters:[['relay-omen','omen',584,130,1],['relay-forge','forge',347,345,1],['relay-apothecary','apothecary',700,517,0]],
  },
  siege: {
    id:'siege', name:'余火', subtitle:'三波守阵', difficulty:'挑战',
    description:'点灯进入下层回廊，在灰烬阵旁连续击退三波来袭雾兽。不打守卫 Boss。',
    entryHint:'先点两盏阵灯。沿下层雾门到灰烬阵，即会引来三波敌人。',
    winText:'三波雾兽尽数击退，守阵成功！', accent:'#efad9c',
    spawn:{x:593,y:692},
    torches:[{id:'ember-supply',x:544,y:752,name:'备防阵灯'},{id:'ember-pass',x:707,y:951,name:'回廊阵灯'}],
    finale:{type:'waves',x:977,y:967,name:'灰烬阵',area:'下层回廊',hp:0,radius:103},
    enemies:[
      ['siege-west-shade','shade',412,803,30],['siege-west-reed','weaver',653,850,39],
      ['siege-gate-shade','shade',692,1061,38],['siege-gate-horn','charger',581,937,53],
    ],
    encounters:[['siege-supply','supply',479,716,2],['siege-forge','forge',627,875,1],['siege-omen','omen',706,1100,1]],
    waves:[
      [['shade',952,882,31],['shade',1062,928,35],['shade',949,1062,36]],
      [['weaver',1098,930,42],['charger',1050,1024,53],['shade',945,1080,36]],
      [['charger',1068,935,64],['weaver',942,1100,46],['shade',929,893,43],['shade',1136,985,42]],
    ],
  },
});

export const STAGES=Object.freeze({...LEGACY,...EXPANDED_STAGES});
export const STAGE_IDS=Object.freeze(Object.keys(STAGES));
export function stageFor(id) {
  return typeof id==='string'&&Object.hasOwn(STAGES,id)?STAGES[id]:STAGES.classic;
}

export function stageObjective(world) {
  const def=stageFor(world.stageId);
  if(world.phase==='won')return '通关 · '+def.name;
  if(world.phase==='defeat')return '远征失利';
  const layout=EXPANDED_MAPS[def.id];
  if(layout&&!world.gate){
    const lit=world.torches.filter(t=>t.lit).length;
    const read=layout.puzzle.clues.filter(id=>world.storyRead?.includes(id)).length;
    const guardIds=Object.values(def.wardens).flat();
    const remaining=world.enemies.filter(e=>e.hp>0&&guardIds.includes(e.id)).length;
    if(!world.storySolved&&read===0)return '找引路人 · 线索 0/2';
    if(!world.storySolved&&read<layout.puzzle.clues.length)return '线索 '+read+'/'+layout.puzzle.clues.length;
    if(!world.storySolved)return '解谜：'+layout.story.find(o=>o.kind==='puzzle').name;
    return '机关已解 · 守灯精英 '+remaining+' 只 · 信灯 '+lit+'/2';
  }
  if(layout)return world.bossActive?'击败'+def.finale.name:'门已开 · 前往'+def.finale.area;

  if(def.id==='marsh'&&!world.chest2)return '第一步：开启回音藏匣，取得引火';
  if(!world.gate){
    const lit=world.torches.reduce((n,t)=>n+Number(t.lit),0);
    if(def.id==='relay'&&lit===1){
      const left=Math.max(0,Math.ceil((world.stageRelayUntil||0)-world.time));
      return '接力 1/2 · '+left+' 秒内点亮第二盏灯';
    }
    if(def.id==='relay')return '点亮信灯 · 双灯限时 '+lit+'/2';
    return (def.id==='siege'?'点亮两盏阵灯 ':def.id==='marsh'?'点亮湿地双灯 ':'点亮两盏古灯 ')+lit+'/2';
  }
  if(def.finale.type==='waves'){
    const siege=world.stageSiege;
    if(!siege)return '下层雾门已开 · 前往灰烬阵';
    if(siege.nextAt!==null)return '第 '+siege.wave+'/'+def.waves.length+' 波 · 准备迎敌';
    const alive=world.enemies.filter(e=>e.hp>0&&siege.ids.includes(e.id)).length;
    return '守阵 '+siege.wave+'/'+def.waves.length+' 波 · 剩余 '+alive+' 只';
  }
  return world.bossActive?'击败'+def.finale.name:'双雾门已开 · 前往'+def.finale.area;
}
