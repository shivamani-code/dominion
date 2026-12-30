import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createServer} from 'vite';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
const stage=path.resolve('.'),assets=path.join(stage,'public/assets/pedestrians');
globalThis.ProgressEvent??=class ProgressEvent{constructor(type,o={}){this.type=type;Object.assign(this,o)}};
const loader=new GLTFLoader(),report={checks:{},source:[]};
function geometryOnlyGLB(bytes){
 const len=bytes.readUInt32LE(12),j=JSON.parse(bytes.subarray(20,20+len).toString()),bin=bytes.subarray(20+len);
 // Keep actual embedded geometry, bones, inverse binds, weight and animation
 // bytes. Node has no image decoder; validate original texture metadata
 // separately and remove only texture references in this CPU load.
 const tex={images:j.images?.length||0,maps:j.materials.filter(m=>m.pbrMetallicRoughness?.baseColorTexture!==undefined).length,primitives:j.meshes.reduce((n,m)=>n+m.primitives.length,0),clips:j.animations.map(a=>a.name),skin:j.skins[0].joints.length};
 const strip=x=>{if(x&&typeof x==='object')for(const k of Object.keys(x)){if(/Texture$/.test(k))delete x[k];else strip(x[k])}};
 for(const m of j.materials)strip(m);delete j.images;delete j.textures;delete j.samplers;
 const raw=Buffer.from(JSON.stringify(j)),padding=(4-raw.length%4)%4,js=Buffer.concat([raw,Buffer.alloc(padding,32)]);
 const head=Buffer.alloc(20);head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(20+js.length+bin.length,8);head.writeUInt32LE(js.length,12);head.write('JSON',16);
 const out=Buffer.concat([head,js,bin]);return{buffer:out.buffer.slice(out.byteOffset,out.byteOffset+out.byteLength),tex};
}
const cache=new Map();
loader.loadAsync=async url=>{const f=path.basename(url);if(cache.has(f))return cache.get(f);const raw=await readFile(path.join(assets,f)),geo=geometryOnlyGLB(raw),g=await loader.parseAsync(geo.buffer,'');cache.set(f,g);report.source.push({file:f,...geo.tex});return g;};
const server=await createServer({root:stage,configFile:false,cacheDir:path.join(stage,'evaluation/living-pedestrians-review/.vite-ped-live-geometry-cache'),server:{middlewareMode:true,hmr:false,watch:null}});
try{
 const {createCityPedestrians}=await server.ssrLoadModule('/src/city-pedestrians.ts'),scene=new T.Scene(),actor=await createCityPedestrians(scene,'medium',()=>[],()=>[],loader);
 const camera=new T.PerspectiveCamera(60,16/9,.07,350);camera.position.set(2.5,1.8,-8.5);
 camera.lookAt(2.5,1.5,-22);
 const player=new T.Vector3(2.5,0,-8.5),g=scene.getObjectByName('Real imported CARLA ambient pedestrians');
 actor.render(camera,player,1/60);scene.updateMatrixWorld(true);
 const start=actor.stats();report.start={people:start.people,sourceTriangles:start.sourceTriangles,sourceJoints:start.sourceJoints,sourceDraws:start.sourceDraws,visible:start.renderedPeople,draws:start.draws};
 const first=g.getObjectByName(start.agents[0].id),other=g.getObjectByName(start.agents[1].id);
 const findMesh=obj=>{let mesh;obj.traverse(o=>{if(o.isSkinnedMesh&&!mesh)mesh=o});return mesh};
 const mesh=findMesh(first),otherMesh=findMesh(other);
 const joint=mesh.skeleton.bones.find(b=>/foreArm__L$/.test(b.name))??mesh.skeleton.bones[6],q0=joint.quaternion.clone();
 report.checks.realSourceGLB=start.sourceJoints===66&&start.sourceTriangles[0]===15917&&start.sourceTriangles[1]===23500&&report.source.every(x=>x.images>=10&&x.maps>=4&&x.skin===66&&x.clips.includes('Walk')&&x.clips.includes('Idle'));
 report.checks.uniqueRigInstances=mesh.skeleton!==otherMesh.skeleton&&mesh.skeleton.bones[0]!==otherMesh.skeleton.bones[0];
 let poseDelta=0,shapeHeight=[],soleDistance=[],maxColliderError=0;
 for(let i=0;i<150;i++){
  actor.step(1/60,player);actor.render(camera,player,1/60);scene.updateMatrixWorld(true);
  for(const m of [mesh,otherMesh])m.skeleton.update();
  poseDelta=Math.max(poseDelta,2*Math.acos(Math.min(1,Math.abs(q0.dot(joint.quaternion)))));
  if(i%15===0){
   const agents=actor.stats().agents;const bodies=actor.navigationBodies();for(const b of bodies){const a=agents.find(x=>x.id===b.id),obj=g.getObjectByName(a.id);maxColliderError=Math.max(maxColliderError,Math.hypot(b.position.x-obj.position.x,b.position.z-obj.position.z,b.position.y-(a.position[1]+.9)));}
   let low=Infinity,high=-Infinity,q=new T.Vector3();
   first.traverse(m=>{if(!m.isSkinnedMesh)return;m.skeleton.update();const pos=m.geometry.attributes.position;for(let j=0;j<pos.count;j+=4){m.getVertexPosition(j,q).applyMatrix4(m.matrixWorld);low=Math.min(low,q.y-first.position.y);high=Math.max(high,q.y-first.position.y);}});
   shapeHeight.push(high-low);soleDistance.push(low+.024);
  }
 }
 const end=actor.stats();report.actualAnimation={jointRotationDeltaRad:poseDelta,minSkinHeight:Math.min(...shapeHeight),maxSkinHeight:Math.max(...shapeHeight),minSoleOffset:Math.min(...soleDistance),maxSoleOffset:Math.max(...soleDistance),maxColliderError,elapsedTravel:end.totalDistance,renderedPeople:end.renderedPeople,actualDrawcalls:end.draws};
 report.checks.genuineJointMotion=poseDelta>.12&&end.totalDistance>5;
 report.checks.realSkinnedProportions=shapeHeight.every(x=>x>1.45&&x<2.12)&&soleDistance.every(x=>x>-.12&&x<.15);
 report.checks.sameActorColliderPose=maxColliderError<.0001;
 report.checks.budget=actor.stats().draws<=66&&actor.stats().renderedPeople<=12;
 actor.impact(new T.Vector3(...end.agents[0].position));for(let i=0;i<60;i++){actor.step(1/60,player);actor.render(camera,player,1/60)}
 report.checks.actualAlertLayer=actor.stats().agents.some(x=>x.alerted&&x.reason==='flee');
 actor.reset();actor.render(camera,player,1/60);const restored=actor.stats();report.checks.reset=restored.agents.every((a,i)=>a.id===start.agents[i].id&&a.position.every((v,j)=>v===start.agents[i].position[j]));
}catch(e){report.error=e.stack??String(e)}finally{await server.close();await writeFile('docs/qa-pedestrians/live-rig-animation-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2))}
if(report.error||Object.values(report.checks).some(v=>!v))process.exitCode=1;
