import {Vector3,MathUtils} from 'three';

type Mode='free'|'surge'|'bind'|'fall';
type Motion={
  base:Vector3;
  translate:(x:number,z:number)=>void;
  ground:(at:Vector3)=>number|undefined;
  clearance:(at:Vector3)=>number;
  interrupt:()=>void;
  impulse:(direction:Vector3,speed:number)=>void;
};
// One physical machine, shared by the encounter, casting rays and camera.
// Take over its existing position only while the restraint is active. Frozen
// time is managed outside this layer, so stasis can suspend a fall too.
export function createMachineRestraint(m:Motion){
 const goal=new Vector3(),delta=new Vector3(),prev=new Vector3(),base=m.base;
 let mode:Mode='free',floor=0,speed=0,remain=0,age=0,acquired=0,peak=0;
 const acquire=(kind:'bind'|'surge')=>{
   if(mode==='free'){floor=base.y;speed=0}
   if(mode!==kind){m.interrupt();acquired++;age=0}
   mode=kind;
 };
 function snare(seconds:number){
   if(mode==='bind')return;
   acquire('surge');remain=seconds;
   goal.copy(base);goal.y=floor+1.58;
 }
 function grip(center:Vector3,contact:boolean){
   if(mode!=='bind'&&!contact)return false;
   acquire('bind');remain=.22;goal.copy(center);goal.y-=1.1;
   return true;
 }
 function release(aim?:Vector3,directed=false){
   if(mode!=='bind')return;
   if(aim)m.impulse(aim,directed?19:10);
   mode='fall';remain=0;
   speed=Math.min(1.45,speed*.48);
 }
 function advance(dt:number){
   if(mode==='free')return false;
   age+=dt;remain-=dt;
   if(remain<=0)mode='fall';
   if(mode==='bind'){
     delta.subVectors(goal,base);delta.y=0;
     delta.multiplyScalar(1-Math.exp(-3.5*dt)).clampLength(0,3.6*dt);
     if(delta.lengthSq()>.00001){
       prev.copy(base);m.translate(delta.x,delta.z);
       const ground=m.ground(base);
       if(ground===undefined||Math.abs(ground-floor)>.42)base.copy(prev);
       else floor=ground;
     }
   }
   if(mode==='fall')speed=Math.max(-8,speed-12*dt);
   else{
     // Damped acceleration preserves weight instead of snapping to the hand.
     const target=MathUtils.clamp(goal.y,floor+.42,floor+2.76);
     speed=MathUtils.clamp(speed+((target-base.y)*38-speed*10)*dt,-3.5,3.6);
   }
   const dy=speed*dt;
   if(dy>0){
     const allowed=Math.max(0,m.clearance(base)-.035);
     base.y+=Math.min(dy,allowed);
     if(allowed<dy)speed=0;
   }else base.y=Math.max(floor,base.y+dy);
   peak=Math.max(peak,base.y-floor);
   if(mode==='fall'&&base.y<=floor+.001){
     base.y=floor;mode='free';speed=remain=age=0;
   }
   return true;
 }
 function clear(land=false){
   if(land&&mode!=='free')base.y=floor;
   mode='free';speed=remain=age=acquired=peak=0;
 }
 const frame=()=>mode==='free'||mode==='fall'?undefined:{kind:mode,base,ground:floor,age};
 return {snare,grip,release,advance,clear,frame,stats:()=>({mode,age,acquired,height:mode==='free'?0:base.y-floor,peak,speed})};
}
