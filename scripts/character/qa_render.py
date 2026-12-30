import bpy, math, pathlib, json
from mathutils import Vector
from pathlib import Path
P=Path(__file__).resolve().parents[2];qa=P/'docs/character'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(P/'public/assets/character/doom.glb'))
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
print('ACTLIST',[(a.name,list(a.frame_range),len(a.slots)) for a in bpy.data.actions],[(t.name,t.mute) for t in rig.animation_data.nla_tracks])
for tr in rig.animation_data.nla_tracks: tr.mute=True
scene=bpy.context.scene
scene.render.engine='CYCLES';scene.cycles.samples=7;scene.cycles.use_denoising=True
scene.render.resolution_x=380;scene.render.resolution_y=480;scene.render.resolution_percentage=100
scene.world=bpy.data.worlds.new('Softbox ambient');scene.world.use_nodes=True
scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.32,.37,.42,1);scene.world.node_tree.nodes['Background'].inputs[1].default_value=.6
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.08));pl=bpy.context.object
mat=bpy.data.materials.new('Slate floor');mat.diffuse_color=(.054,.072,.081,1);pl.data.materials.append(mat)
def lamp(name,loc,color,energy,size):
 ld=bpy.data.lights.new(name,'AREA');ld.energy=energy;ld.shape='DISK';ld.size=size;ld.color=color;o=bpy.data.objects.new(name,ld);scene.collection.objects.link(o);o.location=loc;o.rotation_euler=(Vector((0,0,1.05))-o.location).to_track_quat('-Z','Y').to_euler()
lamp('Key',(-2.0,-3.0,4.0),(1,.91,.75),460,3.0);lamp('Fill',(2.2,-1.5,2.2),(.63,.85,1),260,2.1);lamp('Rim',(.4,2.1,3.3),(.97,.84,.52),430,1.6)
camera=bpy.data.objects.new('QA_Orthographic',bpy.data.cameras.new('QA_Orthographic'));scene.collection.objects.link(camera);scene.camera=camera;camera.data.type='ORTHO';camera.data.ortho_scale=2.36
poses=[('Idle',1,(.42,-3.80,1.62),'idle-front'),('Idle',1,(-.6,3.85,1.65),'idle-back'),('Run',8,(-3.3,-2.3,1.65),'run-contact'),('Cast',14,(-2.55,-3.1,1.65),'cast-release'),('Fly',13,(3,-2.1,1.45),'flight')]
for clip,frame,cam,out in poses:
 action=next(a for a in bpy.data.actions if a.name.split('_')[0]==clip or a.name.startswith(clip))
 rig.animation_data.action=action
 if len(action.slots):rig.animation_data.action_slot=action.slots[0]
 scene.frame_set(frame);camera.location=cam;camera.rotation_euler=(Vector((0,0,.99))-camera.location).to_track_quat('-Z','Y').to_euler();scene.render.filepath=str(qa/(out+'.png'));bpy.ops.render.render(write_still=True)

