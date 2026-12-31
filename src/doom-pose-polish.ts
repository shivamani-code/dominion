import { MathUtils } from 'three';
import type {DoomCastProfile,WorldMotionPose} from './player.ts';

/** Secondary animation is a sampled presentation layer over the supplied
 * in-place clip. Input comes from actual resolved hover/pitch/bank, not
 * requested controls. Angles are additive body-axis rotations in radians.
 * No positions/scales, ray, collision, gait or source weights are changed. */
export interface DoomSecondaryPose {
  harbour?:boolean;
  time:number;
  castAge:number;
  flightHover:number;
  flightPitch:number;
  flightBank:number;
  flightLaunchPose?:number;
  flightBrakePose?:number;
  flightBoostPose?:number;
  flightClimbPose?:number;
  flightCruisePose?:number;
  motion?:Readonly<DoomMotion>;
}
export type BodyRotation=(key:string,x:number,y:number,z:number,angle:number)=>void;
const bounded=(v:number,a:number,b:number)=>MathUtils.clamp(Number.isFinite(v)?v:0,a,b);
const strength=(p:DoomCastProfile)=>p==='sorcerous-barrier'?.55:p==='mystic-bind'||p==='power-siphon'||p==='amplified-sorcery'?1:.76;
export function heldElbowSwivels(f:WorldMotionPose):[number,number]{
  if(f.castState!=='hold'||!f.secondary)return [0,0];
  const age=Math.max(0,bounded(f.secondary.castAge,0,900)-.2);
  const w=MathUtils.smoothstep(age,0,.38)*bounded(f.castWeight,0,1)*strength(f.castProfile);
  // Offset tension, slower than a tremor. The pose layer swivels the real
  // elbow plane about its shoulder-to-wrist line; wrist position/orientation
  // remains identical, so the effect never moves a real cast origin.
  const p=age*2.15;
  return [w*(.12*Math.sin(p)+.024*Math.sin(p*.48)),w*(-.085*Math.sin(p+.65)+.02*Math.sin(p*.52))];
}
export function applyFlightArticulation(f:WorldMotionPose,rotate:BodyRotation){
  if(f.locomotion!=='flight'||!f.secondary)return;
  const {time,flightHover,flightPitch,flightBank}=f.secondary;
  const hover=bounded(flightHover,0,1),stream=bounded(flightPitch/1.18,0,1);
  const launch=bounded(f.secondary.flightLaunchPose??0,0,1),brake=bounded(f.secondary.flightBrakePose??0,0,1),
    boost=bounded(f.secondary.flightBoostPose??0,0,1),climb=bounded(f.secondary.flightClimbPose??0,-1,1),cruise=bounded(f.secondary.flightCruisePose??0,0,1);
  // Both controls already damp and respect authored terrain support.
  const bank=bounded(flightBank/.42,-1,1)*stream,phase=bounded(time,0,1e8)*2.55;
  const breath=Math.sin(phase),past=Math.sin(phase-.72);
  // One leg accepts imaginary lift while the other trails. The narrow
  // source cloak/coat limits spread; stay far below anatomical ranges.
  // Preserve all stance/landing and dash poses; they use other loc states.
  rotate('LeftUpLeg',1,0,0,hover*(-.055+.023*breath)-stream*(.080+.028*bank)-launch*.095+brake*.075-boost*.045);
  rotate('RightUpLeg',1,0,0,hover*(.032+.012*past)-stream*(.038-.024*bank)-launch*.042-brake*.05-boost*.024);
  rotate('LeftUpLeg',0,0,1,hover*.055+stream*.022);
  rotate('RightUpLeg',0,0,1,-hover*.050-stream*.019);
  rotate('LeftLeg',1,0,0,hover*(.215+.023*past)+stream*.115+launch*.19+brake*.105-boost*.06);
  rotate('RightLeg',1,0,0,hover*(.025+.013*breath)+stream*.072+launch*.12+brake*.055-boost*.043);
  rotate('LeftFoot',1,0,0,-hover*.045-stream*.037-launch*.055-boost*.065+brake*.05);
  rotate('RightFoot',1,0,0,-hover*.025-stream*.029-launch*.042-boost*.065+brake*.034);
  // Untucked arms reveal armor silhouette when hovering and draw closer
  // in cruise. During a cast, the exact source upper-body mask wins.
  const w=1-bounded(f.castWeight,0,1);
  rotate('LeftArm',0,0,1,w*(hover*(.073+.018*breath)-stream*.027+launch*.07+brake*.075));
  rotate('RightArm',0,0,1,w*(-hover*(.064+.015*past)+stream*.024-launch*.06-brake*.065));
  rotate('LeftArm',1,0,0,w*(-boost*.13+brake*.04+climb*.036));
  rotate('RightArm',1,0,0,w*(-boost*.13+brake*.04+climb*.036));
  rotate('LeftForeArm',1,0,0,-w*(hover*.038+stream*.052+boost*.045));
  rotate('RightForeArm',1,0,0,-w*(hover*.027+stream*.040+boost*.045));
  // Face stays in the direction of travel. The hood and neck are part of
  // the real skin, not a billboard or independently rotated head.
  rotate('Head',1,0,0,-w*(cruise*.09+boost*.045+climb*.055));
}

// The simulation updates this once. Taking a second pose sample to fire a
// spell must not integrate acceleration, contact timing or cloth twice.
interface DoomMotion {
  phase:number;stride:number;run:number;support:number;left:number;
  turn:number;drive:number;stop:number;settle:number;rise:number;
  drift:number;bank:number;catch:number;lift:number;trail:number;
  idle:number;cloak:number;hem:number;
}
function neutral():DoomMotion{
  return {phase:0,stride:0,run:0,support:0,left:1,turn:0,drive:0,stop:0,
    settle:0,rise:0,drift:0,bank:0,catch:0,lift:0,trail:0,idle:0,cloak:0,hem:0}
}
export function createDoomMotion(){
  const state=neutral();
  let speed=0,impact=0,air=0,ground=1,lastVy=0;
  const reset=()=>{Object.assign(state,neutral());speed=impact=air=lastVy=0;ground=1};
  function step(dt:number,mode:WorldMotionPose['locomotion'],horizontal:number,vy:number,
    angular:number,cycle:number,weight:number,running:number,duty:number,side:number,
    landing:number,bank:number){
    if(!(dt>0))return;
    const h=Math.min(dt,.065),mix=(x:number,y:number,k:number)=>x+(y-x)*(1-Math.exp(-k*h));
    const stance=mode==='idle'||mode==='ground'||mode==='land';
    const flying=mode==='flight',dash=mode==='dash';
    const next=bounded(horizontal,0,90),accel=bounded((next-speed)/dt,-32,32);
    const turn=bounded(angular/3.7,-1,1);
    const becameGrounded=stance&&!ground;
    if(becameGrounded)impact=bounded(-lastVy/11,0,1);
    else impact=mix(impact,0,10);
    // Landing compression and its slower release have separate time scales.
    // The authored landing remains the only input to root height.
    const load=stance?Math.max(landing,impact):0;
    state.settle=mix(state.settle,load,load>state.settle?21:6);
    state.rise=bounded(state.settle-load,0,.65);
    state.turn=mix(state.turn,dash?0:turn,11);
    state.drive=mix(state.drive,stance&&ground?bounded(accel/10,0,1):0,10);
    state.stop=mix(state.stop,stance&&ground?bounded(-accel/13,0,1):0,12);
    state.idle=mix(state.idle,stance?1-weight:0,6);
    state.stride=stance?weight:0;
    state.run=running;
    state.left=side||1;
    state.phase=(cycle%1)*2*Math.PI;
    // During double support pass the load gradually to the new stance leg.
    state.support=Math.cos(state.phase-Math.PI*duty)*state.stride;
    state.drift=mix(state.drift,flying?bounded(vy/7,-1,1):0,7);
    state.bank=mix(state.bank,flying?bounded(bank/.38,-1,1):0,9);
    state.catch=mix(state.catch,flying?bounded(-accel/16,0,1):0,12);
    state.lift=mix(state.lift,flying?bounded(accel/15,0,1):0,9);
    air=flying?air+h:0;
    // An initial heel release followed by a trailing leg, including when
    // the player launches without a forward command.
    state.trail=flying?Math.sin(Math.PI*Math.min(1,air/.47))*MathUtils.smoothstep(vy,.15,3.8):0;
    const cycleSway=Math.sin(state.phase-.81)*weight;
    state.cloak=mix(state.cloak,stance?side*cycleSway*(.012+.011*running):
      -.012*state.bank-.008*state.turn,10);
    state.hem=mix(state.hem,stance?(.011+.014*running)*weight*(.54+.46*Math.cos(2*state.phase-.87))+
      .041*load+.027*state.stop:.049*state.catch+.031*state.trail+.023*state.lift,12);
    speed=next;lastVy=vy;ground=stance?1:0;
  }
  return {state,reset,step}
}

// All rotations are in the existing art frame. The locomotion IK already
// owns the planted ankles, hips and knees. These rotations begin above it.
export function articulateDoom(f:WorldMotionPose,rotate:BodyRotation){
  const s=f.secondary?.motion;if(!s||f.locomotion==='dash')return;
  const active=f.locomotion==='flight';
  const free=1-MathUtils.smoothstep(bounded(f.castWeight,0,1),0,.82);
  const t=f.secondary!.time;
  const breath=Math.sin(t*1.84)+.27*Math.sin(t*3.68-.48);
  const quiet=Math.sin(t*.74+.72);
  if(active){
    const climb=Math.max(0,s.drift),dive=Math.max(0,-s.drift);
    const lean=s.bank,thrust=s.lift,flare=s.catch,release=s.trail;
    // Toe-off into a staggered bend, extension into fast flight, feet
    // collecting under the torso as upward thrust gives way to braking.
    rotate('LeftUpLeg',1,0,0,-.153*release+.052*thrust-.126*flare-.049*climb);
    rotate('RightUpLeg',1,0,0,.093*release+.084*thrust-.074*flare+.068*dive);
    rotate('LeftLeg',1,0,0,.149*release+.107*flare-.041*dive+.037*lean);
    rotate('RightLeg',1,0,0,.083*climb+.179*flare+.062*release-.037*lean);
    rotate('LeftFoot',1,0,0,-.08*release-.071*climb+.044*flare);
    rotate('RightFoot',1,0,0,-.095*release-.06*climb+.057*flare);
    if(free<.001)return;
    const pitch=.074*thrust-.105*flare-.072*climb+.09*dive-.054*release;
    rotate('Spine1',1,0,0,free*pitch);
    rotate('Spine2',0,1,0,free*(.102*s.turn-.066*lean));
    rotate('Spine2',0,0,1,free*lean*.081);
    rotate('Head',0,0,1,-free*lean*.226);
    rotate('Head',1,0,0,free*(-.68*pitch-.052*dive+.017*breath*f.secondary!.flightHover));
    const spread=.139*flare+.062*release+.041*dive,reach=.127*thrust-.108*flare+.075*climb;
    rotate('LeftArm',0,0,1,free*(spread+.096*lean));
    rotate('RightArm',0,0,1,free*(-spread+.096*lean));
    rotate('LeftArm',1,0,0,free*(reach-.114*lean-.079*release));
    rotate('RightArm',1,0,0,free*(reach+.114*lean+.034*release));
    rotate('LeftForeArm',1,0,0,-free*(.118*flare+.054*release));
    rotate('RightForeArm',1,0,0,-free*(.133*flare+.061*climb));
    return
  }
  if(!free||!(f.locomotion==='idle'||f.locomotion==='land'||f.locomotion==='ground'))return;
  const walk=s.stride,run=s.run,idle=s.idle;
  // The left heel contacts at zero. Shoulder and elbow maxima follow
  // that contact in sequence, with a shorter recovery and more drive at speed.
  const phase=s.phase-.19-.079*run;
  const swing=walk*(Math.cos(phase)+.054*Math.cos(phase*3-.28));
  const rebound=walk*Math.sin(phase*2-.56);
  const sway=s.left*s.support;
  const lean=walk*(.034+.103*run)+.095*s.drive-.074*s.stop-.071*s.rise;
  const roll=-sway*(.051-.022*run)-s.turn*(.026+walk*(.039+.065*run));
  const twist=s.left*swing*(.061+.049*run)+.097*s.turn+.023*idle*quiet;
  rotate('Spine',1,0,0,free*(lean+.018*run*rebound+.015*idle*breath));
  rotate('Spine',0,0,1,free*(roll+.014*idle*quiet));
  rotate('Spine1',0,1,0,free*twist);
  rotate('Spine2',0,0,1,-free*(.38*roll+.012*idle*quiet));
  rotate('Spine2',1,0,0,free*(.018*rebound-.029*idle*breath+.046*s.settle));
  rotate('Head',0,1,0,free*(-.62*twist+.114*s.turn+.031*idle*Math.sin(t*.81)));
  rotate('Head',1,0,0,free*(-.69*lean-.014*rebound+.011*idle*breath-.026*s.settle));
  rotate('Head',0,0,1,-free*.53*roll);
  const pump=swing*(.202-.057*run);
  const recovery=walk*Math.cos(phase-.43);
  const flex=.052*walk+.137*walk*run+.086*s.drive+.061*s.settle;
  const collect=.073*s.drive-.091*s.stop+.095*s.rise+.026*idle*breath;
  rotate('LeftArm',1,0,0,free*(pump+collect));
  rotate('RightArm',1,0,0,free*(-pump+collect));
  rotate('LeftForeArm',1,0,0,free*(-flex+recovery*(.056+.039*run)));
  rotate('RightForeArm',1,0,0,free*(-flex-recovery*(.056+.039*run)));
  const widen=.048*s.stop+.025*idle+.019*walk+.026*s.settle;
  rotate('LeftArm',0,0,1,free*(widen-.067*s.turn));
  rotate('RightArm',0,0,1,free*(-widen-.067*s.turn));
}

// The Harbour action bank owns the whole silhouette, including shoulder
// and neck keys. Only short-lived corrections belong above these clips.
// In particular, never reapply the previous Fly tuck or its head offsets.
export function settleHarbourPose(f:WorldMotionPose,rotate:BodyRotation){
  const p=f.secondary,m=p?.motion;
  if(!p||!m)return;
  const free=1-MathUtils.smoothstep(bounded(f.castWeight,0,1),0,.88);
  const flight=f.locomotion==='flight',dash=f.locomotion==='dash';
  const onFoot=f.locomotion==='idle'||f.locomotion==='ground'||f.locomotion==='land';
  // Brief off-side brace through wind-up and follow-through. Feather the
  // overlay to zero before the source cast takes ownership of both hands.
  const brace=free*bounded(f.castWeight,0,1),look=bounded(f.aimTwist,-1,1);
  rotate('Spine1',0,1,0,(.034*free+.067*brace)*look);
  rotate('Spine2',1,0,0,.088*brace);
  rotate('LeftShoulder',0,0,1,.112*brace);
  rotate('RightShoulder',0,0,1,-.067*brace);
  rotate('Neck',0,1,0,.087*free*look);
  rotate('Head',1,0,0,-.125*free*bounded(f.aimPitch,-.75,.75));
  if(onFoot){
    const catchStep=m.stop-m.drive;
    rotate('Spine',1,0,0,free*(-.053*catchStep+.046*m.settle));
    rotate('Spine2',0,0,1,-free*.036*m.support*m.left);
    rotate('Head',0,1,0,free*(.073*m.turn+.052*bounded(f.aimTwist,-1,1)));
    rotate('Neck',1,0,0,free*(.029*catchStep-.054*m.settle-.108*bounded(f.aimPitch,-.7,.7)));
  }else if(flight){
    const pitch=bounded(p.flightPitch,0,1.18),bank=bounded(p.flightBank,-.56,.56);
    const dive=Math.max(0,-m.drift);
    const hover=bounded(p.flightHover,0,1);
    // Residuals only. The mixer owns the primary torso and bank poses.
    const coast=bounded(p.flightCruisePose??0,0,1),brake=bounded(p.flightBrakePose??0,0,1);
    const sweep=free*(hover*.093+brake*.095+.024*coast);
    rotate('LeftArm',0,0,1,sweep);
    rotate('RightArm',0,0,1,-sweep*.94);
    rotate('LeftForeArm',1,0,0,-free*(.108*hover+.067*coast+.16*brake));
    rotate('RightForeArm',1,0,0,-free*(.085*hover+.061*coast+.13*brake));
    const stagger=free*(.14*hover+.06*coast+.15*brake+.078*m.lift);
    rotate('LeftUpLeg',1,0,0,-stagger);
    rotate('LeftLeg',1,0,0,1.28*stagger);
    rotate('RightUpLeg',1,0,0,.38*stagger);
    rotate('RightLeg',1,0,0,.18*stagger);
    // Follow the line of travel through bank and recovery. The mask stays
    // above the horizon in level flight, then follows a commanded dive.
    rotate('Neck',1,0,0,free*(-.112*pitch-.062*m.lift+.079*dive-.12*m.catch));
    rotate('Head',0,0,1,-free*.31*bank);
    rotate('Head',0,1,0,free*(.116*m.turn-.107*bank));
    rotate('Spine1',0,0,1,free*(.135*bank-.052*m.bank));
    rotate('LeftHand',1,0,0,free*(.106*m.catch+.073*hover-.122*bank));
    rotate('RightHand',1,0,0,free*(.106*m.catch+.073*hover+.122*bank));
    rotate('LeftFoot',1,0,0,-.146*m.trail);
    rotate('RightFoot',1,0,0,-.087*m.trail);
  }else if(dash){
    const snap=Math.sin(Math.PI*bounded(f.dashPhase??0,0,1));
    rotate('Spine1',1,0,0,.125*free*snap);
    rotate('LeftUpLeg',1,0,0,-.324*snap);
    rotate('LeftLeg',1,0,0,.434*snap);
    rotate('RightLeg',1,0,0,.201*snap)
  }
  // The original cast clip predates the neck track and keys a bowed
  // head. Raise the neck only, outside the shoulder/wrist ancestry.
  if(f.castWeight>.001)rotate('Neck',1,0,0,-.105*f.castWeight);
}
