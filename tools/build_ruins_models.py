"""Original models for Fog Lantern Ruins.
Run from project root: blender -b --python tools/build_ruins_models.py -- public/models
Coordinates use Blender -Y as front; articulated GLB node names are stable.
"""
import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector
from math import tau

out = Path(sys.argv[sys.argv.index("--")+1] if "--" in sys.argv else "public/models")
out.mkdir(parents=True,exist_ok=True)

def clean():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for data in (bpy.data.meshes,bpy.data.materials):
        for x in list(data):
            if x.users==0: data.remove(x)

def mat(name,hexv,metal=0,rough=.72,em=0):
    c=tuple(int(hexv[i:i+2],16)/255 for i in (0,2,4))
    c=tuple(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c)
    m=bpy.data.materials.new(name);m.diffuse_color=(*c,1);m.use_nodes=True
    p=m.node_tree.nodes.get("Principled BSDF");p.inputs['Base Color'].default_value=(*c,1)
    p.inputs['Roughness'].default_value=rough;p.inputs['Metallic'].default_value=metal
    if em:
        p.inputs['Emission Color'].default_value=(*c,1)
        p.inputs['Emission Strength'].default_value=em
    return m

def pivot(name,pos,p=None):
    ob=bpy.data.objects.new(name,None);bpy.context.collection.objects.link(ob);ob.parent=p;ob.location=pos
    return ob

def prepare(ob,n,m,p=None):
    ob.name=n;ob.parent=p;ob.data.materials.append(m)
    return ob

def mesh(n,vs,fs,m,p=None):
    me=bpy.data.meshes.new(n);me.from_pydata(vs,[],fs);me.validate();me.update()
    ob=bpy.data.objects.new(n,me);bpy.context.collection.objects.link(ob)
    return prepare(ob,n,m,p)

def box(n,loc,size,m,p=None, bevel=.025):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc);ob=bpy.context.object;ob.scale=size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        mod=ob.modifiers.new("Hand-cut chamfer","BEVEL");mod.width=bevel;mod.segments=1
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return prepare(ob,n,m,p)

def ico(n,loc,scale,m,p=None,sub=2):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub,radius=1,location=loc)
    ob=bpy.context.object;ob.scale=scale;return prepare(ob,n,m,p)

def beam(n,a,b,r1,r2,m,p=None,segments=8):
    v=Vector(b)-Vector(a)
    bpy.ops.mesh.primitive_cone_add(vertices=segments,radius1=r1,radius2=r2,depth=v.length,location=(Vector(a)+Vector(b))*.5)
    ob=bpy.context.object;ob.rotation_mode='QUATERNION';ob.rotation_quaternion=v.to_track_quat('Z','Y')
    return prepare(ob,n,m,p)

def ring(n,rings,sides,m,p=None,angle=.15):
    vs=[(math.cos(j*tau/sides+angle)*xr,math.sin(j*tau/sides+angle)*yr+y,z) for xr,yr,y,z in rings for j in range(sides)]
    fs=[tuple(reversed(range(sides)))]
    fs.extend(tuple([a*sides+j,a*sides+(j+1)%sides,(a+1)*sides+(j+1)%sides,(a+1)*sides+j]) for a in range(len(rings)-1) for j in range(sides))
    fs.append(tuple(range((len(rings)-1)*sides,len(rings)*sides)))
    return mesh(n,vs,fs,m,p)

def save(name):
    bpy.ops.export_scene.gltf(filepath=str(out/(name+".glb")),export_format='GLB',export_cameras=False,export_lights=False,export_animations=False,export_yup=True)

def adventurer():
    clean()
    charcoal=mat("Charcoal linen",'17272a');leather=mat("Oiled brown leather",'633c27');hide=mat("Rope-laced russet",'916451')
    moss=mat("Deep teal surcoat",'28575b');ochre=mat("Oxblood amber cloak",'977246');lining=mat("Cloak shading",'6b4c34')
    iron=mat("Slate-gunmetal",'587774',.45,.48);brass=mat("Pale bronze edge",'d2aa5d',.38,.48)
    silver=mat("Tempered blade",'b7d3cc',.71,.35);light=mat("Lantern honey flame",'ffbd57',0,.38,2.5)
    skin=mat("Face warm terra cotta",'b98263');eye=mat("Eyes",'423631');hood=mat("Mantle umber",'785638')
    r=pivot("keeper_root",(0,0,0))
    for s,label in ((-1,"L"),(1,"R")):
        leg=pivot("leg_"+label,(s*.19,0,.83),r)
        beam("Trouser", (0,0,.08),(s*.02,.04,-.38),.15,.11,charcoal,leg)
        beam("Gaiter calf",(s*.02,.04,-.31),(s*.02,-.01,-.69),.11,.085,leather,leg)
        box("Toe cap boot",(0,-.06,-.735),(.23,.36,.18),hide,leg,.05)
        box("Knee steel",(0,-.099,-.305),(.21,.12,.204),iron,leg)
        beam("Leather ankle strap",(s*.02,-.01,-.61),(s*.02,-.01,-.54),.100,.10,hide,leg)
        arm=pivot("arm_"+label,(s*.388,0,1.49),r)
        beam("Leather sleeve",(0,0,.028),(s*.11,-.015,-.37),.16,.105,moss,arm)
        ico("Forged shoulder shell",(.01*s,0,-.007),(.23,.19,.165),iron,arm)
        box("Brass shoulder tab",(.005*s,-.150,-.046),(.29,.09,.08),brass,arm)
        beam("Vambrace", (s*.12,-.021,-.29),(s*.11,-.10,-.63),.111,.083,leather,arm)
        beam("Forearm strap", (s*.11,-.074,-.54),(s*.11,-.077,-.47),.108,.108,brass,arm)
        ico("Gloved knuckles",(s*.10,-.112,-.643),(.085,.094,.10),hide,arm)
        if s==1:
            a=pivot("sword",(s*.11,-.13,-.62),arm);a.rotation_euler=(math.radians(38),0,math.radians(-17))
            beam("Wrapped sword grip",(0,.03,-.108),(0,.03,.13),.051,.048,charcoal,a)
            box("Sword cross guard",(0,.03,.134),(.32,.11,.065),brass,a)
            ico("Sword pommel",(0,.03,-.13),(.068,.064,.07),brass,a)
            vs=[(-.104,.03,.16),(-.088,.03,.68),(0,.03,.94),(.088,.03,.68),(.104,.03,.16),(0,-.022,.20),(0,-.007,.73),(0,.064,.20),(0,.061,.73)]
            fs=[(0,1,6,5),(1,2,6),(2,3,6),(3,4,5,6),(4,0,5),(0,7,8,1),(1,8,2),(2,8,3),(3,8,7,4),(4,7,0)]
            mesh("Faceted steel blade",vs,fs,silver,a)
        else:
            q=pivot("lantern",(s*.10,-.108,-.707),arm)
            beam("Lantern hanger",(0,0,.09),(0,0,-.06),.035,.036,brass,q)
            box("Cage top",(0,0,-.07),(.27,.27,.10),iron,q)
            box("Cage base",(0,0,-.35),(.28,.29,.075),brass,q)
            for a in (-1,1):
                for b in (-1,1):
                    beam("Lantern cage strut",(a*.105,b*.104,-.08),(a*.11,b*.11,-.31),.017,.023,brass,q,6)
            ico("Lantern flame",(0,0,-.208),(.090,.091,.133),light,q)
    ring("Layered leather cuirass",[(.275,.14,0,.76),(.29,.20,0,.90),(.29,.19,0,1.07),(.397,.221,0,1.44),(.27,.156,0,1.55)],10,moss,r)
    box("Front chest spaulder",(0,-.172,1.30),(.48,.16,.34),iron,r,.077)
    for s in (-1,1):
        beam("Diagonal cloak clasp",(s*.238,-.197,1.49),(-s*.017,-.25,1.146),.033,.028,leather,r,6)
        box("Clasp rivet",(s*.23,-.218,1.472),(.093,.045,.093),brass,r,.018)
    ring("Belt hide",[(.290,.207,0,.92),(.298,.216,0,.995)],10,leather,r)
    box("Seal buckle",(0,-.217,.961),(.20,.085,.121),brass,r)
    box("Pouch",( .304,-.01,.88),(.165,.21,.24),hide,r,.039)
    cape=pivot("cape",(0,.187,1.54),r)
    vs=[(-.33,-.036,0),(0,-.057,.05),(.33,-.035,0),(-.43,.103,-.35),(-.15,.059,-.40),(.14,.13,-.36),(.47,.06,-.38),(-.45,.20,-.79),(-.31,.124,-.93),(-.03,.22,-.85),(.20,.153,-.93),(.39,.20,-.75)]
    fs=[(0,3,4),(0,4,1),(1,4,5),(1,5,2),(2,5,6),(3,7,8,4),(4,8,9,5),(5,9,10,6),(6,10,11)]
    v=mesh("Folded expedition cloak",vs,fs,ochre,cape);v.data.materials.append(lining)
    for pol in v.data.polygons: pol.material_index=(pol.index in (2,5,7))
    m=v.modifiers.new("Wool thickness","SOLIDIFY");m.thickness=.022
    head=pivot("head",(0,-.025,1.594),r)
    ring("High layered hood",[(.14,.129,.010,.02),(.249,.218,.009,.115),(.244,.206,.018,.355),(.171,.147,.037,.463),(.075,.065,.072,.536)],8,hood,head)
    ico("Hood opening shadow",(0,-.172,.222),(.17,.096,.171),charcoal,head)
    ico("Keeper face",(0,-.223,.235),(.114,.067,.119),skin,head)
    for s in (-1,1):
        ico("Eye",(.043*s,-.279,.256),(.015,.011,.010),eye,head,1)
        beam("Hood rim",(s*.124,-.221,.13),(s*.125,-.208,.316),.023,.035,ochre,head,6)
    box("Lower face wrapping",(0,-.258,.173),(.166,.07,.080),charcoal,head,.020)
    save("lantern-keeper")

def warden():
    clean()
    deep=mat("Void cracks",'1d3034');basalt=mat("Green slate planes",'59736b');slate=mat("Blue-green granite",'41565a')
    moss=mat("Sunken jade",'688368');trim=mat("Tarnished brass armor",'a59062',.35,.6);ember=mat("Runic amber",'ff8f44',.08,.44,2.4)
    clay=mat("Silt bronze",'896d55',.25,.6); bone=mat("Pale calcite",'aebd95')
    r=pivot("warden_root",(0,0,0))
    for s,label in ((-1,"L"),(1,"R")):
        leg=pivot("leg_"+label,(s*.362,.07,1.04),r)
        ico("Wardstone thigh",(s*.034,.02,-.15),(.265,.300,.312),slate,leg,1)
        box("Split greave",(s*.042,-.056,-.515),(.39,.518,.704),basalt,leg,.110)
        ico("Obsidian knot",(s*.015,-.225,-.382),(.197,.104,.184),deep,leg,1)
        box("Ancient warden foot",(s*.03,-.222,-.87),(.50,.734,.32),slate,leg,.086)
        arm=pivot("arm_"+label,(s*.723,0,1.945),r)
        pauldron=ico("Jagged mantle plate",(s*.065,.02,.057),(.431,.398,.340),basalt,arm,1)
        pauldron.rotation_euler=(0,s*.24,s*.19)
        ico("Moss strata",(s*.119,-.016,.26),(.281,.25,.098),moss,arm,1)
        beam("Shoulder iron staple",(s*.23,-.22,.12),(s*.32,-.20,.38),.067,.055,trim,arm,6)
        beam("Gauntlet joint",(s*.15,0,-.17),(s*.36,-.014,-.52),.22,.183,deep,arm,7)
        ob=box("Heavy fractured bracer",(s*.39,-.129,-.65),(.47,.53,.555),basalt,arm,.103);ob.rotation_euler[1]=s*.23
        ob=box("Wrist seal",(s*.446,-.335,-.66),(.25,.078,.13),trim,arm,.042);ob.rotation_euler[1]=s*.27
        ico("Lightning fist",(s*.48,-.126,-.929),(.244,.257,.232),slate,arm,1)
        for k in range(3): ico("Finger segment",(s*.41+(k-1)*.151,-.288,-.968),(.085,.089,.103),bone,arm,1)
        if s==1:
            p=pivot("staff",(s*.49,-.25,-.93),arm)
            beam("Blackened basalt mace",(0,0,-.4),(0,.015,.746),.077,.077,clay,p,7)
            ico("War mace condensing crown",(0,0,.79),(.3,.39,.31),basalt,p,1)
            for j in range(5):
                a=j*tau/5
                beam("War mace prong",(.11*math.cos(a),.13*math.sin(a),.80),(.43*math.cos(a),.48*math.sin(a),.94),.130,.032,bone,p,5)
            ico("Mace center ember",(0,0,.91),(.202,.206,.17),ember,p,1)
    ring("Faceted warden torso",[(.39,.23,.025,.93),(.498,.34,.07,1.24),(.51,.40,.054,1.54),(.720,.398,.06,1.84),(.55,.319,.028,2.103)],8,slate,r)
    ring("Warden copper girdle",[(.438,.309,0,1.06),(.457,.328,0,1.179)],8,trim,r)
    ico("Guardian chest breastplate",(0,-.205,1.668),(.618,.245,.472),basalt,r,1)
    ico("Rift socket",(0,-.431,1.66),(.32,.100,.343),deep,r,1)
    ico("Lantern core",(0,-.491,1.663),(.198,.119,.27),ember,r,1)
    for s in (-1,1):
        beam("Core brass brace",(s*.187,-.46,1.552),(s*.29,-.412,1.87),.040,.053,trim,r,6)
    hd=pivot("head",(0,-.011,2.026),r)
    ring("Warden helm",[(.228,.193,0,0),(.339,.271,0,.152),(.359,.307,.05,.410),(.225,.16,.07,.574)],7,slate,hd)
    box("Obsidian face opening",(0,-.242,.266),(.438,.13,.243),deep,hd,.050)
    for s in (-1,1):
        ey=box("Glowing visor",(.121*s,-.321,.289),(.140,.042,.033),ember,hd,.012);ey.rotation_euler[1]=s*.14
        beam("Short twisted horn",(.234*s,.043,.429),(.373*s,.053,.696),.109,.066,bone,hd,6)
        beam("Long twisted horn",(.373*s,.053,.696),(.515*s,-.037,.789),.066,.005,bone,hd,6)
    save("ruin-warden")

def shade():
    clean();dark=mat('Shade chitin','2f4b4b');shell=mat('Tinted exoskeleton','426765');claw=mat('Chalk arm spikes','88b69f');eye=mat('Moth eyes','ffb261',0,.6,2)
    r=pivot("shade_root",(0,0,0))
    ico("Armored abdomen",(0,.212,.46),(.48,.54,.37),shell,r,2)
    ico("Abdomen ridges",(0,.433,.622),(.39,.25,.218),dark,r,1)
    hd=pivot("head",(0,-.26,.43),r)
    ico("Mask",(0,-.089,.029),(.36,.27,.249),dark,hd,2)
    for s in (-1,1):
        ico("Flame eye",(s*.111,-.321,.062),(.067,.039,.071),eye,hd,2)
        beam("Shell prong",(s*.194,-.153,.29),(s*.348,-.188,.52),.104,.012,claw,hd,5)
        for k in range(3):
            q=pivot(f"leg_{'L' if s<0 else 'R'}_{k}",(s*.214,(k-1)*.24,.446),r)
            beam("Upper claw",(0,0,0),(s*.33,.022,.12),.059,.045,shell,q,6)
            beam("Lower claw",(s*.33,.022,.12),(s*.51,.048,-.38),.049,.011,claw,q,6)
    save("river-shade")

def weaver():
    clean();body=mat('Spirit deep lavender','54476a');glass=mat('Cursed silk','866fa3',.15,.51);edge=mat('Eggshell copper','b8a387');light=mat('Spirit rune','ff7bde',0,.51,2)
    r=pivot("weaver_root",(0,0,0))
    ring("Mantle folds",[(.28,.25,.03,.145),(.52,.337,.04,.40),(.388,.37,.0,.864),(.233,.244,-.03,1.072)],8,body,r)
    ico("Weaver skull",(0,-.033,1.127),(.284,.28,.286),glass,r,1)
    ico("Masked eye chamber",(0,-.29,1.142),(.22,.107,.169),body,r,1)
    ico("Watcher eye",(0,-.364,1.163),(.081,.043,.083),light,r,2)
    for s in (-1,1):
        ar=pivot("arm_"+('L' if s<0 else 'R'),(s*.28,-.02,.87),r)
        beam("Silk mantle tendril",(0,0,.10),(s*.309,.057,-.23),.15,.10,glass,ar,6)
        beam("Silk cutting blade",(s*.309,.057,-.23),(s*.49,-.18,-.50),.10,.023,edge,ar,5)
        beam("Horn",(s*.145,.021,1.20),(s*.402,0,1.484),.09,.035,edge,r,6)
        ico("Suspended rune",(s*.557,-.15,.62),(.072,.072,.114),light,r,1)
    save("rune-weaver")

def charger():
    clean(); hide=mat('Charger moss hide','576c61');dark=mat('Fissured iron','32474a');bronze=mat('Burnt crest','a2744c',.20,.68);stone=mat('Antler calcite','c2b28a');ember=mat('Rage eyes','ff8059',0,.42,2)
    r=pivot('charger_root',(0,0,0))
    ico('Heavy haunch',(0,.24,.665),(.56,.725,.445),hide,r,2)
    ico('Shoulder armor',(0,-.235,.752),(.65,.493,.474),dark,r,1)
    hd=pivot('head',(0,-.452,.652),r)
    ico('Carved wedge face',(0,-.033,.012),(.432,.51,.332),bronze,hd,1)
    for s in (-1,1):
        ico('Red eye',(s*.229,-.426,.094),(.066,.054,.06),ember,hd,1)
        beam('Curved horn root',(s*.26,-.161,.13),(s*.42,-.484,.328),.117,.073,stone,hd,6)
        beam('Curved horn tip',(s*.42,-.484,.328),(s*.43,-.661,.423),.073,.006,stone,hd,6)
        for k in range(2):
            a=pivot(f"leg_{'L' if s<0 else 'R'}_{k}",(s*.34,(k-.5)*.72,.55),r)
            beam('Stalwart leg',(0,0,.041),(s*.106,.01,-.39),.144,.095,hide,a,6)
            box('Stone hoof',(s*.106,-.045,-.477),(.229,.305,.157),dark,a,.05)
    for j in range(5):
        beam('Raised tusk crest',(0,.53-j*.192,.98),(0,.65-j*.186,1.26+.09*math.cos(j)),.090,.010,stone,r,5)
    save("mire-charger")

for f in (adventurer,warden,shade,weaver,charger): f()
