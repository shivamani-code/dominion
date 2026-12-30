"""Rasterize emissive masks ONLY from actual untextured pane primitive UV islands.
No wall/façade pixels, no original asset edits. Output is an approximate occupied
window card where no source interior geometry exists (MI_Glass_Apartment04).
"""
import json,math,sys,hashlib
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
asset=Path('public/assets/environment-town10/town10-v6.gltf');g=json.loads(asset.read_text(encoding='utf-8'));blob=(asset.parent/g['buffers'][0]['uri']).read_bytes();out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
types={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}
def arr(i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];dtype=np.dtype(types[a['componentType']]);n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']];stride=v.get('byteStride',n*dtype.itemsize)
 return np.ndarray((a['count'],n),dtype,buffer=blob,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(stride,dtype.itemsize))
idx=[i for i,m in enumerate(g['materials']) if m['name']=='MI_Glass_Apartment04'][0]
img=Image.new('RGB',(512,512),(0,0,0));d=ImageDraw.Draw(img);island_count=0
seen=set()
for mesh in g['meshes']:
 for p in mesh['primitives']:
  if p['material']!=idx or 'TEXCOORD_0' not in p['attributes']:continue
  key=(p['attributes']['TEXCOORD_0'],p['indices'])
  if key in seen:continue
  seen.add(key);uv=arr(key[0]).astype('f');indices=arr(key[1]).reshape(-1,3)
  # Shared UV vertices within a triangle-connected pane island. UV-overlap from
  # repeated authored modules is intentionally reused within its atlas.
  parent=list(range(len(uv)));same={}
  def find(x):
   while parent[x]!=x:parent[x]=parent[parent[x]];x=parent[x]
   return x
  def union(a,b):
   a,b=find(int(a)),find(int(b))
   if a!=b:parent[b]=a
  for i,xy in enumerate(uv):
   v=tuple(np.round(xy,4))
   if v in same:union(i,same[v])
   else:same[v]=i
  for tri in indices:union(tri[0],tri[1]);union(tri[0],tri[2])
  groups={}
  for tri in indices:groups.setdefault(find(int(tri[0])),[]).append(uv[tri])
  for triangles in groups.values():
   coords=np.concatenate(triangles);center=coords.mean(axis=0);cx,cy=(center%1).tolist()
   code=int(hashlib.sha256(f'{cx:.3f}/{cy:.3f}'.encode()).hexdigest()[:8],16)
   # Variant occupancy from UV island selection, not arbitrary grid overlay.
   if code%100<45:continue
   c=[(255,207,143),(255,231,185),(179,206,255),(237,220,189)][(code>>13)%4];island_count+=1
   for tri in triangles:
    lx,ly=np.floor(tri.min(0)).astype(int);hx,hy=np.floor(tri.max(0)).astype(int)
    for x in range(int(lx),int(hx)+1):
     for y in range(int(ly),int(hy)+1):
      d.polygon([((a-x)*512,(b-y)*512) for a,b in tri],fill=c)
img=img.filter(ImageFilter.GaussianBlur(.7))
img.save(out/'town10-apartment-window-mask.png',optimize=True)
report={'source':str(asset),'material':g['materials'][idx]['name'],'uniquePanePrimitiveUVs':len(seen),'litPaneUVIslands':island_count,'pixels':512,'method':'triangle-connected verified glazing UV island raster; reused UVs share occupancy', 'originalInputUnchanged':True}
(out/'town10-apartment-window-mask.json').write_text(json.dumps(report,indent=2))
print(report)
