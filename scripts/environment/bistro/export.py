import bpy,sys,pathlib,json,math,time
b=pathlib.Path(__file__).resolve().parent
out=b.parent.parent.parent/'public/assets/environment-bistro';out.mkdir(parents=True,exist_ok=True)
T=b/'web-textures'; source=b/'Bistro_v5_2';textures={p.stem.lower():p for p in T.iterdir() if p.is_file()}
g=json.loads((b/'qian-exterior.gltf').read_text())
reference={m['name'].lower():m for m in g['materials']}
def ref_image(m,key,slot=None):
 try:
  idx=m[key] if slot is None else m[key][slot]
  t=g['textures'][idx['index']]
  source=t.get('source',t.get('extensions',{}).get('KHR_texture_basisu',{}).get('source'))
  return pathlib.Path(g['images'][source]['uri']).stem.lower()
 except Exception:return None
def base(x):return x.rsplit('.',1)[0] if x.rsplit('.',1)[-1].isdigit() else x
imgs={}
def get(k,linear=False):
 if k not in textures:return None
 p=textures[k]; pair=(str(p),linear)
 if pair not in imgs:
  im=bpy.data.images.load(str(p),check_existing=True)
  im.colorspace_settings.name='Non-Color' if linear else 'sRGB';imgs[pair]=im
 return imgs[pair]
rows=[];missing=[]
for m in bpy.data.materials:
 n=m.name;name=base(n).lower()
 ref=reference.get(name,reference.get(n.lower(),{}))
 old=m.node_tree if m.use_nodes else None
 sourcepaths=[pathlib.Path(node.image.filepath).stem.lower() for node in old.nodes if node.type=='TEX_IMAGE' and node.image] if old else []
 def key(s):
  if s=='basecolor':
   q=ref_image(ref,'pbrMetallicRoughness','baseColorTexture')
  elif s=='normal':q=ref_image(ref,'normalTexture')
  elif s=='emissive':q=ref_image(ref,'emissiveTexture')
  else:
   q=next((p for p in sourcepaths if p.endswith('_specular')),None)
  return q or next((p for p in sourcepaths if p.endswith('_'+s)),None) or name+'_'+s
 m.use_nodes=True;nt=m.node_tree;nt.nodes.clear()
 bs=nt.nodes.new('ShaderNodeBsdfPrincipled');bs.location=(320,0);end=nt.nodes.new('ShaderNodeOutputMaterial');end.location=(700,0);nt.links.new(bs.outputs['BSDF'],end.inputs['Surface'])
 bs.inputs['Roughness'].default_value=.72;bs.inputs['Metallic'].default_value=0
 def tex(s,linear=False):
  k=key(s);im=get(k,linear)
  if im:
   x=nt.nodes.new('ShaderNodeTexImage');x.label=s;x.image=im;x.location=(-600,{'basecolor':420,'normal':-240,'specular':-20,'emissive':-650}[s]);return x
  if s=='basecolor':missing.append([n,k,sourcepaths])
  return None
 c=tex('basecolor');normal=tex('normal',True);orm=tex('specular',True);emit=tex('emissive')
 if c:
  nt.links.new(c.outputs['Color'],bs.inputs['Base Color'])
  if ref.get('alphaMode')=='MASK' or any(q in name for q in ('foliage','leaves','leaf','grass','ivy','flower','hedge','tree','fence','banner','netting')):
   m.surface_render_method='DITHERED';nt.links.new(c.outputs['Alpha'],bs.inputs['Alpha'])
  elif ref.get('alphaMode')=='BLEND' or ('glass' in name and 'fiberglass' not in name):
   m.surface_render_method='BLENDED';bs.inputs['Alpha'].default_value=.28;bs.inputs['Roughness'].default_value=.16
  elif ref.get('extensions',{}).get('KHR_materials_transmission',{}).get('transmissionFactor'):
   m.surface_render_method='BLENDED';bs.inputs['Alpha'].default_value=.34
 if normal:
  no=nt.nodes.new('ShaderNodeNormalMap');no.location=(-130,-250);nt.links.new(normal.outputs['Color'],no.inputs['Color']);nt.links.new(no.outputs['Normal'],bs.inputs['Normal'])
 if orm:
  sep=nt.nodes.new('ShaderNodeSeparateColor');sep.location=(-275,10);nt.links.new(orm.outputs['Color'],sep.inputs['Color']);nt.links.new(sep.outputs['Green'],bs.inputs['Roughness']);nt.links.new(sep.outputs['Blue'],bs.inputs['Metallic'])
 if emit:
  nt.links.new(emit.outputs['Color'],bs.inputs['Emission Color']);bs.inputs['Emission Strength'].default_value=.8
 m.use_backface_culling=not(ref.get('doubleSided') or any(q in name for q in ('foliage','leaf','leaves','grass','ivy','flower')))
 rows.append([n,key('basecolor'),key('normal'),key('specular'),key('emissive'),bool(c),bool(normal),bool(orm)])
(b/'materials.json').write_text(json.dumps({'materials':rows,'missingBase':missing},indent=2));print('MATERIALS',len(rows),'missing',len(missing),missing[:5],flush=True)
bpy.ops.wm.save_as_mainfile(filepath=str(b/'BistroExterior-web.blend'),compress=True)
print('EXPORT START',flush=True)
op=bpy.ops.export_scene.gltf
kwargs=dict(filepath=str(out/'bistro-exterior.glb'),export_format='GLB',export_apply=False,export_yup=True,export_lights=False,export_cameras=False,export_animations=False,export_draco_mesh_compression_enable=True,export_draco_mesh_compression_level=2,export_draco_position_quantization=14,export_draco_normal_quantization=10,export_draco_texcoord_quantization=12,export_image_format='AUTO',export_materials='EXPORT')
valid={p.identifier for p in op.get_rna_type().properties}
op(**{k:v for k,v in kwargs.items()if k in valid})
print('EXPORT DONE',(out/'bistro-exterior.glb').stat().st_size,flush=True)
