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
const server=await createServer({root:stage,configFile:false,server:{middlewareMode:true,hmr:false,watch:null}});
const out={checks:{},gestures:[],car:{}};
function check(n,v){out.checks[n]=!!v;if(!v)console.error(n)}
try{
 const {createCityPedestrians}=await server.ssrLoadModule('/src/city-pedestrians.ts');
 const scene=new T.Scene(),p=await createCityPedestrians(scene,'medium',()=>[],()=>[],loader),cam=new T.PerspectiveCamera(60,16/9,.07,350);
 p.setDamageEnabled(true);
 const player=new T.Vector3(25,0,25);
 const tick=(dt=1/60)=>{p.step(dt,player);p.render(cam,player,dt);scene.updateMatrixWorld(true)};
 for(const id of ['walker:0:1','walker:1:1']){
   p.reset();const harmed=p.people().find(a=>a.id===id);cam.position.set(harmed.x+3,harmed.y+2,harmed.z+5);
   player.set(harmed.x+2,harmed.y,harmed.z-1);tick();
   const hit=p.damage({kind:'direct',point:{x:harmed.x,y:harmed.y+.87,z:harmed.z},sourceId:'interceptor:sim',targetId:id,strength:1,sequence:'fixture:'+id});
   const ws=p.people().filter(a=>a.attention?.kind==='signal'),w=ws[0];
   check(id+' original person and precisely one local witness',hit.hits.length===1&&harmed.hp===0&&ws.length===1&&w.id!==id&&w.route===harmed.route&&!w.crossing);
   if(!w)continue;
   const rig=scene.getObjectByName(w.id),arm=rig.getObjectByName('crl_arm__R'),hand=rig.getObjectByName('crl_hand__R'),neck=rig.getObjectByName('crl_neck__C'),head=rig.getObjectByName('crl_Head__C');
   const baseLen=hand.position.length(),handHeight=()=>hand.getWorldPosition(new T.Vector3()).y-neck.getWorldPosition(new T.Vector3()).y;
   let h0=handHeight(),h=-99,maxSpeed=2,age=0,yawCue=false;
   for(let i=0;i<95;i++){tick();age+=1/60;h=Math.max(h,handHeight());if(i===80)maxSpeed=w.speed;yawCue||=w.attention?.kind==='signal'&&w.attention.citizen===id;}
   const held=hand.getWorldPosition(new T.Vector3());for(let i=0;i<32;i++)p.render(cam,player,1/60,true);
   const pausedError=held.distanceTo(hand.getWorldPosition(new T.Vector3()));
   check(id+' authentic raised-hand gesture',h>.08&&h0<-.15&&yawCue&&Math.abs(baseLen-hand.position.length())<.00001&&maxSpeed<.03);
   check(id+' pause does not accumulate skin deltas',pausedError<1e-7);
   check(id+' exact actor can receive assistance',p.aid(id)&&harmed.hp===100);
   let thanks=false;for(let i=0;i<180;i++){tick();thanks||=harmed.attention?.kind==='thanks'&&harmed.damageState==='normal'&&p.stats().time>=harmed.attention.start;}
   check(id+' same witness lowers arm, both resume',!w.attention&&handHeight()<-.10&&w.travel>.40&&harmed.damageState==='normal'&&thanks);
   const braceAt0=w.travel,trigger=p.impact({x:w.x+1,z:w.z+2},4,1);
   let brace=false;const chest=rig.getObjectByName('crl_spine01__C');let nearFace=9;
   for(let i=0;i<120;i++){tick();if(w.attention?.kind==='brace'&&p.stats().time>w.attention.start+.2){brace=true;nearFace=Math.min(nearFace,hand.getWorldPosition(new T.Vector3()).distanceTo(head.getWorldPosition(new T.Vector3())))}}
   check(id+' directional defensive pose and actual escape',trigger>0&&brace&&nearFace<.52&&w.travel>braceAt0+.4);
   const left=rig.getObjectByName('crl_hand__L'),restLeft=left.getWorldPosition(new T.Vector3()).y-neck.getWorldPosition(new T.Vector3()).y;
   p.impact({x:w.x+.5,z:w.z+1.5},5,1,'hostile');
   let leftUp=-5,guarded=false;const oldHp=w.hp;
   for(let i=0;i<70;i++){tick();if(w.urgentUntil>p.stats().time){guarded=true;leftUp=Math.max(leftUp,left.getWorldPosition(new T.Vector3()).y-neck.getWorldPosition(new T.Vector3()).y)}}
   check(id+' both source skeletons activate two-arm hostile brace without HP loss',guarded&&leftUp-restLeft>.2&&w.hp===oldHp);
   out.gestures.push({model:w.model,witness:w.id,harmed:id,restHandMinusNeck:h0,raisedHandMinusNeck:h,braceHandToHead:nearFace,pausedError,stoppedSpeed:maxSpeed,postAidDistance:w.travel,leftBraceLift:leftUp-restLeft});
 }
 // Exact original ground-idle camera transform from root's genuine baseline.
 // Numerical projection of centers is not a pixel/occlusion render; report
 // actual live actor IDs and on-screen locations for the root browser retest.
 p.reset();player.set(2.5,.022,-8.5);cam.position.set(3.44,1.834,-4.021);
 cam.lookAt(3.44,1.238,-27.844);cam.fov=66;cam.updateProjectionMatrix();
 for(let i=0;i<107;i++)tick();
 const initialGround=p.stats(),screen=initialGround.agents.flatMap(a=>{
  const obj=scene.getObjectByName(a.id);if(!obj?.visible)return[];
  const v=new T.Vector3(a.position[0],a.position[1]+.91,a.position[2]).project(cam);
  return v.z>=-1&&v.z<=1&&Math.abs(v.x)<.94&&Math.abs(v.y)<.98?[{id:a.id,ndc:[v.x,v.y],world:a.position}]:[];
 });
 check('native camera ground pose has at least four real in-screen walkers',screen.length>=4&&initialGround.people===86);
 out.groundCamera={people:initialGround.people,screen,rendered:initialGround.renderedPeople,draws:initialGround.draws};
 // Ordinary perspective view at street height: the boulevard should not be
 // empty from 75–88 m just because a walker is outside the old 70 m cutoff.
 p.reset();cam.fov=60;cam.updateProjectionMatrix();cam.position.set(-.3,2,-102);cam.lookAt(-.3,1,-21.6);player.copy(cam.position);tick();
 const forward=p.stats(),farOn=scene.getObjectByName('walker:0:0')?.visible;
 cam.lookAt(-.3,2,-180);tick();const away=p.stats();
 check('forward camera retains distant visible boulevard pedestrians',farOn&&forward.inViewPeople>0);
 check('off-screen crowd does not consume distant skinning quota',away.inViewPeople===0&&away.renderedPeople===0&&away.draws===0);
 out.visibility={forwardInView:forward.inViewPeople,forwardDraws:forward.draws,awayInView:away.inViewPeople,awayDraws:away.draws};
 const {createTrafficSimulation}=await import('../src/traffic-sim.ts');
 const roads=JSON.parse(await readFile('src/assets/town10-traffic-routes.json','utf8'));
 const sim=createTrafficSimulation(roads);let signalFrames=0,leadFrames=0,cornerFrames=0,straight=0,max=0,tanMismatch=0,wrong=0;
 const seen=new Set();
 for(let t=0;t<1800;t++){sim.step(1/30);for(const car of sim.cars){
   const abs=Math.abs(car.steering);max=Math.max(abs,max);if(abs>.12){cornerFrames++;seen.add(car.model)}
   if(car.signal){signalFrames++;if(abs<.05)leadFrames++;if(abs>.07&&Math.sign(car.steering)!==car.signal)wrong++}
   else if(abs<.015)straight++;
 }}
 check('both original vehicle types steer and indicate before a bend',seen.size===2&&cornerFrames>100&&leadFrames>100&&wrong===0&&straight>1000&&max<.56);
 check('real Town10 traffic retains both active and straight travel',sim.stats().moving>10&&sim.stats().totalDistance>2000);
 sim.reset();check('no stale wheel angle or indicators after reset',sim.cars.every(c=>c.steering===0&&c.signal===0));
 const mirrored=createTrafficSimulation(roads.map(r=>({...r,points:r.points.map(([x,z])=>[-x,z])})));
 for(let t=0;t<400;t++){sim.step(1/30);mirrored.step(1/30);for(let k=0;k<sim.cars.length;k++){const c=sim.cars[k],m=mirrored.cars[k];tanMismatch=Math.max(tanMismatch,Math.abs(c.steering+m.steering));if(c.signal!==-m.signal)tanMismatch=100;}}
 check('left and right curvature mirror exactly',tanMismatch<1e-5);
 out.car={signalFrames,leadFrames,cornerFrames,maxSteerRad:max,wrongDirection:wrong,mirroredError:tanMismatch,straightFrames:straight};
} catch(e){out.error=e.stack||String(e);process.exitCode=1} finally{await server.close();console.log(JSON.stringify(out,null,2));if(Object.values(out.checks).some(v=>!v))process.exitCode=1;}
