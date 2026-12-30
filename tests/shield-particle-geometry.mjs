// Isolate the real render vertex arrays to test the motion of contact sparks.
// This complements (does not replace) the normal-input browser combat route.
import assert from 'node:assert/strict';
import * as T from 'three';
import {createBarrier,guardContact,shieldRadius} from '../src/arcane-optics.ts';
const group=new T.Group(),ward=createBarrier(group),feet=new T.Vector3(4,.5,-2);
const f=new T.Vector3(.42,.08,-.91).normalize(),up=new T.Vector3(0,1,0),center=feet.clone().addScaledVector(up,1.12);
for(let i=0;i<25;i++)ward.update(1/60,feet,f,true);
const dir=f.clone().applyAxisAngle(up,.38),origin=center.clone().addScaledVector(dir,8);
const hit=guardContact(feet,f,origin,dir.clone().negate(),20);
assert(hit&&Math.abs(hit.distanceTo(center)-shieldRadius)<1e-6,'off-axis collision must be on cap');
const particles=group.children[0].children.find(x=>x.name.startsWith('Ward particles'));
group.updateMatrixWorld(true);
const distances=(start,count)=>Array.from({length:count},(_,i)=>new T.Vector3().fromBufferAttribute(particles.geometry.getAttribute('position'),(start+i)*5).applyMatrix4(particles.matrixWorld).distanceTo(hit));
const ambient=ward.stats().particles;ward.strike(hit);ward.update(0,feet,f,true);
const sparks=ward.stats().particles-ambient;assert.equal(sparks,47);
const birthError=Math.max(...distances(ambient,sparks));assert(birthError<.000004);
ward.update(.12,feet,f,true);const spread=Math.max(...distances(ward.stats().particles-sparks,sparks));
assert(spread<.55&&spread>.31);for(let i=0;i<50;i++)ward.update(1/60,feet,f,false);
assert(!ward.visible()&&ward.stats().particles===0);ward.dispose();assert.equal(group.children.length,0);
console.log(JSON.stringify({test:'isolated CPU geometry, not a browser capture',offCenterAngleRadians:.38,ambient,sparksIncludingCore:sparks,maxBirthErrorM:birthError,spreadAfter120msM:spread,releaseAndDispose:true},null,2));
