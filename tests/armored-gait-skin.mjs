import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createDistanceGait,createWorldMotionLayer,createArmorWalkClip,createArmoredContactGait,sampleArmoredGait,ARMORED_GROUND,DOOM_CAST_PROFILES} from '../src/player.ts';

// CPU-only linear skinning audit of the actual supplied GLB, no images or
// renderer. Counts triangle-edge observations (shared edges can repeat).
const b=fs.readFileSync(new URL('../public/assets/character/doom.glb',import.meta.url));
const h=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+h)),bin=b.subarray(28+h);
const nodes=j.nodes.map(x=>{const o=new T.Object3D();o.name=x.name??'';
 if(x.matrix)new T.Matrix4().fromArray(x.matrix).decompose(o.position,o.quaternion,o.scale);
 else{o.position.fromArray(x.translation??[0,0,0]);o.quaternion.fromArray(x.rotation??[0,0,0,1]);o.scale.fromArray(x.scale??[1,1,1]);}
 return o;});
for(let i=0;i<j.nodes.length;i++)for(const k of j.nodes[i].children??[])nodes[i].add(nodes[k]);
const actor=new T.Group(),art=new T.Group(),model=new T.Group();actor.add(art);art.add(model);for(const k of j.scenes[0].nodes)model.add(nodes[k]);
const access=id=>{
 const a=j.accessors[id],v=j.bufferViews[a.bufferView],n={SCALAR:1,VEC3:3,VEC4:4,MAT4:16}[a.type],sz={5123:2,5125:4,5126:4}[a.componentType];
 const read={5123:'readUInt16LE',5125:'readUInt32LE',5126:'readFloatLE'}[a.componentType],out=new Float64Array(a.count*n);
 const start=(v.byteOffset??0)+(a.byteOffset??0),step=v.byteStride??n*sz;
 for(let i=0;i<a.count;i++)for(let k=0;k<n;k++)out[i*n+k]=bin[read](start+i*step+k*sz);return out;
};
const skin=j.skins[0],ibm=access(skin.inverseBindMatrices),inverse=skin.joints.map((x,i)=>new T.Matrix4().fromArray(ibm,i*16)),bones=skin.joints.map(n=>nodes[n]),M=bones.map(()=>new T.Matrix4());
const gait=createDistanceGait(art,model);assert(gait);
const leg=new Set(bones.map((o,i)=>/Left(?:UpLeg|Leg|Foot|ToeBase)_|Right(?:UpLeg|Leg|Foot|ToeBase)_/.test(o.name)?i:-1).filter(i=>i>=0));
const arm=new Set(bones.map((o,i)=>/(?:Left|Right)(?:Arm|ForeArm|Hand|Shoulder)_/.test(o.name)?i:-1).filter(i=>i>=0));
const pieces=j.nodes.filter(x=>x.skin===0).flatMap(n=>j.meshes[n.mesh].primitives.map(p=>({name:n.name,pos:access(p.attributes.POSITION),w:access(p.attributes.WEIGHTS_0),joint:access(p.attributes.JOINTS_0),indices:access(p.indices)})));
for(const p of pieces){p.affected=new Uint8Array(p.pos.length/3);p.arm=new Uint8Array(p.pos.length/3);for(let i=0;i<p.affected.length;i++)for(let k=0;k<4;k++){if(p.w[i*4+k]>.05){if(leg.has(p.joint[i*4+k]))p.affected[i]=1;if(arm.has(p.joint[i*4+k]))p.arm[i]=1;}}}
function skinWorld(){
 actor.updateWorldMatrix(true,true);
 for(let i=0;i<bones.length;i++)M[i].multiplyMatrices(bones[i].matrixWorld,inverse[i]);
 return pieces.map(p=>{const out=new Float64Array(p.pos.length);
  for(let i=0;i<p.pos.length/3;i++){
   const x=p.pos[i*3],y=p.pos[i*3+1],z=p.pos[i*3+2];let ox=0,oy=0,oz=0;
   for(let k=0;k<4;k++){const wi=p.w[i*4+k];if(!wi)continue;const a=M[p.joint[i*4+k]].elements;
    ox+=wi*(a[0]*x+a[4]*y+a[8]*z+a[12]);oy+=wi*(a[1]*x+a[5]*y+a[9]*z+a[13]);oz+=wi*(a[2]*x+a[6]*y+a[10]*z+a[14]);}
   out[i*3]=ox;out[i*3+1]=oy;out[i*3+2]=oz;
  }return out;
 });
}

const rest=skinWorld(),local=nodes.map(o=>({p:o.position.clone(),s:o.scale.clone()}));
const clips=Object.fromEntries(j.animations.map(c=>[c.name,new T.AnimationClip(c.name,-1,c.channels.map(ch=>{
 const sm=c.samplers[ch.sampler];return new T.QuaternionKeyframeTrack(nodes[ch.target.node].uuid+'.quaternion',access(sm.input),access(sm.output));
}))]));
const layer=createWorldMotionLayer(art,model,clips.Cast);assert(layer&&layer.masked===10);
const mixer=new T.AnimationMixer(model);let active;
const pose=(name,t)=>{layer.restore();active?.stop();art.position.y=0;active=mixer.clipAction(clips[name]);active.play();active.timeScale=0;active.time=t*clips[name].duration;mixer.update(0);layer.capture();};
const len=(arr,i,k)=>Math.hypot(arr[i*3]-arr[k*3],arr[i*3+1]-arr[k*3+1],arr[i*3+2]-arr[k*3+2]);
const measure=()=>{
 const skin=skinWorld();let all=0,legs=0,arms=0,armExtension=0,legExtension=0,veryLarge=0,maxLengthDelta=0,legWorst=null;
 for(let k=0;k<pieces.length;k++){
  const p=pieces[k],a=rest[k],b=skin[k];
  for(let f=0;f<p.indices.length;f+=3)for(let t=0;t<3;t++){
   const i=p.indices[f+t],m=p.indices[f+((t+1)%3)],l0=len(a,i,m),l1=len(b,i,m);
   if(l0<.001)continue;
   const ext=l1-l0,ratio=l1/l0,severe=ext>.02&&ratio>3;
   if(severe)all++;if(ext>.07&&ratio>4)veryLarge++;
   if(p.affected[i]||p.affected[m]){if(severe)legs++;if(ext>legExtension){legExtension=ext;legWorst={mesh:p.name,rest:l0,posed:l1,ratio,vertices:[i,m],weights:[i,m].map(v=>Array.from({length:4},(_,k)=>[bones[p.joint[v*4+k]].name,p.w[v*4+k]]))};}}
   if(p.arm[i]||p.arm[m]){if(severe)arms++;armExtension=Math.max(armExtension,ext);}
  }
 }
 for(let k=0;k<nodes.length;k++){
   assert(nodes[k].position.distanceTo(local[k].p)<1e-8,'joint translation changed');
   assert(nodes[k].scale.distanceTo(local[k].s)<1e-8,'joint scale changed');
   assert(nodes[k].quaternion.toArray().every(Number.isFinite),'nonfinite quaternion');
 }
 for(const ch of gait.chains){
   const a=ch.upper.getWorldPosition(new T.Vector3()),b=ch.knee.getWorldPosition(new T.Vector3()),c=ch.ankle.getWorldPosition(new T.Vector3());
   maxLengthDelta=Math.max(maxLengthDelta,Math.abs(a.distanceTo(b)-ch.upperLength),Math.abs(b.distanceTo(c)-ch.lowerLength));
 }
 assert(maxLengthDelta<.0001);
 return {all,legs,arms,armExtension,legExtension,veryLarge,maxLengthDelta,legWorst};
};

const walk=createArmorWalkClip(clips.Idle,clips.Run);assert(walk&&walk.tracks.length>40);
clips.ArmorWalk=walk;
const toe=['Left','Right'].map(side=>nodes.find(o=>o.name.includes(side+'ToeBase_')));
const flat=(x,z)=>0;
const scenarios=[
 {name:'walk',speed:ARMORED_GROUND.walkSpeed,stride:ARMORED_GROUND.walkStride,duty:ARMORED_GROUND.walkDuty,lift:ARMORED_GROUND.walkLift,floor:flat,base:'ArmorWalk',dir:i=>i<160?new T.Vector3(0,0,1):new T.Vector3()},
 {name:'run',speed:ARMORED_GROUND.runSpeed,stride:ARMORED_GROUND.runStride,duty:ARMORED_GROUND.runDuty,lift:ARMORED_GROUND.runLift,floor:flat,base:'Run',dir:i=>i<160?new T.Vector3(0,0,1):new T.Vector3()},
 {name:'turnReverse',speed:ARMORED_GROUND.walkSpeed,stride:ARMORED_GROUND.walkStride,duty:ARMORED_GROUND.walkDuty,lift:ARMORED_GROUND.walkLift,floor:flat,base:'ArmorWalk',dir:i=>i<60?new T.Vector3(0,0,1):i<110?new T.Vector3(1,0,0):i<160?new T.Vector3(-1,0,0):new T.Vector3()},
 {name:'curb',speed:ARMORED_GROUND.walkSpeed,stride:ARMORED_GROUND.walkStride,duty:ARMORED_GROUND.walkDuty,lift:ARMORED_GROUND.walkLift,floor:(x,z)=>z>1.0?.1524:0,base:'ArmorWalk',dir:i=>i<160?new T.Vector3(0,0,1):new T.Vector3()},
 {name:'heldBind',speed:ARMORED_GROUND.walkSpeed,stride:ARMORED_GROUND.walkStride,duty:ARMORED_GROUND.walkDuty,lift:ARMORED_GROUND.walkLift,floor:(x,z)=>Math.min(.30,Math.max(-.30,z*.10)),base:'ArmorWalk',cast:true,dir:i=>i<90?new T.Vector3(0,0,1):i<160?new T.Vector3(1,0,0):new T.Vector3()},
];
let baseline={};
for(const name of ['Idle','Run','Fly','Cast']){baseline[name]=[];for(const t of [0,.25,.38,.5,.65,.85]){pose(name,t);baseline[name].push(measure());}}
const results={};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),dt=1/60;
for(const c of scenarios){
 layer.restore();actor.position.set(0,.022,0);actor.rotation.y=0;art.position.y=0;const contact=createArmoredContactGait(art,gait,(x,z)=>c.floor(x,z));
 let phase=0,yaw=0,prevToe=null,prevAnkles=null,prevPlanted=null,rootSpeed=new T.Vector3();
 const report={steps:0,plantedSamples:0,doubleSupportFrames:0,maxToeSlidePerFrame:0,maxAnkleSlidePerFrame:0,maxAnchorError:0,skinWorst:{all:0,legs:0,arms:0,armExtension:0,legExtension:0,veryLarge:0,maxLengthDelta:0},jointsUnchanged:true};
 for(let i=0;i<215;i++){
  const wanted=c.dir(i).multiplyScalar(c.speed),dv=wanted.clone().sub(rootSpeed);
  rootSpeed.add(dv.clampLength(0,(wanted.lengthSq()>.001?12:22)*dt));
  actor.position.addScaledVector(rootSpeed,dt);actor.position.y=c.floor(actor.position.x,actor.position.z)+.022;
  const move=rootSpeed.length()>.18;if(move){phase+=rootSpeed.length()*dt/c.stride;const target=Math.atan2(rootSpeed.x,rootSpeed.z);yaw=wrap(yaw+T.MathUtils.clamp(wrap(target-yaw)*(1-Math.exp(-16*dt)),-8.8*dt,8.8*dt))}
  actor.rotation.y=yaw;
  pose(move?c.base:'Idle',phase%1);art.position.y=move?-(.102+(c.name==='run'?.038:0)+(c.name==='run'?.030:.016)*Math.cos(phase*Math.PI*4)):0;
  const strikes=contact.update({root:actor.position,yaw,direction:rootSpeed,speed:rootSpeed.length(),cycle:phase,stride:c.stride,lift:c.lift,duty:c.duty,dt,moving:move,mode:move?(c.name==='run'?'run':'walk'):'stop'});
  if(c.cast)layer.apply({locomotion:move?'ground':'idle',airTime:0,vertical:0,landWeight:0,castState:'hold',castProfile:'mystic-bind',castWeight:1,castPhase:DOOM_CAST_PROFILES['mystic-bind'].hold,aimTwist:.1,aimPitch:-.025,moving:move});
  const stats=contact.stats(),ankles=gait.chains.map(l=>l.ankle.getWorldPosition(new T.Vector3())),toes=toe.map(b=>b.getWorldPosition(new T.Vector3()));
  report.steps+=strikes.length;
  if(move&&stats.stance.every(Boolean))report.doubleSupportFrames++;
  for(let k=0;k<2;k++)if(stats.stance[k]){
    report.plantedSamples++;report.maxAnchorError=Math.max(report.maxAnchorError,ankles[k].distanceTo(new T.Vector3(...stats.footAnchors[k])));
    if(prevPlanted?.[k]){report.maxToeSlidePerFrame=Math.max(report.maxToeSlidePerFrame,toes[k].distanceTo(prevToe[k]));report.maxAnkleSlidePerFrame=Math.max(report.maxAnkleSlidePerFrame,ankles[k].distanceTo(prevAnkles[k]));}
  }
  prevToe=toes;prevAnkles=ankles;prevPlanted=stats.stance;
  if(i%9===0||i===59||i===60||i===110||i===161||i===214){const m=measure();if(m.legExtension>=report.skinWorst.legExtension)report.worstLeg={frame:i,phase:phase%1,mode:move?c.base:'idle',detail:m.legWorst,pose:contact.stats()};for(const k of Object.keys(report.skinWorst))report.skinWorst[k]=Math.max(report.skinWorst[k],m[k]);}
 }
 report.final=contact.stats();results[c.name]=report;
 assert(report.plantedSamples>180,'too few true reachable support samples '+c.name);
 assert(report.maxAnchorError<.025,'anchor error inconsistent '+c.name);
 assert(report.skinWorst.maxLengthDelta<.0001,'rig length regression');
}
assert.equal(sampleArmoredGait(.54,1.55,.075,.62).stance,true);
assert.equal(sampleArmoredGait(.64,1.55,.075,.62).stance,false);
const out={actualGLB:true,derivedWalkTracks:walk.tracks.length,walkSpeed:ARMORED_GROUND.walkSpeed,runSpeed:ARMORED_GROUND.runSpeed,walkDuty:ARMORED_GROUND.walkDuty,runDuty:ARMORED_GROUND.runDuty,baseline,results,
 limitation:'Controlled CPU poses using actual source skin, deterministic flat/curb/slope support function and movement trajectory; independent browser contact QA required for actual collider route.'};
fs.writeFileSync('docs/character/armored-gait-skin-test.json',JSON.stringify(out,null,2));
console.log(JSON.stringify({walkTracks:walk.tracks.length,results:Object.fromEntries(Object.entries(results).map(([k,r])=>[k,{steps:r.steps,plantSamples:r.plantedSamples,doubleSupport:r.doubleSupportFrames,maxToeSlide:r.maxToeSlidePerFrame,maxAnchor:r.maxAnchorError,skin:r.skinWorst}]))},null,2));
