import * as T from 'three';
import {createSourceBracerVisual} from './source-bracer.ts';
type V=T.Vector3;
type Phase='attached'|'falling'|'grounded'|'returning'|'blocked';
export type RecallStatus='docked'|'detached'|'returning'|'waiting'|'path-blocked'|'out-of-range'|'timed-out'|'cancelled';
const WAIT_BUDGET=1.30,MAX_OBSTRUCTIONS=3;
const vector=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),up=vector(0,1,0);
const ID='left-bracer-01';
// Independent owned accessory. The imported skinned character stays intact.
// Swept substeps stop the plate short of scenery. The dock target moves
// with the original hand socket, never the view camera or an arbitrary pose.
export function createBracer(root:T.Object3D,socket:()=>V,feet:V,forward:V,
 ray:(from:V,dir:V,reach:number)=>number|undefined,forearm?:()=>{elbow:V;outer:V}|undefined,
 emit?:(kind:'armorDetach'|'armorReturn'|'armorBlocked'|'armorDock',point:V,direction?:V)=>void,sourceRoot:T.Object3D=root){
 const plate=new T.Group();plate.name=ID;root.add(plate);
 // Combat owns the world-space plate, but the source material is in the separately loaded character art.
 const visual=createSourceBracerVisual(sourceRoot,plate);
 let phase:Phase='attached',docks=0,detaches=0,elapsed=0,blocked=0,travel=0;
 let status:RecallStatus='docked',motionElapsed=0,waitSeconds=0,waiting=false,clearFrames=0,attemptObstructions=0,obstructions=0,recoveries=0;
 let lastObstruction:{point:number[];direction:number[];target:number[];hitDistance:number;reach:number}|null=null;
 const velocity=vector(),target=vector(),direction=vector(),last=vector();
 const dock=new T.Quaternion(),basis=new T.Matrix4(),axis=vector(),edge=vector(),out=vector();
 const fallback=new T.Euler(),departure=vector();
 function anchor(){
   target.copy(socket());
   const arm=forearm?.();
   if(arm){
     axis.subVectors(arm.elbow,target).normalize();
     edge.crossVectors(axis,arm.outer).normalize();
     if(edge.lengthSq()>.99){
       out.crossVectors(edge,axis).normalize();
       dock.setFromRotationMatrix(basis.makeBasis(edge,axis,out));
       return target.lerp(arm.elbow,.43).addScaledVector(out,.078);
     }
   }
   dock.setFromEuler(fallback.set(-.24,Math.atan2(-forward.x,-forward.z),-.17));
   const shoulder=feet.clone().addScaledVector(up,1.42);
   return target.lerp(shoulder,.19).addScaledVector(forward,-.052);
 }
 function mount(){
   plate.position.copy(anchor());
   plate.quaternion.copy(dock);
   velocity.set(0,0,0);phase='attached';status='docked';elapsed=motionElapsed=0;waiting=false;clearFrames=0;visual.energize(0);
 }
 function detach(){
   if(phase!=='attached')return false;
   mount();phase='falling';status='detached';detaches++;elapsed=motionElapsed=waitSeconds=attemptObstructions=0;lastObstruction=null;
   velocity.set(forward.z,0,-forward.x).normalize().multiplyScalar(2.75).addScaledVector(forward,1.7);velocity.y=1.7;
   visual.energize(.75);emit?.('armorDetach',plate.position,velocity.clone().normalize());
   return true;
 }
 function recall(){
   if(phase==='attached'||phase==='returning')return false;
   if(plate.position.distanceTo(anchor())>25){status='out-of-range';return false;}
   elapsed=motionElapsed=waitSeconds=clearFrames=attemptObstructions=0;waiting=false;lastObstruction=null;
   departure.copy(plate.position);velocity.y=Math.max(velocity.y,2.4);phase='returning';status='returning';
   visual.energize(1);emit?.('armorReturn',plate.position,target.clone().sub(plate.position).normalize());return true;
 }
 function cancelRecall(){
   if(phase!=='returning')return false;
   // Explicit cancel leaves the same source plate at its last safe transform.
   waiting=false;clearFrames=0;phase='falling';status='cancelled';elapsed=0;velocity.set(0,0,0);visual.energize(.24);return true;
 }
 function failBlocked(){phase='blocked';status='path-blocked';blocked++;waiting=false;clearFrames=0;velocity.set(0,0,0);visual.energize(.28);}
 function update(dt:number){
   if(phase==='attached'){mount();return}
   elapsed+=dt;
   const pos=plate.position;last.copy(pos);
   if(phase==='returning'){
     const dist=pos.distanceTo(anchor());
     if(elapsed>4||dist>26){
       if(waiting)failBlocked();else{phase='falling';status=dist>26?'out-of-range':'timed-out';velocity.set(0,0,0);}
       return;
     }
     // Break free of the ground before the return arc. Both the rise
     // and the homing segment use the same conservative collision sweep.
     const motion=motionElapsed+dt,rise=motion<.215&&pos.y<target.y-.21;
     if(rise)direction.copy(up);
     else direction.subVectors(target,pos).normalize();
     const reach=Math.min(dist,dt*(rise?2.35:3.25+Math.min(13,Math.max(0,motion-.2)*15)));
     const hit=reach>1e-5?ray(pos,direction,reach+.063):undefined;
     if(hit!==undefined&&hit<reach+.042){
       // Traffic may briefly occupy the real returning segment. Keep the
       // last safe pose, do not move through that query or synthesize a dock.
       // One same-ray probe per fixed step; no alternate collision world.
       if(!waiting){
         waiting=true;obstructions++;attemptObstructions++;
         lastObstruction={point:pos.toArray(),direction:direction.toArray(),target:target.toArray(),hitDistance:hit,reach};
         emit?.('armorBlocked',plate.position,direction);
       }
       status='waiting';clearFrames=0;waitSeconds+=dt;velocity.set(0,0,0);visual.energize(.30+.10*Math.sin(elapsed*7)**2);
       if(waitSeconds>=WAIT_BUDGET||attemptObstructions>MAX_OBSTRUCTIONS)failBlocked();
       return;
     }
     if(waiting){
       // Require two consecutive genuinely clear sweep samples. A moving
       // obstacle can enter again; all earlier waiting counts remain bounded.
       waitSeconds+=dt;clearFrames++;
       if(waitSeconds>=WAIT_BUDGET){failBlocked();return;}
       if(clearFrames<2){visual.energize(.32);return;}
       waiting=false;recoveries++;clearFrames=0;status='returning';
     }
     motionElapsed=motion;pos.addScaledVector(direction,reach);
     if(rise){plate.rotateY(dt*10);plate.rotateZ(dt*3.5)}
     else plate.quaternion.rotateTowards(dock,dt*(dist<.35?25:10));
     visual.energize(.65+.35*Math.sin(elapsed*17)**2);travel+=last.distanceTo(pos);
     if(pos.distanceTo(target)<.012&&plate.quaternion.angleTo(dock)<.10){mount();docks++;emit?.('armorDock',pos)}
     return;
   }
   if(phase==='blocked')phase='falling';
   if(phase==='grounded'){
     const support=ray(pos.clone().addScaledVector(up,.05),vector(0,-1,0),.18);
     if(support!==undefined&&support<.15)return;
     phase='falling';
   }
   visual.energize(.18+.12*Math.sin(elapsed*5)**2);
   velocity.y=Math.max(-19,velocity.y-9.81*dt);
   const len=velocity.length()*dt;direction.copy(velocity).normalize();
   const wall=ray(pos,direction,len+.07);
   if(wall!==undefined&&wall<=len+.07){
     if(direction.y<-.25){
       const drop=ray(pos.clone().addScaledVector(up,.22),vector(0,-1,0),.36+len);
       if(drop!==undefined){
         pos.y+=.22-drop+.063;plate.rotation.set(-Math.PI/2,0,.65);phase='grounded';
         velocity.set(0,0,0);return;
       }
     }
     velocity.x=velocity.z=0;velocity.y=Math.min(0,velocity.y);
   }else pos.addScaledVector(direction,len);
   plate.rotation.x+=dt*5;plate.rotation.z+=dt*2;
   travel+=last.distanceTo(pos);
 }
 function reset(){docks=detaches=blocked=travel=obstructions=recoveries=waitSeconds=attemptObstructions=0;lastObstruction=null;departure.set(0,0,0);mount()}
 return {detach,recall,cancelRecall,recallStatus:()=>status,update,reset,ready:()=>phase==='attached',position:plate.position,
   returning:()=>phase==='returning',state:()=>({id:ID,phase,recallStatus:status,docks,detaches,blocked,obstructions,recoveries,waitSeconds,lastObstruction:lastObstruction?{...lastObstruction,point:[...lastObstruction.point],direction:[...lastObstruction.direction],target:[...lastObstruction.target]}:null,travel,departure:departure.toArray(),mount:forearm?'left-forearm':'left-wrist',position:plate.position.toArray(),dockError:plate.position.distanceTo(anchor()),angleError:plate.quaternion.angleTo(dock),visual:visual.stats()}),
   dispose(){visual.dispose();plate.removeFromParent()}};
}
