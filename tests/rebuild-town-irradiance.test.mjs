import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {createTownIrradiance,fitTownIrradiance} from '../src/town10-irradiance.ts';
const lamp=(x,z,height=4.2,size=7,tint=0xffbf73)=>({head:new T.Vector3(x,height,z),ground:new T.Vector3(x,0,z),yaw:0,radius:size,color:new T.Color(tint)});
test('All sockets, not three closest, have independent material irradiance and bounded physical decay',()=>{
 const atlas=createTownIrradiance([lamp(-18,0),lamp(0,0),lamp(18,0),lamp(0,18)],undefined,{extent:32,resolution:128});
 const centers=[[-18,0],[0,0],[18,0],[0,18]].map(([x,z])=>atlas.sample(x,z));assert.ok(centers.every(c=>c[0]>7&&c[0]<10&&c[0]>c[1]&&c[1]>c[2]));
 assert.ok(atlas.sample(4,0)[0]<atlas.sample(0,0)[0]*.52);assert.equal(atlas.sample(-30,0)[0],0);
 assert.equal(atlas.stats().sources,4);assert.equal(atlas.texture.channel,3);assert.equal(atlas.texture.colorSpace,T.LinearSRGBColorSpace);
 assert.equal(atlas.texture.image.data.byteLength,65536);
});
test('Actual source wall triangles attenuate artificial irradiance, real part release restores through-light, repair returns exact colors',()=>{
 const w=new T.Mesh(new T.BoxGeometry(.24,3.8,8).translate(2.5,1.9,0),new T.MeshBasicMaterial()),matrix=new T.Matrix4();w.geometry.computeBoundingBox();
 const box=w.geometry.boundingBox,part={kind:'architecture',box,source:{pieces:[{mesh:w,matrix,bounds:box}]},loose:false};
 const atlas=createTownIrradiance([lamp(0,0)],{parts:[part]},{extent:16,resolution:64});
 const before=atlas.sample(3.8,0),other=atlas.sample(1,0);assert.ok(atlas.stats().occluderCells>0);assert.equal(atlas.stats().occluderParts,1);
 part.loose=true;atlas.update(1,true);const after=atlas.sample(3.8,0);assert.ok(after[0]>before[0]*2,JSON.stringify({before,after}));assert.deepEqual(atlas.sample(1,0),other);
 part.loose=false;atlas.update(2,true);assert.deepEqual(atlas.sample(3.8,0),before);assert.equal(atlas.stats().revisions,2);assert.equal(atlas.stats().occluderChanges,2);
});
test('Real UV3 receiver binding preserves actual geometry, index, base maps, packed AO, normal, vertex colors and damage deformation',()=>{
 const atlas=createTownIrradiance([lamp(0,0)],undefined,{extent:16,resolution:64}),scene=new T.Scene(),g=new T.PlaneGeometry(4,4);g.rotateX(-Math.PI/2);
 const v=g.attributes.position,uv=g.attributes.uv,index=g.index,normal=g.attributes.normal;g.setAttribute('color',new T.BufferAttribute(new Float32Array(v.count*3).fill(1),3));const tex=new T.Texture();
 const m=new T.MeshStandardMaterial({name:'MI_Road_01',map:tex,normalMap:tex,aoMap:tex,roughnessMap:tex,vertexColors:true}),a=new T.Mesh(g,m),b=new T.Mesh(g,m);b.position.x=6;
 const roof=new T.Mesh(g,m);roof.position.y=14;scene.add(a,b,roof);
 const roofM=new T.MeshStandardMaterial({name:'MI_Concrete_01'});const wall=new T.Mesh(new T.PlaneGeometry(4,4),roofM);scene.add(wall);
 const bind=fitTownIrradiance(scene,atlas);assert.equal(bind.stats().receivers,2);assert.equal(bind.stats().mappedVertices,8);assert.equal(bind.stats().litMaterials,1);
 assert.equal(a.geometry,g);assert.equal(a.geometry.attributes.position,v);assert.equal(a.geometry.attributes.uv,uv);assert.equal(a.geometry.index,index);assert.equal(a.geometry.attributes.normal,normal);assert.equal(b.geometry.attributes.position,v);assert.equal(b.geometry.attributes.color,a.geometry.attributes.color);assert.equal(roof.material,m);assert.equal(wall.material,roofM);
 assert.ok(a.material!==m&&a.material===b.material);assert.equal(a.material.map,tex);assert.equal(a.material.aoMap,tex);assert.equal(a.material.normalMap,tex);assert.equal(a.material.roughnessMap,tex);assert.ok(a.material.vertexColors);assert.equal(bind.stats().reflectiveRoadMats,1);
 const originalUV=a.geometry.attributes.uv3.array.slice();assert.notDeepEqual(originalUV,b.geometry.attributes.uv3.array);
 const counts=scene.children.length,day=a.material.lightMapIntensity;assert.equal(day,0);
 bind.setTime('evening');assert.ok(a.material.lightMapIntensity>8);bind.setTime('night');assert.ok(a.material.lightMapIntensity>11);assert.equal(a.material.lightMap,atlas.texture);
 const shader={uniforms:{},vertexShader:'#include <common>\n#include <project_vertex>',fragmentShader:'#include <common>\n#include <lights_fragment_end>'};
 a.material.onBeforeCompile(shader,{});assert.equal(shader.uniforms.townRoadSocket.value,atlas.detailTexture);
 assert.match(shader.fragmentShader,/BRDF_GGX\(townDirection,geometryViewDir,geometryNormal,material\)/);
 assert.match(shader.vertexShader,/modelMatrix\*vec4\(transformed,1.0\)/);assert.match(shader.fragmentShader,/lightMapIntensity > 0.001/);
 v.setY(0,-.14);a.geometry.attributes.color.setXYZ(0,.2,.18,.2);assert.deepEqual(a.geometry.attributes.uv3.array,originalUV);
 bind.setTime('day');assert.equal(a.material.lightMapIntensity,day);assert.equal(scene.children.length,counts);assert.equal(a.geometry.attributes.position.getY(0),v.getY(0));
});
test('A representative full-size atlas has no per-lamp draws and predictable storage',()=>{
 const lamps=Array.from({length:283},(_,i)=>lamp(-155+(i%19)*17,-128+Math.floor(i/19)*18,4+(i%3)*3,7));
 const now=performance.now(),atlas=createTownIrradiance(lamps);const elapsed=performance.now()-now;const s=atlas.stats();
 assert.equal(s.sources,283);assert.equal(s.atlasResolution,768);assert.equal(s.atlasBytes,2_359_296);assert.equal(s.reflectionDetailBytes,s.atlasBytes);assert.equal(s.noExtraDrawCalls,true);assert.ok(s.sampleBudget<1_200_000,s.sampleBudget);console.log('Bounded full-size atlas CPU fixture',s,'milliseconds',Math.round(elapsed));
});
