import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createCombat,COMBAT} from '../src/combat.ts';
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
function fixture({pos=v(4,0,6), walls=[]}={}){
 const scene=new THREE.Scene(),state={target:v(4,1.5,-5.5)},events=[],blasts=[];
 let casts=0;
 const p={position:pos,forward:v(0,0,-1),aimPoint:()=>state.target.clone(),cast:()=>casts++};
 const c=createCombat(scene,p,(q,r,i)=>{blasts.push({q:q.clone(),r,i});return 1;},(name,q)=>events.push({name,q:q.clone()}),()=>walls);
 const tick=(d)=>{for(let i=0;i<Math.ceil(d*60);i++)c.update(1/60);};
 return {c,p,state,events,blasts,scene,tick,get casts(){return casts;}};
}
test('bolt intersects warden and immediate repeated trigger does not double-hit',()=>{
 const f=fixture();f.c.trigger('bolt');f.c.trigger('bolt');f.tick(.3);
 assert.equal(f.c.getState().enemyHealth,100-COMBAT.boltDamage);
 assert.equal(f.casts,1);assert.deepEqual(f.events.map(e=>e.name),['bolt','enemyHit']);
});
test('blocking facade receives bolt impact at the correct near surface before enemy',()=>{
 const wall=new THREE.Box3(v(1,0,-1),v(7,5,0));const f=fixture({walls:[wall]});
 f.c.trigger('bolt');f.tick(.3);assert.equal(f.c.getState().enemyHealth,100);
 assert.equal(f.blasts.length,1);assert.ok(Math.abs(f.blasts[0].q.z)<.001);
});
test('pulse spends resource, affects nearby enemy and nearby structural world',()=>{
 const f=fixture({pos:v(4,0,-1)});f.c.trigger('pulse');
 const s=f.c.getState();assert.equal(s.enemyHealth,100-COMBAT.pulseDamage);
 assert.equal(s.cooldowns[2],COMBAT.cooldowns[2]);assert.equal(s.energy,100-COMBAT.costs[2]);
 assert.equal(f.blasts[0].r,COMBAT.pulseRadius);
});
test('ultimate has visible charge delay then makes one physical blast',()=>{
 const f=fixture();f.c.trigger('ultimate');assert.equal(f.blasts.length,0);
 f.tick(.4);assert.equal(f.blasts.length,0);f.tick(.4);assert.equal(f.blasts.length,1);
 assert.equal(f.c.getState().enemyHealth,100-COMBAT.ultimateDamage);
});
test('shield absorbs telegraphed close melee, unshielded control takes damage',()=>{
 const protectedGame=fixture({pos:v(4,0,-3.65)}),control=fixture({pos:v(4,0,-3.65)});
 protectedGame.c.trigger('shield');protectedGame.tick(2);control.tick(2);
 assert.equal(protectedGame.c.getState().health,100);assert.ok(control.c.getState().health<100);
 assert.ok(protectedGame.events.filter(x=>x.name==='shield').length>1);
});
test('unanswered opponent reaches defeat; reset restores playable stats',()=>{
 const f=fixture({pos:v(4,0,-3.65)});f.tick(65);
 assert.equal(f.c.getState().status,'defeat');assert.equal(f.c.getState().health,0);
 f.c.trigger('pulse');assert.equal(f.casts,0);
 f.c.reset();assert.deepEqual(f.c.getState(),{health:100,enemyHealth:100,energy:100,cooldowns:[0,0,0,0],status:'active'});
 f.c.dispose();assert.equal(f.scene.children.length,0);
});
test('ranged attack can hit an airborne player and remaining stationary is unsafe',()=>{
 const f=fixture({pos:v(4,7,-3.6)});f.tick(5);
 assert.ok(f.c.getState().health<100);
});
test('aimed cast sequence wins; victory freezes combat until reset',()=>{
 const f=fixture({pos:v(4,0,-.7)});for(let i=0;i<30;i++){
   const sentinel=f.scene.getObjectByName('Sable Warden');
   f.state.target.copy(sentinel.position).add(v(0,1.5,0));
   f.c.trigger('bolt');f.tick(.36);
   if(f.c.getState().status==='victory')break;
 }
 assert.equal(f.c.getState().status,'victory');assert.equal(f.c.getState().enemyHealth,0);
 let old=f.casts;f.c.trigger('ultimate');assert.equal(f.casts,old);f.c.reset();f.c.trigger('ultimate');assert.equal(f.casts,old+1);
});
test('telekinetic pulse breaks the actual Rapier-backed exchange and physics reset restores it',async()=>{
 const {createDestruction}=await import('../src/destruction.ts');
 const scene=new THREE.Scene(), d=await createDestruction(scene);
 const p={position:v(0,0,-12.6),forward:v(0,0,-1),aimPoint:()=>v(0,1.5,-18),cast:()=>{}};
 const c=createCombat(scene,p,d.blast,()=>{},d.colliders);
 assert.equal(d.getStats().destroyed,0); c.trigger('pulse');
 assert.ok(d.getStats().destroyed>0,'combat must remove at least one real structural piece');
 for(let i=0;i<48;i++){c.update(1/60);d.update(1/60);}
 assert.ok(d.getStats().active>0);
 d.reset();c.reset();assert.equal(d.getStats().destroyed,0);c.dispose();d.dispose();
});
test('shoulder camera converges at the close surface under its crosshair',()=>{
 const scene=new THREE.Scene(), target=v(4,1.5,-5.5);
 const cam=v(8,2.7,8), look=target.clone().sub(cam).normalize();
 const actor={position:v(5,0,-1),forward:look,aimPoint:r=>cam.clone().addScaledVector(look,r),cast:()=>{}};
 const c=createCombat(scene,actor,()=>0,()=>{});c.trigger('bolt');
 for(let i=0;i<10;i++)c.update(1/60);assert.ok(c.getState().enemyHealth<100);c.dispose();
});

test('camera collider is bounded, follows enemy yaw and disappears on victory/dispose',()=>{
 const f=fixture({pos:v(4,0,-.7)});const sentinel=f.scene.getObjectByName('Sable Warden');
 const before=f.c.getCameraColliders();assert.equal(before.length,1);
 assert.ok(before[0].containsPoint(sentinel.position.clone().add(v(0,1.5,0))));
 assert.ok(before[0].getSize(v()).y<=2.5);assert.ok(before[0].getSize(v()).x<3);
 for(let i=0;i<30;i++){f.state.target.copy(sentinel.position).add(v(0,1.5,0));f.c.trigger('bolt');f.tick(.36);if(f.c.getState().status==='victory')break;}
 assert.equal(f.c.getState().status,'victory');assert.equal(f.c.getCameraColliders().length,0);
 f.c.reset();assert.equal(f.c.getCameraColliders().length,1);f.c.dispose();assert.equal(f.c.getCameraColliders().length,0);
});
test('enemy cannot approach inside spacing and retreats when player walks through it',()=>{
 const f=fixture({pos:v(4,0,-1)}),actor=f.scene.getObjectByName('Sable Warden');
 for(let i=0;i<90;i++){f.c.update(1/60);assert.ok(actor.position.distanceTo(f.p.position)>=1.85-1e-5);}
 // Player forces an overlap, then stops; enemy must back out even in an attack windup.
 f.p.position.copy(actor.position);f.tick(.42);
 assert.ok(actor.position.distanceTo(f.p.position)>=1.8);
 assert.equal(f.c.getState().status,'active');assert.ok(f.c.getState().health>0);
});
