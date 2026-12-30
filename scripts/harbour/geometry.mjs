// Read the exact V6 stage from disk, with no texture decoding or network access.
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {readFileSync,writeFileSync} from 'node:fs';
import {repairTown10BuildingGeometry} from '../../src/town10-building-repair.ts';
import {CITY_ACTORS} from '../../src/town10-city-actors.ts';
import {pathToFileURL} from 'node:url';
export async function stageLoader(){
 globalThis.ProgressEvent??=class{constructor(type,attrs){Object.assign(this,{type},attrs)}};
 const loader=new GLTFLoader(),dir='public/assets/environment-town10/';
 loader.loadAsync=async path=>{
  const source=JSON.parse(readFileSync(dir+path.split('/').pop(),'utf8'));
  const strip=o=>{if(!o||typeof o!=='object')return;for(const k in o){if(/Texture$/.test(k))delete o[k];else strip(o[k])}};
  for(const m of source.materials)strip(m);
  const buffer=readFileSync(dir+source.buffers[0].uri);
  // Supply a binary GLB chunk without base64 expansion.
  delete source.buffers[0].uri;
  const json=Buffer.from(JSON.stringify(source)),pad=(4-json.length%4)%4;
  const glb=Buffer.alloc(28+json.length+pad+buffer.length,32);
  glb.write('glTF');glb.writeUInt32LE(2,4);glb.writeUInt32LE(glb.length,8);
  glb.writeUInt32LE(json.length+pad,12);glb.write('JSON',16);json.copy(glb,20);
  glb.writeUInt32LE(buffer.length,20+json.length+pad);glb.write('BIN\0',24+json.length+pad);buffer.copy(glb,28+json.length+pad);
  return loader.parseAsync(glb.buffer,'');
 };
 return loader;
}
export async function audit(){
 const loader=await stageLoader(),gltf=await loader.loadAsync('town10-v6.gltf');
 const root=gltf.scene;root.position.sub(new T.Vector3(22.5,0,26.967));root.updateWorldMatrix(true,true);
 const stage=root.children[0],result=await repairTown10BuildingGeometry(stage,gltf,true);
 const rows=[],m4=new T.Matrix4(),b=new T.Box3(),bbox=box=>[...box.min.toArray(),...box.max.toArray()].map(v=>+v.toFixed(3));
 for(const n of stage.children){
  const id=gltf.parser.associations.get(n)?.nodes??-1;
  const actors=new Map(CITY_ACTORS[id]??[]),ms=[];
  n.traverse(m=>{if(m.isMesh){if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();ms.push(m)}});
  if(!ms.length)continue;
  const count=ms.find(m=>m.isInstancedMesh)?.count;
  const group=/foliage|grass|fern|bush|shrub|flower|tree|palm/i.test(n.name)&&!actors.size;
  const name=n.name.split('_(')[0],a=n.userData.sourcePath?.match(/ProceduralBuilding_(\d+)/)?.[1];
  const materials=[...new Set(ms.map(m=>m.material.name))];
  for(let j=0;j<(group?1:count??1);j++){
   const slot=count?j:-1,box=new T.Box3();
   if(group)box.setFromObject(n);else for(const m of ms){
    if(m.isInstancedMesh)m.getMatrixAt(j,m4);else m4.identity();
    m4.premultiply(m.matrixWorld);box.union(b.copy(m.geometry.boundingBox).applyMatrix4(m4));
   }
   const actor=actors.get(slot)??(a?Number(a):null);
   rows.push({id,slot,actor,name,b:bbox(box),mat:materials,tri:ms.reduce((v,m)=>v+(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0)});
  }
 }
 writeFileSync('docs/harbour/stage.json',JSON.stringify({result,rows}));
 console.log({result,rows:rows.length});
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)await audit();
