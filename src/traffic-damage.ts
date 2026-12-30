import * as T from 'three';
import {OBB} from 'three/addons/math/OBB.js';
import {closestCityBoundPoint,createCityDamageLedger,cityDamageStrength,noCityDamage,raycastCityBounds,validCityDamage} from './city-damage.ts';
import type {CityDamageEvent,CityDamageTransition,CityDamageResult,CityDamageReachable,CityDamagePoint,CityRayHit,CityDamageBounds} from './city-damage.ts';
import type {DynamicSourceDebris} from './source-collision';
import type {createTrafficSimulation} from './traffic-sim.ts';
type Sim=ReturnType<typeof createTrafficSimulation>;
type Pose={position:T.Vector3;rotation:T.Quaternion};
const clamp=T.MathUtils.clamp;
const xyz=(p:T.Vector3):CityDamagePoint=>({x:p.x,y:p.y,z:p.z});
const v=(p:CityDamagePoint)=>new T.Vector3(p.x,p.y,p.z);
/** Fictional vehicle gameplay durability. The exact same authored car query
 * hull used by movement, ray contact and rendering is authoritative. No
 * speculative proximity-to-cast damage, and disabled cars stay obstacles. */
export function createTrafficDamageController(sim:Sim,bodies:readonly DynamicSourceDebris[],onHit:(hit:CityDamageTransition)=>void=()=>{}){
 const ledger=createCityDamageLedger(),byId=new Map(bodies.map((b,i)=>[b.id,i]));
 const history=new Map<string,Pose>(),previousCars=bodies.map(b=>({position:b.position.clone(),rotation:b.rotation.clone()}));
 const pairCooldown=new Map<string,number>();let touching=new Set<string>(),internalSequence='',serial=0,contacts=0,rejected=0;
 const pending:CityDamageTransition[]=[];const recent:CityDamageTransition[]=[];
 const bounds=(i:number):CityDamageBounds=>({center:bodies[i].position,half:bodies[i].half,rotation:bodies[i].rotation});
 function raycast(origin:CityDamagePoint,direction:CityDamagePoint,maxDistance:number):CityRayHit|undefined{
  let nearest:CityRayHit|undefined;
  for(let i=0;i<bodies.length;i++){
   const hit=raycastCityBounds(bodies[i].id,'metal',origin,direction,nearest?.distance??maxDistance,bounds(i));
   if(hit&&(!nearest||hit.distance<nearest.distance))nearest=hit;
  }return nearest;
 }
 function damage(event:CityDamageEvent,reachable?:CityDamageReachable):CityDamageResult{
  if(!validCityDamage(event)){rejected++;return noCityDamage()}
  // Only our measured actual source OBB sweep is a vehicle debris contact;
  // city noise/release alerts do not become a second damaging callback.
  if(event.kind==='debris'&&event.sequence!==internalSequence){rejected++;return noCityDamage()}
  const result=noCityDamage();const indices=event.targetId!==undefined?[byId.get(event.targetId)??-1]:bodies.map((_,i)=>i);
  for(const i of indices){
   if(i<0)continue;const c=sim.cars[i],b=bounds(i);if(c.damageState==='disabled')continue;
   const strength=cityDamageStrength(event,c.id,b);if(strength<=0)continue;
   const point=closestCityBoundPoint(event.point,b);
   if(event.kind==='area'&&reachable&&!reachable(point,c.id))continue;
   if(!ledger.accept(c.id,event,sim.clock()))continue;
   // Tunable game HP only. Repeated charge ticks affect one resolved car,
   // and a strong confirmed virtual area strike can disable it outright.
   const points=(event.kind==='direct'?(event.sourceId?.startsWith('interceptor:')?100:76):event.kind==='area'?112:84)*strength;
   const local=v(point).sub(bodies[i].position).applyQuaternion(bodies[i].rotation.clone().invert());
   const bit=(local.x>=0?0:2)+(local.y>=0?1:0);
   const lamps=points>=20||c.hp-points<70?1<<bit:0;
   const hit=sim.damageById(c.id,points,event.kind,lamps);if(!hit)continue;
   const transition:CityDamageTransition={id:c.id,actor:'vehicle',state:hit.state==='intact'?'hit':hit.state,previousState:hit.previousState,hp:hit.hp,damage:hit.damage,
    point,strength,kind:event.kind,sequence:event.sequence,sourceId:event.sourceId,direction:event.direction,normal:event.normal,material:'metal'};
   result.hitIds.push(c.id);result.hits.push(transition);onHit(transition);recent.push(transition);if(recent.length>16)recent.shift();
  }return result;
 }
 const carOBB=new OBB(),debrisOBB=new OBB(),matrix=new T.Matrix4(),carQ=new T.Quaternion(),pieceQ=new T.Quaternion(),carPos=new T.Vector3(),piecePos=new T.Vector3(),pieceDelta=new T.Vector3(),carDelta=new T.Vector3(),relative=new T.Vector3(),contactDir=new T.Vector3();
 function fill(obb:OBB,pos:T.Vector3,rot:T.Quaternion,half:T.Vector3){obb.center.copy(pos);obb.halfSize.copy(half);obb.rotation.setFromMatrix4(matrix.makeRotationFromQuaternion(rot));}
 /** Measured swept source proxy against the same car query body. A static
  * source resting nearby never causes damage. First sample establishes
  * identity; after an overlap the pair must separate before a new hit.
  * No actual solver forces are invented for these kinematic actors. */
 function stepDebris(dt:number,debris:readonly DynamicSourceDebris[]){
  if(!(dt>0)||!Number.isFinite(dt))return;dt=Math.min(.05,dt);
  const now=sim.clock(),nextTouching=new Set<string>(),present=new Set<string>();
  for(const piece of debris){
   present.add(piece.id);const prev=history.get(piece.id);if(!prev)continue;
   pieceDelta.subVectors(piece.position,prev.position);
   // Reset/streamed discontinuities are not traversed physical contact.
   if(pieceDelta.lengthSq()>16)continue;
   const pieceSize=piece.half.length()+pieceDelta.length()+.12;
   for(let i=0;i<bodies.length;i++){
    const b=bodies[i],old=previousCars[i],c=sim.cars[i];if(c.damageState==='disabled')continue;
    carDelta.subVectors(b.position,old.position);if(carDelta.lengthSq()>4)continue;relative.copy(pieceDelta).sub(carDelta);
    const extent=pieceSize+b.half.length()+carDelta.length();
    if(piece.position.distanceToSquared(b.position)>extent*extent)continue;
    const pair=piece.id+'\0'+b.id;
    const travel=relative.length(),motion=prev.rotation.angleTo(piece.rotation);
    if(travel<.001&&motion<.003&&!touching.has(pair))continue;
    // Both actual poses are interpolated; subdivision is bounded for this
    // fixed-step game, and never expands a magic damage radius.
    const n=Math.ceil(clamp(Math.max(2,travel/.14,motion/.12),2,7));
    let overlap=false,impactPoint:CityDamagePoint|undefined;
    for(let k=0;k<=n;k++){
      const f=k/n;carPos.copy(old.position).lerp(b.position,f);piecePos.copy(prev.position).lerp(piece.position,f);
      carQ.copy(old.rotation).slerp(b.rotation,f);pieceQ.copy(prev.rotation).slerp(piece.rotation,f);
      fill(carOBB,carPos,carQ,b.half);fill(debrisOBB,piecePos,pieceQ,piece.half);
      if(!carOBB.intersectsOBB(debrisOBB))continue;
      overlap=true;impactPoint=closestCityBoundPoint(xyz(piecePos),bounds(i));break;
    }
    if(!overlap)continue;nextTouching.add(pair);
    if(touching.has(pair)||now-(pairCooldown.get(pair)??-100)<.46)continue;
    const speed=travel/dt;if(speed<.72&&motion/dt<1.05)continue;
    // A game-balance strength from observed movement and existing proxy
    // extent only. No real-world energy, vehicle or explosive model.
    const strength=clamp(.12+.058*speed+.09*Math.min(2.6,pieceSize),.14,.96);
    contactDir.copy(relative);if(contactDir.lengthSq()<1e-8)contactDir.subVectors(b.position,piece.position);if(contactDir.lengthSq()>1e-8)contactDir.normalize();else contactDir.set(0,1,0);
    const sequence='actual-car-debris:'+ ++serial;
    internalSequence=sequence;const event:CityDamageEvent={kind:'debris',targetId:b.id,point:impactPoint!,radius:.04,strength,direction:xyz(contactDir),sourceId:piece.id,sequence};
    const result=damage(event);internalSequence='';
    if(result.hits.length){contacts+=result.hits.length;pairCooldown.set(pair,now);pending.push(...result.hits);if(pending.length>48)pending.splice(0,pending.length-48);}
   }
  }
  touching=nextTouching;
  for(const piece of debris){const old=history.get(piece.id);if(old){old.position.copy(piece.position);old.rotation.copy(piece.rotation)}else history.set(piece.id,{position:piece.position.clone(),rotation:piece.rotation.clone()});}
  for(const id of history.keys())if(!present.has(id))history.delete(id);
  for(const [key,t]of pairCooldown)if(now-t>3.2)pairCooldown.delete(key);
  for(let i=0;i<bodies.length;i++){previousCars[i].position.copy(bodies[i].position);previousCars[i].rotation.copy(bodies[i].rotation);}
 }
 function reset(){history.clear();touching.clear();pairCooldown.clear();ledger.reset();pending.length=recent.length=0;serial=contacts=rejected=0;internalSequence='';for(let i=0;i<bodies.length;i++){previousCars[i].position.copy(bodies[i].position);previousCars[i].rotation.copy(bodies[i].rotation)}}
 return {damage,raycast,stepDebris,reset,drainDamageEvents:()=>pending.splice(0),damageStats:()=>({...sim.damageStats(),verifiedDebrisContacts:contacts,rejectedEvents:rejected,ledger:ledger.stats(),recent:recent.slice(),queryMode:'same oriented visible traffic-body proxy, measured swept source contacts'})};
}
