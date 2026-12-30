/** Fictional game actor damage only. Never use a presentation cue or a
 * reaction-to-noise alert as a damage event. Sequence is a real action/source
 * identity assigned by gameplay. Direct requires the resolved stable actor ID. */
export type CityDamagePoint={x:number;y:number;z:number};
export type CityDamageQuaternion={x:number;y:number;z:number;w:number};
type Base={
 point:CityDamagePoint;strength:number;sequence:string;
 direction?:CityDamagePoint;normal?:CityDamagePoint;material?:string;
 sourceId?:string;
};
export type CityDamageEvent=Base&(
 {kind:'direct';targetId:string;radius?:never}
 |{kind:'area';radius:number;targetId?:string}
 |{kind:'debris';sourceId:string;targetId?:string;radius?:number}
);
export type CityDamageTransition={
 id:string;actor:'pedestrian'|'vehicle';
 state:'hit'|'stagger'|'knockdown'|'defeated'|'damaged'|'disabled';
 previousState:string;hp:number;damage:number;point:CityDamagePoint;strength:number;
 kind:CityDamageEvent['kind'];sequence:string;sourceId?:string;
 direction?:CityDamagePoint;normal?:CityDamagePoint;material?:string;
};
export type CityDamageHit=CityDamageTransition;
export type CityDamageResult={hitIds:string[];hits:CityDamageTransition[]};
export type CityDamageReachable=(target:CityDamagePoint,id:string)=>boolean;
export type CityRayHit={id:string;point:CityDamagePoint;distance:number;material:string;normal?:CityDamagePoint};
export type CityDamageBounds={center:CityDamagePoint;half:CityDamagePoint;rotation?:CityDamageQuaternion};
export const noCityDamage=():CityDamageResult=>({hitIds:[],hits:[]});
export const cityPointFinite=(p:CityDamagePoint|undefined):p is CityDamagePoint=>!!p&&[p.x,p.y,p.z].every(Number.isFinite);
export function validCityDamage(e:CityDamageEvent):boolean{
 if(!e||!cityPointFinite(e.point)||!Number.isFinite(e.strength)||e.strength<=0||e.strength>1.00001||typeof e.sequence!=='string'||!e.sequence.trim()||e.sequence.length>160)return false;
 if(e.targetId!==undefined&&(typeof e.targetId!=='string'||!e.targetId.trim()))return false;
 if(e.direction&&!cityPointFinite(e.direction)||e.normal&&!cityPointFinite(e.normal))return false;
 switch(e.kind){
   case'direct':return !!e.targetId&&e.radius==null;
   case'area':return Number.isFinite(e.radius)&&e.radius>0&&e.radius<=40;
   case'debris':return typeof e.sourceId==='string'&&!!e.sourceId.trim()&&(e.radius===undefined||Number.isFinite(e.radius)&&e.radius>=0&&e.radius<=.45);
   default:return false;
 }
}
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
const norm=(q:CityDamageQuaternion)=>{const n=Math.hypot(q.x,q.y,q.z,q.w)||1;return {x:q.x/n,y:q.y/n,z:q.z/n,w:q.w/n}};
function rotate(p:CityDamagePoint,q:CityDamageQuaternion):CityDamagePoint{
 const tx=2*(q.y*p.z-q.z*p.y),ty=2*(q.z*p.x-q.x*p.z),tz=2*(q.x*p.y-q.y*p.x);
 return {x:p.x+q.w*tx+q.y*tz-q.z*ty,y:p.y+q.w*ty+q.z*tx-q.x*tz,z:p.z+q.w*tz+q.x*ty-q.y*tx};
}
function local(p:CityDamagePoint,b:CityDamageBounds,vector=false){
 const v=vector?p:{x:p.x-b.center.x,y:p.y-b.center.y,z:p.z-b.center.z};
 if(!b.rotation)return v;const q=norm(b.rotation);return rotate(v,{x:-q.x,y:-q.y,z:-q.z,w:q.w});
}
export function closestCityBoundPoint(p:CityDamagePoint,b:CityDamageBounds):CityDamagePoint{
 const v=local(p,b);const q={x:clamp(v.x,-b.half.x,b.half.x),y:clamp(v.y,-b.half.y,b.half.y),z:clamp(v.z,-b.half.z,b.half.z)};
 const w=b.rotation?rotate(q,norm(b.rotation)):q;return {x:w.x+b.center.x,y:w.y+b.center.y,z:w.z+b.center.z};
}
export function cityBoundDistance(p:CityDamagePoint,b:CityDamageBounds):number{
 const v=local(p,b);return Math.hypot(Math.max(0,Math.abs(v.x)-b.half.x),Math.max(0,Math.abs(v.y)-b.half.y),Math.max(0,Math.abs(v.z)-b.half.z));
}
/** Spatial gate after gameplay has established the actual event and target.
 * Direct point must agree with the visible actor query proxy, area its true
 * radius, debris a VERY local confirmed contact (not a noise radius). */
export function cityDamageStrength(e:CityDamageEvent,id:string,b:CityDamageBounds):number{
 if(!validCityDamage(e)||e.targetId!==undefined&&e.targetId!==id)return 0;
 const d=cityBoundDistance(e.point,b);
 switch(e.kind){
   case'direct':return d<=.025?clamp(e.strength,0,1):0;
   case'area':return d<=e.radius?clamp(e.strength*(1-.60*d/e.radius),0,1):0;
   case'debris':return d<=Math.min(.45,Math.max(.025,e.radius??.06))?clamp(e.strength,0,1):0;
 }
}
export function raycastCityBounds(id:string,material:string,origin:CityDamagePoint,direction:CityDamagePoint,maxDistance:number,b:CityDamageBounds):CityRayHit|undefined{
 if(!cityPointFinite(origin)||!cityPointFinite(direction)||!Number.isFinite(maxDistance)||maxDistance<=0)return undefined;
 const length=Math.hypot(direction.x,direction.y,direction.z);if(length<1e-8)return undefined;
 const dir={x:direction.x/length,y:direction.y/length,z:direction.z/length},o=local(origin,b),d=local(dir,b,true);
 let lo=0,hi=maxDistance,axis:'x'|'y'|'z'|undefined,sign=0;
 for(const k of ['x','y','z'] as const){
   const h=b.half[k];if(!(h>0))return undefined;
   if(Math.abs(d[k])<1e-8){if(Math.abs(o[k])>h)return undefined;continue}
   let a=(-h-o[k])/d[k],z=(h-o[k])/d[k];let s=-1;
   if(a>z){[a,z]=[z,a];s=1;}
   if(a>lo){lo=a;axis=k;sign=s}
   hi=Math.min(hi,z);if(lo>hi)return undefined;
 }
 if(lo<0||lo>maxDistance||hi<0)return undefined;
 const n={x:0,y:0,z:0};if(axis)n[axis]=sign;
 const normal=axis?(b.rotation?rotate(n,norm(b.rotation)):n):undefined;
 return {id,material,distance:lo,point:{x:origin.x+dir.x*lo,y:origin.y+dir.y*lo,z:origin.z+dir.z*lo},normal};
}
/** Bounded action replay guard. Independent same event IDs hit multiple
 * distinct actor IDs exactly once. Long-lived spell streams must issue new
 * genuine damage ticks, never replay identical event sequences. */
export function createCityDamageLedger(){
 const seen=new Map<string,number>();let accepted=0,duplicates=0,invalid=0;
 function accept(id:string,event:CityDamageEvent,time:number){
   if(!validCityDamage(event)||!id||!Number.isFinite(time)){invalid++;return false;}
   const key=id+'\0'+event.sequence;
   if(seen.has(key)){duplicates++;return false;}
   seen.set(key,time);accepted++;
   // Keep recent keys for an action lifetime; bounded even in repeated stress.
   if(seen.size>768)for(const k of seen.keys()){seen.delete(k);if(seen.size<=640)break;}
   return true;
 }
 function reset(){seen.clear();accepted=duplicates=invalid=0;}
 return {accept,reset,stats:()=>({accepted,duplicates,invalid,entries:seen.size})};
}



const axes=(b:CityDamageBounds)=>{
 const v=[{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}];return b.rotation?v.map(a=>rotate(a,norm(b.rotation!))):v;
};
const dot=(a:CityDamagePoint,b:CityDamagePoint)=>a.x*b.x+a.y*b.y+a.z*b.z;
const cross=(a:CityDamagePoint,b:CityDamagePoint)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
/** True oriented query volumes: separate-axis test, not radius-only contact. */
export function cityBoundsOverlap(a:CityDamageBounds,b:CityDamageBounds):boolean{
 const delta={x:b.center.x-a.center.x,y:b.center.y-a.center.y,z:b.center.z-a.center.z};
 const ah=[a.half.x,a.half.y,a.half.z],bh=[b.half.x,b.half.y,b.half.z];
 if(Math.hypot(delta.x,delta.y,delta.z)>Math.hypot(...ah)+Math.hypot(...bh))return false;
 const A=axes(a),B=axes(b),test=[...A,...B,...A.flatMap(x=>B.map(y=>cross(x,y)))];
 for(const u of test){if(dot(u,u)<1e-8)continue;
  const ar=A.reduce((s,v,i)=>s+Math.abs(dot(v,u))*ah[i],0),br=B.reduce((s,v,i)=>s+Math.abs(dot(v,u))*bh[i],0);
  if(Math.abs(dot(delta,u))>ar+br+1e-5)return false;
 }return true;
}
/** Bounded sampled swept source body; caller provides actual successive solver
 * positions. Each accepted sample has true OBB overlap. No expanded radius
 * may turn a near miss into a hit. Long jumps without overlap remain misses. */
export function sweptCityBounds(previous:CityDamageBounds,current:CityDamageBounds,target:CityDamageBounds):CityDamagePoint|undefined{
 const travel=Math.hypot(current.center.x-previous.center.x,current.center.y-previous.center.y,current.center.z-previous.center.z);
 if(!Number.isFinite(travel)||travel>16)return undefined;
 const delta={x:current.center.x-previous.center.x,y:current.center.y-previous.center.y,z:current.center.z-previous.center.z},rel={x:target.center.x-previous.center.x,y:target.center.y-previous.center.y,z:target.center.z-previous.center.z};
 const pos=clamp(dot(delta,rel)/Math.max(1e-8,dot(delta,delta)),0,1);
 if(Math.hypot(rel.x-delta.x*pos,rel.y-delta.y*pos,rel.z-delta.z*pos)>Math.hypot(current.half.x,current.half.y,current.half.z)+Math.hypot(target.half.x,target.half.y,target.half.z))return undefined;
 const n=Math.max(1,Math.min(14,Math.ceil(travel/.14)));
 for(let i=1;i<=n;i++){const k=i/n,c={x:previous.center.x+(current.center.x-previous.center.x)*k,y:previous.center.y+(current.center.y-previous.center.y)*k,z:previous.center.z+(current.center.z-previous.center.z)*k};
  const old=previous.rotation,curr=current.rotation;const flip=old&&curr&&(old.x*curr.x+old.y*curr.y+old.z*curr.z+old.w*curr.w)<0?-1:1;
  const q=old&&curr?norm({x:old.x+(flip*curr.x-old.x)*k,y:old.y+(flip*curr.y-old.y)*k,z:old.z+(flip*curr.z-old.z)*k,w:old.w+(flip*curr.w-old.w)*k}):curr;
  if(cityBoundsOverlap({center:c,half:current.half,rotation:q},target))return closestCityBoundPoint(c,target);
 }return undefined;
}


