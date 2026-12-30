import sourceHulls from './assets/pedestrian-idle-hulls.json' with {type:'json'};
import type {CityDamageBounds} from './city-damage.ts';
export type PedDamageState='normal'|'hit'|'stagger'|'knockdown'|'defeated';
export type PedPoseState={model:0|1;x:number;y:number;z:number;bodyYaw:number;damageState:PedDamageState;damageAt:number;poseFrom:number;fallSide:number};
export const PED_FOOT_OFFSET=.024;
const HALF_DOWN=1.49; // ~85deg original whole rig, not a distorted skeletal scale
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const smooth=(x:number)=>{const t=clamp(x,0,1);return t*t*(3-2*t)};
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
export const PED_HIT=.19,PED_STAGGER=.48,PED_FALL=.47,PED_HOLD=1.26,PED_RECOVER=1.97;
export function pedestrianAngle(a:PedPoseState,time:number):number{
 const age=Math.max(0,time-a.damageAt),side=a.fallSide||-1,fallen=side*HALF_DOWN;
 switch(a.damageState){
   case'normal':return 0;
   case'hit':return mix(a.poseFrom,side*.19,smooth(age/PED_HIT));
   case'stagger':return mix(a.poseFrom,0,smooth(age/PED_STAGGER));
   case'knockdown':{
    if(age<PED_FALL)return mix(a.poseFrom,fallen,smooth(age/PED_FALL));
    if(age<PED_HOLD)return fallen;
    return mix(fallen,0,smooth((age-PED_HOLD)/(PED_RECOVER-PED_HOLD)));
   }
   case'defeated':return mix(a.poseFrom,fallen,smooth(age/PED_FALL));
 }
}
/** Exact silhouette support for the original GLB's unmodified Idle frame 0.
 * Convex hull measured across ALL real skinned vertices; rotating around the
 * local X axis keeps real skin weights, limb lengths and gait clips intact.
 * The tiny hull is evaluated each contact pose, not 13k–19k skinned verts. */
export function pedestrianPose(a:PedPoseState,time:number){
 const source=sourceHulls[a.model],angle=pedestrianAngle(a,time),c=Math.cos(angle),s=Math.sin(angle);
 let minY=Infinity,maxY=-Infinity,minZ=Infinity,maxZ=-Infinity;
 for(const [y,z] of source.hull){const yy=y*c-z*s,zz=y*s+z*c;minY=Math.min(minY,yy);maxY=Math.max(maxY,yy);minZ=Math.min(minZ,zz);maxZ=Math.max(maxZ,zz);}
 const down=smooth(Math.abs(angle)/1.37),offsetZ=-(minZ+maxZ)*.5*down;
 const offsetY=a.damageState==='normal'?0:-minY-PED_FOOT_OFFSET;
 const center={x:(source.minX+source.maxX)*.5,y:(minY+maxY)*.5+offsetY+PED_FOOT_OFFSET,z:(minZ+maxZ)*.5+offsetZ};
 const half={x:(source.maxX-source.minX)*.5+.008,y:(maxY-minY)*.5+.008,z:(maxZ-minZ)*.5+.008};
 const cy=Math.cos(a.bodyYaw),sy=Math.sin(a.bodyYaw);
 const bounds:CityDamageBounds={center:{x:a.x+center.x*cy+center.z*sy,y:a.y+center.y,z:a.z-center.x*sy+center.z*cy},half,rotation:{x:0,y:Math.sin(a.bodyYaw*.5),z:0,w:Math.cos(a.bodyYaw*.5)}};
 return {angle,offsetY,offsetZ,bounds,groundY:a.y+PED_FOOT_OFFSET+offsetY+minY,fallProgress:down,sourceVertices:source.count};
}
/** A few closely fitted low body discs avoid walking through visibly fallen
 * actors without inventing an upright invisible wall. */
export function pedestrianObstacles(a:PedPoseState&{id:string},time:number){
 if(a.damageState==='normal')return [{id:a.id,x:a.x,z:a.z,minY:a.y,maxY:a.y+1.83,radius:.25,kind:'pedestrian' as const}];
 const b=pedestrianPose(a,time).bounds,h=b.half;
 if(Math.abs(pedestrianAngle(a,time))<.38)return [{id:a.id,x:b.center.x,z:b.center.z,minY:b.center.y-h.y,maxY:b.center.y+h.y,radius:.25,kind:'pedestrian' as const}];
 const span=Math.max(0,h.z-.27),n=span>.28?3:1,cy=Math.cos(a.bodyYaw),sy=Math.sin(a.bodyYaw);
 return Array.from({length:n},(_,i)=>{const d=n===1?0:-span+2*span*i/(n-1);return {id:a.id,x:b.center.x+sy*d,z:b.center.z+cy*d,minY:b.center.y-h.y,maxY:b.center.y+h.y,radius:Math.max(.24,h.x),kind:'pedestrian' as const};});
}


