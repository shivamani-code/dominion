// Exercise the real tier, fracture and shadow callbacks with asymmetric
// frusta. The reference submits whole detail bands (no strip rejection).
import * as T from 'three'
import assert from 'node:assert/strict'
import {DetailBands} from '../../src/harbour/distance.ts'
const v=[],boxes=[],n=5309
const bands=new DetailBands()
for(let i=0;i<n;i++){
 const x=(i%1062)*.18-92,y=i%21,z=(i*7)%13-6
 v.push(x,y,z,x+.5,y,z,x+.5,y+1,z,x,y+1,z)
 boxes.push(new T.Box3(new T.Vector3(x,y,z),new T.Vector3(x+.5,y+1,z)))
 const tier=Math.floor(i/1062)
 bands.add(tier)
}
const g=new T.BufferGeometry(),index=new T.BufferAttribute(new Uint16Array(n*6),1)
g.setAttribute('position',new T.Float32BufferAttribute(v,3))
bands.pack(g,index);g.setIndex(index);g.computeBoundingBox()
const mesh=new T.Mesh(g)
bands.shadows(mesh)
const pristine=index.array.slice()
const camera=new T.PerspectiveCamera(58,1.5,.1,107)
const light=new T.OrthographicCamera(-13,13,17,-17,.1,140)
function planes(c,x){
 c.position.set(x,8,c===camera?21:59);c.lookAt(x-2,6,0);c.updateMatrixWorld()
 return new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
}
let checks=0,kept=0,saved=0
function confirm(f,end){
 const {start,count}=g.drawRange
 assert.equal(start%6+count%6,0)
 assert(start+count<=end)
 for(let j=0;j<end;j+=6){
  if(j>=start&&j<start+count)continue
  assert(!f.intersectsBox(boxes[pristine[j]/4]),'potentially visible quad omitted')
 }
 checks++;kept+=count/6;saved+=(end-count)/6
}
for(const broken of [false,true,false]){
 bands.hide(index,300,3903,broken)
 if(!broken)assert.deepEqual(index.array,pristine)
 else for(let i=0;i<n*6;i+=6){
   const q=pristine[i]/4
   if(q>=300&&q<3903)for(let j=0;j<6;j++)assert.equal(index.array[i+j],q*4)
 }
 for(const x of [-140,-85,-9,42,84,160]){
  const eye=new T.Vector3(x,8,21)
  for(const high of [true,false]){
   const f=planes(camera,x),s=planes(light,-x*.6)
   const visible=f.intersectsBox(g.boundingBox)
   bands.select(g,eye,1,high,visible)
   const whole=g.drawRange.count
   // No light frustum uses the untrimmed prefix, including hysteresis.
   mesh.onBeforeShadow(null,null,camera,null)
   const shadowEnd=g.drawRange.count
   mesh.onAfterShadow()
   bands.select(g,eye,1,high,visible,f)
   confirm(f,whole)
   const original={...g.drawRange}
   mesh.onBeforeShadow(null,null,camera,light)
   confirm(s,shadowEnd)
   mesh.onAfterShadow()
   assert.deepEqual(g.drawRange,original)
  }
 }
}
assert(saved>0&&kept>0)
console.log({checks,kept,saved,damageAndRestore:true})
