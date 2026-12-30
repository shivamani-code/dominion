import {beamNoiseSamples,beamSpatial,type BeamListener} from './beam-sound.ts';
type V={x:number;y:number;z:number};
export type ResourceSoundFrame={selected:number;active:boolean;progress:number;storedEnergy?:number;targetHit?:boolean;target?:readonly number[]|null;channel?:V;left:V;right:V};
type Cue={slot:number;kind:string;point:V;strength?:number;radius?:number};
type Mode='absorption'|'siphon'|'amplify';
type Voice={mode:Mode;out:GainNode;pan:StereoPannerNode;target:GainNode;targetPan:StereoPannerNode;sources:AudioBufferSourceNode[];filters:BiquadFilterNode[];gains:GainNode[];last:number};
const clamp=(x:number,a=0,b=1)=>Math.min(b,Math.max(a,x));
export function soundMode(s:ResourceSoundFrame|undefined):Mode|undefined{
 if(!s?.active)return;
 if(s.selected===4&&(s.storedEnergy??0)>.05)return 'absorption';
 if(s.selected===9&&s.channel)return 'siphon';
 if(s.selected===8&&s.targetHit&&s.target)return 'amplify';
}
export function createEnergyChainAudio(){
 let ctx:AudioContext|undefined,master:GainNode|undefined,buffer:AudioBuffer|undefined,voice:Voice|undefined;
 let catches=0,redirects=0,impacts=0,amplified=0,siphonStarts=0,loopsStarted=0,loopsStopped=0;
 function noise(c:AudioContext){
   if(!buffer||ctx!==c){buffer=c.createBuffer(1,Math.round(c.sampleRate*2.4),c.sampleRate);buffer.copyToChannel(beamNoiseSamples(c.sampleRate),0);}
   ctx=c;return buffer;
 }
 function patchBurst(c:AudioContext,b:AudioBuffer,m:GainNode,l:BeamListener,at:V,spec:readonly [number,number,number,number,number][],range=18){
   const spatial=beamSpatial(at,l,range),g=c.createGain(),pan=c.createStereoPanner();
   g.gain.value=spatial.gain;pan.pan.value=spatial.pan;g.connect(pan).connect(m);
   let left=spec.length;
   for(const [from,end,length,amp,offset] of spec){
     const now=c.currentTime,src=c.createBufferSource(),f=c.createBiquadFilter(),a=c.createGain();
     src.buffer=b;f.type='bandpass';f.Q.value=.72;f.frequency.setValueAtTime(from,now);f.frequency.exponentialRampToValueAtTime(end,now+length);
     a.gain.setValueAtTime(.001,now);a.gain.exponentialRampToValueAtTime(Math.max(.001,amp),now+.011);a.gain.exponentialRampToValueAtTime(.001,now+length);
     src.connect(f).connect(a).connect(g);src.start(now,offset);src.stop(now+length+.015);
     src.onended=()=>{src.disconnect();f.disconnect();a.disconnect();if(--left===0){g.disconnect();pan.disconnect()}};
   }
 }
 // These are causally triggered ORIGINAL non-musical noise/pressure events:
 // incoming snap -> downward suction, compressed redirect -> upward tear,
 // distant impact pop, massive area strike -> low pressure and debris wash.
 function cue(c:AudioContext|undefined,m:GainNode|undefined,e:Cue,l:BeamListener,enabled:boolean){
   if((e.slot!==4&&e.slot!==8)||e.slot===8&&e.kind!=='impact'||!c||!m||!enabled||c.state!=='running')return;
   const b=noise(c);
   if(e.slot===4&&e.kind==='absorb'){
     catches++;patchBurst(c,b,m,l,e.point,[[2700,370,.28,1.50,.21],[820,115,.38,1.24,.49],[4100,680,.11,.58,.84]],15);
   }else if(e.slot===4&&e.kind==='release'){
     redirects++;patchBurst(c,b,m,l,e.point,[[105,1850,.20,1.40,.26],[330,66,.23,1.0,.65]],15);
   }else if(e.slot===4&&e.kind==='impact'){
     impacts++;patchBurst(c,b,m,l,e.point,[[125,42,.45,.84,.36],[3300,720,.11,.9,.13],[480,115,.23,1.2,.62]],21);
   }else if(e.slot===8&&e.kind==='impact'){
     amplified++;const boost=clamp((e.strength??125)/150,.45,1.0);
     patchBurst(c,b,m,l,e.point,[[78,29,.88,.88*boost,.25],[115,38,.69,2.0*boost,.4],[510,85,.46,1.6*boost,.77],[1550,240,.32,1.2*boost,.29],[4200,820,.12,.7*boost,.55]],35);
   }
 }
 function stop(immediate=false){
   if(!voice||!ctx)return;const v=voice,now=ctx.currentTime;voice=undefined;loopsStopped++;
   v.out.gain.setTargetAtTime(0,now,immediate?.012:.048);v.target.gain.setTargetAtTime(0,now,.020);
   for(let i=0;i<v.sources.length;i++){
     const src=v.sources[i];src.onended=()=>{src.disconnect();v.filters[i].disconnect();v.gains[i].disconnect();if(i===0){v.pan.disconnect();v.out.disconnect();v.targetPan.disconnect();v.target.disconnect();}};
     src.stop(now+(immediate?.065:.23));
   }
 }
 function make(c:AudioContext,m:GainNode,mode:Mode){
   const b=noise(c),out=c.createGain(),pan=c.createStereoPanner(),target=c.createGain(),targetPan=c.createStereoPanner();out.gain.value=target.gain.value=0;out.connect(pan).connect(m);target.connect(targetPan).connect(m);
   const f=mode==='siphon'?[430,980,1900]:mode==='absorption'?[135,390,1180]:[85,230,720];
   const sources:AudioBufferSourceNode[]=[],filters:BiquadFilterNode[]=[],gains:GainNode[]=[];
   for(let i=0;i<3;i++){
     const src=c.createBufferSource(),fp=c.createBiquadFilter(),a=c.createGain();
     src.buffer=b;src.loop=true;fp.type='bandpass';fp.frequency.value=f[i];fp.Q.value=i===0?.85:.75;a.gain.value=[1.2,.94,.58][i];src.connect(fp).connect(a).connect(i===2&&mode==='siphon'?target:out);src.start(c.currentTime,.31+i*.51);sources.push(src);filters.push(fp);gains.push(a);
   }
   voice={mode,out,pan,target,targetPan,sources,filters,gains,last:c.currentTime};loopsStarted++;if(mode==='siphon')siphonStarts++;master=m;return voice;
 }
 function update(c:AudioContext|undefined,m:GainNode|undefined,s:ResourceSoundFrame|undefined,l:BeamListener,enabled:boolean){
   const mode=soundMode(s);
   if(!c||!m||!enabled||c.state!=='running'||!mode||!s){stop(!enabled||!!voice&&voice.mode==='siphon');return;}
   if(voice&&voice.mode!==mode)stop(true);const v=voice??make(c,m,mode),now=c.currentTime;
   const source=mode==='amplify'?{x:(s.left.x+s.right.x)*.5,y:(s.left.y+s.right.y)*.5,z:(s.left.z+s.right.z)*.5}:s.left;
   const spatial=beamSpatial(source,l,12),progress=clamp(s.progress),reserve=clamp((s.storedEnergy??0)/65);
   const gain=(mode==='siphon'?.82:mode==='amplify'?.25+.63*progress:.18+.37*reserve)*spatial.gain;
   v.out.gain.setTargetAtTime(gain,now,.040);v.pan.pan.setTargetAtTime(spatial.pan,now,.05);
   if(mode==='siphon'&&s.channel){const a=beamSpatial(s.channel,l,20);v.target.gain.setTargetAtTime(.66*a.gain,now,.035);v.targetPan.pan.setTargetAtTime(a.pan,now,.047)}
   else v.target.gain.setTargetAtTime(0,now,.035);
   if(now-v.last>.034){
     if(mode==='amplify'){
       v.filters[0].frequency.setTargetAtTime(74+52*progress,now,.06);v.filters[1].frequency.setTargetAtTime(125+230*progress,now,.06);v.filters[2].frequency.setTargetAtTime(250+580*progress,now,.05);
     }else if(mode==='siphon'){
       v.filters[0].frequency.setTargetAtTime(260+310*Math.random(),now,.032);v.filters[1].frequency.setTargetAtTime(650+430*Math.random(),now,.037);
       v.gains[1].gain.setTargetAtTime(.68+.43*Math.random(),now,.024);
     }else{v.filters[0].frequency.setTargetAtTime(95+60*reserve,now,.09);v.gains[1].gain.setTargetAtTime(.53+.31*reserve,now,.08);}
     v.last=now;
   }
 }
 return {cue,update,stop,stats:()=>({mode:voice?.mode??null,catches,redirects,impacts,amplified,siphonStarts,loopsStarted,loopsStopped})};
}
