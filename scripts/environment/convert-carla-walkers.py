"""Convert two real CARLA walker USD skeletons and source texture values to compact GLB.
Source meshes, indexed triangles, 66 bone hierarchies, bind matrices, UV layout and skin
are preserved; no procedural human, animation fabrication or mesh substitution.
"""
from pathlib import Path
from pxr import Usd,UsdGeom,UsdSkel,UsdShade,Gf,Sdf
import json,struct,math,io,hashlib
import numpy as np
from PIL import Image
src=Path('evaluation/pedestrian-source')
out=src/'browser-assets';out.mkdir(exist_ok=True)
models={'bp_walker_male1_v1':'walker-male','bp_walker_female1_v1':'walker-female'}
def decomposed(m):
  t=Gf.Transform(m);q=t.GetRotation().GetQuat()
  return list(t.GetTranslation()),list(q.GetImaginary())+[q.GetReal()],list(t.GetScale())
def quatrow(q):
 x,y,z,w=q
 return np.array([[1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w)],[2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w)],[2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y)]])
def source_local(t,q,s):
 a=np.eye(4);a[:3,:3]=np.diag(s)@quatrow(q);a[3,:3]=t;return a
def globals_(local,parents):
 result=[]
 for i,p in enumerate(parents): result.append(local[i] if p<0 else local[i]@result[p])
 return np.asarray(result)
def source_shader(mat):
 return next(UsdShade.Shader(p) for p in mat.GetPrim().GetChildren() if p.IsA(UsdShade.Shader))
def texname(shader,keys):
 for k in keys:
  v=shader.GetInput(k)
  if v:
   a=v.Get()
   if isinstance(a,Sdf.AssetPath) and a.path:return Path(a.path).name
 return None
def resize(im,limit):
 w,h=im.size
 if max(w,h)>limit:im=im.resize((max(1,round(w*limit/max(w,h))),max(1,round(h*limit/max(w,h)))),Image.Resampling.LANCZOS)
 return im
reports={}
for model,name in models.items():
 print('Converting',model,flush=True)
 folder=src/model/(model+'_walk')
 stage=Usd.Stage.Open(str(folder/(model+'_walk.usd')))
 skeleton=next(UsdSkel.Skeleton(p) for p in stage.Traverse() if p.IsA(UsdSkel.Skeleton))
 mesh_prims=[p for p in stage.Traverse() if p.IsA(UsdGeom.Mesh)]
 animation=next(UsdSkel.Animation(p) for p in stage.Traverse() if p.IsA(UsdSkel.Animation))
 joints=[str(x) for x in skeleton.GetJointsAttr().Get()]
 parentnames={s:i for i,s in enumerate(joints)}
 parent=[parentnames.get(s.rsplit('/',1)[0],-1) if '/' in s else -1 for s in joints]
 rest=[np.array(m) for m in skeleton.GetRestTransformsAttr().Get()]
 bind=np.asarray([np.array(m) for m in skeleton.GetBindTransformsAttr().Get()])
 inverses=np.linalg.inv(bind)
 # Affine fourth column is mathematically (0,0,0,1); eliminate only floating
 # noise introduced by general matrix inversion, required glTF affine form.
 affine_error=float(np.max(np.abs(inverses[:,:,3]-np.array([0,0,0,1]))));inverses[:,:3,3]=0;inverses[:,3,3]=1
 rest_error=float(np.max(np.abs(globals_(rest,parent)-bind)))
 if not len(joints)==66 or rest_error>.0005:raise ValueError(f'Invalid source skeleton {model}: {rest_error}')
 doc={'asset':{'version':'2.0','generator':'DOMINION CARLA authored walker OpenUSD conversion','copyright':'CARLA team / Computer Vision Center (CC BY 4.0); NEWSLab NTU original USD export'},'scene':0,'scenes':[{'nodes':[0]}],
  'nodes':[{'name':name+' original Z-up rig to game Y-up','rotation':[-math.sqrt(.5),0,0,math.sqrt(.5)],'children':[]}],
  'buffers':[{'byteLength':0}],'bufferViews':[],'accessors':[],'meshes':[],'materials':[],'skins':[],'animations':[],'images':[],'textures':[],'samplers':[{'wrapS':10497,'wrapT':10497,'magFilter':9729,'minFilter':9987}]}
 binary=bytearray()
 def view(blob,target=None):
  while len(binary)%4:binary.append(0)
  off=len(binary);binary.extend(blob);v={'buffer':0,'byteOffset':off,'byteLength':len(blob)}
  if target:v['target']=target
  i=len(doc['bufferViews']);doc['bufferViews'].append(v);return i
 def acc(a,ct,ty,target=None,bounds=False):
  arrays={5126:'<f4',5123:'<u2',5125:'<u4'}
  ar=np.ascontiguousarray(a,dtype=arrays[ct]);v=view(ar.tobytes(),target)
  k={'bufferView':v,'componentType':ct,'count':len(ar),'type':ty}
  if bounds:
   k['min']=np.atleast_1d(ar.min(0)).tolist();k['max']=np.atleast_1d(ar.max(0)).tolist()
  i=len(doc['accessors']);doc['accessors'].append(k);return i
 for i,j in enumerate(joints):
  t,q,s=decomposed(Gf.Matrix4d(*rest[i].reshape(-1).tolist()))
  node={'name':j.rsplit('/',1)[-1],'translation':t,'rotation':q,'scale':s}
  doc['nodes'].append(node)
  if parent[i]>=0:doc['nodes'][parent[i]+1].setdefault('children',[]).append(i+1)
  else:doc['nodes'][0]['children'].append(i+1)
 doc['skins'].append({'name':'CARLA actual 66 joint skin','inverseBindMatrices':acc(inverses.reshape(-1,16),5126,'MAT4'),'joints':list(range(1,67)),'skeleton':1})
 texdir=folder/'Materials/Textures';texture_cache={};material_index={};texture_report=[]
 def image_texture(file,role,mask=None):
  if not file:return None
  key=(file,role,mask)
  if key in texture_cache:return texture_cache[key]
  fp=texdir/file
  if not fp.exists():raise FileNotFoundError(fp)
  im=Image.open(fp).convert('RGBA')
  original=im.size;limit=1024 if role=='base' else 512
  if role=='base' and mask:
   mp=texdir/mask
   ma=Image.open(mp).convert('RGB').getchannel('R')
   if ma.size!=im.size:ma=ma.resize(im.size,Image.Resampling.LANCZOS)
   im.putalpha(ma)
  im=resize(im,limit)
  if role=='normal':
   a=np.asarray(im.convert('RGB'),dtype=np.float32)/255;xy=a[:,:,:2]*2-1
   # Source MDL reconstructs positive tangent Z from authored R,G.
   z=np.sqrt(np.maximum(0,1-np.sum(xy*xy,axis=-1)))
   vec=np.dstack([xy,z]);vec/=np.maximum(np.linalg.norm(vec,axis=-1,keepdims=True),1e-5)
   im=Image.fromarray(np.uint8(np.round(np.clip(vec*.5+.5,0,1)*255)),'RGB')
  if role=='orm':im=im.convert('RGB')
  alpha=im.mode=='RGBA' and im.getchannel('A').getextrema()!=(255,255)
  stream=io.BytesIO()
  if alpha or role in ('normal','orm'):
   mime='image/png';im.save(stream,format='PNG',optimize=False)
  else:
   mime='image/jpeg';im.convert('RGB').save(stream,format='JPEG',quality=88,subsampling=0,optimize=True)
  bits=stream.getvalue();idx=len(doc['images'])
  doc['images'].append({'name':file+' '+role,'mimeType':mime,'bufferView':view(bits)})
  ti=len(doc['textures']);doc['textures'].append({'source':idx,'sampler':0})
  texture_cache[key]=ti;texture_report.append({'source':file,'opacityMask':mask,'role':role,'sourceSize':original,'runtimeSize':im.size,'alpha':alpha,'bytes':len(bits)})
  return ti
 def material(mat):
  nm=mat.GetPrim().GetName()
  if nm in material_index:return material_index[nm]
  sh=source_shader(mat)
  pb={'baseColorFactor':[1,1,1,1],'metallicFactor':0.0,'roughnessFactor':.78}
  md={'name':nm,'pbrMetallicRoughness':pb,'doubleSided':True}
  if 'EyeTrans' in nm:
   md.update(alphaMode='BLEND');pb.update(baseColorFactor=[.55,.66,.75,.055],roughnessFactor=.22)
  else:
   base=texname(sh,['BaseColor','Diffuse']);normal=texname(sh,['Normal','NormalMap']);orm=texname(sh,['OcclussionRoughnessMetallic','OclussionRoughnessMetallic']);mask=texname(sh,['OpacityMask'])
   if 'Hair' in nm:pb['roughnessFactor']=.91
   elif '_Eyes' in nm:pb['roughnessFactor']=.33
   elif 'Skin' in nm:pb['roughnessFactor']=.72
   if base:
    idx=image_texture(base,'base',mask);pb['baseColorTexture']={'index':idx}
    if texture_report[-1]['alpha'] or mask or 'Hair' in nm:md.update(alphaMode='MASK',alphaCutoff=.3333)
   else:raise RuntimeError('No authored base texture for '+nm)
   if normal:
    md['normalTexture']={'index':image_texture(normal,'normal'),'scale':.85 if 'Skin' not in nm else .68}
   if orm:
    oi=image_texture(orm,'orm');pb['metallicRoughnessTexture']={'index':oi};md['occlusionTexture']={'index':oi,'strength':.7};pb['roughnessFactor']=1.0
  idx=len(doc['materials']);doc['materials'].append(md);material_index[nm]=idx;return idx
 # Group same material sections without welding source vertices or changing skin.
 grouped={};weight_error=0.;triangles=0;raw_vertex_total=0;skin_arrays=[];winding=[]
 for prim in mesh_prims:
  mesh=UsdGeom.Mesh(prim);pts=np.array(mesh.GetPointsAttr().Get(),dtype='f');norm=np.asarray(mesh.GetNormalsAttr().Get(),dtype='f')
  counts=np.asarray(mesh.GetFaceVertexCountsAttr().Get());idx=np.asarray(mesh.GetFaceVertexIndicesAttr().Get(),dtype='u4').reshape(-1,3)
  assert np.all(counts==3) and len(norm)==len(pts)
  if str(mesh.GetOrientationAttr().Get())=='leftHanded':idx=idx[:,[0,2,1]]
  # Validate majority authored normal direction against actual triangles.
  v=pts[idx];c=np.cross(v[:,1]-v[:,0],v[:,2]-v[:,0]);n=norm[idx].mean(1);winding.append(float(np.mean(np.sum(c*n,1)>=-.000001)))
  uv=np.asarray(UsdGeom.PrimvarsAPI(prim).FindPrimvarWithInheritance('st').ComputeFlattened(),dtype='f').copy();assert len(uv)==len(pts)
  uv[:,1]=1-uv[:,1]
  sb=UsdSkel.BindingAPI(prim);ji=np.asarray(sb.GetJointIndicesPrimvar().ComputeFlattened(),dtype='u2').reshape(len(pts),4);weights=np.asarray(sb.GetJointWeightsPrimvar().ComputeFlattened(),dtype='f').reshape(len(pts),4)
  localj=sb.GetJointsAttr().Get()
  if localj is not None and len(localj):
   remap=np.array([parentnames[str(p)] for p in localj],dtype='u2');ji=remap[ji]
  sums=weights.sum(1);weight_error=max(weight_error,float(np.max(np.abs(sums-1))))
  if np.min(sums)<.98 or np.max(sums)>1.02 or ji.max()>=66:raise RuntimeError('Invalid source weights')
  # Preserve any exact normalized source values; only enforce glTF tolerance.
  if weight_error>1e-5:weights=weights/sums[:,None]
  # Source unused zero-weight joint indices are mathematically irrelevant.
  # Canonicalize only those to zero for glTF portability; positive weights untouched.
  ji=ji.copy();ji[weights==0]=0
  mat=UsdShade.MaterialBindingAPI(prim).ComputeBoundMaterial()[0];m=material(mat)
  grouped.setdefault(m,[]).append((pts,norm,uv,ji,weights,idx))
  skin_arrays.append((pts,ji,weights))
  triangles+=len(idx);raw_vertex_total+=len(pts)
 render_prims=[]
 for mat,parts in grouped.items():
  offsets=np.r_[0,np.cumsum([len(p[0]) for p in parts])]
  attrs={name:acc(np.concatenate([p[j] for p in parts]),typ,ct,34962,name=='POSITION') for j,(name,typ,ct) in enumerate([('POSITION',5126,'VEC3'),('NORMAL',5126,'VEC3'),('TEXCOORD_0',5126,'VEC2'),('JOINTS_0',5123,'VEC4'),('WEIGHTS_0',5126,'VEC4')])}
  ind=np.concatenate([np.asarray(p[5]+offsets[j],dtype=np.uint32).reshape(-1) for j,p in enumerate(parts)])
  if 'normalTexture' in doc['materials'][mat]:
   # Source does not ship tangent attributes. Derive an orthonormal tangent
   # directly from original position/normal/UV triangles and UV handedness.
   p=np.concatenate([part[0] for part in parts]);n=np.concatenate([part[1] for part in parts]);uv=np.concatenate([part[2] for part in parts]);ix=ind.reshape(-1,3)
   e1=p[ix[:,1]]-p[ix[:,0]];e2=p[ix[:,2]]-p[ix[:,0]];u1=uv[ix[:,1]]-uv[ix[:,0]];u2=uv[ix[:,2]]-uv[ix[:,0]];den=u1[:,0]*u2[:,1]-u1[:,1]*u2[:,0]
   safe=np.abs(den)>1e-10;invd=np.zeros_like(den);invd[safe]=1/den[safe]
   t=(e1*u2[:,1,None]-e2*u1[:,1,None])*invd[:,None];b=(e2*u1[:,0,None]-e1*u2[:,0,None])*invd[:,None]
   tang=np.zeros_like(p);bit=np.zeros_like(p)
   for k in range(3):np.add.at(tang,ix[:,k],t);np.add.at(bit,ix[:,k],b)
   nn=n/np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-8)
   tang-=nn*np.sum(nn*tang,axis=-1,keepdims=True)
   bad=np.linalg.norm(tang,axis=-1)<1e-7;axis=np.tile([1.,0,0],(len(p),1));axis[np.abs(nn[:,0])>.8]=[0,1.,0]
   tang[bad]=np.cross(axis[bad],nn[bad]);tang/=np.maximum(np.linalg.norm(tang,axis=-1,keepdims=True),1e-9)
   sign=np.where(np.sum(np.cross(nn,tang)*bit,axis=-1)<0,-1.,1.)
   attrs['TANGENT']=acc(np.c_[tang,sign],5126,'VEC4',34962)
  render_prims.append({'attributes':attrs,'indices':acc(ind,5123 if offsets[-1]<65536 else 5125,'SCALAR',34963),'material':mat,'mode':4})
 doc['meshes'].append({'name':name+' original textured human','primitives':render_prims})
 # Skeleton and mesh are sibling scene roots. Axis conversion lives on the
 # authored rig root, so the joint matrices transform the mesh correctly,
 # with no ignored transform on the skinned mesh itself.
 doc['scenes'][0]['nodes'].append(len(doc['nodes']));doc['nodes'].append({'name':name+' skinned model','mesh':0,'skin':0})
 # Authored original idle and walk tracks; only reduce idle sample rate to 15Hz.
 # File NPZ is packaged alongside source USD by same distributor, no synthetic motion.
 animation_report={};all_pts=np.concatenate([a[0] for a in skin_arrays]);all_ji=np.concatenate([a[1] for a in skin_arrays]);all_w=np.concatenate([a[2] for a in skin_arrays])
 source_samples=[]
 for kind in ['walk','idle']:
  npz=np.load(src/model/(kind+'.npz'))
  other=[str(x) for x in npz['joints']];indices=[other.index(j) for j in joints]
  translation=npz['translations'][:,indices];rotation=npz['rotations'][:,indices].copy();scales=npz['scales'][indices]
  nframe=len(translation);fps=float(npz['fps'])
  for i in range(1,nframe):
   signs=np.sum(rotation[i]*rotation[i-1],axis=1)<0;rotation[i,signs]*=-1
  qnorm=np.linalg.norm(rotation,axis=-1,keepdims=True);rotation/=qnorm
  # Verify distributed NPZ directly against authored USD walk clip.
  compare=None
  if kind=='walk':
   aj=[str(x) for x in animation.GetJointsAttr().Get()];remap=[aj.index(j) for j in joints];errors=[]
   for f in (0,10,20,30,40):
    aq=animation.GetRotationsAttr().Get(f);qt=np.array([list(aq[j].GetImaginary())+[aq[j].GetReal()] for j in remap])
    tr=np.asarray(animation.GetTranslationsAttr().Get(f))[remap]
    errors.append(max(float(np.max(np.abs(tr-translation[f]))),float(np.max(np.minimum(np.max(np.abs(qt-rotation[f]),axis=-1),np.max(np.abs(qt+rotation[f]),axis=-1))))))
   compare=max(errors)
   if compare>1e-4:raise RuntimeError('NPZ and USD differ')
  indices_keep=list(range(0,nframe,2 if kind=='idle' else 1))
  if indices_keep[-1]!=nframe-1:indices_keep.append(nframe-1)
  times=np.asarray(indices_keep,dtype='f')/fps;ta=acc(times,5126,'SCALAR',bounds=True)
  anim={'name':kind.capitalize(),'samplers':[],'channels':[]}
  for b in range(66):
   for path,data in [('translation',translation[indices_keep,b]),('rotation',rotation[indices_keep,b])]:
    ty='VEC4' if path=='rotation' else 'VEC3';ai=acc(data,5126,ty)
    si=len(anim['samplers']);anim['samplers'].append({'input':ta,'output':ai,'interpolation':'LINEAR'})
    anim['channels'].append({'sampler':si,'target':{'node':b+1,'path':path}})
  doc['animations'].append(anim)
  # Quantify actual skinned pose extents/foot support, not invented model sizes.
  samples=range(0,nframe,max(1,nframe//40));posed=[];feet=[]
  ph=np.c_[all_pts,np.ones(len(all_pts))]
  for f in samples:
   local=np.array([source_local(translation[f,b],rotation[f,b],scales[b]) for b in range(66)])
   world=globals_(local,parent);skin=inverses@world
   ps=np.einsum('ni,nkij->nkj',ph,skin[all_ji]);xyz=np.sum(ps[:,:,:3]*all_w[:,:,None],axis=1)
   posed.append([xyz.min(0).tolist(),xyz.max(0).tolist()])
   footnames=[j for j in joints if j.endswith('/crl_foot__L') or j.endswith('/crl_foot__R')];feet.append([world[joints.index(j),3,:3].tolist() for j in footnames])
  mins=np.asarray([p[0] for p in posed]);maxs=np.asarray([p[1] for p in posed])
  animation_report[kind]={'sourceFrames':nframe,'sourceFPS':fps,'runtimeFrames':len(indices_keep),'duration':(nframe-1)/fps,'sourceNPZvsUSD':compare,'poseMin':mins.min(0).tolist(),'poseMax':maxs.max(0).tolist(),'groundHeight':{'min':float(mins[:,2].min()),'median':float(np.median(mins[:,2])),'max':float(mins[:,2].max())},'maxLoopTranslationDiff':float(np.max(np.abs(translation[0]-translation[-1]))),'sourceFeet':feet}
 doc['buffers'][0]['byteLength']=len(binary)
 js=json.dumps(doc,separators=(',',':')).encode()
 js+=b' '*((-len(js))%4);binary.extend(b'\x00'*((-len(binary))%4))
 glb=struct.pack('<4sII',b'glTF',2,12+8+len(js)+8+len(binary))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(binary),b'BIN\x00')+binary
 path=out/(name+'.glb');path.write_bytes(glb)
 reports[name]={'source':model,'originalVertexCount':raw_vertex_total,'originalTriangles':triangles,'jointCount':len(joints),'restBindError':rest_error,'inverseBindAffineNoiseRemoved':affine_error,'sourceWeightSumError':weight_error,'originalNormalsWindingAgreementMin':min(winding),'sourceUVVertices':raw_vertex_total,'materialDraws':len(render_prims),'animations':animation_report,'textures':texture_report,'runtimeBytes':len(glb),'sha256':hashlib.sha256(glb).hexdigest()}
 print(name,len(glb),'bytes',triangles,'triangles',len(render_prims),'groups','skin error',weight_error,'rest error',rest_error,'clips',[(k,v['duration'],v['groundHeight']) for k,v in animation_report.items()],flush=True)
(out/'source-conversion-report.json').write_text(json.dumps(reports,indent=2))

