import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {createMutableSurface,combineMutableSurfaces} from '../src/mutable-surface.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';

const root='public/assets/environment-town10',doc=JSON.parse(fs.readFileSync(path.join(root,'town10-v6.gltf'),'utf8'));
const fd=fs.openSync(path.join(root,doc.buffers[0].uri),'r'),v=(...x)=>new T.Vector3(...x);
const types={5121:[Uint8Array,1],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]},sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function attr(id){const a=doc.accessors[id],b=doc.bufferViews[a.bufferView],[C,w]=types[a.componentType],n=sizes[a.type],stride=b.byteStride??w*n;
 const data=Buffer.alloc((a.count-1)*stride+w*n);fs.readSync(fd,data,0,data.length,(a.byteOffset??0)+(b.byteOffset??0));const out=new C(a.count*n);
 for(let i=0;i<a.count;i++)for(let j=0;j<n;j++){const k=i*stride+j*w;out[i*n+j]=a.componentType===5126?data.readFloatLE(k):a.componentType===5125?data.readUInt32LE(k):a.componentType===5123?data.readUInt16LE(k):data.readUInt8(k)}
 return new T.BufferAttribute(out,n);
}
const scene=new T.Scene(),stage=new T.Group(),parent=new T.Group();scene.add(stage,parent);stage.quaternion.fromArray(doc.nodes[0].rotation);stage.position.set(-22.5,0,-26.967);
const plans=[{road:21,x:3,z:-12.6},{road:22,x:44,z:-13},{road:20,x:-44,z:-13},{road:15,x:3,z:40}],surfaces=[];
function g(p){const g=new T.BufferGeometry();g.setAttribute('position',attr(p.attributes.POSITION));g.setAttribute('normal',attr(p.attributes.NORMAL));g.setAttribute('uv',attr(p.attributes.TEXCOORD_0));g.setIndex(attr(p.indices));g.computeBoundingBox();g.computeBoundingSphere();return g}
for(const plan of plans){
 const bounds=new T.Box3(v(plan.x-6,-.01,plan.z-4.5),v(plan.x+6,.01,plan.z+4.5));let road;const marks=[];
 for(const n of doc.nodes.filter(({name=''})=>name.startsWith('Town10HD_Road_Road_'+plan.road+'Node_')||name.startsWith('Town10HD_Road_Marking_'+(plan.road-1)+'Node'))){
  const part=new T.Group();part.position.fromArray(n.translation);part.quaternion.fromArray(n.rotation);part.scale.fromArray(n.scale);stage.add(part);
  for(const p of doc.meshes[n.mesh].primitives){const m=new T.Mesh(g(p),new T.MeshStandardMaterial({name:doc.materials[p.material].name}));m.name=n.name;part.add(m);part.updateWorldMatrix(true,true);
   if(!bounds.intersectsBox(new T.Box3().setFromObject(m)))continue;if(n.name.includes('Road_Road_'))road=m;else marks.push(m)
  }
 }
 assert(road);surfaces.push(createMutableSurface(road,marks,bounds,parent,{cellSize:plan.road===21?.28:.50,maxStrokes:4}));
}
const m=combineMutableSurfaces(surfaces),report={checks:{},regions:[],type:'Exact CARLA campaign road source geometry; actual Rapier CPU, no renderer or whole-city load'};
globalThis.location=new URL('http://127.0.0.1/?patrol=1&world=1&physics=cpu');
let D,F;const out=(name,pass)=>{report.checks[name]=!!pass;if(!pass)console.error('FAIL',name)};
try{
 D=await createImportedDestruction(scene,{objects:[],worldMode:true,feel:true,sandbox:true,mutableSurface:m});
 const sample=(x,z)=>v(x,m.sampleHeight(x,z).current,z);
 for(const [i,p] of plans.entries()){
   const region=surfaces[i],a=sample(p.x-1.7,p.z),b=sample(p.x+1.7,p.z),c=sample(p.x,p.z+2.5);
   const first=D.deformGround(a,4.5,1.35,'hostile'),h=region.sampleHeight(a.x,a.z).current;
   const second=D.deformGround(sample(b.x,b.z),4.5,.9,'hostile'),before=region.revision();
   const denied=D.deformGround(sample(c.x,c.z),4.5,1.05,'hostile'),count=region.stats().fracture.strokes;
   const playerDeep=D.deformGround(sample(a.x,a.z),4.5,1.16,'player'),after=region.sampleHeight(a.x,a.z).current,actualRev=region.revision();
   const playerNew=D.deformGround(sample(c.x,c.z),4.5,1.16,'player'),afterStrokes=region.stats().fracture.strokes;
   const d=region.collisionData(),world=new R.World({x:0,y:-9.81,z:0});world.createCollider(R.ColliderDesc.trimesh(d.positions,d.index));world.step();
   const q=world.castRay(new R.Ray({x:a.x,y:5,z:a.z},{x:0,y:-1,z:0}),10,true),delta=Math.abs(5-q.timeOfImpact-region.sampleHeight(a.x,a.z).current);world.free();
   report.regions.push({center:region.stats().center,first:first.changed,second:second.changed,hostileCenterY:h,denied:denied.changed,before,after:actualRev,strokesBefore:count,playerDeep:playerDeep.changed,playerNew:playerNew.changed,deepenedY:after,afterStrokes,collisionError:delta});
 }
 out('each of four actual campaign road districts preserves fresh player strike capacity under repeated hostile attacks',report.regions.every(q=>q.first>20&&q.second>20&&q.denied===0&&q.strokesBefore===2&&q.playerNew>38&&q.afterStrokes===3));
 out('hostile cannot consume full player cratering depth; player deepening actually changes source vertices and revision',report.regions.every(q=>q.hostileCenterY> -1.08&&q.deepenedY<q.hostileCenterY-.06&&q.playerDeep>38&&q.after>q.before));
 out('after hostile and player changes independent Rapier rays still match actual street geometry',report.regions.every(q=>q.collisionError<.005));
 report.reserveStats=D.getStats().terrainImpacts;out('measured hostile reserve refusals and real distinct player events',report.reserveStats.hostileRoadReserveRefusals===4&&report.reserveStats.playerRoadChanges===8&&report.reserveStats.hostileRoadChanges===8);
 D.reset();
 // Genuine CARLA trashcan geometry in a solver-only controlled drop fixture.
 // Clone source geometry and original source slot transform, then place the
 // clone at the tested road. We are not claiming the original placement moved.
 const node=doc.nodes[2934],pr=doc.meshes[node.mesh].primitives,ext=node.extensions.EXT_mesh_gpu_instancing.attributes,tr=attr(ext.TRANSLATION),ro=attr(ext.ROTATION),sc=attr(ext.SCALE);
 const original=new T.Matrix4().compose(v().fromBufferAttribute(tr,0),new T.Quaternion().fromArray(ro.array,0),v().fromBufferAttribute(sc,0)).premultiply(stage.matrixWorld);
 const fixture=new T.Scene(),prop=new T.Group();prop.name=node.name;fixture.add(prop);
 for(const p of pr){const mesh=new T.Mesh(g(p),new T.MeshStandardMaterial({name:doc.materials[p.material].name}));mesh.matrixAutoUpdate=false;mesh.matrix.copy(original);prop.add(mesh)}
 fixture.updateWorldMatrix(true,true);const center=new T.Box3().setFromObject(prop,true).getCenter(v());prop.position.copy(v(3,1.1,-12.6).sub(center));fixture.updateWorldMatrix(true,true);
 F=await createImportedDestruction(fixture,{objects:[prop],worldMode:true,feel:true,sandbox:true,mutableSurface:m,maxDynamic:8,maxLiveBodies:8});
 const start=F.getTargets()[0];F.blast(v(...start.center),1.1,12,v(0,-1,0));for(let i=0;i<510;i++)F.update(1/60);
 const settled=F.getTargets()[0],origin=v(settled.position[0],4,settled.position[2]),down=v(0,-1,0),dist=F.raycastLoose(origin,down,8);
 const point=origin.clone().addScaledVector(down,dist??0);
 report.rubble={source:node.name,start,settled,point:point.toArray(),rayDistance:dist};
 out('clone of actual source prop settles on road; ray finds a real loose oriented hull',settled.loose&&!settled.active&&dist!==undefined&&point.y>.24&&point.y<1.75&&F.getStats().contactEvents>0);
 // Actual slot 8 action order: blast reanimates rubble before deformation.
 F.blast(point,9.2,74);const result=F.deformGround(point,4.5,1.16,'player'),stat=F.getStats().terrainImpacts;report.rubble.transfer={result,stat};
 out('confirmed resting rubble blast commits actual road deformation despite reimpulse',result.changed>38&&stat.restingRubbleTransfers===1&&stat.lastRoadImpact.body===settled.id&&stat.lastRoadImpact.surface[1]<.03);
 const before=m.revision();out('high air, non-supporting surface and outside-gap targets cannot fabricate deformation',F.deformGround(v(3,3.8,-12.6),4.5,1.16,'player').changed===0&&F.deformGround(v(7,1.4,-12.6),4.5,1.16,'player').changed===0&&F.deformGround(v(20,0,-12.6),4.5,1.16,'player').changed===0&&m.revision()===before);
 F.reset();out('global reset clears actual source deformation/reservation/transfer metrics',m.stats().changed===0&&F.getStats().terrainImpacts.restingRubbleTransfers===0);
}catch(e){report.error=e.stack;console.error(report.error)}
finally{fs.closeSync(fd);F?.dispose();D?.dispose();report.rssMiB=Math.round(process.memoryUsage().rss/1048576);const dir='docs/qa-town10-world/rebuild-major-collapse';fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(dir+'/combat-terrain-interop-source-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks,regions:report.regions,rubble:report.rubble?.transfer,error:report.error,rssMiB:report.rssMiB},null,2))}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;