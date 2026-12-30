import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createCombat} from '../src/combat.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
function fixture(mission=true){
 const scene=new T.Scene(),position=V(2.5,0,-8.5),forward=V(1,0,-1).normalize(),events=[],solids=[];
 const left=()=>position.clone().add(V(-.28,1.4,0)),right=()=>position.clone().add(V(.28,1.4,0));
 const eye=()=>position.clone().add(V(0,1.7,0));
 const actor={position,forward,aimPoint:n=>eye().addScaledVector(forward,n),raycastWorld:(p,dir,len)=>{const y=dir.y<-.0001?-p.y/dir.y:Infinity;return y>=0&&y<=len?y:undefined},cast(){},prepareCast(){},releaseCast(){},cancelCast(){},castSockets:()=>({left:left(),right:right()}),castOrigin:out=>out?.copy(right())??right()};
 const c=createCombat(scene,actor,()=>0,(kind,p)=>events.push({kind,point:p.toArray()}),()=>solids,V(9,0,-14),false,{feel:true,sandbox:true,world:true,mission});
 function step(n=1,track=true){for(let i=0;i<n;i++){if(track){const s=c.getSandboxState();if(s?.robotPosition)forward.copy(V(...s.robotPosition).add(V(0,1.25,0))).sub(eye()).normalize()}c.update(1/60)}}
 return {c,step,events,solids};
}
test('mission deployment validates real floor/clearance, disallows X, retains health/energy/actual captured reserve across waves and does not create duplicate active sentinel instances',async()=>{
 const f=fixture(),c=f.c;await c.enemyReady;
 assert.equal(c.toggleSandboxOpponent(),false);
 const at=c.missionDeploy(1,V(9,0,-14));assert.ok(at);assert.equal(c.getSandboxState().opponentEnabled,true);
 // Real enemy attack, not a setter.
 for(let i=0;i<900&&c.getState().health===100;i++)f.step();
 assert.ok(c.getState().health<100&&c.getState().health>0,'actual hostile damages player');
 c.selectSandboxPower(4);assert.equal(c.beginSandboxCast(),true);
 for(let i=0;i<370&&c.getSandboxState().absorbed===0&&c.getState().health>0;i++)f.step();
 const state=c.getSandboxState();assert.ok(state.absorbed>=1&&state.storedEnergy>=13,'guard earns actual hostile reserve');
 c.cancelSandboxCast();const before=c.getState(),reserve=c.getSandboxState().storedEnergy;
 c.missionRetire(true);const second=c.missionDeploy(2,V(-13,0,-13));assert.ok(second);assert.equal(c.getState().health,before.health);assert.equal(c.getState().energy,before.energy);assert.equal(c.getSandboxState().storedEnergy,reserve);
 assert.equal(c.getSandboxState().enemyHealth??c.getState().enemyHealth,100);assert.equal(c.getSandboxState().allyEnabled,false);assert.equal(c.getSandboxState().opponentEnabled,true);
 f.solids.push(new T.Box3(V(-80,0,-80),V(80,6,80)));assert.equal(c.missionGround(V(9,0,-14)),null);assert.equal(c.missionDeploy(2,V(9,0,-14)),null);
 c.dispose();
});
test('mission death from actual enemy attack remains failed/zero HP, while default sandbox remains opt-in and unchanged',async()=>{
 const f=fixture(),c=f.c;await c.enemyReady;assert.ok(c.missionDeploy(1,V(9,0,-14)));
 for(let i=0;i<3600&&c.getState().health>0;i++)f.step();
 assert.equal(c.getState().health,0);assert.equal(c.getState().status,'defeat');f.step(60);assert.equal(c.getState().health,0);
 assert.equal(c.missionDeploy(2,V(-13,0,-13)),null);c.reset();assert.equal(c.getState().health,100);assert.equal(c.getSandboxState().opponentEnabled,false);c.dispose();
 const sandbox=fixture(false);await sandbox.c.enemyReady;assert.equal(sandbox.c.missionDeploy(1,V(9,0,-14)),null);assert.equal(sandbox.c.toggleSandboxOpponent(),true);sandbox.c.dispose();
});
