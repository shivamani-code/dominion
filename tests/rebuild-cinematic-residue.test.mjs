import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {registerHooks} from 'node:module';
import {createImpactFX} from '../src/impact-fx.ts';
import {createCameraFeel} from '../src/camera-feel.ts';
import {synthesizeBattleContact,createBattleContactSound} from '../src/battle-contact-sound.ts';
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),dt=1/60,camera=new T.PerspectiveCamera(66,16/9,.07,300);camera.position.set(0,2.7,9);camera.lookAt(0,1,0);camera.updateMatrixWorld();
const source=(over={})=>({kind:'release',position:v(1,4,-1),normal:v(0,1,0),material:'concrete',energy:.9,size:8,fractured:true,source:{id:'wall-A',actor:23,structural:true,cause:'direct',proxyMass:18},...over});
const body=(id,p)=>({id,position:p,rotation:new T.Quaternion(),half:v(2,.6,1.2)});
const setup=(options={})=>{const scene=new T.Scene(),f=createImpactFX(scene,{quality:'medium',...options});return{scene,f,update(n,bodies=[]){for(let i=0;i<n;i++)f.update(dt,camera,bodies)}}};
test('large real-source metadata launches lasting geographically local dust; moving body trail only follows matching actual transform, not idle',()=>{
 const {scene,f,update}=setup();update(10);f.emit(source());update(25,[body('wall-A',v(1,4,-1))]);let s=f.getStats().cinematic;assert.ok(s.dustEvents===1&&s.clouds>=7&&s.renderedClouds>=6&&s.longestLife>3);
 const a=s.trails;for(let i=0;i<16;i++)f.update(dt,camera,[body('wall-A',v(1,4-i*.13,-1))]);s=f.getStats().cinematic;assert.ok(s.trails>a);
 update(15,[body('wall-A',v(1,4-15*.13,-1))]);const n=f.getStats().cinematic.trails;update(25,[body('wall-A',v(1,4-15*.13,-1)),body('unknown',v(11,-1,0))]);assert.equal(f.getStats().cinematic.trails,n);
 update(60);assert.ok(f.getStats().cinematic.clouds>0,'persistent source-local aftermath survives 2s');
 scene.traverse(o=>{if(o.name.includes('Structural collapse layers')&&o.visible){assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));assert.equal(o.geometry.attributes.color.itemSize,4);assert.ok(o.geometry.drawRange.count<=108*6)}});
 update(330);assert.equal(f.getStats().cinematic.clouds,0);assert.equal(f.getStats().cinematic.drawCalls,0);f.dispose();assert.equal(scene.children.length,0)
});
test('separate ground pressure and terrain-deformation events; duplicate impacts, weak settling, no source and empty terrain cannot create cinematic effects',()=>{
 const {f,update}=setup();
 f.emit(source({source:undefined}));f.emit(source({source:{...source().source,cause:'field'}}));f.emit(source({material:'glass',source:{...source().source,materialMix:{glass:1}}}));update(1);
 assert.equal(f.getStats().cinematic.clouds,0);
 const hit=source({kind:'contact',groundedContact:true,position:v(0,0,-1),source:{...source().source},contact:{force:500,speed:3.2,grounded:true,phase:'impact'}});
 f.emit({...hit,contact:{...hit.contact,phase:'settling'}});assert.equal(f.getStats().cinematic.groundWaves,0);
 f.emit(hit);for(let i=0;i<8;i++)f.emit(hit);assert.equal(f.getStats().cinematic.groundWaves,1);
 const event={kind:'deform',slot:8,affected:0,strength:70,radius:8,point:v(3,0,-4)};assert.equal(f.terrainCommitted(event),false);
 f.terrainCommitted({...event,affected:1400});assert.equal(f.terrainCommitted({...event,affected:1400}),false);update(16);
 let s=f.getStats().cinematic;assert.ok(s.terrainWaves===1&&s.clouds>=20&&s.renderedClouds>=16);
 assert.ok(s.drawCalls<=2);update(140);assert.ok(f.getStats().cinematic.clouds>0);f.reset();assert.equal(f.getStats().cinematic.clouds,0);f.dispose()
});
test('actual contact streaks/crash plumes share two batches, normal/reduced capacity; no phantom armor damage',()=>{
 for(const options of [{quality:'medium'},{quality:'high',reducedMotion:true}]){
 const {f,update}=setup(options);assert.equal(f.actorContact(v(),v(0,0,1),'armor',0),false);
 for(let i=0;i<40;i++){const p=v(i*.55,1,-4);f.actorContact(p,v(0,0,1),'hostile');f.actorContact(p,v(0,-1,0),'crash');}
 update(12);let s=f.getStats().cinematic;assert.ok(s.hostileContacts>0&&s.crashes>0&&s.sparks>0&&s.clouds>0);
 assert.ok(s.clouds<=s.budget.clouds&&s.sparks<=s.budget.sparks&&s.drawCalls<=2);
 f.setQuality('low');update(1);s=f.getStats().cinematic;assert.ok(s.clouds<=s.budget.clouds&&s.sparks<=s.budget.sparks);f.dispose()
 }
});
test('actual imported Town10 source geometry through Rapier gives emitted real source release + floor contact and body-follow dust trail',async()=>{
 const hook=registerHooks({resolve(specifier,context,next){try{return next(specifier,context)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&context.parentURL?.endsWith('.ts')&&/^\.\.?\/[^.]+$/.test(specifier))return next(specifier+'.ts',context);throw e}}});
 let createImportedDestruction;try{({createImportedDestruction}=await import('../src/imported-destruction.ts'))}finally{hook.deregister()}
 const env='public/assets/environment-town10/',gl=JSON.parse(fs.readFileSync(env+'town10-v6.gltf','utf8')),fd=fs.openSync(env+gl.buffers[0].uri,'r');
 function read(i){const a=gl.accessors[i],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],bv=gl.bufferViews[a.bufferView],c=a.componentType,z=c===5126||c===5125?4:2,stride=bv.byteStride??n*z,bytes=Buffer.alloc((a.count-1)*stride+n*z),arr=c===5126?new Float32Array(a.count*n):c===5125?new Uint32Array(a.count*n):new Uint16Array(a.count*n);fs.readSync(fd,bytes,0,bytes.length,(bv.byteOffset??0)+(a.byteOffset??0));for(let x=0;x<a.count;x++)for(let k=0;k<n;k++){const p=x*stride+k*z;arr[x*n+k]=c===5126?bytes.readFloatLE(p):c===5125?bytes.readUInt32LE(p):bytes.readUInt16LE(p)}return new T.BufferAttribute(arr,n)}
 const original=gl.meshes[434],p=original.primitives[0],geo=new T.BufferGeometry();for(const [attr,name]of Object.entries({POSITION:'position',NORMAL:'normal',TEXCOORD_0:'uv'}))geo.setAttribute(name,read(p.attributes[attr]));geo.setIndex(read(p.indices));fs.closeSync(fd);geo.rotateX(-Math.PI/2);geo.computeBoundingBox();geo.translate(...geo.boundingBox.getCenter(v()).negate().toArray());geo.computeBoundingBox();
 const {scene,f}=setup();const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({name:gl.materials[p.material].name}));mesh.name=original.name;mesh.position.set(2,4.4,-1.8);scene.add(mesh);scene.updateMatrixWorld(true);
 globalThis.location=new URL('http://127.0.0.1:5197/?physics=cpu&feel=1&sandbox=1&world=1');
 const d=await createImportedDestruction(scene,{objects:[mesh],bindings:new Map([[mesh,{structural:true}]]),worldMode:true,feel:true,sandbox:true,groundY:0,groundHalfExtent:80,maxDynamic:6,maxLiveBodies:6,maxReleasesPerBlast:1});
 const events=[];let frame=0;const off=d.onImpact(e=>{events.push({frame,kind:e.kind,material:e.material,energy:e.energy,source:e.source,contact:e.contact});f.emit(e)});
 let peak=0,peakDraw=0,trailPeak=0,groundPeak=0,row=[];
 try{
 const init=d.getTargets()[0];assert.ok(d.blast(v(40,40,40),.1,40)===0);assert.equal(f.getStats().cinematic.dustEvents,0);
 const shot=d.blast(v(...init.center),5,55,v(0,-1,0));assert.ok(shot>0);
 for(frame=0;frame<300;frame++){
   d.update(dt);const parts=d.getTargets().filter(q=>q.loose&&q.active).map(q=>({id:q.id,position:v(...q.position),rotation:new T.Quaternion(...q.rotation),half:v(...q.half)}));
   f.update(dt,camera,parts);let s=f.getStats().cinematic;peak=Math.max(peak,s.clouds);peakDraw=Math.max(peakDraw,s.drawCalls);trailPeak=Math.max(trailPeak,s.trails);groundPeak=Math.max(groundPeak,s.groundWaves);if(frame%30===0)row.push({frame,...s});
 }
 assert.ok(events.some(e=>e.kind==='release'&&e.source?.structural));assert.ok(events.some(e=>e.kind==='contact'&&e.contact?.grounded));assert.ok(peak>=7&&peakDraw<=2&&trailPeak>=1&&groundPeak>=1);
 const report={method:'Original Town10 mesh 434, controlled local Rapier integration, actual source transforms via getTargets read-only fixture, no renderer',source:original.name,released:shot,events:events.slice(0,50),peak,peakDraw,trailPeak,groundPeak,samples:row};
 fs.mkdirSync('docs/qa-town10-world/rebuild-cinematic-residue',{recursive:true});fs.writeFileSync('docs/qa-town10-world/rebuild-cinematic-residue/actual-solver-report.json',JSON.stringify(report,null,2));
 }finally{off();d.dispose();f.dispose();mesh.removeFromParent();geo.dispose();mesh.material.dispose()}
});
test('actual hostile/crash camera response stronger for true crash than airborne hit, off/reduced and distant bounded',()=>{
 function scenario(kind,mode='full',where=v(1,0,-4)){const f=createCameraFeel(mode,true);f.motion({position:v(),forward:v(0,0,-1),grounded:true,flying:false,dt});f.prepare(camera,dt);f.actorContact(kind,where,v(),v(0,0,-1));let peak=0;
 for(let i=0;i<60;i++){const c=f.prepare(camera,dt),stats=f.stats();peak=Math.max(peak,Math.abs(stats.clashFeedback.fov));assert.ok(stats.aimRayDot>1-1e-10&&stats.aimOriginDelta===0)}return peak}
 const crash=scenario('crash'),hit=scenario('hostile');assert.ok(crash>2&&crash>2.5*hit);assert.ok(scenario('crash','reduced')<crash*.35);assert.equal(scenario('crash','off'),0);assert.equal(scenario('crash','full',v(60,0,0)),0);
});
test('battle contact PCM original bounded distinct duration and directional once-only contact',()=>{
 const a=synthesizeBattleContact('hostile',0),b=synthesizeBattleContact('crash',0);assert.ok(a.length<b.length/2);for(const x of [a,b]){assert.ok(x.every(Number.isFinite));assert.ok(Math.max(...x.map(Math.abs))<=.901);assert.equal(x[0],0);assert.equal(x.at(-1),0)}
 const param=()=>({value:0}),node=()=>({gain:param(),frequency:param(),Q:param(),pan:param(),playbackRate:param(),connect(to){return to},disconnect(){},start(){},stop(){this.onended?.()}}),c={currentTime:1,state:'running',createBuffer(){return{copyToChannel(){}}},createBufferSource:node,createGain:node,createStereoPanner:node,createBiquadFilter:node},m=node(),l={position:v(),right:v(1,0,0)},s=createBattleContactSound();
 assert.ok(s.play(c,m,'hostile',v(4,1,-3),l,true));assert.ok(s.stats().lastPan>.6);assert.equal(s.play(c,m,'hostile',v(4,1,-3),l,true),false);
 assert.ok(s.play(c,m,'crash',v(-4,1,-3),l,true));assert.ok(s.stats().lastPan<-.6);assert.equal(s.stats().contacts,1);assert.equal(s.stats().crashes,1);s.stop();assert.equal(s.stats().playing,0);
});
