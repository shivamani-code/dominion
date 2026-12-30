import {MathUtils,Quaternion,Vector3} from 'three';
import type {Object3D,QuaternionKeyframeTrack} from 'three';
import type {WorldLocomotion} from './player.ts';
import type library from './harbour-motion.json';

type Key=keyof typeof library.clips;
const {clamp,smoothstep:ramp}=MathUtils;
const PI=Math.PI,TAU=PI*2;
const ease=(dt:number,rate:number)=>1-Math.exp(-dt*rate);
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const sq=(v:number)=>v*v;

// Reference speeds are for searching the in-place actions, never for moving
// the controller. Cadence is footfalls per minute. Distances use metres.
// For asynchronous actions 'rate' is the authored playback multiplier.
type Style={speed:number;side:number;up:number;turn:number;stride:number;duty:number;lean:number;cadence:number;rate:number};
function style(speed:number,lean:number,side=0,up=0,turn=0,stride=0,duty=0,rate=1):Style{
  return {speed,side,up,turn,stride,duty,lean:lean*PI/180,cadence:stride?120*speed/stride:0,rate}
}
export const profiles:Record<Key,Style>={
  Idle:style(0,1),Walk:style(2.15,2,0,0,0,1.58,.602),Run:style(4.3,11,0,0,0,2.58,.369),
  Start:style(1.35,10),Stop:style(.67,-7),LeftTurn:style(.84,4,1.1,0,2.85),RightTurn:style(.84,4,-1.1,0,-2.85),
  Guard:style(0,6),CastReturn:style(0,4),Touchdown:style(0,14,0,-4),Launch:style(0,10,0,5.75),
  Hover:style(0,-3),Accelerate:style(9,12),Cruise:style(16,15),Boost:style(29,22),
  Climb:style(5,-5,0,9),Dive:style(13,19,0,-10),Drop:style(1,6,0,-7),
  Brake:style(4,-16),LeftBank:style(11,12,7,0,2.5),RightBank:style(11,12,-7,0,-2.5)
};
export function strideProfile(run:number){
  const w=profiles.Walk,r=profiles.Run;
  return {stride:w.stride+(r.stride-w.stride)*run,duty:w.duty+(r.duty-w.duty)*run,
    lean:w.lean+(r.lean-w.lean)*run}
}
export function impactSample(request:Vector3,delta:Vector3,dt:number,yaw:number,vertical:number){
  if(dt<=.001)return {impact:0,sideImpact:0};
  const x=request.x-delta.x/dt,z=request.z-delta.z/dt;
  // Disregard sliding on seams, depenetration and moving platforms.
  const rejected=x*request.x+z*request.z>0?Math.hypot(x,z):0;
  return {impact:clamp(Math.max((rejected-1.22)/7.2,(vertical-2.1)/10),0,1),
    sideImpact:rejected>.01?clamp((x*Math.cos(yaw)-z*Math.sin(yaw))/rejected,-1,1):0}
}
export interface BodyInput {
  dt:number;mode:WorldLocomotion;cycle:number;run:number;speed:number;vertical:number;
  forward:number;lateral:number;turn:number;bank:number;pitch:number;castWeight:number;
  impact:number;sideImpact:number;land:number;moving:boolean;
}
type Sample={key:Key;phase:number;feature:Float32Array};
const groundKeys=new Set<Key>(['Walk','Run','LeftTurn','RightTurn']);
const airKeys=new Set<Key>(['Hover','Cruise','Boost','Climb','Dive','Drop','LeftBank','RightBank']);

// The export intentionally has no root travel. Supply reference trajectories
// from the motion profiles, then use the captured rotations for pose cost.
// The phase cost avoids matching a left contact to a right one. No phase jump
// is allowed on a loaded foot; the candidate adjusts upper-body style.
export function poseIndex(model:Object3D,bindings:Map<string,string>){
  const names=['Hips','Spine2','LeftUpLeg','RightUpLeg','LeftArm','RightArm'];
  const read=names.map(k=>model.getObjectByName(bindings.get(k)!)!.quaternion);
  const ground:Sample[]=[],air:Sample[]=[];
  function add(key:Key,tracks:QuaternionKeyframeTrack[]){
    const list=groundKeys.has(key)?ground:airKeys.has(key)?air:null;
    if(!list)return;
    const sources=names.map(k=>tracks.find(t=>t.name===bindings.get(k)+'.quaternion')!);
    const n=sources[0].times.length-1;
    for(let j=0;j<n;j+=2){
      const feature=new Float32Array(4*names.length);
      for(let k=0;k<names.length;k++)feature.set(sources[k].values.subarray(j*4,j*4+4),k*4);
      list.push({key,phase:j/n,feature})
    }
  }
  let chosen:Sample|undefined,wait=0,lastGroup:Sample[]|undefined;
  const reset=()=>{chosen=undefined;wait=0;lastGroup=undefined};
  function query(f:BodyInput){
    const list=f.mode==='flight'?air:f.moving&&(f.mode==='ground'||f.mode==='land')?ground:undefined;
    if(!list){reset();return}
    wait-=f.dt;
    if(list===lastGroup&&wait>0&&chosen)return chosen;
    const same=list===lastGroup;
    lastGroup=list;wait=.066;
    let best=Infinity,pick:Sample|undefined;
    const factor=list===air?1/11:1/2.2;
    const x=f.lateral*factor,z=f.forward*factor;
    const heading=Math.hypot(x,z)<.06?0:Math.atan2(x,z);
    const forecast=heading+clamp(f.turn,-4,4)*.19;
    for(const s of list){
      const m=profiles[s.key],u=m.side*factor,v=m.speed*factor;
      let cost=1.49*(sq(u-x)+sq(v-z))+sq((m.up-f.vertical)/5.5)+.081*sq(m.turn-clamp(f.turn,-5,5));
      cost+=.38*sq(wrap(Math.atan2(u,v+.001)+m.turn*.19-forecast));
      if(s.key==='Walk'||s.key==='Run'){
        cost+=2.6*sq(Math.sin(PI*(s.phase-f.cycle)))+.85*sq(f.run-(s.key==='Run'?1:0))
      }
      if(same&&chosen?.key!==s.key)cost+=.146;
      if(cost>=best)continue;
      for(let k=0;k<read.length;k++){
        const q=read[k],a=s.feature,i=k*4;
        const dot=q.x*a[i]+q.y*a[i+1]+q.z*a[i+2]+q.w*a[i+3];
        cost+=.68*(1-Math.abs(dot))
      }
      if(cost<best){pick=s;best=cost}
    }
    return chosen=pick
  }
  return {add,query,reset}
}

// Quaternion logarithm and exponential in local joint space. Short-arc
// rotation vectors prevent the q/-q representation from creating a kick.
function logarithm(q:Quaternion,out:Vector3){
  const sign=q.w<0?-1:1;
  const norm=Math.hypot(q.x,q.y,q.z);
  return out.set(q.x,q.y,q.z).multiplyScalar(norm>1e-7?sign*2*Math.atan2(norm,Math.abs(q.w))/norm:2*sign)
}
function exponential(v:Vector3,out:Quaternion){
  const h=v.length()*.5,scale=h<1e-7?.5:Math.sin(h)/(2*h);
  return out.set(v.x*scale,v.y*scale,v.z*scale,Math.cos(h))
}
function drag(a:number,v:number,goal:number,omega:number,dt:number){
  const delta=a-goal,d=v+omega*delta,e=Math.exp(-dt*omega);
  return [goal+(delta+d*dt)*e,(v-d*omega*dt)*e]
}

export function jointDynamics(model:Object3D,rig:Map<string,string>){
  const joints=[...rig].filter(([name])=>/^(Hips|Spine[12]?|Head|Neck|(Left|Right)(UpLeg|Leg|Foot|Arm|ForeArm|Shoulder|Hand))$/.test(name))
    .map(([name,node])=>{
      const bone=model.getObjectByName(node)!;
      return {bone,name,rest:bone.quaternion.clone(),raw:bone.quaternion.clone(),last:new Quaternion(),
        lastInput:new Quaternion(),velocity:new Vector3(),offset:new Vector3(),rate:new Vector3(),
        lag:name.endsWith('ForeArm')?.029:name.endsWith('Hand')?.048:name.endsWith('Arm')?.013:0,
        omega:/Leg|Foot/.test(name)?44:/Head|Neck/.test(name)?27:32}
    });
  const get=(key:string)=>joints.find(s=>s.name===key)!;
  const hips=get('Hips'),spine=get('Spine'),chest=get('Spine2'),head=get('Head'),neck=get('Neck');
  const arms=['Left','Right'].map((prefix,i)=>{
    const fore=get(prefix+'ForeArm'),hand=get(prefix+'Hand');
    return {sign:i===0?1:-1,arm:get(prefix+'Arm'),shoulder:get(prefix+'Shoulder'),fore,hand,
      upperAxis:fore.bone.position.clone().normalize(),lowerAxis:hand.bone.position.clone().normalize()}
  });
  const temp=new Quaternion(),q=new Quaternion(),err=new Vector3(),speed=new Vector3(),v=new Vector3();
  const x=new Vector3(1,0,0),y=new Vector3(0,1,0),z=new Vector3(0,0,1);
  let ready=false,previous='',lastMode='',lastSpeed=0,filteredTurn=0;
  let side=0,sideV=0,drive=0,driveV=0,hood=0,hoodV=0;
  let pressure=0,sweep=0,shock=0,previousHit=0,hitSide=0,breath=0,aim=0,aimV=0;
  let elbowMax=0,elbowMin=PI,wristMax=0;
  const restore=()=>{if(ready)for(const s of joints)s.bone.quaternion.copy(s.raw)};
  const reset=()=>{
    restore();ready=false;previous=lastMode='';filteredTurn=0;
    lastSpeed=side=sideV=drive=driveV=hood=hoodV=pressure=sweep=shock=previousHit=hitSide=breath=aim=aimV=0;
    elbowMax=wristMax=0;elbowMin=PI
  };
  function angle(s:typeof hips,axis:Vector3,value:number){
    s.bone.quaternion.premultiply(q.setFromAxisAngle(axis,value)).normalize()
  }
  // The supplied hand's +Y axis follows the metacarpals, X runs across
  // the palm. Apply the same coupled envelope after any spell or bank mask.
  // Local hand rotations cannot move the hand origin used for casting.
  function finishHands(){
    for(const a of arms){
      const hand=a.hand.bone.quaternion;
      logarithm(temp.copy(a.hand.rest).invert().multiply(hand),err);
      const extent=Math.sqrt(sq(err.x/.87)+sq(err.y/.71)+sq(err.z/.356));
      if(extent>1){
        err.multiplyScalar(1/extent);
        hand.copy(a.hand.rest).multiply(exponential(err,temp)).normalize()
      }
      wristMax=Math.max(wristMax,Math.abs(err.z))
    }
  }
  function update(f:BodyInput,dominant:Key){
    const dt=clamp(f.dt,1e-5,.08),air=f.mode==='flight',dash=f.mode==='dash';
    const free=1-ramp(f.castWeight,0,.85),ground=f.mode==='idle'||f.mode==='land'||f.mode==='ground';
    const acc=clamp((f.speed-lastSpeed)/dt,-22,22);
    filteredTurn+=(clamp(f.turn,-4.6,4.6)-filteredTurn)*ease(dt,11);
    const turn=filteredTurn;
    lastSpeed=f.speed;
    const alpha=ease(dt,8.5);
    // Normalized dynamic pressure in still air. Keep resolved vertical and
    // lateral airflow so a sideways bank differs from a vertical hover.
    const wind=clamp((sq(f.forward)+sq(f.lateral)+.63*sq(f.vertical))/sq(29),0,1.2);
    pressure+=(air||dash?wind-pressure:-pressure)*alpha;
    sweep+=(air?clamp(-f.lateral/14-.2*f.bank,-1,1)-sweep:-sweep)*alpha;
    const impulse=Math.max(0,f.impact-previousHit);
    previousHit=Math.max(f.impact,previousHit*Math.exp(-dt*10));
    if(impulse>shock)hitSide=f.sideImpact;
    shock=Math.max(shock*Math.exp(-dt*8),impulse);
    const lean=ground?clamp(Math.atan2(f.speed*turn,9.81)*-.202,-.162,.162):.074*sweep;
    [side,sideV]=drag(side,sideV,lean-.097*hitSide*shock,16,dt);
    // The captured spine already supplies the bulk of the lean. Bias
    // the transition toward the profile without doubling the authored pose.
    const posture=ground&&f.moving?strideProfile(f.run).lean:profiles[dominant].lean;
    [drive,driveV]=drag(drive,driveV,clamp(acc*.009,-.107,.124)+.123*shock+.21*posture,17,dt);
    [hood,hoodV]=drag(hood,hoodV,clamp(-.037*sideV+.017*driveV-.021*sweep,-.042,.042),14,dt);
    [aim,aimV]=drag(aim,aimV,f.castWeight,16,dt);
    breath=(breath+dt*(1.44+.53*f.run+.41*shock+.26*aim))%TAU;
    const inhale=(Math.sin(breath)+.21*Math.sin(2*breath-.38))*(.011+.007*aim);
    const phase=(f.cycle%1)*TAU;
    const oppose=ground&&f.moving?Math.cos(phase-.117)*(.039+.038*f.run):0;
    for(const s of joints)s.raw.copy(s.bone.quaternion);
    // Pelvis leads. Counter-rotate across the spine before solving the
    // feet so the ground anchors still own stance.
    angle(hips,y,-oppose*free);
    angle(spine,y,oppose*1.07*free);
    angle(chest,y,oppose*.42*free);
    angle(spine,x,(drive+.087*f.land+.054*pressure)*free);
    angle(spine,z,side*free);
    angle(chest,x,(-inhale+.04*shock-.027*aim)*free);
    angle(neck,z,(-.47*side+.72*hood)*free);
    angle(head,z,(-.31*side-.51*hood)*free);
    angle(head,x,(-.68*drive+.59*inhale-.17*f.land-.06*pressure)*free);
    angle(head,y,(.025*turn-.34*oppose)*free);
    for(const a of arms){
      angle(a.shoulder,y,a.sign*(.037*aim+.024*shock-.04*pressure)*free);
      angle(a.arm,x,(.062*pressure+.051*a.sign*sweep)*free);
      angle(a.fore,z,(.072*shock-.033*pressure)*free)
    }
    const modeChanged=lastMode!==f.mode;
    const cut=ready&&(dominant!==previous||modeChanged);
    lastMode=f.mode;previous=dominant;
    for(const s of joints){
      const b=s.bone.quaternion;
      if(!ready){
        s.lastInput.copy(b);s.last.copy(b);s.velocity.setScalar(0);
        s.offset.setScalar(0);s.rate.setScalar(0);
        continue
      }
      const gaze=s.name==='Head'||s.name==='Neck';
      const core=s.name==='Hips'||s.name.startsWith('Spine');
      if(cut&&((!gaze&&!core)||modeChanged)){
        // Match both the outgoing pose and angular velocity. The residual
        // decays over the moving target, including interrupted transitions.
        logarithm(temp.copy(s.last).multiply(q.copy(b).invert()),s.offset);
        logarithm(temp.copy(b).multiply(q.copy(s.lastInput).invert()),speed).multiplyScalar(1/dt);
        s.rate.copy(s.velocity).sub(speed).clampLength(0,gaze?1.4:core?3:8)
      }
      s.lastInput.copy(b);
      const w=s.omega,e=Math.exp(-w*dt);
      v.copy(s.rate).addScaledVector(s.offset,w);
      s.offset.addScaledVector(v,dt).multiplyScalar(e);
      s.rate.addScaledVector(v,-dt*w).multiplyScalar(e);
      b.premultiply(exponential(s.offset,temp)).normalize();
      // Stagger along the chain. Local wrist follow-through trails the
      // elbow, and the elbow trails the shoulder. Never delay cast sockets.
      if(s.lag&&free>.001)b.slerp(s.last,Math.exp(-dt/s.lag)*free);
      if(gaze)b.slerp(s.last,Math.exp(-dt*22));
      logarithm(temp.copy(b).multiply(q.copy(s.last).invert()),err);
      const cap=(gaze?3.1:core?5.6:/Leg|Foot/.test(s.name)?17:12)*dt;
      if(err.lengthSq()>cap*cap)b.copy(exponential(err.setLength(cap),temp)).multiply(s.last);
    }
    // Enforce limits on the prepared base, before the authored cast mask
    // and its endpoint-preserving elbow swivel. Avoid Euler branch cuts.
    for(const a of arms){
      const fore=a.fore.bone.quaternion;
      v.copy(a.lowerAxis).applyQuaternion(fore);
      const flex=a.upperAxis.angleTo(v),target=clamp(flex,.056,2.41);
      if(Math.abs(flex-target)>.00001){
        err.crossVectors(a.upperAxis,v);
        if(err.lengthSq()<1e-10)err.copy(x);
        fore.premultiply(q.setFromAxisAngle(err.normalize(),target-flex)).normalize()
      }
      elbowMax=Math.max(elbowMax,target);elbowMin=Math.min(elbowMin,target);
    }
    finishHands();
    for(const s of joints){
      if(ready){
        logarithm(temp.copy(s.bone.quaternion).multiply(q.copy(s.last).invert()),speed);
        s.velocity.lerp(speed.multiplyScalar(1/dt),ease(dt,35))
      }
      s.last.copy(s.bone.quaternion)
    }
    ready=true
  }
  return {restore,reset,update,finishHands,flow:()=>({pressure,sweep,shock,hood}),
    stats:()=>({elbowMax,elbowMin,wristMax,dominant:previous})}
}

