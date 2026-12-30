import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createPedestrianSimulation} from '../src/pedestrian-sim.ts';
import {pedestrianPose,pedestrianObstacles} from '../src/pedestrian-pose.ts';
import {createCityPedestrians} from '../src/city-pedestrians.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';
import {cityDamageStrength,raycastCityBounds,cityBoundsOverlap,sweptCityBounds,createCityDamageLedger} from '../src/city-damage.ts';
const route=JSON.parse(fs.readFileSync(new URL('../src/assets/town10-pedestrian-routes.json',import.meta.url)));
const hulls=JSON.parse(fs.readFileSync(new URL('../src/assets/pedestrian-idle-hulls.json',import.meta.url)));
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),point=p=>({x:p.x,y:p.y,z:p.z});
const run=(sim,t)=>{for(let i=0;i<Math.round(t*60);i++)sim.step(1/60)};
const direct=(a,sim,sequence,strength=.38)=>({kind:'direct',targetId:a.id,point:pedestrianPose(a,sim.clock()).bounds.center,strength,sequence,direction:{x:0,y:0,z:1}});
test('Exact actor ID plus real query hull: direct ray hit, near miss, duplicate sequence, area visibility and contact identity',()=>{
 const sim=createPedestrianSimulation(route),a=sim.people[0],b=pedestrianPose(a,sim.clock()).bounds;
 const origin={x:b.center.x,y:b.center.y,z:b.center.z-2.2},dir={x:0,y:0,z:1},hit=sim.raycast(origin,dir,4);
 assert.equal(hit?.id,a.id);assert.equal(hit.material,'pedestrian');assert.ok(hit.distance>1.8&&hit.distance<2.4);
 const wrong={...direct(a,sim,'wrong'),point:{x:b.center.x+2,y:b.center.y,z:b.center.z}};
 assert.equal(sim.damage(wrong).hits.length,0);
 assert.equal(sim.damage({...direct(a,sim,'wrong-id'),targetId:'walker:0:99'}).hits.length,0);
 assert.equal(sim.damage({...direct(a,sim,'wrong-sequence'),sequence:''}).hits.length,0);
 const event={...direct(a,sim,'actual-ray',.38),point:hit.point,normal:hit.normal};
 assert.equal(sim.damage(event).hits[0].id,a.id);const hp=a.hp;
 assert.equal(sim.damage(event).hits.length,0);assert.equal(a.hp,hp);assert.equal(sim.damageStats().duplicates,1);
 const area={kind:'area',point:b.center,radius:.9,strength:.30,sequence:'authored-area',targetId:a.id};
 assert.equal(sim.damage(area,()=>false).hits.length,0);
 const applied=sim.damage(area,(_p,id)=>id===a.id);assert.equal(applied.hits.length,1);assert.equal(applied.hits[0].actor,'pedestrian');
 const far={...area,sequence:'far-area',point:{x:b.center.x+12,y:b.center.y,z:b.center.z}};
 assert.equal(sim.damage(far,()=>true).hits.length,0);
 const bad={kind:'debris',sequence:'bad-source',sourceId:'',point:b.center,strength:.8,radius:.025,targetId:a.id};
 assert.equal(sim.damage(bad).hits.length,0);
 assert.equal(sim.people.slice(1).filter(x=>x.hp!==100).length,0);
});
test('Real Town10 pedestrian hit→stagger→flee; no walking during react and stable actor travel afterward',()=>{
 const sim=createPedestrianSimulation(route),a=sim.people[0],id=a.id,old=a.travel;
 const hit=sim.damage(direct(a,sim,'tap-one',.38)).hits[0];
 assert.equal(hit.previousState,'normal');assert.equal(hit.state,'hit');assert.ok(hit.damage>0&&a.hp<100);
 run(sim,.25);assert.equal(a.damageState,'stagger');assert.equal(a.travel,old);
 run(sim,.60);assert.equal(a.damageState,'normal');assert.ok(a.alertUntil>sim.clock());assert.ok(a.travel>old&&a.id===id&&a.hp<100);
});
test('Strong confirmed contact knocks down actual source actor, low visible hull then safe recovery',()=>{
 const sim=createPedestrianSimulation(route),a=sim.people[0],old=[a.x,a.y,a.z],damage=sim.damage(direct(a,sim,'real-strong',.82)).hits[0];
 assert.equal(damage.state,'knockdown');assert.ok(a.hp>0);
 run(sim,.62);let pose=pedestrianPose(a,sim.clock());assert.ok(Math.abs(pose.angle)>1.40);
 assert.ok(Math.abs(pose.groundY-a.y)<1e-6);assert.ok(pose.bounds.half.y<.29&&pose.bounds.half.z>.78);assert.deepEqual([a.x,a.y,a.z],old);
 assert.ok(pedestrianObstacles(a,sim.clock()).every(b=>b.maxY-b.minY<.60));
 const walk=a.travel;run(sim,1.7);assert.equal(a.damageState,'normal');assert.ok(a.travel>walk&&a.hp<100);
});
test('Persistent defeated state keeps one source actor ID, no gait motion/false standing collider; reset is exact',()=>{
 const sim=createPedestrianSimulation(route),a=sim.people[0],id=a.id,initial=sim.stats().agents.map(a=>[a.id,a.position]);
 for(let i=0;i<3;i++)sim.damage(direct(a,sim,'real'+i,1));
 assert.equal(a.hp,0);assert.equal(a.damageState,'defeated');const initialTravel=a.travel;
 run(sim,8);const pose=pedestrianPose(a,sim.clock());assert.equal(a.id,id);assert.equal(a.travel,initialTravel);assert.equal(a.speed,0);
 assert.ok(pose.bounds.half.y<.29&&pose.bounds.half.z>.78&&Math.abs(pose.groundY-a.y)<1e-6);
 assert.equal(sim.damage(direct(a,sim,'post-defeat',1)).hits.length,0);
 assert.equal(sim.damageStats().defeats,1);assert.equal(sim.stats().people,12);
 sim.reset();assert.deepEqual(sim.stats().agents.map(a=>[a.id,a.position]),initial);assert.ok(sim.people.every(x=>x.hp===100&&x.damageState==='normal'));
});
globalThis.self=globalThis;globalThis.createImageBitmap=async()=>({width:2,height:2,close(){}});
globalThis.location=new URL('http://127.0.0.1/?physics=cpu');
globalThis.ProgressEvent??=class{constructor(type,data){Object.assign(this,data)}};
async function load(file){
 const b=fs.readFileSync('public/assets/pedestrians/'+file);return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
}
function measuredWorldBox(root){
 const box=new T.Box3(),tmp=v();let top=root;while(top.parent)top=top.parent;top.updateMatrixWorld(true);root.traverse(m=>{if(!m.isSkinnedMesh)return;
  for(let i=0;i<m.geometry.attributes.position.count;i++){m.getVertexPosition(i,tmp);tmp.applyMatrix4(m.matrixWorld);box.expandByPoint(tmp);}
 });return box;
}
test('Both exact CARLA original skinned rigs: actual Idle frame 0 silhouette rotates into grounded defeat, no local bone length edits',async()=>{
 for(let m=0;m<2;m++){
  const h=hulls[m],b=fs.readFileSync('public/assets/pedestrians/'+h.file);assert.equal(crypto.createHash('sha256').update(b).digest('hex'),h.sha256);
  const gltf=await load(h.file),art=gltf.scene,mix=new T.AnimationMixer(art),idle=mix.clipAction(gltf.animations.find(c=>c.name==='Idle'));idle.play();idle.time=0;mix.update(0);
  let joints=0,bones=[];art.traverse(o=>{if(o.isSkinnedMesh&&joints===0){joints=o.skeleton.bones.length;bones=o.skeleton.bones.map(b=>[b,b.position.toArray(),b.scale.toArray(),b.quaternion.toArray()])}});
  assert.equal(joints,66);const root=new T.Group();root.add(art);root.position.set(2,.024,3);
  const a={model:m,x:2,y:0,z:3,bodyYaw:0,damageState:'defeated',damageAt:0,poseFrom:0,fallSide:-1};
  for(const time of [.0,.17,.4,.6,3]){
    const p=pedestrianPose(a,time);art.rotation.set(p.angle,0,0);art.position.set(0,p.offsetY,p.offsetZ);
    const measured=measuredWorldBox(root),box=new T.Box3().setFromCenterAndSize(v(p.bounds.center.x,p.bounds.center.y,p.bounds.center.z),v(p.bounds.half.x*2,p.bounds.half.y*2,p.bounds.half.z*2));
    assert.ok(Math.abs(measured.min.y)<1e-5,'actual skinned ground min '+measured.min.y);
    assert.ok(box.containsBox(measured),'actual skinned source outside collision bound');
    assert.ok(bones.every(([b,p,s,q])=>b.position.toArray().every((x,i)=>x===p[i])&&b.scale.toArray().every((x,i)=>x===s[i])&&b.quaternion.toArray().every((x,i)=>x===q[i])));
  }
 }
});
test('Actual loaded source actor wrapper is opt-in, real physics source swept OBB hit once, offset control and no drain of direct results',async()=>{
 const scene=new T.Scene(),surface=new T.Group();scene.add(surface);
 const loader=new GLTFLoader();loader.loadAsync=(url)=>load(url.split('/').at(-1));
 let fixtures=[];
 const actors=await createCityPedestrians(scene,'medium',()=>surface.userData.dynamicSourceDebris?.()??fixtures,()=>[],loader);
 const original=actors.stats().agents,a=original[0],id=a.id,c=a.position,cam=new T.PerspectiveCamera(60,16/9,.1,150);
 cam.position.set(c[0]-2,c[1]+2,c[2]+3);const player=v(110,0,110);
 assert.equal(actors.raycast(v(c[0],c[1]+.8,c[2]-3),v(0,0,1),6),undefined);
 const disabled=actors.damage({kind:'direct',targetId:id,point:{x:c[0],y:c[1]+.8,z:c[2]},strength:1,sequence:'disabled'});
 assert.equal(disabled.hits.length,0);
 actors.setDamageEnabled(true);
 const hit=actors.raycast(v(c[0],c[1]+.8,c[2]-3),v(0,0,1),6);assert.equal(hit.id,id);
 const immediate=actors.damage({kind:'direct',targetId:id,point:hit.point,strength:.30,sequence:'wrapper-direct'});
 assert.equal(immediate.hits.length,1);assert.deepEqual(actors.drainDamageEvents(),[]);
 actors.reset();
 // Real imported destruction solver: two actual source meshes dropped, one
 // physically passes the original actor query hull, one offset 2m control.
 const mat=new T.MeshStandardMaterial({color:0x888888});
 function prop(name,x){const m=new T.Mesh(new T.BoxGeometry(.52,.52,.52),mat);m.name=name;m.position.set(x,c[1]+3.25,c[2]);scene.add(m);return m}
 const directProp=prop('source actual panel one',c[0]),offsetProp=prop('source offset panel control',c[0]+2.1);
 const d=await createImportedDestruction(scene,{objects:[directProp,offsetProp],collisionSurface:surface,groundY:0,maxDynamic:8,sandbox:true,feel:true});
 try{
   assert.ok(d.blast(directProp.position.clone(),.85,18,v(0,-1,0))>0);
   assert.ok(d.blast(offsetProp.position.clone(),.85,18,v(0,-1,0))>0);
   const events=[];for(let i=0;i<160;i++){d.update(1/60);actors.step(1/60,player);events.push(...actors.drainDamageEvents());}
   assert.ok(events.some(e=>e.kind==='debris'&&e.id===id&&e.sourceId),'actual moving solver body missed actor');
   assert.ok(events.every(e=>e.id===id));
   assert.equal(new Set(events.map(e=>e.sourceId)).size,1,'offset source incorrectly damaged walker');
   assert.ok(actors.damageStats().people.find(p=>p.id===id).hp<100);
   assert.deepEqual(actors.drainDamageEvents(),[]);
   console.log('Actual source body contact',JSON.stringify({events,damage:actors.damageStats().people.find(p=>p.id===id)}));
 }finally{d.dispose()}
 actors.reset();
 for(let i=0;i<3;i++){
  const h=actors.raycast(v(c[0],c[1]+.8,c[2]-3),v(0,0,1),6);assert.equal(h.id,id);
  actors.damage({kind:'direct',targetId:id,point:h.point,strength:1,sequence:'down-'+i});
 }
 for(let i=0;i<48;i++){actors.step(1/60,player);actors.render(cam,v(c[0],c[1],c[2]+3),1/60);}
 const body=actors.navigationBodies().find(x=>x.id===id),actual=measuredWorldBox(scene.getObjectByName(id));
 console.log('Actual downed source hull',actual.min.toArray(),actual.max.toArray(),'nav',body.position.toArray(),body.half.toArray());assert.ok(actual.max.y-actual.min.y<.60&&body.half.y<.29);
 assert.ok(Math.abs(actual.min.y-c[1])<.025);
 assert.equal(actors.damageStats().people.find(p=>p.id===id).state,'defeated');
 actors.reset();assert.ok(actors.damageStats().people.every(p=>p.hp===100&&p.state==='normal'));
 assert.deepEqual(actors.stats().agents.map(a=>a.id),original.map(a=>a.id));
});



test('Existing route safety remains with a persistent downed visible body; nearby walkers avoid its low hull',()=>{
 const sim=createPedestrianSimulation(route),a=sim.people[0];
 for(let i=0;i<3;i++)sim.damage(direct(a,sim,'persistent'+i,1));
 let overlap=0,near=Infinity,approaches=0,reasons=0;
 for(let i=0;i<4800;i++){
  sim.step(1/60);
  if(i<40||i%6)continue;
  const fallen=pedestrianPose(a,sim.clock()).bounds;
  for(const b of sim.people){if(b===a)continue;
   const gap=Math.hypot(a.x-b.x,a.z-b.z);near=Math.min(near,gap);if(gap<2.5)approaches++;
   if(cityBoundsOverlap(fallen,pedestrianPose(b,sim.clock()).bounds))overlap++;
   if(b.reason==='pedestrian')reasons++;
  }
 }
 assert.equal(overlap,0);assert.ok(approaches>0&&reasons>0);assert.ok(a.hp===0&&a.travel===0);
 console.log('Fallen-body actual sidewalk avoidance',JSON.stringify({near,approaches,reasons,overlap}));
});

