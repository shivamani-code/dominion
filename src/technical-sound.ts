import {beamSpatial,type BeamListener} from './beam-sound.ts';
type V={x:number;y:number;z:number};
type Layer={kind:'tone'|'noise';at:number;from:number;to:number;duration:number;amp:number;type?:OscillatorType};
const tone=(at:number,from:number,to:number,duration:number,amp:number,type:OscillatorType='sine'):Layer=>({kind:'tone',at,from,to,duration,amp,type});
const noise=(at:number,from:number,to:number,duration:number,amp:number):Layer=>({kind:'noise',at,from,to,duration,amp});
// Original non-musical synthesized foley; individual deterministic sound
// envelopes, no external sample, score, melody or reference audio.
const cues:Record<string,Layer[]>={
 barrierBlock:[tone(.018,82,40,.29,.19),noise(0,4100,980,.075,.40),tone(0,142,49,.215,.31,'triangle'),noise(.012,460,145,.255,.29),noise(.069,2250,620,.105,.16)],
 sentinelCommand:[noise(0,2900,1600,.058,.24),tone(.038,390,210,.09,.12,'triangle')],
 sentinelGround:[noise(0,180,590,.40,.33),tone(.04,59,84,.34,.23)],
 sentinelServo:[tone(0,142,218,.27,.17,'sawtooth'),noise(0,590,2300,.32,.18),noise(.19,2700,900,.08,.3)],
 sentinelWake:[noise(0,3200,1700,.085,.24),tone(.01,230,190,.12,.19,'triangle'),noise(.12,470,180,.16,.14)],
 sentinelShot:[noise(0,2300,540,.13,.36),tone(0,162,45,.20,.31,'triangle')],
 sentinelHostileWind:[noise(0,220,1050,.37,.21),tone(.06,116,288,.53,.14,'triangle'),noise(.46,1150,3000,.16,.18)],
 sentinelHostileFire:[noise(0,3100,370,.13,.42),tone(0,174,52,.24,.36,'triangle'),noise(.045,790,170,.19,.19)],
 sentinelAllyWind:[tone(0,97,198,.26,.11,'triangle'),noise(.13,1700,3200,.13,.13)],
 sentinelSweepWind:[noise(0,420,1300,.23,.18),tone(.04,102,185,.25,.15,'sawtooth')],
 sentinelSweepRelease:[noise(0,1700,390,.17,.26)],
 sentinelWorldImpact:[noise(0,1900,290,.19,.26),tone(.02,112,43,.15,.19,'triangle')],
 armorDetach:[tone(0,430,178,.13,.16,'triangle'),noise(.025,3200,740,.22,.29)],
 armorReturn:[noise(0,170,1150,.29,.25),tone(.02,96,174,.22,.15,'triangle')],
 armorBlocked:[noise(0,2100,530,.12,.31),tone(.014,226,71,.14,.20,'triangle')],
 armorDock:[noise(0,2800,980,.075,.31),tone(0,370,216,.16,.2,'triangle'),noise(.065,920,360,.12,.13)],
 radialCharge:[noise(.06,190,1800,.45,.19),noise(0,640,140,.26,.22),tone(.015,72,48,.23,.17)],
 radialBurst:[noise(0,3600,600,.074,.28),tone(.068,68,29,.65,.25),noise(.21,520,85,.58,.19),tone(0,94,31,.47,.54),noise(0,1450,120,.39,.46),noise(.028,460,170,.36,.40),noise(.14,1400,410,.21,.16)],
};
export const technicalCuePlan=(kind:string):readonly Layer[]|undefined=>cues[kind];
export function createTechnicalFoley(){
 let n=0,loop:{motor:OscillatorNode;noiser:AudioBufferSourceNode;gain:GainNode;pan:StereoPannerNode;filter:BiquadFilterNode;motorGain:GainNode;noiseGain:GainNode}|null=null;
 const buses=new Set<GainNode>();
 let lastGain=0,lastPan=0,guardContacts=0;
 function play(ctx:AudioContext|undefined,master:GainNode|undefined,buffer:AudioBuffer|undefined,kind:string,position:V,listener:BeamListener,enabled:boolean){
   const plan=cues[kind];if(!plan)return false;
   if(!enabled||!ctx||ctx.state!=='running'||!master||!buffer)return true;
   if(buses.size>=12)return true;
   const spatial=beamSpatial(position,listener,kind==='radialBurst'?8:5.5),now=ctx.currentTime;
   lastGain=spatial.gain;lastPan=spatial.pan;
   const voice=ctx.createGain(),pan=ctx.createStereoPanner();
   voice.gain.value=spatial.gain;pan.pan.value=spatial.pan;voice.connect(pan);pan.connect(master);buses.add(voice);
   let remaining=plan.length;n++;if(kind==='barrierBlock')guardContacts++;
   for(const q of plan){
     const at=now+q.at,end=at+q.duration,g=ctx.createGain();
     const peak=Math.min(.96,Math.max(.0001,q.amp));
     g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(peak,at+Math.min(.011,q.duration*.35));
     g.gain.exponentialRampToValueAtTime(.0001,end);g.connect(voice);
     let source:AudioScheduledSourceNode,f:BiquadFilterNode|undefined;
     if(q.kind==='tone'){
       const o=ctx.createOscillator();o.type=q.type??'sine';o.frequency.setValueAtTime(q.from,at);o.frequency.exponentialRampToValueAtTime(q.to,end);o.connect(g);source=o;
     }else{
       const b=ctx.createBufferSource();b.buffer=buffer;
       f=ctx.createBiquadFilter();f.type='bandpass';f.Q.value=.78;f.frequency.setValueAtTime(q.from,at);f.frequency.exponentialRampToValueAtTime(q.to,end);
       b.connect(f);f.connect(g);source=b;
     }
     source.start(at);source.stop(end+.008);
     source.onended=()=>{source.disconnect();f?.disconnect();g.disconnect();remaining--;if(remaining===0){voice.disconnect();pan.disconnect();buses.delete(voice)}};
   }
   return true;
 }
 function stopLoop(){
   if(!loop)return;
   const l=loop;loop=null;
   const at=l.gain.context.currentTime;
   l.gain.gain.cancelScheduledValues(at);l.gain.gain.setTargetAtTime(.0001,at,.012);
   l.motor.stop(at+.045);l.noiser.stop(at+.045);
   l.motor.onended=()=>{l.motor.disconnect();l.motorGain.disconnect();l.noiser.disconnect();l.noiseGain.disconnect();l.filter.disconnect();l.gain.disconnect();l.pan.disconnect()};
 }
 function stop(){
   for(const voice of buses){const at=voice.context.currentTime;voice.gain.cancelScheduledValues(at);voice.gain.setTargetAtTime(.0001,at,.012)}
   stopLoop();
 }
 function update(ctx:AudioContext|undefined,master:GainNode|undefined,buffer:AudioBuffer|undefined,recall:V|undefined,listener:BeamListener,enabled:boolean){
   if(!enabled||!ctx||ctx.state!=='running'||!master||!buffer){stop();return}
   // Ordinary non-recall frames and a finished dock stop ONLY movement foley.
   // One-shot circuit/impact/dock/pressure tails retain their authored envelope.
   if(!recall){stopLoop();return}
   if(!loop){
     const motor=ctx.createOscillator(),noiser=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),motorGain=ctx.createGain(),noiseGain=ctx.createGain();
     const gain=ctx.createGain(),pan=ctx.createStereoPanner();
     motor.type='triangle';motor.frequency.value=120;motorGain.gain.value=.13;motor.connect(motorGain);motorGain.connect(gain);
     noiser.buffer=buffer;noiser.loop=true;filter.type='bandpass';filter.frequency.value=950;filter.Q.value=1;noiser.connect(filter);filter.connect(noiseGain);noiseGain.gain.value=.11;noiseGain.connect(gain);
     gain.gain.value=.0001;gain.connect(pan);pan.connect(master);motor.start();noiser.start();loop={motor,noiser,gain,pan,filter,motorGain,noiseGain};
   }
   const s=beamSpatial(recall,listener,5.5),now=ctx.currentTime;
   loop.gain.gain.setTargetAtTime(s.gain,now,.027);loop.pan.pan.setTargetAtTime(s.pan,now,.027);
   loop.motor.frequency.setTargetAtTime(96+70*s.gain,now,.035);loop.filter.frequency.setTargetAtTime(710+620*s.gain,now,.035);
   lastGain=s.gain;lastPan=s.pan;
 }
 return {play,update,stop,stats:()=>({oneshots:n,voices:buses.size,recallLoop:!!loop,lastGain,lastPan,guardContacts})};
}
