"""Build private game derivative of the supplied Doom poster scene (never save the input).
Run: blender --background --disable-autoexec SOURCE.blend --python build.py
All output is confined to Doom Sandbox. Model convention: -Y forward in Blender, +Z forward in glTF."""
import bpy, math, json, struct, hashlib, os
import numpy as np
from pathlib import Path
from math import sin, cos, pi, radians, exp
from mathutils import Vector, Matrix, Quaternion, Euler
from mathutils.bvhtree import BVHTree
P=Path(__file__).resolve().parents[2]; src=P/'source/character'; public=P/'public/assets/character'; qa=P/'docs/character'
for d in (src,public,qa):d.mkdir(parents=True,exist_ok=True)
original=Path(bpy.data.filepath); original_hash=hashlib.sha256(original.read_bytes()).hexdigest()
scene=bpy.context.scene; scene.render.fps=30
# A portable PBR counterpart to the poster's Cycles node graphs. Adjusted for ambient browser lighting.
defs={'MAT_Fabric_Green':((.010,.043,.027),.04,.74,'weave'),'MAT_Fabric_Green_Dark':((.006,.027,.016),.03,.78,'weave'),
'MAT_Armor_GreenGrid':((.021,.067,.038),.40,.43,'greeniron'),'MAT_Body_DarkUnder':((.023,.028,.030),.12,.68,'weave'),
'MAT_Chainmail_Dark':((.022,.031,.034),.79,.47,'mail'),'MAT_Mask_Steel':((.33,.40,.41),.91,.25,'steel'),
'MAT_Steel_Clasp':((.38,.42,.39),.86,.27,'steel'),'MAT_Steel_Dark':((.09,.123,.131),.85,.30,'steel'),
'MAT_Strap_Trim':((.22,.156,.061),.64,.46,'steel'),'MAT_Belt_LeatherMetal':((.085,.052,.024),.47,.46,'leather'),
'MAT_Buckle_Dark':((.27,.285,.251),.62,.38,'steel'),'MAT_Leather_Glove':((.043,.037,.031),.15,.61,'leather'),
'MAT_VoidBlack':((.006,.010,.009),0,.98,'none'),'MAT_Cloth_Wrap_OliveTan':((.23,.196,.110),.06,.83,'weave'),
'Mantle_Gilt':((.31,.187,.052),.75,.37,'steel'),'Mantle_Embroidery':((.12,.181,.092),.20,.71,'weave'),
'Boot_Sole':((.021,.024,.022),.05,.86,'leather')}
mats={}; maps={}; pixsize=256
def mat(name):
 if name in mats:return mats[name]
 c,metal,rough,tex=defs.get(name,((.25,.25,.25),.15,.61,'none'))
 m=bpy.data.materials.new(name.removeprefix('MAT_')+'_Game');m.use_nodes=True;m.diffuse_color=(*c,1); b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*c,1);b.inputs['Metallic'].default_value=metal;b.inputs['Roughness'].default_value=rough
 if tex!='none':
  if tex not in maps:
   yy,xx=np.indices((pixsize,pixsize));u=xx/pixsize;v=yy/pixsize
   if tex=='weave': h=.15*np.sin(2*pi*16*u)*(.7+.3*np.cos(2*pi*8*v))+.15*np.sin(2*pi*16*v)*(.7-.3*np.cos(2*pi*8*u))
   elif tex=='mail': h=.65*np.cos(2*pi*(6*v+3*u))**10+.65*np.cos(2*pi*(6*v-3*u))**10
   elif tex=='leather': h=.12*np.sin(2*pi*(5*u+2*v)+np.sin(2*pi*6*v))+.06*np.cos(2*pi*13*u-2*pi*9*v)
   else:h=.03*np.cos(2*pi*(u+18*v))+.024*np.sin(2*pi*4*u)+.016*np.sin(2*pi*33*v)
   nx=(np.roll(h,1,axis=1)-np.roll(h,-1,axis=1))*1.2;ny=(np.roll(h,1,axis=0)-np.roll(h,-1,axis=0))*1.2
   nz=np.ones_like(nx); n=np.sqrt(nx*nx+ny*ny+nz*nz); data=np.stack((nx/n*.5+.5,ny/n*.5+.5,nz/n*.5+.5,np.ones_like(nx)),axis=-1).astype(np.float32)
   im=bpy.data.images.new('Local_'+tex+'_Normal',width=pixsize,height=pixsize,alpha=False);im.colorspace_settings.name='Non-Color';im.pixels.foreach_set(data.ravel());im.pack();maps[tex]=im
  nt=m.node_tree; t=nt.nodes.new('ShaderNodeTexImage');t.image=maps[tex]; nm=nt.nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.40 if tex!='mail' else .68
  nt.links.new(t.outputs['Color'],nm.inputs['Color']);nt.links.new(nm.outputs['Normal'],b.inputs['Normal'])
 mats[name]=m;return m
# Freeze the silhouette in world coordinates while retaining all source components in the .blend.
col=bpy.data.collections.new('GAME_Character');scene.collection.children.link(col); entries=[]
def setupmesh(name,me,material_name):
 o=bpy.data.objects.new(name,me);col.objects.link(o);me.materials.clear();me.materials.append(mat(material_name))
 for poly in me.polygons:poly.material_index=0
 # Meter-scaled box UVs retain a consistent weave/metal grain scale on every separate plate.
 uv=me.uv_layers.active or me.uv_layers.new(name='GameUV')
 for poly in me.polygons:
  normal=poly.normal; axis=max(range(3),key=lambda j:abs(normal[j]))
  a,b=((1,2),(0,2),(0,1))[axis]
  for li in poly.loop_indices:
   v=me.vertices[me.loops[li].vertex_index].co;uv.data[li].uv=(v[a]*3.0,v[b]*3.0)
 entries.append(o);return o
orig_objs=list(scene.objects); deps=bpy.context.evaluated_depsgraph_get()
for o in orig_objs:
 if o.type!='MESH' or o.hide_render or o.name in {'Cube','DOOM_Backdrop_Haze'}:continue
 # 4k source vertices already describe the metal face; skipping its extra subdivision saves most of the game mesh.
 for mod in o.modifiers:
  if mod.type=='SUBSURF':mod.levels=0 if o.name in {'DOOM_Mask','DOOM_Cape','DOOM_Hood','DOOM_WaistFlap_Main'} else min(mod.levels,1)
  if mod.type=='BEVEL':mod.segments=1
 deps.update();ev=o.evaluated_get(deps);me=bpy.data.meshes.new_from_object(ev,depsgraph=deps);me.transform(o.matrix_world);me.update()
 setupmesh(o.name+'_Game',me,o.data.materials[0].name if len(o.data.materials) else 'MAT_Body_DarkUnder')
for o in orig_objs:bpy.data.objects.remove(o,do_unlink=True)
# Joints fitted to the asymmetric stance, anatomical right is image-left.
sides={'R':(-1,(-.108,-.008,1.025),(-.157,-.137,.595),(-.168,-.080,.145),(-.235,.024,1.58),(-.323,.006,1.245),(-.338,-.028,.963)), 'L':(1,(.104,.048,1.025),(.153,.085,.56),(.140,.173,.144),(.208,.016,1.603),(.330,-.016,1.303),(.337,-.126,1.082))}
def new_geom(name,verts,faces,material,smooth=True):
 me=bpy.data.meshes.new(name+'_geometry');me.from_pydata(verts,[],faces);me.update()
 if smooth:
  for p in me.polygons:p.use_smooth=True
 return setupmesh(name,me,material)
def rings(name,rings,material,steps=16):
 # ring tuple x,y,z,radius x,radius y
 vs=[]; fs=[]
 for x,y,z,rx,ry in rings:
  vs.extend([(x+rx*cos(i*2*pi/steps),y+ry*sin(i*2*pi/steps),z) for i in range(steps)])
 for j in range(len(rings)-1):
  for i in range(steps):fs.append((j*steps+i,j*steps+(i+1)%steps,(j+1)*steps+(i+1)%steps,(j+1)*steps+i))
 fs.extend([tuple(reversed(range(steps))),tuple((len(rings)-1)*steps+i for i in range(steps))]);return new_geom(name,vs,fs,material)
for side,(sg,h,k,a,sh,e,w) in sides.items():
 x,y,z=a
 rings('Boot_'+side,[(x,y-.054,.022,.065,.143),(x,y-.060,.046,.077,.158),(x,y-.054,.081,.076,.154),(x,y-.024,.126,.071,.112),(x,y,.170,.065,.075),(x,y+.004,.228,.065,.074)],'MAT_Leather_Glove',20)
 rings('Sole_'+side,[(x,y-.057,0,.068,.148),(x,y-.061,.013,.078,.159),(x,y-.060,.033,.079,.159),(x,y-.055,.040,.073,.150)],'Boot_Sole',20)
 rings('Toecap_'+side,[(x,y-.136,.052,.069,.082),(x,y-.139,.066,.072,.080),(x,y-.128,.080,.068,.076),(x,y-.127,.093,.051,.060)],'MAT_Steel_Dark',20)
 # Sculpted shin shell and articulated ridges fill the uncaptured rear leg.
 for i in range(3):
  z=.152+i*.061;t=(z-a[2])/(k[2]-a[2]);sx=(1-t)*x+t*k[0];sy=(1-t)*y+t*k[1]
  rings('BootRidge%d_'%i+side,[(sx,sy,z,.068,.076),(sx,sy,z+.012,.073,.079),(sx,sy,z+.022,.071,.077)],'MAT_Steel_Dark')
 # Tapered, faceted plate only on the missing leg; retain existing poster greave.
 if side=='L':
  rings('ShinPlate_'+side,[(x,y,.231,.063,.076),(x+.004,y-.014,.30,.065,.081),(k[0],k[1]+.009,.46,.084,.097),(k[0],k[1],.534,.083,.094),(k[0],k[1],.55,.071,.087)],'MAT_Steel_Dark',12)
# In-world rear heraldry, embossed on the actual cape instead of a hovering planar emblem.
cape=next(o for o in entries if o.name=='DOOM_Cape_Game'); bv=BVHTree.FromPolygons([v.co for v in cape.data.vertices],[p.vertices[:] for p in cape.data.polygons])
def curve_points(points,thick,idx,material):
 verts=[];faces=[]
 for (x1,z1),(x2,z2) in zip(points,points[1:]):
  dx=x2-x1; dz=z2-z1; ell=math.hypot(dx,dz); count=max(4,int(ell/.012));old=None
  for j in range(count+1):
   t=j/count;x=x1+t*dx;z=z1+t*dz;row=[]
   for a in (-1,1):
    xx=x+a*(-dz/ell)*thick*.5;zz=z+a*(dx/ell)*thick*.5
    loc,no,_,_=bv.ray_cast(Vector((xx,2.,zz)),Vector((0,-1,0)),3.)
    if loc is None:break
    row.append((xx,loc.y+.003,zz))
   if len(row)!=2:old=None;continue
   k=len(verts);verts.extend(row)
   if old is not None:faces.append((old,k,k+1,old+1))
   old=k
 if faces:new_geom('MantleFiligree_'+str(idx),verts,faces,material,False)
# Elongated kite shield with double border and an angular storm device at its center.
for idx,(wid,top,low) in enumerate([(.190,1.353,.901),(.167,1.33,.934)]):
 curve_points([(0,top),(-wid,top-.064),(-wid*.80,top-.246),(0,low),(wid*.80,top-.246),(wid,top-.064),(0,top)],.012 if idx==0 else .006,idx,'Mantle_Embroidery' if idx==0 else 'Mantle_Gilt')
curve_points([(-.082,1.183),(-.014,1.264),(-.024,1.180),(.081,1.228),(.009,1.088),(.067,1.101),(-.024,.997),(-.008,1.083),(-.067,1.065),(-.017,1.166),(-.082,1.183)],.011,2,'Mantle_Gilt')
# Armature plus localized, normalized skinning (armor rigid; sleeves, legs, mantle deform smoothly).
data=bpy.data.armatures.new('Doom_Game_Skeleton');rig=bpy.data.objects.new('DoomRig',data);col.objects.link(rig);bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
def bone(n,h,t,parent=None):
 b=data.edit_bones.new(n);b.head=h;b.tail=t
 if parent:b.parent=data.edit_bones[parent]
 return b
bone('Root',(0,0,0),(0,0,.12));bone('Pelvis',(0,.02,1.005),(0,.014,1.178),'Root');bone('Spine',(0,.014,1.178),(-.012,.017,1.421),'Pelvis');bone('Chest',(-.012,.017,1.421),(-.012,.018,1.617),'Spine');bone('Head',(-.025,.005,1.635),(-.026,.014,1.92),'Chest')
bone('MantleA',(0,.117,1.556),(0,.17,1.155),'Chest');bone('MantleB',(0,.17,1.155),(0,.222,.737),'MantleA');bone('MantleC',(0,.222,.737),(0,.246,.31),'MantleB');bone('Tabard',(0,-.132,1.162),(0,-.145,.855),'Pelvis')
for side,(sg,h,k,a,sh,e,w) in sides.items():
 bone('Thigh.'+side,h,k,'Pelvis');bone('Shin.'+side,k,a,'Thigh.'+side);bone('Foot.'+side,a,(a[0],a[1]-.186,.058),'Shin.'+side)
 bone('Clavicle.'+side,(-.012,.012,1.571),sh,'Chest');bone('Arm.'+side,sh,e,'Clavicle.'+side);bone('Forearm.'+side,e,w,'Arm.'+side);bone('Hand.'+side,w,(w[0],w[1]-.051,w[2]-.10),'Forearm.'+side)
bpy.ops.object.mode_set(mode='OBJECT')
def between(z,mid,width,low,high):
 t=max(0,min(1,(z-mid+width*.5)/width));t=t*t*(3-2*t);return {low:1-t,high:t}
def skin(o,v):
 n=o.name.replace('_Game',''); z=v.z;side='R' if 'ImgL' in n else 'L' if 'ImgR' in n else n.rsplit('_',1)[-1]
 if 'Cape' in n or 'MantleFiligree' in n:
  if z>1.43:return between(z,1.51,.16,'MantleA','Chest')
  return between(z,1.18,.30,'MantleB','MantleA') if z>.94 else between(z,.753,.36,'MantleC','MantleB')
 if 'Leg_' in n:return between(z,sides[side][2][2],.14,'Shin.'+side,'Thigh.'+side)
 if n.startswith(('Boot_','Sole_','Toecap_')):return {'Foot.'+side:1}
 if n.startswith(('BootRidge','ShinPlate')) or 'Greave' in n:return {'Shin.'+side:1}
 if 'Sleeve' in n:return between(z,sides[side][5][2],.135,'Forearm.'+side,'Arm.'+side)
 if 'Bracer' in n:return {'Forearm.'+side:1}
 if 'Fist' in n:return {'Hand.'+side:1}
 if 'Pauldron' in n or 'ClothWrap' in n:return {'Arm.'+side:1}
 if 'Mask' in n or 'InnerSkull' in n or 'Hood' in n:return {'Head':1}
 if 'Belt' in n:return {'Pelvis':1}
 if 'WaistFlap' in n or 'HangingStrap' in n:return between(z,1.133,.09,'Tabard','Pelvis')
 if 'Torso' in n:
  return between(z,1.40,.15,'Spine','Chest') if z>1.27 else between(z,1.165,.135,'Pelvis','Spine')
 return {'Chest':1}
for o in entries:
 groups={}
 for v in o.data.vertices:
  for name,w in skin(o,v.co).items():
   if w<.00001:continue
   if name not in groups:groups[name]=o.vertex_groups.new(name=name)
   groups[name].add([v.index],w,'REPLACE')
 mod=o.modifiers.new('Game Skin','ARMATURE');mod.object=rig;o.parent=rig
D=pi/180
def build_action(title,duration,step):
 act=bpy.data.actions.new(title);act.use_fake_user=True;rig.animation_data_create();rig.animation_data.action=act
 for fr in list(range(0,duration+1,step))+([duration] if duration%step else []):
  t=fr/duration;tau=t*2*pi;v={};pos=(0,0,0)
  if title=='Idle':
   breath=sin(tau); twist=sin(tau-.45);v={'Spine':(1.4+.8*breath,0,1.5*twist),'Chest':(-.9-.65*breath,.6*twist,-1.2*twist),'Head':(-1.1,1.2*twist,-1.6*twist),'MantleA':(-2-1.1*breath,0,0),'MantleB':(-1.2-.8*sin(tau-.6),.55*twist,0),'MantleC':(-1.1-1.0*sin(tau-.9),.6*twist,0),'Tabard':(1.5+1.1*breath,0,0)}
   for side,(sg,*_) in sides.items():v['Arm.'+side]=(-4-breath*.6,sg*4,sg*.7*twist);v['Forearm.'+side]=(-9-1.4*breath,0,0)
  elif title=='Run':
   c=cos(tau);sn=sin(tau);pos=(.018*sn,0,.032*(1-cos(2*tau))*.5)
   v={'Pelvis':(1,2.7*sn,-5.2*c),'Spine':(11,-2.1*sn,7*c),'Chest':(3.5,-1.4*sn,6*c),'Head':(-11.2,.9*sn,-7*c),'MantleA':(17+2*sin(2*tau),0,0),'MantleB':(11+2*sin(2*tau-.65),3*sn,0),'MantleC':(10+4*sin(2*tau-1),3*sin(tau-.6),0),'Tabard':(-8+6*cos(2*tau),2*sn,0)}
   for side,(sg,*_) in sides.items():
    phase=tau if side=='L' else tau+pi; c1=cos(phase);s1=sin(phase)
    v['Thigh.'+side]=(-29*c1-9,sg*1.5,sg*1.5);v['Shin.'+side]=(11+49*max(0,s1)**1.3+9*max(0,-c1),0,0);pass
    v['Foot.'+side]=(-12+11*c1-13*max(0,s1),0,0);v['Arm.'+side]=(21*c1-6,sg*5,0);v['Forearm.'+side]=(-39-12*c1,0,0)
  elif title=='Fly':
   b=sin(tau);pos=(0,0,.018*b);v={'Spine':(13,0,0),'Chest':(4,0,-2),'Head':(-16,0,2),'MantleA':(30+2*b,0,0),'MantleB':(25+3*sin(tau-.4),0,0),'MantleC':(12+5*sin(tau-.8),2*b,0),'Tabard':(-13-3*b,0,0)}
   for side,(sg,*_) in sides.items():
    v['Arm.'+side]=(-61 if side=='R' else 12,sg*(10 if side=='R' else 12),0);v['Forearm.'+side]=(-25 if side=='R' else -13,0,0);v['Thigh.'+side]=(-6 if side=='L' else -18,sg*2,0);v['Shin.'+side]=(29 if side=='L' else 48,0,0);v['Foot.'+side]=(14,0,0)
  else:
   # Three beats: coil, sharp release, weighted recovery. Non-looping gameplay cast.
   keys=[(0,0,0),(.23,1,0),(.34,.3,.38),(.43,0,1),(.59,0,.94),(.76,0,.50),(1,0,0)]
   for (a,co1,ex1),(b,co2,ex2) in zip(keys,keys[1:]):
    if t<=b+1.e-6:break
   f=max(0,min(1,(t-a)/(b-a)));f=f*f*(3-2*f);c=co1*(1-f)+co2*f;e=ex1*(1-f)+ex2*f
   pos=(.029*c,-.040*e,-.041*c);v={'Pelvis':(-3*c+3*e,0,-9*c+4*e),'Spine':(-4*c+8*e,3*c,-13*c+15*e),'Chest':(-2*c+3*e,0,-8*c+9*e),'Head':(2*c-6*e,0,21*c-18*e),'Arm.R':(-5+22*c-80*e,-5-18*c+3*e,0),'Forearm.R':(-10-74*c+2*e,0,0),'Hand.R':(0,5*e,0),'Arm.L':(-5-19*c+9*e,6+9*e,0),'Forearm.L':(-10-34*c-25*e,0,0),'Thigh.L':(-7*c-4*e,0,0),'Shin.L':(12*c,0,0),'Thigh.R':(-8*c+5*e,0,0),'Shin.R':(12*c+5*e,0,0),'MantleA':(6*c+8*e,2*e,0),'MantleB':(3*c+12*e,2*e,0),'MantleC':(1*c+10*e,4*e,0),'Tabard':(-3*c-8*e,0,0)}
  for b in rig.pose.bones:
   basis=b.bone.matrix_local.to_quaternion()
   q=Euler(tuple(j*D for j in v.get(b.name,(0,0,0))),'XYZ').to_quaternion()
   b.rotation_mode='QUATERNION';b.rotation_quaternion=basis.inverted()@q@basis;b.keyframe_insert('rotation_quaternion',frame=fr+1,group=b.name)
   if b.name=='Root':b.location=basis.inverted()@Vector(pos);b.keyframe_insert('location',frame=fr+1,group=b.name)
 return act
# Bake short-range ambient creases into mesh colors. Uses evaluated original geometry,
# not a view-dependent painted light; silhouettes, joints, and authored animation remain unchanged.
av=[];af=[]
for o in entries:
 off=len(av);av.extend(v.co.copy() for v in o.data.vertices);af.extend(tuple(off+j for j in pol.vertices) for pol in o.data.polygons)
ao_bvh=BVHTree.FromPolygons(av,af)
for o in entries:
 me=o.data;name=o.name;weights=me.color_attributes.new(name='SeamPatina',type='BYTE_COLOR',domain='POINT');me.color_attributes.active_color=weights
 for v in me.vertices:
  n=v.normal.normalized();u=n.cross(Vector((0,0,1)) if abs(n.z)<.89 else Vector((1,0,0))).normalized();w=n.cross(u);origin=v.co+n*.0025
  occ=0.; valid=0
  for dx,dy,dz in [(0,0,1),(.75,0,.66),(-.75,0,.66),(0,.75,.66),(0,-.75,.66),(.5,.5,.71),(-.5,-.5,.71)]:
   _,_,idx,dist=ao_bvh.ray_cast(origin,n*dz+u*dx+w*dy,.17)
   if idx is not None:occ+=(1-dist/.17)**1.6
   valid+=1
  shade=max(.25,1-.92*occ/valid)
  # Deep, lined hood underside and neck cavity are distinctly darker in the supplied artwork.
  if ('Hood' in name or 'Cape' in name) and v.co.z>1.68 and n.dot(Vector((v.co.x,v.co.y+.007,0)))<-.018:shade*=.57
  weights.data[v.index].color=(shade,shade,shade,1)
for m in mats.values():
 nt=m.node_tree;b=nt.nodes.get('Principled BSDF');c=b.inputs['Base Color'].default_value[:];vc=nt.nodes.new('ShaderNodeVertexColor');vc.layer_name='SeamPatina';mx=nt.nodes.new('ShaderNodeMixRGB');mx.blend_type='MULTIPLY';mx.inputs[0].default_value=1.;mx.inputs[1].default_value=c;nt.links.new(vc.outputs['Color'],mx.inputs[2]);nt.links.new(mx.outputs['Color'],b.inputs['Base Color'])

acts=[build_action('Idle',84,6),build_action('Run',24,2),build_action('Fly',66,6),build_action('Cast',30,1)]
rig.animation_data.action=acts[0];scene.frame_start=1;scene.frame_end=85;scene.frame_set(1)
# Preserve source collection separation in the editable art file; simplify delivery into one skinned mesh.
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(src/'Doom_Game_Rig.blend'))
bpy.ops.object.select_all(action='DESELECT');[o.select_set(True) for o in entries];bpy.context.view_layer.objects.active=entries[0];bpy.ops.object.join();hero=bpy.context.active_object;hero.name='Doom_ArmorAndMantle'
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.quads_convert_to_tris(quad_method='BEAUTY',ngon_method='BEAUTY');bpy.ops.object.mode_set(mode='OBJECT')
world=hero.matrix_world.copy();hero.parent=None;hero.matrix_world=world
rig.select_set(True);rig.animation_data.action=None;scene.frame_set(1)
# The editable Blender shader multiplies vertex AO; glTF expresses that multiplication natively
# as COLOR_0 times material.baseColorFactor. Keep both, without baking grayscale or relying on nodes.
for name,m in mats.items():
 nt=m.node_tree;b=nt.nodes.get('Principled BSDF');bc=b.inputs['Base Color']
 for l in list(bc.links):nt.links.remove(l)
 bc.default_value=(*defs.get(name,((.25,.25,.25),0,0,''))[0],1)
bpy.ops.export_scene.gltf(filepath=str(public/'doom.glb'),export_format='GLB',use_selection=True,export_yup=True,export_vertex_color='ACTIVE',export_tangents=True,export_animations=True,export_animation_mode='ACTIONS',export_anim_single_armature=True,export_skins=True,export_force_sampling=True,export_anim_slide_to_zero=True,export_cameras=False,export_lights=False,export_extras=False)
g=(public/'doom.glb').read_bytes();jl=struct.unpack_from('<I',g,12)[0];j=json.loads(g[20:20+jl]);tri=sum(j['accessors'][pr['indices']]['count']//3 for mesh in j['meshes'] for pr in mesh['primitives']);report={'source':str(original),'source_sha256_pre':original_hash,'source_sha256_post':hashlib.sha256(original.read_bytes()).hexdigest(),'export_size_bytes':len(g),'gltf_triangles':tri,'draw_primitives':sum(len(i['primitives']) for i in j['meshes']),'joints':[len(sk['joints']) for sk in j['skins']],'clips':[(x.get('name'),len(x['channels'])) for x in j['animations']],'embedded_images':len(j.get('images',[])),'assembled_parts':len(entries),'source_rig':None,'added':'Purpose-fit 23-bone armature, soft skinning on limbs and cloth, rigid armor, fitted greaves/boots/soles, embossed rear heraldry, four authored in-place animations and portable material normal atlas tiles.'}
(qa/'asset-report.json').write_text(json.dumps(report,indent=2));print('EXPORT_CHECK',report)





