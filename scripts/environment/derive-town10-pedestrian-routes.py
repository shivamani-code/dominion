"""Fit pedestrian routes only to original Town10 sidewalk and marked crossing raster."""
import json,math,heapq
from pathlib import Path
import numpy as np,cv2
from PIL import Image,ImageDraw
out=Path('docs/qa-pedestrians')
data=np.load(out/'sidewalk-raster.npz');road=np.load('docs/qa-living-city/road-clearance.npz')
X0=Z0=-180;PPM=5;STEP=2
sidewalk=data['sidewalk'];obs=data['obstacles'];roadpixels=road['road']|road['mark_w']|road['mark_y']
# Reconcile raster clearances with measured actual source collision rejected
# centers from the geometry-only navigation verification. These are not
# invented obstacles: every masked cell traces to a real failed source probe.
collisionMask=out/'route-exact-collision-mask.json'
if collisionMask.exists():
 for x,z in json.loads(collisionMask.read_text()):
  cv2.circle(obs,(round((x-X0)*PPM),round((z-Z0)*PPM)),2,255,-1)
valid=sidewalk & cv2.bitwise_not(obs)
crossings=[];crossmask=np.zeros_like(sidewalk)
def rect(x0,z0,x1,z1):
 return (round((x0-X0)*PPM),round((z0-Z0)*PPM),round((x1-X0)*PPM),round((z1-Z0)*PPM))
# Two visible source zebra crossings across the street between the two city
# blocks south of spawn. Exact span/stripe support verified from original paint.
for name,r in [('South block north zebra',(10.4,6.8,28.8,9.7)),('South block south zebra',(10.4,29.1,28.8,32.1)),('Eastern avenue divided zebra',(63.4,-21.0,66.6,7.3))]:
 x0,z0,x1,z1=rect(*r);region=road['mark_w'][z0:z1+1,x0:x1+1]
 fraction=float(np.mean(region>0));rows=np.sum(region>0,axis=0)
 if fraction<.17:raise RuntimeError(f'No authored zebra support at {name}: {fraction}')
 crossmask[z0:z1+1,x0:x1+1]= (roadpixels|road['curbs'])[z0:z1+1,x0:x1+1]
 crossings.append({'name':name,'bounds':r,'paintFraction':fraction,'paintPixels':int((region>0).sum())})
allowed=valid|crossmask;allowed=cv2.morphologyEx(allowed,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8));allowed&=cv2.bitwise_not(obs)
dist0=cv2.distanceTransform(valid,cv2.DIST_L2,5)/PPM;dist1=cv2.distanceTransform(allowed,cv2.DIST_L2,5)/PPM
def pixel(xz):return np.rint((np.asarray(xz)-[X0,Z0])*PPM).astype('int')
def point(p):return np.array(p,dtype=float)*STEP/PPM+[X0,Z0]
def closest(dist,xz,threshold=.59,maxr=3.2):
 p=pixel(xz)//STEP;rad=round(maxr*PPM/STEP)
 y0,y1=max(0,p[1]-rad),min(dist.shape[0]-1,p[1]+rad);x0,x1=max(0,p[0]-rad),min(dist.shape[1]-1,p[0]+rad)
 yy,xx=np.where(dist[y0:y1+1,x0:x1+1]>=threshold);cand=np.c_[xx+x0,yy+y0]
 if not len(cand):raise RuntimeError(f'No walkable anchor near {xz}')
 q=cand[np.argmin(np.linalg.norm(cand-p,axis=1))];return tuple(map(int,q))
def astar(dist,a,b,fine,threshold=.59):
 if a==b:return [a]
 q=[(math.dist(a,b),0.,a)];best={a:0.};prev={};N=0
 while q:
  f,c,p=heapq.heappop(q)
  if c>best.get(p,1e20)+1e-8:continue
  if p==b:
   route=[p]
   while p!=a:p=prev[p];route.append(p)
   return route[::-1]
  for dx,dy in [(1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,1),(1,-1),(-1,-1)]:
   x,y=p[0]+dx,p[1]+dy
   if x<0 or x>=dist.shape[1] or y<0 or y>=dist.shape[0] or dist[y,x]<threshold:continue
   if dx and dy and min(dist[p[1],x],dist[y,p[0]])<threshold:continue
   if fine[p[1]*STEP+dy,p[0]*STEP+dx]<.56:continue
   # Prefer real wider sidewalk while never shortcutting off it.
   d=math.hypot(dx,dy)*(1+.7/max(.3,dist[y,x]))
   n=(x,y);score=c+d
   if score>=best.get(n,1e20):continue
   best[n]=score;prev[n]=p;heapq.heappush(q,(score+math.dist(n,b),score,n))
 raise RuntimeError('No connected source sidewalk path from '+str(point(a))+' to '+str(point(b)))
def minclear(dist,a,b):
 n=max(2,math.ceil(math.dist(a,b)/.04)+1)
 p=pixel(np.linspace(a,b,n));return float(np.min(dist[p[:,1],p[:,0]]))
def simplify(points,dist):
 # Conservative line-of-sight over original sampled sidewalk, then up to 0.5m
 # interval along path (same coordinates proven clear).
 out=[points[0]];i=0
 while i<len(points)-1:
  j=i+1
  while j+1<len(points) and math.dist(points[i],points[j+1])<=18 and minclear(dist,points[i],points[j+1])>=.60:j+=1
  out.append(points[j]);i=j
 return np.asarray(out)
def resample(points):
 v=[]
 for a,b in zip(points[:-1],points[1:]):
  n=max(2,math.ceil(math.dist(a,b)/.42)+1);v.extend(np.linspace(a,b,n)[:-1])
 return np.asarray(v)
spec=[
 ('North museum west sidewalk walk',[(2.4,-21.6),(-18,-21.6),(-42,-21.6),(-50,-23.0),(-32,-22.8),(-12,-22.8),(3.6,-22.8)],False,3,[.025,.32,.69]),
 ('North museum east sidewalk walk',[(18.0,-21.6),(40,-21.6),(60,-21.6),(65,-24),(48,-22.8),(25,-22.8)],False,3,[.06,.37,.71]),
 ('South shopping sidewalk / actual north zebra crossing',[(-45,8.4),(-20,8.4),(3.6,8.4),(26,8.4),(50,8.4),(60,8.4),(50,7.7),(26,8.4),(3.6,8.4),(-20,7.7)],True,5,[.03,.19,.36,.56,.80]),
 ('Eastern avenue divided zebra pedestrian journey',[(35,-21.6),(61,-21.6),(65,-19.9),(65,-6.8),(65,5.4),(57,8.4),(42,8.4),(57,8.4),(65,5.4),(65,-6.8),(65,-19.9),(61,-21.6)],True,1,[.19]),
]
routes=[];report=[];im=Image.open(out/'sidewalk-network.png').convert('RGB');d=ImageDraw.Draw(im)
for rid,(name,anchor,allowCross,count,phases) in enumerate(spec):
 filter=dist1 if allowCross else dist0;coarse=filter[::STEP,::STEP]
 anchors=[closest(coarse,a) for a in anchor];p=[]
 for a,b in zip(anchors,anchors[1:]+anchors[:1]):
  segment=astar(coarse,a,b,filter);pp=simplify(np.array([point(x) for x in segment]),filter)
  p.extend(pp[:-1])
 p.append(p[0]);pts=resample(np.asarray(p));pix=pixel(pts);cl=filter[pix[:,1],pix[:,0]]
 bad=np.where(cl<.54)[0];length=float(np.linalg.norm(np.diff(np.vstack([pts,pts[:1]]),axis=0),axis=1).sum())
 # Only actual road intersections marked as crossing. Every other sample
 # has to be on the original sidewalk mask; no unmarked street shortcut.
 crossing=(crossmask[pix[:,1],pix[:,0]]>0)&(sidewalk[pix[:,1],pix[:,0]]==0)
 if np.any(bad) or (np.any(crossing) and not allowCross):raise RuntimeError(f'Unsafe sample on {name}: bad {len(bad)} min {cl.min()} at {pts[bad[:8]]} crossing {crossing.sum()}')
 if allowCross and np.sum(crossing)<30:raise RuntimeError(f'Crosswalk route missing actual crossing')
 rec={'name':name,'lengthM':length,'minSampleClearanceM':float(cl.min()),'points':len(pts),'crossingSamples':int(crossing.sum()),'sourceAnchors':[point(x).tolist() for x in anchors],'spawnPhases':phases}
 report.append(rec);routes.append({'name':name,'count':count,'points':[[round(float(x),3),round(float(z),3),0,bool(cross)] for (x,z),cross in zip(pts,crossing)],'spawnPhases':phases})
 color=['#ffd174','#dab978','#74e9ff','#f88ab0'][rid]
 for i,xy in enumerate(pix):d.ellipse((xy[0]-1,xy[1]-1,xy[0]+1,xy[1]+1),fill='#f8f8f8' if crossing[i] else color)
 print(rec)
im.crop(((-100-X0)*PPM,(-90-Z0)*PPM,(100-X0)*PPM,(80-Z0)*PPM)).save(out/'validated-routes.png')
report={'authoredCrossings':crossings,'routes':report,'allSourceClearanceValid':True,'pendingNativeHeightValidation':True}
(out/'route-audit.json').write_text(json.dumps(report,indent=2))
(out/'pedestrian-paths-flat.json').write_text(json.dumps(routes,separators=(',',':')))

