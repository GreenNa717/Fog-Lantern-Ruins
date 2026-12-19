// The catalog is data, not a player-supplied build. Only an allowlisted role ID
// can select these stats, and the networked game always uses the classic role.
export const DEFAULT_ROLE='keeper';
const role=(data)=>Object.freeze({...data,stats:Object.freeze(data.stats)});
export const ROLE_LIST=Object.freeze([
 role({id:'keeper',name:'守灯人',tag:'均衡近战',icon:'灯',color:'#f3ca8a',skillShort:'震击',description:'基础体力 100，攻守均衡。适合第一趟远征。',
   skillName:'雾灯震击',skillDescription:'范围震击，打断普通怪蓄力并清除附近飞弹。',cooldown:4.35,stats:{}}),
 role({id:'guardian',name:'铁壁卫士',tag:'近战防护',icon:'盾',color:'#e9ae6b',skillShort:'守御',description:'基础体力 128，更耐打，但跑得较慢。',
   skillName:'守御结界',skillDescription:'你和附近队友在 2.4 秒内少受 55% 伤害，并清除近处飞弹。',cooldown:7.25,
   stats:{hp:28,damage:-3,speed:-18,reduction:.06}}),
 role({id:'ranger',name:'巡雾游侠',tag:'高速远攻',icon:'弓',color:'#93dcc6',skillShort:'穿雾箭',description:'基础体力 88，奔跑最快，可用远射穿过一排敌人。',
   skillName:'穿雾箭',skillDescription:'沿当前朝向直线射击，最多穿过 3 个目标，墙壁会挡住箭。',cooldown:5.8,
   stats:{hp:-12,damage:-2,speed:31,dash:.18}}),
 role({id:'mender',name:'燃灯医师',tag:'续航支援',icon:'焰',color:'#c4b9f9',skillShort:'疗愈',description:'基础体力 104，擅长在拉锯战中恢复体力；普通攻击较弱。',
   skillName:'灯焰疗愈',skillDescription:'为自己恢复 30 点体力、附近存活队友恢复 34 点，同时灼伤近处敌人。',cooldown:9.2,
   stats:{hp:4,damage:-5,speed:3}}),
 role({id:'frost',name:'霜纹术士',tag:'远程减速',icon:'霜',color:'#98cfff',skillShort:'冰纹',description:'基础体力 92，适合先封路再接近。',
   skillName:'霜纹封路',skillDescription:'面朝一处施放冰纹，远处范围内的敌人受伤、移动减慢；可减慢 Boss，但不能阻断它的攻击。',cooldown:7.1,
   stats:{hp:-8,damage:-3,skill:.2}}),
 role({id:'trapper',name:'陷阵工匠',tag:'布雷控场',icon:'雷',color:'#f3a56b',skillShort:'布雷',description:'基础体力 110。先布置地雷，再把敌人引回来。',
   skillName:'雾雷地雷',skillDescription:'脚下埋雷，0.42 秒后待发，8 秒内有敌人靠近就爆炸。每人同时只能放一枚。',cooldown:5.6,
   stats:{hp:10,damage:-4,reduction:.035}}),
 role({id:'lancer',name:'破阵枪骑',tag:'突进斩杀',icon:'枪',color:'#f0cf80',skillShort:'突贯',description:'基础体力 115。专门追击脱离战线的残血敌人。',
   skillName:'裂阵突贯',skillDescription:'朝当前方向冲刺，碰到首个敌人或墙便停下。目标低于 40% 体力时伤害提高。',cooldown:7.5,
   stats:{hp:15,reach:5,speed:-8}}),
 role({id:'tide',name:'潮环行者',tag:'聚怪连击',icon:'潮',color:'#b8a4ef',skillShort:'牵引',description:'基础体力 96。先把散开的敌人拢在一起，再用横扫。',
   skillName:'潮环牵引',skillDescription:'在前方展开潮环，短距离拉拢范围内普通敌人并造成伤害；Boss 不被拉动。',cooldown:8,
   stats:{hp:-4,reach:7,speed:4}}),
]);
const byId=new Map(ROLE_LIST.map(r=>[r.id,r]));
export function getRole(id){return byId.get(id)??byId.get(DEFAULT_ROLE);}
export function roleStat(player,key){
 const v=getRole(player?.roleId).stats[key];
 return Number.isFinite(v)?v:0;
}
export function skillCooldown(player,extra=0){
 return Math.max(1,getRole(player?.roleId).cooldown-(Number.isFinite(extra)?extra:0));
}
