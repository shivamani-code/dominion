import test from 'node:test';
import assert from 'node:assert/strict';
import {planSoundscape,soundscapeLoop,soundscapeBusLimit,createMotionSoundscape,SOUNDSCAPE_MAX_VOICES,SOUNDSCAPE_BUS_CEILING,SOUNDSCAPE_SAMPLE_RATE} from '../src/motion-soundscape.ts';
const listener=(x=0,y=1.6,z=0)=>({position:{x,y,z},right:{x:1,y:0,z:0}}),motion=(extra={})=>({flying:false,grounded:true,speed:0,vertical:0,dash:false,casting:false,...extra}),car=(id,x,z,speed=5,disabled=false)=>({id,point:{x,y:.73,z},speed,disabled});
test('true swept horizontal or vertical flight drives wind; blocked input, ground, stationary hover and invalid velocity remain silent; cast/dash duck',()=>{
 const l=listener();for(const f of [motion({speed:3.25}),motion({flying:true,grounded:false,speed:0}),motion({flying:true,grounded:false,speed:.05,vertical:.1}),motion({flying:true,grounded:false,speed:NaN})])assert.deepEqual(planSoundscape(f,l,[]),[]);
 const rise=planSoundscape(motion({flying:true,grounded:false,vertical:5.75}),l,[])[0],cruise=planSoundscape(motion({flying:true,grounded:false,speed:8}),l,[])[0],boost=planSoundscape(motion({flying:true,grounded:false,speed:13.6}),l,[])[0];assert.equal(rise.kind,'wind');assert.ok(rise.gain<cruise.gain&&cruise.gain<boost.gain&&cruise.cutoff<boost.cutoff);assert.equal(boost.pan,0);
 const casting=planSoundscape(motion({flying:true,grounded:false,speed:13.6,casting:true}),l,[])[0],dash=planSoundscape(motion({flying:true,grounded:false,speed:24.5,dash:true}),l,[])[0];assert.ok(casting.gain<boost.gain*.5&&dash.gain<boost.gain);
});
test('nearest actual moving car only; listener distance/height/pan, disabled and stopped silent, two stable rolling voices',()=>{
 const l=listener(),cars=[car('left',-4,0,6),car('right',5,0,6),car('far',10,0,6),car('disabled',1,0,8,true),car('parked',.5,0,0),car('out',41,0,9)];
 const p=planSoundscape(motion(),l,cars);assert.equal(p.length,2);assert.equal(p[0].id,'car:left');assert.equal(p[1].id,'car:right');assert.ok(p[0].pan<-.8&&p[1].pan>.8&&p[0].gain>p[1].gain);
 const elevated=planSoundscape(motion(),listener(0,38,0),cars);assert.ok(elevated.every(a=>a.gain<p[0].gain*.15));assert.deepEqual(planSoundscape(motion(),listener(0,60,0),cars),[]);
 const nearEqual=[car('a',5,0,5),car('b',5.1,0,5),car('c',5.3,0,5)];assert.ok(planSoundscape(motion(),l,nearEqual,new Set(['car:c'])).some(p=>p.id==='car:c'));
 const changed=planSoundscape(motion(),l,[car('left',4,0,6)]);assert.ok(changed[0].pan>0);assert.equal(planSoundscape(motion(),l,[car('left',4,0,0)])[0],undefined);
});
test('seam-safe original noise, distinct wind and road profiles, finite deterministic samples and bounded dedicated mix',()=>{
 for(const k of ['wind','rolling'])for(let i=0;i<2;i++){
  const a=soundscapeLoop(k,i);assert.equal(a.length,Math.round(SOUNDSCAPE_SAMPLE_RATE*4.8));assert.equal(a[0],a.at(-1));assert.ok(a.every(Number.isFinite));assert.ok(Math.max(...a.map(Math.abs))<.851);const rms=Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);assert.ok(rms>.08&&rms<.65);assert.deepEqual(a,soundscapeLoop(k,i));
 }
 assert.notDeepEqual(soundscapeLoop('wind',0).slice(0,1000),soundscapeLoop('rolling',0).slice(0,1000));assert.notDeepEqual(soundscapeLoop('rolling',0).slice(0,1000),soundscapeLoop('rolling',1).slice(0,1000));
 assert.equal(soundscapeBusLimit(0),0);assert.ok(Math.abs(soundscapeBusLimit(10))<SOUNDSCAPE_BUS_CEILING);assert.ok(SOUNDSCAPE_BUS_CEILING*.14<.07);
});
function mock(){const param=()=>({value:0,setTargetAtTime(v){this.value=v}}),node=()=>({connect(x){return x},disconnect(){},gain:param(),pan:param(),Q:param(),frequency:param(),playbackRate:param()}),sources=[];const c={currentTime:0,state:'running',createWaveShaper:node,createGain:node,createStereoPanner:node,createBiquadFilter:node,createBuffer:()=>({copyToChannel(){}}),createBufferSource(){const s={...node(),start(){},stop(at){this.end=at??c.currentTime}};sources.push(s);return s}};const tick=dt=>{c.currentTime+=dt;for(const s of sources)if(!s.ended&&s.end!==undefined&&s.end<=c.currentTime){s.ended=true;s.onended?.()}};return {c,m:node(),tick,sources}}
test('10Hz state sampling only while enabled, fade with true removal and no duplicate voice, cap includes retiring, pause/mute/reset stops immediately',()=>{
 const {c,m,tick}=mock(),s=createMotionSoundscape(),l=listener();let calls=0,enabled=true,f=motion({flying:true,grounded:false,speed:13.6}),cars=[car('a',3,0),car('b',-4,0)];
 const step=(dt)=>{tick(dt);s.update(c,m,dt,()=>{calls++;return f},l,()=>cars,enabled)};
 for(let i=0;i<60;i++)step(1/60);assert.ok(calls>=8&&calls<=11);assert.equal(s.stats().playing,3);assert.equal(s.stats().trafficActive,2);assert.equal(s.stats().windActive,true);
 f=motion({flying:true,grounded:false,speed:0});cars=[car('a',3,0,0,true),car('b',-4,0),car('c',2,0),car('d',4,0)];for(let i=0;i<20;i++)step(1/60);assert.equal(s.stats().windActive,false);assert.equal(s.stats().trafficActive,2);assert.ok(s.stats().peakVoices<=SOUNDSCAPE_MAX_VOICES&&s.stats().playing<=SOUNDSCAPE_MAX_VOICES);assert.ok(s.stats().plans.every(p=>p.id!=='car:a'));
 enabled=false;const countBefore=calls;step(.016);assert.equal(s.stats().playing,0);assert.equal(s.stats().active,0);assert.equal(calls,countBefore);enabled=true;step(.11);assert.ok(s.stats().playing>0);c.state='suspended';step(.016);assert.equal(s.stats().playing,0);s.reset();assert.equal(s.stats().peakVoices,0);assert.equal(s.stats().starts,0);
});
