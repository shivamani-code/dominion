import {createBattlePressure} from './battle-pressure.ts';
/** Real environmental reaction routing, deliberately separate from visual cast
 * cues. Actor paths remain the source sidewalk and vehicle lanes. */
export type CityPoint={x:number;y:number;z:number};
export type CityImpact={position:CityPoint;kind:'release'|'contact';energy:number;size:number;fractured?:boolean;groundedContact?:boolean;
 source?:{id:string;structural:boolean;cause?:'direct'|'lost-support'|'field'|'impact';proxyMass?:number;releaseSpeed?:number};
 contact?:{phase?:'impact'|'settling';force?:number;speed?:number;grounded?:boolean}};
export type CityAlert={point:CityPoint;strength:number;radius:number;urgency?:'hostile'};
export type CityWarning={point:CityPoint;strength:number;actor:string};
export type CityAck={count:number;warning?:CityWarning};
const finite=(p:CityPoint)=>[p.x,p.y,p.z].every(Number.isFinite);
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const distance=(a:CityPoint,b:CityPoint)=>Math.hypot(a.x-b.x,a.z-b.z);
export function classifyCityImpact(e:CityImpact):number{
 if(!finite(e.position)||!Number.isFinite(e.energy)||!Number.isFinite(e.size)||e.energy<.075||e.size<.28||e.contact?.phase==='settling')return 0;
 const eN=clamp(e.energy,0,1),size=clamp(e.size,.28,8);
 // Solver strength is normalized, NOT raw Newtons. Source-body size gives a
 // moderate context adjustment; distant high-level releases sound less local.
 let strength=eN*Math.sqrt(size/1.65)*1.15;
 if(e.kind==='release'){
   if(e.source?.cause==='lost-support'&&e.source.structural)strength=Math.max(strength,Math.min(.58,.19+size*.065));
   strength*=1-.30*clamp((e.position.y-3)/22,0,1);
 }else if(e.groundedContact||e.contact?.grounded)strength*=1.12;
 if(!e.fractured&&e.source?.structural===false&&size<.65)strength*=.68;
 return strength>=.19?clamp(strength,0,1):0;
}
type Pulse={point:CityPoint;strength:number;kind:CityImpact['kind']|'hostile-shot'|'hostile-contact'|'hostile-crash';sourceId?:string};
type Sent=Pulse&{time:number};
/** One short coalescing window preserves the strongest actual cluster event,
 * avoids independent glass/roof specks making synthetic citywide panic. */
export function createCityReactionDirector(pedestrian:(v:CityAlert)=>number,traffic:(v:CityAlert)=>CityAck,warning:(v:CityWarning)=>void){
 const alarm=createBattlePressure();
 let time=0,nextFlush=0,lastWarning=-10;
 const pending:Pulse[]=[],recent:Sent[]=[];
 const counts={received:0,belowThreshold:0,coalesced:0,suppressed:0,pulses:0,pedestrians:0,traffic:0,warnings:0,hostileShots:0,hostileContacts:0,hostileCrashes:0,immediate:0,highAltitudeSkipped:0};
 function deliver(p:Pulse,hostile:boolean){
   alarm.pulse(p.kind==='hostile-shot'?'shot':p.kind==='hostile-crash'?'wreck':p.kind==='release'?'collapse':'contact',p.point,p.strength);
   recent.push({...p,time});if(recent.length>48)recent.shift();counts.pulses++;
   const crash=p.kind==='hostile-crash',peopleRadius=(hostile?6.7:5.3)+7.9*p.strength+(crash?2.4:0),trafficRadius=(hostile?6.0:4.6)+5.8*p.strength+(crash?2.0:0);
   const urgency=hostile?'hostile' as const:undefined;
   counts.pedestrians+=pedestrian({point:p.point,strength:p.strength,radius:peopleRadius,urgency});
   const ack=traffic({point:p.point,strength:p.strength,radius:trafficRadius,urgency});counts.traffic+=ack.count;
   if(ack.warning&&time-lastWarning>2.6){lastWarning=time;counts.warnings++;warning(ack.warning);}
 }
 function immediate(p:Pulse){
   // Duplicate shots/contacts do not retrigger a new panic at every impact particle.
   if(recent.some(q=>q.kind===p.kind&&time-q.time<.55&&distance(q.point,p.point)<3.8&&p.strength<=q.strength+.18)){counts.suppressed++;return false;}
   counts.immediate++;deliver(p,true);return true;
 }
 /** A real discharge from a nearby fictional aircraft, not an imaginary
  * soldier or damage event. Alert people under the source and/or the local
  * ground direction; actual impacts alone are permitted to change HP. */
 function hostileShot(origin:CityPoint,direction:CityPoint){
   if(!finite(origin)||!finite(direction))return false;
   const l=Math.hypot(direction.x,direction.y,direction.z);if(l<.001)return false;
   counts.hostileShots++;
   const sourceY=Math.max(0,origin.y);
   if(sourceY>24){counts.highAltitudeSkipped++;return false;}
   const dy=direction.y/l,t=dy<-.18?Math.max(0,(sourceY-.9)/-dy):0;
   // Only the nearby path audible/visible from street level; no citywide alarm
   // for a high-altitude shot or a shot aimed away from the neighborhood.
   if(sourceY>15&&(t===0||t>22)){counts.highAltitudeSkipped++;return false;}
   const reach=Math.min(12,t),point={x:origin.x+direction.x/l*reach*.67,y:Math.min(sourceY,3),z:origin.z+direction.z/l*reach*.67};
   const strength=clamp(.91-sourceY*.014,.48,.90);
   return immediate({point,strength,kind:'hostile-shot'});
 }
 function hostileContact(point:CityPoint,strength=1,kind:'contact'|'crash'='contact'){
   if(!finite(point)||!Number.isFinite(strength)||strength<=0)return false;
   if(point.y>16){counts.highAltitudeSkipped++;return false;}
   if(kind==='crash')counts.hostileCrashes++;else counts.hostileContacts++;
   return immediate({point:{...point},strength:clamp(strength*.54+.43-point.y*.012,.38,1),kind:kind==='crash'?'hostile-crash':'hostile-contact'});
 }
 function impact(e:CityImpact){
   counts.received++;const strength=classifyCityImpact(e);
   if(!strength){counts.belowThreshold++;return false;}
   const p:Pulse={point:{...e.position},strength,kind:e.kind,sourceId:e.source?.id};
   const old=pending.findIndex(q=>distance(p.point,q.point)<4.6||(p.sourceId!==undefined&&p.sourceId===q.sourceId&&distance(p.point,q.point)<8));
   if(old>=0){if(p.strength>pending[old].strength)pending[old]=p;counts.coalesced++;return true}
   if(pending.length>=24){
     const weak=pending.reduce((i,q,j)=>q.strength<pending[i].strength?j:i,0);
     if(p.strength>pending[weak].strength)pending[weak]=p;counts.coalesced++;return false;
   }
   pending.push(p);if(pending.length===1)nextFlush=time+.12;
   return true;
 }
 function step(dt:number){
   if(!(dt>0))return;time+=Math.min(.10,dt);alarm.step(dt);
   for(let i=recent.length-1;i>=0;i--)if(time-recent[i].time>3)recent.splice(i,1);
   if(!pending.length||time<nextFlush)return;
   pending.sort((a,b)=>b.strength-a.strength);
   for(const p of pending){
     const duplicate=recent.some(q=>time-q.time<1.45&&distance(q.point,p.point)<5.2&&p.strength<=q.strength+.22);
     if(duplicate){counts.suppressed++;continue;}
     deliver(p,false);
   }
   pending.length=0;
 }
 function reset(){alarm.reset();time=nextFlush=0;lastWarning=-10;pending.length=recent.length=0;for(const k of Object.keys(counts) as (keyof typeof counts)[])counts[k]=0;}
 return {alarm,impact,hostileShot,hostileContact,step,reset,stats:()=>({alarm:alarm.stats(),time,...counts,pending:pending.length,recent:recent.length,mode:'actual solver release/contact and real hostile discharge/contact; no HP side effect'})};
}

