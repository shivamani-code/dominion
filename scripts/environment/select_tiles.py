from plateau_source import *
from pathlib import Path
import re
p=cache/'tiles';p.mkdir(exist_ok=True)
ids=[94,187,197,233,254,277,302,311,317,324,325,326,328,403,404,406,408,410,411,116,129,136,179,270]
fn=[]
tree=json.loads(entry(RRS[0]));stack=[tree['root']];regions={}
while stack:
 n=stack.pop();stack.extend(n.get('children',[]))
 if 'content'in n: regions[n['content']['uri'].rsplit('/',1)[-1]]=n['content']['boundingVolume']['region']
for rr in RRS[1:]:
 name=rr[0].split('/')[-1]; i=int(name[4:-5]);
 if i not in ids:continue
 f,b,g,bin=tile(entry(rr)); center=g['extensions']['CESIUM_RTC']['center'];row={'tile':i,'center':center,'region':regions[name],'features':b['gml_id'],'height':b.get('bldg:measuredHeight'),'prims':[]}
 for j,prim in enumerate(g['meshes'][0]['primitives']):
  ext=prim.get('extensions',{}).get('KHR_draco_mesh_compression')
  if not ext: continue
  vv=g['bufferViews'][ext['bufferView']]; pos=vv.get('byteOffset',0);drc=p/f'{i}-{j}.drc';drc.write_bytes(bin[pos:pos+vv['byteLength']])
  row['prims'].append({'name':drc.name,'attrs':ext['attributes'],'mat':prim.get('material',0),'textured':'TEXCOORD_0'in ext['attributes']})
 if g.get('images'):
  v=g['bufferViews'][g['images'][0]['bufferView']];pos=v.get('byteOffset',0);(p/f'{i}.webp').write_bytes(bin[pos:pos+v['byteLength']])
 fn.append(row)
(p/'catalogue.json').write_text(json.dumps(fn,ensure_ascii=True));print('tiles',len(fn))
