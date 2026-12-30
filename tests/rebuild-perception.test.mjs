import test from 'node:test';
import assert from 'node:assert/strict';
import {Camera,PerspectiveCamera,Scene,Vector3} from 'three';
import {createIncidentExposure} from '../src/incident-exposure.ts';
import {armorFootprint,createArmorContactSound} from '../src/armor-contact-sound.ts';
import {createMotionSoundscape} from '../src/motion-soundscape.ts';
const v=(x=0,y=0,z=0)=>new Vector3(x,y,z);
function cam(){const c=new PerspectiveCamera(65,16/9,.07,300);c.lookAt(0,0,-1);c.updateMatrixWorld();return c}
const beam=(x=0,y=0,z=-4,hit=true)=>({beam:{hit,point:v(x,y,z)}});
const advance=(fx,c,f,n=60)=>{for(let i=0;i<n;i++)fx.update(1/60,c,f);return fx.stats()};
const meter=(f,probe)=>advance(createIncidentExposure(probe),cam(),f);
test('light meter responds to the visible contact not to its activation; close > distant; blocked, turned-away and miss do not stop down',()=>{
 const near=meter(beam()),far=meter(beam(0,0,-45));
 assert.ok(near.ev>.45&&near.ev<.66&&far.ev<near.ev*.27);
 for(const b of [beam(0,0,4),beam(6,0,-2),beam(0,0,-4,false),undefined])assert.equal(meter(b).ev,0);
 const hidden=meter(beam(),()=>1.2);assert.equal(hidden.ev,0);assert.ok(hidden.checks>=7&&hidden.checks<=10);
});
test('real block, audited bolt or verified area interaction only, rapid repeats do not stack; idle response relaxes',()=>{
 const p=createIncidentExposure(),c=cam(),point=v(0,0,-2.6);
 for(const e of [{kind:'release',slot:1},{kind:'deform',slot:8,affected:0},{kind:'impact',slot:2},{kind:'impact',slot:1}])p.cue({...e,point,strength:1});
 assert.equal(advance(p,c,undefined,5).ev,0);
 const hit={kind:'impact',slot:2,barrierContact:{},point,strength:1};
 for(let i=0;i<15;i++){for(let j=0;j<8;j++)p.cue(hit);p.update(1/60,c)}const x=p.stats();assert.ok(x.ev>.36&&x.ev<.66);
 p.update(.12,c);const tail=advance(p,c,undefined,170);assert.equal(tail.ev,0);
 p.cue({kind:'deform',slot:8,affected:2,point,strength:1});assert.ok(advance(p,c,undefined,7).ev>.12);
});
test('meter preserves current daytime exposure, camera, single pass, even on exception. Reduced/off/pause recover safely',()=>{
 const p=createIncidentExposure(),c=cam(),scene=new Scene(),base=.94,shots=[];
 const r={toneMappingExposure:base,render(sceneArg,camArg){assert.equal(sceneArg,scene);assert.equal(camArg,c);shots.push(this.toneMappingExposure)}};
 advance(p,c,beam());p.renderView(r,scene,c,'full');assert.ok(shots[0]<base*.78);assert.equal(r.toneMappingExposure,base);
 p.renderView(r,scene,c,'reduced');assert.ok(shots[1]>shots[0]&&shots[1]<=base);
 const err={toneMappingExposure:1.05,render(){throw Error('fixture')}};assert.throws(()=>p.renderView(err,scene,c,'full'));assert.equal(err.toneMappingExposure,1.05);
 p.renderView(r,scene,c,'off');assert.equal(shots[2],base);assert.equal(p.stats().ev,0);
 advance(p,c,beam());p.renderView(r,scene,c,'full',true);assert.equal(shots[3],base);assert.equal(p.stats().ev,0);
});
test('grounded armor contact sample is original, bounded, material/stride varied, longer for landing, no attack/release discontinuity',()=>{
 const rms=(a)=>Math.sqrt(a.reduce((s,n)=>s+n*n,0)/a.length);
 for(const surf of ['asphalt','stone','wood','grass','metal','unknown'])for(const k of ['footstep','landing']){const a=armorFootprint(surf,k,1);assert.ok(a.every(Number.isFinite));assert.equal(a[0],0);assert.equal(a.at(-1),0);assert.ok(Math.max(...a.map(Math.abs))<=.881);assert.ok(rms(a)>.035);assert.deepEqual(a,armorFootprint(surf,k,1))}
 const step=armorFootprint('asphalt','footstep',0);assert.notDeepEqual(step,armorFootprint('stone','footstep',0));assert.notDeepEqual(step,armorFootprint('asphalt','footstep',2));assert.ok(step.length*1.7<armorFootprint('asphalt','landing',0).length);
});
function audio(){const gainEvents=[];const param=()=>({value:0,setTargetAtTime(v,t,d){gainEvents.push({v,t,d})},cancelScheduledValues(){}}),n=()=>({connect(to){return to},disconnect(){},start(){},stop(){this.onended?.()},gain:param(),pan:param(),Q:param(),frequency:param(),playbackRate:param()});return{master:n(),events:gainEvents,c:{currentTime:0,state:'running',createBufferSource:n,createStereoPanner:n,createGain:n,createWaveShaper:n,createBiquadFilter:n,createBuffer(){return{copyToChannel(){}}}}}}
const l={position:v(),right:v(1,0,0)};
test('real sole position drives stereo; phantom contacts, outside range and cap rejected; muted/pause cleanup empties voice pool',()=>{
 const {c,master}=audio(),f=createArmorContactSound(),a={kind:'footstep',grounded:true,position:v(3,0,-2),strength:.5,surface:'stone'};
 assert.equal(f.play(c,master,{...a,grounded:false},l),false);
 f.play(c,master,a,l);const near=f.stats().last;assert.ok(near.pan>.5);
 f.play(c,master,{...a,position:v(-15,0,-2)},l);assert.ok(f.stats().last.pan<-.5&&f.stats().last.gain<near.gain);
 assert.equal(f.play(c,master,{...a,position:v(50,0,0)},l),false);for(let i=0;i<12;i++)f.play(c,master,a,l);assert.equal(f.stats().peak,4);f.stop();assert.equal(f.stats().active,0);
});
test('only an audible foreground event backgrounds moving traffic/wind, then releases; no duplicate bus or displacement of active voices',()=>{
 const {c,master,events}=audio(),s=createMotionSoundscape(),state=()=>({flying:true,grounded:false,speed:8,vertical:0,dash:false,casting:false});assert.equal(s.foreground(.8),false);
 s.update(c,master,.12,state,l,()=>[],true);const n=s.stats().active;
 assert.equal(s.foreground(0),false);assert.equal(s.foreground(.8),true);assert.equal(s.foreground(.1),false);
 assert.ok(events.some(e=>e.v===.60&&e.d===.015));assert.ok(events.some(e=>e.v===1&&e.t===.11));
 c.currentTime=1;assert.ok(s.stats().foregroundDepth<.01);assert.equal(s.stats().active,n);s.stop();assert.equal(s.stats().foregroundDepth,0);
});
