import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMysticBoltVisual} from '../src/arcane-bolt.ts';
const at=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
test('tap packets follow real shot positions, leave detached wake, and distinguish release, contact and miss',()=>{
 const group=new T.Group(),cam=new T.PerspectiveCamera(66,16/9,.07,290);
 cam.position.set(1,2,5);cam.lookAt(0,1,-5);cam.updateMatrixWorld();
 const fx=createMysticBoltVisual(group);
 const shot={owner:'player',start:at(0,1,0),pos:at(0,1,0),vel:at(0,0,-30)};
 const release={kind:'release',slot:1,point:shot.pos,direction:at(0,0,-1),radius:3.4};
 assert.equal(fx.cue(release),true);assert.equal(fx.cue({...release,radius:1.65,kind:'impact'}),false);
 assert.equal(fx.cue({...release,slot:4}),false);
 assert.equal(fx.cue({...release,radius:undefined}),false,'held beam ignition has no radius and must not launch discrete particles');
 for(let i=0;i<15;i++){shot.pos.z=-i*.5;fx.update(1/60,cam,[shot]);const s=fx.stats();assert.equal(s.heads,1);assert.deepEqual(s.headPositions[0],shot.pos.toArray());}
 const flight=fx.stats();assert.ok(flight.wake>20&&flight.sparks>10&&flight.emissions>30);assert.equal(flight.contacts,0);
 const mesh=group.children[0];assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));assert.ok(mesh.material.depthTest&&!mesh.material.depthWrite);
 fx.update(1/60,cam,[shot]);assert.equal(fx.stats().emissions,flight.emissions,'stasis should not emit a new trail in place');
 fx.cue({...release,kind:'impact',point:shot.pos});
 fx.update(1/60,cam,[]);assert.equal(fx.stats().heads,0);assert.equal(fx.stats().contacts,1);assert.ok(fx.stats().sparks>30);
 for(let i=0;i<80;i++)fx.update(1/60,cam,[]);
 assert.equal(fx.stats().sprites,0);assert.equal(mesh.visible,false);assert.equal(mesh.geometry.drawRange.count,0);
 fx.reset();assert.equal(fx.stats().muzzles,0);fx.update(1/60,cam,[{...shot,owner:'enemy'},{...shot,redirect:15}]);assert.equal(fx.stats().heads,0);
 fx.dispose();assert.equal(group.children.length,0);
});
