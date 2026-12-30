// Original, non-musical electrical/pressure Foley. No sample import, melody,
// imitation of a soundtrack, external dependency or copy of reference audio.
type V={x:number;y:number;z:number};
type LiveBeam={start:V;point:V;hit:boolean;actor?:boolean;material?:string};
export type BeamListener={position:V;right:V};
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
export function beamSpatial(p:V,l:BeamListener,range:number){
 const dx=p.x-l.position.x,dy=p.y-l.position.y,dz=p.z-l.position.z,d=Math.hypot(dx,dy,dz);
 return {gain:1/(1+(d/range)**2),pan:clamp((dx*l.right.x+dy*l.right.y+dz*l.right.z)/Math.max(1,d),-.90,.90)};
}
export function beamNoiseSamples(rate:number,seconds=2.4){
 const n=Math.max(256,Math.floor(rate*seconds)),data=new Float32Array(n);
 let state=0x17c92435,low=0,slow=0,crackle=0;
 for(let i=0;i<n;i++){
   state=(Math.imul(state,1664525)+1013904223)|0;const w=(state>>>0)/2147483648-1;
   slow=slow*.994+w*.075;low=low*.91+w*.16;
   if((state>>>0)%271===0)crackle=.8*Math.sign(w);
   crackle*=.84;data[i]=clamp(w*.35+low*.70+slow*.24+crackle*.55,-1,1);
 }
 // Crossfade the loop seam, including adjacent samples.
 const edge=Math.min(Math.floor(n/4),Math.round(rate*.04));
 for(let i=0;i<edge;i++){const a=i/Math.max(1,edge-1),v=data[n-edge+i]*(1-a)+data[i]*a;data[i]=v;data[n-edge+i]=v;}
 data[n-1]=data[0];return data;
}
export function beamContactProfile(actor:boolean,material?:string){
 if(actor||material==='metal'||material==='glass')return {high:3500,end:740,low:480,tail:110,weight:.87};
 if(material==='foliage'||material==='grass'||material==='wood')return {high:2900,end:820,low:250,tail:140,weight:.62};
 return {high:2300,end:470,low:310,tail:110,weight:.85};
}
type Layer={source:AudioBufferSourceNode;filter:BiquadFilterNode;gain:GainNode};
type Voice={out:GainNode;pan:StereoPannerNode;contact:GainNode;contactPan:StereoPannerNode;loops:Layer[];lastTick:number;hit:boolean;point?:V;currentContact?:V;terminalPriorityUntil:number;nextPulse:number;hitPulses:number};
export const BEAM_TERMINAL_DUCK={duration:.22,factor:.62,matchDistance:2.5} as const;
export function createBeamAudio(){
 let voice:Voice|undefined,buffer:AudioBuffer|undefined,bufferContext:AudioContext|undefined,ctx:AudioContext|undefined,master:GainNode|undefined;
 let starts=0,stops=0,contacts=0,tapContacts=0,terminalPriorities=0;let gain=0,sourceBaseGain=0,hitGain=0,pan=0,impactPan=0;
 function buf(c:AudioContext){
   if(!buffer||bufferContext!==c){bufferContext=c;buffer=c.createBuffer(1,Math.round(c.sampleRate*2.4),c.sampleRate);buffer.copyToChannel(beamNoiseSamples(c.sampleRate),0);}
   return buffer;
 }
 function layer(c:AudioContext,b:AudioBuffer,to:AudioNode,type:BiquadFilterType,hz:number,q:number,amp:number,offset:number){
   const source=c.createBufferSource(),filter=c.createBiquadFilter(),g=c.createGain();
   source.buffer=b;source.loop=true;filter.type=type;filter.frequency.value=hz;filter.Q.value=q;g.gain.value=amp;
   source.connect(filter).connect(g).connect(to);source.start(c.currentTime,offset);
   return {source,filter,gain:g};
 }
 function transient(c:AudioContext,b:AudioBuffer,to:AudioNode,from:number,toHz:number,duration:number,amp:number,offset=.20){
   const source=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain(),now=c.currentTime;
   source.buffer=b;f.type='bandpass';f.Q.value=.76;f.frequency.setValueAtTime(from,now);f.frequency.exponentialRampToValueAtTime(toHz,now+duration);
   g.gain.setValueAtTime(.001,now);g.gain.linearRampToValueAtTime(amp,now+.008);g.gain.exponentialRampToValueAtTime(.001,now+duration);
   source.connect(f).connect(g).connect(to);source.start(now,offset);source.stop(now+duration+.01);
   source.onended=()=>{source.disconnect();f.disconnect();g.disconnect()};
 }
 function start(c:AudioContext,m:GainNode){
   const b=buf(c);ctx=c;master=m;
   const out=c.createGain(),pan=c.createStereoPanner(),contact=c.createGain(),contactPan=c.createStereoPanner(),now=c.currentTime;
   out.gain.value=0;contact.gain.value=0;out.connect(pan).connect(m);contact.connect(contactPan).connect(m);
   const loops=[
     layer(c,b,out,'bandpass',105,.86,1.25,.27),
     layer(c,b,out,'bandpass',690,.80,.80,.79),
     layer(c,b,out,'bandpass',2480,.66,.74,1.37),
     layer(c,b,contact,'bandpass',1670,.70,.73,.97),
     layer(c,b,contact,'bandpass',360,.77,.66,1.66)
   ];
   voice={out,pan,contact,contactPan,loops,lastTick:now,hit:false,terminalPriorityUntil:-1,nextPulse:0,hitPulses:0};
   // Brief charging/ignition transient above the loop; no sustained pitch.
   transient(c,b,out,240,1450,.13,1.35,.18);transient(c,b,out,1900,330,.19,1.0,.55);
   starts++;return voice;
 }
 function stop(immediate=false){
   if(!voice||!ctx||!buffer){gain=sourceBaseGain=hitGain=0;return}
   const v=voice,now=ctx.currentTime;voice=undefined;stops++;
   v.out.gain.cancelScheduledValues(now);v.contact.gain.cancelScheduledValues(now);
   v.out.gain.setTargetAtTime(0,now,immediate?.013:.055);v.contact.gain.setTargetAtTime(0,now,.027);
   if(!immediate&&master&&ctx.state==='running'){
     const tail=ctx.createGain(),tailPan=ctx.createStereoPanner();tail.gain.value=.38;tailPan.pan.value=pan;
     tail.connect(tailPan).connect(master);
     transient(ctx,buffer,tail,1100,150,.19,.67,.35);
     setTimeout(()=>{tail.disconnect();tailPan.disconnect()},260);
   }
   for(let i=0;i<v.loops.length;i++){
     const a=v.loops[i];a.source.onended=()=>{a.source.disconnect();a.filter.disconnect();a.gain.disconnect();if(i===0){v.out.disconnect();v.pan.disconnect();v.contact.disconnect();v.contactPan.disconnect();}};
     a.source.stop(now+(immediate?.08:.28));
   }
   gain=sourceBaseGain=hitGain=0;
 }
 /** Called only after the sound bus actually played an accepted terminal
  * direct vehicle cue, and matched to the current held contact. Duck only
  * the near-hand sustain, not its spatial target or any other bus. No
  * extension for duplicates, unrelated damage, or a newly starting beam. */
 function prioritizeConfirmedTerminal(point:V){
   const v=voice;if(!v||!ctx||ctx.state!=='running'||!v.hit||!v.currentContact||ctx.currentTime<v.terminalPriorityUntil||!Number.isFinite(point.x+point.y+point.z))return false;
   const p=v.currentContact;if(Math.hypot(p.x-point.x,p.y-point.y,p.z-point.z)>BEAM_TERMINAL_DUCK.matchDistance)return false;
   v.terminalPriorityUntil=ctx.currentTime+BEAM_TERMINAL_DUCK.duration;terminalPriorities++;gain=sourceBaseGain*BEAM_TERMINAL_DUCK.factor;
   v.out.gain.setTargetAtTime(gain,ctx.currentTime,.015);return true;
 }
 function update(c:AudioContext|undefined,m:GainNode|undefined,beam:LiveBeam|undefined,listener:BeamListener,enabled:boolean){
   if(!enabled||!beam||!c||!m||c.state!=='running'){stop(!enabled);return}
   const v=voice??start(c,m),now=c.currentTime,source=beamSpatial(beam.start,listener,13),impact=beamSpatial(beam.point,listener,22);
   sourceBaseGain=.83*source.gain;const prioritized=now<v.terminalPriorityUntil;gain=sourceBaseGain*(prioritized?BEAM_TERMINAL_DUCK.factor:1);pan=source.pan;hitGain=beam.hit?.84*impact.gain:0;impactPan=impact.pan;
   v.out.gain.setTargetAtTime(gain,now,prioritized?.015:.030);v.pan.pan.setTargetAtTime(pan,now,.041);
   v.contact.gain.setTargetAtTime(hitGain,now,.022);v.contactPan.pan.setTargetAtTime(impactPan,now,.043);
   if(now-v.lastTick>.034){
     // Aperiodic crackling bands with independent turbulence; it is textured
     // noise, not a musical sequence or oscillator melody.
     const mod=.67+.33*Math.random();
     v.loops[1].filter.frequency.setTargetAtTime(550+Math.random()*560,now,.055);
     v.loops[2].gain.gain.setTargetAtTime(.43+.57*mod,now,.025);
     v.loops[0].gain.gain.setTargetAtTime(1.1+.30*mod,now,.055);
     v.lastTick=now;
   }
   if(beam.hit){
     const moved=v.point?Math.hypot(beam.point.x-v.point.x,beam.point.y-v.point.y,beam.point.z-v.point.z):Infinity;
     if(!v.hit||(now>=v.nextPulse&&moved>.58)||now>=v.nextPulse){
       const material=beamContactProfile(!!beam.actor,beam.material);
       transient(c,buffer!,v.contact,material.high,material.end,.085,material.weight,.64);
       transient(c,buffer!,v.contact,material.low,material.tail,.13,.78*(material.weight/.85),.34);
       v.nextPulse=now+.10+Math.random()*.045;v.point={...beam.point};v.hitPulses++;contacts++;
     }
   }
   v.hit=beam.hit;v.currentContact=beam.hit?{...beam.point}:undefined;
 }
 function surfaceCue(c:AudioContext|undefined,m:GainNode|undefined,point:V,listener:BeamListener,material:string|undefined,enabled:boolean){
   if(!enabled||!c||!m||c.state!=='running')return;
   const spatial=beamSpatial(point,listener,15),profile=beamContactProfile(false,material),out=c.createGain(),position=c.createStereoPanner(),b=buf(c);
   out.gain.value=.36*spatial.gain;position.pan.value=spatial.pan;out.connect(position).connect(m);
   // One small dry spatial contact layer supplements the existing hit.
   // It is generated noise, not a sample, music or repeated held-ray pop.
   transient(c,b,out,profile.high*.81,profile.end,.105,profile.weight,.49);
   setTimeout(()=>{out.disconnect();position.disconnect()},170);tapContacts++;
 }
 return {update,stop,surfaceCue,prioritizeConfirmedTerminal,stats:()=>({active:!!voice,starts,stops,contacts,tapContacts,gain,sourceBaseGain,hitGain,pan,impactPan,terminalPriorities,terminalPriorityActive:!!voice&&!!ctx&&ctx.currentTime<voice.terminalPriorityUntil})};
}
