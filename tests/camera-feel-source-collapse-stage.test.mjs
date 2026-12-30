import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {createCameraFeel} from '../evaluation/camera-source-impact-review/src/camera-feel.ts';

const dt=1/60;
const pos=new Vector3(0,0,0),forward=new Vector3(0,0,-1);
const fixture=()=>{
  const camera=new PerspectiveCamera(62,16/9,.07,310);
  camera.position.set(.6,1.7,4.1);camera.lookAt(.6,1.7,3.1);camera.updateMatrixWorld(true);
  return {camera,feel:createCameraFeel()};
};
const release=(override={})=>({position:new Vector3(0,1.15,-2),normal:new Vector3(0,1,0),material:'concrete',energy:1,kind:'release',size:2,fractured:true,...override});
const stationary=(f,n=30)=>{
  for(let i=0;i<n;i++){f.feel.motion({position:pos,forward,grounded:true,flying:false,dt});f.feel.prepare(f.camera,dt);}
};

test('idle: no synthetic impact/recoil, no camera mutation',()=>{
  const f=fixture();stationary(f);
  const q=f.camera.quaternion.clone(),p=f.camera.position.clone();
  const v=f.feel.prepare(f.camera,dt);
  assert.deepEqual(f.feel.stats().impactPulses,0);assert.equal(v.fov,62);
  assert.ok(f.camera.quaternion.equals(q)&&f.camera.position.equals(p));
});

test('real release events coalesce and decay while aim and origin stay exact',()=>{
  const f=fixture();stationary(f);
  for(let i=0;i<32;i++)f.feel.sourceImpact(release(),pos,forward);
  const view=f.feel.prepare(f.camera,dt);
  assert.equal(f.feel.stats().sourceReleases,32);
  assert.equal(f.feel.stats().impactPulses,1);
  assert.ok(f.feel.stats().holdSeconds>0);
  assert.ok(view.fov>62&&view.fov<64.1);
  assert.ok(view.position.equals(f.camera.position));
  assert.ok(view.getWorldDirection(new Vector3()).distanceTo(f.camera.getWorldDirection(new Vector3()))<1e-10);
  const aim=new Vector3(.6,1.7,-10);
  const logical=aim.clone().project(f.camera),visual=aim.clone().project(view);
  assert.ok(Math.abs(logical.x-visual.x)<1e-10&&Math.abs(logical.y-visual.y)<1e-10);
  for(let i=0;i<90;i++)f.feel.prepare(f.camera,dt);
  assert.ok(Math.abs(view.fov-62)<.001);assert.equal(f.feel.stats().impactPulses,1);
});

test('remote source and weak contact do not shake; real damage does',()=>{
  const f=fixture();stationary(f);
  f.feel.sourceImpact(release({position:new Vector3(500,0,0)}),pos,forward);
  f.feel.sourceImpact(release({kind:'contact',energy:.05}),pos,forward);
  f.feel.prepare(f.camera,dt);assert.equal(f.feel.stats().impactPulses,0);
  f.feel.combatImpact('playerHit',new Vector3(0,1.4,0),pos,forward,14);
  f.feel.prepare(f.camera,dt);
  assert.equal(f.feel.stats().impactPulses,1);assert.equal(f.feel.stats().lastKind,'playerHit');
  assert.ok(f.feel.stats().rollDeg<=1.25);
});

test('locomotion driven by actual displacement, and supported landing only',()=>{
  const f=fixture();let p=pos.clone();stationary(f,2);
  for(let i=0;i<120;i++){
    p.z-=4.6*dt;f.feel.motion({position:p,forward,grounded:true,flying:false,dt});f.feel.prepare(f.camera,dt);
  }
  assert.ok(f.feel.stats().fov>=64.4,'actual authored sprint speed should widen aim-preserving FOV');
  const pulses=f.feel.stats().impactPulses;
  p.y=.4;f.feel.motion({position:p,forward,grounded:false,flying:false,dt});
  p.y=.3;f.feel.motion({position:p,forward,grounded:false,flying:false,dt});
  f.feel.prepare(f.camera,dt);assert.equal(f.feel.stats().impactPulses,pulses);
  p.y=0;f.feel.motion({position:p,forward,grounded:true,flying:false,dt});
  f.feel.prepare(f.camera,dt);assert.equal(f.feel.stats().landings,1);
  assert.equal(f.feel.stats().lastKind,'landing');
});

test('charge changes lens slowly, never triggers recoil; pause/off/reset safe',()=>{
  const f=fixture();stationary(f,2);
  for(let i=0;i<60;i++)f.feel.prepare(f.camera,dt,1);
  assert.ok(f.feel.stats().fov<60.5&&f.feel.stats().fov>59.9);
  assert.equal(f.feel.stats().impactPulses,0);
  f.feel.setMode('reduced');f.feel.sourceImpact(release(),pos,forward);
  const v=f.feel.prepare(f.camera,dt);assert.ok(Math.abs(v.fov-62)<1.2);
  f.feel.prepare(f.camera,dt,0,true);assert.equal(f.feel.stats().kickFov,0);
  f.feel.setMode('off');f.feel.sourceImpact(release(),pos,forward);
  const off=f.feel.prepare(f.camera,dt,1);
  assert.equal(off.fov,f.camera.fov);assert.equal(f.feel.stats().rollDeg,0);
  f.feel.reset();assert.equal(f.feel.stats().impactPulses,0);
});
