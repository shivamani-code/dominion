import {MathUtils,Object3D,Quaternion,Vector3} from 'three';

/** Four-strand cloak with optional coupled angular springs.
 * Never changes source positions, skin weights,
 * scales, inverse binds, shoulder attachment or terminal/end bones. */
export interface CloakMotionFrame {flightBrake?:number;flightTrail?:number;airLoad?:number;crossFlow?:number;impact?:number;strideSway?:number;hemPulse?:number;velocity:Vector3;flying:boolean;grounded:boolean;casting:boolean;bank:number;turnRate:number;dt:number;topSpeed?:number}
type Strand={chain:Object3D[];links:Object3D[];base:Quaternion[];bend:number;rate:number};
const CLOAK=/^Cloak(?:[._]|\d{3}_|$)/i, clamp=MathUtils.clamp;
const bendWeights=[.19,.32,.31,.18] as const;
const fade=(rate:number,dt:number)=>1-Math.exp(-rate*dt);
const smooth=(x:number,a:number,b:number)=>MathUtils.smoothstep(x,a,b);
export function createDoomCloakMotion(art:Object3D,rig:Object3D,cloth=false){
  const roots:Object3D[]=[];
  rig.traverse(o=>{if(CLOAK.test(o.name)&&!CLOAK.test(o.parent?.name??''))roots.push(o)});
  if(roots.length!==4)return null;
  art.updateWorldMatrix(true,true);
  const pivotA=new Vector3(),pivotB=new Vector3(),artQ=new Quaternion(),invArt=new Quaternion(),parentQ=new Quaternion();
  art.getWorldQuaternion(artQ);invArt.copy(artQ).invert();
  // Ordering across the actual shoulder width keeps neighboring cloth rows
  // phase-coherent. Never infer a similar chain on an arbitrary source rig.
  roots.sort((a,b)=>a.getWorldPosition(pivotA).applyQuaternion(invArt).x-b.getWorldPosition(pivotB).applyQuaternion(invArt).x);
  const strands:Strand[]=[];
  for(const anchor of roots){
    const chain=[anchor];
    while(chain.at(-1)!.children.length===1&&CLOAK.test(chain.at(-1)!.children[0].name))chain.push(chain.at(-1)!.children[0]);
    if(chain.length!==9||chain.at(-1)!.children.length!==0)return null;
    for(let i=0;i<chain.length-1;i++){
      const a=chain[i].getWorldPosition(pivotA),b=chain[i+1].getWorldPosition(pivotB);
      if(a.distanceTo(b)<.10||a.distanceTo(b)>.32)return null;
    }
    // Crucial: each attachment has mixed torso weights. Preserve depth 0,
    // and upper links at depths 1/2 plus endpoints at 7/8 exactly as authored.
    const links=chain.slice(3,7);strands.push({chain,links,base:links.map(b=>b.quaternion.clone()),bend:0,rate:0});
  }
  const restore=()=>{for(const s of strands)for(let i=0;i<s.links.length;i++)s.links[i].quaternion.copy(s.base[i]);};
  const capture=()=>{for(const s of strands)for(let i=0;i<s.links.length;i++)s.base[i].copy(s.links[i].quaternion);};
  const flow=new Vector3(),lastVelocity=new Vector3(),acceleration=new Vector3(),delta=new Vector3(),drag=new Vector3(),tangent=new Vector3();
  const axisX=new Vector3(),axisZ=new Vector3(),localAxis=new Vector3(),pitchQ=new Quaternion(),rollQ=new Quaternion();
  const demands=new Float64Array(4);
  let phase=0,side=0,wave=0,drive=0,peak=0,hemBack=0,speed=0;
  // Two angular degrees of freedom per link. Each row shares tension
  // with its neighbours and follows the row above with a short delay.
  const angles=new Float32Array(32),rates=new Float32Array(32),targets=new Float32Array(32);
  let windTime=0;
  const solve=(dt:number)=>{
    const steps=Math.ceil(dt*100),h=dt/steps;
    for(let step=0;step<steps;step++){
      for(let j=0;j<32;j++){
        const row=j%4,x=angles[j],column=(j>>2)%4;
        const across=(column>0?angles[j-4]-x:0)+(column<3?angles[j+4]-x:0);
        const pull=row?angles[j-1]-x:0;
        const frequency=21-row*3;
        rates[j]+=h*((targets[j]-x)*frequency*frequency+105*across+48*pull-(1.35-.16*row)*frequency*rates[j]);
      }
      for(let j=0;j<32;j++){
        const next=angles[j]+h*rates[j];
        angles[j]=j<16?clamp(next,-.09,.25):clamp(next,-.085,.085);
        if(Math.abs(angles[j]-next)>1e-6)rates[j]=0;
      }
    }
  };
  const reset=()=>{restore();angles.fill(0);rates.fill(0);windTime=0;flow.setScalar(0);lastVelocity.setScalar(0);acceleration.setScalar(0);phase=side=wave=drive=peak=hemBack=speed=0;for(const s of strands){s.bend=s.rate=0}};
  const apply=(f:CloakMotionFrame)=>{
    const dt=clamp(Number.isFinite(f.dt)?f.dt:0,0,.05);if(!dt)return;
    // Real swept velocity in world coordinates, not W/A/S/D and not the
    // avatar's logical aim. Convert the resulting wind direction into the
    // current pitched/banked art frame (which also includes actor yaw).
    delta.copy(f.velocity).sub(lastVelocity).multiplyScalar(1/dt).clampLength(0,35);
    lastVelocity.copy(f.velocity);acceleration.lerp(delta,fade(6,dt));
    flow.lerp(f.velocity,fade(6.2,dt));speed=Math.min(f.topSpeed?Math.max(24,f.topSpeed*1.35):24,flow.length());
    const horizontal=Math.hypot(flow.x,flow.z),travel=smooth(horizontal,.35,f.topSpeed??13.6);
    const boosted=f.topSpeed?smooth(horizontal,f.topSpeed*.53,f.topSpeed):0;
    const streamlining=smooth(Math.abs(art.rotation.x),.13,.80);
    // Vertical flight used to take the identical still-hover branch whether
    // rising or dropping 9 m/s: the hem stuck to Doom while the city moved.
    // Let a downdraft gently lift the lower sheet backwards in descent;
    // ascent pulls it down. Leave the hood/yoke, legs and boots authored.
    const descent=smooth(-flow.y,.65,6)*(1-travel),rise=smooth(flow.y,.65,6)*(1-travel);
    const effort=f.flying?(.045+.955*travel*streamlining+.24*descent+.075*rise)*(f.casting?.45:1):f.grounded?.14*smooth(speed,.20,3.25):.045;
    drive=MathUtils.lerp(drive,effort,fade(f.flying&&streamlining>.3?7:13,dt));
    const gust=smooth(acceleration.length(),3,22);
    const targetWave=f.flying?(.003+.025*travel*streamlining+.003*gust*streamlining+.012*descent+.004*rise+.006*boosted*streamlining)*(f.casting?.55:1):effort*(.014+.010*gust);
    wave=MathUtils.lerp(wave,targetWave,fade(6,dt));
    phase=(phase+dt*(.75+1.55*travel+.35*boosted)*Math.PI*2)%(Math.PI*2);
    art.updateWorldMatrix(true,true);art.getWorldQuaternion(artQ);invArt.copy(artQ).invert();
    // Weighted gravity + opposite relative airflow. Limit the target to
    // the rear/down cone: falling or flying backwards must not flip the
    // cape into the hood or out through the hands.
    drag.copy(flow).multiplyScalar(-.36);drag.y-=.48;drag.applyQuaternion(invArt);
    drag.x=clamp(drag.x,-.55,.55);drag.y=Math.min(-.25,drag.y);drag.z=Math.min(-.22,drag.z);
    let wantedPitch=clamp(Math.atan2(-drag.z,-drag.y)+.16*descent-.10*rise,.13,f.flying?.56:.43);
    if(f.casting)wantedPitch=Math.min(wantedPitch,.45);
    let desiredSide=clamp(drag.x*.11-f.bank*.055-f.turnRate*.009,-.065,.065)*(f.casting?.35:1);
    side=MathUtils.lerp(side,desiredSide*drive,fade(5.8,dt));
    let total=0;
    for(let k=0;k<strands.length;k++){
      const s=strands[k];
      tangent.subVectors(s.chain[6].getWorldPosition(pivotB),s.chain[1].getWorldPosition(pivotA)).applyQuaternion(invArt);
      const sourcePitch=Math.atan2(-tangent.z,-tangent.y);
      // Coordinated correction keeps neighboring strands forming one sheet,
      // rather than independent animated ribbons. Source Fly already curls
      // the outer hems forward; correct this modestly toward the trailing cone.
      demands[k]=clamp((wantedPitch-sourcePitch)*1.35,-.08,.73)*drive;total+=demands[k];
    }
    const mean=total/strands.length;peak=hemBack=0;
    if(cloth){
      windTime+=dt;
      const t=windTime,run=smooth(horizontal,.1,6),wind=.6*Math.sin(t*1.9)+.4*Math.sin(t*3.31+.7);
      const lift=f.flying?.16+.24*run+.17*descent-.09*rise:.075+.32*run;
      delta.copy(acceleration).applyQuaternion(invArt);
      const air=clamp(f.airLoad??0,0,1.2),shock=clamp(f.impact??0,0,1);
      const sweep=clamp(.058*(f.crossFlow??0)-.075*f.turnRate-.24*f.bank-.012*delta.x+.24*drag.x,-.28,.28);
      const pressure=clamp(lift+.087*air-.081*shock+.045*wind+.006*delta.z+.08*gust+.32*mean,-.03,.76);
      for(let k=0;k<4;k++)for(let i=0;i<4;i++){
        const j=k*4+i,edge=k-1.5;
        const ripple=Math.sin(phase-i*1.14+edge*.56)+.35*Math.sin(2*phase-i*.85-edge*.6);
        const flutter=(.013+.009*air+.012*shock+.025*run+.024*Number(f.flying)+.014*gust)*(.33+.24*i);
        // Keep the collar attached while the hem trails a rising chest.
        const lag=f.flying&&!f.casting?(.18*(f.flightBrake??0)-.11*(f.flightTrail??0))*i/3:0;
        targets[j]=(pressure+lag+.65*(f.hemPulse??0))*bendWeights[i]+flutter*ripple;
        targets[j+16]=(sweep+.07*Math.sin(1.48*t-i*.55))*bendWeights[i]
          +.016*edge*(.45+run)+.024*Math.sin(phase-i*.97+edge*.4)*(.35+run)
          +clamp(f.strideSway??0,-.03,.03)*i/3;
      }
      solve(dt);
    }
    axisX.set(1,0,0).applyQuaternion(artQ);axisZ.set(0,0,1).applyQuaternion(artQ);
    for(let k=0;k<strands.length;k++){
      const s=strands[k],turnCare=1-.22*smooth(Math.abs(f.bank)+Math.abs(f.turnRate)*.07,.08,.35);
      const ease=f.casting?.34:1;
      const pulse=clamp(f.hemPulse??0,0,.09)*ease;
      const goal=(mean+clamp(demands[k]-mean,-.09,.09)+pulse)*turnCare;
      // Damped spring: a boost or stop changes hem direction with short
      // inertia instead of instantly cutting to a rigid pose.
      const omega=f.flying&&travel>.18&&streamlining>.3?9:14;s.rate+=((goal-s.bend)*omega*omega-2*.84*omega*s.rate)*dt;
      s.bend=clamp(s.bend+s.rate*dt,-.10,.75);
      if(Math.abs(s.bend)+Math.abs(s.rate)+Math.abs(goal)<.00035)s.bend=s.rate=0;
      for(let i=0;i<s.links.length;i++){
        const bone=s.links[i];if(!bone.parent)continue;
        const ripple=Math.sin(phase-i*.88+(k-1.5)*.34)*wave*(.20+.16*i);
        const pitch=cloth?angles[k*4+i]:clamp(s.bend*bendWeights[i]+ripple,-.095,.19);
        const splay=(k===0?-1:k===3?1:0)*drive*(i<2?.003:.001);
        const follow=clamp(f.strideSway??0,-.031,.031)*ease*Math.min(1,i*.32);
        const roll=cloth?angles[16+k*4+i]:clamp((i===0?0:side*bendWeights[i])+follow+splay+Math.sin(phase+1.1-i*.65+(k-1.5)*.3)*wave*.13*(i/3),-.04,.04);
        peak=Math.max(peak,Math.hypot(pitch,roll));
        bone.parent.getWorldQuaternion(parentQ);parentQ.invert();
        localAxis.copy(axisX).applyQuaternion(parentQ).normalize();pitchQ.setFromAxisAngle(localAxis,pitch);
        localAxis.copy(axisZ).applyQuaternion(parentQ).normalize();rollQ.setFromAxisAngle(localAxis,roll);
        bone.quaternion.copy(s.base[i]).premultiply(pitchQ).premultiply(rollQ).normalize();
        bone.updateWorldMatrix(false,true);
      }
      tangent.subVectors(s.chain[6].getWorldPosition(pivotB),s.chain[1].getWorldPosition(pivotA)).applyQuaternion(invArt);
      hemBack-=tangent.z/strands.length;
    }
  };
  return {restore,capture,reset,apply,strands,stats:()=>({chains:strands.length,controlledLinks:16,windSpeed:speed,drive,wave,maxBoneBend:peak,hemBack,averageBend:strands.reduce((sum,s)=>sum+s.bend,0)/strands.length})};
}
