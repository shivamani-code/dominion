"""Low-RAM exact source geometry corridor for route acceptance.
Keep every original non-porous triangle whose xz bbox intersects a 1.8m
pedestrian path corridor and whose y extent intersects walking height.
No replacement boxes, raster-derived collider, or downloaded objects.
"""
from pathlib import Path
import numpy as np,cv2,re,json,math
src_script=Path('scripts/environment/derive-town10-traffic.py').read_text()
exec(src_script[:src_script.index('road=np.zeros')])
out=Path('docs/qa-pedestrians')
routes=json.loads((out/'expansion-raster-routes.json').read_text())
corridor=np.zeros((H,W),np.uint8)
for r in routes:
  pts=np.array(r['points'],dtype='f')[:,[0,1]]
  p=np.rint((pts-[X0,Z0])*PPM).astype('int32')
  cv2.polylines(corridor,[p],True,1,round(3.6*PPM))
integral=cv2.integral(corridor,sdepth=cv2.CV_32S)
ground=re.compile(r'Town10HD_Road_(?:Road|Curb|Gutter|Sidewalk)|Town10HD_Terrain_Ground|SM_Road_SideWalk_Town10HD|SM_.*(?:Ramp|Stairs|Steps|SkatePark|Pavement)',re.I)
porous=re.compile(r'foliage|leaf|leaves|grass|\btree|SM_tree|palm|conifer|shrub|fern|vegetation|bush|flower|ivy|decal|road.?mark|road.?sign|crosswalk|line.?mark|flag|wire|billboard|lamp|streetlight|trafficlight|sign',re.I)
ocean=re.compile(r'ocean|water.?plane|sky.?sphere|background.?plane',re.I)
selected=0; keptNodes=0;total=0;target=out/'expansion-corridor-source.f32'
def maskcheck(mn,mx):
 x0=np.clip(np.floor((mn[...,0]-X0)*PPM).astype('int32'),0,W);x1=np.clip(np.ceil((mx[...,0]-X0)*PPM+1).astype('int32'),0,W)
 y0=np.clip(np.floor((mn[...,2]-Z0)*PPM).astype('int32'),0,H);y1=np.clip(np.ceil((mx[...,2]-Z0)*PPM+1).astype('int32'),0,H)
 return (integral[y1,x1]-integral[y0,x1]-integral[y1,x0]+integral[y0,x0])>0
with target.open('wb') as f:
 for n in g['nodes']:
  if 'mesh' not in n:continue
  name=n['name']
  if ocean.search(name) or porous.search(name) and not ground.search(name):continue
  chosen=0
  for M in placements(n):
   for p in g['meshes'][n['mesh']]['primitives']:
    a=g['accessors'][p['attributes']['POSITION']]
    if 'min' in a and 'max' in a:
     mn=np.asarray(a['min']);mx=np.asarray(a['max']); corners=np.array([[x,y,z] for x in [mn[0],mx[0]] for y in [mn[1],mx[1]] for z in [mn[2],mx[2]]])@M[:3,:3].T+M[:3,3]
     low=corners.min(0);high=corners.max(0)
     if high[1]<-.20 or low[1]>2.8 or not maskcheck(low,high):continue
    ps=vertices(p,M);ix=arr(p['indices']).reshape(-1,3);tri=ps[ix]
    low=tri.min(1);high=tri.max(1)
    use=(high[:,1]>-.20)&(low[:,1]<2.8)&maskcheck(low,high)
    if use.any():
     chosen+=int(use.sum());tri=tri[use]
     if np.linalg.det(M[:3,:3])<0:tri=tri[:,[0,2,1]]
     f.write(tri.astype('<f4').tobytes())
  if chosen:keptNodes+=1;selected+=chosen
print({'originalTriangleCount':selected,'originalNodes':keptNodes,'bytes':target.stat().st_size},flush=True)
