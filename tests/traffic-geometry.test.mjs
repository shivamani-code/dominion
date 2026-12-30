// Native source-buffer CPU verification: no browser or fabricated car geometry.
import * as T from 'three';
import {createServer} from 'vite';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
const stage=path.resolve(process.env.TRAFFIC_STAGE||'evaluation/living-city-review');
const source='public/assets/environment-town10/town10-v6.gltf',g=JSON.parse(await readFile(source,'utf8')),bin=await readFile(path.join(path.dirname(source),g.buffers[0].uri));
const types={5121:[Uint8Array,1],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]},n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function arr(i){const a=g.accessors[i],v=g.bufferViews[a.bufferView],[C,b]=types[a.componentType],size=n[a.type],offset=bin.byteOffset+(v.byteOffset??0)+(a.byteOffset??0);if(v.byteStride&&v.byteStride!==size*b)throw Error('Interleaved source accessor not covered');return new C(bin.buffer,offset,a.count*size);}
const scene=new T.Scene(),root=new T.Group(),stageRoot=new T.Group();root.name='CARLA Town10HD / original authored layout';scene.add(root);root.add(stageRoot);
const mats=new Map(),sourceCounts=[];const authoredTextureMarkers=new Map();
for(const modelName of ['SM_MiniCooperS','SM_SeatLeon']){
 const m=g.meshes.find(x=>x.name===modelName),parent=new T.Group();parent.name=modelName+'_(-2, -5)';stageRoot.add(parent);let count=0;
 for(const p of m.primitives){
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(arr(p.attributes.POSITION),3));
  if(p.attributes.NORMAL!==undefined)geometry.setAttribute('normal',new T.BufferAttribute(arr(p.attributes.NORMAL),3));
  if(p.attributes.TEXCOORD_0!==undefined)geometry.setAttribute('uv',new T.BufferAttribute(arr(p.attributes.TEXCOORD_0),2));
  geometry.setIndex(new T.BufferAttribute(arr(p.indices),1));count+=geometry.index.count/3;
  let mat=mats.get(p.material);if(!mat){mat=new T.MeshStandardMaterial();mat.name=g.materials[p.material].name;const c=g.materials[p.material].pbrMetallicRoughness?.baseColorFactor;if(c)mat.color.setRGB(...c.slice(0,3));if(/^MI_BodyWStaticMesh[47]$/.test(mat.name)){const md=g.materials[p.material],base=g.images[g.textures[md.pbrMetallicRoughness.baseColorTexture.index].extensions.EXT_texture_webp.source].uri,normal=g.images[g.textures[md.normalTexture.index].extensions.EXT_texture_webp.source].uri;mat.map=new T.Texture();mat.normalMap=new T.Texture();mat.map.name=base;mat.normalMap.name=normal;authoredTextureMarkers.set(mat.name,{mat,base,normal,map:mat.map,normalMap:mat.normalMap})}mats.set(p.material,mat)}
  parent.add(new T.Mesh(geometry,mat));
 }sourceCounts.push(count);
}
scene.updateMatrixWorld(true,true);
const vite=await createServer({root:stage,configFile:false,server:{middlewareMode:true,hmr:false,watch:null}});let report={checks:{},sourceCounts};try{
 const {createCityTraffic}=await vite.ssrLoadModule('/src/city-traffic.ts');
 const t=createCityTraffic(scene,'medium','night',()=>[],undefined);if(!t)throw Error('Actual source models not found');
 const camera=new T.PerspectiveCamera(60,16/9,.07,350);camera.position.set(0,4,8);camera.lookAt(0,0,0);const player=new T.Vector3(2.5,0,-8.5);
 t.render(camera,player);const a=t.stats();report.initial={vehicles:a.vehicles,sourceTriangleCounts:a.sourceTriangleCounts,batches:a.batches,wheels:a.rotatingWheelBatches,lamps:a.visibleHeadLamps};
 report.checks.actualSourceTriangles=sourceCounts.every((v,i)=>Math.abs(v-a.sourceTriangleCounts[i])<.001);
 report.checks.actualWheels=a.rotatingWheelBatches>=16;report.checks.twoHeadlamps=[26,35].includes(a.vehicles)&&a.visibleHeadLamps===a.vehicles*2;
 const mesh=scene.getObjectByName('Traffic SM_SeatLeon_MI_BodyWStaticMesh4');if(!mesh)throw Error('Actual Seat body batch missing');
 const paint=[...authoredTextureMarkers.values()];
 report.materials=paint.map(source=>{const replacement=scene.getObjectByName('Traffic '+(/4$/.test(source.mat.name)?'SM_SeatLeon_':'SM_MiniCooperS_')+source.mat.name)?.material;return {source:source.mat.name,base:source.base,normal:source.normal,derived:replacement?.type,roughness:replacement?.roughness,clearcoat:replacement?.clearcoat,corrected:replacement!==source.mat&&replacement?.map===null&&replacement?.normalMap===null,sourceUnchanged:source.mat.map===source.map&&source.mat.normalMap===source.normalMap}});
 report.checks.validPaintInsteadOfAsphalt=report.materials.length===2&&report.materials.every(m=>/asphalt/i.test(m.base)&&/asphalt/i.test(m.normal)&&m.derived==='MeshPhysicalMaterial'&&m.corrected&&m.sourceUnchanged&&m.roughness>.2&&m.roughness<.5);
 const modelIds=a.agents.filter(c=>c.model===1),w=new T.Matrix4(),q=new T.Vector3();let worst=0,rotErr=0;
 for(let step=0;step<120;step++){
   t.step(1/60,player);t.render(camera,player);
   const bodies=new Map(t.navigationBodies().map(x=>[x.id,x])),s=t.stats().agents;
   for(let i=0;i<modelIds.length;i++){
    mesh.getMatrixAt(i,w);q.setFromMatrixPosition(w);const cur=s.find(x=>x.id===modelIds[i].id),b=bodies.get(cur.id);worst=Math.max(worst,Math.hypot(q.x-cur.position[0],q.z-cur.position[2],q.x-b.position.x,q.z-b.position.z));const dir=new T.Vector3(1,0,0).applyQuaternion(b.rotation);rotErr=Math.max(rotErr,Math.hypot(dir.x-cur.heading[0],dir.z-cur.heading[2],dir.y));
   }
 }
 report.poseErrorM=worst;report.rotationError=rotErr;report.checks.visibleToProxy=worst<.0001&&rotErr<.0001;
 const b=t.stats();report.distance=b.totalDistance;report.checks.motion=b.totalDistance>130;
 t.setTime('day');t.render(camera,player);report.checks.dayHeadlampsOff=t.stats().visibleHeadLamps===0;
 t.setTime('night');t.render(camera,player);report.checks.nightHeadlampsRestore=t.stats().visibleHeadLamps===a.vehicles*2;
 t.reset();t.render(camera,player);report.checks.resetStable=t.stats().agents.every((c,i)=>c.id===a.agents[i].id&&Math.hypot(c.position[0]-a.agents[i].position[0],c.position[2]-a.agents[i].position[2])<.001);
}finally{await vite.close();await writeFile('docs/qa-living-city/traffic-geometry-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
if(Object.values(report.checks).some(v=>!v))process.exitCode=1;
