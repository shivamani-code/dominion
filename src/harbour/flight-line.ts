import {MathUtils,Quaternion,Vector3,type Object3D} from 'three';

// One presentation transform for the measured clip + travel direction.
// Only the actor art rotates. No effect on swept movement or the aim ray.
export function flightLine(model:Object3D,art:Object3D){
 const bone=(key:string)=>model.getObjectByProperty('name','mixamorig'+key)??(()=>{
  let result:Object3D|undefined;
  model.traverse(n=>{if(n.name.replace(':','').startsWith('mixamorig'+key+'_'))result=n});
  return result
 })();
 const hip=bone('Hips'),neck=bone('Neck'),head=bone('Head');
 if(!hip||!neck||!head)return;
 const a=new Vector3(),b=new Vector3(),axis=new Vector3(1,0,0);
 const inv=new Quaternion(),q=new Quaternion(),tilt=new Quaternion(),frame=new Quaternion();
 const {clamp,smoothstep:s}=MathUtils;
 let reach=0,path=0,pitch=0,tail=0,flaring=0,weight=0;
 const clear=()=>{reach=path=pitch=tail=flaring=weight=0};
 function step(dt:number,speed:number,rise:number,clearance:number,brake:number,casting:boolean,active:boolean){
  const ease=(rate:number)=>-Math.expm1(-rate*dt);
  const level=s(clearance,.19,1.59);
  const line=active&&!casting?s(speed,2.3,15.5)*level:0;
  const angle=clamp(Math.atan2(rise,Math.max(speed,2.5)),-.69,.78);
  path+=(angle-path)*ease(8);
  reach+=(line-reach)*ease(casting?12:line>reach?5.8:9);
  tail+=(reach-tail)*ease(5.4);
  flaring+=(brake-flaring)*ease(9);
  weight+=(Number(active&&!casting)-weight)*ease(casting?19:10);
  // A low pass must level out over support. Pitching past horizontal is
  // reserved for open air. The brake action itself carries the back lean.
  const target=(1.20+.29*s(speed,15,29)-path*(path<0?level:.94))*reach*(1-.78*flaring);
  pitch+=(target-pitch)*ease(casting?15:10);
 }
 function lean(base:number,bank:number){
  if(reach<.001&&pitch<.001)return base;
  art.getWorldQuaternion(inv).invert();
  neck!.getWorldPosition(a);hip!.getWorldPosition(b);
  a.sub(b).applyQuaternion(inv).applyAxisAngle(b.set(0,0,1),bank);
  const baked=Math.atan2(a.z,a.y);
  // During a crossfade the posture in the actual skeleton is authoritative.
  const w=s(reach,.015,.61)*(1-.88*flaring)*weight;
  return MathUtils.lerp(base,clamp(pitch-baked,-.06,1.89),w)
 }
 function sight(cast:number){
  const free=s(reach,.04,.74)*weight*(1-s(cast,0,.74));
  if(free<.001||!art.parent)return;
  art.parent.getWorldQuaternion(frame);inv.copy(frame).invert();
  head!.getWorldQuaternion(q);
  a.set(0,1,0).applyQuaternion(q).applyQuaternion(inv);
  // Correct only the remaining error after the baked neck and bank.
  const delta=clamp(-path-Math.atan2(a.z,a.y),-.37,.31)*free;
  for(const node of gaze){
   node.bone.parent!.getWorldQuaternion(q);
   a.copy(axis).applyQuaternion(frame).applyQuaternion(q.invert());
   node.bone.quaternion.premultiply(tilt.setFromAxisAngle(a,delta*node.part)).normalize()
  }
 }
 const gaze=[{bone:neck,part:.44},{bone:head,part:.56}];
 return {step,lean,sight,clear,get trail(){return (reach-tail)*weight},get brake(){return flaring*weight}}
}
