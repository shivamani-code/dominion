import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as T from 'three';
import {createImpactFX} from '../src/impact-fx.ts';

function fixture(opts={}){
 const scene=new T.Scene(), camera=new T.PerspectiveCamera(55,16/9,.08,120);
 camera.position.set(0,2.4,7);camera.lookAt(0,.8,0);
 const fx=createImpactFX(scene,{quality:'high',groundY:0,reducedMotion:false,...opts});
 const event=(override={})=>({position:new T.Vector3(0,.7,0),normal:new T.Vector3(0,1,0),material:'concrete',energy:.94,kind:'release',size:1.2,...override});
 const update=n=>{for(let i=0;i<n;i++)fx.update(1/60,camera);};
 function liveMatrices(){
  const mat=new T.Matrix4(), out=[];
  scene.traverse(o=>{if(o.isInstancedMesh&&o.visible){for(let i=0;i<o.count;i++){o.getMatrixAt(i,mat);out.push(...mat.elements)}}});
  return out;
 }
 return {scene,fx,event,update,liveMatrices};
}

test('no effect work without real supplied event; rejects invalid values',()=>{
 const f=fixture();f.update(60);f.fx.emit(f.event({position:new T.Vector3(NaN,0,0)}));
 f.fx.emit(f.event({energy:Infinity}));f.update(2);
 const s=f.fx.getStats();assert.equal(s.events,0);assert.equal(s.drawCalls,0);assert.equal(s.dust,0);
 f.fx.dispose();assert.equal(f.scene.children.length,0);
});
test('confirmed mineral release creates layered, finite 3D residue and expires',()=>{
 const f=fixture();f.fx.emit(f.event());f.update(13);
 let s=f.fx.getStats();assert.equal(s.events,1);assert.equal(s.releaseEvents,1);
 assert.equal(s.materials.concrete,1);assert.ok(s.dust>4);assert.ok(s.fragments>0);
 assert.ok(s.drawCalls>1&&s.drawCalls<=7);assert.equal(s.marks,0);
 assert.ok(f.liveMatrices().length>0&&f.liveMatrices().every(Number.isFinite));
 f.update(200);s=f.fx.getStats();assert.equal(s.dust,0);assert.equal(s.fragments,0);assert.equal(s.drawCalls,0);
 f.fx.dispose();
});
test('whole glass and metal props never receive invented solid fracture chips',()=>{
 const f=fixture();for(const material of ['glass','metal','wood'])f.fx.emit(f.event({material}));
 f.update(12);let s=f.fx.getStats();assert.equal(s.fragments,0);assert.ok(s.dust>0);
 f.fx.emit(f.event({material:'glass',fractured:true}));f.update(12);s=f.fx.getStats();
 assert.ok(s.fragments>0);assert.equal(s.materials.glass,2);
 f.fx.dispose();
});
test('marks require near-ground contact confidence and up normal; never a radial release',()=>{
 const f=fixture();f.fx.emit(f.event({groundedContact:true,position:new T.Vector3(0,0,0)}));
 f.fx.emit(f.event({kind:'contact',position:new T.Vector3(0,3,0),groundedContact:true}));
 f.fx.emit(f.event({kind:'contact',position:new T.Vector3(0,0,0),normal:new T.Vector3(1,0,0),groundedContact:true}));
 assert.equal(f.fx.getStats().marks,0);
 f.fx.emit(f.event({kind:'contact',position:new T.Vector3(0,0,0),groundedContact:true}));f.update(10);
 assert.equal(f.fx.getStats().marks,1);assert.equal(f.fx.getStats().contactEvents,3);
 f.update(180);assert.equal(f.fx.getStats().marks,0);f.fx.dispose();
});
test('mass release remains capped on Low and reduced motion; quality changes cannot resurrect effects',()=>{
 for(const opts of [{quality:'low'},{quality:'high',reducedMotion:true}]){
  const f=fixture(opts);for(let i=0;i<300;i++)f.fx.emit(f.event({fractured:true,position:new T.Vector3(i%4,.7,i%3)}));
  f.update(10);const s=f.fx.getStats();assert.equal(s.events,300);
  assert.ok(s.dust<=s.budget.dust);assert.ok(s.fragments<=s.budget.fragments);
  assert.ok(s.skipped>0);assert.ok(s.drawCalls<=7);assert.ok(f.liveMatrices().every(Number.isFinite));
  f.fx.setQuality('high');f.update(120);assert.ok(f.fx.getStats().dust<=s.budget.dust);
  f.fx.dispose();
 }
 const f=fixture();for(let i=0;i<40;i++)f.fx.emit(f.event({fractured:true}));
 f.update(10);f.fx.setQuality('low');f.update(1);
 let s=f.fx.getStats();assert.ok(s.dust<=48&&s.fragments<=42);
 f.fx.setQuality('high');f.update(1);assert.ok(f.fx.getStats().dust<=48&&f.fx.getStats().fragments<=42);
 f.fx.dispose();
});
test('reset detaches residue, zeroes diagnostic counts and deterministically restarts seed',()=>{
 const f=fixture();f.fx.emit(f.event({fractured:true}));f.update(14);const before=f.liveMatrices();
 f.fx.reset();let s=f.fx.getStats();assert.equal(s.events,0);assert.equal(s.materials.concrete,0);
 assert.equal(s.dust+s.fragments+s.marks+s.drawCalls,0);assert.deepEqual(f.liveMatrices(),[]);
 f.fx.emit(f.event({fractured:true}));f.update(14);assert.deepEqual(f.liveMatrices(),before);
 f.fx.dispose();assert.equal(f.scene.children.length,0);
});
test('actual Rapier source releases notify impact FX; a miss never creates dust or chips',async()=>{
 // Test runner uses native Node type stripping, whereas Vite resolves the
 // game's extensionless TS imports. Limit this local shim to TS source imports.
 const hook=registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context)}catch(e){
   if(e.code==='ERR_MODULE_NOT_FOUND'&&context.parentURL?.endsWith('.ts')&&/^\.\.?\/[^.]+$/.test(specifier))return next(specifier+'.ts',context);
   throw e;
  }
 }});
 let createImportedDestruction;
 try{({createImportedDestruction}=await import('../src/imported-destruction.ts'))}
 finally{hook.deregister()}
 const f=fixture(), material=new T.MeshStandardMaterial({color:0x888888});
 material.name='Fixture concrete mineral';
 const geometry=new T.BoxGeometry(.7,.7,.7);
 const prop=new T.Mesh(geometry,material);prop.name='Concrete test planter';prop.position.set(0,.35,0);
 f.scene.add(prop);
 const d=await createImportedDestruction(f.scene,{objects:[prop],groundY:0,maxDynamic:8});
 try{
  assert.equal(typeof d.onImpact,'function');
  const off=d.onImpact(f.fx.emit);
  assert.equal(d.blast(new T.Vector3(18,1,18),1,15),0);
  assert.equal(f.fx.getStats().events,0);
  const released=d.blast(new T.Vector3(0,.3,.5),2,30);
  assert.equal(released,1);f.update(10);
  const s=f.fx.getStats();assert.equal(s.releaseEvents,released);
  assert.equal(s.materials.concrete,1);assert.ok(s.dust>0);
  assert.equal(d.getStats().destroyed,released);
  d.reset();f.fx.reset();assert.equal(f.fx.getStats().events,0);
  off();d.blast(new T.Vector3(0,.3,.5),2,30);assert.equal(f.fx.getStats().events,0);
 }finally{d.dispose();f.fx.dispose();prop.removeFromParent();geometry.dispose();material.dispose();}
});
