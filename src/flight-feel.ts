
import {MathUtils,Object3D,Vector3} from 'three';

/** Flight presentation is independent of the physical feet-point/capsule and
 * the supplied skeleton. Actual swept movement, rather than requested motion,
 * drives pitch/bank. No changes to joint transforms, source mesh or camera ray. */
export const FLIGHT_FEEL = {
  initialLiftSeconds:.54, lift:5.75, boostedLift:9,
  normalSpeed:8, boostSpeed:13.6, maxPitch:1.18, maxBank:.42
} as const;
type FlightTuning={readonly [K in keyof typeof FLIGHT_FEEL]:number};
/** Town10 is over 300m wide, not a duel arena. Separate the intentionally
 * precise hover/aim movement from sustained city transit. No physics walk
 * through buildings: every control is still passed to the swept capsule. */
export const CITY_FLIGHT={...FLIGHT_FEEL,lift:8,boostedLift:12.2,normalSpeed:16,boostSpeed:29,maxPitch:1.015,maxBank:.52} as const;
export const HARBOUR_FLIGHT={...CITY_FLIGHT,boostSpeed:48,boostedLift:18} as const;
export const CITY_FLIGHT_MOTION={aimSpeed:6.4,sideSpeed:10.8,boostSideSpeed:16.5,reverseSpeed:8.5,
  launchLift:5.75,brake:58,clearancePad:.72,approachSpeed:3.4,dashSpeed:39} as const;
const clamp=MathUtils.clamp;
const smooth=(a:number,b:number,x:number)=>MathUtils.smoothstep(x,a,b);
const decay=(rate:number,dt:number)=>1-Math.exp(-rate*dt);
const approach=(from:number,to:number,delta:number)=>from+clamp(to-from,-delta,delta);
/** Patrol cruise steers into the view only while deliberately moving forward.
 * Strafing, aiming at pedestrians from a hover, looking down while holding a
 * cast, and backpedalling must not change altitude. Keep the near-horizon
 * deadband so the normal slightly-downward shoulder camera flies level.
 * Return a scaled planar-forward command and a lift input for the SAME
 * acceleration and swept capsule used by manual flight. No direct teleport. */
export function cruiseCommand(forward:number,pitch:number,manual:number,casting:boolean,boost:boolean,tuning:FlightTuning=FLIGHT_FEEL){
  const f=clamp(forward,-1,1),y=clamp(manual,-1,1),p=clamp(pitch,-.98,.8);
  if(casting||f<=0||Math.abs(y)>.01)return {forward:f,lift:y};
  const angle=p*smooth(.06,.29,Math.abs(p));
  const horizontal=boost?tuning.boostSpeed:tuning.normalSpeed;
  const vertical=boost?tuning.boostedLift:tuning.lift;
  return {forward:f*Math.cos(angle),lift:clamp(f*Math.sin(angle)*horizontal/vertical,-1,1)};
}
export function cityFlightPlan(x:number,z:number,pitch:number,manual:number,casting:boolean,boost:boolean,tuning:FlightTuning=CITY_FLIGHT){
  const cruise=cruiseCommand(z,pitch,manual,casting,boost,tuning);
  const fwd=casting?CITY_FLIGHT_MOTION.aimSpeed:boost?tuning.boostSpeed:tuning.normalSpeed;
  const strafe=casting?CITY_FLIGHT_MOTION.aimSpeed:boost?CITY_FLIGHT_MOTION.boostSideSpeed:CITY_FLIGHT_MOTION.sideSpeed;
  return {forward:cruise.forward*(z<0&&!casting?CITY_FLIGHT_MOTION.reverseSpeed:fwd),side:x*strafe,
    lift:cruise.lift*(casting?.55:1), cruise:!casting&&z>.05};
}
/** Predictive only: slows high-speed approach to a genuine collider, but
 * never blocks low-speed movement or substitutes distance for the sweep. */
export function cityFlightSafeSpeed(requested:number,distance:number|undefined,brake:number=CITY_FLIGHT_MOTION.brake){
  if(distance===undefined||!Number.isFinite(distance)||requested<=CITY_FLIGHT_MOTION.approachSpeed)return requested;
  return Math.min(requested,Math.max(CITY_FLIGHT_MOTION.approachSpeed,Math.sqrt(2*brake*Math.max(0,distance-CITY_FLIGHT_MOTION.clearancePad))));
}
export interface FlightPoseSample {active:boolean;supported:boolean;speed:number;vertical:number;turn:number;
  strafe:number;casting:boolean;clearance:number;dt:number;viewPitch?:number;lateralAcceleration?:number}
export function createFlightFeel(tuning:FlightTuning=FLIGHT_FEEL){
  const express=tuning===HARBOUR_FLIGHT,city=express||tuning===CITY_FLIGHT;
  const delta=new Vector3(),pivot=new Vector3(0,.93,0),offset=new Vector3();
  let launchTime=0,burstRecovery=0,flightPitch=0,bank=0,boom=0,hoverClock=0,hoverAmount=0,ascent=0,sideLoad=0,forwardLoad=0,lastSpeed=0;
  let thrust=0,launchPose=0,brakePose=0,boostPose=0,climbPose=0,cruisePose=0;
  const begin=(grounded:boolean)=>{burstRecovery=0;thrust=0;launchTime=grounded?tuning.initialLiftSeconds:0;launchPose=grounded?.25:0;};
  const cancelLaunch=()=>{launchTime=0;};
  const endDash=()=>{burstRecovery=.30};
  const reset=()=>{launchTime=burstRecovery=flightPitch=bank=boom=hoverClock=hoverAmount=ascent=sideLoad=forwardLoad=lastSpeed=thrust=launchPose=brakePose=boostPose=climbPose=cruisePose=0};
  const steer=(velocity:Vector3,goal:Vector3,dt:number)=>{
    const speed=velocity.length(),target=goal.length();
    const reversal=velocity.dot(goal)<0;
    // Flight holds speed on a straight course, but release/reversal has
    // decisive braking; a short dash dissipates instead of snapping to idle.
    const deceleration=target<.05||speed>target+1;
    let rate=burstRecovery>0&&deceleration?92:deceleration?34:reversal?37:24;
    if(city){
      const alignment=speed>.25&&target>.25?velocity.dot(goal)/(speed*target):1;
      const wanted=burstRecovery>0&&deceleration?105:deceleration?(express?94:CITY_FLIGHT_MOTION.brake):alignment<.30?(express?90:54):target>tuning.normalSpeed+.1?(express?82:35):29;
      // The start is a perceptible build of force, not a position tween.
      // Braking and direction reversals deliberately establish force faster.
      thrust=MathUtils.lerp(thrust,wanted,decay(deceleration||alignment<.30?21:9.5,dt));rate=thrust;
    }
    burstRecovery=Math.max(0,burstRecovery-dt);
    delta.copy(goal).sub(velocity).clampLength(0,rate*dt);velocity.add(delta);
  };
  const lift=(velocity:number,input:number,fast:boolean,dt:number)=>{
    // F from real support produces a controlled ~3 m levitation. Holding
    // ascend/descend overrides and cancels the automatic launch immediately.
    if(Math.abs(input)>.01)launchTime=0;
    const manual=Math.abs(input)>.01;
    const target=(manual?input:launchTime>0?1:0)*(city&&!manual?CITY_FLIGHT_MOTION.launchLift:fast?tuning.boostedLift:tuning.lift);
    launchTime=Math.max(0,launchTime-dt);
    const rate=Math.abs(target)<.05||target*velocity<0?(city?46:35):(city&&manual?33:27);
    ascent=approach(velocity,target,rate*dt);
    return ascent;
  };
  const updatePose=(f:FlightPoseSample)=>{
    ascent=f.vertical;
    if(f.supported&&!f.active){flightPitch=bank=boom=hoverAmount=ascent=sideLoad=forwardLoad=lastSpeed=launchPose=brakePose=boostPose=climbPose=cruisePose=0;return}
    const freedom=smooth(.45,city?2.15:1.35,f.clearance);
    const travel=smooth(.45,city?12:tuning.normalSpeed,f.speed);
    const boost=smooth(tuning.normalSpeed,tuning.boostSpeed,f.speed);
    const angle=f.speed>.65?Math.atan2(f.vertical,Math.max(.65,f.speed))*.53:0;
    // Upright levitating hover, forward-leaning cruise, more pronounced
    // streamlined boost. Cast anticipation re-centres the body while steering.
    const casting=f.casting ? .09 : 1;
    let lean=(.83+.34*boost-angle)*travel,maxLean=tuning.maxPitch;
    // Camera follows the genuine aim, including climbs. Limit head-first
    // alignment when look and trajectory coincide. The old high-boost
    // pitch left only a tiny foreshortened cape. This remains a flight
    // pose (not a fake separately oriented mesh), with lift/steer intact.
    if(f.viewPitch!==undefined){
      const accel=clamp((f.speed-lastSpeed)/Math.max(.008,f.dt),-32,32);lastSpeed=f.speed;
      forwardLoad=MathUtils.lerp(forwardLoad,accel,decay(6.4,f.dt));
      sideLoad=MathUtils.lerp(sideLoad,clamp(f.lateralAcceleration??0,-30,30),decay(7.5,f.dt));
      maxLean=clamp(tuning.maxPitch-Math.max(0,f.viewPitch)*.56,.68,tuning.maxPitch);
      lean=((city?.61:.72)+.265*boost-angle)*travel+clamp(forwardLoad*.006,-.19,.13)*travel;
    }
    const pitch=f.active?clamp(lean,0,maxLean)*freedom*casting:0;
    const wantedBank=f.active?clamp(-f.turn*.52-f.strafe*.15-sideLoad*(city?.013:.008),-tuning.maxBank,tuning.maxBank)*travel*freedom*casting:0;
    // The aiming hand reacts immediately in the cast layer. The whole
    // armored torso should not pop from streamlined flight to upright on
    // that same beat; let its weight arrive after the gauntlet settles.
    const response=f.casting?11.2:f.active?(city&&forwardLoad< -6?9.35:7.8):11;
    flightPitch=MathUtils.lerp(flightPitch,pitch,decay(response,f.dt));
    bank=MathUtils.lerp(bank,wantedBank,decay(city&&Math.abs(wantedBank)<.01?response*.86:response,f.dt));
    const targetBoom=f.active?(travel*.65+boost*.90)*casting:0;
    boom=MathUtils.lerp(boom,targetBoom,decay(5.8,f.dt));
    hoverClock+=f.dt;
    const hover=f.active&&!f.casting?(1-travel)*smooth(.45,1.7,f.clearance)*(1-smooth(.25,4,Math.abs(f.vertical))):0;
    hoverAmount=MathUtils.lerp(hoverAmount,hover,decay(8,f.dt));
    if(city){
      const presentation=f.active?casting:0;
      launchPose=MathUtils.lerp(launchPose,presentation*smooth(.4,4.9,f.vertical)*(1-travel)*(launchTime>0?1:.45),decay(9,f.dt));
      brakePose=MathUtils.lerp(brakePose,presentation*smooth(4,25,-forwardLoad)*smooth(1.0,10,lastSpeed),decay(9,f.dt));
      boostPose=MathUtils.lerp(boostPose,presentation*boost*freedom,decay(6.8,f.dt));
      climbPose=MathUtils.lerp(climbPose,presentation*clamp(f.vertical/tuning.boostedLift,-1,1)*freedom,decay(7.3,f.dt));
      cruisePose=MathUtils.lerp(cruisePose,presentation*travel*freedom,decay(7.5,f.dt));
    }
  };
  const pose=(art:Object3D,bodyPitch=flightPitch)=>{
    // Do NOT add pitch/roll to the previous pose. Preserve independent
    // casting yaw (cast-stance.ts), and rotate about the armored body's
    // midsection instead of swinging head/feet around the ground origin.
    art.rotation.x=bodyPitch;art.rotation.z=bank;
    offset.copy(pivot).applyQuaternion(art.quaternion).multiplyScalar(-1).add(pivot);
    art.position.copy(offset);
    art.position.y+=hoverAmount*(.032*Math.sin(hoverClock*2.65)+(city?.009*Math.sin(hoverClock*4.45+.83):0));
  };
  return {begin,cancelLaunch,endDash,reset,steer,lift,updatePose,pose,boom:()=>boom,
    stats:()=>({flightPitch,flightBank:bank,flightBoom:boom,flightLaunch:launchTime,flightVertical:ascent,flightHover:hoverAmount,
      flightSpeed:lastSpeed,flightThrust:thrust,flightLaunchPose:launchPose,flightBrakePose:brakePose,flightBoostPose:boostPose,flightClimbPose:climbPose,flightCruisePose:cruisePose})};
}
