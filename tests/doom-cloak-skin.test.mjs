import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createDoomCloakMotion} from '../src/doom-cloak-motion.ts';
import {createWorldMotionLayer,DOOM_CAST_PROFILES} from '../src/player.ts';

// Compare identical original GLB source poses with/without the additive
// cloak. No renderer, geometry replacement, reskinning or authored asset edits.
const b=fs.readFileSync(new URL('../public/assets/character/doom.glb',import.meta.url)),h=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+h)),bin=b.subarray(28+h);
const nodes=j.nodes.map(x=>{const o=new T.Object3D();o.name=T.PropertyBinding.sanitizeNodeName(x.name??'');if(x.matrix)new T.Matrix4().fromArray(x.matrix).decompose(o.position,o.quaternion,o.scale);else{o.position.fromArray(x.translation??[0,0,0]);o.quaternion.fromArray(x.rotation??[0,0,0,1]);o.scale.fromArray(x.scale??[1,1,1]);}return o;});
for(let i=0;i<j.nodes.length;i++)for(const k of j.nodes[i].children??[])nodes[i].add(nodes[k]);
const actor=new T.Group(),art=new T.Group(),model=new T.Group();actor.add(art);art.add(model);for(const k of j.scenes[0].nodes)model.add(nodes[k]);
const access=id=>{const a=j.accessors[id],v=j.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type],sz={5126:4,5123:2,5125:4,5121:1}[a.componentType],m={5126:'readFloatLE',5123:'readUInt16LE',5125:'readUInt32LE',5121:'readUInt8'}[a.componentType],out=new Float64Array(a.count*n),start=(v.byteOffset??0)+(a.byteOffset??0),step=v.byteStride??n*sz;for(let i=0;i<a.count;i++)for(let k=0;k<n;k++)out[i*n+k]=bin[m](start+i*step+k*sz);return out;};
const skin=j.skins[0],ibm=access(skin.inverseBindMatrices),inverse=skin.joints.map((_,i)=>new T.Matrix4().fromArray(ibm,i*16)),bones=skin.joints.map(i=>nodes[i]),mat=bones.map(()=>new T.Matrix4());
const cloakBone=new Set(bones.map((o,i)=>/^Cloak(?:[._]|\d{3}_|$)/i.test(o.name)?i:-1).filter(x=>x>=0));
const pieces=j.nodes.filter(x=>x.skin===0).flatMap(n=>j.meshes[n.mesh].primitives.map(p=>({name:n.name,pos:access(p.attributes.POSITION),w:access(p.attributes.WEIGHTS_0),joint:access(p.attributes.JOINTS_0),indices:access(p.indices)})));
const cape=pieces.find(p=>p.name==='Object_165');assert(cape);cape.weights=Float32Array.from({length:cape.pos.length/3},(_,i)=>{let w=0;for(let k=0;k<4;k++)if(cloakBone.has(cape.joint[i*4+k]))w+=cape.w[i*4+k];return w});
assert(pieces.filter(p=>p!==cape).every(p=>!p.joint.some((v,i)=>p.w[i]>.025&&cloakBone.has(v))));
const updateSkin=()=>{art.updateWorldMatrix(true,true);for(let i=0;i<bones.length;i++)mat[i].multiplyMatrices(bones[i].matrixWorld,inverse[i])};
function skinPiece(p){const out=new Float64Array(p.pos.length);for(let i=0;i<p.pos.length/3;i++){
 const x=p.pos[i*3],y=p.pos[i*3+1],z=p.pos[i*3+2];let ox=0,oy=0,oz=0;
 for(let k=0;k<4;k++){const wi=p.w[i*4+k];if(!wi)continue;const a=mat[p.joint[i*4+k]].elements;ox+=wi*(a[0]*x+a[4]*y+a[8]*z+a[12]);oy+=wi*(a[1]*x+a[5]*y+a[9]*z+a[13]);oz+=wi*(a[2]*x+a[6]*y+a[10]*z+a[14]);}out[i*3]=ox;out[i*3+1]=oy;out[i*3+2]=oz;
 }return out;}
updateSkin();const rest=skinPiece(cape),local=nodes.map(o=>({p:o.position.clone(),s:o.scale.clone()}));
const clips=Object.fromEntries(j.animations.map(c=>[c.name,new T.AnimationClip(c.name,-1,c.channels.map(ch=>{const sm=c.samplers[ch.sampler];return new T.QuaternionKeyframeTrack(nodes[ch.target.node].uuid+'.quaternion',access(sm.input),access(sm.output))}))]));
const layer=createDoomCloakMotion(art,model);assert(layer&&layer.stats().chains===4&&layer.stats().controlledLinks===16);
const bodyLayer=createWorldMotionLayer(art,model,clips.Cast);assert(bodyLayer&&bodyLayer.masked===10);
const controlled=new Set(layer.strands.flatMap(s=>s.links)),mixer=new T.AnimationMixer(model),right=nodes.find(o=>/RightHand_/.test(o.name)),left=nodes.find(o=>/LeftHand_/.test(o.name));
let active,activeName;
const v=new T.Vector3(),v0=new T.Vector3(),q=new T.Quaternion(),inv=new T.Matrix4(),vec=new T.Vector3(),vec2=new T.Vector3();
function sampleClip(name,t,immediate=false){bodyLayer.restore();layer.restore();if(name!==activeName){if(active)active.fadeOut(.16);active=mixer.clipAction(clips[name]);active.reset().setEffectiveWeight(1).setEffectiveTimeScale(0).fadeIn(immediate?0:.16).play();activeName=name}active.time=(t%1)*clips[name].duration;mixer.update(immediate?0:1/60);bodyLayer.capture();updateSkin();layer.capture();}
const edges=[];for(let k=0;k<cape.indices.length;k+=3)for(let m=0;m<3;m++){const a=cape.indices[k+m],z=cape.indices[k+(m+1)%3];if(Math.max(cape.weights[a],cape.weights[z])>.025){const l=Math.hypot(rest[a*3]-rest[z*3],rest[a*3+1]-rest[z*3+1],rest[a*3+2]-rest[z*3+2]);if(l>.001)edges.push([a*3,z*3,l]);}}
const data={frames:0,maxAddedEdge:0,maxRelativeEdge:0,maxNewSevere:0,maxVeryLargeAdded:0,maxFrameDelta:0,maxLinkDelta:0,maxNonCape:0,maxNewNearBody:0,maxNewHandNear:0,stage:{}};
const dist=(a,x,z)=>Math.hypot(a[x]-a[z],a[x+1]-a[z+1],a[x+2]-a[z+2]);
const position=o=>o.getWorldPosition(new T.Vector3());
function back(){art.getWorldQuaternion(q).invert();return layer.strands.reduce((z,s)=>z-v.subVectors(position(s.chain[6]),position(s.chain[1])).applyQuaternion(q).z,0)/4}
const hash=(x,y,z)=>x+','+y+','+z;const radius=.045,cell=.045;const handBones=new Set(bones.map((o,i)=>/Hand|ForeArm/i.test(o.name)?i:-1).filter(i=>i>=0));
function bodyProbe(base,after){
 const grid=new Map();for(const piece of pieces.filter(p=>p!==cape)){const a=skinPiece(piece);for(let i=0;i<a.length;i+=3){const x=a[i],y=a[i+1],z=a[i+2],k=hash(Math.floor(x/cell),Math.floor(y/cell),Math.floor(z/cell));if(!grid.has(k))grid.set(k,[]);const hand=[0,1,2,3].some(c=>piece.w[(i/3)*4+c]>.12&&handBones.has(piece.joint[(i/3)*4+c]));grid.get(k).push([x,y,z,hand])}}
 function near(arr,i,threshold,handOnly=false){const x=arr[i],y=arr[i+1],z=arr[i+2],cx=Math.floor(x/cell),cy=Math.floor(y/cell),cz=Math.floor(z/cell),s=threshold**2;for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++)for(const p of grid.get(hash(cx+dx,cy+dy,cz+dz))??[]){if((!handOnly||p[3])&&(p[0]-x)**2+(p[1]-y)**2+(p[2]-z)**2<s)return true}return false;}
 let gained=0,baseNear=0,afterNear=0,newHandNear=0;for(let i=0;i<base.length;i+=3)if(cape.weights[i/3]>.8){const old=near(base,i,.012),fresh=near(after,i,.012);if(old)baseNear++;if(fresh)afterNear++;if(fresh&&!near(base,i,radius)){gained++;if(near(after,i,.012,true))newHandNear++;}}
 return {gained,baseNear,afterNear,newHandNear};
}
let priorOffset=null;
const DT=1/60;function stage(name,n,f){
 const s={samples:0,maxAddedEdge:0,maxRelativeEdge:0,maxNewSevere:0,maxVeryLargeAdded:0,maxFrameDelta:0,maxLinkDelta:0,maxNonCape:0,maxNewNearBody:0,maxNewHandNear:0,contactSamples:[],avgBackBaseline:0,avgBackActual:0,maxBend:0,maxWave:0};
 for(let i=0;i<n;i++){
  const z=f(i/n,i);actor.rotation.y=z.yaw??0;art.rotation.set(z.pitch??0,0,z.bank??0);
  sampleClip(z.clip,z.phase??i/60/(clips[z.clip].duration));
  const profile=z.profile??'mystic-bolt';
  if(z.casting){bodyLayer.apply({locomotion:z.flying?'flight':z.velocity.lengthSq()>.5?'ground':'idle',airTime:.8,vertical:z.velocity.y,landWeight:0,castState:'hold',castProfile:profile,castWeight:1,castPhase:DOOM_CAST_PROFILES[profile].hold,aimTwist:.1,aimPitch:z.aimPitch??-.45,moving:z.velocity.lengthSq()>.25});updateSkin();}
  const base=skinPiece(cape),beforeBack=back(),baseQuats=nodes.map(o=>o.quaternion.clone()),jointLengths=layer.strands.flatMap(s=>s.chain.slice(0,-1).map((o,i)=>position(o).distanceTo(position(s.chain[i+1])))),hands=[position(right),position(left)];
  layer.apply({velocity:z.velocity,flying:z.flying,grounded:z.grounded,casting:z.casting??false,bank:z.bank??0,turnRate:z.turnRate??0,dt:DT});
  updateSkin();const after=skinPiece(cape),diag=layer.stats();let severe=0,veryLarge=0;
  for(const [a,b,l] of edges){const old=dist(base,a,b),now=dist(after,a,b);s.maxAddedEdge=Math.max(s.maxAddedEdge,now-old);if(old>.004)s.maxRelativeEdge=Math.max(s.maxRelativeEdge,now/old);if(now-l>.02&&now/l>3&&!(old-l>.02&&old/l>3))severe++;if(now-l>.07&&now/l>4&&!(old-l>.07&&old/l>4))veryLarge++}
  s.maxNewSevere=Math.max(s.maxNewSevere,severe);s.maxVeryLargeAdded=Math.max(s.maxVeryLargeAdded,veryLarge);
  let link=0;for(const strand of layer.strands)for(let k=0;k<8;k++)s.maxLinkDelta=Math.max(s.maxLinkDelta,Math.abs(position(strand.chain[k]).distanceTo(position(strand.chain[k+1]))-jointLengths[link++]));
  for(let k=0;k<nodes.length;k++){
   assert(nodes[k].position.distanceTo(local[k].p)<1e-8,'translation changed');
   assert(nodes[k].scale.distanceTo(local[k].s)<1e-8,'scale changed');
   if(!controlled.has(nodes[k]))s.maxNonCape=Math.max(s.maxNonCape,Math.max(...nodes[k].quaternion.toArray().map((x,i)=>Math.abs(x-baseQuats[k].toArray()[i]))));
  }
  assert(position(right).distanceTo(hands[0])<1e-6&&position(left).distanceTo(hands[1])<1e-6,'wrist moved');
  // Compare additive vertex displacement in art-local coordinates across
  // frames, so actor translation/turn and existing source pose don't fake strain.
  art.getWorldQuaternion(q).invert();
  const offsets=new Float64Array(base.length);
  for(let i=0;i<base.length;i+=3){vec.set(after[i]-base[i],after[i+1]-base[i+1],after[i+2]-base[i+2]).applyQuaternion(q);offsets[i]=vec.x;offsets[i+1]=vec.y;offsets[i+2]=vec.z;if(priorOffset)s.maxFrameDelta=Math.max(s.maxFrameDelta,Math.hypot(vec.x-priorOffset[i],vec.y-priorOffset[i+1],vec.z-priorOffset[i+2]))}
  priorOffset=offsets;
  if(i===n-1||i===Math.floor(n/2)){const probe=bodyProbe(base,after);s.maxNewNearBody=Math.max(s.maxNewNearBody,probe.gained);s.maxNewHandNear=Math.max(s.maxNewHandNear,probe.newHandNear);s.contactSamples.push(probe);}
  s.avgBackBaseline+=beforeBack;s.avgBackActual+=back();s.maxBend=Math.max(s.maxBend,diag.maxBoneBend);s.maxWave=Math.max(s.maxWave,diag.wave);s.samples++;
 }
 s.avgBackBaseline/=s.samples;s.avgBackActual/=s.samples;data.stage[name]=s;data.frames+=s.samples;
 for(const key of ['maxAddedEdge','maxRelativeEdge','maxNewSevere','maxVeryLargeAdded','maxFrameDelta','maxLinkDelta','maxNonCape','maxNewNearBody','maxNewHandNear'])data[key]=Math.max(data[key],s[key]);
}
const vv=(speed,y=0,x=0)=>new T.Vector3(x,y,speed);
stage('idle',36,()=>({clip:'Idle',velocity:vv(0),grounded:true,flying:false}));
stage('armoredRun',46,()=>({clip:'Run',velocity:vv(3.25),grounded:true,flying:false}));
stage('takeoff',34,(u)=>({clip:'Fly',velocity:vv(0,5.75*Math.sin(u*Math.PI/2)),grounded:false,flying:true}));
stage('hover',70,()=>({clip:'Fly',velocity:vv(0),grounded:false,flying:true}));
stage('accelerate',35,u=>({clip:'Fly',velocity:vv(13.6*u),pitch:1.16*u,grounded:false,flying:true}));
stage('boost',80,()=>({clip:'Fly',velocity:vv(13.6),pitch:1.16,grounded:false,flying:true}));
stage('bankingTurn',42,u=>({clip:'Fly',velocity:vv(13.6*Math.cos(u*1.35),0,13.6*Math.sin(u*1.35)),yaw:u*1.10,pitch:1.05,bank:.24*Math.sin(u*Math.PI),turnRate:1.1/(42*DT),grounded:false,flying:true}));
stage('brake',40,u=>({clip:'Fly',velocity:vv(13.6*(1-u)),yaw:1.10*(1-u),pitch:1.05*(1-u),grounded:false,flying:true}));
stage('castStrafe',60,()=>({clip:'Fly',velocity:vv(0,0,8),pitch:.075,bank:.02,grounded:false,flying:true,casting:true}));
stage('hoverBarrier',44,()=>({clip:'Fly',velocity:vv(0),pitch:0,bank:0,grounded:false,flying:true,casting:true,profile:'sorcerous-barrier',aimPitch:0}));
stage('descent',35,u=>({clip:'Fly',velocity:vv(0,-5.75*u),grounded:false,flying:true}));
stage('landing',54,()=>({clip:'Idle',velocity:vv(0),grounded:true,flying:false}));
stage('groundCast',40,()=>({clip:'Idle',velocity:vv(0),grounded:true,flying:false,casting:true,profile:'amplified-sorcery',aimPitch:.24}));
bodyLayer.restore();layer.restore();layer.reset();mixer.stopAllAction();active=null;activeName=null;sampleClip('Idle',0,true);const restQuats=nodes.map(o=>o.quaternion.clone());for(let k=0;k<20;k++){layer.capture();layer.apply({velocity:vv(0),grounded:true,flying:false,casting:false,bank:0,turnRate:0,dt:DT});layer.restore();}
assert(nodes.every((o,k)=>o.quaternion.toArray().every((x,i)=>Math.abs(x-restQuats[k].toArray()[i])<1e-8)),'restore snapshots diverged');
console.log(JSON.stringify(data,null,2));
assert(data.maxLinkDelta<1e-6,'joint length changed');
assert(data.maxNonCape<1e-6,'non-cloak joint rotation changed');
assert(data.maxVeryLargeAdded===0,'new catastrophic weighted edge');
assert(data.maxAddedEdge<.045,'added edge strain exceeds 4.5cm');assert(data.maxNewHandNear===0,'new proximity to hand/forearm');assert(data.maxNewNearBody<20,'excessive new proximity to existing body vertices');
assert(data.maxFrameDelta<.14,'additive pose jumped in a frame');
assert(data.stage.boost.avgBackActual-data.stage.boost.avgBackBaseline>.10,'boost does not trail further back');
