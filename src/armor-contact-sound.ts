import type {PlayerContact,ContactSurface} from './player';
import type {BeamListener} from './beam-sound';

type StepKind='landing'|'footstep';
const clamp=(n:number,a=0,b=1)=>Math.min(b,Math.max(a,n));
const surfaces:ContactSurface[]=['asphalt','stone','grass','metal','wood','unknown'];
const rateHz=24000,capacity=4;
const profiles:Record<ContactSurface,readonly [number,number,number,number,number]>={
 // low body, sole skin, texture grain, surface ring, center frequency (Hz)
 asphalt:[.89,.65,.61,.035,167],stone:[.92,.85,.23,.14,241],grass:[.49,.30,.38,.012,113],
 metal:[.88,.87,.16,.70,488],wood:[.77,.62,.34,.43,155],unknown:[.79,.58,.38,.05,201]
};
function random(seed:number){let v=(seed|0)||1;return ()=>{v^=v<<13;v^=v>>>17;v^=v<<5;return (v>>>0)/4294967296}}
/** Original contact foley: broad sole strike, delayed sole loading or grit,
 * then a tiny, short, separately timed plate rattle. These are noise/decaying
 * material resonances, not melodic notes or borrowed recordings. */
export function armorFootprint(surface:ContactSurface,kind:StepKind,variant:number){
 const land=kind==='landing',grass=surface==='grass',metal=surface==='metal',wood=surface==='wood';
 const [body,skin,grain,ring,hz]=profiles[surface]??profiles.unknown;
 const rand=random((surfaces.indexOf(surface)+2)*835879+(variant%4+1)*74111+(land?154576:0));
 const duration=land?.405:grass?.215:.205,r=rateHz,out=new Float32Array(Math.ceil(r*duration));
 const heelDelay=(land?.045:.020)+rand()*(land?.027:.015),leather=.053+rand()*.029,drag=(grass||surface==='asphalt'?.086:.049)*(land?1.12:1);
 const bodyHz=(land?61:86)*(.92+rand()*.16)*(grass?.81:1),thud=land?.076:.043;
 const gritTail=grass?.085:metal?.025:.053,ringTime=metal?.108:wood?.075:.039;
 const gait=variant%2?1.035:.966,omega=2*Math.PI/r;
 const lowA=1-Math.exp(-omega*130),midA=1-Math.exp(-omega*850),hiA=1-Math.exp(-omega*3400);
 const pole=Math.exp(-1/(ringTime*r)),poles=[hz,hz*(metal?2.61:2.27)].map((f,i)=>({a:2*pole*Math.cos(omega*f*gait*(.96+.08*rand())),b:pole*pole,x:0,y:0,g:i?.025:.05}));
 let lo=0,mid=0,hi=0,chip=0,phase=0,peak=0;
 for(let i=0;i<out.length;i++){
   const t=i/r,n=rand()*2-1;lo+=(n-lo)*lowA;mid+=(n-mid)*midA;hi+=(n-hi)*hiA;
   const grit=hi-mid,air=n-hi;
   const attack=1-Math.exp(-t/(land?.004:.009));
   const heel=attack*Math.exp(-t/thud),s=Math.max(0,t-heelDelay),sole=(1-Math.exp(-s/.004))*Math.exp(-s/drag);
   const g=Math.max(0,t-leather),joint=(1-Math.exp(-g/.0026))*Math.exp(-g/.027);
   phase+=omega*bodyHz*(1+.32*Math.exp(-t/.022));
   if(rand()<(.032*heel+.014*sole+.002*joint))chip=.40+.60*rand();else chip*=grass?.949:.900;
   let resonance=0;
   const excite=n*(heel*Math.exp(-t/.025)+sole*.12);
   for(const m of poles){const z=m.a*m.x-m.b*m.y+excite*m.g;m.y=m.x;m.x=z;resonance+=z}
   const strike=(lo*(land?3.1:1.25)+Math.sin(phase)*(land?.14:.025))*body*heel;
   const soleSkin=mid*skin*1.65*heel+grit*skin*.73*heel+mid*sole*(grass?.97:.59);
   const texture=(grit*1.5+air*.47)*chip*grain*(heel+sole)*Math.exp(-Math.max(0,t-heelDelay)/(.07+gritTail));
   const sparsePlate=(grit*1.3+air*.52)*joint*((land?.17:.11)+.20*chip);
   const sample=Math.tanh(1.8*(strike+soleSkin+texture+resonance*ring*.21+sparsePlate))*Math.min(1,(duration-t)/.010);
   out[i]=sample;peak=Math.max(peak,Math.abs(sample));
 }
 // Preserve material difference, with a bounded maximum even on near landings.
 const makeup=Math.min(1.48,.88/Math.max(.001,peak));for(let i=0;i<out.length;i++)out[i]*=makeup;
 out[0]=out[out.length-1]=0;return out;
}
export function createArmorContactSound(){
 let context:AudioContext|undefined,seq=0,played=0,skipped=0,peak=0,last:{surface:ContactSurface;kind:StepKind;variant:number;gain:number;pan:number}|undefined;
 const voices=new Set<AudioBufferSourceNode>(),cache=new Map<string,AudioBuffer>();
 function stop(){for(const s of [...voices]){try{s.stop()}catch{}voices.delete(s)}}
 function play(c:AudioContext,m:GainNode,contact:PlayerContact,l:BeamListener|undefined){
   if(!contact.grounded||(contact.kind!=='footstep'&&contact.kind!=='landing')||!Number.isFinite(contact.strength)||!contact.position||!Number.isFinite(contact.position.x+contact.position.y+contact.position.z))return false;
   if(c.state!=='running'||voices.size>=capacity){skipped++;return false}
   if(c!==context){stop();cache.clear();context=c}
   const surface=surfaces.includes(contact.surface)?contact.surface:'unknown',kind=contact.kind,variant=(seq++)%4;
   let att=1,side=0;
   if(l){const dx=contact.position.x-l.position.x,dy=contact.position.y-l.position.y,dz=contact.position.z-l.position.z,d=Math.hypot(dx,dy,dz);
     if(!Number.isFinite(d)||d>40){skipped++;return false}
     att=1/(1+(d/13.6)**2);
     side=clamp((dx*l.right.x+dy*l.right.y+dz*l.right.z)/Math.max(1.1,d),-.8,.8);
   }
   const gain=(kind==='landing'?.55:.17)*(.55+.65*clamp(contact.strength))*att;
   const key=kind+':'+surface+':'+variant;let buffer=cache.get(key);
   if(!buffer){const data=armorFootprint(surface,kind,variant);buffer=c.createBuffer(1,data.length,rateHz);buffer.copyToChannel(data,0);cache.set(key,buffer)}
   const s=c.createBufferSource(),g=c.createGain(),pan=c.createStereoPanner();
   s.buffer=buffer;s.playbackRate.value=(variant%2?.982:1.018)*(kind==='landing'?1-.082*clamp(contact.strength):1+.037*clamp(contact.strength));
   g.gain.value=gain;pan.pan.value=side;s.connect(g).connect(pan).connect(m);
   voices.add(s);peak=Math.max(peak,voices.size);last={kind,surface,variant,gain,pan:side};played++;
   s.onended=()=>{voices.delete(s);s.disconnect();g.disconnect();pan.disconnect()};s.start(c.currentTime);
   return true;
 }
 return {play,stop,stats:()=>({played,skipped,peak,active:voices.size,cached:cache.size,cap:capacity,last:last&&{...last}})}
}
