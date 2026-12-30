import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as T from 'three';
import {createCombat,COMBAT,CHARGE,chargeProfile} from '../src/combat.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const wall=new T.Box3(V(-2,0,-2),V(2,3,-1));
function fixture({feel=true,solids=[wall],position=V(0,0,5),aim=V(0,1.38,-5),enemy=V(43,0,43),exact,loose}={}){
 const scene=new T.Scene(),blasts=[],events=[],poses=[];
 const actor={position,forward:V(0,0,-1),aimPoint:()=>aim.clone(),cast:()=>poses.push('cast'),
  prepareCast:()=>poses.push('prepare'),releaseCast:()=>poses.push('release'),cancelCast:()=>poses.push('cancel'),
  ...(exact?{raycastWorld:exact}:{})};
 const c=createCombat(scene,actor,(p,r,i,dir)=>{blasts.push({p:p.clone(),r,i,dir:dir?.clone()});return 1;},
   (kind,p,dir)=>events.push({kind,p:p.clone(),dir:dir?.clone()}),()=>solids,enemy,false,{feel,raycastLoose:loose});
 const tick=(frames)=>{for(let i=0;i<frames;i++)c.update(1/60)};
 return {scene,actor,c,blasts,events,poses,tick};
}
const nearly=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' must equal '+b);
test('charge profile is monotone, clamped, and does not exceed available energy',()=>{
 const t=chargeProfile(CHARGE.tap-.001), max=chargeProfile(99);
 assert.equal(t.progress,0);assert.equal(t.cost,COMBAT.costs[0]);assert.equal(t.damage,COMBAT.boltDamage);assert.equal(t.impulse,6.8);
 assert.equal(max.progress,1);assert.equal(max.impulse,CHARGE.maxImpulse);assert.equal(max.damage,CHARGE.maxDamage);
 const partial=chargeProfile(CHARGE.full,10);assert.ok(partial.progress>0&&partial.progress<1);nearly(partial.cost,10);
 assert.ok(chargeProfile(.7).impulse>chargeProfile(.3).impulse);
});
test('ordinary mode never starts a charge; trigger still fires the original bolt',()=>{
 const f=fixture({feel:false});
 assert.equal(f.c.beginCharge(),false);assert.equal(f.c.releaseCharge(),false);
 f.c.trigger('bolt');f.tick(25);
 assert.equal(f.blasts.length,1);assert.equal(f.blasts[0].i,6.8);assert.equal(f.c.getChargeState().enabled,false);f.c.dispose();
});
test('holding charges once, consumes nothing while held, aims at release and performs one physical blast',()=>{
 const aim=V(3,1.38,-6), f=fixture({aim});
 assert.equal(f.c.beginCharge(),true);assert.equal(f.c.beginCharge(),false);
 f.tick(120);
 let s=f.c.getChargeState();assert.equal(s.active,true);assert.equal(s.progress,1);assert.equal(s.casts,0);
 assert.equal(f.c.getState().energy,100);assert.equal(f.c.getState().cooldowns[0],0);
 assert.equal(f.blasts.length,0);assert.deepEqual(f.poses,['prepare']);
 aim.set(0,1.38,-8); // Aim is deliberately sampled at release, not held-start.
 assert.equal(f.c.releaseCharge(),true);assert.equal(f.c.releaseCharge(),false);
 nearly(f.c.getState().energy,100-COMBAT.costs[0]-CHARGE.extraCost);
 s=f.c.getChargeState();assert.equal(s.lastReleaseProgress,1);assert.equal(s.active,false);assert.equal(s.casts,1);
 assert.deepEqual(f.poses,['prepare','release']);assert.equal(f.c.beginCharge(),false);
 f.tick(25);s=f.c.getChargeState();
 assert.equal(s.hits,1);assert.equal(s.worldHits,1);assert.equal(s.released,1);
 assert.equal(f.blasts.length,1);const b=f.blasts[0];nearly(b.p.z,-1);assert.equal(b.i,CHARGE.maxImpulse);
 assert.equal(b.r,CHARGE.maxRadius);assert.ok(b.dir.distanceTo(V(0,0,-1))<1e-6);
 f.tick(100);assert.equal(f.blasts.length,1);f.c.dispose();
});
test('quick tap keeps ordinary bolt power/cost; cancel and competing ability leave no phantom shot',()=>{
 const f=fixture();assert.ok(f.c.beginCharge());f.tick(4);assert.ok(f.c.releaseCharge());
 nearly(f.c.getState().energy,96);f.tick(30);assert.equal(f.blasts[0].r,3.4);assert.equal(f.blasts[0].i,6.8);
 assert.deepEqual(f.poses,['prepare','cancel','cast']);assert.equal(f.c.getChargeState().lastReleaseProgress,0);
 assert.ok(f.c.beginCharge());f.tick(25);f.c.cancelCharge();assert.equal(f.c.releaseCharge(),false);
 assert.equal(f.c.getChargeState().casts,1);f.tick(40);assert.equal(f.blasts.length,1);
 assert.ok(f.c.beginCharge());f.tick(13);f.c.trigger('shield');assert.equal(f.c.getChargeState().active,false);
 assert.equal(f.c.releaseCharge(),false);f.c.dispose();
});
test('exact world query stops at a real queried surface before a farther target; loose query supports loose source hits',()=>{
 const plane=(z)=>(p,d,l)=>{if(d.z>=-.001)return;const s=(z-p.z)/d.z;return s>=0&&s<=l?s:undefined};
 const a=fixture({solids:[],exact:plane(2)});assert.ok(a.c.beginCharge());a.tick(80);assert.ok(a.c.releaseCharge());a.tick(30);
 assert.equal(a.blasts.length,1);nearly(a.blasts[0].p.z,2);a.c.dispose();
 const b=fixture({solids:[],exact:plane(-8),loose:plane(1)});
 assert.ok(b.c.beginCharge());b.tick(80);assert.ok(b.c.releaseCharge());b.tick(30);
 assert.equal(b.blasts.length,1);nearly(b.blasts[0].p.z,1);b.c.dispose();
});
test('charged shot does not fabricate collision when no queried world or opponent is hit',()=>{
 const f=fixture({solids:[],exact:()=>undefined});
 assert.ok(f.c.beginCharge());f.tick(80);assert.ok(f.c.releaseCharge());f.tick(90);
 assert.equal(f.blasts.length,0);assert.equal(f.c.getChargeState().hits,0);assert.equal(f.c.getChargeState().misses,1);f.c.dispose();
});
test('reset during hold and during projectile flight clears all charge state and hidden FX',()=>{
 const f=fixture();assert.ok(f.c.beginCharge());f.tick(20);
 assert.ok(f.scene.getObjectByName('DOOM held charge envelope').visible);f.c.reset();
 assert.equal(f.c.getChargeState().active,false);assert.equal(f.c.releaseCharge(),false);
 assert.equal(f.scene.getObjectByName('DOOM held charge envelope').visible,false);
 assert.ok(f.c.beginCharge());f.tick(70);assert.ok(f.c.releaseCharge());f.c.reset();f.tick(30);
 assert.equal(f.blasts.length,0);assert.equal(f.c.getChargeState().casts,0);assert.equal(f.c.getState().energy,100);
 f.c.dispose();assert.equal(f.scene.children.length,0);
});
test('held casts release and re-impulse real Rapier body; reset restores exact source',async()=>{
 const hook=registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context)}catch(e){
   if(e.code==='ERR_MODULE_NOT_FOUND'&&context.parentURL?.endsWith('.ts')&&/^\.\.?\/[^.]+$/.test(specifier))return next(specifier+'.ts',context);
   throw e;
  }
 }});
 let createImportedDestruction;
 try{({createImportedDestruction}=await import('../src/imported-destruction.ts'))}finally{hook.deregister()}
 const scene=new T.Scene(),geo=new T.BoxGeometry(1,1.5,1),material=new T.MeshStandardMaterial(),prop=new T.Mesh(geo,material);
 prop.name='Concrete fixture';prop.position.set(0,.75,-2);scene.add(prop);scene.updateMatrixWorld(true);
 const original=prop.matrixWorld.clone(),d=await createImportedDestruction(scene,{objects:[prop],groundY:0,maxDynamic:8,feel:true});
 const target=V(0,.75,-2),actor={position:V(0,0,5),forward:V(0,0,-1),aimPoint:()=>target.clone(),cast(){}};
 const c=createCombat(scene,actor,d.blast,()=>{},d.colliders,V(43,0,43),false,{feel:true,raycastLoose:d.raycastLoose});
 try{
  assert.ok(c.beginCharge());for(let i=0;i<70;i++){c.update(1/60);d.update(1/60)}assert.equal(d.getStats().destroyed,0);
  assert.ok(c.releaseCharge());for(let i=0;i<50;i++){c.update(1/60);d.update(1/60)}
  assert.equal(c.getChargeState().worldHits,1);assert.equal(c.getChargeState().released,1);
  assert.equal(d.getStats().destroyed,1);scene.updateMatrixWorld(true);
  assert.ok(prop.matrixWorld.elements.some((v,i)=>Math.abs(v-original.elements[i])>.01));
  // Let the actual rigid body settle, then aim at its current physical OBB,
  // not its original static position. A second cast is a push, not a second release.
  for(let i=0;i<240;i++){c.update(1/60);d.update(1/60)}
  assert.ok(c.beginCharge());for(let i=0;i<70;i++){c.update(1/60);d.update(1/60)}
  target.fromArray(d.getTargets()[0].position);const beforePush=target.clone();
  assert.ok(c.releaseCharge());for(let i=0;i<65;i++){c.update(1/60);d.update(1/60)}
  assert.equal(c.getChargeState().worldHits,2);assert.equal(c.getChargeState().released,1);
  assert.equal(d.getStats().destroyed,1);assert.equal(d.getStats().reimpulsed,1);
  assert.ok(V().fromArray(d.getTargets()[0].position).distanceTo(beforePush)>.05);
  d.reset();c.reset();scene.updateMatrixWorld(true);
  assert.equal(d.getStats().destroyed,0);assert.equal(c.getChargeState().released,0);
  assert.ok(prop.matrixWorld.elements.every((v,i)=>Math.abs(v-original.elements[i])<1e-6));
 }finally{c.dispose();d.dispose();geo.dispose();material.dispose();}
});
