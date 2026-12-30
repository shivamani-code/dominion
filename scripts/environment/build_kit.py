from plateau_source import *
import numpy as np
from PIL import Image
import math,io
T=cache/'tiles'; out=ROOT.parent.parent/'public/assets/environment';out.mkdir(parents=True,exist_ok=True)
rows=json.loads((T/'catalogue.json').read_text());available={};go=[];models=[]
def trans(region):
 lon=(region[0]+region[2])/2;lat=(region[1]+region[3])/2;s,c=math.sin,math.cos
 return np.array([[1,0,0],[0,0,1],[0,-1,0]])@np.stack([(-s(lon),c(lon),0),(c(lat)*c(lon),c(lat)*s(lon),s(lat)),(s(lat)*c(lon),s(lat)*s(lon),-c(lat))],axis=1)
def normalise(body):
 v=np.concatenate([p[0] for p in body]);xz=v[:,[0,2]]
 best=None
 for angle in np.arange(0,90,.5):
  a=math.radians(angle);rot=np.array([[math.cos(a),-math.sin(a)],[math.sin(a),math.cos(a)]]);dims=np.ptp(xz@rot,axis=0);volume=np.prod(dims)
  if best is None or volume<best[0]:best=volume,angle,rot,dims
 _,a,rot,dims=best
 if dims[0]<dims[1]:rot=rot@np.array([[0,-1],[1,0]])
 v[:,[0,2]]=xz@rot;mn=v.min(0);mx=v.max(0);return rot,np.array([(mn[0]+mx[0])/2,mn[1],(mn[2]+mx[2])/2]),mx-mn
for row in rows:
 i=row['tile'];R=trans(row['region']);rr=next(r for r in RRS[1:] if int(r[0].split('/')[-1][4:-5])==i); _,_,g,bin=tile(entry(rr));ims={}
 for n,img in enumerate(g.get('images',[])):
  vv=g['bufferViews'][img['bufferView']];pos=vv.get('byteOffset',0);ims[n]=bytes(bin[pos:pos+vv['byteLength']])
 parts={}
 for j,p in enumerate(row['prims']):
  def attr(semantic,sz,ty='f4'):return np.fromfile(T/(p['name']+'.'+semantic),dtype=ty).reshape(-1,sz)
  pos=attr('POSITION',3)@R;nrm=attr('NORMAL',3)@R;tri=attr('tri',3,'u4');bi=attr('_BATCHID',1).ravel().astype(int);uv=attr('TEXCOORD_0',2) if p['textured'] else None
  pic=None
  if uv is not None:
   k=g['materials'][p['mat']]['pbrMetallicRoughness']['baseColorTexture']['index'];tex=g['textures'][k];pic=ims[tex.get('extensions',{}).get('EXT_texture_webp',{}).get('source',tex.get('source',0))]
  for b in np.unique(bi):
   t=tri[bi[tri[:,0]]==b]
   if len(t)==0:continue
   ids,idx=np.unique(t.ravel(),return_inverse=True);parts.setdefault(b,[]).append((pos[ids],nrm[ids],None if uv is None else uv[ids],idx.reshape(-1,3),pic))
 cand=[]
 for b,body in parts.items():
  tx=sum(len(p[3]) for p in body if p[2] is not None);total=sum(len(p[3]) for p in body)
  if tx<35 or total>45000:continue
  rot,off,dim=normalise(body);w,h,d=dim
  if not (5<w<200 and 3<d<160 and 4<h<250):continue
  score=min(tx,1800)**.5*(.7+.3*tx/total) / (1+abs(math.log(max(.1,(h/w))/1.15))*.2)
  cand.append((score,b,body,rot,off,dim,tx,total))
 if not cand:continue
 cand.sort(key=lambda q:-q[0]);score,b,body,rot,off,dim,tx,total=cand[0]
 name=row['features'][b];entrykey=(i,int(b));available[entrykey]=(i,name,body,rot,off,dim,total);go.append(entrykey);print(i,b,total,tx,np.round(dim,1),flush=True)
def glb(obj):
 i,name,body,rot,off,dim,total=obj
 buff=bytearray();V=[];acs=[];mats=[];pics=[];textures=[];prims=[]
 def view(dat,target=None):
  while len(buff)%4:buff.append(0)
  v={'buffer':0,'byteOffset':len(buff),'byteLength':len(dat)};buff.extend(dat)
  if target:v['target']=target
  V.append(v);return len(V)-1
 def accessor(a,ty,target,comp,dim):
  a=np.array(a,dtype={'f':'<f4','u':'<u4'}[ty]);v=view(a.tobytes(),target);entry={'bufferView':v,'componentType':comp,'count':len(a),'type':dim}
  if dim=='VEC3':entry.update(min=a.min(0).tolist(),max=a.max(0).tolist())
  acs.append(entry);return len(acs)-1
 for pos,nrm,uv,tri,raw in body:
  pos=pos.copy();nrm=nrm.copy();pos[:,[0,2]]=pos[:,[0,2]]@rot;pos-=off;nrm[:,[0,2]]=nrm[:,[0,2]]@rot
  P={'attributes':{'POSITION':accessor(pos,'f',34962,5126,'VEC3'),'NORMAL':accessor(nrm,'f',34962,5126,'VEC3')},'indices':accessor(tri.ravel(),'u',34963,5125,'SCALAR'),'material':len(mats)}
  pbr={'metallicFactor':0,'roughnessFactor':.82}
  if raw is not None:
   img=Image.open(io.BytesIO(raw)).convert('RGB');W,H=img.size
   lo=np.maximum([0,0],np.floor(uv.min(0)*[W,H])-3).astype(int);hi=np.minimum([W,H],np.ceil(uv.max(0)*[W,H])+3).astype(int)
   if np.any(hi<=lo):lo=np.array([0,0]);hi=np.array([W,H])
   img=img.crop((int(lo[0]),int(lo[1]),int(hi[0]),int(hi[1])));img.thumbnail((1536,1536),Image.Resampling.LANCZOS);tmp=io.BytesIO();img.save(tmp,'JPEG',quality=88,optimize=True)
   uv=(uv*[W,H]-lo)/(hi-lo); P['attributes']['TEXCOORD_0']=accessor(uv,'f',34962,5126,'VEC2');pics.append({'bufferView':view(tmp.getvalue()),'mimeType':'image/jpeg'});textures.append({'source':len(pics)-1});pbr['baseColorTexture']={'index':len(textures)-1}
  else:pbr['baseColorFactor']=[.42,.44,.46,1]
  mats.append({'pbrMetallicRoughness':pbr,'doubleSided':True});prims.append(P)
 doc={'asset':{'version':'2.0','generator':'Sovereign Quay PLATEAU extraction','copyright':'MLIT Project PLATEAU, CC BY 4.0'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':f'Takeshiba_{i}'}],'meshes':[{'primitives':prims}],'bufferViews':V,'accessors':acs,'materials':mats,'images':pics,'textures':textures,'buffers':[{'byteLength':len(buff)}]}
 js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*(-len(js)%4);buff+=b'\x00'*(-len(buff)%4);data=b'glTF'+struct.pack('<II',2,len(js)+len(buff)+28)+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(buff),b'BIN\x00')+buff;fn=f'takeshiba-{i}.glb';(out/fn).write_bytes(data)
 return dict(file=fn,sourceID=name,tile=i,triangles=total,dimensions=np.round(dim,2).tolist(),size=len(data),sha256=hashlib.sha256(data).hexdigest())
preferred=[116,136,326,324,302,270,233,129,187,197,254,277,94,317,325,403,406,408,179,311,404,410,411,328]
take=sorted(go,key=lambda pair:preferred.index(pair[0]))[:24]
for key in take:
 if key[0] in (328,408,411):continue
 m=glb(available[key]);models.append(m);print('wrote',m['file'],m['size'],flush=True)
(out/'manifest.json').write_text(json.dumps({'models':[m['file'] for m in models],'source':'MLIT Project PLATEAU Tokyo Takeshiba FY2023','license':'CC BY 4.0','provenance':models},indent=2))
