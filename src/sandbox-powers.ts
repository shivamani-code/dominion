import * as T from 'three';

/** Original DOMINION sandbox vocabulary. All amounts are fictional game units;
 * physical effects are delegated to the existing imported source-body solver. */
export type SandboxSlot=1|2|3|4|5;
export type FieldMode='pull'|'repel';
export type PhysicalField=(center:T.Vector3,direction:T.Vector3,mode:FieldMode,radius:number,strength:number,dt:number)=>{affected:number;released:number};
export interface SandboxTarget {point:T.Vector3;direction:T.Vector3;hit:boolean}
export const SANDBOX_POWERS=[
 {slot:1,name:'Bolt',full:1.05,baseCost:4,extraCost:15,cooldown:1.03,radius:5.4},
 {slot:2,name:'Rupture',full:.85,baseCost:9,extraCost:9,cooldown:1.3,radius:8.2},
 {slot:3,name:'Grasp',full:4,baseCost:4,extraCost:0,cooldown:.95,radius:7.5},
 {slot:4,name:'Ward',full:3,baseCost:8,extraCost:0,cooldown:2.8,radius:0},
 {slot:5,name:'Raze',full:1.35,baseCost:20,extraCost:14,cooldown:4.2,radius:5.2}
] as const;
const FIELD_STEP=1/12,MAX_REPEL_TICKS=3;
const clamp=T.MathUtils.clamp;
type BoltState={active:boolean;seconds:number;progress:number;released:number;casts:number;lastCost:number;lastRadius:number;lastImpulse:number};
type LastCast={slot:SandboxSlot;name:string;seconds:number;cost:number;released:number;affected:number;boltId?:number;
  target:number[]|null;targetHit:boolean;radius:number;strength:number;pending:boolean};
type Control={
 energy:()=>number;spend:(cost:number)=>boolean;
 bolt:{begin:()=>boolean;release:()=>boolean;cancel:()=>void;state:()=>BoltState;cooldown:()=>number};
 acquire:(range:number,fallback:number)=>SandboxTarget|null;
 prepare:()=>void;releasePose:()=>void;cancelPose:()=>void;
 blast:(point:T.Vector3,radius:number,impulse:number,direction?:T.Vector3)=>number;
 applyField?:PhysicalField;
 ward:(seconds:number,announce?:boolean)=>void;
 emit:(kind:string,point:T.Vector3,dir?:T.Vector3)=>void;
 self:(out:T.Vector3)=>T.Vector3;
 opponentEnabled:()=>boolean;
};
function saneCount(n:number){return Number.isFinite(n)?Math.max(0,Math.floor(n)):0}
const valid=(t:SandboxTarget|null):t is SandboxTarget=>!!t&&Number.isFinite(t.point.x+t.point.y+t.point.z+t.direction.x+t.direction.y+t.direction.z)&&t.direction.lengthSq()>1e-7;
function cloneTarget(t:SandboxTarget):SandboxTarget{return {point:t.point.clone(),direction:t.direction.clone().normalize(),hit:t.hit};}

/** Input state machine. Energy, cast counts and actual force applications are
 * separate. A preview/target marker does not cause damage. Each press owns one
 * hold, and only a successful release (or Ward activation) applies its action. */
export function createSandboxPowers(control:Control){
 let selected:SandboxSlot=2,active=false,seconds=0,target:SandboxTarget|null=null,holdCost=0,aimClock=0,fieldClock=0;
 let casts=0,fieldAffected=0,fieldReleased=0,fieldSteps=0,fieldBursts=0,affectedNow=0,localReleased=0,lastCast:LastCast|null=null;
 let fieldSessionAffected=0,fieldSessionReleased=0,lastPullSound=-10,fieldTotalTime=0;
 let repelTarget:SandboxTarget|null=null,repelTicks=0,repelClock=0,repelConfirmed=false;
 let repelCast:LastCast|null=null;
 const cooldowns=[0,0,0,0,0],castsByPower=[0,0,0,0,0],scratch=new T.Vector3();
 const current=()=>SANDBOX_POWERS[selected-1];
 const slotCooldown=()=>selected===1?control.bolt.cooldown():cooldowns[selected-1];
 const rawProgress=()=>selected===1?control.bolt.state().progress:clamp(seconds/current().full,0,1);
 const getTarget=(slot:SandboxSlot):SandboxTarget|null=>{
  const t=control.acquire(slot===5?37:slot===3?30:34,slot===5?14:12);
  if(!valid(t))return null;
  const copy=cloneTarget(t);
  // Gravity has an elevated center; the source pieces are attracted to a real
  // point in space instead of grinding every prop into a flat pavement plane.
  if(slot===3)copy.point.y+=1.2;
  return copy;
 };
 function spend(n:number){
   if(!Number.isFinite(n)||n<0||!control.spend(n))return false;
   holdCost+=n;return true;
 }
 function commit(slot:SandboxSlot,cost:number,radius:number,strength:number,released:number,affected:number,pending=false){
   const info=SANDBOX_POWERS[slot-1];casts++;castsByPower[slot-1]++;
   const record:LastCast={slot,name:info.name,seconds,cost,released,affected,target:target?.point.toArray()??null,targetHit:target?.hit??false,radius,strength,pending};
   lastCast=record;return record;
 }
 function clearRepel(){if(repelCast)repelCast.pending=false;repelTarget=null;repelTicks=0;repelClock=0;repelConfirmed=false;repelCast=null;}
 function cancel(clearCommitted=true){
   // Cancellation is not releasing a spell. Existing real body impulses are
   // left to the solver; only the user's remaining input/queued force is stopped.
   if(active){if(selected===1)control.bolt.cancel();else if(selected===4)control.ward(0);else control.cancelPose();}
   active=false;seconds=0;holdCost=0;target=null;fieldClock=aimClock=0;affectedNow=0;
   if(clearCommitted)clearRepel();
 }
 function select(slot:number){
   if(!Number.isInteger(slot)||slot<1||slot>5)return false;
   if(slot===selected)return true;
   if(active)cancel(false);
   selected=slot as SandboxSlot;return true;
 }
 function begin(){
   if(active||slotCooldown()>1e-5||control.energy()+1e-6<current().baseCost)return false;
   if(selected===3&&!control.applyField)return false;
   if(selected===1){if(!control.bolt.begin())return false;}
   else if(selected!==4){
     target=getTarget(selected);if(!target)return false;
   }
   active=true;seconds=0;holdCost=0;aimClock=0;fieldClock=0;affectedNow=0;
   fieldSessionAffected=fieldSessionReleased=0;fieldTotalTime=0;lastPullSound=-10;
   if(selected===3||selected===4){
     if(!spend(current().baseCost)){cancel(false);return false;}
   }
   if(selected===4){control.ward(.20,true);}
   else if(selected!==1){control.prepare();if(selected!==3)control.emit('chargeBegin',control.self(scratch),target?.direction);}
   return true;
 }
 function field(t:SandboxTarget,mode:FieldMode,dt:number,strength:number){
   if(!control.applyField)return {affected:0,released:0};
   const result=control.applyField(t.point,t.direction,mode,mode==='pull'?7.5:8.5,strength,dt);
   const affected=saneCount(result?.affected),released=saneCount(result?.released);
   fieldSteps++;fieldAffected+=affected;fieldReleased+=released;affectedNow=affected;localReleased+=released;
   return {affected,released};
 }
 function repelStep(){
   if(!repelTarget||repelTicks<=0){clearRepel();return;}
   const r=field(repelTarget,'repel',FIELD_STEP,30);
   if(repelCast){repelCast.affected+=r.affected;repelCast.released+=r.released;}
   if(!repelConfirmed&&(r.affected>0||r.released>0)){repelConfirmed=true;fieldBursts++;control.emit('gravityRelease',repelTarget.point,repelTarget.direction);}
   if(--repelTicks<=0)clearRepel();
 }
 function release(){
   if(!active)return false;
   const slot=selected,info=current();
   let success=false;
   if(slot===1){
     const b=control.bolt.state();seconds=b.seconds;
     success=control.bolt.release();
     if(success){const b=control.bolt.state();commit(slot,b.lastCost,b.lastRadius,b.lastImpulse,0,0,true).boltId=b.casts;}
   }else if(slot===3){
     if(target){
       control.releasePose();
       const actual=commit(slot,holdCost,7.5,26,fieldSessionReleased,fieldSessionAffected);
       cooldowns[slot-1]=info.cooldown;success=true;
       // A bounded finite outward force begins only after real pull activity.
       // A quick tap into empty space is not represented as successful capture.
       if(fieldSessionAffected>0||fieldSessionReleased>0){
         clearRepel();repelTarget=cloneTarget(target);repelTicks=MAX_REPEL_TICKS;repelClock=0;repelCast=actual;actual.pending=true;repelStep();
       }
     }else control.cancelPose();
   }else if(slot===4){
     control.ward(1.4+rawProgress()*.65);
     cooldowns[slot-1]=info.cooldown;commit(slot,holdCost,0,0,0,0);success=true;
   }else{
     // Aim is sampled again on pointer-up (not locked at initial press).
     target=getTarget(slot);
     if(target&&(slot!==5||target.hit)){
       const desired=rawProgress(),energyCap=info.extraCost===0?1:clamp((control.energy()-info.baseCost)/info.extraCost,0,1),
         amount=Math.min(desired,energyCap),smooth=amount*amount*(3-2*amount),cost=info.baseCost+info.extraCost*amount;
       if(spend(cost)){
         const radius=slot===2?T.MathUtils.lerp(4.1,8.2,smooth):T.MathUtils.lerp(3.1,5.2,smooth),
           strength=slot===2?T.MathUtils.lerp(11,27,smooth):T.MathUtils.lerp(20,52,smooth);
         // Rupture is radial; Raze is directional and the source solver
         // constrains authored assembly selection/support failure.
         const released=saneCount(control.blast(target.point,radius,strength,slot===5?target.direction:undefined));
         localReleased+=released;cooldowns[slot-1]=info.cooldown;
         control.releasePose();control.emit('chargeRelease',control.self(scratch),target.direction);
         control.emit(slot===2?'rupture':'raze',target.point,target.direction);
         commit(slot,holdCost,radius,strength,released,0);success=true;
       }
     }
     if(!success)control.cancelPose();
   }
   active=false;seconds=0;target=null;holdCost=0;aimClock=fieldClock=0;
   return success;
 }
 function update(dt:number){
   const d=clamp(Number.isFinite(dt)?dt:0,0,.125);
   for(let i=1;i<cooldowns.length;i++)cooldowns[i]=Math.max(0,cooldowns[i]-d);
   if(repelTarget&&repelTicks>0){repelClock+=d;while(repelTicks>0&&repelClock>=FIELD_STEP-1e-7){repelClock-=FIELD_STEP;repelStep();}}
   if(!active){if(!repelTarget)affectedNow=0;return;}
   if(selected===1){
     const b=control.bolt.state();if(!b.active){active=false;seconds=0;}else seconds=b.seconds;
     return;
   }
   const before=seconds;seconds=Math.min(current().full,seconds+d);
   const activeDt=Math.max(0,seconds-before);
   if(selected===4){
     // Immediate protective shield, finite held duration; no forced combat.
     if(activeDt>0&&spend(activeDt*5))control.ward(.16);else if(before>=current().full||control.energy()<.1)control.ward(0);
     return;
   }
   if((selected===2||selected===5)&&activeDt>0){
     aimClock+=activeDt;if(aimClock>=.10){aimClock=0;target=getTarget(selected);}
     return;
   }
   if(selected===3&&target&&activeDt>0){
     fieldTotalTime+=activeDt;fieldClock+=activeDt;
     while(fieldClock>=FIELD_STEP-1e-7){
       fieldClock-=FIELD_STEP;
       if(!spend(FIELD_STEP*10)){affectedNow=0;continue;}
       const strength=T.MathUtils.lerp(15,26,clamp(fieldTotalTime/.50,0,1)),r=field(target,'pull',FIELD_STEP,strength);
       if(r.affected>0||r.released>0){
         const first=fieldSessionAffected+fieldSessionReleased===0;
         fieldSessionAffected+=r.affected;fieldSessionReleased+=r.released;
         if(first){lastPullSound=fieldTotalTime;control.emit('gravityAcquire',target.point,target.direction);}
         else if(fieldTotalTime-lastPullSound>=.6){lastPullSound=fieldTotalTime;control.emit('gravityPull',target.point,target.direction);}
       }
     }
   }
 }
 function reset(){
   cancel();selected=2;casts=fieldAffected=fieldReleased=fieldSteps=fieldBursts=affectedNow=localReleased=0;lastCast=null;
   castsByPower.fill(0);cooldowns.fill(0);
   fieldSessionAffected=fieldSessionReleased=fieldTotalTime=0;lastPullSound=-10;
 }
 function state(){
   return {enabled:true,selected,name:current().name,active,progress:active?rawProgress():0,seconds,energy:control.energy(),
    cooldown:slotCooldown(),cooldowns:[control.bolt.cooldown(),...cooldowns.slice(1)],opponentEnabled:control.opponentEnabled(),
    fieldAvailable:!!control.applyField,fieldAffected,fieldReleased,fieldBursts,fieldSteps,affectedNow,
    released:localReleased+control.bolt.state().released,casts,castsByPower:[...castsByPower],
    target:target?.point.toArray()??null,targetHit:target?.hit??false,lastCast:lastCast?{...lastCast,target:lastCast.target?.slice()??null}:null};
 }
 function resolveBolt(id:number,point:T.Vector3|null,released:number){
   if(lastCast?.slot!==1||lastCast.boltId!==id)return;
   lastCast.pending=false;lastCast.targetHit=!!point;lastCast.target=point?.toArray()??null;lastCast.released=saneCount(released);
 }
 return {begin,release,select,cancel,update,reset,state,
   resolveBolt,
   draining:()=>active&&(selected===3||selected===4)&&seconds<current().full,
   targetVisual:()=>active&&target?{slot:selected,target,progress:rawProgress()}:null,
 };
}

