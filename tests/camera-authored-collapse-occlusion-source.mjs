/** Lightweight authenticated V6 actor65 test. Load just two original
 * source meshes, selected original instance matrices, and nearby authored
 * pavement triangles. No full city decode, textures or renderer. */
import * as T from 'three';
import fs from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createCityDestructionIndex} from '../src/town10-city-destruction.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';
import {createMapNavigation} from '../src/player-navigation.ts';
import {cameraTriangleContact} from '../src/camera-source-occlusion.ts';
if(os.freemem()<1400*1048576)throw Error('Low memory guard: leave actual browser session undisturbed');
globalThis.location=new URL('http://127.0.0.1/?patrol=1&map=town10&world=1&feel=1&sandbox=1&physics=cpu&cityShells=2');
const base='public/assets/environment-town10/',doc=JSON.parse(fs.readFileSync(base+'town10-v6.gltf','utf8'));
const fd=fs.openSync(base+doc.buffers[0].uri,'r'),types={5121:[Uint8Array,1],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]},sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4},v=(...p)=>new T.Vector3(...p);
function attr(id){
 const a=doc.accessors[id],b=doc.bufferViews[a.bufferView],[C,w]=types[a.componentType],n=sizes[a.type],stride=b.byteStride??w*n;
 const data=Buffer.alloc((a.count-1)*stride+w*n);fs.readSync(fd,data,0,data.length,(a.byteOffset??0)+(b.byteOffset??0));const out=new C(a.count*n);
 for(let i=0;i<a.count;i++)for(let j=0;j<n;j++){const k=i*stride+j*w;out[i*n+j]=a.componentType===5126?data.readFloatLE(k):a.componentType===5125?data.readUInt32LE(k):a.componentType===5123?data.readUInt16LE(k):data.readUInt8(k)}
 return new T.BufferAttribute(out,n);
}
function geo(p){const g=new T.BufferGeometry();g.setAttribute('position',attr(p.attributes.POSITION));g.setAttribute('normal',attr(p.attributes.NORMAL));g.setAttribute('uv',attr(p.attributes.TEXCOORD_0));g.setIndex(attr(p.indices));g.computeBoundingBox();g.computeBoundingSphere();return g}
const scene=new T.Scene(),stage=new T.Group();stage.position.set(-22.5,0,-26.967);stage.quaternion.fromArray(doc.nodes[0].rotation);scene.add(stage);stage.updateWorldMatrix(true,true);
const selected=[[25,1944,[-1]],[25,1951,[0,1,2,3]],[25,1958,[-1]]];
const slots=new Map(),identities=new Map(),placements=[];
for(const [actor,id,instances]of selected){
 const n=doc.nodes[id],pr=doc.meshes[n.mesh].primitives,group=new T.Group();group.name=n.name.replaceAll(' ','_');group.position.fromArray(n.translation??[0,0,0]);group.quaternion.fromArray(n.rotation??[0,0,0,1]);group.scale.fromArray(n.scale??[1,1,1]);stage.add(group);
 const ext=n.extensions?.EXT_mesh_gpu_instancing?.attributes,tr=ext?attr(ext.TRANSLATION):null,ro=ext?attr(ext.ROTATION):null,sc=ext?attr(ext.SCALE):null;
 const meshes=pr.map(p=>{const mat=new T.MeshStandardMaterial({name:doc.materials[p.material].name,side:doc.materials[p.material].doubleSided?T.DoubleSide:T.FrontSide});const mesh=ext?new T.InstancedMesh(geo(p),mat,tr.count):new T.Mesh(geo(p),mat);mesh.name=group.name;group.add(mesh);return mesh});
 group.updateWorldMatrix(true,true);
 if(ext){const zero=new T.Matrix4().makeScale(0,0,0);for(let i=0;i<tr.count;i++){const matrix=instances.includes(i)?new T.Matrix4().compose(v().fromBufferAttribute(tr,i),new T.Quaternion().fromArray(ro.array,i*4),v().fromBufferAttribute(sc,i)):zero;meshes.forEach(m=>m.setMatrixAt(i,matrix))}}
 const assoc=new Map();
 for(const i of instances){if(ext&&i>=tr.count)continue;
  assoc.set(i,actor);const pieces=meshes.map(mesh=>{const matrix=mesh.matrixWorld.clone();if(ext){const tmp=new T.Matrix4();mesh.getMatrixAt(i,tmp);matrix.multiply(tmp)}const bounds=mesh.geometry.boundingBox.clone().applyMatrix4(matrix);return {mesh,matrix,bounds}});
  const bounds=pieces.reduce((b,p)=>b.union(p.bounds),new T.Box3());placements.push({node:group,name:group.name,instance:i,pieces,bounds,distance:bounds.distanceToPoint(v())});
 }
 slots.set(group,assoc);identities.set(group,id);
}
const city=createCityDestructionIndex(slots,identities,placements,new Set(),scene,2),surface=new T.Group();surface.name='Actual district source navigation';scene.add(surface);
const mat=new T.MeshBasicMaterial();city.fillMissing(mat);for(const t of city.tileRoots.values())surface.add(t);surface.userData.cityBreak=city;
const areas=[25].map(actor=>city.parts.filter(p=>p.actor===actor).reduce((b,p)=>b.union(p.box),new T.Box3()).expandByScalar(14));
let sourceGround=0;
for(const [id,n] of doc.nodes.entries()){
 if(n.mesh==null||n.extensions?.EXT_mesh_gpu_instancing||!/^Town10HD_(?:Road_(?:Road|Curb|Gutter|Sidewalk)|Terrain_Ground)_/i.test(n.name??''))continue;
 const local=new T.Matrix4().compose(v(...(n.translation??[0,0,0])),new T.Quaternion(...(n.rotation??[0,0,0,1])),v(...(n.scale??[1,1,1]))).premultiply(stage.matrixWorld);
 for(const p of doc.meshes[n.mesh].primitives){const a=doc.accessors[p.attributes.POSITION],b=new T.Box3(v(...a.min),v(...a.max)).applyMatrix4(local);if(!areas.some(box=>box.intersectsBox(b)))continue;const m=new T.Mesh(geo(p),mat);m.matrixAutoUpdate=false;m.matrix.copy(local);m.userData.sourceName=n.name;m.userData.sourceMaterial=doc.materials[p.material].name;surface.add(m);sourceGround+=m.geometry.index.count/3}
}
fs.closeSync(fd);scene.updateWorldMatrix(true,true);
const native=JSON.parse(fs.readFileSync('docs/qa-town10-world/rebuild-mixed-roster-licensed-full-flight-route-20261226/report.json','utf8')).states['act-3-wing-1-enemy-2-mech-contact'];
const report={checks:{},kind:'actual V6 West Town10 actor25 / physical Rapier collapse / immutable recorded 5204 camera coordinates as reference, not identical simulation',native:{player:native.position,camera:native.cameraPosition,forward:native.forward,oldRecordedBoom:native.mobility.flightCamera.boom}};let D,old,nav;
const out=(key,p)=>{report.checks[key]=!!p;if(!p)console.error('FAIL',key)};
const path=(a,b,forward)=>{nav.beginCameraFrame(a);return {old:old.cameraDistance(a,b),guarded:nav.cameraDistance(a,b,forward),full:a.distanceTo(b)}};
const raySame=(a,b)=>{const d=b.clone().sub(a).normalize(),n=a.distanceTo(b);return old.ray(a,d,n)===nav.ray(a,d,n)};
try{
 const A=v(-2,-1,0),B=v(2,-1,0),C=v(0,2,0);
 out('sphere exact face contact both orientations and true edge contact outside center ray',Math.abs(cameraTriangleContact(v(0,0,2),v(0,0,-1),4,.17,A,B,C)-1.83)<1e-6&&Math.abs(cameraTriangleContact(v(0,0,-2),v(0,0,1),4,.17,A,B,C)-1.83)<1e-6&&cameraTriangleContact(v(0,2.1,2),v(0,0,-1),4,.17,A,B,C)<1.9);
 out('opening/gap is not filled by triangle bounds and touching origin can retreat',cameraTriangleContact(v(1.9,1.8,2),v(0,0,-1),4,.17,A,B,C)===4&&cameraTriangleContact(v(0,0,.11),v(0,0,1),4,.17,A,B,C)===4&&cameraTriangleContact(v(0,0,.11),v(0,0,-1),4,.17,A,B,C)===0);
 D=await createImportedDestruction(scene,{objects:[],city,collisionSurface:surface,worldMode:true,feel:true,sandbox:true,groundHalfExtent:190,maxDynamic:388,maxLiveBodies:88,maxReleasesPerBlast:36});
 old=await createMapNavigation({surface,bounds:new T.Box3(v(-174,-4,-178),v(151,195,167))});
 // A separate copy of the city dirty queue would be wasted. The fixture
 // deliberately syncs both query worlds before measuring static comparisons.
 nav=await createMapNavigation({surface,bounds:new T.Box3(v(-174,-4,-178),v(151,195,167)),cameraSourceScene:scene});
 const target=v(-22.25392576,1.59229855,11.01500244),origin=v(-10.6539,2.245,9.915),direction=target.clone().sub(origin).normalize(),h=city.raycastShell(origin,direction,60);assert(h?.part.actor===25);
 D.blast(origin.clone().addScaledVector(direction,h.distance),9.2,74);for(let i=0;i<120;i++)D.update(1/60);
 // Both physics query worlds must process the exact same release dirty tiles;
 // navigation instances are separate only to distinguish camera-only change.
 for(const k of city.tileRoots.keys())city.dirty.add(k);old.sync();for(const k of city.tileRoots.keys())city.dirty.add(k);nav.sync();
 report.nativeSameCoordinates=path(v(...native.position).add(v(0,1.70,0)),v(...native.cameraPosition),v(...native.forward));
 const adapter=scene.getObjectByName('AUTHORED ASSETS · rigid body adapter');assert(adapter);adapter.updateWorldMatrix(true,true);
 report.excludedNavBodies=D.getTargets().filter(t=>t.loose&&!surface.userData.dynamicSourceDebris().some(b=>b.id===t.id||b.id.startsWith(t.id+"/hull"))).map(t=>({id:t.id,half:t.half,position:t.position,name:t.name}));
 const tri=new T.Triangle(),a=v(),b=v(),c=v(),normal=v(),center=v(),hits=[];let scan=0;
 // Choose rays through actually rendered released geometry, where the prior
 // navigation-only sphere cast fails to see an authentic source facade.
 adapter.traverseVisible(o=>{if(!o.isMesh||hits.length>=5||!o.geometry.attributes.position)return;const p=o.geometry.attributes.position,idx=o.geometry.index,ct=(idx?.count??p.count)/3;
  for(let t=0;t<ct&&hits.length<5&&scan<250;t+=Math.max(1,Math.floor(ct/35))){const k=t*3;a.fromBufferAttribute(p,idx?idx.getX(k):k).applyMatrix4(o.matrixWorld);b.fromBufferAttribute(p,idx?idx.getX(k+1):k+1).applyMatrix4(o.matrixWorld);c.fromBufferAttribute(p,idx?idx.getX(k+2):k+2).applyMatrix4(o.matrixWorld);tri.set(a,b,c);if(tri.getArea()<.035)continue;tri.getMidpoint(center);tri.getNormal(normal);if(center.y<2.2||Math.abs(normal.y)>.87)continue;scan++;
  const start=center.clone().addScaledVector(normal,-2.0),end=center.clone().addScaledVector(normal,2.0);const measured=path(start,end,normal.clone().negate());
  if(measured.old>3.7&&measured.guarded<2.05&&measured.guarded>.15&&raySame(start,end)){hits.push({mesh:o.name,id:o.parent?.userData.cityReplicaId??o.parent?.name,triangle:t,sourcePoint:center.toArray(),normal:normal.toArray(),eye:start.toArray(),lens:end.toArray(),...measured,exactAimUnchanged:true})}
  const tangent=v(0,1,0).cross(normal).normalize();if(tangent.lengthSq()<.5)continue;
  for(const sign of [-1,1])for(const offset of [.19,.22,.27,.35]){
   if(hits.length>=5)break;const surfaceNormal=normal.clone().multiplyScalar(sign),side=tangent.clone();const e=center.clone().addScaledVector(surfaceNormal,offset),s=e.clone().addScaledVector(side,4.2);
   const look=side.clone().addScaledVector(surfaceNormal,-.32).normalize(),guarded=path(s,e,look);
   if(guarded.old>4.1&&guarded.guarded<3.65&&guarded.guarded>.15&&raySame(s,e))hits.push({mesh:o.name,id:o.parent?.userData.cityReplicaId??o.parent?.name,triangle:t,sourcePoint:center.toArray(),normal:surfaceNormal.toArray(),eye:s.toArray(),lens:e.toArray(),forward:look.toArray(),optical:true,...guarded,exactAimUnchanged:true});
  }
  }
 });
 report.missedByOldSphere=hits;report.scanned=scan;report.guard=nav.cameraSourceStats();report.destruction={released:D.getStats().destroyed,coherent:D.getStats().cityBuildings.coherentReleased,actualContacts:D.getStats().cityBuildings.landmark.uniqueRetainedContactPairs};
 out('actual source collapse occurs with visible released physical architecture',report.destruction.released>=10&&report.destruction.coherent>0);
 out('old full camera boom through real fallen architecture now retracts safely on actual face and never changes aim',hits.length>=1&&hits.every(q=>q.exactAimUnchanged));
 out('actual camera queries keep strict local geometry/cache budgets',report.guard.overflow===0&&report.guard.cachedTriangles<=180000&&report.guard.peakTestsPerQuery<=18000);
 // CPU-only representative local camera query cost; not a full city FPS claim.
 const samples=[];for(let i=0;i<120;i++){const h=hits[i%hits.length];if(!h)break;const eye=v(...h.eye),lens=v(...h.lens),f=v(...(h.forward??h.normal));const start=performance.now();nav.beginCameraFrame(eye);nav.cameraDistance(eye,lens,f);nav.cameraDistance(eye,lens.clone().add(v(.2,0,.1)),f);nav.cameraDistance(eye,lens.clone().add(v(-.1,.2,0)),f);samples.push(performance.now()-start)}samples.sort((a,b)=>a-b);report.localCPU={frames:samples.length,threeQueriesPerFrame:true,medianMs:samples[Math.floor(samples.length*.5)],p95Ms:samples[Math.floor(samples.length*.95)]};
 const clearStart=v(-12,30,2),clearEnd=v(-12,30,6);report.clearPath=path(clearStart,clearEnd,v(0,0,-1));out('open sky and ordinary clear shoulder remain unchanged',Math.abs(report.clearPath.guarded-report.clearPath.full)<1e-5);
 for(let i=0;i<30;i++)D.update(1/60);const before=nav.cameraSourceStats();nav.beginCameraFrame(v(...hits[0]?.eye??clearStart.toArray()));nav.cameraDistance(v(...hits[0]?.eye??clearStart.toArray()),v(...hits[0]?.lens??clearEnd.toArray()));out('live source transforms refreshed for later physics frames',nav.cameraSourceStats().frames>before.frames);
 D.reset();for(const k of city.tileRoots.keys())city.dirty.add(k);old.sync();for(const k of city.tileRoots.keys())city.dirty.add(k);nav.sync();const afterReset=nav.cameraSourceStats();path(clearStart,clearEnd,v(0,0,-1));out('reset clears replicas without fabricated new source or stale visible body',D.getStats().destroyed===0&&!city.parts.some(c=>c.loose)&&nav.cameraSourceStats().looseContacts===afterReset.looseContacts);
}catch(e){report.error=e.stack;console.error(report.error)}finally{D?.dispose();old?.dispose();nav?.dispose();report.rssMiB=Math.round(process.memoryUsage().rss/1048576);fs.mkdirSync('docs/qa-town10-world/rebuild-major-collapse',{recursive:true});fs.writeFileSync('docs/qa-town10-world/rebuild-major-collapse/camera-authored-collapse-occlusion-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2))}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;
