import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {registerHooks} from 'node:module';
import {createImpactFX} from '../src/impact-fx.ts';
registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&c.parentURL?.endsWith('.ts')&&/^\.\.?\/[^.]+$/.test(s))return next(s+'.ts',c);throw e}}});
const {createEnemyRosterAudio,synthesizeEnemyArrival,synthesizeEnemyCue}=await import('../src/sound.ts');
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),listener={position:v(0,1,0),right:v(1,0,0)},roles=['soldier','robot','mech','drone','heavyDrone','gunship'];
function fixture(){const sources=[];const param=()=>({value:0,setTargetAtTime(x){this.value=x}}),n=()=>({gain:param(),pan:param(),frequency:param(),Q:param(),playbackRate:param(),connect(to){return to},disconnect(){},start(){},stop(){this.onended?.()}});const c={currentTime:0,state:'running',createBuffer:()=>({copyToChannel(){}}),createBufferSource(){const s=n();sources.push(s);return s},createGain:n,createBiquadFilter:n,createStereoPanner:n};return {c,m:n(),sources}}
test('six original arrival swells are role-distinct and not shot/crash transients; heavy longer, smooth silent endpoints',()=>{
 const ids=new Set(),rms=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);
 for(const a of roles){const x=synthesizeEnemyArrival(a,0),f=synthesizeEnemyCue(a,'fire',0),crash=synthesizeEnemyCue(a,'crash',0);assert.equal(x[0],0);assert.equal(x.at(-1),0);assert.ok(x.every(Number.isFinite)&&Math.max(...x.map(Math.abs))<=.761);
 assert.ok(rms(x.slice(0,500))<rms(x.slice(1800,3500))*.5);assert.notDeepEqual(x.slice(0,600),f.slice(0,600));assert.notDeepEqual(x.slice(0,600),crash.slice(0,600));ids.add(Array.from(x.slice(500,620)).join(','));}
 assert.equal(ids.size,6);assert.ok(synthesizeEnemyArrival('gunship',0).length>synthesizeEnemyArrival('drone',0).length*1.35);assert.ok(synthesizeEnemyArrival('mech',0).length>synthesizeEnemyArrival('soldier',0).length*1.35);
});
test('actual 8-unit deployment burst makes one local heavy cue, once per id, respects expiry and voice budget',()=>{
 const {c,m,sources}=fixture(),a=createEnemyRosterAudio(),p=v(3,1,-2);
 for(let i=0;i<8;i++)assert.equal(a.queueArrival(c,m,i===7?'gunship':'soldier','real:'+i,p,listener,1,true),true);
 assert.equal(a.queueArrival(c,m,'gunship','real:7',p,listener,1,true),false);
 assert.equal(a.stats().arrivalsQueued,8);assert.equal(a.stats().playing,0);c.currentTime=.09;a.update(c,m,.12,[],listener,true);let s=a.stats();
 assert.equal(s.arrivalsPlayed,1);assert.equal(s.arrivalsCombined,7);assert.equal(s.lastArchetype,'gunship');assert.equal(s.lastCue,'arrival');assert.equal(s.pendingArrivals,0);
 c.currentTime=.15;a.queueArrival(c,m,'mech','actual-next',p,listener,1,true);a.update(c,m,.12,[],listener,true);assert.equal(a.stats().arrivalsPlayed,1);assert.equal(a.stats().pendingArrivals,1);
 c.currentTime=.52;a.update(c,m,.12,[],listener,true);assert.equal(a.stats().arrivalsPlayed,1,'one arrival voice only while prior playing');
 sources[0].onended();c.currentTime=.58;a.update(c,m,.12,[],listener,true);assert.equal(a.stats().arrivalsPlayed,2);assert.equal(a.stats().pendingArrivals,0);
 a.queueArrival(c,m,'robot','stale',p,listener,1,true);c.currentTime=1.4;a.update(c,m,.12,[],listener,true);assert.equal(a.stats().pendingArrivals,0);assert.equal(a.stats().arrivalsPlayed,2);
 a.stop();assert.equal(a.stats().playing,0);assert.equal(a.queueArrival(c,m,'gunship','real:7',p,listener,1,true),false);
 a.reset();assert.ok(a.queueArrival(c,m,'gunship','real:7',p,listener,1,true));
});
test('mute/pause invalid/afar arrivals do not generate or retain sounds; heavy charge modifies existing audible airborne layer only',()=>{
 const {c,m,sources}=fixture(),a=createEnemyRosterAudio();
 assert.equal(a.queueArrival(c,m,'gunship','muted',v(3,0,2),listener,1,false),false);assert.equal(a.queueArrival(c,m,'gunship','far',v(300,0,0),listener,1,true),false);assert.equal(a.queueArrival(c,m,'robot','bad',v(3,0,0),listener,0,true),false);
 a.queueArrival(c,m,'robot','actual',v(3,0,2),listener,1,true);a.update(c,m,.11,[],listener,false);assert.equal(a.stats().pendingArrivals,0);assert.equal(a.stats().arrivalsPlayed,0);
 const u={id:'real-active',archetype:'gunship',position:v(4,2,-1),speed:2,hp:100,airborne:true,charge:0};c.currentTime=.2;a.update(c,m,.11,[u],listener,true);assert.equal(a.stats().aerial,1);const src=sources.at(-1),base=src.playbackRate.value;
 c.currentTime=.35;u.charge=1;a.update(c,m,.11,[u],listener,true);assert.ok(src.playbackRate.value<base);assert.equal(a.stats().aerial,1);assert.equal(a.stats().arrivalsPlayed,0);assert.equal(a.stats().played,0);a.stop();
});
test('eight real placements produce subtle verified-ground dust only; no fake impact, sparks or actor damage; reduced motion budget and reset',()=>{
 const scene=new T.Scene(),cam=new T.PerspectiveCamera();cam.position.set(0,2,10);cam.updateMatrixWorld();const fx=createImpactFX(scene,{quality:'medium',reducedMotion:true});fx.update(.016,cam);
 assert.equal(fx.enemyArrival('drone','aerial1',v(0,7,0),false),true);assert.equal(fx.enemyArrival('gunship','aerial2',v(0,9,0),true),true);
 assert.equal(fx.enemyArrival('mech','unsupported',v(3,2,0),false),true);assert.equal(fx.getStats().enemyRoster.arrivalDust,0);
 for(let i=0;i<8;i++)assert.equal(fx.enemyArrival(i===0?'mech':'soldier','ground'+i,v(i*.6,0,-2),true),true);
 let s=fx.getStats();assert.equal(s.enemyRoster.arrivals,11);assert.equal(s.enemyRoster.groundArrivals,8);assert.equal(s.enemyRoster.airArrivals,2);
 assert.ok(s.enemyRoster.arrivalDust<=2&&s.enemyRoster.arrivalDust>0);assert.ok(s.enemyRoster.arrivalCoalesced>=7);assert.equal(s.enemyRoster.sparks,0);assert.equal(s.enemyRoster.hits+s.enemyRoster.crashes+s.events+s.fragments,0);
 assert.equal(fx.enemyArrival('mech','ground0',v(),true),false);fx.reset();assert.equal(fx.getStats().enemyRoster.arrivals,0);assert.ok(fx.enemyArrival('mech','ground0',v(),true));fx.dispose();
});
