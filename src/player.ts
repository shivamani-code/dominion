import {createCastBody} from './cast-body';
import gaitData from './harbour-gait.json';
import {harbourPerformance} from './harbour-performance.ts';
import {strideProfile,impactSample} from './harbour-kinetics.ts';
import {
  AnimationAction, AnimationClip, AnimationMixer, Box3, BufferGeometry, DoubleSide, Group, LoopOnce, MathUtils,
  Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, Quaternion, QuaternionLinearInterpolant, QuaternionKeyframeTrack, Ray, Raycaster, Scene, Vector3
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {PlayerNavigationOptions} from './player-navigation';
import type {MutableSurface} from './mutable-surface';
import {createFlightFeel,cruiseCommand,cityFlightPlan,cityFlightSafeSpeed,HARBOUR_FLIGHT,CITY_FLIGHT,CITY_FLIGHT_MOTION,FLIGHT_FEEL} from './flight-feel.ts';
import {createFlightCameraCanopies} from './flight-camera-canopy.ts';
import {createCameraWoodProbe} from './camera-wood-probe.ts';
import {createDoomCloakMotion} from './doom-cloak-motion.ts';
import {applyFlightArticulation,heldElbowSwivels,articulateDoom,createDoomMotion,settleHarbourPose} from './doom-pose-polish.ts';
import {flightLine} from './harbour/flight-line.ts';
import type {DoomSecondaryPose} from './doom-pose-polish.ts';
import {createCameraShafts,nearShaftClutter,alternateShoulders,ordinaryShoulder,contextPathScore,shoulderContinuityPenalty} from './camera-composition.ts';
import type {ContextCameraCandidate} from './camera-composition.ts';

const R = 0.34, H = 1.88, EPS = 0.0001;
const GROUND = 0, MAX_Y = 38, BOUNDS = 70;
const WALK = 4.9, SPRINT = 8.9, AIR = 8.0, BOOST = 13.6;
export const ARMORED_GROUND={walkSpeed:2.15,runSpeed:4.3,walkStride:1.55,runStride:2.04,walkDuty:.62,runDuty:.50,walkLift:.075,runLift:.14} as const;
const KEYS = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','Space','KeyC','KeyF']);
export const SANDBOX_MOBILITY={dashSpeed:19,dashDuration:.21,dashCooldown:.58,upwardSpeed:13.2,airJumpSpeed:6.7} as const;
export const WORLD_MOBILITY={...SANDBOX_MOBILITY,dashSpeed:24.5,dashDuration:.255,dashCooldown:.60,upwardSpeed:14.2} as const;
export type PlayerContactKind='footstep'|'landing'|'dash'|'dashTrail'|'takeoff'|'doubleJump';
export type ContactSurface='asphalt'|'stone'|'grass'|'metal'|'wood'|'unknown';
export interface PlayerContact {kind:PlayerContactKind;surface:ContactSurface;position:Vector3;normal:Vector3;grounded:boolean;strength:number;from?:Vector3;to?:Vector3}
/** The support's own asset names/materials, never proximity to scenery. */
export function contactSurfaceFromSource(name:string):ContactSurface{
  if(/asphalt|road_road|tire|road.?surface/i.test(name))return 'asphalt';
  if(/grass|terrain.?ground|earth|soil|ground.?moss|plant|sand|lawn/i.test(name))return 'grass';
  if(/wood|timber|pergola|plank/i.test(name))return 'wood';
  if(/metal|steel|alumini|iron|rail(?:ing)?|manhole/i.test(name))return 'metal';
  if(/sidewalk|curb|gutter|concrete|brick|stone|pavement|stairs|floor|roof|museum|ramp|tile/i.test(name))return 'stone';
  return 'unknown';
}
/** Direction of a short collision-swept dash in the current view frame. */
export function sandboxDashVector(yaw:number,right:number,forward:number,upward=false,out=new Vector3()){
  if(upward)return out.set(0,1,0);
  if(Math.hypot(right,forward)<.01)forward=1;
  return out.set(Math.cos(yaw)*right+Math.sin(yaw)*forward,0,Math.sin(yaw)*right-Math.cos(yaw)*forward).normalize();
}
/** A deliberate forward air burst follows the view elevation. Side and
 * backwards dodges remain level; the existing upward chord stays vertical. */
export function cityDashVector(yaw:number,pitch:number,right:number,forward:number,upward:boolean,airborne:boolean,casting:boolean,out=new Vector3()){
  sandboxDashVector(yaw,right,forward,upward,out);
  if(!upward&&airborne&&!casting&&(forward>.35||Math.hypot(right,forward)<.01)){
    const angle=clamp(pitch,-.68,.68)*MathUtils.smoothstep(Math.abs(pitch),.08,.30);
    out.multiplyScalar(Math.cos(angle));out.y=Math.sin(angle);
  }
  return out;
}
const up = new Vector3(0,1,0);
const clamp = MathUtils.clamp;
const decay = (rate: number, dt: number) => 1-Math.exp(-rate*dt);
const wrap = (angle: number) => Math.atan2(Math.sin(angle),Math.cos(angle));
/** The authored rig looks +Z; camera yaw is measured from -Z. */
export const avatarYawFromView=(yaw:number)=>Math.atan2(Math.sin(yaw),-Math.cos(yaw));
const overlap = (a0:number,a1:number,b0:number,b1:number) => a0 < b1-EPS && a1 > b0+EPS;

/** A full stride is two footfalls. During a stance half-cycle the foot moves
 * backwards by precisely the root distance; flight/swing has a smooth arc.
 * Distances are metres and never scale or translate a joint. */
export function sampleDistanceGait(cycle:number,stride:number,lift:number){
  const phase=((cycle%1)+1)%1, stance=phase<.5;
  const u=stance?phase*2:(phase-.5)*2;
  const smooth=u*u*(3-2*u);
  return {stance,z:stance?stride*(.25-phase):stride*(-.25+.5*smooth),
    lift:stance?0:Math.sin(Math.PI*u)*lift};
}
type LegChain={upper:Object3D;knee:Object3D;ankle:Object3D;base:Vector3;orientation:Quaternion;upperLength:number;lowerLength:number};

/** Keep the supplied normalized model, skeleton, animation mixer and weights.
 * This optional locomotion layer corrects only three leg joint rotations per
 * leg. Both joints keep their exact local translates/scales. Source animation
 * remains the upper-body/armor motion; the stance correction uses actual
 * geometric travel, an analytic bent-knee solution and the original ankles. */
export function createDistanceGait(art:Object3D,rig:Object3D){
  const chains:LegChain[]=[];
  art.updateWorldMatrix(true,true);
  const baseArt=art.getWorldQuaternion(new Quaternion()).invert();
  const findBone=(suffix:string)=>{let found:Object3D|undefined;rig.traverse(o=>{
    if(new RegExp(suffix+'(?:_|$)','i').test(o.name))found=o;
  });return found;};
  for(const side of ['Left','Right']){
    const upper=findBone(side+'UpLeg'),knee=findBone(side+'Leg'),ankle=findBone(side+'Foot');
    if(!upper||!knee||!ankle||knee.parent!==upper||ankle.parent!==knee)return null;
    const a=upper.getWorldPosition(new Vector3()), b=knee.getWorldPosition(new Vector3()), c=ankle.getWorldPosition(new Vector3());
    const upperLength=a.distanceTo(b),lowerLength=b.distanceTo(c);
    // A one metre leg chain is expected for the supplied 1.90m rig.
    // If a different source skeleton is substituted, never guess its joints.
    if(upperLength<.26||upperLength>.64||lowerLength<.26||lowerLength>.64)return null;
    chains.push({upper,knee,ankle,base:art.worldToLocal(c.clone()),
      orientation:baseArt.clone().multiply(ankle.getWorldQuaternion(new Quaternion())),
      upperLength,lowerLength});
  }
  const middleZ=(chains[0].base.z+chains[1].base.z)*.5;
  const artQ=new Quaternion(),parentQ=new Quaternion(),rot=new Quaternion(),q=new Quaternion(),footOriginal=new Quaternion(),swingQ=new Quaternion();
  const artRight=new Vector3();
  const hip=new Vector3(),kneeBefore=new Vector3(),ankleBefore=new Vector3(),desired=new Vector3(),wantedKnee=new Vector3(),
    axis=new Vector3(),bend=new Vector3(),originalBend=new Vector3(),gaitBend=new Vector3(),currentDir=new Vector3(),targetDir=new Vector3(),jointPos=new Vector3();
  const setWorld=(bone:Object3D,worldQ:Quaternion)=>{
    if(!bone.parent)return;
    bone.parent.getWorldQuaternion(parentQ);
    bone.quaternion.copy(parentQ.invert().multiply(worldQ)).normalize();
    bone.updateWorldMatrix(false,true);
  };
  const aimJoint=(joint:Object3D,child:Object3D,target:Vector3)=>{
    joint.getWorldPosition(jointPos);
    child.getWorldPosition(currentDir).sub(jointPos).normalize();
    targetDir.copy(target).sub(jointPos).normalize();
    if(currentDir.lengthSq()<.5||targetDir.lengthSq()<.5)return;
    rot.setFromUnitVectors(currentDir,targetDir);
    joint.getWorldQuaternion(q);q.premultiply(rot);
    setWorld(joint,q);
  };
  const solve=(leg:LegChain,target:Vector3,orientation:Quaternion,weight:number)=>{
      leg.upper.getWorldPosition(hip);leg.knee.getWorldPosition(kneeBefore);leg.ankle.getWorldPosition(ankleBefore);
      leg.ankle.getWorldQuaternion(footOriginal);
      desired.copy(target).lerpVectors(ankleBefore,target,weight);
      axis.subVectors(desired,hip);
      const d=clamp(axis.length(),Math.abs(leg.upperLength-leg.lowerLength)+.012,leg.upperLength+leg.lowerLength-.006);
      if(axis.lengthSq()<1e-8)return;
      axis.normalize();desired.copy(hip).addScaledVector(axis,d);
      originalBend.subVectors(kneeBefore,hip);originalBend.addScaledVector(axis,-originalBend.dot(axis));
      gaitBend.set(0,0,1).applyQuaternion(artQ);gaitBend.addScaledVector(axis,-gaitBend.dot(axis)).normalize();
      if(gaitBend.lengthSq()<.5){artRight.set(1,0,0).applyQuaternion(artQ);gaitBend.copy(artRight).addScaledVector(axis,-artRight.dot(axis)).normalize();}
      if(originalBend.lengthSq()>1e-8){originalBend.normalize();bend.copy(originalBend).lerp(gaitBend,weight).normalize();}
      else bend.copy(gaitBend);
      if(bend.lengthSq()<.5)bend.copy(gaitBend);
      const along=(leg.upperLength**2-leg.lowerLength**2+d*d)/(2*d);
      const height=Math.sqrt(Math.max(0,leg.upperLength**2-along**2));
      wantedKnee.copy(hip).addScaledVector(axis,along).addScaledVector(bend,height);
      aimJoint(leg.upper,leg.knee,wantedKnee);aimJoint(leg.knee,leg.ankle,desired);
      q.copy(orientation).slerp(footOriginal,1-weight);setWorld(leg.ankle,q);
  };
  const target=new Vector3(),orientation=new Quaternion();
  const apply=(cycle:number,stride:number,lift:number,weight:number,bodyDrop:number,settle=false)=>{
    if(weight<.001)return;
    art.updateWorldMatrix(true,true);art.getWorldQuaternion(artQ);
    for(let i=0;i<chains.length;i++){
      const leg=chains[i],sample=settle?{stance:true,z:leg.base.z-middleZ,lift:0}:sampleDistanceGait(cycle+i*.5,stride,lift);
      target.set(leg.base.x,leg.base.y+bodyDrop+sample.lift,middleZ+sample.z);art.localToWorld(target);
      orientation.copy(artQ).multiply(leg.orientation);
      orientation.premultiply(swingQ.setFromAxisAngle(artRight.set(1,0,0).applyQuaternion(artQ),sample.stance?0:-.12*sample.lift/Math.max(.001,lift)));
      solve(leg,target,orientation,weight);
    }
  };
  const applyTargets=(targets:readonly {point:Vector3;orientation:Quaternion;weight:number}[])=>{
    art.updateWorldMatrix(true,true);art.getWorldQuaternion(artQ);
    for(let i=0;i<chains.length;i++)if(targets[i]?.weight>.001)solve(chains[i],targets[i].point,targets[i].orientation,targets[i].weight);
  };
  return {apply,applyTargets,chains};
}


const curve=(u:number)=>{const x=clamp(u,0,1);return x*x*(3-2*x);};
export const LAND_SETTLE_SECONDS=.34;
/** Fast eccentric knee load then slower armored rise, not a symmetric
 * sine that reaches its deepest crouch well after ground contact. */
export function landingWeight(remaining:number,strength:number){
  if(remaining<=0)return 0;
  const age=LAND_SETTLE_SECONDS-remaining;
  return clamp(strength,0,1)*(age<.07?curve(age/.07):1-curve((age-.07)/(LAND_SETTLE_SECONDS-.07)));
}
/** Walk includes overlapping stance (double support) instead of the old
 * always-half-cycle jog. Swing is C1 in *local* stride distance: heel/toe
 * speed matches the zero-world-velocity plant at the two boundaries. */
export function sampleArmoredGait(cycle:number,stride:number,lift:number,duty:number){
  const phase=((cycle%1)+1)%1,stance=phase<duty;
  const u=stance?phase/duty:(phase-duty)/(1-duty);
  const reach=stride*duty*.5, tangent=-stride*(1-duty);
  let z=reach-stride*phase;
  if(!stance){const a=u*u,b=a*u;z=(2*b-3*a+1)*(-reach)+(b-2*a+u)*tangent+(-2*b+3*a)*reach+(b-a)*tangent;}
  return {phase,stance,u,z,lift:stance?0:Math.pow(Math.sin(Math.PI*u),1.65)*lift,
    pitch:stance?0:Math.sin(Math.PI*2*u)*.10};
}
/** Derive a low-amplitude walk base from existing source tracks. No
 * external animation, retarget or modified GLB. The stance/feet themselves
 * come from actual world-space support, not this in-place clip. */
export function createArmorWalkClip(idle:AnimationClip,run:AnimationClip){
  const idleTracks=new Map(idle.tracks.map(t=>[t.name,t]));
  const count=33,times=Float32Array.from({length:count},(_,i)=>i/(count-1)),tracks:QuaternionKeyframeTrack[]=[];
  const a=new Quaternion(),b=new Quaternion();
  for(const rt of run.tracks){
    const it=idleTracks.get(rt.name);if(!it||!rt.name.endsWith('.quaternion'))continue;
    const i0=new QuaternionLinearInterpolant(it.times,it.values,4),r0=new QuaternionLinearInterpolant(rt.times,rt.values,4);
    const values=new Float32Array(count*4);
    const amp=/Cloak/i.test(rt.name)?.24:/ForeArm|Hand/i.test(rt.name)?.37:/Arm/i.test(rt.name)?.43:/Leg|Foot/i.test(rt.name)?.56:/Spine|Hips/i.test(rt.name)?.26:.35;
    for(let n=0;n<count;n++){const t=n/(count-1);a.fromArray(i0.evaluate(t*idle.duration)).normalize();b.fromArray(r0.evaluate(t*run.duration)).normalize();a.slerp(b,amp).normalize().toArray(values,n*4);}
    // Seam ends exactly match the first key so no uncontrolled loop snap.
    values.set(values.subarray(0,4),(count-1)*4);
    tracks.push(new QuaternionKeyframeTrack(rt.name,times,values));
  }
  return tracks.length?new AnimationClip('ArmorWalk-derived',1,tracks):null;
}
export type ArmoredGaitMode='walk'|'run'|'stop'|'air';
type GroundFrame={root:Vector3;yaw:number;direction:Vector3;speed:number;cycle:number;stride:number;lift:number;duty:number;dt:number;moving:boolean;mode:ArmoredGaitMode};
type FloorSample=(x:number,z:number,rootY:number)=>number|undefined;
/** Solve a sole plane from actual contacts at a small boot footprint. Don't
 * turn a discrete stair/curb edge or a missing triangle into a steep ramp.
 * The solver only requests these four rays on confirmed support changes or
 * a low-rate planted-foot refresh, never as a per-frame full-body ray rig. */
export function sampleArmoredSole(x:number,z:number,rootY:number,yaw:number,center:number,query:FloorSample){
  const s=Math.sin(yaw),c=Math.cos(yaw);
  const slope=(dx:number,dz:number,r:number)=>{
    const a=query(x+dx*r,z+dz*r,rootY),b=query(x-dx*r,z-dz*r,rootY);
    if(a===undefined||b===undefined||!Number.isFinite(a+b+center))return 0;
    const hi=a-center,lo=center-b;
    if(Math.abs(hi-lo)>.012||Math.max(Math.abs(hi),Math.abs(lo))>r*.53)return 0;
    return clamp(Math.atan2(a-b,2*r),-.32,.32);
  };
  return {pitch:-slope(s,c,.118),roll:slope(c,-s,.068)};
}
/** Independent contact planner: a stance ankle is locked in WORLD space;
 * the root can turn underneath it without changing that plant. Exceptional
 * overreach/pivot gets a short lifted recovery step rather than stretching a
 * shin or translating a joint. Real support query supplies the ankle height.
 * Feet have bounded orientation and reach; solver diagnostics expose what
 * was actually planted (only when reachable and floor sampled). */
export function createArmoredContactGait(art:Object3D,ik:NonNullable<ReturnType<typeof createDistanceGait>>,queryFloor:FloorSample,captured=false,predictive=false){
  type Foot={anchor:Vector3;point:Vector3;orientation:Quaternion;offset:Vector3;from:Vector3;target:Vector3;
    floor:number;floorAt:number;floorKnown:boolean;initialized:boolean;wasStance:boolean;planted:boolean;
    yaw:number;lastYaw:number;pivotT:number;pivot:boolean;settleT:number;weight:number;
    toeOff:number;previewAt:number;touchY:number;crest:number;knownAhead:boolean;
    sampleX:number;sampleZ:number;sampleYaw:number;sampleAt:number;solePitch:number;soleRoll:number;slopePitch:number;slopeRoll:number};
  const feet:Foot[]=ik.chains.map(()=>({anchor:new Vector3(),point:new Vector3(),orientation:new Quaternion(),offset:new Vector3(),
    from:new Vector3(),target:new Vector3(),floor:0,floorAt:0,floorKnown:false,initialized:false,wasStance:false,planted:false,yaw:0,lastYaw:0,pivotT:0,pivot:false,settleT:0,weight:1,
    toeOff:0,previewAt:-1,touchY:0,crest:0,knownAhead:false,
    sampleX:0,sampleZ:0,sampleYaw:0,sampleAt:-1,solePitch:0,soleRoll:0,slopePitch:0,slopeRoll:0}));
  const priorPoint=new Vector3(),correctionStep=new Vector3(),tmp=new Vector3(),nominal=new Vector3(),side=new Vector3(),rootForward=new Vector3(),travelDir=new Vector3(),hip=new Vector3(),base=new Vector3(),artQ=new Quaternion(),pitchQ=new Quaternion();
  let clock=0,mode:ArmoredGaitMode='air',stepCount=0,wasMoving=false,settleClock=0,settleFirst=0;
  const middleZ=predictive?0:(ik.chains[0].base.z+ik.chains[1].base.z)*.5;
  const touch=new Vector3(),near=new Vector3();
  let previews=0,clearance=0,lastRootY=0,supportLag=0,sink=0,grounded=false;
  const limb=ik.chains.flatMap(leg=>[leg.upper,leg.knee,leg.ankle])
    .map((bone,i)=>({bone,prior:bone.quaternion.clone(),rate:[16,22.5,20][i%3]}));
  let havePose=false;
  // The clip mixer precedes IK. Limit the residual kick after solving too,
  // including the frame that acquires or relinquishes ground contact.
  const absorb=(dt:number,brake=0)=>{
    if(!predictive)return;
    // Unroll the boots ahead of a grounded dash stop so the sole can
    // take load without pivoting on a fixed ankle for several frames.
    if(brake>0){
      art.getWorldQuaternion(artQ);
      for(const leg of ik.chains){
        leg.ankle.parent!.getWorldQuaternion(pitchQ).invert().multiply(artQ).multiply(leg.orientation);
        leg.ankle.quaternion.slerp(pitchQ,curve(brake)).normalize()
      }
    }
    for(const {bone,prior,rate} of limb){
      const arc=prior.angleTo(bone.quaternion),maxStep=rate*Math.min(dt,.06);
      if(havePose&&arc>maxStep)bone.quaternion.slerp(prior,1-maxStep/arc).normalize();
      prior.copy(bone.quaternion)
    }
    havePose=true
  };
  // Preview a full same-foot stride (two footfalls) from late stance.
  // Reproject as the actor turns. Only use a confirmed, reachable floor.
  const preview=(f:Foot,g:GroundFrame,x:number,phase:number)=>{
    if(clock<f.previewAt)return;
    f.previewAt=clock+(g.mode==='run'?.064:.091);
    const ahead=g.stride*(1-phase+g.duty*.5);
    touch.copy(g.root).addScaledVector(side,x).addScaledVector(travelDir,ahead);
    near.copy(f.point).lerp(touch,.55);
    const next=queryFloor(touch.x,touch.z,g.root.y);
    const mid=queryFloor(near.x,near.z,g.root.y);
    f.knownAhead=next!==undefined&&Number.isFinite(next)&&Math.abs(next-g.root.y)<=.405;
    if(!f.knownAhead)return;
    f.touchY=next!;
    f.crest=Math.max(f.toeOff,f.touchY,mid!==undefined&&Number.isFinite(mid)&&mid-g.root.y<.34?mid:f.toeOff);
    previews++;
  };
  const setFloor=(f:Foot,x:number,z:number,rootY:number,force=false)=>{
    if(!force&&clock-f.floorAt<.075)return;
    const h=queryFloor(x,z,rootY);f.floorKnown=h!==undefined;f.floor=h??rootY-.022;f.floorAt=clock;
  };
  const reset=(all=false)=>{grounded=false;supportLag=sink=0;if(all)havePose=false;mode='air';wasMoving=false;settleClock=0;for(const f of feet){f.initialized=false;f.planted=false;f.wasStance=false;f.pivot=false;f.weight=0;f.sampleAt=f.previewAt=-1;f.knownAhead=false;f.solePitch=f.soleRoll=f.slopePitch=f.slopeRoll=0;}if(all){clock=0;stepCount=previews=clearance=0;}};
  const applyCurrent=()=>{
    if(predictive&&havePose){for(const s of limb)s.bone.quaternion.copy(s.prior)}
    else ik.applyTargets(feet)
  };
  const update=(g:GroundFrame)=>{
    clock+=g.dt;mode=g.mode;
    if(predictive){
      // A stair can raise the physics root by a full riser in one sweep.
      // Let the legs take the initial load, then ease the pelvis up.
      supportLag=grounded?clamp((supportLag+lastRootY-g.root.y)*Math.exp(-17*g.dt),-.17,.17):0;
      lastRootY=g.root.y;grounded=true;art.position.y+=supportLag;
    }
    art.updateWorldMatrix(true,true);art.getWorldQuaternion(artQ);
    side.set(1,0,0).applyQuaternion(artQ);side.y=0;side.normalize();
    rootForward.set(0,0,1).applyQuaternion(artQ);rootForward.y=0;rootForward.normalize();
    travelDir.copy(g.direction);travelDir.y=0;if(travelDir.lengthSq()<.01)travelDir.copy(rootForward);else travelDir.normalize();
    const strikes:{position:Vector3;index:number}[]=[];
    if(!g.moving&&wasMoving){
      settleClock=0;settleFirst=feet[0].planted?1:0;
      for(const f of feet){f.from.copy(f.point);f.pivot=false;f.settleT=0;}
    }
    if(!g.moving)settleClock+=g.dt;
    for(let i=0;i<feet.length;i++){
      const f=feet[i],leg=ik.chains[i],sample=sampleArmoredGait(g.cycle+i*.5,g.stride,g.lift,g.duty);
      // Actual travel direction, not model +Z. At turn initiation this makes
      // the swing step sideways/backwards safely as the hips catch up.
      base.copy(g.root).addScaledVector(side,leg.base.x).addScaledVector(rootForward,leg.base.z);
      nominal.copy(g.root).addScaledVector(side,leg.base.x).addScaledVector(rootForward,middleZ).addScaledVector(travelDir,sample.z);

      if(!f.initialized){
        setFloor(f,base.x,base.z,g.root.y,true);
        // Start on the actual current base foot, not a distant stride
        // endpoint. It receives a planned swing before relocating.
        f.point.copy(base);f.point.y=f.floor+leg.base.y;f.anchor.copy(f.point);
        f.offset.copy(f.point).sub(nominal);f.offset.y=0;f.toeOff=f.floor;
        f.from.copy(f.point);f.target.copy(f.point);f.yaw=g.yaw;f.lastYaw=g.yaw;
        f.wasStance=sample.stance;f.planted=f.floorKnown;f.pivot=false;f.initialized=true;f.weight=1;
      }
      if(predictive&&g.moving){
        if(sample.stance)f.toeOff=f.point.y-leg.base.y;
        if(f.wasStance&&!sample.stance)f.previewAt=-1;
        if(!sample.stance||sample.u>.66)preview(f,g,leg.base.x,sample.phase);
      }else f.knownAhead=false;
      // Release the terrain solver during swing so the recorded knee and heel
      // recovery survive. Restore full support before the next heel strike.
      f.weight=captured&&g.moving&&!sample.stance
        ?1-curve(Math.min(sample.u,1-sample.u)/(predictive?.31:.24)):1;
      const held=f.planted,priorYaw=f.yaw;
      priorPoint.copy(f.point);
      if(!g.moving){
        // Finish each foot separately when stopping; a planted other foot
        // stays in place. Stationary turn/land settlement also uses neutral
        // supported targets rather than freezing a raised run shoe.
        setFloor(f,base.x,base.z,g.root.y,clock-f.floorAt>.10);
        f.target.copy(base);f.target.y=f.floor+leg.base.y;
        const delay=i===settleFirst?0:.095;
        if(wasMoving){f.from.copy(f.point);f.settleT=0;}
        if(settleClock<.30){
          const u=clamp((settleClock-delay)/.17,0,1);
          f.point.copy(f.from).lerp(f.target,curve(u));
          if(u>0&&u<1)f.point.y+=.047*Math.sin(u*Math.PI);
          f.planted=(u===0||u===1)&&f.floorKnown;
        }else{
          // Handle actual small body turn when standing/casting with a
          // short toe pivot; no sudden frozen leg angle.
          const shift=f.point.distanceTo(f.target);
          if(shift>.018){const k=1-Math.exp(-14*g.dt);f.point.lerp(f.target,k);f.planted=false;}
          else{if(!f.planted)f.point.copy(f.target);f.planted=f.floorKnown;}
        }
        f.anchor.copy(f.point);f.wasStance=true;f.yaw=wrap(f.yaw+wrap(g.yaw-f.yaw)*decay(13,g.dt));f.pivot=false;
      }else if(sample.stance){
        const plantedNow=!f.wasStance;
        if(plantedNow){
          setFloor(f,nominal.x,nominal.z,g.root.y,true);f.anchor.copy(nominal);f.anchor.y=f.floor+leg.base.y;f.yaw=g.yaw;f.pivot=false;
          f.planted=f.floorKnown;if(f.floorKnown){strikes.push({position:new Vector3(f.anchor.x,f.floor,f.anchor.z),index:i});}
        }else if(clock-f.floorAt>.18){
          setFloor(f,f.anchor.x,f.anchor.z,g.root.y,true);
          if(f.floorKnown)f.anchor.y=f.floor+leg.base.y;
        }
        // Build a short recovery step only if actual anchor is unreachable
        // or strongly dragged off natural track by a turn. No false stance
        // claim during a corrective moving foot.
        leg.upper.getWorldPosition(hip);const reach=leg.upperLength+leg.lowerLength-.010;
        const twist=Math.abs(wrap(g.yaw-f.yaw));
        const horizontal=Math.hypot(f.anchor.x-nominal.x,f.anchor.z-nominal.z);
        if(!f.pivot&&(f.anchor.distanceTo(hip)>reach+(predictive?.149:.035)||horizontal>.30||twist>.57)){
          f.pivot=true;f.pivotT=0;f.from.copy(f.anchor);f.lastYaw=f.yaw;
        }
        if(f.pivot){
          f.pivotT=Math.min(1,f.pivotT+g.dt/.115);
          setFloor(f,nominal.x,nominal.z,g.root.y,f.pivotT>=1);
          tmp.copy(nominal);tmp.y=f.floor+leg.base.y;
          f.point.copy(f.from).lerp(tmp,curve(f.pivotT));f.point.y+=.06*Math.sin(Math.PI*f.pivotT);
          f.yaw=wrap(f.lastYaw+wrap(g.yaw-f.lastYaw)*curve(f.pivotT));
          f.planted=false;
          if(f.pivotT>=1){f.anchor.copy(f.point);f.pivot=false;f.planted=f.floorKnown;}
        }else{f.point.copy(f.anchor);f.planted=f.floorKnown;}
        f.wasStance=true;
      }else{
        if(f.wasStance||f.pivot){f.offset.copy(f.point).sub(nominal);f.offset.y=0;f.lastYaw=f.yaw;f.pivot=false;}
        f.point.copy(nominal).addScaledVector(f.offset,1-curve(sample.u));
        setFloor(f,f.point.x,f.point.z,g.root.y,sample.u>.88);
        f.point.y=f.floor+leg.base.y+sample.lift;
        if(predictive&&f.knownAhead){
          // Keep hip-driven FK through level recovery. A riser or lip
          // engages only as much IK as needed to clear the obstacle.
          const u=sample.u,arch=Math.sin(Math.PI*u);
          const rise=f.touchY-f.toeOff;
          const obstacle=Math.max(0,f.crest-Math.max(f.toeOff,f.touchY));
          const terrain=curve((Math.abs(rise)+obstacle-.013)/.095);
          const ramp=rise>0?curve(u/.59):curve((u-.41)/.59);
          const extra=terrain*arch*(.046+obstacle);
          const goal=f.toeOff+rise*ramp+leg.base.y+sample.lift+extra;
          f.point.y=MathUtils.lerp(f.point.y,goal,terrain);
          f.weight=Math.max(f.weight,terrain*(.43+.47*arch));
          clearance=Math.max(clearance,extra);
        }
        f.yaw=wrap(f.lastYaw+wrap(g.yaw-f.lastYaw)*curve(sample.u));
        f.wasStance=false;f.planted=false;
      }
      // Collision-induced reversals or a newly discovered curb must not
      // send an ankle across an entire stride in one frame. Large target
      // moves become a short corrective stepping turn instead.
      correctionStep.copy(f.point).sub(priorPoint);
      // The swing's Hermite derivative peaks around 1.5 * speed /
      // (1-duty) in world coordinates. At higher authored sprint/walk
      // speeds, a fixed 5.6m/s clamp prevented the foot from ever reaching
      // its next legitimate stance, silencing true footsteps entirely.
      // Keep the tighter limit during ordinary locked stance/pivots.
      const naturalSwing=(!sample.stance||!f.wasStance)&&g.moving?Math.min(15,1.67*g.speed/Math.max(.33,1-g.duty)):0;
      const maxCorrection=Math.max(.018,g.dt*Math.max(g.mode==='run'?7.5:5.6,naturalSwing));
      if(correctionStep.length()>maxCorrection){
        f.point.copy(priorPoint).add(correctionStep.clampLength(0,maxCorrection));f.planted=false;
        if(g.moving&&sample.stance&&!f.pivot){f.pivot=true;f.pivotT=0;f.from.copy(f.point);f.lastYaw=f.yaw;}
      }
      if(f.planted&&f.floorKnown&&(clock-f.sampleAt>.48||Math.hypot(f.point.x-f.sampleX,f.point.z-f.sampleZ)>.07||Math.abs(wrap(f.yaw-f.sampleYaw))>.23)){
        const shape=sampleArmoredSole(f.point.x,f.point.z,g.root.y,f.yaw,f.floor,queryFloor);
        f.slopePitch=shape.pitch;f.slopeRoll=shape.roll;f.sampleX=f.point.x;f.sampleZ=f.point.z;f.sampleYaw=f.yaw;f.sampleAt=clock;
      }
      if(predictive&&f.planted&&held)f.yaw=priorYaw;
      else if(predictive&&f.planted){
        // A freshly loaded sole takes the plane at contact. Hold that
        // orientation for the whole plant, including the delayed stop foot.
        f.solePitch=f.slopePitch;f.soleRoll=f.slopeRoll;
      }
      const response=predictive&&f.planted?0:decay(f.planted?16:9,g.dt);
      f.solePitch=MathUtils.lerp(f.solePitch,f.planted?f.slopePitch:0,response);
      f.soleRoll=MathUtils.lerp(f.soleRoll,f.planted?f.slopeRoll:0,response);
      f.orientation.setFromAxisAngle(up,f.yaw)
        .multiply(pitchQ.setFromAxisAngle(tmp.set(1,0,0),f.solePitch))
        .multiply(pitchQ.setFromAxisAngle(tmp.set(0,0,1),f.soleRoll)).multiply(leg.orientation);
      if(g.moving&&!sample.stance)f.orientation.premultiply(pitchQ.setFromAxisAngle(side,sample.pitch));
    }
    if(predictive){
      // A slightly lowered pelvis keeps both locked ankles inside the
      // reachable sphere. Ease out of the load after the toe leaves.
      let need=0;
      for(let i=0;i<feet.length;i++)if(feet[i].planted){
        const leg=ik.chains[i],p=feet[i].point;
        leg.upper.getWorldPosition(hip);
        const reach=leg.upperLength+leg.lowerLength-.021;
        const height=Math.sqrt(Math.max(0,reach*reach-(hip.x-p.x)**2-(hip.z-p.z)**2));
        need=Math.max(need,hip.y-p.y-height)
      }
      sink=Math.min(.153,Math.max(need,sink*Math.exp(-g.dt*14)));
      art.position.y-=sink
    }
    wasMoving=g.moving;ik.applyTargets(feet);absorb(g.dt);
    // IK reach is a final truth gate. A stance flag must mean the actual
    // animated ankle attained its anchor, not just the planner requested it.
    for(let i=0;i<feet.length;i++)if(feet[i].planted){
      const ankle=ik.chains[i].ankle;
      const miss=ankle.getWorldPosition(tmp).distanceTo(feet[i].point);
      // A heel coming down from flight can attain its ankle target
      // while the boot is still rolling. Wait until the sole is flat.
      if(miss>(predictive?.008:.024)||(predictive&&ankle.getWorldQuaternion(pitchQ).angleTo(feet[i].orientation)>.037))
        feet[i].planted=false;
    }
    const confirmed=strikes.filter(e=>feet[e.index].planted);stepCount+=confirmed.length;return confirmed;
  };
  return {update,reset,applyCurrent,absorb,stats:()=>({gaitMode:mode,stance:feet.map(f=>f.planted) as [boolean,boolean],
    footAnchors:[feet[0].point.toArray(),feet[1].point.toArray()] as [number[],number[]],soleAngles:feet.map(f=>[f.solePitch,f.soleRoll]),stepCount,previews,clearance})};
}

export type WorldLocomotion='idle'|'ground'|'takeoff'|'apex'|'fall'|'land'|'flight'|'dash';
export type WorldCastState='idle'|'anticipate'|'hold'|'release'|'recover';
export const DOOM_CAST_PROFILES={
  // Rotations are radians about the normalized body's own axes. The
  // supplied Cast keyframes remain the core of the gauntlet gesture.
  // Contrasting, bounded off-hand/shoulder poses are original game poses.
  'mystic-bolt':       {hold:.25, leftLift:.10,leftOpen:.08,rightLift:0,rightOpen:0,lean:.02,release:.385,recovery:.30},
  'sorcerous-barrier': {hold:.34, leftLift:.60,leftOpen:.08,rightLift:.08,rightOpen:.15,lean:-.05,release:.38,recovery:.32},
  'mystic-bind':       {hold:.32, leftLift:.42,leftOpen:.29,rightLift:.15,rightOpen:.23,lean:-.09,release:.385,recovery:.40},
  'energy-absorption': {hold:.26, leftLift:.51,leftOpen:.02,rightLift:-.18,rightOpen:-.11,lean:-.11,release:.385,recovery:.40},
  'apparition-surge':  {hold:.25, leftLift:.21,leftOpen:.21,rightLift:-.12,rightOpen:.22,lean:.09,release:.385,recovery:.36},
  'stasis-field':      {hold:.34, leftLift:.08,leftOpen:.18,rightLift:.09,rightOpen:.18,lean:-.01,release:.385,recovery:.36},
  'sentinel-command':  {hold:.32, leftLift:.18,leftOpen:.06,rightLift:.12,rightOpen:.26,lean:.045,release:.385,recovery:.28},
  'amplified-sorcery': {hold:.30, leftLift:.58,leftOpen:.28,rightLift:.16,rightOpen:.24,lean:-.09,release:.385,recovery:.52},
  'power-siphon':      {hold:.31, leftLift:.46,leftOpen:.09,rightLift:-.16,rightOpen:.10,lean:-.13,release:.31,recovery:.42},
  'banish':     {hold:.33, leftLift:.52,leftOpen:.11,rightLift:-.22,rightOpen:.06,lean:-.035,release:.37,recovery:.40},
  'radial-burst':     {hold:.24, leftLift:.16,leftOpen:-.26,rightLift:.16,rightOpen:-.26,lean:.16,release:.39,recovery:.55}
} as const;
export type DoomCastProfile=keyof typeof DOOM_CAST_PROFILES;
export function doomCastProfile(kind?:string):DoomCastProfile {
  if(kind && Object.hasOwn(DOOM_CAST_PROFILES,kind))return kind as DoomCastProfile;
  if(kind==='shield'||kind==='ward')return 'sorcerous-barrier';
  if(kind==='grasp'||kind==='gravity')return 'mystic-bind';
  if(kind==='ultimate'||kind==='raze')return 'amplified-sorcery';
  if(kind==='rupture'||kind==='pulse')return 'apparition-surge';
  return 'mystic-bolt';
}
export function castEnvelope(worldCastState:WorldCastState,worldCastProfile:DoomCastProfile,castAge:number,harbour=false){
  const profile=DOOM_CAST_PROFILES[worldCastProfile];
  if(worldCastState==='anticipate'||worldCastState==='hold'){
    // Bring the charged hand into line before release. No change to the
    // instant release frame or to the timing of the spell itself.
    const ready=harbour?curve((castAge-.155)/.196):0;
    if(harbour)return {weight:curve(castAge/.20),phase:MathUtils.lerp(profile.hold,profile.release,ready)};
    return {weight:curve(castAge/.14),phase:profile.hold*curve(castAge/.20)};
  }
  if(worldCastState==='release')return {weight:1,phase:Math.min(.65,profile.release+castAge*.12)};
  if(worldCastState==='recover')return {weight:1-curve(castAge/profile.recovery),phase:MathUtils.lerp(profile.release+.012,.94,curve(castAge/profile.recovery))};
  return {weight:0,phase:0};
}
export interface WorldMotionPose {locomotion:WorldLocomotion;airTime:number;vertical:number;landWeight:number;
  castState:WorldCastState;castProfile:DoomCastProfile;castWeight:number;castPhase:number;aimTwist:number;aimPitch:number;moving:boolean;secondary?:DoomSecondaryPose;
  capturedGround?:boolean;bakedMotion?:boolean;dashPhase?:number;dashSpeed?:number}
/** A masked upper-body pose over independent base locomotion. Restore base
 * quaternions before the mixer evaluates again: Three's PropertyMixer can
 * skip unchanged keyframes, so accumulating manual rotations without this
 * restore would corrupt the rig. No joint position or scale is authored. */
export function createWorldMotionLayer(art:Object3D,rig:Object3D,cast:AnimationClip){
  const bones=new Map<string,Object3D>(),byName=new Map<string,Object3D>();
  rig.traverse(o=>{byName.set(o.name,o);byName.set(o.uuid,o);
    const match=o.name.match(/(?:mixamorig:?)?(Hips|Spine[12]?|Neck|Head|(?:Left|Right)(?:Shoulder|UpLeg|Leg|Foot|Arm|ForeArm|Hand))(?:_|$)/);
    if(match)bones.set(match[1],o);
  });
  const keys=['Spine','Spine1','Spine2','Head','LeftArm','LeftForeArm','LeftHand','RightArm','RightForeArm','RightHand'];
  const upper=cast.tracks.flatMap(track=>{
    if(!track.name.endsWith('.quaternion'))return [];
    const bone=byName.get(track.name.slice(0,-11));if(!bone||!keys.some(k=>bones.get(k)===bone))return [];
    return [{bone,sampler:new QuaternionLinearInterpolant(track.times,track.values,4)}];
  });
  if(upper.length<8||!bones.has('LeftUpLeg')||!bones.has('RightArm'))return null;
  // Include hips/legs modified by the independent stance IK, so a held
  // animation or zero-time sample never starts from the previous IK result.
  const saved=Array.from(bones.values(),bone=>({bone,q:bone.quaternion.clone()}));
  // The original Cast has no clavicle channels. Withdraw the new animated
  // clavicles into the supplied cast frame before its shoulder-to-wrist solve.
  const socketBases=['LeftShoulder','RightShoulder'].flatMap(name=>{
    const bone=bones.get(name);return bone?[{bone,rest:bone.quaternion.clone()}]:[]
  });
  const restore=()=>{for(const {bone,q} of saved)bone.quaternion.copy(q);};
  const capture=()=>{for(const {bone,q} of saved)q.copy(bone.quaternion);};
  const artQ=new Quaternion(),parentQ=new Quaternion(),q=new Quaternion(),rotation=new Quaternion(),sampleQ=new Quaternion(),v=new Vector3();
  const rotate=(key:string,x:number,y:number,z:number,angle:number)=>{
    const bone=bones.get(key);if(!bone?.parent||Math.abs(angle)<1e-5)return;
    art.getWorldQuaternion(artQ);v.set(x,y,z).applyQuaternion(artQ).normalize();
    bone.getWorldQuaternion(q);q.premultiply(rotation.setFromAxisAngle(v,angle));
    bone.parent.getWorldQuaternion(parentQ);bone.quaternion.copy(parentQ.invert().multiply(q)).normalize();bone.updateWorldMatrix(false,true);
  };
  // True bone-chain swivel about fixed shoulder/wrist endpoints, rather
  // than fake IK or an offset VFX socket. Preserve hand world orientation.
  const start=new Vector3(),pivotHand=new Vector3(),axis=new Vector3(),originalHandQ=new Quaternion();
  const swivel=(side:'Left'|'Right',angle:number)=>{
    if(Math.abs(angle)<1e-5)return;
    const arm=bones.get(side+'Arm'),hand=bones.get(side+'Hand');
    if(!arm?.parent||!hand?.parent)return;
    arm.getWorldPosition(start);hand.getWorldPosition(pivotHand);axis.subVectors(pivotHand,start);
    if(axis.lengthSq()<.0001)return;
    axis.normalize();hand.getWorldQuaternion(originalHandQ);
    arm.getWorldQuaternion(q);q.premultiply(rotation.setFromAxisAngle(axis,angle));
    arm.parent.getWorldQuaternion(parentQ);arm.quaternion.copy(parentQ.invert().multiply(q)).normalize();arm.updateWorldMatrix(false,true);
    hand.parent.getWorldQuaternion(parentQ);hand.quaternion.copy(parentQ.invert().multiply(originalHandQ)).normalize();hand.updateWorldMatrix(false,true);
  };
  const apply=(f:WorldMotionPose)=>{
    const crouch=f.landWeight;
    // The low-amplitude body bends use the actual original femur / knee
    // chain; no floating bone translations, no scaler-based fake jump.
    if(!f.bakedMotion&&['takeoff','apex','fall','dash'].includes(f.locomotion)){
      const airborneTuck=.16+.42*curve(f.airTime/.12)*curve((f.vertical+6)/4.8);
      const dashBurst=f.locomotion==='dash'?MathUtils.smoothstep(f.dashSpeed??0,6,18)*Math.sin(Math.PI*clamp(f.dashPhase??.25,0,1)):0;
      const tuck=f.locomotion==='dash'?(f.vertical>2?.48:.35)+dashBurst*.065:airborneTuck;
      const asym=f.locomotion==='dash'?.25:.12;
      rotate('LeftUpLeg',1,0,0,-tuck-asym);rotate('LeftLeg',1,0,0,tuck*.95+.12);rotate('LeftFoot',1,0,0,-tuck*.25);
      rotate('RightUpLeg',1,0,0,-tuck*.62+asym*.25);rotate('RightLeg',1,0,0,tuck*1.24+.13);rotate('RightFoot',1,0,0,-tuck*.35);
      rotate('Spine',1,0,0,f.locomotion==='dash'&&Math.abs(f.vertical)<2?.085+.08*dashBurst:-.035);
      rotate('Head',1,0,0,-.075*dashBurst);
      if(f.castWeight<.01){rotate('LeftArm',1,0,0,-tuck*.58-dashBurst*.11);rotate('RightArm',1,0,0,-tuck*.45-dashBurst*.12);rotate('LeftForeArm',1,0,0,-.20);rotate('RightForeArm',1,0,0,-.18);
        rotate('LeftArm',0,0,1,.055*dashBurst);rotate('RightArm',0,0,1,-.046*dashBurst);}
    }
    if(f.bakedMotion){
      settleHarbourPose(f,rotate);
      if(f.castWeight>0){
        const mix=MathUtils.smoothstep(f.castWeight,0,.91);
        for(const entry of socketBases)entry.bone.quaternion.slerp(entry.rest,mix);
      }
    }else{
      applyFlightArticulation(f,rotate);
      if(!f.capturedGround)articulateDoom(f,rotate)
    }
    // Keep the sampled stride intact. Lift the chest and gaze above it.
    if(!f.bakedMotion&&f.secondary?.harbour&&(f.capturedGround||f.locomotion==='flight')){
      const p=f.secondary,t=p.time,air=f.locomotion==='flight';
      const free=(1-MathUtils.smoothstep(f.castWeight,0,.82))*(1-.7*crouch);
      const rest=air?p.flightHover:f.moving?.18:1;
      const inhale=rest*Math.sin(1.63*t+.22*Math.sin(.53*t));
      const shift=rest*Math.sin(.86*t);
      const stream=air?clamp(p.flightPitch,0,.95):0;
      const lift=free*(air?.10:f.moving?.115:.18);
      rotate('Spine1',1,0,0,-.44*lift);
      rotate('Spine2',1,0,0,-.56*lift-free*(.024*inhale+.09*stream));
      rotate('Spine2',0,0,1,.019*shift*free);
      rotate('Head',1,0,0,-free*((air?.095:.16)+.55*stream-.014*inhale));
      rotate('Head',0,1,0,free*(.046*rest*Math.sin(.86*t+.57)+.12*(p.motion?.turn??0)));
      if(air){
        const brake=p.flightBrakePose??0;
        const spread=free*(.12*rest+.16*brake+.018*inhale);
        const sweep=free*(.21*stream-.13*brake);
        for(const side of ['Left','Right']){
          const sign=side==='Left'?1:-1;
          rotate(side+'Arm',0,0,1,sign*spread);
          rotate(side+'Arm',1,0,0,sweep+sign*.024*shift*free);
          rotate(side+'Hand',1,0,0,-free*(.27*rest+.32*brake+.08*stream));
        }
      }
    }
    if(!f.bakedMotion&&crouch>.01){
      rotate('Spine',1,0,0,.15*crouch);rotate('Spine2',1,0,0,-.035*crouch);
      // Quiet counter-movement in the heavy shoulder plates/forearms,
      // always before the upper cast mask. A held spell preserves sockets.
      const free=1-clamp(f.castWeight,0,1);
      rotate('Head',1,0,0,-.034*crouch*free);
      rotate('LeftArm',0,0,1,.055*crouch*free);rotate('RightArm',0,0,1,-.047*crouch*free);
    }
    if(f.castWeight<.001)return;
    const w=clamp(f.castWeight,0,1),profile=DOOM_CAST_PROFILES[f.castProfile];
    // Mask ONLY spine/head/arms. Locomotion hips, stance IK, cloak
    // motion and legs keep their independent base animation.
    for(const {bone,sampler} of upper){
      const a=sampler.evaluate(clamp(f.castPhase,0,1)*cast.duration);
      sampleQ.set(a[0],a[1],a[2],a[3]).normalize();
      bone.quaternion.slerp(sampleQ,w).normalize();
    }
    art.updateWorldMatrix(true,true);
    // Limited torso aim compensation: root yaw follows true travel,
    // not the reticle. Bend spread across two joints avoids wrenching
    // an arm or rotating the pelvis/stance toward a remote target.
    // Source cape and pauldron weights stress quickly under torso twists.
    // Limit to 5.7 degrees based on actual source CPU skinning, not a
    // heroic-looking but corrupt 60-degree twist. Aim ray/socket remain real.
    const correction=clamp(f.aimTwist,-.10,.10);
    rotate('Spine',0,1,0,correction*w*.20);rotate('Spine1',0,1,0,correction*w*.40);
    rotate('Spine2',0,1,0,correction*w*.40);
    rotate('Spine1',1,0,0,profile.lean*w*.55);rotate('Head',1,0,0,-f.aimPitch*w*.13);
    const push=f.castState==='release'?1.12:1;
    rotate('LeftArm',1,0,0,-profile.leftLift*w*push);
    rotate('LeftArm',0,0,1,profile.leftOpen*w);
    rotate('LeftForeArm',1,0,0,-profile.leftLift*w*.55);
    rotate('RightArm',1,0,0,-profile.rightLift*w*push*.50-clamp(f.aimPitch,-.7,.7)*w*.06);
    rotate('RightArm',0,0,1,-profile.rightOpen*w*.56);rotate('RightForeArm',1,0,0,-clamp(f.aimPitch,-.7,.7)*w*.03);
    const [leftSwivel,rightSwivel]=heldElbowSwivels(f);swivel('Left',leftSwivel);swivel('Right',rightSwivel);
    art.updateWorldMatrix(true,true);
  };
  // Apply hip torque before solving planted boots. Apply chest motion
  // after the clip mask, which otherwise overwrites spine rotations.
  function castPelvis(p:Float64Array){
    rotate('Hips',0,1,0,p[3]);
    rotate('Hips',0,0,1,p[5]*.36);
  }
  function followThrough(p:Float64Array,flight:boolean){
    const pitch=p[4],bank=p[5],twist=p[3];
    rotate('Spine',1,0,0,pitch*.36);
    rotate('Spine1',1,0,0,pitch*.37);
    rotate('Spine2',1,0,0,pitch*.27);
    rotate('Spine1',0,0,1,bank*.64);
    rotate('Spine2',0,1,0,-twist*.35);
    rotate('Neck',1,0,0,-pitch*.34);
    rotate('Head',1,0,0,-pitch*.4);
    rotate('Head',0,0,1,-bank*.62);
    rotate('Head',0,1,0,-twist*.43);
    if(flight){
      const tuck=p[6];
      const left=tuck*.77+twist*.46,right=tuck*.77-twist*.46;
      rotate('LeftUpLeg',1,0,0,-left);rotate('RightUpLeg',1,0,0,-right);
      rotate('LeftLeg',1,0,0,left*1.32);rotate('RightLeg',1,0,0,right*1.32);
      rotate('LeftFoot',1,0,0,-left*.28);rotate('RightFoot',1,0,0,-right*.28);
    }
  }
  return {restore,capture,apply,castPelvis,followThrough,masked:upper.length};
}

/** Sphere-approximate moving actor exclusion. Actor boxes are never added to
 * movement physics; they protect only the camera from entering visible armor.
 * A padded actor box prevents almost-touching close-up occlusion as well. */
const actorRay=new Ray(),actorHit=new Vector3(),actorBox=new Box3(),actorCenter=new Vector3();
export function cameraActorClearance(eye:Vector3,target:Vector3,actors:readonly Box3[],padding=.48) {
  const direction=actorRay.direction.subVectors(target,eye),length=direction.length();
  if(length<.0001)return 0;
  direction.divideScalar(length);
  actorRay.origin.copy(eye);
  const ray=actorRay,hit=actorHit,inflated=actorBox,center=actorCenter;
  let safe=length;
  for(const actor of actors){
    if(actor.isEmpty())continue;
    inflated.copy(actor).expandByScalar(padding);
    if(inflated.containsPoint(eye)){
      // Near-contact fights can start within the padding. An outward route
      // may leave it; never accept an endpoint in the actor's body.
      const outward=hit.subVectors(eye,inflated.getCenter(center)).dot(direction)>0;
      if(!outward||inflated.containsPoint(target))safe=Math.min(safe,.08);
    }else if(ray.intersectBox(inflated,hit)){
      const entry=eye.distanceTo(hit);
      if(entry<length)safe=Math.min(safe,Math.max(.08,entry-.04));
    }
  }
  return safe;
}
/** Axis-swept capsule envelope with real rooftop/ceiling contacts. No shared render transforms. */
export function sweepPlayer(p:Vector3, dx:number, dy:number, dz:number, boxes:readonly Box3[]) {
  const oldY=p.y;
  let x=clamp(p.x+dx,-BOUNDS,BOUNDS), z=clamp(p.z+dz,-BOUNDS,BOUNDS), y=clamp(p.y+dy,GROUND,MAX_Y);
  for (const b of boxes) {
    if (!overlap(p.y,p.y+H,b.min.y,b.max.y) || !overlap(p.z-R,p.z+R,b.min.z,b.max.z)) continue;
    if (dx>0 && p.x+R<=b.min.x+EPS && x+R>b.min.x) x=Math.min(x,b.min.x-R);
    if (dx<0 && p.x-R>=b.max.x-EPS && x-R<b.max.x) x=Math.max(x,b.max.x+R);
  }
  for (const b of boxes) {
    if (!overlap(p.y,p.y+H,b.min.y,b.max.y) || !overlap(x-R,x+R,b.min.x,b.max.x)) continue;
    if (dz>0 && p.z+R<=b.min.z+EPS && z+R>b.min.z) z=Math.min(z,b.min.z-R);
    if (dz<0 && p.z-R>=b.max.z-EPS && z-R<b.max.z) z=Math.max(z,b.max.z+R);
  }
  for (const b of boxes) {
    if (!overlap(x-R,x+R,b.min.x,b.max.x) || !overlap(z-R,z+R,b.min.z,b.max.z)) continue;
    if (dy>0 && oldY+H<=b.min.y+EPS && y+H>b.min.y) y=Math.min(y,b.min.y-H);
    if (dy<0 && oldY>=b.max.y-EPS && y<b.max.y) y=Math.max(y,b.max.y);
  }
  const grounded=dy<=0 && (y<=GROUND+EPS || (y>oldY+dy+EPS));
  const ceiling=dy>0 && y<oldY+dy-EPS;
  p.set(x,y,z);
  return {grounded,ceiling};
}

import {followArm} from './harbour/follow.ts';
export interface PlayerController {
  position:Vector3; forward:Vector3;
  aimPoint:(distance:number)=>Vector3; aimOrigin?:()=>Vector3;
  update:(dt:number)=>void; reset:()=>void; cast:(kind?:string)=>void;
  harbourMotion?:boolean;
  startSkyHover?:(at:Vector3)=>void;
  titleHover?:(at:Vector3|null,time:number,dt:number)=>void;
  flying:()=>boolean; grounded:()=>boolean; dispose:()=>void; loaded:()=>boolean;
  setEnabled:(on:boolean)=>void;
  setVirtualMove:(right:number,forward:number)=>void;
  setVirtualLift:(lift:number)=>void;
  toggleFlight:()=>void; jump:()=>void; look:(dx:number,dy:number)=>void;
  assetError:()=>string;
  raycastWorld:(start:Vector3,direction:Vector3,distance:number,staticOnly?:boolean)=>number|undefined;
  castOrigin:(out?:Vector3)=>Vector3;
  prepareCast:(kind?:string)=>void; releaseCast:(kind?:string)=>void; cancelCast:()=>void;
  castSockets:()=>{right:Vector3;left:Vector3};
  onContact:(listener:(kind:PlayerContactKind,detail?:PlayerContact)=>void)=>()=>void;
  dash:(upward?:boolean)=>boolean; toggleView:()=>void;
  /** Called directly during an explicit Start/Resume user gesture. Never
   * silently grabs the system mouse or asks for lock on page load. */
  requestMouseLook:()=>boolean;releaseMouseLook:()=>void;mouseLookActive:()=>boolean;syncAim:()=>void;
  mobility:()=>{dashActive:boolean;cooldown:number;dashCount:number;airJumps:number;view:'first'|'third';lastSurface:ContactSurface;locomotion?:WorldLocomotion;castState?:WorldCastState;castProfile?:DoomCastProfile;dashProgress?:number;actualSpeed?:number;gaitPhase?:number;recovery?:number;upperMask?:number;gaitMode?:ArmoredGaitMode;stance?:[boolean,boolean];footAnchors?:[number[],number[]];gaitDuty?:number;gaitStride?:number;stepCount?:number;groundedStable?:boolean;runBlend?:number;flightPose?:ReturnType<ReturnType<typeof createFlightFeel>['stats']>;flightCamera?:{tracked:number;near:number;eyeInside:boolean;lensInside:boolean;escaped:boolean;boom:number;sourceOcclusion?:ReturnType<ReturnType<typeof import('./camera-source-occlusion').createCameraSourceOcclusion>['stats']>};cloak?:ReturnType<NonNullable<ReturnType<typeof createDoomCloakMotion>>['stats']>};
}
export async function createPlayer(scene:Scene,camera:PerspectiveCamera,canvas:HTMLCanvasElement,spawn:Vector3,getColliders:()=>Box3[], navigationOptions?:PlayerNavigationOptions):Promise<PlayerController> {
  const root=new Group(), art=new Group();
  root.name='Player'; art.name='DoomVisual'; root.add(art); scene.add(root);
  const playerParams=new URLSearchParams(location.search),feel=playerParams.get('feel')==='1',sandbox=feel&&playerParams.get('sandbox')==='1',world=sandbox&&playerParams.get('world')==='1';
  const mobilityConfig=world?WORLD_MOBILITY:SANDBOX_MOBILITY;
  const cityMobility=world&&playerParams.get('mobility')!=='legacy';
  const patrolMotion=cityMobility&&playerParams.get('patrol')==='1';
  const transit=playerParams.get("harbour")==="1"?HARBOUR_FLIGHT:CITY_FLIGHT;
  const flightFeel=createFlightFeel(cityMobility?transit:FLIGHT_FEEL);
  const secondaryPose=world&&playerParams.get('posePolish')!=='0';
  const flightCanopies=world?createFlightCameraCanopies(scene):null;
  const cameraWood=world&&playerParams.get('branchCamera')==='1'&&navigationOptions?.raycastCameraWood?createCameraWoodProbe(navigationOptions.raycastCameraWood,navigationOptions.cameraWoodProximity):null;
  const cameraShafts=world?createCameraShafts(scene):null;
  let flightCameraAir=false;
  const flightCamera={tracked:flightCanopies?.count()??0,near:0,eyeInside:false,lensInside:false,escaped:false,boom:0,shaftCount:cameraShafts?.count()??0,shaftClutter:0,branchClutter:0,foliageClutter:0,shoulder:0,shoulderRaise:0,shoulderRear:1};
  const navigation=navigationOptions?await (await import('./player-navigation.ts')).createMapNavigation(world?{...navigationOptions,cameraSourceScene:scene}:navigationOptions):null;
  const home=navigation?navigation.support(spawn):spawn.clone();if(!navigation)home.y=Math.max(GROUND,home.y);
  const homeYaw=navigationOptions?.heading??0,homeAvatarYaw=avatarYawFromView(homeYaw);
  // The mutable vector is the world-space feet point, not the camera target.
  const position=home.clone(), forward=new Vector3(0,0,-1);
  root.position.copy(position);
  let mixer:AnimationMixer|null=null, model:Object3D|null=null, current:AnimationAction|null=null;
  const clips=new Map<string,AnimationAction>();
  let good=false, error='', dead=false;
  let distanceGait:ReturnType<typeof createDistanceGait>=null,rightHand:Object3D|undefined,leftHand:Object3D|undefined;
  let worldLayer:ReturnType<typeof createWorldMotionLayer>=null;
  let cloakLayer:ReturnType<typeof createDoomCloakMotion>=null;
  try {
    const gltf=await new GLTFLoader().loadAsync((import.meta.env?.BASE_URL??'/')+'assets/character/doom.glb');
    model=gltf.scene;
    model.traverse(o=>{const mesh=o as Mesh;if(mesh.isMesh){mesh.castShadow=true;mesh.receiveShadow=true;}});
    if(playerParams.get('harbour')==='1')model.traverse(o=>{
      const mesh=o as Mesh;
      if(!mesh.isMesh)return;
      // A skinned limb can leave its cached bounds during a bank.
      mesh.frustumCulled=false;
      // Avoid moving self-shadow stripes on overlapping hood and armour.
      mesh.receiveShadow=false;
      const geo=mesh.geometry;
      if(Array.isArray(mesh.material)||mesh.material.name!=='material_7'||
        geo.attributes.position.count!==4998||!geo.index)return;
      // This export uses model-space units before the rig's scale. Relax
      // only the rear collar, keeping the clasp and shoulder seams pinned.
      const copy=geo.clone(),pos=copy.attributes.position;
      const blend=(x:number,a:number,b:number)=>MathUtils.smoothstep(x,a,b);
      const groups=new Map<string,number>(),ids:number[]=[],points:Vector3[]=[],edges:Set<number>[]=[];
      for(let i=0;i<pos.count;i++){
        const p=new Vector3().fromBufferAttribute(pos,i);
        const key=p.toArray().map(v=>Math.round(v*5000)).join(',');
        let id=groups.get(key);
        if(id===undefined){id=points.length;groups.set(key,id);points.push(p);edges.push(new Set())}
        ids.push(id);
      }
      const index=geo.index;
      for(let i=0;i<index.count;i+=3)for(let k=0;k<3;k++){
        const a=ids[index.getX(i+k)],b=ids[index.getX(i+(k+1)%3)];
        edges[a].add(b);edges[b].add(a);
      }
      const weights=points.map(({x,y,z})=>blend(y,13.5,13.96)*(1-blend(y,14.29,14.53))*
        (1-blend(z,277.55,277.84))*(1-blend(Math.abs(x+1.07),.38,.76)));
      const next=new Float64Array(points.length);
      for(let pass=0;pass<8;pass++){
        points.forEach((p,i)=>{
          let sum=0;
          for(const j of edges[i])sum+=points[j].z;
          next[i]=edges[i].size?MathUtils.lerp(p.z,sum/edges[i].size,.52*weights[i]):p.z;
        });
        points.forEach((p,i)=>{p.z=next[i]});
      }
      ids.forEach((id,i)=>{
        const w=weights[id],p=points[id];
        if(w)pos.setXYZ(i,p.x,p.y-.073*w,p.z+.034*w);
      });
      copy.computeVertexNormals();
      if(playerParams.get('harbour')==='1'&&geo.attributes.normal){
        // Relax shading only where this runtime copy changed. Recalculating
        // all normals turned every UV cut in the lower cloak into a crease.
        const original=geo.attributes.normal,normals=copy.attributes.normal;
        const oldN=new Vector3(),nextN=new Vector3(),v=new Vector3();
        const shared=points.map(()=>new Vector3());
        ids.forEach((id,i)=>{
          if(weights[id]<=0)return;
          nextN.fromBufferAttribute(normals,i);
          if(!shared[id].lengthSq()||shared[id].dot(nextN)>0)shared[id].add(nextN);
        });
        for(const n of shared)n.normalize();
        ids.forEach((id,i)=>{
          oldN.fromBufferAttribute(original,i);
          const weight=weights[id];
          if(weight>0){
            nextN.fromBufferAttribute(normals,i);
            v.copy(shared[id]);
            if(v.dot(nextN)>.76)nextN.lerp(v,.72);
            if(oldN.dot(nextN)>0)oldN.lerp(nextN,weight*.83).normalize();
          }
          normals.setXYZ(i,oldN.x,oldN.y,oldN.z);
        });
      }
      copy.computeBoundingSphere();mesh.geometry=copy;
    });
    const bounds=new Box3().setFromObject(model,true), height=bounds.max.y-bounds.min.y;
    if(!Number.isFinite(height)||height<0.0001) throw new Error('Doom export contains no measurable geometry');
    if(height<1.65||height>2.18) model.scale.multiplyScalar(1.9/height);
    model.updateMatrixWorld(true);
    bounds.setFromObject(model,true);
    model.position.y-=bounds.min.y;
    art.add(model);
    model.traverse(o=>{if(/RightHand(?:_|$)/i.test(o.name))rightHand=o;if(/LeftHand(?:_|$)/i.test(o.name))leftHand=o});
    if(feel)distanceGait=createDistanceGait(art,model);
    mixer=new AnimationMixer(model);
    for(const clip of gltf.animations){
      const action=mixer.clipAction(clip);
      const name=clip.name.toLowerCase().trim();
      clips.set(name,action);
    }
    good=true;
  } catch(e) {
    // Do not misrepresent a shape or a different character as the user's Doom model.
    error=e instanceof Error?e.message:String(e);
    console.warn('Doom GLB did not load:',error);
  }
  const find=(patterns:RegExp[])=>{for(const p of patterns)for(const [k,a] of clips)if(p.test(k))return a;return null;};
  // Rotation-only retarget from three.js examples/models/gltf/Soldier.glb
  // https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf
  // Reuse the authored clip bindings so transitions share one mixer channel.
  const captured=world&&!!model&&!!mixer&&playerParams.get('harbour')==='1'&&playerParams.get('gait')!=='legacy';
  if(captured){
    const rig=new Map<string,string>();
    model!.traverse(o=>{
      const key=o.name.match(/mixamorig:?([a-zA-Z0-9]+)_/);
      if(key)rig.set(key[1],o.name);
    });
    for(const [name,data] of Object.entries(gaitData)){
      const times=Float32Array.from(data.height,(_,i)=>data.duration*i/(data.height.length-1));
      const tracks=Object.entries(data.tracks).flatMap(([key,values])=>{
        const bind=rig.get(key);
        return bind?[new QuaternionKeyframeTrack(bind+'.quaternion',times,values)]:[];
      });
      if(tracks.length>=18)clips.set(name.toLowerCase(),mixer!.clipAction(new AnimationClip('Harbour'+name,data.duration,tracks)));
    }
  }
  const useCapture=captured&&clips.has('walk');
  const idle=find([/^idle$/, /idle|rest|guard/]), run=find([/^run$/, /run|walk|move/]), fly=find([/^fly$/, /fly|flight|hover/]), attack=find([/^cast$/, /cast|attack|strike/]);
  if(world&&model&&attack)worldLayer=createWorldMotionLayer(art,model,attack.getClip());
  if(world&&model&&playerParams.get('cloak')!=='0')cloakLayer=createDoomCloakMotion(art,model,playerParams.get('harbour')==='1');
  const walkClip=useCapture?clips.get('walk')!.getClip():world&&idle&&run?createArmorWalkClip(idle.getClip(),run.getClip()):null;
  const walkAction=walkClip&&mixer?mixer.clipAction(walkClip):null;
  const footProbe=new Vector3(),footDown=new Vector3(0,-1,0),flightProbe=new Vector3();
  const groundFloor=(x:number,z:number,rootY:number)=>{
    if(!navigation)return Math.abs(rootY)<.36?0:undefined;
    // Tiny authored lane seams may miss the center ray while the real
    // capsule rests on neighboring triangles. Try four nearby actual
    // support points, only if the primary ray misses. No flat fake floor.
    const startY=rootY+.41;
    for(const [dx,dz] of [[0,0],[.045,0],[-.045,0],[0,.045],[0,-.045]]){
      footProbe.set(x+dx,startY,z+dz);
      const d=navigation.ray(footProbe,footDown,1.04);
      if(d!==undefined&&d>.02){const h=startY-d;if(h<=rootY+.33&&h>=rootY-.62)return h;}
    }
    return undefined;
  };
  const worldGait=world&&worldLayer&&distanceGait?createArmoredContactGait(art,distanceGait,groundFloor,useCapture,useCapture&&playerParams.get('motion')!=='classic'):null;

  // Keep the prior Harbour gait library available with motion=classic.
  // Other worlds, unsupported rigs and the packaged game retain their clips.
  const harbourMix=useCapture&&model&&mixer&&worldGait&&worldLayer&&playerParams.get('motion')!=='classic'
    ?harbourPerformance(model,mixer):null;
  const castBody=createCastBody();
  let responseHem=0,responseRoll=0;
  let clothFlow:ReturnType<NonNullable<typeof harbourMix>['afterMix']>|undefined;
  if(attack){attack.setLoop(LoopOnce,1);attack.clampWhenFinished=true;}
  const play=(next:AnimationAction|null,fade=.17,force=false)=>{
    if(harbourMix){current=next;return}
    if(!next||(current===next&&!force))return;
    if(current&&current!==next)current.fadeOut(fade);
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fade).play();current=next;
  };
  play(idle,0.01);

  const held=new Set<string>(), velocity=new Vector3(), dir=new Vector3(), lookRight=new Vector3(), planar=new Vector3();
  const anchor=new Vector3(), targetCamera=new Vector3(), cameraRay=new Ray(), hit=new Vector3(), cameraDir=new Vector3();
  const cameraAim=new Vector3(), eye=new Vector3(), tmp=new Vector3();
  let yaw=homeYaw,pitch=-0.025,avatarYaw=homeAvatarYaw,airborne=false,onGround=true,vertical=0,clock=0,castTime=0,aimDirty=false;
  let enabled=true,dragging=false,lastX=0,lastY=0,virtualX=0,virtualZ=0,virtualY=0,camReady=false;
  const contactListeners=new Set<(kind:PlayerContactKind,detail?:PlayerContact)=>void>();
  let dashTimer=0,dashCooldown=0,dashCount=0,dashCue=false,airJumps=1,jumpCue:PlayerContactKind|null=null,viewMode:'first'|'third'='third';
  const dashDir=new Vector3(),dashTrailStart=new Vector3();let dashUpOnly=false,dashDirectional=false,dashTrailDist=0,dashCatch=0,airTime=0,landRecovery=0,landStrength=0;
  let locomotion:WorldLocomotion='idle',worldCastState:WorldCastState='idle',worldCastProfile:DoomCastProfile='mystic-bolt',castAge=0,measuredSpeed=0,worldPose:WorldMotionPose|null=null;
  let lastSurface:ContactSurface='unknown';
  // A small CPU-only support query at real foot contact. The tagged original
  // collision mesh is sampled, never a decorative constant or a map texture
  // guessed from the player's coordinates. Exact intact breakable supports
  // may also participate. No visual meshes or materials are changed.
  const supportEntries:{mesh:Mesh;bounds:Box3;valid:()=>boolean;mutable?:boolean;surface?:ContactSurface}[]=[];
  const mutableSource=world?navigationOptions?.surface.userData.mutableSourceSurface as MutableSurface|undefined:undefined;
  let supportRevision=-1;
  const supportProbeMaterial=sandbox?new MeshBasicMaterial({side:DoubleSide}):null;
  const emptySupportGeo=sandbox?new BufferGeometry():null;
  const supportProbe=supportProbeMaterial&&emptySupportGeo?new Mesh(emptySupportGeo,supportProbeMaterial):null;
  const supportRay=new Raycaster(),supportStart=new Vector3(),supportDown=new Vector3(0,-1,0);
  if(sandbox&&navigationOptions){
    const append=(g:Object3D,valid:()=>boolean)=>{
      g.updateWorldMatrix(true,true);g.traverse(o=>{const m=o as Mesh;if(!m.isMesh||m.userData.noCollision||!m.geometry?.attributes.position)return;
        m.geometry.computeBoundingBox();const bounds=m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
        if(!bounds.isEmpty())supportEntries.push({mesh:m,bounds,valid:m.userData.cityIntact??valid});});
    };
    append(navigationOptions.surface,()=>true);
    for(const item of navigationOptions.surface.userData.removableSourceCollision??[])append(item.mesh,item.isIntact);
    if(mutableSource){
      // Actual moving asphalt vertices and the coplanar original painted
      // lane fragments used by the same mutable collider. Their support
      // height changes after deformation; retain the source road material.
      for(const m of [mutableSource.mesh,...mutableSource.overlays]){
        m.updateWorldMatrix(true,false);m.geometry.computeBoundingBox();
        const bounds=m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
        if(!bounds.isEmpty())supportEntries.push({mesh:m,bounds,valid:()=>true,mutable:true,surface:'asphalt'});
      }
    }
  }
  const sampleContact=(kind:PlayerContactKind,strength:number,footAt?:Vector3):PlayerContact=>{
    const grounded=onGround&&!airborne&&(kind!=='doubleJump'&&kind!=='takeoff'),probePosition=footAt??position,at=probePosition.clone(),normal=up.clone();
    let surface:ContactSurface='unknown';
    if(grounded&&supportProbe){
      supportStart.copy(probePosition);supportStart.y+=.20;supportRay.set(supportStart,supportDown);supportRay.near=0;supportRay.far=.53;
      if(mutableSource&&supportRevision!==mutableSource.revision()){
        supportRevision=mutableSource.revision();
        for(const e of supportEntries)if(e.mutable){e.mesh.updateWorldMatrix(true,false);e.mesh.geometry.computeBoundingBox();e.bounds.copy(e.mesh.geometry.boundingBox!).applyMatrix4(e.mesh.matrixWorld);}
      }
      let best=.53;
      for(const {mesh,bounds,valid,surface:materialOverride} of supportEntries){
        if(probePosition.x<bounds.min.x-.01||probePosition.x>bounds.max.x+.01||probePosition.z<bounds.min.z-.01||probePosition.z>bounds.max.z+.01||
          bounds.min.y>supportStart.y||bounds.max.y<supportStart.y-.53||!valid())continue;
        supportProbe.geometry=mesh.geometry;supportProbe.matrixWorld.copy(mesh.matrixWorld);
        const hit=supportRay.intersectObject(supportProbe,false)[0];
        if(!hit||hit.distance>=best||!hit.face)continue;
        const n=hit.face.normal.clone().transformDirection(mesh.matrixWorld);
        if(Math.abs(n.y)<.4)continue;
        if(n.y<0)n.negate();
        best=hit.distance;normal.copy(n);at.copy(hit.point);
        const original=Array.isArray(mesh.material)?mesh.material.map(m=>m.name).join(' '):mesh.material.name;
        surface=materialOverride??contactSurfaceFromSource([mesh.userData.sourceMaterial,mesh.userData.sourceName,mesh.name,original].join(' '));
      }
      if(world&&navigation){
        // A loose collision body can lie above the authored surface.
        // Don't play a pavement contact or synthesize dust on a lower
        // road if the actual solver ray hit another body first.
        const physical=navigation.ray(supportStart,supportDown,.53);
        if(physical!==undefined&&Math.abs(physical-best)>.075){
          surface='unknown';at.copy(supportStart).addScaledVector(supportDown,physical);normal.copy(up);
        }else if(physical===undefined){surface='unknown';at.copy(probePosition);normal.copy(up);}
      }
    }
    if(grounded)lastSurface=surface;
    return {kind,surface,position:at,normal,grounded,strength:clamp(strength,0,1)};
  };
  const emitContact=(kind:PlayerContactKind,strength=.45,footAt?:Vector3)=>{
    if(!feel||!contactListeners.size)return;
    const detail=sandbox?sampleContact(kind,strength,footAt):undefined;
    for(const listener of contactListeners)listener(kind,detail);
  };
  const motionPhrasing=createDoomMotion();
  let gaitCycle=0,gaitWeight=0,gaitStride=world?ARMORED_GROUND.walkStride:1.60,chargeHold=false,chargeClipTime=0;
  let gaitDuty:number=ARMORED_GROUND.walkDuty,gaitLift:number=ARMORED_GROUND.walkLift,runBlend=0,groundedStable=true,groundGrace=0;
  const accelerationDelta=new Vector3(),gaitDirection=new Vector3(),gaitVelocity=new Vector3(),actualVelocity=new Vector3(),intendedDirection=new Vector3();
  let gaitMoving=false,gaitEnter=0,gaitExit=0,gaitTravel=0;
  const beforeMove=new Vector3(),actualMove=new Vector3(),cloakVelocity=new Vector3(),previousResolvedFlight=new Vector3(),resolvedFlight=new Vector3(),flightDelta=new Vector3();
  let shiftTap=false,shiftPressedAt=0,shiftWallAt=0;
  const interactive=()=> {
    if(!enabled||dead)return false;
    const f=document.activeElement as HTMLElement|null;
    if(f&&(f.isContentEditable||/^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName)))return false;
    const modal=document.querySelector<HTMLElement>('dialog[open], [aria-modal="true"]:not([hidden]), [data-block-game-input="true"]');
    return !(modal&&modal.getClientRects().length);
  };
  const clear=()=>{flightFeel.cancelLaunch();held.clear();shiftTap=false;virtualX=virtualZ=virtualY=0;dragging=false;
    // On focus/menu/lock loss, never resume with 29m/s stale flight momentum
    // and nobody steering. Normal key release still brakes physically.
    if(cityMobility&&airborne){velocity.set(0,0,0);vertical=0;}
    if(chargeHold)cancelCast();if(sandbox){dashTimer=0;dashCue=false;jumpCue=null;dashTrailDist=0;}
  };
  const look=(dx:number,dy:number)=>{if(!Number.isFinite(dx+dy))return;yaw=wrap(yaw+clamp(dx,-350,350)*.0023);pitch=clamp(pitch-dy*.00215,-.98,.8);aimDirty=true;};
  const jump=()=>{
    if(airborne)return;
    if(onGround){vertical=7.0;onGround=false;if(sandbox){airJumps=1;jumpCue='takeoff';}}
    else if(sandbox&&airJumps>0){vertical=mobilityConfig.airJumpSpeed;airJumps--;jumpCue='doubleJump';}
  };
  const dash=(upward?:boolean)=>{
    if(!sandbox||!interactive()||dashCooldown>0)return false;
    const x=(held.has('KeyD')||held.has('ArrowRight')?1:0)-(held.has('KeyA')||held.has('ArrowLeft')?1:0)+virtualX;
    const z=(held.has('KeyW')||held.has('ArrowUp')?1:0)-(held.has('KeyS')||held.has('ArrowDown')?1:0)+virtualZ;
    dashUpOnly=upward??held.has('Space');dashDirectional=cityMobility&&airborne&&!dashUpOnly;
    if(cityMobility)cityDashVector(yaw,pitch,x,z,dashUpOnly,airborne,worldCastState!=='idle',dashDir);
    else sandboxDashVector(yaw,x,z,dashUpOnly,dashDir);
    dashTimer=mobilityConfig.dashDuration;dashCooldown=mobilityConfig.dashCooldown;dashCue=true;dashTrailStart.copy(position);dashTrailDist=0;
    if(dashUpOnly){if(world&&airborne)flightFeel.cancelLaunch();vertical=mobilityConfig.upwardSpeed;onGround=false;airJumps=0;}
    if(dashDirectional)flightFeel.cancelLaunch();
    return true;
  };
  const toggleView=()=>{if(!sandbox)return;viewMode=viewMode==='third'?'first':'third';art.visible=viewMode==='third';camReady=false;};
  const toggleFlight=()=>{
    airborne=!airborne;
    if(world){
      // Keep vertical momentum on exit; gravity resumes from the actual
      // rise/descent without a midair velocity cut. F from real support
      // begins a short controlled lift, not a teleport.
      if(airborne){flightCameraAir=true;flightFeel.begin(onGround);if(onGround)jumpCue='takeoff';}
      else {flightFeel.cancelLaunch();jumpCue=null;}
    }else vertical=airborne&&onGround?2.8:0;
    dashTimer=0;dashCue=false;if(airborne)onGround=false;
  };
  const shiftHeld=()=>held.has('ShiftLeft')||held.has('ShiftRight');
  const onKey=(e:KeyboardEvent)=>{
    // Shift+T is a repair chord, not two unrelated actions. World mode
    // commits a short Shift tap on key-up; a held Shift only sprints.
    // This prevents local restore from changing its own occupied target
    // due to a movement impulse before the T key is delivered.
    if(world&&e.code==='KeyT'&&(e.shiftKey||shiftHeld()))shiftTap=false;
    if(world&&e.code==='KeyK'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&interactive()){
      e.preventDefault();if(document.pointerLockElement===canvas)document.exitPointerLock?.();else lock();return;
    }
    if((!KEYS.has(e.code)&&!(sandbox&&e.code==='KeyV')&&!(cityMobility&&e.code==='KeyB'))||e.ctrlKey||e.metaKey||e.altKey||!interactive())return;
    const wasShift=shiftHeld();e.preventDefault();held.add(e.code);
    if(!e.repeat){
      if(e.code==='KeyF')toggleFlight();
      if(e.code==='Space'){
        if(world&&shiftHeld()){shiftTap=false;if(!dash(true))jump();}else jump();
      }
      if(sandbox&&(e.code==='ShiftLeft'||e.code==='ShiftRight')){
        if(!world)dash();
        else if(!wasShift){
          if(held.has('Space')){shiftTap=false;dash(true);}
          else{shiftTap=true;shiftPressedAt=clock;shiftWallAt=performance.now();}
        }
      }
      if(cityMobility&&e.code==='KeyV'){shiftTap=false;dash(false);}
      else if(sandbox&&e.code==='KeyV')toggleView();
      if(cityMobility&&e.code==='KeyB')toggleView();
    }
  };
  const keyUp=(e:KeyboardEvent)=>{
    const had=held.delete(e.code);
    if(had&&interactive()){
      e.preventDefault();
      if(world&&(e.code==='ShiftLeft'||e.code==='ShiftRight')&&!shiftHeld()&&shiftTap){
        shiftTap=false;
        if(Math.max(clock-shiftPressedAt,(performance.now()-shiftWallAt)/1000)<=.22)dash();
      }
    }
  };
  const press=(e:PointerEvent)=>{if(!interactive())return;
    if(e.pointerType==='touch')return;
    if(e.button===2){dragging=true;lastX=e.clientX;lastY=e.clientY;canvas.focus({preventScroll:true});e.preventDefault();}
  };
  const move=(e:PointerEvent)=>{
    if(!interactive())return;
    if(document.pointerLockElement===canvas){look(e.movementX,e.movementY);}
    else if(dragging){look(e.clientX-lastX,e.clientY-lastY);lastX=e.clientX;lastY=e.clientY;}
  };
  const release=(e:PointerEvent)=>{if(e.button===2)dragging=false;};
  const mouseLookActive=()=>document.pointerLockElement===canvas;
  const lock=():boolean=>{
    if(!interactive()||typeof canvas.requestPointerLock!=='function')return false;
    if(mouseLookActive())return true;
    try{
      canvas.focus?.({preventScroll:true});
      const req=canvas.requestPointerLock();
      // Legacy browsers return void; newer browsers return a promise.
      // True means activation requested, never that browser consent was
      // guaranteed. The UI uses actual pointerlockchange/lock state.
      if(req)Promise.resolve(req).catch(()=>{});return true;
    }catch{return false;}
  };
  const releaseMouseLook=()=>{if(mouseLookActive())document.exitPointerLock?.();};
  const noMenu=(e:Event)=>{if(interactive())e.preventDefault();};
  const onMenu=(e:Event)=>{const v=(e as CustomEvent<{open?:boolean}>).detail?.open;if(typeof v==='boolean'){enabled=!v;if(v){clear();releaseMouseLook();}}};
  window.addEventListener('doom:menu',onMenu);
  const onWindowBlur=()=>{clear();if(document.pointerLockElement===canvas)document.exitPointerLock?.();};
  const onVisibility=()=>{if(document.hidden)onWindowBlur();};
  const onUnlock=()=>{if(document.pointerLockElement!==canvas)clear();};
  canvas.tabIndex=0;
  window.addEventListener('keydown',onKey);window.addEventListener('keyup',keyUp);
  window.addEventListener('blur',onWindowBlur);
  document.addEventListener('visibilitychange',onVisibility);document.addEventListener('pointerlockchange',onUnlock);
  canvas.addEventListener('pointerdown',press);if(!world)canvas.addEventListener('dblclick',lock);canvas.addEventListener('contextmenu',noMenu);
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',release);window.addEventListener('pointercancel',clear);

  const defaultShoulder=world?.94:.62;let shoulder=defaultShoulder;
  let composition=ordinaryShoulder(defaultShoulder),searchHold=0,primaryClearTime=0;const lastSearchEye=new Vector3(),lastSearchForward=new Vector3();
  let cameraYaw=homeYaw,cameraPitch=pitch;const previousEye=new Vector3(),yawQ=new Quaternion(),pitchQ=new Quaternion();
  const cameraCandidate=new Vector3(),chosenCamera=new Vector3(),canopyPoint=new Vector3(),cameraTransport=new Vector3();
  const harbourCamera=world&&playerParams.get('harbour')==='1';
  const line=harbourCamera&&harbourMix&&model?flightLine(model,art):undefined;
  const arm=followArm(),actorPad=new Box3();
  let leafPass=0;
  const previewEye=new Vector3(),previewLens=new Vector3(),crossTravel=new Vector3();
  const travel=new Vector3(),actualBoom=new Vector3();
  let anticipatoryLimit=12;
  let liftFrame=0,reachFrame=0,escapeSide=0;
  const updateCamera=(boxes:Box3[],dt:number)=>{
    aimDirty=false;
    const cp=Math.cos(pitch);
    forward.set(Math.sin(yaw)*cp,Math.sin(pitch),-Math.cos(yaw)*cp).normalize();
    lookRight.set(Math.cos(yaw),0,Math.sin(yaw));
    eye.copy(position);eye.y+=1.70;
    if(sandbox&&viewMode==='first'){
      arm.clear();
      camera.position.copy(eye);cameraAim.copy(eye).add(forward);camera.up.copy(up);camera.lookAt(cameraAim);camera.updateMatrixWorld();camReady=true;
      previousEye.copy(eye);cameraYaw=yaw;cameraPitch=pitch;flightCamera.near=flightCamera.boom=flightCamera.shaftClutter=flightCamera.branchClutter=flightCamera.foliageClutter=flightCamera.shoulder=0;flightCamera.eyeInside=flightCamera.lensInside=flightCamera.escaped=false;return;
    }
    if(harbourCamera){
      const ease=camReady?decay(airborne?9.5:12.5,dt):1;
      liftFrame=MathUtils.lerp(liftFrame,airborne?1:0,ease);
      reachFrame=MathUtils.lerp(reachFrame,airborne?flightFeel.boom():0,ease);
      if(!camReady){escapeSide=0;anticipatoryLimit=12;travel.setScalar(0)}
    }
    if(world&&camReady){
      // Apply real user look rotation to the prior boom around the prior
      // eye immediately. Only translation eases; otherwise a quick look
      // turns optical aim away from the avatar for several frames.
      const dy=wrap(yaw-cameraYaw),dp=pitch-cameraPitch;
      if(Math.abs(dy)+Math.abs(dp)>.0001){
        yawQ.setFromAxisAngle(up,-dy);pitchQ.setFromAxisAngle(lookRight,dp);
        if(harbourCamera)arm.rotate(yawQ,pitchQ);
        camera.position.sub(previousEye).applyQuaternion(yawQ).applyQuaternion(pitchQ).add(previousEye);
      }
      // Transport most of the camera along the actual swept flight path;
      // otherwise exponential lag alone adds nearly a metre at boost speed
      // on top of an already wide boom, shrinking the streamlined silhouette.
      // Obstruction is still checked from the new physical eye below.
      if(harbourCamera){
        cameraTransport.subVectors(eye,previousEye);
        travel.copy(cameraTransport);
        if(cameraTransport.lengthSq()<Math.max(4.84,3600*dt*dt)){
          // Carry horizontal travel with the player and damp small stair rises.
          const carry=.91+.085*liftFrame;
          cameraTransport.y*=(.18+.81*liftFrame)/carry;
          camera.position.addScaledVector(cameraTransport,carry);
        }else{camReady=false;escapeSide=0}
      }else if(airborne){cameraTransport.subVectors(eye,previousEye);if(cameraTransport.lengthSq()<4.84)camera.position.addScaledVector(cameraTransport,cityMobility?.88:.72);}
    }
    previousEye.copy(eye);cameraYaw=yaw;cameraPitch=pitch;
    const cruiseFrame=harbourCamera?clamp(reachFrame/1.55,0,1):world&&airborne?clamp(flightFeel.boom()/1.55,0,1):0;
    const distance=line?4.48-.94*liftFrame+1.52*reachFrame:harbourCamera?4.48+.16*liftFrame+(cityMobility?.62:.34)*reachFrame:world?4.48+(airborne?.16:0)+(cityMobility?.62:.34)*flightFeel.boom():(airborne?4.9:4.15);
    navigation?.beginCameraFrame(eye);
    const actors=(navigationOptions?.getCameraColliders?.()??[]).filter(b=>b.distanceToPoint(eye)<distance+2);
    const shafts=cameraShafts?.prepare(eye)??[];searchHold=Math.max(0,searchHold-dt);
    // Pass through transient leaves at speed. Solid geometry still uses clearance.
    if(!camReady||!airborne)leafPass=0;
    else if(harbourCamera&&dt>0)leafPass=travel.lengthSq()>100*dt*dt?.34:Math.max(0,leafPass-dt);
    const canopyActive=leafPass<=0&&!!((airborne||flightCameraAir)&&flightCanopies?.prepare(eye,17));
    const insideCanopy=canopyActive&&flightCanopies!.inside(eye);
    const branchActive=!!(cameraWood&&(airborne||flightCameraAir)&&(navigationOptions?.cameraWoodNear?.(eye,12)??true));
    const clearance=(candidate:Vector3,hard=false)=>{
      cameraDir.copy(candidate).sub(eye);
      const total=cameraDir.length();
      if(total<.001)return 0;
      let safe=total;
      if(navigation)safe=navigation.cameraDistance(eye,candidate,forward);
      else{
        cameraRay.set(eye,cameraDir.normalize());
        for(const b of boxes){if(b.containsPoint(eye))continue;const h=cameraRay.intersectBox(b,hit);if(h)safe=Math.min(safe,Math.max(.13,eye.distanceTo(h)-.22));}
      }
      // Reserve the wider actor margin for planning. The actual lens may
      // consume that margin while the arm moves around a passing vehicle.
      if(actors.length)safe=Math.min(safe,cameraActorClearance(eye,candidate,actors,hard?.205:.48));
      if(shafts.length)safe=Math.min(safe,cameraActorClearance(eye,candidate,shafts,.16));
      if(canopyActive)safe=Math.min(safe,flightCanopies!.clearance(eye,candidate));
      if(branchActive)safe=Math.min(safe,cameraWood!.corridor(eye,candidate,clock,forward));
      return safe;
    };
    const desired=(choice:ContextCameraCandidate,out:Vector3)=>{
      // Stay off the spine's axis in cruise: an end-on cape hides both
      // bracers and reduces the body to a dot. A modest three-quarter offset
      // separates the silhouette from the reticle. Leave close escape
      // shoulders scale-aware; never rotate the real aim to manufacture it.
      const offset=choice.side+Math.sign(choice.side)*cruiseFrame*(cityMobility?.61:.46)*choice.rear;
      const rise=line?liftFrame*(-.19+.77*cruiseFrame):cruiseFrame*.19;
      out.copy(eye).addScaledVector(lookRight,offset).addScaledVector(forward,-distance*choice.rear).addScaledVector(up,choice.raise+rise*choice.rear);
      if(insideCanopy)flightCanopies!.escape(eye,out,14);
      return out;
    };
    const buriedAt=(candidate:Vector3,available:number)=>{
      if(!canopyActive)return false;
      const len=candidate.distanceTo(eye);
      canopyPoint.copy(candidate).sub(eye).multiplyScalar(Math.min(1,available/Math.max(.001,len))).add(eye);
      return flightCanopies!.inside(canopyPoint);
    };
    const branchAt=(candidate:Vector3,available:number)=>{
      if(!branchActive)return 0;
      const len=candidate.distanceTo(eye);canopyPoint.copy(candidate).sub(eye).multiplyScalar(Math.min(1,available/Math.max(.001,len))).add(eye);
      return cameraWood!.clutter(canopyPoint,forward,lookRight,clock);
    };
    const foliageAt=(candidate:Vector3,available:number)=>{
      if(!canopyActive)return 0;
      const len=candidate.distanceTo(eye);canopyPoint.copy(candidate).sub(eye).multiplyScalar(Math.min(1,available/Math.max(.001,len))).add(eye);
      return flightCanopies!.opticalClutter(canopyPoint,forward,lookRight,eye);
    };
    const pathScore=(candidate:Vector3,available:number,choice:ContextCameraCandidate)=>{
      const buried=buriedAt(candidate,available);
      const foliation=foliageAt(candidate,available);
      const flip=world?shoulderContinuityPenalty((candidate.x-eye.x)*lookRight.x+(candidate.z-eye.z)*lookRight.z,insideCanopy?composition.side:defaultShoulder,insideCanopy):0;
      // Screen direction matters, but a clear usable playfield matters more
      // than maintaining the shoulder by retreating to a tiny 10m avatar.
      // Charge long in-volume exits and looking THROUGH a crown, not just
      // whether the lens itself has left it. A physically necessary side
      // change remains possible, without editing any vegetation material.
      if(insideCanopy)return (buried?available-20:22-Math.max(0,available-distance)*1.85-Math.max(0,distance-available)*2.1)
        -.12*Math.abs(choice.side-defaultShoulder)-3.8*branchAt(candidate,available)-flip-9.5*foliation;
      if(!world)return available-.12*Math.abs(choice.side-defaultShoulder);
      return contextPathScore(eye,candidate,available,forward,lookRight,choice,defaultShoulder,shafts)-(buried?14:0)-3.8*branchAt(candidate,available)-flip-5.5*foliation;
    };
    const clutterAt=(candidate:Vector3,available:number)=>{
      const len=candidate.distanceTo(eye);
      canopyPoint.copy(candidate).sub(eye).multiplyScalar(Math.min(1,available/Math.max(.001,len))).add(eye);
      return Math.max(nearShaftClutter(canopyPoint,forward,lookRight,shafts),branchAt(candidate,available),foliageAt(candidate,available));
    };
    // Preserve the old third-person shoulder in every clear ordinary view.
    // The fallback only addresses a genuine physical or source-shaft
    // foreground obstruction; it never changes yaw, pitch or the aim ray.
    desired(composition,chosenCamera);
    let safe=clearance(chosenCamera);
    const nearLensBlocked=branchActive&&cameraWood!.lensDistance(chosenCamera,forward,clock)<.16;
    const clutter=clutterAt(chosenCamera,safe);
    const close=safe<(world?3.60:2.95)||buriedAt(chosenCamera,safe)||(nearLensBlocked&&clutter>.20);
    const activeAim=world&&(worldCastState==='anticipate'||worldCastState==='hold'||worldCastState==='release');
    const clutterNeeded=clutter>.25&&!activeAim; // purely compositional shifts wait until aiming finishes
    const branchObstruction=branchActive&&(cameraWood!.corridor(eye,chosenCamera,clock,forward)<chosenCamera.distanceTo(eye)-.02||branchAt(chosenCamera,safe)>.25);
    const replan=(!world||searchHold<=0||lastSearchEye.distanceToSquared(eye)>.075||lastSearchForward.dot(forward)<.996)&&(!branchObstruction||searchHold<=0);
    const danger=safe<1.45||insideCanopy||nearLensBlocked;
    const chooseNow=harbourCamera?((danger&&(!camReady||safe<.65||searchHold<.08))||
      (replan&&searchHold<=0&&(!activeAim||safe<2.65))):replan;
    if(harbourCamera&&(activeAim||insideCanopy))primaryClearTime=0;
    if((close||insideCanopy||clutterNeeded)&&chooseNow){
      primaryClearTime=0;
      let best=pathScore(chosenCamera,safe,composition),chosen=composition;
      const options=world?alternateShoulders(defaultShoulder,insideCanopy,close,clutterNeeded):[defaultShoulder,-defaultShoulder,1.30,-1.30].map(ordinaryShoulder);
      if(branchObstruction&&close)options.splice(4,0,{side:1.45,raise:-.55,rear:.86},{side:-1.45,raise:-.55,rear:.86},{side:1.6,raise:.55,rear:.86},{side:-1.6,raise:.55,rear:.86});
      for(const choice of options){
        if(choice.side===composition.side&&choice.raise===composition.raise&&choice.rear===composition.rear)continue;
        desired(choice,cameraCandidate);
        const available=clearance(cameraCandidate),score=pathScore(cameraCandidate,available,choice)-(world?.10:.12);
        if(score>best+(harbourCamera&&!danger&&composition.side*choice.side<0?.57:world?.25:.32)){best=score;safe=available;chosen=choice;chosenCamera.copy(cameraCandidate);
          // A genuinely clear, modest shoulder is preferable to searching
          // extreme high/wide camera positions when the close branch blocked us.
          if(branchObstruction&&available>4.5&&Math.abs(choice.side)<=1.6&&branchAt(cameraCandidate,available)<.08&&!buriedAt(cameraCandidate,available))break;
        }
      }
      composition=chosen;shoulder=chosen.side;
      searchHold=harbourCamera?.225:.14;lastSearchEye.copy(eye);lastSearchForward.copy(forward);
    }else if(!insideCanopy&&!activeAim&&(composition.side!==defaultShoulder||composition.raise!==0||composition.rear!==1)){
      const ordinary=ordinaryShoulder(defaultShoulder);desired(ordinary,cameraCandidate);
      const available=clearance(cameraCandidate);
      if(available>(harbourCamera?Math.max(3.75,.92*distance):3.75)&&clutterAt(cameraCandidate,available)<.12&&!buriedAt(cameraCandidate,available)){
        primaryClearTime+=dt;
        // Require consecutive clear frames: no repeated shoulder flapping on
        // the rough edge of source foliage when changing flight height.
        if(harbourCamera?primaryClearTime>(composition.side*defaultShoulder>0?.18:.32):primaryClearTime>.28||composition.side*defaultShoulder>0){composition=ordinary;shoulder=defaultShoulder;safe=available;chosenCamera.copy(cameraCandidate);primaryClearTime=0;}
      }else primaryClearTime=0;
    }
    // Keep the entire shoulder-to-camera corridor clear; snap inward on
    // obstruction, ease on recovery, then validate the actual eased pose.
    cameraDir.copy(chosenCamera).sub(eye);
    const total=cameraDir.length();
    targetCamera.copy(eye).addScaledVector(cameraDir,Math.min(1,safe/Math.max(total,.001)));
    // Sample the actual arm, which can still be on the previous shoulder.
    // Use unfiltered rise, including takeoff, so a fast climb cannot slip
    // past an awning between samples. Ease the limit back out independently.
    if(harbourCamera&&navigation&&camReady&&dt>0){
      anticipatoryLimit=Math.min(12,anticipatoryLimit+dt*5.4);
      actualBoom.subVectors(camera.position,eye);
      const span=actualBoom.length();
      if(!activeAim&&!insideCanopy&&span>1.4&&travel.lengthSq()<Math.max(4.84,3600*dt*dt)){
       crossTravel.copy(travel).addScaledVector(actualBoom,-travel.dot(actualBoom)/(span*span));
       if(crossTravel.lengthSq()>.00052||Math.abs(travel.y)>.06){
        crossTravel.multiplyScalar(.24/dt).clampLength(0,3.75);
        for(let i=2;i>=1;i--){
          previewEye.copy(eye).addScaledVector(crossTravel,i*.5);
          previewLens.copy(previewEye).add(actualBoom);
          let future=navigation.cameraDistance(previewEye,previewLens,undefined,true);
          if(canopyActive)future=Math.min(future,flightCanopies!.clearance(previewEye,previewLens));
          if(shafts.length)future=Math.min(future,cameraActorClearance(previewEye,previewLens,shafts,.16));
          if(actors.length)future=Math.min(future,cameraActorClearance(previewEye,previewLens,actors,.25));
          if(future<span-.22)anticipatoryLimit=Math.min(anticipatoryLimit,Math.max(1.05,future-.16));
        }
       }
      }
      if(!insideCanopy&&!activeAim&&targetCamera.distanceToSquared(eye)>anticipatoryLimit*anticipatoryLimit){
        targetCamera.sub(eye).setLength(anticipatoryLimit).add(eye)
      }
    }
    if(!navigation)targetCamera.y=Math.max(.22,targetCamera.y);
    // A wall directly behind the hood may leave no long boom. Try a short
    // shoulder or overhead corridor before letting the lens enter the head.
    // Keep the last successful side to avoid toggling in a narrow doorway.
    const rescueLens=()=>{
      const sign=shoulder<0?-1:1;
      for(const side of escapeSide?[escapeSide,sign,-sign,2]:[sign,-sign,2]){
        const overhead=side===2;
        cameraCandidate.copy(eye).addScaledVector(lookRight,overhead?0:side*.72)
          .addScaledVector(up,overhead?.91:.39).addScaledVector(forward,overhead?-.09:-.32);
        if(actors.some(b=>b.distanceToPoint(cameraCandidate)<.21))continue;
        if(canopyActive&&flightCanopies!.inside(cameraCandidate))continue;
        if(clearance(cameraCandidate)<eye.distanceTo(cameraCandidate)-.015)continue;
        escapeSide=side;return true;
      }
      return false;
    };
    if(harbourCamera){
      if(safe<(escapeSide?1.15:.59)&&rescueLens())targetCamera.copy(cameraCandidate);
      else escapeSide=0;
    }
    // A clipped *desired* boom is not evidence that the *current* lens is
    // obstructed. On a long wall that used to snap sideways between clear
    // shoulders on every step. Ease translation in world mode; the fresh
    // clearance test immediately below retracts the ACTUAL lens this frame.
    // Explicit in-canopy escape and first acquisition still snap to safety.
    if(!camReady||(!world&&safe<total-.005)||(!harbourCamera&&canopyActive&&flightCanopies!.inside(camera.position)&&!flightCanopies!.inside(targetCamera))){camera.position.copy(targetCamera);camReady=true;arm.clear();}
    else{
      const retract=targetCamera.distanceToSquared(eye)<camera.position.distanceToSquared(eye);
      if(harbourCamera)arm.step(camera.position,targetCamera,dt,retract,dashCatch>0);
      else camera.position.lerp(targetCamera,decay(world&&dashCatch>0?7:feel?14:18,dt));
    }
    cameraDir.copy(camera.position).sub(eye);const easedLength=cameraDir.length();
    const easedSafe=clearance(camera.position,harbourCamera);
    if(easedLength>.001&&easedSafe<easedLength-.005){
      if(harbourCamera)arm.slide(camera.position,eye,lookRight,cameraTransport,easedSafe,clearance);
      else {
       cameraDir.copy(camera.position).sub(eye);
       camera.position.copy(eye).addScaledVector(cameraDir,easedSafe/easedLength);
      }
    }
    // In rare AI overlap cases no rear corridor exists. Choose a free
    // shoulder-side camera endpoint instead of sitting inside enemy armor.
    if(actors.some(b=>actorPad.copy(b).expandByScalar(.17).containsPoint(camera.position))){
      let found=false;
      for(const side of [1.35,-1.35,1.8,-1.8]){
        cameraCandidate.copy(eye).addScaledVector(lookRight,side).addScaledVector(forward,-.9);
        if(actors.some(b=>actorPad.copy(b).expandByScalar(.28).containsPoint(cameraCandidate)))continue;
        const len=eye.distanceTo(cameraCandidate);
        const avail=canopyActive||harbourCamera?clearance(cameraCandidate):navigation?navigation.cameraDistance(eye,cameraCandidate,forward):len;
        if(avail<len-.08||(canopyActive&&flightCanopies!.inside(cameraCandidate)))continue;
        camera.position.copy(cameraCandidate);found=true;break;
      }
      if(!found){
        // A higher camera is preferable to a full-screen view inside an
        // actor. World surfaces are still checked for this emergency pose.
        cameraCandidate.copy(eye).addScaledVector(up,1.45).addScaledVector(forward,-.65);
        if(!actors.some(b=>b.clone().expandByScalar(.17).containsPoint(cameraCandidate))&&
          (!navigation||navigation.cameraDistance(eye,cameraCandidate,forward)>=eye.distanceTo(cameraCandidate)-.08)&&
          (!canopyActive||!flightCanopies!.inside(cameraCandidate))&&
          (!(harbourCamera||canopyActive)||clearance(cameraCandidate)>=eye.distanceTo(cameraCandidate)-.08))
          camera.position.copy(cameraCandidate);
      }
    }
    if(harbourCamera&&camera.position.distanceToSquared(eye)<.55*.55&&rescueLens()){
      camera.position.copy(cameraCandidate);arm.clipped()
    }
    flightCamera.near=canopyActive?flightCanopies!.nearCount():0;flightCamera.eyeInside=insideCanopy;
    flightCamera.lensInside=canopyActive&&flightCanopies!.inside(camera.position);flightCamera.escaped=insideCanopy&&!flightCamera.lensInside;
    flightCamera.boom=camera.position.distanceTo(eye);
    flightCamera.shaftClutter=nearShaftClutter(camera.position,forward,lookRight,shafts);
    flightCamera.branchClutter=branchActive?cameraWood!.clutter(camera.position,forward,lookRight,clock):0;
    flightCamera.foliageClutter=canopyActive?flightCanopies!.opticalClutter(camera.position,forward,lookRight,eye):0;
    flightCamera.shoulder=(camera.position.x-eye.x)*lookRight.x+(camera.position.z-eye.z)*lookRight.z;
    flightCamera.shoulderRaise=composition.raise;flightCamera.shoulderRear=composition.rear;
    cameraAim.copy(camera.position).add(forward);
    camera.up.copy(up);camera.lookAt(cameraAim);camera.updateMatrixWorld();
  };
  // Apply a just-issued mouse look before a same-event tap/release. Do not
  // execute a full collision query on every raw high-rate pointer sample.
  const syncAim=()=>{if(aimDirty&&!dead)updateCamera(getColliders(),0);};
  const down=(a:string,b?:string)=>held.has(a)||(b?held.has(b):false)?1:0;
  let releaseStartWeight=0;
  const currentWorldCast=()=>{
    const pose=castEnvelope(worldCastState,worldCastProfile,castAge,!!harbourMix);
    if(harbourMix&&worldCastProfile!=='mystic-bolt'&&worldCastState==='release'){
      pose.weight*=MathUtils.lerp(releaseStartWeight,1,MathUtils.smoothstep(castAge,0,.078));
    }
    return pose;
  };
  // Only the two local gaze rotations are filtered. The mixer and the
  // additive pose still supply a fresh target each step, including release.
  const gaze:{node:Object3D;last:Quaternion;rate:number}[]=[];
  if(harbourMix)model?.traverse(node=>{
    const part=node.name.match(/mixamorig:?(Head|Neck)_/);
    if(part)gaze.push({node,last:new Quaternion(),rate:part[1]==='Head'?24:18});
  });
  const travelFilter=new Vector3();
  let gazeReady=false,turnSide=1,travelArc=1,carryX=0,carryY=0;
  const updateWorldPose=(step=0)=>{
    if(!worldLayer||!worldPose)return;
    const relativeLook=wrap(avatarYawFromView(yaw)-avatarYaw);
    // Ease the gaze to centre behind the shoulders, continuous across ±pi.
    worldPose.aimTwist=clamp(relativeLook,-1.12,1.12)*(harbourMix?1-MathUtils.smoothstep(Math.abs(relativeLook),1.45,Math.PI):1);
    worldPose.aimPitch=pitch;
    const c=currentWorldCast();
    worldPose.castState=worldCastState;worldPose.castProfile=worldCastProfile;worldPose.castWeight=c.weight;worldPose.castPhase=c.phase;
    if(secondaryPose){const f=flightFeel.stats();worldPose.secondary={harbour:playerParams.get('harbour')==='1',time:clock,castAge,motion:motionPhrasing.state,flightHover:f.flightHover,flightPitch:f.flightPitch,flightBank:f.flightBank,
      flightLaunchPose:f.flightLaunchPose,flightBrakePose:f.flightBrakePose,flightBoostPose:f.flightBoostPose,flightClimbPose:f.flightClimbPose,flightCruisePose:f.flightCruisePose};}
    worldLayer.apply(worldPose);
    if(worldGait)worldLayer.followThrough(castBody.pose,airborne);
    harbourMix?.finishHands();
    if(worldPose.locomotion==='flight')line?.sight(c.weight);
    for(const {node,last,rate} of gaze){
      if(!gazeReady)last.copy(node.quaternion);
      else if(step>0){
        const angle=last.angleTo(node.quaternion);
        last.slerp(node.quaternion,Math.min(decay(rate,step),step*5.8/Math.max(.0001,angle))).normalize();
      }
      node.quaternion.copy(last);
    }
    gazeReady=true;
    root.updateWorldMatrix(true,true);
  };
  const forceReleasePose=()=>{
    if(!worldLayer||!worldPose)return;
    syncAim();
    // Restore exactly the current base pose, not a second animation step.
    // Re-apply the existing gait on this same frame before the new mask.
    worldLayer.restore();
    if(worldGait)worldLayer.castPelvis(castBody.pose);
    if(worldGait&&groundedStable&&!airborne&&worldPose.locomotion!=='dash')worldGait.applyCurrent();
    else if(onGround&&!airborne&&gaitWeight>.001&&distanceGait){
      const land=worldPose.locomotion==='land',drop=-art.position.y;
      distanceGait.apply(gaitCycle,gaitStride,(held.has('ShiftLeft')||held.has('ShiftRight'))?.16:.15,gaitWeight,drop,land&&!worldPose.moving);
    }
    updateWorldPose();
  };
  const cast=(kind?:string)=>{
    if(world&&worldLayer){releaseStartWeight=0;chargeHold=false;worldCastProfile=doomCastProfile(kind);worldCastState='release';castAge=0;forceReleasePose();return;}
    chargeHold=false;castTime=attack?Math.max(.22,Math.min(1.4,(attack.getClip() as AnimationClip).duration)):.42;play(attack,.075,true);
  };
  const prepareCast=(kind?:string)=>{
    if(world&&worldLayer){chargeHold=true;worldCastState='anticipate';worldCastProfile=doomCastProfile(kind);castAge=0;return;}
    if(!feel||!attack)return;
    chargeHold=true;chargeClipTime=0;castTime=Infinity;
    play(attack,.085,true);attack.timeScale=0;
  };
  const releaseCast=(kind?:string)=>{
    if(world&&worldLayer){releaseStartWeight=currentWorldCast().weight;if(kind)worldCastProfile=doomCastProfile(kind);chargeHold=false;worldCastState='release';castAge=0;forceReleasePose();return;}
    if(!feel||!attack){cast(kind);return;}
    if(current!==attack)play(attack,.035,true);
    chargeHold=false;
    const duration=attack.getClip().duration;
    attack.time=duration*.5;attack.timeScale=1;
    attack.setEffectiveWeight(1);attack.stopFading();mixer?.update(0);
    root.updateWorldMatrix(true,true);castTime=duration*.5;
  };
  const cancelCast=()=>{
    if(world&&worldLayer){chargeHold=false;worldCastState='idle';castAge=0;forceReleasePose();return;}
    if(!feel)return;
    chargeHold=false;chargeClipTime=0;castTime=0;
    if(attack)attack.timeScale=1;
    if(current===attack)play(airborne?(fly??idle):(onGround&&velocity.lengthSq()>.20?(run??idle):idle),.10,true);
  };
  const update=(raw:number)=>{
    if(dead)return;
    // Restore the previous saved mixer pose before Three evaluates again.
    // A frozen or unchanged property track must never accumulate our cloak offset.
    cloakLayer?.restore();
    const dt=clamp(Number.isFinite(raw)?raw:0,0,.075);clock+=dt;
    if(sandbox)dashCooldown=Math.max(0,dashCooldown-dt);
    if(world){dashCatch=Math.max(0,dashCatch-dt);landRecovery=Math.max(0,landRecovery-dt);castAge+=dt;
      if(worldCastState==='anticipate'&&castAge>=.20)worldCastState='hold';
      if(worldCastState==='release'&&castAge>=.095){worldCastState='recover';castAge=0;}
      if(worldCastState==='recover'&&castAge>=DOOM_CAST_PROFILES[worldCastProfile].recovery){worldCastState='idle';castAge=0;}
    }
    // Overlays can be opened by other modules without a key-up being delivered.
    const active=interactive();if(!active)clear();
    const boxes=getColliders();
    let x=active?down('KeyD','ArrowRight')-down('KeyA','ArrowLeft')+virtualX:0;
    let z=active?down('KeyW','ArrowUp')-down('KeyS','ArrowDown')+virtualZ:0;
    const l=Math.hypot(x,z);if(l>1){x/=l;z/=l;}
    const fast=held.has('ShiftLeft')||held.has('ShiftRight');
    const manualLift=active?clamp(down('Space')-down('KeyC')+virtualY,-1,1):0;
    const cityPlan=cityMobility&&airborne?cityFlightPlan(x,z,pitch,manualLift,worldCastState!=='idle',fast,transit):null;
    const cruise=world&&airborne&&!cityPlan?cruiseCommand(z,pitch,manualLift,worldCastState!=='idle',fast):null;
    const flightForward=cruise?.forward??z,liftCommand=cityPlan?.lift??cruise?.lift??manualLift;
    dir.set(Math.sin(yaw)*flightForward+Math.cos(yaw)*x,0,-Math.cos(yaw)*flightForward+Math.sin(yaw)*x);
    // The optional heavy-armor gait has a human-scale stride and less
    // slippery starts/stops. Keep the original speeds/controls in default.
    const combatFacing=cityMobility&&worldCastState!=='idle';
    const speed=airborne?(fast?BOOST:AIR):(feel&&distanceGait?(world?(combatFacing?2.15:fast?ARMORED_GROUND.runSpeed:ARMORED_GROUND.walkSpeed):(fast?4.6:2.85)):(fast?SPRINT:WALK));
    planar.copy(dir).multiplyScalar(speed);
    if(cityPlan){
      planar.set(Math.sin(yaw)*cityPlan.forward+Math.cos(yaw)*cityPlan.side,0,-Math.cos(yaw)*cityPlan.forward+Math.sin(yaw)*cityPlan.side);
      const desired=planar.length();
      if(navigation&&desired>8.0&&!dashTimer){
        // Anticipatory braking uses a real source collider ray along the
        // proposed path, including climb/dive altitude. It caps only high
        // speed: the capsule can approach/slide at a deliberate low speed.
        const brake=harbourCamera?80:CITY_FLIGHT_MOTION.brake;
        const reach=desired*desired/(2*brake)+1.45;
        accelerationDelta.copy(planar);accelerationDelta.y=liftCommand*(fast?transit.boostedLift:transit.lift);accelerationDelta.normalize();
        const ahead=navigation.ray(footProbe.copy(position).addScaledVector(up,.98),accelerationDelta,reach);
        planar.clampLength(0,cityFlightSafeSpeed(desired,ahead,brake));
      }
    }
    if(world&&worldGait&&!airborne&&onGround&&!dashTimer){
      // Bounded acceleration/braking in metres/sec^2. Start and stop with
      // believable weight; directional reversal cannot retain a long
      // stored velocity through a wall. Input still affects this step.
      accelerationDelta.copy(planar).sub(velocity);
      const reversing=velocity.dot(planar)<0;
      // The contact solver consumes the *result* of this bounded approach.
      // Faster reversals shorten the sideways coast while the planted foot
      // is the pivot. Steady walking and running speeds remain unchanged.
      const rate=patrolMotion?(l>.01?(reversing?25:fast?16.8:12.5):24):(l>.01?(reversing?21:fast?15:11):22);
      velocity.add(accelerationDelta.clampLength(0,rate*dt));
    }else if(world&&airborne)flightFeel.steer(velocity,planar,dt);
    else velocity.lerp(planar,decay(feel?(l>.01?(airborne?5.8:10.5):14):(l>.01?(airborne?7:14):16),dt));
    velocity.y=0;
    if(airborne){
      vertical=world?flightFeel.lift(vertical,liftCommand,fast,dt):MathUtils.lerp(vertical,liftCommand*(fast?9:5.75),decay(7,dt));
    }
    else vertical=Math.max(-27,vertical-19.6*dt);
    const dashActive=sandbox&&dashTimer>0;
    const dashVelocity=cityMobility&&airborne?CITY_FLIGHT_MOTION.dashSpeed:mobilityConfig.dashSpeed;
    if(dashActive){
      if(dashUpOnly){vertical=mobilityConfig.upwardSpeed;velocity.multiplyScalar(.72);}
      else if(dashDirectional){velocity.copy(dashDir).multiplyScalar(dashVelocity);vertical=velocity.y;velocity.y=0;}
      else velocity.copy(dashDir).multiplyScalar(dashVelocity);
    }
    beforeMove.copy(position);const fallingSpeed=vertical,wasGrounded=onGround;
    const s=navigation?navigation.move(position,velocity.x*dt,vertical*dt,velocity.z*dt,airborne):sweepPlayer(position,velocity.x*dt,vertical*dt,velocity.z*dt,boxes);
    if('fallen' in s && s.fallen){reset();return;}
    onGround=s.grounded;if(s.ceiling||(s.grounded&&(!world||!airborne||fallingSpeed<=0)))vertical=0;
    if(world&&airborne){
      if(s.ceiling)flightFeel.cancelLaunch();
      // Intentional manual or aimed descent reaches real capsule support;
      // walking; land automatically rather than hover against the pavement.
      if(onGround&&fallingSpeed<-.08&&(liftCommand<-.01||(dashActive&&dashDirectional&&dashDir.y<-.10))){airborne=false;flightFeel.cancelLaunch();dashTimer=0;dashCue=false;}
    }
    actualMove.subVectors(position,beforeMove);const rise=actualMove.y;actualMove.y=0;
    const travelled=actualMove.length(),actualSpeed=dt>0?travelled/dt:0;measuredSpeed=actualSpeed;
    // Read the rejected part of this sweep before collision resolution
    // clears blocked velocity. This only drives animation.
    const hit=harbourMix?impactSample(velocity,actualMove,dt,avatarYaw,
      s.ceiling?Math.max(0,fallingSpeed):!wasGrounded&&s.grounded?Math.max(0,-fallingSpeed):0):undefined;
    if(world&&onGround&&!airborne)flightCameraAir=false;
    if(world&&airborne&&!dashActive&&dt>.001&&actualSpeed+.7<velocity.length()){
      // When a physical sweep clips travel, do not store blocked motion.
      // This also prevents visual banking or a boost accent into a wall.
      velocity.copy(actualMove).multiplyScalar(1/dt);
    }
    if(world&&worldGait){
      if(onGround&&!airborne){groundedStable=true;groundGrace=.034;}
      else if(!airborne&&groundedStable&&vertical<=0&&fallingSpeed> -1.25&&Math.abs(rise)<.045&&groundGrace>0){
        // Optional visual-only, two fixed steps maximum. Never change
        // actual capsule/jump support. Requires a nearby genuine surface.
        const floor=groundFloor(position.x,position.z,position.y);
        groundedStable=floor!==undefined&&Math.abs(position.y-floor)<.11;groundGrace=Math.max(0,groundGrace-dt);
      }else {groundedStable=false;groundGrace=0;}
      if(!dashActive&&onGround&&dt>.001&&actualSpeed+1.1<velocity.length()){
        // Remove blocked velocity components, not actual free movement.
        velocity.copy(actualMove).multiplyScalar(1/dt);
        if(velocity.dot(planar)<0&&actualSpeed<.75)velocity.set(0,0,0);
      }
      // Signed, damped real travel. Rapier can move a blocked capsule a
      // few mm back/forth each frame; treating that as a fresh 180-degree
      // gait/heading gives a violent ankle snap. Ignore net-zero bounce
      // while preserving real directional motion and analog slow walks.
      gaitTravel=0;
      if(groundedStable&&!airborne&&!dashActive&&dt>.001){
        actualVelocity.copy(actualMove).multiplyScalar(1/dt);
        gaitVelocity.lerp(actualVelocity,decay(17,dt));
        const netSpeed=gaitVelocity.length();
        intendedDirection.copy(dir).normalize();
        const toward=l>.10?gaitVelocity.dot(intendedDirection):netSpeed;
        const entry=l>.52?.36:.16,exit=l>.52?.23:.095;
        const candidate=netSpeed>(gaitMoving?exit:entry)&&!(l>.52&&netSpeed<.65&&toward<.19);
        if(candidate){gaitEnter+=dt;gaitExit=0;if(gaitEnter>=.030)gaitMoving=true;}
        else{gaitEnter=0;gaitExit+=dt;if(gaitExit>=.050)gaitMoving=false;}
        if(gaitMoving&&candidate&&netSpeed>.10)gaitDirection.copy(gaitVelocity).normalize();
        if(gaitMoving&&gaitDirection.lengthSq()>.5)gaitTravel=Math.max(0,actualMove.dot(gaitDirection));
      }else{
        gaitMoving=false;gaitEnter=0;gaitExit=0;gaitVelocity.set(0,0,0);
      }
    }
    if(sandbox){
      if(onGround&&!airborne)airJumps=1;
      if(jumpCue&&(rise>.012||s.ceiling)){if(rise>.012)emitContact(jumpCue,.50);jumpCue=null;}
      if(dashActive){
        dashTimer=Math.max(0,dashTimer-dt);
        const moved=dashUpOnly?rise:Math.max(0,actualMove.dot(dashDir)+(dashDirectional?rise*dashDir.y:0));
        if(moved>.025&&dashCue){dashCue=false;dashCount++;emitContact('dash',.85);if(world)dashCatch=.37;}
        if(world&&moved>.012){
          dashTrailDist+=Math.hypot(actualMove.x,rise,actualMove.z);
          // Cosmetic traces from *actual* swept path, not queued input.
          // A blocked dash with zero displacement has no trail or camera kick.
          if(dashTrailDist>.24||dashTimer===0){
            const detail:PlayerContact={kind:'dashTrail',surface:'unknown',position:position.clone(),from:dashTrailStart.clone(),to:position.clone(),normal:up.clone(),grounded:false,strength:.8};
            for(const listener of contactListeners)listener('dashTrail',detail);
            dashTrailStart.copy(position);dashTrailDist=0;
          }
        }
        if(((dashUpOnly||dashDirectional&&dashDir.y>0)&&s.ceiling)||(!dashUpOnly&&dt>.001&&moved<dt*dashVelocity*.12)){
          dashTimer=0;dashCue=false;velocity.multiplyScalar(.20);
        }else if(dashTimer===0){if(!dashUpOnly){if(world&&airborne)flightFeel.endDash();else velocity.copy(planar);}dashCue=false;}
      }
    }
    if(feel&&!airborne&&onGround&&!wasGrounded&&fallingSpeed<-2.4){
      emitContact('landing',clamp(-fallingSpeed/16,.18,1));
      if(world){landRecovery=LAND_SETTLE_SECONDS;landStrength=clamp(-fallingSpeed/11,.35,1);}
      // The sweep legitimately connects a downward high-speed air burst
      // to the road. Do not carry air velocities into the leg IK: turn the
      // impact into a planted run/brake and the measured landing recovery.
      if(cityMobility)velocity.clampLength(0,(combatFacing?ARMORED_GROUND.walkSpeed:ARMORED_GROUND.runSpeed)*1.14);
    }
    if(world)airTime=onGround?0:airTime+dt;

    castTime=Math.max(0,castTime-dt);
    if(!worldLayer&&chargeHold&&attack){chargeClipTime=Math.min(attack.getClip().duration*(sandbox?.25:.38),chargeClipTime+dt*1.35);attack.time=chargeClipTime;attack.timeScale=0;}
    const moving=worldGait&&groundedStable&&!airborne&&!dashActive?gaitMoving:feel?actualSpeed>.27:velocity.lengthSq()>.20;
    let targetYaw=avatarYaw;
    if(harbourMix){
      if(airborne&&!dashActive&&dt>.0001){
        const a=decay(18,dt);
        travelFilter.multiplyScalar(1-a).addScaledVector(actualMove,a/dt);
      }else travelFilter.set(0,0,0);
    }
    if(world&&worldLayer){
      if(combatFacing)targetYaw=wrap(avatarYawFromView(yaw)+(airborne?0:.24*(shoulder<0?-1:1)));
      else if(airborne&&worldCastState!=='idle')targetYaw=avatarYawFromView(yaw);
      else if(airborne&&harbourMix&&!dashActive){
        // Ignore tiny collision corrections and vertical-only drift in hover.
        const travelWeight=MathUtils.smoothstep(travelFilter.length(),.41,2.55);
        const viewYaw=avatarYawFromView(yaw);
        // Blend along one continuous arc. Keep the last turn direction
        // when travelling straight back across the +/-pi branch cut.
        let arc=wrap(Math.atan2(travelFilter.x,travelFilter.z)-viewYaw);
        if(Math.abs(arc)<2.93&&Math.abs(arc)>.035)travelArc=Math.sign(arc);
        if(Math.abs(arc)>=2.93&&arc*travelArc<0)arc+=travelArc*2*Math.PI;
        targetYaw=viewYaw+travelWeight*arc;
      }
      else if(moving){const heading=worldGait&&groundedStable&&!airborne&&!dashActive&&gaitDirection.lengthSq()>.1?gaitDirection:actualMove;targetYaw=Math.atan2(heading.x,heading.z);}
      else if(worldCastState!=='idle')targetYaw=wrap(avatarYawFromView(yaw)+(.68*(shoulder<0?-1:1)));
      else if(airborne)targetYaw=avatarYawFromView(yaw);
    }else if(castTime>0)targetYaw=avatarYawFromView(yaw);
    else if(moving)targetYaw=feel?Math.atan2(actualMove.x,actualMove.z):Math.atan2(velocity.x,velocity.z);
    const headingBefore=avatarYaw;
    let yawError=wrap(targetYaw-avatarYaw);
    if(harbourMix){
      if(Math.abs(yawError)>3.03)yawError=turnSide*Math.abs(yawError);
      else if(Math.abs(yawError)>.055)turnSide=Math.sign(yawError);
    }
    const turn=yawError*decay(combatFacing?23:castTime>0?17:(feel?16:13),dt);
    const turnSpeed=patrolMotion?(combatFacing?14.4:airborne?11.6:moving?9.25:7.6):cityMobility?(combatFacing?15:airborne?12.5:8.8):8.8;
    const yawLimit=harbourMix&&airborne&&!combatFacing?6.5:turnSpeed;
    avatarYaw=wrap(avatarYaw+(worldGait&&(!dashActive||harbourMix)?clamp(turn,-yawLimit*dt,yawLimit*dt):turn));
    root.rotation.y=avatarYaw;root.position.copy(position);
    if(world){
      // Use real nearby support to return toward upright on approach;
      // the oriented visual is never the navigation capsule.
      const floor=airborne&&navigation?navigation.ray(flightProbe.copy(position).addScaledVector(up,.40),footDown,2.45):undefined;
      const clearance=airborne?(navigation?(floor===undefined?2.05:Math.max(0,floor-.40)):Math.max(0,position.y)):0;
      resolvedFlight.copy(actualMove).multiplyScalar(dt>0?1/dt:0);
      flightDelta.copy(resolvedFlight).sub(previousResolvedFlight).multiplyScalar(dt>.001?1/dt:0).clampLength(0,38);
      previousResolvedFlight.copy(resolvedFlight);
      flightFeel.updatePose({active:airborne,supported:onGround&&!airborne,speed:actualSpeed,
        vertical:dt>.001?rise/dt:0,turn:(harbourMix&&Math.abs(yawError)>3.03?yawError:wrap(targetYaw-avatarYaw))*.7+clamp(wrap(avatarYaw-headingBefore)/Math.max(dt,.001)*.12,-.9,.9),
        strafe:travelled>.001?clamp((actualMove.x*Math.cos(avatarYaw)-actualMove.z*Math.sin(avatarYaw))/travelled,-1,1):0,
        lateralAcceleration:flightDelta.x*Math.cos(avatarYaw)-flightDelta.z*Math.sin(avatarYaw),
        viewPitch:pitch,casting:worldCastState!=='idle',clearance,dt});
      if(line){
       if(onGround&&!airborne)line.clear();
       else line.step(dt,actualSpeed,rise/Math.max(dt,.001),clearance,flightFeel.stats().flightBrakePose,worldCastState!=='idle',airborne)
      }
      // Never leave any flight pitch/roll or offset under grounded IK.
      art.rotation.x=art.rotation.z=0;art.position.x=art.position.z=0;
    }
    if(world&&worldLayer){
      const dashMoved=dashActive&&Math.hypot(travelled,rise)>.025;
      const supported=worldGait?groundedStable:onGround;
      locomotion=dashMoved?'dash':airborne?'flight':!supported?(vertical>1.4?'takeoff':vertical< -1.5?'fall':'apex'):landRecovery>0?'land':moving?'ground':'idle';
      if(worldGait){
        runBlend=MathUtils.lerp(runBlend,!airborne&&supported&&!dashMoved?curve((gaitVelocity.length()-ARMORED_GROUND.walkSpeed-.08)/(ARMORED_GROUND.runSpeed-ARMORED_GROUND.walkSpeed-.08)):0,decay(7,dt));
        const isRun=current===run?runBlend>.36:runBlend>.61;
        // Let the weight settle through the first planted step instead
        // of clipping off the airborne recovery at touchdown.
        const fadeTime=!secondaryPose?.16:dashMoved?.16:airborne||!supported?.21:
          landRecovery>0?.205:!moving?.235:isRun?.155:.19;
        play((airborne||dashMoved||!supported)?(fly??idle):(moving?(isRun?(run??idle):(walkAction??run??idle)):idle),fadeTime);
      }else play((airborne||dashMoved||!supported)?(fly??idle):(moving?(run??idle):idle),.095);
      worldLayer.restore();
    }else if(castTime<=0)play((airborne||dashActive)?(fly??idle):(moving&&onGround?(run??idle):idle),feel?.12:.17);
    if(worldGait&&worldLayer){
      const wantsGait=groundedStable&&!airborne&&!dashActive&&moving;
      gaitWeight=MathUtils.lerp(gaitWeight,wantsGait?1:0,decay(wantsGait?12:15,dt));
      gaitStride=MathUtils.lerp(gaitStride,MathUtils.lerp(ARMORED_GROUND.walkStride,ARMORED_GROUND.runStride,runBlend),decay(6,dt));
      gaitDuty=MathUtils.lerp(gaitDuty,MathUtils.lerp(ARMORED_GROUND.walkDuty,ARMORED_GROUND.runDuty,runBlend),decay(7,dt));
      gaitLift=MathUtils.lerp(gaitLift,MathUtils.lerp(ARMORED_GROUND.walkLift,ARMORED_GROUND.runLift,runBlend),decay(7,dt));
      if(useCapture){
        const profile=harbourMix?strideProfile(runBlend):undefined;
        gaitStride=profile?.stride??MathUtils.lerp(1.86,3.01,runBlend);
        gaitDuty=profile?.duty??MathUtils.lerp(.59,.32,runBlend);
      }
      if(wantsGait)gaitCycle+=gaitTravel/Math.max(.9,gaitStride);
      // isRunning() is false for a frozen action; preserve phase explicitly.
      // Give a walking step a longer load and a run a faster return.
      // Re-time the visual clip between strikes only. Both half-cycle
      // boundaries and the distance-driven sole solver keep their clock.
      const stepPhase=gaitCycle%1;
      const cadence=!useCapture&&secondaryPose&&worldCastState==='idle'
        ?Math.sin(stepPhase*Math.PI*4)*gaitWeight*(runBlend*.024-.011):0;
      if(!harbourMix)for(const action of [walkAction,run])if(action&&action.isScheduled()){
        action.time=(stepPhase+cadence)*action.getClip().duration;action.timeScale=0;
      }
      const landWeight=landingWeight(landRecovery,landStrength);
      const airPose=flightFeel.stats();
      const phrasing=harbourMix?.update({
        dt,mode:locomotion,moving:wantsGait,cycle:gaitCycle,run:runBlend,
        speed:actualSpeed,vertical:rise/Math.max(dt,.001),
        forward:resolvedFlight.x*Math.sin(avatarYaw)+resolvedFlight.z*Math.cos(avatarYaw),
        lateral:resolvedFlight.x*Math.cos(avatarYaw)-resolvedFlight.z*Math.sin(avatarYaw),
        impact:hit?.impact??0,sideImpact:hit?.sideImpact??0,
        turn:wrap(avatarYaw-headingBefore)/Math.max(dt,.001),
        pitch:airPose.flightPitch,bank:airPose.flightBank,boost:airPose.flightBoostPose,
        brake:airPose.flightBrakePose,launch:airPose.flightLaunchPose,land:landWeight,
        cast:worldCastState,castAge,castWeight:currentWorldCast().weight
      });
      responseHem=phrasing?.hem??0;responseRoll=phrasing?.bank??0;
      mixer?.update(dt);
      clothFlow=harbourMix?.afterMix();
      worldLayer.capture();
      if(secondaryPose)motionPhrasing.step(dt,locomotion,actualSpeed,rise/Math.max(.001,dt),
        wrap(avatarYaw-headingBefore)/Math.max(.001,dt),gaitCycle,gaitWeight,runBlend,gaitDuty,
        Math.sign(distanceGait!.chains[0].base.x),landWeight,flightFeel.stats().flightBank);
      const swingWeight=runBlend*.014+.016;
      // Enough knee room for both planted stance feet and an authored
      // 15cm curb. Pelvis visual bob never changes physical collision.
      const heightAt=(values:number[])=>{
        const at=stepPhase*(values.length-1),i=Math.floor(at);
        return MathUtils.lerp(values[i],values[i+1],at-i);
      };
      const bob=phrasing?.bob??(useCapture?-MathUtils.lerp(heightAt(gaitData.Walk.height),heightAt(gaitData.Run.height),runBlend):swingWeight*Math.cos(gaitCycle*Math.PI*4));
      const drop=groundedStable&&!airborne?gaitWeight*(.102+.038*runBlend+bob)+landWeight*.10+(phrasing?.load??0)+.042*(clothFlow?.shock??0):0;
      // Transfer armored mass towards the supporting leg, not symmetrically
      // up and down through the stride. Only art moves: capsule, navigation
      // feet point and planted ankle targets stay fixed in world space.
      art.position.x=groundedStable&&!airborne&&!dashActive?Math.sign(distanceGait!.chains[0].base.x)*gaitWeight*(.024-.009*runBlend)*Math.cos(2*Math.PI*(gaitCycle-gaitDuty*.5)):0;
      if(phrasing&&groundedStable&&!airborne&&!dashActive)art.position.x+=phrasing.shift;
      const strikePose=castBody.step(dt,worldCastProfile,worldCastState,castAge,actualSpeed,airborne,dashActive);
      art.position.y=-drop;
      if(!groundedStable||airborne)flightFeel.pose(art,line?.lean(airPose.flightPitch,airPose.flightBank));
      if(harbourMix){
        // Release the last planted stride's compression over the first
        // airborne frames. Never lag a support point or a cast impulse.
        if(groundedStable&&!airborne){carryX=art.position.x;carryY=clamp(art.position.y,-.145,0)}
        else{
          const release=Math.exp(-19*dt);
          art.position.x+=(carryX*=release);art.position.y+=(carryY*=release);
        }
      }
      if(airborne){
        art.position.x+=strikePose[1]*.82;
        art.position.y-=strikePose[0]*.42;
        art.position.z+=strikePose[2]*1.16;
      }else if(groundedStable&&!dashActive){
        const support=1-.65*landWeight;
        art.position.x+=strikePose[1]*support;
        art.position.y-=Math.min(Math.max(0,.24-drop),strikePose[0]*support);
        art.position.z+=strikePose[2]*support;
      }
      responseHem+=strikePose[4]*.20;
      responseRoll+=strikePose[5];
      art.updateWorldMatrix(true,true);
      worldLayer.castPelvis(strikePose);
      if(groundedStable&&!airborne&&!dashActive){
        const strikes=worldGait.update({root:position,yaw:avatarYaw,direction:gaitDirection,speed:actualSpeed,cycle:gaitCycle,stride:gaitStride,lift:gaitLift,duty:gaitDuty,dt,moving:wantsGait,mode:wantsGait?(runBlend>.52?'run':'walk'):'stop'});
        if(onGround&&wantsGait)for(const contact of strikes)emitContact('footstep',MathUtils.lerp(.35,.62,runBlend),contact.position);
      }else {
        worldGait.reset();
        const stopBoots=dashActive&&groundedStable&&!airborne?1-dashTimer/(mobilityConfig.dashDuration*.56):0;
        worldGait.absorb(dt,stopBoots)
      }
      worldPose={locomotion,airTime,vertical,landWeight,bakedMotion:!!harbourMix,capturedGround:useCapture&&(locomotion==='idle'||locomotion==='ground'),castState:worldCastState,castProfile:worldCastProfile,
        castWeight:0,castPhase:0,aimTwist:clamp(wrap(avatarYawFromView(yaw)-avatarYaw),-1.12,1.12),aimPitch:pitch,moving,
        dashPhase:dashActive?1-dashTimer/mobilityConfig.dashDuration:0,dashSpeed:dashActive?Math.hypot(actualSpeed,rise/Math.max(.001,dt)):0};
      updateWorldPose(dt);
      if(gaitCycle>=1000)gaitCycle-=Math.floor(gaitCycle);
    }else if(feel&&distanceGait){
      const wantsGait=!airborne&&onGround&&moving&&!dashActive&&(worldLayer!==null||castTime<=0);
      gaitWeight=dashActive?0:MathUtils.lerp(gaitWeight,wantsGait?1:0,decay(wantsGait?18:17,dt));
      // Distance-based support, not input speed: blocked/idle characters do
      // not run in place, and acceleration changes actual step cadence.
      gaitStride=MathUtils.lerp(gaitStride,fast?1.70:1.60,decay(3,dt));
      if(wantsGait){
        const oldHalf=Math.floor(gaitCycle*2);
        gaitCycle+=travelled/gaitStride;
        if(Math.floor(gaitCycle*2)>oldHalf&&gaitWeight>.60)emitContact('footstep',fast?.66:.40);
      }
      if(current&&current===run){
        current.time=(gaitCycle%1)*current.getClip().duration;
        current.timeScale=0;
      }
      if(mixer)mixer.update(dt);
      if(worldLayer)worldLayer.capture();
      const landWeight=world?landingWeight(landRecovery,landStrength):0;
      const bodyDrop=onGround&&!airborne?gaitWeight*(.105+(fast?.025:0)+.035*Math.abs(Math.sin(gaitCycle*Math.PI*2)))+landWeight*.105:0;
      art.position.y=-bodyDrop;
      if(world&&(!onGround||airborne))flightFeel.pose(art);
      if(onGround&&!airborne&&gaitWeight>.001)distanceGait.apply(gaitCycle,gaitStride,fast?.16:.15,gaitWeight,bodyDrop);
      else if(worldLayer&&onGround&&landWeight>.01)distanceGait.apply(gaitCycle,gaitStride,.15,landWeight,bodyDrop,true);
      if(worldLayer){
        worldPose={locomotion,airTime,vertical,landWeight,castState:worldCastState,castProfile:worldCastProfile,
          castWeight:0,castPhase:0,aimTwist:clamp(wrap(avatarYawFromView(yaw)-avatarYaw),-1.12,1.12),aimPitch:pitch,moving,
          dashPhase:dashActive?1-dashTimer/mobilityConfig.dashDuration:0,dashSpeed:dashActive?Math.hypot(actualSpeed,rise/Math.max(.001,dt)):0};
        updateWorldPose(dt);
      }
      if(airborne)gaitWeight=0;
      // Keep phase bounded without discontinuities on long sessions.
      if(gaitCycle>=1000)gaitCycle-=Math.floor(gaitCycle);
    }else{
      if(current&&current===run)current.timeScale=fast?1.15:.88;
      if(mixer)mixer.update(dt);
      art.position.y=(airborne && !fly) ? .045+.04*Math.sin(clock*2.7) : 0;
      if(world&&(!onGround||airborne))flightFeel.pose(art);
    }
    if(cloakLayer&&dt>.001){
      cloakLayer.capture();cloakVelocity.copy(actualMove).multiplyScalar(1/dt);cloakVelocity.y=rise/dt;
      cloakLayer.apply({velocity:cloakVelocity,flying:airborne,grounded:onGround&&!airborne,casting:worldCastState!=='idle',topSpeed:cityMobility?transit.boostSpeed:undefined,
        airLoad:clothFlow?.pressure,crossFlow:clothFlow?.sweep,impact:clothFlow?.shock,flightBrake:line?.brake,flightTrail:line?.trail,
        strideSway:secondaryPose?motionPhrasing.state.cloak-.014*responseRoll:0,hemPulse:secondaryPose?motionPhrasing.state.hem+responseHem:0,
        bank:art.rotation.z,turnRate:wrap(avatarYaw-headingBefore)/dt,dt});
    }
    updateCamera(boxes,dt);
  };
  const aimPoint=(range:number)=>{
    syncAim();
    const d=clamp(Number.isFinite(range)?range:90,1,300);
    // A shoulder-mounted camera and the character's hand are not collinear.
    // Converge rays on the first crosshair-visible solid rather than converging
    // on distant sky when a close wall or rooftop is under the reticle.
    const ray=cameraRay.set(camera.position,forward);let hitDistance=d;
    if(navigation){
      navigation.sync();const distance=navigation.ray(camera.position,forward,d);
      if(distance!==undefined&&distance>camera.near)hitDistance=Math.min(hitDistance,distance);
      const actor=navigationOptions?.getAimTarget?.(camera.position,forward,hitDistance);
      if(actor!==undefined&&actor>camera.near&&Number.isFinite(actor))hitDistance=Math.min(hitDistance,actor);
      return tmp.copy(camera.position).addScaledVector(forward,hitDistance).clone();
    }
    if(forward.y<-.0001){const floor=(-camera.position.y)/forward.y;if(floor>camera.near)hitDistance=Math.min(hitDistance,floor);}
    for(const box of getColliders()){
      if(box.containsPoint(camera.position))continue;
      if(ray.intersectBox(box,hit)){const t=hit.distanceTo(camera.position);if(t>camera.near)hitDistance=Math.min(hitDistance,t);}
    }
    return tmp.copy(camera.position).addScaledVector(forward,hitDistance).clone();
  };
  const worldRay=new Ray(),worldHit=new Vector3();
  const raycastWorld=(start:Vector3,direction:Vector3,distance:number,staticOnly=false)=>{
    if(navigation)return navigation.ray(start,direction,distance,staticOnly);
    worldRay.set(start,direction);
    let hitDistance=distance;
    if(direction.y<-.0001){const floor=-start.y/direction.y;if(floor>0&&floor<hitDistance)hitDistance=floor;}
    for(const box of getColliders()){if(box.containsPoint(start))continue;const h=worldRay.intersectBox(box,worldHit);if(h)hitDistance=Math.min(hitDistance,h.distanceTo(start));}
    return hitDistance<distance?hitDistance:undefined;
  };
  const castOrigin=(out=new Vector3())=>rightHand?rightHand.getWorldPosition(out):out.copy(position).addScaledVector(up,1.38);
  const reset=()=>{line?.clear();gazeReady=false;turnSide=travelArc=1;carryX=carryY=0;travelFilter.set(0,0,0);
    clear();castBody.reset();cameraWood?.reset();cloakLayer?.reset();motionPhrasing.reset();flightFeel.reset();flightCameraAir=false;art.rotation.x=art.rotation.z=0;art.position.x=art.position.z=0;position.copy(home);velocity.set(0,0,0);previousResolvedFlight.set(0,0,0);airborne=false;onGround=navigation!==null||position.y<=.01;vertical=0;castTime=0;yaw=homeYaw;pitch=-.025;avatarYaw=homeAvatarYaw;root.rotation.y=avatarYaw;root.position.copy(position);camReady=false;shoulder=defaultShoulder;composition=ordinaryShoulder(defaultShoulder);searchHold=primaryClearTime=0;
    if(sandbox){dashTimer=0;dashCooldown=0;dashCount=0;dashCue=false;airJumps=1;jumpCue=null;viewMode='third';art.visible=true;lastSurface='unknown';}
    if(world){worldLayer?.restore();worldGait?.reset(true);groundedStable=true;groundGrace=0;runBlend=0;gaitDuty=ARMORED_GROUND.walkDuty;gaitLift=ARMORED_GROUND.walkLift;gaitDirection.set(0,0,0);gaitVelocity.set(0,0,0);gaitMoving=false;gaitEnter=0;gaitExit=0;gaitTravel=0;worldCastState='idle';worldCastProfile='mystic-bolt';castAge=0;worldPose=null;dashCatch=0;dashTrailDist=0;airTime=0;landRecovery=0;landStrength=0;locomotion='idle';measuredSpeed=0;}
    if(feel){gaitCycle=0;gaitWeight=0;gaitStride=world?ARMORED_GROUND.walkStride:1.60;chargeHold=false;chargeClipTime=0;art.position.y=0;mixer?.stopAllAction();responseHem=responseRoll=0;clothFlow=undefined;harbourMix?.reset();current=null;play(idle,0,true);mixer?.update(0);worldLayer?.capture();cloakLayer?.capture();if(worldLayer){worldPose={locomotion:'idle',bakedMotion:!!harbourMix,airTime:0,vertical:0,landWeight:0,castState:'idle',castProfile:worldCastProfile,castWeight:0,castPhase:0,aimTwist:0,aimPitch:pitch,moving:false};}}
    else play(idle,.05,true);
    updateCamera(getColliders(),1/60);};
  reset();
  function startSkyHover(at:Vector3){
    line?.clear();
    position.copy(at);root.position.copy(at);
    velocity.set(0,0,0);vertical=0;onGround=false;groundedStable=false;groundGrace=0;
    if(!airborne)toggleFlight();
    yaw=0;pitch=-.24;avatarYaw=Math.PI;root.rotation.y=avatarYaw;
    camReady=false;updateCamera(getColliders(),1/60);
  }
  const titleWind=new Vector3();
  function titleHover(at:Vector3|null,time:number,dt:number){
    if(!at){
      // Keep the final rendered cloth and pose until the next simulation tick.
      position.copy(root.position);avatarYaw=root.rotation.y;
      harbourMix?.showHover();
      return
    }
    cloakLayer?.restore();
    root.position.copy(at);root.rotation.set(0,Math.PI-.08+.038*Math.sin(time*.56),0);
    harbourMix?.showHover(time*.84);
    titleWind.set(2.15*Math.sin(.82*time)+.48*Math.sin(time*2.25),-.55,-5.1-.94*Math.cos(time*1.62));
    cloakLayer?.capture();
    cloakLayer?.apply({velocity:titleWind,flying:true,grounded:false,casting:false,dt,
      airLoad:.34+.08*Math.cos(time*1.62),crossFlow:titleWind.x*.13,hemPulse:.038*Math.sin(time*2.1),bank:0,turnRate:0})
  }
  return {position,forward,aimPoint,aimOrigin:()=>{syncAim();return camera.position.clone()},update,reset,cast,titleHover,startSkyHover,
    requestMouseLook:lock,releaseMouseLook,mouseLookActive,syncAim,
    harbourMotion:!!harbourMix,flying:()=>airborne,grounded:()=>onGround,loaded:()=>good,assetError:()=>error,
    raycastWorld,castOrigin,castSockets:()=>({right:castOrigin(),left:leftHand?leftHand.getWorldPosition(new Vector3()):position.clone().addScaledVector(up,1.38)}),prepareCast,releaseCast,cancelCast,dash,toggleView,mobility:()=>({dashActive:dashTimer>0,cooldown:dashCooldown,dashCount,airJumps,view:viewMode,lastSurface,...(world?{locomotion,castState:worldCastState,castProfile:worldCastProfile,dashProgress:dashCue?0:dashTimer/mobilityConfig.dashDuration,actualSpeed:measuredSpeed,gaitPhase:gaitCycle%1,recovery:landRecovery,upperMask:worldLayer?.masked??0,gaitDuty,gaitStride,runBlend,groundedStable,flightPose:flightFeel.stats(),flightCamera:{...flightCamera,sourceOcclusion:navigation?.cameraSourceStats()},...(cloakLayer?{cloak:cloakLayer.stats()}:{}),...(worldGait?.stats()??{})}:{})}),onContact:listener=>{contactListeners.add(listener);return ()=>contactListeners.delete(listener)},
    setEnabled:(v)=>{enabled=v;if(!v)onWindowBlur();},
    setVirtualMove:(r,f)=>{virtualX=clamp(r,-1,1);virtualZ=clamp(f,-1,1);},
    setVirtualLift:(v)=>{virtualY=clamp(v,-1,1);},toggleFlight,jump,look,
    dispose:()=>{if(dead)return;dead=true;clear();contactListeners.clear();window.removeEventListener('doom:menu',onMenu);
      window.removeEventListener('keydown',onKey);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',onWindowBlur);
      document.removeEventListener('visibilitychange',onVisibility);document.removeEventListener('pointerlockchange',onUnlock);
      canvas.removeEventListener('pointerdown',press);canvas.removeEventListener('dblclick',lock);canvas.removeEventListener('contextmenu',noMenu);
      window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',release);window.removeEventListener('pointercancel',clear);
      if(document.pointerLockElement===canvas)document.exitPointerLock?.();navigation?.dispose();supportProbeMaterial?.dispose();emptySupportGeo?.dispose();supportEntries.length=0;cloakLayer?.restore();mixer?.stopAllAction();
      if(model){mixer?.uncacheRoot(model);model.traverse(o=>{const m=o as Mesh;if(m.isMesh){m.geometry.dispose();for(const mat of Array.isArray(m.material)?m.material:[m.material])mat.dispose();}});}
      scene.remove(root);
    }};
}










