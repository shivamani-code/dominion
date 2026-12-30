import type {BeamListener} from './beam-sound';
type V={x:number;y:number;z:number};
type Kind='hostile'|'crash';
const hz=24000,clamp=(x:number,a=0,b=1)=>Math.min(b,Math.max(a,x)),finite=(v:V|undefined)=>!!v&&Number.isFinite(v.x+v.y+v.z);
function random(seed:number){let s=seed||1;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296}}
/** Original game foley for a confirmed armored-machine impact and a real
 * subsequent ground crash. Noise bands plus short damped body resonances,
 * no recording, score, tune or imitation of protected source audio. */
export function synthesizeBattleContact(kind:Kind,variant:number){
 const crash=kind==='crash',duration=crash?1.25:.43,a=new Float32Array(Math.ceil(duration*hz)),rng=random(49872+78971*variant+(crash?817493:0));
 const f=(f:number)=>1-Math.exp(-2*Math.PI*f/hz),a0=f(95),a1=f(420),a2=f(1850),a3=f(5800);
 const modes=(crash?[117,314,537,1123]:[296,811,1811,3637]).map((freq,i)=>{const p=Math.exp(-1/((.09+.06*Number(crash))*hz/(1+.32*i)));return{a:2*p*Math.cos(2*Math.PI*freq*(.93+.14*rng())/hz),b:p*p,x:0,y:0,g:.031/(i+1)}});
 let low=0,mid=0,high=0,br=0,chip=0,drag=0,phase=0,peak=0;
 for(let i=0;i<a.length;i++){
   const t=i/hz,n=rng()*2-1,attack=(1-Math.exp(-t/.0017)),burst=attack*Math.exp(-t/(crash?.051:.021));
   low+=(n-low)*a0;mid+=(n-mid)*a1;high+=(n-high)*a2;br+=(n-br)*a3;
   const b=Math.max(0,t-.016),pressure=(1-Math.exp(-b/.017))*Math.exp(-b/(crash?.29:.06));
   const grit=br-high,air=n-br;
   if(rng()<.004+.018*Math.exp(-t/(crash?.24:.12)))chip=(.3+.7*rng())*Math.sign(n);else chip*=.951;
   if(rng()<.001+(.004*Number(crash)))drag=(rng()*2-1)*.8;else drag*=.996;
   let metal=0;for(const m of modes){const z=m.a*m.x-m.b*m.y+n*m.g*burst;m.y=m.x;m.x=z;metal+=z}
   phase+=2*Math.PI*(crash?54:99)*(1+.24*Math.exp(-t/.028))/hz;
   const body=(low*3.9+.22*Math.sin(phase))*burst+(low*4.2+(mid-low)*2.55)*pressure*(crash?1.05:.42),
     hatch=(grit*2.2+(high-mid)*1.15+air*.22)*burst,
     ringing=metal*(crash?.65:.92)*(1+.24*pressure),chips=(grit*chip*1.8+drag*(high-mid)*.65)*Math.exp(-b/(crash?.34:.12))*(.5+.50*pressure);
   const v=Math.tanh((body+hatch+ringing+chips)*1.75)*Math.min(1,(duration-t)/.046);a[i]=v;peak=Math.max(peak,Math.abs(v));
 }
 const gain=.9/Math.max(.001,peak);let sq=0;for(let i=0;i<a.length;i++){a[i]*=gain;sq+=a[i]*a[i]}const rms=Math.sqrt(sq/a.length);
 if(rms>.49)for(let i=0;i<a.length;i++)a[i]*=.49/rms;a[0]=a[a.length-1]=0;return a;
}
export function createBattleContactSound(){
 let ctx:AudioContext|undefined,seq=0,contacts=0,crashes=0,dropped=0,peak=0,lastGain=0,lastPan=0,lastKind:Kind|null=null;
 const seen=new Map<string,number>(),voices=new Set<AudioBufferSourceNode>(),cache=new Map<string,AudioBuffer>();
 function stop(){for(const s of [...voices]){try{s.stop()}catch{}voices.delete(s)}seen.clear()}
 function play(c:AudioContext|undefined,m:GainNode|undefined,kind:Kind,point:V,l:BeamListener,enabled:boolean){
   if(!enabled||!c||!m||c.state!=='running'||!finite(point)||!['hostile','crash'].includes(kind))return false;
   if(ctx!==c){stop();cache.clear();ctx=c}const now=c.currentTime;
   const key=kind+':'+[Math.round(point.x*1.3),Math.round(point.y*1.3),Math.round(point.z*1.3)].join(','),prior=seen.get(key);
   if(prior!==undefined&&now-prior<(kind==='hostile'?.17:.42)||voices.size>=5){dropped++;return false}
   const dx=point.x-l.position.x,dy=point.y-l.position.y,dz=point.z-l.position.z,d=Math.hypot(dx,dy,dz);
   if(d>88||!Number.isFinite(d))return false;
   const pan=clamp((dx*l.right.x+dy*l.right.y+dz*l.right.z)/Math.max(1,d),-.92,.92),gain=(kind==='crash'?1.22:.86)/(1+(d/(kind==='crash'?24:17))**2);
   const variant=seq++%4,id=kind+':'+variant;let b=cache.get(id);if(!b){const a=synthesizeBattleContact(kind,variant);b=c.createBuffer(1,a.length,hz);b.copyToChannel(a,0);cache.set(id,b)}
   const src=c.createBufferSource(),filter=c.createBiquadFilter(),g=c.createGain(),p=c.createStereoPanner();src.buffer=b;src.playbackRate.value=1+(variant-1.5)*.025;filter.type='lowpass';filter.Q.value=.57;filter.frequency.value=clamp(9850/(1+d*.048),950,9850);g.gain.value=gain;p.pan.value=pan;
   src.connect(filter).connect(g).connect(p).connect(m);voices.add(src);src.onended=()=>{voices.delete(src);src.disconnect();filter.disconnect();g.disconnect();p.disconnect()};src.start(now);
   if(seen.size>=64)seen.delete(seen.keys().next().value!);seen.set(key,now);kind==='hostile'?contacts++:crashes++;lastGain=gain;lastPan=pan;lastKind=kind;peak=Math.max(peak,voices.size);
   return true;
 }
 return {play,stop,stats:()=>({contacts,crashes,dropped,peak,playing:voices.size,lastKind,lastGain,lastPan})};
}
