import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';import {createPatrolEnemyArt,PATROL_ENEMY_DIMENSIONS} from '../src/patrol-enemy-art.ts';
const v=()=>new T.Vector3(),kinds=Object.keys(PATROL_ENEMY_DIMENSIONS),idle={health:1,charge:0,hit:0,stasis:false,thrust:0,bank:0,pitch:0,dead:false,speed:0};
function census(root){let draws=0,triangles=0;const sig=[],materials=new Set();root.traverse(o=>{if(o.isMesh){draws++;const g=o.geometry,p=g.attributes.position,normal=g.attributes.normal,index=g.index,uv=g.attributes.uv;triangles+=(index?.count??p.count)/3;assert.ok(p.array.every(Number.isFinite));assert.ok(normal.array.every(Number.isFinite));if(index)assert.ok(index.array.every(i=>i>=0&&i<p.count));if(uv)assert.ok(uv.array.every(Number.isFinite));sig.push([o.name,p.count,index?.count]);materials.add(o.material);}});return {draws,triangles,sig:JSON.stringify(sig),materials:materials.size};}
function pose(root){root.updateWorldMatrix(true,true);const matrices=[];root.traverse(o=>matrices.push([...o.matrixWorld.elements]));return matrices;}
test('Seven distinct authored silhouettes, indexed UV/normal geometry, bounded draw budget and real game dimensions',()=>{
 const scene=new T.Scene(),seen=new Set(),report={};
 for(const kind of kinds){const art=createPatrolEnemyArt(scene,2,kind),d=art.dimensions,g=census(art.root),b=new T.Box3().setFromObject(art.root),s=b.getSize(v());
  assert.ok(g.triangles>1400&&g.triangles<(kind==='gunship'?13000:11000),kind);assert.ok(g.draws<=16&&g.draws>=8,kind);assert.ok(g.materials<=4);assert.ok(!seen.has(g.sig));seen.add(g.sig);
  assert.ok(s.x<d.width*1.09&&s.x>d.width*.85,kind);assert.ok(s.y<d.height*1.10&&s.y>d.height*.70,kind);assert.ok(s.z<d.length*1.12,kind);
  if(d.ground){assert.ok(b.min.y>-.04&&b.min.y<.05,kind);assert.equal(d.centerOffset[1],d.height/2);}else assert.ok(b.max.y<d.half[1]*1.10&&b.min.y>-d.half[1]*1.10,kind);
  const m=art.muzzle(v());assert.ok(m.toArray().every(Number.isFinite));assert.ok(m.distanceTo(art.root.position)<d.height+d.length);
  if(kind!=='drone'){const mat=art.root.getObjectsByProperty('isMesh',true).find(o=>o.material.isMeshStandardMaterial).material;assert.ok(mat.map&&mat.metalnessMap&&mat.roughnessMap&&mat.vertexColors);}
  report[kind]={triangles:g.triangles,draws:g.draws,materials:g.materials,bounds:s.toArray().map(x=>Number(x.toFixed(3)))};art.dispose();
 }assert.equal(seen.size,7);assert.equal(scene.children.length,0);console.log('Seven actual art builds',report);
});
test('Ground characters use articulated stance/swing and report actual planted foot contacts; stasis freezes current visual pose',()=>{
 for(const kind of ['soldier','robot','mech']){const scene=new T.Scene(),a=createPatrolEnemyArt(scene,0,kind),before=pose(a.root),speed=kind==='mech'?3:3.8,step=[];
  for(let f=0;f<180;f++){a.root.position.z=f*speed/60;a.update(1/60,{...idle,speed,thrust:.8,moving:true});const p=v();if(a.stepContact(p))step.push(p.clone());}
  assert.ok(step.length>=4,kind);assert.ok(step.every(p=>Math.abs(p.y)<.065),JSON.stringify({kind,y:step.map(x=>x.y)}));assert.notDeepEqual(pose(a.root),before);
  const now=pose(a.root);a.update(.08,{...idle,speed,stasis:true});assert.deepEqual(pose(a.root),now);assert.equal(a.stepContact(v()),false);
  a.root.position.set(0,0,0);a.update(0,idle);const reset=new T.Box3().setFromObject(a.root);assert.ok(reset.min.y>-.04&&reset.min.y<.04,kind);a.dispose();
 }
});
test('Aerial heavy/command recovery reveals original moving arcane shutters, closes on guard and defeats; no skyship-scaled clone',()=>{
 for(const kind of ['heavyDrone','gunship']){
  const a=createPatrolEnemyArt(new T.Scene(),0,kind),reserve=a.root.getObjectByName('Opened command reserve'),hinge=a.root.getObjectByName('Recovery armor hinge 1');assert.equal(reserve.visible,false);assert.equal(hinge.rotation.y,0);
  for(let i=0;i<60;i++)a.update(1/60,{...idle,exposed:true});assert.equal(reserve.visible,true);assert.ok(hinge.rotation.y>.9);const hot=reserve.material.color.r;assert.ok(hot>2.5);
  for(let i=0;i<60;i++)a.update(1/60,{...idle,guarded:true,exposed:true});assert.equal(reserve.visible,false);assert.ok(hinge.rotation.y<.05);
  for(let i=0;i<90;i++)a.update(1/60,{...idle,dead:true,health:0});assert.equal(reserve.visible,false);assert.ok(reserve.material.color.r<.01);a.update(0,idle);assert.equal(hinge.rotation.y,0);a.dispose();
 }
});
test('Fictional arcane VFX attachment transforms with visible articulated art; no stale/missing socket after yaw or pose',()=>{
 for(const kind of kinds){const scene=new T.Scene(),a=createPatrolEnemyArt(scene,0,kind);a.root.position.set(8,kind==='soldier'?0:4,12);a.root.rotation.y=Math.PI*.63;const x=a.muzzle(v());for(let i=0;i<24;i++)a.update(1/60,{...idle,charge:1,pitch:.47,bank:.11,speed:0});const y=a.muzzle(v());assert.ok(y.distanceTo(x)>.005,kind);
  assert.ok(y.toArray().every(Number.isFinite));a.dispose();
 }
});test('Premium air silhouettes have fitted regional contacts, shared textured PBR, guard animation and real recessed optics',()=>{
 const scene=new T.Scene(),a=createPatrolEnemyArt(scene,0,'heavyDrone'),b=createPatrolEnemyArt(scene,0,'gunship');
 const c=census(a.root),d=census(b.root);assert.ok(c.triangles>=9000&&d.triangles>=11000&&d.triangles<=13000);assert.ok(c.draws<=14&&d.draws<=14);
 const surface=(x)=>x.hitVolumes[0].node.material;assert.ok(surface(a).normalMap&&surface(a).roughnessMap&&surface(a).metalnessMap);
 assert.equal(surface(a).normalMap,surface(b).normalMap);assert.equal(surface(a).normalMap.image.width,512);
 const dat=surface(a).normalMap.image.data;assert.ok(new Set(dat.subarray(0,4096)).size>10);
 for(const unit of [a,b]){
   assert.equal(unit.hitVolumes.length,9);const nodes=new Set(unit.hitVolumes.map(x=>x.node));assert.equal(nodes.size,9);
   assert.ok(unit.hitVolumes.every(x=>x.node.isMesh&&x.box.equals(x.node.geometry.boundingBox)&&x.box.getSize(v()).length()>0));
   const h=unit.root.getObjectByName(unit.kind==='gunship'?'Rear ward fin 1':'Orbital ward mantle 1'),shutter=unit.root.getObjectByName('Recovery armor hinge 1');
   assert.ok(h&&shutter);
   const closed=pose(unit.root),rest=h.rotation.z,shutterMesh=shutter.children.find(x=>x.isMesh),hit=unit.hitVolumes.find(x=>x.node===shutterMesh);
   assert.ok(hit);const at=hit.box.clone().applyMatrix4(hit.node.matrixWorld).getCenter(v());
   for(let j=0;j<60;j++)unit.update(1/60,{...idle,guarded:true,thrust:.35});
   assert.ok(Math.abs(h.rotation.z-rest)>.14);
   for(let j=0;j<60;j++)unit.update(1/60,{...idle,exposed:true});
   unit.root.updateMatrixWorld(true);const opened=hit.box.clone().applyMatrix4(hit.node.matrixWorld).getCenter(v());
   assert.ok(opened.distanceTo(at)>(unit.kind==='gunship'?.12:.065));assert.notDeepEqual(pose(unit.root),closed);
   const before=pose(unit.root);unit.update(.08,{...idle,stasis:true,guarded:true});assert.deepEqual(pose(unit.root),before);
   const bounds=new T.Box3().setFromObject(unit.root).getSize(v());assert.ok(bounds.x<unit.dimensions.width*1.12&&bounds.y<unit.dimensions.height*1.12&&bounds.z<unit.dimensions.length*1.12,unit.kind);
   unit.dispose();
 }assert.equal(scene.children.length,0);
});
