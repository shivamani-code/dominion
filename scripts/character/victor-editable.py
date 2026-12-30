import bpy
from pathlib import Path
p=Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(p/'public/assets/character/doom.glb'))
bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(p/'source/character/Victor_Game_Rig.blend'))
print('RIG_ACTIONS',[(a.name,list(a.frame_range)) for a in bpy.data.actions])

