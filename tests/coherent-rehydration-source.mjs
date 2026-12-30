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
if(os.freemem()<1250*1048576)throw Error('Low memory guard: leave actual browser session undisturbed');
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
const slots=new Map(),identities=new Map(),placements=[];
for(const [id,selected] of [[1946,[1]],[1953,[7,8,9,10,11,12,13]]]){
 const n=doc.nodes[id],p=doc.meshes[n.mesh].primitives[0],a=n.extensions.EXT_mesh_gpu_instancing.attributes,tr=attr(a.TRANSLATION),ro=attr(a.ROTATION),sc=attr(a.SCALE);
 const im=new T.InstancedMesh(geo(p),new T.MeshStandardMaterial({name:doc.materials[p.material].name}),tr.count);im.name=n.name.replaceAll(' ','_');stage.add(im);im.updateWorldMatrix(true,false);
 const actual=new Map(),q=new T.Quaternion(),m=new T.Matrix4(),zero=new T.Matrix4().makeScale(0,0,0);
 for(let i=0;i<tr.count;i++){if(!selected.includes(i)){im.setMatrixAt(i,zero);continue}
  m.compose(v().fromBufferAttribute(tr,i),q.fromArray(ro.array,i*4),v().fromBufferAttribute(sc,i));im.setMatrixAt(i,m);const matrix=im.matrixWorld.clone().multiply(m),bounds=im.geometry.boundingBox.clone().applyMatrix4(matrix);actual.set(i,65);placements.push({node:im,name:im.name,instance:i,pieces:[{mesh:im,matrix,bounds}],bounds,distance:bounds.distanceToPoint(v())});
 }
 slots.set(im,actual);identities.set(im,id);
}
const city=createCityDestructionIndex(slots,identities,placements,new Set(),scene,2),surface=new T.Group();surface.name='Actual local source navigation';scene.add(surface);
const mat=new T.MeshBasicMaterial();city.fillMissing(mat);for(const t of city.tileRoots.values())surface.add(t);surface.userData.cityBreak=city;
for(const id of [39,40,41,96,97,98,201,202,203,254,255,256,257,348,349,350,384]){
 const n=doc.nodes[id];if(n.mesh==null)continue;const local=new T.Matrix4().compose(v(...(n.translation??[0,0,0])),new T.Quaternion(...(n.rotation??[0,0,0,1])),v(...(n.scale??[1,1,1]))).premultiply(stage.matrixWorld);
 for(const p of doc.meshes[n.mesh].primitives){const m=new T.Mesh(geo(p),mat);m.matrixAutoUpdate=false;m.matrix.copy(local);m.userData.sourceName=n.name;m.userData.sourceMaterial=doc.materials[p.material].name;surface.add(m)}
}
fs.closeSync(fd);scene.updateWorldMatrix(true,true);
let D,nav;const report={checks:{},kind:'authentic lightweight actor65 rehydration stress, CPU only',source:city.stats(),actions:[]};const out=(k,p)=>{report.checks[k]=!!p;if(!p)console.error('FAIL',k)};
try{
 D=await createImportedDestruction(scene,{objects:[],city,collisionSurface:surface,worldMode:true,feel:true,sandbox:true,groundHalfExtent:190,maxDynamic:388,maxLiveBodies:88,maxReleasesPerBlast:36});
 nav=await createMapNavigation({surface,bounds:new T.Box3(v(-174,-4,-178),v(151,195,167))});
 const aim=v(1.121972045,10.70692882,-33.75473363);
 D.blast(aim,9.2,74);for(let i=0;i<1200;i++)D.update(1/60);nav.sync();
 let pieces=D.getTargets().filter(t=>t.loose&&t.compoundHulls>=2);report.initial={pieces:pieces.length,settled:pieces.filter(t=>!t.active).length,stats:D.getStats().cityBuildings};
 out('real V6 source upper sections detached and at least nine settled bodies available',pieces.length>=10&&pieces.filter(t=>!t.active).length>=9&&D.getStats().cityBuildings.coherentPeakActive<=8);
 // Source-face alternatives after collapse (local source geometry, not
 // full-map visibility). The original front bearing was genuinely released.
 const origin=v(2.4,8,-21.6),otherOrigins=[origin,v(16,14,-24),v(23,16,-45),v(-8,14,-45),v(7,14,-71)];report.alternateFaces=[];
 for(const eye of otherOrigins){for(let x=-1;x<=17;x+=1.1)for(let y=9.4;y<=29;y+=2.1){
  const dir=v(x,y,-33.8).sub(eye).normalize(),h=city.raycastShell(eye,dir,60);if(!h||h.part.loose||report.alternateFaces.some(a=>a.id===h.part.id))continue;
  const d=nav.ray(eye,dir,60);if(Math.abs((d??Infinity)-h.distance)>.15)continue;
  report.alternateFaces.push({id:h.part.id,origin:eye.toArray(),point:eye.clone().addScaledVector(dir,h.distance).toArray(),compound:!!h.part.compoundBoxes});
 }}
 out('remaining intact real actor65 face queries are available after source loss',report.alternateFaces.length>0);
 const record=(name)=>{const s=D.getStats(),c=s.cityBuildings;report.actions.push({name,active:c.coherentActive,peak:c.coherentPeakActive,refused:c.coherentWakeRefusals,total:s.active});assert(c.coherentActive<=8&&c.coherentPeakActive<=8,'coherent cap violation '+name)};
 // Repeated blasts at the settled original body poses; never move them in
 // the test, and do not ask a dormant box to awaken by synthetic state.
 for(const p of pieces){D.blast(v(...p.position),2.8,20,v(1,0,0));record('blast')}
 const still=()=>D.getTargets().filter(t=>t.loose&&t.compoundHulls>=2&&!t.active);
 report.afterBlast={remaining:settledCount(),refusals:D.getStats().cityBuildings.coherentWakeRefusals};
 function settledCount(){return still().length}
 for(const [f,mode] of [['legacy','pull'],['legacy','repel'],['world','bind'],['world','wave'],['world','stasis']]){
  const rows=still();for(const p of rows.slice(0,10)){if(f==='legacy')D.applyField(v(...p.position),v(0,1,0),mode,18,32,.08);else D.applyWorldField(v(...p.position),v(0,1,0),mode,18,42,.08);record(f+' '+mode)}
 }
 D.releaseWorldField('bind');
 for(const mode of ['repel','throw'])for(const p of pieces.slice(0,10)){D.applyWorldField(v(...p.position),v(0,1,0),mode,18,42,.08);record('world '+mode)}
 D.releaseWorldField('stasis');record('resumed');
 for(let i=0;i<240;i++){D.update(1/60);if(i%20===0)record('solver')}
 const final=D.getStats();report.final={coherent:final.cityBuildings.coherentReleased,active:final.cityBuildings.coherentActive,peak:final.cityBuildings.coherentPeakActive,refusals:final.cityBuildings.coherentWakeRefusals,worldAffected:final.worldFieldAffected,fieldAffected:final.fieldAffected,reimpulsed:final.reimpulsed};
 out('cap preserved in blast, fields, throw, stasis and subsequent real solver steps',report.actions.length>=25&&report.actions.every(t=>t.active<=8&&t.peak<=8)&&final.cityBuildings.coherentPeakActive===8);
 out('real admission pressure observed rather than vacuous cap claim',final.cityBuildings.coherentWakeRefusals>0&&final.reimpulsed>0&&final.fieldAffected>0&&final.worldFieldAffected>0);
 D.reset();out('reset clears stress admission counters and restored source visibility',D.getStats().cityBuildings.coherentWakeRefusals===0&&D.getStats().cityBuildings.coherentPeakActive===0&&city.parts.every(p=>!p.loose));
}catch(e){report.error=e.stack;console.error(report.error)}
finally{D?.dispose();nav?.dispose();report.rssMiB=Math.round(process.memoryUsage().rss/1048576);const dir='docs/qa-town10-world/rebuild-major-collapse';fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(dir+'/rehydration-source-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks,error:report.error,initial:report.initial?.pieces,settled:report.initial?.settled,alternates:report.alternateFaces?.slice(0,4),final:report.final,rssMiB:report.rssMiB},null,2))}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;