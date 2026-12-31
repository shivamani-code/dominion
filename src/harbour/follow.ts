import {MathUtils,Quaternion,Vector3} from 'three';

/** Critically damped boom in the moving eye frame. Rotation is supplied
 * by pointer input, never filtered. A hard obstruction consumes the
 * outward velocity so a thin post cannot produce a rebound. */
export function followArm(){
 const velocity=new Vector3(),error=new Vector3(),rate=new Vector3(),start=new Vector3();
 const offset=new Vector3(),candidate=new Vector3(),best=new Vector3(),delta=new Vector3();
 const axes=[0,1,2,3,4,5] as const;
 let recovery=0;
 const clear=()=>{velocity.setScalar(0);recovery=0};
 function rotate(yaw:Quaternion,pitch:Quaternion){
  velocity.applyQuaternion(yaw).applyQuaternion(pitch)
 }
 function step(lens:Vector3,goal:Vector3,dt:number,inward:boolean,boost:boolean){
  if(dt<=0)return;
  recovery=Math.max(0,recovery-dt);
  const w=inward?21:boost?12:14-5*MathUtils.smoothstep(recovery,0,.32);
  const decay=Math.exp(-w*dt);
  start.copy(lens);error.subVectors(lens,goal);
  rate.copy(velocity).addScaledVector(error,w);
  lens.copy(goal).addScaledVector(error,decay).addScaledVector(rate,dt*decay);
  velocity.addScaledVector(rate,-w*dt).multiplyScalar(decay);
  // Shoulder flips are bounded even when the alternate pose is far away.
  const cap=(inward?Math.min(16,9+2.8*error.length()):6)*dt;
  if(lens.distanceToSquared(start)>cap*cap){
   lens.sub(start).setLength(cap).add(start);velocity.clampLength(0,cap/dt)
  }
 }
 function clipped(){velocity.setScalar(0);recovery=.32}
 // When a moving edge cuts the middle of the arm, a very short shift
 // normal to the edge often preserves the full shot. Check every candidate
 // against the same collision sources as the eye, never blend through them.
 function slide(lens:Vector3,eye:Vector3,right:Vector3,travel:Vector3,safe:number,
    clearance:(target:Vector3,hard?:boolean)=>number){
  const span=lens.distanceTo(eye);
  const cut=span-safe;
  delta.subVectors(lens,eye);
  best.copy(eye).addScaledVector(delta,safe/span);
  if(cut>.16&&Math.abs(travel.y)<.072){
   const side=travel.dot(right)>0?-1:1;
   const up=travel.y>.065?-1:1;
   for(const axis of axes){
    const radius=axis<3 ? .095 : .22;
    if(radius>=cut)break;
    if(axis%3===0)offset.set(0,radius*up,0);
    else offset.copy(right).multiplyScalar((axis%3===1?1:-1)*radius*side);
    candidate.copy(lens).add(offset);
    const length=candidate.distanceTo(eye);
    if(length<.65||Math.abs(candidate.y-eye.y)>1.6)continue;
    const reach=clearance(candidate,true);
    if(reach<length-.003)continue;
    best.copy(candidate);
    break
   }
  }
  lens.copy(best);clipped()
 }
 return {step,rotate,clear,clipped,slide}
}

/** Filter the complete visual lens once after motion, armor, terrain and
 * collapse envelopes have been combined. Leave the center aim ray alone. */
export function opticalDamper(){
 let fov=0,roll=0;
 function clear(){fov=roll=0}
 function step(f:number,r:number,dt:number){
  const t=MathUtils.clamp(dt,0,.05);
  fov+=MathUtils.clamp((f-fov)*-Math.expm1(-14*t),-24*t,24*t);
  roll+=MathUtils.clamp((r-roll)*-Math.expm1(-17*t),-6*t,6*t)
 }
 return {step,clear,get fov(){return fov},get roll(){return roll}}
}
