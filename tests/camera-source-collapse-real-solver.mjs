// Actual source geometry + actual Rapier collision events -> staged camera,
// no rendered frames, no synthetic contact injection. Source mesh is placed
// in an isolated solver fixture to test controlled release and floor contact.
import fs from 'node:fs';import * as T from 'three';import {createCameraFeel} from '../evaluation/camera-source-impact-review/src/camera-feel.ts';
import {createServer} from 'vite'; import path from 'node:path'; const root=path.resolve('evaluation/camera-source-impact-review/solver-snapshot'); const server=await createServer({root,configFile:false,cacheDir:path.join(root,'.vite-solver-fixture'),server:{middlewareMode:true,hmr:false,watch:null}}); const {createImportedDestruction}=await server.ssrLoadModule('/src/imported-destruction.ts');
const env='public/assets/environment-town10/',j=JSON.parse(fs.readFileSync(env+'town10-v6.gltf','utf8')),fd=fs.openSync(env+j.buffers[0].uri,'r');
const read=i=>{const a=j.accessors[i],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],v=j.bufferViews[a.bufferView],c=a.componentType,sz=c===5126||c===5125?4:2,stride=v.byteStride??n*sz,bytes=Buffer.alloc((a.count-1)*stride+n*sz),out=c===5126?new Float32Array(a.count*n):c===5125?new Uint32Array(a.count*n):new Uint16Array(a.count*n);fs.readSync(fd,bytes,0,bytes.length,(v.byteOffset??0)+(a.byteOffset??0));for(let x=0;x<a.count;x++)for(let k=0;k<n;k++){const p=x*stride+k*sz;out[x*n+k]=c===5126?bytes.readFloatLE(p):c===5125?bytes.readUInt32LE(p):bytes.readUInt16LE(p)}return new T.BufferAttribute(out,n)};
const v=(...a)=>new T.Vector3(...a),source=j.meshes[434],p=source.primitives[0],geo=new T.BufferGeometry();
for(const [attr,name]of Object.entries({POSITION:'position',NORMAL:'normal',TEXCOORD_0:'uv'}))geo.setAttribute(name,read(p.attributes[attr]));geo.setIndex(read(p.indices));fs.closeSync(fd);
geo.rotateX(-Math.PI/2);geo.computeBoundingBox();geo.translate(...geo.boundingBox.getCenter(v()).negate().toArray());geo.computeBoundingBox();
const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({name:j.materials[p.material].name}));mesh.name=source.name;mesh.position.set(2,4.4,-1.8);const scene=new T.Scene();scene.add(mesh);scene.updateMatrixWorld(true);
globalThis.location=new URL('http://127.0.0.1:5197/?physics=cpu&feel=1&sandbox=1&world=1');
const solver=await createImportedDestruction(scene,{objects:[mesh],bindings:new Map([[mesh,{structural:true}]]),worldMode:true,feel:true,sandbox:true,groundY:0,groundHalfExtent:80,maxDynamic:6,maxLiveBodies:6,maxReleasesPerBlast:1});
const observers=Object.fromEntries([['near',v(0,0,0),'full'],['far',v(-50,0,0),'full'],['reduced',v(0,0,0),'reduced'],['flight',v(0,8,0),'full'],['off',v(0,0,0),'off']].map(([name,player,mode])=>{let yaw=0;const camera=new T.PerspectiveCamera(66,16/9,.07,365),feel=createCameraFeel(mode,true);const dir=v(0,0,-1);camera.position.copy(player).add(v(.78,1.70,5.15));camera.lookAt(camera.position.clone().add(dir));camera.updateMatrixWorld(true);feel.motion({position:player,forward:dir,grounded:name!=='flight',flying:name==='flight',dt:1/60});feel.prepare(camera,1/60);return [name,{player,dir,camera,feel,rows:[],maxAimError:0,yaw}]}));
const events=[],checks={},initial=solver.getTargets()[0];let currentFrame=0;
const off=solver.onImpact(e=>{events.push({frame:currentFrame,t:currentFrame/60,kind:e.kind,energy:e.energy,position:e.position.toArray(),material:e.material,source:e.source,contact:e.contact});for(const o of Object.values(observers))o.feel.sourceImpact(e,o.player,o.dir)});
function step(i){
 currentFrame=i;
 for(const [name,o]of Object.entries(observers)){
  // Exercise actual user-look style logical yaw/pitch changes while body
  // impacts occur; render center ray must always match the current logical
  // ray. The airborne observer rises physically, not camera shake offset.
  if(i>20&&i<100){const yaw=(i-20)*.017*(name==='flight'?-1:1),pitch=-.05*Math.sin(i*.09);o.dir.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));}
  if(name==='flight'&&i>1&&i<90)o.player.y+=.035;
  const right=v().crossVectors(o.dir,v(0,1,0)).normalize();o.camera.position.copy(o.player).add(v(0,1.7,0)).addScaledVector(o.dir,-5.15).addScaledVector(right,.78);
  o.camera.lookAt(o.camera.position.clone().add(o.dir));o.camera.updateMatrixWorld(true);o.feel.motion({position:o.player,forward:o.dir,grounded:name!=='flight',flying:name==='flight',dt:1/60});
 }
 solver.update(1/60);
 for(const o of Object.values(observers)){
  const original=o.camera.position.clone(),q=o.camera.quaternion.clone(),view=o.feel.prepare(o.camera,1/60),s=o.feel.stats(),rc=new T.Raycaster();rc.setFromCamera({x:0,y:0},view);
  o.maxAimError=Math.max(o.maxAimError,Math.abs(1-rc.ray.direction.dot(o.dir)),rc.ray.origin.distanceTo(original),o.camera.position.distanceTo(original),o.camera.quaternion.angleTo(q));
  const d=s.destructionFeedback;o.rows.push({frame:i,roll:s.rollDeg,fov:s.fov,sourceRoll:d.renderSourceRollDeg,sourceFov:d.renderSourceFovDeg,transient:d.transient,collapse:d.collapse,feedback:d.lastContact,bursts:d.impulseBursts});
 }
}
for(let i=0;i<10;i++)step(-10+i);
checks.idleNoPhantomContact=events.length===0&&observers.near.rows.every(o=>o.sourceRoll===0&&o.sourceFov===0);
const aim=v(...initial.center);currentFrame=0;let released=solver.blast(aim,5.0,55,v(0,-1,0));
for(let i=1;i<=260;i++)step(i);
const final=solver.getTargets()[0],stats=solver.getStats(),summ=Object.fromEntries(Object.entries(observers).map(([name,o])=>[name,{peakRoll:Math.max(...o.rows.map(x=>Math.abs(x.sourceRoll))),peakFov:Math.max(...o.rows.map(x=>Math.abs(x.sourceFov))),maxAimError:o.maxAimError,last:o.rows.at(-1),stats:o.feel.stats().destructionFeedback}]));
const release=events.find(e=>e.kind==='release'),contacts=events.filter(e=>e.kind==='contact'),ground=contacts.filter(e=>e.contact?.grounded);
const firstGround=ground[0],directPeak=Math.max(...observers.near.rows.filter(x=>x.frame>=0&&x.frame<(firstGround?.frame??260)).map(x=>Math.abs(x.sourceRoll))),contactPeak=Math.max(...observers.near.rows.filter(x=>x.frame>=(firstGround?.frame??260)&&x.frame<(firstGround?.frame??260)+14).map(x=>Math.abs(x.sourceRoll)));
checks.actualSourceRelease=released>0&&release?.source?.id===initial.id&&final.loose&&final.position[1]<initial.center[1]-2;
checks.realMeasuredContact=ground.length>0&&contacts.every(e=>e.source?.id===initial.id&&e.contact?.force>0&&Number.isFinite(e.contact.speed))&&stats.contactEvents>0;
checks.actualSourceMetadata=release?.source?.proxyMass>1&&release?.source?.structural===true&&release?.source?.releaseSpeed>1&&firstGround?.contact?.force>6;
checks.laterPhysicalImpactNotGenericCast=contactPeak>.50&&summ.near.stats.contactEvents>0&&summ.near.stats.groundContacts>0&&firstGround?.frame>5;
checks.distanceAndMode=summ.near.peakRoll>.85&&summ.far.peakRoll===0&&summ.off.peakRoll===0&&summ.reduced.peakRoll<summ.near.peakRoll*.30&&summ.flight.peakRoll<summ.near.peakRoll;
checks.ordinaryLogicalLookAndFlightAim=Object.values(summ).every(o=>o.maxAimError<1e-6);
checks.noShakeAfterSettling=Object.values(summ).every(o=>Math.abs(o.last.sourceRoll)<.003&&Math.abs(o.last.sourceFov)<.003);
// Exercise the exact Camera FX setter (world UI forwards full/reduced/off),
// mid-response while feeding real contact from the previous measured event.
// No new physics hit fabricated: replay the actual recorded solver event.
const w=observers.near,rerun=firstGround&&{...firstGround,position:v(...firstGround.position),normal:v(0,1,0),size:geo.boundingBox.getSize(v()).length(),groundedContact:true,fractured:true};
if(rerun){w.feel.setMode('full');w.feel.sourceImpact(rerun,w.player,w.dir);w.feel.prepare(w.camera,1/60);const full=Math.abs(w.feel.stats().destructionFeedback.renderSourceRollDeg);w.feel.setMode('reduced');w.feel.prepare(w.camera,1/60);const reduced=Math.abs(w.feel.stats().destructionFeedback.renderSourceRollDeg);w.feel.setMode('off');w.feel.prepare(w.camera,1/60);const disabled=w.feel.stats().destructionFeedback;w.feel.setMode('full');w.feel.prepare(w.camera,1/60);checks.userCameraFXToggleClears=full>0&&reduced<full&&disabled.renderSourceRollDeg===0&&disabled.renderSourceFovDeg===0&&w.feel.stats().destructionFeedback.renderSourceRollDeg===0;}
solver.reset();for(const o of Object.values(observers))o.feel.reset();
checks.actualResetPreservesGeometry=solver.getTargets()[0].sourceIntact&&solver.getTargets()[0].position.every((x,i)=>Math.abs(x-initial.center[i])<1e-8)&&Object.values(observers).every(o=>o.feel.stats().destructionFeedback.sourceEvents===0);
off();solver.dispose();await server.close();
const result={kind:'actual original CARLA SM_Wall12 source geometry, isolated Rapier solver CPU collision to staged optical camera; no rendered frames',checks,source:{mesh:source.name,material:mesh.material.name,triangles:geo.index.count/3,dimensions:geo.boundingBox.getSize(v()).toArray()},initial,final,released,stats,events,directPeak,contactPeak,observers:summ,timeline:observers.near.rows};
fs.writeFileSync('docs/qa-town10-world/source-collapse-camera-real-solver-cpu.json',JSON.stringify(result,null,2));console.log(JSON.stringify({checks,source:result.source,events:events.slice(0,12),directPeak,contactPeak,observers:Object.fromEntries(Object.entries(summ).map(([k,o])=>[k,{roll:o.peakRoll,fov:o.peakFov,maxAimError:o.maxAimError,last:o.last,events:o.stats.sourceEvents}]))},null,2));
if(Object.values(checks).some(x=>!x))process.exitCode=1;
