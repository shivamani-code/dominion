import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createDestructionSoundPlanner,synthesizeDestructionSound,createDestructionAudio,destructionBusLimit} from '../src/destruction-sound.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),L=(x=0,y=1.6,z=0)=>({position:V(x,y,z),right:V(1,0,0)});
const e=(kind,material,p,en=.65,size=2,source={},contact={})=>({position:p,normal:V(0,1,0),material,energy:en,kind,size,fractured:source.structural??false,groundedContact:kind==='contact',source,contact});
const next=(p,l,ray,n=5)=>{const all=[];for(let i=0;i<n;i++)all.push(...p.step(.02,l,ray));return all};
test('only real physical release/contact events can create appropriately aggregated localized cues; isolated minor prop cannot fabricate collapse',()=>{
 const p=createDestructionSoundPlanner(),l=L();
 p.cue(e('release','metal',V(2,1,-4),.09,.35,{id:'prop',structural:false,cause:'field'}),l);
 let plans=next(p,l);assert.ok(plans.length&&plans.every(q=>q.kind==='settle'));assert.equal(p.stats().planned.groan,0);
 p.reset();for(let i=0;i<8;i++)p.cue(e('release','concrete',V(4+i*.2,3+i*.2,-8),.24,2.5,{id:'real-'+i,actor:94,structural:true,cause:i?'lost-support':'direct',proxyMass:2.8}),l);
 plans=next(p,l);assert.ok(plans.some(q=>q.kind==='fracture'));assert.ok(plans.some(q=>q.kind==='groan'&&q.count===8));assert.ok(plans.length<=4);assert.equal(p.stats().releases,8);
 const quiet=next(p,l,undefined,45);assert.equal(quiet.length,0,'no speculative rolling collapse without new actual contact');
 for(let i=0;i<5;i++)p.cue(e('contact','concrete',V(4+i*.2,.1,-8),.53,2.5,{id:'real-'+i,actor:94,structural:true,proxyMass:2.8},{force:70,speed:8,grounded:true,phase:'impact'}),l);
 const wave=next(p,l);assert.ok(wave.some(q=>q.kind==='crash'&&q.count===5));assert.ok(wave.some(q=>q.kind==='rumble'));
 assert.equal(next(p,l,undefined,80).length,0);p.reset();assert.equal(p.stats().events,0);assert.equal(next(p,l).length,0);
});
test('real contact groups preserve distinct glass/metal/mineral and quiet low-speed settling without loud delayed fake impacts',()=>{
 const p=createDestructionSoundPlanner(),l=L();
 for(const [i,m] of ['concrete','concrete','glass','metal'].entries())p.cue(e('contact',m,V(2+i*.2,0,-4),.75,1.5,{structural:true,actor:3},{phase:'impact'}),l);
 let a=next(p,l);assert.ok(a.some(q=>q.material==='concrete'&&q.kind==='crash'));assert.ok(a.some(q=>q.material==='glass'||q.material==='metal'));
 next(p,l,undefined,12);p.cue(e('contact','concrete',V(2,0,-4),.033,.5,{actor:3},{phase:'settling',speed:.24,grounded:true}),l);
 a=next(p,l);assert.ok(a.some(q=>q.kind==='settle'));assert.equal(p.stats().settling,1);assert.ok(a.every(q=>q.kind!=='groan'&&q.kind!=='rumble'));
});
test('actual geometry blocker reduces sound cutoff and gain; distance attenuates and pans; 110m/invalid event silent',()=>{
 function plan(l,ray){const p=createDestructionSoundPlanner();p.cue(e('contact','concrete',V(5,.1,-6),.85,3),l);return next(p,l,ray)[0]}
 const near=plan(L()),far=plan(L(45,1.6,0));assert.ok(near.gain>far.gain&&near.cutoff>far.cutoff&&near.pan>0&&far.pan<0);
 const blocker=new T.Box3(V(2,-1,-4),V(3,4,-2)),blocked=plan(L(),(o,d,len)=>{const h=new T.Ray(V(o.x,o.y,o.z),V(d.x,d.y,d.z)).intersectBox(blocker,V());const l=h?.distanceTo(o);return l!==undefined&&l<=len?l:undefined});
 assert.ok(blocked.occluded&&blocked.gain<near.gain&&blocked.cutoff<near.cutoff);assert.equal(plan(L(130,1.6,0)),undefined);
});
test('planner bounds clustered stress and samples finite, distinct, silent at ends, nonmusic deterministic; 10-voice runtime reserved cap',()=>{
 const p=createDestructionSoundPlanner(),l=L();
 for(let i=0;i<1500;i++)p.cue(e('contact',i%2?'concrete':'glass',V((i%40)-20,0,-8-(i%5)),.35,.7,{actor:i%25},{phase:'impact'}),l);
 assert.ok(p.stats().peakClusters<=10);assert.ok(next(p,l).length<=4);assert.ok(p.stats().dropped>0);
 for(const kind of ['fracture','crash','settle','groan','rumble'])for(const m of ['concrete','glass','metal','wood','soil','unknown']){
   const a=synthesizeDestructionSound(kind,m,1234);assert.equal(a[0],0);assert.equal(a.at(-1),0);assert.ok(a.every(Number.isFinite));assert.ok(Math.max(...a.map(Math.abs))<=.925);
   const rms=Math.sqrt(a.reduce((acc,v)=>acc+v*v,0)/a.length);assert.ok(rms>.018&&rms<.55);
 }
 const a=synthesizeDestructionSound('crash','concrete',11),b=synthesizeDestructionSound('crash','glass',11),c=synthesizeDestructionSound('crash','concrete',12);assert.notDeepEqual(a.slice(0,400),b.slice(0,400));assert.notDeepEqual(a.slice(0,400),c.slice(0,400));
 assert.ok(Math.abs(destructionBusLimit(20))<.94&&destructionBusLimit(.25)===.25);
 const param=()=>({value:0,cancelScheduledValues(){},setTargetAtTime(){}}),node=()=>({connect(x){return x},disconnect(){},gain:param(),pan:param(),Q:param(),frequency:param(),playbackRate:param(),threshold:param(),knee:param(),ratio:param(),attack:param(),release:param(),start(){},stop(){}});
 const context={currentTime:0,state:'running',createDynamicsCompressor:node,createWaveShaper:node,createBufferSource:node,createBiquadFilter:node,createGain:node,createStereoPanner:node,createBuffer:()=>({copyToChannel(){}})},master=node(),audio=createDestructionAudio();
 for(let i=0;i<24;i++){for(let j=0;j<7;j++)audio.cue(e('contact','concrete',V(j,0,-9),.8,2.5,{actor:j},{phase:'impact'}),l);context.currentTime+=.06;audio.update(context,master,.06,l,undefined,true);}
 assert.ok(audio.stats().peakVoices<=10&&audio.stats().voiceDrops>0&&audio.stats().played>0);audio.update(context,master,.02,l,undefined,false);assert.equal(audio.stats().playing,0);assert.equal(audio.stats().clusters,0);
});
test('measured structural source materialMix supplies a small real composite glass/metal accent without incrementing physical release count',()=>{
 const p=createDestructionSoundPlanner(),l=L();
 p.cue(e('release','concrete',V(1,1,-3),.85,3,{id:'composite',actor:24,structural:true,proxyMass:3,cause:'direct',materialMix:{concrete:.62,glass:.38}}),l);
 const result=next(p,l);assert.ok(result.some(x=>x.kind==='fracture'&&x.material==='concrete'));
 const glass=result.find(x=>x.kind==='fracture'&&x.material==='glass');assert.ok(glass&&glass.gain<result.find(x=>x.material==='concrete').gain);
 assert.equal(p.stats().events,1);assert.equal(p.stats().releases,1);assert.equal(p.stats().planned.groan,0);
});
