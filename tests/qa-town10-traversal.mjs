import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildTown10Environment} from '../src/environment-town10.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';
import {createMapNavigation} from '../src/player-navigation.ts';
import {freemem} from 'node:os';
import {mkdir,writeFile} from 'node:fs/promises';
const mb=n=>Math.round(n/1048576);
const out='docs/qa-town10-quality';
const report={kind:'actual authored V6 geometry-only CPU navigation, no texture decoding, no rendering, no OS or DOM input',asset:process.env.QA_NAV_ASSET??'http://127.0.0.1:5197/assets/environment-town10/town10-v6.gltf',startedUtc:new Date().toISOString(),startFreeMb:mb(freemem()),checks:{},ground:{},flight:{},wall:{}};
const guard=()=>{const f=mb(freemem());report.minFreeMb=Math.min(report.minFreeMb??f,f);report.peakRssMb=Math.max(report.peakRssMb??0,mb(process.memoryUsage().rss));if(f<1500)throw new Error('memory guard closed CPU-only test at '+f+' MiB free')};
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
globalThis.ProgressEvent??=class ProgressEvent{constructor(type,init={}){this.type=type;Object.assign(this,init)}};
// In-memory JSON-only QA loader: source geometry/accessors/buffers/placement
// transforms and all non-texture material properties are unmodified. Removing
// only image references avoids the EXT_texture_webp decoder in Node.
const loader=new GLTFLoader();
loader.loadAsync=async url=>{
 const res=await fetch(url);if(!res.ok)throw new Error('asset HTTP '+res.status);
 const raw=await res.json();
 report.originalSource={meshCount:raw.meshes.length,materialCount:raw.materials.length,imageCount:raw.images.length,nodeCount:raw.nodes.length,bufferBytes:raw.buffers.reduce((s,b)=>s+b.byteLength,0)};
 function strip(o){if(!o||typeof o!=='object')return;for(const k of Object.keys(o)){if(/Texture$/.test(k)&&o[k]&&typeof o[k]==='object'&&'index' in o[k])delete o[k];else strip(o[k])}}
 raw.materials.forEach(strip);
 delete raw.textures;delete raw.images;delete raw.samplers;
 raw.extensionsUsed=raw.extensionsUsed?.filter(e=>e!=='EXT_texture_webp');raw.extensionsRequired=raw.extensionsRequired?.filter(e=>e!=='EXT_texture_webp');
 return loader.parseAsync(JSON.stringify(raw),new URL('.',url).href);
};
let env,D,nav;
try{
 if(report.startFreeMb<3000)throw new Error('preflight blocked: <3000MiB RAM available; no map loaded');
 let t=performance.now();
 env=await buildTown10Environment(new T.Scene(),report.asset,loader);guard();report.mapMs=performance.now()-t;report.map=env.stats;
 D=await createImportedDestruction(env.root.parent??new T.Scene(),env.destructionOptions);guard();
 nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds,getDynamicColliders:()=>D.navigationColliders?.()??D.colliders()});guard();
 report.nav={bounds:{min:nav.bounds.min.toArray(),max:nav.bounds.max.toArray()},permanentTriangles:nav.triangles,removableTriangles:nav.removableTriangles,fullTriangles:nav.triangles+nav.removableTriangles,exactColliders:nav.removableColliders()};
 report.checks.realGroundSource=env.stats.groundTriangles>0&&nav.triangles>0;
 report.checks.boundsExceedOld=nav.bounds.min.x<-95||nav.bounds.max.x>95||nav.bounds.min.z<-95||nav.bounds.max.z>95;
 const home=nav.support(env.spawn);report.ground.home=home.toArray();
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
 const pastOld=p=>Math.max(Math.abs(p.x),Math.abs(p.z))>99;
 // Report known authentic asphalt boundary segments independently from the
 // wider connected-route search: negative X from x=-90 to -120 at z=0;
 // positive Z from z=91 to 106 at x=-70. These are source-ray validated roads.
 const crossRoad=(startPt,endPt)=>{
   const a=nav.support(startPt),p=a.clone(),track=[a.toArray()],length=dist(a,endPt),n=Math.ceil(length/(4.9/60))+60;let stuck=0;
   for(let i=0;i<n;i++){const dx=endPt.x-p.x,dz=endPt.z-p.z,len=Math.hypot(dx,dz);if(len<.10)break;let m=Math.min(len,4.9/60),old=p.clone();const r=nav.move(p,dx/len*m,-.08,dz/len*m,false);if(r.fallen)break;stuck=dist(old,p)<.002?stuck+1:0;if(stuck>20)break;if(i%150===0){track.push(p.toArray());guard()}}
   let supported=null;try{supported=nav.support(V(p.x,0,p.z)).toArray()}catch{}
   return {start:a.toArray(),goal:endPt.toArray(),final:p.toArray(),distance:dist(a,p),track,support:supported,passed:dist(p,endPt)<.3&&pastOld(p)&&supported&&Math.abs(p.y-supported[1])<.4}
 };
 report.ground.knownRoadNegativeX=crossRoad(V(-90,0,0),V(-120,0,0));
 report.checks.negativeXOldBoundaryRoad=!!report.ground.knownRoadNegativeX.passed;
 report.ground.knownRoadPositiveZ=crossRoad(V(-70,0,91),V(-70,0,106));
 report.checks.positiveZOldBoundaryRoad=!!report.ground.knownRoadPositiveZ.passed;
 // Also prove low-altitude flight and re-landing past the old artificial limit
 // along the same source-authored road (not just high-sky travel).
 const flyStart=nav.support(V(-90,0,0)),lowFly=flyStart.clone(),lowTrack=[lowFly.toArray()];
 for(let i=0;i<100;i++)nav.move(lowFly,0,Math.min(5.75/60,8-lowFly.y),0,true);
 lowTrack.push(lowFly.toArray());
 for(let i=0;i<240;i++){nav.move(lowFly,-Math.min(8/60,Math.max(0,lowFly.x+115)),0,0,true);if(lowFly.x<=-114.98)break}
 lowTrack.push(lowFly.toArray());const crossed=lowFly.x<-105;
 for(let i=0;i<280;i++){const result=nav.move(lowFly,0,-5.75/60,0,false);if(result.grounded)break}
 lowTrack.push(lowFly.toArray());let lowSupport=null;try{lowSupport=nav.support(V(lowFly.x,0,lowFly.z)).toArray()}catch{}
 report.flight.lowRoad={track:lowTrack,final:lowFly.toArray(),groundSupport:lowSupport,passed:crossed&&!!lowSupport&&Math.abs(lowFly.y-lowSupport[1])<.4};
 report.checks.lowFlightLandBeyondOld=!!report.flight.lowRoad.passed;

 const step=4;
 const key=(x,z)=>x+','+z,point=(x,z)=>V(x*step,0,z*step);
 const supported=new Map(),parent=new Map(),queue=[{i:0,j:0}];
 const start=key(0,0);supported.set(start,home.clone());parent.set(start,null);
 let end=null,visited=0;
 const neighbors=[[-1,0],[0,-1],[0,1],[1,0],[-1,1],[-1,-1],[1,1],[1,-1]];
 // Search a genuine street route on 4m points, selecting only floor-supported
 // neighbors whose source-geometry capsule sweep reaches the candidate. Then
 // replay found path at the actual WALK=4.9m/s with 1/60s nav calls.
 while(queue.length&&visited<2600&&!end){
   const {i,j}=queue.shift(),k=key(i,j),p=supported.get(k);visited++;
   if(pastOld(p)){end=k;break;}
   if(visited%50===0)guard();
   for(const [di,dj] of neighbors){
     const ni=i+di,nj=j+dj,nk=key(ni,nj);
     if(parent.has(nk))continue;
     const candidate=point(ni,nj);
     if(candidate.x<nav.bounds.min.x+1||candidate.x>nav.bounds.max.x-1||candidate.z<nav.bounds.min.z+1||candidate.z>nav.bounds.max.z-1)continue;
     let q=supported.get(nk);
     if(q===null)continue;
     if(!q){try{q=nav.support(candidate);supported.set(nk,q)}catch{supported.set(nk,null);continue}}
     if(Math.abs(q.y-p.y)>.5)continue;
     const trial=p.clone(),m=nav.move(trial,q.x-p.x,-.10,q.z-p.z,false);
     if(m.fallen||dist(trial,q)>.28||Math.abs(trial.y-q.y)>.6)continue;
     parent.set(nk,k);queue.push({i:ni,j:nj});
   }
 }
 report.ground.visited=visited;report.ground.reachablePoints=parent.size;
 if(end){
   const nodes=[];for(let k=end;k!=null;k=parent.get(k))nodes.push(supported.get(k));nodes.reverse();
   const p=home.clone(),progress=[p.toArray()];let full=true,frames=0,travel=0,obstruction=null;
   for(const q of nodes.slice(1)){
     let stuck=0,done=false;
     for(let f=0;f<Math.ceil(step*1.5*60/4.9)+35;f++){
       const dx=q.x-p.x,dz=q.z-p.z,len=Math.hypot(dx,dz);if(len<.11){done=true;break;}
       const m=Math.min(len,4.9/60),before=p.clone(),result=nav.move(p,dx/len*m,-.08,dz/len*m,false);frames++;travel+=dist(before,p);
       if(result.fallen){obstruction='fell below authored floor';break}
       stuck=dist(before,p)<.003?stuck+1:0;if(stuck>14){obstruction='stalled at '+p.toArray().map(v=>v.toFixed(2));break}
       if(frames%300===0)guard();
     }
     progress.push(p.toArray());if(!done){full=false;break}
   }
   report.ground={...report.ground,route:nodes.map(v=>v.toArray()),progress,final:p.toArray(),frames,travel,obstruction};
   report.checks.multiBlockGroundBeyondOld=full&&pastOld(p);
   let groundedSupport=null;try{groundedSupport=nav.support(V(p.x,0,p.z)).toArray()}catch{}
   report.ground.finalGroundSupport=groundedSupport;report.checks.realGroundSupportBeyondOld=!!groundedSupport&&pastOld(p)&&Math.abs(p.y-groundedSupport[1])<.4;
 }else{report.ground.obstruction='No supported capsule-swept route crossing old boundaries reached in bounded search';report.checks.multiBlockGroundBeyondOld=false;report.checks.realGroundSupportBeyondOld=false}
 guard();

 // Fly up using the exact fixed-step controller (9 m/s lift), crossing old
 // 144m ceiling and then horizontal old 94m boundary in open air, not by
 // setting coordinates. Stop if actual geometry blocks the route.
 const p=home.clone(),flightProgress=[p.toArray()];let blocked=0;
 const targetY=Math.min(nav.bounds.max.y+8,205);
 for(let i=0;i<Math.ceil(Math.max(1,targetY-home.y)/9*60)+80;i++){
   const d=Math.min(9/60,targetY-p.y);if(d<=.015)break;
   const old=p.y,result=nav.move(p,0,d,0,true);blocked=p.y-old<.002?blocked+1:0;
   if(blocked>20){report.flight.ceilingBlocked={position:p.toArray(),geometryCeiling:result.ceiling};break}
   if(i%120===0){flightProgress.push(p.toArray());guard()}
 }
 report.flight.altitude=p.y;report.checks.flightAboveOldCeiling=p.y>145;
 const sign=nav.bounds.min.x<-105?-1:1,targetX=sign*106;
 blocked=0;const lateralFrames=Math.ceil(Math.abs(targetX-p.x)/13.6*60)+80;for(let i=0;i<lateralFrames;i++){
   const dx=targetX-p.x;if(Math.abs(dx)<.03)break;
   const before=p.x;nav.move(p,Math.sign(dx)*Math.min(Math.abs(dx),13.6/60),0,0,true);blocked=Math.abs(p.x-before)<.002?blocked+1:0;
   if(blocked>20){report.flight.horizontalBlocked=p.toArray();break}
   if(i%120===0){flightProgress.push(p.toArray());guard()}
 }
 report.flight.progress=flightProgress;report.flight.final=p.toArray();report.checks.flightAcrossOldBoundary=pastOld(p);
 // Confirm actual architecture still blocks a character: select original UV
 // chip from the known near-spawn ring-floor wall with actual intact triangle
 // collider. Test ray and real capsule advance from open side.
 const chip=D.getTargets().filter(t=>t.kind==='structure'&&t.fractured&&t.exactCollider&&t.center[1]<8).sort((a,b)=>Math.hypot(...a.center)-Math.hypot(...b.center))[0];
 if(chip){
   const from=V(chip.center[0],chip.center[1]-0.94,chip.bounds[0][2]-2.5),dir=V(0,0,1),eye=from.clone().add(V(0,.94,0)),hit=nav.ray(eye,dir,5);
   const trial=from.clone();for(let i=0;i<80;i++)nav.move(trial,0,0,8/60,true);
   report.wall={source:chip.name,sourceBounds:chip.bounds,start:from.toArray(),rayHit:hit??null,final:trial.toArray(),attemptedDistance:80*8/60,actualForward:trial.z-from.z};
   report.checks.realArchitectureCollision=Number.isFinite(hit)&&trial.z<=chip.bounds[0][2]+.08&&trial.z-from.z<4;
 }else report.checks.realArchitectureCollision=false;
 guard();
}catch(e){report.error=e.stack??String(e)}finally{nav?.dispose();D?.dispose();report.endFreeMb=mb(freemem());await mkdir(out,{recursive:true});await writeFile(out+'/actual-v6-traversal-geometry.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;


