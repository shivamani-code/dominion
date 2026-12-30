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
const report={checks:{},kind:'Actual Town10 V6 source CPU / multiple road geometry / both Rapier simulation and player query worlds; no render/FPS claims',startFreeMiB:Math.round(os.freemem()/1048576)},out=(key,pass)=>{report.checks[key]=!!pass;if(!pass)console.error('FAIL',key)};
const guard=()=>{const free=Math.round(os.freemem()/1048576);report.minFreeMiB=Math.min(report.minFreeMiB??free,free);report.rssMiB=Math.max(report.rssMiB??0,Math.round(process.memoryUsage().rss/1048576));if(free<1500)throw Error('Memory guard '+free)};
let D,nav,env;
try{
 const scene=new T.Scene();env=await buildTown10Environment(scene,undefined,loader);guard();
 const m=env.destructionOptions.mutableSurface,patches=m.regions??[m],city=env.destructionOptions.city;assert(m);
 D=await createImportedDestruction(scene,env.destructionOptions);guard();
 nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds,getDynamicColliders:()=>D.navigationColliders()});guard();
 report.map={rejected:env.stats.mutableRejected,regions:patches.length,area:m.stats().area,triangles:m.stats().triangles,sourceCollision:env.stats.collisionTriangles,nav:nav.triangles+nav.removableTriangles,structureThreshold:env.stats.threshold,sourceFamilies:city.stats(),material:env.worldState?.snapshot().source};
 out('all eight uniquely audited road pieces are live in environment adapter',patches.length===8&&m.stats().area>=863.99&&!env.stats.mutableRejected.length);
 out('navigation triangle and source-body budgets retained',report.map.nav<=480000&&D.getStats().cityBuildings.solverBodies<=120);
 const ray=new T.Raycaster(),down=v(0,-1,0);
 const points=patches.map(p=>p.bounds.getCenter(v()));
 const gap=v(20,0,-14),gapGround=nav.ray(v(gap.x,5,gap.z),down,10);
 out('outside any patch gap is not deformable',!m.containsXZ(gap.x,gap.z)&&m.sampleHeight(gap.x,gap.z).current===null&&D.deformGround(gap,4.2,1.25).changed===0);
 const initial=patches.map(p=>p.collisionData()),start=D.getStats().terrainSolver;report.terrainStart=start;
 out('separate mutable terrain colliders with bounded complement floor',start.regions===patches.length&&start.colliderBuilds===patches.length&&start.fallbackRects<=50);
 const height=(x,z)=>{const r=m.sampleHeight(x,z),dist=nav.ray(v(x,5,z),down,10);return {...r,nav:dist===undefined?null:5-dist}};
 report.roads=[];
 for(const [i,p]of patches.entries()){
   const center=points[i];const sourceBefore=p.sampleHeight(center.x,center.z);
   let t=performance.now();const strike=D.deformGround(v(center.x,sourceBefore.current,center.z),4.2,1.25);nav.sync();t=performance.now()-t;
   const st=p.stats(),centerAfter=height(center.x,center.z);
   let err=0,renderErr=0,nulls=0,borderErr=0;const meshes=[p.mesh,...p.overlays.filter(q=>q.userData.mutableGround)];
   for(const x of [-4.5,-3,-1.8,0,1.8,3,4.5])for(const z of [-3.5,-2,0,2,3.5]){
     const X=center.x+x,Z=center.z+z,h=height(X,Z);ray.set(v(X,5,Z),down);ray.far=10;const rr=ray.intersectObjects(meshes,false)[0]?.point.y??null;
     if(h.current===null||h.nav===null||rr===null){nulls++;continue}
     err=Math.max(err,Math.abs(h.current-h.nav));renderErr=Math.max(renderErr,Math.abs(h.current-rr));
   }
   for(const [X,Z] of [[p.bounds.min.x+.04,center.z],[p.bounds.max.x-.04,center.z],[center.x,p.bounds.min.z+.04],[center.x,p.bounds.max.z-.04]]){
     const h=height(X,Z);borderErr=Math.max(borderErr,Math.abs(h.current-h.original),Math.abs(h.current-h.nav));
   }
   report.roads.push({source:st.source,center:center.toArray(),strikeCpuMs:t,changed:strike.changed,depth:st.depth,centerCurrent:centerAfter.current,centerNav:centerAfter.nav,errors:{nav:err,render:renderErr,border:borderErr,nulls},plates:st.fracture.plates,scarTriangles:st.fracture.triangles,colliderBuilds:D.getStats().terrainSolver.colliderBuilds,capProxy:p.stats().triangles});
   guard();
 }
 out('real full-strength fracture on every independent district',report.roads.every(r=>r.depth>1.10&&r.changed>150&&r.plates===16));
 out('all 280+ independent physical render and navigation probes agree on each patch',report.roads.every(r=>!r.errors.nulls&&r.errors.nav<.015&&r.errors.render<.007&&r.errors.border<.035));
 out('only actually changed region is rebuilt in debris solver per strike',report.roads.every((r,i)=>r.colliderBuilds===patches.length+i+1));
 out('unchanged distant gap remains exactly solid after all strikes',gapGround!==undefined&&Math.abs(nav.ray(v(gap.x,5,gap.z),down,10)-gapGround)<.005);
 for(let i=0;i<290;i++)D.update(1/60);
 out('all separate street scars persist and cool',m.stats().fracture.strokes===patches.length&&m.stats().fracture.peakHeat===0);
 const first=points[0],last=points.at(-1),lastHeight=height(last.x,last.z).current;
 const blocked=D.restoreNearby(last,6,v(last.x,lastHeight,last.z));out('remote occupied repair refuses safely',blocked===0&&D.getRestoreStatus().code==='player-overlap');
 const local=D.restoreNearby(first,6,v(last.x,lastHeight,last.z));nav.sync();out('one repair keeps all other craters',local===1&&m.stats().fracture.strokes===patches.length-1&&Math.abs(height(last.x,last.z).current-lastHeight)<.001&&Math.abs(height(first.x,first.z).current)<.015);
 // Native controls are tested elsewhere; verify a genuine navigation
 // capsule can approach a broken street, drop, jump, and exit.
 const remote=points[1],path=nav.support(v(remote.x-5,0,remote.z));let low=path.y;
 for(let i=0;i<300&&path.x<remote.x+.2;i++){nav.move(path,.055,-.04,0,false);low=Math.min(low,path.y)}
 const beforeJump=path.y;let vy=6.8,high=path.y,landed=false;
 for(let i=0;i<120&&path.x<remote.x+6;i++){vy-=9.81/60;const q=nav.move(path,.095,vy/60,0,vy>0);high=Math.max(high,path.y);if(q.grounded&&i>35){landed=true;vy=0}}
 for(let i=0;i<120&&!landed;i++){vy-=9.81/60;const q=nav.move(path,0,vy/60,0,false);if(q.grounded)landed=true}report.route={low,beforeJump,high,landed,position:path.toArray()};out('remote collider accepts capsule entry, jump and grounded exit',low<-.25&&high-beforeJump>.6&&landed&&path.x>remote.x+5.5);
 D.reset();nav.sync();out('global reset restores all original collider source bytes',patches.every((p,i)=>Buffer.from(p.collisionData().positions.buffer).equals(Buffer.from(initial[i].positions.buffer)))&&m.stats().changed===0);
 // Recreate two distinct road craters independently for the falling-debris fixture.
 D.deformGround(first,4.2,1.25);D.deformGround(points[4],4.2,1.25);nav.sync();
 // The two actual collision worlds are independently used: source road
 // renderer/query and live falling test bodies cloned from licensed source.
 const trash=env.destructionOptions.objects.find(o=>o.name.includes('SOURCE_FOLIAGE_SM_TrashCan1'));assert(trash);
 const fixture=new T.Scene(),targets=[];
 for(const [i,p] of [first,points[4],gap].entries()){
   const o=new T.Group(),clone=trash.clone(true);clone.visible=true;o.name=i===2?'Fixture / untouched gap':'Fixture / crater '+i;fixture.add(o);o.add(clone);fixture.updateMatrixWorld(true);
   const home=new T.Box3().setFromObject(o,true).getCenter(v());o.position.copy(v(p.x,1.25,p.z).sub(home));fixture.updateMatrixWorld(true);targets.push(o);
 }
 const F=await createImportedDestruction(fixture,{objects:targets,worldMode:true,feel:true,sandbox:true,mutableSurface:m,groundHalfExtent:190,maxDynamic:8,maxLiveBodies:8});
 const falls=[];
 try{
   const before=F.getTargets();for(const t of before)F.blast(v(...t.center),1,12,v(0,-1,0));
   for(let i=0;i<420;i++)F.update(1/60);
   for(const t of F.getTargets())falls.push({id:t.id,center:t.center,position:t.position,loose:t.loose});
   report.falls={rows:falls,contacts:F.getStats().contactEvents};
   out('actual falling debris reaches two distinct crater depths and solid gap plane',falls.filter(t=>t.loose&&t.position[1]<-.10).length===2&&falls.filter(t=>t.loose&&t.position[1]>.1).length===1&&report.falls.contacts>0);
 }finally{F.dispose()}
 D.reset();nav.sync();
 guard();
 // New authentic family: block12 partitioned shells. Use exact source
 // geometry ray to select a real wall; record physics rather than a visual-only collapse.
 const rows=[];const actors=[...new Set(city.parts.filter(c=>c.shellFamily==='block12').map(c=>c.actor))];
 for(const actor of actors.slice(0,4)){
   const cells=city.parts.filter(c=>c.shellCell&&c.actor===actor&&c.shellFamily==='block12').sort((a,b)=>a.home.y-b.home.y);let hit,dir;
   search:for(const c of cells){for(const q of c.source.pieces){const g=q.mesh.geometry,p=g.attributes.position,ix=g.index;
     for(let t=0;t<(ix?.count??p.count)-2;t+=3){const [a,b,z]=[0,1,2].map(k=>v().fromBufferAttribute(p,ix?.getX(t+k)??t+k).applyMatrix4(q.matrix)),face=a.clone().add(b).add(z).multiplyScalar(1/3),n=b.clone().sub(a).cross(z.clone().sub(a));
       if(face.y<.4||n.lengthSq()<.03||Math.abs(n.normalize().y)>.4)continue;
       for(const d of [n,n.clone().negate()]){const o=face.clone().addScaledVector(d,-6),h=city.raycastShell(o,d,7);if(h?.part!==c||Math.abs(h.distance-6)>.06)continue;hit={...h,point:face};dir=d;break search;}
     }
   }}
   if(!hit){rows.push({actor,error:'no real aim point'});continue}
   D.blast(hit.point,1.7,24,dir);for(let i=0;i<12;i++)D.update(1/60);D.blast(hit.point,8,68);for(let i=0;i<420;i++)D.update(1/60);
   const l=D.getStats().cityBuildings.landmark,parts=D.getTargets().filter(t=>t.cityId?.startsWith('town10:'+actor+':')&&t.loose);
   rows.push({actor,point:hit.point.toArray(),direction:dir.toArray(),aim:hit.part.id,bankActor:l.actor,registered:l.registeredSurfaces,triangles:l.registeredTriangles,ground:l.authoredGroundTriangles,released:l.uniqueReleased,causal:l.supportReleases,retained:l.uniqueRetainedContactPairs,pavement:l.uniqueAuthoredGroundBodies,maximumFall:Math.max(0,...parts.map(t=>t.center[1]-t.position[1])),escaped:parts.filter(t=>t.position.some(q=>!Number.isFinite(q))||Math.abs(t.position[0])>190||Math.abs(t.position[2])>190||t.position[1]<-1.6).length});
   D.reset();guard();
 }
 report.buildings={actors,rows};out('additional authenticated block12 family collapses with gravity and retained walls',rows.length===4&&rows.every(r=>r.bankActor===r.actor&&r.released>=8&&r.causal>0&&r.retained>0&&r.pavement>0&&r.maximumFall>.8&&!r.escaped));
}catch(e){report.error=e.stack??String(e);console.error(report.error)}
finally{nav?.dispose();D?.dispose();env?.worldState?.dispose?.();globalThis.fetch=originalFetch;const dir='docs/qa-town10-world/rebuild-multi-district';fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(dir+'/actual-source-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2))}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;