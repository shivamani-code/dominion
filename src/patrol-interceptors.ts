import {Vector3 as V,Object3D,MathUtils,Ray,Box3,Matrix4,Mesh} from 'three';
import {createPatrolEnemyArt} from './patrol-enemy-art.ts';
import type {CityDamageEvent,CityDamageReachable,CityRayHit} from './city-damage.ts';
import type {Citizen} from './patrol-care.ts';
import type {EncounterSpec,EncounterUnit,EncounterClass} from './patrol-campaign.ts';

type Ports={
 threat?:(position:V,strength:number)=>void;
 civilian:()=>readonly Citizen[];car:()=>readonly Citizen[];
 visible:(from:V,to:V,id:string)=>boolean;
 clip:(from:V,d:V,span:number)=>number|undefined;
 friendlyFire?:(p:V,d:V)=>void;
 fire:(id:string,p:V,d:V,heavy?:boolean,kind?:EncounterClass)=>void;stasis:(p:V)=>boolean;
 flash:(kind:'contact'|'fall'|'crash'|'shot',p:V,d:V,id?:string,enemyClass?:EncounterClass,strength?:number)=>void;
 footstep?:(id:string,enemyClass:EncounterClass,p:V,strength:number)=>void;
 stomp?:(id:string,p:V,radius:number,strength:number,kind?:EncounterClass)=>void;
 deploy?:(id:string,enemyClass:EncounterClass,p:V,grounded:boolean)=>void;
 down:(id:string,enemyClass?:EncounterClass)=>void;pending:()=>number;
};
const homes=[[-1.8,5.5,-16.3],[24,6.1,-11.7],[-35,5.8,-13.5]];
export const PATROL_ACTIVE_CAP=7;
export const PATROL_MAX_ACTIVE=8;
export const PATROL_CORPSE_CAP=2;
const REINFORCEMENT_CLEARANCE=7.5;
const clamp=MathUtils.clamp;
const length=(v:V)=>Math.sqrt(v.x*v.x+v.z*v.z);
/** Virtual combat roles and locomotion limits. Same fictional energy
 * event system for every class; no imported weapon behavior or real tactics. */
export const PATROL_ROSTER={
 soldier:{ground:true,speed:3.15,range:27,cadence:1.15,charge:.88,heavy:false},
 robot:{ground:true,speed:2.65,range:31,cadence:1.03,charge:1.08,heavy:false},
 tank:{ground:true,speed:2.35,range:44,cadence:1.04,charge:1.28,heavy:true},
 mech:{ground:true,speed:1.70,range:41,cadence:1.45,charge:1.22,heavy:true},
 drone:{ground:false,speed:5.6,range:45,cadence:1,charge:1,heavy:false},
 heavyDrone:{ground:false,speed:4.2,range:49,cadence:1.18,charge:1.12,heavy:true},
 gunship:{ground:false,speed:3.4,range:58,cadence:1.52,charge:1.28,heavy:true}
} satisfies Record<EncounterClass,{ground:boolean;speed:number;range:number;cadence:number;charge:number;heavy:boolean}>;
const queryInv=new Matrix4(),queryRay=new Ray(),localPoint=new V(),worldPoint=new V(),closestPoint=new V(),queryNormal=new V();
type HitPart={node:Object3D;box:Box3};
const licensedBodyCache=new Map<EncounterClass,{bounds:Box3;centerY:number}>();
const livePart=(node:Object3D,root:Object3D)=>{for(let n:Object3D|null=node;n&&n!==root;n=n.parent)if(!n.visible)return false;return true};
function build(scene:Object3D,n:number,kind:EncounterClass='drone'){
 const art=createPatrolEnemyArt(scene,n,kind),p=new V();
 const spec=PATROL_ROSTER[kind];
 art.root.position.set(0,0,0);art.root.rotation.y=0;
 art.root.updateWorldMatrix(true,true);
 // Real authored surfaces, including articulated meshes. Local mesh
 // bounds are retained; each query uses the current actual world pose.
 // Tight per-mesh bounds avoid a huge imaginary box around a gunship's
 // open wings or a humanoid's arms.
 const parts:Mesh[]=[],hitParts:HitPart[]=[];
 art.root.traverse(o=>{const m=o as Mesh;
   if(!m.isMesh||!m.geometry?.attributes.position||m.userData.noHit||/exhaust|flame|halo|trail|smoke|glow sprite/i.test(m.name))return;
     if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();if(m.geometry.boundingBox&&!m.geometry.boundingBox.isEmpty()){
     parts.push(m);
     // A static bind-pose extent is not the current geometry of a skin.
     // Licensed rig artists provide actual bone-local bounds below.
     if(!(m as Mesh&{isSkinnedMesh?:boolean}).isSkinnedMesh)hitParts.push({node:m,box:m.geometry.boundingBox});
   }
 });
 const authored=(art as typeof art&{hitVolumes?:readonly HitPart[]|(()=>readonly HitPart[])}).hitVolumes;
 const authoredParts=typeof authored==='function'?authored():authored;
 if(authoredParts?.length){
   hitParts.length=0;
   for(const part of authoredParts)if(part?.node&&part.box&&!part.box.isEmpty())hitParts.push(part);
 }
 // Licensed weighted hit volumes already describe the rendered animated
 // skeleton and were measured from the actual source vertices. A new
 // reinforcement should not CPU-skin every vertex just to get broad size.
 const proxyBounds=new Box3();
 if(authoredParts?.length){for(const {node,box} of hitParts)proxyBounds.union(box.clone().applyMatrix4(node.matrixWorld));}
 const licensed=spec.ground&&!!(art as typeof art&{source?:unknown}).source;
 let cached=licensed?licensedBodyCache.get(kind):undefined;
 // Bone-local AABBs are deliberately conservative and grow on rotation.
 // Their *union* is not a physical navigation footprint (a licensed robot
 // of actual ~1.46m widened to 2.11m). Measure the actual normalized pose
 // once per source archetype, then reuse this checked size for clones.
 if(licensed&&!cached){
   const bounds=new Box3().setFromObject(art.root,true);
   cached={bounds,centerY:bounds.getCenter(new V()).y};licensedBodyCache.set(kind,cached);
 }
 const vb=cached?.bounds??(authoredParts?.length?proxyBounds:new Box3().setFromObject(art.root,true));
 const measuredY=spec.ground?(cached?.centerY??vb.getCenter(new V()).y):0;
 const centerOffset=art.dimensions.centerOffset?.[1];
 const centerY=spec.ground&&authoredParts?.length&&Number.isFinite(centerOffset)?centerOffset:measuredY;
 const half=new V(Math.max(Math.abs(vb.min.x),Math.abs(vb.max.x)),Math.max(Math.abs(vb.min.y-centerY),Math.abs(vb.max.y-centerY)),Math.max(Math.abs(vb.min.z),Math.abs(vb.max.z)));
 const contactHalf=authoredParts?.length?new V(Math.max(Math.abs(proxyBounds.min.x),Math.abs(proxyBounds.max.x)),Math.max(Math.abs(proxyBounds.min.y-centerY),Math.abs(proxyBounds.max.y-centerY)),Math.max(Math.abs(proxyBounds.min.z),Math.abs(proxyBounds.max.z))):half;
 const hitRadius=Math.max(half.length(),contactHalf.length());
 if(!Number.isFinite(half.length())||half.length()<.2||hitParts.length===0)throw Error('Patrol enemy art has no measurable hit surface: '+kind);
 const rootOffset=spec.ground?centerY:0,footToCenter=spec.ground?(authoredParts?.length?centerY:centerY-vb.min.y):half.y;
 const home=new V(...homes[n%homes.length]);p.copy(home);
 return {art,id:'interceptor:'+n,n,kind,spec,parts,hitParts,half,hitRadius,rootOffset,footToCenter,p,home,v:new V(),desired:new V(),aim:new V(),muzzle:new V(),
   allied:false,hp:100,maxHp:100,profile:undefined as EncounterUnit|undefined,energy:100,hit:0,frozen:false,cooldown:0,charge:0,cycles:0,shots:0,age:0,worldTime:0,anger:0,
   subject:'',fall:false,crash:0,out:0,bound:false,stun:0,toss:0,aimTime:0,last:'',lastTime:0,base:p.clone(),yaw:0,
   pattern:'bolt' as 'bolt'|'scour'|'rupture'|'crossfire'|'warning',lockAt:1,zone:0,phaseIndex:1,criticalHits:0,weakAt:new V(),grounded:false,placed:true,groundY:0,speed:0,stepTravel:0,stepSide:0,groundPoll:0,deathAge:0,exposed:0,stomp:false,reinforcement:false,spawnedAt:0};
}
type Unit=ReturnType<typeof build>;
type FallenBody=Pick<Unit,'id'|'kind'|'spec'|'p'|'v'|'half'|'yaw'|'fall'|'crash'|'deathAge'|'footToCenter'>;
function positionArt(b:Unit){
 b.art.root.position.copy(b.p);b.art.root.position.y-=b.rootOffset;
 b.art.root.rotation.y=b.yaw;
}
function syncArt(b:Unit){
 positionArt(b);b.art.root.updateWorldMatrix(true,true);
}
function partDistance(b:Unit,p:V,out:V){
 let best=Infinity;out.copy(b.p);
 for(const {node,box} of b.hitParts){
   if(!livePart(node,b.art.root)||Math.abs(node.matrixWorld.determinant())<1e-8)continue;
   queryInv.copy(node.matrixWorld).invert();localPoint.copy(p).applyMatrix4(queryInv);
   box.clampPoint(localPoint,worldPoint);worldPoint.applyMatrix4(node.matrixWorld);
   const d=worldPoint.distanceToSquared(p);if(d<best){best=d;out.copy(worldPoint);}
 }
 return Math.sqrt(best);
}
function resetOne(b:Unit){
 b.allied=false;b.p.copy(b.home);b.v.set(0,0,0);b.art.root.visible=true;
 b.pattern='bolt';b.lockAt=1;b.zone=b.criticalHits=0;b.phaseIndex=1;b.hp=b.maxHp;b.energy=100;b.cooldown=b.profile?.delay??[2.8,11,20][b.n%3];b.charge=b.cycles=b.shots=b.hit=b.crash=b.out=b.anger=b.toss=b.stun=b.aimTime=b.age=b.worldTime=b.lastTime=0;
 b.fall=b.frozen=b.bound=false;b.subject=b.last='';b.yaw=b.art.root.rotation.y=0;
 b.grounded=b.spec.ground&&b.placed;b.speed=b.stepTravel=b.stepSide=b.groundPoll=b.deathAge=b.exposed=0;b.stomp=false;b.groundY=b.p.y-b.footToCenter;
 positionArt(b);b.art.update(0,{health:1,charge:0,hit:0,thrust:0,pitch:0,bank:0,stasis:false,dead:false});
 syncArt(b);
}
export function createAirspace(scene:Object3D,ports:Ports,enabled=true){
 const ambient=homes.map((_,i)=>build(scene,i));
 let bots=ambient,expedition:Unit[]=[];let event:EncounterSpec|undefined;const retired:string[]=[];const defeated=new Set<string>();let ambientVisible:boolean[]=[];
 // Stable campaign identity is independent of transient render objects.
 // The queue stores only small descriptors/indices, zero extra GLB clones.
 let assignedIds:string[]=[],queue:number[]=[],eventClock=0,nextInsert=0,reinforcements=0,activeCap=PATROL_ACTIVE_CAP;
 let aftermath:FallenBody[]=[];
 let lastDeployment:{id:string;kind:EncounterClass;point:number[];grounded:boolean;time:number}|undefined;
 const blocked=new Set<number>(),retryAt=new Map<number,number>(),vacancyReady:number[]=[];
 const lastPlayer=new V(),lastView=new V(),arrivalEye=new V(),arrivalDirection=new V();let knowsPlayer=false,knowsView=false;
 const ray=new Ray(),probe=new V(),delta=new V(),goal=new V(),side=new V(),target=new V(),eyePoint=new V(),repel=new V(),away=new V(),hitPoint=new V(),floorProbe=new V(),foot=new V(),prior=new V();
 const down=new V(0,-1,0),groundDirections=[new V(1,0,0),new V(-1,0,0),new V(0,0,1),new V(0,0,-1)];
 let bound:Unit|undefined,pressure=enabled,safeTime=0,previousSiphon='',deaths=0,flights=0;
 const enabledNow=()=>!!event||pressure;
 let order:Unit|undefined;
 const live=(b:Unit)=>!b.allied&&enabledNow()&&b.hp>0&&b.placed&&b.art.root.visible;
 const eventFlash=(b:Unit,k:'contact'|'fall'|'crash'|'shot',p:V,d:V,strength=1)=>ports.flash(k,p,d,b.id,b.kind,strength);
 const heavyGuard=(b:Unit)=>b.kind==='gunship'||b.kind==='mech'||b.kind==='tank'||b.kind==='heavyDrone';
 const weakPoint=(b:Unit)=>{
   if(b.kind==='gunship'||b.kind==='heavyDrone'){
     const h=b.kind==='gunship'?-.48:-.23,z=b.kind==='gunship'?2.63:1.33;
     return b.weakAt.set(0,h,z).applyMatrix4(b.art.root.children[0].matrixWorld);
   }
   return b.weakAt.copy(b.p).addScaledVector(upAxis,b.half.y*(b.kind==='tank'?.42:.61));
 };
 const upAxis=new V(0,1,0);
 const phase=(b:Unit)=>b.hp<=0?'defeated':b.bound?'bound':b.frozen?'stasis':b.exposed>0?'exposed':b.charge>0?'warning':heavyGuard(b)?'guarding':'active';
 function supportAt(x:number,z:number,reference:number,up=.88,below=1.55){
   const from=reference+up,d=ports.clip(floorProbe.set(x,from,z),down,up+below);
   return d===undefined||!Number.isFinite(d)||d<0||d>up+below?undefined:from-d;
 }
 function playerClear(b:Unit,p:V,reserve:boolean){
   if(!knowsPlayer)return true;
   if(!reserve&&b.spec.ground&&Math.abs(lastPlayer.y-p.y)>b.half.y+2)return true;
   const min=reserve?Math.max(REINFORCEMENT_CLEARANCE,b.half.length()+2.25):Math.max(2.65,b.half.length()+.65);
   return p.distanceToSquared(lastPlayer)>min*min;
 }
 function preferredArrival(b:Unit,p:V){
   if(!knowsPlayer||!knowsView)return true;
   arrivalEye.copy(lastPlayer);arrivalEye.y+=1.3;arrivalDirection.subVectors(p,arrivalEye);
   if(arrivalDirection.lengthSq()<.1)return false;
   // Choose an already-safe entry outside the current look cone, or
   // hidden by genuine source geometry. If none exist, prefer a distant
   // visible entry over a stuck assignment; never spawn adjacent.
   return arrivalDirection.normalize().dot(lastView)<.65||!ports.visible(arrivalEye,p,b.id);
 }
 function validGroundHome(b:Unit,x:number,z:number,reference:number,reserve:boolean){
   const y=supportAt(x,z,reference,1.4,1.35);
   if(y===undefined||Math.abs(y-reference)>.83)return undefined;
   if(!playerClear(b,probe.set(x,y+b.footToCenter,z),reserve))return undefined;
   // A triangle mesh is a shell: a low ray cast from INSIDE a building
   // can return its bottom face and falsely resemble road. A separate
   // high ray merely rejects enclosed/covered candidates; it is NEVER
   // used to set the unit's ground height or place it on the roof.
   const skyY=Math.max(105,y+18),sky=ports.clip(probe.set(x,skyY,z),down,skyY-y+2);
   if(sky!==undefined&&skyY-sky>y+.85)return undefined;
   // The centre AND a modest real boot footprint must be supported, with
   // unobstructed body space at two heights. Search authored nearby roads,
   // never a high downward ray landing a soldier on a wrong roof.
   const r=Math.max(.28,Math.min(1.3,Math.max(b.half.x,b.half.z)*.75));
   for(const dir of groundDirections){
     const h=supportAt(x+r*dir.x,z+r*dir.z,y,.7,.95);
     if(h===undefined||Math.abs(h-y)>.46)return undefined;
     const span=(dir.x?b.half.x:b.half.z)+.16;
     for(const h of [.40,Math.max(.7,b.footToCenter*1.18)]){
       const d=ports.clip(probe.set(x,y+h,z),dir,span);
       if(d!==undefined&&d<span-.035)return undefined;
     }
   }
   if(bots.some(q=>q!==b&&q.placed&&q.art.root.visible&&q.spec.ground&&q.grounded&&Math.hypot(x-q.p.x,z-q.p.z)<Math.max(b.half.x,b.half.z)+Math.max(q.half.x,q.half.z)+.42))return undefined;
   return y;
 }
 function placeGround(b:Unit,authored:readonly [number,number,number],reserve=false){
   for(let pass=0;pass<(reserve&&knowsView?2:1);pass++){
   for(const radius of [0,.65,1.35,2.2,3.3,4.7,6.2,8.0,10.5,13.5,17.5]){
     const samples=radius>6.2?16:radius?8:1;
     for(let k=0;k<samples;k++){
       const angle=k*Math.PI*2/samples,x=authored[0]+Math.cos(angle)*radius,z=authored[2]+Math.sin(angle)*radius;
       if(reserve&&knowsView&&pass===0&&!preferredArrival(b,target.set(x,authored[1]+b.footToCenter,z)))continue;
       const y=validGroundHome(b,x,z,authored[1],reserve);if(y===undefined)continue;
       b.home.set(x,y+b.footToCenter,z);b.placed=true;return true;
     }
   }
   }
   // Never mark missing ground as a fabricated defeat or award. Keep
   // the stable encounter identity pending and retry after world change.
   b.home.set(authored[0],authored[1]+b.footToCenter,authored[2]);b.placed=false;return false;
 }
 function placeAir(b:Unit,authored:readonly [number,number,number],reserve:boolean){
   for(let pass=0;pass<(reserve&&knowsView?2:1);pass++){
   for(const radius of [0,2.8,5.4,8.2,12.0,16.5]){
     for(let k=0;k<(radius?8:1);k++){
       const angle=k*Math.PI/4,x=authored[0]+radius*Math.cos(angle),z=authored[2]+radius*Math.sin(angle);
       const skyY=105,sky=ports.clip(probe.set(x,skyY,z),down,130);
       const height=sky===undefined||!Number.isFinite(sky)?authored[1]:Math.max(authored[1],skyY-sky+Math.max(4.0,b.half.y+1.8));
       if(height>95)continue;
       // Clear the real source skyline, then validate open side/head room
       // and actual current actors before allocating this visible entry.
       const candidate=target.set(x,height+1.2+.28*(b.n%6),z);
       if(!playerClear(b,candidate,reserve)||bots.some(q=>q!==b&&q.placed&&q.art.root.visible&&q.p.distanceTo(candidate)<b.half.length()+q.half.length()+.55))continue;
       if(reserve&&knowsView&&pass===0&&!preferredArrival(b,candidate))continue;
       let clear=true;
       for(const dir of [...groundDirections,new V(0,1,0),down]){
         const extent=dir.y?b.half.y:dir.x?b.half.x:b.half.z;
         const near=ports.clip(candidate,dir,extent+.30);
         if(near!==undefined&&near<extent+.18){clear=false;break;}
       }
       if(clear){b.home.copy(candidate);b.placed=true;return true;}
     }
   }
   }
   b.home.set(...authored);b.placed=false;return false;
 }
 function activate(index:number,reserve:boolean){
   if(!event||index>=event.units.length||defeated.has(assignedIds[index]))return false;
   const profile=event.units[index],b=build(scene,index,profile.kind??'drone');
   b.profile=profile;b.id=assignedIds[index];b.maxHp=profile.hp;b.placed=false;
   const placed=b.spec.ground?placeGround(b,profile.home,reserve):placeAir(b,profile.home,reserve);
   if(!placed){b.art.dispose();blocked.add(index);retryAt.set(index,eventClock+1.35);return false;}
   resetOne(b);b.spawnedAt=eventClock;b.reinforcement=reserve;
   // Reinforcement appears with a perceptible arrival/aim beat, not a
   // precharged attack before the player can see it enter the field.
   if(reserve){b.cooldown=Math.max(.9,b.cooldown);reinforcements++;}
   syncArt(b);b.art.root.visible=true;expedition.push(b);
   if(reserve){
     const point=b.p.clone();if(b.grounded)point.y=b.groundY;
     lastDeployment={id:b.id,kind:b.kind,point:point.toArray(),grounded:b.grounded,time:eventClock};
     ports.deploy?.(b.id,b.kind,point,b.grounded);
   }
   blocked.delete(index);retryAt.delete(index);queue=queue.filter(i=>i!==index);return true;
 }
 function retireCorpses(){
   if(!event)return;
   // Defeat IDs remain recorded even when their art has completed its
   // lifetime. Never conflate disposal/culling with a gameplay victory.
   // Preserve the two most recent visibly falling/heavy silhouettes.
   const corpses=expedition.filter(b=>b.hp<=0);
   const priority=(b:Unit)=>(b.fall?8:0)+(b.kind==='gunship'?5:b.kind==='mech'?3:b.spec.heavy?2:0)-b.deathAge;
   const corpseCap=activeCap>=8?1:PATROL_CORPSE_CAP;
   const keep=new Set(corpses.filter(b=>b.art.root.visible&&b.deathAge<6.0).sort((a,b)=>priority(b)-priority(a)).slice(0,corpseCap));
   for(let i=expedition.length-1;i>=0;i--){
     const b=expedition[i];if(b.hp>0||keep.has(b))continue;
     if(b.fall){
       // Preserve the already defeated actor's real inertia and source
       // collision until ground/wall contact, even when the render budget
       // cannot keep eight falling rigs/airframes in the scene.
       // This retains no skeleton, materials, geometry or visible clone.
       aftermath.push({id:b.id,kind:b.kind,spec:b.spec,p:b.p.clone(),v:b.v.clone(),half:b.half.clone(),yaw:b.yaw,
         fall:true,crash:0,deathAge:b.deathAge,footToCenter:b.footToCenter});
     }
     b.art.dispose();expedition.splice(i,1);
   }
 }
 function feedReserves(){
   if(!event||!queue.length||eventClock<nextInsert||expedition.filter(live).length>=activeCap)return;
   const vacancy=vacancyReady.findIndex(t=>t<=eventClock);if(vacancy<0)return;
   const index=queue.find(i=>(retryAt.get(i)??0)<=eventClock);if(index===undefined)return;
   // Single insertion per frame + stagger, even if one large area
   // attack defeated several genuine units simultaneously.
   if(activate(index,true)){vacancyReady.splice(vacancy,1);nextInsert=eventClock+.23;}
   else nextInsert=eventClock+.25;
 }
 function setEncounter(next?:EncounterSpec,feet?:V,view?:V){
   if(feet){lastPlayer.copy(feet);knowsPlayer=true;}
   if(view&&view.lengthSq()>.01){lastView.copy(view).normalize();knowsView=true;}
   if(event?.key===next?.key)return false;
   order=undefined;release();previousSiphon='';safeTime=0;defeated.clear();assignedIds=[];queue=[];aftermath=[];blocked.clear();retryAt.clear();vacancyReady.length=0;eventClock=nextInsert=reinforcements=0;lastDeployment=undefined;
   if(!event&&next)ambientVisible=ambient.map(b=>b.art.root.visible);
   for(const b of ambient)b.art.root.visible=false;
   for(const b of expedition)b.art.root.visible=false;
   event=next;
   if(!next){for(const b of expedition)b.art.dispose();expedition=[];bots=ambient;for(let i=0;i<ambient.length;i++){const b=ambient[i];b.art.root.visible=pressure&&(ambientVisible[i]??true);b.subject='';b.charge=0;b.cooldown=Math.max(b.cooldown,1.1)}return true}
   // Build only the first bounded set of real actors. Remaining identities
   // are queued in the original authored order until a real defeat frees space.
   for(const b of expedition)b.art.dispose();
   expedition=[];bots=expedition;
   const requested=(next as EncounterSpec&{capacity?:number}).capacity;
   activeCap=Number.isFinite(requested)?clamp(Math.round(requested!),6,PATROL_MAX_ACTIVE):PATROL_ACTIVE_CAP;
   assignedIds=next.units.map((_,i)=>'interceptor:'+next.key+':'+i);
   queue=next.units.map((_,i)=>i);
   for(let i=0;i<Math.min(activeCap,next.units.length);i++)if(!activate(i,false))vacancyReady.push(.4);
   return true
 }
 function reset(){order=undefined;setEncounter(undefined);bound=undefined;previousSiphon='';deaths=flights=safeTime=0;retired.length=0;defeated.clear();for(const b of ambient){resetOne(b);b.art.root.visible=pressure}}
 reset();
 function setPressure(value:boolean){if(pressure!==value){pressure=value;if(!event)reset()}}
 // Use real render-part bounds, transformed by actual articulated motion.
 // An 8m gunship is neither a 0.53m drone nor an invisible 8m sphere.
 function raycast(o:V,d:V,max:number,skip?:string,command=false):CityRayHit|undefined{
   if(!enabledNow())return;
   let closest=max,hit:CityRayHit|undefined;
   ray.set(o,d);
   for(const b of bots){
     if((!live(b)&&!(command&&b.hp<=0&&b.placed&&b.art.root.visible))||b.id===skip||b.p.distanceToSquared(o)>(closest+b.hitRadius+.6)**2)continue;
     for(const {node,box} of b.hitParts){
       if(!livePart(node,b.art.root)||Math.abs(node.matrixWorld.determinant())<1e-8)continue;
       queryInv.copy(node.matrixWorld).invert();queryRay.copy(ray).applyMatrix4(queryInv);
       if(box.containsPoint(queryRay.origin))probe.copy(queryRay.origin);else if(!queryRay.intersectBox(box,probe))continue;
       // Face normal in the actual part's local frame; transform the
       // axial normal using the same pose as the visible geometry.
       queryNormal.set(0,0,0);
       const faces=[Math.abs(probe.x-box.min.x),Math.abs(probe.x-box.max.x),Math.abs(probe.y-box.min.y),Math.abs(probe.y-box.max.y),Math.abs(probe.z-box.min.z),Math.abs(probe.z-box.max.z)];
       const face=faces.indexOf(Math.min(...faces));queryNormal.setComponent(Math.floor(face/2),face%2?1:-1).transformDirection(node.matrixWorld);
       probe.applyMatrix4(node.matrixWorld);
       const distance=o.distanceTo(probe);if(distance>closest)continue;
       closest=distance;
       hit={id:b.id,point:probe.clone(),distance,normal:queryNormal.clone(),material:b.kind==='soldier'?'stone':'metal'};
     }
   }
   return hit;
 }
 function neutralize(b:Unit){
   deaths++;
   if(event){
     defeated.add(b.id);retired.push(b.id);if(retired.length>168)retired.shift();
     if(queue.length)vacancyReady.push(eventClock+.49+.09*(b.n%3));
   }
   ports.down(b.id,b.kind);
   if(order===b)order=undefined;
 }
 const squadSize=()=>bots.reduce((n,b)=>n+Number(b.allied),0);
 function banish(origin:V,direction:V,limit:number){
   const hit=raycast(origin,direction,limit);
   const victim=hit&&bots.find(u=>u.id===hit.id&&live(u));
   if(!victim)return;
   if(bound===victim)release();
   victim.hp=0;victim.art.root.visible=false;victim.subject='';
   victim.charge=victim.crash=0;victim.fall=victim.stomp=false;victim.out=48;
   neutralize(victim);
   return victim.p.clone();
 }
 function commandUnit(origin:V,direction:V,limit:number,lock:boolean,sentinel:boolean){
   const hit=raycast(origin,direction,limit,undefined,true);
   if(!hit)return;
   const b=bots.find(u=>u.id===hit.id)!;
   const count=squadSize();
   if(lock&&live(b)&&(count||sentinel)){order=b;return hit.point}
   if(count>=6||b.hp<=0&&b.kind==='soldier')return;
   if(b===bound)release();
   if(live(b))neutralize(b);
   b.allied=true;b.hp=b.maxHp;b.energy=100;b.fall=b.bound=b.frozen=b.stomp=false;
   b.charge=b.toss=b.stun=b.crash=b.deathAge=b.hit=b.zone=0;b.cooldown=.35;
   b.subject='';b.pattern='bolt';b.v.set(0,0,0);
   return hit.point;
 }
 function squadGoal(b:Unit,feet:V){
   let i=0;for(const u of bots){if(u===b)break;if(u.allied)i++}
   const row=1+Math.floor(i/2);
   goal.copy(order?.p??feet);
   const angle=(i%2?1:-1)*(.62+row*.23),radius=order?8+row:3+row*1.8;
   goal.x+=Math.sin(angle)*radius;goal.z+=Math.cos(angle)*radius;
   if(!b.spec.ground)goal.y+=4+row;
 }
 function wound(b:Unit,n:number,dir:V,p:V,direct=false){
   if(!live(b)||n<=0)return;
   // Heavy shields absorb part of normal virtual impact while closed,
   // never make a power ineffective. The actual shot/stomp opens a real
   // recovery window; all existing abilities may exploit or interrupt it.
   const open=b.exposed>0||b.bound||b.frozen;
   const distance=direct?p.distanceTo(weakPoint(b)):Infinity;
   const weak=distance<(b.kind==='gunship'?1.04:b.kind==='tank'?1.06:Math.min(.82,b.half.y*.62));
   if(weak)b.criticalHits++;
   const multiplier=heavyGuard(b)?open?(weak?2.35:1.52):weak?1.3:b.charge>.12?.93:b.kind==='gunship'&&b.phaseIndex===3?.94:.71:weak?1.43:1;
   n=Math.max(1,Math.round(n*multiplier));b.hp=Math.max(0,b.hp-n);b.hit=1;b.anger=13;
   if(b.grounded){probe.set(dir.x,0,dir.z).normalize();b.v.addScaledVector(probe,Math.min(n*.035,b.kind==='mech'?.80:1.65));}
   else b.v.addScaledVector(dir,Math.min(n*.06,2.1));
   eventFlash(b,'contact',p,dir,clamp(n/70,.18,1));
   if(b.hp>0){
     if(b.kind==='gunship'){
       const phase=b.hp>b.maxHp*.67?1:b.hp>b.maxHp*.32?2:3;
       if(phase>b.phaseIndex){b.phaseIndex=phase;b.exposed=1.85;b.cooldown=1.95;b.charge=0;b.subject='';b.stun=.32;b.zone=0;eventFlash(b,'contact',b.p,dir,1)}
     }
     if(weak&&b.kind==='robot'&&b.charge>.24){b.stun=.9;b.exposed=1.25}
     return;
   }
   if(b===bound)bound=undefined;
   b.subject='';b.charge=0;b.stomp=false;b.fall=!b.grounded;b.bound=false;b.frozen=false;b.v.y=Math.min(0,b.v.y);
   if(b.grounded){b.crash=5.0;b.v.set(0,0,0);if(b.kind==='mech'||b.kind==='tank')eventFlash(b,'crash',foot.set(b.p.x,b.groundY,b.p.z),dir,1);}
   neutralize(b);eventFlash(b,'fall',b.p,dir);
 }
 function damage(e:CityDamageEvent,reachable?:CityDamageReachable){
   if(!enabledNow()||e.sourceId?.startsWith('interceptor:')||!e.sequence||!(e.strength>0))return 0;
   let count=0;
   const p=new V().copy(e.point);
   for(const b of bots){
     if(!live(b)||b.last===e.sequence&&b.worldTime-b.lastTime<1)continue;
     let scale=1;
     const dist=partDistance(b,p,hitPoint);
     if(e.kind==='direct'){if(e.targetId!==b.id||dist>.18)continue}
     else if(e.kind==='debris'){if(e.targetId!==undefined&&e.targetId!==b.id||dist>Math.max(.18,e.radius??0))continue;scale=.75;}
     else{
       if(!e.radius||dist>e.radius||reachable&&!reachable(hitPoint,b.id))continue;
       scale=1-.68*dist/e.radius;
     }
     const dir=e.direction?new V().copy(e.direction).normalize():b.p.clone().sub(p).normalize();
     b.last=e.sequence;b.lastTime=b.worldTime;count++;
     const burst=e.sequence.startsWith('burst:');
     if(burst){
       b.grounded=false;b.toss=.65;
       b.v.copy(dir).setY(0).normalize().multiplyScalar(9+14*scale);b.v.y=5+6*scale;
     }
     wound(b,Math.ceil((burst?170:e.kind==='direct'?94:86)*scale*e.strength),dir,e.kind==='direct'?p:hitPoint,e.kind==='direct');
     if(e.kind==='area'&&b.hp>0)b.stun=Math.max(b.stun,e.strength*.91);
   }
   return count;
 }
 function grip(at:V,hit:boolean,hand:V){
   if(!enabledNow())return false;
   if(!bound&&hit){
     target.copy(at);target.y-=2.65;
     let b:Unit|undefined,best=Infinity;
     for(const candidate of bots){
       if(!live(candidate)||candidate.p.distanceTo(hand)>32)continue;
       const distance=partDistance(candidate,target,closestPoint);
       if(distance<best&&distance<Math.max(1.45,candidate.half.y*.84)&&ports.visible(hand,candidate.p,candidate.id)){
         b=candidate;best=distance;
       }
     }
     if(b){
       bound=b;b.bound=true;b.grounded=false;b.charge=0;b.subject='';b.stomp=false;b.exposed=Math.max(b.exposed,.9);b.v.multiplyScalar(.21);b.aimTime=0;
     }
   }
   if(!bound)return false;
   bound.desired.copy(at);return true;
 }
 function release(d?:V,directed=false){
   if(!bound)return;
   const b=bound;bound=undefined;b.bound=false;
   if(d&&d.lengthSq()>.001){b.v.copy(d).normalize().multiplyScalar(directed?26:6.8);b.toss=directed?1.35:.38}
   else b.v.multiplyScalar(.18);
   b.stun=.95;b.cooldown=Math.max(b.cooldown,1.18);
 }
 function siphonLock(eye:V,hand:V,sight:V,latched:boolean){
   if(!enabledNow())return;
   const hit=raycast(eye,sight,24);
   const b=hit&&bots.find(b=>b.id===hit.id);
   if(!b||latched&&previousSiphon!==b.id)return;
   const point=new V().copy(hit!.point),reason=b.energy<=0?'Target depleted':hand.distanceTo(point)>18?'Out of range':
    !ports.visible(eye,point,b.id)||!ports.visible(hand,point,b.id)?'Line blocked':'Connected';
   return {machine:b.id,ready:reason==='Connected',reason,point,assisted:false,aimError:0};
 }
 function drain(id:string,amount:number){
   const b=bots.find(b=>b.id===id);if(!b||!live(b))return 0;
   const n=clamp(amount,0,b.energy);b.energy-=n;previousSiphon=b.id;
   b.stun=.45;b.anger=7;b.charge=0;b.subject='';b.stomp=false;b.exposed=Math.max(b.exposed,.85);b.cooldown=Math.max(.75,b.cooldown);return n;
 }
 function actorPoint(a:Citizen,car:boolean,out:V){return out.set(a.x,(a.y??0)+(car?.75:1.05),a.z)}
 function pick(b:Unit,player:V){
   if(b.profile&&event){
     // Opening siege shots use a real map point and the same projectile path
     // as ordinary attacks. Subsequent sorties fight Doom, not passive NPCs.
     if(event.road&&b.cycles===0&&(b.kind==='tank'||b.profile.role==='blockader'&&b.n>3||b.kind==='drone'&&b.n===5&&event.key.startsWith('c1-'))&&b.p.distanceToSquared(target.set(...event.road))<52**2)return 'road';
     if(b.profile.role==='blockader'&&b.cycles===0&&event.bombard&&(!b.spec.ground||b.kind==='mech')){target.set(...event.bombard);if(b.p.distanceToSquared(target)<58**2)return 'siege'}
     if(b.kind!=='gunship'&&bots.filter(q=>q!==b&&q.subject==='player').length>=(activeCap<=6?2:3))return '';
     if(player.distanceToSquared(b.p)<b.spec.range**2&&ports.visible(b.p,player,'player'))return 'player';
     return '';
   }
   // One exposed street actor per opening pass. A pilot who intervenes
   // draws the machine's attention. Downed people are never re-targeted.
   const early=b.cycles===0&&(b.profile?b.profile.role!=='guardian':b.n<2)&&b.anger===0;
   if(!early&&player.distanceToSquared(b.p)<(b.profile?.role==='guardian'?34:28)**2&&ports.visible(b.p,player,'player'))return 'player';
   if(ports.pending()>=3||b.anger>0)return '';
   const car=b.profile?b.profile.role==='blockader'||b.profile.role==='guardian'&&b.cycles%2===1:b.n===1||b.cycles%2===1;
   let best=18**2,id='';
   const candidates=car?ports.car():ports.civilian();
   for(const a of candidates){
     if(a.hp<=0||bots.some(q=>q!==b&&q.subject===a.id))continue;
     actorPoint(a,car,target);
     const dist=target.distanceToSquared(b.p);
     if(dist>=best||!ports.visible(b.p,target,a.id))continue;
     best=dist;id=a.id;
   }
   return id||((!early||!!b.profile)&&player.distanceToSquared(b.p)<25**2&&ports.visible(b.p,player,'player')?'player':'');
 }
 function track(b:Unit,player:V){
   if(b.subject==='road'){if(!event?.road)return false;b.aim.set(...event.road);return true}
   if(b.subject==='siege'){if(!event?.bombard)return false;b.aim.set(...event.bombard);return true}
   if(b.subject==='player'){
     // Once the warning firms up, the strike location stays put. A dash,
     // flight or a step into cover is a real escape.
     if(b.charge<b.lockAt&&b.pattern!=='rupture'&&b.pattern!=='warning')b.aim.copy(player);
     return true
   }
   const a=ports.civilian().find(a=>a.id===b.subject),q=a??ports.car().find(a=>a.id===b.subject);
   if(!q||q.hp<=0)return false;
   actorPoint(q,!a,b.aim);
   const t=Math.max(0,b.aim.distanceTo(b.p)-.92)/11;
   b.aim.x+=q.dx*q.speed*t;b.aim.z+=q.dz*q.speed*t;return true;
 }
 function fallStep(b:FallenBody,dt:number){
   b.v.y-=14.2*dt;b.v.x*=.994;b.v.z*=.994;
   const speed=b.v.length(),step=speed*dt;if(step<.00001)return;
   delta.copy(b.v).divideScalar(speed);
   const co=Math.cos(b.yaw),si=Math.sin(b.yaw);
   const padding=Math.max(.28,Math.abs(delta.x*co-delta.z*si)*b.half.x+Math.abs(delta.y)*b.half.y+Math.abs(delta.x*si+delta.z*co)*b.half.z+.075);
   const reach=ports.clip(b.p,delta,step+padding);
   if(reach!==undefined&&Number.isFinite(reach)&&reach<=step+padding){
     // The impact point is the actual source hit, not the center of a
     // large aircraft floating several metres above the sidewalk.
     const contact=probe.copy(b.p).addScaledVector(delta,Math.max(0,reach));
     b.p.addScaledVector(delta,Math.max(0,Math.min(step,reach-padding)));
     b.fall=false;b.crash=4.5;b.v.set(0,0,0);
     if(!b.spec.ground||b.kind==='mech')ports.flash('crash',contact.clone(),delta.clone(),b.id,b.kind,1);
   }else{
     b.p.addScaledVector(delta,step);
     // A body leaving the playable source island is still defeated, but
     // does not invent a crash where no authored surface was contacted.
     if(b.p.y-b.footToCenter< -6){b.fall=false;b.crash=0;b.v.set(0,0,0);}
   }
   b.yaw+=dt*1.8;
 }
 function move(b:Unit,dt:number){
   const speed=b.v.length(),step=speed*dt;
   if(step<.00001)return;
   delta.copy(b.v).divideScalar(speed);
   const co=Math.cos(b.yaw),si=Math.sin(b.yaw);
   const padding=Math.max(.28,Math.abs(delta.x*co-delta.z*si)*b.half.x+Math.abs(delta.y)*b.half.y+Math.abs(delta.x*si+delta.z*co)*b.half.z+.075);
   // A leading probe prevents a throw or a crash crossing the authored street.
   const span=step+padding;
   let reach=ports.clip(b.p,delta,span)??Infinity;
   if(!b.fall&&speed>3){
     side.set(-delta.z,0,delta.x).normalize().multiplyScalar(Math.min(3.3,Math.max(b.half.x,b.half.z)*.67));
     for(const s of [-1,1])reach=Math.min(reach,ports.clip(probe.copy(b.p).addScaledVector(side,s),delta,span)??Infinity);
   }
   if(b.toss>0&&speed>7&&!b.fall){
     const hit=raycast(b.p,delta,Math.min(span,reach),b.id);
     const other=hit&&bots.find(candidate=>candidate.id===hit.id);
     if(hit&&other){
       const dir=delta.clone();
       b.p.addScaledVector(dir,Math.max(0,hit.distance-padding));
       b.toss=0;b.v.multiplyScalar(-.14);
       wound(other,Math.min(90,speed*3.3),dir,new V().copy(hit.point),true);
       wound(b,Math.min(65,speed*2.35),dir,b.p);
       return;
     }
   }
   b.p.addScaledVector(delta,Math.max(0,Math.min(step,reach-padding)));
   if(reach>span&&b.p.y-b.footToCenter>-.65)return;
   if(b.spec.ground&&!b.fall&&!b.bound&&delta.y<-.2){
     const y=supportAt(b.p.x,b.p.z,b.p.y-b.footToCenter,.65,1.3);
     if(y!==undefined&&Math.abs(y-(b.p.y-b.footToCenter))<.45){
       const slam=b.toss>0&&speed>7;
       b.p.y=y+b.footToCenter;b.groundY=y;b.grounded=true;b.v.y=0;b.toss=0;
       if(slam)wound(b,Math.min(80,speed*3.6),delta,b.p);
       return;
     }
   }
   if(b.fall){
     b.fall=false;b.crash=4.5;b.v.set(0,0,0);
     if(!b.spec.ground||b.kind==='mech')eventFlash(b,'crash',b.p,delta,1);
     return;
   }
   if(b.toss>0&&speed>7)wound(b,Math.min(80,speed*3.6),delta,b.p);
   b.v.multiplyScalar(-.14);b.toss=0;
 }
 function groundMove(b:Unit,dt:number,feet:V){
   const agility=b.profile?.agility??1,t=b.age*(b.kind==='soldier'?.6:.36)*agility+b.n*1.73;
   goal.copy(b.home);
   // A close, mobile soldier; sturdy automaton; slow imposing mech. All
   // are original fictional game entities in the actual source city.
   // No ground class chases the *height* of a flying player.
   const roam=b.kind==='soldier'?2.7:b.kind==='robot'?1.9:.85;
   goal.x+=Math.sin(t)*roam;goal.z+=Math.cos(t)*roam*.62;
   away.set(feet.x-b.p.x,0,feet.z-b.p.z);
   const distance=away.length(),near=b.profile?b.spec.range+9:24,settle=b.kind==='soldier'?4.6:b.kind==='robot'?6.2:10.8;
   if((b.profile||b.anger>0)&&distance<near&&distance>settle){
     // Keep pursuit within the authored street neighborhood. The
     // individual two-height sweeps below enforce actual collision;
     // no straight line teleport through a building, no roof snapping.
     const drive=Math.min(distance-settle,b.kind==='soldier'?12:b.kind==='robot'?11:6);
     goal.copy(b.p).addScaledVector(away.normalize(),drive);
     away.copy(goal).sub(b.home);away.y=0;away.clampLength(0,b.kind==='soldier'?14:b.kind==='robot'?12:8);goal.copy(b.home).add(away);
   }
   if(b.allied)squadGoal(b,feet);
   repel.set(0,0,0);
   for(const q of bots){if(q===b||!live(q)||!q.grounded)continue;
     away.subVectors(b.p,q.p);away.y=0;const d=away.length(),spacing=Math.max(b.half.x,b.half.z)+Math.max(q.half.x,q.half.z)+.48;
     if(d>.025&&d<spacing)repel.addScaledVector(away,(spacing-d)/Math.max(.025,d));
   }
   goal.addScaledVector(repel,.85);
   delta.copy(goal).sub(b.p);delta.y=0;
   if(b.kind==='soldier'&&distance<13&&b.cooldown>1.3&&b.anger>0){
     const sidestep=Math.sin(t*1.67)*2.28;goal.x+=sidestep;goal.z+=Math.cos(t)*.9;delta.copy(goal).sub(b.p);delta.y=0;
   }
   const speed=(b.allied?Math.max(7,b.spec.speed):b.spec.speed)*agility*(b.stun>0?0:b.charge>.12?(b.kind==='soldier'?.38:b.kind==='tank'?0:.16):1);
   b.v.lerp(delta.multiplyScalar(1.45).clampLength(0,speed),1-Math.exp(-dt*5.3));b.v.y=0;
   const travel=length(b.v)*dt;
   b.groundPoll+=dt;
   // Validate vertical support even when standing over real deformable road.
   if(travel<.00001){if(b.groundPoll<.09)return;const y=supportAt(b.p.x,b.p.z,b.groundY,.75,1.35);b.groundPoll=0;if(y===undefined||y<b.groundY-.30){b.grounded=false;return}b.groundY=y;b.p.y=y+b.footToCenter;return;}
   delta.copy(b.v).normalize();let reach=travel+.1;
   const co=Math.cos(b.yaw),si=Math.sin(b.yaw),radius=Math.abs(delta.x*co-delta.z*si)*b.half.x+Math.abs(delta.x*si+delta.z*co)*b.half.z;
   for(const h of [.33,Math.max(.6,b.footToCenter*.98)]){
     const r=ports.clip(probe.set(b.p.x,b.groundY+h,b.p.z),delta,travel+radius+.10);
     if(r!==undefined)reach=Math.min(reach,Math.max(0,r-radius-.075));
   }
   const allowed=Math.min(travel,reach),nx=b.p.x+delta.x*allowed,nz=b.p.z+delta.z*allowed;
   const y=supportAt(nx,nz,b.groundY,.88,1.5);
   if(y===undefined||y>b.groundY+.31){b.v.multiplyScalar(-.13);return;}
   b.p.x=nx;b.p.z=nz;
   if(y<b.groundY-.32){b.grounded=false;b.v.y=0;return;}
   b.groundY=y;b.p.y=y+b.footToCenter;
   if(allowed<travel*.18)b.v.multiplyScalar(-.13);
   b.groundPoll=0;
 }
 function step(dt:number,feet:V){
   lastPlayer.copy(feet);knowsPlayer=true;
   if(!enabledNow())return;
   if(event){eventClock+=dt;retireCorpses();}
   safeTime=Math.max(0,safeTime-dt);
   eyePoint.copy(feet);eyePoint.y+=1.12;
   for(const b of bots){
     b.worldTime+=dt;
     if(!b.placed){
       if(b.worldTime-b.lastTime>=1.5&&b.profile){b.lastTime=b.worldTime;if(placeGround(b,b.profile.home)){resetOne(b);syncArt(b);}}
       continue;
     }
     prior.copy(b.p);
     if(b.hp<=0){
       b.deathAge+=dt;
       if(b.fall){
         fallStep(b,dt);
       }else if(b.crash>0){
         b.crash-=dt;if(b.crash<=0){b.art.root.visible=false;b.out=40+8*b.n}
       }else if(!event&&(b.out-=dt)<=0&&b.home.distanceToSquared(feet)>28**2)resetOne(b);
       if(b.hp<=0&&b.art.root.visible){positionArt(b);b.art.update(dt,{health:0,charge:0,hit:0,thrust:0,pitch:0,bank:0,stasis:false,dead:true});syncArt(b);}
       continue;
     }
     b.frozen=ports.stasis(b.p);if(b.frozen)continue;
     b.age+=dt;b.hit=Math.max(0,b.hit-dt*4.8);b.cooldown-=dt;b.stun-=dt;b.toss-=dt;b.anger=Math.max(0,b.anger-dt);b.exposed=Math.max(0,b.exposed-dt);
     if(b.bound){
       b.aimTime+=dt;
       b.v.addScaledVector(delta.copy(b.desired).sub(b.p),dt*35).multiplyScalar(Math.exp(-dt*9)).clampLength(0,11);
     }else if(b.spec.ground&&b.grounded&&b.toss<=0){
       groundMove(b,dt,feet);
     }else if(b.spec.ground){
       // Released from Bind or real lost support; gravity restores contact.
       // No hovering soldier and no teleport to whichever roof is below.
       b.v.y-=17.5*dt;b.v.x*=Math.exp(-dt*.55);b.v.z*=Math.exp(-dt*.55);
     }else if(b.toss<=0){
       const agility=b.profile?.agility??1;
       const siege=(b.profile?.role==='blockader'||b.subject==='road')&&b.cycles===0&&!!event?.bombard;
       const t=b.age*(b.kind==='drone'?.53:b.kind==='heavyDrone'?.30:.19)*agility+b.n*1.27;
       goal.copy(b.home);goal.x+=Math.sin(t)*(siege?.12:b.kind==='drone'?4.5:b.kind==='heavyDrone'?3.1:2.2);goal.y+=Math.sin(t*1.65)*(siege?.12:b.kind==='drone'?.62:.34);
       if(!siege&&(b.anger>0||b.profile)&&b.p.distanceToSquared(feet)<(b.profile?b.spec.range+5:32)**2){
         const pursue=b.profile?.role==='guardian'?.58:b.profile?.role==='scout'?.32:.23;
         goal.x=MathUtils.lerp(goal.x,feet.x,pursue);goal.y=Math.max(goal.y,Math.min(28,feet.y+2.45+(b.n%3)*.28));
         goal.z=MathUtils.lerp(goal.z,feet.z,pursue*.72);
       }
       if(b.allied)squadGoal(b,feet);
       if(b.profile){repel.set(0,0,0);for(const peer of bots){if(peer===b||!live(peer))continue;away.subVectors(b.p,peer.p);const d=away.length(),spacing=(b.half.length()+peer.half.length())*.78+.65;if(d>.05&&d<spacing)repel.addScaledVector(away,(spacing-d)/d)}goal.addScaledVector(repel,.68)}
       const resist=b.stun>0?0:b.charge>0?.14:1;
       b.v.lerp(delta.copy(goal).sub(b.p).multiplyScalar(1.1*resist*agility).clampLength(0,b.allied?15:b.spec.speed*agility),1-Math.exp(-dt*2.6));
     }
     if(!b.spec.ground||!b.grounded||b.bound||b.toss>0)move(b,dt);
     b.speed=Math.hypot(b.p.x-prior.x,b.p.y-prior.y,b.p.z-prior.z)/Math.max(.001,dt);
     if(b.hp<=0)continue;
     if(b.energy<100&&b.stun<=0)b.energy=Math.min(100,b.energy+dt*1.8);
     if(b.allied){b.subject=order?.id??"";if(order)b.aim.copy(order.p);else b.charge=0;}
     else if(b.bound||b.stun>0||safeTime>0||b.energy<12||b.p.distanceToSquared(feet)>(b.subject==='siege'?68:Math.max(52,b.spec.range+7))**2){
       b.subject='';b.charge=0;b.stomp=false;
     }else if(!b.subject&&b.cooldown<=0){
       b.subject=pick(b,eyePoint);if(!b.subject)b.cooldown=.68;
       b.pattern='bolt';b.zone=0;b.lockAt=b.kind==='drone'?.75:b.kind==='soldier'?.57:.49;
       if(b.subject==='player'&&event){
         b.aim.copy(eyePoint);
         const aspect=knowsView?delta.subVectors(b.p,eyePoint).normalize().dot(lastView):1;
         const master=b.kind==='gunship';
         const rupture=(master&&b.cycles%2===1||b.kind==='tank'&&b.cycles%2===0);
         // A blind-side source fires a visible ranging shot into the nearby
         // street. This initial line is offset, never a hidden direct hit.
         if(aspect<.02){
           const offset=side.crossVectors(upAxis,lastView).normalize().multiplyScalar(b.n%2?3.7:-3.7);
           b.aim.addScaledVector(lastView,4.8).add(offset);b.aim.y=Math.max(feet.y-.08,-.6);
           b.pattern='warning';b.lockAt=0;
         }else if(rupture&&ports.stomp){
           const y=supportAt(feet.x,feet.z,feet.y,.48,1.48);
           if(y!==undefined&&Math.abs(y-feet.y)<1.32){
             b.pattern='rupture';b.aim.set(feet.x,y+.06,feet.z);b.zone=master?4.65:3.45;
           }
         }else if(master||b.kind==='heavyDrone'&&b.cycles%2===1)b.pattern='crossfire';
         else if(b.kind==='robot')b.pattern='scour';
       }
       b.stomp=b.pattern!=='warning'&&!!ports.stomp&&b.kind==='mech'&&b.grounded&&b.subject==='player'&&Math.hypot(feet.x-b.p.x,feet.z-b.p.z)<6.8&&Math.abs(feet.y-b.groundY)<2.2;
     }
     if(!b.allied&&b.subject&&(!track(b,eyePoint)||b.aim.distanceToSquared(b.p)>(b.subject==='siege'||b.subject==='road'?58:b.profile?b.spec.range+3:32)**2)){
       b.subject='';b.charge=0;b.stomp=false;b.cooldown=.46;
     }
     if(!b.subject)b.aim.copy(eyePoint);
     delta.copy(b.aim).sub(b.p);
     const walking=b.grounded&&!b.subject&&length(b.v)>.35;
     const heading=walking?Math.atan2(b.v.x,b.v.z):Math.atan2(delta.x,delta.z),dy=heading-b.yaw;
     b.yaw+=Math.atan2(Math.sin(dy),Math.cos(dy))*(1-Math.exp(-dt*7.4));
     if(b.subject){
       const windup=b.pattern==='rupture'?2.46:b.stomp?1.75:b.subject==='player'?1.42:2.17;
       const minimum=b.pattern==='rupture'?1.84:b.stomp?1.24:b.spec.heavy?1.12:.89;
       b.charge=Math.min(1,b.charge+dt/Math.max(minimum,windup*(b.profile?.charge??1)*b.spec.charge));
     }
     const pitch=clamp(Math.atan2(delta.y+.21,Math.max(.001,length(delta))),-1.38,1.38);
     const pose={health:b.hp/b.maxHp,charge:b.charge,hit:b.hit,stasis:false,thrust:clamp(b.speed/Math.max(1,b.spec.speed),0,1),bank:b.spec.ground?0:clamp(-b.v.x*.055,-.42,.42),pitch,dead:false,speed:b.speed,moving:b.grounded&&b.speed>.27,
       exposed:b.exposed>0,guarded:heavyGuard(b)&&b.exposed<=0,stomp:b.stomp};
     positionArt(b);b.art.update(dt,pose);
     syncArt(b);
     // Consume the actual animated foot plant, after the real swept
     // movement was applied to its root. Independent source ray confirms
     // the road exactly beneath that boot; no synthetic timed footsteps.
     for(let contacts=0;contacts<2&&b.art.stepContact(foot);contacts++){
       if(!b.grounded||b.speed<=.28||!ports.footstep)continue;
       const y=supportAt(foot.x,foot.z,b.groundY,.72,.95);
       if(y===undefined||Math.abs(foot.y-y)>.28||Math.abs(y-b.groundY)>.30)continue;
       foot.y=y;ports.footstep(b.id,b.kind,foot,b.kind==='mech'?1:b.kind==='robot'?.64:.43);
     }
     if(!b.subject)continue;
     b.art.muzzle(b.muzzle);
     if(b.allied){
       if(order&&b.cooldown<=0&&b.charge>=.29){
         const d=order.p.clone().sub(b.muzzle),span=d.length();
         if(span>.01&&span<40&&(ports.clip(b.muzzle,d.normalize(),span)??span)>=span-.3){
           ports.friendlyFire?.(b.muzzle,d);b.shots++;b.cooldown=.55;b.charge=0;
         }else b.cooldown=.15;
       }
       continue;
     }
     if(b.charge>.12&&Math.floor((b.age-dt)*4)!==Math.floor(b.age*4))ports.threat?.(b.muzzle,b.spec.heavy?.94:.68);
     if(b.charge<1)continue;
     const dir=b.aim.clone().sub(b.muzzle).normalize();
     if(b.pattern==='rupture'&&ports.stomp){
       const y=supportAt(b.aim.x,b.aim.z,b.aim.y,.48,1.2);
       const len=b.aim.distanceTo(b.muzzle),wall=ports.clip(b.muzzle,dir,len+.1);
       if(y!==undefined&&Math.abs(y-b.aim.y)<.38&&(wall===undefined||wall>=len-.36)){
         const strike=b.aim.clone();strike.y=y;
         ports.stomp(b.id,strike,b.zone,b.kind==='tank'?.69:.90,b.kind);
         eventFlash(b,'shot',b.muzzle,dir,1);b.shots++;flights++;b.energy-=16;b.exposed=2.45;
       }
       b.subject='';b.zone=b.charge=0;b.cycles++;b.cooldown=b.kind==='tank'?4.2:3.12;continue;
     }
     if(b.stomp){
       // This fantasy contact is earned only from the actually supported
       // giant machine's charged footfall. A flying/evading player can
       // leave before it releases; root routes real scenery/contact events.
       const y=supportAt(b.p.x,b.p.z,b.groundY,.68,.80);
       if(y!==undefined&&Math.abs(y-b.groundY)<.16&&b.grounded){
         const strike=foot.set(b.p.x,y,b.p.z);
         ports.stomp?.(b.id,strike.clone(),5.8,.85);eventFlash(b,'shot',strike,down,1);
         b.shots++;flights++;b.cycles++;b.energy=Math.max(0,b.energy-16);b.exposed=2.35;
         b.charge=0;b.cooldown=5.1*b.spec.cadence;b.subject='';b.stomp=false;continue;
       }
       b.charge=0;b.cooldown=.65;b.subject='';b.stomp=false;continue;
     }
     if(b.subject==='siege'||b.subject==='road'){const len=b.aim.distanceTo(b.muzzle),contact=ports.clip(b.muzzle,dir,len+2);if(contact===undefined||!Number.isFinite(contact)||contact<len-3.5||contact>len+1.8){b.charge=0;b.subject='';b.cooldown=.35;b.cycles++;continue}}
     // A visible avatar may duck behind cover while charging. Ordinary
     // fiction projectiles originate from the real visible emitter, and
     // that source-to-target corridor remains authoritative.
     if(b.subject==='player'&&b.pattern!=='warning'&&!ports.visible(b.muzzle,b.aim,'player')){b.charge=0;b.subject='';b.cooldown=.32;continue;}
     const heavy=b.subject==='siege'||b.subject==='road'||b.spec.heavy;
     const discharge=(direction:V)=>{ports.fire(b.id,b.muzzle.clone(),direction,heavy,b.kind);b.shots++;flights++};
     // Diverging, finite orbs leave navigable gaps and are all eligible for
     // guard, absorption and stasis through the normal swept projectile path.
     if(b.pattern==='crossfire'||b.pattern==='scour'){
       side.crossVectors(dir,upAxis).normalize();
       if(side.lengthSq()<.01)side.set(1,0,0);
       const half=b.pattern==='scour'?.084:b.phaseIndex===3?.19:.156;
       for(const s of [-1,1])discharge(dir.clone().addScaledVector(side,s*half).normalize());
       if(b.kind==='gunship'&&b.phaseIndex>1)discharge(dir);
     }else discharge(dir);
     eventFlash(b,'shot',b.muzzle,dir,b.spec.heavy?1:.5);
     b.cycles++;b.charge=0;b.energy-=12;
     if(heavyGuard(b))b.exposed=b.kind==='gunship'?2.65:1.9;
     b.cooldown=(b.subject==='player'?3.46+(b.n%3)*.38:4.6)*(b.profile?.charge??1)*b.spec.cadence;
     if(b.kind==='gunship')b.cooldown=[0,3.65,3.1,2.64][b.phaseIndex];b.subject='';
   }
   // Update retirees first; incoming visible actors always respect the
   // negotiated active + corpse budget, even after simultaneous defeats.
   if(event){
     for(const body of aftermath){body.deathAge+=dt;fallStep(body,dt);}
     aftermath=aftermath.filter(body=>body.fall);
     retireCorpses();feedReserves();
   }
 }
 function recover(){safeTime=9;release();for(const b of bots){b.subject='';b.stomp=false;b.charge=b.anger=0;b.cooldown=Math.max(2,b.cooldown)}}
 const state=()=>{const active=bots.filter(live).map(b=>b.id),queued=queue.map(i=>assignedIds[i]);return {pressure:enabledNow(),retired:retired.slice(),deaths,flights,held:bound?.id,safeTime,encounter:event?{
     key:event.key,ids:[...assignedIds],defeated:[...defeated],unplaced:[...blocked].map(i=>assignedIds[i]),active,activeIds:active,queued,reserved:queued,
     falling:[...expedition.filter(b=>b.hp<=0&&b.fall).map(b=>b.id),...aftermath.map(b=>b.id)],
     crashing:expedition.filter(b=>b.hp<=0&&b.crash>0&&b.art.root.visible).map(b=>b.id),
     reserveRemaining:queue.length,activeCap,corpseCap:activeCap>=8?1:PATROL_CORPSE_CAP,reinforcements,spawnedCount:assignedIds.length-queue.length,lastDeployment}:null,units:bots.filter(b=>b.art.root.visible).map(b=>({
    allied:b.allied,id:b.id,kind:b.kind,p:b.p.toArray(),position:b.p.toArray(),aimCenter:b.p.toArray(),rootPosition:b.art.root.position.toArray(),half:b.half.toArray(),
    v:b.v.toArray(),speed:b.speed,hp:b.hp,maxHp:b.maxHp,role:b.profile?.role,energy:b.energy,charge:b.charge,shooting:b.subject,aim:b.aim.toArray(),muzzle:b.muzzle.toArray(),
    shots:b.shots,pattern:b.pattern,phaseIndex:b.phaseIndex,telegraph:b.zone,criticalHits:b.criticalHits,core:weakPoint(b).toArray(),bound:b.bound,stun:b.stun>0,fall:b.fall,stasis:b.frozen,frozen:b.frozen,crash:b.crash>0,airborne:!b.grounded,grounded:b.grounded,phase:phase(b),exposed:b.exposed,stomp:b.stomp,
    reinforcement:b.reinforcement,spawnedAt:b.spawnedAt}))}};
 // Keep real position references. Six small live entries, no high-level
 // state clone / transient visual effect used as a sound source.
 const audioSources=()=>bots.filter(live).map(b=>({id:b.id,archetype:b.kind,position:b.p,speed:b.speed,hp:b.hp,charge:b.charge,airborne:!b.grounded,frozen:b.frozen,explicitSteps:!!ports.footstep}));
 return {banish,commandUnit,squadSize,locked:()=>order?.p,step,reset,recover,state,raycast,damage,grip,release,siphonLock,drain,setPressure,setEncounter,
   audioSources,units:()=>bots,dispose(){for(const b of [...ambient,...expedition])b.art.dispose()}};
}
export type PatrolAir=ReturnType<typeof createAirspace>;
