import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createWorldPresentation} from '../src/world-presentation.ts';
import {createDoomPowers} from '../src/doom-powers.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const setup=()=>{const scene=new T.Scene(),camera=new T.PerspectiveCamera();camera.position.copy(V(0,2,-3));camera.updateMatrixWorld();const p=createWorldPresentation(scene,'medium'),light=scene.getObjectByName('Arcane contact light'),hands={left:V(-.3,1.4,0),right:V(.3,1.4,0)},frame={feet:V(),forward:V(0,0,1),shots:[],bodies:[],swarm:[]};return {p,light,hands,frame,camera,scene}};
const cue=(p,slot,point,strength=1,radius=4)=>p.cue({kind:'impact',slot,point,direction:V(0,0,1),radius,strength});
const state=(slot,extra={})=>({selected:slot,active:true,progress:.7,target:[0,1,4],targetHit:true,affectedNow:0,...extra});
test('two geographically separate confirmed impacts get their own one incident light; overlapping weaker micro-contact does not flicker it',()=>{
 const f=setup(),{p,light,hands,frame,camera}=f;const large=V(0,1,18),bolt=V(14,1,2);
 cue(p,8,large,1,8);p.update(.016,camera,null,hands,undefined,frame);const originalIntensity=light.intensity;
 assert.ok(light.position.distanceTo(large)<.2&&originalIntensity>42);
 cue(p,1,large.clone().add(V(.15,0,.05)),.3,3.4);p.update(.016,camera,null,hands,undefined,frame);
 assert.ok(light.position.distanceTo(large)<.25&&light.intensity>42);
 cue(p,1,bolt,.78,3.4);p.update(.016,camera,null,hands,undefined,frame);
 assert.ok(light.position.distanceTo(bolt)<.2&&light.intensity>0&&light.intensity<originalIntensity);
 assert.equal(f.scene.getObjectsByProperty('isPointLight',true).length,3);p.dispose();
});
test('new confirmed guard owns local light after a genuine brief impact onset; no superseded remote tail returns when guard releases',()=>{
 const f=setup(),{p,light,hands,frame,camera}=f,remote=V(0,1,18);
 cue(p,8,remote,1,8);p.update(.016,camera,null,hands,undefined,frame);
 for(let i=0;i<9;i++)p.update(.016,camera,state(2),hands,undefined,{...frame,guard:true});
 assert.ok(light.position.distanceTo(V(0,.59,1.25))<.04&&light.intensity>0);
 // A real new contact during the held guard gets its own fresh onset.
 cue(p,1,V(12,1,3),.78,3.4);p.update(.016,camera,state(2),hands,undefined,{...frame,guard:true});
 assert.ok(light.position.distanceTo(V(12,1,3))<.2);
 for(let i=0;i<9;i++)p.update(.016,camera,state(2),hands,undefined,{...frame,guard:true});
 assert.ok(light.position.distanceTo(V(0,.59,1.25))<.04);
 p.update(.016,camera,null,hands,undefined,frame);assert.ok(light.position.distanceTo(remote)>10);p.reset();assert.equal(light.intensity,0);p.dispose();
});
test('actual machine Bind receives incident illumination even with no debris; live drain/recall beats unrelated or frozen shots',()=>{
 const {p,light,hands,frame,camera}=setup(),bot=V(5,0,8);
 p.update(.016,camera,state(3),hands,undefined,{...frame,restraint:{kind:'bind',base:bot,ground:0,age:.2}});
 assert.ok(light.position.distanceTo(bot.clone().add(V(0,1.18,0)))<.05&&light.intensity>0);assert.equal(p.stats().targetFieldVisible,true);
 const shots=[{owner:'enemy',pos:V(-8,2,4),vel:V(0,0,-1)},{owner:'player',pos:V(3,2,4),vel:V(0,0,1)}];
 const channel=V(0,1.21,9);p.update(.016,camera,state(9,{target:null}),hands,undefined,{...frame,shots,channel});assert.ok(light.position.distanceTo(channel)<.001);
 const armor=V(4,1,2);p.update(.016,camera,state(10),hands,undefined,{...frame,shots,armor,detached:true,docking:true});assert.ok(light.position.distanceTo(armor.clone().add(V(0,.15,0)))<.04);
 p.update(.016,camera,null,hands,undefined,{...frame,shots});assert.ok(light.position.distanceTo(shots[1].pos)<.001);
 p.update(.016,camera,state(6,{stasisBodies:0}),hands,undefined,{...frame,shots:[{...shots[0],stasisHeld:true}],frozenMachine:bot});
 assert.equal(p.stats().targetFieldVisible,true);p.dispose();
});
function controller(freecast){
 let energy=100,rival=100,drains=0,valid=true,redirects=0;const base={active:false,seconds:0,progress:0,casts:0,released:0,lastCost:0,lastRadius:0,lastImpulse:0};
 const p=createDoomPowers({freecast,energy:()=>energy,spend(n){if(n>energy)return false;energy-=n;return true},gain:n=>energy=Math.min(100,energy+n),armorReady:()=>true,detach:()=>true,recall:()=>true,
  siphon:n=>{drains++;const amount=valid?Math.min(rival,n):0;rival-=amount;return {drained:amount,point:V(0,1.2,8),reason:amount>0?'Connected':valid?'Channel ended':'Lock lost'}},
  burst:()=>({staggered:false,deflected:0,released:0}),look:()=>V(0,0,1),bolt:{begin:()=>false,release:()=>false,cancel(){},state:()=>base,cooldown:()=>0},
  acquire:()=>({point:V(0,0,8),direction:V(0,0,1),hit:true}),ground:()=>({point:V(),blocked:false}),prepare(){},releasePose(){},cancelPose(){},blast:()=>0,ward(){},emit(){},self:o=>o.set(0,1.4,0),feet:o=>o.set(0,0,0),
  redirect(){redirects++;return true},waveActors:()=>0,command:()=>true,opponentEnabled:()=>true,ally:()=>({enabled:false,status:'dormant',position:null}),applyWorldField:()=>({affected:0,released:0})});
 return {p,rival:()=>rival,drains:()=>drains,redirects:()=>redirects,breakAim:()=>valid=false};
}
const tick=(p,n)=>{for(let i=0;i<n;i++)p.update(1/60)};
test('freecast returns truthful reserve-full state, refuses empty transfer without target callback, redirects reserve and then acquires again',()=>{
 const f=controller(true),p=f.p;p.select(9);assert.ok(p.begin());tick(p,350);const s=p.state();
 assert.equal(s.storedEnergy,65);assert.equal(s.active,false);assert.equal(s.channelReason,'Reserve full');assert.ok(Math.abs(f.rival()-35)<1e-7);
 const n=f.drains();assert.equal(p.begin(),false);tick(p,30);assert.equal(f.drains(),n);
 p.select(4);assert.ok(p.begin());assert.ok(p.release());assert.equal(f.redirects(),1);assert.equal(p.state().storedEnergy,0);
 p.select(9);assert.ok(p.begin());tick(p,35);assert.ok(p.state().drained>65);f.breakAim();tick(p,1);assert.equal(p.state().active,false);assert.equal(p.state().channelReason,'Lock lost');
});
test('ordinary mode keeps its cooldown/real budget and aim-loss distinction; no free damage or fake target',()=>{
 const f=controller(false),p=f.p;p.select(9);assert.ok(p.begin());tick(p,35);const d=p.state().drained;assert.ok(d>0&&d<65&&p.state().energy<100);f.breakAim();tick(p,1);assert.equal(p.state().channelReason,'Lock lost');assert.equal(p.state().active,false);assert.equal(p.state().drained,d);assert.ok(p.state().cooldown>0);
});
import {createCombat} from '../src/combat.ts';
test('actual live-combat preview cannot promise a transfer when the real earned reserve is full and hostile has energy',async()=>{
 const scene=new T.Scene(),position=V(),forward=V(0,0,1);
 const eye=()=>position.clone().add(V(0,1.55,-3)),left=()=>position.clone().add(V(-.29,1.45,.22)),right=()=>position.clone().add(V(.31,1.45,.22));
 const actor={position,forward,aimOrigin:eye,aimPoint:n=>eye().addScaledVector(forward,n),cast(){},prepareCast(){},releaseCast(){},cancelCast(){},castOrigin:out=>out?.copy(right())??right(),castSockets:()=>({left:left(),right:right()}),raycastWorld:(p,d,n)=>{const floor=d.y<-.0001?-p.y/d.y:Infinity;return floor>=0&&floor<=n?floor:undefined}};
 const c=createCombat(scene,actor,()=>0,()=>{},()=>[],V(0,0,9),false,{feel:true,sandbox:true,world:true,freecast:true});
 await c.enemyReady;assert.ok(c.toggleSandboxOpponent());c.selectSandboxPower(9);
 for(let i=0;i<850;i++){
   const s=c.getSandboxState();
   if(s.storedEnergy>=65-1e-6&&!s.active)break;
   forward.copy(V(...s.robotPosition).add(V(0,1.5,0))).sub(eye()).normalize();
   if(!s.active)c.beginSandboxCast();
   c.update(1/60);
 }
 const s=c.getSandboxState();assert.equal(s.storedEnergy,65);assert.ok(s.rivalEnergy>0&&s.opponentEnabled);assert.equal(s.active,false);assert.equal(s.siphonLock.ready,false);assert.equal(s.siphonLock.reason,'Reserve full');assert.equal(c.beginSandboxCast(),false);c.dispose();
});
