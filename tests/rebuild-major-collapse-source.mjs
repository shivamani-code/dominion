/** CARLA geometry + real Rapier in default Patrol, without a renderer or server.
 * Test does not claim native input, FPS or presentation quality. */
import * as T from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import fs from 'node:fs';import os from 'node:os';import assert from 'node:assert/strict';
import {buildTown10Environment} from '../src/environment-town10.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';
import {createMapNavigation} from '../src/player-navigation.ts'; import {performance} from 'node:perf_hooks';
import {buildLandmarkSurfaceBank,buildLandmarkGroundBank} from '../src/landmark-source-contact.ts';

if(os.freemem()<3.2*2**30)throw Error('Not enough free RAM for full-city CPU test');
const v=(...xs)=>new T.Vector3(...xs);
globalThis.location=new URL('http://127.0.0.1/?patrol=1&map=town10&world=1&feel=1&sandbox=1&physics=cpu&cityShells=2');
globalThis.ProgressEvent??=class{constructor(t,o){this.type=t;Object.assign(this,o)}};
const base='public/assets/environment-town10/',manifest=JSON.parse(fs.readFileSync(base+'town10-v6.gltf','utf8'));
function strip(obj){if(!obj||typeof obj!=='object')return;for(const k of Object.keys(obj)){if(/Texture$/.test(k))delete obj[k];else strip(obj[k])}}
manifest.materials.forEach(strip);
const originalFetch=globalThis.fetch;globalThis.fetch=async req=>{
 const u=new URL(typeof req==='string'?req:req.url);assert.equal(u.origin,'http://127.0.0.1');assert.equal(u.pathname,'/assets/environment-town10/'+manifest.buffers[0].uri);
 return new Response(fs.readFileSync(base+manifest.buffers[0].uri),{headers:{'Content-Type':'application/octet-stream'}});
};
const loader=new GLTFLoader();loader.loadAsync=async()=>loader.parseAsync(JSON.stringify(manifest),'http://127.0.0.1/assets/environment-town10/');
const report={checks:{},runs:[]};const out=(k,v)=>{report.checks[k]=!!v;if(!v)console.error('FAIL',k)};
const scene=new T.Scene(),env=await buildTown10Environment(scene,undefined,loader),city=env.destructionOptions.city;
const D=await createImportedDestruction(scene,env.destructionOptions),nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds,getDynamicColliders:()=>D.navigationColliders()});
try{
 report.city=city.stats();report.nav=nav.triangles+nav.removableTriangles;report.memory=Math.round(process.memoryUsage().rss/1048576);
 const sought=city.parts.filter(p=>p.actor===65);
 report.actor65=sought.filter(p=>p.compoundBoxes).map(p=>({id:p.id,sourceCells:p.sourceCellKeys.length,span:p.box.getSize(v()).toArray(),home:p.home.toArray(),supports:p.supports.map(c=>c.id),minimum:p.minimumSupports}));
 out('actual source macro sections span multiple authored floors/districts',report.city.coherentSections>=50&&report.city.coherentSectionActors.length>=8&&report.city.sourceModulesEquivalent===6184&&report.actor65.length>6);
 out('budget under 480k nav triangles',report.nav<=480000);
 const options=[],origins=[v(2.4,1.95,-21.6),v(2.4,8,-21.6),v(2.4,14,-21.6),v(7.7,11,-27),v(7.7,15,-27),v(7.7,19,-27),v(-7,11,-48),v(23,11,-48),v(7.7,11,-70)];
 for(const origin of origins){
  const box=sought.reduce((b,c)=>b.union(c.box),new T.Box3());if(box.containsPoint(origin))continue;
  const poses=[];
  if(origin.z>box.max.z||origin.z<box.min.z){const z=origin.z>box.max.z?box.max.z-.7:box.min.z+.7;for(let x=box.min.x+.25;x<=box.max.x-.25;x+=1.4)for(let y=9.3;y<=13.7;y+=.7)poses.push(v(x,y,z))}
  else{const x=origin.x>box.max.x?box.max.x-.7:box.min.x+.7;for(let z=box.min.z+.25;z<=box.max.z-.25;z+=1.4)for(let y=9.3;y<=13.7;y+=.7)poses.push(v(x,y,z))}
  for(const at of poses){
   const dir=at.clone().sub(origin).normalize(),h=city.raycastShell(origin,dir,60);if(h?.part.actor!==65)continue;
   const d=nav.ray(origin,dir,60);if(Math.abs((d??Infinity)-h.distance)>.12)continue;
   const point=origin.clone().addScaledVector(dir,h.distance);
   if(point.y>13.8||point.y<9.05)continue;
   if(options.some(q=>q.id===h.part.id))continue;
   options.push({point,dir,id:h.part.id,at:point.toArray(),origin:origin.toArray(),height:h.part.home.y});
  }
  if(options.length>=12)break;
 }
 report.aims=options.map(q=>({point:q.at,origin:q.origin,id:q.id,height:q.height}));
 out('real actor65 source wall reachable from a nearby museum district approach',options.length>0);
 const releaseEvents=[],contactEvents=[];D.onImpact(e=>{if(e.source?.actor===65){if(e.kind==='release')releaseEvents.push({id:e.source.id,cause:e.source.cause,position:e.position.toArray(),mass:e.source.proxyMass,size:e.size,speed:e.source.releaseSpeed});if(e.kind==='contact')contactEvents.push({id:e.source.id,force:e.contact?.force,ground:e.contact?.groundSource,against:e.contact?.againstSourceId,point:e.position.toArray()})}});
 for(const aim of options.slice(0,6)){
  releaseEvents.length=contactEvents.length=0;const count=D.blast(aim.point,9.2,74),series=[];let low=Infinity,maxActive=0,peaks=0,peakSolver=0;
  for(let i=0;i<=720;i++){
   D.update(1/60);
   if(i%30===0){const s=D.getStats(),targets=D.getTargets().filter(t=>t.cityId?.startsWith('town10:65:')&&t.loose),macro=targets.filter(t=>t.compoundHulls>=2);
    maxActive=Math.max(maxActive,s.active);peaks=Math.max(peaks,s.cityBuildings.coherentActive);peakSolver=Math.max(peakSolver,s.cityBuildings.solverBodies);
    series.push({t:i/60,loose:targets.length,coherent:macro.length,causal:macro.filter(t=>t.cause==='lost-support').length,maxFall:Math.max(0,...macro.map(t=>t.center[1]-t.position[1])),active:s.active});
   }
  }
  nav.sync();const targets=D.getTargets().filter(t=>t.cityId?.startsWith('town10:65:')&&t.loose),macro=targets.filter(t=>t.compoundHulls>=2),st=D.getStats().cityBuildings;
  const rows=macro.map(t=>({id:t.id,sourceCells:t.sourceCells,hulls:t.compoundHulls,width:Math.max(t.bounds[1][0]-t.bounds[0][0],t.bounds[1][2]-t.bounds[0][2]),height:t.bounds[1][1]-t.bounds[0][1],cause:t.cause,mass:t.proxyMass,home:t.center,position:t.position,fall:t.center[1]-t.position[1],loose:t.loose,sourceIntact:t.sourceIntact,contacts:contactEvents.filter(e=>e.id===t.id).length,ground:contactEvents.filter(e=>e.id===t.id&&e.ground==='authored').length,retained:contactEvents.filter(e=>e.id===t.id&&e.against).length}));
  const escaped=targets.filter(t=>t.position.some(v=>!Number.isFinite(v))||Math.abs(t.position[0])>190||Math.abs(t.position[2])>190||t.position[1]<-1.6).length;
  const visibleSourceRemoval=macro.every(t=>city.parts.find(c=>c.id===t.id)?.loose&&!t.sourceIntact),preservedControl=city.parts.filter(c=>c.actor===43).every(c=>!c.loose);
  const queryHullCount=env.collisionMesh.userData.dynamicSourceDebris().filter(h=>h.id.includes('town10:65:')&&h.id.includes('/hull')).length;
  const run={aim:aim.at,origin:aim.origin,id:aim.id,directCount:count,releases:targets.length,coherent:macro.length,causal:macro.filter(t=>t.cause==='lost-support').length,sourceCells:rows.reduce((n,r)=>n+r.sourceCells,0),maxFall:Math.max(0,...rows.map(r=>r.fall)),maxActive,peaks,peakSolver,escaped,visibleSourceRemoval,preservedControl,queryHullCount,retainedPairs:st.landmark.uniqueRetainedContactPairs,groundBodies:st.landmark.uniqueAuthoredGroundBodies,series,rows,releaseEvents:releaseEvents.slice(),contacts:contactEvents.slice(0,80)};
  report.runs.push(run);console.log('SIEGE',JSON.stringify({aim:run.aim,direct:count,releases:run.releases,coherent:run.coherent,causal:run.causal,sourceCells:run.sourceCells,maxFall:run.maxFall,retained:run.retainedPairs,ground:run.groundBodies,escaped,peak:peaks,settled:rows.filter(r=>r.fall>5).length}));
  const repairPart=macro.find(t=>t.cause==="lost-support"&&t.center[1]>24);if(repairPart){const c=city.parts.find(p=>p.id===repairPart.id),point=c.compoundBoxes[0].getCenter(v());const refused=D.restoreNearby(point,4,point.clone());const refusedCode=D.getRestoreStatus().code;const remote=env.destructionOptions.mutableSurface.regions.at(-1).bounds.getCenter(v());D.deformGround(remote,4,1.2);const safe=D.restoreNearby(point,4,v(90,2,-21));nav.sync();run.localRepair={remoteIntact:env.destructionOptions.mutableSurface.sampleHeight(remote.x,remote.z).current<-.8,details:D.getRestoreStatus(),refused,refusedCode,safe,code:D.getRestoreStatus().code,targetRestored:!c.loose,remaining:D.getTargets().filter(t=>t.cityId?.startsWith("town10:65:")&&t.loose).length}}D.reset();nav.sync();run.reset=city.parts.filter(p=>p.actor===65).every(p=>!p.loose)&&D.getStats().destroyed===0&&env.collisionMesh.userData.dynamicSourceDebris().filter(h=>h.id.includes('town10:65:')).length===0;
  if(run.coherent>=4&&run.causal>=2&&run.maxFall>7&&run.sourceCells>=12&&!escaped&&run.retainedPairs>4)break;
 }
 const best=report.runs.sort((a,b)=>b.sourceCells-a.sourceCells||b.maxFall-a.maxFall)[0];report.best=best?.aim;
 out('one actual full amplified stroke creates large coherent gravity cascade',!!best&&best.coherent>=4&&best.causal>=2&&best.sourceCells>=12&&best.maxFall>7);
 out('major chunks keep original source geometry and real compound query hulls',!!best&&best.rows.some(r=>r.width>=6&&r.mass>20&&r.contacts>0)&&best.visibleSourceRemoval&&best.queryHullCount>=6&&best.preservedControl);
 out('real retained source wall and pavement collision',!!best&&best.retainedPairs>=4&&best.groundBodies>=4);
 out('large section reconstruction refuses occupied and restores support-safe subset',!!best&&best.localRepair?.refused===0&&best.localRepair?.refusedCode==='player-overlap'&&best.localRepair?.safe>0&&best.localRepair.targetRestored&&best.localRepair.remoteIntact);
 out('body/compound caps, no numerics or bounds escape, exact reset',!!best&&best.maxActive<=88&&best.peaks<=8&&best.peakSolver<=120&&!best.escaped&&best.reset);
}catch(e){report.error=e.stack;console.error(report.error)}
finally{D.dispose();nav.dispose();env.worldState?.dispose?.();globalThis.fetch=originalFetch;const dir='docs/qa-town10-world/rebuild-major-collapse';fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(dir+'/siege-source-cpu.json',JSON.stringify(report,null,2));console.log(report.checks)}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;