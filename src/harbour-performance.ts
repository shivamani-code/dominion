import {AnimationClip,MathUtils,QuaternionKeyframeTrack} from 'three';
import type {AnimationAction,AnimationMixer,Object3D} from 'three';
import type {WorldCastState} from './player.ts';
import {poseIndex,jointDynamics,profiles,type BodyInput} from './harbour-kinetics.ts';
import library from './harbour-motion.json';

type ClipName=keyof typeof library.clips;
type PoseFrame=BodyInput & {
  boost:number;brake:number;launch:number;land:number;cast:WorldCastState;
  castAge:number;
};
type Slot={action:AnimationAction;length:number;loop:boolean;weight:number;target:number;phase:number};
const ramp=MathUtils.smoothstep,clamp=MathUtils.clamp;
const pi=Math.PI;

// Read the Blender action library once. All clips bind the same 20 local
// rotation channels, so AnimationMixer can crossfade without a bind-pose
// contribution. IK, cloak springs and cast masks run after this base mixer.
export function harbourPerformance(model:Object3D,mixer:AnimationMixer){
  const rig=new Map<string,string>();
  model.traverse(node=>{
    const key=node.name.match(/mixamorig:?([a-zA-Z0-9]+)(?:_|$)/);
    if(key)rig.set(key[1],node.name);
  });
  const joints=library.joints;
  if(!joints.every(k=>rig.has(k)))return null;
  const matcher=poseIndex(model,rig),dynamics=jointDynamics(model,rig);
  const names=Object.keys(library.clips) as ClipName[];
  let frame:PoseFrame|undefined,matchKey:ClipName|undefined,dominant:ClipName='Idle';
  const slots={} as Record<ClipName,Slot>,ordered:Slot[]=[];
  for(const key of names){
    const {duration,samples,loop,quaternions}=library.clips[key];
    const raw=atob(quaternions);
    const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
    const data=new DataView(bytes.buffer);
    const times=Float32Array.from({length:samples},(_,i)=>duration*i/(samples-1));
    const tracks=joints.map((joint,j)=>{
      const values=new Float32Array(samples*4);
      for(let i=0;i<samples;i++){
        const p=(i*joints.length+j)*8;
        let length=0;
        for(let k=0;k<4;k++){
          const v=data.getInt16(p+2*k,true);values[i*4+k]=v;length+=v*v;
        }
        const s=1/Math.sqrt(length);
        for(let k=0;k<4;k++)values[i*4+k]*=s;
      }
      return new QuaternionKeyframeTrack(rig.get(joint)!+'.quaternion',times,values);
    });
    matcher.add(key,tracks);
    const action=mixer.clipAction(new AnimationClip('Harbour / '+key,duration,tracks));
    slots[key]={action,length:duration,loop,weight:0,target:0,phase:0};
    ordered.push(slots[key]);
  }

  // Keep a common stride phase even while the clips have different native
  // frame counts. The accumulated distance, not a timer, advances these two.
  let lastSpeed=0,accel=0,yaw=0,wasWalking=false,wasFlying=false,wasGrounded=true;
  let airSpeed=0,airVertical=0;
  let start=9,stop=9,launch=9,land=9,braking=0,force=0,guard=9;
  let lastCast:WorldCastState='idle';
  function reset(){
    matcher.reset();dynamics.reset();frame=undefined;matchKey=undefined;dominant='Idle';
    lastSpeed=accel=yaw=braking=force=airSpeed=airVertical=0;
    wasWalking=wasFlying=false;wasGrounded=true;lastCast='idle';
    start=stop=launch=land=guard=9;
    for(const s of ordered){
      s.weight=s.target=s===slots.Idle?1:0;s.phase=0;
      s.action.reset().stopFading().setEffectiveWeight(s.weight);
      s.action.paused=true;
      if(s.weight)s.action.play();
    }
  }
  function portion(key:ClipName,weight:number,age?:number){
    if(weight<=.00001)return;
    const s=slots[key];
    s.target+=weight;
    if(age!==undefined)s.phase=clamp(age/s.length,0,.99999)
  }
  function sampleHeight(values:number[],t:number){
    const at=(values.length-1)*t,i=Math.floor(at);
    return MathUtils.lerp(values[i],values[i+1],at-i)
  }
  function update(f:PoseFrame){
    dynamics.restore();
    // Keep single-frame contact corrections out of the clip selector and
    // acceleration estimate. Never filter the physical player velocity.
    if(f.mode==='flight'){
      const blend=wasFlying?1-Math.exp(-12*clamp(f.dt,0,.081)):1;
      airSpeed+=(f.speed-airSpeed)*blend;
      airVertical+=(f.vertical-airVertical)*blend;
      f={...f,speed:airSpeed,vertical:airVertical};
    }
    frame=f;
    const match=matcher.query(f);
    matchKey=match?.key;
    const dt=clamp(f.dt,0,.081),grounded=f.mode==='ground'||f.mode==='idle'||f.mode==='land';
    const fly=f.mode==='flight',walk=grounded&&f.moving;
    const follow=(a:number,b:number,k:number)=>a+(b-a)*(1-Math.exp(-k*dt));
    const cycle=f.cycle%1;
    start+=dt;stop+=dt;launch+=dt;land+=dt;guard+=dt;
    if(walk&&!wasWalking&&wasGrounded){start=0;stop=9}
    if(!walk&&wasWalking&&grounded){stop=0;start=9}
    if(fly&&!wasFlying){launch=wasGrounded?0:.35;land=9}
    // A horizontal dash over supported ground is not a landing.
    const touchdown=grounded&&!wasGrounded;
    if(touchdown){
      land=0;force=clamp(Math.max(.33,f.land,force),.3,1);start=stop=9
    }
    if(!grounded)force=Math.max(force*Math.exp(-4*dt),clamp(-f.vertical/10,0,1));
    else if(!touchdown&&land>.55)force=0;
    if(f.cast!=='idle'||lastCast!=='idle')guard=0;
    const a=clamp((f.speed-lastSpeed)/Math.max(.009,dt),-48,48);
    accel=follow(accel,a,13);yaw=follow(yaw,clamp(f.turn/3.7,-1,1),14);
    braking=fly?Math.max(braking*Math.exp(-5.4*dt),f.brake,
      ramp(-accel,5,29)*ramp(lastSpeed,1.7,9)):0;
    for(const key of names){
      const s=slots[key];s.target=0;
      if(s.loop)s.phase=(s.phase+dt*profiles[key].rate/s.length)%1;
      else s.phase=Math.min(.99999,s.phase+dt/s.length);
    }
    slots.Walk.phase=slots.Run.phase=cycle;
    if(grounded){
      const impact=(1-ramp(land,.105,.56))*(.38+.62*force);
      const push=(1-ramp(start,.098,.386))*(walk?.394:0);
      const catchStep=(1-ramp(stop,.103,.51))*(walk?0:.817);
      const turn=ramp(Math.abs(yaw),.097,.97)*(walk?.264:.72);
      // Guard lingers only after a spell. A release can be forced between
      // game ticks and still uses the immutable base sample from this tick.
      const ready=(1-ramp(guard,.53,1.51))*(walk?.181:.671);
      const returnArm=f.cast==='recover'?(1-f.castWeight)*.616:0;
      let rest=1;
      portion('Touchdown',impact,land);rest*=1-impact;
      portion('Start',rest*push,start);rest*=1-push;
      portion('Stop',rest*catchStep,stop);rest*=1-catchStep;
      portion('CastReturn',rest*returnArm,f.castAge);rest*=1-returnArm;
      portion('Guard',rest*ready);rest*=1-ready;
      portion(yaw>0?'LeftTurn':'RightTurn',rest*turn);rest*=1-turn;
      if(walk){
        portion('Walk',rest*(1-f.run));portion('Run',rest*f.run);
      }else portion('Idle',rest);
    }else if(fly){
      const free=1-f.castWeight;
      const lift=Math.max((1-ramp(launch,.33,.651)),.57*f.launch)*free;
      const brake=clamp(braking*1.25,0,1)*free;
      const forward=ramp(f.speed,1.13,12.1)*ramp(f.pitch,.036,.43);
      const bank=ramp(Math.abs(f.bank),.043,.398)*.84*free;
      const vertical=ramp(Math.abs(f.vertical),1,7.5)*free;
      const thrust=ramp(accel,3,26)*ramp(f.speed,.72,7.8)*free;
      const boost=Math.max(f.boost,ramp(f.speed,16,28))*free;
      let rest=1;
      portion('Launch',lift,launch);rest*=1-lift;
      portion('Brake',rest*brake);rest*=1-brake;
      portion(f.bank<0?'LeftBank':'RightBank',rest*bank);rest*=1-bank;
      const incline=vertical*(1-.28*forward);
      if(f.vertical>0)portion('Climb',rest*incline);
      else{
        portion('Drop',rest*incline*(1-forward));
        portion('Dive',rest*incline*forward)
      }
      rest*=1-incline;
      portion('Accelerate',rest*thrust);rest*=1-thrust;
      const line=forward*free;
      portion('Boost',rest*line*boost);portion('Cruise',rest*line*(1-boost));
      portion('Hover',rest*(1-line));
    }else if(f.mode==='dash'){
      portion('Accelerate',.44);portion('Boost',.56)
    }else if(f.mode==='takeoff'){
      portion('Launch',1,.277+clamp(1-f.vertical/10,0,1)*.21)
    }else{
      const drop=ramp(-f.vertical,.54,6.61);
      portion('Hover',1-drop);portion('Drop',drop)
    }

    // Query the sampled pose index independently of transition clips.
    // Distance owns both loaded gait clocks. Free loops can converge on the
    // nearest captured sample, with bounded phase velocity and no time jump.
    if(match){
      const share=(1-f.castWeight)*(fly?.20*ramp(launch,.38,.84)*(1-clamp(braking,0,1)):
        .21*ramp(start,.12,.35)*ramp(land,.26,.56)*ramp(guard,.08,.45));
      const chosen=slots[match.key];
      if(share>0){
        for(const s of ordered)s.target*=1-share;
        chosen.target+=share;
        if(match.key!=='Walk'&&match.key!=='Run'){
          const d=((match.phase-chosen.phase+1.5)%1)-.5;
          const bound=dt*.36/chosen.length;
          chosen.phase=(chosen.phase+clamp(d*share*dt*6,-bound,bound)+1)%1;
        }
      }
    }

    // Blend interrupted transitions from their current mixture. All active
    // weights converge with the same response, without restarting a stride.
    const response=touchdown?19+8*force:f.mode==='dash'?25:
      grounded?(walk?19:16):fly&&launch<.26?23:14;
    let total=0;
    for(const s of ordered){
      s.weight=follow(s.weight,s.target,response);
      if(s.weight<.0012&&s.target<.0012)s.weight=0;
      total+=s.weight
    }
    for(const s of ordered){
      if(!s.weight){
        if(s.action.enabled){s.action.setEffectiveWeight(0);s.action.enabled=false}
        continue;
      }
      s.weight/=total;
      const action=s.action;
      if(!action.isScheduled())action.play();
      action.enabled=true;action.paused=true;
      action.time=s.phase*s.length;
      action.setEffectiveWeight(s.weight);
    }
    for(const key of names)if(slots[key].weight>slots[dominant].weight+.03)dominant=key;
    lastSpeed=f.speed;wasWalking=walk;
    wasGrounded=grounded||(f.mode==='dash'&&wasGrounded&&Math.abs(f.vertical)<2.1);wasFlying=fly;lastCast=f.cast;
    return {
      bob:-MathUtils.lerp(sampleHeight(library.clips.Walk.height,cycle),sampleHeight(library.clips.Run.height,cycle),f.run),
      shift:Math.sin(2*pi*slots.Idle.phase-.42)*slots.Idle.weight*.024,
      load:.034*slots.Start.weight+.042*slots.Stop.weight+.069*slots.Touchdown.weight,
      hem:.047*slots.Accelerate.weight+.068*slots.Brake.weight+.033*slots.Touchdown.weight,
      bank:slots.RightBank.weight-slots.LeftBank.weight,
    };
  }
  function afterMix(){
    if(frame)dynamics.update(frame,dominant);
    return dynamics.flow()
  }
  // Hand the exact sampled pose to the live mixer without a second launch.
  function showHover(seconds?:number){
    const hover=slots.Hover.action,idle=slots.Idle.action;
    if(seconds===undefined){
      slots.Hover.phase=hover.time/slots.Hover.length;
      slots.Hover.weight=slots.Hover.target=1;
      slots.Idle.weight=slots.Idle.target=0;
      dominant='Hover';wasGrounded=false;wasFlying=true;launch=land=9;
      return
    }
    idle.setEffectiveWeight(0);
    hover.enabled=true;hover.paused=true;hover.play().setEffectiveWeight(1);
    hover.time=seconds%slots.Hover.length;
    mixer.update(0)
  }
  return {reset,update,afterMix,showHover,finishHands:dynamics.finishHands,stats:()=>({...dynamics.stats(),match:matchKey})}
}

