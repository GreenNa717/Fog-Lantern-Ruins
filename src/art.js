import {MAP,WALLS,GATES,CAMP,CHESTS,SPAWN,ZONES,ITEMS,TECHNIQUES,clamp,strikePoseBeat,mapFor} from './game.js';
import {stageFor} from './stages.js';
import {ENCOUNTER_TYPES} from './encounters.js';
const TAU=Math.PI*2;
const ellipse=(c,x,y,rx,ry,f,s)=>{c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);if(f){c.fillStyle=f;c.fill()}if(s){c.strokeStyle=s;c.stroke()}};
const line=(c,p,s,w=1)=>{c.save();c.beginPath();c.moveTo(...p[0]);for(let i=1;i<p.length;i++)c.lineTo(...p[i]);c.strokeStyle=s;c.lineWidth=w;c.lineJoin='round';c.lineCap='round';c.stroke();c.restore()};
const poly=(c,p,f,s)=>{c.beginPath();c.moveTo(...p[0]);for(let i=1;i<p.length;i++)c.lineTo(...p[i]);c.closePath();if(f){c.fillStyle=f;c.fill()}if(s){c.strokeStyle=s;c.stroke()}};
function glow(c,x,y,r,inner,outer='rgba(0,0,0,0)'){
  const g=c.createRadialGradient(x,y,1,x,y,r);g.addColorStop(0,inner);g.addColorStop(1,outer);
  ellipse(c,x,y,r,r,g);
}
function hash(n){let a=Math.sin(n*127.1+32.73)*43758.5453;return a-Math.floor(a);}
function rune(c,x,y,r,col,rotation=0){
  c.save();c.translate(x,y);c.rotate(rotation);
  poly(c,[[0,-r],[r*.72,0],[0,r],[-r*.72,0]],null,col);
  line(c,[[0,-r*.55],[0,r*.54]],col);
  line(c,[[-r*.33,0],[r*.33,0]],col);
  c.restore();
}
function arc(c,x,y,r,a,b,s,w=1){c.save();c.beginPath();c.arc(x,y,r,a,b);c.strokeStyle=s;c.lineWidth=w;c.stroke();c.restore()}
function panel(ctx,x,y,w,h,fill,stroke,rad=9){
  ctx.beginPath();ctx.roundRect(x,y,w,h,rad);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}
}
function mixColor(a,b,t){
  const x=Number.parseInt(a.slice(1),16),y=Number.parseInt(b.slice(1),16);
  if(!Number.isFinite(x)||!Number.isFinite(y))return a;
  return '#'+[16,8,0].map(n=>Math.round((x>>n&255)*(1-t)+(y>>n&255)*t).toString(16).padStart(2,'0')).join('');
}
function stones(c,b,base){
  c.save();
  c.fillStyle='#15292b';c.fillRect(b.x+2,b.y+5,b.w+5,b.h+10);
  c.fillStyle=base||'#334443';c.fillRect(b.x,b.y,b.w,b.h);
  c.fillStyle=base?mixColor(base,'#c6d6d1',.35):'#52635b';c.fillRect(b.x,b.y,b.w,4);
  c.fillStyle=base?mixColor(base,'#102028',.52):'#233938';c.fillRect(b.x,b.y+b.h-4,b.w,4);
  c.beginPath();c.rect(b.x,b.y,b.w,b.h);c.clip();
  for(let yy=b.y;yy<b.y+b.h+18;yy+=16)for(let xx=b.x-18;xx<b.x+b.w+25;xx+=23){
    const j=(yy-b.y)*13+xx;
    const k=xx+(Math.floor((yy-b.y)/16)%2)*11;
    c.fillStyle=base?mixColor(base,'#b8b9aa',.04+hash(j)*.20):['#3c4d48','#43524a','#4a584e','#364b49'][Math.floor(hash(j)*4)];
    c.fillRect(k+1,yy+1,21,14);
    line(c,[[k+3,yy+2],[k+18,yy+2]],base?mixColor(base,'#c5d9cc',.33):'#596256',1);
    if(hash(j+12)>.74)line(c,[[k+7,yy+6],[k+12,yy+8],[k+8,yy+12]],'#2a3d39',1);
  }
  c.restore();
}
function board(c,x,y,w,h,label){
  ellipse(c,x+w/2,y+h+5,w*.54,8,'#142b2a90');
  panel(c,x,y,w,h,'#1f3737','#516054',3);
  line(c,[[x+5,y+5],[x+w-5,y+5]],'#767b5f',1);
  c.font='11px system-ui, sans-serif';c.fillStyle='#a6a987';c.textAlign='center';c.textBaseline='middle';c.fillText(label,x+w/2,y+h/2+1);
}
function flag(c,x,y,tone='#597270'){
  line(c,[[x,y-43],[x,y+2]],'#687366',3);
  const y1=y-39;poly(c,[[x,y1],[x+22,y1+1],[x+24,y1+15],[x+15,y1+17],[x+3,y1+13]],tone,'#82917b');
  rune(c,x+12,y1+8,5,'#adb28c');
}
function buildClassicTerrain(){
  const img=document.createElement('canvas');img.width=MAP.w;img.height=MAP.h;const c=img.getContext('2d');
  const g=c.createLinearGradient(0,0,1450,850);g.addColorStop(0,'#213636');g.addColorStop(.47,'#24413e');g.addColorStop(1,'#1b3137');c.fillStyle=g;c.fillRect(0,0,img.width,img.height);
  for(let y=0;y<MAP.h;y+=25)for(let x=0;x<MAP.w;x+=25){
    const j=y*31+x,i=hash(j);c.fillStyle=i>.53?'#aab1880b':'#021a2112';c.fillRect(x,y,25,25);
    if(i>.83)line(c,[[x+6,y+12],[x+15,y+12],[x+18,y+10]],'#afad7a20');
  }
  const route=[[205,665],[307,641],[390,573],[462,490],[525,422],[595,383],[703,395],[833,395],[919,396],[988,392],[1125,365],[1320,382],[1460,463],[1575,595]];
  const low=[[390,573],[433,728],[353,841],[522,1035],[716,985],[830,970],[963,957],[989,782],[953,577],[988,392]];
  line(c,low,'#8ea08438',99);line(c,low,'#99ac8a52',42);
  line(c,route,'#7d7a5257',90);line(c,route,'#7783685f',63);line(c,route,'#89927418',38);
  line(c,[[410,557],[468,484],[552,455],[640,382],[665,270],[646,177]],'#82916a35',49);
  for(let i=0;i<1420;i++){
    let x=40+hash(i+77)*(MAP.w-80),y=40+hash(i*39+4)*(MAP.h-80),rr=1+hash(i*53)*3;
    if(i%4===0){ellipse(c,x,y,rr+2,rr*.6,'#122b2d80');ellipse(c,x-1,y-1.5,rr+1,rr*.5,'#70806a48');}
    else if(i%3===0)line(c,[[x,y],[x+2,y-4],[x+3,y]],'#a2a27634');
    else ellipse(c,x,y,rr,rr*.61,['#172d31','#394f43','#536451','#253b3d'][i%4]+'70');
  }
  for(const [x,y,rx,ry] of [[119,167,91,54],[371,829,116,42],[566,747,83,42],[1105,759,171,48],[1221,121,144,38],[1405,592,73,55],[1612,186,80,32],[380,1132,105,38],[158,1017,95,41],[1515,1067,94,48],[1001,1138,115,30]]){
    ellipse(c,x,y,rx+10,ry+9,'#243739','#455747');
    const p=c.createLinearGradient(x,y-ry,x,y+ry);p.addColorStop(0,'#162e37');p.addColorStop(1,'#244742');ellipse(c,x,y,rx,ry,p,'#66766160');
    ellipse(c,x+7,y-3,rx*.74,ry*.68,null,'#8bbaa733');ellipse(c,x-9,y+4,rx*.48,ry*.39,null,'#74ada83a');
    for(let j=0;j<12;j++){
      const a=j*.534,x1=x+Math.cos(a)*(rx+5),y1=y+Math.sin(a)*(ry+4);
      line(c,[[x1-4,y1+6],[x1-3,y1-1],[x1-7,y1-9]],'#667c63',1.3);
      line(c,[[x1+2,y1+5],[x1+3,y1-1],[x1+8,y1-8]],'#84947b',1.2);
    }
  }
  for(const [x,y,r] of [[CAMP.x,CAMP.y,54],[407,564,42],[652,259,43],[1130,363,142]]){
    ellipse(c,x,y,r,r*.78,'#3b5050','#637368');
    ellipse(c,x,y,r*.91,r*.72,'#344646','#516861');
    for(let i=0;i<18;i++){const a=i*TAU/18;const s=3+hash(i+y)*5;ellipse(c,x+Math.cos(a)*r*.81,y+Math.sin(a)*r*.64,s,s*.64,'#64766a','#273e3c')}
  }
  ellipse(c,1130,363,118,93,null,'#697970');ellipse(c,1130,363,87,68,null,'#6d7e6944');rune(c,1130,364,55,'#6f837177');
  for(const b of WALLS)stones(c,b);
  const sideCanopies=[
    [62,625,53],[101,552,49],[79,807,56],[178,859,57],[306,835,58],[486,821,66],[640,849,49],[699,724,45],
    [233,98,63],[342,87,41],[443,110,53],[690,87,49],[907,114,55],[976,140,49],[1048,97,52],[1377,114,57],[1428,189,47],
    [1452,321,47],[1412,446,52],[1435,735,53],[1350,805,57],[1281,825,51],[947,788,54],[888,706,44],[54,423,49]];
  for(let j=0;j<sideCanopies.length;j++){
    const [x,y,r]=sideCanopies[j];ellipse(c,x+3,y+12,r+5,r*.65,'#112b2d90');
    line(c,[[x,y-21],[x-4,y+23]],'#344844',10);
    for(let i=0;i<12;i++){
      const a=(i+.2)*TAU/12,xx=x+Math.cos(a)*r*.56,yy=y+Math.sin(a)*r*.39-12;
      ellipse(c,xx,yy,r*.45,r*.31,['#284742','#2f4c42','#36544b','#405950'][Math.floor(hash(j*83+i)*4)],'#25403b');
    }
    ellipse(c,x,y-18,r*.47,r*.31,'#56706744');
  }
  flag(c,308,614);flag(c,683,339);flag(c,905,346,'#625e59');flag(c,1342,361,'#665d55');
  board(c,166,597,90,20,'沉灯营地');board(c,647,296,64,19,'石庭');board(c,891,455,83,20,'守灯长廊');
  for(const z of ZONES.filter(q=>['marsh','trail','east'].includes(q.id))){board(c,z.x-38,z.y+61,76,19,z.name);flag(c,z.x+58,z.y+15,'#7b846b');}
  for(let i=0;i<140;i++){
    const x=35+hash(i*9+424)*(MAP.w-70),y=35+hash(i*79+5)*(MAP.h-70);
    if(hash(i*33+8)>.51){
      ellipse(c,x,y,8,5,'#69846425');for(let j=0;j<3;j++){const d=hash(i*9+j)*7;line(c,[[x+d-3,y+4],[x+d-2,y-1],[x+d-5,y-5]],'#69a29242',1)}
    }
  }
  c.strokeStyle='#101e24';c.lineWidth=44;c.strokeRect(0,0,MAP.w,MAP.h);
  return img;
}
function buildRegionTerrain(region){
  const {w,h,walls,zones,palette}=region;
  // One 2.65k active texture plus the classic backdrop; avoid holding three large maps on mobile.
  const img=document.createElement('canvas'),res=Math.min(1,2650/w);
  img.width=Math.round(w*res);img.height=Math.round(h*res);
  const c=img.getContext('2d');c.scale(img.width/w,img.height/h);
  const {floorA,floorB,floorC,wall,accent,fog}=palette;
  const field=c.createLinearGradient(0,0,w,h);field.addColorStop(0,floorA);field.addColorStop(.57,floorB);field.addColorStop(1,floorC);
  c.fillStyle=field;c.fillRect(0,0,w,h);
  const frost=region.id==='frost',docks=(region.id==='docks'||region.theme==='canal'),mines=(region.id==='mines'||region.theme==='kiln');
  const tileW=docks?41:mines?52:32,tileH=docks?13:mines?39:28;
  for(let y=24;y<h-24;y+=tileH)for(let x=24;x<w-24;x+=tileW){
    const j=x*47+y*19,r=hash(j),n=((y-24)/tileH)%2;
    c.fillStyle=r>.58?accent+'15':'#0c202b16';
    c.fillRect(x+n*6+r*5,y+r*3,tileW-4,tileH-3);
    if(docks&&r>.41){ellipse(c,x+4,y+4,1,1.1,'#102b34ae');ellipse(c,x+tileW-9,y+4,1,1.1,'#102b34ae');}
    else if(!docks&&r>.72)line(c,[[x+6,y+12],[x+tileW*.42,y+9+r*4],[x+tileW*.65,y+13]],accent+'19',1);
  }
  for(const path of (region.paths??[])){
    line(c,path,docks?'#122c35c9':accent+'25',docks?96:102);
    line(c,path,docks?'#ad927869':accent+'18',docks?70:68);
    if(mines){
      line(c,path,'#25252e99',19);line(c,path,'#d2ae879f',6);line(c,path,'#424553',2);
    }
  }
  for(const [i,z] of zones.entries()){
    const rr=z.r??(z.id==='arena'?153:85);
    const outer=mixColor(floorA,accent,.39),inner=mixColor(floorB,accent,.22);
    if(frost){
      ellipse(c,z.x,z.y,rr,rr*.76,outer+'89',accent+'87');
      ellipse(c,z.x,z.y,rr*.89,rr*.65,inner+'8d',accent+'60');
      for(let k=0;k<8;k++)rune(c,z.x+Math.cos(k*TAU/8)*rr*.72,z.y+Math.sin(k*TAU/8)*rr*.53,9,accent+'bd',k*TAU/8);
    }else if(docks){
      const dw=rr*1.84,dh=rr*1.4;
      panel(c,z.x-dw*.5,z.y-dh*.5,dw,dh,outer+'9c',accent+'7d',9);
      for(let j=0;j<dh;j+=14)line(c,[[z.x-dw*.47,z.y-dh*.5+j],[z.x+dw*.47,z.y-dh*.5+j]],'#102a3399',2);
      for(const sx of [-1,1])for(const sy of [-1,1]){
        ellipse(c,z.x+sx*dw*.4,z.y+sy*dh*.4,7,6,'#796850','#d3b685');
        ellipse(c,z.x+sx*dw*.4,z.y+sy*dh*.4-3,4,3,'#a58e6e');
      }
    }else{
      ellipse(c,z.x,z.y,rr,rr*.71,outer+'74',accent+'75');
      for(let k=0;k<11;k++){
        const xx=z.x-rr*.82+k*rr*.163,yy=z.y+1;
        line(c,[[xx-4,yy-rr*.23],[xx+4,yy+rr*.30]],'#1e263294',8);
      }
      for(const q of [-1,1])line(c,[[z.x-rr*.92,z.y+q*rr*.20],[z.x+rr*.92,z.y+q*rr*.20]],accent+'a1',3);
    }
    if(i%2===0||z.id==='arena')board(c,z.x-65,z.y+rr*.62,130,21,z.name);
  }
  for(let i=0;i<1650;i++){
    const x=37+hash(i*7+93)*(w-74),y=36+hash(i*49+3)*(h-72),r=1+hash(i+13)*4.3;
    if(i%5===0)ellipse(c,x,y,r+1,r*.57,mixColor(floorA,accent,.45)+'75');
    else if(i%3===0)line(c,[[x,y],[x+r*2,y-r*.2],[x+r*3,y+r*.31]],accent+'3d',.82);
    else ellipse(c,x,y,r,r*.52,mixColor(floorB,'#101c24',.48)+'90');
  }
  // Theme motifs are drawn on the actual collision masonry, not across walkable space.
  for(const [i,b] of walls.entries()){
    stones(c,b,wall);
    const wide=b.w>b.h,dx=wide?Math.min(39,b.w*.16):0,dy=wide?0:Math.min(40,b.h*.16);
    const cx=b.x+b.w*.5,cy=b.y+b.h*.5;
    if(frost&&i%3===0){
      for(let j=-1;j<=1;j++){
        const xx=cx+j*dx,yy=cy+j*dy,k=14+hash(i+j)*7;
        poly(c,[[xx-k*.72,yy+k*.4],[xx-k*.24,yy-k*.85],[xx+k*.36,yy-k*.58],[xx+k*.74,yy+k*.33]],accent+'b7','#d6f2ffa4');
        line(c,[[xx-k*.24,yy-k*.85],[xx+k*.05,yy+k*.29]],'#e8fbff95',1.7);
      }
    }else if(docks&&i%2===0){
      for(let j=-1;j<=1;j++){
        const xx=cx+j*dx,yy=cy+j*dy;
        panel(c,xx-9,yy-10,18,18,'#ad856b','#dec49b',2);
        line(c,[[xx-7,yy-8],[xx+7,yy+6]],'#634d45',1.8);
      }
    }else if(mines&&i%2===1){
      for(let j=-1;j<=1;j++){
        const xx=cx+j*dx,yy=cy+j*dy,k=10+hash(i+j)*10;
        poly(c,[[xx-k,yy+k*.4],[xx-k*.15,yy-k],[xx+k*.72,yy-k*.55],[xx+k,yy+k*.6]],accent+'c7','#e5cffaaa');
        line(c,[[xx-k*.15,yy-k],[xx+1,yy+k*.24]],'#f4dfffaa',1.4);
      }
    }
  }
  const camp=region.camp;
  ellipse(c,camp.x,camp.y,65,48,mixColor(floorB,accent,.39)+'88',accent+'89');
  for(let a=0;a<TAU;a+=TAU/12)rune(c,camp.x+Math.cos(a)*57,camp.y+Math.sin(a)*41,5,accent+'af',a);
  c.strokeStyle=fog;c.lineWidth=44;c.strokeRect(0,0,w,h);
  return img;
}
export function buildTerrain(s){
  const region=mapFor(s??'classic');
  return region.id==='ruins'?buildClassicTerrain():buildRegionTerrain(region);
}
function lantern(c,x,y,lit,clock,kind='shrine'){
  const p=1+Math.sin(clock*4+x*.007)*.05;
  ellipse(c,x+2,y+4,26,14,'#13272799');
  ellipse(c,x,y,22,12,'#546559','#89937a');
  ellipse(c,x,y-4,14,7,'#45594f');
  poly(c,[[x-10,y-4],[x-8,y-29],[x+8,y-29],[x+10,y-4]],'#394f4d','#7a8b74');
  line(c,[[x-8,y-29],[x-5,y-36],[x+5,y-36],[x+8,y-29]],'#99a18a',2);
  c.fillStyle=lit?'#e1a75f':'#384d4d';c.fillRect(x-4,y-24,8,12);
  if(lit){glow(c,x,y-22,62*p,kind==='camp'?'#f6ba6f82':'#f0c480a2');glow(c,x,y-23,17,'#fff4bb99');}
  else{glow(c,x,y-17,22,'#7ac9be44');rune(c,x,y-20,5,'#a0cbc6');}
  if(kind!=='camp'){arc(c,x,y-2,31,clock*.7,clock*.7+TAU*.77,lit?'#eec58165':'#72a7a278');}
}
function chest(c,x,y,opened,t){
  ellipse(c,x,y+5,26,12,'#0d2528b0');
  glow(c,x,y-6,38,opened?'#eac1772f':'#eac17755');
  poly(c,[[x-19,y-14],[x-16,y-23],[x+15,y-23],[x+20,y-14],[x+19,y+6],[x-19,y+6]],'#584849','#c59d70');
  panel(c,x-18,y-14,36,20,opened?'#5d5443':'#736451','#ddaa66',3);
  line(c,[[x-18,y-10],[x+18,y-10]],'#c89f71',2);
  line(c,[[x-11,y-19],[x-11,y+5]],'#b99a67',2);
  line(c,[[x+11,y-19],[x+11,y+5]],'#b99a67',2);
  if(!opened)ellipse(c,x,y-6,4,5,'#e5b970','#f1d79a');
  else line(c,[[x-18,y-16],[x-4,y-28],[x+16,y-26]],'#e4b475',3);
  if(!opened)rune(c,x,y-33+Math.sin(t*2)*2,7,'#f6d391');
}
const jumpHeight = p => Number.isFinite(p?.jumpHeight)?clamp(p.jumpHeight,0,64):0;
function person(c,p,time,self,sweep,reducedMotion=false){
  const hurt=p.hurt>0,speed=(p.walk||0),step=Math.sin(time*11+hash(p.x)*.5)*(speed>.05?2:1.15);
  c.save();c.translate(p.x,p.y);
  if(p.hp<=0){ellipse(c,0,0,21,8,'#12292a');poly(c,[[-18,3],[-11,-8],[4,-11],[15,-2],[9,8],[-11,8]],p.color,'#bbc39577');rune(c,0,-21,7,'#ed9b8f');c.restore();return;}
  const air=jumpHeight(p), airborne=clamp(air/49,0,1);
  // Height shifts only the model and blade, never the ground contact position.
  c.save();c.globalAlpha=1-airborne*.30;
  ellipse(c,0,8,19-airborne*5,9-airborne*2,'#132c2fb8');
  if(self)ellipse(c,0,5,22,12,null,'#e4bc77ae');c.restore();
  c.translate(0,-air);
  if(!reducedMotion&&p.invul>0&&Math.floor(time*20)%2===0)c.globalAlpha=.66;
  const technique=Object.hasOwn(TECHNIQUES,p.techMove)?TECHNIQUES[p.techMove]:null;
  const prep=(p.sweepWind>0||technique)&&!sweep;
  c.rotate((sweep?.dir??(technique?p.techDir:prep?p.sweepDir:p.dir)) + Math.PI/2);
  const leg=step*1.1*(1-airborne)+airborne*2.7;
  line(c,[[-5,8],[-5,14+leg]],'#ac9877',3);line(c,[[5,8],[6,14-leg]],'#ac9877',3);
  let c1=hurt?'#e9a499':p.color;
  poly(c,[[-7,-9],[7,-9],[17,7],[12,12],[0,9],[-12,13],[-16,7]],c1,'#1e3031');
  poly(c,[[-8,-7],[0,-10],[8,-6],[10,6],[1,3],[-8,8]],'#314846','#6e7665');
  poly(c,[[0,-13],[8,-8],[7,0],[0,3],[-8,-1],[-8,-8]],c1,'#142529');
  ellipse(c,0,-5,4.5,5,'#f3cb8d');
  line(c,[[-6,-6],[0,-10],[6,-5]],'#5b5644',2);
  if(sweep||prep){
    const stage=sweep?.combo??((p.combo??0)%3+1);
    const side=sweep?.direction??(stage===2?-1:1);
    const beat=sweep?strikePoseBeat(sweep.age,sweep.kind,sweep.confirmed,reducedMotion):0;
    const pull=prep?clamp(1-(technique?p.techWind:p.sweepWind||0)/(technique?.wind||.083),0,1):1;
    const thrust=sweep?.kind==='lunge',plunge=sweep?.kind==='plunge',riposte=sweep?.kind==='riposte';
    const tilt=thrust?.04:plunge?(.35-beat*.85):riposte?(.60-beat*2.70):side*(1.61-(1-Math.pow(1-beat,2.7))*3.14)*pull;
    const d=-Math.PI*.5+tilt,cos=Math.cos(d),sin=Math.sin(d);
    const extension=thrust?20+8*Math.sin(beat*Math.PI):plunge?12+6*beat:13;
    const wrist=[-5+cos*extension,-3+sin*extension],len=thrust?30:plunge?20:stage===3?28:23;
    const tip=[wrist[0]+cos*len,wrist[1]+sin*len];
    line(c,[[-7,-4],wrist],'#977f5e',4.3);
    line(c,[wrist,tip],'#233a40',5.8);
    line(c,[wrist,tip],thrust?'#a0f3e5':plunge?'#efcdff':sweep?'#f5e7be':'#bedbd0',2.7);
    line(c,[[wrist[0]-sin*5,wrist[1]+cos*5],[wrist[0]+sin*5,wrist[1]-cos*5]],'#e6bf7b',2.9);
  }else{
    line(c,[[-7,-4],[-12,-12],[-13,-24]],'#b2c4ae',2.7);
    line(c,[[-15,-14],[-10,-14]],'#e6bf7b',2);
  }
  c.restore();
}
const tmod=t=>Math.sin(t*1.7)*.3;
function foe(c,e,time){
  if(e.hp<=0)return;
  const w=e.kind==='warden', weaver=e.kind==='weaver',hard=e.kind==='charger',enrage=w&&e.stage===2;
  c.save();c.translate(e.x,e.y);
  ellipse(c,0,w?19:11,w?42:18,w?20:9,'#132328b5');
  c.rotate(e.dir+Math.PI/2);
  const color=e.flash?'#efc390':w?(enrage?'#b59263':'#61756d'):weaver?'#a281b4':hard?'#a3816a':'#677270';
  if(w){
    for(const z of [-1,1]){
      poly(c,[[z*16,4],[z*35,2],[z*43,-15],[z*28,-27],[z*20,-22]],'#405955','#9a9e7e');
      poly(c,[[z*7,7],[z*25,8],[z*30,19],[z*22,28],[z*10,22]],'#4a6058','#83917b');
      line(c,[[z*7,-18],[z*12,-30],[z*25,-37]],'#b09b75',5);
    }
    poly(c,[[0,-29],[23,-17],[22,12],[8,23],[-9,23],[-23,10],[-23,-17]],color,'#a0ac8b');
    poly(c,[[0,-24],[15,-12],[12,3],[0,9],[-15,0],[-15,-12]],'#223a39','#899b89');
    ellipse(c,-6,-9,3.6,2.2,'#f6a66d');ellipse(c,6,-9,3.6,2.2,'#f6a66d');
    rune(c,0,11,9,'#f3bc86');
    glow(c,0,6,30,e.vulnerable>0?'#ffd39573':'#d6945d3c');
  }else{
    const z=Math.sin(time*7+hash(e.homeX)*8)*1.7;
    for(const side of [-1,1])line(c,[[side*7,-2],[side*(hard?21:15),1],[side*(hard?26:19)+z,6]],hard?'#d4bc90':weaver?'#d2aee7':'#91a28a',2.2);
    if(weaver){glow(c,0,-3,28,'#b692dc64');rune(c,0,-7,16,'#e4baf6',tmod(time));}
    poly(c,[[0,-14],[11,-8],[14,6],[0,10],[-14,6],[-11,-8]].map(([x,y])=>hard?[x*1.4,y*1.2]:[x,y]),color,'#a19e7b');
    if(hard)for(const k of [-1,1])poly(c,[[k*10,-14],[k*18,-22],[k*17,-4]],'#dfbd95');
    ellipse(c,-4,-4,2.4,2.3,weaver?'#eaa8ff':'#fac19a');ellipse(c,4,-4,2.4,2.3,weaver?'#eaa8ff':'#fac19a');
  }
  c.restore();
  if(w||e.hp<e.maxHp){
    const a=w?76:32,y=e.y-(w?54:25);
    panel(c,e.x-a/2,y,a,5,'#172b2c','#78857c88',3);panel(c,e.x-a/2,y,a*e.hp/e.maxHp,5,w?'#e0a47d':'#aab67a',null,3);
  }
}
function impacts(c,e,t){
  if(!e.impact||e.hp<=0)return;
  const {x,y,r}=e.impact;
  ellipse(c,x,y,r,r,'#e17e6240','#f6ae777c');
  ellipse(c,x,y,r*(.35+Math.max(0,.60-e.wind)*.92),r*(.35+Math.max(0,.60-e.wind)*.92),null,'#f7c0a163');
  arc(c,x,y,r,t*2,t*2+TAU*.71,'#f1866f',3);
}
function newSkill(c,ev,a,reducedMotion){
  const {x,y,roleId,variant}=ev;
  if(roleId==='frost'&&variant==='chill'){
    const q=Math.min(1,a/.62),r=Math.max(10,(ev.r||120)*(.17+.83*Math.min(1,q*2.7)));
    c.globalAlpha=(1-q)*.85;
    glow(c,x,y,r,'#80cbff74');arc(c,x,y,r,0,TAU,'#85c9ff',8*(1-q)+1);
    arc(c,x,y,r*.81,0,TAU,'#dcf7ff',2.3);
    for(let j=0;j<6;j++){
      const k=j*TAU/6,xx=x+Math.cos(k)*r,yy=y+Math.sin(k)*r;
      line(c,[[x,y],[xx,yy]],'#b1eaff',2.4);
      for(const d of [-.60,.60])line(c,[[x+Math.cos(k)*r*.60,y+Math.sin(k)*r*.60],[xx+Math.cos(k+d+Math.PI)*r*.20,yy+Math.sin(k+d+Math.PI)*r*.20]],'#b1eaff',2);
    }
    return true;
  }
  if(roleId==='trapper'&&(variant==='blast'||variant==='plant')){
    const blast=variant==='blast',q=Math.min(1,a/(blast?.52:.31)),r=Math.max(12,(ev.r||81)*(blast?(.24+.76*Math.min(1,2.7*q)):.3+.28*q));
    c.globalAlpha=(1-q)*.92;
    arc(c,x,y,r,0,TAU,blast?'#f79c53':'#f5d193',5.2);arc(c,x,y,r*.70,0,TAU,'#ffe2a6',2.6);
    if(blast){
      glow(c,x,y,r,'#f48c4c80');
      for(let j=0;j<(reducedMotion?4:12);j++){
        const k=j*2.39996,dx=Math.cos(k),dy=Math.sin(k);
        line(c,[[x+dx*r*.5,y+dy*r*.5],[x+dx*r*(.77+hash(j)*.28),y+dy*r*(.77+hash(j)*.28)]],j%2?'#ffde8d':'#f79154',2.9);
      }
    }
    return true;
  }
  if(roleId==='lancer'&&variant==='charge'){
    const q=Math.min(1,a/.36),ux=Math.cos(ev.dir),uy=Math.sin(ev.dir),n=(ev.traceReach||0)*Math.min(1,.58+q*3.5);
    const xx=x+ux*n,yy=y+uy*n,wide=ev.critical?25:15;
    c.globalAlpha=(1-q)*.94;
    poly(c,[[x-uy*wide,y+ux*wide],[xx,yy],[x+uy*wide,y-ux*wide]],'#f8a0528e');
    line(c,[[x,y],[xx,yy]],ev.critical?'#fff5ca':'#ffcb90',ev.critical?5.4:3.2);
    for(const sign of [-1,1])
      line(c,[[x+uy*wide*1.26*sign,y-ux*wide*1.26*sign],[xx-ux*29+uy*4*sign,yy-uy*29-ux*4*sign],[xx,yy]],'#ffb779',2.2);
    return true;
  }
  if(roleId==='tide'&&variant==='pull'){
    const q=Math.min(1,a/.57),r=Math.max(10,(ev.r||140)*(1-q*.72));
    c.globalAlpha=(1-q)*.85;
    glow(c,x,y,r,'#b389f442');arc(c,x,y,r,0,TAU,'#ac8afb',6);arc(c,x,y,r*.68,0,TAU,'#e2cfff',2.0);
    for(let i=0;i<5;i++){
      const k=i*TAU/5+q*1.6;
      arc(c,x,y,r*.86,k,k+.89,'#d9b9ff',5.4);
      const tx=x+Math.cos(k)*r*.29,ty=y+Math.sin(k)*r*.29;
      line(c,[[x+Math.cos(k-.18)*r*.74,y+Math.sin(k-.18)*r*.74],[tx,ty],[x+Math.cos(k+.18)*r*.74,y+Math.sin(k+.18)*r*.74]],'#e6d6ff',2.0);
    }
    return true;
  }
  return false;
}
function fx(c,events,worldT,reducedMotion){
  for(const ev of events){
    const a=worldT-ev.t;
    if(a<0||a>1.1||!Number.isFinite(ev.x)||!Number.isFinite(ev.y))continue;
    c.save();c.globalAlpha=clamp(1-a/1.07,0,1);
    if((ev.kind==='sweep'||ev.kind==='swing')&&a<.27){
      const stage=clamp(Number(ev.combo)||1,1,3),dir=ev.dir||0,side=ev.direction??(stage===2?-1:1);
      const elapsed=clamp(a/.27,0,1),span=Math.PI*.98;
      const sweepFrom=dir-side*span*.5,sweepTo=sweepFrom+side*span*(.31+.69*Math.min(1,elapsed*3.9));
      const low=Math.min(sweepFrom,sweepTo),high=Math.max(sweepFrom,sweepTo);
      const r=clamp(Number(ev.reach)||(stage===3?91:81),45,140)*(.66+.34*Math.min(1,elapsed*2.7));
      const y=ev.y-jumpHeight(ev);
      c.globalAlpha=(1-elapsed)*(ev.contact?1:.83);
      arc(c,ev.x,y,r,low,high,'#f3a659',stage===3?14:9);
      arc(c,ev.x,y,r+1,low+.018,high-.018,stage===3?'#fffac8':'#fff0be',stage===3?6:4.4);
      arc(c,ev.x,y,r-13,low+.027,high-.027,'#e5b275',2.4);
    }else if(ev.kind==='cleave'&&a<.33){
      const t=a/.33,r=ev.reach*(.62+.38*Math.min(1,t*3)),dir=ev.dir||0;
      c.globalAlpha=(1-t)*.94;
      arc(c,ev.x,ev.y,r,dir-1.65,dir-1.65+3.3*Math.min(1,.28+t*2.8),'#e99655',25);
      arc(c,ev.x,ev.y,r+2.5,dir-1.63,dir-1.63+3.24*Math.min(1,.28+t*2.8),'#fff4ca',6);
      arc(c,ev.x,ev.y,r-22,dir-1.29,dir+1.23,'#ffc389',2.8);
    }else if(ev.kind==='lunge'&&a<.24){
      const t=a/.24,ux=Math.cos(ev.dir),uy=Math.sin(ev.dir),n=(ev.traceReach??ev.reach)*(.45+.55*Math.min(1,t*4));
      const ex=ev.x+ux*n,ey=ev.y+uy*n;
      c.globalAlpha=(1-t)*.91;
      poly(c,[[ev.x-uy*13,ev.y+ux*13],[ex,ey],[ev.x+uy*13,ev.y-ux*13]],'#83e9d8');
      line(c,[[ev.x,ev.y],[ex,ey]],'#e9fff2',3);
      line(c,[[ev.x+uy*21,ev.y-ux*21],[ex+uy*5,ey-ux*5]],'#95e7e5',1.5);
    }else if(ev.kind==='plunge'&&a<.49){
      const q=a/.49,rr=ev.reach*(.26+.74*Math.min(1,q*2.7));
      c.globalAlpha=(1-q)*.84;
      glow(c,ev.x,ev.y,rr,'#b992ee79');
      arc(c,ev.x,ev.y,rr,0,TAU,'#c7a2f7',9*(1-q)+1);
      arc(c,ev.x,ev.y,Math.max(1,rr-13),0,TAU,'#fff0ff',2.8);
      if(q<.32)line(c,[[ev.x,ev.y-56*(1-q)],[ev.x,ev.y]],'#efdfff',4);
      for(let n=0;n<(reducedMotion?0:9);n++){
        const dir=n*TAU/9+.24;
        line(c,[[ev.x+Math.cos(dir)*rr*.83,ev.y+Math.sin(dir)*rr*.83],[ev.x+Math.cos(dir)*rr*1.07,ev.y+Math.sin(dir)*rr*1.07]],'#e2beff',2.2);
      }
    }else if(ev.kind==='riposte'&&a<.43){
      const q=a/.43,r=(ev.reach||ev.r||95)*(.34+.66*Math.min(1,q*2.9));
      c.globalAlpha=(1-q)*.92;
      arc(c,ev.x,ev.y,r,0,TAU,'#e7a15a',8*(1-q)+2);
      const turn=q*2.84;
      for(const d of [0,Math.PI])arc(c,ev.x,ev.y,r*.91,turn+d,turn+d+1.77,'#fff2c8',4.3);
      arc(c,ev.x,ev.y,r*.70,0,TAU,'#ffd89d',1.7);
    }else if(ev.kind==='techReady'&&a<.32&&ev.move==='riposte'){
      const q=a/.32,r=(ev.r||90)*(.24+q*.76);
      c.globalAlpha=.68*(1-q);
      arc(c,ev.x,ev.y,r,0,TAU,'#ffcf86',3);
      glow(c,ev.x,ev.y,31+q*23,'#e7ba7576');
    }else if(ev.kind==='techReady'&&a<.32&&ev.move==='cleave'){
      const q=a/.32,dir=ev.dir||0;
      c.globalAlpha=.52*(1-q);
      arc(c,ev.x,ev.y,ev.r*(.24+q*.59),dir-1.36,dir+1.36,'#ffc683',3);
      glow(c,ev.x,ev.y,31+q*33,'#f0b56e6b');
    }else if((ev.kind==='jump'||ev.kind==='land'||ev.kind==='airDodge')&&a<.49){
      const p=a/.49;const landing=ev.kind==='land',dodge=ev.kind==='airDodge';
      c.globalAlpha=(1-p)*.83;
      ellipse(c,ev.x,ev.y+5,17+p*27,(17+p*27)*.50,null,dodge?'#91e8d9':landing?'#bc9363':'#f4d39b');
      for(let j=0;j<(landing?8:5);j++){
        const d=(14+p*27+hash(j+28)*13), ang=(j+(ev.eid??0)*.12)*TAU/(landing?8:5);
        ellipse(c,ev.x+Math.cos(ang)*d,ev.y+Math.sin(ang)*d*.57-p*(landing?9:18),2.4*(1-p)+.7,1.6,dodge?'#92e9de':'#ceb793');
      }
    }else if(ev.kind==='hit'||ev.kind==='hurt'){
      if(ev.kind==='hit'&&ev.contact===false){c.restore();continue;}
      const hit=ev.kind==='hit',power=hit&&(ev.combo===3||ev.move==='cleave'||ev.move==='plunge'||ev.move==='riposte');
      const tint=!hit?'#ffb6a0':ev.move==='plunge'?'#ebcdff':ev.move==='lunge'?'#b7fff4':ev.move==='riposte'?'#ffe0a2':ev.material==='stone'?'#e6e3cf':ev.material==='metal'?'#ffe2ab':'#fff0ba';
      if(hit&&a<.23){
        const q=a/.23,r=(power?14:9)*(1+q*.48);
        c.globalAlpha=(1-q)*.86;
        c.save();c.translate(ev.x,ev.y-(ev.foe==='warden'?16:6));c.rotate(power?Math.PI*.25:0);
        line(c,[[-r,0],[r,0]],tint,power?3.6:2.4);
        line(c,[[0,-r*.7],[0,r*.7]],tint,power?3.3:1.9);
        c.restore();
      }
      c.globalAlpha=clamp(1-a/.72,0,1);
      c.textAlign='center';c.font='bold '+(power?'19':'17')+'px system-ui';c.lineWidth=3;c.strokeStyle='#18212b';
      const str=(ev.interrupted&&(ev.move==='plunge'||ev.move==='riposte')?'打断 · ':'')+String(ev.amount);
      const y=ev.y-(ev.foe==='warden'?36:24)-(reducedMotion?0:a*29);
      c.strokeText(str,ev.x,y);c.fillStyle=tint;c.fillText(str,ev.x,y);
    }else if(ev.kind==='dash'){
      line(c,[[ev.x,ev.y],[ev.tx,ev.ty]],'#9aded0',2.6);
    }else if(ev.kind==='skill'){
      if(newSkill(c,ev,a,reducedMotion)){}
      else if(ev.roleId==='ranger'){
        if(a<.32){
          const q=a/.32,ux=Math.cos(ev.dir),uy=Math.sin(ev.dir),n=ev.traceReach*(.62+.38*Math.min(1,q*4.5));
          const ex=ev.x+ux*n,ey=ev.y+uy*n;
          c.globalAlpha=1-q;
          poly(c,[[ev.x-uy*4,ev.y+ux*4],[ex,ey],[ev.x+uy*4,ev.y-ux*4]],'#93eec0');
          line(c,[[ev.x,ev.y],[ex,ey]],'#e5fff3',2.4);
          line(c,[[ex-ux*14-uy*6,ey-uy*14+ux*6],[ex,ey],[ex-ux*14+uy*6,ey-uy*14-ux*6]],'#b6ffce',3);
        }
      }else{
        const gold=ev.roleId==='guardian',mend=ev.roleId==='mender';
        arc(c,ev.x,ev.y,ev.r*(.24+a*1.54),0,TAU,gold?'#ffe3a1':mend?'#dcbbff':'#aaf0ec',8*(1-a/1.2));
        glow(c,ev.x,ev.y,ev.r*.8,gold?'#e7b75a65':mend?'#b887ed65':'#88e3de65');
        if(mend&&a<.32){
          line(c,[[ev.x-10,ev.y],[ev.x+10,ev.y]],'#f5e6ff',4);
          line(c,[[ev.x,ev.y-10],[ev.x,ev.y+10]],'#f5e6ff',4);
        }
      }
    }else if(ev.kind==='impact'){
      arc(c,ev.x,ev.y,ev.r*(.32+a*1.75),0,TAU,ev.boss?'#f6a778':'#d9bf9c',4);
    }else if(['loot','heal','torch','victory','kill','revive','encounterResult','encounterAlarm'].includes(ev.kind)){
      const cool=ev.kind==='heal'||ev.kind==='revive';
      for(let n=0;n<10;n++){
        const h=n*TAU/10,rr=10+a*(28+hash(n+ev.eid)*27);
        ellipse(c,ev.x+Math.cos(h)*rr,ev.y+Math.sin(h)*rr-a*15,2.4,2.4,cool?'#a9ead7':'#f9d48d');
      }
    }
    c.restore();
  }
}
function marker(c,x,y,label,color){
  c.save();c.textAlign='center';c.textBaseline='middle';c.font='600 12px system-ui';
  const w=c.measureText(label).width+32;panel(c,x-w/2,y-13,w,26,'#172e35ef','#62776bac',12);c.fillStyle=color;c.fillText(label,x+4,y);
  rune(c,x-w/2+11,y,5,color);c.restore();
}
function solvedPoint(s,p){
  const solved=s.storySolved;
  return solved===true||Array.isArray(solved)&&solved.includes(p.id);
}
const storyColor=p=>p.kind==='npc'?'#92dfbc':p.kind==='clue'?'#8bdcf5':'#d9aafd';
function drawStory(c,s,point,t,own){
  if(!point||![point.x,point.y].every(Number.isFinite))return;
  const {x,y}=point,near=Math.hypot(x-own.x,y-own.y),tone=storyColor(point),solved=solvedPoint(s,point);
  if(near>550)return;
  ellipse(c,x,y+6,22,9,'#1127358a');
  if(point.kind==='npc'){
    glow(c,x,y,40,tone+'2e');
    person(c,{x,y,hp:1,dir:Math.atan2(own.y-y,own.x-x),color:tone},t,false,null,true);
    ellipse(c,x,y+4,22,13,null,tone+'a1');
    // A speech mark distinguishes a villager from an enemy at a glance.
    panel(c,x-9,y-40,18,11,'#223a3f',tone,4);
    for(const a of [-4,0,4])ellipse(c,x+a,y-34.5,1,1,tone);
  }else if(point.kind==='clue'){
    const read=s.storyRead?.includes(point.id),opacity=read?'7a':'bc';
    poly(c,[[x-15,y+6],[x-13,y-20],[x-7,y-27],[x+12,y-27],[x+16,y+6]],'#415665',tone+opacity);
    line(c,[[x-7,y-18],[x+8,y-18],[x+7,y-11],[x-7,y-11]],tone+opacity,1.6);
    line(c,[[x-6,y-5],[x+9,y-5]],tone+opacity,1.8);
  }else{
    const col=solved?'#a1e6bc':tone;
    glow(c,x,y,48,col+'43');
    ellipse(c,x,y+3,23,14,'#282a43',col+'8a');
    arc(c,x,y,29,0,TAU,col+'73',2.2);
    rune(c,x,y-17+Math.sin(t*2.7+x*.01)*2,12,col,Math.PI*.25);
  }
  if(near<235)marker(c,x,y-52,point.name+(point.kind==='puzzle'&&solved?' · 已完成':''),tone);
}
export function makePainter(canvas){
  const c=canvas.getContext('2d',{alpha:false});
  const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let classicTerrain=null,largeTerrain=null,largeId='';
  function terrainFor(region){
    if(region.id==='ruins')return classicTerrain??=buildClassicTerrain();
    if(largeId!==region.id){largeTerrain=buildRegionTerrain(region);largeId=region.id;}
    return largeTerrain;
  }
  let v={w:0,h:0,dpr:0,zoom:1,x:0,y:0};
  let focusX=SPAWN.x,focusY=SPAWN.y,lastRoom=false,lastMap='', interpolate=new Map();
  const toWorld=(sx,sy)=>({x:(sx-v.x)/v.zoom,y:(sy-v.y)/v.zoom});
  function paint(s,id,t,menu=false){
    const r=canvas.getBoundingClientRect(),w=Math.max(1,r.width),h=Math.max(1,r.height),dpr=Math.min(1.6,window.devicePixelRatio||1);
    if(w!==v.w||h!==v.h||dpr!==v.dpr){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);v={...v,w,h,dpr};}
    const region=mapFor(s),terrain=terrainFor(region),expanded=region.id!=='ruins';
    const spawn=expanded?stageFor(s.stageId).spawn:SPAWN;
    c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle=region.palette?.fog||'#14272e';c.fillRect(0,0,w,h);
    const own=s.players[id], z=menu?Math.max(.73,w/1260,h/940):clamp(Math.min(w/905,h/587),.82,1.14);
    const targetX=menu&&!expanded?681+Math.sin(t*.19)*46:own?.x??spawn.x;
    const targetY=menu&&!expanded?465+Math.sin(t*.13)*27:own?.y??spawn.y;
    if(menu!==lastRoom||lastMap!==region.id||!Number.isFinite(focusX)){focusX=targetX;focusY=targetY;interpolate.clear();lastMap=region.id;if(canvas.dataset)canvas.dataset.map=lastMap;}
    focusX+=(targetX-focusX)*.13;focusY+=(targetY-focusY)*.13;lastRoom=menu;
    const x=clamp(w*.5-focusX*z,Math.min(0,w-region.w*z)-38,38),y=clamp(h*.5-focusY*z,Math.min(0,h-region.h*z)-26,26);
    v={...v,x,y,zoom:z};
    c.save();c.translate(x,y);c.scale(z,z);c.drawImage(terrain,0,0,region.w,region.h);
    for(let i=0;i<55;i++){
      const a=hash(i*5),b=hash(i*31+45),xx=40+(a*(region.w-80)+t*(2+i%4))%(region.w-80),yy=35+b*(region.h-70)+Math.sin(t*.6+i)*8;
      if(xx<x/-z-30||xx>(w-x)/z+30||yy<-y/z-30||yy>(h-y)/z+30)continue;
      if(i%7===0)glow(c,xx,yy,46,(region.palette?.accent||'#a4d2bc')+'12');
      else ellipse(c,xx,yy,1.1+(a>.77?.5:0),1.1,(region.palette?.accent||'#b2dec1')+'6a');
    }
    for(const gate of region.gates){
      const {x:gx,y:gy,w:gz,h:gh}=gate;
      if(!s.gate){
        const g=c.createLinearGradient(gx,0,gx+gz,0);g.addColorStop(0,'#81a99c55');g.addColorStop(.5,'#ccd2aa9f');g.addColorStop(1,'#6b87974f');c.fillStyle=g;c.fillRect(gx,gy,gz,gh);
        for(let j=0;j<7;j++){const yy=gy+11+j*(gh/7);line(c,[[gx-4,yy],[gx+gz*.5+Math.sin(t*2+j)*17,yy+5],[gx+gz+2,yy-1]],'#edefb25e',2);}
        rune(c,gx+gz*.5,gy+gh*.5,23,'#f1dca0c2',Math.sin(t*.88)*.2);
      }else{
        for(let j=0;j<5;j++)line(c,[[gx+3,gy+10+j*gh*.2],[gx+gz-4,gy+10+j*gh*.2]],'#afb59737',2);
        rune(c,gx+gz*.5,gy+gh*.5,16,'#c9cf9844');
      }
    }
    lantern(c,region.camp.x,region.camp.y,true,t,'camp');for(const [i,ch] of region.chests.entries())chest(c,ch.x,ch.y,i===0?s.chest:s.chest2,t);
    for(const p of s.projectiles??[]){
      const hot=p.kind==='warden';glow(c,p.x,p.y,21,hot?'#f591747d':'#d9a1f0a8');ellipse(c,p.x,p.y,p.r*.63,p.r*.63,hot?'#ffd4a2':'#f4ceff');
    }
    for(const f of s.torches)lantern(c,f.x,f.y,f.lit||menu&&f.id==='west',t);
    const es=[...s.enemies];if(s.bossActive||menu)es.push(s.boss);
    for(const e of es)impacts(c,e,t);
    for(const d of s.drops){
      if(d.taken)continue;
      ellipse(c,d.x,d.y+5,8,4,'#112b2db7');
      const cy=d.y-4+Math.sin(t*4+d.id)*4,ic=d.kind==='heart'?'#8dd2ab':'#f2cc80';
      glow(c,d.x,cy,23,ic+'61');
      if(d.kind==='gear')rune(c,d.x,cy,9,'#c9afec');
      else if(d.kind==='heart')poly(c,[[d.x,cy+7],[d.x-7,cy-1],[d.x-3,cy-6],[d.x,cy-3],[d.x+4,cy-6],[d.x+7,cy-2]],ic);
      else ellipse(c,d.x,cy,5,5,ic,'#f1e5a6');
    }
    // Never write screen interpolation back into the authoritative world.
    for(const e of s.encounters??[]){
      if(e.status==='resolved'||menu)continue;
      const point=e.status==='active'&&e.target?e.target:e;
      const tone=e.target?'#ffd17f':ENCOUNTER_TYPES[e.kind]?.color??'#d4a9e9';
      if(e.status==='active'&&e.kind==='rift'){
        c.save();c.lineWidth=3;c.setLineDash([8,7]);ellipse(c,e.x,e.y,115,115,'#ab85d31f','#bb92edb0');c.restore();
        if(e.warning)impacts(c,{impact:e.warning,hp:1,wind:e.pulseAt-s.time},t);
      }
      if(e.status==='active'&&!e.target)continue;
      const h=13+3*Math.sin(t*3.4+point.x*.06);
      glow(c,point.x,point.y,51,tone+'56');
      ellipse(c,point.x,point.y,21+(1+Math.sin(t*3))*4,13,null,tone);
      rune(c,point.x,point.y-h,11,tone,Math.sin(t*2)*.22);
      if(own&&Math.hypot(own.x-point.x,own.y-point.y)<345)marker(c,point.x,point.y-44,e.target?'信灯终点':e.name??ENCOUNTER_TYPES[e.kind]?.name??'随机事件',tone);
    }
    for(const trap of s.roleTraps??[]){
      if(!Number.isFinite(trap.x)||!Number.isFinite(trap.y))continue;
      const armed=s.time>=trap.armedAt,a=armed?.65+(1+Math.sin(t*7))*.12:.28,r=trap.r||46;
      c.save();c.globalAlpha=a;
      ellipse(c,trap.x,trap.y+4,20,11,'#302c35','#e3ac77');
      rune(c,trap.x,trap.y-3,9,armed?'#ffe1ac':'#d2ae88',Math.PI*.25);
      c.setLineDash([7,6]);arc(c,trap.x,trap.y,r,0,TAU,'#c2a4889c',1.5);c.restore();
    }
    if(!menu&&own)for(const point of region.story??[])drawStory(c,s,point,t,own);
    const actors=[...es.map(e=>({...e,enemy:true})),...Object.values(s.players).map(p=>({...p}))];
    const keep=new Set();
    const sweeps=new Map(), hits=new Set();
    for(const ev of s.events??[]){
      const age=s.time-ev.t;
      if(age<0||age>=.25)continue;
      if((['sweep','swing','cleave','lunge','plunge','riposte'].includes(ev.kind))&&Number.isFinite(ev.dir)){
        sweeps.set(ev.id,{...ev,age});
      }else if(ev.kind==='hit'&&ev.contact!==false&&Number.isSafeInteger(ev.attackId))hits.add(ev.attackId);
    }
    for(const a of actors){
      const key=(a.enemy?'e-':'p-')+a.id;keep.add(key);const j=interpolate.get(key);
      const air=jumpHeight(a);
      if(!j||(!a.enemy&&a.id===id)||Math.hypot(a.x-j.x,a.y-j.y)>118){
        interpolate.set(key,{x:a.x,y:a.y,jumpHeight:air});
      }else{j.x+=(a.x-j.x)*.30;j.y+=(a.y-j.y)*.30;j.jumpHeight+=(air-j.jumpHeight)*.48;}
      Object.assign(a,interpolate.get(key));
    }
    for(const key of interpolate.keys())if(!keep.has(key))interpolate.delete(key);
    actors.sort((a,b)=>a.y-b.y);
    for(const a of actors){
      if(a.enemy){
        if(a.hp>0&&a.roleSlowUntil>s.time){
          ellipse(c,a.x,a.y+6,27,14,'#75c8fa55','#98ddffc9');
          for(let j=0;j<4;j++){
            const ai=j*1.57+t*.68;
            rune(c,a.x+Math.cos(ai)*21,a.y+Math.sin(ai)*12-7,4,'#bbe4ff');
          }
        }
        foe(c,a,t);
      }else{
        if(a.id===id)glow(c,a.x,a.y-7,92,'#cdb17d29');
        if(a.hp>0&&a.roleShieldUntil>s.time){
          ellipse(c,a.x,a.y+4,29,16,'#f0ba6a2d','#ffe3a1');
          ellipse(c,a.x,a.y+4,24,13,null,'#f3c27c');
        }
        const swipe=sweeps.get(a.id);
        if(swipe)swipe.confirmed=hits.has(swipe.attackId);
        person(c,a,t,a.id===id,swipe,reduce?.matches);
        if(a.hp>0&&(!menu||a.id===id)){
          c.textAlign='center';c.font='600 11px system-ui';c.fillStyle=a.id===id?'#fae4ac':'#d9e9e3';
          c.fillText((a.bot?'AI · ':'')+a.name,a.x,a.y+27-jumpHeight(a));
        }
      }
    }
    if(menu){person(c,{x:695,y:393,hp:100,dir:.2,color:'#e4b879',hurt:0,invul:0},t,true);glow(c,726,392,67,'#f2b86f50');}
    fx(c,s.events,s.time,reduce?.matches);
    if(!menu&&own){
      for(const ob of s.torches)if(!ob.lit&&Math.hypot(ob.x-own.x,ob.y-own.y)>100)marker(c,ob.x,ob.y-54,ob.name,'#afd2c3');
      for(const [i,ch] of region.chests.entries())if(!(i===0?s.chest:s.chest2))marker(c,ch.x,ch.y-48,ch.name,'#f2d38d');
      const stage=stageFor(s.stageId),finale=stage.finale;
      if(s.gate&&s.phase==='active'&&!s.bossActive)marker(c,finale.x,finale.y-39,finale.type==='waves'?finale.name:finale.area,stage.accent);
    }
    c.restore();
    const vignette=c.createRadialGradient(w*.53,h*.50,Math.min(w,h)*.25,w*.53,h*.50,Math.max(w,h)*.75);
    vignette.addColorStop(0,'#10222a00');vignette.addColorStop(1,menu?'#09151cf3':'#0d1c23b1');
    c.fillStyle=vignette;c.fillRect(0,0,w,h);
  }
  return {paint,toWorld};
}
export function drawMinimap(canvas,s,id){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height, sc=(v,n,k)=>v/n*k,region=mapFor(s);
  const {w:mw,h:mh,walls,gates,chests,story,palette}=region;
  c.clearRect(0,0,w,h);c.fillStyle=palette?.floorA||'#20353b';c.fillRect(0,0,w,h);
  c.fillStyle=palette?mixColor(palette.wall,'#aec2ba',.19):'#395254';
  for(const b of walls)c.fillRect(sc(b.x,mw,w),sc(b.y,mh,h),sc(b.w,mw,w),sc(b.h,mh,h));
  if(!s.gate){c.fillStyle='#a69069';for(const g of gates)c.fillRect(sc(g.x,mw,w),sc(g.y,mh,h),sc(g.w,mw,w),sc(g.h,mh,h));}
  for(const t of s.torches)ellipse(c,sc(t.x,mw,w),sc(t.y,mh,h),3,3,t.lit?'#f4ca87':'#79cbb7');
  for(const [i,ch] of chests.entries())if(!(i===0?s.chest:s.chest2))rune(c,sc(ch.x,mw,w),sc(ch.y,mh,h),4.4,'#dfc078');
  const stage=stageFor(s.stageId),f=stage.finale;
  if(s.phase==='active'&&(s.boss.hp>0||s.gate&&f.type==='waves'))rune(c,sc(s.bossActive?s.boss.x:f.x,mw,w),sc(s.bossActive?s.boss.y:f.y,mh,h),5,stage.accent);
  for(const e of s.encounters??[]){
    if(e.status==='resolved')continue;
    const point=e.status==='active'&&e.target?e.target:e;
    rune(c,sc(point.x,mw,w),sc(point.y,mh,h),5,e.target?'#ffd17f':'#e2adfa');
  }
  for(const pt of story??[]){
    if((pt.kind==='clue'&&s.storyRead?.includes(pt.id))||(pt.kind==='puzzle'&&solvedPoint(s,pt)))continue;
    const tone=storyColor(pt),x=sc(pt.x,mw,w),y=sc(pt.y,mh,h);
    if(pt.kind==='npc'){ellipse(c,x,y,2.6,2.6,tone);ellipse(c,x,y,1.1,1.1,'#213a3f');}
    else rune(c,x,y,3.5,tone,pt.kind==='puzzle'?Math.PI*.25:0);
  }
  for(const p of Object.values(s.players))ellipse(c,sc(p.x,mw,w),sc(p.y,mh,h),p.id===id?3.4:2.5,p.id===id?3.4:2.5,p.hp>0?p.color:'#986c65');
}

