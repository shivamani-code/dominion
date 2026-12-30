import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildTown10Environment} from '../src/environment-town10.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';
import {createMapNavigation} from '../src/player-navigation.ts';
import {freemem} from 'node:os';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const mb=n=>Math.round(n/1024/1024);
const report={kind:'actual authored Town10 geometry-only CPU verification, no rendering or texture decoding, no user inputs',asset:process.env.TOWN10_DESTRUCTION_ASSET??'http://127.0.0.1:5197/assets/environment-town10/town10-v6.gltf',startFreeMb:mb(freemem()),checks:{}};
if(report.startFreeMb<2900){console.error('Skipped for laptop memory safety:',report.startFreeMb,'MB');process.exit(2);}
globalThis.ProgressEvent??=class ProgressEvent{constructor(type,init={}){this.type=type;Object.assign(this,init)}};
const loader=new GLTFLoader();
loader.loadAsync=async url=>{
 const response=await fetch(url);if(!response.ok)throw new Error('QA asset '+response.status);
 const gltf=await response.json();
 const strip=o=>{if(!o||typeof o!=='object')return;for(const k of Object.keys(o)){if(/Texture$/.test(k))delete o[k];else strip(o[k])}};
 for(const m of gltf.materials??[])strip(m);
 return loader.parseAsync(JSON.stringify(gltf),new URL('.',url).href);
};
const scene=new T.Scene(),v=(x,y,z)=>new T.Vector3(x,y,z);
const d=(a,b)=>v(...a).distanceTo(v(...b));
const guard=()=>{const free=mb(freemem());report.minFreeMb=Math.min(report.minFreeMb??free,free);report.peakRssMb=Math.max(report.peakRssMb??0,mb(process.memoryUsage().rss));if(free<1550)throw new Error('Laptop memory guard: free RAM '+free+' MB')};
let env,D,nav;
try{
 const start=performance.now();env=await buildTown10Environment(scene,report.asset,loader);guard();report.mapMs=performance.now()-start;report.map=env.stats;
 const startD=performance.now();D=await createImportedDestruction(scene,env.destructionOptions);guard();report.setupMs=performance.now()-startD;report.before=D.getStats();
 nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds,getDynamicColliders:()=>D.navigationColliders()});guard();
 report.nav={permanentTriangles:nav.triangles,removableTriangles:nav.removableTriangles,combined:nav.triangles+nav.removableTriangles,exact:nav.removableColliders()};
 const targets=D.getTargets(),key=t=>JSON.stringify([t.name,t.center]);const lookup=k=>D.getTargets().find(t=>key(t)===k);
 report.checks.expandedProps=report.before.props>100;report.checks.sourceFractures=report.before.fractureGroups>=3&&report.before.structuralPieces>30;
 report.checks.sourceIntact=targets.every(t=>t.sourceIntact)&&nav.removableColliders()===report.before.exactColliders;
 report.checks.boundedTriangles=report.nav.combined<=480000;
 const prop=targets.find(t=>t.kind==='prop'&&/SOURCE_FOLIAGE_SM_TrashCan1/.test(t.name)&&d(t.center,[5.9,.8,6.7])<1);
 assert(prop,'near-spawn authored trash can must be available');
 const propKey=key(prop),origin=v(5.57,1.40,5.459);
 const pulseCount=D.blast(origin,10,13);for(let i=0;i<80;i++)D.update(1/60);const moved=lookup(propKey);
 report.prop={before:prop,after:moved,releaseCount:pulseCount,motion:d(prop.center,moved.position)};
 report.checks.propOriginalSlotHidden=moved.loose&&!moved.sourceIntact;report.checks.propMotion=report.prop.motion>.1;
 D.reset();nav.sync();report.checks.propReset=lookup(propKey).sourceIntact&&!lookup(propKey).loose&&d(lookup(propKey).position,prop.center)<.001;
 const structural=targets.filter(t=>t.exactCollider),sources=env.collisionMesh.userData.removableSourceCollision;
 const chosen=structural.find(t=>/block14White/.test(t.name)&&t.fractured&&t.center[1]<8&&t.center[2]<15&&Math.abs(t.center[0])<4);
 assert(chosen,'expected actual authored ring-floor source chip');
 const chosenKey=key(chosen),entry=sources[structural.indexOf(chosen)],mesh=entry.mesh;
 assert(mesh.isMesh&&mesh.geometry.attributes.uv,'source UV geometry expected');
 const attr=mesh.geometry.attributes.position,index=mesh.geometry.index,count=index?.count??attr.count,probes=[];
 const stride=Math.max(3,Math.floor(count/350/3)*3);
 for(let i=0;i+2<count;i+=stride){
   const a=v(0,0,0).fromBufferAttribute(attr,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld),b=v(0,0,0).fromBufferAttribute(attr,index?index.getX(i+1):i+1).applyMatrix4(mesh.matrixWorld),c=v(0,0,0).fromBufferAttribute(attr,index?index.getX(i+2):i+2).applyMatrix4(mesh.matrixWorld);
   const normal=b.clone().sub(a).cross(c.clone().sub(a));if(normal.lengthSq()<1e-8)continue;normal.normalize();
   const point=a.add(b).add(c).divideScalar(3);
   for(const sign of [1,-1]){const o=point.clone().addScaledVector(normal,.16*sign),dir=normal.clone().multiplyScalar(-sign),hit=nav.ray(o,dir,.32);if(hit!==undefined&&Math.abs(hit-.16)<.025)probes.push({o,dir,hit})}
 }
 assert(probes.length,'expected source triangle ray hit before break');
 const cast=v(...chosen.center);cast.z-=1.3;
 const breakCount=D.blast(cast,10,13);nav.sync();const released=lookup(chosenKey);
 report.checks.actualChipReleased=released.loose&&released.fractured&&!released.sourceIntact&&!released.exactCollider;
 const clear=probes.map(p=>({...p,after:nav.ray(p.o,p.dir,.32)})).filter(p=>p.after===undefined||p.after>p.hit+.04);
 report.checks.realTriangleRemoved=clear.length>0;
 const exactAfter=nav.removableColliders();for(let i=0;i<90;i++)D.update(1/60);guard();const shifted=lookup(chosenKey);
 report.chip={before:chosen,after:shifted,releaseCount:breakCount,navExactBefore:report.before.exactColliders,navExactAfter:exactAfter,probeCount:probes.length,clearRayCount:clear.length,sampleRay:clear.length?{origin:clear[0].o.toArray(),direction:clear[0].dir.toArray(),before:clear[0].hit,after:clear[0].after??null}:null,motion:d(chosen.center,shifted.position)};
 report.checks.chipMotion=report.chip.motion>.1;
 D.reset();nav.sync();report.checks.exactColliderReset=nav.removableColliders()===report.before.exactColliders&&clear.some(p=>Math.abs((nav.ray(p.o,p.dir,.32)??999)-p.hit)<.015);
 report.checks.fullSourceReset=D.getTargets().every(t=>t.sourceIntact&&!t.loose&&d(t.position,t.center)<.001);
 let maxLive=0;const burst=[];
 for(let i=0;i<4;i++){burst.push(D.blast(v(0,5,2),80,120));for(let n=0;n<24;n++){D.update(1/60);maxLive=Math.max(maxLive,D.getStats().active)}}
 report.stress={burst,maxLive,stats:D.getStats()};report.checks.budget=burst.every(n=>n<=28)&&maxLive<=64&&D.getTargets().every(t=>t.position.every(Number.isFinite));
 D.reset();nav.sync();report.checks.finalReset=D.getStats().destroyed===0&&nav.removableColliders()===report.before.exactColliders;
 guard();
}catch(e){report.error=e.stack??String(e)}finally{nav?.dispose();D?.dispose();report.endFreeMb=mb(freemem());await mkdir('docs/qa-town10-destructibility',{recursive:true});await writeFile('docs/qa-town10-destructibility/actual-v6-geometry-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;
