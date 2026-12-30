import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createDistanceGait} from '../src/player.ts';

// CPU-only linear skinning audit of the actual supplied GLB, no images or
// renderer. Counts triangle-edge observations (shared edges can repeat).
const b=fs.readFileSync(new URL('../public/assets/character/doom.glb',import.meta.url));
const h=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+h)),bin=b.subarray(28+h);
const nodes=j.nodes.map(x=>{const o=new T.Object3D();o.name=x.name??'';
 if(x.matrix)new T.Matrix4().fromArray(x.matrix).decompose(o.position,o.quaternion,o.scale);
 else{o.position.fromArray(x.translation??[0,0,0]);o.quaternion.fromArray(x.rotation??[0,0,0,1]);o.scale.fromArray(x.scale??[1,1,1]);}
 return o;});
for(let i=0;i<j.nodes.length;i++)for(const k of j.nodes[i].children??[])nodes[i].add(nodes[k]);
const art=new T.Group(),model=new T.Group();art.add(model);for(const k of j.scenes[0].nodes)model.add(nodes[k]);
const access=id=>{
 const a=j.accessors[id],v=j.bufferViews[a.bufferView],n={SCALAR:1,VEC3:3,VEC4:4,MAT4:16}[a.type],sz={5123:2,5125:4,5126:4}[a.componentType];
 const read={5123:'readUInt16LE',5125:'readUInt32LE',5126:'readFloatLE'}[a.componentType],out=new Float64Array(a.count*n);
 const start=(v.byteOffset??0)+(a.byteOffset??0),step=v.byteStride??n*sz;
 for(let i=0;i<a.count;i++)for(let k=0;k<n;k++)out[i*n+k]=bin[read](start+i*step+k*sz);return out;
};
const skin=j.skins[0],ibm=access(skin.inverseBindMatrices),inverse=skin.joints.map((x,i)=>new T.Matrix4().fromArray(ibm,i*16)),bones=skin.joints.map(n=>nodes[n]),M=bones.map(()=>new T.Matrix4());
const gait=createDistanceGait(art,model);assert(gait);
const leg=new Set(bones.map((o,i)=>/Left(?:UpLeg|Leg|Foot|ToeBase)_|Right(?:UpLeg|Leg|Foot|ToeBase)_/.test(o.name)?i:-1).filter(i=>i>=0));
const pieces=j.nodes.filter(x=>x.skin===0).flatMap(n=>j.meshes[n.mesh].primitives.map(p=>({name:n.name,pos:access(p.attributes.POSITION),w:access(p.attributes.WEIGHTS_0),joint:access(p.attributes.JOINTS_0),indices:access(p.indices)})));
for(const p of pieces){p.affected=new Uint8Array(p.pos.length/3);for(let i=0;i<p.affected.length;i++)for(let k=0;k<4;k++)if(leg.has(p.joint[i*4+k])&&p.w[i*4+k]>.05)p.affected[i]=1;}
function skinWorld(){
 art.updateWorldMatrix(true,true);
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
const rest=skinWorld(),clip=j.animations.find(a=>a.name==='Run');
const tracks=clip.channels.map(c=>{const s=clip.samplers[c.sampler];return new T.QuaternionKeyframeTrack(nodes[c.target.node].uuid+'.quaternion',access(s.input),access(s.output))});
const mixer=new T.AnimationMixer(model),action=mixer.clipAction(new T.AnimationClip('Run',-1,tracks));action.play();action.timeScale=0;
const len=(arr,i,k)=>Math.hypot(arr[i*3]-arr[k*3],arr[i*3+1]-arr[k*3+1],arr[i*3+2]-arr[k*3+2]);
const measure=(pose)=>{
 let allSevere=0,legSevere=0,legWorstRatio=0,legMaxExtension=0;
 for(let k=0;k<pieces.length;k++){
  const p=pieces[k],a=rest[k],b=pose[k];
  for(let f=0;f<p.indices.length;f+=3)for(let t=0;t<3;t++){
   const i=p.indices[f+t],m=p.indices[f+((t+1)%3)],l0=len(a,i,m),l1=len(b,i,m);
   if(l0<.001)continue;
   const ratio=l1/l0,extension=l1-l0,severe=ratio>3&&extension>.02;
   if(severe)allSevere++;
   if(!p.affected[i]&&!p.affected[m])continue;
   if(severe)legSevere++;
   if(extension>.01)legWorstRatio=Math.max(legWorstRatio,ratio);
   legMaxExtension=Math.max(legMaxExtension,extension);
  }
 }return {allSevere,legSevere,legWorstRatio,legMaxExtension};
};
const results={};
for(const [name,stride,lift,sink] of [['legacy',0,0,0],['feelRun',1.6,.15,.105],['feelSprint',1.7,.16,.130]]){
 const stats={allSevere:0,legSevere:0,legWorstRatio:0,legMaxExtension:0};
 for(let i=0;i<10;i++){
  const phase=i/10;action.time=phase*action.getClip().duration;art.position.y=0;mixer.update(0);
  if(stride){const drop=sink+.035*Math.abs(Math.sin(phase*Math.PI*2));art.position.y=-drop;gait.apply(phase,stride,lift,1,drop);}
  const r=measure(skinWorld());stats.allSevere+=r.allSevere;stats.legSevere+=r.legSevere;stats.legWorstRatio=Math.max(stats.legWorstRatio,r.legWorstRatio);stats.legMaxExtension=Math.max(stats.legMaxExtension,r.legMaxExtension);
 }results[name]=stats;
 assert(Number.isFinite(stats.legWorstRatio));
}
assert(results.feelRun.legSevere<=results.legacy.legSevere,'walking leg-edge stress regressed');
assert(results.feelSprint.legSevere<=results.legacy.legSevere,'sprint leg-edge stress regressed');
console.log(JSON.stringify({actualGLB:true,skinnedMeshes:pieces.length,posesPerVariant:10,severeThreshold:'>3x edge length and >2cm extension from supplied rest pose (>1mm rest edge)',results,
 limitation:'Stock skin already has severe edge extensions. This pass reduces sampled leg-influenced edge counts but does not repair all original weights or guarantee every vertex/pose.'},null,2));
