import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildTown10Environment} from '../src/environment-town10.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';
import {createMapNavigation} from '../src/player-navigation.ts';
import {freemem} from 'node:os';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const mb=n=>Math.round(n/1024/1024),v=(x,y,z)=>new T.Vector3(x,y,z),dist=(a,b)=>v(...a).distanceTo(v(...b));
const asset=process.env.TOWN10_TEST_ASSET??'http://127.0.0.1:5197/assets/environment-town10/town10-v6.gltf';
const report={kind:'actual authored Town10 sandbox geometry-only CPU (not screenshots or real input)',asset,checks:{},startFreeMb:mb(freemem())};
if(report.startFreeMb<2900){console.log('Memory guard',report.startFreeMb);process.exit(2);}
globalThis.location=new URL('http://127.0.0.1:5197/?map=town10&feel=1&sandbox=1&physics=cpu');
globalThis.ProgressEvent??=class ProgressEvent{constructor(type,init={}){this.type=type;Object.assign(this,init)}};
const loader=new GLTFLoader();
loader.loadAsync=async url=>{const raw=await fetch(url);if(!raw.ok)throw Error('Source '+raw.status);const gltf=await raw.json();const strip=o=>{if(!o||typeof o!=='object')return;for(const k of Object.keys(o)){if(/Texture$/.test(k))delete o[k];else strip(o[k])}};for(const m of gltf.materials??[])strip(m);return loader.parseAsync(JSON.stringify(gltf),new URL('.',url).href)};
let env,D,nav;const scene=new T.Scene(),guard=()=>{const free=mb(freemem());report.minFreeMb=Math.min(report.minFreeMb??free,free);report.peakRssMb=Math.max(report.peakRssMb??0,mb(process.memoryUsage().rss));if(free<1550)throw Error('Memory safety '+free+' MB')};
const targets=()=>D.getTargets(),group=id=>targets().filter(p=>p.connectedGroup===id),step=n=>{for(let i=0;i<n;i++)D.update(1/60);nav.sync();guard()};
try{
 env=await buildTown10Environment(scene,asset,loader);guard();D=await createImportedDestruction(scene,env.destructionOptions);guard();nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds,getDynamicColliders:()=>D.navigationColliders()});
 report.spawnCandidates=[];
 for(const point of [[-5.0,0,4.7],[-6.0,0,4.7],[6,0,-15],[6,0,-16],[10,0,-15]]){
   try{const support=nav.support(v(...point));report.spawnCandidates.push({point,position:support.toArray(),facing:point[2]>0?Math.atan2(-9.8-point[0],-(6.65-point[2])):Math.atan2(6-point[0],-(-19.62-point[2]))})}catch(e){report.spawnCandidates.push({point,error:String(e)})}
 }
 report.spawn=nav.support(env.spawn).toArray();report.checks.actualSandboxSpawn=Math.abs(report.spawn[0]-6)<.01&&Math.abs(report.spawn[2]+16)<.01&&env.spawnHeading===0;
 report.map=env.stats;report.before=D.getStats();report.nav={permanent:nav.triangles,exact:nav.removableTriangles,total:nav.triangles+nav.removableTriangles,colliders:nav.removableColliders()};
 const original=targets(),groups=[...new Set(original.map(t=>t.connectedGroup).filter(Boolean))];report.groupCounts=groups.map(id=>({id,parts:group(id).length}));
 report.checks.sevenSourceAssemblies=groups.length===7&&report.before.connectedParts===163;
 report.checks.budget=report.before.pieces<=320&&report.nav.total<=480000;
 const exact=env.collisionMesh.userData.removableSourceCollision;
 const assemblyTriangles=exact.filter(e=>/\/ island \d+/.test(e.mesh.name)).reduce((n,e)=>{e.mesh.traverse(o=>{if(o.isMesh){n+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;assert(o.geometry.attributes.uv)}});return n},0);
 report.assemblyTriangles=assemblyTriangles;report.checks.authoredTrianglePartition=assemblyTriangles===3*728+3*1254+35560;
 step(180);report.checks.stableIdle=targets().every(t=>!t.loose&&t.sourceIntact&&dist(t.position,t.center)<1e-7);
 const doCollapse=(id,island,at,dir,maxFrames,secondIsland)=>{
  const before=D.getStats(),selected=group(id).find(t=>t.islandId===island);assert(selected);
  const direct=D.blast(v(...at),4.8,48,v(...dir)),immediate=group(id).filter(t=>t.loose);
  assert(immediate.length===1&&immediate[0].islandId===island,'Wrong immediate island '+JSON.stringify(immediate.map(t=>t.islandId)));
  const snapshots=[];let second;
  for(let i=0;i<maxFrames;i+=20){step(20);
    if(i===60&&secondIsland!==undefined){const next=group(id).find(t=>t.islandId===secondIsland&&!t.loose);
      if(next){const p=[next.center[0],Math.max(next.bounds[0][1]+.15,Math.min(next.center[1],1.65)),next.bounds[1][2]-.003];second={id:secondIsland,at:p,release:D.blast(v(...p),4.2,48,v(0,0,-1))}} 
    }
    const states=group(id);snapshots.push({frame:i+20,secondary:states.filter(t=>t.cause==='lost-support').length,impact:states.filter(t=>t.cause==='impact').length,active:D.getStats().active})}
  const final=group(id),stats=D.getStats(),log=final.filter(t=>t.loose).sort((a,b)=>a.releaseOrder-b.releaseOrder).map(t=>({id:t.islandId,role:t.role,cause:t.cause,at:t.releasedAt,failed:t.failedSupports,drop:t.center[1]-t.position[1],motion:dist(t.position,t.center),exact:t.exactCollider,sourceIntact:t.sourceIntact,position:t.position}));
  return {id,selected,at,dir,direct,second,immediate:immediate.map(t=>t.islandId),log,snapshots,stats,before,navDebris:nav.debrisColliders(),exact:nav.removableColliders()};
 };
 const bus=groups.find(id=>id.includes('Bus Stop')&&id.includes('2797'));assert(bus);
 const busPost=group(bus).find(t=>t.islandId===0);
 report.bus=doCollapse(bus,0,[busPost.bounds[1][0]-.001,.85,busPost.center[2]],[-1,0,0],360,5);
 report.checks.busLocalizedCascade=report.bus.log.filter(x=>x.cause==='lost-support').length>=3;
 const roof=report.bus.log.find(x=>x.role==='roof canopy');report.checks.busRealRoofDrop=!!roof&&roof.drop>.4;
 report.checks.busActualSourceHidden=report.bus.log.every(t=>!t.sourceIntact&&!t.exact);
 report.checks.busActualDebris=report.bus.navDebris>0&&report.bus.stats.contactEvents>0;
 const busHome=v(...busPost.center);
 const localRestore=D.restoreNearby(busHome,4.5,v(0,0,0));nav.sync();report.bus.localRestore=localRestore;report.bus.afterLocal=group(bus).map(t=>({loose:t.loose,sourceIntact:t.sourceIntact,delta:dist(t.position,t.center)}));
 report.checks.busAtomicRestore=localRestore>0&&group(bus).every(t=>!t.loose&&t.sourceIntact&&dist(t.position,t.center)<.001);
 D.reset();nav.sync();
 const parking=groups.find(id=>id.includes('Parking'));assert(parking);
 const jamb=group(parking).find(t=>t.islandId===1);
 report.parking=doCollapse(parking,1,[jamb.center[0],1.65,jamb.bounds[1][2]-.001],[0,0,-1],720,0);
 report.checks.parkingLocalizedCascade=report.parking.log.filter(x=>x.cause==='lost-support').length>=6;
 report.checks.parkingActualElevatedDrop=report.parking.log.some(x=>x.role.toLowerCase().includes('level')&&x.drop>2);
 report.checks.parkingActualSourceHidden=report.parking.log.every(t=>!t.sourceIntact&&!t.exact);
 report.checks.parkingActualContact=report.parking.stats.contactEvents>0;report.checks.parkingRealSecondaryImpact=report.parking.log.some(x=>x.cause==='impact')&&report.parking.log.some(x=>x.drop>15);
 D.reset();nav.sync();
 // Real source body, same stable ID across pull/repel/local reconstruction.
 const prop=targets().find(t=>t.kind==='prop'&&t.name.includes('SOURCE_FOLIAGE_SM_TrashCan1')&&dist(t.center,[5.9,.76,6.75])<1)??targets().find(t=>t.kind==='prop');
 const fieldCenter=v(...prop.center).add(v(0,1.7,0)),initial=v(...prop.position).distanceTo(fieldCenter);
 const pullSteps=[];for(let i=0;i<20;i++){pullSteps.push(D.applyField(fieldCenter,v(0,0,1),'pull',3,29,1/12));step(5)}
 const pulled=targets().find(t=>t.id===prop.id),pulledDistance=v(...pulled.position).distanceTo(fieldCenter);report.pull={initial,after:pulledDistance,body:pulled,stats:D.getStats(),steps:pullSteps};
 report.checks.actualPull=!!pulled.loose&&pulled.fieldHits>0&&pulledDistance<initial-.1;
 const repelledFrom=pulled.position;
 for(let i=0;i<3;i++){D.applyField(fieldCenter,v(1,0,0),'repel',3,32,.125);step(5)}
 step(22);const repelled=targets().find(t=>t.id===prop.id);report.repel={body:repelled,delta:dist(repelledFrom,repelled.position),stats:D.getStats()};
 report.checks.actualRepel=repelled.fieldLastMode==='repel'&&dist(repelledFrom,repelled.position)>.1;
 // An actual loose solver OBB query and actual navigation proxy exist.
 const rayOrigin=v(...repelled.position).add(v(0,2,0));report.repel.looseRay=D.raycastLoose(rayOrigin,v(0,-1,0),6);report.repel.navDebris=nav.debrisColliders();
 report.checks.actualLooseCollision=report.repel.looseRay!==undefined&&report.repel.navDebris>0;
 const restored=D.restoreNearby(v(...prop.center),3.5,v(0,0,0));nav.sync();const after=targets().find(t=>t.id===prop.id);
 report.reconstruct={restored,body:after,stats:D.getStats()};report.checks.actualScopedReconstruction=restored>0&&!after.loose&&after.sourceIntact&&dist(after.position,prop.center)<.001;
 D.reset();nav.sync();report.final=D.getStats();report.checks.fullReset=report.final.destroyed===0&&report.final.fieldApplications===0&&nav.removableColliders()===report.before.exactColliders&&nav.debrisColliders()===0&&targets().every(t=>!t.loose&&t.sourceIntact&&dist(t.position,t.center)<.001);
 guard();
}catch(e){report.error=e.stack??String(e)}finally{nav?.dispose();D?.dispose();report.endFreeMb=mb(freemem());await mkdir('docs/qa-town10-sandbox',{recursive:true});await writeFile('docs/qa-town10-sandbox/actual-source-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks,error:report.error,groupCounts:report.groupCounts,spawnCandidates:report.spawnCandidates,before:report.before,nav:report.nav,assemblyTriangles:report.assemblyTriangles,bus:report.bus&&{log:report.bus.log,localRestore:report.bus.localRestore},parking:report.parking&&{log:report.parking.log},pull:report.pull&&{initial:report.pull.initial,after:report.pull.after},repel:report.repel&&{delta:report.repel.delta,navDebris:report.repel.navDebris},reconstruct:report.reconstruct?.restored,final:report.final},null,2))}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;
