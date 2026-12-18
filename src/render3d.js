import { Engine } from '@babylonjs/core/Engines/engine.js';
import '@babylonjs/core/Engines/Extensions/engine.renderTarget.js';
import { Scene } from '@babylonjs/core/scene.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { Camera } from '@babylonjs/core/Cameras/camera.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { PointLight } from '@babylonjs/core/Lights/pointLight.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_emissive_strength.js';
// Eager GLSL on WebGL2: Vite development and embedded hosts both receive
// the shaders with this lazy-listed renderer, not via a first-frame switch.
import '@babylonjs/core/Shaders/default.vertex.js';
import '@babylonjs/core/Shaders/default.fragment.js';
import '@babylonjs/core/Shaders/pbr.vertex.js';
import '@babylonjs/core/Shaders/pbr.fragment.js';
import { MAP,WALLS,GATES,CAMP,CHESTS,SPAWN,ZONES,TECHNIQUES,clamp } from './game.js';

import {ENCOUNTER_TYPES} from './encounters.js';

const S=.02,TAU=Math.PI*2;
const MODELS={player:'lantern-keeper',warden:'ruin-warden',shade:'river-shade',charger:'mire-charger',weaver:'rune-weaver'};
const asRGB=s=>Color3.FromHexString(s);
const airOf=p=>Number.isFinite(p?.jumpHeight)?clamp(p.jumpHeight,0,64):0;
const world=(x,y,h=0)=>new Vector3(x*S,h,y*S);
const rad=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
function rng(seed){let a=seed>>>0;return ()=>{a=(Math.imul(a,1664525)+1013904223)>>>0;return a/4294967296;};}
function marbleCanvas(){
  const canvas=document.createElement('canvas');canvas.width=1536;canvas.height=Math.round(1536*MAP.h/MAP.w);
  const ctx=canvas.getContext('2d'),sx=canvas.width/MAP.w,sy=canvas.height/MAP.h,r=rng(2371);
  ctx.scale(sx,sy);
  const field=ctx.createLinearGradient(0,0,MAP.w,MAP.h);field.addColorStop(0,'#425550');field.addColorStop(.41,'#4c6257');field.addColorStop(1,'#344e50');
  ctx.fillStyle=field;ctx.fillRect(0,0,MAP.w,MAP.h);
  for(let y=0;y<MAP.h;y+=36)for(let x=0;x<MAP.w;x+=42){
    ctx.fillStyle=r()>.5?'#92a68c19':'#21353420';const w=34+r()*9,h=26+r()*12;
    ctx.fillRect(x+(r()*8),y+(r()*7),w,h);
  }
  const paths=[
    [[125,798],[200,690],[300,618],[409,568],[490,445],[554,381],[648,347],[748,391],[846,394],[980,379],[1130,363],[1296,439],[1402,516],[1546,534]],
    [[387,580],[463,685],[407,779],[357,840],[494,993],[544,1017],[711,988],[815,969],[962,971],[1022,850],[1034,696],[965,544],[980,379]],
    [[544,369],[602,317],[639,239]],
    [[1130,363],[1228,521],[1306,676],[1264,745],[1227,820],[1282,856],[1445,922],[1530,886]]
  ];
  for(const p of paths){
    ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();p.forEach(([x,y],i)=>i===0?ctx.moveTo(x,y):ctx.lineTo(x,y));
    ctx.strokeStyle='#727c5c6a';ctx.lineWidth=99;ctx.stroke();ctx.strokeStyle='#aea78542';ctx.lineWidth=58;ctx.stroke();
  }
  const arenas=[...ZONES.map(z=>[z.x,z.y,z.id==='arena'?157:46]),...CHESTS.map(z=>[z.x,z.y,39])];
  for(const [x,y,rr] of arenas){
    ctx.save();ctx.translate(x,y);ctx.strokeStyle='#c3b8916b';ctx.fillStyle='#8f99816b';ctx.lineWidth=2;
    for(const d of [1,.82,.68]){ctx.beginPath();ctx.arc(0,0,rr*d,0,TAU);if(d===1)ctx.fill();ctx.stroke();}
    for(let a=0;a<TAU-.05;a+=Math.PI/12){
      ctx.beginPath();ctx.moveTo(Math.cos(a)*rr*.82,Math.sin(a)*rr*.82);ctx.lineTo(Math.cos(a)*rr,Math.sin(a)*rr);ctx.stroke();
    }
    ctx.restore();
  }
  for(let i=0;i<8500;i++){
    const x=r()*MAP.w,y=r()*MAP.h,l=r()*6+1;
    ctx.fillStyle=['#bdc39731','#152f3040','#798a6c70','#93a79b38'][i%4];ctx.fillRect(x,y,l,r()*3+.5);
  }
  for(let i=0;i<1450;i++){
    let x=r()*MAP.w,y=r()*MAP.h;
    ctx.strokeStyle=i%3===0?'#c8ca991e':'#112d3044';ctx.lineWidth=.5+r();ctx.beginPath();ctx.moveTo(x,y);
    for(let k=0;k<3;k++){x+=r()*11-4;y+=r()*7-2;ctx.lineTo(x,y);}ctx.stroke();
  }
  ctx.lineWidth=35;ctx.strokeStyle='#233b3c';ctx.strokeRect(0,0,MAP.w,MAP.h);
  return canvas;
}

export function makePainter(canvas){
  const coarse=window.matchMedia?.('(pointer:coarse)').matches??false;
  let engine;
  try {
    engine=new Engine(canvas,true,{preserveDrawingBuffer:false,stencil:false,premultipliedAlpha:false,powerPreference:coarse?'low-power':'high-performance',doNotHandleContextLost:true},false);
    if(engine.webGLVersion<2){engine.dispose();throw Error('WebGL2 required');}
  } catch(e){throw Error('浏览器 WebGL 2 不可用', {cause:e});}
  const scene=new Scene(engine);
  scene.useRightHandedSystem=true;
  scene.clearColor=new Color4(.040,.075,.088,1);
  scene.ambientColor=new Color3(.30,.34,.29);
  scene.fogMode=Scene.FOGMODE_EXP;
  scene.fogColor=asRGB('#172f3b');
  scene.fogDensity=.033;
  scene.skipPointerMovePicking=true;scene.skipPointerDownPicking=true;scene.skipPointerUpPicking=true;
  const camera=new FreeCamera('lantern-camera',world(SPAWN.x,SPAWN.y+360,12),scene);
  camera.minZ=.05;camera.maxZ=175;camera.mode=Camera.ORTHOGRAPHIC_CAMERA;camera.inputs.clear();scene.activeCamera=camera;
  const sky=new HemisphericLight('mint mist',new Vector3(.17,1,-.10),scene);
  sky.intensity=.96;sky.diffuse=asRGB('#b1d1c6');sky.groundColor=asRGB('#536767');sky.specular=asRGB('#334e50');
  const sun=new DirectionalLight('lost daylight',new Vector3(.72,-1,-.58),scene);
  sun.intensity=1.00;sun.diffuse=asRGB('#c3dddb');sun.specular=asRGB('#bddeca');
  const warm=new PointLight('moving lantern',world(SPAWN.x,SPAWN.y,1.4),scene);
  warm.diffuse=asRGB('#ffbf74');warm.specular=asRGB('#eeb657');warm.intensity=.61;warm.range=5.3;
  const mats={};
  function m(id,color,{emission=0,alpha=1,diffuse=1}={}){
    if(mats[id])return mats[id];
    const mat=new StandardMaterial(id,scene);const c=asRGB(color);
    mat.diffuseColor=c.scale(diffuse);mat.emissiveColor=c.scale(emission);
    mat.specularColor=new Color3(.05,.08,.07);mat.alpha=alpha;
    if(emission>=.79)mat.disableLighting=true;
    mats[id]=mat;return mat;
  }
  const wallMats=['#586a61','#6a7b70','#50665a','#526670','#768578'].map((c,i)=>m('slate'+i,c));
  const soil=m('soil','#8b9d85',{diffuse:.85});
  const mapTex=new DynamicTexture('stone and moss atlas',marbleCanvas(),scene,true);mapTex.hasAlpha=false;mapTex.update(false);
  soil.diffuseTexture=mapTex;soil.specularColor=new Color3(.022,.035,.03);soil.emissiveColor=new Color3(.06,.07,.055);
  const ground=MeshBuilder.CreateGround('projected-collision-floor',{width:(MAP.w)*S,height:(MAP.h)*S,subdivisions:1},scene);
  ground.position.copyFrom(world(MAP.w/2,MAP.h/2));ground.material=soil;ground.isPickable=false;
  const voidGround=MeshBuilder.CreateGround('mist underlay',{width:115,height:115},scene);
  voidGround.position.copyFrom(world(MAP.w/2,MAP.h/2,-.055));voidGround.material=m('void','#223a41');voidGround.isPickable=false;

  function meshAt(mesh,material,x,y,h,parent){
    mesh.material=material;mesh.isPickable=false;if(parent)mesh.parent=parent;mesh.position.copyFrom(world(x,y,h));return mesh;
  }
  const block=(id,x,y,h,w,d,b,material,parent)=>meshAt(MeshBuilder.CreateBox(id,{width:w,height:b,depth:d},scene),material,x,y,h,parent);
  const ball=(id,x,y,h,d,material,parent)=>meshAt(MeshBuilder.CreatePolyhedron(id,{type:2,size:d},scene),material,x,y,h,parent);
  const cylinder=(id,x,y,h,b,d,material,parent,n=10,dTop=d)=>meshAt(MeshBuilder.CreateCylinder(id,{height:b,diameterBottom:d,diameterTop:dTop,tessellation:n},scene),material,x,y,h,parent);
  const torus=(id,x,y,h,d,thick,material,parent,n=28)=>meshAt(MeshBuilder.CreateTorus(id,{diameter:d,thickness:thick,tessellation:n},scene),material,x,y,h,parent);
  function disc(id,x,y,h,diam,material,parent){
    const v=meshAt(MeshBuilder.CreateDisc(id,{radius:diam*.5,tessellation:40,sideOrientation:Mesh.DOUBLESIDE},scene),material,x,y,h,parent);
    v.rotation.x=-Math.PI/2;return v;
  }
  const r=rng(918271),mergeBy=new Map();
  const batch=a=>{if(!mergeBy.has(a.material))mergeBy.set(a.material,[]);mergeBy.get(a.material).push(a);return a;};
  const trim=m('stone carvings','#84938a');
  const mossMat=m('plant shadow','#50674e');const mossTip=m('plant tips','#667b54');
  const basalt=m('basalt','#465c60');
  const teal=m('ruin turquoise','#657d70');
  function wall(b,idx){
    const long=b.w>=b.h,n=Math.max(1,Math.ceil(Math.max(b.w,b.h)/(idx<3?44:36)));
    const stepX=long?b.w/n:b.w,stepY=long?b.h:b.h/n;
    const xc=b.x+b.w/2,yc=b.y+b.h/2;
    batch(block('foundation',xc,yc,.17,b.w*S,b.h*S,.34,basalt));
    for(let j=0;j<n;j++){
      const x=b.x+(long?j+.5:.5)*stepX,y=b.y+(long?.5:j+.5)*stepY;
      const k=idx<3?3+Math.round(r()*2):2+Math.round(r()*2);
      for(let z=0;z<k;z++){
        const q=batch(block('old stone',x+(r()-.5)*3,y+(r()-.5)*3,.46+z*.44,stepX*S*.962,stepY*S*.94,.424,wallMats[Math.floor(r()*wallMats.length)]));
        q.rotation.y=(r()-.5)*.09;
      }
      if(j%3===0){
        const debris=batch(ball('fallen chipped stone',x+(long?0:stepX*.46)*(r()>.5?1:-1),y+(long?stepY*.44:0),.2,.19+r()*.13,mossMat));
        debris.scaling.set(1.8,.63,1.15);
      }
    }
  }
  WALLS.forEach(wall);
  for(let i=0;i<162;i++){
    const x=42+r()*(MAP.w-84), y=42+r()*(MAP.h-84);
    if(WALLS.some(b=>x>b.x-26&&x<b.x+b.w+26&&y>b.y-26&&y<b.y+b.h+26))continue;
    if(Math.hypot(x-CAMP.x,y-CAMP.y)<125||Math.hypot(x-1130,y-363)<160||CHESTS.some(z=>Math.hypot(x-z.x,y-z.y)<74))continue;
    if(i%3!==0){
      const a=batch(ball('moss stone',x,y,.049+r()*.07,.06+r()*.21,i%2===0?mossMat:teal));
      a.scaling.set(1+r()*1.7,.40+r()*.37,1+r()*.7);a.rotation.y=r()*TAU;
    } else {
      const a=batch(cylinder('dry inflorescence',x,y,.18,.33,.13,i%2===0?mossTip:mossMat,null,3,0));
      a.rotation.z=(r()-.5)*.6;a.rotation.y=r()*TAU;
    }
  }
  const water=m('tidal basin','#234b56',{emission:.26,alpha:.75});
  const waterEdge=m('blue algae','#77b7a9',{emission:.45,alpha:.38});
  for(const [x,y,w,d] of [[146,164,114,75],[138,980,106,65],[343,1125,90,44],[606,1180,106,30],[1019,1153,127,45],[1606,1073,135,46],[1531,194,150,68]]){
    const bowl=disc('stagnant rain puddle',x,y,.008,1,water);bowl.scaling.set(w*S,d*S,1);
    const rr=torus('algae ring',x,y,.025,1,.012,waterEdge);rr.scaling.set(w*S,1,d*S);
  }
  const trunk=m('old shrine wood','#665348');const leaves=m('ancient sage canopy','#4d6659');const leaves2=m('pale fog leaves','#7c9072');
  for(const [i,x,y] of [[0,77,688],[1,103,571],[2,66,896],[3,149,870],[4,468,829],[5,60,411],[6,256,174],[7,690,94],[8,974,130],[9,1163,114],[10,1405,108],[11,1574,148],[12,1684,211],[13,1714,457],[14,1660,584],[15,1452,725],[16,1508,1110],[17,1680,1143],[18,1389,1085],[19,993,1109],[20,446,1154],[21,84,1119],[22,269,1097]]){
    const h=1+r()*1.5,stem=batch(cylinder('grizzled trunk',x,y,h*.52,h,.24+r()*.18,trunk,null,6,.25));stem.rotation.z=(r()-.5)*.17;
    for(let q=0;q<5;q++){
      const a=q*TAU/5+i*.7,rot=r();
      const crown=batch(ball('faceted elm',x+Math.cos(a)*(14+r()*13),y+Math.sin(a)*(14+r()*10),h+.4+rot*.5,.43+r()*.28,q===3?leaves2:leaves));
      crown.scaling.set(1.3,.8,1.2);crown.rotation.y=a;
    }
  }
  for(const [x,y] of [[1086,269],[1177,274],[1060,444],[1199,440],[1598,466],[1258,846],[489,922],[374,336]]){
    batch(cylinder('column plinth',x,y,.119,.23,.64,trim,null,6));
    batch(cylinder('fallen column',x,y,.73,1+r()*.45,.44,teal,null,6,.32));
    batch(cylinder('column capital',x,y,1.39,.20,.55,trim,null,6));
  }
  for(const [,meshes] of mergeBy){
    if(meshes.length<2)continue;
    const merged=Mesh.MergeMeshes(meshes,true,true,undefined,false,false);
    if(merged){merged.isPickable=false;merged.freezeWorldMatrix();}
  }
  mergeBy.clear();
  const burning=m('flame amber','#ffac4f',{emission:1.45});
  const flameCore=m('flame pale','#ffe0a2',{emission:1.7});
  const unlit=m('cold wick','#7acfc0',{emission:.9});
  const iron=m('lantern iron','#2e4547');
  const gold=m('hidden gold','#b39b60',{emission:.11});
  const lampGlow=m('lantern pool','#d9a85d',{emission:.82,alpha:.12});
  const torchRings=m('lamp guide','#96ccbe',{emission:.80,alpha:.56});
  function lantern(id,x,y){
    cylinder('plinth',x,y,.095,.19,.65,trim,null,8,.59);
    cylinder('tapering post',x,y,.368,.4,.31,teal,null,8,.24);
    const wick=ball('lantern flame',x,y,.728,.145,burning);
    const heart=ball('lantern core',x,y,.752,.113,flameCore);
    block('lantern crown',x,y,1.025,.43,.435,.101,iron);
    block('cage hearth',x,y,.53,.42,.439,.1,iron);
    for(const a of [-1,1])for(const b of [-1,1])block('cage pin',x+a*8.5,y+b*8.5,.776,.036,.036,.49,gold);
    const hint=torus('guiding rune',x,y,.043,1.13,.025,torchRings);
    const pool=disc('lamp glow falloff',x,y,.021,2.48,lampGlow);
    return {id,wick,heart,pool,hint};
  }
  const lamps=new Map();
  const camp=lantern('camp',CAMP.x,CAMP.y);
  const gates=GATES.map(g=>{
    const x=g.x+g.w/2,y=g.y+g.h/2;
    const prism=block('mist barrier',x,y,.65,g.w*S*.85,g.h*S*.98,1.30,m('fog gate','#b4d7be',{emission:.85,alpha:.27}));
    const ring=torus('gate rune',x,y,.04,Math.min(g.w,g.h)*S*.90,.034,torchRings);
    const ribs=[];
    for(let i=0;i<5;i++){
      const a=block('ghosting vein',x,y+(i-2)*g.h*.17,.58,g.w*S*.83,.065,.035,unlit);
      ribs.push(a);
    }
    return {prism,ribs,ring};
  });
  const chestSet=CHESTS.map((ob,i)=>{
    const x=ob.x,y=ob.y;
    cylinder('treasure pedestal',x,y,.109,.19,1.12,trim,null,8,1.06);
    block('iron-bound wood base',x,y,.324,.825,.530,.41,trunk);
    block('treasure hardware',x,y+13.8,.376,.148,.051,.244,gold);
    const lid=new TransformNode('door hinge',scene);lid.position.copyFrom(world(x,y-13.5,.514));
    block('reed-carved lid',0,13.5,.11,.835,.556,.265,i===0?teal:trunk,lid);
    for(const a of [-1,1])block('lid metal belt',a*15.9,13.6,.242,.089,.575,.039,gold,lid);
    const rune=ball('treasure rune',x,y,1.142,.13,i===0?flameCore:unlit);
    return {ob,lid,rune};
  });
  const openChest=(s,ch,i)=>i===0?Boolean(s.chest):Boolean(s.chest2||s.chests?.[ch.id]||s.openedChests?.includes(ch.id));
  const kits={},loading=[];
  for(const [kind,file] of Object.entries(MODELS)){
    const base=import.meta.env.BASE_URL??'./';
    const url=new URL(base+'models/'+file+'.glb',document.baseURI).href;
    loading.push(LoadAssetContainerAsync(url,scene,{pluginExtension:'.glb'}).then(c=>{
      if(scene.isDisposed)c.dispose();else{kits[kind]=c;canvas.dataset.models=String(Object.keys(kits).length);}
    }).catch(e=>{canvas.dataset.modelLoad='partial';console.warn('雾灯模型加载失败',file,e?.message??e);}));
  }
  // Every model also has an in-engine solid proxy so a slow GLB fetch can't hide an actor.
  const actors=new Map();
  const shadow=m('actor foot shadow','#101d27',{emission:.9,alpha:.33});
  const formation=['#ffd38d','#8bdacd','#c9b3ff','#f79c92'].map((hex,i)=>m('party sigil '+i,hex,{emission:.94,alpha:.78}));
  const hostile=m('hostile footprint','#ee8777',{emission:.84,alpha:.68});
  const marks=m('strike ground','#ff8660',{emission:.95,alpha:.22});
  const danger=m('telegraph fire','#ff8055',{emission:1,alpha:.86});
  const hpBack=m('enemy HP backing','#1f3238',{emission:.85,alpha:.95});
  const hpBar=m('enemy HP fill','#f0a27e',{emission:.95});
  function solid(kind,root){
    const palette={player:'#777f61',warden:'#6d8273',shade:'#57756c',charger:'#746653',weaver:'#8d719e'};
    const tone=m(kind+' proxy',palette[kind]);const isPlayer=kind==='player',big=kind==='warden';
    const h=big?.97:isPlayer?.77:.36;const w=big?.52:isPlayer?.31:.34;
    const body=ball('solid torso',0,0,h,w,tone,root);body.scaling.y=big?1.35:1.18;
    ball('solid head',0,-4,h+(big?.61:isPlayer?.35:.05),w*.67,kind==='weaver'?unlit:iron,root);
    for(let i of [-1,1]){
      if(isPlayer||big)block('solid forearm',i*w*59,0,h*.84,.15,w*.82,h*.60,tone,root);
      block('solid greave',i*w*37,0,h*.32,w*.47,w*.80,h*.52,tone,root);
    }
    if(isPlayer){block('solid sword',17,3,.80,.058,.061,.73,m('silver','#b9c9c6',{emission:.20}),root).rotation.z=-.59;}
  }
  function actor(key,kind,p,isPlayer){
    const base=new TransformNode(key,scene);
    const body=new TransformNode(key+' body',scene);body.parent=base;
    const proxy=new TransformNode(key+' proxy',scene);proxy.parent=body;solid(kind,proxy);
    const w=kind==='warden'?1.29:isPlayer?.83:.74;
    const sh=disc('contact shadow',0,0,.015,w,shadow,base);sh.scaling.y=.75;
    const ring=torus('ground identity',0,0,.055,w*1.18,.025,isPlayer?formation[0]:hostile,base,24);
    ring.setEnabled(isPlayer);
    const fill=disc('telegraph fill',0,0,.027,2,marks),r=torus('telegraph outline',0,0,.04,2,.037,danger);
    r.setEnabled(false);fill.setEnabled(false);
    const hp=new TransformNode('floating HP',scene);hp.parent=base;
    hp.position.y=kind==='warden'?2.1:isPlayer?1.41:1.1;
    const hpSize=kind==='warden'?1.13:.59;
    block('hp backing',0,0,0,hpSize,.067,.077,hpBack,hp);
    const hpLine=block('hp fill',0,3,0,hpSize*.965,.065,.042,hpBar,hp);
    hp.setEnabled(false);
    const o={kind,base,body,proxy,model:null,joints:[],ring,shadow:sh,fill,r,hp,hpSize,hpLine,x:p.x,y:p.y,air:0,angle:p.dir??0,last:-100};
    actors.set(key,o);return o;
  }
  function attachModel(a,key){
    if(a.model||!kits[a.kind])return;
    const inst=kits[a.kind].instantiateModelsToScene(n=>key+'/'+n,false,{doNotInstantiate:true});
    const root=new TransformNode(key+' articulated model',scene);root.parent=a.body;
    const scale={player:.69,warden:.97,shade:.84,charger:.87,weaver:.89}[a.kind];
    root.scaling.setAll(scale);
    for(const c of inst.rootNodes)c.parent=root;
    for(const mesh of root.getChildMeshes())mesh.isPickable=false;
    a.model=root;
    a.joints=root.getChildTransformNodes().filter(n=>/\/(arm_[LR]|leg_[LR](?:_\d+)?|cape|head|sword)$/.test(n.name)).map(n=>{
      const saved=n.rotationQuaternion?.toEulerAngles()??n.rotation.clone();
      n.rotationQuaternion=null;return {n,name:n.name.slice(n.name.lastIndexOf('/')+1),saved};
    });
    a.proxy.setEnabled(false);
  }
  const drops=new Map(), shots=new Map(), encounterNodes=new Map();
  const aqua=m('rune aqua','#83e2da',{emission:1.21});
  const ash=m('settling ash','#bba396',{emission:.68,alpha:.65});
  const bruise=m('weaver orb','#f3a6fd',{emission:1.5});
  const eventMats=Object.fromEntries(Object.entries(ENCOUNTER_TYPES).map(([key,v])=>[key,m('encounter '+key,v.color,{emission:1.13})]));
  const landingAmethyst=m('plunge shock','#d4a4fa',{emission:1.31,alpha:.86});
  const eventGold=m('courier destination','#ffd17f',{emission:1.25});
  const sparkMats=[flameCore,burning,aqua,bruise,danger,ash];
  const pMax=coarse?48:85;
  const particles=Array.from({length:pMax},(_,i)=>{
    const mesh=ball('spark '+i,0,0,0,.04,sparkMats[i%5]);mesh.setEnabled(false);
    return {mesh,end:-1,life:0,x:0,z:0,vx:0,vz:0,vy:0};
  });
  let pAt=0;
  function sparks(x,y,h,count,life,rate,colors){
    for(let i=0;i<count;i++){
      const p=particles[pAt++%particles.length],ang=r()*TAU,v=(.25+r())*rate,ll=life*(.65+r()*.55);
      p.mesh.material=sparkMats[colors[i%colors.length]];
      p.x=x*S;p.z=y*S;p.h=h;p.vx=Math.cos(ang)*v;p.vz=Math.sin(ang)*v;p.vy=.65+r()*rate*.55;p.end=0;p.life=ll;
    }
  }
  function arcAsset(id,radius,width,material){
    const ve=[],idx=[],n=24;
    for(let i=0;i<=n;i++){
      const q=i/n,angle=(q-.5)*Math.PI*.98,thick=width*Math.pow(Math.sin(Math.PI*q),.62)+.008;
      // Keep the slice nearly parallel to the ground; a vertical crescent
      // falsely reads as a downstrike. A little contour gives it volume.
      for(const w of [0,thick])ve.push((radius-w)*Math.cos(angle),.014+Math.sin(Math.PI*q)*.053,(radius-w)*Math.sin(angle));
      if(i>0){const j=i*2;idx.push(j-2,j-1,j,j,j-1,j+1);}
    }
    const data=new VertexData();data.positions=ve;data.indices=idx;
    const normals=[];VertexData.ComputeNormals(ve,idx,normals);data.normals=normals;
    const mesh=new Mesh(id,scene);data.applyToMesh(mesh);mesh.material=material;mesh.isPickable=false;
    return mesh;
  }
  const slashMat=m('wide luminous blade','#ffcf8e',{emission:1.22,alpha:.88});slashMat.backFaceCulling=false;
  const slashCore=m('bright cutting edge','#fff0ba',{emission:1.35,alpha:.91});slashCore.backFaceCulling=false;
  const effectMax=coarse?10:16;
  const effects=Array.from({length:effectMax},(_,i)=>{
    const node=new TransformNode('fx '+i,scene);
    const blade=arcAsset('wide horizontal sword slash',1,.23,slashMat);blade.parent=node;
    const line=arcAsset('horizontal cutting edge',1.018,.042,slashCore);line.parent=node;
    const pulse=torus('radial force',0,0,.03,2,.040,aqua,node);
    const streak=block('dash ribbon',0,0,.23,.06,1,.056,aqua,node);
    node.setEnabled(false);return {node,blade,line,pulse,streak,t:0,life:0,k:''};
  });
  let fAt=0,shake=0,seenEvents=new Map(),prevWorldTime=-1;
  function effect(ev,kind,duration){
    const e=effects[fAt++%effects.length];e.t=0;e.life=duration;e.k=kind;
    e.node.setEnabled(true);e.node.position.copyFrom(world(ev.x,ev.y,.026));e.node.rotation.set(0,0,0);
    e.node.scaling.setAll(1);e.node.rotation.y=-Number(ev.dir||0);
    const slash=kind==='slash';
    e.blade.setEnabled(slash);e.line.setEnabled(slash);
    e.pulse.setEnabled(kind==='pulse'||kind==='landing');e.streak.setEnabled(kind==='dash');
    e.blade.visibility=e.line.visibility=e.pulse.visibility=e.streak.visibility=1;
    e.r=ev.r||118;e.combo=Number(ev.combo)||1;e.dir=Number(ev.dir)||0;
    e.side=ev.direction??(e.combo===2?-1:1);
    if(slash){
      e.node.position.y=.39+airOf(ev)*S;
      e.r=clamp(Number(ev.reach)||(e.combo===3?91:81),45,140);
      e.blade.position.y=0;e.line.position.y=.035;
      e.blade.scaling.setAll(1);e.line.scaling.setAll(1);
    }
    if(kind==='dash'&&Number.isFinite(ev.tx)&&Number.isFinite(ev.ty)){
      const x=ev.tx-ev.x,y=ev.ty-ev.y;
      e.node.position.copyFrom(world(ev.x+x*.5,ev.y+y*.5,.025));
      e.node.rotation.y=Math.atan2(x,y);
      e.streak.scaling.z=Math.max(.15,Math.hypot(x,y)*S);
    }
    if(kind==='pulse')e.pulse.material=ev.kind==='plunge'?landingAmethyst:ev.boss||ev.kind==='impact'?danger:ev.kind==='heal'||ev.kind==='revive'||ev.kind==='airDodge'?aqua:flameCore;
    if(kind==='landing'){e.r=ev.kind==='land'?45:30;e.pulse.material=ev.kind==='airDodge'?aqua:ash;}
  }
  function combat(s,id){
    if(s.time<prevWorldTime-.1){seenEvents.clear();for(const e of effects)e.node.setEnabled(false);for(const p of particles){p.end=-1;p.mesh.setEnabled(false);}}
    prevWorldTime=s.time;
    for(const ev of s.events??[]){
      const key=ev.eid??ev.id;
      if(!Number.isSafeInteger(key)||seenEvents.has(key)||!Number.isFinite(ev.x)||!Number.isFinite(ev.y))continue;
      seenEvents.set(key,ev.t);
      if(s.time-ev.t>.6)continue;
      const {kind,x,y}=ev;
      if(kind==='sweep'||kind==='swing'){
        effect(ev,'slash',.25);
      } else if(kind==='cleave'){
        effect(ev,'slash',.33);
        sparks(x+Math.cos(ev.dir)*ev.reach*.51,y+Math.sin(ev.dir)*ev.reach*.51,.40,coarse?10:23,.48,3.1,[0,1,0]);
        if(ev.contact)shake=Math.max(shake,.06);
      } else if(kind==='lunge'){
        effect({...ev,tx:x+Math.cos(ev.dir)*ev.reach,ty:y+Math.sin(ev.dir)*ev.reach},'dash',.24);
        sparks(x+Math.cos(ev.dir)*ev.reach*.7,y+Math.sin(ev.dir)*ev.reach*.7,.41,coarse?6:12,.38,2.9,[2,2,2]);
      } else if(kind==='plunge'){
        effect(ev,'pulse',.46);sparks(x,y,.08,coarse?13:25,.64,4.8,[3,3,2,5]);
        shake=Math.max(shake,ev.contact?.09:.05);
      } else if(kind==='techReady'&&ev.move==='cleave'){
        sparks(x,y,.31,coarse?4:7,.28,1.35,[0,0,1]);
      } else if(kind==='jump'||kind==='land'||kind==='airDodge'){
        effect(ev,'landing',.39);
        sparks(x,y,.054,kind==='land'?(coarse?10:19):(coarse?4:8),.48,kind==='land'?1.68:1.15,kind==='airDodge'?[2,2,3]:[5,5,1]);
      } else if(kind==='dash'){
        effect(ev,'dash',.29);sparks(x,y,.16,8,.41,2.9,[2,2,0]);
      } else if(kind==='hit'||kind==='hurt'){
        sparks(x,y,.49,coarse?7:12,.42,3.45,kind==='hurt'?[4,1]:[0,0,1]);
        if(kind==='hurt'&&ev.id===id)shake=Math.max(shake,.12);
      } else if(['skill','burst','impact','victory','torch','revive','loot','heal','phase','encounterResult','encounterAlarm'].includes(kind)){
        effect(ev,'pulse',kind==='victory'?1.05:.56);sparks(x,y,.32,coarse?12:23,.91,kind==='torch'?1.9:4.1,kind==='skill'||kind==='heal'||kind==='revive'?[2,2,3]:[0,0,1]);
        if(kind==='impact'||kind==='skill')shake=Math.max(shake,.07);
      }
    }
    if(seenEvents.size>112) for(const [key,t] of seenEvents) if(s.time-t>2)seenEvents.delete(key);
  }
  function lampMotion(group,t,on,offset){
    group.wick.material=on?burning:unlit;group.heart.setEnabled(on);group.pool.setEnabled(on);group.hint.setEnabled(!on);
    group.wick.rotation.y=t*2.5+offset;
    group.wick.scaling.set(.87+.115*Math.sin(t*8.7+offset),1.23+.29*Math.cos(t*7.9+offset),.90+.15*Math.sin(t*8.4+offset));
    group.heart.scaling.set(.57,1.27+.28*Math.sin(t*11+offset),.57);
    group.pool.scaling.setAll(.97+.14*Math.sin(t*6+offset));
    group.hint.scaling.setAll(1+.084*Math.sin(t*3.5+offset));
  }
  const motes=Array.from({length:coarse?19:35},(_,i)=>{
    const dot=ball('fog ember',0,0,0,.021,i%6===0?flameCore:aqua);
    return {dot,x:r()*TAU,z:r()*TAU,h:.13+r()*1.66,s:r()};
  });
  const camState={x:SPAWN.x,y:SPAWN.y,w:1,h:1,lastMenu:true,lastT:0};
  let isDead=false,dpr=0;
  function adjustSize(){
    const rect=canvas.getBoundingClientRect(),w=Math.round(rect.width),h=Math.round(rect.height);
    if(w<2||h<2)return false;
    const wanted=Math.min(coarse?1.14:1.5,(window.devicePixelRatio||1),Math.sqrt(1630000/(w*h)));
    if(w!==camState.w||h!==camState.h||Math.abs(wanted-dpr)>.05){
      camState.w=w;camState.h=h;dpr=wanted;engine.setHardwareScalingLevel(1/dpr);engine.resize();
    }
    return true;
  }
  function paint(s,id,t,menu=false){
    if(isDead||!s||!adjustSize())return;
    const dt=clamp(t-camState.lastT||1/60,1/240,.16);camState.lastT=t;
    const own=s.players[id], halfH=menu?6.8:clamp(5.1+camState.h*.0014,5.6,6.45), halfW=halfH*camState.w/camState.h;
    const x=menu?618+33*Math.sin(t*.23):own?.x??SPAWN.x,y=menu?475+29*Math.sin(t*.18):own?.y??SPAWN.y;
    const tx=(menu?x:clamp(x,halfW/S*.43,MAP.w-halfW/S*.43)),ty=(menu?y:clamp(y,166,MAP.h-166));
    if(menu!==camState.lastMenu){camState.x=tx;camState.y=ty;}
    const follows=1-Math.exp(-dt*(menu?2.2:11.5));
    camState.x+=(tx-camState.x)*follows;camState.y+=(ty-camState.y)*follows;camState.lastMenu=menu;
    shake*=Math.exp(-dt*18);const sx=Math.sin(t*101)*shake,sy=Math.sin(t*73+.8)*shake;
    const target=world(camState.x,camState.y);target.x+=sx;target.z+=sy;
    camera.orthoLeft=-halfW;camera.orthoRight=halfW;camera.orthoBottom=-halfH;camera.orthoTop=halfH;
    camera.position.copyFrom(target).addInPlaceFromFloats(0,12.7,8.95);camera.setTarget(target);
    warm.position.copyFrom(world(own?.x??x,own?.y??y,1.25));warm.intensity=.62+.13*Math.sin(t*8);
    combat(s,id);
    lampMotion(camp,t,true,1);
    for(const f of s.torches??[]){
      if(!lamps.has(f.id))lamps.set(f.id,lantern(f.id,f.x,f.y));
      lampMotion(lamps.get(f.id),t,f.lit||(menu&&f.id==='west'),f.x*.12);
    }
    for(const [i,g] of gates.entries()){
      g.prism.setEnabled(!s.gate);g.ring.scaling.setAll(1+.105*Math.sin(t*2.9+i));
      for(const [j,m] of g.ribs.entries()){m.setEnabled(!s.gate);m.position.y=.70+Math.sin(t*3+j*1.5)*.37;}
    }
    for(const [i,ch] of chestSet.entries()){
      const opened=openChest(s,ch.ob,i);
      ch.lid.rotation.x=(-1.03*Number(opened)-ch.lid.rotation.x)*Math.min(1,dt*12)+ch.lid.rotation.x;
      ch.rune.setEnabled(!opened);ch.rune.rotation.y=t*.99;ch.rune.position.y=1.13+.10*Math.sin(t*2.2);
    }
    const visibleEncounters=new Set();
    if(!menu)for(const e of s.encounters??[]){
      if(e.status==='resolved')continue;
      const pt=e.status==='active'&&e.target?e.target:e;
      if(e.status==='active'&&!e.target&&e.kind!=='rift')continue;
      const key=e.id+'|'+e.kind+(e.target?'|goal':'');
      visibleEncounters.add(key);
      if(!encounterNodes.has(key)){
        const tone=e.target?eventGold:eventMats[e.kind]??bruise;
        const node=new TransformNode('encounter '+key,scene);
        const ring=torus('encounter floor ring',0,0,.046,.91,.031,tone,node);
        const jewel=block('encounter floating crystal',0,0,.51,.23,.23,.23,tone,node);
        const warning=torus('rift warning',0,0,.044,2,.035,danger);
        warning.setEnabled(false);
        encounterNodes.set(key,{node,ring,jewel,warning});
      }
      const f=encounterNodes.get(key),rift=e.status==='active'&&e.kind==='rift';
      f.node.position.copyFrom(world(pt.x,pt.y));f.jewel.setEnabled(!rift);
      f.jewel.position.y=.54+.09*Math.sin(t*3.9);
      f.jewel.rotation.set(.48,t*1.28,.74);
      f.ring.scaling.setAll(rift?115*S/.455:1+.13*Math.sin(t*3.3));
      f.warning.setEnabled(rift&&Boolean(e.warning));
      if(rift&&e.warning){f.warning.position.copyFrom(world(e.warning.x,e.warning.y,.055));f.warning.scaling.setAll(e.warning.r*S);}
    }
    for(const [key,f] of encounterNodes)if(!visibleEncounters.has(key)){f.node.dispose(false,false);f.warning.dispose();encounterNodes.delete(key);}
    const present=new Set(), fs=[...(s.enemies??[])];
    if((s.bossActive||menu)&&s.boss)fs.push(s.boss);
    const players=Object.values(s.players), sweeps=new Map();
    for(const ev of s.events??[]){
      const age=s.time-ev.t;
      if((['sweep','swing','cleave','lunge','plunge'].includes(ev.kind))&&age>=0&&age<.25&&Number.isFinite(ev.dir)){
        sweeps.set(ev.id,{age,dir:ev.dir,combo:ev.combo,direction:ev.direction,kind:ev.kind});
      }
    }
    if(menu&&!own)players.push({id:'lobby-keeper',x:685,y:398,dir:.58,hp:100,maxHp:100,color:'#ffd38d'});
    const visibilityX=Math.max(420,halfW/S+165);
    function show(p,enemy,index){
      if(!Number.isFinite(p.x)||!Number.isFinite(p.y))return;
      const inView=Math.abs(camState.x-p.x)<visibilityX&&Math.abs(camState.y-p.y)<halfH/S/.61+165;
      if(!inView)return;
      const kind=enemy?(Object.hasOwn(MODELS,p.kind)?p.kind:'shade'):'player';
      const key=(enemy?'e:':'p:')+p.id;present.add(key);
      const a=actors.get(key)||actor(key,kind,p,!enemy);attachModel(a,key);
      const alive=p.hp>0;
      const travel=Math.hypot(a.x-p.x,a.y-p.y),speed=travel>1.55;
      if(travel>130||p.id===id){a.x=p.x;a.y=p.y;}else {const j=1-Math.exp(-dt*24);a.x+=(p.x-a.x)*j;a.y+=(p.y-a.y)*j;}
      a.base.position.x=a.x*S;a.base.position.z=a.y*S;
      const sw=!enemy&&alive?sweeps.get(p.id):null;
      const tech=Object.hasOwn(TECHNIQUES,p.techMove)?TECHNIQUES[p.techMove]:null;
      const prep=!enemy&&alive&&!sw&&(p.sweepWind>0||tech);
      const wanted=sw?.dir??(prep?(tech&&Number.isFinite(p.techDir)?p.techDir:p.sweepDir):(p.dir||0));
      a.angle=sw?wanted:rad(a.angle,wanted,Math.min(1,dt*33));
      a.body.rotation.y=Math.PI/2-a.angle;
      a.base.setEnabled(alive||!enemy);
      const air=enemy||!alive?0:airOf(p);
      a.air=p.id===id||!alive?air:a.air+(air-a.air)*(1-Math.exp(-dt*44));
      const airborne=clamp(a.air/49,0,1);
      a.shadow.scaling.set(1-airborne*.28,.75-airborne*.19,1);
      a.shadow.visibility=1-airborne*.37;
      const stage=Number(sw?.combo)||((p.combo??0)%3+1),side=sw?.direction??(stage===2?-1:1);
      const beat=sw?clamp(sw.age/.245,0,1):0;
      const pull=prep?clamp(1-(tech?p.techWind:p.sweepWind)/(tech?.wind||.083),0,1):0;
      const swingStrength=sw?1-beat*.91:pull*.75;
      const sweepAngle=side*(sw?1.48-2.96*(1-Math.pow(1-beat,3.3)):1.71)*Math.min(1,swingStrength*1.85);
      a.body.rotation.z=alive?-(sw?sweepAngle*.065:0):-.95;
      const move=alive?(speed?Math.sin(t*(enemy?11:15.3)+index*.58):Math.sin(t*3.4+index)*.08)*(1-airborne*.72):0;
      const wind=p.wind>0&&alive?Math.min(1,p.wind*2.2):0;
      a.body.position.y=(kind==='weaver'?.24+.11*Math.sin(t*4.65+index):Math.abs(move)*(kind==='warden'?.045:.085)+.009)+a.air*S;
      if(p.dashFor>0&&alive&&air<1)a.body.position.y+=Math.sin(Math.PI*Math.min(1,p.dashFor/.24))*.22;
      if(!alive)a.body.position.y=-.10;
      for(const j of a.joints){
        const side=j.name.includes('_L')?1:-1;
        j.n.rotation.copyFrom(j.saved);
        if(j.name.startsWith('arm_')){
          j.n.rotation.x+=move*side*.36-wind*(kind==='warden'?1.26:.73);
          if(side===-1&&!enemy){
            // Raise the sword arm then yaw around the vertical axis: a horizontal cut,
            // rather than the former vertical shrug (rotating only around Z).
            if(sw?.kind==='lunge'){
              j.n.rotation.x-=1.84*swingStrength;
              j.n.rotation.y+=.21*swingStrength;
            }else if(sw?.kind==='plunge'){
              j.n.rotation.x-=Math.max(0,.52-beat)*3.4;
              j.n.rotation.z-=.63*swingStrength;
            }else{
              j.n.rotation.x-=1.42*swingStrength;
              j.n.rotation.y+=sweepAngle*(sw?.kind==='cleave'?1.17:1);
            }
            j.n.rotation.z+=.19*swingStrength;
          }else if(!enemy){j.n.rotation.x+=swingStrength*.30+airborne*.14;}
        }else if(j.name.startsWith('leg_')){
          j.n.rotation.x+=move*side*(j.name.endsWith('_1')?-.31:.55)+airborne*(side<0?.60:-.27);
        }else if(j.name==='cape'){j.n.rotation.x=-Math.abs(move)*.24+.057*Math.sin(t*4.9)+airborne*.31;}
        else if(j.name==='sword'){j.n.rotation.x+=2.10*clamp(swingStrength,0,1);}
        else if(j.name==='head'){j.n.rotation.y+=Math.sin(t*3+index)*.06;}
      }
      a.ring.material=enemy?hostile:formation[index%4];
      a.ring.setEnabled(!enemy&&alive);a.ring.scaling.setAll(1+(p.id===id?.10*Math.sin(t*5):0));
      a.hp.setEnabled(enemy&&alive&&!menu&&p.hp<p.maxHp&&(kind==='warden'||p.hp/p.maxHp>.06));
      if(a.hp.isEnabled()){
        const health=clamp(p.hp/p.maxHp,0,1);
        a.hpLine.scaling.x=Math.max(.025,health);a.hpLine.position.x=-(1-health)*a.hpSize*.47;
      }
      const impact=p.impact;
      const has=alive&&impact&&Number.isFinite(impact.x)&&Number.isFinite(impact.y)&&Number.isFinite(impact.r)&&impact.r>0;
      a.r.setEnabled(Boolean(has));a.fill.setEnabled(Boolean(has));
      if(has){
        a.r.position.copyFrom(world(impact.x,impact.y,.054));
        a.fill.position.copyFrom(world(impact.x,impact.y,.031));
        a.r.scaling.setAll(impact.r*S*(.982+Math.sin(t*17)*.014));
        a.fill.scaling.x=a.fill.scaling.y=impact.r*S;
        a.r.rotation.y=t*2;
      }
    }
    for(const [i,p] of players.entries())show(p,false,i);
    for(const [i,p] of fs.entries())if(p.hp>0)show(p,true,i);
    for(const [k,a] of actors){
      if(present.has(k)){a.last=t;continue;}
      a.base.setEnabled(false);a.fill.setEnabled(false);a.r.setEnabled(false);
      if(t-a.last>7){a.base.dispose(false,false);a.fill.dispose();a.r.dispose();actors.delete(k);}
    }
    const dropIds=new Set();
    for(const d of s.drops??[]){
      if(d.taken||!Number.isFinite(d.x)||!Number.isFinite(d.y))continue;
      dropIds.add(d.id);
      if(!drops.has(d.id)){
        const y0=d.kind==='heart'?aqua:d.kind==='gear'?bruise:flameCore;
        drops.set(d.id,ball('loot glitter',d.x,d.y,.26,d.kind==='gear'?.145:.086,y0));
      }
      const a=drops.get(d.id);a.position.y=.23+.09*Math.sin(t*6+Number(d.id));a.rotation.y=t*2.4;
    }
    for(const [k,a] of drops)if(!dropIds.has(k)){a.dispose();drops.delete(k);}
    const shotIds=new Set();
    for(const p of s.projectiles??[]){
      if(!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;
      shotIds.add(p.id);
      if(!shots.has(p.id)){
        const tone=p.kind==='warden'?danger:bruise, orb=ball('rune whorl',p.x,p.y,.48,.13,tone);
        shots.set(p.id,orb);
      }
      const a=shots.get(p.id);a.position.copyFrom(world(p.x,p.y,.42+.12*Math.sin(t*14)));
      a.rotation.y=t*11;
    }
    for(const [k,a] of shots)if(!shotIds.has(k)){a.dispose();shots.delete(k);}
    for(const p of particles){
      if(p.end<0)continue;
      p.end+=dt;
      if(p.end>=p.life){p.end=-1;p.mesh.setEnabled(false);continue;}
      p.mesh.setEnabled(true);
      p.mesh.position.set(p.x+p.vx*p.end,p.h+Math.max(.02,p.vy*p.end-p.end*p.end*2.9),p.z+p.vz*p.end);
      p.mesh.scaling.setAll(Math.max(.07,1.8*(1-p.end/p.life)));
    }
    for(const e of effects){
      if(!e.node.isEnabled())continue;
      e.t+=dt;const age=e.t/e.life;
      if(age>=1){e.node.setEnabled(false);continue;}
      if(e.k==='slash'){
        const out=e.r*S*(.66+.34*Math.min(1,age*2.7));
        e.node.rotation.y=-e.dir+e.side*.14*Math.max(0,1-age*2.7);
        e.node.scaling.set(out,1,out);
        e.blade.visibility=(1-age)*(e.combo===3?1:.86);
        e.line.visibility=(1-age)*.99;
      }else if(e.k==='pulse'||e.k==='landing'){
        e.node.scaling.set((e.r*S)*(.14+age*.86),1-age*.83,(e.r*S)*(.14+age*.86));
        if(e.k==='landing')e.pulse.visibility=.80*(1-age);
      }else e.node.scaling.x=1-age*.96;
    }
    for(const m of motes){
      m.dot.position.set(target.x+(Math.cos(t*.28+m.x)*(5+m.s*8)),m.h+Math.sin(t*.7+m.s*9)*.19,target.z+Math.sin(t*.24+m.z)*(4.1+8*m.s));
      m.dot.scaling.setAll(.45+.65*Math.abs(Math.sin(t*.61+m.s*6)));
    }
    scene.render();
  }
  function toWorld(sx,sy){
    if(!Number.isFinite(sx)||!Number.isFinite(sy))return {x:camState.x,y:camState.y};
    const w=engine.getRenderWidth(),h=engine.getRenderHeight(),x=sx*w/camState.w,y=sy*h/camState.h;
    const v=camera.getViewMatrix(),pr=camera.getProjectionMatrix();
    const a=Vector3.Unproject(new Vector3(x,y,0),w,h,Matrix.IdentityReadOnly,v,pr);
    const b=Vector3.Unproject(new Vector3(x,y,1),w,h,Matrix.IdentityReadOnly,v,pr);
    const k=-a.y/(b.y-a.y);
    return {x:(a.x+(b.x-a.x)*k)/S,y:(a.z+(b.z-a.z)*k)/S};
  }
  function destroy(){
    if(isDead)return;isDead=true;
    for(const c of Object.values(kits))c.dispose();
    scene.dispose();engine.dispose();
  }
  canvas.dataset.renderer='babylon-webgl2';
  return {paint,toWorld,destroy,kind:'babylon',ready:Promise.allSettled(loading)};
}
