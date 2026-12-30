from pathlib import Path
import zipfile,io,os,threading,concurrent.futures
from PIL import Image
root=Path(__file__).resolve().parent
source=root/'Bistro_v5_2';source.mkdir(exist_ok=True)
textures=root/'web-textures';textures.mkdir(exist_ok=True)
with zipfile.ZipFile(root/'Bistro_v5_2.zip') as z:
 for item in z.infolist():
  if item.filename.endswith(('BistroExterior.fbx','BistroExterior.pyscene','LICENSE.txt','README.txt','CHANGELOG.txt','san_giuseppe_bridge_4k.hdr')):
   z.extract(item,root)
 names=[i.filename for i in z.infolist() if i.filename.lower().endswith(('.dds','.tga'))]
 print('Source meshes extracted; converting',len(names),flush=True)
 local=threading.local()
 def work(n):
  try:
   if not hasattr(local,'z'): local.z=zipfile.ZipFile(root/'Bistro_v5_2.zip')
   a=Image.open(io.BytesIO(local.z.read(n))).convert('RGBA');key=Path(n).stem
   # Keep larger images for architectural close-up, lower data maps to 512 px.
   m=1024 if key.lower().endswith('_basecolor') else 512;a.thumbnail((m,m),Image.Resampling.LANCZOS)
   if key.lower().endswith('_normal'):
    from PIL import ImageOps
    r,g,b,_=a.split();a=Image.merge('RGB',(r,ImageOps.invert(g),b))
   elif a.getchannel('A').getextrema()!=(255,255):pass
   else:a=a.convert('RGB')
   p=textures/(key+('.png' if a.mode=='RGBA' else '.jpg'))
   if a.mode=='RGBA':a.save(p,optimize=False,compress_level=4)
   else:a.save(p,quality=85,optimize=True)
   return n,p.stat().st_size
  except Exception as e:return n,str(e)
 with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
  sizes={n:s for n,s in pool.map(work,names)}
 print('converted',sum(isinstance(x,int) for x in sizes.values()),'bytes',sum(x for x in sizes.values() if isinstance(x,int)),'errors',[x for x in sizes.items() if isinstance(x[1],str)][:20],flush=True)
