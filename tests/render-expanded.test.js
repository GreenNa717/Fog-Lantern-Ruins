import test from 'node:test';
import assert from 'node:assert/strict';
import {addPlayer,mapFor,newWorld} from '../src/game.js';
import {drawMinimap,makePainter} from '../src/art.js';

function mockCanvas(){
  const calls=[];
  const ctx=new Proxy({},{
    get(o,k){
      if(k in o)return o[k];
      if(k==='createLinearGradient'||k==='createRadialGradient')return ()=>({addColorStop(){}});
      if(k==='measureText')return s=>({width:String(s).length*7});
      return (...args)=>{if(['drawImage','fillText','fillRect','arc','setLineDash'].includes(k))calls.push([k,...args]);};
    }
  });
  const create=()=>({width:1024,height:640,dataset:{},getBoundingClientRect:()=>({width:1024,height:640}),getContext:()=>ctx});
  return {calls,create};
}
test('Canvas switches actual collision-backed terrain, marker labels and minimap scale for all expanded regions',()=>{
  const mock=mockCanvas();
  globalThis.document={createElement:mock.create};globalThis.window={devicePixelRatio:1};
  const out=mock.create(),painter=makePainter(out);
  for(const stage of ['classic','frost','docks','mines','classic']){
    const w=newWorld('offline',12,0,stage), region=mapFor(w);
    addPlayer(w,'local','Keeper');
    const p=w.players.local,place=region.story[0];
    if(place){p.x=place.x;p.y=place.y;}
    mock.calls.length=0;
    const before=structuredClone(w);
    painter.paint(w,p.id,1);
    assert.equal(out.dataset.map,region.id);
    assert(mock.calls.some(([name,img,x,y,mw,mh])=>name==='drawImage'&&img.width>0&&x===0&&y===0&&mw===region.w&&mh===region.h),stage+' uses matching map bounds');
    if(place)assert(mock.calls.some(([name,value])=>name==='fillText'&&value===place.name),stage+' renders a named visible interaction');
    const mini=mock.create(),{x,y,w:rw,h:rh}=region.walls[0];
    drawMinimap(mini,w,p.id);
    assert(mock.calls.some(([name,ax,ay,aw,ah])=>name==='fillRect'&&ax===x/region.w*mini.width&&ay===y/region.h*mini.height&&aw===rw/region.w*mini.width&&ah===rh/region.h*mini.height),stage+' shows the actual collider on the minimap');
    assert.deepEqual(w,before,'painter does not mutate gameplay');
  }
});
test('riposte is a full-area amber sweep and an armed trap has a persistent movement ring',()=>{
  const mock=mockCanvas();
  globalThis.document={createElement:mock.create};globalThis.window={devicePixelRatio:1};
  const painter=makePainter(mock.create()),w=newWorld('offline',1,0,'frost');
  addPlayer(w,'local','Keeper');
  const {x,y}=w.players.local;
  w.time=1.04;
  w.roleTraps=[{id:1,x:x+74,y,armedAt:.5,expiresAt:8}];
  w.events=[{kind:'riposte',id:'local',eid:1,x,y,dir:.34,t:1,r:107,reach:107,attackId:1}];
  painter.paint(w,'local',1.08);
  assert(mock.calls.some(([k,sx,sy,r,a,b])=>k==='arc'&&sx===x&&sy===y&&r>=41&&r<=107&&a===0&&b===Math.PI*2),'360 degree riposte edge');
  assert(mock.calls.some(([k,sx,sy,r,a,b])=>k==='arc'&&sx===x+74&&sy===y&&r>35&&a===0&&b===Math.PI*2),'visible persistent trap field');
});
