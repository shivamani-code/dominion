import {MathUtils,PerspectiveCamera,Quaternion,Vector3} from 'three';
import type {DestructionImpact} from './impact-fx';
import {createTerrainContactFeel,type TerrainCommit} from './terrain-contact-feel.ts';
import {createSourceCollapseFeel} from './camera-source-collapse.ts';

export type MotionMode='full'|'reduced'|'off';
type PulseKind='release'|'contact'|'enemyHit'|'playerHit'|'surfaceHit'|'landing';
type MotionSample={position:Vector3;forward:Vector3;grounded:boolean;flying:boolean;dt:number;dashActive?:boolean;dashProgress?:number};
const Z=new Vector3(0,0,1), UP=new Vector3(0,1,0), toRad=Math.PI/180;
const clamp=MathUtils.clamp, mix=MathUtils.lerp;
const finite=(n:number)=>Number.isFinite(n)?n:0;
const amount=(dt:number,rate:number)=>1-Math.exp(-dt*rate);
const fade=(t:number)=>t*t*(3-2*t);

/**
 * Presentation only: the collision-checked player camera is never moved,
 * reoriented, time-scaled, or used to manufacture an impact. A second camera
 * copies its position and centre ray, then applies modest field-of-view and
 * optical-axis roll. The reticle and actual cast ray stay aligned.
 */
import {opticalDamper} from './harbour/follow.ts';
export function createCameraFeel(initial:MotionMode='full',world=false,harbour=false){
  const optics=opticalDamper();
  let mode=initial,initialized=false,lastGround=false,lastDy=0,phase=0;
  const previous=new Vector3(),displacement=new Vector3(),right=new Vector3(),offset=new Vector3(),baseDir=new Vector3(),viewDir=new Vector3();
  const renderCamera=new PerspectiveCamera(),rollQ=new Quaternion();
  const terrainContact=createTerrainContactFeel();
  let terrainRollContribution=0,terrainFovContribution=0;
  const sourceCollapse=createSourceCollapseFeel();let sourceRollContribution=0,sourceFovContribution=0;
  let speed=0,strafe=0,grounded=false,flying=false,motionFov=0,motionRoll=0,dashAccent=0;
  // World sandbox: separate the walk/run signal from a dash or flight so a
  // short impulse cannot make ordinary footsteps pump the optical zoom.
  let groundSpeed=0,actualDash=false,airSeconds=0,airPeak=0,lastLandingDrop=0,closeView=false,contextFov=0;
  let kickFov=0,kickRoll=0,hold=0,cooldown=0,pending=0,pendingSign=1,pendingKind:PulseKind='contact',sign=1;
  let pulses=0,landings=0,releases=0,contacts=0,enemyHits=0,playerHits=0,surfaceHits=0,lastKind:PulseKind|null=null;
  let lastFov=world?66:62,lastRoll=0,aimRayDot=1,aimOriginDelta=0;
  let armorPressure=0,armorAge=1,armorBearing=0,armorFov=0,armorRoll=0,armorEvents=0,armorPeakFov=0,armorPeakRoll=0;
  const clearArmor=()=>{armorPressure=armorFov=armorRoll=0;armorAge=1;armorBearing=0;};
  let clashLevel=0,clashAge=1,clashDirection=0,clashFov=0,clashRoll=0,clashCrash=false,clashHits=0,clashCrashes=0,clashPeakFov=0;
  const clearClash=()=>{clashLevel=clashFov=clashRoll=clashDirection=0;clashAge=1;clashCrash=false};

  const reset=()=>{
    optics.clear();
    clearArmor();clearClash();clashHits=clashCrashes=clashPeakFov=0;armorEvents=armorPeakFov=armorPeakRoll=0;initialized=false;lastGround=false;lastDy=0;phase=0;speed=0;strafe=0;grounded=false;flying=false;
    motionFov=motionRoll=kickFov=kickRoll=hold=cooldown=pending=dashAccent=0;
    groundSpeed=airSeconds=airPeak=lastLandingDrop=0;actualDash=closeView=false;contextFov=0;
    pulses=landings=releases=contacts=enemyHits=playerHits=surfaceHits=0;lastKind=null;lastRoll=0;lastFov=world?66:62;aimRayDot=1;aimOriginDelta=0;sign=1;terrainContact.reset();terrainRollContribution=terrainFovContribution=0;sourceCollapse.reset();sourceRollContribution=sourceFovContribution=0;
  };
  const setMode=(next:MotionMode)=>{
    mode=next;if(next==='off'){clearArmor();clearClash();kickFov=kickRoll=hold=pending=dashAccent=0;motionFov=motionRoll=contextFov=0;terrainContact.clear();terrainRollContribution=terrainFovContribution=0;sourceCollapse.clear();sourceRollContribution=sourceFovContribution=0;}
  };
  // A solver can release many fragments in one step. Take its strongest local
  // event, not the sum. Never repeat feedback for every piece in one explosion.
  const pulse=(strength:number,kind:PulseKind,direction=0)=>{
    strength=clamp(finite(strength),0,1);
    if(mode==='off'||strength<.075||strength<=pending)return;
    pending=strength;pendingKind=kind;pendingSign=Math.abs(direction)>.08?Math.sign(direction):sign;
  };
  const bearing=(world:Vector3,player:Vector3,forward:Vector3)=>{
    offset.copy(world).sub(player);offset.y=0;
    right.crossVectors(forward,UP);if(right.lengthSq()<1e-6)right.set(1,0,0);else right.normalize();
    return offset.lengthSq()>1e-6?right.dot(offset.normalize()):0;
  };
  const distanceResponse=(event:Vector3,player:Vector3,range:number)=>{
    offset.copy(player);offset.y+=1.15;
    return Math.pow(clamp(1-event.distanceTo(offset)/range,0,1),1.65);
  };
  const sourceImpact=(event:DestructionImpact,player:Vector3,forward:Vector3)=>{
    // In the real world sandbox use actual weighted source-body impulses,
    // not a generic cast kick. Legacy standalone feel stays unchanged.
    if(world){if(mode!=='off'&&sourceCollapse.add(event,player,forward)){if(event.kind==='release')releases++;else contacts++;}return;}
    const v=event.position;
    if(!v||![v.x,v.y,v.z,event.energy,event.size].every(Number.isFinite))return;
    // Visible heavy debris can feel strong without any screen flash or
    // quake from distant impacts. Contacts are smaller than first releases.
    const isRelease=event.kind==='release';
    if(!isRelease&&event.kind!=='contact')return;
    const factor=distanceResponse(v,player,isRelease?19:9);
    const massHint=clamp(Math.sqrt(Math.max(.05,event.size))*.9,.25,1.15);
    const strength=clamp(event.energy,0,1)*factor*massHint*(isRelease?1:.33);
    if(strength<.075)return;
    if(isRelease)releases++;else contacts++;
    pulse(strength,event.kind,bearing(v,player,forward));
  };
  const combatImpact=(kind:'enemyHit'|'playerHit'|'surfaceHit',impactPoint:Vector3,player:Vector3,forward:Vector3,damage=0,incoming?:Vector3)=>{
    if(!impactPoint||![impactPoint.x,impactPoint.y,impactPoint.z,damage].every(Number.isFinite))return;
    if(kind==='playerHit'&&world&&damage>0&&mode!=='off'){
      // Incoming trajectory is toward the armor. Reverse to recover bearing;
      // a hit position at the player center alone has no directional evidence.
      let b=0;if(incoming&&Number.isFinite(incoming.x+incoming.y+incoming.z)&&incoming.lengthSq()>.001){right.crossVectors(forward,UP).normalize();offset.copy(incoming).negate();offset.y=0;if(offset.lengthSq()>1e-5)b=right.dot(offset.normalize());}
      const weight=clamp(.35+.68*Math.sqrt(damage/38),.35,1);
      armorEvents++;playerHits++;pulses++;lastKind=kind;
      if(armorAge>.09||weight>armorPressure*1.26){armorPressure=Math.max(weight,armorAge<.41?armorPressure*.72:0);armorAge=0;armorBearing=b;}
      return;
    }
    const factor=kind==='playerHit'?1:distanceResponse(impactPoint,player,kind==='enemyHit'?40:16);
    const base=kind==='playerHit'?.65+clamp(damage/100,0,.25):kind==='enemyHit'?.48+clamp(damage/85,0,.35):.27;
    const strength=base*factor;
    if(strength<.075)return;
    if(kind==='playerHit')playerHits++;else if(kind==='enemyHit')enemyHits++;else surfaceHits++;
    pulse(strength,kind,bearing(impactPoint,player,forward));
  };
  const motion=({position,forward,grounded:isGrounded,flying:isFlying,dt,dashActive,dashProgress}:MotionSample)=>{
    dt=clamp(finite(dt),0,.10);
    // Keep the legacy feel path unchanged; world presentation ignores empty
    // samples and resets stale optical state after a real discontinuity.
    if(world&&(!Number.isFinite(position.x+position.y+position.z)||dt<1e-6))return;
    if(!initialized||dt<1e-6||previous.distanceTo(position)>2){
      initialized=true;previous.copy(position);lastGround=isGrounded;lastDy=0;
      speed=strafe=0;grounded=isGrounded;flying=isFlying;
      if(world){clearArmor();clearClash();groundSpeed=dashAccent=airSeconds=motionFov=motionRoll=kickFov=kickRoll=hold=cooldown=pending=contextFov=0;airPeak=position.y;actualDash=false;lastLandingDrop=0;terrainContact.clear();terrainRollContribution=terrainFovContribution=0;sourceCollapse.clear();sourceRollContribution=sourceFovContribution=0;}
      return;
    }
    displacement.copy(position).sub(previous);previous.copy(position);
    const dy=displacement.y/dt,dist=Math.hypot(displacement.x,displacement.z);
    if(world){
      // Curb steps and one-tick support flicker are not heavy armor impacts.
      // Measure a meaningful descent from the actual airborne apex. A flight
      // toggle and a blocked dash do not manufacture landing feedback.
      if(!isGrounded&&!isFlying){
        if(lastGround||flying||airSeconds===0)airPeak=Math.max(position.y,position.y-displacement.y);
        airPeak=Math.max(airPeak,position.y);airSeconds+=dt;
      }else if(isGrounded){
        const drop=Math.max(0,airPeak-position.y);
        if(!lastGround&&!isFlying&&!flying&&airSeconds>=.075&&drop>.11&&lastDy< -2.35){
          landings++;lastLandingDrop=drop;pulse(clamp((-lastDy-2.25)/13,.10,.58),'landing');
        }
        airSeconds=0;airPeak=position.y;
      }else{airSeconds=0;airPeak=position.y;}
    }else if(isGrounded&&!lastGround&&!isFlying&&lastDy < -1.8){
      landings++;pulse(clamp((-lastDy-1.8)/12,.10,.64),'landing');
    }
    const s=clamp(dist/dt,0,world?28:17);
    if(world){
      // Upward dashes are actual movement too, but ordinary jumping/falling
      // must not look like boost. A collision-resolved zero-displacement dash
      // has zero optical accent. Horizontal and positive vertical travel are
      // measured from the actual simulation feet point, never from held keys.
      const dashSpeed=Math.hypot(s,Math.max(0,dy)*.88);
      actualDash=!!dashActive&&dashSpeed>6.0;
      const d=actualDash?clamp(dashSpeed/21,.25,1):0;
      dashAccent=mix(dashAccent,d,amount(dt,d>dashAccent?22:10));
      const measuredGround=isGrounded&&!isFlying&&!dashActive?clamp(s,0,10):0;
      const rate=actualDash?22:isGrounded?(measuredGround>groundSpeed?10:15):4;
      groundSpeed=mix(groundSpeed,measuredGround,amount(dt,rate));
    }
    speed=mix(speed,s,amount(dt,13));
    right.crossVectors(forward,UP);if(right.lengthSq()>1e-6)right.normalize();else right.set(1,0,0);
    strafe=mix(strafe,clamp(displacement.dot(right)/dt,-13,13),amount(dt,11));
    if(!world&&isGrounded&&!isFlying)phase=(phase+dist*(Math.PI*2/1.58))%(Math.PI*2);
    lastGround=isGrounded;lastDy=dy;grounded=isGrounded;flying=isFlying;
  };

  function prepare(base:PerspectiveCamera,elapsed:number,chargeProgress=0,paused=false){
    const dt=clamp(finite(elapsed),0,.10),scale=mode==='full'?1:mode==='reduced'?.34:0;
    if(paused){clearArmor();clearClash();pending=kickFov=kickRoll=hold=cooldown=0;if(world){dashAccent=0;actualDash=false;groundSpeed=0;}}
    else {
      cooldown=Math.max(0,cooldown-dt);
      if(pending>.075&&cooldown===0&&scale>0){
        // A 20-40 ms optical accent is the hit-stop impression only. The
        // player camera, input, collision, game clock and rubble never stop.
        const strong=pending;
        const groundLanding=world&&pendingKind==='landing';
        kickFov=Math.max(kickFov,strong*(groundLanding?1.2:1.95));
        kickRoll=pendingSign*strong*(pendingKind==='landing'?(groundLanding?.14:.30):.92);
        hold=strong>.55?.038:.018;cooldown=.10;
        pulses++;lastKind=pendingKind;sign=-sign;
      }
      pending=0;
      if(hold>0)hold=Math.max(0,hold-dt);
      else {
        // Exponential recovery has a predictable non-oscillating bound;
        // distant impacts and rapidly repeated fragments cannot build shake.
        kickFov*=Math.exp(-dt*15);kickRoll*=Math.exp(-dt*19);
      }
    }
    // World locomotion uses the stable lens at the measured walking pace;
    // sprint is modest, dash is a separate bounded accent. No arbitrary
    // sinusoidal camera roll driven by an unrelated fixed-length foot cycle.
    const sprint=fade(clamp((speed-2.85)/1.75,0,1));
    // Authored world walk ≈1.85 m/s, run ≈3.4–3.75 m/s. Leave a
    // 0.35 m/s walk dead band; the full sprint accent stays just 1.65°.
    const worldSprint=fade(clamp((groundSpeed-2.20)/1.55,0,1));
    const flightSpeed=fade(clamp(speed/(harbour?28:13.6),0,1));
    const travel=clamp(speed/5,0,1);
    if(world&&initialized){offset.copy(previous);offset.y+=1.70;closeView=base.position.distanceToSquared(offset)<1.44;}
    const closeScale=world&&closeView?.72:1;
    const worldGroundLens=worldSprint*1.65*(1-dashAccent);
    const travelLens=flying?(harbour?-.65+flightSpeed*5.35:1.4+flightSpeed*3.3):world?worldGroundLens:sprint*2.6;
    const wantedFov=paused?0:(travelLens+(world?dashAccent*4.25:0))*closeScale-(clamp(finite(chargeProgress),0,1)*(world?.85:1.9));
    const stanceRoll=grounded&&!flying?Math.sin(phase)*travel*.19:0;
    // Preserve a tiny measured lateral weight cue without rocking the whole
    // horizon on every step. It also fades during a dash or near-camera view.
    const worldRoll=-clamp(strafe*(flying?.055:.041),flying?-.40:-.21,flying?.40:.21)*(1-dashAccent)*(closeView?.45:1);
    const wantedRoll=paused||harbour&&flying?0:world?worldRoll:stanceRoll-clamp(strafe*.082,-.72,.72);
    motionFov=mix(motionFov,wantedFov,amount(dt,world?(actualDash?12:8.6):7.8));
    motionRoll=mix(motionRoll,wantedRoll,amount(dt,world?12:11));

    // A real short, collision-checked boom cannot be restored by zooming
    // through a tree or wall. Recover some useful composition with a
    // bounded optical-only wider lens, never in first-person or motion-off.
    let context=0;
    if(world&&initialized&&!paused){
      offset.copy(previous);offset.y+=1.70;offset.sub(base.position);base.getWorldDirection(baseDir);
      const depth=offset.dot(baseDir);
      if(harbour)context=5.5*fade(clamp((3.05-depth)/1.95,0,1))*fade(clamp(depth/.86,0,1));
      else if(depth>.60)context=13*fade(clamp((3.05-depth)/1.35,0,1));
      else contextFov=0; // first-person or extreme contact lens: no inherited chase zoom
    }
    contextFov=mix(contextFov,context,amount(dt,context>contextFov?8:4.5));
    const terrain=world?terrainContact.update(dt,mode,paused,closeView):{roll:0,fov:0};
    terrainRollContribution=terrain.roll*scale;terrainFovContribution=terrain.fov*scale;
    const physical=world?sourceCollapse.update(dt,mode,paused,closeView):{roll:0,fov:0,burst:false,kind:null};
    sourceRollContribution=physical.roll*scale;sourceFovContribution=physical.fov*scale;
    if(physical.burst&&physical.kind){pulses++;lastKind=physical.kind;}
    // Confirmed armor damage briefly compresses the view, then releases to
    // neutral. This is a bounded lens/roll on the same center ray, not a
    // collision bypass, arbitrary impact or gameplay stun.
    if(world&&armorAge<.83&&!paused&&scale>0){
      const t=armorAge,k=(closeView?.63:1)*scale;
      armorFov=armorPressure*(-3.1*Math.exp(-t*11.2)*Math.cos(t*18.2)+.9*Math.exp(-t*4.7)*Math.sin(t*9.4))*k;
      armorRoll=-armorBearing*armorPressure*(1.35*Math.exp(-t*10.1)*Math.cos(t*35)+.87*Math.exp(-t*5)*Math.sin(t*15.5))*k;
      armorPeakFov=Math.max(armorPeakFov,Math.abs(armorFov));armorPeakRoll=Math.max(armorPeakRoll,Math.abs(armorRoll));armorAge+=dt;
    }else{armorFov=armorRoll=0;}
    // Physical drone contacts have their own eye-level accent. An airborne
    // hit gives a short weight cue; only actual solver-resolved crash gives
    // the heavier, slower ground rebound. No repeating shake while aiming.
    if(clashAge<.79&&scale>0&&!paused){const t=clashAge,k=clashLevel*scale*(closeView?.64:1);clashFov=k*(clashCrash?3.7*Math.exp(-t*5.4)*Math.cos(t*10.4):-.92*Math.exp(-t*12)*Math.cos(24*t));clashRoll=clashDirection*k*(clashCrash?1.38*Math.exp(-t*5.3)*Math.sin(t*17+.38):.68*Math.exp(-t*9));clashPeakFov=Math.max(clashPeakFov,Math.abs(clashFov));clashAge+=dt;}else clashFov=clashRoll=0;
    lastFov=base.fov+clamp((motionFov+kickFov)*scale+sourceFovContribution+terrainFovContribution+armorFov+clashFov,-2.3,world?7.2:6.4)+contextFov*scale;
    const physicalLimit=world&&mode==="full"&&(Math.abs(sourceRollContribution)>.005||Math.abs(terrainRollContribution)>.005)?2.2:1.25;
    lastRoll=scale===0?0:clamp((motionRoll+kickRoll)*scale+sourceRollContribution+terrainRollContribution+armorRoll+clashRoll,-physicalLimit,physicalLimit);
    if(harbour){
      if(scale===0)optics.clear();
      else if(!paused)optics.step(lastFov-base.fov,lastRoll*.7,dt);
      lastFov=base.fov+optics.fov;lastRoll=optics.roll;
      if(mode!=='full'){
       lastRoll=0;
       if(flying){lastFov=base.fov;optics.clear()}
      }
    }
    renderCamera.copy(base,false);
    renderCamera.fov=lastFov;
    rollQ.setFromAxisAngle(Z,lastRoll*toRad);renderCamera.quaternion.multiply(rollQ);
    renderCamera.updateProjectionMatrix();renderCamera.updateMatrixWorld(true);
    aimRayDot=base.getWorldDirection(baseDir).dot(renderCamera.getWorldDirection(viewDir));
    aimOriginDelta=renderCamera.position.distanceTo(base.position);
    return renderCamera;
  }
  function actorContact(kind:'hostile'|'crash',point:Vector3,player:Vector3,forward:Vector3,strength=1){
    if(!world||mode==='off'||!point||!Number.isFinite(point.x+point.y+point.z)||!['hostile','crash'].includes(kind))return false;
    const weight=distanceResponse(point,player,kind==='crash'?30:28)*(kind==='crash'?1:.75)*Math.min(1,Math.max(0,Number.isFinite(strength)?strength:0));
    if(weight<.055||clashAge<(kind==='crash'?.19:.24)&&!(kind==='crash'&&!clashCrash))return false;
    clashCrash=kind==='crash';clashAge=0;clashLevel=weight;clashDirection=bearing(point,player,forward);if(Math.abs(clashDirection)<.08)clashDirection=0;
    clashCrash?clashCrashes++:clashHits++;pulses++;lastKind=clashCrash?'contact':'enemyHit';return true;
  }
  function groundFracture(event:TerrainCommit&{point:Vector3},player:Vector3,forward:Vector3){if(world&&mode!=='off'&&terrainContact.add(event,player,forward,flying)){pulses++;lastKind='surfaceHit';return true}return false}
  function castPulse(weight:number,point:Vector3,player:Vector3,forward:Vector3){
    pulse(weight,'surfaceHit',bearing(point,player,forward));
  }
  return {castPulse,motion,sourceImpact,combatImpact,actorContact,groundFracture,prepare,reset,setMode,motionMode:()=>mode,stats:()=>({
    mode,speed,strafe,grounded,flying,dashAccent,...(world?{groundSpeed,actualDash,airSeconds,lastLandingDrop,closeView,contextFov}:{}),fov:lastFov,rollDeg:lastRoll,kickFov,holdSeconds:hold,aimRayDot,aimOriginDelta,
    impactPulses:pulses,sourceReleases:releases,sourceContacts:contacts,enemyHits,playerHits,surfaceHits,landings,lastKind,...(world?{clashFeedback:{hits:clashHits,crashes:clashCrashes,age:clashAge,fov:clashFov,roll:clashRoll,peakFov:clashPeakFov},armorFeedback:{events:armorEvents,fov:armorFov,roll:armorRoll,bearing:armorBearing,age:armorAge,peakFov:armorPeakFov,peakRoll:armorPeakRoll},terrainFeedback:{...terrainContact.stats(),renderFovDeg:terrainFovContribution,renderRollDeg:terrainRollContribution},destructionFeedback:{...sourceCollapse.stats(),renderSourceRollDeg:sourceRollContribution,renderSourceFovDeg:sourceFovContribution}}:{})
  })};
}


