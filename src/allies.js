// Allies are simulated exclusively by the authoritative game step. They are
// not iuiu accounts, SDK clients or extra sockets. Navigation cache is local.
export const BOT_NAMES=['引灯','回声','苍苔'];
export const BOT_PREFIX='fog-ai:';
export const normalizeBotTarget=n=>[2,3,4].includes(n)?n:0;
export const isBotId=id=>typeof id==='string'&&/^fog-ai:[1-3]$/.test(id);
export const humanIdOk=id=>typeof id==='string'&&!id.startsWith(BOT_PREFIX);
export function rankedRoom(botTarget,assisted=false){return normalizeBotTarget(botTarget)===0&&assisted!==true;}
const caches=new WeakMap();
const STEP=26,MIN=46,COLS=65,ROWS=44,COUNT=COLS*ROWS;
const H=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const point=id=>({x:MIN+(id%COLS)*STEP,y:MIN+Math.floor(id/COLS)*STEP});
function clear(s,a,b,collide,r=14){
 const n=Math.ceil(H(a,b)/12);
 for(let j=1;j<=n;j++)if(collide(s,a.x+(b.x-a.x)*j/n,a.y+(b.y-a.y)*j/n,r))return false;
 return true;
}
function gridId(s,p,grid,collide){
 let best=-1,dBest=Infinity;
 const cx=Math.round((p.x-MIN)/STEP),cy=Math.round((p.y-MIN)/STEP);
 for(let y=Math.max(0,cy-2);y<=Math.min(ROWS-1,cy+2);y++)
  for(let x=Math.max(0,cx-2);x<=Math.min(COLS-1,cx+2);x++){
   const j=y*COLS+x;if(!grid[j])continue;
   const q=point(j),d=H(p,q);
   if(d<dBest&&clear(s,p,q,collide,13)){best=j;dBest=d;}
  }
 return best;
}
function route(s,from,to,grid,collide){
 const src=gridId(s,from,grid,collide),end=gridId(s,to,grid,collide);
 if(src<0||end<0)return [];
 if(src===end)return [point(end)];
 const g=new Float64Array(COUNT).fill(Infinity),parents=new Int16Array(COUNT).fill(-1);
 const open=[src],inside=new Uint8Array(COUNT);g[src]=0;inside[src]=1;
 const goal=point(end),eps=1e-7;
 for(let limit=0;open.length&&limit<COUNT;limit++){
  let k=0,score=Infinity;
  for(let j=0;j<open.length;j++){
   const x=open[j],f=g[x]+H(point(x),goal);
   if(f<score){k=j;score=f;}
  }
  const cur=open[k];open[k]=open.at(-1);open.pop();inside[cur]=0;
  if(cur===end){
   const back=[];for(let i=end;i>=0&&back.length<COUNT;i=parents[i]){back.push(point(i));if(i===src)break;}
   return back.reverse();
  }
  const a=point(cur),cx=cur%COLS,cy=Math.floor(cur/COLS);
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   if((!dx&&!dy)||cx+dx<0||cx+dx>=COLS||cy+dy<0||cy+dy>=ROWS)continue;
   const nxt=cur+dy*COLS+dx;if(!grid[nxt])continue;
   if(dx&&dy&&(!grid[cur+dx]||!grid[cur+dy*COLS]))continue;
   const len=STEP*(dx&&dy?Math.SQRT2:1);
   if(g[cur]+len+eps>=g[nxt]||!clear(s,a,point(nxt),collide))continue;
   g[nxt]=g[cur]+len;parents[nxt]=cur;
   if(!inside[nxt]){open.push(nxt);inside[nxt]=1;}
  }
 }
 return [];
}
function nav(s,p,target,collide){
 if(clear(s,p,target,collide,13))return target;
 let ca=caches.get(s);
 if(!ca||ca.gate!==s.gate){
  const free=Uint8Array.from({length:COUNT},(_,n)=>{const q=point(n);return collide(s,q.x,q.y,14)?0:1;});
  ca={gate:s.gate,free,paths:new Map()};caches.set(s,ca);
 }
 let path=ca.paths.get(p.id);
 if(!path||s.time>=path.until||(H(path.target,target)>86&&s.time>=path.scanned+.13)){
  path={until:s.time+.49,scanned:s.time,target:{...target},nodes:route(s,p,target,ca.free,collide)};
  ca.paths.set(p.id,path);
 }
 while(path.nodes.length&&H(path.nodes[0],p)<12)path.nodes.shift();
 for(let i=Math.min(5,path.nodes.length-1);i>=0;i--)if(clear(s,p,path.nodes[i],collide,13))return path.nodes[i];
 return p;
}
export function dropBotRoute(s,id){caches.get(s)?.paths.delete(id);}
const nearest=(p,ps)=>ps.reduce((a,b)=>!a||H(p,b)<H(p,a)?b:a,null);
const axis=(x,y)=>{const l=Math.hypot(x,y);return l>0?{x:x/l,y:y/l}:{x:0,y:0};};
export function allyIntent(s,p,humans,foes,collide){
 const live=humans.filter(q=>q.hp>0),down=humans.filter(q=>q.hp<=0&&H(p,q)<(live.length?480:Infinity));
 const fallen=nearest(p,down);
 const save=fallen&&p.aiReviveCd<=0;
 const anchor=nearest(p,live);
 if(!save&&!anchor)return {};
 const threat=save?null:nearest(p,foes.filter(e=>H(anchor,e)<245&&H(p,e)<215&&(e.kind!=='warden'||anchor.x>940)));
 const aiIndex=Number(p.id.at(-1))-1;
 const gap=threat?52+8*aiIndex:40+10*aiIndex;
 const offset=anchor?anchor.dir+(aiIndex%2===0?2.18:-2.18)+(aiIndex===2?.5:0):0;
 const formation=anchor?{x:anchor.x+Math.cos(offset)*gap,y:anchor.y+Math.sin(offset)*gap}:null;
 const target=save?fallen:threat??(collide(s,formation.x,formation.y,13)?anchor:formation);
 const toward=nav(s,p,target,collide),goalDist=H(p,target),move=axis(toward.x-p.x,toward.y-p.y);
 const aim=threat?axis(threat.x-p.x,threat.y-p.y):move;
 const adjacent=clear(s,p,target,collide,4);
 const slam=foes.some(e=>e.impact?.kind==='slam'&&e.wind>.09&&e.wind<.34&&H(p,e.impact)<e.impact.r+4);
 const shouldMove=goalDist>(save?50:threat?58:17)||!adjacent;
 const speed=!shouldMove?0:Math.min(1,H(p,toward)/12);
 return {mx:move.x*speed,my:move.y*speed,ax:aim.x,ay:aim.y,
   attack:Boolean(threat&&adjacent&&goalDist<80),jump:slam&&p.jumpCd<=0,
   rescue:save&&adjacent&&goalDist<68?fallen:null};
}
