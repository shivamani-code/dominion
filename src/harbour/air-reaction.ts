import * as T from 'three';
import type {WorldCue} from '../doom-powers.ts';

// Each scene owns three short-lived fronts. Consumers pass only render
// particle velocities or an independent cape displacement uniform.
function air(){
 const rings=Array.from({length:3},()=>({p:new T.Vector3(),age:1,range:0,force:0}));
 let index=0;
 const delta=new T.Vector3();
 function cue(e:WorldCue){
  const radial=e.slot===11&&e.kind==='release';
  if(!radial&&!(e.kind==='impact'&&(e.slot===8||e.slot===11||(e.radius??0)>3)))return;
  if(!Number.isFinite((e.strength??0)+(e.radius??0)))return;
  const r=rings[index];index=(index+1)%rings.length;
  r.p.copy(e.point);r.age=0;r.range=T.MathUtils.clamp(e.radius??(radial?11:7),3,16);
  r.force=T.MathUtils.clamp(e.strength??.74,.22,1)
 }
 function step(dt:number){for(const r of rings)r.age+=dt}
 function sweep(at:T.Vector3,v:T.Vector3,gain:number){
  for(const r of rings){
   if(r.age>.61)continue;
   delta.subVectors(at,r.p);const d=delta.length();
   if(d>r.range)continue;
   const wave=1-Math.min(1,Math.abs(d-r.age*29)/2.15);
   if(wave<=0)continue;
   delta.y+=.43;
   v.addScaledVector(delta.normalize(),gain*wave*r.force*(1-d/r.range))
  }
 }
 return {cue,step,sweep,reset(){for(const r of rings)r.age=1},
  wake:undefined as undefined|((at:T.Vector3,landing:boolean,strength:number)=>void)}
}
const scenes=new WeakMap<T.Scene,ReturnType<typeof air>>();
export function localAir(scene:T.Scene){
 let entry=scenes.get(scene);
 if(!entry){entry=air();scenes.set(scene,entry)}
 return entry
}

