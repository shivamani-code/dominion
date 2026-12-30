import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {createMutableSurface} from '../src/mutable-surface.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';

const root='public/assets/environment-town10',doc=JSON.parse(fs.readFileSync(path.join(root,'town10-v6.gltf'),'utf8'));
const fd=fs.openSync(path.join(root,doc.buffers[0].uri),'r'),v=(...x)=>new T.Vector3(...x);
const types={5121:[Uint8Array,1],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]},sizes={SCALAR:1,VEC2:2,VEC3:3};
function attr(id){const a=doc.accessors[id],b=doc.bufferViews[a.bufferView],[C,w]=types[a.componentType],n=sizes[a.type],stride=b.byteStride??w*n;
 const data=Buffer.alloc((a.count-1)*stride+w*n);fs.readSync(fd,data,0,data.length,(a.byteOffset??0)+(b.byteOffset??0));const out=new C(a.count*n);
 for(let i=0;i<a.count;i++)for(let j=0;j<n;j++){const k=i*stride+j*w;out[i*n+j]=a.componentType===5126?data.readFloatLE(k):a.componentType===5125?data.readUInt32LE(k):a.componentType===5123?data.readUInt16LE(k):data.readUInt8(k)}
 return new T.BufferAttribute(out,n);
}
const parent=new T.Group(),scene=new T.Scene(),stage=new T.Group();scene.add(stage,parent);stage.quaternion.fromArray(doc.nodes[0].rotation);stage.position.set(-22.5,0,-26.967);
const bounds=new T.Box3(v(-3,-.01,-17.1),v(9,.01,-8.1));let road;const marks=[];
for(const n of doc.nodes.filter(({name=''})=>/^Town10HD_Road_(Road_21Node_|Marking_20Node)/.test(name))){
 const part=new T.Group();part.position.fromArray(n.translation);part.quaternion.fromArray(n.rotation);part.scale.fromArray(n.scale);stage.add(part);
 for(const p of doc.meshes[n.mesh].primitives){const g=new T.BufferGeometry();g.setAttribute('position',attr(p.attributes.POSITION));g.setAttribute('normal',attr(p.attributes.NORMAL));g.setAttribute('uv',attr(p.attributes.TEXCOORD_0));g.setIndex(attr(p.indices));
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({name:doc.materials[p.material].name}));mesh.name=n.name;part.add(mesh);part.updateWorldMatrix(true,true);
  if(!bounds.intersectsBox(new T.Box3().setFromObject(mesh)))continue;
  if(n.name.includes('Road_Road_21'))road=mesh;else marks.push(mesh)
 }
}
fs.closeSync(fd);assert(road);const m=createMutableSurface(road,marks,bounds,parent),scar=parent.children.find(o=>o.userData.visualOnly),before=m.collisionData();
globalThis.location=new URL('http://127.0.0.1/?patrol=1&world=1&physics=cpu');
const D=await createImportedDestruction(scene,{objects:[],worldMode:true,feel:true,sandbox:true,mutableSurface:m});
const report={source:road.name,markings:marks.length,checks:{},initial:m.stats()},out=(name,value)=>{assert(value,name);report.checks[name]=true};
let independent;
try{
 out('clean road has no crack draw',!scar.visible&&!m.hasDeformation());
 out('rejects airborne role and out-of-patch attempts',D.deformGround(v(3,4,-12.6),4,1.1).changed===0&&D.deformGround(v(3,.66,-12.6),4,1.1).changed===0&&D.deformGround(v(19,0,-12.6),4,1.1).changed===0&&!scar.visible);
 let t=performance.now();D.deformGround(v(3,0,-12.6),4.2,1.25);report.strikeCpuMs=+(performance.now()-t).toFixed(2);
 const after=m.stats(),l=after.fracture,rev=m.revision();report.after=after;
 out('actual crater with one shared hot branching mesh',after.depth>1.1&&l.peakHeat===1&&scar.visible&&l.strokes===1&&l.branches>=48&&l.triangles>40&&l.triangles<8000);
 out('dependent collider matches source index count',m.collisionData().index.length===before.index.length);
 independent=new R.World({x:0,y:-9.81,z:0});const cv=m.collisionData();independent.createCollider(R.ColliderDesc.trimesh(cv.positions,cv.index));independent.step();
 const sampled=[];let maxDiff=0,minInterior=0,maxInterior=-Infinity;
 for(let i=0;i<36;i++){const a=i/36*Math.PI*2,r=1.55,x=3+Math.cos(a)*r,z=-12.6+Math.sin(a)*r;const cur=m.sampleHeight(x,z).current;
  const hit=independent.castRay(new R.Ray({x,y:4,z},{x:0,y:-1,z:0}),10,true);assert.ok(hit&&cur!==null);
  maxDiff=Math.max(maxDiff,Math.abs(4-hit.timeOfImpact-cur));minInterior=Math.min(minInterior,cur);maxInterior=Math.max(maxInterior,cur);
 }report.maxNavigationRayMismatch=maxDiff;report.plateHeightDifference=maxInterior-minInterior;
  out('same radial distance produces coarse slab offsets well beyond the prior smooth crater',report.plateHeightDifference>.30&&l.plates===16);
 const baseY=before.positions,currentY=cv.positions;
 let maxLip=0,raised=0,steep=0;
 for(let i=1;i<baseY.length;i+=3){const lift=currentY[i]-baseY[i];if(lift>.025)raised++;maxLip=Math.max(maxLip,lift)}
 for(let i=0;i<cv.index.length;i+=3){
  const a=v(...currentY.slice(cv.index[i]*3,cv.index[i]*3+3)),b=v(...currentY.slice(cv.index[i+1]*3,cv.index[i+1]*3+3)),c=v(...currentY.slice(cv.index[i+2]*3,cv.index[i+2]*3+3));
  const rise=Math.max(a.y,b.y,c.y)-Math.min(a.y,b.y,c.y);if(rise>.17)steep++;
 }
 report.raisedOriginalVertices=raised;report.maxRaisedAsphaltLip=maxLip;report.brokenSteepFacets=steep;
 out('source geometry has lifted edges and substantial physical broken slope facets',raised>=30&&maxLip>.10&&steep>=40);
 let checkCount=0,lipRayMismatch=0;
 for(let i=0;i<8;i++)for(let j=0;j<8;j++){
  const x=3+(i-3.5)*.92,z=-12.6+(j-3.5)*.92,cur=m.sampleHeight(x,z).current;
  const hit=independent.castRay(new R.Ray({x,y:4,z},{x:0,y:-1,z:0}),10,true);assert.ok(hit&&cur!==null);
  lipRayMismatch=Math.max(lipRayMismatch,Math.abs(4-hit.timeOfImpact-cur));checkCount++;
 }
 report.independentPlateRayCount=checkCount;report.maxPlateRayMismatch=lipRayMismatch;
 out('broken plate and uplift probes agree with independent collision',checkCount===64&&lipRayMismatch<.004)
 out('36 independent Rapier rays agree with road triangles',maxDiff<.004);
 const pos=scar.geometry.attributes.position;let gap=0;for(let i=7;i<pos.count;i+=103){
  const x=pos.getX(i),z=pos.getZ(i),y=pos.getY(i),surface=m.sampleHeight(x,z);
  if(surface.current===null)continue;gap=Math.max(gap,Math.abs((y-surface.current)-.0025));}
 report.maxCrackConformanceError=gap;out('fissure bands sit on exact physical surfaces',gap<.005);
 const colorsBefore=scar.geometry.attributes.color.array.slice();
 D.update(0);out('pause does not advance heat',m.stats().fracture.peakHeat===1);
 for(let i=0;i<90;i++)D.update(1/60);const warm=m.stats().fracture.peakHeat;report.heatAfter1p5s=warm;
 out('red heat cools from actual solver time even with no live debris',warm>0&&warm<.25&&scar.geometry.attributes.color.array.some((n,i)=>n!==colorsBefore[i]));
 for(let i=0;i<220;i++)D.update(1/60);const cold=m.stats().fracture;const colorsVersion=scar.geometry.attributes.color.version;
 out('cold charcoal scars persist on physically broken source',cold.peakHeat===0&&scar.visible&&m.revision()===rev);
 for(let i=0;i<60;i++)D.update(1/60);out('settled scar makes no further GPU color uploads',colorsVersion===scar.geometry.attributes.color.version);
 const blocked=D.restoreNearby(v(3,0,-12.6),6,v(3,-1.2,-12.6));out('occupied repair preserves both scar and collision',!blocked&&m.stats().fracture.branches===l.branches&&m.revision()===rev);
 const safe=D.restoreNearby(v(3,0,-12.6),6,v(-8,0,-12.6));out('safe repair removes all scars and restores original triangle positions bit-for-bit',safe===1&&!scar.visible&&m.stats().fracture.strokes===0&&Buffer.from(before.positions.buffer).equals(Buffer.from(m.collisionData().positions.buffer)));
 const left=v(-1.85,0,-12.6),right=v(7.65,0,-12.6);
 D.deformGround(left,2.8,.86);for(let i=0;i<300;i++)D.update(1/60);D.deformGround(right,2.8,.8);
 const rightHeight=m.sampleHeight(right.x,right.z).current;
 out('another impact does not reheat or erase distant cold geometry',m.stats().fracture.strokes===2&&m.stats().fracture.peakHeat===1&&m.sampleHeight(left.x,left.z).current<-.6);
 const restored=D.restoreNearby(left,3.5,v(right.x,rightHeight,right.z));
 out('local repair leaves distant occupied crater and heat intact',restored===1&&m.stats().fracture.strokes===1&&m.sampleHeight(left.x,left.z).current>-.02&&Math.abs(m.sampleHeight(right.x,right.z).current-rightHeight)<1e-6&&m.stats().fracture.peakHeat===1);
 D.reset();out('global reset clears remaining visible and physical damage',!scar.visible&&!m.hasDeformation()&&Buffer.from(before.positions.buffer).equals(Buffer.from(m.collisionData().positions.buffer)));
 console.log(JSON.stringify(report,null,2));const dir='docs/qa-town10-world/rebuild-street-fracture';fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'source-cpu.json'),JSON.stringify(report,null,2));
}finally{independent?.free();D.dispose()}
