import type {BeamListener} from './beam-sound.ts';

type Pos={x:number;y:number;z:number};
export type LiveManipulation={slot:3|6;target?:readonly number[]|null;load:number;count:number;progress:number};
const clamp=(x:number,a=0,b=1)=>Math.max(a,Math.min(b,x));
/** Original seamless aperiodic noise, filtered into a material rumble or
 * quiet temporal static. No music, sampled movie audio or sustained melody. */
export function manipulationNoise(rate:number){
 const n=Math.round(rate*1.8),a=new Float32Array(n);let s=0x78d422ac,lo=0,grain=0;
 for(let i=0;i<n;i++){s=(Math.imul(s,1664525)+1013904223)>>>0;const w=s/2147483648-1;lo=.969*lo+.130*w;grain=.72*grain+.28*w;a[i]=clamp(.56*w+.71*lo+.26*grain,-1,1)}
 const edge=Math.floor(rate*.032);
 for(let i=0;i<edge;i++){const t=i/(edge-1),x=a[n-edge+i]*(1-t)+a[i]*t;a[n-edge+i]=a[i]=x}
 a[n-1]=a[0];return a;
}
export function manipulationLevels(action:LiveManipulation,listener:BeamListener){
 const p=action.target,center=p?{x:p[0],y:p[1],z:p[2]}:listener.position;
 const dx=center.x-listener.position.x,dy=center.y-listener.position.y,dz=center.z-listener.position.z,d=Math.hypot(dx,dy,dz);
 const space=1/(1+(d/15)**2),pan=clamp((dx*listener.right.x+dy*listener.right.y+dz*listener.right.z)/Math.max(1,d),-.92,.92);
 const mass=clamp(action.load/42),count=clamp(action.count/32),progress=clamp(action.progress);
 return action.slot===3?{gain:space*(.07+.32*mass+.11*count+.035*progress),pan,low:95-31*mass,grain:620+820*mass,lowGain:.9+.7*mass,grainGain:count*.88+.12}:
 {gain:space*(.036+.14*count),pan,low:72,grain:1640,lowGain:.23,grainGain:.64+.22*count};
}
type Layer={source:AudioBufferSourceNode;filter:BiquadFilterNode;gain:GainNode};
type Voice={out:GainNode;pan:StereoPannerNode;layers:Layer[];slot:3|6};
export function createManipulationAudio(){
 let buffer:AudioBuffer|undefined,context:AudioContext|undefined,voice:Voice|undefined,starts=0,stops=0,gain=0,lastSlot=0;
 const stop=()=>{if(!voice||!context){gain=0;return}const old=voice,now=context.currentTime;voice=undefined;stops++;
  old.out.gain.cancelScheduledValues(now);old.out.gain.setTargetAtTime(0,now,.009);
  for(const [i,l] of old.layers.entries()){l.source.onended=()=>{l.source.disconnect();l.filter.disconnect();l.gain.disconnect();if(i===0){old.out.disconnect();old.pan.disconnect()}};l.source.stop(now+.065)}gain=0;lastSlot=0};
 function update(c:AudioContext|undefined,m:GainNode|undefined,field:LiveManipulation|undefined,listener:BeamListener,enabled:boolean){
   if(!enabled||!c||!m||!field||c.state!=='running'){stop();return}
   if(voice&&voice.slot!==field.slot)stop();
   if(context!==c||!buffer){context=c;buffer=c.createBuffer(1,Math.round(c.sampleRate*1.8),c.sampleRate);buffer.copyToChannel(manipulationNoise(c.sampleRate),0)}
   if(!voice){
     const out=c.createGain(),pan=c.createStereoPanner();out.gain.value=0;out.connect(pan).connect(m);
     const layers:Layer[]=[];
     for(let j=0;j<2;j++){
       const source=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain();
       source.buffer=buffer;source.loop=true;filter.type='bandpass';filter.Q.value=j?.86:.66;gain.gain.value=0;
       source.connect(filter).connect(gain).connect(out);source.start(c.currentTime,j*.57);layers.push({source,filter,gain})
     }
     voice={out,pan,layers,slot:field.slot};starts++
   }
   const l=manipulationLevels(field,listener),now=c.currentTime;gain=l.gain;lastSlot=field.slot;
   voice.out.gain.setTargetAtTime(l.gain,now,.035);voice.pan.pan.setTargetAtTime(l.pan,now,.043);
   voice.layers[0].filter.frequency.setTargetAtTime(l.low,now,.045);voice.layers[1].filter.frequency.setTargetAtTime(l.grain,now,.045);
   voice.layers[0].gain.gain.setTargetAtTime(l.lowGain,now,.032);voice.layers[1].gain.gain.setTargetAtTime(l.grainGain,now,.032);
 }
 return {update,stop,stats:()=>({active:!!voice,slot:lastSlot,starts,stops,gain})};
}
