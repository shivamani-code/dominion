/** Non-musical, locally generated one-shots. No media fetches. The
 * listener follows the same camera as the game, never the OS volume. */
import type {Alarm} from './battle-pressure.ts';
type P={x:number;y:number;z:number};
type Ear={position:P;right:P};
type Walker={id:string;x:number;y:number;z:number;speed:number;travel:number;hp:number;reason:string};
type Driver={id:string;x:number;z:number;speed:number;travel:number;hp:number;braking:boolean;reason:string};
type Sound='steps'|'crowd'|'brake'|'horn'|'alarm'|'fall'|'rubble'|'drive';
const durations={steps:.19,crowd:.8,brake:.82,horn:.64,alarm:3.3,fall:1.84,rubble:1.02,drive:.72};
const mix={steps:.68,crowd:.48,brake:.53,horn:.43,alarm:.34,fall:1.46,rubble:1.08,drive:.7};
const rate=22050,tau=Math.PI*2;
const limit=(x:number)=>Math.max(0,Math.min(1,x));
export function streetBuffer(sound:Sound){
 const length=Math.round(rate*durations[sound]),wave=new Float32Array(length);
 let a=0,b=0,l=0,m=0,h=0,state=36101+length,max=.001;
 // Subtractive noise with short transients and several weak, moving
 // resonances. Human reaction is wordless and does not imitate a recording.
 for(let i=0;i<length;i++){
   const t=i/rate,f=t/durations[sound];
   state=(Math.imul(state,1664525)+1013904223)>>>0;
   const n=state/2147483648-1;
   l+=.021*(n-l);m+=.126*(n-m);h+=.58*(n-h);
   const impact=(t:number)=>Math.exp(-21*Math.max(0,t))*(t>=0?1:0);
   const pulse=Math.sin(tau*f),bend=Math.sin(tau*2.18*t+.5);
   let y=0;
   if(sound==='crowd'){
     a+=tau/rate*(225+92*Math.sin(Math.PI*f)+7*Math.sin(t*47)+4*n);
     b+=tau/rate*(345+109*Math.sin(Math.PI*limit(f*1.7-.47))+6*Math.sin(t*39)+8*n);
     const call=(q:number)=>.09*Math.sin(q)+.32*Math.sin(q*2)+.5*Math.sin(q*3)+.24*Math.sin(q*4)+.14*Math.sin(q*7);
     y=(call(a)*Math.exp(-((f-.32)**2)*22)+call(b)*.7*Math.exp(-((f-.59)**2)*25))*(.43+1.45*m)+.63*(m-l);
   }else if(sound==='steps'){
     y=(.67*l+.25*m+.08*h)*Math.exp(-t*24)+.069*Math.sin(tau*(113-190*t)*t)*Math.exp(-t*28)+(h-m)*.065*impact(t-.046);
   }else if(sound==='horn'){
     a+=tau/rate*(369+2*pulse);b+=tau/rate*(437+pulse*3);
     const envelope=(f<.42?limit((.42-f)*16):limit((f-.51)*19))*limit(11*(1-f));
     y=(Math.sin(a)+.66*Math.sin(b)+.44*Math.sin(2*a)+.27*Math.sin(3*b)+.18*Math.sin(a*4))*envelope;
   }else if(sound==='alarm'){
     a+=tau/rate*(580+232*Math.sin(t*4.18));y=(Math.sin(a)+.22*Math.sin(2*a)+.16*m)*Math.sin(Math.PI*f)**1.5;
   }else if(sound==='brake'){
     a+=tau/rate*(1270-365*f+41*bend+74*n);y=(m-l+.32*(h-m)+Math.sin(a)*.12+.044*Math.sin(a*2))*Math.sin(Math.PI*f)**.65;
   }else if(sound==='drive'){
     a+=tau/rate*(54+bend*5);y=(l*2.1+.14*Math.sin(a)+.093*Math.sin(a*3)+.13*m*(1+Math.sin(t*112)))*Math.sin(Math.PI*f);
   }else{
     const deep=sound==='fall';
     a+=tau/rate*((deep?32:53)+(deep?60:84)*Math.exp(-t*14));
     const tail=Math.exp(-f*(deep?3.1:4.3)),clusters=impact(t)+.74*impact(t-.124)+.43*impact(t-.36)+.38*impact(t-.59);
     y=tail*(2.81*l+.38*m+.40*Math.sin(a)*Math.exp(-4*t))+(h-m)*clusters*.21+.6*m*clusters;
   }
   const sample=Math.tanh(y)*limit(t*160)*limit((1-f)*7);
   max=Math.max(max,Math.abs(sample));wave[i]=sample;
 }
 for(let i=0;i<length;i++)wave[i]=wave[i]*.82/max;
 return wave;
}
export function createStreetAudio(){
 type Voice={source:AudioBufferSourceNode;gain:GainNode;pan:StereoPannerNode};
 const buffers=new Map<Sound,AudioBuffer>(),voices=new Set<Voice>();
 const last=new Map<string,number>(),stride=new Map<string,number>(),cars=new Map<string,number>();
 let clock=0,next=0,sequence=0,maxVoices=0,trafficPeak=0;
 const played:Record<Sound,number>={steps:0,crowd:0,horn:0,brake:0,alarm:0,fall:0,rubble:0,drive:0};
 function stop(){
   for(const {source,gain,pan} of voices){try{source.stop()}catch{}source.disconnect();gain.disconnect();pan.disconnect()}
   voices.clear();
 }
 function play(c:AudioContext,m:GainNode,listener:Ear,s:Sound,p:P,level:number,gap:number,range:number,id=''){
   if(voices.size>=7||c.state!=='running'||clock-(last.get(s)??-10)<gap)return;
   const x=p.x-listener.position.x,y=p.y-listener.position.y,z=p.z-listener.position.z;
   const d=Math.hypot(x,y,z);
   if(!Number.isFinite(d+level)||d>range||level<=0)return;
   const envelope=limit(1-d/range)**1.4;
   if(envelope<.026)return;
   if(id&&clock-(last.get(s+id)??-12)<(s==='steps'?.19:4.1))return;
   const source=c.createBufferSource(),gain=c.createGain(),pan=c.createStereoPanner();
   let buf=buffers.get(s);
   if(!buf){const data=streetBuffer(s);buf=c.createBuffer(1,data.length,rate);buf.getChannelData(0).set(data);buffers.set(s,buf)}
   source.buffer=buf;source.playbackRate.value=.92+.17*((++sequence*17%41)/41);
   gain.gain.value=mix[s]*envelope*limit(level);
   pan.pan.value=Math.max(-.94,Math.min(.94,(x*listener.right.x+y*listener.right.y+z*listener.right.z)/Math.max(.2,d)));
   source.connect(gain);gain.connect(pan);pan.connect(m);
   const voice={source,gain,pan};voices.add(voice);
   source.onended=()=>{source.disconnect();gain.disconnect();pan.disconnect();voices.delete(voice)};
   source.start();last.set(s,clock);if(id)last.set(s+id,clock);
   played[s]++;maxVoices=Math.max(maxVoices,voices.size);
 }
 function update(c:AudioContext|undefined,m:GainNode|undefined,dt:number,listener:Ear,active:boolean,alarm:Alarm|undefined,people:readonly Walker[],traffic:readonly Driver[],rolling?:P){
   if(!c||!m||!active){if(voices.size)stop();return}
   clock+=Math.min(.1,dt);
   if(clock<next)return;next=clock+.078;
   if(rolling)play(c,m,listener,'drive',rolling,.94,.52,34);
   if(!alarm?.active())return;
   let jam=0;
   for(const w of people){
     if(w.hp<=0||Math.abs(w.x-listener.position.x)>34||Math.abs(w.z-listener.position.z)>34)continue;
     if(w.reason==='shelter'||w.speed>2.15){
       play(c,m,listener,'crowd',w,.86,1.9,34,w.id);
       const foot=Math.floor(w.travel/.99);
       if(w.speed>2.15&&stride.get(w.id)!==foot){play(c,m,listener,'steps',w,.84,.116,18,w.id);stride.set(w.id,foot)}
     }
   }
   for(const a of traffic){
     const prior=cars.get(a.id)??a.speed;cars.set(a.id,a.speed);
     if(a.hp<=0||Math.abs(a.x-listener.position.x)>45||Math.abs(a.z-listener.position.z)>45)continue;
     if(!a.braking||!alarm.sample(a.x,a.z))continue;
     const p={x:a.x,y:.7,z:a.z};
     if(prior>2&&prior-a.speed>.52)play(c,m,listener,'brake',p,.96,.7,30,a.id);
     if(a.speed<.95&&(a.reason==='vehicle'||a.reason==='impact'||a.reason==='debris')){
       jam++;
       play(c,m,listener,'horn',p,.92,2.74,39,a.id);
       if(jam>=2)play(c,m,listener,'alarm',p,.66,10,52);
     }
   }
   trafficPeak=Math.max(trafficPeak,jam);
 }
 function mass(c:AudioContext|undefined,m:GainNode|undefined,listener:Ear,p:P,weight:number,ground:boolean,enabled:boolean){
   if(c&&m&&enabled)play(c,m,listener,ground?'rubble':'fall',p,weight,ground?.38:1.32,ground?40:72);
 }
 function reset(){stop();last.clear();cars.clear();stride.clear();clock=next=maxVoices=trafficPeak=0}
 return {stop,reset,mass,update,stats:()=>({voices:voices.size,maxVoices,trafficPeak,played:{...played}})};
}
