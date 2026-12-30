"""Expand the living city only on original verified Town10 source raster.
Uses the same source-distance and A* functions as the existing route audit.
Additional exact collision verification is a separate acceptance step.
"""
from pathlib import Path
base=Path('scripts/environment/derive-town10-pedestrian-routes.py')
prefix=base.read_text(encoding='utf-8').split('spec=[',1)[0].replace("out/'sidewalk-raster.npz'","out/'full-city-source'/'sidewalk-raster.npz'")
exec(compile(prefix,str(base),'exec'))
# Use actual support failures as exclusion evidence, separate from original
# four-route audit mask. A route can only be shipped when the exact check passes.
extra=out/'expansion-exact-exclusions.json'
if extra.exists() and '--exclude' in __import__('sys').argv:
 for x,z in json.loads(extra.read_text()):
  cv2.circle(obs,(round((x-X0)*PPM),round((z-Z0)*PPM)),3,255,-1)
 valid=sidewalk & cv2.bitwise_not(obs)
 dist0=cv2.distanceTransform(valid,cv2.DIST_L2,5)/PPM
# Each closed journey follows a real connected sidewalk island or perimeter,
# with no new unmarked crossing. The original four routes never change.
specs=[
('Outer park and waterfront promenade',[(-101,-103),(32,-103),(72,-93),(95,-47),(95,-2),(95,60),(68,103),(34,118),(-60,118),(-104,110),(-132,85),(-145,35),(-145,-26),(-143,-59),(-127,-82),(-109,-100)],16),
('Northwest plaza circuit',[(-118,-53),(-107,-72),(-95,-77),(-82,-72),(-82,-46),(-84,-27),(-104,-23),(-117,-26)],5),
('West park and civic gardens',[(-118,14),(-117,43),(-111,67),(-97,85),(-84,92),(-82,63),(-82,32),(-84,13),(-105,7)],7),
('South waterfront civic promenade',[(-56,59),(-55,82),(-50,94),(-16,95),(31,95),(57,92),(70,78),(70,60),(70,51),(40,48),(-25,48),(-53,52)],10),
('Museum north facade and west gardens',[(-53,-32),(-53,-58),(-53,-72),(-46,-77),(0,-77),(48,-77),(66,-64),(70,-46),(68,-36),(70,-57),(63,-70),(47,-78),(0,-78),(-45,-78),(-55,-65),(-55,-35)],10),
('Market south loop west',[(-54,14),(-53,25),(-48,29),(-15,31),(5,31),(10,27),(10,17),(7,29),(-10,31),(-40,31),(-55,24)],5),
('Market south loop east',[(29,14),(30,27),(36,31),(56,31),(68,30),(70,22),(70,13),(68,27),(53,31),(33,31)],5)
]
routes=[];results=[];im=Image.open(out/'sidewalk-network.png').convert('RGB');d=ImageDraw.Draw(im)
for name,anchors,count in specs:
 try:
  filt=dist0;coarse=filt[::STEP,::STEP];pts=[]
  an=[closest(coarse,a,threshold=.67,maxr=6) for a in anchors]
  for a,b in zip(an,an[1:]+an[:1]):
   pp=simplify(np.array([point(x) for x in astar(coarse,a,b,filt,threshold=.64)]),filt)
   pts.extend(pp[:-1])
  pts.append(pts[0]);pts=resample(np.array(pts));pix=pixel(pts);cl=filt[pix[:,1],pix[:,0]]
  if float(cl.min())<.54:raise RuntimeError('marginal source clearance '+str(cl.min()))
  length=float(np.linalg.norm(np.diff(np.vstack([pts,pts[:1]]),axis=0),axis=1).sum())
  phases=[round((j+.55)/count,4) for j in range(count)]
  routes.append({'name':name,'count':count,'points':[[round(float(x),3),round(float(z),3),0,False] for x,z in pts],'spawnPhases':phases})
  results.append({'name':name,'samples':len(pts),'lengthM':length,'minRasterClearanceM':float(cl.min()),'count':count,'status':'raster verified; exact support pending'})
  color=['#75f0ff','#efbc74','#f569c7','#99fa67','#f1f292','#a9a7f4','#fff'][len(results)-1]
  for x,y in pix:d.ellipse((x-1,y-1,x+1,y+1),fill=color)
  print(results[-1],flush=True)
 except Exception as e:print('SKIP',name,e,flush=True)
out=Path('docs/qa-pedestrians')
(out/'expansion-raster-routes.json').write_text(json.dumps(routes,separators=(',',':')))
(out/'expansion-raster-audit.json').write_text(json.dumps(results,indent=2))
im.save(out/'expansion-raster-routes.png')
