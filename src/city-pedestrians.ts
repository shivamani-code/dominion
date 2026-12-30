import type {Alarm} from './battle-pressure.ts';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
import type {Quality} from './lighting';
import type {DynamicSourceDebris} from './source-collision';
import type {TrafficObstacle} from './traffic-sim';
import {createPedestrianAttention} from './pedestrian-attention.ts';
import {createPedestrianSimulation} from './pedestrian-sim.ts';
import {town10CityWalkNetwork} from './town10-living-routes.ts';
import {pedestrianPose,pedestrianObstacles} from './pedestrian-pose.ts';
import {sweptCityBounds,noCityDamage} from './city-damage.ts';
import type {CityDamageBounds,CityDamageEvent,CityDamageReachable,CityDamageTransition} from './city-damage.ts';
import type {PedCar,PedObstacle,WalkRouteInput} from './pedestrian-sim';
import paths from './assets/town10-pedestrian-routes.json' with {type:'json'};
const SOURCE='/assets/pedestrians/';
// SkeletonUtils clones a skin per primitive. Within ONE actor the five
// or six outfits/body parts can use the same GPU bone texture when every
// joint and inverse bind agree. Bind matrices stay local to each mesh.
function samePalette(a:T.Skeleton,b:T.Skeleton){
 if(a===b)return true;
 if(a.bones.length!==b.bones.length||a.boneInverses.length!==b.boneInverses.length)return false;
 for(let i=0;i<a.bones.length;i++){
  if(a.bones[i]!==b.bones[i]||!a.boneInverses[i].equals(b.boneInverses[i]))return false
 }
 return true
}
// Hidden walkers still run their simulation. Only visible skeletons need
// cascading scene matrices. A returning walker rebuilds the current pose.
class WalkerRoot extends T.Group{
 override updateMatrixWorld(force?:boolean){if(this.visible)super.updateMatrixWorld(force)}
}
const FOOT_OFFSET=.024; // measured original min sole height, not model resizing
const SOURCE_WALK_SPEED=.82; // measured in-place stance relative foot travel
const BODY_HALF=new T.Vector3(.235,.89,.235);
const modulo=(v:number,m:number)=>(v%m+m)%m;
type Actor={
 root:T.Group;art:T.Object3D;mixer:T.AnimationMixer;idle:T.AnimationAction;walk:T.AnimationAction;
 attention:ReturnType<typeof createPedestrianAttention>;meshes:T.SkinnedMesh[];yaw:number;mix:number;animClock:number;nextPose:number;
 nav:DynamicSourceDebris;lastVisible:boolean;lastShadow:boolean;phase:number;
};
function contactTexture(){
 const n=32,a=new Uint8Array(n*n*4);for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const xx=(x+.5-n/2)/(n/2),yy=(y+.5-n/2)/(n/2),i=(y*n+x)*4;
  a[i]=a[i+1]=a[i+2]=255;a[i+3]=Math.round(Math.max(0,1-xx*xx-yy*yy)**2.2*255)
 }
 const t=new T.DataTexture(a,n,n,T.RGBAFormat);t.needsUpdate=true;t.magFilter=t.minFilter=T.LinearFilter;return t;
}
/** Two genuinely authored, licensed CARLA human walker models. Shared vertex
 * and texture buffers, independent real original skeletons/clip phases. */
export async function createCityPedestrians(scene:T.Scene,quality:Quality,
 getDebris:()=>DynamicSourceDebris[],getCars:()=>readonly PedCar[],loader=new GLTFLoader(),extra:WalkRouteInput[]=[]){
 const templates=await Promise.all(['walker-male.glb','walker-female.glb'].map(f=>loader.loadAsync(SOURCE+f)));
 for(const [i,t] of templates.entries()){
  let skin=0;t.scene.traverse(o=>{if((o as T.SkinnedMesh).isSkinnedMesh)skin=(o as T.SkinnedMesh).skeleton.bones.length});
  if(skin!==66||!t.animations.some(c=>c.name==='Walk')||!t.animations.some(c=>c.name==='Idle'))throw new Error('Missing original CARLA walker skin/animation '+i);
 }
 const sim=createPedestrianSimulation([...town10CityWalkNetwork(paths as WalkRouteInput[]),...extra]);
 const group=new T.Group();group.name='Real imported CARLA ambient pedestrians';scene.add(group);
 const actors:Actor[]=[];
 const outfit=[0xffffff,0xbecbdc,0xd2bfa5,0xb6c8ae,0xc5a8ac,0xd3d2c8,0x9faec0,0xd2beb7,0xaeb7bb,0xc2c0a8,0xab9aaa,0x91a79d,0xd3ac90,0xb3b8d1,0xb4c2cb,0xd2c4a8];
 const colorMaterials=new Map<string,T.Material>();
 const sourceTriangles=[0,0],sourceDraws=[0,0];
 for(const [i,t] of templates.entries()){t.scene.traverse(o=>{const m=o as T.SkinnedMesh;if(m.isSkinnedMesh){sourceTriangles[i]+=(m.geometry.index?.count??m.geometry.attributes.position.count)/3;sourceDraws[i]++}})}
 for(let i=0;i<sim.people.length;i++){
  const s=sim.people[i],template=templates[s.model],art=cloneSkeleton(template.scene);
  const palettes:T.Skeleton[]=[];
  const root=new WalkerRoot();root.name=s.id;root.add(art);group.add(root);const meshes:T.SkinnedMesh[]=[];
  art.traverse(o=>{
   const m=o as T.SkinnedMesh;if(!m.isSkinnedMesh)return;meshes.push(m);
   const shared=palettes.find(p=>samePalette(p,m.skeleton));
   if(shared)m.skeleton=shared;
   else palettes.push(m.skeleton);
   m.frustumCulled=false;m.castShadow=false;m.receiveShadow=true;
   if(!Array.isArray(m.material)&&m.material instanceof T.MeshStandardMaterial&&/MI_Male1Cloth|MI_Female1_v1/i.test(m.material.name)){
    const hue=outfit[(s.seed*7+(Number(s.id.split(':')[2])||0)*3)%outfit.length],key=m.material.uuid+':'+hue;
    let mat=colorMaterials.get(key);if(!mat){const c=m.material.clone();c.color.multiply(new T.Color(hue));colorMaterials.set(key,c);mat=c;}m.material=mat;
   }
  });
  const mixer=new T.AnimationMixer(art),walk=mixer.clipAction(template.animations.find(c=>c.name==='Walk')!),idle=mixer.clipAction(template.animations.find(c=>c.name==='Idle')!);
  idle.play();walk.play();idle.setEffectiveWeight(1);walk.setEffectiveWeight(0);walk.timeScale=0;idle.timeScale=0;
  const yaw=Math.atan2(s.dx,s.dz),nav:DynamicSourceDebris={id:s.id,position:new T.Vector3(),rotation:new T.Quaternion(),half:BODY_HALF.clone()};
  actors.push({root,art,mixer,idle,walk,attention:createPedestrianAttention(root,art),meshes,yaw,mix:0,animClock:0,nextPose:0,nav,lastVisible:false,lastShadow:false,phase:i*.29+s.seed*.033});
 }
 const contactMaterial=new T.MeshBasicMaterial({color:0x111417,map:contactTexture(),transparent:true,depthWrite:false,opacity:.25});
 const contact=new T.InstancedMesh(new T.PlaneGeometry(1,1),contactMaterial,actors.length);contact.name='Pedestrian contact occlusion / measured support';contact.frustumCulled=false;group.add(contact);
 const zero=new T.Matrix4().makeScale(0,0,0),flat=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2),up=new T.Vector3(0,1,0),tmp=new T.Matrix4(),pos=new T.Vector3(),scale=new T.Vector3(.74,.66,1),obstacles:PedObstacle[]=[];
 const rot=new T.Matrix4(),contactQ=new T.Quaternion();let preset=quality,visualCount=0,draws=0,shadowCount=0,mixerUpdates=0;
 const priorDebris=new Map<string,CityDamageBounds>(),touching=new Set<string>(),damageEvents:CityDamageTransition[]=[];
 const viewFrustum=new T.Frustum(),clipMatrix=new T.Matrix4(),visibilitySphere=new T.Sphere(new T.Vector3(),1.45);let visibleInView=0;
 let debrisSequence=0,damageEnabled=false;
 const debrisBound=(b:DynamicSourceDebris):CityDamageBounds=>({center:{x:b.position.x,y:b.position.y,z:b.position.z},half:{x:b.half.x,y:b.half.y,z:b.half.z},rotation:{x:b.rotation.x,y:b.rotation.y,z:b.rotation.z,w:b.rotation.w}});
 function movingDebrisContact(bodies:DynamicSourceDebris[],dt:number){
  const current=new Map<string,CityDamageBounds>(),nowTouch=new Set<string>();
  const candidates=sim.people.filter(a=>a.hp>0).map(a=>({a,bounds:pedestrianPose(a,sim.clock()).bounds}));
  for(const b of bodies){
   const next=debrisBound(b),prev=priorDebris.get(b.id);current.set(b.id,next);if(!prev)continue;
   const dx=next.center.x-prev.center.x,dy=next.center.y-prev.center.y,dz=next.center.z-prev.center.z,speed=Math.hypot(dx,dy,dz)/Math.max(1e-5,dt);
   if(speed<1.15||speed>140)continue;
   const direction={x:dx/Math.max(1e-5,speed*dt),y:dy/Math.max(1e-5,speed*dt),z:dz/Math.max(1e-5,speed*dt)};
   const extent=b.half.x+b.half.y+b.half.z+Math.abs(dx)+Math.abs(dy)+Math.abs(dz)+.001;
   for(const {a,bounds} of candidates){if(a.hp<=0)continue;
    const pad=extent+bounds.half.x+bounds.half.y+bounds.half.z;
    if(Math.abs(b.position.x-bounds.center.x)>pad||Math.abs(b.position.z-bounds.center.z)>pad||Math.abs(b.position.y-bounds.center.y)>pad)continue;
    const key=b.id+'\0'+a.id,point=sweptCityBounds(prev,next,bounds);
    if(!point)continue;nowTouch.add(key);if(touching.has(key))continue;
    const strength=clamp(.12+speed*.075+Math.min(4,Math.max(b.half.x,b.half.y,b.half.z))*.055,.18,1);
    const hit=sim.damage({kind:'debris',point,strength,direction,sourceId:b.id,targetId:a.id,sequence:'walker-source:'+b.id+':'+(++debrisSequence),radius:.025});
    damageEvents.push(...hit.hits);markReaction(hit.hitIds);
   }
  }
  priorDebris.clear();for(const [id,b] of current)priorDebris.set(id,b);
  touching.clear();for(const key of nowTouch)touching.add(key);
 }
 const markReaction=(ids:string[])=>{for(const id of ids){const i=sim.people.findIndex(a=>a.id===id);if(i>=0){actors[i].nextPose=0;actors[i].mix=0;}}};
 const damage=(event:CityDamageEvent,reachable?:CityDamageReachable)=>{if(!damageEnabled)return noCityDamage();const result=sim.damage(event,reachable);markReaction(result.hitIds);sync();return result};
 const setDamageEnabled=(enabled:boolean)=>{if(enabled===damageEnabled)return;damageEnabled=enabled;priorDebris.clear();touching.clear();damageEvents.length=0;if(!enabled)sim.reset();sync()};
 const drainDamageEvents=()=>damageEvents.splice(0);
 function sync(){
  for(let i=0;i<actors.length;i++){
    const a=actors[i],s=sim.people[i];
    if(!damageEnabled){a.yaw=s.bodyYaw;a.root.position.set(s.x,s.y+FOOT_OFFSET,s.z);a.root.rotation.y=a.yaw;a.art.rotation.set(0,0,0);a.art.position.set(0,0,0);a.nav.position.set(s.x,s.y+.90,s.z);a.nav.half.copy(BODY_HALF);a.nav.rotation.setFromAxisAngle(up,a.yaw);continue;}
    const pose=pedestrianPose(s,sim.clock()),b=pose.bounds;
    a.yaw=s.bodyYaw;a.root.position.set(s.x,s.y+FOOT_OFFSET,s.z);a.root.rotation.y=a.yaw;
    a.art.rotation.set(pose.angle,0,0);a.art.position.set(0,pose.offsetY,pose.offsetZ);
    a.nav.position.copy(b.center);a.nav.half.copy(b.half);a.nav.rotation.setFromAxisAngle(up,a.yaw);
  }
 }
 sync();
 function step(dt:number,player:T.Vector3,alarm?:Alarm){
  obstacles.length=0;obstacles.push({id:'player',x:player.x,z:player.z,radius:.34,minY:player.y,maxY:player.y+1.88,kind:'player'});
  const bodies=getDebris();
  for(const b of bodies){
   const h=b.half;rot.makeRotationFromQuaternion(b.rotation);const e=rot.elements,hx=Math.abs(e[0])*h.x+Math.abs(e[4])*h.y+Math.abs(e[8])*h.z,hy=Math.abs(e[1])*h.x+Math.abs(e[5])*h.y+Math.abs(e[9])*h.z,hz=Math.abs(e[2])*h.x+Math.abs(e[6])*h.y+Math.abs(e[10])*h.z;
   if(b.position.y-hy>2.3||b.position.y+hy<.02)continue;
   obstacles.push({id:b.id,x:b.position.x,z:b.position.z,radius:Math.max(.12,hx,hz),minY:b.position.y-hy,maxY:b.position.y+hy,kind:'debris'});
  }
  sim.step(dt,{obstacles,cars:getCars(),alarm});
  if(damageEnabled)movingDebrisContact(bodies,dt);sync();
 }
 const show=new Set<number>(),shadows=new Set<number>();
 const ranked=actors.map((_,i)=>({i,near:0,d:0,inView:false}));
 function render(camera:T.Camera,player:T.Vector3,dt:number,paused=false){
  // Preserve close, physically interactable people; spend the remaining skinning
  // budget on the view actually being played. Behind-camera walkers formerly
  // consumed the quota while a visible walker down the boulevard disappeared.
  camera.updateWorldMatrix(true,false);
  viewFrustum.setFromProjectionMatrix(clipMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem);
  const maxDist=preset==='low'?55:preset==='medium'?90:116,budget=preset==='low'?8:preset==='medium'?14:18;
  show.clear();shadows.clear();
  for(const item of ranked){
    const a=actors[item.i];
    const pos=a.root.position,near=pos.distanceTo(player),d=pos.distanceTo(camera.position);
    visibilitySphere.center.copy(pos);visibilitySphere.center.y+=.92;
    // Keep a modest edge margin to avoid popping steps at the edge of a pan.
    visibilitySphere.radius=1.45+Math.min(2,d*.035);
    item.near=near;item.d=d;item.inView=viewFrustum.intersectsSphere(visibilitySphere)
  }
  ranked.sort((a,b)=>Number(b.inView)-Number(a.inView)||a.d-b.d||a.i-b.i);
  for(const a of ranked)if(a.near<16.5)show.add(a.i);
  for(const a of ranked)if(a.inView&&show.size<budget&&a.d<maxDist+(actors[a.i].lastVisible?5:0))show.add(a.i);
  visibleInView=0;
  for(const a of ranked)if(show.has(a.i)){
   if(a.inView)visibleInView++;
   if(a.near<18&&shadows.size<(preset==='low'?1:3))shadows.add(a.i)
  }
  visualCount=show.size;shadowCount=shadows.size;draws=0;mixerUpdates=0;
  for(let i=0;i<actors.length;i++){
   const a=actors[i],s=sim.people[i],now=show.has(i),shadow=shadows.has(i);
   a.root.visible=now;
   if(shadow!==a.lastShadow){for(const m of a.meshes)m.castShadow=shadow;a.lastShadow=shadow;}
   const distance=Math.hypot(s.x-camera.position.x,s.z-camera.position.z);
   if(!paused){a.animClock+=Math.min(.10,dt);a.mix=T.MathUtils.lerp(a.mix,clamp((s.speed-.035)/.36,0,1),1-Math.exp(-Math.min(.10,dt)*10.8))}
   const interval=distance<25?1/60:distance<48?1/22:1/10;
   if(now&&(!a.lastVisible||!paused&&a.animClock>=a.nextPose)){
    // Genuine animation clips. Distance drives in-place gait phase, avoiding
    // a fixed-speed looping walk sliding under stopped/fleeing actors.
    a.attention.restore();
    a.walk.time=modulo(s.stride/SOURCE_WALK_SPEED+a.phase,a.walk.getClip().duration);
    const reacting=damageEnabled&&s.damageState!=='normal';
    // Exact original Idle frame 0 is the measured grounded fall hull.
    // For normal motion preserve all authored distance-driven clip phases.
    a.idle.time=reacting?0:modulo(sim.clock()+a.phase*5.7,a.idle.getClip().duration);
    a.walk.setEffectiveWeight(reacting?0:a.mix);a.idle.setEffectiveWeight(reacting?1:1-a.mix);a.mixer.update(0);
    a.attention.apply(s,sim.clock(),player);
    a.nextPose=a.animClock+interval;mixerUpdates++;
   }
   a.lastVisible=now;if(now)draws+=a.meshes.length;
   if(now&&distance<45){
    if(!damageEnabled){pos.set(s.x,s.y+.008,s.z);scale.set(.74,.66,1);tmp.compose(pos,flat,scale);contact.setMatrixAt(i,tmp);continue;}
    const b=pedestrianPose(s,sim.clock()).bounds;pos.set(b.center.x,s.y+.008,b.center.z);
    scale.set(Math.max(.74,b.half.x*2.85),Math.max(.66,b.half.z*2.4),1);
    contactQ.setFromAxisAngle(up,s.bodyYaw).multiply(flat);tmp.compose(pos,contactQ,scale);contact.setMatrixAt(i,tmp)
   }else contact.setMatrixAt(i,zero);
  }
  contact.instanceMatrix.needsUpdate=true;
 }
 // Same live actor pose powers game query collision and renders. No invisible
 // hazards: every actor within 16m of Doom is always retained in render budget.
 const navigationBodies=(player?:T.Vector3)=>actors.flatMap((a,i)=>!player||((a.root.position.x-player.x)**2+(a.root.position.z-player.z)**2<16*16&&Math.abs(player.y-a.root.position.y)<3.0)?[a.nav]:[]);
 const trafficObstacles=():TrafficObstacle[]=>damageEnabled?sim.people.flatMap(a=>pedestrianObstacles(a,sim.clock())):sim.people.map(a=>({x:a.x,z:a.z,minY:a.y,maxY:a.y+1.84,radius:.26,kind:'pedestrian'}));
 const impact=(at:{x:number;z:number},radius=10.5,strength=1,urgency?:'hostile')=>sim.impact(at.x,at.z,radius,strength,urgency);
 const reset=()=>{sim.reset();priorDebris.clear();touching.clear();damageEvents.length=0;debrisSequence=0;for(let i=0;i<actors.length;i++){const a=actors[i],s=sim.people[i];a.yaw=Math.atan2(s.dx,s.dz);a.root.rotation.y=a.yaw;a.attention.restore();a.animClock=a.nextPose=0;a.mix=0;a.lastVisible=false;}sync();};
 const aid=(id:string)=>{if(!damageEnabled||!sim.aid(id))return false;markReaction([id]);sync();return true};
 return {aid,maleTemplate:()=>templates[0],people:()=>sim.people as readonly Readonly<(typeof sim.people)[number]>[],step,render,navigationBodies,trafficObstacles,impact,damage,raycast:(origin:T.Vector3,direction:T.Vector3,max:number,includeDowned=false)=>damageEnabled?sim.raycast(origin,direction,max,includeDowned):undefined,damageStats:sim.damageStats,setDamageEnabled,drainDamageEvents,reset,setQuality:(q:Quality)=>{preset=q},stats:()=>({...sim.stats(),density:sim.people.length+' independently simulated actors; '+sim.routes.length+' source-capsule-tested sidewalks; camera/frustum/near-collider budget',sourceModels:['CARLA bp_walker_male1_v1','CARLA bp_walker_female1_v1'],sourceTriangles,sourceDraws,sourceJoints:66,sourceClips:['Idle','Walk'],renderedPeople:visualCount,inViewPeople:visibleInView,draws,shadowCount,mixerUpdates,animationMode:'original source walk and idle, distance-driven run with bone overlays; bounded whole-source recoil/fall using measured idle hull, no invented authored death clip',damage:sim.damageStats()})};
}
function clamp(v:number,a:number,b:number){return Math.max(a,Math.min(b,v))}
