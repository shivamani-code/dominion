
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Group,BoxGeometry,Mesh,MeshBasicMaterial,InstancedMesh,Matrix4,Vector3} from 'three';
import {createFlightCameraCanopies} from '../src/flight-camera-canopy.ts';
const v=(x,y,z)=>new Vector3(x,y,z);
function source(){const g=new Group();g.name='SOURCE_FOLIAGE_SM_Aporosa_(0, -1)';const m=new MeshBasicMaterial();m.name='MI_Aporosa_leaves_01';return {g,m}}
test('camera sweep retracts before visible source leaf volume; ground collision untouched',()=>{
 const {g,m}=source(),mesh=new Mesh(new BoxGeometry(4,4,4),m);
 mesh.position.y=2;g.add(mesh);const f=createFlightCameraCanopies(g);
 const eye=v(0,2,-10),target=v(0,2,10);
 assert.equal(f.count(),1);assert.equal(f.prepare(eye),1);
 const dist=f.clearance(eye,target);
 assert(dist>7.5&&dist<7.8);
 assert(!f.inside(eye.clone().lerp(target,dist/20)));
 assert.equal(mesh.visible,true);
 assert.equal(mesh.position.y,2);
});
test('original burst camera inside crown escapes outward; no hidden or transformed foliage',()=>{
 // The true source accessor/instance envelope from flight-release report:
 // source Aporosa_(0,-1) slot1, original leaf primitive.
 const {g,m}=source(),lo=v(-19.43799,4.89684,-12.64811),hi=v(-4.998929,16.933765,2.161171);
 const mesh=new Mesh(new BoxGeometry(...hi.clone().sub(lo).toArray()),m);mesh.position.copy(lo.clone().add(hi).multiplyScalar(.5));g.add(mesh);
 const f=createFlightCameraCanopies(g);
 const eye=v(-11.226668523,10.546267519,-8.499995991),old=v(-9.584385155,10.724736845,-1.362710263),target=old.clone();
 f.prepare(eye);assert(f.inside(eye)&&f.inside(old));
 assert(f.escape(eye,target,14));assert(!f.inside(target));
 assert(target.distanceTo(eye)<14&&target.distanceTo(eye)>old.distanceTo(eye));
 assert(Math.abs(f.clearance(eye,target)-target.distanceTo(eye))<1e-5);
 assert.equal(mesh.visible,true);
});
test('actual instanced scorch hiding removes only that canopy from camera query',()=>{
 const {g,m}=source(),mesh=new InstancedMesh(new BoxGeometry(4,4,4),m,2);
 mesh.setMatrixAt(0,new Matrix4().makeTranslation(0,2,0));mesh.setMatrixAt(1,new Matrix4().makeTranslation(12,2,0));g.add(mesh);
 const f=createFlightCameraCanopies(g),eye=v(0,2,-10),target=v(0,2,10);
 f.prepare(eye);assert(f.clearance(eye,target)<10);
 // Match world-state-town10 original burn behavior (tiny scale), not hidden
 // material or a gameplay teleport. Test-only mutation of fixture instance.
 mesh.setMatrixAt(0,new Matrix4().makeScale(.0001,.0001,.0001).setPosition(0,2,0));
 f.prepare(eye);assert.equal(f.clearance(eye,target),20);
 mesh.setMatrixAt(0,new Matrix4().makeTranslation(0,2,0));
 f.prepare(eye);assert(f.clearance(eye,target)<10);
});
test('outside-only check misses near crown optics; conservative source clearance recognizes lens looking through actual leaf bounds',()=>{
 const {g,m}=source(),mesh=new Mesh(new BoxGeometry(7,6,7),m);mesh.position.set(2.8,3.9,0);g.add(mesh);
 const f=createFlightCameraCanopies(g),eye=v(0,4,-1),right=v(1,0,0),forward=v(0,0,-1),rear=v(1.4,4,4.25),mirror=v(-2.5,4,3.8);
 f.prepare(eye);assert(f.inside(eye));assert(!f.inside(rear)&&!f.inside(mirror)); // both outside
 const obscured=f.opticalClutter(rear,forward,right,eye),opened=f.opticalClutter(mirror,forward,right,eye);
 assert(obscured>opened+.32,JSON.stringify({obscured,opened}));
 assert(mesh.visible&&m.opacity===1&&mesh.scale.x===1);
 mesh.visible=false;f.prepare(eye);assert.equal(f.opticalClutter(rear,forward,right,eye),0);
 console.log('canopy optical score (not pixel coverage)',{obscured,opened});
});
