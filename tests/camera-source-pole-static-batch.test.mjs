// Low-RAM targeted reconstruction of real source node 1421 from the original
// glTF, no renderer and no full city geometry allocated. Native pixels and
// pose come from recorded ordinary input, not a synthetic obstacle.
import fs from 'node:fs';import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createCameraShafts as priorRegistry,nearShaftClutter} from '../src/camera-composition.ts';
import {registerCameraRenderedBatch,createCameraShafts,contextPathScore,alternateShoulders,ordinaryShoulder} from '../evaluation/camera-static-pole-review/src/camera-composition.ts';
import {cameraActorClearance} from '../evaluation/camera-static-pole-review/src/player.ts';
import {createCameraFeel} from '../evaluation/camera-static-pole-review/src/camera-feel.ts';
const env='public/assets/environment-town10/',j=JSON.parse(fs.readFileSync(env+'town10-v6.gltf','utf8')),fd=fs.openSync(env+j.buffers[0].uri,'r');
const read=i=>{const a=j.accessors[i],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],v=j.bufferViews[a.bufferView],c=a.componentType,sz=c===5126||c===5125?4:2,stride=v.byteStride??n*sz,bytes=Buffer.alloc((a.count-1)*stride+n*sz),out=c===5126?new Float32Array(a.count*n):c===5125?new Uint32Array(a.count*n):new Uint16Array(a.count*n);fs.readSync(fd,bytes,0,bytes.length,(v.byteOffset??0)+(a.byteOffset??0));for(let x=0;x<a.count;x++)for(let k=0;k<n;k++){const p=x*stride+k*sz;out[x*n+k]=c===5126?bytes.readFloatLE(p):c===5125?bytes.readUInt32LE(p):bytes.readUInt16LE(p)}return new T.BufferAttribute(out,n)};
const v=x=>new T.Vector3(...x),nodeMat=n=>n.matrix?new T.Matrix4().fromArray(n.matrix):new T.Matrix4().compose(v(n.translation??[0,0,0]),new T.Quaternion(...(n.rotation??[0,0,0,1])),v(n.scale??[1,1,1]));
const stage=new T.Matrix4().makeTranslation(-22.5,0,-26.967).multiply(nodeMat(j.nodes[0])),n=j.nodes[1421],p=j.meshes[n.mesh].primitives[0],world=stage.clone().multiply(nodeMat(n));
const geo=new T.BufferGeometry();for(const [name,id]of Object.entries(p.attributes)){if(!['POSITION','NORMAL','TEXCOORD_0'].includes(name))continue;geo.setAttribute({POSITION:'position',NORMAL:'normal',TEXCOORD_0:'uv'}[name],read(id))}geo.setIndex(read(p.indices));geo.computeBoundingBox();const mat=new T.MeshStandardMaterial({name:j.materials[p.material].name});
const scene=new T.Scene(),root=new T.Group();root.name='CARLA Town10HD / original authored layout';scene.add(root);
const parent=new T.Group();root.add(parent);
const makeMesh=(name,world,geo=srcGeo())=>{const m=new T.Mesh(geo,mat);m.name=name;m.matrixAutoUpdate=false;m.matrix.copy(world);return m};
function srcGeo(){return geo}
const source=makeMesh(n.name,world);parent.add(source);
const sourceBox=geo.boundingBox.clone().applyMatrix4(world),tile=sourceBox.getCenter(new T.Vector3()).toArray().map(i=>Math.floor(i/32));
// Prove existence of a *real* peer source primitive in this material/tile
// compatible static batch (non-instanced, non-detachable street light).
let peerInfo=null;
for(const i of j.nodes[0].children){const q=j.nodes[i];if(i===1421||!/^SM_Streetlight/i.test(q.name)||q.extensions?.EXT_mesh_gpu_instancing||/glass/i.test(q.name)||q.mesh===undefined)continue;const mw=stage.clone().multiply(nodeMat(q));for(const prim of j.meshes[q.mesh].primitives){if(prim.material!==p.material||prim.indices===undefined||!prim.attributes.NORMAL||!prim.attributes.TEXCOORD_0||mw.determinant()<0)continue;const pos=j.accessors[prim.attributes.POSITION];const b=new T.Box3(v(pos.min),v(pos.max)).applyMatrix4(mw),center=b.getCenter(new T.Vector3());if(Math.floor(center.x/32)!==tile[0]||Math.floor(center.z/32)!==tile[2])continue;const g=new T.BufferGeometry();g.setIndex(read(prim.indices));for(const [k,attr]of Object.entries({POSITION:'position',NORMAL:'normal',TEXCOORD_0:'uv'}))g.setAttribute(attr,read(prim.attributes[k]));peerInfo={i,name:q.name,world:mw,g};break}if(peerInfo)break}
if(!peerInfo)throw Error('No actual source batch peer; inspect broader material tiles');
const peer=makeMesh(peerInfo.name,peerInfo.world,peerInfo.g);parent.add(peer);
fs.closeSync(fd);
const realBatchGeo=mergeGeometries([geo.clone().applyMatrix4(world),peerInfo.g.clone().applyMatrix4(peerInfo.world)],false),batchRoot=new T.Group(),batch=new T.Mesh(realBatchGeo,mat);
scene.add(batchRoot);batchRoot.add(batch);scene.updateMatrixWorld(true);
const oldBefore=priorRegistry(scene).count();source.visible=peer.visible=false;const oldAfter=priorRegistry(scene).count();
registerCameraRenderedBatch(source,batch);registerCameraRenderedBatch(peer,batch);
const hidden=makeMesh('SM_StreetlightUnmarkedHidden',world);hidden.visible=false;parent.add(hidden);
const fake=makeMesh('SM_StreetlightDestroyedInstanced',world);fake.visible=false;parent.add(fake);
const query=createCameraShafts(scene),record=JSON.parse(fs.readFileSync('docs/qa-town10-world/all-eleven-integrated-final-20261226/report.json','utf8')).groundCamera.actual,eye=v(record.position).add(new T.Vector3(0,1.7,0)),lens=v(record.view),forward=v(record.ray),right=new T.Vector3(1,0,0),boxes=query.prepare(eye).slice(),clutter=nearShaftClutter(lens,forward,right,boxes);
const exact=boxes.find(b=>Math.abs(b.getCenter(new T.Vector3()).x+3.2329597436885162)<.001);
const camera=new T.PerspectiveCamera(66,16/9,.07,365);const project=(point,lens)=>{camera.position.copy(lens);camera.lookAt(lens.clone().add(forward));camera.updateMatrixWorld(true);return point.clone().project(camera)};
const initialNdc=project(exact.getCenter(new T.Vector3()),lens),oldPixel=[640*(1+initialNdc.x),360*(1-initialNdc.y)];
const desired=o=>eye.clone().addScaledVector(right,o.side).addScaledVector(forward,-5.15*o.rear).add(new T.Vector3(0,o.raise,0));
const score=o=>{const pos=desired(o),available=cameraActorClearance(eye,pos,boxes,.16),clipped=eye.clone().lerp(pos,Math.min(1,available/pos.distanceTo(eye))),value=contextPathScore(eye,pos,available,forward,right,o,.78,boxes),clutter=nearShaftClutter(clipped,forward,right,boxes);return {o,pos,available,clipped,value,clutter,depth:eye.clone().sub(clipped).dot(forward)}};
let selected=score(ordinaryShoulder(.78)),best=selected.value;
const candidates=alternateShoulders(.78,false,selected.available<3.60,true).map(score);for(const c of candidates)if((c.o.side!==selected.o.side||c.o.raise!==selected.o.raise||c.o.rear!==selected.o.rear)&&(c.value-.10)>best+.25){selected=c;best=c.value-.10}
const projection=project(exact.getCenter(new T.Vector3()),selected.clipped),newPixel=[640*(1+projection.x),360*(1-projection.y)];
// Actual renderer's logical camera and cameraFeel still agree, i.e. optical
// view has the exact same current center ray and origin as gameplay reticle.
const feel=createCameraFeel('full',true);const logicalOrigin=camera.position.clone(),logicalDir=camera.getWorldDirection(new T.Vector3());feel.motion({position:v(record.position),forward,grounded:true,flying:false,dt:1/60});const view=feel.prepare(camera,1/60,0,false),rc=new T.Raycaster();rc.setFromCamera({x:0,y:0},view);
const originDelta=rc.ray.origin.distanceTo(logicalOrigin),aimDot=rc.ray.direction.dot(logicalDir);
const countNormal=query.count(),countVisible=query.prepare(eye).length;
batch.visible=false;const countBatchHidden=query.prepare(eye).length;batch.visible=true;
parent.visible=false;const countParentHidden=query.prepare(eye).length;parent.visible=true;
batchRoot.visible=false;const countBatchParentHidden=query.prepare(eye).length;batchRoot.visible=true;
batchRoot.remove(batch);const countBatchDetached=query.prepare(eye).length;batchRoot.add(batch);
const resetQuery=createCameraShafts(scene),afterReset=resetQuery.prepare(eye).length;
const checks={realSourceMatchesPixels:oldPixel[0]>380&&oldPixel[0]<410,
 actualSourceBatchPeer:peerInfo.i!==1421&&oldBefore>=2&&oldAfter===0,
 exactHiddenMergedSourceRecovered:countNormal===2&&countVisible>=1&&!!exact&&clutter>.65,
 falsePositiveUnmarkedHiddenExcluded:countNormal===2,
 actualBatchVisibilityRespected:countBatchHidden===0&&countBatchParentHidden===0&&countBatchDetached===0,
 actualSourceParentVisibilityRespected:countParentHidden===0,
 afterResetRegistrationRetained:afterReset===countVisible,
 clearUsefulCamera: selected.clutter<.12&&selected.depth>4.6&&selected.available>5,
 actualPoleOutsideCenter:newPixel[0]<175||newPixel[0]>1105,
 noOpticalAimChanges:originDelta<1e-10&&aimDot>1-1e-10,
 noSourceGeometryVisibilityChanged:source.geometry===geo&&!source.visible&&batch.visible&&parent.visible&&realBatchGeo.attributes.position.count===geo.attributes.position.count+peerInfo.g.attributes.position.count};
const result={checks,recordedCount:record.lens.shaftCount,recordedClutter:record.lens.shaftClutter,actualSource:{index:1421,name:n.name,sourcePath:n.extras.sourcePath,mat:mat.name,tile:tile.slice(0,3),peer:{index:peerInfo.i,name:peerInfo.name},box:[exact.min.toArray(),exact.max.toArray()],oldPixel,newPixel,clutter},oldBefore,oldAfter,countNormal,countVisible,countBatchHidden,countParentHidden,countBatchParentHidden,countBatchDetached,afterReset,candidates:candidates.map(o=>({...o,pos:o.pos.toArray(),clipped:o.clipped.toArray()})),selected:{...selected,pos:selected.pos.toArray(),clipped:selected.clipped.toArray()},aim:{originDelta,aimDot,...feel.stats()}};
fs.writeFileSync('docs/qa-town10-world/source-pole-static-batch-stage-cpu.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));if(Object.values(checks).some(v=>!v))process.exitCode=1;
