import type {BeamListener} from './beam-sound';
type V={x:number;y:number;z:number};
export type SoundscapeMotion={flying:boolean;grounded:boolean;speed:number;vertical:number;dash:boolean;casting:boolean;bank?:number;wet?:number};
export type MovingCarSoundSource={id:string;point:V;speed:number;disabled:boolean;vx?:number;vz?:number};
type Kind='wind'|'rolling';
export type SoundscapePlan={id:string;kind:Kind;gain:number;pan:number;cutoff:number;rate:number;variant:number};
export const SOUNDSCAPE_MAX_VOICES=3,SOUNDSCAPE_INTERVAL=.1,SOUNDSCAPE_SAMPLE_RATE=24000,SOUNDSCAPE_BUS_CEILING=.48;
const clamp=(v:number,a=0,b=1)=>Math.max(a,Math.min(b,v)),finite=(p:V)=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
const smooth=(v:number)=>{const x=clamp(v);return x*x*(3-2*x)};
const hash=(str:string)=>{let h=2166136261;for(let i=0;i<str.length;i++)h=Math.imul(h^str.charCodeAt(i),16777619);return h>>>0;};
/** Only actual swept flight motion and real enabled moving source cars feed
 * continuous sound. A stationary hover, parked/disabled vehicle, or mere input
 * request against a collision cannot invent movement foley. No crowd voices. */
export function planSoundscape(m:SoundscapeMotion,l:BeamListener,cars:readonly MovingCarSoundSource[],retained:ReadonlySet<string>=new Set()):SoundscapePlan[]{
 if(!finite(l.position)||!finite(l.right))return [];
 const out:SoundscapePlan[]=[],duck=m.casting?.47:1;
 const speed=Number.isFinite(m.speed)&&Number.isFinite(m.vertical)?Math.min(54,Math.hypot(m.speed,m.vertical)):0;
 const wet=clamp(m.wet??0);
 if(m.flying&&!m.grounded&&speed>.38){
   const f=.58*smooth((speed-.38)/16)+.42*smooth((speed-16)/32),gain=(.09*smooth((speed-.38)/2)+.52*f)*duck*(m.dash?.62:1);
   const bank=clamp(m.bank??0,-.64,.64)*f,load=Math.abs(bank);
   if(gain>.005)out.push({id:'airflow',kind:'wind',gain,pan:-bank*.48,cutoff:420+f*3600+480*load,rate:.86+f*.34+load*.084,variant:0});
 }
 const nearby=cars.flatMap(c=>{
   if(!c.id||c.disabled||!finite(c.point)||!Number.isFinite(c.speed)||c.speed<.65)return [];
   const dx=c.point.x-l.position.x,dy=c.point.y-l.position.y,dz=c.point.z-l.position.z,d=Math.hypot(dx,dy,dz);if(d>38)return [];
   const motion=smooth((c.speed-.45)/5.2),atten=1/(1+(d/10.5)**2),gain=(.055+.49*motion)*atten*duck;
   if(gain<.008)return [];
   const pan=clamp((dx*l.right.x+dy*l.right.y+dz*l.right.z)/Math.max(2.5,d),-.94,.94),cutoff=clamp((670+motion*(2800+wet*620))/(1+d/12),330,3460+wet*410);
   // Source radial velocity only. Camera orbit never alters the pitch.
   const radial=clamp(((c.vx??0)*dx+(c.vz??0)*dz)/Math.max(d,3),-18,18);
   const pitch=343/(343+radial);
   return [{plan:{id:'car:'+c.id,kind:'rolling' as const,gain,pan,cutoff,rate:(.71+motion*.51)*pitch,variant:hash(c.id)%2},score:gain*(retained.has('car:'+c.id)?1.18:1)}];
 }).sort((a,b)=>b.score-a.score||a.plan.id.localeCompare(b.plan.id));
 for(const {plan}of nearby.slice(0,2))out.push(plan);return out;
}
export function soundscapeBusLimit(v:number){return SOUNDSCAPE_BUS_CEILING*Math.tanh(clamp(v,-1,1)*1.75);}
/** Original broadband, non-musical sound-effect textures. No protected
 * recording, melody, engine recording or song. Long noise buffers and an
 * overlapping seam avoid clicks; rate/filter represent game motion only. */
export function soundscapeLoop(kind:Kind,variant=0,sampleRate=SOUNDSCAPE_SAMPLE_RATE){
 const n=Math.round(sampleRate*4.8),fade=Math.round(sampleRate*.19),a=new Float32Array(n+fade),out=new Float32Array(n),wind=kind==='wind';
 let seed=(wind?0x19b2a2fd:0x4381aa47)^(variant*0x1ae03f),low=0,mid=0,slow=0,gust=0,grain=0,fold=0,foldPhase=0,foldSpeed=0;
 for(let i=0;i<a.length;i++){
   seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;const w=(seed>>>0)/2147483648-1;
   slow+=.012*(w-slow);low+=.047*(w-low);mid+=.21*(w-mid);gust+=.00023*(w-gust);
   if((seed>>>0)%281===0)grain=.32*Math.sign(w);grain*=.991;
   // Irregular cloth fold snaps inside the real airflow texture. Existing
   // velocity-driven gain/filter controls how much of the cloth is audible.
   // No looping melody or duplicate cape voice, and still seam-crossfaded.
   if(wind){foldSpeed+=(6.2+gust*22-foldSpeed)*.003;foldPhase+=2*Math.PI*Math.max(2,foldSpeed)/sampleRate;fold=.969*fold+(w> .96?.032:0);}
   const flutter=wind?Math.pow(Math.max(0,Math.sin(foldPhase)),5)*(.14+.26*fold)*(mid-low)*.35:0;
   const flow=wind?(low*1.9+(mid-low)*1.07+(w-mid)*.26+flutter)*(1.15+gust*4.5):slow*3.5+(low-slow)*1.42+(mid-low)*.66+(w-mid)*.125+grain*.22;
   // Soft limiting irregular noise, no periodic musical oscillator.
   a[i]=Math.tanh(flow*(wind?1.65:1.8))*.85;
 }
 for(let i=0;i<n;i++){
   const t=i<fade?smooth(i/Math.max(1,fade-1)):1;
   out[i]=i<fade?a[n+i]*(1-t)+a[i]*t:a[i];
 }
 out[n-1]=out[0];return out;
}
type Voice={id:string;kind:Kind;source:AudioBufferSourceNode;filter:BiquadFilterNode;gain:GainNode;pan:StereoPannerNode;retiring:boolean};
export function createMotionSoundscape(){
 let context:AudioContext|undefined,master:GainNode|undefined,bus:WaveShaperNode|undefined,debt=SOUNDSCAPE_INTERVAL,updates=0,starts=0,stops=0,voiceDrops=0,peakVoices=0,lastPlans:SoundscapePlan[]=[];
 let mix:GainNode|undefined,duck=0,duckAt=-10,foregroundEvents=0;
 const buffers=new Map<string,AudioBuffer>(),voices=new Set<Voice>(),active=new Map<string,Voice>();
 function disconnect(v:Voice){voices.delete(v);if(active.get(v.id)===v)active.delete(v.id);for(const n of [v.source,v.filter,v.gain,v.pan])try{n.disconnect()}catch{}}
 function stop(){duck=0;duckAt=-10;if(mix&&context){mix.gain.cancelScheduledValues?.(context.currentTime);mix.gain.value=1;}for(const v of [...voices]){try{v.source.stop()}catch{}disconnect(v);if(!v.retiring)stops++;}active.clear();lastPlans=[];debt=SOUNDSCAPE_INTERVAL;}
 function prepare(c:AudioContext,m:GainNode){if(context===c&&master===m&&bus)return bus;
   if(context||master)stop();try{bus?.disconnect();mix?.disconnect()}catch{}buffers.clear();context=c;master=m;mix=c.createGain();mix.gain.value=1;mix.connect(m);bus=c.createWaveShaper();const curve=new Float32Array(1025);for(let i=0;i<curve.length;i++)curve[i]=soundscapeBusLimit(i/(curve.length-1)*2-1);bus.curve=curve;bus.oversample='none';bus.connect(mix);return bus;}
 function getBuffer(c:AudioContext,plan:SoundscapePlan){const key=plan.kind+':'+plan.variant;let b=buffers.get(key);if(!b){const a=soundscapeLoop(plan.kind,plan.variant);b=c.createBuffer(1,a.length,SOUNDSCAPE_SAMPLE_RATE);b.copyToChannel(a,0);buffers.set(key,b)}return b;}
 function start(c:AudioContext,out:AudioNode,p:SoundscapePlan){
   if(voices.size>=SOUNDSCAPE_MAX_VOICES){voiceDrops++;return;}
   const source=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain(),pan=c.createStereoPanner();source.buffer=getBuffer(c,p);source.loop=true;source.playbackRate.value=p.rate;filter.type='lowpass';filter.frequency.value=p.cutoff;filter.Q.value=.45;gain.gain.value=0;pan.pan.value=p.pan;
   source.connect(filter).connect(gain).connect(pan).connect(out);const v={id:p.id,kind:p.kind,source,filter,gain,pan,retiring:false};voices.add(v);active.set(p.id,v);source.onended=()=>disconnect(v);source.start(c.currentTime,p.kind==='wind'?.11:(hash(p.id)%271)/100);starts++;peakVoices=Math.max(peakVoices,voices.size);return v;
 }
 function retire(v:Voice,c:AudioContext){if(v.retiring)return;v.retiring=true;active.delete(v.id);v.gain.gain.setTargetAtTime(0,c.currentTime,.021);try{v.source.stop(c.currentTime+.115)}catch{disconnect(v)}stops++;}
 function update(c:AudioContext|undefined,m:GainNode|undefined,dt:number,motion:()=>SoundscapeMotion,l:BeamListener,carSources:()=>readonly MovingCarSoundSource[],enabled:boolean){
   if(!enabled||!c||!m||c.state!=='running'){if(voices.size||lastPlans.length)stop();return;}
   debt+=clamp(Number.isFinite(dt)?dt:0,0,.2);if(debt<SOUNDSCAPE_INTERVAL)return;debt=0;
   const out=prepare(c,m),plans=planSoundscape(motion(),l,carSources(),new Set(active.keys()));lastPlans=plans;updates++;
   const desired=new Set(plans.map(p=>p.id));for(const [id,v]of active)if(!desired.has(id))retire(v,c);
   for(const p of plans){const v=active.get(p.id)??([...voices].some(x=>x.id===p.id&&x.retiring)?undefined:start(c,out,p));if(!v)continue;
     v.gain.gain.setTargetAtTime(p.gain,c.currentTime,.06);v.pan.pan.setTargetAtTime(p.pan,c.currentTime,.06);v.filter.frequency.setTargetAtTime(p.cutoff,c.currentTime,.08);v.source.playbackRate.setTargetAtTime(p.rate,c.currentTime,.10);
   }
 }
 function foreground(strength:number){
   if(!context||!mix||!voices.size||!Number.isFinite(strength)||strength<=.06)return false;
   const now=context.currentTime,level=clamp(strength),gain=mix.gain;
   const elapsed=now-duckAt,remaining=duck*Math.exp(-Math.max(0,elapsed-.11)/.17);
   if(elapsed<.10&&level<remaining*.98)return false;
   duck=Math.max(level,remaining);duckAt=now;foregroundEvents++;
   // Give the real close crash a short slot in the mix. Keep distant traffic
   // extant, and do not turn down the crash itself or the master control.
   gain.cancelScheduledValues?.(now);gain.setTargetAtTime(1-.50*duck,now,.015);
   gain.setTargetAtTime(1,now+.11,.17);return true;
 }
 function reset(){stop();updates=starts=stops=voiceDrops=peakVoices=foregroundEvents=0;}
 return{update,stop,reset,foreground,stats:()=>({foregroundEvents,foregroundDepth:context?duck*Math.exp(-Math.max(0,context.currentTime-duckAt-.11)/.17):0,updates,starts,stops,voiceDrops,peakVoices,active:active.size,playing:voices.size,retiring:voices.size-active.size,windActive:active.has('airflow'),trafficActive:[...active.keys()].filter(x=>x.startsWith('car:')).length,plans:lastPlans.map(x=>({...x})),cachedSamples:buffers.size,busCeiling:SOUNDSCAPE_BUS_CEILING})};
}
