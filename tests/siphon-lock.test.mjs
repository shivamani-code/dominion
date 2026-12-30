import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Ray,Box3,Scene} from 'three';
import {evaluateSiphonLock} from '../src/siphon-lock.ts';
import {createCombat} from '../src/combat.ts';
const V=(x=0,y=0,z=0)=>new Vector3(x,y,z);
const box=(x,y,z,X,Y,Z)=>new Box3(V(x,y,z),V(X,Y,Z));
function raycast(boxes,p,d,len) {
 let nearest=Infinity;
 for(const b of boxes){const hit=new Ray(p,d).intersectBox(b,V());if(hit)nearest=Math.min(nearest,hit.distanceTo(p))}
 if(d.y<-.0001)nearest=Math.min(nearest,-p.y/d.y);
 return nearest>=0&&nearest<=len?nearest:undefined;
}
function lock({x=0,z=12,latched=false,sight=V(0,0,1),hand=V(-.24,1.3,1),obstacles=[]}={}){
 return evaluateSiphonLock({eye:V(0,1.5,0),sight,hand,base:V(x,0,z),latched,
   clip:(p,d,len)=>raycast(obstacles,p,d,len)});
}
test('true reticle hit is preferred and transfer point is actual chest, while tightly adjacent moving silhouette can acquire',()=>{
 const direct=lock();assert.equal(direct.ready,true);assert.equal(direct.assisted,false);assert.deepEqual(direct.point.toArray(),[0,1.21,12]);
 // Radius .64, aim rays only centimetres outside the true chest silhouette.
 const near=lock({x:.82});assert.equal(near.ready,true);assert.equal(near.assisted,true);assert.ok(near.aimError>.16&&near.aimError<.20);
 assert.deepEqual(near.point.toArray(),[.82,1.21,12]);
});
test('hysteresis is a small geometric margin, not persistent lock or generous snap',()=>{
 assert.equal(lock({x:.96}).ready,false);
 assert.equal(lock({x:.96,latched:true}).ready,true);
 assert.equal(lock({x:1.16,latched:true}).ready,false);
 assert.equal(lock({x:.82,latched:true,sight:V(.5,0,1)}).ready,false);
 assert.equal(lock({z:20}).reason,'Out of range');assert.equal(lock({z:-10}).reason,'Aim lost');
});
test('reticle obstruction, offset eye obstruction and real receiving-hand obstruction each veto lock; behind-target geometry does not',()=>{
 assert.equal(lock({x:.82,obstacles:[box(-.06,1.35,4,.06,1.65,4.3)]}).ready,false,'reticle ray must not snap past a local prop');
 assert.equal(lock({x:.82,obstacles:[box(.34,.9,5,.53,1.6,6)]}).reason,'Obstructed','reticle clear but target chest behind obstacle');
 assert.equal(lock({x:.82,obstacles:[box(-.26,1.1,1.1,-.13,1.5,1.7)]}).reason,'Obstructed','eye clear but left gauntlet blocked');
 assert.equal(lock({x:.82,obstacles:[box(-4,0,14,4,3,14.4)]}).ready,true,'surface behind hostile cannot block');
});
function fixture(){
 const position=V(0,0,0),forward=V(0,0,1),obstacles=[];
 const eye=()=>position.clone().add(V(0,1.55,-3)),left=()=>position.clone().add(V(-.29,1.45,.22)),right=()=>position.clone().add(V(.31,1.45,.22));
 const actor={position,forward,aimOrigin:eye,aimPoint:n=>eye().addScaledVector(forward,n),cast(){},prepareCast(){},releaseCast(){},cancelCast(){},castOrigin:out=>out?.copy(right())??right(),castSockets:()=>({left:left(),right:right()}),raycastWorld:(p,d,n)=>raycast(obstacles,p,d,n)};
 const c=createCombat(new Scene(),actor,()=>0,()=>{},()=>obstacles,V(0,0,9),false,{feel:true,sandbox:true,world:true});
 const aim=offset=>{const s=c.getSandboxState(),p=V(...s.robotPosition).add(V(offset,1.5,0));forward.copy(p).sub(eye()).normalize()};
 const step=(n,offset)=>{for(let i=0;i<n;i++){if(offset!==undefined)aim(offset);c.update(1/60)}};
 return {c,step,aim,forward,obstacles};
}
test('actual moving-hostile slot9 acquires narrow silhouette assist, spends/earns real drain and cuts on first simulation tick when aim breaks',async()=>{
 const f=fixture(),c=f.c;await c.enemyReady;assert.equal(c.toggleSandboxOpponent(),true);c.selectSandboxPower(9);
 f.step(9,.79);const before=c.getSandboxState();assert.equal(before.siphonLock.ready,true);
 assert.equal(c.beginSandboxCast(),true);f.step(43,.79);const s=c.getSandboxState();
 assert.ok(s.drained>0&&s.storedEnergy>0&&s.rivalEnergy<before.rivalEnergy,'actual opponent energy transferred to reserve');
 assert.ok(s.channel,'connected to hostile');assert.ok(Math.abs(s.drained-s.storedEnergy)<1e-4);
 f.forward.copy(V(1,0,0));f.step(1);const cut=c.getSandboxState();assert.equal(cut.channel,null);assert.equal(cut.drained,s.drained);
 f.step(20);assert.equal(c.getSandboxState().drained,s.drained);assert.equal(c.getSandboxState().active,false);c.dispose();
});
test('world blocking and dormant robots never produce energy or active lock',async()=>{
 const f=fixture(),c=f.c;await c.enemyReady;c.selectSandboxPower(9);
 assert.equal(c.getSandboxState().siphonLock.ready,false);
 c.toggleSandboxOpponent();f.obstacles.push(box(-2,0,3,2,3,3.3));f.step(10,0);
 assert.equal(c.getSandboxState().siphonLock.ready,false);assert.equal(c.beginSandboxCast(),true);f.step(32,0);
 assert.equal(c.getSandboxState().drained,0);assert.equal(c.getSandboxState().storedEnergy,0);assert.equal(c.getSandboxState().channel,null);c.dispose();
});
