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
const selected=[[25,1944,[-1]],[25,1951,[0,1,2,3]],[25,1958,[-1]],[53,1963,[-1]],[53,1965,[0,1,2,3]],[53,1967,[-1]],[53,2273,[-1]]];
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
const areas=[25,53].map(actor=>city.parts.filter(p=>p.actor===actor).reduce((b,p)=>b.union(p.box),new T.Box3()).expandByScalar(14));
let sourceGround=0;
for(const [id,n] of doc.nodes.entries()){
 if(n.mesh==null||n.extensions?.EXT_mesh_gpu_instancing||!/^Town10HD_(?:Road_(?:Road|Curb|Gutter|Sidewalk)|Terrain_Ground)_/i.test(n.name??''))continue;
 const local=new T.Matrix4().compose(v(...(n.translation??[0,0,0])),new T.Quaternion(...(n.rotation??[0,0,0,1])),v(...(n.scale??[1,1,1]))).premultiply(stage.matrixWorld);
 for(const p of doc.meshes[n.mesh].primitives){const a=doc.accessors[p.attributes.POSITION],b=new T.Box3(v(...a.min),v(...a.max)).applyMatrix4(local);if(!areas.some(box=>box.intersectsBox(b)))continue;const m=new T.Mesh(geo(p),mat);m.matrixAutoUpdate=false;m.matrix.copy(local);m.userData.sourceName=n.name;m.userData.sourceMaterial=doc.materials[p.material].name;surface.add(m);sourceGround+=m.geometry.index.count/3}
}
fs.closeSync(fd);scene.updateWorldMatrix(true,true);
let D,nav;const report={checks:{},kind:'actual CARLA east and west source module subset / confirmed hostile-impact strength / CPU Rapier',city:city.stats(),sourceGround,rows:[]};const out=(key,p)=>{report.checks[key]=!!p;if(!p)console.error('FAIL',key)};
try{
 D=await createImportedDestruction(scene,{objects:[],city,collisionSurface:surface,worldMode:true,feel:true,sandbox:true,groundHalfExtent:190,maxDynamic:388,maxLiveBodies:88,maxReleasesPerBlast:36});
 nav=await createMapNavigation({surface,bounds:new T.Box3(v(-174,-4,-178),v(151,195,167))});
 const entry=[
  {actor:53,point:v(64.90462461585561,4.3582758387586775,21.166398036190657),origin:v(58.90462461585561,4.3582758387586775,21.166398036190657),opens:[v(64.8,8,-3.49),v(72,9,8),v(73,12,21),v(32,9,20),v(50,8,2)]},
  {actor:25,point:v(-22.2539,1.5923,11.015),origin:v(-10.6539,2.245,9.915),opens:[v(-10.6539,9,9.915),v(-20,12,3),v(-12,14,20),v(-56,10,18)]}
 ];
 let budgetPeak={surfaces:0,triangles:0,ground:0},seenPark=0;const captureBudget=()=>{const l=D.getStats().cityBuildings.landmark;budgetPeak.surfaces=Math.max(budgetPeak.surfaces,l.combinedRegisteredSurfaces);budgetPeak.triangles=Math.max(budgetPeak.triangles,l.combinedRegisteredTriangles);budgetPeak.ground=Math.max(budgetPeak.ground,l.combinedGroundTriangles);if(l.parked)seenPark++};const contacts=[];D.onImpact(e=>{if(e.source?.actor&&e.kind==='contact')contacts.push({id:e.source.id,actor:e.source.actor,force:e.contact?.force,against:e.contact?.againstSourceId,terrain:e.contact?.groundSource,point:e.position.toArray()})});
 function sourceHit(actor,origin,point){const dir=point.clone().sub(origin).normalize(),ray=city.raycastShell(origin,dir,60);if(ray?.part.actor!==actor)return;const d=nav.ray(origin,dir,60);if(Math.abs((d??Infinity)-ray.distance)>.16)return;return {id:ray.part.id,origin:origin.toArray(),point:origin.clone().addScaledVector(dir,ray.distance),part:ray.part}}
 function alternatives(e){
   const rows=[];const box=city.parts.filter(p=>p.actor===e.actor).reduce((b,p)=>b.union(p.box),new T.Box3());
   for(const eye of e.opens){
     const front=eye.z<box.min.z||eye.z>box.max.z;const faces=front?Array.from({length:8},(_,i)=>v(box.min.x+(.07+.13*i)*(box.max.x-box.min.x),0,eye.z<box.min.z?box.min.z+.6:box.max.z-.6)):Array.from({length:8},(_,i)=>v(eye.x<box.min.x?box.min.x+.6:box.max.x-.6,0,box.min.z+(.07+.13*i)*(box.max.z-box.min.z)));
     for(const face of faces)for(let y=Math.max(1,box.min.y+1.2);y<Math.min(box.max.y,21);y+=2.7){face.y=y;const h=sourceHit(e.actor,eye,face);if(h&&!rows.some(r=>r.id===h.id))rows.push({id:h.id,origin:h.origin,point:h.point.toArray(),compound:!!h.part.compoundBoxes})}
   }
   return rows;
 }
 for(const e of entry){
   const direct=sourceHit(e.actor,e.origin,e.point);
   const visible=alternatives(e);const hit=direct??(visible.length?sourceHit(e.actor,v(...visible[0].origin),v(...visible[0].point)):undefined);
   assert(hit,'confirmed actual district source face '+e.actor);
   const before=contacts.length,count=D.blast(hit.point,9.2,74);let activePeak=0,majorPeak=0,solverPeak=0;let i=0;
   for(;i<(e.actor===53?120:1800);i++){D.update(1/60);captureBudget();if(i%15===0){const st=D.getStats();activePeak=Math.max(activePeak,st.active);majorPeak=Math.max(majorPeak,st.cityBuildings.coherentActive);solverPeak=Math.max(solverPeak,st.cityBuildings.solverBodies)}if(i>420&&D.getStats().active===0)break}
   nav.sync();
   const loose=D.getTargets().filter(t=>t.cityId?.startsWith('town10:'+e.actor+':')&&t.loose),compound=loose.filter(t=>t.compoundHulls>=2),c=contacts.slice(before).filter(t=>t.actor===e.actor),stat=D.getStats().cityBuildings,l=stat.landmark;
   const row={actor:e.actor,aim:hit.point.toArray(),origin:hit.origin,sourceId:hit.id,initialReleased:count,released:loose.length,causal:loose.filter(t=>t.cause==='lost-support').length,coherent:compound.length,coherentSourceCells:compound.reduce((n,t)=>n+t.sourceCells,0),maxFall:Math.max(0,...loose.map(t=>t.center[1]-t.position[1])),retainedPairs:new Set(c.filter(t=>t.against).map(t=>t.id+'|'+t.against)).size,authoredGroundBodies:new Set(c.filter(t=>t.terrain==='authored').map(t=>t.id)).size,activePeak,majorPeak,solverPeak,settleTime:i/60,stillMoving:loose.filter(t=>t.active).map(t=>({id:t.id,position:t.position,velocity:t.velocity,compound:t.compoundHulls})),escaped:loose.filter(t=>t.position.some(q=>!Number.isFinite(q))||Math.abs(t.position[0])>190||Math.abs(t.position[2])>190||t.position[1]<-1.7).length,landmarkActor:l.actor,bankTransfers:l.transfers,parkAdmissions:l.parkAdmissions,parked:l.parked,priorRegions:l.priorRegions,looseIds:loose.map(t=>t.id),visibleAlternates:alternatives(e).slice(0,12)};
   report.rows.push(row);console.log('DISTRICT',JSON.stringify({...row,visibleAlternates:row.visibleAlternates.slice(0,2)}));
 }
 for(let i=0;i<360;i++){D.update(1/60);captureBudget()}for(const row of report.rows){const loose=D.getTargets().filter(t=>t.cityId?.startsWith('town10:'+row.actor+':')&&t.loose),c=contacts.filter(t=>t.actor===row.actor);row.final={released:loose.length,causal:loose.filter(t=>t.cause==='lost-support').length,maxFall:Math.max(0,...loose.map(t=>t.center[1]-t.position[1])),coherent:loose.filter(t=>t.compoundHulls>0).length,retainedPairs:new Set(c.filter(t=>t.against).map(t=>t.id+'|'+t.against)).size,authoredGroundBodies:new Set(c.filter(t=>t.terrain==='authored').map(t=>t.id)).size,earlierIdsPersist:row.looseIds.every(id=>loose.some(t=>t.id===id))}}report.budgetPeak=budgetPeak;report.seenPark=seenPark;report.finalBank=D.getStats().cityBuildings.landmark;out('both actual district heavy siege impacts use confirmed original source face and release real structure',report.rows.length===2&&report.rows.every(r=>r.final.released>=10&&r.final.causal>=3&&r.final.maxFall>2));
 out('real retained wall / authored ground collision in both physically separate districts while earlier rubble still moving',report.rows.every(r=>r.final.retainedPairs>0&&r.final.authoredGroundBodies>0)&&report.rows[1].landmarkActor===25&&report.rows[1].parkAdmissions>=1&&seenPark>0);out('combined active and parked actual source surfaces stay under old single-bank budgets',budgetPeak.surfaces<=192&&budgetPeak.triangles<=4096&&budgetPeak.ground<=8192);
 out('large structural collapse persists without erasing earlier district, and active caps hold',report.rows.every(r=>r.final.earlierIdsPersist&&r.majorPeak<=8&&r.activePeak<=88&&r.solverPeak<=120&&!r.escaped));
 out('remaining true source facade targets still exist after lower impact',report.rows.every(r=>r.visibleAlternates.length>=1));
 D.reset();out('reconstruction/reset restores both districts and clears real contact bank',city.parts.every(p=>!p.loose)&&D.getStats().destroyed===0&&D.getStats().cityBuildings.landmark.combinedRegisteredSurfaces===0);
}catch(e){report.error=e.stack;console.error(report.error)}
finally{D?.dispose();nav?.dispose();report.rssMiB=Math.round(process.memoryUsage().rss/1048576);const dir='docs/qa-town10-world/rebuild-major-collapse';fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(dir+'/hostile-district-collapse-source-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks,error:report.error,rssMiB:report.rssMiB},null,2))}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;