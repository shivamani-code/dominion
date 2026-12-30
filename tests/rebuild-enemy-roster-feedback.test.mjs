import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as T from 'three';
import {createImpactFX} from '../src/impact-fx.ts';
registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&c.parentURL?.endsWith('.ts')&&/^\.\.?\/[^.]+$/.test(s))return next(s+'.ts',c);throw e}}});
const {createEnemyRosterAudio,synthesizeEnemyCue,enemyAirLoop}=await import('../src/sound.ts');
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),l={position:v(0,1,0),right:v(1,0,0)},roles=['soldier','robot','mech','drone','heavyDrone','gunship'];
function mock(){const sources=[];const param=()=>({value:0,setTargetAtTime(x){this.value=x}}),n=()=>({gain:param(),pan:param(),frequency:param(),Q:param(),playbackRate:param(),connect(to){return to},disconnect(){},start(){},stop(){this.onended?.()}});const c={currentTime:0,state:'running',createBuffer:()=>({copyToChannel(){}}),createBufferSource(){const s=n();sources.push(s);return s},createGain:n,createBiquadFilter:n,createStereoPanner:n};return{c,m:n(),sources}}
function unit(archetype,id,pos,over={}){return{id,archetype,position:pos,hp:100,airborne:['drone','heavyDrone','gunship'].includes(archetype),speed:5,...over}}
function run(n,callback){for(let i=0;i<n;i++)callback(i)}
test('all 30 distinct original finite virtual role/event waveforms, larger mech/general aerial profiles longer and ground footfall scale appropriate',()=>{
 const sample=(k,event='hit')=>synthesizeEnemyCue(k,event,1),seen=[];
 for(const k of roles)for(const event of ['step','fire','hit','defeat','crash']){
   const a=sample(k,event);assert.ok(a.every(Number.isFinite));assert.equal(a[0],0);assert.equal(a.at(-1),0);assert.ok(Math.max(...a.map(Math.abs))<=.881);
   assert.ok(Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length)>.025);const prefix=Array.from(a.slice(0,100)).join(',');assert.ok(!seen.includes(prefix));seen.push(prefix);
 }
 assert.ok(sample('mech','step').length>sample('soldier','step').length*1.35);assert.ok(sample('gunship','crash').length>sample('drone','crash').length*1.25);
 for(const role of ['drone','heavyDrone','gunship']){const a=enemyAirLoop(role);assert.equal(a[0],a.at(-1));assert.ok(a.every(Number.isFinite));assert.ok(Math.max(...a.map(Math.abs))<=.711);assert.deepEqual(a,enemyAirLoop(role))}
 assert.notDeepEqual(enemyAirLoop('heavyDrone').slice(0,80),enemyAirLoop('gunship').slice(0,80));
});
test('six actual hit variants positional with per-unit de-duplication and max six one-shot voices; frozen/dead and invalid events do not make additional sound',()=>{
 const {c,m}=mock(),s=createEnemyRosterAudio();for(let i=0;i<roles.length;i++)assert.ok(s.cue(c,m,'hit',roles[i],'id'+i,v(5,1,-3),l,1,true));
 assert.equal(s.stats().peak,6);assert.equal(s.stats().playing,6);assert.ok(s.stats().lastPan>.6);assert.equal(s.stats().counts.gunship,1);
 assert.equal(s.cue(c,m,'hit','soldier','id0',v(5,1,-3),l,1,true),false);assert.equal(s.cue(c,m,'step','drone','d',v(3,1,0),l,1,true),false);assert.equal(s.cue(c,m,'hit','robot','zero',v(3,1,0),l,0,true),false);
 s.stop();assert.equal(s.stats().playing,0);c.currentTime+=1;assert.equal(s.cue(c,m,'crash','gunship','g',v(-4,1,0),l,1,true),true);assert.ok(s.stats().lastPan<-.7);
 s.update(c,m,.1,[],l,false);assert.equal(s.stats().playing,0);
});
test('continuous sound only nearest two active airborne classes, then clears frozen, dead, grounded and pause; ground travel only moving live unit',()=>{
 const {c,m}=mock(),s=createEnemyRosterAudio(),units=[unit('drone','d',v(3,3,0)),unit('heavyDrone','h',v(5,4,0)),unit('gunship','g',v(8,4,0)),unit('mech','M',v(-4,0,-3),{speed:0})];
 const tick=()=>{c.currentTime+=.11;s.update(c,m,.11,units,l,true)};run(6,tick);assert.equal(s.stats().aerial,2);assert.equal(s.stats().airPeak,2);assert.equal(s.stats().counts.mech,0);
 units[0].hp=0;units[1].frozen=true;units[2].airborne=false;run(2,tick);assert.equal(s.stats().aerial,0);
 units[3].speed=3;run(7,i=>{units[3].position.x-=.32;tick()});assert.ok(s.stats().counts.mech>=1);
 const n=s.stats().counts.mech;units[3].speed=0;run(8,tick);assert.equal(s.stats().counts.mech,n);
 units[3].speed=5;units[3].explicitSteps=true;run(6,i=>{units[3].position.x+=.5;tick()});assert.equal(s.stats().counts.mech,n);
 s.update(c,m,.1,units,l,false);assert.equal(s.stats().aerial,0);assert.equal(s.stats().playing,0);
});
test('non-graphic soldier impact has dust but no sparks; distinct robot/mech and aerial crash scale, no fake physics event',()=>{
 const camera=new T.PerspectiveCamera();camera.position.set(2,2,7);camera.lookAt(0,1,0);camera.updateMatrixWorld();
 function fx(k,event='hit',options={}){const scene=new T.Scene(),a=createImpactFX(scene,{quality:'high',...options});a.update(.016,camera);assert.equal(a.enemyCue(event,k,k+'-id',v(0,1,0),v(0,0,1),1),true);for(let i=0;i<10;i++)a.update(.016,camera);return {s:a.getStats(),a,scene}}
 const human=fx('soldier'),robot=fx('robot'),mech=fx('mech'),drone=fx('drone','crash'),gunship=fx('gunship','crash');
 assert.ok(human.s.enemyRoster.dust>0);assert.equal(human.s.enemyRoster.sparks,0);
 assert.ok(robot.s.enemyRoster.sparks>0);assert.ok(mech.s.enemyRoster.sparks>robot.s.enemyRoster.sparks);
 assert.ok(gunship.s.enemyRoster.dust>drone.s.enemyRoster.dust);assert.equal(gunship.s.events,0,'no fabricated solver impact');assert.equal(gunship.s.cityDamage.accepted,0);
 const a=gunship.a;assert.equal(a.enemyCue('hit','gunship','bad',v(),undefined,0),false);assert.equal(a.enemyCue('crash','gunship','gunship-id',v()),false);assert.equal(a.getStats().enemyRoster.crashes,1);
 for(const o of [human,robot,mech,drone,gunship]){o.a.dispose();assert.equal(o.scene.children.length,0)}
});
test('accepted actual defeat resets once-only IDs and shared visual budget; reduced motion limits',()=>{
 const scene=new T.Scene(),a=createImpactFX(scene,{quality:'medium',reducedMotion:true});const camera=new T.PerspectiveCamera();camera.position.set(0,1,6);camera.updateMatrixWorld();
 for(let i=0;i<80;i++)a.enemyCue('crash','gunship','g'+i,v(0,1,-1),v(0,0,1),1);
 a.update(.016,camera);let s=a.getStats();assert.ok(s.dust<=s.budget.dust&&s.fragments<=s.budget.fragments&&s.cinematic.clouds<=s.cinematic.budget.clouds);
 a.enemyCue('defeat','mech','M',v(),undefined,1);a.enemyCue('defeat','mech','M',v(),undefined,1);assert.equal(a.getStats().enemyRoster.defeats,1);
 a.reset();assert.equal(a.getStats().enemyRoster.accepted,0);a.enemyCue('defeat','mech','M',v(),undefined,1);assert.equal(a.getStats().enemyRoster.defeats,1);a.dispose();
});
