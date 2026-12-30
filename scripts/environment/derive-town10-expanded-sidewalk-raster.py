"""Objective original Town10 pedestrian route raster. No fabricated blocks or surface."""
from pathlib import Path
import numpy as np, cv2, json, math, re
from PIL import Image, ImageDraw
# Same exact source transform and geometry/accessor reader as living traffic.
source=Path('scripts/environment/derive-town10-traffic.py').read_text()
exec(source[:source.index('road=np.zeros')])
out=Path('docs/qa-pedestrians/full-city-source');out.mkdir(exist_ok=True)
sidewalk=np.zeros((H,W),np.uint8);obs=sidewalk.copy();walk_nodes=0;walk_tri=0;blockers=[]
# Actual source sidewalk triangles, discard steep underside/vertical faces.
for i,node in enumerate(g['nodes']):
 if 'mesh' not in node or not node['name'].startswith('Town10HD_Road_Sidewalk'):continue
 walk_nodes+=1
 for M in placements(node):
  mesh=g['meshes'][node['mesh']]
  for p in mesh['primitives']:
   ps=vertices(p,M);ix=arr(p['indices']).reshape(-1,3);tri=ps[ix]
   normals=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);good=(np.abs(normals[:,1])/(np.linalg.norm(normals,axis=1)+1e-9)>.7)&(tri[:,:,1].max(1)<.55)&(tri[:,:,1].min(1)>-.16)
   walk_tri+=int(good.sum());pix=pixels(ps)
   for face in ix[good]:cv2.fillConvexPoly(sidewalk,pix[face],255)
# Actual authored prop geometry at pedestrian height. Source vegetation trunk
# footprint and benches/stop shelters/planters are excluded conservatively.
prop_re=re.compile(r'(?:SOURCE_FOLIAGE_SM_|SM_).*(?:bench|busstop|bin|trash|pole|table|streetlight|trafficlight|tre(e|ePot)|bush|potstatue|fountain|fence|parkingbarrier|banner|hydrant|kiosk|bollard|seatleon|minicooper|mustang|truck|vespa|Mannequin|sign|chair|pergola|statue)',re.I)
for node in g['nodes']:
 if 'mesh' not in node or not prop_re.search(node['name']):continue
 mesh=g['meshes'][node['mesh']]
 for M in placements(node):
  center=M[:3,3]
  if not(-174<center[0]<152 and -178<center[2]<168):continue
  v=np.concatenate([vertices(p,M) for p in mesh['primitives']])
  # Collider silhouette at 0.1–2.1m; exclude high lamps/canopy. Avoid huge
  # over-conservative whole-prop bounds by using actual near-ground vertices.
  q=v[(v[:,1]>.08)&(v[:,1]<2.12)]
  if len(q)<3:
   mn,mx=v.min(0),v.max(0)
   if mx[1]<.08 or mn[1]>2.12:continue
   if np.ptp(v,axis=0)[[0,2]].max()>6:continue
   q=v
  if np.ptp(q,axis=0)[[0,2]].max()>12:continue
  xy=pixels(q)
  if xy[:,0].min()<0 or xy[:,0].max()>=W or xy[:,1].min()<0 or xy[:,1].max()>=H:continue
  # Skip far props not overlapping any source sidewalk cell.
  x0,y0=xy.min(0);x1,y1=xy.max(0)
  if not sidewalk[y0:y1+1,x0:x1+1].any():continue
  cv2.fillConvexPoly(obs,cv2.convexHull(xy),255);blockers.append([node['name'],q.min(0).tolist(),q.max(0).tolist()])
# Smooth only source raster seams smaller than 0.2m, never dilate into roads.
sidewalk=cv2.morphologyEx(sidewalk,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
valid=cv2.bitwise_and(sidewalk,cv2.bitwise_not(obs));dist=cv2.distanceTransform(valid,cv2.DIST_L2,5)/PPM
rd=np.load('docs/qa-living-city/road-clearance.npz')
img=np.zeros((H,W,3),np.uint8);img[:]=(25,30,35);img[rd['road']>0]=(68,75,84);img[rd['mark_w']>0]=(206,212,213);img[rd['mark_y']>0]=(214,178,78);img[sidewalk>0]=(112,147,124);img[obs>0]=(174,75,68);img[dist>=.65]=(43,133,105)
im=Image.fromarray(img);d=ImageDraw.Draw(im)
for x in range(-170,151,10):
 i=(x-X0)*PPM;d.line((i,0,i,H),fill=(78,100,100));d.text((i+2,(-90-Z0)*PPM),str(x),fill='white')
for z in range(-170,171,10):
 j=(z-Z0)*PPM;d.line((0,j,W,j),fill=(78,100,100));d.text(((-95-X0)*PPM,j+2),str(z),fill='white')
px,pz=(2.5-X0)*PPM,(-8.5-Z0)*PPM;d.ellipse((px-5,pz-5,px+5,pz+5),fill='#ffed92');d.text((px+6,pz),'PLAYER SPAWN',fill='yellow')
im.save(out/'sidewalk-network.png')
im.crop((( -100-X0)*PPM,(-90-Z0)*PPM,(100-X0)*PPM,(80-Z0)*PPM)).save(out/'sidewalk-central-network.png')
np.savez_compressed(out/'sidewalk-raster.npz',sidewalk=sidewalk,obstacles=obs,dist=dist)
json.dump({'sourceSidewalkNodes':walk_nodes,'sourceHorizontalTriangles':walk_tri,'sourceBlockers':len(blockers),'blockers':blockers,'pixelsPerMeter':PPM,'origin':[X0,Z0]},open(out/'sidewalk-source-audit.json','w'),indent=2)
print(walk_nodes,walk_tri,len(blockers),'sidewalk m2',float((sidewalk>0).sum()/PPM**2),'clear m2',float((dist>=.65).sum()/PPM**2))
