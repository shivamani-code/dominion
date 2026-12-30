import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createDoomPowers} from '../src/doom-powers.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
function fixture(){
 let energy=100,rival=100,aim=true,hit=true;const cues=[],blasts=[],terrain=[],redirected=[],poses=[];
 const bolt={active:false,seconds:0,progress:0,released:0,casts:0,lastCost:0,lastRadius:0,lastImpulse:0};
 const power=createDoomPowers({
  armorReady:()=>true,detach:()=>true,recall:()=>true,siphon:n=>{if(!aim)return {drained:0,reason:'Aim lost'};const q=Math.min(n,rival);rival-=q;return {drained:q,point:V(0,1.2,-8),reason:'Connected'}},
  burst:()=>({staggered:false,deflected:0,released:0}),look:()=>V(0,0,-1),energy:()=>energy,spend:n=>{if(n>energy)return false;energy-=n;return true},gain:n=>{energy=Math.min(100,energy+n)},
  bolt:{begin:()=>true,release:()=>true,cancel(){},state:()=>bolt,cooldown:()=>0},
  acquire:()=>({point:V(0,0,-10),direction:V(0,-.2,-1).normalize(),hit}),
  ground:()=>({point:V()}),prepare:id=>poses.push(id),releasePose:id=>poses.push('release:'+id),cancelPose:()=>poses.push('cancel'),
  blast:(p,r,i,d)=>{blasts.push({p:p.clone(),r,i,d});return 7},deformGround:(p,r,depth)=>{terrain.push({p:p.clone(),r,depth});return {changed:35,depth}},
  ward(){},emit(){},self:out=>out.set(0,1.4,0),feet:out=>out.set(0,0,0),redirect:n=>{redirected.push(n);return true},waveActors:()=>0,command:()=>true,opponentEnabled:()=>true,ally:()=>({enabled:false,status:'inert',position:null}),
  cue:e=>cues.push(e)
 });
 const tick=n=>{for(let j=0;j<n;j++)power.update(1/60)};
 return {power,tick,cues,blasts,terrain,redirected,poses,setAim:v=>aim=v,setHit:v=>hit=v,rival:()=>rival};
}
test('actual power state: no reserve without intercept, real conversion/redirect; live target drain conserves reserve; aim break ends; spent reserve produces broad area/deformation only on hit',()=>{
 const f=fixture(),p=f.power;
 p.select(4);p.begin();f.tick(32);assert.equal(p.state().storedEnergy,0);assert.equal(p.state().absorbed,0);
 assert.equal(p.intercept('absorption',V(0,1.5,-2),V(0,0,1)),true);assert.equal(p.state().storedEnergy,13);assert.equal(p.state().absorbed,1);assert.equal(f.cues.filter(e=>e.slot===4&&e.kind==='absorb').length,1);
 p.release();assert.deepEqual(f.redirected,[13]);assert.equal(p.state().storedEnergy,0);assert.equal(p.state().redirected,1);
 p.select(9);assert.ok(p.begin());f.tick(85);const connected=p.state();assert.ok(connected.drained>8);assert.equal(connected.drained,connected.storedEnergy);assert.ok(Math.abs(100-f.rival()-connected.drained)<1e-8);assert.ok(connected.channel);
 f.setAim(false);f.tick(1);const broken=p.state();assert.ok(!broken.active&&!broken.channel);f.tick(50);assert.equal(p.state().storedEnergy,broken.storedEnergy);
 p.select(8);assert.ok(p.begin());f.tick(94);assert.equal(p.release(),true);const amp=p.state();assert.ok(amp.boosted>0&&amp.storedEnergy<broken.storedEnergy);assert.equal(f.blasts.length,1);assert.equal(f.blasts[0].d,undefined,'broad area not precision direction');assert.ok(amp.groundDepth>=.6);
 assert.equal(f.cues.filter(e=>e.slot===8&&e.kind==='impact').length,1);assert.equal(f.cues.filter(e=>e.slot===8&&e.kind==='deform').length,1);
 const zero=fixture();zero.power.select(8);zero.power.begin();zero.tick(94);zero.power.release();assert.ok(f.blasts[0].r>zero.blasts[0].r&&f.blasts[0].i>zero.blasts[0].i&&f.terrain[0].depth>zero.terrain[0].depth);
 const miss=fixture();miss.setHit(false);miss.power.select(8);assert.ok(miss.power.begin());miss.tick(94);assert.equal(miss.power.release(),false);assert.equal(miss.blasts.length,0);assert.equal(miss.cues.length,0);
});
