import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createPatrolEnemyArt,preparePatrolEnemyArt,patrolEnemySourceStats} from '../src/patrol-enemy-art.ts';
globalThis.ProgressEvent??=class{constructor(type,o={}){this.type=type;Object.assign(this,o)}};
function geometry(file){const b=fs.readFileSync(file),len=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+len)),bin=b.subarray(20+len),strip=x=>{if(x&&typeof x==='object')for(const k of Object.keys(x)){if(/Texture$/.test(k))delete x[k];else strip(x[k]);}};
 const materials=j.materials.map(m=>({name:m.name,map:m.pbrMetallicRoughness?.baseColorTexture?.index,rough:m.pbrMetallicRoughness?.metallicRoughnessTexture?.index,norm:m.normalTexture?.index}));
 for(const m of j.materials)strip(m);delete j.images;delete j.textures;delete j.samplers;const raw=Buffer.from(JSON.stringify(j)),js=Buffer.concat([raw,Buffer.alloc((4-raw.length%4)%4,32)]),head=Buffer.alloc(20);head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(20+js.length+bin.length,8);head.writeUInt32LE(js.length,12);head.write('JSON',16);const bytes=Buffer.concat([head,js,bin]);
 return {array:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),materials};
}
const loader=new GLTFLoader(),a=geometry('public/assets/enemy/sable-mech.glb'),b=geometry('public/assets/pedestrians/walker-male.glb'),s=await loader.parseAsync(a.array,''),m=await loader.parseAsync(b.array,'');
const scene=new T.Scene(),source=new T.Group();source.name='Sable Warden imported mech';source.animations=s.animations;source.add(s.scene);scene.add(source);source.visible=false;
const dummy=new T.Texture();for(const root of [s.scene,m.scene])root.traverse(o=>{if(!o.isSkinnedMesh)return;for(const mat of Array.isArray(o.material)?o.material:[o.material])mat.map=dummy;});
const preload=await preparePatrolEnemyArt(scene,m,{loadAsync(){throw Error('Must reuse loaded sources!');}});
const idle={health:1,charge:0,hit:0,stasis:false,thrust:0,bank:0,pitch:0,dead:false,speed:0,exposed:false};
test('Preloaded original source rigs reused with no second asset fetch; all three classes preserve skin, actual source geometry and real clip names',()=>{
 assert.equal(preload.usedExistingSable,true);assert.equal(preload.usedExistingMale,true);assert.deepEqual(preload.failures,[]);
 const arts=['soldier','robot','mech'].map((kind,i)=>createPatrolEnemyArt(scene,i,kind)),stats=[];
 for(const art of arts){assert.ok(art.source);assert.ok(art.hitVolumes?.length>=10);let skin=0,tri=0,mats=[];art.root.traverse(o=>{if(o.isSkinnedMesh){skin+=o.skeleton.bones.length;tri+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;mats.push(...(Array.isArray(o.material)?o.material:[o.material]));}});
  assert.ok(skin>=66);assert.ok(tri>=10000);assert.ok(mats.some(mm=>mm.map===dummy));assert.ok(art.source.clips.some(cl=>cl==='Walk'||cl==='walking_nogun-cycle'));assert.equal(art.source.sourceTriangles,tri);
  art.root.updateWorldMatrix(true,true);const box=new T.Box3().setFromObject(art.root,true),size=box.getSize(new T.Vector3());
  for(const h of art.hitVolumes){assert.ok(h.node.parent);assert.ok(h.box.min.toArray().every(Number.isFinite)&&h.box.max.toArray().every(Number.isFinite));}
  stats.push({kind:art.kind,...art.source,bounds:size.toArray(),minY:box.min.y,volumes:art.hitVolumes.length});
 }console.log('Actual authorized source body geometries',stats);
 const original=new Set();source.traverse(o=>{if(o.isSkinnedMesh)for(const mat of Array.isArray(o.material)?o.material:[o.material])original.add(mat);});
 let disposed=0;const count=()=>disposed++;for(const mat of original)mat.addEventListener('dispose',count);for(const art of arts)art.dispose();assert.equal(disposed,0);
});
test('Actual weighted bone-local boxes and source socket move with actual rig animation. Stasis retains pose. No NaN material state',()=>{
 for(const kind of ['soldier','robot','mech']){
  const art=createPatrolEnemyArt(scene,0,kind),v=new T.Vector3(),pose=()=>{art.root.updateWorldMatrix(true,true);return art.hitVolumes.map(h=>h.node.getWorldPosition(new T.Vector3()).toArray());},before=pose();
  let contacts=0;for(let i=0;i<120;i++){art.root.position.z=i*.045;art.update(1/60,{...idle,speed:2.6,moving:true});if(art.stepContact(v)){assert.ok(v.toArray().every(Number.isFinite));contacts++;}}
  const after=pose();assert.notDeepEqual(before,after);art.update(1/60,{...idle,stasis:true});assert.deepEqual(pose(),after);
  const m0=art.muzzle(new T.Vector3());for(let i=0;i<20;i++)art.update(1/60,{...idle,charge:1,pitch:.25});assert.ok(art.muzzle(v).distanceTo(m0)>.004);
  art.root.traverse(o=>{if(o.isMesh)for(const mat of Array.isArray(o.material)?o.material:[o.material])if(mat.isMeshStandardMaterial)assert.ok(Number.isFinite(mat.emissiveIntensity),kind);});
  console.log(kind,'actual source step ports',contacts,'bound mesh regions',art.hitVolumes.length);art.dispose();
 }
});