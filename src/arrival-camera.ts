import * as T from 'three';
export type ArrivalRay=(start:T.Vector3,direction:T.Vector3,length:number)=>number|undefined;
export const smooth=(x:number)=>{x=T.MathUtils.clamp(x,0,1);return x*x*x*(x*(x*6-15)+10)};
/** Real authored character and terrain, not a video or generated picture. */
export function arrivalPose(base:T.PerspectiveCamera,feet:T.Vector3,look:T.Vector3,t:number,ray:ArrivalRay,side:1|-1=1){
 const focus=feet.clone().add(new T.Vector3(0,1.22,0)),direction=new T.Vector3(look.x,0,look.z);if(direction.lengthSq()<.01)direction.set(0,0,-1);direction.normalize();
 const sideAxis=new T.Vector3().crossVectors(direction,new T.Vector3(0,1,0));
 const arc=smooth(t/.78),theta=Math.PI*arc+.56*(1-arc),r=T.MathUtils.lerp(2.52,4.75,arc);
 const offset=direction.multiplyScalar(Math.cos(theta)*r).addScaledVector(sideAxis,side*Math.sin(theta)*r);offset.y=T.MathUtils.lerp(.18,1.28,arc);
 const distance=offset.length(),hit=ray(focus,offset.clone().normalize(),distance+.18);
 // Reject narrow geometry rather than placing the lens inside a wall.
 if(hit!==undefined&&hit<distance+.16)offset.setLength(Math.max(.35,hit-.24));
 const cam=base.clone();cam.position.copy(focus).add(offset);cam.fov=T.MathUtils.lerp(48,base.fov,arc);cam.lookAt(focus);cam.updateMatrixWorld();
 const blend=smooth((t-.69)/.31);cam.position.lerp(base.position,blend);cam.quaternion.slerp(base.quaternion,blend);cam.fov=T.MathUtils.lerp(cam.fov,base.fov,blend);cam.zoom=T.MathUtils.lerp(1,base.zoom,blend);
 // Camera path must remain clear after the blend, too; if there is no safe
 // arrival shot, use the normal established player camera rather than clip.
 const segment=cam.position.clone().sub(focus),reach=segment.length();const obstruction=ray(focus,segment.clone().normalize(),reach+.1);
 if(reach<1.15||obstruction!==undefined&&obstruction<reach-.06){cam.copy(base);return {camera:cam,blocked:true}}
 cam.updateProjectionMatrix();cam.updateMatrixWorld();return {camera:cam,blocked:false};
}
