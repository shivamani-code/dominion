import {Vector3} from 'three';
export type SiphonLockResult={ready:boolean;reason:string;assisted:boolean;aimError:number|null;point?:Vector3;range?:number};
export type SiphonLockInput={eye:Vector3;sight:Vector3;hand:Vector3;base:Vector3;latched:boolean;
 /** Actual physical world blocker distance, not an actor or a synthetic cone. */
 clip:(start:Vector3,dir:Vector3,max:number)=>number|undefined};
const BODIES=[{y:.66,r:.59},{y:1.5,r:.64},{y:2.18,r:.41}] as const;
const finite=(p:Vector3)=>Number.isFinite(p.x+p.y+p.z);
const miss=(reason:string,aimError:number|null=null):SiphonLockResult=>({ready:false,reason,assisted:false,aimError});
/** Camera silhouette acquisition is narrowly forgiving, but every actual
 * transfer still requires the eye/gauntlet to see the real machine chest.
 * No aim steering, ray widening for damage, or time grace on broken LOS. */
export function evaluateSiphonLock({eye,sight,hand,base,latched,clip}:SiphonLockInput):SiphonLockResult{
 if(!finite(eye)||!finite(sight)||!finite(hand)||!finite(base)||sight.lengthSq()<1e-10)return miss('Aim lost');
 const direction=sight.clone().normalize(),p=base.clone().add(new Vector3(0,1.21,0));
 const handDelta=p.clone().sub(hand),range=handDelta.length();
 if(range>18)return miss('Out of range');
 if(range<.001||handDelta.clone().normalize().dot(direction)<.92)return miss('Aim lost');
 let exact=Infinity,near=Infinity,aimError=Infinity;
 for(const body of BODIES){
   const center=base.clone().add(new Vector3(0,body.y,0)),v=center.sub(eye);
   const along=v.dot(direction);
   if(along<=0||along>23)continue;
   const radial=Math.sqrt(Math.max(0,v.lengthSq()-along*along));
   const excess=Math.max(0,radial-body.r);
   aimError=Math.min(aimError,excess);
   if(radial<=body.r){
     const entry=Math.max(0,along-Math.sqrt(Math.max(0,body.r*body.r-radial*radial)));
     exact=Math.min(exact,entry);
   }else{
     // Roughly 1.45 degrees or 0.32m extra silhouette at acquisition;
     // already connected: <=2 degrees or 0.43m, never a wide aim cone.
     const pad=Math.min(latched?.43:.32,latched?.18+along*.016:.12+along*.012,
         along*Math.tan((latched?2:1.45)*Math.PI/180));
     if(excess<=pad)near=Math.min(near,along);
   }
 }
 if(!Number.isFinite(exact)&&!Number.isFinite(near))return miss('Lock lost',Number.isFinite(aimError)?aimError:null);
 const assisted=!Number.isFinite(exact),contact=assisted?near:exact;
 const blocked=(from:Vector3,dir:Vector3,len:number,tolerance:number)=>{
   if(len<.001)return false;
   const d=clip(from,dir,len);
   return d!==undefined&&Number.isFinite(d)&&d>=0&&d<len-tolerance;
 };
 // Do not snap past a real obstruction behind the reticle or beside it.
 if(blocked(eye,direction,contact,.026))return miss('Lock lost',aimError);
 const chest=p.clone().sub(eye),eyeRange=chest.length();
 if(eyeRange<.001||blocked(eye,chest.divideScalar(eyeRange),eyeRange,.045))return miss('Obstructed',aimError);
 if(blocked(hand,handDelta.divideScalar(range),range,.045))return miss('Obstructed',aimError);
 return {ready:true,reason:'Lock ready',assisted,aimError,point:p,range};
}
