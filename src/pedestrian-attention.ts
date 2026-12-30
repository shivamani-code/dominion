import * as T from 'three';
import type {Pedestrian} from './pedestrian-sim.ts';

const smooth=(v:number)=>{v=Math.max(0,Math.min(1,v));return v*v*(3-2*v)};
const UP=new T.Vector3(0,1,0),SIDE=new T.Vector3(1,0,0);

/** A small additive layer on the *original*, per-person animated skeleton.
 * Positions, scales, bind matrices, feet, clips and gameplay pose are never written.
 * Restore the authored sample before every mixer evaluation: steady pause/LOD cannot
 * accumulate offsets even for untouched tracks in Three's PropertyMixer. */
export function createPedestrianAttention(root:T.Object3D,art:T.Object3D){
 const bone=(n:string)=>art.getObjectByName('crl_'+n) as T.Bone|undefined;
 const head=bone('Head__C'),neck=bone('neck__C'),shoulder=bone('arm__R'),forearm=bone('foreArm__R'),hand=bone('hand__R');
 const leftShoulder=bone('arm__L'),leftForearm=bone('foreArm__L'),leftHand=bone('hand__L'),chest=bone('spine01__C');
 const thighL=bone('thigh__L'),thighR=bone('thigh__R'),shinL=bone('leg__L'),shinR=bone('leg__R');
 const changed=[thighL,thighR,shinL,shinR,head,neck,shoulder,forearm,leftShoulder,leftForearm,chest].filter((b):b is T.Bone=>!!b);
 const previous=changed.map(()=>new T.Quaternion());
 let layered=false;
 const worldQ=new T.Quaternion(),parentInv=new T.Quaternion(),delta=new T.Quaternion(),partial=new T.Quaternion();
 const current=new T.Vector3(),wanted=new T.Vector3(),pivot=new T.Vector3(),axis=new T.Vector3();
 const localSide=shoulder?(root.worldToLocal(shoulder.getWorldPosition(new T.Vector3())).x>=0?1:-1):-1;
 function restore(){if(!layered)return;for(let i=0;i<changed.length;i++)changed[i].quaternion.copy(previous[i]);layered=false}
 function twist(b:T.Bone|undefined,a:T.Vector3,angle:number){
   if(!b?.parent||Math.abs(angle)<.0001)return;
   b.parent.getWorldQuaternion(parentInv).invert();
   axis.copy(a).applyQuaternion(worldQ).applyQuaternion(parentInv).normalize();
   b.quaternion.premultiply(delta.setFromAxisAngle(axis,angle));
 }
 function aim(b:T.Bone|undefined,child:T.Bone|undefined,x:number,y:number,z:number,gain:number){
   if(!b?.parent||!child)return;
   b.getWorldPosition(pivot);child.getWorldPosition(current).sub(pivot).normalize();
   b.parent.getWorldQuaternion(parentInv).invert();current.applyQuaternion(parentInv);
   wanted.set(x,y,z).normalize().applyQuaternion(worldQ).applyQuaternion(parentInv);
   delta.setFromUnitVectors(current,wanted);partial.identity().slerp(delta,gain);
   b.quaternion.premultiply(partial);
 }
 function apply(s:Pedestrian,time:number,player:T.Vector3){
   if(s.damageState!=='normal')return;
   const cue=s.attention;
   const explicit=!!cue&&time>=cue.start&&time<cue.end;
   // Gaze only when Doom is physically blocking this walker, not an omniscient head tracker.
   const yielded=s.reason==='player'&&Math.abs(player.y-s.y)<2.0&&Math.hypot(player.x-s.x,player.z-s.z)<2.5;
   const running=smooth((s.speed-1.51)/1.25);
   if(!explicit&&!yielded&&!running)return;
   const age=explicit?time-cue.start:0;
   const weight=explicit?smooth(age/.24)*smooth((cue.end-time)/.40):smooth((2.5-Math.hypot(player.x-s.x,player.z-s.z))/1.5)*.55;
   if(weight<.001&&!running)return;
   for(let i=0;i<changed.length;i++)previous[i].copy(changed[i].quaternion);
   layered=true;root.getWorldQuaternion(worldQ);
   if(running){
     // Use the actual leading leg, not an independent timer. No change
     // to joint length, skeleton, skinning, or bind transforms.
     let lead=0;
     if(shinR&&shinL){
       shinR.getWorldPosition(current);shinL.getWorldPosition(pivot);
       lead=T.MathUtils.clamp(current.sub(pivot).applyQuaternion(parentInv.copy(worldQ).invert()).z*3.5,-1,1);
     }
     twist(chest,SIDE,.21*running);twist(head,SIDE,-.07*running);
     twist(thighR,SIDE,-.17*lead*running);twist(thighL,SIDE,.17*lead*running);
     twist(shinR,SIDE,.24*Math.max(0,-lead)*running);twist(shinL,SIDE,.24*Math.max(0,lead)*running);
     for(const right of [true,false]){
       const side=right?localSide:-localSide,pump=right?-lead:lead;
       const upper=right?shoulder:leftShoulder,elbow=right?forearm:leftForearm;
       aim(upper,elbow,.21*side,-.82,.72*pump-.18,.77*running);
       aim(elbow,right?hand:leftHand,-.11*side,.54*pump+.06,1,.90*running);
     }
     if(!explicit||s.speed>2.16)return;
   }
   const x=explicit?cue.x:player.x,z=explicit?cue.z:player.z;
   const relative=Math.atan2(Math.sin(Math.atan2(x-s.x,z-s.z)-s.bodyYaw),Math.cos(Math.atan2(x-s.x,z-s.z)-s.bodyYaw));
   const yaw=Math.max(-.80,Math.min(.80,relative))*weight;
   twist(neck,UP,yaw*.36);twist(head,UP,yaw*.64);
   if(!explicit)return;
   if(cue.kind==='thanks'){
     twist(head,SIDE,weight*(.04+.13*Math.sin(Math.PI*2*age/.86)));return;
   }
   if(cue.kind==='signal'){
     // A raised hand, with two small, irregular sweeps of the forearm, then lower.
     const sweep=Math.sin(2*Math.PI*age*.94+s.seed*.16);
     aim(shoulder,forearm,localSide*.64,.73,.22,weight*.96);
     aim(forearm,hand,localSide*(.04+.35*sweep),.95,.17,weight*.97);
   }else{
     // Flinch covers the face briefly; return to the original gait while escaping.
     const urgent=s.urgentUntil>time||s.reason==='shelter';
     twist(head,SIDE,.17*weight);
     if(urgent){
       twist(chest,SIDE,weight*(s.reason==='shelter'?.18:.10));
       aim(leftShoulder,leftForearm,-localSide*.50,.12,.76,weight*.70);
       aim(leftForearm,leftHand,localSide*.18,.85,.49,weight*.82);
     }
     aim(shoulder,forearm,localSide*.37,.35,.70,weight*.85);
     aim(forearm,hand,-localSide*.50,.75,.12,weight*.91);
   }
 }
 return {restore,apply};
}
