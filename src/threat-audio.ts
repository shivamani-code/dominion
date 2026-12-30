import type {BeamListener} from './beam-sound';
type V={x:number;y:number;z:number};
type WarningFrame={id:string;kind:'charge'|'shot';point:V;urgency:number};
type Kind='lock'|'urgent'|'armor';
const clamp=(x:number,a=0,b=1)=>Math.min(b,Math.max(a,x)),hz=24000,norm=(v:V)=>Math.hypot(v.x,v.y,v.z),valid=(v:V|undefined)=>!!v&&Number.isFinite(v.x+v.y+v.z);
const rng=(seed:number)=>{let s=seed||1;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296}};
/** Three original non-musical alert/physical armor sound textures. These
 * have no borrowed recognisable cues, notes, sequence or track. */
export function threatTexture(kind:Kind,variant=0){
 const duration=kind==='armor'?.48:kind==='urgent'?.22:.31,a=new Float32Array(Math.ceil(duration*hz)),rand=rng(8762+variant*98217+(kind==='armor'?218993:kind==='urgent'?71549:37631));
 const decay=(f:number)=>1-Math.exp(-2*Math.PI*f/hz),loA=decay(120),mA=decay(1250),hiA=decay(3800);
 let low=0,mid=0,hi=0,peak=0,phase=0,noiseHold=0;
 const armor=kind==='armor',ring1=armor?568+rand()*98:1550+rand()*270,ring2=armor?ring1*2.4184:ring1*1.861;
 const poles=[ring1,ring2].map((f,i)=>{const p=Math.exp(-1/((armor?.061:.027)*hz/(1+.63*i)));return{a:2*p*Math.cos(2*Math.PI*f/hz),b:p*p,x:0,y:0,g:i?.027:.04}});
 for(let i=0;i<a.length;i++){
   const t=i/hz,w=rand()*2-1;low+=(w-low)*loA;mid+=(w-mid)*mA;hi+=(w-hi)*hiA;
   const attack=(1-Math.exp(-t/(armor?.0018:.008))),hit=attack*Math.exp(-t/(armor?.034:.058));
   if(rand()<.012)noiseHold=(rand()*2-1);else noiseHold*=.985;
   let metal=0;for(const r of poles){const x=r.a*r.x-r.b*r.y+w*r.g*hit;r.y=r.x;r.x=x;metal+=x}
   const delay=Math.max(0,t-(armor?.024:.075)),response=(1-Math.exp(-delay/.006))*Math.exp(-delay/(armor?.075:.055));
   phase+=2*Math.PI*(armor?56*(1+.46*Math.exp(-t/.021)):84+64*t/duration)/hz;
   const grit=(hi-mid)*2.9+(w-hi)*.35;
   const body=armor?(low*4.0+Math.sin(phase)*.36)*hit+(mid-low)*.8*response:low*1.9*hit;
   const strike=armor?(grit*.9)*hit+metal*.62*response:(mid-low)*1.7*hit+grit*(.45+noiseHold*.36)*response+metal*.16;
   // The warning is a brief noisy coil breath and release, not a pitched
   // siren tune. Damage is an asymmetric plate and body thump.
   const release=armor?noiseHold*grit*.3*Math.exp(-delay/.14)*response:(hi-mid)*1.1*response;
   a[i]=Math.tanh((body+strike+release)*1.55)*Math.min(1,(duration-t)/.023);
   peak=Math.max(peak,Math.abs(a[i]));
 }
 const gain=.87/Math.max(.001,peak);for(let i=0;i<a.length;i++)a[i]*=gain;a[0]=a[a.length-1]=0;
 return a;
}
export function createThreatAudio(){
 let ctx:AudioContext|undefined,seq=0,lastWarning=-10,lastHit=-10,lastKind:Kind|null=null,playedHits=0,playedWarnings=0,peak=0,ignored=0,lastPan=0,lastGain=0;
 const voices=new Map<AudioBufferSourceNode,{kind:Kind;gain:GainNode}>(),cache=new Map<string,AudioBuffer>(),seen=new Map<string,{stage:number,t:number}>();
 function stop(warningsOnly=false){
   for(const [s,v] of [...voices]){if(warningsOnly&&v.kind==='armor')continue;try{s.stop()}catch{}voices.delete(s)}
   seen.clear();lastWarning=-10;if(!warningsOnly)lastHit=-10;
 }
 function prep(c:AudioContext){if(ctx!==c){stop();ctx=c;cache.clear()}}
 function play(c:AudioContext,master:GainNode,kind:Kind,gain:number,pan:number){
   if(c.state!=='running'||gain<.018||voices.size>=6){ignored++;return false}
   if(kind!=='armor'&&[...voices.values()].filter(v=>v.kind!=='armor').length>=2){ignored++;return false}
   const variant=seq++%4,key=kind+':'+variant;
   let b=cache.get(key);if(!b){const a=threatTexture(kind,variant);b=c.createBuffer(1,a.length,hz);b.copyToChannel(a,0);cache.set(key,b)}
   const source=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain(),p=c.createStereoPanner();
   source.buffer=b;source.playbackRate.value=1+(variant-1.5)*.026;f.type='lowpass';f.frequency.value=kind==='armor'?8900:5100;f.Q.value=.5;g.gain.value=gain;p.pan.value=pan;
   source.connect(f).connect(g).connect(p).connect(master);voices.set(source,{kind,gain:g});source.onended=()=>{voices.delete(source);source.disconnect();f.disconnect();g.disconnect();p.disconnect()};
   source.start(c.currentTime);lastKind=kind;lastPan=pan;lastGain=gain;peak=Math.max(peak,voices.size);kind==='armor'?playedHits++:playedWarnings++;return true;
 }
 function armorHit(c:AudioContext|undefined,m:GainNode|undefined,loss:number,point:V,incoming:V|undefined,listener:BeamListener,enabled:boolean){
   if(!enabled||!c||!m||!valid(point)||!Number.isFinite(loss)||loss<=0)return false;
   prep(c);const now=c.currentTime;if(now-lastHit<.075){ignored++;return false;}
   const len=valid(incoming)?norm(incoming!):0;
   const pan=len>.001?clamp(-(incoming!.x*listener.right.x+incoming!.y*listener.right.y+incoming!.z*listener.right.z)/len,-.82,.82):0;
   const gain=clamp(.38+.78*Math.sqrt(loss/38),.38,1.05);
   const accepted=play(c,m,'armor',gain,pan);if(accepted)lastHit=now;return accepted;
 }
 function update(c:AudioContext|undefined,m:GainNode|undefined,w:WarningFrame|undefined,listener:BeamListener,enabled:boolean){
   if(!enabled||!c||!m||c.state!=='running'){if(voices.size||seen.size)stop();return}
   prep(c);if(!w||!w.id||!valid(w.point)||!Number.isFinite(w.urgency))return;
   const now=c.currentTime,old=seen.get(w.id),past=old&&now-old.t<1.65?old.stage:0;
   const stage=w.kind==='shot'||w.urgency>.70?2:w.urgency>.31?1:0;
   if(old)old.t=now;
   if(stage<=past||now-lastWarning<.27)return;
   if(seen.size>=24)seen.delete(seen.keys().next().value!);
   const delta={x:w.point.x-listener.position.x,y:w.point.y-listener.position.y,z:w.point.z-listener.position.z},d=norm(delta),range=w.kind==='shot'?14:24;
   const pan=clamp((delta.x*listener.right.x+delta.y*listener.right.y+delta.z*listener.right.z)/Math.max(1,d),-.89,.89);
   const gain=(stage===2?.41:.27)/(1+(d/range)**2);
   // Off-screen charging and approaching warnings are spatial, small and
   // rate-limited so they cannot drone under every frame of sustained aim.
   if(play(c,m,stage===2?'urgent':'lock',gain,pan)){lastWarning=now;seen.set(w.id,{stage,t:now})}
 }
 return {update,armorHit,stop,stats:()=>({playedHits,playedWarnings,ignored,peak,playing:voices.size,lastKind,lastPan,lastGain})};
}
