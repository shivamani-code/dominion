import {Vector3} from 'three';
type Ray=(start:Vector3,dir:Vector3,distance:number)=>number|undefined;
export const SENTINEL_FLOOR={pad:.025,probeRise:.36,searchDown:3.6,stepUp:.32,stepDown:.42,settleSnap:.12,probeInterval:.105,gravity:9.81,maxFall:12};
type State='grounded'|'falling'|'unsupported'|'suspended';
/** Hostile's ordinary grounded locomotion, not Bind/Surge/Stasis or player
 * physics. Uses the same existing exact ray query as the actual mutable map;
 * if a candidate doesn't have a nearby walkable support, it cannot advance. */
export function createSentinelGrounding(base:Vector3,ray:Ray){
 const from=new Vector3(),down=new Vector3(0,-1,0),cfg=SENTINEL_FLOOR;
 let floor:number|null=null,state:State='suspended',age=Infinity,speed=0,fallStart=0,fallCount=0,maxDrop=0,samples=0,rejections=0,sx=base.x,sz=base.z;
 function sample(x:number,z:number,reference:number){
  samples++;from.set(x,reference+cfg.probeRise,z);
  const d=ray(from,down,cfg.probeRise+cfg.searchDown);
  // Zero distance can be inside a building/debris collider rather than
  // standing on a walkable top. Never snap the mech up to that fake floor.
  return d===undefined||!Number.isFinite(d)||d<.004||d>cfg.probeRise+cfg.searchDown?null:from.y-d+cfg.pad;
 }
 function suspend(){state='suspended';floor=null;speed=0;age=Infinity}
 function reset(){suspend();fallCount=maxDrop=samples=rejections=0;fallStart=base.y;sx=base.x;sz=base.z}
 function settle(dt:number){
  age+=dt;
  // Accepted walking steps already sampled their surface. Only refresh at
  // ≤~9.5 Hz when stationary; live terrain changes are detected promptly.
  if(state==='falling'||age>=cfg.probeInterval||Math.hypot(base.x-sx,base.z-sz)>.14||state==='suspended'){
   const h=sample(base.x,base.z,base.y);age=0;sx=base.x;sz=base.z;
   floor=h!==null&&h-base.y<=cfg.stepUp?h:null;
  }
  if(floor===null){state='unsupported';speed=0;return}
  const gap=base.y-floor;
  if(gap<cfg.settleSnap&&state!=='falling'){
   base.y=floor;state='grounded';speed=0;return;
  }
  if(state!=='falling'){state='falling';speed=0;fallStart=base.y;fallCount++}
  speed=Math.min(cfg.maxFall,speed+cfg.gravity*Math.max(0,dt));base.y=Math.max(floor,base.y-speed*dt);
  maxDrop=Math.max(maxDrop,fallStart-base.y);
  if(base.y<=floor+1e-5){base.y=floor;speed=0;state='grounded'}
 }
 function candidate(x:number,z:number){
  if(state!=='grounded'){rejections++;return null}
  const h=sample(x,z,base.y);
  if(h===null||h-base.y>cfg.stepUp+1e-6||base.y-h>cfg.stepDown+1e-6){rejections++;return null}
  return h;
 }
 function commit(x:number,y:number,z:number){
  base.set(x,y,z);floor=y;sx=x;sz=z;age=0;speed=0;state='grounded';
 }
 return {settle,candidate,commit,suspend,reset,
  stats:()=>({state,floor,clearance:floor===null?null:base.y-floor,fallSpeed:speed,fallCount,maxDrop,samples,rejections})};
}
