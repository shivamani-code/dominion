import type {BeamListener} from './beam-sound';
import {terrainCommitStrength,type TerrainCommit} from './terrain-contact-feel.ts';
const hz=24000,clamp=(x:number,a=0,b=1)=>Math.min(b,Math.max(a,x));
const distance=(a:TerrainCommit['point'],b:TerrainCommit['point'])=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const random=(seed:number)=>{let s=(seed|0)||1;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return(s>>>0)/4294967296}};
/** Original, non-musical acoustic response of a deforming asphalt bed:
 * initial tensile snap, compression pressure, cascading granular chipping,
 * delayed and naturally quiet tail. The grain tail is the acoustic decay
 * of ONE changed ground surface, NOT separately spawned physics impacts. */
export function synthesizeTerrainContact(variant:number,weight:number){
 const duration=1.12+weight*.31,n=Math.round(duration*hz),a=new Float32Array(n),rng=random(97139+(variant+1)*74311+Math.round(weight*17)*2971);
 let lo=0,body=0,mid=0,hi=0,chip1=0,chip2=0,chip3=0,peak=0,phase=0;
 const band=(f:number)=>1-Math.exp(-2*Math.PI*f/hz),k0=band(80),k1=band(290),k2=band(1050),k3=band(3860);
 const pulseHz=48+rng()*12;
 // Aperiodic snapping ridges across the first quarter-second; all bounded.
 const fractures=Array.from({length:8},(_,i)=>({start:.012+i*.021+rng()*.037,weight:(1-i*.08)*(.39+.61*rng()),width:.006+rng()*.015}));
 for(let i=0;i<n;i++){
  const t=i/hz,w=rng()*2-1;lo+=(w-lo)*k0;body+=(w-body)*k1;mid+=(w-mid)*k2;hi+=(w-hi)*k3;
  const snap=(1-Math.exp(-t/.0011))*Math.exp(-t/.018);
  const load=Math.max(0,t-.022),pressure=(1-Math.exp(-load/.028))*Math.exp(-load/.22);
  const dust=Math.exp(-Math.max(0,t-.045)/.39)*(1-Math.exp(-t/.032));
  let packet=0;for(const f of fractures){const s=t-f.start;if(s>=0)packet+=f.weight*(1-Math.exp(-s/.001))*Math.exp(-s/f.width)}
  if(rng()<.004+(.016*Math.exp(-t/.34)))chip1=(.4+.6*rng())*Math.sign(w);
  if(rng()<.008+(.022*Math.exp(-t/.27)))chip2=(.2+.8*rng())*Math.sign(w);
  if(rng()<.0015)chip3=(.1+.5*rng())*Math.sign(w);
  chip1*=.985;chip2*=.938;chip3*=.9976;
  phase+=2*Math.PI*pulseHz*(1+.26*Math.exp(-load/.06))/hz;
  // The low-mid layer translates on small speakers, unlike only sub-bass.
  const thump=(lo*5.9+(body-lo)*3.2+Math.sin(phase)*.26)*pressure*(.8+weight*.64);
  const crack=((hi-mid)*2.15+(w-hi)*.72)*(snap+packet*.31);
  const rubble=((mid-body)*2*chip1+(hi-mid)*2.3*chip2+(body-lo)*2.0*chip3)*dust*(.66+.46*weight);
  const v=Math.tanh((thump+crack+rubble)*1.7)*Math.min(1,(duration-t)/.10);
  a[i]=v;peak=Math.max(peak,Math.abs(v));
 }
 const g=.9/Math.max(.001,peak);for(let i=0;i<n;i++)a[i]*=g;a[0]=a[n-1]=0;return a;
}
export function createTerrainContactSound(){
 let ctx:AudioContext|undefined,at=-10,lastPoint:TerrainCommit['point']|undefined,seq=0,played=0,duplicates=0,peak=0,lastGain=0,lastPan=0;
 const voices=new Set<AudioBufferSourceNode>(),cache=new Map<string,AudioBuffer>();
 function stop(){for(const s of [...voices]){try{s.stop()}catch{}voices.delete(s)}at=-10;lastPoint=undefined}
 function matches(e:TerrainCommit,c:AudioContext|undefined){
   if(e.slot!==8||e.kind!=='impact'||!lastPoint||!c||!e.point)return false;
   return c.currentTime-at<=.095&&distance(e.point,lastPoint)<=1.3;
 }
 function play(c:AudioContext|undefined,master:GainNode|undefined,e:TerrainCommit,l:BeamListener,enabled:boolean){
  const power=terrainCommitStrength(e);if(!power||!enabled||!c||!master||c.state!=='running')return 0;
  if(ctx!==c){stop();cache.clear();ctx=c}
  const now=c.currentTime;if(lastPoint&&now-at<=.095&&distance(e.point,lastPoint)<=1.3){duplicates++;return 0}
  at=now;lastPoint={x:e.point.x,y:e.point.y,z:e.point.z};
  const d=distance(e.point,l.position);if(!Number.isFinite(d)||d>92||voices.size>=3)return 0;
  const dx=e.point.x-l.position.x,dy=e.point.y-l.position.y,dz=e.point.z-l.position.z;
  lastPan=clamp((dx*l.right.x+dy*l.right.y+dz*l.right.z)/Math.max(1,d),-.91,.91);
  lastGain=1.15*power/(1+(d/22)**2);
  const variant=seq++%3,grade=power>.65?1:.55,key=variant+':'+grade;let b=cache.get(key);
  if(!b){const a=synthesizeTerrainContact(variant,grade);b=c.createBuffer(1,a.length,hz);b.copyToChannel(a,0);cache.set(key,b)}
  const s=c.createBufferSource(),filter=c.createBiquadFilter(),g=c.createGain(),p=c.createStereoPanner();
  s.buffer=b;s.playbackRate.value=1+(variant-1)*.035;filter.type='lowpass';filter.frequency.value=clamp(10200/(1+d*.043),850,10200);filter.Q.value=.7;
  g.gain.value=lastGain;p.pan.value=lastPan;s.connect(filter).connect(g).connect(p).connect(master);
  voices.add(s);played++;peak=Math.max(peak,voices.size);s.onended=()=>{voices.delete(s);s.disconnect();filter.disconnect();g.disconnect();p.disconnect()};s.start(now);
  return clamp(lastGain);
 }
 return {play,matches,stop,stats:()=>({played,duplicates,peak,active:voices.size,lastGain,lastPan})};
}
