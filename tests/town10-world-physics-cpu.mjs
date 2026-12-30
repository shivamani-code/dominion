import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildTown10Environment} from '../src/environment-town10.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';
import {createMapNavigation} from '../src/player-navigation.ts';
import {freemem} from 'node:os';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const v=(x,y,z)=>new T.Vector3(x,y,z),mb=n=>Math.round(n/1048576);
const url=process.env.TOWN10_TEST_ASSET??'http://127.0.0.1:5197/assets/environment-town10/town10-v6.gltf';
const report={kind:'Actual authored source CPU, real Rapier geometry and physics (no render/input claims)',asset:url,checks:{},startFreeMB:mb(freemem())};
if(report.startFreeMB<2900){console.log('Memory guard:',report.startFreeMB);process.exit(2)}
globalThis.location=new URL('http://127.0.0.1:5197/?map=town10&feel=1&sandbox=1&world=1&physics=cpu');
globalThis.ProgressEvent??=class{constructor(type,init={}){this.type=type;Object.assign(this,init)}};
const loader=new GLTFLoader();
loader.loadAsync=async url=>{const response=await fetch(url);if(!response.ok)throw Error('Source '+response.status);const gltf=await response.json();const strip=o=>{if(!o||typeof o!=='object')return;for(const k of Object.keys(o)){if(/Texture$/.test(k))delete o[k];else strip(o[k])}};for(const m of gltf.materials??[])strip(m);return loader.parseAsync(JSON.stringify(gltf),new URL('.',url).href)};
let env,D,nav;const scene=new T.Scene(),guard=()=>{const free=mb(freemem());report.minFreeMB=Math.min(report.minFreeMB??free,free);report.peakRSSMB=Math.max(report.peakRSSMB??0,mb(process.memoryUsage().rss));if(free<1550)throw Error('Memory safety '+free)};
const step=n=>{for(let i=0;i<n;i++)D.update(1/60);nav.sync();guard()};
const get=id=>D.getTargets().find(p=>p.id===id),dist=(a,b)=>v(...a).distanceTo(v(...b));
try{
 env=await buildTown10Environment(scene,url,loader);guard();
 D=await createImportedDestruction(scene,env.destructionOptions);guard();
 nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds,getDynamicColliders:()=>D.navigationColliders()});
 const m=env.destructionOptions.mutableSurface;assert(m);
 report.before=D.getStats();report.map=env.stats;report.nav={permanent:nav.triangles,exact:nav.removableTriangles,total:nav.triangles+nav.removableTriangles};
 report.checks.originalBudgetAndGroups=report.before.pieces>=375&&report.before.pieces<=388&&report.before.connectedAssemblies===9&&report.nav.total<=480000;
 report.spawn=nav.support(env.spawn).toArray();report.checks.worldSpawn=Math.abs(report.spawn[0]-2.5)<.01&&Math.abs(report.spawn[2]+8.5)<.01;
 const center=v(3,0,-12.5),surface=(x,z)=>{const r=m.sampleHeight(x,z),d=nav.ray(v(x,5,z),v(0,-1,0),12);return {x,z,...r,collision:d===undefined?null:5-d,revision:nav.mutableRevision()}};
 const points=[[3,-12.5],[1,-12.5],[5,-12.5],[3,-10.5],[-2.9,-12.5],[8.9,-12.5],[3,-17.02],[3,-8.16]];
 report.original=points.map(p=>surface(...p));report.deform=D.deformGround(center,4.2,1.25);nav.sync();report.deformed=points.map(p=>surface(...p));report.ground=m.stats();
 report.checks.realChangedTerrain=report.deform.changed>100&&report.deformed[0].original-report.deformed[0].current>1.1;
 report.checks.renderCollisionMatch=report.deformed.every(p=>p.current!==null&&p.collision!==null&&Math.abs(p.collision-p.current)<.012);
 report.checks.originalBoundary=report.deformed.slice(4).every(p=>Math.abs(p.current-p.original)<.007);
 report.checks.noGroundChangeOutside=D.deformGround(v(20,0,-14),5,2).changed===0;
 const traverse=nav.support(v(-3.8,0,-12.5)),samples=[];
 for(let i=0;i<410&&traverse.x<8.5;i++){const result=nav.move(traverse,.055,-.04,0,false);if(i%20===0)samples.push({frame:i,p:traverse.toArray(),grounded:result.grounded});}
 report.traverse={samples,end:traverse.toArray(),lowest:Math.min(...samples.map(s=>s.p[1]))};
 report.checks.enterExitCrater=report.traverse.lowest<-.8&&traverse.x>8&&Math.abs(traverse.y)<.18;
 const leap=nav.support(v(3,-1.2,-12.5)),origin=leap.y;let vy=5.8,high=origin,landed=false;
 for(let i=0;i<100;i++){vy-=9.81/60;const q=nav.move(leap,0,vy/60,0,false);high=Math.max(high,leap.y);if(i>30&&q.grounded){landed=true;break}}
 report.jump={origin,high,landing:leap.toArray(),landed};report.checks.jumpAndLand=high-origin>.9&&landed&&Math.abs(leap.y-origin)<.14;
 const blocked=D.restoreNearby(center,6,leap);report.blocked={blocked,status:D.getRestoreStatus()};report.checks.rejectOccupiedTerrainRepair=blocked===0&&D.getRestoreStatus().code==='player-overlap'&&m.stats().depth>1;
 const repaired=D.restoreNearby(center,6,v(-8,0,-12.5));nav.sync();report.repaired={repaired,status:D.getRestoreStatus(),samples:points.map(p=>surface(...p))};
 report.checks.localTerrainRestore=repaired===1&&m.stats().changed===0&&report.repaired.samples.every(p=>Math.abs(p.original-p.current)<.005&&Math.abs(p.current-p.collision)<.012);
 // Independently place a clone of an original trashcan source in a solver-only
 // fixture above the authentic crater. Its geometry is unchanged; this is
 // not a claim that the original in-game placement was moved to the crater.
 D.deformGround(center,4.2,1.25);nav.sync();
 const source=env.destructionOptions.objects.find(o=>o.name.includes('SOURCE_FOLIAGE_SM_TrashCan1'));assert(source);
 const fixtureScene=new T.Scene(),fixture=new T.Group(),clone=source.clone(true);clone.visible=true;fixture.add(clone);fixtureScene.add(fixture);fixtureScene.updateMatrixWorld(true);
 const homeBox=new T.Box3().setFromObject(fixture,true),home=homeBox.getCenter(v(0,0,0));fixture.position.copy(v(3,1.1,-12.5).sub(home));fixtureScene.updateMatrixWorld(true);
 const F=await createImportedDestruction(fixtureScene,{objects:[fixture],worldMode:true,feel:true,sandbox:true,mutableSurface:m,groundHalfExtent:190,maxDynamic:8,maxLiveBodies:8});
 try{
   const body=F.getTargets()[0];assert(body);F.blast(v(...body.center),2.4,12,v(0,-1,0));
   for(let i=0;i<360;i++)F.update(1/60);
   const after=F.getTargets()[0];report.debrisFloor={body,after,ground:m.sampleHeight(after.position[0],after.position[2]),contacts:F.getStats().contactEvents};
   report.checks.realDebrisFloor=after.loose&&after.position[1]<-.10&&report.debrisFloor.contacts>0;
 }finally{F.dispose();nav.sync()}
  // Select a real compact prop with an open approach and no assembly grouping.
 const props=D.getTargets().filter(t=>t.kind==='prop'&&!t.connectedGroup&&Math.max(...t.half)<1.2).sort((a,b)=>dist(a.center,[3,0,-12.5])-dist(b.center,[3,0,-12.5]));
 report.nearest=props.slice(0,8).map(p=>({name:p.name,center:p.center,id:p.id}));const prop=props[0];assert(prop);
 const aim=v(...prop.center).add(v(0,2.2,0));
 for(let i=0;i<28;i++){D.applyWorldField(aim,v(1,0,0),'bind',4.6,35,1/12);step(5)}
 const pulled=get(prop.id);report.bind={source:prop,after:pulled,center:aim.toArray(),distance:dist(pulled.position,aim.toArray())};
 report.checks.bindActualLift=pulled.loose&&pulled.worldFieldLastMode==='bind'&&pulled.position[1]-prop.center[1]>.6;
 for(let i=0;i<3;i++){D.applyWorldField(aim,v(1,0,0),'repel',4.6,40,1/12);step(5)}
 const repel=get(prop.id);report.repel={after:repel,delta:dist(pulled.position,repel.position)};report.checks.sameBodyRepel=repel.worldFieldLastMode==='repel'&&report.repel.delta>.07&&repel.id===prop.id;
 const moving=get(prop.id);let freezePoint=v(...moving.position),st=[];
 for(let i=0;i<8;i++){D.applyWorldField(freezePoint,v(0,0,1),'stasis',3.5,20,1/12);step(5);st.push(get(prop.id));}
 report.stasis={moving,samples:st.map(p=>({position:p.position,stasis:p.stasis,velocity:p.velocity}))};report.checks.actualStasis=st.every(p=>p.stasis&&dist(p.position,st[0].position)<.005);
 D.releaseWorldField('stasis');step(18);const resumed=get(prop.id);report.resume={resumed,delta:dist(resumed.position,st[0].position)};report.checks.resumeActualMotion=!resumed.stasis&&report.resume.delta>.08;
 const waveFrom=v(...resumed.position);for(let i=0;i<5;i++){D.applyWorldField(waveFrom,v(1,0,0),'wave',4.8,38,1/12);step(5)}
 const wave=get(prop.id);report.wave={from:resumed.position,to:wave.position,velocity:wave.velocity};report.checks.directionalWorldWave=wave.worldFieldLastMode==='wave'&&wave.position[0]>resumed.position[0]+.08;
 D.reset();nav.sync();
 const group=(id)=>D.getTargets().filter(p=>p.connectedGroup===id);
 const newGroups=[...new Set(D.getTargets().map(p=>p.connectedGroup).filter(Boolean))].filter(id=>/2788|west facade/.test(id));
 report.newAssemblies=[];
 for(const id of newGroups){
   const bus=id.includes('2788'),before=group(id),base=before.find(p=>p.islandId===(bus?0:1));assert(base);
   const at=v(...base.center);at.y=Math.max(base.bounds[0][1]+.12,Math.min(base.center[1],bus?.9:1.65));
   const dir=bus?v(-1,0,0):v(1,0,0);D.blast(at,4.2,48,dir);const immediate=group(id).filter(p=>p.loose);
   step(90);
   const second=group(id).find(p=>p.islandId===(bus?5:0)&&!p.loose);
   if(second){const aim=v(...second.center);aim.y=Math.max(second.bounds[0][1]+.12,Math.min(second.center[1],1.65));D.blast(aim,4.2,48,dir)}
   step(bus?250:520);
   const after=group(id),releases=after.filter(p=>p.loose).map(p=>({id:p.islandId,role:p.role,cause:p.cause,drop:p.center[1]-p.position[1],motion:dist(p.center,p.position),sourceIntact:p.sourceIntact,exact:p.exactCollider}));
   report.newAssemblies.push({id,parts:before.length,immediate:immediate.map(p=>p.islandId),releases,secondary:releases.filter(r=>r.cause==='lost-support').length,maximumDrop:Math.max(...releases.map(r=>r.drop)),sourceHidden:releases.every(r=>!r.sourceIntact&&!r.exact),contacts:D.getStats().contactEvents});
   D.reset();nav.sync();
 }
 report.checks.expandedAuthoredGroups=newGroups.length===2&&report.newAssemblies.every(g=>g.immediate.length===1&&g.secondary>=3&&g.maximumDrop>1&&g.sourceHidden&&g.contacts>0);
 report.final=D.getStats();report.checks.exactFullReset=report.final.destroyed===0&&report.final.mutableGround.changed===0&&report.final.stasisBodies===0&&D.getTargets().every(t=>!t.loose&&t.sourceIntact&&dist(t.position,t.center)<1e-5);
}catch(e){report.error=e.stack??String(e)}
finally{nav?.dispose();D?.dispose();env?.worldState?.dispose?.();report.endFreeMB=mb(freemem());await mkdir('docs/qa-town10-world',{recursive:true});await writeFile('docs/qa-town10-world/physics-source-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks,error:report.error,spawn:report.spawn,nav:report.nav,before:report.before,ground:report.ground,original:report.original,deformed:report.deformed,traverse:report.traverse,jump:report.jump,blocked:report.blocked,repaired:report.repaired,bind:report.bind,repel:report.repel,stasis:report.stasis,resume:report.resume,wave:report.wave,nearest:report.nearest,newAssemblies:report.newAssemblies},null,2))}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;
