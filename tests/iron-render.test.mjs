import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createCityDrawPackets} from '../src/city-draw-packets.ts';
import {createTownRenderPass,treeCover} from '../src/city-render-pass.ts';
function street(){
 const scene=new T.Scene(),root=new T.Group(),stage=new T.Group(),cam=new T.PerspectiveCamera(50,1.78,.1,110),feet=new T.Vector3(0,0,-4);
 scene.add(root);root.add(stage);const model=new T.BoxGeometry(1,2,1,6,6,6),finish=new T.MeshStandardMaterial();
 const meshes=[0,1,2,3,4,5].map((n)=>{let part=new T.Mesh(model,finish);part.position.set(n,.2,-15);stage.add(part);return part});
 const alternate=new T.Mesh(new T.BoxGeometry(.3,.7,.4),new T.MeshBasicMaterial());
 alternate.position.set(70,0,-3);stage.add(alternate);
 return {scene,root,stage,cam,feet,model,meshes,alternate};
}
test('the culling pass keeps the original meshes, IDs and exact parents, and the normal graph is restored after drawing',()=>{
 const {scene,root,stage,cam,feet,meshes,alternate}=street();
 const children=root.children,authored=stage.children.slice();
 const view=createTownRenderPass(scene,root);
 assert.ok(view.begin(cam,feet));
 try{
   assert.equal(scene.matrixWorldAutoUpdate,false);assert.equal(root.children.includes(alternate),false);
   assert.deepEqual(root.children.map(x=>x.id),meshes.map(x=>x.id));assert.ok(meshes.every(m=>m.parent===stage));
 }finally{view.end()}
 assert.equal(scene.matrixWorldAutoUpdate,true);assert.equal(root.children,children);assert.deepEqual(stage.children.map(x=>x.id),authored.map(x=>x.id));
 meshes[2].visible=false;view.begin(cam,feet);assert.ok(!root.children.includes(meshes[2]));view.end();
 meshes[2].visible=true;cam.lookAt(alternate.position);view.begin(cam,feet);assert.ok(root.children.includes(alternate));view.end();
 const loose=new T.Group();scene.add(loose);loose.attach(meshes[5]);assert.equal(view.begin(cam,feet),false);assert.equal(meshes[5].parent,loose);
});
test('an off-camera caster survives a sun pass, without changing its mesh or normal visibility',()=>{
 const {scene,root,cam,feet,alternate}=street();
 const sun=new T.DirectionalLight();sun.position.set(70,10,2);sun.target.position.set(70,0,-3);sun.castShadow=true;sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;alternate.castShadow=true;
 scene.add(sun,sun.target);
 const pass=createTownRenderPass(scene,root);assert.ok(pass.begin(cam,feet));
 assert.ok(root.children.includes(alternate));pass.end();
 sun.shadow.needsUpdate=false;
 assert.ok(pass.begin(cam,feet));assert.ok(!root.children.includes(alternate));pass.end();
 assert.equal(alternate.visible,true);assert.equal(alternate.castShadow,true);
});
test('a hidden part or replacement material retires only its own repetition without duplicating the source',()=>{
 const {scene,root,meshes,model}=street();
 const packets=createCityDrawPackets(scene,root);
 assert.equal(packets.stats().shared,1);
 const linked=scene.getObjectByName('Town10 / shared opaque detail');
 assert.equal(linked.geometry,model);assert.equal(linked.count,6);
 meshes[2].visible=false;packets.sync();
 assert.equal(linked.count,5);assert.equal(meshes[2].layers.mask,1);assert.equal(meshes[3].layers.mask,2**31);
 meshes[2].visible=true;meshes[0].material=meshes[0].material.clone();packets.sync();
 const m=new T.Matrix4(),xs=[];
 for(let i=0;i<linked.count;i++){linked.getMatrixAt(i,m);xs.push(m.elements[12])}
 assert.deepEqual(xs,[1,3,4,5]);assert.equal(packets.stats().changed,2);
 let disposals=0;model.addEventListener('dispose',()=>disposals++);packets.dispose();
 assert.ok(meshes.every(o=>o.layers.mask===1));assert.equal(disposals,0);
});
test('tree clipping uses the real camera transform, keeps preexisting material callbacks and leaves walls and all source IDs untouched',()=>{
 const {root,cam,feet,meshes,alternate}=street();
 alternate.name='SOURCE_FOLIAGE_SM_Aporosa_001';const bark=alternate.material;
 const wall=meshes[1].material,prior=wall.onBeforeCompile;let called=false;bark.onBeforeCompile=()=>{called=true};
 const feature=treeCover(root);
 assert.equal(feature.stats().materials,1);assert.equal(wall.onBeforeCompile,prior);
 const program={uniforms:{},vertexShader:'#include <project_vertex>',fragmentShader:'#include <clipping_planes_fragment>'};
 bark.onBeforeCompile(program,{});assert.equal(called,true);assert.match(program.fragmentShader,/twigDepth<heroDepth/);
 cam.position.set(2,1,1);cam.updateMatrixWorld();feature.sync(cam,feet);
 const center=program.uniforms.uPatrolCenter.value;
 assert.ok(center.distanceTo(new T.Vector3(-2,.01,-5))<1e-6);assert.equal(alternate.visible,true);
 assert.equal(feature.stats().compiled,1);assert.equal(root.getObjectById(alternate.id),alternate);
});
