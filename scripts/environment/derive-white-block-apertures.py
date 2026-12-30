"""Fit candidate light card apertures to exact Town10 White floor module recesses.
Inspect geometry first, using orthographic z buffers and source triangles; never a
grid printed over masonry. Source Z-up local coordinates.
"""
from pathlib import Path
import json,sys,math
import numpy as np,cv2
from PIL import Image,ImageDraw
root=Path('public/assets/environment-town10/town10-v6.gltf')
g=json.loads(root.read_text());blob=(root.parent/g['buffers'][0]['uri']).read_bytes()
out=Path('docs/qa-skyline/white-apertures');out.mkdir(parents=True,exist_ok=True)
types={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}
def arr(i):
 a=g['accessors'][i];b=g['bufferViews'][a['bufferView']];d=np.dtype(types[a['componentType']]);n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
 return np.ndarray((a['count'],n),dtype=d,buffer=blob,offset=b.get('byteOffset',0)+a.get('byteOffset',0),strides=(b.get('byteStride',n*d.itemsize),d.itemsize))
def ortho(vertices,triangles,axis,sgn,ppm=50):
 tang=1-axis;orig_h=vertices[:,tang].min()-.04;orig_z=vertices[:,2].min()-.04
 pp=np.stack([(vertices[:,tang]-orig_h)*ppm,(vertices[:,2]-orig_z)*ppm,vertices[:,axis]*sgn],axis=1)
 w,h=(np.ceil(pp[:,:2].max(0)).astype(int)+3)
 depth=np.full((h,w),-np.inf,dtype='f'); normal=np.zeros((h,w),dtype='f')
 for i,tri in enumerate(pp[triangles]):
  ab=tri[1,:2]-tri[0,:2];ac=tri[2,:2]-tri[0,:2];den=ab[0]*ac[1]-ab[1]*ac[0]
  if abs(den)<1e-8:continue
  lo=np.maximum(np.floor(tri[:,:2].min(0)).astype(int),0);hi=np.minimum(np.ceil(tri[:,:2].max(0)).astype(int)+1,[w,h])
  xx,yy=np.meshgrid(np.arange(lo[0],hi[0],dtype='f')+.5,np.arange(lo[1],hi[1],dtype='f')+.5)
  px=xx-tri[0,0];py=yy-tri[0,1];s=(px*ac[1]-py*ac[0])/den;t=(ab[0]*py-ab[1]*px)/den
  v=tri[0,2]+s*(tri[1,2]-tri[0,2])+t*(tri[2,2]-tri[0,2])
  dst=depth[lo[1]:hi[1],lo[0]:hi[0]];m=(s>=-1e-5)&(t>=-1e-5)&(s+t<=1.00001)&(v>dst)
  dst[m]=v[m]
  n=np.cross(vertices[triangles[i,1]]-vertices[triangles[i,0]],vertices[triangles[i,2]]-vertices[triangles[i,0]])
  nr=normal[lo[1]:hi[1],lo[0]:hi[0]];nr[m]=abs(n[axis])/max(1e-10,np.linalg.norm(n))
 return depth,normal,orig_h,orig_z,ppm
if __name__=='__main__':
 sheets=[];data={}
 for mesh_id in [1012,1013]:
  mesh=g['meshes'][mesh_id];p=mesh['primitives'][0];v=arr(p['attributes']['POSITION']);tri=arr(p['indices']).reshape(-1,3)
  for axis in [0,1]:
   for sign in [1,-1]:
    dep,n,oh,oz,ppm=ortho(v,tri,axis,sign);valid=np.isfinite(dep);maxd=dep[valid].max();rel=np.clip(maxd-dep,0,1.1);vis=(255*(1-rel/1.1)).astype('uint8');vis[~valid]=0
    name=f'{mesh_id}-{axis}-{sign:+d}';Image.fromarray(vis[::-1]).save(out/(name+'.png'));np.savez_compressed(out/(name+'.npz'),depth=dep,normal=n,orig_h=oh,orig_z=oz,ppm=ppm)
    q=Image.fromarray(vis[::-1]).convert('RGB');q.thumbnail((1250,280));header=Image.new('RGB',(1250,q.height+22),'#16191c');header.paste(q,(0,22));ImageDraw.Draw(header).text((5,3),name,fill='white');sheets.append(header)
    vals=np.round(dep[valid&(n>.9)],2);o,c=np.unique(vals,return_counts=True);ii=np.argsort(c)[-7:][::-1];print(name,'modal planes',list(zip(o[ii],c[ii])))
 board=Image.new('RGB',(1250,sum(p.height for p in sheets)), '#171717');y=0
 for im in sheets:board.paste(im,(0,y));y+=im.height
 board.save(out/'depth-contact.jpg',quality=94)


def fit_apertures(output_path):
 result={}
 annotated=[]
 for f in sorted(out.glob('*.npz')):
  data=np.load(f);dep=data['depth'];normal=data['normal'];ppm=float(data['ppm']);oh=float(data['orig_h']);oz=float(data['orig_z'])
  id,axis,sign=int(f.stem.split('-')[0]),int(f.stem.split('-')[1]),(-1 if f.stem.endswith('--1') else 1)
  base=7.5 if axis==0 else 15.
  recess=(dep<base-.095)&(dep>base-.95)&np.isfinite(dep)
  _,lab,stats,_=cv2.connectedComponentsWithStats(recess.astype('uint8'),8)
  valid=np.isfinite(dep);shade=np.round(255*np.clip(1-(dep[valid].max()-dep[valid])/1.1,0,1)).astype('uint8')
  colors=np.zeros((*dep.shape,3),'uint8');colors[valid]=shade[:,None];im=Image.fromarray(colors[::-1].copy());draw=ImageDraw.Draw(im)
  entry=result.setdefault(str(id),{'apertures':[]})
  for a,(x,y,w,h,area) in enumerate(stats[1:]):
   if not(.4<w/ppm<1.4 and .8<h/ppm<2.8 and area/ppm**2>.25 and area/(w*h)>.74):continue
   crop=dep[y:y+h,x:x+w];norm=normal[y:y+h,x:x+w];inside=(lab[y:y+h,x:x+w]==a+1)
   planes=inside&(norm>.90)&(crop<base-.132)&(crop>base-.90)
   if planes.sum()<80:continue
   v=np.round(crop[planes],3);unique,counts=np.unique(v,return_counts=True);order=np.argsort(counts)[::-1]
   cards=[];assigned=np.zeros(crop.shape,dtype=bool)
   for o in order:
    depth=unique[o]
    if counts[o]<35:break
    active=planes&(~assigned)&(np.abs(crop-depth)<.004)
    nc,cc,cs,_=cv2.connectedComponentsWithStats(active.astype('uint8'),8)
    for j,(cx,cy,cw,ch,ca) in enumerate(cs[1:]):
     # Whole recessed plane region, not thin trims/rail strips. 1cm inward margin.
     if cw/ppm<.16 or ch/ppm<.22 or ca/ppm**2<.055 or ca/(cw*ch)<.77:continue
     cx+=x;cy+=y;cw_m=cw/ppm-.026;ch_m=ch/ppm-.026
     if cw_m<.14 or ch_m<.2:continue
     dh=oh+(cx+cw/2)/ppm;zz=oz+(cy+ch/2)/ppm
     center=[0,0,zz];center[axis]=sign*(float(depth)+.006);center[1-axis]=dh
     tangent=[min(dh-cw_m/2,dh+cw_m/2),max(dh-cw_m/2,dh+cw_m/2)]
     bounds=[[center[0],center[0]],[center[1],center[1]]];bounds[1-axis]=tangent
     c=lambda v:math.floor(v/3.8+.5)
     cells=[f'{u}:{v}' for u in range(c(bounds[0][0]-.006),c(bounds[0][1]+.006)+1) for v in range(c(bounds[1][0]-.006),c(bounds[1][1]+.006)+1)]
     cards.append({'p':[round(p,4) for p in center],'axis':axis,'sign':sign,'w':round(cw_m,4),'h':round(ch_m,4),'cells':cells,'sourcePlane':round(sign*float(depth),4)})
     draw.rectangle((cx,dep.shape[0]-1-(cy+ch),cx+cw,dep.shape[0]-1-cy),outline='#ffe398',fill='#9f713d')
     assigned[cc==j+1]=True
   if cards:entry['apertures'].append({'side':f'{axis}:{sign}','index':len(entry['apertures']),'cards':cards,'rimDepth':base,'recessExtent':[round(w/ppm,3),round(h/ppm,3)]})
  im.thumbnail((1250,280));header=Image.new('RGB',(1250,im.height+22),'#16191c');header.paste(im,(0,22));ImageDraw.Draw(header).text((5,3),f.stem+' – cards only on verified recessed planes',fill='white');annotated.append(header)
 board=Image.new('RGB',(1250,sum(im.height for im in annotated)),'#171717');y=0
 for im in annotated:board.paste(im,(0,y));y+=im.height
 board.save(out/'verified-aperture-card-fit.jpg',quality=95)
 for id,m in result.items():print('fit',id,len(m['apertures']),sum(len(a['cards']) for a in m['apertures']))
 target=Path(output_path);target.parent.mkdir(parents=True,exist_ok=True);target.write_text(json.dumps(result,separators=(',',':')))
if len(sys.argv)>1:fit_apertures(sys.argv[1])
