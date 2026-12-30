import {enemyTypes,enemyCues,enemyProfile,enemyAerial,enClamp,enRate,synthesizeEnemyCue,enemyAirLoop} from './roster-samples.ts';
export {synthesizeEnemyCue,synthesizeEnemyArrival,enemyAirLoop} from './roster-samples.ts';
import {createStreetAudio} from './street-audio.ts';
import type {Alarm} from './battle-pressure.ts';
import {createBattleContactSound} from './battle-contact-sound.ts';
import {createFlightAccent} from './flight-accent.ts';
import {createThreatAudio} from './threat-audio.ts';
import type {ThreatSoundFrame} from './threat-feedback.ts';
import {createTerrainContactSound} from './terrain-contact-sound.ts';
import {createArmorContactSound} from './armor-contact-sound.ts';
import type {PlayerContact} from './player';
import type {DestructionImpact} from './impact-fx';
import {createDestructionAudio} from './destruction-sound.ts';
import {createBeamAudio} from './beam-sound';
import {createManipulationAudio,type LiveManipulation} from './manipulation-sound';
import {createEnergyChainAudio,type ResourceSoundFrame} from './energy-chain-sound';
import type {BeamListener} from './beam-sound';
import {createTechnicalFoley} from './technical-sound.ts';
import {createCityWarningSound} from './city-warning-sound';
import {createMotionSoundscape,type SoundscapeMotion,type MovingCarSoundSource} from './motion-soundscape';
import {createVehicleDamageSound,type VehicleDamageSoundEvent} from './vehicle-damage-sound';
import type {CityWarning} from './city-reaction';

export type EnemyAudioClass='soldier'|'robot'|'mech'|'tank'|'drone'|'heavyDrone'|'gunship';
export type EnemyAudioCue='step'|'fire'|'hit'|'defeat'|'crash'|'arrival';
type EnemyPoint=BeamListener['position'];
export type EnemyAmbienceUnit={id:string;archetype:EnemyAudioClass;position:EnemyPoint;speed:number;hp:number;airborne:boolean;frozen?:boolean;explicitSteps?:boolean;charge?:number};
const enValid=(v:EnemyPoint|undefined)=>!!v&&Number.isFinite(v.x+v.y+v.z);
export function createEnemyRosterAudio(prepared?:Map<string,Float32Array<ArrayBuffer>>){
 type Voice={source:AudioBufferSourceNode;gain:GainNode;filter:BiquadFilterNode;panner:StereoPannerNode;id:string;loop:boolean};
 let ctx:AudioContext|undefined,debt=.12,seq=0,lastWarn=0,played=0,dropped=0,starts=0,stops=0,peak=0,airPeak=0,lastArrival=-10,arrivalsQueued=0,arrivalsPlayed=0,arrivalsCombined=0,lastCue:EnemyAudioCue|null=null,lastArchetype:EnemyAudioClass|null=null,lastPan=0,lastGain=0;
 const clips=new Map<string,AudioBuffer>(),ones=new Set<Voice>(),air=new Map<string,Voice>(),recent=new Map<string,number>();
 const deploymentIds=new Set<string>(),arrivals=new Map<string,{role:EnemyAudioClass;id:string;point:EnemyPoint;strength:number;at:number}>();
 const counts:Record<EnemyAudioClass,number>={soldier:0,robot:0,mech:0,tank:0,drone:0,heavyDrone:0,gunship:0};
 // Actual displacement cadence supports ground actors without animation
 // callbacks. A controller can emit explicit planted steps; same-id cue
 // debounce prevents duplicate steps. No movement from held input.
 const gait=new Map<string,{p:EnemyPoint;travel:number;at:number;lastStep:number}>();
 function close(v:Voice){try{v.source.stop()}catch{}for(const n of [v.source,v.gain,v.filter,v.panner])try{n.disconnect()}catch{}}
 function stop(){for(const v of ones)close(v);ones.clear();for(const v of air.values())close(v);air.clear();recent.clear();gait.clear();arrivals.clear();lastArrival=-10;debt=.12;}
 function prepare(c:AudioContext){if(ctx!==c){stop();deploymentIds.clear();clips.clear();ctx=c}}
 function spatial(point:EnemyPoint,l:BeamListener,range:number){const dx=point.x-l.position.x,dy=point.y-l.position.y,dz=point.z-l.position.z,d=Math.hypot(dx,dy,dz);return{d,pan:enClamp((dx*l.right.x+dy*l.right.y+dz*l.right.z)/Math.max(1,d),-.92,.92),factor:1/(1+(d/range)**2)}}
 function buffer(c:AudioContext,key:string,sample:()=>Float32Array<ArrayBuffer>){
  let b=clips.get(key);
  if(!b){
   const a=prepared?.get(key)??sample();
   b=c.createBuffer(1,a.length,enRate);b.copyToChannel(a,0);
   clips.set(key,b);prepared?.delete(key)
  }
  return b
 }
 function nodes(c:AudioContext,m:GainNode,key:string,b:AudioBuffer,loop:boolean,pan:number,gain:number,cutoff:number,rate:number):Voice{
   const source=c.createBufferSource(),g=c.createGain(),p=c.createStereoPanner(),f=c.createBiquadFilter();source.buffer=b;source.loop=loop;source.playbackRate.value=rate;g.gain.value=gain;p.pan.value=pan;f.type='lowpass';f.frequency.value=cutoff;f.Q.value=.55;
   source.connect(f).connect(g).connect(p).connect(m);
   return {source,gain:g,filter:f,panner:p,id:key,loop};
 }
 function cue(c:AudioContext|undefined,m:GainNode|undefined,kind:EnemyAudioCue,archetype:EnemyAudioClass,id:string,point:EnemyPoint,l:BeamListener,strength:number,enabled:boolean){
  if(!enabled||!c||!m||c.state!=='running'||!enemyTypes.includes(archetype)||!enemyCues.includes(kind)||!id||!enValid(point)||!Number.isFinite(strength)||strength<=0)return false;
  if(kind==='step'&&enemyAerial(archetype))return false;
  prepare(c);const now=c.currentTime,[mass,, ,range]=enemyProfile[archetype],s=spatial(point,l,range*(kind==='step'?.64:kind==='crash'?1.25:1));
  if(!Number.isFinite(s.d)||s.d>range*3.0)return false;
  const key=kind+':'+archetype+':'+id,t=recent.get(key),gap=kind==='step'?.19:kind==='hit'?.14:kind==='fire'?.12:kind==='defeat'||kind==='arrival'?1.4:.55;
  if(t!==undefined&&now-t<gap||ones.size>=6||ones.size>=4&&(kind==='step'||kind==='arrival')||kind==='arrival'&&[...ones].some(v=>v.id.startsWith('arrival:'))){dropped++;return false}
  const base=kind==='arrival'?.23+.16*mass:kind==='step'?.23+.31*mass:kind==='fire'?.62+.30*mass:kind==='hit'?.60+.24*mass:kind==='defeat'?.62+.38*mass:.86+.38*mass,
    gain=base*s.factor*(.54+.46*enClamp(strength));if(gain<.019)return false;
  const i=seq++%4,clip=buffer(c,archetype+':'+kind+':'+i,()=>synthesizeEnemyCue(archetype,kind,i)),
    a=nodes(c,m,key,clip,false,s.pan,gain,enClamp(10800/(1+s.d*.044),720,10800),1+(i-1.5)*.031);
  ones.add(a);a.source.onended=()=>{ones.delete(a);for(const o of [a.source,a.gain,a.filter,a.panner])try{o.disconnect()}catch{}};a.source.start(now);
  if(recent.size>=96)recent.delete(recent.keys().next().value!);recent.set(key,now);counts[archetype]++;played++;peak=Math.max(peak,ones.size);lastCue=kind;lastArchetype=archetype;lastPan=s.pan;lastGain=gain;return true;
 }
 function queueArrival(c:AudioContext|undefined,m:GainNode|undefined,role:EnemyAudioClass,id:string,point:EnemyPoint,l:BeamListener,strength:number,enabled:boolean){
   if(!enabled||!c||!m||c.state!=='running'||!enemyTypes.includes(role)||!id||!enValid(point)||!Number.isFinite(strength)||strength<=0)return false;
   prepare(c);if(deploymentIds.has(id))return false;
   const range=enemyProfile[role][3],s=spatial(point,l,range);if(s.d>range*2.5)return false;
   if(deploymentIds.size>=256)deploymentIds.delete(deploymentIds.values().next().value!);deploymentIds.add(id);
   if(arrivals.size>=16){arrivals.delete(arrivals.keys().next().value!);arrivalsCombined++}
   arrivals.set(id,{role,id,point:{x:point.x,y:point.y,z:point.z},strength:enClamp(strength),at:c.currentTime});arrivalsQueued++;return true;
 }
 function update(c:AudioContext|undefined,m:GainNode|undefined,dt:number,units:readonly EnemyAmbienceUnit[],l:BeamListener,enabled:boolean){
   if(!enabled||!c||!m||c.state!=='running'){if(ones.size||air.size||gait.size||arrivals.size)stop();return}
   prepare(c);debt+=enClamp(Number.isFinite(dt)?dt:0,0,.15);if(debt<.10)return;const elapsed=debt;debt=0;
   const now=c.currentTime;
   for(const [id,p] of arrivals)if(now-p.at>.57){arrivals.delete(id);arrivalsCombined++}
   if(arrivals.size&&now-lastArrival>=.45){
     // A wing deployment often places many units on the same tick. Play
     // one representative audible arrival with the strongest local weight;
     // never a chorus of overlapping arrivals or queued stale warnings.
     let best:{role:EnemyAudioClass;id:string;point:EnemyPoint;strength:number;at:number}|undefined;let score=-1;
     for(const p of arrivals.values()){const [mass,,,range]=enemyProfile[p.role],s=spatial(p.point,l,range);const weight=(.58+.42*mass)*s.factor*p.strength;if(weight>score){score=weight;best=p}}
     if(best&&cue(c,m,'arrival',best.role,best.id,best.point,l,best.strength,true)){arrivalsPlayed++;lastArrival=now;arrivalsCombined+=Math.max(0,arrivals.size-1);arrivals.clear()}
   }
   const choices:{unit:EnemyAmbienceUnit;score:number;pan:number;gain:number;cut:number;rate:number}[]=[],seen=new Set<string>();
   for(const u of units){if(!u.id||!enemyTypes.includes(u.archetype)||!enValid(u.position)||!Number.isFinite(u.hp+u.speed)||u.hp<=0||u.frozen)continue;
    const [mass,, ,range]=enemyProfile[u.archetype];if(u.airborne&&enemyAerial(u.archetype)){
     const s=spatial(u.position,l,range);if(s.d>range*2.0)continue;const speed=enClamp(u.speed/9),charge=Number.isFinite(u.charge)&&mass>.7?enClamp(u.charge!):0,gain=(.085+.22*mass)*s.factor*(.77+.23*speed)*(.98+.23*charge);
     if(gain<.012)continue;choices.push({unit:u,score:gain*(air.has(u.id)?1.15:1),gain,pan:s.pan,cut:enClamp((u.archetype==='drone'?4700:u.archetype==='heavyDrone'?2650:1500)/(1+s.d*.036)*(1-.24*charge),420,4800),rate:.91+speed*.21-.075*charge});continue
    }
    if(enemyAerial(u.archetype)||u.airborne||u.explicitSteps)continue;seen.add(u.id);
    const old=gait.get(u.id),pos={x:u.position.x,y:u.position.y,z:u.position.z};
    if(!old){if(gait.size<72)gait.set(u.id,{p:pos,travel:0,at:now,lastStep:now});continue}
    const dist=Math.hypot(pos.x-old.p.x,pos.z-old.p.z);old.p=pos;old.at=now;
    if(u.speed<.24||dist<.018||dist>Math.max(2.6,elapsed*18)){old.travel=0;continue}
    const stride=u.archetype==='mech'?1.65:u.archetype==='robot'?.91:.69;old.travel+=dist;
    if(old.travel>=stride&&now-old.lastStep>=.26){old.travel%=stride;old.lastStep=now;cue(c,m,'step',u.archetype,u.id,u.position,l,enClamp(u.speed/4,.25,1),true)}
   }
   for(const id of gait.keys())if(!seen.has(id))gait.delete(id);
   choices.sort((a,b)=>b.score-a.score);const desired=choices.slice(0,2),ids=new Set(desired.map(p=>p.unit.id));
   for(const [id,v]of air){if(ids.has(id))continue;air.delete(id);close(v);stops++}
   for(const p of desired){let v=air.get(p.unit.id);if(!v){const a=p.unit.archetype as 'drone'|'heavyDrone'|'gunship',b=buffer(c,'air:'+a,()=>enemyAirLoop(a));v=nodes(c,m,p.unit.id,b,true,p.pan,0,p.cut,p.rate);air.set(p.unit.id,v);v.source.start(now,.19+(starts%9)*.21);starts++;airPeak=Math.max(airPeak,air.size)}
     v.gain.gain.setTargetAtTime(p.gain,now,.085);v.panner.pan.setTargetAtTime(p.pan,now,.075);v.filter.frequency.setTargetAtTime(p.cut,now,.10);v.source.playbackRate.setTargetAtTime(p.rate,now,.11);
   }
 }
 return {cue,queueArrival,update,stop,reset(){stop();deploymentIds.clear();},stats:()=>({arrivalsQueued,arrivalsPlayed,arrivalsCombined,pendingArrivals:arrivals.size,played,dropped,peak,airPeak,playing:ones.size,aerial:air.size,starts,stops,lastCue,lastArchetype,lastPan,lastGain,counts:{...counts},groundedTracked:gait.size})};
}

/** Original synthesized, non-musical spell and collision sounds. No samples or music. */
export function createSound() {
 const street=createStreetAudio();let volume=.83;
 let ctx:AudioContext|undefined,master:GainNode|undefined,noise:AudioBuffer|undefined;
 const beamAudio=createBeamAudio(),manipulationAudio=createManipulationAudio();
 const resourceAudio=createEnergyChainAudio();
 const technicalFoley=createTechnicalFoley(),destructionAudio=createDestructionAudio();
 const prepared=new Map<string,Float32Array<ArrayBuffer>>();
 if(typeof Worker!=='undefined'&&new URLSearchParams(location.search).get('harbour')==='1'){
  try{destructionAudio.prime(new Worker(new URL('./destruction-cache.worker.ts',import.meta.url),{type:'module'}),prepared)}
  catch{/* Synchronous sample cache remains available. */}
 }
 const cityWarningAudio=createCityWarningSound(),vehicleDamageAudio=createVehicleDamageSound(prepared),soundscape=createMotionSoundscape();
 let enabled=new URLSearchParams(location.search).get('mute')!=='1',last=-1,lastContact=-1,lastImpact=-1,lastGravity=-1;
 const boots=createArmorContactSound(),terrainAudio=createTerrainContactSound(),threatAudio=createThreatAudio(),flightAccent=createFlightAccent(),battleContact=createBattleContactSound(),enemyRosterAudio=createEnemyRosterAudio(prepared);let flightClock=0;let ear:BeamListener|undefined;
 const init=()=>{
   if(!enabled)return;
   try{
    if(!ctx){
      ctx=new AudioContext();master=ctx.createGain();master.gain.value=.17*volume;
      if(typeof ctx.createDynamicsCompressor==='function'){
        const limiter=ctx.createDynamicsCompressor();
        limiter.threshold.value=-8;limiter.knee.value=7;limiter.ratio.value=8;limiter.attack.value=.006;limiter.release.value=.24;
        master.connect(limiter);limiter.connect(ctx.destination);
      }else master.connect(ctx.destination);
      noise=ctx.createBuffer(1,Math.round(ctx.sampleRate*.75),ctx.sampleRate);
      const data=noise.getChannelData(0);let n=0;for(let i=0;i<data.length;i++){n=(n+.07*(Math.random()*2-1))*.95;data[i]=n*3;}
    }
    if(ctx.state==='suspended')void ctx.resume().catch(()=>{});
   }catch{/* sound optional */}
 };
 function tone(now:number,from:number,to:number,duration:number,amp:number,type:OscillatorType='sine'){
   if(!ctx||!master)return;
   const o=ctx.createOscillator(),g=ctx.createGain();
   o.type=type;o.frequency.setValueAtTime(from,now);o.frequency.exponentialRampToValueAtTime(to,now+duration);
   g.gain.setValueAtTime(.0001,now);g.gain.exponentialRampToValueAtTime(amp,now+.012);g.gain.exponentialRampToValueAtTime(.0001,now+duration);
   o.connect(g);g.connect(master);o.start(now);o.stop(now+duration+.01);
   o.onended=()=>{o.disconnect();g.disconnect()};
 }
 function burst(now:number,hz:number,duration:number,amp:number){
   if(!ctx||!master||!noise)return;
   const s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();
   s.buffer=noise;f.type='bandpass';f.frequency.value=hz;f.Q.value=.7;
   g.gain.setValueAtTime(.0001,now);g.gain.exponentialRampToValueAtTime(amp,now+.006);g.gain.exponentialRampToValueAtTime(.0001,now+duration);
   s.connect(f);f.connect(g);g.connect(master);s.start(now);s.stop(now+duration);
   s.onended=()=>{s.disconnect();f.disconnect();g.disconnect()};
 }
 function air(now:number,from:number,to:number,duration:number,amp:number){
   if(!ctx||!master||!noise)return;
   const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
   source.buffer=noise;filter.type='bandpass';filter.Q.value=.85;filter.frequency.setValueAtTime(from,now);
   filter.frequency.exponentialRampToValueAtTime(to,now+duration);
   gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(Math.max(.001,amp),now+.012);
   gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
   source.connect(filter);filter.connect(gain);gain.connect(master);source.start(now);source.stop(now+duration+.01);
   source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
 }
 function emit(kind:string,contact?:PlayerContact){
   if(kind==='dashTrail'||['absorbEnergy','redirectEnergy','amplifiedSorcery'].includes(kind)||!enabled||!ctx||ctx.state!=='running')return;
   const now=ctx.currentTime;
   // Foot contact has a separate gate: a footstep cannot swallow a real
   // spell impact. These are short original filtered percussion/noise tones.
   if(kind==='footstep'||kind==='landing'||kind==='dash'||kind==='takeoff'||kind==='doubleJump'){
     if((kind==='footstep'||kind==='landing')&&contact&&!contact.grounded)return;
     if(now-lastContact<.075)return;lastContact=now;
     if(kind==='dash'){air(now,270,1900,.19,.27);tone(now,99,47,.145,.15);return;}
     if(kind==='takeoff'||kind==='doubleJump'){air(now,450,1100,.15,kind==='doubleJump'?.16:.08);return;}
     if(!contact){
       if(kind==='landing'){tone(now,79,37,.16,.23);burst(now,270,.17,.28);burst(now+.012,1250,.08,.10);}
       else {tone(now,103,51,.085,.12);burst(now,430,.115,.17);burst(now+.013,1540,.07,.045);}
       return;
     }
     if(master)boots.play(ctx,master,contact,ear);
     return;
   }
   // Confirmed field samples are infrequent, separately rate-limited, and
   // intentionally much quieter than a release or structural collision.
   if(kind==='bindAcquire'||kind==='bindHold'||kind==='bindRelease'||kind==='bindThrow'){
     if(kind==='bindHold'&&now-lastGravity<.16)return;lastGravity=now;
     if(kind==='bindAcquire'){air(now,1650,115,.27,.31);burst(now+.028,310,.17,.16);tone(now,80,44,.23,.14);}
     else if(kind==='bindHold'){air(now,420,110,.16,.055);}
     else if(kind==='bindThrow'){air(now,120,2200,.22,.35);burst(now+.026,460,.23,.24);tone(now,99,39,.32,.29);burst(now+.07,190,.38,.18);}
     else{air(now,280,1320,.24,.21);burst(now,380,.16,.16);tone(now,72,32,.24,.25);}
     return;
   }
   if(kind==='gravityAcquire'||kind==='gravityPull'||kind==='gravityRelease'){
     if(kind!=='gravityRelease'&&now-lastGravity<.16)return;lastGravity=now;
     if(kind==='gravityAcquire'){air(now,1300,140,.26,.30);tone(now,91,46,.24,.18);}
     else if(kind==='gravityPull'){air(now,340,105,.20,.12);}
     else{tone(now,85,32,.34,.36);air(now,115,1800,.29,.45);burst(now+.02,420,.29,.24);}
     return;
   }
   if(now-last<.045)return;last=now;
   switch(kind){
     // Original non-musical sci-fi foley and pressure sounds, never
     // movie/recorded source audio. Distinct onset and decay by ability.
     case 'mysticBolt':air(now,1800,350,.16,.26);tone(now,150,52,.18,.20,'triangle');break;
     case 'barrierStart':air(now,400,1200,.20,.15);break;
     case 'barrierBlock':tone(now,285,125,.20,.28,'triangle');burst(now,1800,.14,.26);break;
     case 'apparitionSurge':air(now,860,105,.32,.28);tone(now,67,31,.38,.26);break;
     case 'surgeContact':burst(now,280,.24,.30);tone(now,84,32,.19,.24);break;
     case 'stasisStart':burst(now,2400,.046,.17);air(now+.014,970,190,.19,.115);tone(now+.016,178,112,.085,.075,'triangle');break;
     case 'stasisRelease':burst(now,1550,.042,.16);air(now,170,1020,.145,.105);break;
     case 'sentinelCommand':burst(now,2500,.055,.12);tone(now,240,156,.085,.10,'triangle');break;
     case 'chargeBegin':air(now,120,730,.25,.14);break;
     case 'chargeRelease':air(now,640,2300,.13,.23);tone(now,140,53,.16,.19);break;
     case 'rupture':tone(now,86,31,.35,.47);burst(now,300,.28,.33);air(now+.018,430,125,.24,.21);break;
     case 'raze':tone(now,77,29,.44,.50);air(now,1800,220,.28,.35);burst(now+.08,360,.34,.32);break;
     case 'reconstruct':air(now,1050,210,.26,.16);burst(now+.085,620,.16,.08);break;
     case 'bolt':tone(now,330,90,.17,.37,'triangle');burst(now,2100,.18,.25);break;
     case 'hit':tone(now,90,40,.14,.28);burst(now,420,.23,.44);break;
     case 'shield':tone(now,190,420,.28,.36,'sine');burst(now,1600,.22,.24);break;
     case 'pulse':tone(now,95,39,.36,.52);burst(now,350,.34,.40);break;
     case 'ultimate':tone(now,110,29,.68,.63);burst(now,270,.65,.64);tone(now+.12,420,58,.48,.15,'triangle');break;
     case 'enemyHit':tone(now,110,45,.19,.28);burst(now,550,.15,.3);break;
   }
 }
 /** Physical-impact sound is emitted only from actual solver events. */
 function emitImpact(event:DestructionImpact,listener?:BeamListener){
   if(!enabled||!ctx||ctx.state!=='running')return;
   if(listener&&destructionAudio.cue(event,listener))return;
   // Non-world and unsupported event fallback retains the original short SFX.
   if(!Number.isFinite(event.energy)||event.energy<.08)return;
   const now=ctx.currentTime;if(now-lastImpact<.075)return;lastImpact=now;
   const e=Math.min(1,Math.max(.10,event.energy)), amp=(event.kind==='contact'?.70:.36)*Math.sqrt(e);
   switch(event.material){
     case'glass':burst(now,4100,.075,.29*amp);burst(now+.016,2600,.09,.14*amp);break;
     case'metal':tone(now,210,131,.18,.22*amp,'triangle');burst(now,1500,.085,.24*amp);break;
     case'wood':tone(now,136,48,.13,.21*amp);burst(now,680,.15,.28*amp);break;
     case'soil':tone(now,88,34,.17,.22*amp);burst(now,300,.17,.28*amp);break;
     default:tone(now,92,36,.16,.24*amp);burst(now,530,.18,.32*amp);break;
   }
 }
 function updateDestruction(dt:number,listener:BeamListener,probe:((from:BeamListener['position'],dir:BeamListener['position'],len:number)=>number|undefined)|undefined,active:boolean){const audible=destructionAudio.update(ctx,master,dt,listener,probe,enabled&&active);if(audible)soundscape.foreground(audible);}
 function updateManipulation(field:LiveManipulation|undefined,listener:BeamListener){manipulationAudio.update(ctx,master,field,listener,enabled);}
 function updateBeam(beam:{start:BeamListener['position'];point:BeamListener['position'];hit:boolean;actor?:boolean;material?:string}|undefined,listener:BeamListener){
   beamAudio.update(ctx,master,beam,listener,enabled);
 }
 function updateResource(frame:ResourceSoundFrame|undefined,listener:BeamListener){resourceAudio.update(ctx,master,frame,listener,enabled)}
 function resourceCue(event:{slot:number;kind:string;point:BeamListener['position'];strength?:number;radius?:number;affected?:number;contact?:import('./bolt-contact').BoltContactIdentity},listener:BeamListener){
   if(event.slot===8&&event.kind==='deform'){const pressure=terrainAudio.play(ctx,master,event,listener,enabled);if(pressure)soundscape.foreground(pressure);return;}
   // A deform and following slot-8 impact can be the SAME committed cast.
   // The new ground-specific impulse owns that contact; do not double-burst.
   if(!terrainAudio.matches(event,ctx))resourceAudio.cue(ctx,master,event,listener,enabled);
   if(event.slot===1&&event.kind==='impact'&&event.contact?.kind==='world'&&event.contact.mode==='tap')beamAudio.surfaceCue(ctx,master,event.point,listener,event.contact.material,enabled)}
 const technical=(kind:string,position:BeamListener['position'],listener:BeamListener)=>technicalFoley.play(ctx,master,noise,kind,position,listener,enabled);
 const updateTechnical=(recall:BeamListener['position']|undefined,listener:BeamListener)=>technicalFoley.update(ctx,master,noise,recall,listener,enabled);
 const cityWarning=(warning:CityWarning,listener:BeamListener)=>cityWarningAudio.play(ctx,master,warning,listener,enabled);
 const vehicleDamage=(event:VehicleDamageSoundEvent,listener:BeamListener)=>{const played=vehicleDamageAudio.play(ctx,master,event,listener,enabled);if(played&&event.actor==='vehicle'&&event.state==='disabled'&&event.kind==='direct')beamAudio.prioritizeConfirmedTerminal(event.point);return played;};
 const updateSoundscape=(dt:number,motion:()=>SoundscapeMotion,listener:BeamListener,traffic:()=>readonly MovingCarSoundSource[],active:boolean)=>{ear=active?listener:undefined;
   if(!active||!enabled){enemyRosterAudio.stop();battleContact.stop();boots.stop();flightAccent.clear();flightClock=0;}
   else if(ctx?.state==='running'){
     flightClock+=Math.max(0,Math.min(.1,Number.isFinite(dt)?dt:0));
     if(flightClock>=.09){const s=flightAccent.step(flightClock,motion());flightClock=0;if(s){
       const t=ctx.currentTime,k=s.strength;if(s.kind==='boost'){air(t,440,1930,.23,.44*k);burst(t,300,.16,.24*k);}
       else{air(t,1600,340,.19,.37*k);burst(t+.015,190,.145,.22*k);}
     }}
   }
   soundscape.update(ctx,master,dt,motion,listener,traffic,enabled&&active)};
 const enemyCue=(kind:EnemyAudioCue,archetype:EnemyAudioClass,id:string,point:EnemyPoint,listener:BeamListener,strength=1)=>{
   if(kind==='arrival')return enemyRosterAudio.queueArrival(ctx,master,archetype,id,point,listener,strength,enabled);
   const p=enemyRosterAudio.cue(ctx,master,kind,archetype,id,point,listener,strength,enabled);if(p&&(kind==='crash'&&archetype!=='soldier'||kind==='defeat'&&(archetype==='mech'||archetype==='gunship')))soundscape.foreground(.76);return p;
 };
 const enemyArrival=(archetype:EnemyAudioClass,id:string,point:EnemyPoint,listener:BeamListener,strength=1)=>enemyRosterAudio.queueArrival(ctx,master,archetype,id,point,listener,strength,enabled);
 const updateEnemyAmbience=(dt:number,units:readonly EnemyAmbienceUnit[],listener:BeamListener,active:boolean)=>enemyRosterAudio.update(ctx,master,dt,units,listener,enabled&&active);
 const actorContact=(kind:'hostile'|'crash',point:BeamListener['position'],listener:BeamListener)=>{const p=battleContact.play(ctx,master,kind,point,listener,enabled);if(p&&kind==='crash')soundscape.foreground(.76);return p};
 const armorHit=(damage:number,point:BeamListener['position'],direction:BeamListener['position']|undefined,listener:BeamListener)=>{const played=threatAudio.armorHit(ctx,master,damage,point,direction,listener,enabled);if(played)soundscape.foreground(Math.min(1,.42+damage/35));return played};
 const updateThreatWarning=(warning:ThreatSoundFrame|undefined,listener:BeamListener,active:boolean)=>threatAudio.update(ctx,master,warning,listener,enabled&&active);
 function setVolume(value:number){
   if(!Number.isFinite(value))return;
   volume=Math.min(1,Math.max(0,value));if(ctx&&master)master.gain.setTargetAtTime(enabled?.17*volume:0,ctx.currentTime,.04);
 }
 function streets(dt:number,listener:BeamListener,active:boolean,alarm:Alarm|undefined,walkers:Parameters<typeof street.update>[6],traffic:Parameters<typeof street.update>[7],rolling?:BeamListener['position']){
   street.update(ctx,master,dt,listener,active&&enabled&&volume>0,alarm,walkers,traffic,rolling);
 }
 function heavyContact(listener:BeamListener,p:BeamListener['position'],energy:number,landed:boolean){street.mass(ctx,master,listener,p,energy,landed,enabled&&volume>0)}
 function toggle(){enabled=!enabled;if(!enabled){street.stop();enemyRosterAudio.stop();battleContact.stop();threatAudio.stop();terrainAudio.stop();boots.stop();cityWarningAudio.stop();vehicleDamageAudio.stop();soundscape.stop()};if(master&&ctx)master.gain.setTargetAtTime(enabled?.17*volume:0,ctx.currentTime,.025);if(enabled)init();else{beamAudio.stop(true);manipulationAudio.stop();resourceAudio.stop(true);technicalFoley.stop();destructionAudio.reset()}return enabled}
 if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(document.hidden)beamAudio.stop(true)});
 if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(document.hidden)manipulationAudio.stop()});
 if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(document.hidden)resourceAudio.stop(true)});
 if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(document.hidden){technicalFoley.stop();destructionAudio.reset()}});
 if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(document.hidden){street.stop();enemyRosterAudio.stop();battleContact.stop();threatAudio.stop();terrainAudio.stop();boots.stop();cityWarningAudio.stop();vehicleDamageAudio.stop();soundscape.stop()}});
 return {init,emit,emitImpact,streets,setVolume,heavyContact,updateDestruction,resetDestruction:destructionAudio.reset,destructionStats:destructionAudio.stats,toggle,updateBeam,updateManipulation,stopManipulation:manipulationAudio.stop,manipulationStats:manipulationAudio.stats,stopBeam:()=>beamAudio.stop(true),beamStats:beamAudio.stats,updateResource,resourceCue,stopResource:()=>{terrainAudio.stop();resourceAudio.stop(true)},resourceStats:()=>({...resourceAudio.stats(),groundFracture:terrainAudio.stats()}),
   technical,updateTechnical,stopTechnical:technicalFoley.stop,technicalStats:technicalFoley.stats,cityWarning,stopCityWarning:cityWarningAudio.stop,cityWarningStats:cityWarningAudio.stats,vehicleDamage,stopVehicleDamage:vehicleDamageAudio.stop,vehicleDamageStats:vehicleDamageAudio.stats,updateSoundscape,stopSoundscape:soundscape.stop,resetSoundscape:()=>{street.reset();enemyRosterAudio.reset();battleContact.stop();threatAudio.stop();flightAccent.reset();flightClock=0;soundscape.reset()},soundscapeStats:()=>({...soundscape.stats(),street:street.stats(),volume,enabled,boots:boots.stats(),threat:threatAudio.stats(),flightAccent:flightAccent.stats(),battleContact:battleContact.stats(),enemyRoster:enemyRosterAudio.stats()}),enemyCue,enemyArrival,updateEnemyAmbience,actorContact,armorHit,updateThreatWarning,enabled:()=>enabled};
}
