import type {EnemyAudioClass,EnemyAudioCue} from './sound.ts';
export const enemyTypes=['soldier','robot','mech','tank','drone','heavyDrone','gunship'] as const;
export const enemyCues=['step','fire','hit','defeat','crash','arrival'] as const;
export const enemyProfile={
 // weight, mechanical resonance, coarse texture, audible reach
 soldier:[.36,147,.73,15],robot:[.64,276,.50,18],mech:[1,100,.61,31],tank:[1,83,.72,36],
 drone:[.36,650,.38,22],heavyDrone:[.79,337,.54,31],gunship:[1,180,.59,42]
} as const;
export const enemyAerial=(a:EnemyAudioClass)=>a==='drone'||a==='heavyDrone'||a==='gunship';
export const enClamp=(x:number,a=0,b=1)=>Math.min(b,Math.max(a,x));

const enSeed=(seed:number)=>{let s=seed||1;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296}};
export const enRate=24000;
/** Fictional role-specific sound design. These are original nonmusical
 * noise and damped material resonances, not weapon recordings/real hardware.
 * Short soft soldier foley, joint chatter in the robot, heavy pressure in
 * the mech, thin electric rasp for the light drone and deep hull thumps for
 * heavy craft. No voice, song, external assets, or tactical signal. */
export function synthesizeEnemyCue(archetype:EnemyAudioClass,kind:EnemyAudioCue,variant=0){
 if(kind==='arrival')return synthesizeEnemyArrival(archetype,variant);
 const [mass,hz,grain]=enemyProfile[archetype],human=archetype==='soldier',step=kind==='step',fire=kind==='fire',hit=kind==='hit',down=kind==='defeat'||kind==='crash',
   duration=step?.17+mass*.27:hit?.20+mass*.25:fire?.17+mass*.36:human?.43:kind==='crash'?.69+mass*.85:.55+mass*.65,
   a=new Float32Array(Math.ceil(duration*enRate)),rng=enSeed((enemyTypes.indexOf(archetype)+1)*63719+(enemyCues.indexOf(kind)+1)*99173+(variant+1)*16217),
   factor=(f:number)=>1-Math.exp(-2*Math.PI*f/enRate),loA=factor(120),bodyA=factor(460),midA=factor(1760),hiA=factor(5400);
 const modes=(human?[hz]:[hz,hz*2.31,hz*4.18]).map((freq,i)=>{const p=Math.exp(-1/((human?.027:.043+mass*.08)*enRate/(1+.46*i)));return{a:2*p*Math.cos(2*Math.PI*freq*(.94+.12*rng())/enRate),b:p*p,x:0,y:0,g:.027/(1+i)}});
 let lo=0,body=0,mid=0,hi=0,pulse=0,rattle=0,phase=0,peak=0;
 const second=step?.035+mass*.017:fire?.035:hit?.023:.055+mass*.06;
 for(let i=0;i<a.length;i++){
  const t=i/enRate,w=rng()*2-1;lo+=(w-lo)*loA;body+=(w-body)*bodyA;mid+=(w-mid)*midA;hi+=(w-hi)*hiA;
  const on=(1-Math.exp(-t/(fire?.002:.0017))),transient=on*Math.exp(-t/(step?.033+mass*.023:hit?.025:fire?.027+mass*.025:.058));
  const k=Math.max(0,t-second),settle=(1-Math.exp(-k/(down?.012:.006)))*Math.exp(-k/(down?.25+mass*.20:fire?.051+mass*.045:.047+mass*.045));
  if(rng()<.005+.023*Math.exp(-t/.13))pulse=(.25+.75*rng())*Math.sign(w);else pulse*=.931;
  if(rng()<.001+.004*mass)rattle=(rng()*2-1);else rattle*=down?.995:.981;
  phase+=2*Math.PI*(41+(1-mass)*51)*(1+.34*Math.exp(-t/.04))/enRate;
  let ring=0;for(const m of modes){const z=m.a*m.x-m.b*m.y+w*m.g*transient;m.y=m.x;m.x=z;ring+=z}
  const low=(lo*4.6+(body-lo)*2.3+.24*Math.sin(phase)*mass)*(transient+.74*settle)*(.55+.65*mass);
  const skin=(mid-body)*2.3*transient*(human?1:.45),bright=(hi-mid)*2.15+(w-hi)*.4;
  const texture=bright*(grain*pulse*settle+.28*transient)+(mid-body)*rattle*settle*.55;
  // Enemy cue timing is one-shot audio only. Current character/physics event
  // is the only trigger; no inferred shot, movement, health, or hit.
  const electric=fire?(bright*.95+(mid-body)*.9)*(transient+.51*settle)*(human?.71:1):0;
  const collapse=down&&!human?(body-lo)*2.8*rattle*Math.exp(-t/(.32+mass*.22))*settle:0;
  const sample=Math.tanh(1.65*(low+skin+texture+ring*(human?.18:.62)*(!fire?1:.6)+electric+collapse))*Math.min(1,(duration-t)/.033);
  a[i]=sample;peak=Math.max(peak,Math.abs(sample));
 }
 let sq=0;const gain=.88/Math.max(.0001,peak);for(let i=0;i<a.length;i++){a[i]*=gain;sq+=a[i]*a[i]}
 const rms=Math.sqrt(sq/a.length);if(rms>.49)for(let i=0;i<a.length;i++)a[i]*=.49/rms;
 a[0]=a[a.length-1]=0;return a;
}
/** Virtual deployment one-shot: smooth rising movement texture, not a
 * weapon cue, damage event or fictitious landing blast. Ground roles get
 * cloth/servo readiness; aerial roles get a short approach/coil swell.
 * Heavy arrivals lean into lower noisy body pressure, not musical pitch. */
export function synthesizeEnemyArrival(archetype:EnemyAudioClass,variant=0){
 const [mass]=enemyProfile[archetype],air=enemyAerial(archetype),human=archetype==='soldier',duration=air?.39+mass*.37:.29+mass*.30,
   a=new Float32Array(Math.ceil(duration*enRate)),r=enSeed(492711+(enemyTypes.indexOf(archetype)+1)*93491+(variant+1)*11777);
 const lp=(f:number)=>1-Math.exp(-2*Math.PI*f/enRate),lowA=lp(68),bodyA=lp(220),midA=lp(1120),highA=lp(4500);
 let low=0,body=0,mid=0,hi=0,grain=0,waver=0,peak=0;
 for(let i=0;i<a.length;i++){
   const t=i/enRate,x=t/duration,w=r()*2-1;low+=(w-low)*lowA;body+=(w-body)*bodyA;mid+=(w-mid)*midA;hi+=(w-hi)*highA;
   waver+=(w-waver)*.0019;if(r()<.0025)grain=(r()*2-1)*.52;else grain*=.985;
   // Smooth broad acceleration envelope; never the abrupt attack in
   // synthesizeEnemyCue(hit/crash). Grain represents virtual cloth/servo
   // motion, not actual weapon or bird/drone reproduction.
   const swell=Math.sin(Math.PI*enClamp(x))**1.48,bodyPressure=(low*4.1+(body-low)*2.45)*mass,
     hiss=(hi-mid)*(.46+.80*(1-mass))+(w-hi)*.21,texture=(mid-body)*grain*(human?1.7:.91),
     readiness=(mid-body)*(air?.75:.63)+waver*.55;
   const raw=air?bodyPressure*.94+hiss*.76+readiness:human?hiss*.66+texture*.83+bodyPressure*.18:bodyPressure+texture+hiss*.35;
   const sample=Math.tanh(raw*swell*1.5)*Math.min(1,t/.025);a[i]=sample;peak=Math.max(peak,Math.abs(sample));
 }
 const gain=.76/Math.max(.0001,peak);for(let i=0;i<a.length;i++)a[i]*=gain;a[0]=a[a.length-1]=0;return a;
}
/** Distinct imaginary aerial signatures using continuous, non-musical
 * electromechanical noise. Loop is cross-faded; no periodic tune. */
export function enemyAirLoop(archetype:'drone'|'heavyDrone'|'gunship'){
 const [mass]=enemyProfile[archetype],n=Math.round(enRate*4.2),fade=Math.round(enRate*.17),a=new Float32Array(n+fade),b=new Float32Array(n),rng=enSeed(119713+enemyTypes.indexOf(archetype)*65137);
 let low=0,mid=0,air=0,slow=0,buzz=0;
 for(let i=0;i<a.length;i++){
  const w=rng()*2-1;low+=(w-low)*(.02+.055*(1-mass));mid+=(w-mid)*.17;air+=(w-air)*.54;slow+=(w-slow)*.00027;buzz+=(w-buzz)*.0036;
  const swell=1+enClamp(slow*24,-.25,.25),v=low*(archetype==='gunship'?4.2:archetype==='heavyDrone'?3.25:1.5)+(mid-low)*(archetype==='drone'?2.0:1.15)+(air-mid)*(archetype==='drone'?1.23:.28)+(w-air)*.16+buzz*.33;
  a[i]=Math.tanh(v*swell*1.32)*.71;
 }
 for(let i=0;i<n;i++){const t=enClamp(i/Math.max(1,fade-1)),w=t*t*(3-2*t);b[i]=i<fade?a[n+i]*(1-w)+a[i]*w:a[i]}b[n-1]=b[0];return b;
}
