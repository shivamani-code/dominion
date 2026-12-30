import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createBeamLumen} from '../src/arcane-beam.ts';
const at=(x,y,z)=>new T.Vector3(x,y,z);
test('continuous core and independent 3D plasma + sparks, locked to the finite ray in vertical, axial, and moving views',()=>{
 const group=new T.Group(),camera=new T.PerspectiveCamera(66,16/9,.07,320);camera.position.set(2,3,8);camera.lookAt(0,1,0);camera.updateMatrixWorld();
 const fx=createBeamLumen(group),b={start:at(.8,1.43,.09),point:at(2.2,1.1,-19),dir:at(0,0,-1),age:.5,hit:true};
 for(const p of [at(2.2,1.1,-19),at(.8,32,.09),at(-20,5,4),at(.8,1.43,-54)]){
   b.point.copy(p);b.dir.subVectors(b.point,b.start).normalize();
   fx.update(b,camera,3.8);
   const st=fx.stats();assert.equal(st.beamDraws,3);assert.ok(st.beamPlasmaParticles>100&&st.beamSparkParticles>60);
   const [core,cloud,sparks]=group.children;
   assert.equal(st.beamFilaments,5); const n=st.beamSections,stride=st.beamRadialSides+1,pos=core.geometry.getAttribute('position');
   assert.ok(at(pos.getX(0),pos.getY(0),pos.getZ(0)).distanceTo(b.start)<1e-5);
   assert.ok(at(pos.getX(stride*n),pos.getY(stride*n),pos.getZ(stride*n)).distanceTo(b.point)<1e-5);
   assert.equal(core.geometry.drawRange.count,6*n*(stride-1)*st.beamFilaments);assert.equal(cloud.geometry.drawRange.count,6*st.beamPlasmaParticles);assert.equal(sparks.geometry.drawRange.count,6*st.beamSparkParticles);
   for(const mesh of group.children){
     const p=mesh.geometry.getAttribute('position'),uv=mesh.geometry.getAttribute('uv'),col=mesh.geometry.getAttribute('color');
     const v=mesh===core?(n+1)*stride*st.beamFilaments:mesh.geometry.drawRange.count*2/3;
     assert.ok(p.array.slice(0,v*3).every(Number.isFinite));assert.ok(uv.array.slice(0,v*2).every(Number.isFinite));assert.ok(col.array.slice(0,v*4).every(Number.isFinite));
     assert.ok(mesh.material.depthTest&&!mesh.material.depthWrite);
   }
   // Reproject with a true axial camera; no explosion of lengths or NaNs.
   camera.position.copy(b.start).addScaledVector(b.dir,-3);camera.lookAt(b.point);camera.updateMatrixWorld();
   fx.update(b,camera,3.81);assert.ok(cloud.geometry.attributes.position.array.every(Number.isFinite));
   for(let i=0;i<fx.stats().beamPlasmaParticles*4;i++){const a=cloud.geometry.attributes.position;assert.ok(at(a.getX(i),a.getY(i),a.getZ(i)).distanceTo(b.start)<b.start.distanceTo(b.point)+3)}
 }
 fx.update(b,camera,6);const [_,cloud]=group.children,prev=cloud.geometry.attributes.position.array.slice(0,200),hit=fx.stats();
 fx.update({...b,hit:false},camera,6);assert.equal(fx.stats().beamImpactEmitted,hit.beamImpactEmitted);assert.ok(fx.stats().beamPlasmaParticles<hit.beamPlasmaParticles);
 fx.update(b,camera,6.3);assert.ok(prev.some((x,i)=>Math.abs(x-cloud.geometry.attributes.position.array[i])>.02));
 fx.update({...b,point:b.start.clone()},camera,4);assert.equal(fx.stats().beamDraws,0);assert.ok(group.children.every(x=>!x.visible));
 fx.update(b,camera,4);assert.equal(fx.stats().beamDraws,3);
 fx.update(undefined,camera,5);assert.equal(fx.stats().beamSections,0);assert.ok(group.children.every(x=>!x.visible));
 fx.dispose();assert.equal(group.children.length,0);
});
