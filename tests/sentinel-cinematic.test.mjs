import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {sentinelStyle,neutralMaskRGBA,resolveSentinelSockets,classifySourceEmitter,createSourceCannonAim,createSourceSweepPose,createSentinelPresentation} from '../src/sentinel-presentation.ts';
import {technicalCuePlan} from '../src/technical-sound.ts';
const file='public/assets/enemy/sable-mech.glb',sha='16e2cd551ca031f4c3a3c82df2647f252679835700c13f9304b4bfbc62bd3ab6';
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const frame=(over={})=>({role:'hostile',ally:false,awaken:1,energy:100,health:100,phase:'pursue',strike:'orb',phaseRemaining:0,windLength:.91,hitTime:0,base:v(),target:v(0,1.4,8),...over});
async function source(){
 globalThis.self=globalThis;globalThis.createImageBitmap=async()=>({width:2,height:2,close(){}});
 const b=fs.readFileSync(file);assert.equal(crypto.createHash('sha256').update(b).digest('hex'),sha);
 const gltf=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
 const group=new T.Group();group.add(gltf.scene);
 gltf.scene.updateMatrixWorld(true);
 gltf.scene.traverse(o=>{if(o.isSkinnedMesh)o.computeBoundingBox()});
 const box=new T.Box3().setFromObject(gltf.scene,true);group.scale.setScalar(2.4/(box.max.y-box.min.y));gltf.scene.position.y-=box.min.y;group.updateMatrixWorld(true);
 return {gltf,group};
}
const materialMeshes=g=>{const a=[];g.traverse(o=>{if(o.isSkinnedMesh)a.push(o)});return a};
const multiset=index=>{const a=[];for(let i=0;i<index.count;i+=3)a.push([index.getX(i),index.getX(i+1),index.getX(i+2)].join(','));return a.sort()};
test('original PBR atlas/source emitter rigid-bone split, shared exact skin/UV/indices preserved',async()=>{
 const {gltf,group}=await source(),meshes=materialMeshes(gltf.scene);
 assert.equal(meshes.length,6);assert.equal(meshes.reduce((a,m)=>a+m.geometry.index.count/3,0),19456);
 assert.equal(gltf.animations.length,7);assert.equal(meshes[0].skeleton.bones.length,145);
 const atlas=meshes.find(m=>m.material.name==='playerobot').material,original={map:atlas.map,normal:atlas.normalMap,metal:atlas.metalnessMap,rough:atlas.roughnessMap,ao:atlas.aoMap,em:atlas.emissiveMap,linear:atlas.color.clone()};
 assert.ok(original.map&&original.normal&&original.metal&&original.rough&&original.ao&&original.em);
 assert.equal(original.rough,original.metal);assert.equal(original.ao,original.rough);
 assert.deepEqual(gltf.parser.associations.get(atlas),{materials:0});
 const emitters=meshes.filter(m=>m.material.name==='robotemitter');assert.equal(emitters.length,2);
 const body=emitters.find(m=>m.parent.name==='Robot_Body'),arm=emitters.find(m=>m.parent.name==='Robot_Arms');
 assert.deepEqual(gltf.parser.associations.get(body),{meshes:4,primitives:1});assert.deepEqual(gltf.parser.associations.get(arm),{meshes:2,primitives:1});
 assert.equal(classifySourceEmitter(body).eyes.length/3,60);assert.equal(classifySourceEmitter(body).chest.length/3,6);assert.equal(classifySourceEmitter(arm).cannonR.length/3,16);
 const oldGeom=body.geometry,oldMat=body.material,oldArm=arm.material,skeleton=body.skeleton,bind=body.bindMatrix.clone();
 const exact=new Map(Object.entries(oldGeom.attributes).map(([k,a])=>[k,Array.from(a.array)])),ix=multiset(oldGeom.index);
 const samples=JSON.parse(fs.readFileSync('archive/sentinel-cinematic-stage-20261226/evidence/emissive-mask-samples.json'));
 const rgba=samples.flatMap(s=>s.rgba);assert.ok(rgba.some((x,i)=>i%4===2&&x>20));
 const neutral=neutralMaskRGBA(rgba);
 for(let i=0;i<rgba.length;i+=4){assert.equal(neutral[i],Math.max(rgba[i],rgba[i+1],rgba[i+2]));assert.equal(neutral[i],neutral[i+1]);assert.equal(neutral[i],neutral[i+2]);assert.equal(neutral[i+3],rgba[i+3])}
 const mask=new T.DataTexture(new Uint8Array(neutral),samples.length,1);let disposed=0;mask.addEventListener('dispose',()=>disposed++);
 const fx=new T.Group(),p=createSentinelPresentation(gltf.scene,fx,t=>{assert.equal(t,original.em);return mask});
 assert.deepEqual(p.stats().sourceLensTriangles,{eyes:60,chest:6,cannonR:16});assert.equal(p.stats().neutralMaskCount,1);assert.equal(p.stats().originalPBRMapsPreserved,true);
 assert.equal(atlas.emissiveMap,mask);assert.ok(atlas.color.r<original.linear.r&&atlas.color.b<original.linear.b);
 assert.equal(atlas.map,original.map);assert.equal(atlas.normalMap,original.normal);assert.equal(atlas.metalnessMap,original.metal);assert.equal(atlas.roughnessMap,original.rough);assert.equal(atlas.aoMap,original.ao);
 assert.deepEqual(body.geometry.groups.map(x=>[x.count/3,x.materialIndex]),[[60,0],[6,1]]);
 assert.deepEqual(multiset(body.geometry.index),ix);
 for(const [k,a] of exact)assert.deepEqual(Array.from(body.geometry.attributes[k].array),a);
 assert.equal(body.skeleton,skeleton);assert.ok(body.bindMatrix.equals(bind));
 p.update(.016,frame({role:'dormant',awaken:0}));assert.ok(body.material.every(m=>m.emissiveIntensity===0));
 p.update(.016,frame({energy:100}));const energy=body.material[1].emissiveIntensity,ey=body.material[0].emissiveIntensity;
 p.update(.016,frame({energy:0}));assert.ok(body.material[1].emissiveIntensity<energy*.12);assert.ok(body.material[0].emissiveIntensity>0&&body.material[0].emissiveIntensity<ey);
 p.dispose();assert.equal(body.geometry,oldGeom);assert.equal(body.material,oldMat);assert.equal(arm.material,oldArm);assert.equal(atlas.emissiveMap,original.em);assert.equal(disposed,1);assert.equal(fx.children.length,0);
});

test('actual source cannon flap clip -> bounded local mechanical swivel, unchanged hand/pivot/bone lengths and source skin',async()=>{
 const {gltf,group}=await source(),s=resolveSentinelSockets(gltf.scene),m=materialMeshes(gltf.scene);
 assert.equal(s.cannon.name,'cannonR');assert.equal(s.hand.name,'handR');assert.equal(s.port.name,'cannonrotatorR');
 const mixer=new T.AnimationMixer(gltf.scene),clip=gltf.animations.find(a=>a.name==='Cannon_Charge'),action=mixer.clipAction(clip);
 action.reset().setLoop(T.LoopOnce,1);action.clampWhenFinished=true;action.play();
 const aim=createSourceCannonAim(s);
 const lengths=()=>m[0].skeleton.bones.map(b=>b.parent?b.getWorldPosition(v()).distanceTo(b.parent.getWorldPosition(v())):0);
 const skin=()=>m.map(mesh=>{mesh.skeleton.update();const a=mesh.geometry.attributes.position,out=new Float64Array(a.count*3),p=v();for(let i=0;i<a.count;i++){p.fromBufferAttribute(a,i);mesh.applyBoneTransform(i,p);p.applyMatrix4(mesh.matrixWorld);out.set(p.toArray(),i*3)}return out});
 const compare=(before,after)=>{let maxFactor=0,maxDelta=0,large=0,num=0;for(let j=0;j<m.length;j++){const ix=m[j].geometry.index,a=before[j],b=after[j];for(let i=0;i<ix.count;i+=3)for(const [q,w] of [[0,1],[1,2],[2,0]]){let u=ix.getX(i+q)*3,v=ix.getX(i+w)*3;const old=Math.hypot(a[u]-a[v],a[u+1]-a[v+1],a[u+2]-a[v+2]),next=Math.hypot(b[u]-b[v],b[u+1]-b[v+1],b[u+2]-b[v+2]);if(old>1e-4){num++;maxFactor=Math.max(maxFactor,next/old);maxDelta=Math.max(maxDelta,next-old);if(next-old>.07&&next/old>4)large++}}}return {maxFactor,maxDelta,large,num}};
 const results=[];
 for(const t of [.25,.62,.96])for(const target of [v(0,1.4,8),v(-2,.9,8),v(2,3.4,8)]){
  aim.restore();mixer.setTime(clip.duration*t);group.updateMatrixWorld(true);
  const hand=s.hand.getWorldPosition(v()),pivot=s.cannon.getWorldPosition(v()),before=s.cannon.quaternion.clone(),len=lengths(),initial=s.port.getWorldPosition(v()).sub(pivot).normalize().dot(target.clone().sub(pivot).normalize());
  const src=skin();aim.apply(target,1);group.updateMatrixWorld(true);
  const state=aim.stats(),newLen=lengths(),edges=compare(src,skin());
  const row={t,target:target.toArray(),initial,alignment:state.alignment,angle:state.angle,handError:s.hand.getWorldPosition(v()).distanceTo(hand),pivotError:s.cannon.getWorldPosition(v()).distanceTo(pivot),jointError:Math.max(...newLen.map((a,i)=>Math.abs(a-len[i]))),edges};
  // The original rig uses tiny nonuniform scales; permit <.25mm
  // descendant bone metric variation, never actual hand/pivot displacement.
  assert.ok(row.alignment>.95&&row.angle<=2.02+1e-7);assert.ok(row.handError<1e-7&&row.pivotError<1e-7&&row.jointError<.00025);assert.equal(edges.large,0);
  // Re-applying 60 frames with no mixer update must restore first, not accumulate.
  const final=s.cannon.quaternion.clone();for(let i=0;i<60;i++)aim.apply(target,1);
  assert.ok(s.cannon.quaternion.angleTo(final)<1e-6);aim.restore();assert.ok(s.cannon.quaternion.angleTo(before)<1e-6);
  results.push(row)
 }
 fs.writeFileSync('archive/sentinel-cinematic-stage-20261226/evidence/source-cannon-aim-skin.json',JSON.stringify(results,null,2));
});

test('wake/storage/optic status, true source muzzle charge and explicit shot flash, bounded melee cue, freeze/clear',async()=>{
 const {gltf,group}=await source(),fx=new T.Group(),p=createSentinelPresentation(gltf.scene,fx,()=>undefined),s=resolveSentinelSockets(gltf.scene);
 assert.equal(sentinelStyle(frame({role:'dormant',awaken:0})).optic,0);
 const wake=sentinelStyle(frame({role:'ally',ally:true,awaken:.45}));assert.ok(wake.chest>0&&wake.optic===0);
 const awake=sentinelStyle(frame({role:'ally',ally:true,awaken:1}));assert.ok(awake.optic>.7&&awake.chest>.6);
 const f=frame({phase:'windup',phaseRemaining:.12});p.update(.016,f);
 const a=p.stats();assert.equal(a.shotCount,0);assert.ok(a.charging&&a.irisSegments===9&&a.muzzle&&a.aim.alignment>.9&&a.incident);
 assert.ok(v(...a.muzzle).distanceTo(s.port.getWorldPosition(v()))<.023);
 const frozenAim=s.cannon.quaternion.clone();p.update(.03,frame({...f,role:'frozen'}));const frozen=p.stats();assert.equal(frozen.irisSegments,0);assert.equal(frozen.incident,false);assert.ok(s.cannon.quaternion.angleTo(frozenAim)<1e-6);
 p.beforePose();p.update(.016,frame({phase:'recover',phaseRemaining:.46}));
 const contact=v(1,1.2,-2);p.shot('enemy',contact,v(0,0,1));p.update(.016,frame({phase:'recover',phaseRemaining:.45}));
 assert.equal(p.stats().shotCount,1);assert.deepEqual(p.stats().lastShot,contact.toArray());assert.ok(p.stats().activeFlash&&p.incident().point.distanceTo(contact)<1e-7);
 p.update(.12,frame());p.update(.12,frame());assert.equal(p.stats().activeFlash,false);
 p.update(.016,frame({phase:'windup',strike:'sweep',phaseRemaining:.1,windLength:.69}));
 assert.ok(p.stats().sweepWarning&&!p.stats().muzzle&&p.stats().irisSegments===0&&p.stats().shotCount===1);assert.ok(p.stats().sweepPose.active&&p.stats().sweepPose.nativeJoints===3);
 p.reset();assert.equal(p.stats().shotCount,0);assert.equal(p.stats().activeFlash,false);assert.equal(p.stats().sweepWarning,false);p.dispose();
});

test('new mechanical foley is distinct authored event-only sound; previous technical cues intact',()=>{
 const names=['sentinelHostileWind','sentinelHostileFire','sentinelAllyWind','sentinelSweepWind','sentinelSweepRelease','sentinelWorldImpact','sentinelShot','sentinelWake','armorDock','radialBurst'];
 const cues=names.map(n=>technicalCuePlan(n));assert.ok(cues.every(x=>x?.length));
 assert.equal(new Set(cues.map(x=>JSON.stringify(x))).size,names.length);
 assert.ok(technicalCuePlan('sentinelHostileWind').some(x=>x.duration>.35));assert.ok(!technicalCuePlan('fakePredictedHit'));
});

test('source combat-stance melee coil/open/settle preserves original skinned silhouette and every bone translation',async()=>{
 const {gltf,group}=await source(),m=materialMeshes(gltf.scene),mixer=new T.AnimationMixer(gltf.scene);
 const action=mixer.clipAction(gltf.animations.find(a=>a.name==='Idlecombat-cycle'));action.play();mixer.setTime(.83);group.updateMatrixWorld(true);
 const bones=m[0].skeleton.bones,sweep=createSourceSweepPose(gltf.scene);
 const skin=()=>m.map(mesh=>{mesh.skeleton.update();const a=mesh.geometry.attributes.position,out=new Float64Array(a.count*3),p=v();for(let i=0;i<a.count;i++){p.fromBufferAttribute(a,i);mesh.applyBoneTransform(i,p);p.applyMatrix4(mesh.matrixWorld);out.set(p.toArray(),i*3)}return out});
 const original=skin(),translations=bones.map(b=>b.position.clone()),q=bones.map(b=>b.quaternion.clone());
 const lengths=bones.map(b=>b.parent?b.getWorldPosition(v()).distanceTo(b.parent.getWorldPosition(v())):0),results=[];
 for(const [progress,recovery] of [[.25,undefined],[.56,undefined],[.78,undefined],[.99,undefined],[undefined,.85],[undefined,.30]]){
  sweep.apply(progress,recovery);group.updateMatrixWorld(true);
  let big=0,maxDelta=0,maxFactor=0,edgeCount=0;
  const after=skin();
  for(let j=0;j<m.length;j++){const ix=m[j].geometry.index,a=original[j],b=after[j];for(let i=0;i<ix.count;i+=3)for(const [k,l] of [[0,1],[1,2],[2,0]]){let u=ix.getX(i+k)*3,v=ix.getX(i+l)*3;const old=Math.hypot(a[u]-a[v],a[u+1]-a[v+1],a[u+2]-a[v+2]),next=Math.hypot(b[u]-b[v],b[u+1]-b[v+1],b[u+2]-b[v+2]);if(old>1e-4){edgeCount++;maxFactor=Math.max(maxFactor,next/old);maxDelta=Math.max(maxDelta,next-old);if(next-old>.07&&next/old>4)big++}}}
  const jointError=Math.max(...bones.map((b,i)=>Math.abs((b.parent?b.getWorldPosition(v()).distanceTo(b.parent.getWorldPosition(v())):0)-lengths[i]))),locError=Math.max(...bones.map((b,i)=>b.position.distanceTo(translations[i])));
  results.push({progress,recovery,sweep:sweep.stats(),edgeCount,maxDelta,maxFactor,big,jointError,locError});
  assert.equal(locError,0);assert.equal(big,0);assert.ok(jointError<.002&&maxDelta<.015);
  sweep.restore();assert.ok(bones.every((b,i)=>b.quaternion.toArray().every((x,k)=>Math.abs(x-q[i].toArray()[k])<1e-8)));
 }
 fs.writeFileSync('archive/sentinel-cinematic-stage-20261226/evidence/source-sweep-aim-skin.json',JSON.stringify(results,null,2));
});
