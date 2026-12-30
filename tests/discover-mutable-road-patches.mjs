import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {createMutableSurface} from '../src/mutable-surface.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';

const root='public/assets/environment-town10',doc=JSON.parse(fs.readFileSync(path.join(root,'town10-v6.gltf'),'utf8'));
const fd=fs.openSync(path.join(root,doc.buffers[0].uri),'r'),v=(...x)=>new T.Vector3(...x);
const types={5121:[Uint8Array,1],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]},sizes={SCALAR:1,VEC2:2,VEC3:3};
function attr(id){const a=doc.accessors[id],b=doc.bufferViews[a.bufferView],[C,w]=types[a.componentType],n=sizes[a.type],stride=b.byteStride??w*n;
 const data=Buffer.alloc((a.count-1)*stride+w*n);fs.readSync(fd,data,0,data.length,(a.byteOffset??0)+(b.byteOffset??0));const out=new C(a.count*n);
 for(let i=0;i<a.count;i++)for(let j=0;j<n;j++){const k=i*stride+j*w;out[i*n+j]=a.componentType===5126?data.readFloatLE(k):a.componentType===5125?data.readUInt32LE(k):a.componentType===5123?data.readUInt16LE(k):data.readUInt8(k)}
 return new T.BufferAttribute(out,n);
}
const scene=new T.Scene(),stage=new T.Group();scene.add(stage);stage.quaternion.fromArray(doc.nodes[0].rotation);stage.position.set(-22.5,0,-26.967);
const roads=[],marks=[];
for(const n of doc.nodes.filter(({name=''})=>/^Town10HD_Road_(?:Road_|Marking_)/.test(name))){
 if(n.mesh==null||n.extensions?.EXT_mesh_gpu_instancing)continue;
 const part=new T.Group();part.position.fromArray(n.translation);part.quaternion.fromArray(n.rotation);part.scale.fromArray(n.scale);stage.add(part);
 for(const p of doc.meshes[n.mesh].primitives){const g=new T.BufferGeometry();g.setAttribute('position',attr(p.attributes.POSITION));g.setAttribute('normal',attr(p.attributes.NORMAL));g.setAttribute('uv',attr(p.attributes.TEXCOORD_0));g.setIndex(attr(p.indices));const mesh=new T.Mesh(g,new T.MeshStandardMaterial({name:doc.materials[p.material].name}));mesh.name=n.name;part.add(mesh);part.updateWorldMatrix(true,true);const b=new T.Box3().setFromObject(mesh);(n.name.includes('Road_Road_')?roads:marks).push({m:mesh,b})}
}
fs.closeSync(fd);
const desired=[
 ['Road_21Node',(3),-12.6],['Road_15Node',3,30],['Road_22Node',44,-12.6],['Road_20Node',-44,-12.6],
 ['Road_14Node',-44,40],['Road_16Node',44,35],['Road_23Node',79,0],['Road_19Node',-90,0],
 ['Road_32Node',0,-89],['Road_28Node',78,-48],['Road_8Node',-44,86],['Road_33Node',44,-85]
];
const picked=[],used=new Set();const ray=new T.Raycaster(),down=v(0,-1,0);
for(const [key,cx,cz] of desired){
 const road=roads.find(q=>q.m.name.includes('_'+key+'_'));if(!road)continue;
 const relevant=marks.filter(q=>q.b.intersectsBox(road.b));
 const possible=[];
 for(const [w,h] of [[12,9],[9,12],[12,8],[8,12],[9,9],[8,8],[10,6],[6,10]]){
  const test=[];
  for(let x=Math.ceil(road.b.min.x+w/2);x<=road.b.max.x-w/2;x++)for(let z=Math.ceil(road.b.min.z+h/2);z<=road.b.max.z-h/2;z++){
   const bound=new T.Box3(v(x-w*.5,-.01,z-h*.5),v(x+w*.5,.01,z+h*.5));
   const score=Math.hypot(x-cx,z-cz);test.push({x,z,w,h,bound,score});
  }
  test.sort((a,b)=>a.score-b.score);
  tryEach:for(const r of test){
   const ms=relevant.filter(q=>q.b.intersectsBox(r.bound));if(ms.some(q=>used.has(q.m)))continue;
   const meshes=[road.m,...ms.map(q=>q.m)];
   // reject cheaply with nine broad exact ray probes; full triangle area
   // check through real split function is stricter.
   for(const u of [-.44,0,.44])for(const t of [-.44,0,.44]){ray.set(v(r.x+u*w,5,r.z+t*h),down);if(ray.intersectObjects(meshes,false).length===0)continue tryEach;}
   const fake=new T.Group();scene.add(fake);try{
    const s=createMutableSurface(road.m,ms.map(q=>q.m),r.bound,fake);const st=s.stats();for(const m of fake.children)m.geometry?.dispose();fake.removeFromParent();road.m.visible=true;ms.forEach(q=>q.m.visible=true);
    possible.push({road:road.m.name,bounds:st.bounds,center:st.center,triangles:st.triangles,markings:ms.map(q=>q.m.name),area:w*h,score:r.score,sourceId:road.m.uuid});break tryEach;
   }catch(e){fake.removeFromParent();road.m.visible=true;ms.forEach(q=>q.m.visible=true);}
  }
  if(possible.length)break;
 }
 if(possible.length){const best=possible[0];picked.push(best);marks.filter(q=>best.markings.includes(q.m.name)).forEach(q=>used.add(q.m));console.log(JSON.stringify(best));}
 else console.log('no full authored candidate',key);
}
console.log('PICKED',picked.length,picked.reduce((s,p)=>s+p.area,0),picked.reduce((s,p)=>s+p.triangles,0));