import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {fitContactPatch,patchStillSupported,createBoltContactState,createBoltContactVisual} from '../src/bolt-contact.ts';
import {beamContactProfile,beamSpatial,beamNoiseSamples} from '../src/beam-sound.ts';
import {createCombat} from '../src/combat.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const ray=new T.Raycaster();
const meshes=[];
function actualProbe(p,d,len){ray.set(p,d);ray.near=.001;ray.far=len;return ray.intersectObjects(meshes,false)[0]?.distance}
function planeBox(x,y,z,w,h,d){
 const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial());mesh.position.set(x,y,z);mesh.updateWorldMatrix(true,false);return mesh;
}
function clear(){for(const m of meshes){m.geometry.dispose();m.material.dispose()}meshes.length=0}
const world=(point,material,mode='beam',affected=0)=>({contact:{kind:'world',mode,material},point,direction:V(0,0,1),strength:.78,affected});
test('real mesh triangle samples fit wall and ground orientation, reject offsurface/gaps and narrow unsupported edges',()=>{
 clear();meshes.push(planeBox(0,1.5,4.1,8,5,.2),planeBox(0,-.1,0,10,.2,10));
 const wall=fitContactPatch(V(0,1.1,4),V(0,0,1),actualProbe);
 assert.ok(wall&&wall.normal.dot(V(0,0,-1))>.999&&wall.radius>.3);
 const ground=fitContactPatch(V(0,0,0),V(0,-1,0),actualProbe);
 assert.ok(ground&&ground.normal.y>.999&&ground.point.distanceTo(V())<1e-6);
 assert.equal(fitContactPatch(V(0,1,3.5),V(0,0,1),actualProbe),undefined);
 clear();meshes.push(planeBox(0,1.2,4.1,.14,2,.2));
 assert.equal(fitContactPatch(V(0,1.2,4),V(0,0,1),actualProbe),undefined);
 clear();
});
test('real world contacts alone create temporary material-specific effects; foliage never receives planar fake scorch, moving support invalidates',()=>{
 clear();meshes.push(planeBox(0,1.5,4.1,5,5,.2));const c=createBoltContactState(actualProbe);
 const p=V(0,1,4);
 assert.equal(c.cue({contact:{kind:'actor',mode:'beam'},point:p,direction:V(0,0,1)}),false);
 assert.equal(c.stats().marks,0);assert.equal(c.stats().puffs,0);
 c.cue(world(p,'foliage'));assert.equal(c.stats().marks,0);assert.ok(c.stats().puffs>0);assert.ok(c.stats().materials.includes('foliage'));
 c.cue(world(p,'concrete'));assert.equal(c.stats().marks,1);assert.ok(patchStillSupported(c.marks[0],actualProbe));
 c.update(.12);c.cue(world(p,'concrete'));assert.equal(c.stats().marks,1);assert.equal(c.stats().refreshed,1);
 clear();c.update(.12);c.update(.12);c.update(.12);assert.equal(c.stats().marks,0);assert.equal(c.stats().invalidated,1);
});
test('detached or repaired contact cannot leave a stable hot patch; bounded draw/particle and reset/expiry',()=>{
 clear();meshes.push(planeBox(0,1.5,4.1,50,5,.2));const scene=new T.Scene(),cam=new T.PerspectiveCamera(),c=createBoltContactVisual(scene,'medium',actualProbe);
 c.cue(world(V(0,1,4),'unknown'));c.update(.04,cam);assert.equal(c.stats().markInstances,1);assert.ok(c.stats().heatInstances===1&&c.stats().dustInstances>0);assert.ok(c.stats().draws<=3);
 c.cue(world(V(0,1,4),'unknown','beam',1));c.update(.04,cam);assert.equal(c.stats().markInstances,0);
 for(let i=0;i<50;i++){c.cue(world(V(-12+i*.5,1,4),'concrete','tap'));c.update(.03,cam);}
 assert.ok(c.stats().marks<=7&&c.stats().puffs<=36&&c.stats().draws<=3);
 c.setQuality('low');c.update(.03,cam);assert.ok(c.stats().marks<=4&&c.stats().puffs<=20);
 c.clearNear(V(10,1,4),25);c.update(.01,cam);assert.equal(c.stats().markInstances,0);assert.equal(c.stats().dustInstances,0);
 c.cue(world(V(0,1,4),'concrete','tap'));for(let i=0;i<26;i++)c.update(.12,cam);
 assert.equal(c.stats().draws,0);c.reset();assert.equal(c.stats().actualWorld,0);c.dispose();assert.equal(scene.children.length,0);clear();
});
test('original nonmusical contact profiles separate hard mineral, metal and porous wood/leaf, preserving stereo falloff',()=>{
 const dust=beamContactProfile(false,'concrete'),leaf=beamContactProfile(false,'foliage'),metal=beamContactProfile(true);
 assert.ok(leaf.high!==dust.high&&leaf.weight<dust.weight&&metal.high>dust.high);
 const listener={position:V(),right:V(1,0,0)};assert.ok(beamSpatial(V(4,0,10),listener,15).pan>0);assert.ok(beamSpatial(V(50,0,10),listener,15).gain<beamSpatial(V(4,0,10),listener,15).gain);
 const wave=beamNoiseSamples(16000,.4);assert.equal(wave[0],wave.at(-1));assert.ok(wave.some(x=>Math.abs(x)>.05));
});
test('actual finite tap then held ray confirm world contact metadata without actor false marks or gameplay changes',async()=>{
 clear();meshes.push(planeBox(0,2,5.1,10,5,.2));
 const events=[],impacts=[],pos=V(0,0,0),forward=V(0,0,1);
 const actor={position:pos,forward,aimOrigin:()=>V(0,1.5,-1),aimPoint:n=>V(0,1.5,-1+n),raycastWorld:actualProbe,cast(){},prepareCast(){},releaseCast(){},cancelCast(){},castOrigin:out=>out?.copy(V(0,1.5,.25))??V(0,1.5,.25),castSockets:()=>({left:V(-.3,1.5,.25),right:V(0,1.5,.25)})};
 const c=createCombat(new T.Scene(),actor,()=>0,()=>{},()=>[],V(0,0,10),false,{feel:true,sandbox:true,world:true,worldCue:e=>events.push(e),worldImpact:e=>impacts.push(e)});
 await c.enemyReady;c.selectSandboxPower(1);assert.equal(c.beginSandboxCast(),true);c.update(.08);assert.equal(c.releaseSandboxCast(),true);
 for(let i=0;i<140;i++)c.update(1/60);
 const tap=events.find(e=>e.slot===1&&e.kind==='impact'&&e.contact?.mode==='tap');assert.ok(tap&&tap.contact.kind==='world'&&Math.abs(tap.point.z-5)<.06);
 c.reset();events.length=0;assert.equal(c.beginSandboxCast(),true);for(let i=0;i<60;i++)c.update(1/60);
 const beam=events.find(e=>e.slot===1&&e.kind==='impact'&&e.contact?.mode==='beam');assert.ok(beam&&beam.contact.kind==='world'&&Math.abs(beam.point.z-5)<.06);assert.ok(impacts.length>0);
 c.releaseSandboxCast();c.dispose();clear();
});
