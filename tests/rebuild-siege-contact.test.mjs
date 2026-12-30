import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {createCombat} from '../src/combat.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
function fixture(){
 const pos=V(),forward=V(0,0,-1);let ground=true,flying=false,wall=false,events=[];
 const c=createCombat(new T.Scene(),{position:pos,forward,grounded:()=>ground,flying:()=>flying,aimPoint:n=>V(0,1.5,-n),cast(){},castSockets:()=>({left:V(-.2,1.4,0),right:V(.2,1.4,0)}),raycastWorld:(o,d,n)=>wall&&n>.4?.3:undefined},()=>0,(k,p,d)=>events.push({k,p,d}),()=>[],V(100,0,100),false,{world:true,sandbox:true,feel:true,air:()=>undefined,freecast:true});
 return {c,pos,events,set(v){if('ground'in v)ground=v.ground;if('flying'in v)flying=v.flying;if('wall'in v)wall=v.wall;}};
}
test('fictional siege contact can injure only the grounded, reachable player in radius, and uses ordinary health / feedback',()=>{
 const f=fixture(),c=f.c;
 assert.equal(c.patrolStomp(V(0,0,-10),5,1),false);assert.equal(c.patrolHealth(),100);
 f.set({ground:false,flying:true});assert.equal(c.patrolStomp(V(0,0,-3),5,1),false);assert.equal(c.patrolHealth(),100);
 f.set({ground:true,flying:false,wall:true});assert.equal(c.patrolStomp(V(0,0,-3),5,1),false);assert.equal(c.patrolHealth(),100);
 f.set({wall:false});assert.equal(c.patrolStomp(V(0,5,-3),5,1),false);assert.equal(c.patrolHealth(),100);
 assert.equal(c.patrolStomp(V(0,0,-3),5,1),true);assert.ok(c.patrolHealth()<100&&c.patrolHealth()>0);assert.ok(f.events.some(e=>e.k==='hit'));c.dispose();
});
test('a confirmed siege contact uses the same defeat and recovery state as other virtual attacks',()=>{
 const {c}=fixture();for(let i=0;i<15;i++)c.patrolStomp(V(0,0,-.5),5,1);
 assert.equal(c.patrolHealth(),0);assert.equal(c.patrolActive(),false);assert.equal(c.patrolStomp(V(0,0,-.5),5,1),false);
 assert.equal(c.recoverPatrol(),true);assert.equal(c.patrolHealth(),100);c.dispose();
});
test('mixed archetypes carry distinct fictional damage through the same real segment-contact path',()=>{
 const observed={};for(const kind of ['soldier','robot','mech','drone','heavyDrone','gunship']){
  const {c}=fixture();c.launchPatrol('interceptor:game-fixture:'+kind,V(0,1,-4),V(0,0,1),false,kind);
  for(let i=0;i<65;i++)c.update(1/60);
  observed[kind]=100-c.patrolHealth();c.dispose()
 }
 assert.deepEqual(observed,{soldier:6,robot:9,mech:16,drone:11,heavyDrone:15,gunship:19})
});
