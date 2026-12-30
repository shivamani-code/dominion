import type {DestructionImpact,ImpactMaterial} from './impact-fx';
import type {BeamListener} from './beam-sound';
type V={x:number;y:number;z:number};
type Probe=(from:V,direction:V,distance:number)=>number|undefined;
type Kind='fracture'|'crash'|'settle'|'groan'|'rumble';
type SourceEvent=DestructionImpact&{
 source?:{id?:string;actor?:number|string;cause?:'direct'|'lost-support'|'field'|'impact';proxyMass?:number;structural?:boolean;releaseSpeed?:number;materialMix?:Readonly<Partial<Record<ImpactMaterial,number>>>};
 contact?:{force?:number;speed?:number;grounded?:boolean;phase?:'impact'|'settling';againstSourceId?:string}
};
export type DestructionSoundPlan={kind:Kind;material:ImpactMaterial;point:V;gain:number;pan:number;cutoff:number;occluded:boolean;rate:number;priority:number;time:number;count:number;seed:number;cluster:number};
const clamp=(x:number,a=0,b=1)=>Math.max(a,Math.min(b,x));
const valid=(p:V|undefined)=>!!p&&Number.isFinite(p.x+p.y+p.z);
const dist=(a:V,b:V)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const copy=(p:V)=>({x:p.x,y:p.y,z:p.z});
const materials:ImpactMaterial[]=['concrete','glass','metal','wood','soil','unknown'];
const voiceCap=10,clusterCap=10,plansPerStep=4;
export const DESTRUCTION_BUS_MAKEUP=1.85;
export function destructionBusLimit(value:number){const sign=Math.sign(value),x=Math.abs(clamp(value,-1,1));return sign*(x<=.68?x:.68+.25*Math.tanh((x-.68)/.25));}
const rng=(seed:number)=>{let s=seed|0||1;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296}};
const add=(a:V,b:V)=>{a.x+=b.x;a.y+=b.y;a.z+=b.z;return a};
const scaled=(a:V,k:number)=>({x:a.x*k,y:a.y*k,z:a.z*k});
type Bucket={material:ImpactMaterial;kind:'release'|'contact';count:number;weight:number;peak:number;mass:number;size:number;sum:V;grounded:boolean;structural:number;settling:number;groundPressure:number;mix:Partial<Record<ImpactMaterial,number>>};
type Cluster={id:number;actor?:string;point:V;last:number;flush:number;releases:number;structural:number;support:number;mass:number;groan:number;rumble:number;settle:number;crash:number;crashMaterial?:ImpactMaterial;pending:Map<string,Bucket>;seen:Set<string>};
/** Audio plan is derived exclusively from physical source events. Clusters
 * summarize many simultaneously released/contacting solver bodies; do not
 * count cosmetic particles or casts, and cannot keep rumbling without an
 * actual new contact/release. Proxy mass/force are gameplay units, not kg/J. */
export function createDestructionSoundPlanner(){
 let clock=0,lastPlan=-1,serial=1,eventCount=0,releases=0,contacts=0,settling=0,rejected=0,far=0,dropped=0,peakClusters=0,occlusionQueries=0,last:DestructionSoundPlan[]=[];
 const occlusionCache=new Map<number,{eye:V;point:V;at:number;blocked:boolean}>();
 const clusters:Cluster[]=[],counts:Record<Kind,number>={fracture:0,crash:0,settle:0,groan:0,rumble:0},byMaterial:Partial<Record<ImpactMaterial,number>>={};
 function cue(e:SourceEvent,l:BeamListener){
   if(!valid(e.position)||!valid(l.position)||!valid(l.right)||!Number.isFinite(e.energy)||!Number.isFinite(e.size)||e.size<=0||!['release','contact'].includes(e.kind)){rejected++;return false}
   if(e.energy<.014){rejected++;return true}
   if(dist(e.position,l.position)>110){far++;return true}
   eventCount++;if(e.kind==='release')releases++;else contacts++;
   const m=materials.includes(e.material)?e.material:'unknown',source=e.source,contact=e.contact,actor=source?.actor===undefined?undefined:String(source.actor);
   const structural=!!(source?.structural||e.fractured||source?.cause==='lost-support'),grounded=!!(contact?.grounded??e.groundedContact),small=contact?.phase==='settling'||e.kind==='contact'&&e.energy<.055;
   if(small)settling++;
   const mass=clamp(Number.isFinite(source?.proxyMass)?Math.log1p(Math.max(.01,source!.proxyMass!))*.24:Math.log1p(e.size)*.36,.08,1);
   const en=clamp(e.energy,.014,1),weight=Math.sqrt(en)*(.42+.58*mass)*(grounded?1.15:1);
   let c=clusters.filter(x=>x.actor===actor&&clock-x.last<(actor!==undefined?4.5:2.9)&&dist(x.point,e.position)<(actor!==undefined?15:6.8)).sort((a,b)=>dist(a.point,e.position)-dist(b.point,e.position))[0];
   if(!c){if(clusters.length>=clusterCap){clusters.sort((a,b)=>a.last-b.last);clusters.shift();dropped++;}
     c={id:serial++,actor,point:copy(e.position),last:clock,flush:clock-.045,releases:0,structural:0,support:0,mass:0,groan:-1,rumble:-10,settle:-10,crash:-10,pending:new Map(),seen:new Set()};clusters.push(c);peakClusters=Math.max(peakClusters,clusters.length);}
   else{c.point.x+=(e.position.x-c.point.x)*.18;c.point.y+=(e.position.y-c.point.y)*.18;c.point.z+=(e.position.z-c.point.z)*.18;c.last=clock;}
   const key=e.kind+':'+m;let b=c.pending.get(key);if(!b){b={material:m,kind:e.kind,count:0,weight:0,peak:0,mass:0,size:0,sum:{x:0,y:0,z:0},grounded:false,structural:0,settling:0,groundPressure:0,mix:{}};c.pending.set(key,b);}
   b.count++;b.weight+=weight;b.peak=Math.max(b.peak,en);b.mass=Math.max(b.mass,mass);b.size=Math.max(b.size,e.size);add(b.sum,scaled(e.position,weight));b.grounded ||= grounded;b.structural+=Number(structural);b.settling+=Number(small);
   // Only the physics solver's non-settling grounded source contact can
   // transmit a substantial low impulse through the pavement independently
   // of how much magic was cast. Do not fabricate a collapse from a field.
   if(e.kind==='contact'&&structural&&grounded&&!small&&Number.isFinite(contact?.force)&&contact!.force!>38&&Number.isFinite(contact?.speed)&&contact!.speed!>.50){
     const force=clamp(Math.log1p(contact!.force!/55)/2.1),speed=clamp(contact!.speed!/3.2,.24,1);
     b.groundPressure=Math.max(b.groundPressure,force*(.38+.62*mass)*(.64+.36*speed));
   }
   // Optional measured *source surface* material mix colors the acoustics of
   // composite panels without inventing another release/solver contact.
   if(structural&&source?.materialMix)for(const secondary of ['glass','metal'] as const){const share=source.materialMix[secondary];if(secondary!==m&&Number.isFinite(share)&&share!>0)b.mix[secondary]=(b.mix[secondary]??0)+clamp(share!)*weight;}
   if(e.kind==='release'&&(!source?.id||!c.seen.has(source.id))){c.releases++;c.structural+=Number(structural);c.support+=Number(source?.cause==='lost-support');c.mass+=mass;if(source?.id&&c.seen.size<80)c.seen.add(source.id);}
   return true;
 }
 function spatial(plan:{kind:Kind;material:ImpactMaterial;point:V;power:number;count:number;size:number;cluster:number},l:BeamListener,probe?:Probe):DestructionSoundPlan|undefined{
   const d=dist(plan.point,l.position);if(d>110)return;
   const low=plan.kind==='groan'||plan.kind==='rumble',range=low?53:plan.kind==='crash'?22:plan.kind==='settle'?10.5:16.5;
   const distanceGain=1/(1+(d/range)**2),delta={x:plan.point.x-l.position.x,y:plan.point.y-l.position.y,z:plan.point.z-l.position.z};
   let occluded=false;
   if(probe&&d>1.1){const old=occlusionCache.get(plan.cluster);
     if(old&&clock-old.at<.16&&dist(old.eye,l.position)<.8&&dist(old.point,plan.point)<1.4)occluded=old.blocked;
     else{const hit=probe(l.position,scaled(delta,1/d),Math.max(.1,d-.55));occluded=hit!==undefined&&Number.isFinite(hit)&&hit<d-.58;occlusionQueries++;
       if(occlusionCache.size>=clusterCap*2)occlusionCache.delete(occlusionCache.keys().next().value!);occlusionCache.set(plan.cluster,{eye:copy(l.position),point:copy(plan.point),at:clock,blocked:occluded});}}
   const pan=clamp((delta.x*l.right.x+delta.y*l.right.y+delta.z*l.right.z)/Math.max(1,d),-.93,.93);
   const base=plan.kind==='groan'?1.28:plan.kind==='rumble'?1.14:plan.kind==='crash'?.91:plan.kind==='fracture'?.64:.31;
   const gain=Math.min(1.20,base*clamp(plan.power,.10,1)*distanceGain*(occluded?(low?.69:.54):1));
   if(gain<.018)return;
   const seed=serial++*13793+plan.cluster*733,r=rng(seed),cutoff=clamp((low?4700:10500)/(1+d*.048)*(occluded?.33:1),low?490:690,12000);
   return {kind:plan.kind,material:plan.material,point:copy(plan.point),gain,pan,cutoff,occluded,rate:.94+r()*.12,priority:gain*(low?1.30:plan.kind==='crash'?1.12:1),time:clock,count:plan.count,seed,cluster:plan.cluster};
 }
 function step(dt:number,l:BeamListener,probe?:Probe){
   clock+=clamp(Number.isFinite(dt)?dt:0,0,.16);last=[];
   if(!valid(l.position)||!valid(l.right)||clock-lastPlan<.038)return last;
   lastPlan=clock;
   type C={kind:Kind;material:ImpactMaterial;point:V;power:number;count:number;size:number;cluster:number};
   const candidates:C[]=[];
   const center=(b:Bucket)=>scaled(b.sum,1/Math.max(1e-6,b.weight));
   const power=(b:Bucket)=>clamp(Math.sqrt(b.peak)*(.50+.50*b.mass)+Math.min(.42,Math.log2(Math.max(1,b.count))*.12),.12,1);
   const mixAccent=(b:Bucket,other:Bucket[])=>{const candidates=(['glass','metal'] as const).filter(m=>!other.some(q=>q.material===m)).map(m=>({m,share:(b.mix[m]??0)/Math.max(.001,b.weight)})).filter(q=>q.share>=.22).sort((a,b)=>b.share-a.share);return candidates[0]};
   for(let i=clusters.length-1;i>=0;i--){
     const c=clusters[i];
     if(clock-c.last>(c.structural>=3?4.8:2.1)&&c.pending.size===0){clusters.splice(i,1);continue}
     if(!c.pending.size||clock-c.flush<.042)continue;
     c.flush=clock;
     const all=[...c.pending.values()].sort((a,b)=>b.weight-a.weight),r=all.filter(x=>x.kind==='release'),h=all.filter(x=>x.kind==='contact'),release=r[0],hit=h[0];c.pending.clear();
     const nRelease=r.reduce((n,b)=>n+b.count,0),nHit=h.reduce((n,b)=>n+b.count,0),hitWeight=h.reduce((n,b)=>n+b.weight,0);
     const broad=c.structural>=3&&(c.support>0||c.structural>=4||c.mass>=1.7);
     if(release){candidates.push({kind:release.structural?'fracture':'settle',material:release.material,point:center(release),power:power(release)*(release.structural?1:.72),size:release.size,count:nRelease,cluster:c.id});
       const accent=mixAccent(release,r);if(accent)candidates.push({kind:'fracture',material:accent.m,point:center(release),power:power(release)*accent.share*.64,size:release.size,count:release.count,cluster:c.id});}
     if(broad&&c.groan<0&&release){
       c.groan=clock;c.rumble=clock;
       candidates.push({kind:'groan',material:release.material,point:copy(c.point),power:clamp(.56+Math.log1p(c.mass)*.18,.6,1),count:c.structural,size:release.size,cluster:c.id});
     }else if(broad&&clock-c.rumble>.48&&((hit&&(nHit>=2||hit.peak>.19)&&hitWeight>.28)||(release&&nRelease>=3))){
       c.rumble=clock;const b=hit??release!;
       candidates.push({kind:'rumble',material:b.material,point:center(b),power:clamp(.40+Math.log1p(hitWeight+nRelease*.33)*.24,.46,1),count:nHit+nRelease,size:b.size,cluster:c.id});
     }
     if(hit){
       const slam=h.slice().sort((a,b)=>b.groundPressure-a.groundPressure)[0];
       if(slam&&slam.groundPressure>.36&&clock-c.rumble>.41){
         c.rumble=clock;
         candidates.push({kind:'rumble',material:slam.material,point:center(slam),power:slam.groundPressure,size:slam.size,count:slam.count,cluster:c.id});
       }
       const settle=hit.settling===hit.count||hit.peak<.058&&nHit<=2;
       const onset=clock-c.crash>.092||(hit.peak>.66&&hit.material!==c.crashMaterial&&clock-c.crash>.052);
       if(settle?clock-c.settle>.11:onset){
         if(settle)c.settle=clock;else{c.crash=clock;c.crashMaterial=hit.material;}
         candidates.push({kind:settle?'settle':'crash',material:hit.material,point:center(hit),power:power(hit),size:hit.size,count:hit.count,cluster:c.id});
       }else dropped++;
       // Distinct actual glass/metal vs mineral contacts must not disappear
       // under a same-frame stone collision; include one bounded second layer.
       const other=h.find(b=>b.material!==hit.material&&b.weight>.28&&b.peak>.06);
       if(other&&onset)candidates.push({kind:'crash',material:other.material,point:center(other),power:power(other)*.76,size:other.size,count:other.count,cluster:c.id});
       else if(onset&&!settle){const accent=mixAccent(hit,h);if(accent)candidates.push({kind:'crash',material:accent.m,point:center(hit),power:power(hit)*accent.share*.60,size:hit.size,count:hit.count,cluster:c.id});}
     }
   }
   // Cull/order before expensive scene rays. Only max four real prospective
   // sound positions are checked per short planning interval.
   candidates.sort((a,b)=>{const rank=(q:C)=>q.power*(q.kind==='rumble'||q.kind==='groan'?1.34:1)/(1+(dist(q.point,l.position)/(q.kind==='rumble'||q.kind==='groan'?53:22))**2);return rank(b)-rank(a)});
   dropped+=Math.max(0,candidates.length-plansPerStep);
   for(const c of candidates.slice(0,plansPerStep)){const p=spatial(c,l,probe);if(!p)continue;last.push(p);counts[p.kind]++;byMaterial[p.material]=(byMaterial[p.material]??0)+1;}
   return last;
 }
 function reset(){clock=eventCount=releases=contacts=settling=rejected=far=dropped=peakClusters=occlusionQueries=0;lastPlan=-1;serial=1;clusters.length=0;occlusionCache.clear();last=[];for(const k in counts)counts[k as Kind]=0;for(const k in byMaterial)delete byMaterial[k as ImpactMaterial];}
 return {cue,step,reset,stats:()=>({events:eventCount,releases,contacts,settling,rejected,far,dropped,clusters:clusters.length,peakClusters,occlusionQueries,planned:{...counts},materials:{...byMaterial},last:last.map(p=>({...p,point:copy(p.point)})),budget:{clusters:clusterCap,plansPerStep,voices:voiceCap}})};
}
// Aperiodic, non-musical original foley. Noise bands, irregular bursts and
// damped resonant body responses; no melody, loops, samples or film audio.
export function synthesizeDestructionSound(kind:Kind,material:ImpactMaterial,seed:number,rate=24000){
 const random=rng(seed),r=(n:number)=>Math.exp(-2*Math.PI*n/rate),lowKind=kind==='groan'||kind==='rumble';
 const duration=kind==='groan'?1.48:kind==='rumble'?1.24:kind==='settle'?.43:kind==='fracture'?.44:material==='glass'?.69:material==='metal'?.66:.62;
 const buffer=new Float32Array(Math.ceil(duration*rate));
 const f35=r(35),f118=r(118),f310=r(310),f1050=r(1050),f2800=r(2800),f6100=r(6100);
 let l35=0,l118=0,l310=0,l1050=0,l2800=0,l6100=0,grain=0,grain2=0,pressure=0,tail=0,peak=0;
 const modes=material==='metal'?[194+random()*22,461+random()*84,931+random()*190,1741+random()*480]:
   material==='glass'?[870+random()*230,2177+random()*430,3983+random()*550,6103+random()*900]:
   material==='wood'?[133+random()*24,317+random()*70]:[];
 const resonators=modes.map((hz,i)=>{const decay=.032+(.085+random()*.10)/(1+i*.72),p=Math.exp(-1/(rate*decay));return {a:2*p*Math.cos(2*Math.PI*hz/rate),b:p*p,x:0,y:0,g:.017/(i*.4+1)}});
 const startPhase=random()*Math.PI*2;
 for(let i=0;i<buffer.length;i++){
   const t=i/rate,x=t/duration,noise=random()*2-1;
   l35=l35*f35+noise*(1-f35);l118=l118*f118+noise*(1-f118);l310=l310*f310+noise*(1-f310);l1050=l1050*f1050+noise*(1-f1050);l2800=l2800*f2800+noise*(1-f2800);l6100=l6100*f6100+noise*(1-f6100);
   const bass=(l118-l35)*10,body=(l310-l118)*5,mid=(l1050-l310)*2.7,grit=(l2800-l1050)*2.4,bright=(l6100-l2800)*2.4,air=noise-l6100;
   // Irregular physical grains: stronger near the sudden crush, sparse down
   // the tail. No periodic sequence or held tonal oscillator.
   const density=lowKind?(.004+.009*(1-x)):material==='glass'?(.020+.035*(1-x)):(.008+.024*(1-x));
   const impulse=random()<density?(random()*.7+.3):0;
   grain=grain*.965+impulse*(random()*.8+.2);grain2=grain2*.91+impulse;pressure=pressure*.9994+(random()<.0008?(.12+random()*.33):0);tail=tail*.998+Math.abs(noise)*.002;
   let resonant=0;for(const o of resonators){const v=o.a*o.x-o.b*o.y+(impulse*noise+noise*Math.exp(-t*45)*.018)*o.g;o.y=o.x;o.x=v;resonant+=v}
   const onset=Math.min(1,t/(lowKind?.039:.0036)),end=clamp((1-x)*(lowKind?5:7)),burst=Math.exp(-t/(kind==='fracture'?.023:.043)),bodyEnv=Math.exp(-t/(kind==='crash'?.18:.12)),gravel=Math.exp(-t/(kind==='settle'?.21:.30));
   let raw=0;
   if(lowKind){
     const swell=(.36+.64*Math.sin(Math.PI*x)**.64)*(.75+.25*Math.sin(startPhase+x*12.2));
     raw=(bass*1.32+body*.84+mid*.16)*(swell+.27*Math.min(1,pressure))+grit*grain*.36+bright*grain2*.08+body*burst*.6;
     // Aperiodic main pressure from confirmed grounded impact is distinguishable
     // from the slower, rising creak of losing a structural support.
     if(kind==='rumble'){const t0=Math.max(0,t-.009),slam=(1-Math.exp(-t0/.012))*Math.exp(-t0/.20);raw+=(bass*1.14+body*.71)*slam; }
   }else if(material==='glass'){
     raw=(bright*.82+air*.5)*burst*.92+(grit*.65+bright*.72+air*.24)*grain*.46*gravel+resonant*.80*gravel+bass*.15*bodyEnv;
   }else if(material==='metal'){
     raw=(body*.42+grit*.61+bright*.45)*burst+resonant*1.3*gravel+mid*grain*.32*gravel+bass*.35*bodyEnv;
   }else{
     const dry=material==='wood'?1.28:material==='soil'?.47:.86,weight=kind==='crash'?1:kind==='fracture'?.69:.48;
     raw=(bass*1.02+body*.85)*bodyEnv*weight+(mid*.55+bright*.38+grit*.95)*burst*dry+(grit*.64+mid*.55+bright*.21)*grain*gravel*dry+resonant*.52*gravel;
   }
   const result=Math.tanh(raw*1.18)*onset*end;buffer[i]=result;peak=Math.max(peak,Math.abs(result));
 }
 const drive=lowKind?1.23:kind==='crash'?1.42:kind==='fracture'?1.18:0,scale=1/Math.max(.001,peak);for(let i=0;i<buffer.length;i++)buffer[i]=drive>0?.92*Math.tanh(buffer[i]*scale*drive)/Math.tanh(drive):buffer[i]*scale*.92;
 buffer[0]=buffer[buffer.length-1]=0;if(kind==='rumble'){let squares=0;for(const x of buffer)squares+=x*x;const rms=Math.sqrt(squares/buffer.length);if(rms>.52){const headroom=.52/rms;for(let i=0;i<buffer.length;i++)buffer[i]*=headroom;}}return buffer;
}
/** Runtime capped polyphony; a mild dynamics stage owns ONLY destruction
 * sounds and feeds the existing master (its existing mute/gain unchanged). */
// All variants are deterministic. A worker prepares the exact same PCM
// while the city loads. A cold or unavailable worker uses the same path
// synchronously. The audio thread still owns scheduling and voice limits.
export function destructionSamples(kind:Kind,material:ImpactMaterial,variant:number){
 return synthesizeDestructionSound(kind,material,variant*1789+113+materials.indexOf(material)*387,24000)
}
export function createDestructionAudio(){
 const ready=new Map<string,Float32Array<ArrayBuffer>>();
 function prime(worker:Worker,prepared?:Map<string,Float32Array<ArrayBuffer>>){
  worker.onerror=e=>{e.preventDefault();worker.terminate()};
  worker.onmessage=({data})=>{
   if(!data){worker.terminate();return}
   if(data.cue){prepared?.set(data.key,data.samples);return}
   if(!buffers.has(data.key))ready.set(data.key,data.samples)
  };
  worker.postMessage(materials)
 }
 const planner=createDestructionSoundPlanner();
 type Voice={source:AudioBufferSourceNode;gain:GainNode;pan:StereoPannerNode;filter:BiquadFilterNode;priority:number};
 const voices=new Set<Voice>(),buffers=new Map<string,AudioBuffer>();
 let context:AudioContext|undefined,bus:DynamicsCompressorNode|undefined,makeup:GainNode|undefined,limiter:WaveShaperNode|undefined,master:GainNode|undefined,peakVoices=0,played=0,voiceDrops=0,occluded=0;
 function stopVoice(v:Voice,now:number){voices.delete(v);try{v.gain.gain.cancelScheduledValues(now);v.gain.gain.setTargetAtTime(0,now,.011);v.source.stop(now+.045)}catch{try{v.source.disconnect();v.gain.disconnect();v.pan.disconnect();v.filter.disconnect()}catch{}}}
 function clear(){if(context)for(const v of [...voices])stopVoice(v,context.currentTime);planner.reset();peakVoices=played=voiceDrops=occluded=0;}
 function ensure(c:AudioContext,m:GainNode){
   if(context===c&&master===m&&bus)return bus;
   if(context||master)clear();try{bus?.disconnect();makeup?.disconnect();limiter?.disconnect()}catch{}buffers.clear();context=c;master=m;
   bus=c.createDynamicsCompressor();bus.threshold.value=-13;bus.knee.value=18;bus.ratio.value=3.3;bus.attack.value=.005;bus.release.value=.22;
   makeup=c.createGain();makeup.gain.value=DESTRUCTION_BUS_MAKEUP;limiter=c.createWaveShaper();const curve=new Float32Array(2049);for(let i=0;i<curve.length;i++)curve[i]=destructionBusLimit(i/(curve.length-1)*2-1);limiter.curve=curve;limiter.oversample='none';bus.connect(makeup).connect(limiter).connect(m);return bus;
 }
 function get(c:AudioContext,p:DestructionSoundPlan){
   const variant=p.seed%3,key=p.kind+':'+p.material+':'+variant;let b=buffers.get(key);
   if(!b){const samples=ready.get(key)??destructionSamples(p.kind,p.material,variant);ready.delete(key);b=c.createBuffer(1,samples.length,24000);b.copyToChannel(samples,0);buffers.set(key,b);}
   return b;
 }
 function update(c:AudioContext|undefined,m:GainNode|undefined,dt:number,l:BeamListener,probe:Probe|undefined,enabled:boolean){
   if(!enabled||!c||!m||c.state!=='running'){if(voices.size||planner.stats().clusters)clear();return;}
   const to=ensure(c,m),plans=planner.step(dt,l,probe);let audibleForeground=0;
   for(const p of plans){
     const massVoice=p.kind==='groan'||p.kind==='rumble';
     // Reserve two slots for actual heavy structural cues rather than
     // allowing the grit of many tiny impacts to consume all polyphony.
     if(voices.size>=voiceCap||!massVoice&&voices.size>=voiceCap-2){voiceDrops++;continue;}
     const source=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain(),pan=c.createStereoPanner();
     source.buffer=get(c,p);source.playbackRate.value=p.rate;filter.type='lowpass';filter.frequency.value=p.cutoff;filter.Q.value=.52;gain.gain.value=p.gain;pan.pan.value=p.pan;
     source.connect(filter).connect(gain).connect(pan).connect(to);
     const v={source,filter,gain,pan,priority:p.priority};voices.add(v);played++;if(p.occluded)occluded++;peakVoices=Math.max(peakVoices,voices.size);
     source.onended=()=>{voices.delete(v);source.disconnect();filter.disconnect();gain.disconnect();pan.disconnect();};source.start(c.currentTime);
     // A critical mix event is acknowledged only once this actual source has started.
     if(massVoice||p.kind==='crash')audibleForeground=Math.max(audibleForeground,clamp((p.gain-.20)/.69));
   }
   return audibleForeground;
 }
 return {prime,cue:planner.cue,update,reset:clear,stats:()=>({...planner.stats(),playing:voices.size,peakVoices,played,voiceDrops,occluded,cachedSamples:buffers.size,preparedSamples:ready.size})};
}
