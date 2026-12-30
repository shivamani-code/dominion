"""Bake the actual Town10 street HDR probe from six isolated game-render readbacks.
Input: RGBA16F north-up face rasters exported by tests/qa-city-finish.mjs before.
No OpenGL scene loader, resculpting or procedural building textures involved.
"""
from pathlib import Path
import sys, math, json
import numpy as np, cv2
from PIL import Image
src=Path('docs/qa-city-finish/before'); dst=Path(sys.argv[1])
W,H=512,256
dirs=np.array([[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]],float)
ups=np.array([[0,1,0],[0,1,0],[0,0,-1],[0,0,1],[0,1,0],[0,1,0]],float)
phi=2*math.pi*((np.arange(W)+.5)/W-.5); lat=math.pi*(.5-(np.arange(H)+.5)/H)
ray=np.stack(np.broadcast_arrays(np.cos(lat)[:,None]*np.cos(phi),np.sin(lat)[:,None],np.cos(lat)[:,None]*np.sin(phi)),axis=-1)
z=ray@dirs.T; face=np.argmax(z,axis=-1); captured=np.empty((H,W,3),np.float32)
for k in range(6):
    m=face==k; depth=z[:,:,k]; right=np.cross(dirs[k],ups[k])
    sx=((ray@right)/np.maximum(.01,depth)+1)*96-.5; sy=(1-(ray@ups[k])/np.maximum(.01,depth))*96-.5
    f=np.fromfile(src/f'probe-{k}.rgba16f',dtype='<f2').reshape(192,192,4)[:,:,:3].astype('f')
    captured[m]=cv2.remap(f,sx.astype('f'),sy.astype('f'),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)[m]
sky=cv2.imread('public/assets/lighting/kloofendal_48d_partly_cloudy_puresky_2k.hdr',cv2.IMREAD_UNCHANGED)[:,:,::-1]
a=-2.10; origx=ray[:,:,0]*np.cos(a)-ray[:,:,2]*np.sin(a);origz=ray[:,:,0]*np.sin(a)+ray[:,:,2]*np.cos(a)
u=((np.arctan2(origz,origx)/(2*np.pi)+.5)*sky.shape[1]).astype('f');v=((np.arccos(np.clip(ray[:,:,1],-1,1))/np.pi)*sky.shape[0]).astype('f')
sky=cv2.remap(sky,u,v,cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
def bound(s): return s*np.minimum(1,6/np.maximum(1e-6,s.max(axis=-1,keepdims=True)))
out=.83*bound(captured)+.17*bound(sky)
dst.parent.mkdir(parents=True,exist_ok=True);cv2.imwrite(str(dst),np.ascontiguousarray(out[:,:,::-1].astype('f')))
# The JPG only documents the HDR asset; it is not used for lighting.
display=(np.clip(out/(out+.6),0,1)**(1/2.2)*255).astype('uint8');Image.fromarray(display).save(src/'probe-panorama.jpg',quality=94)
print(dst,dst.stat().st_size,'bytes. HDR range',float(out.min()),float(out.max()))
