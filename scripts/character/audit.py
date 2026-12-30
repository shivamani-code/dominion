import bpy
from mathutils import Vector
for o in bpy.context.scene.objects:
 if o.type not in {'MESH','CURVE'}: continue
 ps=[o.matrix_world@Vector(v) for v in o.bound_box]
 low=tuple(round(min(p[i] for p in ps),3) for i in range(3)); hi=tuple(round(max(p[i] for p in ps),3) for i in range(3))
 print(o.type,o.name, low,hi,[x.name for x in o.data.materials if x], o.hide_render)
