import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as T from 'three';
import {createCombat} from '../src/combat.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const initialWall=new T.Box3(V(-1,0,-2.5),V(1,2.5,-1.5));
function fixture({wall=initialWall,feel=true,sandbox=true,field=true,emptyField=false,enemy=V(0,0,2),restorer=true,restorationCount=3,restorationStatus}={}){
 const scene=new T.Scene(),events=[],blasts=[],fields=[],restores=[],poses=[];
 const eye=V(0,1.4,5),aim=V(0,0,-1),position=V(0,0,5);
 const solids=()=>wall?[wall]:[];
 const exact=(p,dir,length)=>{if(!wall)return undefined;const hit=new T.Ray(p,dir).intersectBox(wall,V());if(!hit)return;const d=p.distanceTo(hit);return d<=length?d:undefined;};
 const actor={position,forward:aim,aimPoint:n=>eye.clone().addScaledVector(aim,exact(eye,aim,n)??n),raycastWorld:exact,cast:()=>poses.push('cast'),
  prepareCast:()=>poses.push('prepare'),releaseCast:()=>poses.push('release'),cancelCast:()=>poses.push('cancel')};
 const c=createCombat(scene,actor,(p,r,i,d)=>{blasts.push({p:p.clone(),r,i,d:d?.clone()});return 2},
  (kind,p,d)=>events.push({kind,p:p.clone(),d:d?.clone()}),solids,enemy,false,{
   feel,sandbox,
   applyField:field?(p,d,mode,r,strength,dt)=>{fields.push({p:p.clone(),d:d.clone(),mode,r,strength,dt});return emptyField?{affected:0,released:0}:{affected:2,released:fields.length===1?1:0};}:undefined,
   restoreNearby:restorer?(p,r,feet)=>{restores.push({p:p.clone(),r,feet:feet.clone()});return restorationCount;}:undefined,
   getRestoreStatus:restorationStatus?()=>restorationStatus:undefined,
  });
 const tick=n=>{for(let i=0;i<n;i++)c.update(1/60)};
 return {c,scene,actor,aim,position,events,blasts,fields,restores,poses,tick};
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
test('sandbox requires feel; default sandbox has a dormant opponent, no combat obstruction or damage',()=>{
 const off=fixture({feel:false});assert.equal(off.c.getSandboxState(),null);assert.equal(off.c.beginSandboxCast(),false);off.c.dispose();
 const f=fixture();let s=f.c.getSandboxState();assert.equal(s.selected,2);assert.equal(s.opponentEnabled,false);
 assert.equal(f.scene.getObjectByName('Sable Warden').visible,false);assert.equal(f.c.getCameraColliders().length,0);
 f.tick(1200);assert.equal(f.c.getState().health,100);assert.equal(f.c.getState().status,'active');
 assert.equal(f.c.toggleSandboxOpponent(),true);assert.ok(f.scene.getObjectByName('Sable Warden').visible);assert.equal(f.c.getCameraColliders().length,1);
 f.tick(180);assert.ok(f.c.getState().health<100);assert.equal(f.c.toggleSandboxOpponent(),false);
 assert.equal(f.c.getState().status,'active');assert.equal(f.c.getState().health,100);assert.equal(f.c.getCameraColliders().length,0);
 f.c.dispose();
});
test('selected Rupture holds aimed reticle and commits one radial physical blast on release',()=>{
 const f=fixture();assert.ok(f.c.beginSandboxCast());f.tick(60);
 assert.equal(f.blasts.length,0);assert.equal(f.c.getSandboxState().progress,1);assert.equal(f.c.getState().energy,100);
 assert.ok(f.c.releaseSandboxCast());assert.equal(f.c.releaseSandboxCast(),false);
 const s=f.c.getSandboxState(),b=f.blasts[0];assert.equal(f.blasts.length,1);assert.equal(b.d,undefined);near(b.p.z,-1.5);
 near(b.r,8.2);near(b.i,27);near(f.c.getState().energy,82);assert.equal(s.released,2);assert.equal(s.castsByPower[1],1);
 assert.equal(s.lastCast.released,2);assert.ok(s.cooldown>1);assert.equal(f.c.beginSandboxCast(),false);
 f.c.dispose();
});
test('Raze differs from radial pulse: directional strong narrow real hit, no valid surface means no cast',()=>{
 const f=fixture();assert.ok(f.c.selectSandboxPower(5));assert.ok(f.c.beginSandboxCast());f.tick(90);
 assert.equal(f.blasts.length,0);assert.ok(f.c.releaseSandboxCast());
 const s=f.c.getSandboxState(),b=f.blasts[0];assert.ok(b.d);near(b.i,52);near(b.r,5.2);assert.equal(s.castsByPower[4],1);
 assert.ok(s.lastCast.targetHit);near(f.c.getState().energy,66);f.c.dispose();
 const miss=fixture({wall:null});assert.ok(miss.c.selectSandboxPower(5));assert.ok(miss.c.beginSandboxCast());miss.tick(90);
 assert.equal(miss.c.releaseSandboxCast(),false);assert.equal(miss.blasts.length,0);assert.equal(miss.c.getState().energy,100);miss.c.dispose();
});
test('Grasp applies bounded actual callback forces to a stable elevated center; release has exactly 3 repel ticks',()=>{
 const f=fixture();assert.ok(f.c.selectSandboxPower(3));assert.ok(f.c.beginSandboxCast());
 const center=V().fromArray(f.c.getSandboxState().target);near(center.y,2.6);near(center.z,-1.5);
 f.aim.set(.23,0,-.97).normalize();f.tick(90);
 assert.ok(f.fields.length>=17&&f.fields.length<=19);assert.ok(f.fields.every(x=>x.mode==='pull'&&x.p.distanceTo(center)<1e-8&&x.strength<=26&&x.dt<=1/12+1e-6));
 assert.equal(f.blasts.length,0);assert.ok(f.c.getState().energy<82);const pre=f.c.getSandboxState();assert.ok(pre.fieldAffected>0);assert.equal(pre.fieldReleased,1);
 assert.ok(f.c.releaseSandboxCast());f.tick(24);const pushes=f.fields.filter(x=>x.mode==='repel');
 assert.equal(pushes.length,3);assert.ok(pushes.every(x=>x.p.distanceTo(center)<1e-8&&x.strength===30&&x.r===8.5));
 const s=f.c.getSandboxState();assert.equal(s.castsByPower[2],1);assert.equal(s.fieldBursts,1);assert.equal(s.released,1);
 assert.equal(s.fieldAffected,f.fields.length*2);assert.equal(s.fieldSteps,f.fields.length);
 assert.equal(f.events.filter(x=>x.kind==='gravityAcquire').length,1);
 assert.equal(f.events.filter(x=>x.kind==='gravityRelease').length,1);
 f.c.dispose();
});
test('empty Grasp force callbacks cause no fake gravity acquire/release burst; cancel never launches repel',()=>{
 const missed=fixture({emptyField:true});missed.c.selectSandboxPower(3);assert.ok(missed.c.beginSandboxCast());missed.tick(42);
 assert.ok(missed.c.releaseSandboxCast());missed.tick(24);assert.equal(missed.fields.filter(x=>x.mode==='repel').length,0);
 assert.equal(missed.c.getSandboxState().fieldAffected,0);assert.equal(missed.events.filter(x=>x.kind==='gravityAcquire'||x.kind==='gravityRelease').length,0);missed.c.dispose();
 const f=fixture();f.c.selectSandboxPower(3);assert.ok(f.c.beginSandboxCast());f.tick(42);
 f.c.cancelSandboxCast();assert.equal(f.c.releaseSandboxCast(),false);f.tick(20);
 assert.equal(f.fields.filter(x=>x.mode==='repel').length,0);assert.equal(f.c.getSandboxState().active,false);f.c.dispose();
});
test('Ward protects optional real duel while held and has no environmental damage effect',()=>{
 const f=fixture();f.c.toggleSandboxOpponent();f.c.selectSandboxPower(4);assert.ok(f.c.beginSandboxCast());
 f.tick(145);assert.equal(f.c.getState().health,100);assert.ok(f.events.filter(x=>x.kind==='shield').length>=2);
 assert.ok(f.c.releaseSandboxCast());assert.equal(f.blasts.length,0);assert.equal(f.fields.length,0);
 assert.equal(f.c.getSandboxState().castsByPower[3],1);f.c.dispose();
});
test('Bolt retains held cast and actual hit; changing selected power cancels without firing',()=>{
 const f=fixture();f.c.selectSandboxPower(1);assert.ok(f.c.beginSandboxCast());f.tick(75);
 assert.ok(f.c.releaseSandboxCast());f.tick(30);const s=f.c.getSandboxState();
 assert.equal(s.castsByPower[0],1);assert.equal(f.blasts.length,1);assert.equal(s.released,2);
 f.tick(75);assert.ok(f.c.beginSandboxCast());f.tick(10);assert.ok(f.c.selectSandboxPower(2));assert.equal(f.c.releaseSandboxCast(),false);
 f.tick(30);assert.equal(f.blasts.length,1);f.c.dispose();
});
test('local restoration calls actual scoped adapter only on confirmed ray; reset clears statistics and active input',()=>{
 const f=fixture();assert.equal(f.c.restoreSandboxNearby(),3);assert.equal(f.restores.length,1);near(f.restores[0].p.z,-1.5);near(f.restores[0].r,11);
 assert.ok(f.restores[0].feet.equals(f.position));assert.equal(f.c.getSandboxState().restored,3);assert.equal(f.c.getSandboxState().lastRestored,3);
 f.c.selectSandboxPower(3);assert.ok(f.c.beginSandboxCast());f.tick(40);f.c.reset();
 const s=f.c.getSandboxState();assert.equal(s.selected,2);assert.equal(s.restored,0);assert.equal(s.fieldAffected,0);assert.equal(s.active,false);assert.equal(s.opponentEnabled,false);assert.equal(f.c.releaseSandboxCast(),false);f.c.dispose();
 const miss=fixture({wall:null});assert.equal(miss.c.restoreSandboxNearby(),0);assert.equal(miss.restores.length,0);miss.c.dispose();
});

test('actual sandbox Grasp attracts and repels the SAME Rapier source body; scoped restore and radial strike work',async()=>{
 const hook=registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context)}catch(e){
   if(e.code==='ERR_MODULE_NOT_FOUND'&&context.parentURL?.endsWith('.ts')&&/^\.\.?\/[^.]+$/.test(specifier))return next(specifier+'.ts',context);
   throw e;
  }
 }});
 let createImportedDestruction;
 try{({createImportedDestruction}=await import('../src/imported-destruction.ts'))}finally{hook.deregister()}
 const scene=new T.Scene(),geo=new T.BoxGeometry(.6,.7,.6),material=new T.MeshStandardMaterial(),prop=new T.Mesh(geo,material);
 prop.name='Concrete source fixture';prop.position.set(0,.35,-2);scene.add(prop);scene.updateMatrixWorld(true);
 const original=prop.matrixWorld.clone(),eye=V(0,1.4,5),aim=prop.position.clone().sub(eye).normalize(),position=V(0,0,5);
 const d=await createImportedDestruction(scene,{objects:[prop],groundY:0,maxDynamic:8,feel:true,sandbox:true});
 const query=(p,dir,length)=>{
   let best=length+1;
   for(const box of d.colliders()){const hit=new T.Ray(p,dir).intersectBox(box,V());if(hit)best=Math.min(best,p.distanceTo(hit));}
   if(dir.y<-.0001){const t=-p.y/dir.y;if(t>=0&&t<=length)best=Math.min(best,t)}
   return best<=length?best:undefined;
 };
 const player={position,forward:aim,aimPoint:n=>eye.clone().addScaledVector(aim,query(eye,aim,n)??n),raycastWorld:query,cast(){}};
 const c=createCombat(scene,player,d.blast,()=>{},d.colliders,V(43,0,43),false,{feel:true,sandbox:true,applyField:d.applyField,raycastLoose:d.raycastLoose,restoreNearby:d.restoreNearby});
 const tick=n=>{for(let i=0;i<n;i++){c.update(1/60);d.update(1/60)}};
 try{
   c.selectSandboxPower(3);assert.ok(c.beginSandboxCast());
   const center=V().fromArray(c.getSandboxState().target),initial=d.getTargets()[0],initialPosition=V().fromArray(initial.position);
   tick(100);
   const held=d.getTargets()[0],heldPosition=V().fromArray(held.position);
   assert.equal(initial.id,held.id);assert.ok(held.loose);assert.ok(held.fieldHits>=3);assert.ok(held.fieldImpulse>0);
   assert.equal(held.fieldLastMode,'pull');assert.ok(heldPosition.distanceTo(initialPosition)>.1);
   assert.ok(heldPosition.distanceTo(center)<initialPosition.distanceTo(center),'same real source should move toward elevated gravity center');
   const countBefore=d.getStats().fieldAffected;
   assert.ok(c.releaseSandboxCast());tick(25);
   const pushed=d.getTargets()[0];assert.equal(initial.id,pushed.id);assert.equal(pushed.fieldLastMode,'repel');
   assert.ok(d.getStats().fieldAffected>countBefore);assert.equal(c.getSandboxState().fieldBursts,1);
   assert.ok(V().fromArray(pushed.position).distanceTo(heldPosition)>.05);
   assert.equal(d.getStats().destroyed,1);assert.equal(c.getSandboxState().fieldReleased,1);
   // Restore scoped geometry through the gameplay API, targeting the current
   // physical location instead of blindly manipulating the original scene.
   aim.fromArray(pushed.position).sub(eye).normalize();assert.equal(c.restoreSandboxNearby(),1);
   scene.updateMatrixWorld(true);assert.equal(d.getStats().destroyed,0);assert.equal(d.getStats().reconstructed,1);
   assert.ok(prop.matrixWorld.elements.every((v,i)=>Math.abs(v-original.elements[i])<1e-6));
   // Radial slot pushes the restored source through the same actual adapter.
   aim.copy(prop.position).sub(eye).normalize();assert.ok(c.selectSandboxPower(2));assert.ok(c.beginSandboxCast());tick(60);
   assert.ok(c.releaseSandboxCast());tick(30);assert.equal(d.getStats().destroyed,1);
   assert.equal(c.getSandboxState().castsByPower[1],1);
   d.reset();c.reset();scene.updateMatrixWorld(true);
   assert.equal(d.getStats().destroyed,0);assert.equal(c.getSandboxState().fieldAffected,0);assert.equal(c.getSandboxState().restored,0);
   assert.ok(prop.matrixWorld.elements.every((v,i)=>Math.abs(v-original.elements[i])<1e-6));
 }finally{c.dispose();d.dispose();geo.dispose();material.dispose();}
});



test('scope repair refusals surface unique attempts and explicit reasons; aim miss does not invoke restore',()=>{
 const f=fixture({restorationCount:0,restorationStatus:{code:'player-overlap',message:'Repair blocked: move clear of the returning structure.',restored:0,groups:0}});
 assert.equal(f.c.restoreSandboxNearby(),0);const a=f.c.getSandboxState();assert.equal(a.restoreCode,'player-overlap');assert.match(a.restoreMessage,/move clear/);assert.equal(a.restoreAttempt,1);
 assert.equal(f.c.restoreSandboxNearby(),0);assert.equal(f.c.getSandboxState().restoreAttempt,2);assert.equal(f.restores.length,2);
 f.c.reset();assert.equal(f.c.getSandboxState().restoreAttempt,0);f.c.dispose();
 const miss=fixture({wall:null});assert.equal(miss.c.restoreSandboxNearby(),0);assert.equal(miss.c.getSandboxState().restoreCode,'aim');assert.match(miss.c.getSandboxState().restoreMessage,/Aim/);assert.equal(miss.restores.length,0);miss.c.dispose();
});
