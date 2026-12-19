export const ENCOUNTER_TYPES=Object.freeze({
 supply:{name:'无主补给',color:'#e9ca87',offers:['取雾银','打开药罐'],description:'石堆后只剩一件你能带走的补给。'},
 apothecary:{name:'雾地药师',color:'#8ae1c7',offers:['换急救药','喝一口清汤'],description:'药师不收赊账，但愿把剩下的清汤给你。'},
 altar:{name:'裂纹祭台',color:'#caa6f0',offers:['献血换雾银','不碰祭台'],description:'残灯以体力换取战利品，不会强制扣血。'},
 omen:{name:'风暴残像',color:'#a7bcff',offers:['借一缕赤焰','披一层雾纱'],description:'只可选择一种祝福；在当前远征内短时生效。'},
 courier:{name:'晦火接力',color:'#ffca7e',offers:['接过信灯','领口粮离开'],description:'把信灯送到亮起的第二个路标。超时会熄灭，不扣已有战利品。'},
 duel:{name:'石面试剑',color:'#f5b59e',offers:['挑战石甲影','拿走碎铭牌'],description:'自愿接战。石甲影更硬、反击更快，胜出才领奖励。'},
 rift:{name:'回潮裂隙',color:'#bb92ee',offers:['留在阵内净化','压下机关'],description:'留在大圈听铃，躲开三次地面冲击。离圈便放弃，不扣战利品。'},
 forge:{name:'游锻石',color:'#a9d6e4',offers:['磨成疾锋','磨成远锋'],description:'一局内只能磨出一种锋口；短时生效，可与祝福叠加。'},
 rescue:{name:'驿卒求援',color:'#efa284',offers:['帮他解围','为他指出小路'],description:'他在躲雾兽。清除来袭雾兽才可领取完整报酬。'}
});
const SITES=Object.freeze([
 {id:'camp-trail',x:220,y:885}, {id:'moss-path',x:447,y:678},
 {id:'north-ridge',x:669,y:149}, {id:'south-hollow',x:665,y:1072},
 {id:'west-nest',x:152,y:458}, {id:'high-stones',x:382,y:147},
 {id:'west-flats',x:190,y:1069}, {id:'briar-fork',x:705,y:746}
]);
function roller(seed){
 let state=Number(seed)>>>0;
 return ()=>{state=(state+0x6d2b79f5)>>>0;let z=Math.imul(state^(state>>>15),state|1);z^=z+Math.imul(z^(z>>>7),z|61);return ((z^(z>>>14))>>>0)/4294967296;};
}
function shuffled(a,next){
 const copy=[...a];
 for(let i=copy.length-1;i>0;i--){const j=Math.floor(next()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}
 return copy;
}
export function createEncounters(seed){
 const next=roller(seed), kinds=shuffled(Object.keys(ENCOUNTER_TYPES),next);
 const sites=[SITES[0],...shuffled(SITES.slice(1),next).slice(0,4)];
 // The first encounter is non-combat so new players learn choices before a fight.
 if(!['supply','apothecary','omen','forge'].includes(kinds[0])){
  const j=kinds.findIndex(k=>['supply','apothecary','omen','forge'].includes(k));
  [kinds[0],kinds[j]]=[kinds[j],kinds[0]];
 }
 return sites.map((s,i)=>({...s,kind:kinds[i],tier:Math.floor(next()*3),status:'ready',enemies:[]}));
}
export function describeEncounter(e,p){
 if(!e||e.status!=='ready')return null;
 const def=ENCOUNTER_TYPES[e.kind],tier=e.tier;
 let primary,other,blocked='';
 switch(e.kind){
  case 'supply': primary='获得 '+(6+tier*2)+' 雾银';other='恢复 '+(22+tier*4)+' 体力';break;
  case 'apothecary':
   primary='−4 雾银，恢复 '+(33+tier*4)+' 体力';other='免费恢复 8 体力';
   if(p.coins<4)blocked='需要 4 雾银';else if(p.hp>=p.maxHp)blocked='体力已满';
   if(p.hp>=p.maxHp)other='免费恢复 8 体力 · 可稍后再来';
   break;
  case 'altar':
   primary='−'+(12+tier*2)+' 体力，获得 '+(9+tier*2)+' 雾银';other='不扣体力、不取奖励';
   if(p.hp<=12+tier*2)blocked='体力不足';break;
  case 'omen': primary=(27+tier*4)+' 秒内剑技伤害 +7';other=(27+tier*4)+' 秒内受到的伤害降低 15%';break;
  case 'courier': primary='限时 '+(16+tier*2)+' 秒，送达获得 '+(11+tier*2)+' 雾银';other='直接获得 2 雾银';break;
  case 'duel': primary='击败精英，获得 '+(16+tier*2)+' 雾银';other='不战斗，获得 3 雾银';break;
  case 'rift': primary='净化三次冲击，获得 '+(12+tier*2)+' 雾银';other='关闭裂隙，获得 2 雾银';break;
  case 'forge': primary=(40+tier*5)+' 秒内武技冷却缩短 0.14 秒';other=(40+tier*5)+' 秒内武技范围增加 18';break;
  case 'rescue': primary='击退 '+(tier===2?2:1)+' 只雾兽后，获得 '+(10+tier*2)+' 雾银';other='不战斗，获得 2 雾银';break;
 }
 return {...def,...(e.name?{name:e.name}:{}),...(e.description?{description:e.description}:{}),primary,other,blocked};
}
