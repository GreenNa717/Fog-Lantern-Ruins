// Rectangular collision primitives and landmarks are authored per expedition.
// Each region is traversed at the ordinary game speed; the new routes don't
// suspend player movement or artificially lengthen a fight.
import {NEW_MAP_LAYOUTS,NEW_MAP_STAGES} from './regions-v11.js';
const rect=(x,y,ex,ey)=>({x,y,w:ex-x,h:ey-y});
const gate=(id,x,y,ex,ey)=>({id,...rect(x,y,ex,ey)});
const point=(id,x,y,name)=>({id,x,y,name});
const story=(id,kind,x,y,name,text,choices)=>({id,kind,x,y,name,text,...(choices?{choices}:{})});
const action=(id,label,hint='')=>({id,label,hint});
const gift=(g1,g2)=>[
 action('rest',g1,'恢复 38 点体力；本局只能领一次'),
 action('gear',g2,'领取一件装备；本局只能领一次'),
];
const flags=(...entries)=>entries.map(e=>action(e,e));
const authored=(id,kind,x,y,tier,name,description,goal=null)=>[id,kind,x,y,tier,{name,description,...(goal?{goal}:{})}];
function freeze(o){if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}

export const EXPANDED_MAPS=freeze({
 frost:{
  id:'frost',w:3360,h:2260,
  palette:{floorA:'#263c58',floorB:'#44637c',floorC:'#182d45',wall:'#718ea9',accent:'#a2d8ff',fog:'#152940'},
  camp:{x:265,y:2050},
  chests:[point('silver',1725,702,'冰廊军械箱'),point('echo',2375,1510,'祈霜藏匣')],
  walls:[
   rect(2620,0,2720,900),rect(2620,1080,2720,2260),
   rect(0,1420,620,1486),rect(880,1420,1430,1486),
   rect(1540,0,1620,570),rect(1540,810,1620,1555),
   rect(1670,1210,2150,1277),rect(2180,1277,2250,1660),
   rect(320,175,385,495),rect(385,175,665,233),rect(500,780,547,1160),
   rect(1130,252,1370,306),rect(1000,935,1260,988),
   rect(1910,245,2350,305),rect(2300,305,2360,517),rect(2790,1450,2935,1515),
   rect(1760,2010,2085,2070),rect(2850,280,3095,340),rect(3145,1030,3203,1270),
  ],
  gates:[gate('frost-sacristy',2620,900,2720,1080)],
  zones:[
   point('camp',265,1940,'雪线避风所'),point('arcade',785,1340,'覆雪回廊'),
   point('archive',850,560,'灰塔碑林'),point('choir',1995,870,'旧唱诗庭'),
   point('courtyard',1960,1830,'蓝冰墓园'),point('threshold',2460,990,'三钟前廊'),
   point('arena',3020,930,'冻钟内殿'),point('cloister',3070,1630,'封霜甬道'),
  ],
  paths:[
   [[265,1990],[720,1660],[720,1260],[800,650],[1060,550]],
   [[760,1620],[1470,1660],[1800,1860],[2125,1830],[2330,1770],[2410,1120],[2540,990],[2855,990]],
  ],
  story:[
   story('frost-monk','npc',410,1960,'守碑人伊温','「内殿闸上了三重钟锁。到北边碑林、南边墓园抄两块石文，每处的望钟者也在守着信灯。灯和钟都对，门才会开。」'),
   story('frost-quartermaster','npc',880,1120,'修院司库莉恩','「避风所已经没有第二批物资。喝口青苔汤，还是带走暖身的灯袍？」',gift('喝青苔汤','拿石纹灯袍')),
   story('frost-sunclue','clue',850,560,'北塔石碑','碑文：『月钟是开祷之声。雾钟不可先于日钟。』'),
   story('frost-endclue','clue',1790,1890,'墓园刻石','霜痕下注：『在最后一响，雾会洗净前两响的余音。』'),
   story('frost-console','puzzle',2420,1000,'冻钟钟架','依石文让月、日、雾三钟各响一次。敲错只会重置这次顺序。'),
  ],
  puzzle:{
   clues:['frost-sunclue','frost-endclue'],
   steps:[
    {prompt:'第一响 · 开祷',options:flags('月钟','日钟','雾钟'),answer:'月钟'},
    {prompt:'第二响 · 接续余音',options:flags('月钟','日钟','雾钟'),answer:'日钟'},
    {prompt:'第三响 · 封印',options:flags('月钟','日钟','雾钟'),answer:'雾钟'},
   ],
   solved:'三钟共鸣，内殿钟锁解开。',missing:'先记录北塔石碑与墓园刻石，可以在日志里反复核对。',
  },
  giftGear:'weave',
 },
 docks:{
  id:'docks',w:3480,h:2180,
  palette:{floorA:'#1e3941',floorB:'#3d5c59',floorC:'#253743',wall:'#6d9589',accent:'#9ee6cf',fog:'#142c33'},
  camp:{x:3190,y:1925},
  chests:[point('silver',2510,1190,'沉船工具箱'),point('echo',920,880,'潮痕货箱')],
  walls:[
   rect(0,620,1810,710),rect(2020,620,3480,710),
   rect(2280,710,2370,1190),rect(2280,1510,2370,2180),
   rect(0,1190,940,1270),rect(1160,1190,1530,1270),rect(1530,790,1610,1270),
   rect(350,1455,615,1520),rect(1020,1660,1080,2045),
   rect(1255,1710,1540,1765),rect(1650,1730,2040,1795),
   rect(2790,1270,2880,1520),rect(3055,1610,3300,1675),
   rect(2550,905,2780,968),rect(2915,1220,3210,1275),
   rect(2360,175,2420,495),rect(1160,317,1500,384),rect(2040,180,2260,241),
   rect(310,735,367,1090),rect(1000,800,1250,855),
  ],
  gates:[gate('tide-lift',1810,620,2020,710)],
  zones:[
   point('camp',3180,1900,'干坞船棚'),point('warehouses',3050,1100,'东货仓'),
   point('pier',2450,1350,'缆桥'),point('mudflat',700,1770,'西侧泥滩'),
   point('timber',1290,1490,'木排岔路'),point('gauge',1870,835,'水闸控制台'),
   point('arena',1950,315,'沉潮观景台'),point('outer',2820,390,'北侧泊地'),
  ],
  paths:[
   [[3190,1925],[3100,1780],[2960,1560],[3010,1440],[3260,1400],[3230,1040],[3045,920]],
   [[2910,1595],[2710,1575],[2630,1410],[2400,1340],[2140,1380],[1750,1480],[1450,1540],[1130,1500],[920,1560],[880,1930]],
   [[1880,1620],[1850,1300],[1890,1030],[1920,740],[1920,555],[1960,390]],
  ],
  story:[
   story('docks-guide','npc',3075,1880,'引水员阿栈','「搁浅是泵停的结果，不是涨潮的原因。东西码头分别留有规程；顺手驱散货仓与泥滩守卫，把信标点亮。」'),
   story('docks-diver','npc',2030,1450,'打捞员濯芦','「缆桥水深，我上不去。你要醒神盐饮，还是这块能衬剑柄的回声护符？」',gift('喝醒神盐饮','拿回声护符')),
   story('docks-west-chart','clue',760,1620,'西栈桥刻板','检修抄录：『北港放水时，先关闭外潮口。北浮标读蓝，南浮标不可引用。』'),
   story('docks-east-chart','clue',3000,945,'失水船航图','船工添注：『外潮关好后，以蓝标校零再启内泵。黄标是涨潮线，不是零点。』'),
   story('docks-console','puzzle',1915,825,'沉潮闸台','按检修规程设置水门。错误动作会回到起始状态，但不会扣血或物资。'),
  ],
  puzzle:{
   clues:['docks-west-chart','docks-east-chart'],
   steps:[
    {prompt:'先操作哪个潮口？',options:flags('关闭外潮口','打开外潮口','先开内泵'),answer:'关闭外潮口'},
    {prompt:'以什么颜色校正水位？',options:flags('黄标','红标','蓝标'),answer:'蓝标'},
    {prompt:'校零以后怎么做？',options:flags('开启内泵','再次打开外潮口','拆卸浮标'),answer:'开启内泵'},
   ],
   solved:'潮位下降，北侧缆闸的水压锁已解除。',missing:'东西两处码头的船板写着操作顺序，找到后再动闸。',
  },
  giftGear:'echo',
 },
 mines:{
  id:'mines',w:3600,h:2420,
  palette:{floorA:'#473635',floorB:'#6b4c49',floorC:'#262436',wall:'#8e756d',accent:'#edb67c',fog:'#342536'},
  camp:{x:270,y:465},
  chests:[point('silver',730,1155,'下井备件箱'),point('echo',1590,1350,'晶砂藏盒')],
  walls:[
   rect(910,0,1000,1740),rect(1850,720,1940,2420),
   rect(2890,0,2990,1585),rect(2890,1775,2990,2420),
   rect(0,960,345,1015),rect(530,960,900,1015),rect(355,1310,645,1370),
   rect(210,1945,486,2005),rect(720,2150,795,2325),
   rect(1220,1740,1635,1805),rect(1290,745,1355,1275),
   rect(1510,1275,1800,1330),rect(1175,325,1460,384),
   rect(2110,250,2185,580),rect(2165,865,2530,930),
   rect(2350,1175,2410,1595),rect(2550,1850,2860,1920),
   rect(3190,1905,3445,1970),rect(3260,1180,3335,1455),
  ],
  gates:[gate('mines-vault',2890,1585,2990,1775)],
  zones:[
   point('camp',270,410,'井口木架'),point('lower',575,1740,'赤晶采面'),
   point('bend',1060,1880,'之字矿轨'),point('compass',1470,834,'地下测绘站'),
   point('lantern',1575,540,'冷晶上井'),point('plateau',2530,695,'落星斜坡'),
   point('vault',2740,1620,'星砂瞭望台'),point('arena',3290,1690,'星髓深库'),
  ],
  paths:[
   [[270,465],[440,760],[445,1160],[670,1240],[690,1440],[690,1945],[1090,1960],[1780,1890],[1730,1450],[1425,1420],[1410,1130],[1430,610]],
   [[1450,590],[1760,565],[2020,600],[2550,655],[2660,1110],[2750,1550],[2910,1690],[3270,1690]],
  ],
  story:[
   story('mine-guide','npc',365,410,'矿灯领班小岑','「沿西边下井，从南头绕矿轨上来。星砂深库锁了星盘，采面的工牌和测绘站的圆规图各写了一半。两处晶槽还被哨兽占着。」'),
   story('mine-smith','npc',1720,1595,'独臂拾晶人迟舟','「总得有人修好这条矿道。我留得一口暖酒与一把雾银短刃，只带一样。」',gift('留下喝暖酒','取雾银短刃')),
   story('mine-tag','clue',525,1700,'采面护身工牌','章印诀：『指针与太阳落下的方向相反；坠谷之星不刻暖色。』'),
   story('mine-compass','clue',1465,841,'测绘站圆规图','手稿详解：『日出在东，落日在西。结冰蓝纹是唯一冷色印。归位必须用短杆，不准拨长杆。』'),
   story('mine-console','puzzle',2660,1545,'星砂校准盘','照测绘站图样恢复方向、颜色与拨杆。偏转会还原原位，线索仍在日志。'),
  ],
  puzzle:{
   clues:['mine-tag','mine-compass'],
   steps:[
    {prompt:'指针应转向哪边？',options:flags('东','南','西','北'),answer:'东'},
    {prompt:'坠谷之星该用什么印？',options:flags('红火印','冷蓝印','金砂印'),answer:'冷蓝印'},
    {prompt:'最后把哪根拨杆归位？',options:flags('长拨杆','短拨杆'),answer:'短拨杆'},
   ],
   solved:'星盘归位，深库机械的最后一道锁已落下。',missing:'采面工牌和测绘图一并留档，才看得清指针基准。',
  },
  giftGear:'silver',
 },
 ...NEW_MAP_LAYOUTS,
});

const lamp=(id,x,y,name)=>point(id,x,y,name);
const elite=(id,kind,x,y,hp)=>[id,kind,x,y,hp,{elite:true,cd:.42}];
export const EXPANDED_STAGES=freeze({
 frost:{
  id:'frost',name:'冻钟院',subtitle:'读碑鸣钟',difficulty:'大型',
  description:'扫清两处望钟者，读碑、点灯，按刻石次序鸣三钟。',
  entryHint:'找守碑人伊温。他会告诉你两处碑文、望钟者与冻钟之间的关系。',
  winText:'冰封钟卫坠落，修院的晚钟重新响起。',
  accent:'#a2d8ff',spawn:{x:265,y:1940},
  torches:[lamp('frost-north',1110,545,'碑林信灯'),lamp('frost-south',2120,1830,'墓园信灯')],
  wardens:{'frost-north':['frost-shade-guard','frost-reed-guard'],'frost-south':['frost-horn-guard','frost-crypt-guard']},
  finale:{type:'boss',x:2990,y:975,name:'冰封钟卫',area:'冻钟内殿',hp:510,radius:185,adds:[[2940,840],[3095,1050],[3120,850]]},
  enemies:[
   ['frost-trail','shade',570,1775,42],['frost-lower','weaver',925,1585,48],
   ['frost-cloister-1','shade',710,950,41],['frost-cloister-2','charger',950,740,68],
   elite('frost-shade-guard','shade',1035,610,74),elite('frost-reed-guard','weaver',1215,542,66),
   ['frost-aisle','weaver',1775,655,48],['frost-singer','shade',1940,1030,44],
   ['frost-ice-1','weaver',1830,1710,51],['frost-ice-2','shade',2365,1855,53],
   elite('frost-horn-guard','charger',2060,1715,93),elite('frost-crypt-guard','shade',2250,1900,75),
   ['frost-chamber','shade',2830,1180,51],['frost-altar','weaver',3098,1215,61],
  ],
  encounters:[
   authored('frost-lost','rescue',675,1650,2,'雪地失踪的见习生','脚印在覆雪回廊中断。愿意冒险救人可获得报酬，也能指给她逃往避风所的路。'),
   authored('frost-crack','rift',1130,1140,1,'冰响祷室','冰面正从足下裂开。留在祷室，跳过接连三次震荡，或者合上地板机关。'),
   authored('frost-supply','supply',380,1785,0,'避风所的旧行囊','司库留在羊皮上的墨迹还湿着。挑走药罐或作为路费的雾银。'),
   authored('frost-hone','forge',2210,715,1,'月光磨盘','用修院里废弃的钟摆磨快或磨宽刃口，只能选一种。'),
  ],
 },
 docks:{
  id:'docks',name:'沉潮港',subtitle:'找航图·压闸',difficulty:'大型',
  description:'探索东西货区，救援或送信，依航图操作水闸。',
  entryHint:'先找引水员阿栈。闸台需要东西码头记录，越过木排前先准备恢复物资。',
  winText:'潮闸守卫伏诛，北港航标开始重新闪烁。',
  accent:'#9ee6cf',spawn:{x:3190,y:1810},
  torches:[lamp('docks-east',3160,1025,'货仓航灯'),lamp('docks-west',885,1905,'泥滩航灯')],
  wardens:{'docks-east':['dock-east-guard','dock-signal-guard'],'docks-west':['dock-mud-guard','dock-reef-guard']},
  finale:{type:'boss',x:1930,y:340,name:'潮闸守卫',area:'北港观景台',hp:560,radius:195,adds:[[1765,400],[1985,450],[2125,360]]},
  enemies:[
   ['dock-sidetrail','shade',2900,1760,47],['dock-shoal','weaver',2980,1535,54],
   ['dock-warehouse-1','shade',2775,1060,54],elite('dock-east-guard','charger',3080,1135,95),elite('dock-signal-guard','weaver',3260,950,84),
   ['dock-bridge','charger',2150,1415,70],['dock-timber','shade',1425,1585,57],
   ['dock-mud-1','weaver',795,1425,54],elite('dock-mud-guard','charger',810,1860,100),elite('dock-reef-guard','shade',924,1970,89),
   ['dock-gate-1','weaver',1985,910,60],['dock-gate-2','shade',1685,1130,52],
   ['dock-ramp','charger',1870,538,75],['dock-north','weaver',2180,400,63],
  ],
  encounters:[
   authored('dock-courier','courier',2480,1340,2,'最后一封泊船信','把干燥的船信送给木排路标。要穿过缆桥与雾兽把守的弯路。',{x:1345,y:1500}),
   authored('dock-crane','duel',1190,1535,2,'吊臂船甲的决斗','一只穿上坏吊钩的港甲影在木排上叫阵，想夺下它的码头牌，还是从旁边走？'),
   authored('dock-sailor','rescue',2740,1780,1,'被潮水围困的水手','趁仓道还没淹，把水手从雾兽身边救出来。怕惊动兽群，也能让他贴着干坞出去。'),
   authored('dock-salvage','supply',1060,910,2,'暗桩旁的漂箱','泡胀的箱子还剩一袋雾银与止血药，搬不走两样。'),
  ],
 },
 mines:{
  id:'mines',name:'星砂矿',subtitle:'复原星盘',difficulty:'大型',
  description:'穿过回形矿道、回收工牌与圆规图，校准星盘深入库心。',
  entryHint:'矿道沿南头、再绕北头。采面和测绘站各留下一半线索，可在日志查看。',
  winText:'星髓守卫的光沉静下来，矿道重获呼吸。',
  accent:'#edb67c',spawn:{x:240,y:410},
  torches:[lamp('mine-red',740,2005,'赤晶槽灯'),lamp('mine-cold',1580,528,'冷晶槽灯')],
  wardens:{'mine-red':['mine-red-guard','mine-red-spotter'],'mine-cold':['mine-cold-guard','mine-cold-spotter']},
  finale:{type:'boss',x:3270,y:1660,name:'星髓守卫',area:'星髓深库',hp:620,radius:193,adds:[[3160,1540],[3410,1580],[3355,1780]]},
  enemies:[
   ['mine-gallery','shade',650,780,50],['mine-surveyor','weaver',440,1100,57],
   ['mine-red-entry','charger',635,1575,83],elite('mine-red-guard','charger',700,1910,110),
   elite('mine-red-spotter','weaver',812,2060,85),['mine-track','shade',1005,1860,54],
   ['mine-turn','charger',1740,1850,86],['mine-wall','weaver',1710,1470,64],
   ['mine-compass','shade',1450,965,61],elite('mine-cold-guard','charger',1510,638,110),elite('mine-cold-spotter','weaver',1640,488,88),
   ['mine-east-1','shade',2120,665,55],['mine-east-2','weaver',2595,1015,72],
   ['mine-terminal','charger',2725,1455,94],['mine-late','weaver',3200,1765,78],
  ],
  encounters:[
   authored('mine-stamper','rift',625,1570,2,'矿震取样','三次小震后会析出可带走的星砂。留在观测圈、跳过震点，或关掉测震器。'),
   authored('mine-derailed','rescue',1175,1930,2,'脱轨的晶砂车','跟车人的脚卡在枕木下。雾兽已闻声，护住他才能拿到押车赏银。'),
   authored('mine-ghost','duel',2590,635,2,'旧事故的护井影','废井守卫识得挑战者的灯焰。打一场取它的标章，或者让路取一截铭牌。'),
   authored('mine-forge','forge',1240,1390,2,'暖晶磨刀台','事故前留下的磨刀台还能走一圈。选快刃，或把招式打得更远。'),
  ],
 },
 ...NEW_MAP_STAGES,
});
