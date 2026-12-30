import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createDistanceGait,createWorldMotionLayer,DOOM_CAST_PROFILES} from '../src/player.ts';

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
const arm=new Set(bones.map((o,i)=>/(?:Left|Right)(?:Arm|ForeArm|Hand|Shoulder)_/.test(o.name)?i:-1).filter(i=>i>=0));
const pieces=j.nodes.filter(x=>x.skin===0).flatMap(n=>j.meshes[n.mesh].primitives.map(p=>({name:n.name,pos:access(p.attributes.POSITION),w:access(p.attributes.WEIGHTS_0),joint:access(p.attributes.JOINTS_0),indices:access(p.indices)})));
for(const p of pieces){p.affected=new Uint8Array(p.pos.length/3);p.arm=new Uint8Array(p.pos.length/3);for(let i=0;i<p.affected.length;i++)for(let k=0;k<4;k++){if(p.w[i*4+k]>.05){if(leg.has(p.joint[i*4+k]))p.affected[i]=1;if(arm.has(p.joint[i*4+k]))p.arm[i]=1;}}}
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

const rest=skinWorld(),local=nodes.map(o=>({p:o.position.clone(),s:o.scale.clone()}));
const clips=Object.fromEntries(j.animations.map(c=>[c.name,new T.AnimationClip(c.name,-1,c.channels.map(ch=>{
 const sm=c.samplers[ch.sampler];return new T.QuaternionKeyframeTrack(nodes[ch.target.node].uuid+'.quaternion',access(sm.input),access(sm.output));
}))]));
const layer=createWorldMotionLayer(art,model,clips.Cast);assert(layer&&layer.masked===10);
const mixer=new T.AnimationMixer(model);let active;
const pose=(name,t)=>{layer.restore();active?.stop();art.position.y=0;active=mixer.clipAction(clips[name]);active.play();active.timeScale=0;active.time=t*clips[name].duration;mixer.update(0);layer.capture();};
const len=(arr,i,k)=>Math.hypot(arr[i*3]-arr[k*3],arr[i*3+1]-arr[k*3+1],arr[i*3+2]-arr[k*3+2]);
const measure=()=>{
 const skin=skinWorld();let all=0,legs=0,arms=0,armExtension=0,legExtension=0,veryLarge=0,maxLengthDelta=0;
 for(let k=0;k<pieces.length;k++){
  const p=pieces[k],a=rest[k],b=skin[k];
  for(let f=0;f<p.indices.length;f+=3)for(let t=0;t<3;t++){
   const i=p.indices[f+t],m=p.indices[f+((t+1)%3)],l0=len(a,i,m),l1=len(b,i,m);
   if(l0<.001)continue;
   const ext=l1-l0,ratio=l1/l0,severe=ext>.02&&ratio>3;
   if(severe)all++;if(ext>.07&&ratio>4)veryLarge++;
   if(p.affected[i]||p.affected[m]){if(severe)legs++;legExtension=Math.max(legExtension,ext);}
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
 return {all,legs,arms,armExtension,legExtension,veryLarge,maxLengthDelta};
};
const baseline={},world={};
for(const name of ['Idle','Run','Fly','Cast']){
 baseline[name]=[];
 for(const t of [0,.25,.38,.5,.65,.85]){pose(name,t);baseline[name].push({t,...measure()});}
}
const testPose=(base,phase,frame)=>{
 pose(base,phase);
 if(base==='Run'){const drop=.13;art.position.y=-drop;gait.apply(phase,1.6,.15,1,drop);}
 layer.apply(frame);return measure();
}
for(const [profile,set] of Object.entries(DOOM_CAST_PROFILES)){
 const f={locomotion:'idle',airTime:0,vertical:0,landWeight:0,castState:'hold',castProfile:profile,castWeight:1,castPhase:set.hold,aimTwist:-.68,aimPitch:-.025,moving:false};
 world[profile]={
   idleHold:testPose('Idle',.25,f),
   moveHold:testPose('Run',.25,{...f,locomotion:'ground',moving:true,aimTwist:1.12}),
   airHold:testPose('Fly',.25,{...f,locomotion:'takeoff',airTime:.14,vertical:4.5,aimTwist:.65,moving:true}),
   release:testPose('Run',.65,{...f,castState:'release',castPhase:set.release,locomotion:'ground',moving:true,aimTwist:-1.12}),
   aimUp:testPose('Idle',.25,{...f,castState:'release',castPhase:set.release+.01,aimPitch:.8}),
   aimDown:testPose('Fly',.25,{...f,castState:'release',castPhase:set.release+.01,aimPitch:-.98,locomotion:'fall',vertical:-4}),
   recovering:testPose('Run',.38,{...f,locomotion:'ground',moving:true,castState:'recover',castWeight:.65,castPhase:.595,aimTwist:-1.12}),
   anticipation:testPose('Run',.5,{...f,locomotion:'ground',moving:true,castState:'anticipate',castWeight:.5,castPhase:set.hold*.4,aimTwist:1.12})
 };
}
const noCastAir={};
for(const [locomotion,vertical] of [['takeoff',6],['apex',0],['fall',-5],['dash',0]])noCastAir[locomotion]=testPose('Fly',.25,{locomotion,vertical,airTime:.35,landWeight:0,castState:'idle',castProfile:'mystic-bolt',castWeight:0,castPhase:0,aimTwist:0,aimPitch:0,moving:true});
const all=[...Object.values(world).flatMap(Object.values),...Object.values(noCastAir)];
const result={actualGLB:true,sourceMeshes:pieces.length,maskedUpperTracks:layer.masked,baseline,world,noCastAir,maximum:{
 allSevere:Math.max(...all.map(a=>a.all)),legSevere:Math.max(...all.map(a=>a.legs)),armSevere:Math.max(...all.map(a=>a.arms)),
 extension:Math.max(...all.map(a=>Math.max(a.armExtension,a.legExtension))),veryLarge:Math.max(...all.map(a=>a.veryLarge)),maxJointLengthDelta:Math.max(...all.map(a=>a.maxLengthDelta))
},limitation:'CPU sampled linear skinning; original source weights contain severe edge observations; this is not professionally corrected skin or visual acceptance.'};
assert(result.maximum.allSevere<=Math.max(...Object.values(baseline).flatMap(items=>items.map(z=>z.all))),'exceeds sampled original worst severe-edge count');
assert(result.maximum.legSevere<=Math.max(...baseline.Run.map(x=>x.legs)),'leg deformation regression');
assert(result.maximum.extension<=Math.max(...Object.values(baseline).flatMap(items=>items.map(z=>Math.max(z.armExtension,z.legExtension))))+.001,'limb extension exceeds original sampled envelope');
assert.equal(result.maximum.veryLarge,0,'new >7cm and >4x edge stretching');
fs.writeFileSync('docs/character/world-player-skin-test.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({masked:layer.masked,maximum:result.maximum,baselineMax:Object.fromEntries(Object.entries(baseline).map(([n,v])=>[n,{all:Math.max(...v.map(x=>x.all)),legs:Math.max(...v.map(x=>x.legs)),arms:Math.max(...v.map(x=>x.arms)),extension:Math.max(...v.map(x=>Math.max(x.armExtension,x.legExtension)))}])),worldMax:Object.fromEntries(Object.entries(world).map(([n,v])=>[n,Object.fromEntries(Object.entries(v).map(([k,a])=>[k,[a.all,a.arms,a.legs,a.veryLarge]]))]))},null,2));
