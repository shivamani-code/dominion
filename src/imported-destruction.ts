import * as T from 'three';
import {launchVelocity} from './bind-launch.ts';
import {ShardPool} from './harbour/fracture.ts';
import {SettledDraws} from './harbour/settled.ts';
import type {CityPart,CityDestructionIndex} from './town10-city-destruction.ts';
import {OBB} from 'three/addons/math/OBB.js';
import type { Body as GPUBox, World as GPUWorld } from 'three-avbd';
import type {DestructionImpact} from './impact-fx';
import {sourceMaterialProfile,type SourceMaterialProfile} from './source-impact-material.ts';
import {buildLandmarkSurfaceBank,buildLandmarkGroundBank,LANDMARK_ACTOR,LANDMARK_SOURCE_LIMIT,LANDMARK_TRI_LIMIT,LANDMARK_GROUND_TRI_LIMIT,type SolverSurface} from './landmark-source-contact.ts';
import type {RemovableSourceCollision,DynamicSourceDebris} from './source-collision';
import type {MutableSurface} from './mutable-surface';
import {splitAuthoredAssembly,type AuthoredAssemblyPlan,type AuthoredAssemblyPart} from './authored-assembly.ts';

type Triple=[number,number,number];
type WorldFieldMode='bind'|'repel'|'stasis'|'wave'|'throw';
type PoseBody={remove?:()=>void;teleport?:(p:T.Vector3,q:T.Quaternion)=>void;wake:(v:T.Vector3,w:T.Vector3)=>void; push:(v:T.Vector3,w:T.Vector3,limit?:number)=>void; velocity:()=>T.Vector3;pause?:()=>void;resume?:()=>void;assemblyStage?:(stage:0|1|2)=>void;restore:()=>void; freeze:()=>void; sync:(p:T.Vector3,q:T.Quaternion)=>boolean};
// Authored joinery AABBs intentionally overlap at connections. On a real
// fracture let that island clear its initially overlapping anchored contacts
// before restoring collision with the whole assembly. No timer and no ghost
// motion through unrelated props, terrain or already cleared fragments.
const assemblyGroups=(stage:0|1|2):[number,number]=>stage===0?[2,0xffff&~4]:stage===1?[4,0xffff&~(2|4)]:[8,0xffff];
const interactionGroups=(stage:0|1|2)=>{const [member,mask]=assemblyGroups(stage);return (member<<16)|mask};
type SolverContact={a?:PoseBody;b?:PoseBody;point:T.Vector3;normal:T.Vector3;strength:number;grounded:boolean;againstSourceId?:string;groundSource?:'authored'|'fallback'};
type CompoundHull={offset:T.Vector3;half:T.Vector3;position:T.Vector3};
type DebrisProfile={compound?:readonly CompoundHull[];density:number;friction:number;restitution:number;linearDamping:number;angularDamping:number;ccd:boolean;speedCap?:{horizontal:number;vertical:number;angular:number}};
type Dynamics={name:string;box:(p:Triple,s:Triple,assembly?:boolean,profile?:DebrisProfile)=>PoseBody;addSourceSurface?:(surface:SolverSurface)=>void;removeSourceSurface?:(id:string)=>void;speedDiagnostics?:()=>{linearClamps:number;angularClamps:number;nonFinite:number;peakRawSpeed:number;maxStepDisplacement:number;largeSteps:number};resetSpeedDiagnostics?:()=>void;tick:(dt:number)=>void;contacts:()=>SolverContact[];syncTerrain?:()=>void;terrainStats?:()=>{regions:number;fallbackRects:number;colliderBuilds:number};clearContacts:()=>void;dispose:()=>void};




function rapierWorld(R:typeof import('@dimforge/rapier3d-compat').default,groundY:number,groundHalfExtent=110,feel=false,mutable?:MutableSurface):Dynamics {
 const w=new R.World({x:0,y:-9.81,z:0}); w.timestep=1/60;
 const groundHandles=new Set<number>(),authoredGroundHandles=new Set<number>();
 let fallbackRects=0,terrainBuilds=0;
 const floor=(minX:number,maxX:number,minZ:number,maxZ:number)=>{
   if(maxX-minX<.00001||maxZ-minZ<.00001)return;
   const c=w.createCollider(R.ColliderDesc.cuboid((maxX-minX)*.5,.25,(maxZ-minZ)*.5).setTranslation((minX+maxX)*.5,groundY-.25,(minZ+maxZ)*.5).setFriction(.68));groundHandles.add(c.handle);fallbackRects++;
 };
 const regions=mutable?.regions??(mutable?[mutable]:[]);
 const terrainColliders=new Map<MutableSurface,{revision:number;collider:import('@dimforge/rapier3d-compat').Collider}>();
 const syncTerrain=()=>{
   for(const region of regions){
     const prior=terrainColliders.get(region),revision=region.revision();if(prior?.revision===revision)continue;
     const {positions:pos,index:ind}=region.collisionData();
     const next=w.createCollider(R.ColliderDesc.trimesh(pos,ind,R.TriMeshFlags.FIX_INTERNAL_EDGES|R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES).setFriction(.76));
     if(prior){groundHandles.delete(prior.collider.handle);authoredGroundHandles.delete(prior.collider.handle);w.removeCollider(prior.collider,false)}
     terrainColliders.set(region,{revision,collider:next});groundHandles.add(next.handle);authoredGroundHandles.add(next.handle);terrainBuilds++;
   }
 };
 // Partition the fallback plane into disjoint strips around EACH real
 // source rectangle. The large gaps between districts must remain solid.
 // No stale flat collision plane left under deformed asphalt.
 const g=groundHalfExtent;
 const xs=[...new Set([-g,g,...regions.flatMap(r=>[T.MathUtils.clamp(r.bounds.min.x,-g,g),T.MathUtils.clamp(r.bounds.max.x,-g,g)])])].sort((a,b)=>a-b);
 for(let i=0;i+1<xs.length;i++){
   const lo=xs[i],hi=xs[i+1],mid=(lo+hi)*.5;
   const holes=regions.filter(r=>r.bounds.min.x<mid&&r.bounds.max.x>mid).map(r=>[Math.max(-g,r.bounds.min.z),Math.min(g,r.bounds.max.z)]).filter(([a,b])=>a<b).sort((a,b)=>a[0]-b[0]);
   let z=-g;for(const [a,b] of holes){floor(lo,hi,z,a);z=Math.max(z,b)}floor(lo,hi,z,g);
 }
 syncTerrain();
 const queue=feel?new R.EventQueue(true):undefined,bodyByCollider=new Map<number,PoseBody>(),contactBuffer:SolverContact[]=[],reported=new Set<string>();
 const key=(a:number,b:number)=>a<b?a+':'+b:b+':'+a;let carry=0;
 const speedBodies=new Map<import('@dimforge/rapier3d-compat').RigidBody,NonNullable<DebrisProfile['speedCap']>>();let linearClamps=0,angularClamps=0,nonFinite=0,peakRawSpeed=0,maxStepDisplacement=0,largeSteps=0;const speedStepPositions=new Map<import('@dimforge/rapier3d-compat').RigidBody,T.Vector3>();
 // Bound solver-generated excessive momentum, not position. A high source
 // panel may be ejected by an overlapping simplified contact envelope;
 // finite capped velocities preserve its real trajectory and stable ID.
 const clampRegionalSpeeds=(after=false)=>{for(const [body,cap] of speedBodies){if(!body.isDynamic()||body.isSleeping())continue;const p=body.translation(),l=body.linvel(),a=body.angvel();if(!Number.isFinite(p.x+p.y+p.z+l.x+l.y+l.z+a.x+a.y+a.z)){nonFinite++;throw Error('Regional debris solver became non-finite; reset source district')}if(after){const old=speedStepPositions.get(body);if(old){const distance=Math.hypot(p.x-old.x,p.y-old.y,p.z-old.z);maxStepDisplacement=Math.max(maxStepDisplacement,distance);if(distance>2)largeSteps++}}else{let pos=speedStepPositions.get(body);if(!pos)speedStepPositions.set(body,pos=new T.Vector3());pos.copy(p)}const speed=Math.hypot(l.x,l.y,l.z);peakRawSpeed=Math.max(peakRawSpeed,speed);const horizontal=Math.hypot(l.x,l.z),factor=horizontal>cap.horizontal?cap.horizontal/horizontal:1,y=T.MathUtils.clamp(l.y,-cap.vertical,cap.vertical);if(factor<1||y!==l.y){linearClamps++;body.setLinvel({x:l.x*factor,y,z:l.z*factor},false)}const angular=Math.hypot(a.x,a.y,a.z);if(angular>cap.angular){const f=cap.angular/angular;angularClamps++;body.setAngvel({x:a.x*f,y:a.y*f,z:a.z*f},false)}}};
 const sourceByCollider=new Map<number,string>(),surfaceBySource=new Map<string,import('@dimforge/rapier3d-compat').Collider>();
 function step(){
   clampRegionalSpeeds();w.step(queue);clampRegionalSpeeds(true);if(!queue)return;
   queue.drainCollisionEvents((a,b,started)=>{if(!started)reported.delete(key(a,b))});
   queue.drainContactForceEvents(e=>{
     const a=e.collider1(),b=e.collider2(),k=key(a,b),force=e.totalForceMagnitude();
     if(reported.has(k)||force<2.5||contactBuffer.length>=128)return;
     const ca=w.getCollider(a),cb=w.getCollider(b);if(!ca||!cb)return;
     let point:T.Vector3|undefined,normal:T.Vector3|undefined;
     w.contactPair(ca,cb,(m,flipped)=>{if(point||!m.numSolverContacts())return;point=new T.Vector3().copy(m.solverContactPoint(0));normal=new T.Vector3().copy(m.normal()).multiplyScalar(flipped?-1:1)});
     if(!point||!normal)return;reported.add(k);
     contactBuffer.push({a:bodyByCollider.get(a),b:bodyByCollider.get(b),point,normal,strength:force,grounded:groundHandles.has(a)||groundHandles.has(b),againstSourceId:sourceByCollider.get(a)??sourceByCollider.get(b),groundSource:groundHandles.has(a)||groundHandles.has(b)?authoredGroundHandles.has(a)||authoredGroundHandles.has(b)?'authored':'fallback':undefined});
   });
 }
 return {name:'Rapier WASM (CPU)',terrainStats:()=>({regions:regions.length,fallbackRects,colliderBuilds:terrainBuilds}),speedDiagnostics:()=>({linearClamps,angularClamps,nonFinite,peakRawSpeed,maxStepDisplacement,largeSteps}),resetSpeedDiagnostics:()=>{linearClamps=angularClamps=nonFinite=peakRawSpeed=maxStepDisplacement=largeSteps=0;speedStepPositions.clear()},addSourceSurface(surface){if(surfaceBySource.has(surface.id))return;
  const desc=R.ColliderDesc.trimesh(surface.positions,surface.indices,R.TriMeshFlags.FIX_INTERNAL_EDGES|R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES).setFriction(.82).setRestitution(.025);if(!surface.ground)desc.setCollisionGroups(interactionGroups(0));const collider=w.createCollider(desc);surfaceBySource.set(surface.id,collider);if(surface.ground){groundHandles.add(collider.handle);authoredGroundHandles.add(collider.handle)}else sourceByCollider.set(collider.handle,surface.id);},
 removeSourceSurface(id){const collider=surfaceBySource.get(id);if(!collider)return;const handle=collider.handle;surfaceBySource.delete(id);sourceByCollider.delete(handle);groundHandles.delete(handle);authoredGroundHandles.delete(handle);w.removeCollider(collider,false);for(const k of reported)if(k.split(':').includes(String(handle)))reported.delete(k)},
 box:(p,s,assembly,profile)=>{
  const b=w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...p));
  // A loose upper building section carries multiple distinct original
  // source-cell envelopes in one rigid body. Preserve its empty volume;
  // never replace a whole architectural section with one huge solid box.
  const hulls=profile?.compound?.length?profile.compound:[{offset:new T.Vector3(),half:new T.Vector3(s[0]*.495,s[1]*.495,s[2]*.495)}];
  const colliders=hulls.map(h=>{
    const desc=R.ColliderDesc.cuboid(h.half.x,h.half.y,h.half.z).setTranslation(h.offset.x,h.offset.y,h.offset.z).setDensity(profile?.density??.8).setFriction(profile?.friction??.72).setRestitution(profile?.restitution??.035);
    if(assembly)desc.setCollisionGroups(interactionGroups(0));
    if(feel)desc.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS|R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(2.5);
    return w.createCollider(desc,b);
  });
  b.setLinearDamping(profile?.linearDamping??.14); b.setAngularDamping(profile?.angularDamping??.42);if(profile?.ccd)b.enableCcd(true);if(profile?.speedCap)speedBodies.set(b,profile.speedCap);
  let paused:{linear:T.Vector3;angular:T.Vector3}|undefined;
  const body:PoseBody={
    remove:()=>{speedBodies.delete(b);speedStepPositions.delete(b);for(const collider of colliders)bodyByCollider.delete(collider.handle);w.removeRigidBody(b)},teleport:(v,q)=>{b.setTranslation(v,false);b.setRotation(q,false)},
    pause:()=>{if(paused)return;paused={linear:new T.Vector3().copy(b.linvel()),angular:new T.Vector3().copy(b.angvel())};b.setBodyType(R.RigidBodyType.Fixed,true)},
    resume:()=>{if(!paused)return;const saved=paused;paused=undefined;b.setBodyType(R.RigidBodyType.Dynamic,true);b.setLinvel(saved.linear,true);b.setAngvel(saved.angular,true)},
    wake:(v,a)=>{paused=undefined;b.setBodyType(R.RigidBodyType.Dynamic,true);b.setLinvel(v,true);b.setAngvel(a,true);},
    push:(v,a,limit=22)=>{if(paused){paused.linear.add(v).clampLength(0,limit);paused.angular.add(a).clampLength(0,7);return}const l=b.linvel(),r=b.angvel();b.setBodyType(R.RigidBodyType.Dynamic,true);b.setLinvel(new T.Vector3().copy(l).add(v).clampLength(0,limit),true);b.setAngvel(new T.Vector3().copy(r).add(a).clampLength(0,7),true);},
    velocity:()=>paused?new T.Vector3():new T.Vector3().copy(b.linvel()),
    assemblyStage:assembly?(stage)=>colliders.forEach(c=>c.setCollisionGroups(interactionGroups(stage))):undefined,
    restore:()=>{paused=undefined;b.setBodyType(R.RigidBodyType.Fixed,true);b.setTranslation({x:p[0],y:p[1],z:p[2]},false);b.setRotation({x:0,y:0,z:0,w:1},false);b.setLinvel({x:0,y:0,z:0},false);b.setAngvel({x:0,y:0,z:0},false);},
    freeze:()=>{paused=undefined;b.setBodyType(R.RigidBodyType.Fixed,true);b.setLinvel({x:0,y:0,z:0},false);b.setAngvel({x:0,y:0,z:0},false)},
    sync:(v,q)=>{v.copy(b.translation());q.copy(b.rotation());const l=b.linvel(),a=b.angvel();return l.x*l.x+l.y*l.y+l.z*l.z+a.x*a.x+a.y*a.y+a.z*a.z>.009;}
  };
  if(feel)for(const collider of colliders)bodyByCollider.set(collider.handle,body);return body;
 },syncTerrain,tick:(dt)=>{syncTerrain();carry=Math.min(carry+Math.max(dt,0),.067);while(carry>=1/60){step();carry-=1/60}},contacts:()=>contactBuffer.splice(0),clearContacts:()=>{contactBuffer.length=0;reported.clear();queue?.clear()},dispose:()=>{queue?.free();w.free()}};
}
async function dynamics(capacity:number,groundY:number,groundHalfExtent=110,feel=false,mutable?:MutableSurface):Promise<Dynamics>{
 const params=typeof location==='undefined'?new URLSearchParams():new URLSearchParams(location.search);
 const gpu=typeof navigator==='undefined'?undefined:(navigator as Navigator & {gpu?:GPU}).gpu;
 if(gpu && !mutable && params.get('physics')!=='cpu'){
  let device:GPUDevice|undefined,world:GPUWorld|undefined;
  try{
   const adapter=await gpu.requestAdapter({powerPreference:'high-performance'});if(!adapter||adapter.info?.isFallbackAdapter)throw Error('no physical WebGPU adapter');
   const lim=adapter.limits;
   device=await adapter.requestDevice({requiredLimits:{maxStorageBuffersPerShaderStage:lim.maxStorageBuffersPerShaderStage,maxStorageBufferBindingSize:lim.maxStorageBufferBindingSize,maxBufferSize:lim.maxBufferSize}});
   const {World}=await import('three-avbd');
   world=await World.create({device,maxBodies:capacity+3,dt:1/60,iterations:4});
   // Do not advertise GPU physics based on navigator.gpu alone: test a real body.
   const probe=world.addBox({size:[.5,.5,.5],position:[0,2,0]});if(!probe)throw Error('GPU capacity');
   device.pushErrorScope('validation');
   for(let i=0;i<6;i++)world.step();
   await world.read([probe]);
   const err=await device.popErrorScope();if(err||!(probe.position[1]<1.999&&probe.position[1]>1.6))throw Error(err?.message??'GPU validation body did not fall');
   probe.remove();
   const w=world,d=device;w.maxSubsteps=3;w.readbackEvery=0;
   const floor=w.addBox({size:[groundHalfExtent*2,.5,groundHalfExtent*2],position:[0,groundY-.25,0],fixed:true,friction:.68});if(!floor)throw Error('GPU floor unavailable');
   const moving=new Set<GPUBox>(),bodyMap=new Map<GPUBox,PoseBody>(),contactBuffer:SolverContact[]=[]; let pending=false,disposed=false;
   const stopContacts=feel?w.onContact(e=>{if(e.type!=='begin'||contactBuffer.length>=128||e.impulse<=0)return;contactBuffer.push({a:bodyMap.get(e.a),b:bodyMap.get(e.b),point:new T.Vector3(...e.point),normal:new T.Vector3(...e.normal),strength:e.impulse*60,grounded:e.a===floor||e.b===floor})}):undefined;
   return {name:'three-avbd 0.3 / WebGPU',box:(p,s,assembly)=>{
    const b=w.addBox({size:s.map(x=>x*.992) as Triple,position:p,density:.8,friction:.72,fixed:true,reportContacts:feel,...(assembly?{group:assemblyGroups(0)[0],collidesWith:assemblyGroups(0)[1]}:{})});
    if(!b)throw Error('GPU body budget');
    const body:PoseBody={wake:(v,a)=>{b.setFixed(false);b.set({velocity:v.toArray() as Triple,angularVelocity:a.toArray() as Triple});moving.add(b)},
    push:(v,a,limit=22)=>{b.setFixed(false);b.set({velocity:new T.Vector3(...b.velocity).add(v).clampLength(0,limit).toArray() as Triple,angularVelocity:new T.Vector3(...b.angularVelocity).add(a).clampLength(0,7).toArray() as Triple});moving.add(b)},
    velocity:()=>new T.Vector3(...b.velocity),assemblyStage:assembly?(stage)=>{const [g,m]=assemblyGroups(stage);b.setCollisionGroups(g,m)}:undefined,restore:()=>{b.setFixed(true);b.set({position:p,rotation:[0,0,0,1],velocity:[0,0,0],angularVelocity:[0,0,0]});moving.delete(b)},freeze:()=>{b.setFixed(true);b.set({position:b.position,rotation:b.rotation,velocity:[0,0,0],angularVelocity:[0,0,0]});moving.delete(b)},sync:(v,q)=>{v.fromArray(b.position);q.fromArray(b.rotation);return b.velocity.some(x=>Math.abs(x)>.065)||b.angularVelocity.some(x=>Math.abs(x)>.13)}};if(feel)bodyMap.set(b,body);return body;
   },tick:(dt)=>{w.update(Math.min(Math.max(dt,0),.05));if(!pending && moving.size){pending=true;w.read(Array.from(moving)).catch(e=>{if(!disposed)console.warn('Debris GPU readback:',e)}).finally(()=>{pending=false})}},contacts:()=>contactBuffer.splice(0),clearContacts:()=>{contactBuffer.length=0},dispose:()=>{disposed=true;stopContacts?.();w.destroy();d.destroy()}};
  }catch(e){console.info('Debris GPU validation unavailable, using Rapier.',e instanceof Error?e.message:String(e));world?.destroy();device?.destroy()}
 }
 const {default:R}=await import('@dimforge/rapier3d-compat');await R.init();return rapierWorld(R,groundY,groundHalfExtent,feel,mutable);
}



import type { Destruction,RestoreStatus } from './destruction';

export interface SourceFracture { mesh:T.Object3D; cellSize?:number; maxCells?:number; assembly?:AuthoredAssemblyPlan }
/** A hidden replica of a GPU-instanced source is only rendered after the
 * original slot is hidden. Standalone source geometry may omit setReleased. */
export interface ImportedSourceBinding {
  setReleased?:(released:boolean)=>void;
  sourceIntact?:()=>boolean;
  exactCollider?:boolean;
  structural?:boolean;
}
export interface ImportedDestructionSpec {
  /** Non-overlapping authored static mesh or semantic groups. Do not pass the entire scene root. */
  objects:readonly T.Object3D[];
  /** Optional explicit brittle façade/panel mesh; triangles and material indices clipped into cells. */
  fracture?:readonly (SourceFracture|T.Mesh)[];
  /** Static world-space obstacles for solver only, excluding detachable source geometry. */
  staticColliders?:readonly T.Box3[];
  groundY?:number;
  groundHalfExtent?:number;
  maxDynamic?:number;
  /** The total candidate count and live movement budget are separate. */
  maxLiveBodies?:number;
  maxReleasesPerBlast?:number;
  bindings?:ReadonlyMap<T.Object3D,ImportedSourceBinding>;
  collisionSurface?:T.Object3D;
  feel?:boolean;
  sandbox?:boolean;
  worldMode?:boolean;
  mutableSurface?:MutableSurface;
  city?:CityDestructionIndex;
}
type GeometryData={attrs:Record<string,T.BufferAttribute|T.InterleavedBufferAttribute>, keys:string[], strides:Record<string,number>, positionKey:string};
type V=Record<string,number[]>;
interface FractureGroup { source:T.Object3D; originalVisible:boolean; chips:Part[]; engaged:boolean; binding?:ImportedSourceBinding;assembly?:AuthoredAssemblyPlan }
interface Part {
  node:T.Object3D; parent:T.Object3D; index:number; initialMatrix:T.Matrix4; world:T.Matrix4; initialAuto:boolean;
  pos:T.Vector3; q:T.Quaternion; home:T.Vector3; box:T.Box3; wrapper:T.Group; body?:PoseBody; damage:number; loose:boolean;
  fracture?:FractureGroup; binding?:ImportedSourceBinding; originalVisible:boolean;
  live:boolean; age:number; quiet:number; exactCollider:boolean; structural:boolean;
  material:DestructionImpact['material'];
  cityPart?:CityPart;
  sourceMaterial?:SourceMaterialProfile;
  proxyDensity?:number;compound?:CompoundHull[];
  localContactRegion?:string;
  assemblyPart?:AuthoredAssemblyPart;islandId?:number;separating?:boolean;
  cause?:'direct'|'lost-support'|'field'|'impact';releasedAt?:number;releaseOrder?:number;failedSupports?:number[];
  id:string;fieldStress:number;fieldHits:number;fieldImpulse:number;fieldLastMode?:'pull'|'repel';fieldLastAt?:number;debrisHalf:T.Vector3;worldFieldHits?:number;worldFieldLastMode?:WorldFieldMode;stasisUntil?:number;
}
const Q=new T.Quaternion();
function meshBounds(o:T.Object3D){o.updateWorldMatrix(true,true);return new T.Box3().setFromObject(o,true)}
function suitable(o:T.Object3D,allowHidden=false){if(!o.visible&&!allowHidden)return false;let meshes=0,unsupported=false;o.traverse(n=>{if((n as T.Mesh).isMesh){const m=n as T.Mesh;meshes++;if((n as T.SkinnedMesh).isSkinnedMesh||(n as T.InstancedMesh).isInstancedMesh||m.geometry.morphAttributes.position?.length)unsupported=true}});return meshes>0&&!unsupported}
function finiteBox(b:T.Box3){return !b.isEmpty()&&[...b.min.toArray(),...b.max.toArray()].every(Number.isFinite)}
function clip(poly:V[], axis:number, bound:number, low:boolean, data:GeometryData):V[]{
 if(poly.length<3)return [];
 const result:V[]=[];
 for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],av=a.position[axis]-bound,bv=b.position[axis]-bound,ain=low?av>=-1e-7:av<=1e-7,bin=low?bv>=-1e-7:bv<=1e-7;
  if(ain)result.push(a);
  if(ain!==bin&&Math.abs(bv-av)>1e-12){
   const t=-av/(bv-av),v:V={};
   for(const k of data.keys)v[k]=a[k].map((n,j)=>n+(b[k][j]-n)*t);
   result.push(v);
  }
 }
 return result;
}
function partition(source:T.Mesh, cellSize:number, limit:number):T.Mesh[]{
 const g=source.geometry;
 if(!g.getAttribute('position')||g.getAttribute('position').itemSize!==3||g.morphAttributes.position?.length)return [];
 source.updateWorldMatrix(true,false);
 const work=g.clone();work.applyMatrix4(source.matrixWorld);work.computeBoundingBox();
 const b=work.boundingBox!; if(!finiteBox(b)){work.dispose();return []};
 const dimensions=b.getSize(new T.Vector3());let grid:number[];let step=Math.max(.25,cellSize);
 do{grid=dimensions.toArray().map(x=>Math.max(1,Math.ceil(x/step)));if(grid.reduce((x,y)=>x*y,1)<=limit)break;step*=1.18}while(step<10000);
 const span=dimensions.toArray().map((x,i)=>Math.max(.00001,x/grid[i]));
 const data:GeometryData={attrs:work.attributes,keys:Object.keys(work.attributes).filter(k=>!k.startsWith('skin')),strides:{},positionKey:'position'};
 for(const k of data.keys)data.strides[k]=data.attrs[k].itemSize;
 const cells=new Map<string,Map<number,Record<string,number[]>>>();
 const p=work.getAttribute('position'),index=work.getIndex();const length=index?.count??p.count;
 let groups=work.groups.length?work.groups:[{start:0,count:length,materialIndex:0}];
 const base=b.min.toArray();
 function vertex(i:number){const v:V={};for(const k of data.keys){const a=data.attrs[k];const s=data.strides[k];const arr=[];for(let n=0;n<s;n++)arr.push(a.getComponent(i,n));v[k]=arr}return v}
 function add(poly:V[],map:Map<number,Record<string,number[]>>,mi:number){
  if(poly.length<3)return;let dst=map.get(mi);
  if(!dst){dst=Object.fromEntries(data.keys.map(k=>[k,[]]));map.set(mi,dst)}
  for(let j=1;j+1<poly.length;j++){
    const [a,b,c]=[poly[0].position,poly[j].position,poly[j+1].position];
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    if((uy*vz-uz*vy)**2+(uz*vx-ux*vz)**2+(ux*vy-uy*vx)**2<1e-14)continue;
    for(const v of [poly[0],poly[j],poly[j+1]])for(const k of data.keys)dst[k].push(...v[k])
  }
 }
 for(const gr of groups){
  const mi=gr.materialIndex??0;
  for(let j=gr.start;j+2<Math.min(length,gr.start+gr.count);j+=3){
   const tri=[vertex(index?index.getX(j):j),vertex(index?index.getX(j+1):j+1),vertex(index?index.getX(j+2):j+2)];
   const ranges=[0,1,2].map(a=>[Math.max(0,Math.min(grid[a]-1,Math.floor((Math.min(...tri.map(t=>t.position[a]))-base[a])/span[a]))),Math.max(0,Math.min(grid[a]-1,Math.floor((Math.max(...tri.map(t=>t.position[a]))-base[a])/span[a])))]);
   for(let x=ranges[0][0];x<=ranges[0][1];x++)for(let y=ranges[1][0];y<=ranges[1][1];y++)for(let z=ranges[2][0];z<=ranges[2][1];z++){
    let poly=tri;const cell=[x,y,z];for(let a=0;a<3&&poly.length>2;a++){
      if(cell[a]>0)poly=clip(poly,a,base[a]+cell[a]*span[a],true,data);
      if(cell[a]+1<grid[a])poly=clip(poly,a,base[a]+(cell[a]+1)*span[a],false,data);
    }
    if(poly.length>2){const key=cell.join(':');let map=cells.get(key);if(!map){map=new Map();cells.set(key,map)}add(poly,map,mi)}
   }
  }
 }
 work.dispose();
 const pieces:T.Mesh[]=[];
 for(const [key,byMaterial] of cells){
  const chunk=new T.BufferGeometry();const all:Record<string,number[]>=Object.fromEntries(data.keys.map(k=>[k,[]]));
  for(const [mi,attrs] of byMaterial){const from=all.position.length/3;for(const k of data.keys)for(const value of attrs[k])all[k].push(value);chunk.addGroup(from,attrs.position.length/3,mi)}
  if(!all.position.length){chunk.dispose();continue;}
  for(const k of data.keys)chunk.setAttribute(k,new T.Float32BufferAttribute(all[k],data.strides[k]));
  chunk.computeBoundingBox();if(!chunk.boundingBox||chunk.boundingBox.isEmpty()){chunk.dispose();continue}
  const size=chunk.boundingBox.getSize(new T.Vector3());if(size.length()<.04){chunk.dispose();continue}
  const chip=new T.Mesh(chunk,source.material);chip.name=source.name+' · source chip '+key;chip.castShadow=source.castShadow;chip.receiveShadow=source.receiveShadow;chip.userData.sourceMaterial=source.userData.sourceMaterial;chip.userData.sourceName=source.userData.sourceName;chip.visible=false;pieces.push(chip);
 }
 // A fracture that cannot produce multiple meaningful cells is not substituted.
 if(pieces.length<2){pieces.forEach(p=>p.geometry.dispose());return []}
 return pieces;
}

export interface ImportedSelectionOptions { limit?:number; min?:number; max?:number; near?:T.Vector3; radius?:number; namePattern?:RegExp }
const SEMANTIC_PROP=/vespa|plantpot|menusign|streetlamp|bistroawning|chair|stool|table|cafe.?seat|bench|umbrella|planter|flower.?pot|barrel|crate|basket|trash|garbage|bin_|bollard|signboard|street.?sign|mailbox|lamp.?post|traffic.?cone|shelf|rack|cart|awning|shutter|bottle|bar.?stool|candle|picture.?frame/i;
/** Conservative auto-discovery, never silently detaches a monolithic city shell or ground. */
export function selectImportedObjects(root:T.Object3D,opts:ImportedSelectionOptions={}):T.Object3D[]{
 const matches:{node:T.Object3D;distance:number;volume:number}[]=[];
 root.updateWorldMatrix(true,true);
 const pattern=opts.namePattern??SEMANTIC_PROP;const reference=opts.near??new T.Vector3();
 root.traverse(o=>{
  if(o===root||!o.parent||!suitable(o))return;pattern.lastIndex=0;if(!pattern.test(o.name))return;
  const box=meshBounds(o);if(!finiteBox(box))return;const s=box.getSize(new T.Vector3());
  if(s.length()<(opts.min??.15)||Math.max(...s.toArray())>(opts.max??6)||box.distanceToPoint(reference)>(opts.radius??Infinity))return;
  const ancestors=matches.some(a=>{let p=o.parent;while(p){if(p===a.node)return true;p=p.parent}return false});
  if(!ancestors)matches.push({node:o,distance:box.distanceToPoint(reference),volume:s.x*s.y*s.z});
 });
 return matches.sort((a,b)=>a.distance-b.distance||b.volume-a.volume||a.node.name.localeCompare(b.node.name)).slice(0,opts.limit??96).map(x=>x.node);
}

export async function createImportedDestruction(scene:T.Scene,spec:ImportedDestructionSpec):Promise<Destruction>{
 scene.updateWorldMatrix(true,true);
 const root=new T.Group();root.name='AUTHORED ASSETS · rigid body adapter';scene.add(root);
 const parts:Part[]=[],fractures:FractureGroup[]=[];const max=Math.max(8,Math.min(spec.maxDynamic??128,spec.worldMode?388:spec.sandbox?320:256));
 const used=new Set<T.Object3D>();
 const bindings=spec.bindings??new Map<T.Object3D,ImportedSourceBinding>();
 const listeners=new Set<(event:DestructionImpact)=>void>();
 const liveLimit=Math.min(max,Math.max(1,spec.maxLiveBodies??max));
 const burstLimit=Math.min(max,Math.max(1,spec.maxReleasesPerBlast??max));
 const materialOf=(node:T.Object3D,structural:boolean):DestructionImpact['material']=>{
   let names=node.name+' ';
   node.traverse(o=>{if((o as T.Mesh).isMesh){const m=(o as T.Mesh).material;for(const mat of Array.isArray(m)?m:[m])names+=mat.name+' ';}});
   if(/glass|glaz|windshield/i.test(names)&&!/concrete|brick|stone|wall|facade/i.test(names))return 'glass';
   if(/concrete|brick|stone|wall|block|cement|facade|skyscraper/i.test(names)||structural)return 'concrete';
   if(/bench|wood|chair|plank|timber/i.test(names))return 'wood';
   if(/metal|steel|alumin|mailbox|barrier|airconditioner|bin|trashcan|cart|bike|car|parking|busstop/i.test(names))return 'metal';
   if(/plantpot|soil|earth/i.test(names))return 'soil';
   return 'unknown';
 };
 const emit=(event:DestructionImpact)=>{for(const listener of listeners){try{listener(event)}catch(e){console.warn('Source impact listener failed',e)}}};

 function nested(node:T.Object3D){
  // Explicit selections must not overlap: moving a child and ancestor independently corrupts hierarchy.
  for(const p of used){for(let a:T.Object3D|null=node;a;a=a.parent)if(a===p)return true;for(let a:T.Object3D|null=p;a;a=a.parent)if(a===node)return true}
  return false;
 }
 function make(node:T.Object3D,f?:FractureGroup){
  const binding=f?.binding??bindings.get(node),structural=!!binding?.structural;
  if(!node.parent||(!f&&!suitable(node,!!binding)))return;
  const box=meshBounds(node);if(!finiteBox(box)||box.getSize(new T.Vector3()).length()<.025)return;
  const home=box.getCenter(new T.Vector3()),wrapper=new T.Group();wrapper.name='Dynamic source / '+node.name;wrapper.position.copy(home);
  const a:Part={node,parent:node.parent,index:node.parent.children.indexOf(node),initialMatrix:node.matrix.clone(),world:node.matrixWorld.clone(),initialAuto:node.matrixAutoUpdate,pos:home.clone(),q:Q.clone(),home,box,wrapper,damage:0,loose:false,fracture:f,binding,originalVisible:node.visible,live:false,age:0,quiet:0,exactCollider:!!binding?.exactCollider,structural,material:materialOf(f?.source??node,structural),id:'source-'+parts.length,fieldStress:0,fieldHits:0,fieldImpulse:0,debrisHalf:box.getSize(new T.Vector3()).multiplyScalar(.495).max(new T.Vector3(.0175,.0175,.0175))};
  parts.push(a);root.add(wrapper);return a;
 }
 for(const o of spec.objects){if(parts.length>=max||nested(o))continue;if(make(o))used.add(o)}
 for(const entry of spec.fracture??[]){
  const request:SourceFracture=entry instanceof T.Mesh?{mesh:entry}:entry;
  const m=request.mesh,binding=bindings.get(m);if(nested(m)||!suitable(m,!!binding)||max-parts.length<2)continue;
  if(request.assembly&&max-parts.length<request.assembly.parts.length)throw new Error('Authored assembly candidate budget exceeded');
  const chips=request.assembly?splitAuthoredAssembly(m,request.assembly):m instanceof T.Mesh?partition(m,request.cellSize??1.5,Math.min(max-parts.length,request.maxCells??32)):[];
  if(!chips.length){if(make(m))used.add(m);continue;}
  const f={source:m,originalVisible:m.visible,chips:[],engaged:false,binding,assembly:request.assembly} as FractureGroup;used.add(m);fractures.push(f);
  for(const [i,chip] of chips.entries()){root.add(chip);chip.updateWorldMatrix(true,false);const a=make(chip,f);
    if(a){if(request.assembly){a.assemblyPart=request.assembly.parts[i];a.islandId=i;a.material=a.assemblyPart.physicalMaterial??request.assembly.material??a.material}f.chips.push(a)}
    else {chip.removeFromParent();chip.traverse(n=>{if((n as T.Mesh).isMesh)(n as T.Mesh).geometry.dispose()});if(request.assembly)throw new Error('Authored assembly contains an invalid island')}
  }
 }
 const staticBoxes=(spec.staticColliders??[]).filter(finiteBox).filter(b=>!parts.some(p=>p.box.clone().expandByScalar(.02).intersectsBox(b))).slice(0,160);
 let dyn:Dynamics|undefined,boxes:T.Box3[]=[],navigationBoxes:T.Box3[]=[],active=0,destroyed=0,live=0;
 let simTime=0,directReleases=0,secondaryReleases=0,reimpulsed=0,contactEvents=0,releaseSerial=0;
 let fieldApplications=0,fieldAffected=0,fieldReleases=0,impactReleases=0,reconstructed=0;const fieldUnique=new Set<string>();
 let worldFieldCalls=0,worldFieldAffected=0,worldFieldReleased=0,stasisApplications=0;
 const worldFieldBodyIds=new Set<string>();
 let lastRestore:RestoreStatus={code:'idle',message:'',restored:0,groups:0};
 const assemblies=fractures.filter(f=>!!f.assembly);
 let debrisCache:DynamicSourceDebris[]=[];
 const looseCompounds:Part[]=[];
 const updateBoxes=()=>{
  // Publish new snapshots as before. A single pass also keeps a short list
  // of detached compound hulls for the frequent character-query updates.
  boxes=[];navigationBoxes=[];debrisCache=[];looseCompounds.length=0;
  for(const p of parts){
   if(!p.loose){
    if(!p.cityPart)boxes.push(p.box);
    if(!p.exactCollider)navigationBoxes.push(p.box);
   }else if(spec.sandbox){
    if(p.compound){
     looseCompounds.push(p);
     for(let i=0;i<p.compound.length;i++){
      const h=p.compound[i];
      debrisCache.push({id:p.id+"/hull"+i,position:h.position,rotation:p.q,half:h.half});
     }
    }else if(debrisEligible(p))debrisCache.push({id:p.id,position:p.pos,rotation:p.q,half:p.debrisHalf});
   }
  }
 };
 const exactSources:RemovableSourceCollision[]=parts.filter(p=>p.exactCollider).map(p=>({mesh:p.node,isIntact:()=>!p.loose}));
 const debrisEligible=(p:Part)=>{
   const h=p.debrisHalf,role=p.assemblyPart?.role??'';
   // Big open prefab envelopes would become invisible walls. Only actual
   // compact debris/source islands or real solid slab members use solver OBBs.
   return p.loose&&Math.max(h.x,h.y,h.z)<6&&Math.max(h.x,h.y,h.z)>.14&&Math.min(h.x,h.y,h.z)>.022&&
     (!!p.cityPart&&(p.cityPart.harbour||Math.min(h.x,h.z)<1.1)||!!p.assemblyPart&&!/railing|roof canopy|glass|sign panel/i.test(role)||!p.structural&&!/BusStop|Pergola|Table|Chair|Awning|BikeParking/i.test(p.node.name));
 };
 const updateCompound=(p:Part)=>{for(const h of p.compound??[])h.position.copy(h.offset).applyQuaternion(p.q).add(p.pos)};
 const debrisSources=():DynamicSourceDebris[]=>{for(const p of looseCompounds)if(p.loose)updateCompound(p);return debrisCache};

 try{
  dyn=await dynamics(parts.length+staticBoxes.length,spec.groundY??0,spec.groundHalfExtent??110,!!spec.feel,spec.worldMode?spec.mutableSurface:undefined);
  for(const b of staticBoxes)dyn.box(b.getCenter(new T.Vector3()).toArray() as Triple,b.getSize(new T.Vector3()).max(new T.Vector3(.05,.05,.05)).toArray() as Triple);
  for(const p of parts)p.body=dyn.box(p.home.toArray() as Triple,p.box.getSize(new T.Vector3()).max(new T.Vector3(.035,.035,.035)).toArray() as Triple,!!p.assemblyPart);
  updateBoxes();
  if(spec.collisionSurface){spec.collisionSurface.userData.removableSourceCollision=exactSources;if(spec.sandbox)spec.collisionSurface.userData.dynamicSourceDebris=debrisSources;}
 }catch(e){dyn?.dispose();root.removeFromParent();fractures.forEach(f=>f.chips.forEach(p=>p.node.traverse(n=>{if((n as T.Mesh).isMesh)(n as T.Mesh).geometry.dispose()})));throw e}
 const direction=new T.Vector3(),spin=new T.Vector3(),M=new T.Matrix4();
 const partByBody=new Map(parts.map(p=>[p.body!,p]));
 const ticking=new Set<Part>();const cachedCity=new Map<Part,()=>void>();let physicalCityBodies=0,peakPhysicalCity=0;
 const shards=new ShardPool();
 const settled=spec.city?.parts.some(c=>c.harbour)?new SettledDraws(root):undefined;
 const cityBodies=new Map<CityPart,Part>(),cityPending=new Set<CityPart>();let cityDirect=0,citySecondary=0,cityRevision=0;
 // Many thousands of eligible authored modules, but only directly contacted/bearing-lost modules receive solver bodies and drawables at all. Existing solver caps still apply.
 const cityProbe=(pos:T.Vector3,r:number)=>spec.city?.near(pos,r)??[];
 const sourceMaterialCache=new WeakMap<CityPart,SourceMaterialProfile>();
 const sourceContactsAvailable=!!spec.city&&spec.worldMode&&typeof location!=='undefined'&&!!dyn?.addSourceSurface;
 const contactParams=typeof location==='undefined'?new URLSearchParams():new URLSearchParams(location.search),explicitCityContact=contactParams.get('cityContact')==='1',
   patrolContact=contactParams.get('patrol')==='1'&&contactParams.get('cityContact')!=='0',
   cityContactEnabled=sourceContactsAvailable&&(explicitCityContact||patrolContact);
 const landmarkEnabled=sourceContactsAvailable&&(contactParams.get('landmarkCollapse')==='1'||cityContactEnabled);
 let landmarkBank:ReturnType<typeof buildLandmarkSurfaceBank>,landmarkGroundBank:ReturnType<typeof buildLandmarkGroundBank>,landmarkGroundContactsAuthored=0,landmarkStatus=landmarkEnabled?'waiting':'disabled',landmarkContacts=0,landmarkGroundContacts=0,landmarkPeakForce=0,landmarkImpactReleases=0,landmarkDirectReleases=0,landmarkSupportReleases=0,landmarkSettled=0;
 let localTransfers=0,localBusyRefusals=0,localBudgetRefusals=0,localFallbackReleases=0,localReuseAdmissions=0;
 const localHistory:{actor:number;key:string;sourceCells:number;direct:number;causal:number;released:number;retainedPairs:number;groundBodies:number;settled:number}[]=[];
 const landmarkAnchors=new Set<string>(),landmarkGroundBodies=new Set<string>(),landmarkAuthoredGroundBodies=new Set<string>(),landmarkContactPairs=new Set<string>(),landmarkReleaseIds=new Set<string>();
 const landmarkEvents:{time:number;kind:'release'|'contact';id:string;cause?:Part['cause'];material:DestructionImpact['material'];mass:number;speed:number;force?:number;grounded?:boolean;against?:string;groundSource?:'authored'|'fallback'}[]=[];
 const pushLandmarkEvent=(e:typeof landmarkEvents[number])=>{if(landmarkEvents.length>=96)landmarkEvents.shift();landmarkEvents.push(e)};
 const candidateLocal=(p:Part)=>!!(landmarkEnabled&&p.cityPart&&(p.cityPart.actor===LANDMARK_ACTOR||cityContactEnabled&&(p.cityPart.harbour||p.cityPart.kind==='architecture'&&p.cityPart.shellCell&&['white','block12','ny-tower','heritage'].includes(p.cityPart.shellFamily??'')&&(explicitCityContact||p.cityPart.shellFamily!=='ny-tower'||p.cityPart.actor===94))));
 const isLandmark=(p:Part)=>!!(landmarkBank&&p.localContactRegion===landmarkBank.key&&landmarkBank.rows.has(p.id));
 const densityByMaterial={concrete:2.0,glass:.90,metal:1.65,wood:.62,soil:1.25,unknown:1.05};
 const physicalDensity=(p:Part)=>Object.entries(p.sourceMaterial?.mix??{unknown:1}).reduce((n,[k,w])=>n+densityByMaterial[k as keyof typeof densityByMaterial]*(w??0),0)||1.05;
 type ContactBank=NonNullable<ReturnType<typeof buildLandmarkSurfaceBank>>;
 type ParkedBank={bank:ContactBank;ground:ReturnType<typeof buildLandmarkGroundBank>;anchors:Set<string>;contacts:number;groundContacts:number};
 let parked:ParkedBank|undefined,parkAdmissions=0,parkRetired=0;
 const bankFor=(id:string)=>landmarkBank?.rows.has(id)?landmarkBank:parked?.bank.rows.has(id)?parked.bank:undefined;
 const isLocalContact=(p:Part)=>!!bankFor(p.id)&&p.localContactRegion===bankFor(p.id)?.key;
 const removeLandmarkAnchor=(id:string)=>{const active=landmarkAnchors.delete(id),held=parked?.anchors.delete(id);if(active||held)dyn?.removeSourceSurface?.(id)};
 // Clear metric ownership separately from collider removal. A parked busy
 // district remains real Rapier collision; all later contact events still
 // emit their original actor/source ID, not the newer district's identity.
 const resetActiveContact=()=>{landmarkAnchors.clear();landmarkBank=undefined;landmarkGroundBank=undefined;landmarkGroundContactsAuthored=0;landmarkAuthoredGroundBodies.clear();landmarkStatus=landmarkEnabled?'waiting':'disabled';landmarkContacts=landmarkGroundContacts=landmarkPeakForce=landmarkImpactReleases=landmarkDirectReleases=landmarkSupportReleases=landmarkSettled=0;landmarkGroundBodies.clear();landmarkContactPairs.clear();landmarkReleaseIds.clear();landmarkEvents.length=0};
 const clearLocalRegion=()=>{for(const id of [...landmarkAnchors])removeLandmarkAnchor(id);if(landmarkGroundBank)dyn?.removeSourceSurface?.(landmarkGroundBank.id);resetActiveContact()};
 const busyBank=(bank:ContactBank)=>[...ticking].some(p=>p.live&&(p.localContactRegion===bank.key||bank.bounds.distanceToPoint(p.pos)<14));
 const busyRegion=()=>!!landmarkBank&&busyBank(landmarkBank);
 const retireParked=(force=false)=>{if(!parked||!force&&busyBank(parked.bank))return;for(const id of [...parked.anchors])dyn?.removeSourceSurface?.(id);if(parked.ground)dyn?.removeSourceSurface?.(parked.ground.id);parked=undefined;parkRetired++};
 const clearLandmark=()=>{clearLocalRegion();retireParked(true);localTransfers=localBusyRefusals=localBudgetRefusals=localFallbackReleases=localReuseAdmissions=parkAdmissions=parkRetired=0;localHistory.length=0};
 const addLandmarkAnchor=(id:string)=>{const bank=bankFor(id),row=bank?.rows.get(id),anchors=bank===landmarkBank?landmarkAnchors:parked?.anchors;if(!row||!anchors||row.source.loose||anchors.has(id))return;dyn!.addSourceSurface!(row);anchors.add(id)};
 const history=()=>{if(!landmarkBank)return;if(localHistory.length>=4)localHistory.shift();localHistory.push({actor:landmarkBank.actor,key:landmarkBank.key,sourceCells:landmarkBank.sourceCount,direct:landmarkDirectReleases,causal:landmarkSupportReleases,released:landmarkReleaseIds.size,retainedPairs:landmarkContactPairs.size,groundBodies:landmarkAuthoredGroundBodies.size,settled:landmarkSettled})};
 const separation=(a:T.Box3,b:T.Box3)=>Math.hypot(Math.max(0,a.min.x-b.max.x,b.min.x-a.max.x),Math.max(0,a.min.z-b.max.z,b.min.z-a.max.z));
 // Admit a second disjoint district only if existing authored contact
 // budgets hold for both combined. Never withdraw retained walls/pavement
 // beneath moving rubble. Once parked rubble genuinely settles, retire it.
 const activateLandmark=(c:CityPart):boolean=>{
   if(!spec.city||!landmarkEnabled)return false;
   if(bankFor(c.id))return true;
   retireParked();
   const busy=busyRegion();
   if(landmarkBank&&!cityContactEnabled)return false;
   if(!cityContactEnabled&&landmarkStatus!=='waiting')return false;
   if(busy&&(parked||c.actor===landmarkBank?.actor)){localBusyRefusals++;return false}
   const wholeLandmark=c.actor===LANDMARK_ACTOR&&!c.harbour;
   const proposed=buildLandmarkSurfaceBank(spec.city,wholeLandmark?undefined:c);
   if(!proposed||!proposed.rows.has(c.id)){localBudgetRefusals++;if(!landmarkBank)landmarkStatus='source-budget-refused';return false}
   const ground=spec.collisionSurface?buildLandmarkGroundBank(spec.city,spec.collisionSurface,wholeLandmark?undefined:proposed):undefined;
   if(cityContactEnabled&&!wholeLandmark&&!ground){localBudgetRefusals++;if(!landmarkBank)landmarkStatus='ground-budget-refused';return false}
   const held=busy&&landmarkBank?{bank:landmarkBank,ground:landmarkGroundBank}:parked;
   if(held){
     // Ground banks expand 12m each; separation avoids overlapping
     // retained source/ground triangles.
     if(separation(held.bank.bounds,proposed.bounds)<25){localBusyRefusals++;return false}
     if(held.bank.rows.size+proposed.rows.size>LANDMARK_SOURCE_LIMIT||held.bank.triangles+proposed.triangles>LANDMARK_TRI_LIMIT||(held.ground?.triangles??0)+(ground?.triangles??0)>LANDMARK_GROUND_TRI_LIMIT){localBudgetRefusals++;return false}
   }
   if(landmarkBank){
     history();
     if(busy){parked={bank:landmarkBank,ground:landmarkGroundBank,anchors:new Set(landmarkAnchors),contacts:0,groundContacts:0};parkAdmissions++;resetActiveContact()}
     else clearLocalRegion();
     localTransfers++;
   }
   landmarkBank=proposed;landmarkGroundBank=ground;
   try{for(const id of proposed.rows.keys())addLandmarkAnchor(id);if(ground)dyn!.addSourceSurface!(ground);landmarkStatus='active';return true}
   catch(e){clearLocalRegion();landmarkStatus='solver-unavailable';console.warn('Regional source contact unavailable',e);return false}
 };
 const landmarkStats=()=>({enabled:landmarkEnabled,cityContactEnabled,contactPolicy:explicitCityContact?'all eligible':patrolContact?'audited patrol landmarks':'legacy',status:landmarkStatus,actor:landmarkBank?.actor??LANDMARK_ACTOR,region:landmarkBank?.key,regionSeed:landmarkBank?.seedId,regionRadius:landmarkBank?.radius??0,actorSourceCells:landmarkBank?.actorSourceCount??0,sourceCells:landmarkBank?.sourceCount??0,registeredSurfaces:landmarkBank?.rows.size??0,registeredTriangles:landmarkBank?.triangles??0,solverSpeedCaps:dyn?.speedDiagnostics?.(),activeSurfaces:landmarkAnchors.size,activeTriangles:[...landmarkAnchors].reduce((n,id)=>n+(landmarkBank?.rows.get(id)?.triangles??0),0),surfaceLimit:LANDMARK_SOURCE_LIMIT,triangleLimit:LANDMARK_TRI_LIMIT,authoredGroundTriangles:landmarkGroundBank?.triangles??0,authoredGroundSources:landmarkGroundBank?.sourceNames.length??0,groundTriangleLimit:LANDMARK_GROUND_TRI_LIMIT,authoredGroundContacts:landmarkGroundContactsAuthored,uniqueAuthoredGroundBodies:landmarkAuthoredGroundBodies.size,contacts:landmarkContacts,groundContacts:landmarkGroundContacts,uniqueGroundBodies:landmarkGroundBodies.size,uniqueRetainedContactPairs:landmarkContactPairs.size,peakForce:landmarkPeakForce,impactReleases:landmarkImpactReleases,directReleases:landmarkDirectReleases,supportReleases:landmarkSupportReleases,uniqueReleased:landmarkReleaseIds.size,settled:landmarkSettled,recentEvents:landmarkEvents.slice(),transfers:localTransfers,busyRefusals:localBusyRefusals,budgetRefusals:localBudgetRefusals,fallbackReleases:localFallbackReleases,reuseAdmissions:localReuseAdmissions,parkAdmissions,parkRetired,parked:parked?{actor:parked.bank.actor,key:parked.bank.key,anchors:parked.anchors.size,triangles:parked.bank.triangles,groundTriangles:parked.ground?.triangles??0,contacts:parked.contacts,groundContacts:parked.groundContacts}:undefined,combinedRegisteredSurfaces:(landmarkBank?.rows.size??0)+(parked?.bank.rows.size??0),combinedRegisteredTriangles:(landmarkBank?.triangles??0)+(parked?.bank.triangles??0),combinedGroundTriangles:(landmarkGroundBank?.triangles??0)+(parked?.ground?.triangles??0),priorRegions:localHistory.slice()});
 const sourceMetadata=(p:Part,releaseSpeed?:number):NonNullable<DestructionImpact['source']>=>{const size=p.box.getSize(new T.Vector3()).max(new T.Vector3(.035,.035,.035));const mass=(p.proxyDensity??.8)*(p.compound?p.compound.reduce((n,h)=>n+8*h.half.x*h.half.y*h.half.z,0):size.x*size.y*size.z*.99**3);return {id:p.id,actor:p.cityPart?.actor,cause:p.cause,proxyMass:mass,structural:p.cityPart?p.cityPart.kind==='architecture':p.structural,releaseSpeed,materialMix:p.sourceMaterial?.mix}};
 // Anchored damage is tiny scalar state, not a resident mesh or physics body.
 // Strong freecast must never accumulate intact replicas behind the live cap.
 const dormantCity=new Map<CityPart,Part>(),anchoredPressure=new Map<CityPart,{damage:number;fieldStress:number}>(),dormantCityLimit=32;
 let peakDormantCity=0,dormantCityEvictions=0;
 const disposeMacro=(node:T.Object3D)=>node.traverse(n=>{const m=n as T.Mesh;if(m.isMesh&&m.userData.ownedMacroGeometry)m.geometry.dispose()});
 function dropDormant(p:Part,preserve:boolean){const c=p.cityPart;if(!c||p.loose||cityBodies.get(c)!==p)return;
   dormantCity.delete(c);if(preserve&&(p.damage>0||p.fieldStress>0))anchoredPressure.set(c,{damage:Math.min(2,p.damage),fieldStress:Math.min(128,p.fieldStress)});else anchoredPressure.delete(c);
   cityBodies.delete(c);p.body?.remove?.();p.wrapper.removeFromParent();p.node.removeFromParent();disposeMacro(p.node);const i=parts.indexOf(p);if(i>=0)parts.splice(i,1);
 }
 function touchDormant(c:CityPart,p:Part){if(p.loose)return;dormantCity.delete(c);dormantCity.set(c,p);peakDormantCity=Math.max(peakDormantCity,dormantCity.size)}
 function reserveDormantSlot(){while(dormantCity.size>=dormantCityLimit){const oldest=dormantCity.values().next().value;if(!oldest)break;dropDormant(oldest,true);dormantCityEvictions++}}

 function activateCity(c:CityPart){const old=cityBodies.get(c);if(old){touchDormant(c,old);return old}if(live>=liveLimit)return;reserveDormantSlot();
   const node=c.replica();root.add(node);node.updateWorldMatrix(true,true);const b:ImportedSourceBinding={structural:true,exactCollider:true,setReleased:x=>c.show(x),sourceIntact:()=>!c.loose};
   const fake:FractureGroup={source:node,originalVisible:false,chips:[],engaged:false,binding:b};const p=make(node,fake);
   if(!p){node.removeFromParent();disposeMacro(node);return}p.fracture=undefined;p.cityPart=c;p.id=c.id;p.binding=b;p.structural=true;p.exactCollider=true;
   let profile=sourceMaterialCache.get(c);if(!profile){profile=sourceMaterialProfile(c);sourceMaterialCache.set(c,profile)}p.sourceMaterial=profile;p.material=profile.dominant;if(cityContactEnabled)p.proxyDensity=physicalDensity(p);
   if(c.compoundBoxes?.length){p.compound=c.compoundBoxes.map(box=>{const offset=box.getCenter(new T.Vector3()).sub(p.home),half=box.getSize(new T.Vector3()).multiplyScalar(.485).max(new T.Vector3(.022,.022,.022));return {offset,half,position:p.home.clone().add(offset)}});p.proxyDensity=physicalDensity(p)}
   const contactProfile=():DebrisProfile|undefined=>p.proxyDensity===undefined?undefined:{density:p.proxyDensity,compound:p.compound,friction:.86,restitution:.018,linearDamping:p.compound?.length ? .22 : .13,angularDamping:p.compound?.length ? .52 : .68,ccd:true,speedCap:cityContactEnabled?{horizontal:Math.max(Math.abs(c.home.x),Math.abs(c.home.z))>132?6.5:p.compound?9:c.shellFamily==='ny-tower'?10:14,vertical:p.compound?28:32,angular:p.compound?2.6:5.5}:undefined};
   // A fresh query creates neither an anchored Rapier box nor a whole-building volume.
   // Keep at most 32 settled city boxes in the debris solver in addition to live bodies;
   // older rubble keeps its mesh, transform, player collider (when compact) and stable ID.
   let inner:PoseBody|undefined,stage:0|1|2=0;
   const discard=()=>{cachedCity.delete(p);if(inner){partByBody.delete(inner);inner.remove?.();physicalCityBodies--;inner=undefined}};
   const get=()=>{cachedCity.delete(p);
     // Nearby reused genuine rubble can rehydrate its own source region
     // after the prior active region is settled; never teleport or change
     // mass of an already-created body to make room.
     if(cityContactEnabled&&p.loose&&!p.live&&candidateLocal(p)&&Math.hypot(p.pos.x-c.home.x,p.pos.z-c.home.z)<18&&(!isLocalContact(p))&&activateLandmark(c)){p.localContactRegion=bankFor(c.id)?.key;localReuseAdmissions++}
     if(!inner){inner=dyn!.box(p.pos.toArray() as Triple,p.box.getSize(new T.Vector3()).max(new T.Vector3(.035,.035,.035)).toArray() as Triple,true,contactProfile());inner.teleport?.(p.pos,p.q);inner.assemblyStage?.(stage);partByBody.set(inner,p);physicalCityBodies++;peakPhysicalCity=Math.max(physicalCityBodies,peakPhysicalCity)}return inner};
   p.body={wake:(v,w)=>get().wake(v,w),push:(v,w)=>get().push(v,w),pause:()=>get().pause?.(),resume:()=>get().resume?.(),velocity:()=>inner?.velocity()??new T.Vector3(),assemblyStage:v=>{stage=v;inner?.assemblyStage?.(v)},restore:discard,remove:discard,sync:(v,q)=>inner?.sync(v,q)??false,freeze:()=>{inner?.freeze();cachedCity.set(p,discard);if(cachedCity.size>32)cachedCity.values().next().value?.()}};
   cityBodies.set(c,p);const pressure=anchoredPressure.get(c);if(pressure){p.damage=pressure.damage;p.fieldStress=pressure.fieldStress;anchoredPressure.delete(c)}touchDormant(c,p);return p;
 }
 const majorCap=8;const currentMajor=()=>parts.filter(p=>p.live&&p.compound).length;
 let coherentWakeRefusals=0,coherentPeakActive=0;
 function mayWake(p:Part,measure=false){
   if(p.live)return true;
   if(live>=liveLimit)return false;
   if(p.compound&&currentMajor()>=majorCap){if(measure)coherentWakeRefusals++;return false}
   return true;
 }
 // One entry gate for ALL reanimation of an already loose physical body.
 // The settled section, source ID and its transform persist if the budget
 // is full; do not let an AoE/Grasp/throw quietly bypass the compound cap.
 function pushExisting(p:Part,v:T.Vector3,w:T.Vector3,limit=22){
   if(!mayWake(p,true))return false;
   if(!p.live)settled?.release(p.node);
   p.body!.push(v,w,limit);
   if(!p.live){p.live=true;ticking.add(p);live++;active++;if(p.compound)coherentPeakActive=Math.max(coherentPeakActive,currentMajor())}
   return true;
 }
 const cityDistance=(c:CityPart,pos:T.Vector3)=>c.compoundBoxes?Math.min(...c.compoundBoxes.map(b=>b.distanceToPoint(pos))):c.box.distanceToPoint(pos);
 function wakeCity(pos:T.Vector3,r:number,precision:boolean,cap:number){
   if(live>=liveLimit)return new Set<CityPart>();
   const local=cityProbe(pos,r).filter(c=>!c.loose&&(!c.compoundBoxes||currentMajor()<majorCap)&&cityDistance(c,pos)<=r);
   const hits=precision?local.map(c=>({c,d:c.shellCell?spec.city!.shellSurfaceDistance(c,pos,r):c.box.distanceToPoint(pos)})).filter(h=>h.d<=r).sort((a,b)=>((a.c.shellCell&&a.d<.025)?a.d-.03:a.d)-((b.c.shellCell&&b.d<.025)?b.d-.03:b.d)||a.c.home.distanceToSquared(pos)-b.c.home.distanceToSquared(pos)).map(h=>h.c):local.sort((a,b)=>cityDistance(a,pos)-cityDistance(b,pos)||a.home.distanceToSquared(pos)-b.home.distanceToSquared(pos));
   const chosen=new Set<CityPart>();for(const c of hits.slice(0,precision?1:cap)){const p=activateCity(c);if(p)chosen.add(c)}return chosen;
 }
 function cityCascade(){if(!cityPending.size)return;let n=0;
   for(const c of cityPending){if(c.loose){cityPending.delete(c);continue}
     const failed=c.supports.filter(k=>{
       const b=cityBodies.get(k);
       // A severed fitting can be jammed in the very frame it supported.
       // After the weld fails it can carry compressive load by contact
       // only. Stasis keeps the normal game behaviour until it is released.
       return b?.loose&&(b.pos.distanceToSquared(b.home)>.16**2||b.q.angleTo(Q)>.20||
        c.harbour&&k.harbour&&b.stasisUntil===undefined&&simTime-(b.releasedAt??simTime)>.48)
     });
     const bearingLeft=c.supports.length-failed.length,minimum=c.minimumSupports??1;
     if(c.supports.length&&failed.length&&bearingLeft<minimum){
       if(live>=liveLimit||n>=4)break;if(c.compoundBoxes&&currentMajor()>=majorCap)continue;
       const p=activateCity(c);if(p){release(p,p.home,0,1,'lost-support',undefined,failed.map(k=>c.supports.indexOf(k)));if(p.loose)n++}
       if(c.loose)cityPending.delete(c);
     }else if(!c.supports.some(k=>k.loose&&!failed.includes(k)))cityPending.delete(c);
     // A partly supported bay may have a minimum above one. Keep watching
     // freed bearings until they move, even if a second column is intact.
   }if(n)updateBoxes();
 }
 function release(p:Part,at:T.Vector3,force:number,radius:number,cause:'direct'|'lost-support'|'field'|'impact'='direct',hitDirection?:T.Vector3,failedSupports?:number[],fieldLaunch?:T.Vector3){
  if(p.loose||!mayWake(p,true))return;if(candidateLocal(p)&&p.cityPart){if(activateLandmark(p.cityPart)){p.localContactRegion=bankFor(p.id)?.key;p.proxyDensity=physicalDensity(p);removeLandmarkAnchor(p.id)}else if(cityContactEnabled)localFallbackReleases++}p.loose=true;p.live=true;ticking.add(p);p.age=0;p.quiet=0;destroyed++;active++;live++;if(p.compound)coherentPeakActive=Math.max(coherentPeakActive,currentMajor());
  if(p.cityPart){dormantCity.delete(p.cityPart);anchoredPressure.delete(p.cityPart);cityRevision++;if(cause==='lost-support')citySecondary++;else cityDirect++;for(const c of p.cityPart.above)cityPending.add(c)}
  p.cause=cause;p.releasedAt=simTime;p.releaseOrder=++releaseSerial;p.failedSupports=failedSupports;
  if(cause==='lost-support')secondaryReleases++;else if(cause==='field')fieldReleases++;else if(cause==='impact')impactReleases++;else directReleases++;
  if(p.fracture&&!p.fracture.engaged){p.fracture.engaged=true;p.fracture.binding?.setReleased?.(true);p.fracture.source.visible=false;for(const c of p.fracture.chips)c.node.visible=true}
  if(!p.fracture)p.binding?.setReleased?.(true);
  p.node.visible=true;
  p.wrapper.position.copy(p.home);p.wrapper.quaternion.identity();p.wrapper.add(p.node);
  p.node.matrixAutoUpdate=false;p.node.matrix.multiplyMatrices(M.makeTranslation(-p.home.x,-p.home.y,-p.home.z),p.world);p.node.matrixWorldNeedsUpdate=true;
  const d=p.box.distanceToPoint(at);
  let kick=0;
  if(cause==='lost-support'){
    // No radial kick or scripted falling transform for secondary pieces.
    // A support moves away in the solver, then the now-unsupported source
    // island becomes dynamic and its own gravity/contact solve determines motion.
    direction.set(0,0,0);spin.set(0,0,0);
    if(p.compound&&p.cityPart&&failedSupports?.length){
      // Physical tilt from imbalance of actual surviving/failed bearing
      // cells; no downward tween or radial launch of the falling section.
      const lost=failedSupports.map(i=>p.cityPart!.supports[i]).filter(Boolean);
      if(lost.length){const centroid=lost.reduce((v,c)=>v.add(c.home),new T.Vector3()).multiplyScalar(1/lost.length).sub(p.home);centroid.y=0;if(centroid.lengthSq()>.02)spin.set(-centroid.z,0,centroid.x).normalize().multiplyScalar(Math.min(.45,centroid.length()*.08))}
    }
  }else if(fieldLaunch){direction.copy(fieldLaunch);kick=direction.length();spin.copy(at).clamp(p.box.min,p.box.max).sub(p.home).cross(direction).multiplyScalar(.3).clampLength(0,4);
  }else{
    if(spec.feel&&hitDirection?.lengthSq())direction.copy(hitDirection);else direction.subVectors(p.home,at);
    if(direction.lengthSq()<.0001)direction.set(.21,.45,.6);direction.normalize();
    kick=Math.min(spec.feel?15:11,Math.max(1.25,force*(spec.feel?.32:.26)))*Math.max(.28,1-d/(radius+1));
    if(isLocalContact(p)&&p.proxyDensity)kick*=T.MathUtils.clamp(Math.sqrt(6/Math.max(6,sourceMetadata(p).proxyMass)),.40,1);
    direction.multiplyScalar(kick);direction.y+=spec.feel&&hitDirection?Math.min(.45,kick*.08):Math.min(1.45,kick*.26);
    if(spec.feel){spin.copy(at).clamp(p.box.min,p.box.max).sub(p.home).cross(direction).multiplyScalar(.4).clampLength(0,4);}
    else{const k=parts.indexOf(p);spin.set(Math.sin(k*41.3+1),Math.cos(k*19.1+3),Math.sin(k*7.3+5)).multiplyScalar(Math.min(3,kick*.43));}
  }
  if(p.assemblyPart||p.cityPart){p.separating=true;p.body!.assemblyStage?.(1)}
  p.body!.wake(direction,spin);
  if(p.cityPart?.harbour&&p.node.userData.harbourCut&&dyn?.addSourceSurface){
   shards.release(root,p.node,p.id,direction,p.home,(x,s)=>dyn!.box(x,s,true,{
    density:p.material==='glass'?.45:.92,friction:.76,restitution:.14,linearDamping:.22,angularDamping:.59,ccd:true,
    speedCap:{horizontal:16,vertical:28,angular:9}
   }));
  }
  if(isLandmark(p)){landmarkReleaseIds.add(p.id);if(cause==='lost-support')landmarkSupportReleases++;else if(cause!=='impact')landmarkDirectReleases++;pushLandmarkEvent({time:simTime,kind:'release',id:p.id,cause,material:p.material,mass:sourceMetadata(p).proxyMass,speed:direction.length()})}
  const contact=at.clone().clamp(p.box.min,p.box.max);
  const normal=contact.clone().sub(p.home);
  if(normal.lengthSq()<1e-6)normal.copy(direction.lengthSq()?direction:new T.Vector3(0,1,0));
  normal.normalize();
  emit({position:contact,normal,material:p.material,energy:cause==='lost-support'?.12:Math.min(1,kick/8),kind:'release',size:Math.min(p.compound?16:10,p.box.getSize(new T.Vector3()).length()),fractured:!!p.fracture||!!p.cityPart?.shellCell,source:sourceMetadata(p,direction.length())});

 }
 function blast(pos:T.Vector3,radius:number,impulse:number,hitDirection?:T.Vector3){
  if(!Number.isFinite(pos.x+pos.y+pos.z+radius+impulse)||radius<=0||impulse<=0)return 0;
  const before=destroyed,beforeSerial=releaseSerial,r=Math.min(radius,80),power=Math.min(impulse,150);
  // Ground fracture is committed AFTER the existing physical blast. Keep
  // an event-local witness of the actual supported rubble contact before
  // that blast changes its age/velocity. Never reuse a prior point or time.
  groundTransferWitness=undefined;
  if(spec.mutableSurface&&power>=35){
     const y=spec.mutableSurface.sampleHeight(pos.x,pos.z).current;
     if(y!==null&&pos.y-y>.24&&pos.y-y<=1.75){const body=restingRubbleAt(pos,y);if(body)groundTransferWitness={point:pos.clone(),ground:y,body,time:simTime}}
  }
  const vector=hitDirection&&Number.isFinite(hitDirection.lengthSq())&&hitDirection.lengthSq()>.001?hitDirection:undefined;
  // Aimed cast against an authored assembly selects the one genuinely
  // closest island. Nearby roof slats aren't magically deleted by a post hit;
  // they can only fall once their supports have moved. AoE attacks remain AoE.
  const localAssemblyHit=new Map<FractureGroup,Part>();
  if(spec.feel&&vector)for(const f of assemblies){
    let nearest:Part|undefined,best=r;
    for(const p of f.chips)if(!p.loose){const d=p.box.distanceToPoint(pos);if(d<best){best=d;nearest=p}}
    if(nearest)localAssemblyHit.set(f,nearest);
  }
  const cityChosen=wakeCity(pos,r,!!vector,!vector&&power>=45&&r>=6&&patrolContact?22:12);
  const hits:{part:Part,d:number}[]=[];
  for(const p of parts){if(p.loose||p.cityPart&&!cityChosen.has(p.cityPart))continue;if(spec.feel&&vector&&p.fracture?.assembly&&localAssemblyHit.get(p.fracture)!==p)continue;
    const d=p.cityPart?cityDistance(p.cityPart,pos):p.box.distanceToPoint(pos);if(d>=r)continue;const u=1-d/r;
    p.damage+=(.75+power*.09)*u*u*(p.fracture&&power>=10?1.5:1);const threshold=candidateLocal(p)&&vector&&power<=10&&p.sourceMaterial?.dominant!=='glass'?2.8:(p.structural?1.05:.85);if(p.damage>=threshold)hits.push({part:p,d});
  }
  hits.sort((a,b)=>a.d-b.d);
  for(const {part} of hits){if(destroyed-before>=burstLimit||live>=liveLimit)break;release(part,pos,power,r,'direct',vector)}
  if(spec.feel){
    const candidates=parts.filter(p=>p.loose&&(p.releaseOrder??0)<=beforeSerial).map(p=>({p,d:Math.max(0,p.pos.distanceTo(pos)-p.box.getSize(new T.Vector3()).length()*.5)})).filter(x=>x.d<r).sort((a,b)=>a.d-b.d);
    for(const {p,d} of candidates.slice(0,16)){
      if(!p.live&&live>=liveLimit)continue;
      const v=vector?.clone()??p.pos.clone().sub(pos);if(v.lengthSq()<.001)v.set(.3,.4,.6);
      v.normalize().multiplyScalar(Math.min(13,power*.25)*(1-d/r));v.y+=.25;
      const angular=pos.clone().sub(p.pos).cross(v).multiplyScalar(.12).clampLength(0,3);
      if(!pushExisting(p,v,angular))continue;p.age=0;p.quiet=0;reimpulsed++;
    }
  }
  if(destroyed!==before)updateBoxes();
  return destroyed-before;
 }
 function applyField(center:T.Vector3,aim:T.Vector3,mode:'pull'|'repel',radius:number,strength:number,dt:number){
   if(!spec.sandbox||!Number.isFinite(center.x+center.y+center.z+radius+strength+dt)||radius<=0||strength<=0||dt<=0)return {affected:0,released:0};
   const r=Math.min(18,radius),a=Math.min(32,strength),time=Math.min(.125,dt);fieldApplications++;
   wakeCity(center,Math.min(r,4),false,3);
   const nearestByAssembly=new Map<FractureGroup,Part>();
   const candidates=parts.map(p=>{const d=p.loose?Math.max(0,p.pos.distanceTo(center)-p.debrisHalf.length()):p.box.distanceToPoint(center);return {p,d}}).filter(x=>x.d<r).sort((a,b)=>a.d-b.d);
   for(const {p} of candidates)if(!p.loose&&p.fracture?.assembly&&!nearestByAssembly.has(p.fracture))nearestByAssembly.set(p.fracture,p);
   let affected=0,released=0,touched=0;
   for(const {p,d} of candidates){
     if(touched>=22)break;
     if(!p.loose&&p.fracture?.assembly&&nearestByAssembly.get(p.fracture)!==p)continue;
     const falloff=Math.max(0,1-d/r)**1.45;if(falloff<.015)continue;
     const delta=mode==='pull'?center.clone().sub(p.pos):p.pos.clone().sub(center),distance=delta.length();
     if(distance<.03){if(mode==='pull')delta.set(0,0,0);else if(Number.isFinite(aim.lengthSq())&&aim.lengthSq()>.001)delta.copy(aim);else delta.set(0,1,0)}
     if(delta.lengthSq()>.001)delta.normalize();
     const gain=mode==='pull'?Math.min(1,distance/1.8):1;
     const dv=delta.multiplyScalar(a*time*falloff*gain);
     if(mode==='pull'&&p.loose&&distance<2.5)dv.addScaledVector(p.body!.velocity(),-Math.min(.6,time*3.2*(1-distance/2.5)));
     if(!p.loose){
       touched++;
       // The field strains anchored geometry in real time; compact fixtures
       // yield sooner than structural supports. Only one nearest intact
       // member per connected assembly receives direct field strain per tick.
       const span=p.debrisHalf.length()*2,threshold=p.structural?(p.assemblyPart&&/post|jamb/i.test(p.assemblyPart.role)?17:28+Math.min(14,span)):3.1+Math.min(7,span*.70);
       p.fieldStress+=a*time*falloff;
       if(p.fieldStress<threshold||released>=3||live>=liveLimit)continue;
       release(p,center,a,r,'field',undefined,undefined,dv);if(!p.loose)continue;released++;
     }else{
       touched++;if(!p.live&&live>=liveLimit)continue;
       // Actual velocity impulses at the existing body, no attraction tween.
       // Stable center damping allows a pull to gather rather than overshoot.
       const spin=center.clone().sub(p.pos).cross(dv).multiplyScalar(.08).clampLength(0,1.3);
       if(!pushExisting(p,dv,spin))continue;p.age=Math.max(.10,p.age);p.quiet=0;
     }
     affected++;p.fieldHits++;p.fieldImpulse+=dv.length();p.fieldLastAt=simTime;p.fieldLastMode=mode;fieldUnique.add(p.id);
   }
   fieldAffected+=affected;if(released)updateBoxes();return {affected,released};
 }
 // A grab session owns a bounded set of existing solver bodies. Keeping a
 // separate release set prevents a throw from launching unrelated passersby.
 const captured=new Map<Part,number>(),outgoing=new Set<Part>();
 // Keep the original part order during stasis, skip the city scan otherwise.
 const frozenParts=new Set<Part>();
 const fieldModes=new Map<Part,'bind'|'stasis'|'outgoing'>();
 let captureTime=0,opposed=0,heaviestLoad=0;
 const gripContacts:{id:string;at:number;position:number[];before:number[];after:number[];opposed:boolean}[]=[];
 function fieldBodies(){
   // Only currently controlled real bodies; outgoing IDs have had a real
   // release impulse and are exposed for a short, object-following tear.
   if(!captured.size&&!frozenParts.size&&!outgoing.size)return [];
   const current=fieldModes;current.clear();
   for(const p of captured.keys())if(p.loose&&p.live&&(p.fieldLastAt??-1)>simTime-.23)current.set(p,'bind');
   if(frozenParts.size)for(const p of parts)if(p.loose&&p.live&&p.stasisUntil!==undefined)current.set(p,'stasis');
   for(const p of outgoing)if(!current.has(p)&&p.loose&&p.live&&['throw','repel'].includes(p.worldFieldLastMode??'')&&(p.fieldLastAt??-1)>simTime-.32)current.set(p,'outgoing');
   return [...current].map(([p,mode])=>({id:p.id,position:p.pos,rotation:p.q,half:p.debrisHalf,mode,velocity:p.body?.velocity()}));
 }
 function releaseWorldField(mode:'bind'|'stasis'){
   if(mode==='bind'){outgoing.clear();for(const p of captured.keys())outgoing.add(p);captured.clear();captureTime=0;}
   if(mode==='stasis')for(const p of parts)if(p.stasisUntil!==undefined){frozenParts.delete(p);p.stasisUntil=undefined;p.body?.resume?.();p.quiet=0}
 }
 function applyWorldField(center:T.Vector3,aim:T.Vector3,mode:WorldFieldMode,radius:number,strength:number,dt:number,goal?:T.Vector3){
   if(!spec.worldMode||!Number.isFinite(center.x+center.y+center.z+aim.x+aim.y+aim.z+radius+strength+dt)||radius<=0||strength<=0||dt<=0)return {affected:0,released:0};
   const r=Math.min(18,radius),a=Math.min(42,strength),time=Math.min(.125,dt);worldFieldCalls++;
   const dir=aim.clone();if(mode==='wave')dir.y=0;if(dir.lengthSq()<.001)dir.set(0,0,-1);dir.normalize();
   if(mode==='wave'||mode==='bind')wakeCity(center,Math.min(r,4),false,4);
   const nearby=parts.map(p=>({p,d:p.loose?Math.max(0,p.pos.distanceTo(center)-p.debrisHalf.length()):p.box.distanceToPoint(center)}))
     .filter(({p,d})=>d<r||(mode==='bind'&&captured.has(p))||(mode==='throw'&&outgoing.has(p))).sort((a,b)=>a.d-b.d);
   const throwing=mode==='repel'||mode==='throw';
   if(mode==='bind'){
     if(!captured.size){outgoing.clear();gripContacts.length=0}
     captureTime+=time;
     nearby.sort((a,b)=>Number(captured.has(b.p))-Number(captured.has(a.p))||Number(b.p.loose)-Number(a.p.loose)||a.d-b.d);
   }else if(throwing&&outgoing.size===0)for(const p of captured.keys())outgoing.add(p);
   let load=0;
   const nearest=new Map<FractureGroup,Part>();
   for(const {p} of nearby)if(!p.loose&&p.fracture?.assembly&&!nearest.has(p.fracture))nearest.set(p.fracture,p);
   let affected=0,released=0,touched=0;
   for(const {p,d} of nearby){
     if(touched>=32)break;
     if(throwing&&(!p.loose||!outgoing.has(p)))continue;
     if(p.stasisUntil!==undefined&&mode!=='stasis')continue;
     if(mode==='bind'&&!captured.has(p)&&captured.size>=32)continue;
     const falloff=(mode==='bind'||throwing)?Math.max(.22,1-(d/r)**3):Math.max(0,1-d/r)**1.4;
     if(falloff<.02)continue;
     if(mode==='stasis'){
       if(!p.loose||!p.live||!p.body?.pause)continue;
       touched++;if(p.stasisUntil===undefined){p.body.pause();stasisApplications++}
       frozenParts.add(p);p.stasisUntil=simTime+.20;p.quiet=0;
     }else{
       if(mode==='wave'){
         const test=p.loose?p.pos:p.home;const delta=test.clone().sub(center);
         if(delta.dot(dir)<-r*.65||(!p.loose&&p.box.min.y>center.y+r*.55))continue;
       }
       if(!p.loose&&p.fracture?.assembly&&nearest.get(p.fracture)!==p)continue;
       touched++;
       const delta=(mode==='bind'?center.clone().sub(p.pos):p.pos.clone().sub(center)),dist=delta.length();
       if(delta.lengthSq()<.001)delta.copy(mode==='bind'?new T.Vector3():dir);else delta.normalize();
       let dv: T.Vector3,before:T.Vector3|undefined;
       if(mode==='bind'){
         // Volume proxy changes grip response and energy drain. Gravity is
         // compensated separately from steering, so heavy pieces stay lifted.
         const h=p.debrisHalf,mass=Math.min(3,Math.cbrt(8*h.x*h.y*h.z));
         const inertia=1+.38*mass;
         const ordinal=captured.get(p)??captured.size;
         const gather=T.MathUtils.smoothstep(captureTime,.18,1.06);
         const phase=ordinal*2.39996+captureTime*.48;
         const ring=Math.min(2.35,.29*Math.sqrt(ordinal)+.13*mass)*(1.25-.52*gather);
         const destination=center.clone().add(new T.Vector3(Math.cos(phase)*ring,
           (.58-.29*gather)*Math.sin(ordinal*1.8+captureTime)+.32,Math.sin(phase)*ring));
         const held=captured.has(p);
         const drive=destination.sub(p.pos).multiplyScalar((held?32:12)/inertia).clampLength(0,a*(held?3:falloff)/inertia);
         dv=drive.multiplyScalar(time);
         if(p.loose){
           const v=p.body!.velocity();
           if(!captured.has(p))before=v.clone();
           dv.addScaledVector(v,-Math.min(.8,time*(held?7.6:dist<3?5:2.7)/inertia));
           dv.y+=9.81*time;
         }else dv.y+=a*time*.3*falloff;
         load+=mass;
       }else if(mode==='throw'){
         // One velocity change per body. Converge on a common point and
         // cancel residual orbit so heavy pieces don't peel away sideways.
         const speed=32-Math.min(6,p.debrisHalf.length()*1.35);
         dv=launchVelocity(p.pos,dir,goal??center.clone().addScaledVector(dir,23),speed);
         dv.sub(p.body!.velocity()).clampLength(0,48);
       }else if(mode==='wave'){
         dv=dir.clone().multiplyScalar(a*time*falloff);dv.y+=time*a*.16*falloff;
       }else {dv=delta.multiplyScalar(a*time*falloff);dv.y+=time*a*.12*falloff}
       if(!p.loose){
         const span=p.debrisHalf.length()*2,threshold=p.structural?(p.assemblyPart&&/post|jamb/i.test(p.assemblyPart.role)?14:25+Math.min(14,span)):2.9+Math.min(7,span*.65);
         p.fieldStress+=a*time*falloff;
         if(p.fieldStress<threshold||released>=4||live>=liveLimit)continue;
         release(p,center,a,r,'field',undefined,undefined,dv);if(!p.loose)continue;released++;
       }else{
         if(!p.live&&live>=liveLimit)continue;
         const spin=center.clone().sub(p.pos).cross(dv).multiplyScalar(.065).clampLength(0,1.2);
         if(mode==='bind')spin.y+=time*.32;
         if(!pushExisting(p,dv,spin,mode==='throw'?40:22))continue;p.age=Math.max(.1,p.age);p.quiet=0;
       }
       p.fieldHits++;p.fieldImpulse+=dv.length();p.fieldLastAt=simTime;
       if(mode==='bind'&&!captured.has(p)){
         if(before){
           const after=p.body!.velocity();
           // Count an interception only on a measured change against motion.
           const braking=before.length()>1.2&&before.dot(delta)<0&&before.dot(after)<before.lengthSq()*.96;
           if(braking)opposed++;
           gripContacts.push({id:p.id,at:simTime,position:p.pos.toArray(),before:before.toArray(),after:after.toArray(),opposed:braking});
         }
         captured.set(p,captured.size);
       }
       p.fieldLastMode=mode==='bind'?'pull':throwing?'repel':p.fieldLastMode;
     }
     affected++;p.worldFieldHits=(p.worldFieldHits??0)+1;p.worldFieldLastMode=mode;worldFieldBodyIds.add(p.id);
   }
   worldFieldAffected+=affected;worldFieldReleased+=released;
   if(released)updateBoxes();heaviestLoad=Math.max(load,heaviestLoad);return {affected,released,load};
 }
 let groundTransferWitness:{point:T.Vector3;ground:number;body:string;time:number}|undefined;
 function restingRubbleAt(point:T.Vector3,actual:number){
   const local=new T.Vector3(),inverse=new T.Quaternion(),at=new T.Vector3(),basis=new T.Matrix4();
   for(const p of parts){
     if(!p.loose||p.age<.12||(p.body?.velocity().length()??0)>3.8)continue;
     if(p.pos.distanceToSquared(point)>(p.debrisHalf.length()+.4)**2)continue;
     inverse.copy(p.q).invert();local.copy(point).sub(p.pos).applyQuaternion(inverse);
     const hulls=p.compound??[{offset:new T.Vector3(),half:p.debrisHalf}];
     basis.makeRotationFromQuaternion(p.q);const e=basis.elements;
     for(const h of hulls){
       const dx=Math.abs(local.x-h.offset.x)-h.half.x,dy=Math.abs(local.y-h.offset.y)-h.half.y,dz=Math.abs(local.z-h.offset.z)-h.half.z;
       if(Math.max(dx,dy,dz)>.16)continue;
       at.copy(h.offset).applyQuaternion(p.q).add(p.pos);
       const underside=at.y-(Math.abs(e[1])*h.half.x+Math.abs(e[5])*h.half.y+Math.abs(e[9])*h.half.z);
       if(underside>actual+.34||underside<actual-.85)continue;
       return p.id;
     }
   }
   return undefined;
 }
 let hostileRoadReserveRefusals=0,restingRubbleTransfers=0,playerRoadChanges=0,hostileRoadChanges=0,roadHitRefusals=0;
 let lastRoadImpact:{source:'player'|'hostile';point:number[];surface:number[];body?:string;changed:number;revision:number}|undefined;
 function deformGround(point:T.Vector3,radius:number,depth:number,source:'player'|'hostile'='player'){
   if(!spec.worldMode||!spec.mutableSurface||!Number.isFinite(point.x+point.y+point.z+radius+depth)||radius<=0||depth<=0)return {changed:0,depth:0};
   const floor=spec.mutableSurface,regions=floor.regions??[floor];
   const region=regions.find(r=>r.containsXZ?.(point.x,point.z)??(point.x>=r.bounds.min.x&&point.x<=r.bounds.max.x&&point.z>=r.bounds.min.z&&point.z<=r.bounds.max.z));
   if(!region){roadHitRefusals++;return {changed:0,depth:0}}
   const actual=region.sampleHeight(point.x,point.z).current;
   if(actual===null){roadHitRefusals++;return {changed:0,depth:0}}
   let target=point,transfer:string|undefined;
   // If a full charged blast strikes real nearby settled rubble on top of
   // the street, some force reaches the underlying source asphalt. Only
   // accept a contact inside the SAME live/settled oriented hull queried
   // for that actual source body, with its lowest point at the local ground.
   // No roof, standing wall, airborne prop, vehicle or fictitious ground
   // projection. The x/z remains the original confirmed impact.
   const above=point.y-actual;
   if(Math.abs(above)>.24){
     if(above<.24||above>1.75||depth<.45){roadHitRefusals++;return {changed:0,depth:0}}
     const witness=groundTransferWitness;
     // Candidate must be matched to the exact impact point and current
     // surface, not a cached hit from a previous weapon, street or frame.
     transfer=witness&&simTime-witness.time<=.04&&witness.point.distanceToSquared(point)<.0001&&Math.abs(actual-witness.ground)<.015?witness.body:restingRubbleAt(point,actual);
     groundTransferWitness=undefined;
     if(transfer)target=new T.Vector3(point.x,actual,point.z);
     if(!transfer){roadHitRefusals++;return {changed:0,depth:0}}
     // Authored ground displacement, not an extra unconnected VFX event.
     // Modest loss through resting rubble preserves the player full-strength
     // crater threshold while direct hits still use the exact original power.
     depth*=.88;
   }
   if(source==='hostile'){
     // Two of this district's four persistent terrain-stroke slots are
     // available to hostile impacts. An enemy may deepen an actual existing
     // stroke, but cannot exhaust the reserved fresh player strikes. A
     // read-only planRepair query identifies a genuine nearby stroke (same
     // .35m threshold used in the surface adapter) without changing it.
     const count=region.stats().fracture?.strokes??0;
     if(count>=2&&!region.planRepair?.(target,.349)){hostileRoadReserveRefusals++;return {changed:0,depth:region.stats().depth}}
     depth=Math.min(depth,1.05);
   }
   const result=region.deform(target,radius,depth);
   if(result.changed){
     if(source==='hostile')hostileRoadChanges++;else playerRoadChanges++;
     if(transfer)restingRubbleTransfers++;
     lastRoadImpact={source,point:point.toArray(),surface:target.toArray(),body:transfer,changed:result.changed,revision:region.revision()};
     dyn?.syncTerrain?.();
   }
   return result;
 }
 function failedAssemblySupports(p:Part):number[]{
   if(!p.assemblyPart||!p.fracture?.assembly)return [];
   return p.assemblyPart.supports.filter(i=>{
     const support=p.fracture!.chips[i];if(!support?.loose)return false;
     // Compare the original bearing contact with the actual body's current
     // transform: even rotation about a stationary centre can remove support.
     const bearing=p.home.clone().clamp(support.box.min,support.box.max),now=bearing.clone().sub(support.home).applyQuaternion(support.q).add(support.pos);
     return bearing.distanceTo(now)>.14;
   });
 }
 function cascade(){
   let changed=false;
   for(const f of assemblies){if(!f.engaged)continue;
     for(const p of f.chips){
       if(p.loose||!p.assemblyPart||!p.assemblyPart.minimumSupports||live>=liveLimit)continue;
       const failed=failedAssemblySupports(p);if(p.assemblyPart.supports.length-failed.length>=p.assemblyPart.minimumSupports)continue;
       const gone=f.chips[failed[0]];release(p,gone?.home??p.home,0,1,'lost-support',undefined,failed);changed=true;
     }
   }
   if(changed)updateBoxes();
 }
 // Conservative test in world space before the exact oriented query. The
 // immutable compound offsets give an upper bound even while pieces spin.
 const looseAxis=new T.Vector3(),toLoose=new T.Vector3(),noOffset=new T.Vector3();
 const looseRadii=new WeakMap<Part,number>();
 function radiusSq(p:Part){
   if(!p.compound)return p.debrisHalf.lengthSq();
   let value=looseRadii.get(p);if(value!==undefined)return value;
   value=0;
   for(const h of p.compound)value=Math.max(value,(h.offset.length()+h.half.length())**2);
   looseRadii.set(p,value);return value;
 }
 const localRay=new T.Ray(),inv=new T.Quaternion(),localBox=new T.Box3(),half=new T.Vector3(),point=new T.Vector3();
 function raycastLoose(origin:T.Vector3,dir:T.Vector3,length:number){
   looseAxis.copy(dir).normalize();
   if(!spec.feel||!Number.isFinite(length)||length<=0||dir.lengthSq()<1e-8)return undefined;
   let best=length+1;
   for(const p of parts){if(!p.loose)continue;
     toLoose.subVectors(p.pos,origin);
     const t=Math.max(0,Math.min(length,best,toLoose.dot(looseAxis)));
     if(toLoose.addScaledVector(looseAxis,-t).lengthSq()>radiusSq(p)+.00001)continue;
     inv.copy(p.q).invert();localRay.direction.copy(looseAxis).applyQuaternion(inv);
     // Match the actual individual compound envelopes, not their enclosing
     // box. Aiming through open source courtyards must not hit invisible void.
     const shapes=p.compound;
     for(let j=0;j<(shapes?.length??1);j++){
       const h=shapes?.[j];
       localRay.origin.copy(origin).sub(p.pos).applyQuaternion(inv).sub(h?.offset??noOffset);
       half.copy(h?.half??p.debrisHalf);localBox.min.copy(half).negate();localBox.max.copy(half);
       const hit=localBox.containsPoint(localRay.origin)?localRay.origin:localRay.intersectBox(localBox,point);
       if(hit){const d=hit.distanceTo(localRay.origin);if(d<=length)best=Math.min(best,d)}
     }
   }
   return best<=length?best:undefined;
 }
 function restoreNode(p:Part){
  if(!p.loose)return;
  p.parent.add(p.node);const order=p.parent.children;const i=order.indexOf(p.node);if(i!==p.index){order.splice(i,1);order.splice(Math.min(p.index,order.length),0,p.node)}
  p.node.matrix.copy(p.initialMatrix);p.node.matrixAutoUpdate=p.initialAuto;p.node.matrixWorldNeedsUpdate=true;
  // TRS properties were never rewritten. Original local matrix is unchanged even for custom matrix mode.
 }
 function restorePart(p:Part){
   if(p.cityPart)settled?.release(p.node);
   if(p.cityPart?.harbour)shards.clear(p.id);
   ticking.delete(p);p.body!.restore();p.body!.assemblyStage?.(0);p.separating=false;p.loose=false;p.live=false;p.age=0;p.quiet=0;p.damage=0;
   p.cause=undefined;p.releasedAt=undefined;p.releaseOrder=undefined;p.failedSupports=undefined;
   p.fieldStress=0;p.fieldHits=0;p.fieldImpulse=0;p.fieldLastAt=undefined;p.fieldLastMode=undefined;p.worldFieldHits=0;p.worldFieldLastMode=undefined;frozenParts.delete(p);p.stasisUntil=undefined;
   p.pos.copy(p.home);p.q.identity();p.wrapper.position.copy(p.home);p.wrapper.quaternion.identity();
 }
 function restoreNearby(center:T.Vector3,radius:number,playerFeet:T.Vector3){
   const fail=(code:RestoreStatus['code'],message:string,target?:string,blockers?:string[])=>{
     lastRestore={code,message,target,blockers,restored:0,groups:0};return 0;
   };
   if(!spec.sandbox||!Number.isFinite(center.x+center.y+center.z+radius+playerFeet.x+playerFeet.y+playerFeet.z)||radius<=0)
     return fail('unavailable','Reconstruction is unavailable here.');
   const r=Math.min(14,radius);
   const floor=spec.worldMode?spec.mutableSurface:undefined;
   const repair=floor?.planRepair?.(center,r);
   if(floor&&(!floor.planRepair||repair)&&floor.hasDeformation()&&center.x>=floor.bounds.min.x&&center.x<=floor.bounds.max.x&&center.z>=floor.bounds.min.z&&center.z<=floor.bounds.max.z&&Math.abs(center.y)<1.8){
     const b=repair?.bounds??floor.bounds.clone();if(!repair){b.min.y=-1.55;b.max.y=.4}
     const inside=b.clone().expandByScalar(.5);
     if(inside.containsPoint(playerFeet))return fail('player-overlap','Repair blocked: leave the deformed street before restoring its surface.','authored street');
     const blocking=parts.find(p=>p.loose&&new T.Box3().setFromCenterAndSize(p.pos,p.debrisHalf.clone().multiplyScalar(2)).intersectsBox(b));
     if(blocking)return fail('debris-overlap','Repair blocked by rubble in the deformed street. Clear the rubble or use full reset.','authored street',[blocking.node.name]);
     const n=repair?repair.apply():floor.reset();dyn?.syncTerrain?.();if(n){lastRestore={code:'restored',message:'Authored street restored, including original collision.',target:'authored street',restored:1,groups:1};return 1}
   }
   const capsule=new T.Box3(playerFeet.clone().add(new T.Vector3(-.48,-.05,-.48)),playerFeet.clone().add(new T.Vector3(.48,2.0,.48)));
   type RepairGroup={name:string;members:Part[];loose:Part[];home:T.Box3;homeDistance:number;debrisDistance:number;connected:boolean};
   const byKey=new Map<Part|FractureGroup,RepairGroup>(),byPart=new Map<Part,RepairGroup>();
   const queryLocal=new T.Vector3(),qInv=new T.Quaternion();
   const looseDistance=(p:Part)=>{
     queryLocal.copy(center).sub(p.pos).applyQuaternion(qInv.copy(p.q).invert());
     if(p.compound)return Math.min(...p.compound.map(h=>Math.hypot(Math.max(0,Math.abs(queryLocal.x-h.offset.x)-h.half.x),Math.max(0,Math.abs(queryLocal.y-h.offset.y)-h.half.y),Math.max(0,Math.abs(queryLocal.z-h.offset.z)-h.half.z))));
     return Math.hypot(Math.max(0,Math.abs(queryLocal.x)-p.debrisHalf.x),Math.max(0,Math.abs(queryLocal.y)-p.debrisHalf.y),Math.max(0,Math.abs(queryLocal.z)-p.debrisHalf.z));
   };
   for(const p of parts)if(p.loose){
     const key=p.fracture??p;if(byKey.has(key))continue;
     const members=p.fracture?.chips??[p],loose=members.filter(m=>m.loose);
     const group:RepairGroup={name:p.fracture?.assembly?.id??p.fracture?.source.name??p.node.name,members,loose,home:new T.Box3(),homeDistance:Infinity,debrisDistance:Infinity,connected:!!p.fracture?.assembly};
     for(const m of members){group.home.union(m.cityPart?.harbour?m.cityPart.box:m.box);group.homeDistance=Math.min(group.homeDistance,m.cityPart?cityDistance(m.cityPart,center):m.box.distanceToPoint(center));byPart.set(m,group)}
     for(const m of loose)group.debrisDistance=Math.min(group.debrisDistance,looseDistance(m));
     byKey.set(key,group);
   }
   const candidates=[...byKey.values()].filter(g=>Math.min(g.homeDistance,g.debrisDistance)<r);
   // Aiming at an authored damaged facade/shelter frontage reconstructs that
   // source assembly, rather than a small incidental rubble body in front.
   const priority=(g:RepairGroup)=>g.connected&&g.homeDistance<2.8?0:g.debrisDistance<.35?1:2;
   candidates.sort((a,b)=>priority(a)-priority(b)||Math.min(a.homeDistance,a.debrisDistance)-Math.min(b.homeDistance,b.debrisDistance));
   const target=candidates[0];if(!target)return fail('no-target','Aim near a damaged source or its debris.');
   const localHome=target.home.clone().expandByScalar(2),repairActor=target.members[0]?.cityPart?.actor,isCoherent=(g:RepairGroup)=>g.homeDistance<=r||localHome.intersectsBox(g.home)||(majorRepair&&repairActor!==undefined&&g.members.every(p=>p.cityPart?.actor===repairActor));
   const currentOBB=new Map<Part,OBB[]>(),homeOBB=new Map<Part,OBB[]>();
   const shape=(p:Part,current:boolean)=>{
     const map=current?currentOBB:homeOBB;let obbs=map.get(p);if(obbs)return obbs;
     // A broken pane leaves a smaller core. Test the whole original
     // section when rebuilding, including every jagged corner of the opening.
     if(!current&&p.cityPart?.harbour){
       obbs=[new OBB().fromBox3(p.cityPart.box)];map.set(p,obbs);return obbs;
     }
     const rot=current?new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(p.q)):new T.Matrix3();
     const hulls=p.compound??[{offset:new T.Vector3(),half:p.debrisHalf}];
     obbs=hulls.map(h=>{
       const half=h.half.clone();half.set(half.x-Math.min(.004,half.x*.015),half.y-Math.min(.004,half.y*.015),half.z-Math.min(.004,half.z*.015));
       const at=h.offset.clone();if(current)at.applyQuaternion(p.q);at.add(current?p.pos:p.home);
       return new OBB(at,half,rot);
     });map.set(p,obbs);return obbs;
   };
   // Plan the entire local dependency transaction before changing *any*
   // source slot, rigid body, collider or damage counter. Include only
   // overlapping loose groups with coherent local authored destinations.
   const plan:RepairGroup[]=[target],included=new Set<RepairGroup>(plan),members=new Set<Part>(target.members);
   const looseParts=parts.filter(p=>p.loose);
   let numLoose=target.loose.length;const majorRepair=target.loose.some(p=>!!p.compound||!!p.cityPart?.harbour);
   for(let i=0;i<plan.length;i++){
     const group=plan[i];
     for(const m of group.loose){
       if(majorRepair&&m.cityPart?.supports.length){
         const supports=m.cityPart.supports;
         const standing=supports.filter(s=>!s.loose||members.has(cityBodies.get(s)!)).length;
         let needed=m.cityPart.harbour?(m.cityPart.minimumSupports??1)-standing:supports.length;
         for(const support of supports){
           if(needed<=0)break;
           const p=cityBodies.get(support);if(!p?.loose||members.has(p))continue;
           const g=byPart.get(p);if(!g||support.actor!==m.cityPart.actor&&!m.cityPart.harbour)return fail('debris-overlap','Repair blocked by a missing authored support.',target.name,[support.id]);
           if(included.has(g))continue;
           if(plan.length>=24||numLoose+g.loose.length>80||members.size+g.members.length>120)return fail('budget','Repair blocked until supporting rubble is cleared or reset.',target.name,[g.name]);
           included.add(g);plan.push(g);numLoose+=g.loose.length;g.members.forEach(p=>members.add(p));needed--;
         }
       }
       if(shape(m,false).some(h=>h.intersectsBox3(capsule)))return fail('player-overlap','Repair blocked: move clear of the returning structure.',target.name,[group.name]);
       for(const other of looseParts){
         if(members.has(other)||!shape(m,false).some(a=>shape(other,true).some(b=>a.intersectsOBB(b,1e-7))))continue;
         const blocking=byPart.get(other);
         if(!blocking||!(isCoherent(blocking)||(majorRepair&&m.box.clone().expandByScalar(2).intersectsBox(blocking.home))))
           return fail('debris-overlap','Repair blocked by distant rubble. Move it away with Grasp or press T for full reset.',target.name,[blocking?.name??other.node.name]);
         if(included.has(blocking))continue;
         // Even a large bay plus its incident neighboring props fits this
         // bounded repair. Never silently restore remote city regions.
         if(plan.length>=(majorRepair?24:8)||numLoose+blocking.loose.length>80||members.size+blocking.members.length>120)
           return fail('budget','Repair blocked by too much overlapping rubble. Clear it with Grasp or press T.',target.name,[blocking.name]);
         included.add(blocking);plan.push(blocking);numLoose+=blocking.loose.length;blocking.members.forEach(p=>members.add(p));
       }
     }
   }
   // All destination geometry is clear of the player and unrelated debris.
   // Return complete groups in original sibling order, then restore visibility
   // for their authentic source instances and refresh all static query shapes.
   const ordered=[...members].sort((a,b)=>a.index-b.index);
   let restored=0;
   for(const m of ordered){
     if(m.loose){restoreNode(m);restored++;if(m.live)live--;destroyed--}
     restorePart(m);
     if(!m.fracture){m.binding?.setReleased?.(false);m.node.visible=m.originalVisible;if(m.cityPart&&bankFor(m.id))addLandmarkAnchor(m.id)}
   }
   for(const group of plan){
     const f=group.members[0]?.fracture;if(!f)continue;
     f.binding?.setReleased?.(false);f.source.visible=f.originalVisible;f.engaged=false;f.chips.forEach(m=>m.node.visible=false);
   }
   if(restored){for(const m of ordered)if(m.cityPart&&!m.loose){captured.delete(m);outgoing.delete(m);dropDormant(m,false)}reconstructed+=restored;active=parts.filter(p=>p.live).length;updateBoxes();dyn!.clearContacts();scene.updateMatrixWorld(true)}
   lastRestore={code:'restored',message:restored+' source piece'+(restored===1?'':'s')+' restored.',target:target.name,restored,groups:plan.length};
   return restored;
 }
 function reset(){
  settled?.clear();
  clearLandmark();dyn?.resetSpeedDiagnostics?.();
  // Root's original hierarchy and sibling order are fully restored.
  parts.slice().sort((a,b)=>a.index-b.index).forEach(restoreNode);
  for(const p of parts){
    restorePart(p);
    if(!p.fracture){p.binding?.setReleased?.(false);p.node.visible=p.originalVisible}
  }
  for(const f of fractures){f.binding?.setReleased?.(false);f.source.visible=f.originalVisible;f.engaged=false;f.chips.forEach(p=>p.node.visible=false)}
  shards.clear();cityPending.clear();for(const p of cityBodies.values()){p.body?.remove?.();p.wrapper.removeFromParent();p.node.removeFromParent();disposeMacro(p.node)}
  for(let i=parts.length-1;i>=0;i--)if(parts[i].cityPart)parts.splice(i,1);cityBodies.clear();dormantCity.clear();anchoredPressure.clear();peakDormantCity=0;dormantCityEvictions=0;cachedCity.clear();ticking.clear();cityDirect=citySecondary=0;coherentWakeRefusals=coherentPeakActive=0;cityRevision++;
  captured.clear();outgoing.clear();frozenParts.clear();fieldModes.clear();gripContacts.length=0;opposed=heaviestLoad=captureTime=0;spec.mutableSurface?.reset();dyn?.syncTerrain?.();hostileRoadReserveRefusals=restingRubbleTransfers=playerRoadChanges=hostileRoadChanges=roadHitRefusals=0;lastRoadImpact=undefined;groundTransferWitness=undefined;worldFieldCalls=worldFieldAffected=worldFieldReleased=stasisApplications=0;worldFieldBodyIds.clear();
  active=0;live=0;destroyed=0;simTime=0;directReleases=0;secondaryReleases=0;reimpulsed=0;contactEvents=0;releaseSerial=0;fieldApplications=0;fieldAffected=0;fieldReleases=0;impactReleases=0;reconstructed=0;fieldUnique.clear();lastRestore={code:'idle',message:'',restored:0,groups:0};dyn!.clearContacts();updateBoxes();scene.updateMatrixWorld(true)
 }
 return {
  blast,update(dt){if(!Number.isFinite(dt)||dt<=0)return;spec.mutableSurface?.updateFracture?.(Math.min(dt,.067));simTime+=Math.min(dt,.067);for(const p of ticking)if(p.stasisUntil!==undefined&&simTime>=p.stasisUntil){frozenParts.delete(p);p.stasisUntil=undefined;p.body?.resume?.();p.quiet=0}settled?.flush();if(!live&&!shards.live.length){if(cityPending.size)cityCascade();retireParked();return}dyn!.tick(dt);if(shards.live.length)shards.update(Math.min(dt,.067));active=0;
    for(const p of ticking){if(!p.live)continue;if(p.stasisUntil!==undefined){active++;continue}p.age+=Math.min(dt,.067);const moving=p.body!.sync(p.pos,p.q);
      p.wrapper.position.copy(p.pos);p.wrapper.quaternion.copy(p.q);updateCompound(p);
      // Re-enable all physical self-contacts once the initial authored
      // intersection has actually cleared enough to avoid solver pinning.
      if(p.separating&&(p.pos.distanceTo(p.home)>.34||p.q.angleTo(Q)>.28)){p.body!.assemblyStage?.(2);p.separating=false}
      p.quiet=moving?0:p.quiet+Math.min(dt,.067);
      // Only freeze genuinely settled bodies, not the first asynchronously
      // read back GPU frame. Body remains in the solver as a real obstacle.
      if(p.age>1.3&&p.quiet>.9){p.body!.freeze();p.live=false;if(p.cityPart)settled?.collect(p.node,p.pos);ticking.delete(p);live--;if(isLandmark(p))landmarkSettled++}
      else active++;
    }
    if(spec.feel){
      let secondaryContactReleases=0;
      for(const hit of dyn!.contacts()){
        const a=hit.a?partByBody.get(hit.a):undefined,b=hit.b?partByBody.get(hit.b):undefined;
        const p=a?.loose?a:b?.loose?b:undefined;if(!p||simTime-(p.releasedAt??0)<.06||hit.strength<2.5)continue;
        contactEvents++;
        const normal=hit.normal.clone().normalize();if(hit.grounded)normal.set(0,1,0);else if(normal.dot(p.pos.clone().sub(hit.point))<0)normal.negate();
        emit({position:hit.point.clone(),normal,material:p.material,energy:Math.min(1,hit.strength/180),kind:'contact',size:Math.min(p.compound?16:8,p.box.getSize(new T.Vector3()).length()),groundedContact:hit.grounded,fractured:!!p.fracture||!!p.cityPart?.shellCell,source:sourceMetadata(p),contact:{force:hit.strength,speed:p.body?.velocity().length()??0,grounded:hit.grounded,phase:(p.age>1&&(p.body?.velocity().length()??0)<.65)?'settling':'impact',againstSourceId:hit.againstSourceId,groundSource:hit.groundSource}});
        if(isLandmark(p)){landmarkPeakForce=Math.max(landmarkPeakForce,hit.strength);if(hit.grounded){landmarkGroundContacts++;landmarkGroundBodies.add(p.id);if(hit.groundSource==='authored'){landmarkGroundContactsAuthored++;landmarkAuthoredGroundBodies.add(p.id)}}if(hit.againstSourceId){landmarkContacts++;landmarkContactPairs.add(p.id+'|'+hit.againstSourceId)}if(hit.grounded||hit.againstSourceId)pushLandmarkEvent({time:simTime,kind:'contact',id:p.id,cause:p.cause,material:p.material,mass:sourceMetadata(p).proxyMass,speed:p.body?.velocity().length()??0,force:hit.strength,grounded:hit.grounded,against:hit.againstSourceId,groundSource:hit.groundSource})}
        if(parked&&p.localContactRegion===parked.bank.key){if(hit.grounded&&hit.groundSource==='authored')parked.groundContacts++;if(hit.againstSourceId)parked.contacts++}
        if(spec.sandbox&&secondaryContactReleases<3&&live<liveLimit){
          let other=p===a?b:a;
          if(!other&&p.compound&&hit.againstSourceId&&hit.strength>360&&isLocalContact(p)){
            const anchor=bankFor(hit.againstSourceId)?.rows.get(hit.againstSourceId)?.source;
            if(anchor&&!anchor.loose&&anchor.actor===p.cityPart?.actor&&anchor!==p.cityPart)other=activateCity(anchor);
          }
          if(other&&!other.loose&&hit.strength>45&&(!p.separating||p.fracture!==other.fracture)){
            // Force reports originate from measured solver contacts, not
            // nearby effects. Convert force approximately to one-step impulse.
            const impulse=hit.strength/60,threshold=other.structural?6:2.2;
            other.damage+=Math.min(2,impulse/threshold)*.45;
            if(other.damage>=(other.structural?1.05:.85)){
              const motion=p.body!.velocity();if(motion.lengthSq()<.04)motion.copy(normal).negate();
              const dv=motion.normalize().multiplyScalar(Math.min(7,impulse*.45));
              release(other,hit.point,impulse,1,'impact',undefined,undefined,dv);secondaryContactReleases++;
            }
          }
        }
      }
      if(secondaryContactReleases)updateBoxes();cascade();cityCascade();retireParked();
    }
  },
  reset,getStats:()=>({shards:shards.stats(),settledDraws:settled?.stats(),pieces:parts.length,active,destroyed,backend:dyn!.name,...(spec.worldMode?{mutableGround:spec.mutableSurface?.stats(),terrainImpacts:{hostileRoadReserveRefusals,restingRubbleTransfers,playerRoadChanges,hostileRoadChanges,roadHitRefusals,lastRoadImpact},terrainSolver:dyn?.terrainStats?.(),capturedIds:[...captured.keys()].map(p=>p.id),gripContacts:gripContacts.slice(),opposed,heaviestLoad,cityBuildings:spec.city?{eligible:spec.city.parts.length,instantiated:cityBodies.size,dormantReplicas:dormantCity.size,peakDormantReplicas:peakDormantCity,dormantReplicaCap:dormantCityLimit,anchoredPressureEntries:anchoredPressure.size,dormantEvictions:dormantCityEvictions,solverBodies:physicalCityBodies,peakSolverBodies:peakPhysicalCity,settledCache:cachedCity.size,detachedRoomMaterialVariants:spec.city.detachedRoomVariantCount(),landmark:landmarkStats(),roomPowerLoss:spec.city.roomPowerStats(),direct:cityDirect,secondary:citySecondary,revision:cityRevision,coherentSections:spec.city.parts.filter(c=>c.compoundBoxes).length,coherentReleased:parts.filter(p=>p.loose&&p.compound).length,coherentActive:currentMajor(),coherentActiveCap:majorCap,coherentWakeRefusals,coherentPeakActive,coherentSourceCellsReleased:parts.filter(p=>p.loose&&p.compound).reduce((n,p)=>n+(p.cityPart?.sourceCellKeys?.length??1),0)}:undefined,worldFieldCalls,worldFieldAffected,worldFieldReleased,worldFieldUniqueBodies:worldFieldBodyIds.size,stasisApplications,stasisBodies:parts.filter(p=>p.stasisUntil!==undefined).length}:{}),props:parts.filter(p=>!p.structural).length,structuralPieces:parts.filter(p=>p.structural).length,fractureGroups:fractures.length,exactColliders:exactSources.length,exactCollidersIntact:parts.filter(p=>p.exactCollider&&!p.cityPart&&!p.loose).length,activeBudget:liveLimit,perBlastBudget:burstLimit,...(spec.feel?{connectedAssemblies:assemblies.length,connectedParts:assemblies.reduce((n,f)=>n+f.chips.length,0),supportLinks:assemblies.reduce((n,f)=>n+f.chips.reduce((k,p)=>k+(p.assemblyPart?.supports.length??0),0),0),directReleases,secondaryReleases,reimpulsed,contactEvents,simulationTime:simTime,...(spec.sandbox?{fieldApplications,fieldAffected,fieldReleases,fieldUniqueBodies:fieldUnique.size,impactReleases,reconstructed,debrisColliders:debrisSources().length,lastRestore:{...lastRestore,blockers:lastRestore.blockers?.slice()}}:{} )}:{} )}),
  colliders:()=>boxes,navigationColliders:()=>navigationBoxes,residueBodies:()=>[...ticking].filter(p=>p.loose&&p.live&&p.structural).slice(0,64).map(p=>({id:p.id,position:p.pos,rotation:p.q,half:p.debrisHalf})),raycastLoose,applyField,...(spec.worldMode?{applyWorldField,releaseWorldField,deformGround,fieldBodies}:{}),restoreNearby,getRestoreStatus:()=>({...lastRestore,blockers:lastRestore.blockers?.slice()}),
  getTargets:()=>parts.map(p=>({name:p.fracture?p.fracture.source.name+' / '+p.node.name:p.node.name,center:p.home.toArray(),position:p.pos.toArray(),bounds:[p.box.min.toArray(),p.box.max.toArray()],kind:p.structural?'structure':'prop',fractured:!!p.fracture,loose:p.loose,active:p.live,exactCollider:p.exactCollider&&!p.loose,sourceIntact:p.binding?.sourceIntact?.()??(p.fracture?!p.fracture.engaged:!p.loose),...(spec.feel?{connectedGroup:p.cityPart?'Town10 building '+p.cityPart.actor:p.fracture?.assembly?.id,cityId:p.cityPart?.id,role:p.cityPart?(p.compound?'coherent original architectural section':p.cityPart.shellCell?'source-clipped architectural cell':'original architectural module'):p.assemblyPart?.role,islandId:p.islandId,supports:p.assemblyPart?.supports,minimumSupports:p.cityPart?.minimumSupports??p.assemblyPart?.minimumSupports,sourceCells:p.cityPart?.sourceCellKeys?.length??1,compoundHulls:p.compound?.length??0,proxyMass:p.compound?sourceMetadata(p).proxyMass:undefined,cause:p.cause,releasedAt:p.releasedAt,releaseOrder:p.releaseOrder,failedSupports:p.failedSupports,velocity:p.body?.velocity().toArray(),...(spec.sandbox?{id:p.id,fieldHits:p.fieldHits,fieldStress:p.fieldStress,fieldImpulse:p.fieldImpulse,fieldLastMode:p.fieldLastMode,fieldLastAt:p.fieldLastAt,rotation:p.q.toArray(),half:p.debrisHalf.toArray(),...(spec.worldMode?{worldFieldHits:p.worldFieldHits??0,worldFieldLastMode:p.worldFieldLastMode,stasis:p.stasisUntil!==undefined}:{})}:{} )}:{} )})),
  // Opt-in mission objective: one existing original source ID, no cloning
  // the entire city target list every frame or mutating solver state.
  getMissionTarget(id:string){const p=parts.find(q=>q.id===id);return p?{id:p.id,point:p.home.toArray() as [number,number,number],loose:p.loose,sourceIntact:p.binding?.sourceIntact?.()??(p.fracture?!p.fracture.engaged:!p.loose)}:undefined},
  onImpact(listener){listeners.add(listener);return ()=>listeners.delete(listener)},
  dispose(){reset();spec.city?.disposeDetachedRoomMaterials();listeners.clear();if(spec.collisionSurface){delete spec.collisionSurface.userData.removableSourceCollision;delete spec.collisionSurface.userData.dynamicSourceDebris;}dyn!.dispose();root.removeFromParent();fractures.forEach(f=>f.chips.forEach(p=>p.node.traverse(n=>{if((n as T.Mesh).isMesh)(n as T.Mesh).geometry.dispose()})))}
 }
}





