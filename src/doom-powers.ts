import * as T from 'three';
import type {SandboxTarget} from './sandbox-powers';
import type {BarrierContactPose} from './guard-contact-effects.ts';

export type DoomSlot=1|2|3|4|5|6|7|8|9|10|11;
export type DoomPowerId='mystic-bolt'|'sorcerous-barrier'|'mystic-bind'|'energy-absorption'|'apparition-surge'|'stasis-field'|'sentinel-command'|'amplified-sorcery'|'power-siphon'|'banish'|'radial-burst';
export type WorldFieldMode='bind'|'repel'|'stasis'|'wave'|'throw';
export type WorldField=(center:T.Vector3,direction:T.Vector3,mode:WorldFieldMode,radius:number,strength:number,dt:number,goal?:T.Vector3)=>{affected:number;released:number;load?:number};
export type WorldImpact={point:T.Vector3;radius:number;energy:number;kind:'bolt'|'surge'|'amplified'|'absorption'|'stasis';sourceId?:string};
export type WorldCue={contact?:import('./bolt-contact').BoltContactIdentity;kind:'release'|'impact'|'field'|'absorb'|'stasis'|'command'|'deform';slot:number;point:T.Vector3;direction?:T.Vector3;radius?:number;strength?:number;affected?:number;apparitionVictim?:'restrained'|'defeated';barrierContact?:BarrierContactPose};
export type GroundResult={point:T.Vector3;blocked:boolean};
export const DOOM_POWERS=[
 {slot:1,id:'mystic-bolt',name:'Mystic Bolt',full:1.05,baseCost:4,extraCost:15,cooldown:1.03},
 {slot:2,id:'sorcerous-barrier',name:'Sorcerous Barrier',full:12,baseCost:5,extraCost:0,cooldown:.55},
 {slot:3,id:'mystic-bind',name:'Mystic Bind',full:10,baseCost:5,extraCost:0,cooldown:.72},
 {slot:4,id:'energy-absorption',name:'Energy Absorption',full:7,baseCost:5,extraCost:0,cooldown:.95},
 {slot:5,id:'apparition-surge',name:'Dark Apparition Surge',full:1,baseCost:13,extraCost:8,cooldown:2.1},
 {slot:6,id:'stasis-field',name:'Stasis Field',full:8,baseCost:7,extraCost:0,cooldown:2.5},
 {slot:7,id:'sentinel-command',name:'Sentinel Command',full:.45,baseCost:8,extraCost:0,cooldown:.55},
 {slot:8,id:'amplified-sorcery',name:'Amplified Sorcery',full:1.55,baseCost:23,extraCost:22,cooldown:2.1},
 {slot:9,id:'power-siphon',name:'Power Siphon',full:4,baseCost:3,extraCost:0,cooldown:1.6},
 {slot:10,id:'banish',name:'Banish',full:.55,baseCost:22,extraCost:0,cooldown:1.15},
 {slot:11,id:'radial-burst',name:'Radial Burst',full:.56,baseCost:12,extraCost:6,cooldown:1.65},
] as const;
export const STASIS_FIELD_RADIUS=10;
export type StasisAimPreview={point:readonly number[];radius:number;hit:boolean};
const DT=1/12,clamp=T.MathUtils.clamp;
type BoltState={beamDone?:boolean;beamHits?:number;beamReleased?:number;beam?:{hit:boolean;point:number[]}|null;active:boolean;seconds:number;progress:number;released:number;casts:number;lastCost:number;lastRadius:number;lastImpulse:number};
type LastCast={slot:DoomSlot;name:string;seconds:number;cost:number;released:number;affected:number;boltId?:number;redirectId?:number;target:number[]|null;targetHit:boolean;radius:number;strength:number;pending:boolean};
type FieldResult={affected:number;released:number};
type Control={
 freecast?:boolean;
 banish:(target:SandboxTarget)=>boolean;
 armorReady:()=>boolean;detach:()=>boolean;recall:()=>boolean;
 siphon:(amount:number)=>{drained:number;point?:T.Vector3;reason:string};
 burst:(center:T.Vector3,radius:number,strength:number)=>{staggered:boolean;deflected:number;released:number};
 look:()=>T.Vector3;energy:()=>number;spend:(n:number)=>boolean;gain:(n:number)=>void;
 bolt:{begin:()=>boolean;release:()=>boolean;cancel:()=>void;state:()=>BoltState;cooldown:()=>number};
 acquire:(range:number,fallback:number)=>SandboxTarget|null;
 ground:(point:T.Vector3,previous?:T.Vector3)=>GroundResult|null;
 clipGrip?:(from:T.Vector3,towards:T.Vector3,distance:number)=>number|undefined;
 prepare:(id:DoomPowerId)=>void;releasePose:(id:DoomPowerId)=>void;cancelPose:()=>void;
 blast:(point:T.Vector3,radius:number,strength:number,dir?:T.Vector3)=>number;
 bindMachine?:(center:T.Vector3,hit:boolean)=>boolean;
 assistThrow?:(center:T.Vector3,look:T.Vector3)=>T.Vector3|undefined;
 releaseMachine?:(direction?:T.Vector3,directed?:boolean)=>void;
 applyWorldField?:WorldField;releaseWorldField?:(mode:'bind'|'stasis')=>void;
 deformGround?:(point:T.Vector3,radius:number,depth:number)=>{changed:number;depth:number};
 worldImpact?:(event:WorldImpact)=>void;cue?:(event:WorldCue)=>void;
 ward:(seconds:number,announce?:boolean)=>void;
 emit:(kind:string,point:T.Vector3,dir?:T.Vector3)=>void;
 self:(out:T.Vector3)=>T.Vector3;feet:(out:T.Vector3)=>T.Vector3;
 redirect:(reserve:number,redirectId:number)=>boolean|{origin:T.Vector3;direction:T.Vector3};
 waveActors:(point:T.Vector3,radius:number,strength:number,wave:object)=>number;
 command:(target:SandboxTarget,lock:boolean)=>boolean;
 opponentEnabled:()=>boolean;
 ally:()=>{enabled:boolean;status:string;position:number[]|null};
};
const count=(n:number|undefined)=>Number.isFinite(n)?Math.max(0,Math.floor(n!)):0;
const valid=(t:SandboxTarget|null):t is SandboxTarget=>!!t&&Number.isFinite(t.point.x+t.point.y+t.point.z+t.direction.x+t.direction.y+t.direction.z)&&t.direction.lengthSq()>1e-7;
const cloneTarget=(t:SandboxTarget):SandboxTarget=>({point:t.point.clone(),direction:t.direction.clone().normalize(),hit:t.hit});
type Shade={pos:T.Vector3;dir:T.Vector3;trail:T.Vector3[];age:number;lane:number;stopped:boolean};
type Wave={shades:Shade[];point:T.Vector3;direction:T.Vector3;remain:number;radius:number;strength:number;clock:number;cast:LastCast;tick:number;actorHit:boolean};
type Repel={directed:boolean;target:SandboxTarget;ticks:number;clock:number;record:LastCast;confirmed:boolean};

/** Film/Marvel capability-inspired ORIGINAL game behavior. The bounded field,
 * robot and terrain responses are gameplay adaptations, not named MCU feats.
 * Only real contact callbacks feed environmental state and effects. */
export function createDoomPowers(c:Control){
 const freecast=c.freecast===true;
 let drained=0,channel:T.Vector3|null=null,channelReason='',boosted=0,burstHits=0,deflected=0,guardBroken=false;
 let carryDistance=7.2,directed=false,load=0,throws=0,shadeHits=0,stoppedShades=0;
 let selected:DoomSlot=1,active=false,seconds=0,holdCost=0,target:SandboxTarget|null=null,fieldClock=0,aimClock=0;
 let fieldSessionAffected=0,fieldSessionReleased=0,fieldSessionActor=0,lastFieldSound=-10,heldDuration=0;
 let previewAim:SandboxTarget|null=null,previewClock=.10;
 const previewReady=()=>selected===6&&!active&&cooldown()<=1e-5&&c.energy()+1e-6>=DOOM_POWERS[5].baseCost&&!!c.applyWorldField;
 function clearPreview(){previewAim=null;previewClock=.10;}
 // Store the initial depth. Reacquiring against the swaying debris every
 // frame would drag the cluster straight back into the camera.
 const gripOffset=new T.Vector3(),gripLook=new T.Vector3(),gripGoal=new T.Vector3(),gripDelta=new T.Vector3(),up=new T.Vector3(0,1,0);
 function steerGrip(t:SandboxTarget,d:number){
   const look=c.look(),feet=c.feet(scratch);
   const yaw=Math.atan2(look.x,-look.z)-Math.atan2(gripLook.x,-gripLook.z);
   gripGoal.copy(gripOffset).applyAxisAngle(up,-yaw).add(feet);
   gripGoal.y+=Math.min(24,gripOffset.length())*(look.y-gripLook.y);
   // Pick up at the original hit, then draw the load into carrying range.
   if(fieldSessionAffected>0){
    const reach=carryDistance;
    gripGoal.lerp(gripDelta.copy(feet).addScaledVector(look,reach).addScaledVector(up,1.72),
      T.MathUtils.smoothstep(heldDuration,.12,.68));
   }
   gripGoal.y=Math.max(feet.y+1.12,gripGoal.y);
   // Bound speed and acceleration of the target, preserving physical lag
   // on heavy pieces. Do not steer the force center through intact walls.
   gripDelta.subVectors(gripGoal,t.point);
   const len=gripDelta.length();if(len<.001)return;
   const inertia=1+.005*load;
   const step=Math.min(len*(1-Math.exp(-14*d/inertia)),d*16/inertia);
   gripDelta.divideScalar(len);
   const block=c.clipGrip?.(t.point,gripDelta,step+.1);
   t.point.addScaledVector(gripDelta,block===undefined?step:clamp(block-.085,0,step));
   t.direction.subVectors(t.point,c.self(scratch)).normalize();
 }
 let stasisAnnounced=false,barrierTail=0,storedEnergy=0;
 // The held window, the earned reserve and the projectile are distinct.
 // A spent window can still release its reserve. It cannot keep catching.
 let absorptionSpent=false,redirectNotice=0;
 let redirectStatus:'idle'|'empty'|'blocked'|'launched'|'hit'|'miss'='idle';
 const reserveCap=65;
 function notice(status:typeof redirectStatus){
  redirectStatus=status;redirectNotice=status==='idle'?0:status==='launched'?.68:1.28;
 }
 let casts=0,localReleased=0,fieldAffected=0,fieldReleased=0,fieldBursts=0,fieldSteps=0,affectedNow=0;
 let absorbed=0,redirected=0,redirectHits=0,intercepted=0,barrierBlocks=0,stasisAffected=0,stasisBodiesNow=0,stasisActors=0,stasisProjectiles=0;
 let commands=0,botShots=0,botHits=0,botReleased=0,groundChanged=0,groundDepth=0,surgeContacts=0;
 let lastCast:LastCast|null=null,repel:Repel|null=null,wave:Wave|null=null;
 const cds=Array(DOOM_POWERS.length).fill(0) as number[],castCounts=Array(DOOM_POWERS.length).fill(0) as number[],scratch=new T.Vector3();
 const info=()=>DOOM_POWERS[selected-1],cooldown=()=>freecast?0:selected===1?c.bolt.cooldown():cds[selected-1];
 const progress=()=>selected===1?c.bolt.state().progress:clamp(seconds/info().full,0,1);
 function spend(amount:number){if(!Number.isFinite(amount)||amount<0)return false;if(freecast)return true;if(!c.spend(amount))return false;holdCost+=amount;return true;}
 function aim(slot:DoomSlot){
  const t=c.acquire(slot===8?47:(slot===7||slot===10)?42:slot===6?34:slot===3?32:36,slot===7?17:15);
  if(!valid(t))return null;const a=cloneTarget(t);if(slot===3)a.point.y+=2.65;return a;
 }
 function cue(kind:WorldCue['kind'],slot:number,p:T.Vector3,d?:T.Vector3,r?:number,s?:number,n?:number){
  c.cue?.({kind,slot,point:p.clone(),direction:d?.clone(),radius:r,strength:s,affected:n});
 }
 function impact(kind:WorldImpact['kind'],p:T.Vector3,r:number,e:number){c.worldImpact?.({kind,point:p.clone(),radius:r,energy:clamp(e,0,1)});}
 function commit(slot:DoomSlot,rad:number,strength:number,affected=0,released=0,pending=false){
  casts++;castCounts[slot-1]++;
  const out:LastCast={slot,name:DOOM_POWERS[slot-1].name,seconds,cost:holdCost,released,affected,target:target?.point.toArray()??null,targetHit:target?.hit??false,radius:rad,strength,pending};
  lastCast=out;return out;
 }
 function clearRepel(){if(repel)repel.record.pending=false;repel=null;}
 function clearWave(){if(wave)wave.cast.pending=false;wave=null;}
 function endField(slot:DoomSlot,announce:boolean){
  if(slot===3)c.releaseWorldField?.('bind');
  if(slot===6){
   c.releaseWorldField?.('stasis');
   stasisBodiesNow=0;
   if(announce&&stasisAnnounced&&target)c.emit('stasisRelease',target.point,target.direction);
  }
 }
 function cancel(committed=true){
  if(active){
   if(selected===9){channel=null;channelReason='Interrupted'}
   if(selected===1)c.bolt.cancel();
   else{if(selected===3)c.releaseMachine?.();endField(selected,true);if(selected===2)c.ward(0);c.cancelPose();}
  }
  active=false;seconds=holdCost=0;target=null;aimClock=fieldClock=0;affectedNow=0;clearPreview();
  if(committed){clearRepel();clearWave();barrierTail=0;c.ward(0);}
 }
 function select(slot:number){
  if(!Number.isInteger(slot)||slot<1||slot>DOOM_POWERS.length)return false;
  if(slot===selected)return true;if(active)cancel(false);clearPreview();selected=slot as DoomSlot;return true;
 }
 function begin(){
  if(active||cooldown()>1e-5||(!(freecast&&(selected===2||selected===4||selected===9||selected===10))&&c.energy()+1e-6<info().baseCost))return false;
  if((selected===3||selected===5||selected===6)&&!c.applyWorldField)return false;
  if(selected===2&&!c.armorReady()){c.recall();return false;}
  if(selected===9){channel=null;if(storedEnergy>=65-1e-6){channelReason='Reserve full';return false;}channelReason='Aiming';}

  if(selected===1){if(!c.bolt.begin())return false;}
  else if([3,5,6,7,8,10].includes(selected)){target=aim(selected);if(!target)return false;}
  if(selected===3&&target){
    carryDistance=7.2;gripOffset.copy(target.point).sub(c.feet(scratch));gripLook.copy(c.look());
  }
  clearPreview();load=0;directed=selected===3;active=true;seconds=holdCost=aimClock=fieldClock=heldDuration=0;fieldSessionAffected=fieldSessionReleased=fieldSessionActor=0;
  lastFieldSound=-10;affectedNow=0;stasisAnnounced=false;
  if(selected===2||selected===3||selected===4||selected===6){
   if(!spend(info().baseCost)){cancel(false);return false;}
  }
  if(selected===4){absorptionSpent=false;notice('idle')}
  if(selected!==1)c.prepare(info().id);
  if(selected===2){guardBroken=false;barrierTail=0;c.ward(.18,true);c.emit('barrierStart',c.self(scratch));}
  if(selected===11)c.emit('radialCharge',c.feet(scratch));
  return true;
 }
 function field(t:SandboxTarget,mode:WorldFieldMode,radius:number,strength:number,dt:number):FieldResult{
  if(!c.applyWorldField)return {affected:0,released:0};
  const result=c.applyWorldField(t.point,t.direction,mode,radius,strength,dt);
  const machine=mode==='bind'&&!!c.bindMachine?.(t.point,t.hit);
  const affected=count(result?.affected)+Number(machine),released=count(result?.released);
  if(mode==='bind')load=Math.min(50,(result.load??0)+(machine?6:0));
  fieldSteps++;fieldAffected+=affected;fieldReleased+=released;localReleased+=released;affectedNow=affected;
  return {affected,released};
 }
 function repelStep(){
  if(!repel)return;
  const q=repel,r=field(q.target,q.directed?'throw':'repel',12,q.directed?42:36,DT);
  q.record.affected+=r.affected;q.record.released+=r.released;
  if(!q.confirmed&&(r.affected>0||r.released>0)){
   q.confirmed=true;fieldBursts++;c.emit(q.directed?'bindThrow':'bindRelease',q.target.point,q.target.direction);cue('field',3,q.target.point,q.target.direction,9,30,r.affected);
  }
  if(--q.ticks<=0)clearRepel();
 }
 // Travel the ground independently. A barrier stops the lane that contacts it.
 // Visual tails use the same sampled points as the collision query.
 function waveStep(){
   if(!wave)return;
   const q=wave,travel=Math.min(q.remain,.82),side=new T.Vector3(-q.direction.z,0,q.direction.x);
   q.remain-=travel;q.tick++;
   for(const shade of q.shades){
     if(shade.stopped)continue;
     shade.age+=1/24;
     const veer=shade.lane*(.64*Math.exp(-shade.age*3.6)+.14*Math.cos(shade.age*9));
     shade.dir.copy(q.direction).addScaledVector(side,veer).normalize();
     const next=shade.pos.clone().addScaledVector(shade.dir,travel*(1+shade.lane*.10)),g=c.ground(next,shade.pos);
     if(!g){shade.stopped=true;stoppedShades++;continue}
     shade.trail.unshift(shade.pos.clone());if(shade.trail.length>8)shade.trail.pop();
     shade.pos.copy(g.point);
     const t={point:g.point,direction:shade.dir,hit:true};
     const r=field(t,'wave',q.radius,q.strength,1/24);
     surgeContacts++;q.cast.affected+=r.affected;q.cast.released+=r.released;
     q.cast.target=g.point.toArray();q.cast.targetHit=true;
     if(q.tick%3===1||g.blocked||r.released)impact('surge',g.point,q.radius,.28+q.strength*.008);
     if(q.tick%3===1||g.blocked){
       const hits=c.waveActors(g.point,q.radius,q.strength,q);
       if(hits){q.actorHit=true;shadeHits+=hits;q.cast.affected+=hits}
     }
     if(g.blocked||r.released||q.tick===2&&shade.lane===0){
       c.emit('surgeContact',g.point,shade.dir);cue('impact',5,g.point,shade.dir,q.radius,q.strength,r.affected);
     }
     if(g.blocked){shade.stopped=true;stoppedShades++}
   }
   if(q.remain<=1e-5||q.shades.every(s=>s.stopped))clearWave();
 }
 function release(){
  if(!active)return false;
  const slot=selected,p=progress(),d=info();let success=false;
  if(slot===1){
   const prev=c.bolt.state();seconds=prev.seconds;success=c.bolt.release();
   if(success){
     const b=c.bolt.state(),rec=commit(1,b.lastRadius,b.lastImpulse,prev.beamHits??0,prev.beamReleased??0,!prev.beam);
     rec.cost=b.lastCost;rec.boltId=b.casts;
     if(prev.beam){rec.target=prev.beam.point;rec.targetHit=prev.beam.hit}
   }
  }else if(slot===2){
   barrierTail=freecast||guardBroken?0:.10;c.ward(barrierTail);c.releasePose(d.id);cds[1]=d.cooldown;commit(2,1.63,0);success=true;
  }else if(slot===3){
   const assisted=directed&&target?c.assistThrow?.(target.point,c.look()):undefined;
   c.releaseMachine?.(directed?(assisted??c.look()):target?.direction,directed);
   endField(slot,false);
   if(target){c.releasePose(d.id);const rec=commit(3,11.5,28,fieldSessionAffected,fieldSessionReleased),was=fieldSessionAffected+fieldSessionReleased>0;
    if(was){clearRepel();const releaseAim=cloneTarget(target);
     if(directed){
       const look=c.look();
       releaseAim.direction.copy(c.feet(scratch)).addScaledVector(up,1.45).addScaledVector(look,34).sub(target.point);
       if(releaseAim.direction.dot(look)<4)releaseAim.direction.copy(look);
       if(assisted)releaseAim.direction.copy(assisted);
       releaseAim.direction.normalize();throws++;
     }
     repel={directed,target:releaseAim,ticks:directed?1:5,clock:0,record:rec,confirmed:false};rec.pending=true;repelStep();}
    cds[2]=d.cooldown;success=true;
   }else c.cancelPose();
  }else if(slot===4){
   const reserve=storedEnergy,id=redirected+1;
   // Launch is the commit point. Capture the held hand before the pose
   // changes, and keep a siphoned reserve intact if no ray can be fired.
   const launch=reserve>0&&c.redirect(reserve,id);
   if(launch){
    const origin=typeof launch==='object'?launch.origin:c.self(scratch);
    const dir=typeof launch==='object'?launch.direction:c.look();
    storedEnergy=0;redirected=id;notice('launched');
    commit(4,0,reserve,fieldSessionAffected,0,true).redirectId=id;
    c.releasePose(d.id);c.emit('redirectEnergy',origin,dir);cue('release',4,origin,dir,0,reserve);
   }else{
    notice(reserve>0?'blocked':'empty');c.cancelPose();
    commit(4,0,0,fieldSessionAffected,0);
   }
   cds[3]=d.cooldown;success=true;
  }else if(slot===6){
   endField(slot,true);c.releasePose(d.id);cds[5]=d.cooldown;commit(6,STASIS_FIELD_RADIUS,0,fieldSessionAffected+fieldSessionActor,fieldSessionReleased);success=true;
  }else if(slot===9){
   if(channel){c.releasePose(d.id);success=true;commit(9,18,0,fieldSessionAffected);channelReason='Stored'}
   else c.cancelPose();
   channel=null;cds[8]=d.cooldown;
  }else if(slot===10){
   target=aim(10);
   if(target&&(freecast||c.energy()>=d.baseCost)&&c.banish(target)&&spend(d.baseCost)){
     c.releasePose(d.id);commit(10,0,1,1);cds[9]=d.cooldown;success=true;
     cue('release',10,target.point,target.direction,1,1,1);c.emit('sentinelCommand',target.point,target.direction);
   }else c.cancelPose();
  }else if(slot===11){
   const r=10+p*10,strength=80+68*p,center=c.feet(scratch).clone().add(new T.Vector3(0,.88,0));
   if(spend(d.baseCost+p*d.extraCost)){
     c.releasePose(d.id);
     const result=c.burst(center,r,strength);localReleased+=result.released;
     burstHits+=Number(result.staggered);deflected+=result.deflected;
     const rec=commit(11,r,strength,result.released+Number(result.staggered)+result.deflected,result.released);
     rec.target=center.toArray();rec.targetHit=rec.affected>0;
     cue('release',11,center.clone().add(new T.Vector3(0,-.74,0)),undefined,r,strength,rec.affected);
     c.emit('radialBurst',center);cds[10]=d.cooldown;success=true;
   }else c.cancelPose();
  }else if(slot===7){
   target=aim(7);
   if(target&&c.energy()>=d.baseCost&&c.command(target,seconds>=.32)&&spend(d.baseCost)){
    commands++;c.releasePose(d.id);cds[6]=d.cooldown;commit(7,0,0,1);c.emit('sentinelCommand',target.point,target.direction);cue('command',7,target.point,target.direction,0,0,1);success=true;
   }if(!success)c.cancelPose();
  }else if(slot===5||slot===8){
   target=aim(slot);
   const amount=Math.min(p,clamp((c.energy()-d.baseCost)/d.extraCost,0,1)),power=amount*amount*(3-2*amount),cost=d.baseCost+d.extraCost*amount;
   if(slot===5&&target&&c.applyWorldField){
    const dir=target.direction.clone();dir.y=0;const floor=c.ground(c.feet(scratch));
    if(floor&&dir.lengthSq()>1e-5&&spend(cost)){
     dir.normalize();clearWave();const r=T.MathUtils.lerp(2.2,3.4,power),strength=T.MathUtils.lerp(34,42,power);
     const rec=commit(5,r,strength,0,0,true);wave={shades:[0,-1,1].map(lane=>({lane,pos:floor.point.clone(),dir:dir.clone(),age:0,trail:[],stopped:false})),point:floor.point.clone(),direction:dir,remain:T.MathUtils.lerp(15,29,power),radius:r,strength,clock:0,cast:rec,tick:0,actorHit:false};
     c.releasePose(d.id);c.emit('apparitionSurge',floor.point,dir);cue('release',5,floor.point,dir,r,strength);cds[4]=d.cooldown;waveStep();success=true;
    }
   }else if(slot===8&&target?.hit&&seconds>=.55&&spend(cost)){
    const contribution=Math.min(26,storedEnergy)*power,boost=contribution/26;
    storedEnergy-=contribution;boosted+=contribution;
    const r=T.MathUtils.lerp(8,14,power)+3*boost,strength=T.MathUtils.lerp(76,125,power)+25*boost;
    // Siphoned/amplified sorcery is the broad area strike. A directed blast
    // selects one structural member per assembly; that belongs to the Bolt.
    const released=count(c.blast(target.point,r,strength));localReleased+=released;
    const changed=c.deformGround?.(target.point,T.MathUtils.lerp(3.2,5.7,power),T.MathUtils.lerp(.46,1.16,power)+.19*boost),n=count(changed?.changed);
    if(n){groundChanged+=n;groundDepth=Math.max(groundDepth,Number.isFinite(changed?.depth)?Math.max(0,changed!.depth):0);cue('deform',8,target.point,target.direction,r,strength,n);}
    impact('amplified',target.point,r,.68+.32*power);c.releasePose(d.id);c.emit('amplifiedSorcery',target.point,target.direction);cue('impact',8,target.point,target.direction,r,strength,released);
    cds[7]=d.cooldown;commit(8,r,strength,released+n,released);success=true;
   }
   if(!success)c.cancelPose();
  }
  active=false;seconds=holdCost=aimClock=fieldClock=0;target=null;
  return success;
 }
 function shieldMode():'barrier'|'absorption'|null{
  if(active&&selected===4&&!absorptionSpent&&(freecast||seconds<info().full&&c.energy()>.02))return 'absorption';
  if(!guardBroken&&(!freecast||c.armorReady())&&(active&&selected===2&&(freecast||seconds<info().full)&&(freecast||c.energy()>.02)||barrierTail>0))return 'barrier';
  return null;
 }
 function intercept(mode:'barrier'|'absorption',point:T.Vector3,incoming:T.Vector3){
  if(shieldMode()!==mode)return false;intercepted++;
  if(mode==='absorption'){
   const gained=Math.min(22,Math.max(0,reserveCap-storedEnergy));
   absorbed++;storedEnergy+=gained;c.gain(7);fieldSessionAffected++;
   impact('absorption',point,2.3,.4);c.emit('absorbEnergy',point,incoming);cue('absorb',4,point,incoming,1.7,gained,1);
  }else{
   const barrierContact:BarrierContactPose={feet:c.feet(scratch).clone(),view:c.look().clone()};
   barrierBlocks++;barrierTail=0;c.ward(.18);
   c.emit('barrierBlock',point,incoming);
   c.cue?.({kind:'impact',slot:2,point:point.clone(),direction:incoming.clone(),radius:1.63,strength:.86,affected:1,barrierContact});
  }return true;
 }
 function isStasisAt(point:T.Vector3){return active&&selected===6&&(freecast||seconds<info().full)&&!!target&&c.energy()>.02&&target.point.distanceToSquared(point)<STASIS_FIELD_RADIUS*STASIS_FIELD_RADIUS;}
 function announceStasis(point:T.Vector3,affected:number){
  if(!stasisAnnounced){stasisAnnounced=true;c.emit('stasisStart',point,target?.direction);cue('stasis',6,point,target?.direction,STASIS_FIELD_RADIUS,0,affected);}
 }
 function recordStasisActor(point:T.Vector3){stasisActors++;fieldSessionActor++;announceStasis(point,1);impact('stasis',point,2,.36);}
 function recordStasisProjectile(point:T.Vector3){stasisProjectiles++;fieldSessionActor++;announceStasis(point,1);}
 function update(dt:number){
  const d=clamp(Number.isFinite(dt)?dt:0,0,.125);
  for(let i=1;i<cds.length;i++)cds[i]=Math.max(0,cds[i]-d);
  barrierTail=Math.max(0,barrierTail-d);
  if(redirectNotice>0){redirectNotice=Math.max(0,redirectNotice-d);if(!redirectNotice)notice('idle')}
  if(repel){repel.clock+=d;while(repel&&repel.clock>=DT-1e-7){repel.clock-=DT;repelStep();}}
  if(wave){wave.clock+=d;while(wave&&wave.clock>=1/24-1e-7){wave.clock-=1/24;waveStep();}}
  if(!active){
    if(!repel&&!wave)affectedNow=0;
    // Only slot 6, only while cast-ready. This is an independent read-only
    // reticle sample at 10Hz; begin() still acquires a fresh real target.
    if(previewReady()){
      previewClock+=d;if(previewClock>=.10){previewAim=aim(6);previewClock=0;}
    }else clearPreview();
    return;
  }
  if(selected===1){const s=c.bolt.state();if(s.beamDone){release();return}if(!s.active){active=false;seconds=0;}else seconds=s.seconds;return;}
  const before=seconds;const sustainedFreecast=freecast&&[2,3,4,6,9].includes(selected);seconds=sustainedFreecast?seconds+d:Math.min(info().full,seconds+d);const live=Math.max(0,seconds-before);
  if(selected===2){if(!guardBroken&&(!freecast||c.armorReady())&&live>0&&spend(live*5))c.ward(.16);else c.ward(0);return;}
  if(selected===4){
   if(!freecast&&!absorptionSpent&&live>0){
    const cost=live*3.5,available=Math.max(0,c.energy());
    if(!spend(Math.min(cost,available))||available<=cost+.02||seconds>=info().full)absorptionSpent=true;
   }
   return;
  }
  if(selected===9){
   if(seconds<.2)return;
   const budget=Math.max(0,Math.min(reserveCap-storedEnergy,live*30,freecast?Infinity:c.energy()*4));
   const result:{drained:number;point?:T.Vector3;reason:string}=storedEnergy>=65-1e-6?{drained:0,reason:'Reserve full'}:c.siphon(budget);channelReason=result.reason;
   const transfer=Number.isFinite(result.drained)?clamp(result.drained,0,budget):0;
   if(transfer>0&&result.point){
     if(!channel)c.emit('absorbEnergy',result.point);
     channel=result.point;fieldSessionAffected+=transfer;
     drained+=transfer;storedEnergy=Math.min(reserveCap,storedEnergy+transfer);spend(transfer*.25);
   }else{
     if(channel)commit(9,18,0,fieldSessionAffected);
     channel=null;active=false;c.cancelPose();seconds=holdCost=0;cds[8]=info().cooldown;
   }
   return;
  }
  if([5,7,8,10].includes(selected)){
   aimClock+=d;if(aimClock>=.10){aimClock=0;target=aim(selected);}return;
  }
  if((selected===3||selected===6)&&target&&live>0){
   if(selected===3)steerGrip(target,live);
   heldDuration+=live;fieldClock+=live;
   while(fieldClock>=DT-1e-7){
    fieldClock-=DT;if(!spend(DT*(selected===3?4+.1*load:4))){release();return}
    const bind=selected===3,strength=bind?T.MathUtils.lerp(34,42,clamp(heldDuration/.32,0,1)):22,rad=bind?11.5:STASIS_FIELD_RADIUS;
    const r=field(target,bind?'bind':'stasis',rad,strength,DT);
    if(!bind){stasisAffected+=r.affected;stasisBodiesNow=r.affected;}
    if(r.affected>0||r.released>0){
     const first=fieldSessionAffected+fieldSessionReleased===0;fieldSessionAffected+=r.affected;fieldSessionReleased+=r.released;
     if(bind){
      if(first||heldDuration-lastFieldSound>=.65){lastFieldSound=heldDuration;c.emit(first?'bindAcquire':'bindHold',target.point,target.direction);cue('field',3,target.point,target.direction,rad,strength,r.affected);}
     }else{
      announceStasis(target.point,r.affected);
      if(first||heldDuration-lastFieldSound>=.35){lastFieldSound=heldDuration;impact('stasis',target.point,rad,.36);}
     }
    }
   }
   if(!freecast&&seconds>=info().full)release();
  }
 }
 function resolveBolt(id:number,point:T.Vector3|null,released:number){
  if(lastCast?.slot===1&&lastCast.boltId===id){lastCast.pending=false;lastCast.targetHit=!!point;lastCast.target=point?.toArray()??null;lastCast.released=count(released);}
 }
 function resolveRedirect(point:T.Vector3|null,released:number,id=redirected,affected=0){
  if(point)redirectHits++;localReleased+=count(released);
  // Several redirections can overlap in freecast. Resolve only the record
  // of the shot that actually hit or expired.
  if(lastCast?.slot!==4||!lastCast.pending||lastCast.redirectId!==id)return;
  lastCast.pending=false;lastCast.targetHit=!!point;lastCast.target=point?.toArray()??null;
  lastCast.released=count(released);lastCast.affected+=count(affected);
  if(!active)notice(point?'hit':'miss');
 }
 function recordBotShot(){botShots++;}
 function resolveBot(point:T.Vector3|null,released:number){if(point)botHits++;botReleased+=count(released);localReleased+=count(released);}
 function reset(){
  cancel();notice('idle');absorptionSpent=false;drained=boosted=burstHits=deflected=0;channel=null;guardBroken=false;channelReason='';directed=false;load=throws=shadeHits=stoppedShades=0;selected=1;casts=localReleased=fieldAffected=fieldReleased=fieldBursts=fieldSteps=affectedNow=absorbed=redirected=redirectHits=intercepted=barrierBlocks=stasisAffected=stasisBodiesNow=stasisActors=stasisProjectiles=commands=botShots=botHits=botReleased=groundChanged=groundDepth=surgeContacts=storedEnergy=0;
  cds.fill(0);castCounts.fill(0);lastCast=null;
 }
 function state(){const ally=c.ally();return {mode:'doom-world' as const,freecast,powerCount:DOOM_POWERS.length,enabled:true,selected,name:info().name,id:info().id,active,progress:active?progress():0,seconds,energy:c.energy(),
   cooldown:cooldown(),cooldowns:freecast?cds.map(()=>0):[c.bolt.cooldown(),...cds.slice(1)],opponentEnabled:c.opponentEnabled(),fieldAvailable:!!c.applyWorldField,terrainAvailable:!!c.deformGround,
   drained,channel:channel?.toArray()??null,channelReason,boosted,burstHits,deflected,armorReady:c.armorReady(),directed,load,throws,shadeHits,stoppedShades,shades:wave?.shades.filter(s=>!s.stopped).map(s=>s.pos.toArray())??[],fieldAffected,fieldReleased,fieldBursts,fieldSteps,affectedNow,released:localReleased+c.bolt.state().released,casts,castsByPower:[...castCounts],
   absorptionOpen:shieldMode()==='absorption',redirectStatus,
   absorbed,storedEnergy,redirected,redirectHits,intercepted,barrierBlocks,stasisAffected,stasisBodiesNow,stasisActors,stasisProjectiles,commands,
   allyEnabled:ally.enabled,allyStatus:ally.status,allyPosition:ally.position,botShots,botHits,botReleased,groundChanged,groundDepth,surgeContacts,
   stasisPreview:previewReady()&&previewAim?{point:previewAim.point.toArray(),hit:previewAim.hit,radius:STASIS_FIELD_RADIUS}:null as StasisAimPreview|null,
   target:target?.point.toArray()??null,targetHit:target?.hit??false,lastCast:lastCast?{...lastCast,target:lastCast.target?.slice()??null}:null};
 }
 return {select,begin,release,cancel,update,reset,state,channel:()=>channel??undefined,swarm:()=>wave?.shades.filter(s=>!s.stopped)??[],adjustGrip(delta:number){carryDistance=clamp(carryDistance+delta,4.8,16)},toggleThrow(){if(active&&selected===3)directed=!directed;},shieldMode,intercept,isStasisAt,recordStasisActor,recordStasisProjectile,resolveBolt,resolveRedirect,recordBotShot,resolveBot,
  draining:()=>!freecast&&active&&(selected===1||[2,3,4,6,9].includes(selected)&&seconds<info().full&&(selected!==4||!absorptionSpent)),
  targetVisual:()=>active&&target?{slot:selected,target,progress:progress()}:null
 };
}
export type DoomPowerState=ReturnType<ReturnType<typeof createDoomPowers>['state']>;

