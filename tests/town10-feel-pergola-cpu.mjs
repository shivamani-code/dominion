import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildTown10Environment} from '../src/environment-town10.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';
import {createMapNavigation} from '../src/player-navigation.ts';
import {freemem} from 'node:os';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const mb=n=>Math.round(n/1024/1024),v=(x,y,z)=>new T.Vector3(x,y,z);
const asset=process.env.TOWN10_TEST_ASSET??'http://127.0.0.1:5197/assets/environment-town10/town10-v6.gltf';
const report={kind:'actual CARLA geometry-only physical support graph CPU, not rendered user-input evidence',asset,checks:{},startFreeMb:mb(freemem())};
if(report.startFreeMb<2900){console.log('Memory guard skipped',report.startFreeMb);process.exit(2);}
globalThis.ProgressEvent??=class ProgressEvent{constructor(type,init={}){this.type=type;Object.assign(this,init)}};
globalThis.location=new URL('http://127.0.0.1:5197/?map=town10&feel=1&physics=cpu');
const loader=new GLTFLoader();
loader.loadAsync=async url=>{
 const raw=await fetch(url);if(!raw.ok)throw Error('Source asset '+raw.status);
 const gltf=await raw.json();const strip=o=>{if(!o||typeof o!=='object')return;for(const k of Object.keys(o)){if(/Texture$/.test(k))delete o[k];else strip(o[k])}};
 for(const m of gltf.materials??[])strip(m);
 return loader.parseAsync(JSON.stringify(gltf),new URL('.',url).href);
};
const scene=new T.Scene(),events=[];let env,D,nav;
const guard=()=>{const free=mb(freemem());report.minFreeMb=Math.min(report.minFreeMb??free,free);report.peakRssMb=Math.max(report.peakRssMb??0,mb(process.memoryUsage().rss));if(free<1550)throw Error('Memory safety abort: '+free+'MB')};
try{
 env=await buildTown10Environment(scene,asset,loader);guard();D=await createImportedDestruction(scene,env.destructionOptions);guard();
 D.onImpact(e=>events.push({kind:e.kind,position:e.position.toArray(),normal:e.normal.toArray(),material:e.material,energy:e.energy,groundedContact:e.groundedContact,stats:D.getStats().simulationTime}));
 nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds,getDynamicColliders:()=>D.navigationColliders()});
 const targets=()=>D.getTargets().filter(p=>!!p.connectedGroup),dist=(a,b)=>v(...a).distanceTo(v(...b));
 report.map=env.stats;report.before=D.getStats();report.nav={permanent:nav.triangles,removable:nav.removableTriangles,total:nav.triangles+nav.removableTriangles,exact:nav.removableColliders()};
 const original=targets(),sourceParts=env.collisionMesh.userData.removableSourceCollision.filter(x=>/SM_Pergola.*island /i.test(x.mesh.name));
 report.originalParts=original.map(t=>({role:t.role,index:t.islandId,supports:t.supports,minimum:t.minimumSupports,center:t.center}));
 const triangles=sourceParts.reduce((n,x)=>n+x.mesh.geometry.attributes.position.count/3,0);
 report.checks.exactSourcePartition=original.length===28&&sourceParts.length===28&&triangles===728&&sourceParts.every(x=>x.mesh.geometry.attributes.uv&&/MI_Pergola/i.test(x.mesh.material.name));
 report.checks.navBudget=report.nav.total<=480000;
 for(let i=0;i<180;i++)D.update(1/60);
 report.checks.stableIdle=targets().every(t=>!t.loose&&t.sourceIntact&&dist(t.position,t.center)<1e-7)&&D.getStats().destroyed===0;
 const post=targets().find(t=>t.islandId===3);assert(post&&post.role==='ground post');
 const at=v(post.bounds[1][0]-.001,.9,post.center[2]),direction=v(-1,0,0);
 const directCount=D.blast(at,4.8,35,direction);
 const immediate=targets().filter(t=>t.loose);assert(immediate.length===1&&immediate[0].islandId===3,'expected localized actual support hit');
 report.immediate={directCount,assemblyReleased:immediate.map(t=>({islandId:t.islandId,cause:t.cause,center:t.center,releasedAt:t.releasedAt})),position:at.toArray(),direction:direction.toArray()};
 report.checks.oneDirectSupport=immediate.length===1&&immediate[0].cause==='direct';
 const checkpoints=[];
 for(let i=1;i<=300;i++){
   D.update(1/60);
   if(i%15===0){nav.sync();const current=targets(),stats=D.getStats();checkpoints.push({frame:i,direct:current.filter(t=>t.cause==='direct').length,secondary:current.filter(t=>t.cause==='lost-support').length,roofMoved:current.filter(t=>/rafter|slat/.test(t.role)&&t.position[1]<t.center[1]-.25).length,exact:nav.removableColliders(),stats});guard();}
 }
 const final=targets(),falling=final.filter(t=>t.cause==='lost-support'),roof=final.filter(t=>/rafter|slat/.test(t.role)&&t.cause==='lost-support');
 const log=final.filter(t=>t.cause).sort((a,b)=>a.releaseOrder-b.releaseOrder).map(t=>({id:t.islandId,role:t.role,cause:t.cause,at:t.releasedAt,supports:t.supports,failed:t.failedSupports,center:t.center,position:t.position,drop:t.center[1]-t.position[1],motion:dist(t.position,t.center)}));
 report.timeline=checkpoints;report.releaseLog=log;report.after=D.getStats();report.contactSamples=events.filter(e=>e.kind==='contact').slice(0,25);report.actualGeometryTriangles=triangles;
 report.checks.progressiveGravityCascade=falling.length>=8&&roof.length>=4&&log.every(x=>x.cause==='direct'||x.failed?.length>=1)&&falling.every(x=>x.releasedAt>immediate[0].releasedAt)&&new Set(falling.map(x=>x.releasedAt)).size>=3;
 report.checks.originalRoofFell=roof.filter(t=>t.position[1]<t.center[1]-.6).length>=4;
 report.checks.actualSolverSecondaryContact=report.after.contactEvents>0&&report.contactSamples.length>0;
 report.checks.originalSlotHidden=final.every(t=>!t.sourceIntact);
 report.checks.exactSourceCollidersRemoved=nav.removableColliders()===report.before.exactColliders-report.after.destroyed+final.filter(x=>x.loose).length-final.filter(x=>x.loose).length||nav.removableColliders()===report.after.exactCollidersIntact;
 report.checks.boundedLive=checkpoints.every(x=>x.stats.active<=64);
 // Re-hit an actually released/fallen source element, not a fresh static slot.
 const fallen=roof.sort((a,b)=>a.position[1]-b.position[1])[0];assert(fallen);
 const hitOrigin=v(...fallen.position).add(v(0,2,0));
 const ray=D.raycastLoose(hitOrigin,v(0,-1,0),6),reinBefore=D.getStats().reimpulsed;
 const center=v(...fallen.position);
 const reHitReleased=D.blast(center,.35,22,v(1,.3,0));for(let i=0;i<45;i++)D.update(1/60);
 const afterHit=targets().find(x=>x.islandId===fallen.islandId);
 report.rehit={islandId:fallen.islandId,looseRay:ray,reimpulsed:D.getStats().reimpulsed-reinBefore,newReleases:reHitReleased,displacement:dist(fallen.position,afterHit.position)};
 report.checks.looseBodyReimpulse=ray!==undefined&&report.rehit.reimpulsed>0&&report.rehit.displacement>.05;
 D.reset();nav.sync();report.reset=D.getStats();
 report.checks.exactReset=report.reset.destroyed===0&&report.reset.secondaryReleases===0&&report.reset.contactEvents===0&&nav.removableColliders()===report.before.exactColliders&&targets().every(t=>!t.loose&&t.sourceIntact&&dist(t.position,t.center)<.001);
 guard();
}catch(e){report.error=e.stack??String(e)}finally{nav?.dispose();D?.dispose();report.endFreeMb=mb(freemem());await mkdir('docs/qa-town10-destructibility',{recursive:true});await writeFile('docs/qa-town10-destructibility/feel-pergola-actual-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks,error:report.error,map:report.map?.connectedAssembly,before:report.before,nav:report.nav,after:report.after,releaseLog:report.releaseLog,rehit:report.rehit,reset:report.reset,peakRssMb:report.peakRssMb,minFreeMb:report.minFreeMb},null,2))}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;
