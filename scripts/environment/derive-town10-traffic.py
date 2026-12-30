"""Derive vehicle route centerlines from actual Town10 glTF asphalt geometry.
The map is source Z-up, stage transform converts to Y-up and shifts by SOURCE_SPAWN.
Offline raster is checked against real authored triangles, never a guessed city grid.
"""
from pathlib import Path
import numpy as np,json,cv2,sys,math
from PIL import Image,ImageDraw,ImageFont
src=Path('public/assets/environment-town10/town10-v6.gltf')
g=json.loads(src.read_text());blob=(src.parent/g['buffers'][0]['uri']).read_bytes()
out=Path('docs/qa-living-city');out.mkdir(exist_ok=True)
types={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}
def arr(i):
 a=g['accessors'][i];b=g['bufferViews'][a['bufferView']];d=np.dtype(types[a['componentType']]);n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
 return np.ndarray((a['count'],n),dtype=d,buffer=blob,offset=b.get('byteOffset',0)+a.get('byteOffset',0),strides=(b.get('byteStride',n*d.itemsize),d.itemsize))
def mat(t,r,s):
 x,y,z,w=r;R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]],dtype='f')
 M=np.eye(4,dtype='f');M[:3,:3]=R@np.diag(s);M[:3,3]=t;return M
def standard(n):return np.asarray(n['matrix'],dtype='f').reshape(4,4).T if 'matrix'in n else mat(n.get('translation',[0,0,0]),n.get('rotation',[0,0,0,1]),n.get('scale',[1,1,1]))
stage=standard(g['nodes'][0]);stage[:3,3]-=[22.5,0,26.967]
def placements(n):
 M=stage@standard(n);ext=n.get('extensions',{}).get('EXT_mesh_gpu_instancing')
 if not ext:return [M]
 attrs=ext['attributes'];a=arr(attrs['TRANSLATION']);r=arr(attrs['ROTATION']);s=arr(attrs['SCALE']);return [M@mat(t,q,sc) for t,q,sc in zip(a,r,s)]
def vertices(p,M):
 v=arr(p['attributes']['POSITION']);return v@M[:3,:3].T+M[:3,3]
X0,Z0=-180,-180;PPM=5;W,H=1690,1800
def pixels(v):return np.rint(np.stack([(v[:,0]-X0)*PPM,(v[:,2]-Z0)*PPM],1)).astype('int32')
road=np.zeros((H,W),np.uint8);mark_y=road.copy();mark_w=road.copy();curbs=road.copy();obstacles=road.copy()
road_nodes=0; road_triangles=0; parked=[]
for i,n in enumerate(g['nodes']):
 if 'mesh' not in n:continue
 name=n['name'];r=name.startswith('Town10HD_Road_Road_');m='Road_Marking_' in name;c=name.startswith('Town10HD_Road_Curb_')
 vehicle=any(name.startswith(a) for a in ('SM_SeatLeon','SM_MiniCooperS','SM_Mustang_prop','SM_Truck','SM_Vespa'))
 if not(r or m or c or vehicle):continue
 mesh=g['meshes'][n['mesh']]
 for M in placements(n):
  if vehicle:
   ps=np.concatenate([vertices(p,M) for p in mesh['primitives']])
   # Actual source car OBB projection, conservatively AABB only for offline route clearance.
   lo=ps.min(0);hi=ps.max(0)
   if hi[1]>.30 and lo[1]<2.2:
    cv2.rectangle(obstacles,tuple(pixels(lo[None,:])[0]),tuple(pixels(hi[None,:])[0]),255,-1)
    parked.append([name,lo.tolist(),hi.tolist()])
  else:
   if r:road_nodes+=1
   for p in mesh['primitives']:
    ps=vertices(p,M);q=pixels(ps);indices=arr(p['indices']).reshape(-1,3)
    dest=road if r else curbs if c else mark_y if g['materials'][p['material']]['name'].endswith('LMY') else mark_w
    if r:road_triangles+=len(indices)
    for t in indices:cv2.fillConvexPoly(dest,q[t],255)
# Validate footprint against true street triangles. Conservatively exclude curbs, parked vehicles.
roadPaint=cv2.bitwise_or(road,cv2.bitwise_or(mark_y,mark_w));roadPaint=cv2.morphologyEx(roadPaint,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8));street=cv2.bitwise_and(roadPaint,cv2.bitwise_not(cv2.bitwise_or(curbs,obstacles)))
dist=cv2.distanceTransform(street,cv2.DIST_L2,5)/PPM
np.savez_compressed(out/'road-clearance.npz',road=road,curbs=curbs,parked=obstacles,dist=dist,mark_y=mark_y,mark_w=mark_w)
img=np.zeros((H,W,3),dtype='uint8');img[:]=(25,29,34);img[road>0]=(88,93,101);img[curbs>0]=(43,100,105);img[mark_y>0]=(237,190,81);img[mark_w>0]=(200,205,208);img[obstacles>0]=(193,70,58)
im=Image.fromarray(img);d=ImageDraw.Draw(im)
for x in range(-170,151,10):
 i=(x-X0)*PPM;d.line((i,0,i,H),fill=(115,118,122),width=1);d.text((i+1,9),str(x),fill='white')
for z in range(-170,171,10):
 j=(z-Z0)*PPM;d.line((0,j,W,j),fill=(115,118,122),width=1);d.text((3,j+1),str(z),fill='white')
px,pz=(2.5-X0)*PPM,(-8.5-Z0)*PPM;d.ellipse((px-5,pz-5,px+5,pz+5),fill='#fdfe8b');d.text((px+6,pz),'PLAYER SPAWN',fill='yellow')
im.save(out/'source-road-network.png');json.dump({'roadNodes':road_nodes,'roadTriangles':road_triangles,'parkedObstacles':parked,'worldOrigin':[X0,Z0],'pixelsPerMetre':PPM,'source':str(src)},open(out/'road-audit.json','w'),indent=2)
print('Road nodes:',road_nodes,'triangles:',road_triangles,'parked blockers:',len(parked))


# Road marking audit-selected lane centers. Curvature follows real intersection
# geometry and the outer footprint contour instead of cutting city blocks.
from scipy.interpolate import splprep,splev
def path(parts):
 pts=[]
 for typ,args in parts:
  if typ=='line':
   a,b=np.array(args[0]),np.array(args[1]);count=max(2,int(np.linalg.norm(b-a)/.32)+1);q=np.linspace(a,b,count)
  else:
   x,z,r,a,b=args;a,b=np.radians([a,b]);theta=np.linspace(a,b,max(3,int(abs(b-a)*r/.32)+1));q=np.c_[x+r*np.cos(theta),z+r*np.sin(theta)]
  if pts and np.linalg.norm(np.asarray(pts[-1])-q[0])<.07:q=q[1:]
  pts.extend(q)
 return np.asarray(pts)
def L(a,b):return 'line',(a,b)
def A(cx,cz,r,a,b):return 'arc',(cx,cz,r,a,b)
north=path([L((-57.9,-85),(42.0,-85)),A(42,-49,36,-90,0),L((78,-49),(78,-20.5)),A(69,-20.5,9,0,90),L((69,-11.5),(-56.8,-11.5)),A(-56.8,-20.6,9.1,90,180),L((-65.9,-20.6),(-65.9,-77)),A(-57.9,-77,8,180,270)])
south=path([L((-57.9,-1.7),(69,-1.7)),A(69,7.3,9,-90,0),L((78,7.3),(78,28.5)),A(69,28.5,9,0,90),L((69,37.5),(-57.9,37.5)),A(-57.9,29.5,8,90,180),L((-65.9,29.5),(-65.9,6.3)),A(-57.9,6.3,8,180,270)])
# Outer-direction lane: actual outer road outline; a 5.7m inward offset
# is the inner lane on the *outside* side of the source yellow center line.
contours,_=cv2.findContours(roadPaint,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE);outside=max(contours,key=cv2.contourArea)
filled=np.zeros_like(road);cv2.drawContours(filled,[outside],-1,255,-1)
inside=cv2.distanceTransform(filled,cv2.DIST_L2,5)
outer_contours,_=cv2.findContours((inside>=5.7*PPM).astype('uint8'),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
c=max(outer_contours,key=cv2.contourArea);from scipy.ndimage import gaussian_filter1d
simple=c[:,0,:].astype(float)/PPM+[X0,Z0]
simple=np.vstack([simple,simple[:1]])
area=np.sum(simple[:-1,0]*simple[1:,1]-simple[1:,0]*simple[:-1,1])/2
if area>0:simple=simple[::-1]
cd=np.r_[0,np.cumsum(np.linalg.norm(np.diff(simple,axis=0),axis=1))]
ds=np.linspace(0,cd[-1],int(cd[-1]/.3),endpoint=False)
uniform=np.stack([np.interp(ds,cd,simple[:,0]),np.interp(ds,cd,simple[:,1])],axis=1)
outer=gaussian_filter1d(uniform,10,axis=0,mode='wrap')
# Resample periodic centerline at equal arc distance, 0.6m spacing.
def resample(path):
 p=np.asarray(path)
 if np.linalg.norm(p[-1]-p[0])>1e-6:p=np.vstack([p,p[:1]])
 d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
 q=np.linspace(0,d[-1],math.ceil(d[-1]/.6),endpoint=False)
 return np.stack([np.interp(q,d,p[:,0]),np.interp(q,d,p[:,1])],axis=1)
paths=[('North boulevard circuit',north,9,8.1),('Central waterfront circuit',south,9,7.1),('Outer arterial return circuit',outer,8,9.2)]
im=Image.open(out/'source-road-network.png').convert('RGB');d=ImageDraw.Draw(im);report=[];route_data=[]
# Expanded actual physical vehicle OBB corners and footprint samples: body half-length 2.1m,
# body half-width .96m; demand source asphalt and >=.1m raster safety margin at each sample.
for (name,raw,count,speed),color in zip(paths,['#4cf7f9','#c4fb5a','#fc81d4']):
 p=resample(raw);v=np.roll(p,-1,axis=0)-np.roll(p,1,axis=0);v/=np.linalg.norm(v,axis=1,keepdims=True);right=np.c_[-v[:,1],v[:,0]]
 clear=[];bad=[]
 for i,(point,tan,side) in enumerate(zip(p,v,right)):
  samples=np.array([point+tan*a+side*b for a in [-2.15,-1.05,0,1.05,2.15] for b in [-.99,0,.99]])
  pix=np.rint((samples-[X0,Z0])*PPM).astype(int)
  vals=dist[pix[:,1],pix[:,0]]
  minimum=float(vals.min());clear.append(minimum)
  if minimum<.16:bad.append([i,np.round(point,3).tolist(),round(minimum,3)])
  q=tuple(np.rint((point-[X0,Z0])*PPM).astype(int))
  d.ellipse((q[0]-1,q[1]-1,q[0]+1,q[1]+1),fill=color if minimum>=.16 else '#ff2525')
 total=np.linalg.norm(np.diff(np.vstack([p,p[:1]]),axis=0),axis=1).sum()
 result={'name':name,'lengthM':round(float(total),2),'samples':len(p),'minimumFootprintClearanceM':round(min(clear),3),'badCount':len(bad),'badExamples':bad[:25],'routeVehicles':count}
 print(result);report.append(result)
 segments=np.linalg.norm(np.diff(np.vstack([p,p[:1]]),axis=0),axis=1);ss=np.r_[0,np.cumsum(segments)]
 # Yield stop locations measured from the source marking raster above:
 # all crossings/turn approaches, not synthetic invisible road blocks.
 anchors=[
  [(78,-29.8),(-52,-11.5),(-65.9,-72.0)],
  [(61.8,-1.7),(78,27.2),(-52.0,37.5),(-65.9,13.0)],
  [(-49,-93.5),(-135,-30.0),(-135,7.0),(-76,112.8),(84.5,14.0),(84.5,-18.0)]
 ][len(route_data)]
 stops=[]
 for j,at in enumerate(anchors):
  k=int(np.argmin(np.linalg.norm(p-np.array(at),axis=1)))
  if np.linalg.norm(p[k]-np.array(at))<4.3:
   stops.append({'s':round(float(ss[k]),3),'phase':(j*7+len(route_data)*4)%19,'point':np.round(p[k],3).tolist()})
   q=tuple(np.rint((p[k]-[X0,Z0])*PPM).astype(int));d.rectangle((q[0]-3,q[1]-3,q[0]+3,q[1]+3),fill='#ffffff')
 route_data.append({'name':name,'count':count,'speed':speed,'points':np.round(p,3).tolist(),'yieldStops':stops})
im.save(out/'source-road-validated-routes.png')
report_path=out/'routes-audit.json';report_path.write_text(json.dumps({'sourceRoadNodes':road_nodes,'sourceRoadTriangles':road_triangles,'sampleSpacingM':.6,'footprintHalfExtents':[2.15,.99],'routes':report,'pathsAllValid':all(not r['badCount'] for r in report)},indent=2))
if len(sys.argv)>1:
 target=Path(sys.argv[1]);target.parent.mkdir(parents=True,exist_ok=True);target.write_text(json.dumps(route_data,separators=(',',':')))
