import {MathUtils,Vector3} from 'three';
export type CameraWoodRay=(origin:Vector3,direction:Vector3,max:number)=>number|undefined;
export type CameraWoodProximity=(point:Vector3,radius:number)=>number|undefined;
type Entry={a:Vector3;b:Vector3;time:number;value:number};
type Cache={entries:Entry[];next:number};
const makeCache=():Cache=>({entries:Array.from({length:32},()=>({a:new Vector3(),b:new Vector3(),time:-Infinity,value:Infinity})),next:0});
const samples=[[0,0],[-.46,0],[.46,0],[0,.33],[0,-.33],[-.35,.25],[.35,.25],[-.35,-.25],[.35,-.25]] as const;
export function createCameraWoodProbe(query:CameraWoodRay,proximity?:CameraWoodProximity){
  const corridors=makeCache(),optic=makeCache(),prox=makeCache(),dir=new Vector3(),vertical=new Vector3(),delta=new Vector3(),look=new Vector3(),nearPoint=new Vector3();
  // Presentation-only caches. Source location changes always invalidate
  // by endpoint movement or .10 s. Never used by combat/physical collision.
  function cached(cache:Cache,a:Vector3,b:Vector3,time:number,tolerance:number,compute:()=>number){
    for(const e of cache.entries)if(time>=e.time&&time-e.time<.10&&a.distanceToSquared(e.a)<.01&&b.distanceToSquared(e.b)<tolerance)return e.value;
    const value=compute(),entry=cache.entries[cache.next];cache.next=(cache.next+1)%cache.entries.length;
    entry.a.copy(a);entry.b.copy(b);entry.time=time;entry.value=value;return value;
  }
  function reset(cache:Cache){for(const e of cache.entries)e.time=-Infinity;cache.next=0;}
  // The near plane can be slashed by a thin diagonal branch without any
  // sample ray or center boom intersecting it. Test closeness to the actual
  // optical lens, slightly forward of it; this is not a full canopy AABB.
  const lensDistance=(lens:Vector3,forward:Vector3,time:number)=>proximity?cached(prox,lens,forward,time,.00016,
    ()=>proximity(nearPoint.copy(lens).addScaledVector(forward,.175),.30)??Infinity):Infinity;
  const corridor=(eye:Vector3,lens:Vector3,time:number,forward?:Vector3)=>{
    const length=eye.distanceTo(lens);if(length<.001)return length;
    const raySafe=Math.min(length,cached(corridors,eye,lens,time,.01,()=>{
      dir.subVectors(lens,eye).normalize();
      const d=query(eye,dir,length);
      return d===undefined?Infinity:Math.max(.08,d-.14);
    }));
    // A ray intersection already obtained a safe authored boom endpoint.
    // Only a ray-clear camera needs extra near-plane safety correction.
    if(raySafe<length-.005)return raySafe;
    dir.subVectors(lens,eye).normalize();if(forward)look.copy(forward).normalize();else look.copy(dir).negate();
    const near=lensDistance(lens,look,time);
    // Tight physical near-plane guard, not a large tree exclusion radius.
    // One bounded retreat; other composition candidates use the same test.
    return near<.16?Math.max(.08,raySafe-MathUtils.clamp(.38+(.16-near)*.65,.38,.49)):raySafe;
  };
  const clutter=(lens:Vector3,forward:Vector3,right:Vector3,time:number)=>cached(optic,lens,forward,time,.00016,()=>{
    vertical.crossVectors(right,forward).normalize();
    let sum=0,peak=0,central=0;
    for(const [x,y]of samples){delta.copy(forward).addScaledVector(right,x).addScaledVector(vertical,y).normalize();
      const d=query(lens,delta,2.2);if(d===undefined)continue;
      const w=MathUtils.clamp((2.2-d)/1.65,0,1);sum+=w;peak=Math.max(peak,w);
      if(x===0&&y===0)central=w;
    }
    const rayClutter=MathUtils.clamp(.44*peak+.82*sum/samples.length+.30*central,0,1);
    const solidNear=rayClutter>.35?0:MathUtils.clamp((.24-lensDistance(lens,forward,time))/.22,0,1);
    return MathUtils.clamp(Math.max(solidNear,rayClutter),0,1);
  });
  return{corridor,clutter,lensDistance,reset(){reset(corridors);reset(optic);reset(prox)}};
}
