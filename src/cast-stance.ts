import {Object3D,Vector3,Quaternion,MathUtils} from 'three';
import type {createPlayer} from './player';

type Player = Awaited<ReturnType<typeof createPlayer>>;
type Arm={upper:Object3D;elbow:Object3D;wrist:Object3D};
const up=new Vector3(0,1,0);
const v=()=>new Vector3(),q=()=>new Quaternion();
const smooth=(x:number)=>MathUtils.smoothstep(x,0,1);
const blend=(from:Aim,to:Aim,t:number):Aim=>[MathUtils.lerp(from[0],to[0],t),MathUtils.lerp(from[1],to[1],t),MathUtils.lerp(from[2],to[2],t)];
// Each pair gives the lateral opening, elevation and elbow fold in the
// player's own shoulder frame. Underlying authored clip supplies wrist roll.
// Reach always comes from rotation. Bone translations and scales stay intact.
type Aim = readonly [number,number,number];
type Gesture={a:Aim;b?:Aim;recovery:number};
const gestures:Gesture[]=[
 {a:[.17,.15,.65],recovery:.30},                  // draw back before release
 {a:[.88,.58,.77],b:[.67,-.80,1.18],recovery:.32},
 {a:[.94,1.04,.54],b:[.88,1.02,.57],recovery:.4},
 {a:[.20,.33,.37],b:[.31,-.23,1.40],recovery:.4},
 {a:[1.66,-.48,.34],b:[1.6,-.65,.36],recovery:.36},
 {a:[.62,.09,.43],b:[.63,.13,.41],recovery:.36},
 {a:[.28,-.78,.48],b:[1.12,-.74,1.28],recovery:.28}, // left-hand circuit command
 {a:[.39,.55,.81],b:[.39,.53,.81],recovery:.52},
 {a:[.22,.39,.37],b:[.41,-.18,1.28],recovery:.42},
 {a:[.42,.68,1.28],b:[1.25,-.60,1.18],recovery:.4}, // raised banishing hand
 {a:[-.32,-.46,1.46],b:[-.32,-.46,1.46],recovery:.55} // compressed bilateral stance
];
export function createCastStance(scene:Object3D,player:Player,selected:()=>number){
 const art=scene.getObjectByName('DoomVisual');
 function arm(key:string):Arm|null{
   const links:Record<string,Object3D>={};
   art?.traverse(o=>{for(const name of ['Arm','ForeArm','Hand'])
     if(o.name.endsWith(key+name)||o.name.includes(key+name+'_'))links[name]=o});
   return links.Arm&&links.ForeArm&&links.Hand?{upper:links.Arm,elbow:links.ForeArm,wrist:links.Hand}:null;
 }
 const left=arm('Left'),right=arm('Right');
 let slot=0,age=0,released=false,power=0,releaseStart=0;
 const home=art?.rotation.y??0;
 let offset=0;
 let heldA:Aim|undefined,heldB:Aim|undefined;
 const dynamic=player.harbourMotion;
 const captureGesture=(id:number)=>dynamic||id===3||id===4||id===9;
 function beforeStep(){if(art)art.rotation.y=home}
 function faceFlight(dt:number){
   if(!art?.parent)return;
   if(!player.flying()){
     // A held aerial cast can touch down before the turn finishes.
     if(dynamic&&Math.abs(offset)>.0005){
       offset*=Math.exp(-18*dt);art.rotation.y=home+offset;art.updateWorldMatrix(true,true);
     }else{offset=0;beforeStep()}
     return
   }
   // While strafing in flight the base avatar faces its velocity. Ease the
   // visual group toward the aimed action without changing the flight vector,
   // collision body, camera boom, planted feet, or the authored animation.
   const look=Math.atan2(player.forward.x,player.forward.z);
   const wrap=(n:number)=>Math.atan2(Math.sin(n),Math.cos(n));
   const yaw=wrap(look-art.parent.rotation.y);
   const goal=slot&&!released?yaw:0;
   const d=wrap(goal-offset);
   offset=wrap(offset+MathUtils.clamp(d*(1-Math.exp(-12*dt)),-dt*7.8,dt*7.8));
   if(!slot&&Math.abs(offset)<.0005)offset=0;
   art.rotation.y=home+offset;
   if(offset)art.updateWorldMatrix(true,true);
 }
 const worldQ=q(),parentQ=q(),turn=q(),adjust=q(),a=v(),b=v(),side=v(),front=v(),bearing=v(),dir=v(),pole=v(),goal=v();
 const neutral=q();
 function point(bone:Object3D,end:Object3D,toward:Vector3,weight:number,limit:number){
   if(!bone.parent)return;
   end.getWorldPosition(a);bone.getWorldPosition(b);a.sub(b).normalize();
   turn.setFromUnitVectors(a,toward);
   const angle=2*Math.acos(Math.min(1,Math.abs(turn.w)));
   if(angle<1e-5)return;
   adjust.copy(neutral).slerp(turn,weight*Math.min(1,limit/angle));
   bone.getWorldQuaternion(worldQ);bone.parent.getWorldQuaternion(parentQ);
   bone.quaternion.copy(parentQ.invert().multiply(adjust).multiply(worldQ)).normalize();
   bone.updateWorldMatrix(false,true);
 }
 function direct(arm:Arm,sign:number,pose:Aim,w:number){
   const [open,rise,fold]=pose;
   dir.copy(bearing).addScaledVector(side,sign*open).addScaledVector(up,rise).normalize();
   // Pole vector keeps the elbow down and outward. Shoulder and elbow
   // split the bend, without reflecting the elbow through the wrist.
   pole.copy(side).multiplyScalar(sign*.55).addScaledVector(up,-1);
   pole.addScaledVector(dir,-dir.dot(pole)).normalize();
   goal.copy(dir).multiplyScalar(Math.cos(fold*.48)).addScaledVector(pole,Math.sin(fold*.48));
   point(arm.upper,arm.elbow,goal,w,1.48);
   goal.copy(dir).multiplyScalar(Math.cos(fold*.52)).addScaledVector(pole,-Math.sin(fold*.52));
   point(arm.elbow,arm.wrist,goal,w,1.10);
 }
 function apply(dt:number){
   faceFlight(dt);
   if(!slot||!left||!right||!art)return;
   age+=dt;
   const g=gestures[slot-1];
   power=released?1-smooth((age-.085)/g.recovery):smooth(age/(dynamic?.235:.20));
   if(released&&dynamic&&slot!==1)power*=MathUtils.lerp(releaseStart,1,smooth(age/.078));
   if(released&&age>.085&&power<=.0001){slot=0;return}
   right.upper.getWorldPosition(side);left.upper.getWorldPosition(a);
   side.sub(a);side.y=0;side.normalize();front.crossVectors(up,side).normalize();
   const view=player.forward,relative=Math.atan2(view.dot(side),view.dot(front));
   // Let the torso catch up to a rear target before spreading the arms.
   // The actual crosshair ray remains independent of this pose limit.
   const yaw=MathUtils.clamp(relative,-1.03,1.03)*(dynamic?1-MathUtils.smoothstep(Math.abs(relative),1.78,Math.PI):1);
   const pitch=MathUtils.clamp(Math.asin(MathUtils.clamp(view.y,-1,1)),-.93,.76);
   bearing.copy(front).multiplyScalar(Math.cos(yaw)).addScaledVector(side,Math.sin(yaw)).multiplyScalar(Math.cos(pitch)).addScaledVector(up,Math.sin(pitch));
   let primary=g.a,secondary=g.b;
   if(slot===1){
     const reach=released?1:smooth((age-.22)/.33);
     primary=released?[1.32,-.85,.44]:[1.12,-.92,.77];
     // Swing out from under the cloak, then point the forearm downrange.
     secondary=released?[.78,.115,.24]:[.86+.52*(1-reach),-.09-.64*(1-reach),1.42-.67*reach];
   }
   if(slot===11)bearing.copy(front); // self centered, never reticle directed
   // Three verbs previously shared a static forward-arm silhouette. Keep
   // shoulder and forearm lengths, wrist roll, true sockets and legs intact.
   // The lifting grasp uses two independently timed hands; the still stasis
   // pose deliberately does not repeat this gesture.
   if(slot===3&&!released){
     const closeL=smooth((age-.23)/.56),closeR=smooth((age-.35)/.58);
     primary=blend([1.06,.84,.36],[.78,.94,.95],closeL);
     secondary=blend([1.08,.82,.43],[.69,.77,.98],closeR);
   }
   // Absorption receives into a compact gauntlet cradle; the supporting
   // hand stays low and near the body. Never mimic the high shield brace.
   if(slot===4&&!released){
     const receive=smooth((age-.20)/.38);
     primary=blend([.25,.25,.58],[.36,.06,1.05],receive);
     secondary=blend([.48,-.69,1.32],[.18,-.66,1.54],receive);
   }
   // Inbound siphon reaches, then visibly draws the live source toward the
   // receiver while the other arm remains in a low wide counterbalance.
   if(slot===9&&!released){
     const pull=smooth((age-.23)/.57);
     primary=blend([.17,.52,.17],[.47,.37,1.29],pull);
     secondary=[1.04,-.79,.80];
   }
   if(!released){
     const gather=smooth(age/.58),tension=Math.sin(age*3.8)*.035*smooth(age/.35);
     switch(slot){
       case 1: if(age>.55&&secondary)secondary=[.86,-.09+.016*Math.sin((age-.55)*14),.24];break;
       case 2: // Push the guard out from the ribs, trailing arm catches its weight.
         primary=blend([.28,-.24,1.34],[.55,.47+tension,.42],smooth(age/.32));
         secondary=blend([1.12,-.78,.89],[.19,-.06,1.29],smooth((age-.09)/.36));break;
       case 3: if(secondary)secondary=[secondary[0],secondary[1]+tension,secondary[2]];break;
       case 4: primary=[primary[0],primary[1]+tension,primary[2]+2*tension];break;
       case 5: primary=blend([.4,.28,1.1],[1.68,.48,.62],gather);
         secondary=blend([.38,-.16,.93],[1.34,-.52,.53],gather);break;
       case 6: primary=blend([1.42,.38,.62],[.33,.57,.30],gather);
         secondary=blend([1.22,-.47,.51],[.35,-.33,.35],gather);break;
       case 7: primary=blend([.66,-.56,1.19],[.24,.47,.87],smooth(age/.31));break;
       case 8: primary=blend([1.27,-.55,.78],[.26,1.20+tension,1.04],smooth(age/.96));
         secondary=blend([1.42,-.32,.63],[.25,1.09-tension,.97],smooth((age-.11)/.99));break;
       case 9: primary=[primary[0],primary[1]+tension,primary[2]+tension*2];break;
       case 10: primary=blend([.77,.37,1.3],[.12,.12,.25],smooth(age/.36));
         secondary=[.89,-.98,1.11];break;
       case 11: primary=secondary=blend([1.69,.09,.48],[-.26,-.21,1.44],gather);break;
     }
   }
   if(captureGesture(slot)&&!released){heldA=primary;heldB=secondary;}
   if(released){
     if(slot===11)primary=secondary=[2.62,.30,.20];
     if(slot===3){primary=[.51,.18,.23];secondary=[.48,.21,.25]}
     if(slot===6){primary=[.57,-.35,.52];secondary=[.57,-.34,.51]}
     if(slot===8){primary=[.21,.17,.18];secondary=[.22,.18,.19]}
     if(slot===5){primary=[.22,-.51,.26];secondary=[1.57,-.75,.74]}
     if(slot===10){primary=[.51,.62,1.43];secondary=[1.13,-.66,.9]}
     if(slot===2){primary=[.74,-.5,1.02];secondary=[.58,-.72,1.15]}
     if(slot===7)primary=[.10,-.08,.25];
     if(slot===4){primary=[.71,-.44,1.17];secondary=[.17,.13,.21]}
     if(slot===9){primary=[.09,-.16,1.53];secondary=[.95,-.86,.88]}
   }
   // Extend the held-gesture blend to every Harbour spell. The wide
   // radial opening needs a longer arc than a gauntlet thrust. Keep the
   // instant tap path and sample the real wrists on the original tick.
   if(released&&captureGesture(slot)&&heldA){
     const span=slot===11?.185:slot===8?.145:slot===10?.081:.103;
     const snap=smooth((age+.008)/span);
     primary=blend(heldA,primary,snap);
     if(secondary&&heldB)secondary=blend(heldB,secondary,smooth((age+.008-(slot===3||slot===5?.035:0))/span));
   }
   // Elbows absorb the release after the wrists reach full extension.
   if(released){
     const settle=smooth((age-.13)/.115)*(1-smooth((age-.245)/.16));
     const kick=settle*(slot===8||slot===11?.26:slot===6?.05:.14);
     primary=[primary[0]+kick*.4,primary[1]+kick*.45,Math.min(1.55,primary[2]+kick)];
     if(secondary)secondary=[secondary[0],secondary[1]+kick*.52,Math.min(1.55,secondary[2]+kick)];
   }
   direct(left,-1,primary,power);
   // The off hand is a torso-relative counterweight, not a second aiming
   // ray: prevent it sweeping over the mask/chest when the reticle turns.
   if(slot===4||slot===9)bearing.copy(front);
   if(secondary)direct(right,1,secondary,power);
 }
 function clear(){slot=age=power=offset=0;released=false;heldA=heldB=undefined;beforeStep()}
 // createWorldMotionLayer restores these same four rotations before
 // every mixer update. Invoke once after that layer, including immediate
 // releases that re-sample the clip outside the fixed simulation step.
 // Calibrate the outside of the gauntlet in forearm space once. The
 // bracer follows the actual animated forearm roll, even when turning.
 const localOuter=v();
 function leftForearm(){
   if(!left||!right)return undefined;
   const rot=left.elbow.getWorldQuaternion(q()),elbow=left.elbow.getWorldPosition(v());
   if(localOuter.lengthSq()<1e-5){
     const along=left.wrist.getWorldPosition(v()).sub(elbow).normalize();
     localOuter.copy(left.upper.getWorldPosition(v())).sub(right.upper.getWorldPosition(v())).normalize();
     localOuter.addScaledVector(v().crossVectors(up,localOuter),.38);
     localOuter.addScaledVector(along,-along.dot(localOuter)).normalize().applyQuaternion(rot.clone().invert());
   }
   return {elbow,outer:localOuter.clone().applyQuaternion(rot)};
 }
 const actor={...player,leftForearm,
   prepareCast(kind?:string){slot=selected();age=0;released=false;heldA=heldB=undefined;player.prepareCast(kind)},
   releaseCast(kind?:string){releaseStart=slot===selected()?power:0;if(slot!==selected()||age<.16||released)heldA=heldB=undefined;slot=selected();released=true;age=0;player.releaseCast(kind);apply(0)},
   cast(kind?:string){releaseStart=0;heldA=heldB=undefined;slot=selected();released=true;age=0;player.cast(kind);apply(0)},
   cancelCast(){clear();player.cancelCast()}
 };
 const armTrace=(arm:Arm)=>{const p=arm.upper.getWorldPosition(v()),e=arm.elbow.getWorldPosition(v()),h=arm.wrist.getWorldPosition(v());
   return {shoulder:p.toArray(),elbow:e.toArray(),wrist:h.toArray(),upper:p.distanceTo(e),lower:e.distanceTo(h),alignment:h.clone().sub(e).normalize().dot(player.forward)}};
 return {actor,apply,clear,beforeStep,gesture:()=>slot?{slot,age,released,power}:undefined,stats:()=>({slot,power,released,offset,left:left&&armTrace(left),right:right&&armTrace(right)})};
}
