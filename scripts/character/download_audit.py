import bpy, json
from mathutils import Vector
from pathlib import Path
p=Path(__file__).resolve().parents[2]; b=p/'docs/character'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r'C:\drive D\pkb\victor_von_doom.glb')
allm=[o for o in bpy.context.scene.objects if o.type=='MESH'];rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
def vec(v):return [round(x,4) for x in v]
def bounds(os):
 vs=[o.matrix_world@Vector(v) for o in os for v in o.bound_box];return [vec(Vector([min(x[i] for x in vs) for i in range(3)])),vec(Vector([max(x[i] for x in vs) for i in range(3)]))]
out={'rig':rig.name,'matrix':str(rig.matrix_world),'bounds':bounds(allm),'meshes':[{'name':o.name,'vertices':len(o.data.vertices),'bounds':bounds([o]),'groups':len(o.vertex_groups),'mat':[m.name for m in o.data.materials]} for o in allm],'bones':[{'n':z.name,'p':z.parent.name if z.parent else None,'head':vec(rig.matrix_world@z.head_local),'tail':vec(rig.matrix_world@z.tail_local)} for z in rig.data.bones],'images':[(im.name,list(im.size)) for im in bpy.data.images]}
(b/'download-audit.json').write_text(json.dumps(out,indent=2))
print('MESHES',out['meshes'])
print('BOUNDS',out['bounds'])

