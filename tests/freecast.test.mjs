import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createCombat} from '../src/combat.ts';
import {createDoomPowers} from '../src/doom-powers.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const tick=(p,n)=>{for(let i=0;i<n;i++)p.update(1/60)};
function controller(freecast){
 let cost=0,energy=100,aim=true,rival=100;let fieldCalls=0,ended=0,wards=0;
 const bolt={active:false,seconds:0,progress:0,released:0,casts:0,lastCost:0,lastRadius:0,lastImpulse:0};
 const p=createDoomPowers({freecast,armorReady:()=>true,detach:()=>true,recall:()=>true,
  siphon:n=>{if(!aim)return{drained:0,reason:'Aim lost'};const q=Math.min(n*.1,rival);rival-=q;return{drained:q,point:V(0,1.5,-5),reason:'Connected'}},
  burst:()=>({staggered:true,deflected:0,released:1}),look:()=>V(0,0,-1),energy:()=>energy,spend:n=>{cost+=n;energy-=n;return energy>=0;},gain(){},
  bolt:{begin:()=>true,release:()=>true,cancel(){},state:()=>bolt,cooldown:()=>0},
  acquire:()=>({point:V(0,0,-4),direction:V(0,-.2,-1).normalize(),hit:true}),ground:()=>({point:V()}),
  prepare(){},releasePose(){},cancelPose(){},blast:()=>1,deformGround:()=>({changed:1,depth:.5}),ward:n=>{if(n>0)wards++},
  emit(){},self:o=>o.set(0,1.4,0),feet:o=>o.set(0,0,0),redirect:()=>true,waveActors:()=>0,command:()=>true,opponentEnabled:()=>true,ally:()=>({enabled:false,status:'inert',position:null}),
  applyWorldField:()=>{fieldCalls++;return{affected:2,released:0,load:0}},releaseWorldField:()=>ended++
 });
 return {p,cost:()=>cost,fieldCalls:()=>fieldCalls,ended:()=>ended,wards:()=>wards,breakAim:()=>{aim=false},rival:()=>rival};
}
test('Freecast sustained barrier and absorption remain live after 12 seconds; release and immediate reuse; no cost',()=>{
 const f=controller(true),p=f.p;for(const [s,mode] of [[2,'barrier'],[4,'absorption']]){p.select(s);assert.ok(p.begin());tick(p,720);assert.equal(p.shieldMode(),mode);assert.ok(p.state().seconds>11);assert.ok(p.release());assert.equal(p.state().cooldown,0);assert.ok(p.begin());p.cancel();}
 assert.equal(f.cost(),0);assert.equal(p.state().energy,100);assert.ok(f.wards()>600);
});
test('Freecast Bind/Stasis sustain actual field callback beyond former cap and release restores field',()=>{
 const f=controller(true),p=f.p;for(const s of [3,6]){p.select(s);let before=f.fieldCalls();assert.ok(p.begin());tick(p,750);assert.ok(p.state().active);assert.ok(p.state().seconds>12);assert.ok(f.fieldCalls()-before>100,`field calls = ${f.fieldCalls()-before}`);if(s===6)assert.ok(p.isStasisAt(V(0,0,-4)));assert.ok(p.release());assert.equal(p.state().cooldown,0);assert.ok(p.begin());p.cancel();}
 assert.equal(f.cost(),0);assert.ok(f.ended()>=4);
});
test('Freecast Siphon remains bounded by actual target and earned reserve, even after old 4s cap',()=>{
 const f=controller(true),p=f.p;p.select(9);assert.ok(p.begin());tick(p,600);const d=p.state().drained;assert.ok(d>10);assert.ok(p.state().active);assert.ok(p.state().seconds>9);assert.ok(Math.abs(100-f.rival()-d)<1e-8);assert.equal(d,p.state().storedEnergy);f.breakAim();tick(p,1);assert.equal(p.state().active,false);assert.equal(p.state().drained,d);assert.equal(f.cost(),0);
});
test('Freecast repeated charged release powers 5/8/11 retain actual target and never charge costs/cooldowns',()=>{
 const f=controller(true),p=f.p;for(const slot of [5,8,11]){p.select(slot);for(let i=0;i<3;i++){assert.ok(p.begin());tick(p,100);assert.ok(p.release());assert.ok(p.state().lastCast.targetHit);assert.equal(p.state().cooldown,0);assert.equal(p.state().lastCast.cost,0)}}
 assert.equal(f.cost(),0);assert.equal(p.state().freecast,true);assert.ok(p.state().cooldowns.every(n=>n===0));
});
test('Ordinary resource mode still expends energy and releases held Stasis on duration',()=>{
 const f=controller(false),p=f.p;p.select(6);assert.ok(p.begin());tick(p,500);assert.equal(p.state().active,false);assert.ok(f.cost()>7);assert.ok(p.state().energy<100);assert.equal(p.state().freecast,false);
});
function combat(freecast){
 const scene=new T.Scene(),blasts=[],wall=new T.Box3(V(-2,0,-3),V(2,3,-2));
 const pos=V(0,0,4),forward=V(0,0,-1),eye=()=>pos.clone().add(V(0,1.5,1));const hand=()=>pos.clone().add(V(.3,1.35,-.15));
 const actor={position:pos,forward,aimOrigin:eye,aimPoint:n=>eye().addScaledVector(forward,n),cast(){},prepareCast(){},releaseCast(){},cancelCast(){},castOrigin:o=>o?.copy(hand())??hand(),castSockets:()=>({left:pos.clone().add(V(-.3,1.35,-.15)),right:hand()})};
 const c=createCombat(scene,actor,(p,r,i)=>{blasts.push({p:p.clone(),r,i});return 1},()=>{},()=>[wall],V(100,0,100),false,{feel:true,sandbox:true,world:true,freecast});return {c,blasts};
}
test('Actual combat: unrestricted beam sustains 13 seconds, hits real fixture wall, repeated tap releases with zero cooldown and cost',async()=>{
 const f=combat(true),c=f.c;await c.enemyReady;assert.ok(c.beginSandboxCast());tick(c,780);let s=c.getSandboxState();assert.ok(s.active&&s.bolt.beam?.hit&&s.bolt.beamHits>50);assert.equal(s.energy,100);assert.ok(c.releaseSandboxCast());assert.equal(c.getState().cooldowns[0],0);
 for(let i=0;i<8;i++){assert.ok(c.beginSandboxCast());tick(c,3);assert.ok(c.releaseSandboxCast());tick(c,1)}
 tick(c,150);s=c.getSandboxState();assert.equal(s.energy,100);assert.equal(s.castsByPower[0],9);assert.equal(s.bolt.lastCost,0);assert.ok(f.blasts.length>60);c.cancelSandboxCast();assert.ok(!c.getSandboxState().active);c.dispose();
});
test('Actual combat ordinary world mode still ends beam and charges energy at historical hold duration',async()=>{
 const f=combat(false),c=f.c;await c.enemyReady;assert.ok(c.beginSandboxCast());tick(c,390);const s=c.getSandboxState();assert.equal(s.active,false);assert.ok(s.bolt.lastCost>0);assert.ok(s.energy<100);assert.equal(s.freecast,false);c.dispose();
});
