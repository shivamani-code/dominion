import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {createCameraFeel} from '../evaluation/camera-source-impact-review/src/camera-feel.ts';

const DT=1/60;
const make=(near=false)=>{
 const p=new Vector3(),f=new Vector3(0,0,-1),camera=new PerspectiveCamera(66,16/9,.07,365),feel=createCameraFeel('full',true),v=new Vector3();
 function locate(){camera.position.copy(p).add(new Vector3(near?0:.78,1.70,near?0:5.15));camera.lookAt(v.copy(camera.position).add(f));camera.updateMatrixWorld(true);}
 function step({x=0,y=0,z=0,grounded=true,flying=false,dashActive=false,elapsed=DT,paused=false}={}){
   p.add(new Vector3(x*DT,y*DT,z*DT));locate();
   const beforeP=camera.position.clone(),beforeQ=camera.quaternion.clone();
   feel.motion({position:p,forward:f,grounded,flying,dt:DT,dashActive});
   const view=feel.prepare(camera,elapsed,0,paused),stats=feel.stats();
   assert.ok(camera.position.equals(beforeP)&&camera.quaternion.equals(beforeQ),'logical camera mutated');
   assert.ok(stats.aimRayDot>1-1e-12&&stats.aimOriginDelta<1e-12,'actual center aim or camera origin changed');
   assert.ok(Math.abs(view.getWorldDirection(new Vector3()).dot(camera.getWorldDirection(new Vector3()))-1)<1e-12);
   return stats;
 }
 step();return {p,f,camera,feel,step,locate};
};
const repeat=(f,n,args)=>Array.from({length:n},()=>f.step(args));
const max=(a,key)=>Math.max(...a.map(v=>Math.abs(v[key])));
const snap=(s)=>({speed:+s.speed.toFixed(3),groundSpeed:+s.groundSpeed.toFixed(3),fov:+s.fov.toFixed(4),roll:+s.rollDeg.toFixed(4),dashAccent:+s.dashAccent.toFixed(4),landingDrop:+s.lastLandingDrop.toFixed(4),landings:s.landings,aimDot:s.aimRayDot,originDelta:s.aimOriginDelta});

test('normal walk has fixed lens and horizon, including small acceleration variation',()=>{
 const f=make(),samples=repeat(f,180,{z:-1.85});const s=samples.at(-1);
 assert.ok(Math.abs(s.groundSpeed-1.85)<.001);assert.ok(samples.every(v=>v.fov===66&&v.rollDeg===0));
 const variation=repeat(f,120,{z:-2.10});assert.equal(variation.at(-1).fov,66);assert.equal(variation.at(-1).rollDeg,0);
 console.log('WALK',JSON.stringify(snap(s)));
});
test('strafe lean derives from actual displacement only, bounded and non oscillating',()=>{
 const f=make(),side=repeat(f,180,{x:1.85}),reverse=repeat(f,120,{x:-1.85}),stop=repeat(f,90,{});
 assert.ok(max(side,'rollDeg')<.080&&side.at(-1).rollDeg<-.07);assert.ok(max(reverse,'rollDeg')<.080&&reverse.at(-1).rollDeg>.07);
 assert.ok([...side,...reverse,...stop].every(v=>v.fov===66));assert.ok(Math.abs(stop.at(-1).rollDeg)<.001);
 const all=[...side,...reverse,...stop];assert.ok(Math.max(...all.slice(1).map((v,i)=>Math.abs(v.rollDeg-all[i].rollDeg)))<.03,'no frame-to-frame horizon snap');
 console.log('STRAFE',JSON.stringify({peakRoll:max(all,'rollDeg'),settled:snap(stop.at(-1))}));
});
test('actual sprint is distinct but modest, not a zoom on every walking step',()=>{
 const f=make();repeat(f,90,{z:-1.85});const slower=repeat(f,180,{z:-3.4});assert.ok(slower.at(-1).fov>67.3&&slower.at(-1).fov<67.6);const run=repeat(f,180,{z:-3.75});const stop=repeat(f,90,{});
 assert.ok(Math.abs(run.at(-1).fov-67.65)<.002);assert.ok(run.every(v=>v.fov<=67.65+1e-10));
 assert.ok(Math.max(...run.slice(1).map((s,i)=>Math.abs(s.fov-run[i].fov)))<.18);assert.ok(Math.abs(stop.at(-1).fov-66)<.001);
 console.log('RUN',JSON.stringify({fovAt3_4:slower.at(-1).fov,peakFovAt3_75:max(run,'fov'),settled:snap(stop.at(-1))}));
});
test('horizontal dash has one distinct accent, no sprint stacking or stop pumping',()=>{
 const f=make();repeat(f,70,{z:-1.85});const d=repeat(f,15,{z:-24.5,dashActive:true});const stop=repeat(f,90,{});
 assert.ok(d.at(-1).actualDash&&d.at(-1).dashAccent>.95);assert.ok(max(d,'fov')>69&&max(d,'fov')<70.25);
 assert.ok(d.at(-1).groundSpeed<.04,'dash speed leaked into ground run signal');assert.ok(Math.abs(stop.at(-1).fov-66)<.002);assert.equal(stop.at(-1).actualDash,false);
 const maxAfter=max(stop,'fov');assert.ok(maxAfter<70.25);console.log('DASH',JSON.stringify({peakFov:max(d,'fov'),afterPeak:maxAfter,settled:snap(stop.at(-1))}));
});
test('blocked dash and ordinary jump never produce a boost; real upward dash does',()=>{
 const f=make(),blocked=repeat(f,15,{dashActive:true});assert.ok(blocked.every(s=>!s.actualDash&&s.dashAccent===0&&s.fov===66));
 const upJump=repeat(f,12,{y:6.7,grounded:false,dashActive:false});assert.ok(upJump.every(s=>!s.actualDash&&s.dashAccent===0&&s.fov===66));
 const realUp=repeat(f,15,{y:14.2,grounded:false,dashActive:true});assert.ok(realUp.at(-1).actualDash);assert.ok(realUp.at(-1).dashAccent>.55&&realUp.at(-1).fov>68);
 console.log('UPWARD',JSON.stringify(snap(realUp.at(-1))));
});
test('actual descent and support landing cue; curb/support flicker has no pulse',()=>{
 const f=make();f.step({y:.05/DT,grounded:false});f.step({y:-.05/DT,grounded:true});assert.equal(f.feel.stats().landings,0);
 repeat(f,16,{y:3.2,grounded:false});repeat(f,10,{y:0,grounded:false});repeat(f,15,{y:-4.2,grounded:false});
 f.step({y:-2.0,grounded:true});let l=f.feel.stats();assert.equal(l.landings,1);assert.equal(l.lastKind,'landing');assert.ok(l.lastLandingDrop>.7);assert.ok(l.kickFov>0&&l.kickFov<.70);
 repeat(f,90,{});assert.ok(Math.abs(f.feel.stats().fov-66)<.001);assert.equal(f.feel.stats().landings,1);
 console.log('LAND',JSON.stringify(snap(l)));
});
test('logical orbit and near-eye view remain authoritative; optical feedback never changes center ray',()=>{
 const far=make(),near=make(true),a=repeat(far,150,{x:3.75}),b=repeat(near,150,{x:3.75});
 assert.equal(a.at(-1).closeView,false);assert.equal(b.at(-1).closeView,true);assert.ok(Math.abs(b.at(-1).rollDeg)<.5*Math.abs(a.at(-1).rollDeg));assert.ok(b.at(-1).fov<a.at(-1).fov);
 for(let i=0;i<=18;i++){const angle=i*Math.PI/18;far.f.set(Math.sin(angle),0,-Math.cos(angle));far.step({});}
 assert.ok(far.feel.stats().aimRayDot>1-1e-12&&far.feel.stats().aimOriginDelta===0);
});
test('teleport, pause, reduced and off modes clear optical artifacts',()=>{
 const f=make();repeat(f,15,{z:-24.5,dashActive:true});f.p.set(100,0,100);const q=f.step();assert.equal(q.dashAccent,0);assert.equal(q.fov,66);assert.equal(q.rollDeg,0);
 f.feel.setMode('reduced');const d=repeat(f,15,{z:-24.5,dashActive:true});assert.ok(d.at(-1).fov>66.5&&d.at(-1).fov<67.45);
 f.step({paused:true});assert.equal(f.feel.stats().actualDash,false);assert.equal(f.feel.stats().dashAccent,0);
 f.feel.setMode('off');const o=f.step({x:3.75});assert.equal(o.fov,66);assert.equal(o.rollDeg,0);f.feel.reset();assert.equal(f.feel.stats().fov,66);
});
