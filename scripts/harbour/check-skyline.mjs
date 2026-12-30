// Deterministic spot checks. No browser, game state or app assets.
import assert from 'node:assert/strict'
import * as T from 'three'
import {followArm,opticalDamper} from '../../src/harbour/follow.ts'
import {horizonView} from '../../src/harbour/horizon-view.ts'
import {registerWalls,wallTest} from '../../src/harbour/occlusion.ts'
import {DetailBands} from '../../src/harbour/distance.ts'
const V=T.Vector3
const recovery=[]
for(const hz of [30,60,120,144]){
 const arm=followArm(),lens=new V(0,0,2),goal=new V(0,0,2.4),optics=opticalDamper()
 arm.clipped()
 let last=0
 for(let i=0;i<hz;i++){
  const z=lens.z
  arm.step(lens,goal,1/hz,false,false)
  assert(lens.z>=z-1e-6&&lens.z<=2.40001)
  assert(lens.z-z<=8/hz+1e-6)
  optics.step(i<hz/2?13:0,2,1/hz)
  assert(Math.abs(optics.fov-last)<24/hz+.00001)
  last=optics.fov
  if(i+1===hz/6)recovery.push(lens.z)
 }
 assert(Math.abs(lens.z-goal.z)<.0001)
}
assert(Math.max(...recovery)-Math.min(...recovery)<.00001)
const p=[-4,0,0,4,0,0,4,5,0,-4,5,0]
const g=new T.BufferGeometry()
g.setAttribute('position',new T.Float32BufferAttribute([...p,...p.slice(9),...p.slice(6,9),...p.slice(3,6),...p.slice(0,3)],3))
g.setIndex([0,1,2,0,2,3,4,5,6,4,6,7])
const horizon=horizonView(g,[0])
const camera=new T.PerspectiveCamera(65,1.6,.1,200)
function view(z){
 camera.position.set(0,2,z);camera.lookAt(0,2,0);camera.updateMatrixWorld()
 return new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
}
for(const z of [6,-6,9,-15,22]){
 const f=view(z)
 horizon.select(camera.position,f,true)
 assert.equal(g.drawRange.count,6);assert.equal(g.index.array[0],z>0?0:4)
 horizon.select(camera.position,f,false);assert.equal(g.drawRange.count,0)
 horizon.select(camera.position,f,true,false);assert.equal(g.drawRange.count,12)
}
const scene=new T.Scene(),walls=wallTest(scene),bounds=new T.Box3(new V(-1,1,-12),new V(1,3,-10))
registerWalls(scene,g)
const frustum=view(7)
walls.prepare(camera,frustum)
assert(walls.hidden(bounds))
assert(!walls.hidden(new T.Box3(new V(-12,1,-10),new V(2,6,-1))))
g.index.array.fill(0,0,6);walls.prepare(camera,frustum);assert(!walls.hidden(bounds))
g.index.array.set([0,1,2,0,2,3]);walls.prepare(camera,frustum);assert(walls.hidden(bounds))
g.setDrawRange(6,6);walls.prepare(camera,frustum);assert(!walls.hidden(bounds))
const mesh=new T.Mesh(new T.BufferGeometry()),b=new DetailBands(),j=new T.BufferAttribute(new Uint16Array(768*6),1)
const data=[]
for(let i=0;i<768;i++){b.add(0);data.push(...p.map((x,k)=>k%3===2&&i<256?-12:x))}
mesh.geometry.setAttribute('position',new T.Float32BufferAttribute(data,3));mesh.geometry.setIndex(j)
b.pack(mesh.geometry,j);b.shadows(mesh)
b.select(mesh.geometry,camera.position,1,false,true,frustum)
assert.equal(b.trim(mesh.geometry,box=>box.max.z< -1),512)
mesh.onBeforeShadow(null,null,null,null);assert.equal(mesh.geometry.drawRange.count,768*6)
mesh.onAfterShadow();assert.equal(mesh.geometry.drawRange.start,256*6)
console.log('Arm, lens, direction selection, live wall removal and shadow restoration passed.', recovery)
