import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createCombat} from '../src/combat.ts';
import {raycastCityBounds,cityDamageStrength,closestCityBoundPoint,createCityDamageLedger} from '../src/city-damage.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const tick=(c,n)=>{for(let j=0;j<n;j++)c.update(1/60)};
function fixture({wall=false,city=true,area=false}={}){
 const scene=new T.Scene(),blasts=[],events=[];const pos=V(),forward=V(0,0,-1);
 let blockers=wall?[new T.Box3(V(-2,0,-2.15),V(2,3,-2))]:[];
 const actor={position:pos,forward,aimOrigin:()=>pos.clone().add(V(0,1.45,1)),aimPoint:n=>pos.clone().add(V(0,1.45,1)).addScaledVector(forward,n),cast(){},prepareCast(){},releaseCast(){},cancelCast(){},castOrigin:o=>o?.set(.18,1.45,-.12)??V(.18,1.45,-.12),castSockets:()=>({left:V(-.2,1.45,-.12),right:V(.18,1.45,-.12)})};
 const bodies=area?[
  {id:'walker:near',material:'fabric',bounds:{center:V(-1.4,.9,-1.1),half:V(.35,.9,.35)}},
  {id:'traffic:behind',material:'metal',bounds:{center:V(0,1,-3.0),half:V(.45,1,.45)}}
 ]:[
  {id:'traffic:real',material:'metal',bounds:{center:V(0,1.08,-4.1),half:V(.74,.72,.65)}}
 ];
 const ledger=createCityDamageLedger();
 const c=createCombat(scene,actor,(p,r,i)=>{blasts.push({p:p.clone(),r,i});return 1;},()=>{},()=>blockers,V(100,0,100),false,{feel:true,sandbox:true,world:true,freecast:true,
  ...(city?{cityRaycast:(o,d,m)=>bodies.map(b=>raycastCityBounds(b.id,b.material,o,d,m,b.bounds)).filter(Boolean).sort((a,b)=>a.distance-b.distance)[0],
  cityDamage:(e,reaches)=>{const hits=[];for(const b of bodies){const amount=cityDamageStrength(e,b.id,b.bounds);if(amount>0&&(!reaches||reaches(closestCityBoundPoint(e.point,b.bounds),b.id))&&ledger.accept(b.id,e,1)){events.push({e,id:b.id,amount});hits.push(b.id)}}return hits.length;}}:{})
 });return {c,events,blasts,bodies};
}
test('actual world held beam contacts fictional city actor by nearest visible hull; no fake world source blast',async()=>{
 const f=fixture();await f.c.enemyReady;assert.ok(f.c.beginSandboxCast());tick(f.c,100);const s=f.c.getSandboxState();assert.ok(s.bolt.beam?.cityId==='traffic:real');assert.ok(f.events.length>=4);assert.ok(f.events.every(x=>x.e.kind==='direct'&&x.e.targetId==='traffic:real'&&x.id==='traffic:real'&&x.amount>0));assert.ok(new Set(f.events.map(x=>x.e.sequence)).size===f.events.length);assert.equal(f.blasts.length,0);f.c.releaseSandboxCast();f.c.dispose();
});
test('actual wall earlier than virtual car blocks all direct energy, no damage through wall',async()=>{
 const f=fixture({wall:true});await f.c.enemyReady;assert.ok(f.c.beginSandboxCast());tick(f.c,100);const s=f.c.getSandboxState();assert.ok(s.bolt.beam?.hit);assert.equal(s.bolt.beam.cityId,undefined);assert.equal(f.events.length,0);assert.ok(f.blasts.length>=4);f.c.dispose();
});
test('actual tap moves through finite game ray and hits exact stable vehicle ID once',async()=>{
 const f=fixture();await f.c.enemyReady;assert.ok(f.c.beginSandboxCast());tick(f.c,3);assert.ok(f.c.releaseSandboxCast());tick(f.c,60);assert.equal(f.events.length,1);assert.equal(f.events[0].e.kind,'direct');assert.equal(f.events[0].e.targetId,'traffic:real');assert.equal(f.blasts.length,0);f.c.dispose();
});
test('actual radial burst uses committed radius, reaches side actor, does not hit actor behind existing wall',async()=>{
 const f=fixture({wall:true,area:true});await f.c.enemyReady;assert.ok(f.c.selectSandboxPower(11));assert.ok(f.c.beginSandboxCast());tick(f.c,40);assert.ok(f.c.releaseSandboxCast());assert.ok(f.events.length===1);assert.equal(f.events[0].id,'walker:near');assert.equal(f.events[0].e.kind,'area');assert.ok(f.events[0].e.radius>4);assert.ok(f.blasts.length===1);f.c.dispose();
});
test('same ordinary physical power without installed city actors preserves old wall hits',async()=>{
 const f=fixture({wall:true,city:false});await f.c.enemyReady;assert.ok(f.c.beginSandboxCast());tick(f.c,100);assert.ok(f.blasts.length>=4);assert.equal(f.events.length,0);f.c.dispose();
});

