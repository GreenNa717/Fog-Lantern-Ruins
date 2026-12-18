import test from 'node:test';
import assert from 'node:assert/strict';
import { makePainter } from '../src/art.js';
import { EMPTY, addPlayer, newWorld, step } from '../src/game.js';

function virtualCanvas() {
  const calls=[];
  const ctx=new Proxy({}, {
    get(o,k){
      if(k in o)return o[k];
      if(k==='createLinearGradient'||k==='createRadialGradient')return ()=>({addColorStop(){}});
      if(k==='measureText')return t=>({width:String(t).length*7});
      return (...args)=>{if(k==='translate'||k==='arc')calls.push([k,...args]);};
    }
  });
  const create=()=>({width:1024,height:640,style:{},getBoundingClientRect:()=>({width:1024,height:640}),getContext:()=>ctx});
  return {ctx,calls,create};
}

for(const local of ['keeper','party']){
  test('empty/sweep Canvas frames do not change live world movement ('+local+')',()=>{
    const a=virtualCanvas();globalThis.document={createElement:a.create};globalThis.window={devicePixelRatio:1};
    const painter=makePainter(a.create());
    const s=newWorld();s.enemies=[];addPlayer(s,'keeper','Keeper');addPlayer(s,'party','Party');
    const control=structuredClone(s);
    const speed=s.players.keeper.x;
    painter.paint(s,local,0);
    for(let n=0;n<30;n++){
      const input={keeper:{...EMPTY,seq:n+1,mx:1},party:{...EMPTY,seq:n+1,mx:1}};
      step(s,input,1/60);step(control,input,1/60);
      const before=structuredClone(s);
      painter.paint(s,local,(n+1)/60);
      assert.deepEqual(s,before);
    }
    assert.deepEqual(s,control);
    const moved=s.players.keeper.x-speed;
    assert(moved>90&&moved<140,'expected half-second run travel, actual '+moved);
  });
}

test('jump translates the onscreen figure and active sweep renders at the airborne strike plane',()=>{
  const a=virtualCanvas();globalThis.document={createElement:a.create};globalThis.window={devicePixelRatio:1};
  const painter=makePainter(a.create()), s=newWorld();s.enemies=[];addPlayer(s,'keeper','Keeper');
  const p=s.players.keeper;
  p.jumpHeight=43;
  s.time=1.1;
  s.events=[{eid:1,kind:'sweep',id:p.id,x:p.x,y:p.y,dir:0,t:1.0,combo:3,jumpHeight:43,reach:101,contact:true}];
  a.calls.length=0;
  painter.paint(s,'keeper',1.10);
  assert(a.calls.some(([k,x,y])=>k==='translate'&&x===0&&y===-43),'airborne rendering offset is present');
  assert(a.calls.some(([k,x,y,r,lo,hi])=>k==='arc'&&x===p.x&&y===p.y-43&&r>=99&&r<=103&&lo<0&&hi>0),
    'real timed slash radius/direction follows authoritative event and jump plane');
  assert.equal(p.jumpHeight,43,'drawing does not mutate gameplay height');
});
