import bpy, json, pathlib, sys, math
from mathutils import Vector
root=pathlib.Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
source=root/'Bistro_v5_2'/'BistroExterior.fbx'
bpy.ops.import_scene.fbx(filepath=str(source),use_image_search=False,ignore_leaf_bones=True,use_custom_normals=True)
mesh=[o for o in bpy.context.scene.objects if o.type=='MESH']
def bounds(o):
 a=[o.matrix_world@Vector(v) for v in o.bound_box]
 return [[round(min(v[i] for v in a),4) for i in range(3)],[round(max(v[i] for v in a),4) for i in range(3)]]
rows=[{'name':o.name,'mesh':o.data.name,'verts':len(o.data.vertices),'faces':len(o.data.polygons),'bounds':bounds(o),'mats':[sl.material.name if sl.material else '' for sl in o.material_slots]} for o in mesh]
mats=[]
for m in bpy.data.materials:
 mats.append({'name':m.name,'nodes':[dict(name=n.name,type=n.type,img=(n.image.name,n.image.filepath) if n.type=='TEX_IMAGE' and n.image else None)for n in m.node_tree.nodes] if m.node_tree else []})
p={'objects':rows,'materials':mats,'bounds':[[min(r['bounds'][0][i] for r in rows)for i in range(3)],[max(r['bounds'][1][i] for r in rows)for i in range(3)]]}
(root/'scene-audit.json').write_text(json.dumps(p,indent=1))
print('AUDIT',len(rows),sum(r['faces'] for r in rows),p['bounds'],len(mats),flush=True)
# retain camera-free source scene as editable intermediate
for o in list(bpy.context.scene.objects):
 if o.type in ('LIGHT','CAMERA'):bpy.data.objects.remove(o,do_unlink=True)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'BistroExterior-imported.blend'))
