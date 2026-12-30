import type {BeamListener} from './beam-sound';
import type {CityDamageTransition} from './city-damage';
type V={x:number;y:number;z:number};
/** Structurally accepts the confirmed city-damage transition. No generic cast,
 * fear, brake, visual-only cue, or damage to non-vehicle actors enters here. */
export type VehicleDamageSoundEvent=CityDamageTransition;
type Kind='impact'|'disabled';
export type VehicleDamageSoundPlan={id:string;kind:Kind;point:V;gain:number;pan:number;cutoff:number;variant:number;rate:number;time:number};
const clamp=(x:number,a=0,b=1)=>Math.max(a,Math.min(b,x));
const finite=(p:V)=>!!p&&Number.isFinite(p.x+p.y+p.z);
const rnd=(seed:number)=>{let s=seed|0||1;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296}};
const hash=(v:string)=>{let h=2166136261;for(let i=0;i<v.length;i++)h=Math.imul(h^v.charCodeAt(i),16777619);return h>>>0;};
export const VEHICLE_VOICE_CAP=4;
export const VEHICLE_HIT_INTERVAL=.16;
export const VEHICLE_MAX_DISTANCE=80;
export const VEHICLE_SAMPLE_RATE=24000;
export function vehicleDamageBusLimit(x:number){return Math.tanh(clamp(x,-1,1)*2.05)*.89;}
/** Contact history only remembers actual accepted damage. Coalesce held casts
 * by actor, and reserve the terminal one-shot for the real disabled transition.
 * Disabled audio is never called from a damaged vehicle's animation timer. */
export function createVehicleDamagePlanner(){
 const recent=new Map<string,{hp:number;time:number;key:string;disabled:boolean}>();
 let received=0,valid=0,impact=0,disabled=0,far=0,coalesced=0,rejected=0,duplicates=0;
 function plan(e:VehicleDamageSoundEvent,l:BeamListener,now:number):VehicleDamageSoundPlan|undefined{
   received++;
   if(!e||e.actor!=='vehicle'||!e.id||typeof e.sequence!=='string'||!e.sequence.trim()||!finite(e.point)||!finite(l.position)||!finite(l.right)||!Number.isFinite(now)||!Number.isFinite(e.hp)||e.hp<0||e.hp>100||!Number.isFinite(e.damage)||e.damage<=0||!Number.isFinite(e.strength)||e.strength<=0||e.strength>1.00001||!['direct','area','debris'].includes(e.kind)||!['hit','damaged','disabled'].includes(e.state)||e.previousState==='disabled'||(e.state==='disabled'?e.hp!==0:e.hp===0)){rejected++;return;}
   const terminal=e.state==='disabled',previous=recent.get(e.id),key=e.sequence;
   if(previous&&(previous.disabled||previous.key===key||e.hp>=previous.hp)){duplicates++;return;}
   valid++;
   while(recent.size>=128&&!recent.has(e.id))recent.delete(recent.keys().next().value!);
   const oldTime=previous?.time??-Infinity;
   const row={hp:e.hp,time:oldTime,key,disabled:terminal};recent.set(e.id,row);
   const dx=e.point.x-l.position.x,dy=e.point.y-l.position.y,dz=e.point.z-l.position.z,d=Math.hypot(dx,dy,dz);
   if(d>VEHICLE_MAX_DISTANCE){far++;return;}
   if(!terminal&&now-oldTime<VEHICLE_HIT_INTERVAL){coalesced++;return;}
   row.time=now;
   const variant=hash(e.id+'|'+key)%3;
   // Only the confirmed one-time disabled transition gets slightly more
   // readable body. Preserve real distance falloff, cutoff, and normal hits.
   const severity=clamp(e.strength,.10,1),attenuation=1/(1+(d/(terminal?17:13))**1.6);
   const gain=terminal?1.03*(.67+.33*Math.sqrt(severity))*attenuation:.68*(.54+.46*Math.sqrt(severity))*attenuation;
   const pan=clamp((dx*l.right.x+dy*l.right.y+dz*l.right.z)/Math.max(3,d),-.93,.93);
   const cutoff=clamp(9700/(1+d/13),1050,9700);
   const p:VehicleDamageSoundPlan={id:e.id,kind:terminal?'disabled':'impact',point:{...e.point},gain,pan,cutoff,variant,rate:.94+variant*.06,time:now};
   if(terminal)disabled++;else impact++;
   return p;
 }
 function reset(){recent.clear();received=valid=impact=disabled=far=coalesced=rejected=duplicates=0;}
 return{plan,reset,stats:()=>({received,valid,impact,disabled,far,coalesced,rejected,duplicates,tracked:recent.size})};
}
/** Authored abstract non-musical game foley. No external samples, soundtrack,
 * human screams, weapon recordings or real-world detonation simulation. The
 * disabled cue has a single finite noisy body and mechanical settling tail. */
export function synthesizeVehicleDamage(kind:Kind,variant:number,sampleRate=VEHICLE_SAMPLE_RATE){
 const major=kind==='disabled',duration=major?1.17:.38,random=rnd(19373+(variant%3)*1729+(major?3181:0));
 const n=Math.ceil(duration*sampleRate),out=new Float32Array(n);
 const decay=(t:number,at:number,len:number)=>t<at?0:Math.min(1,(t-at)/.003)*Math.exp(-(t-at)/len);
 const events=major?[.018,.048,.095,.16,.245,.34,.48,.66,.87]:[.021,.071,.13,.19];
 const taps=events.map((at,j)=>({at,weight:(1-j/events.length)*(.35+.65*random()),pitch:430+random()*1300,phase:random()*6.28}));
 const wobble=1+(variant-1)*.048;
 let slow=0,mid=0,high=0,noise=0,peak=0;
 for(let i=0;i<n;i++){
   const t=i/sampleRate,r=random()*2-1;
   slow+=.035*(r-slow);mid+=.21*(r-mid);high+=.64*(r-high);noise+=.12*(r-noise);
   const low=(slow*2.9+.24*Math.sin((t*59-9*t*t)*wobble*6.283))*decay(t,0,major?.20:.084);
   const crack=(r*.28+(high-mid)*.8)*decay(t,.001,major?.043:.023);
   let small=0;
   for(const tap of taps){if(t<tap.at)continue;const u=t-tap.at;
     const edge=decay(t,tap.at,major?.039:.024),metal=Math.sin(u*tap.pitch*wobble*6.283+tap.phase)+.42*Math.sin(u*tap.pitch*1.517*6.283+tap.phase*.6);
     small+=(.22*metal+.42*(r-mid))*edge*tap.weight;
   }
   const drag=major?(noise*1.12+(mid-slow)*.64)*decay(t,.075,.29)*(1+.16*Math.sin(t*57+variant)):.12*mid*decay(t,.04,.10);
   const v=(low*(major?1.35:1)+crack+small+drag)*Math.min(1,t/.002)*Math.min(1,(duration-t)/.038);
   out[i]=v;peak=Math.max(peak,Math.abs(v));
 }
 const scale=.87/Math.max(.87,peak);for(let i=0;i<n;i++)out[i]*=scale;out[n-1]=0;
 return out;
}
/** Dedicated bounded vehicle bus. Keep structural foley and warning mix intact.
 * One disabled transition can use the reserved fourth voice. Ordinary damage
 * cannot consume it. No persistent idle hum or autonomous timed sound. */
export function createVehicleDamageSound(prepared?:Map<string,Float32Array<ArrayBuffer>>){
 const planner=createVehicleDamagePlanner(),buffers=new Map<string,AudioBuffer>();
 let context:AudioContext|undefined,master:GainNode|undefined,bus:WaveShaperNode|undefined,issued=0,voiceDrops=0,peakVoices=0,playedImpact=0,playedDisabled=0,unavailable=0,lastGain=0,lastPan=0;
 type Voice={source:AudioBufferSourceNode;gain:GainNode;filter:BiquadFilterNode;pan:StereoPannerNode;terminal:boolean};
 const voices=new Set<Voice>();
 function release(v:Voice){voices.delete(v);for(const x of [v.source,v.gain,v.filter,v.pan])try{x.disconnect()}catch{}}
 function stop(){for(const v of [...voices]){try{v.source.stop()}catch{}release(v)}planner.reset();issued=voiceDrops=peakVoices=playedImpact=playedDisabled=unavailable=lastGain=lastPan=0;}
 function prepare(c:AudioContext,m:GainNode){
   if(context===c&&master===m&&bus)return bus;
   if(context||master)stop();try{bus?.disconnect()}catch{}buffers.clear();context=c;master=m;
   bus=c.createWaveShaper();const curve=new Float32Array(1025);for(let i=0;i<curve.length;i++){const x=i/(curve.length-1)*2-1;curve[i]=vehicleDamageBusLimit(x);}
   bus.curve=curve;bus.oversample='none';bus.connect(m);return bus;
 }
 function play(c:AudioContext|undefined,m:GainNode|undefined,e:VehicleDamageSoundEvent,l:BeamListener,enabled:boolean){
   if(!enabled||!c||!m||c.state!=='running'){unavailable++;return false;}
   const out=prepare(c,m),plan=planner.plan(e,l,c.currentTime);if(!plan)return false;
   const terminal=plan.kind==='disabled';
   if(voices.size>=VEHICLE_VOICE_CAP||!terminal&&voices.size>=VEHICLE_VOICE_CAP-1){voiceDrops++;return false;}
   const key=plan.kind+':'+plan.variant;let b=buffers.get(key);
   if(!b){
    const samples=prepared?.get(key)??synthesizeVehicleDamage(plan.kind,plan.variant);
    b=c.createBuffer(1,samples.length,VEHICLE_SAMPLE_RATE);b.copyToChannel(samples,0);
    buffers.set(key,b);prepared?.delete(key)
   }
   const source=c.createBufferSource(),gain=c.createGain(),filter=c.createBiquadFilter(),pan=c.createStereoPanner();
   source.buffer=b;source.playbackRate.value=plan.rate;gain.gain.value=plan.gain;filter.type='lowpass';filter.frequency.value=plan.cutoff;filter.Q.value=.55;pan.pan.value=plan.pan;
   source.connect(filter).connect(gain).connect(pan).connect(out);
   const v={source,gain,filter,pan,terminal};voices.add(v);source.onended=()=>release(v);source.start(c.currentTime);
   issued++;if(terminal)playedDisabled++;else playedImpact++;peakVoices=Math.max(peakVoices,voices.size);lastGain=plan.gain;lastPan=plan.pan;
   return true;
 }
 return{play,stop,stats:()=>({...planner.stats(),playing:voices.size,issued,voiceDrops,peakVoices,playedImpact,playedDisabled,unavailable,lastGain,lastPan,cachedSamples:buffers.size})};
}
