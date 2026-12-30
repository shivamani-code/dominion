import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicleDamagePlanner,createVehicleDamageSound,synthesizeVehicleDamage,VEHICLE_VOICE_CAP,VEHICLE_SAMPLE_RATE} from '../src/vehicle-damage-sound.ts';
const listener=(x=0,z=0)=>({position:{x,y:1.6,z},right:{x:1,y:0,z:0}});
const event=(id='vehicle-1',hp=80,extra={})=>({id,actor:'vehicle',state:hp===0?'disabled':'damaged',previousState:'damaged',hp,damage:20,point:{x:3,y:.8,z:-4},strength:.75,kind:'direct',sequence:'s1',...extra});
const param=()=>({value:0}),node=()=>({connect(x){return x},disconnect(){},gain:param(),pan:param(),Q:param(),frequency:param(),playbackRate:param(),start(){},stop(){}});
function fakeAudio(){const c={currentTime:0,state:'running',createWaveShaper:node,createBufferSource:node,createBiquadFilter:node,createGain:node,createStereoPanner:node,createBuffer:()=>({copyToChannel(){}})};return {c,m:node(),audio:createVehicleDamageSound()}}
test('confirmed vehicle hit only; inert cast, environmental panic, zero damage, malformed terminal and other actor stay silent',()=>{
 const f=createVehicleDamagePlanner(),l=listener();
 for(const e of [event('p',80,{actor:'pedestrian'}),event('panic',80,{kind:'fear'}),event('spell',80,{kind:'cast'}),event('d',80,{damage:0}),event('d2',80,{point:{x:Infinity,y:0,z:0}}),event('invalid',80,{state:'disabled'}),event('already',0,{previousState:'disabled'}),event('none',0,{state:'damaged'})])assert.equal(f.plan(e,l,0),undefined);
 const hit=f.plan(event(),l,0);assert.equal(hit.kind,'impact');assert.equal(f.stats().valid,1);assert.equal(f.stats().rejected,8);
});
test('actual unique HP-changing ticks in one sustained cast: coalesce hit, no duplicate, terminal plays exactly once at actual transition',()=>{
 const f=createVehicleDamagePlanner(),l=listener();
 assert.equal(f.plan(event('a',92,{damage:8}),l,0).kind,'impact');
 assert.equal(f.plan(event('a',92,{damage:8}),l,.04),undefined);
 assert.equal(f.plan(event('a',86,{damage:6,sequence:'s2'}),l,.05),undefined);
 assert.equal(f.plan(event('a',70,{damage:16,sequence:'s3'}),l,.20).kind,'impact');
 const final=event('a',0,{kind:'area',damage:70,sequence:'s4'});assert.equal(f.plan(final,l,.22).kind,'disabled');
 assert.equal(f.plan(final,l,.26),undefined);assert.equal(f.plan(event('a',0,{sequence:'s2',kind:'debris'}),l,.30),undefined);
 assert.equal(f.stats().valid,4);assert.equal(f.stats().impact,2);assert.equal(f.stats().disabled,1);assert.equal(f.stats().coalesced,1);assert.equal(f.stats().duplicates,3);
 f.reset();assert.equal(f.plan(event('a',92,{damage:8}),l,.32).kind,'impact');
});
test('distance and stereo orientation alter actual source cue; no far autoplay on return',()=>{
 const n=createVehicleDamagePlanner().plan(event(),listener(),0),f=createVehicleDamagePlanner().plan(event(),listener(42),0);
 assert.ok(n.gain>f.gain*3&&n.cutoff>f.cutoff&&n.pan>0&&f.pan<0);
 const p=createVehicleDamagePlanner();assert.equal(p.plan(event('a',0),listener(120),0),undefined);assert.equal(p.plan(event('a',0),listener(),.2),undefined);assert.equal(p.stats().far,1);
});
test('finite deterministic original foley, short distinct impact vs terminal and variants, headroom/quiet ends',()=>{
 for(const k of ['impact','disabled'])for(let variant=0;variant<3;variant++){
   const a=synthesizeVehicleDamage(k,variant),b=synthesizeVehicleDamage(k,variant);assert.deepEqual(a,b);assert.ok(a.every(Number.isFinite));assert.ok(Math.max(...a.map(Math.abs))<=.871);assert.equal(a[0],0);assert.ok(Math.abs(a.at(-1))<.001);assert.ok(a.length/VEHICLE_SAMPLE_RATE<1.2);const rms=Math.sqrt(a.reduce((n,v)=>n+v*v,0)/a.length);assert.ok(rms>.018&&rms<.40);
 }
 assert.ok(synthesizeVehicleDamage('disabled',0).length>synthesizeVehicleDamage('impact',0).length*2);assert.notDeepEqual(synthesizeVehicleDamage('disabled',0).slice(0,1200),synthesizeVehicleDamage('impact',0).slice(0,1200));
 assert.notDeepEqual(synthesizeVehicleDamage('impact',0),synthesizeVehicleDamage('impact',1));
});
test('reserved terminal voice, bounded mixer, no unavailable audio, stop clears active effects and reset identity',()=>{
 const {c,m,audio}=fakeAudio(),l=listener();
 for(let i=0;i<VEHICLE_VOICE_CAP;i++)assert.equal(audio.play(c,m,event('car-'+i),l,true),i<VEHICLE_VOICE_CAP-1);
 assert.equal(audio.play(c,m,event('car-0',0,{sequence:'s2'}),l,true),true);
 assert.equal(audio.play(c,m,event('car-5',0),l,true),false);
 assert.equal(audio.play(c,m,event('muted'),l,false),false);
 assert.equal(audio.play({...c,state:'suspended'},m,event('suspended'),l,true),false);
 assert.equal(audio.stats().peakVoices,VEHICLE_VOICE_CAP);assert.equal(audio.stats().playing,VEHICLE_VOICE_CAP);assert.equal(audio.stats().voiceDrops,2);assert.equal(audio.stats().playedDisabled,1);assert.equal(audio.stats().unavailable,2);
 audio.stop();assert.equal(audio.stats().playing,0);assert.equal(audio.stats().tracked,0);
 assert.equal(audio.play(c,m,event('car-0'),l,true),true);
});
