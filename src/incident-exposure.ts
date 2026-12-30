import {Camera,Scene,Vector3} from 'three';
import type {WorldCue} from './world-presentation.ts';
import type {ArcaneFrame} from './arcane-trails.ts';
import type {GuardGroundRay} from './guard-contact-effects.ts';
import type {MotionMode} from './camera-feel.ts';

const clamp=(n:number)=>Math.min(1,Math.max(0,n));
type Renderer={toneMappingExposure:number;render:(scene:Scene,camera:Camera)=>void};
type Source='none'|'beam'|'block'|'rupture'|'bolt'|'absorb'|'impact';
/** An incident meter, not screen luminance autoexposure. Meters only actual
 * visible spell contact; no artificial flashes, sampling, camera translation
 * or post pass. Keeps the authoritative per-time-of-day exposure intact. */
export function createIncidentExposure(ray?:GuardGroundRay){
 const eventPoint=new Vector3(),ndc=new Vector3(),dir=new Vector3(),camSpace=new Vector3();
 const cachedEye=new Vector3(),cachedEnd=new Vector3(),candidate=new Vector3();
 let pulse=0,pulseAge=1,pulseRadius=0,pulseKind:Source='none',source:Source='none';
 let disabled=false;
 let ev=0,multiplier=1,targetEV=0,clock=0,cacheTime=-1,blocked=false,checks=0,maxEV=0,distance=0;
 function clear(){pulse=ev=targetEV=pulseRadius=0;multiplier=1;source=pulseKind='none';pulseAge=1;distance=0;cacheTime=-1;blocked=false}
 function reset(){clear();clock=maxEV=checks=0}
 function cue(e:WorldCue){
   const v=e.point;if(!v||!Number.isFinite(v.x+v.y+v.z))return;
   let a=0,radius=1.4,kind:Source='none';
   if(e.kind==='impact'&&e.slot===2&&e.barrierContact){a=.65;radius=1.9;kind='block'}
   else if(e.kind==='deform'&&e.slot===8&&(e.affected??0)>0||e.kind==='impact'&&e.slot===8&&(e.affected??0)>0){a=.74;radius=3.4;kind='rupture'}
   else if(e.kind==='impact'&&e.slot===1&&e.contact?.mode==='tap'){a=.41;radius=1.5;kind='bolt'}
   else if(e.kind==='absorb'&&(e.affected??0)>0){a=.34;radius=1.3;kind='absorb'}
   else return;
   // Same physics contact can report both deformation and impact. Never sum.
   a*=Math.min(1,Math.max(.27,Number.isFinite(e.strength)?e.strength!:.7));
   if(a<pulse*Math.exp(-6*pulseAge)*.95&&v.distanceToSquared(eventPoint)<1)return;
   pulse=a;pulseAge=0;pulseRadius=radius;eventPoint.copy(v);pulseKind=kind;
 }
 function contact(at:Vector3,power:number){
   if(!Number.isFinite(at.x+at.y+at.z+power)||power<=0)return;
   const level=.22*clamp(power);if(pulse*Math.exp(-6*pulseAge)>level)return;
   pulse=level;pulseAge=0;pulseRadius=3.8;eventPoint.copy(at);pulseKind='impact';
 }
 function meter(point:Vector3,rad:number,power:number,camera:Camera){
   if(!Number.isFinite(point.x+point.y+point.z))return 0;
   camSpace.copy(point).applyMatrix4(camera.matrixWorldInverse);if(camSpace.z>-.06)return 0;
   ndc.copy(point).project(camera);const x=Math.abs(ndc.x),y=Math.abs(ndc.y);
   if(!Number.isFinite(x+y)||ndc.z>1||x>1.06||y>1.06)return 0;
   const angular=rad/Math.max(.25,camera.position.distanceTo(point));
   const frame=clamp((1.06-Math.max(x,y))/.23);
   return power*frame*frame*(.66+.34*clamp(1-(x*x+y*y)*.6))*clamp(1-Math.exp(-5.9*angular));
 }
 function update(dt:number,camera:Camera,frame?:Pick<ArcaneFrame,'beam'>){
   if(disabled||!Number.isFinite(dt)||dt<=0){clear();return}
   const step=Math.min(.12,dt);clock+=step;let bright=0;source='none';
   if(pulseAge<.88){bright=meter(eventPoint,pulseRadius,pulse*Math.exp(-5.5*pulseAge),camera);if(bright>0){candidate.copy(eventPoint);source=pulseKind}}
   pulseAge+=step;
   const beam=frame?.beam;
   if(beam?.hit){const e=meter(beam.point,1.45,.65,camera);if(e>bright){bright=e;candidate.copy(beam.point);source='beam'}}
   if(ray&&bright>.011){
     distance=dir.subVectors(candidate,camera.position).length();
     if(distance>.5){
       // Rate cap is global even while sweeping between different targets.
       // During cache changes a new aim point cannot inherit visibility.
       if(clock-cacheTime>=.10){dir.divideScalar(distance);const d=ray(camera.position,dir,distance-.26);
         blocked=d!==undefined&&Number.isFinite(d)&&d>=0&&d<distance-.34;
         cacheTime=clock;cachedEye.copy(camera.position);cachedEnd.copy(candidate);checks++;
       }else if(cachedEnd.distanceToSquared(candidate)>2.25||cachedEye.distanceToSquared(camera.position)>1.44){bright=0}
       if(blocked)bright=0;
     }
   }else distance=0;
   targetEV=bright;const rate=bright>ev?10.7:3.1;
   ev+=(bright-ev)*(-Math.expm1(-step*rate));
   if(ev<.001&&bright<.001)ev=0;
   maxEV=Math.max(maxEV,ev);
 }
 function renderView(renderer:Renderer,scene:Scene,camera:Camera,mode:MotionMode='full',paused=false){
   disabled=mode==='off';if(paused||disabled)clear();
   const base=renderer.toneMappingExposure;
   multiplier=Number.isFinite(base)&&!paused&&mode!=='off'?2**(-ev*(mode==='reduced'?.20:1)):1;
   if(multiplier===1){renderer.render(scene,camera);return}
   try{renderer.toneMappingExposure=base*multiplier;renderer.render(scene,camera)}finally{renderer.toneMappingExposure=base}
 }
 return {cue,contact,update,renderView,reset,stats:()=>({source,ev,targetEV,multiplier,checks,blocked,maxEV,distance})}
}
