import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createVehicleDamagePlanner,vehicleDamageBusLimit,VEHICLE_VOICE_CAP} from '../src/vehicle-damage-sound.ts';
import {createVehicleDamagePlanner as originalPlanner} from '../archive/audio-mix-audit-stage-20261226/proof/original-vehicle-damage-sound.ts';
import {registerHooks} from 'node:module';
// Runtime tests resolve the same relative TypeScript imports as Vite.
registerHooks({resolve(specifier,context,nextResolve){try{return nextResolve(specifier,context)}catch(error){if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return nextResolve(specifier+'.ts',context);throw error;}}});
const {createSound}=await import('../src/sound.ts');
import {BEAM_TERMINAL_DUCK} from '../src/beam-sound.ts';
const native=JSON.parse(fs.readFileSync('docs/qa-town10-world/city-damage-native-20261226/report.json','utf8')).snapshots['cd02-car-confirmed-contact'];
const terminal=native.cityDamage.last,p=native.cameraPosition,f=native.forward,norm=Math.hypot(f[0],f[2])||1,listener={position:{x:p[0],y:p[1],z:p[2]},right:{x:-f[2]/norm,y:0,z:f[0]/norm}};
const ordinary={...terminal,id:'ordinary',state:'damaged',hp:22,damage:8,sequence:'actual-test-ordinary'};
const beam={start:{x:native.position[0],y:native.position[1]+1.2,z:native.position[2]},point:{...terminal.point},hit:true,actor:false,material:'metal'};
const param=()=>({value:0,setTargetAtTime(x){this.value=x},setValueAtTime(x){this.value=x},linearRampToValueAtTime(x){this.value=x},exponentialRampToValueAtTime(x){this.value=x},cancelScheduledValues(){}});
function node(){return {connect(x){return x},disconnect(){},gain:param(),pan:param(),frequency:param(),Q:param(),playbackRate:param(),threshold:param(),knee:param(),ratio:param(),attack:param(),release:param(),start(){},stop(){}}}
function mockSound(){const c={currentTime:0,state:'running',sampleRate:24000,createWaveShaper:node,createBufferSource:node,createGain:node,createStereoPanner:node,createBiquadFilter:node,createDynamicsCompressor:node,createBuffer(_channels,n){const a=new Float32Array(n);return {getChannelData:()=>a,copyToChannel(x){a.set(x)}}}};globalThis.location={search:''};globalThis.AudioContext=class{constructor(){return c}};const s=createSound();s.init();return {c,s}}
test('actual native source terminal attenuation improves modestly with unchanged ordinary impact, exact pan/filter, uniqueness and 80m cutoff',()=>{
 assert.equal(terminal.state,'disabled');assert.equal(terminal.hp,0);
 const a=originalPlanner().plan(terminal,listener,0),b=createVehicleDamagePlanner().plan(terminal,listener,0);
 assert.ok(Math.abs(a.gain-native.vehicleDamageSound.lastGain)<1e-4,'exact recorded baseline source attenuation reproduced');
 const increase=b.gain/a.gain;assert.ok(increase>1.3&&increase<1.9);assert.equal(a.pan,b.pan);assert.equal(a.cutoff,b.cutoff);assert.equal(a.variant,b.variant);assert.equal(a.rate,b.rate);
 for(const d of [2,13,48,79,81]){const l={position:{x:terminal.point.x+d,y:terminal.point.y,z:terminal.point.z},right:{x:1,y:0,z:0}};assert.deepEqual(createVehicleDamagePlanner().plan(ordinary,l,0),originalPlanner().plan(ordinary,l,0));if(d>80)assert.equal(createVehicleDamagePlanner().plan(terminal,l,0),undefined)}
 const near=createVehicleDamagePlanner().plan(terminal,{position:{x:terminal.point.x+3,y:terminal.point.y,z:terminal.point.z},right:{x:1,y:0,z:0}},0);assert.ok(near.gain>b.gain*4);assert.ok(Math.abs(vehicleDamageBusLimit(10))<.9&&VEHICLE_VOICE_CAP===4);
 const q=createVehicleDamagePlanner();assert.equal(q.plan(terminal,listener,0).kind,'disabled');assert.equal(q.plan(terminal,listener,.02),undefined);assert.equal(q.stats().disabled,1);
});
test('only actually played matching direct terminal ducks near-hand channel for .22s, no repeat, target gain unchanged, release and mute clear',()=>{
 const {c,s}=mockSound();s.updateBeam(beam,listener);const first=s.beamStats();assert.ok(first.active&&first.gain>0&&first.hitGain>0);assert.equal(first.terminalPriorities,0);
 assert.equal(s.vehicleDamage(ordinary,listener),true);assert.equal(s.beamStats().terminalPriorities,0);assert.equal(s.vehicleDamage(terminal,listener),true);
 let x=s.beamStats();assert.equal(x.terminalPriorities,1);assert.equal(x.terminalPriorityActive,true);assert.ok(Math.abs(x.gain-first.gain*BEAM_TERMINAL_DUCK.factor)<1e-9);assert.equal(x.hitGain,first.hitGain);assert.equal(x.sourceBaseGain,first.gain);
 c.currentTime=.12;s.updateBeam(beam,listener);assert.equal(s.beamStats().terminalPriorityActive,true);assert.equal(s.vehicleDamage(terminal,listener),false);assert.equal(s.beamStats().terminalPriorities,1);
 c.currentTime=.24;s.updateBeam(beam,listener);x=s.beamStats();assert.equal(x.terminalPriorityActive,false);assert.equal(x.gain,first.gain);assert.equal(x.hitGain,first.hitGain);
 s.stopBeam();assert.equal(s.beamStats().gain,0);assert.equal(s.beamStats().terminalPriorityActive,false);s.updateBeam(beam,listener);assert.equal(s.beamStats().gain,first.gain);assert.equal(s.beamStats().terminalPriorityActive,false);
 s.toggle();assert.equal(s.beamStats().active,false);assert.equal(s.vehicleDamageStats().playing,0);s.updateBeam(beam,listener);assert.equal(s.beamStats().active,false);
});
test('unmatched actual direct hit, area/debris terminal, no held contact, and dropped/muted cue cannot duck active beam',()=>{
 const {c,s}=mockSound();s.updateBeam(beam,listener);const unrelated={...terminal,id:'unrelated',sequence:'other',point:{...terminal.point,z:terminal.point.z+8}};
 assert.equal(s.vehicleDamage(unrelated,listener),true);assert.equal(s.beamStats().terminalPriorities,0);
 assert.equal(s.vehicleDamage({...terminal,id:'area',sequence:'area',kind:'area'},listener),true);assert.equal(s.beamStats().terminalPriorities,0);
 assert.equal(s.vehicleDamage({...terminal,id:'debris',sequence:'debris',kind:'debris'},listener),true);assert.equal(s.beamStats().terminalPriorities,0);
 s.stopVehicleDamage();c.currentTime=.2;s.updateBeam({...beam,hit:false},listener);assert.equal(s.vehicleDamage({...terminal,id:'after-miss',sequence:'miss'},listener),true);assert.equal(s.beamStats().terminalPriorities,0);
 s.stopVehicleDamage();s.updateBeam(beam,listener);for(let i=0;i<4;i++)assert.equal(s.vehicleDamage({...terminal,id:'different-'+i,sequence:'seq-'+i,kind:'area'},listener),true);
 assert.equal(s.vehicleDamage({...terminal,id:'voice-dropped',sequence:'voice-dropped'},listener),false);assert.equal(s.beamStats().terminalPriorities,0);assert.equal(s.vehicleDamageStats().peakVoices,4);
 s.toggle();assert.equal(s.vehicleDamage({...terminal,id:'muted',sequence:'muted'},listener),false);assert.equal(s.beamStats().terminalPriorities,0);assert.equal(s.vehicleDamageStats().playing,0);
});
