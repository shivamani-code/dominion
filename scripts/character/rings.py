import bpy, math
for n in ['Proxy_Leg_ImgL_Forward','Proxy_Leg_ImgR_Back','DOOM_Sleeve_ImgL','DOOM_Sleeve_ImgR']:
 o=bpy.data.objects[n]
 vs=[o.matrix_world@v.co for v in o.data.vertices]
 print(n)
 for h in [.15,.3,.51,.65,.85,1.0,1.1,1.25,1.45,1.57]:
  z=sorted(vs,key=lambda p:abs(p.z-h))[:12]
  if max(abs(k.z-h) for k in z)>.11:continue
  print(h,[round(sum(v[i] for v in z)/len(z),3) for i in range(3)])
