import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {createDistanceGait,sampleDistanceGait} from '../src/player.ts';

// This is the existing game Doom export hierarchy and animation stream. No
// browser, no texture decoding or hand-authored substitute rig.
const glb=fs.readFileSync(new URL('../public/assets/character/doom.glb',import.meta.url));
const length=glb.readUInt32LE(12),j=JSON.parse(glb.subarray(20,20+length)),bin=glb.subarray(28+length);
const nodes=j.nodes.map(x=>{
 const o=new T.Object3D();o.name=(x.name??'').replace(/[\[\]\.:\/]/g,'');
 if(x.matrix)new T.Matrix4().fromArray(x.matrix).decompose(o.position,o.quaternion,o.scale);
 else{o.position.fromArray(x.translation??[0,0,0]);o.quaternion.fromArray(x.rotation??[0,0,0,1]);o.scale.fromArray(x.scale??[1,1,1]);}
 return o;
});
for(let i=0;i<j.nodes.length;i++)for(const k of j.nodes[i].children??[])nodes[i].add(nodes[k]);
const player=new T.Group(),art=new T.Group(),model=new T.Group();player.add(art);art.add(model);
for(const k of j.scenes[0].nodes)model.add(nodes[k]);
const gait=createDistanceGait(art,model);
assert(gait,'stock rig must yield both exact bone chains');
const rest=nodes.map(o=>({p:o.position.clone(),s:o.scale.clone()}));
const arr=id=>{const a=j.accessors[id],v=j.bufferViews[a.bufferView],components={SCALAR:1,VEC3:3,VEC4:4}[a.type];const off=(v.byteOffset??0)+(a.byteOffset??0);return Array.from({length:a.count*components},(_,i)=>bin.readFloatLE(off+i*4));};
const run=j.animations.find(a=>a.name==='Run');
const tracks=run.channels.map(c=>{const s=run.samplers[c.sampler];return new T.QuaternionKeyframeTrack(nodes[c.target.node].uuid+'.quaternion',arr(s.input),arr(s.output));});
const mixer=new T.AnimationMixer(model),action=mixer.clipAction(new T.AnimationClip('Run',-1,tracks));
action.play();action.timeScale=0;
const footToes=['Left','Right'].map(side=>nodes.find(o=>new RegExp(side+'ToeBase_').test(o.name)));
const eps=(a,b)=>Math.abs(a-b);
const total={};
for(const [yaw,stride,speed,lift] of [[0,1.6,2.85,.15],[Math.PI*.5,1.6,2.85,.15],[0,1.7,4.6,.16],[Math.PI*.5,1.7,4.6,.16]]){
 let maxPlantSlip=0,maxLegacySlip=0,maxLengthError=0,maxGroundYError=0,steps=0,maxSwingHeight=0;
 let previous=null,previousLegacy=null,lastPhase=null;
 const dt=1/60,travel=speed*dt,dir=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw));
 for(let i=0;i<240;i++){
  const phase=i*travel/stride,drop=.105+(speed>4?.025:0)+.035*Math.abs(Math.sin(phase*Math.PI*2));
  const sample=[sampleDistanceGait(phase,stride,lift),sampleDistanceGait(phase+.5,stride,lift)];
  player.position.copy(dir).multiplyScalar(i*travel);player.rotation.y=yaw;
  art.position.y=0;action.time=(phase%1)*action.getClip().duration;mixer.update(0);
  player.updateMatrixWorld(true);
  const stock=footToes.map(t=>t.getWorldPosition(new T.Vector3()));
  art.position.y=-drop;gait.apply(phase,stride,lift,1,drop);player.updateMatrixWorld(true);
  const newFeet=footToes.map(t=>t.getWorldPosition(new T.Vector3()));
  for(let k=0;k<2;k++){
   const leg=gait.chains[k],a=leg.upper.getWorldPosition(new T.Vector3()),b=leg.knee.getWorldPosition(new T.Vector3()),c=leg.ankle.getWorldPosition(new T.Vector3());
   maxLengthError=Math.max(maxLengthError,eps(a.distanceTo(b),leg.upperLength),eps(b.distanceTo(c),leg.lowerLength));
   if(previous&&sample[k].stance&&lastPhase[k].stance){const d=newFeet[k].clone().sub(previous[k]);d.y=0;maxPlantSlip=Math.max(maxPlantSlip,d.length());const old=stock[k].clone().sub(previousLegacy[k]);old.y=0;maxLegacySlip=Math.max(maxLegacySlip,old.length());steps++}
   if(sample[k].stance)maxGroundYError=Math.max(maxGroundYError,Math.abs(c.y-leg.base.y));
   else maxSwingHeight=Math.max(maxSwingHeight,c.y-leg.base.y);
  }
  previous=newFeet;previousLegacy=stock;lastPhase=sample;
  for(let k=0;k<nodes.length;k++){assert(nodes[k].position.distanceTo(rest[k].p)<1e-8,'joint local translation changed');assert(nodes[k].scale.distanceTo(rest[k].s)<1e-8,'joint scale changed');assert(nodes[k].quaternion.toArray().every(Number.isFinite),'bad rotation');}
 }
 total[speed+":"+yaw]={maxPlantSlip,maxLegacySlip,maxLengthError,maxGroundYError,maxSwingHeight,steps};
 assert(maxLengthError<.0001,'leg lengths not preserved');
 assert(maxPlantSlip<.015,'planted toe slides per frame');
 assert(maxGroundYError<.02,'plant ankle height drifts');
 assert(maxSwingHeight>.1,'swing foot does not lift');
 assert(maxPlantSlip<maxLegacySlip*.25,'foot sliding not improved');
}
assert(sampleDistanceGait(.25,1.6,.15).stance);
assert(!sampleDistanceGait(.75,1.6,.15).stance);
assert(Math.abs(sampleDistanceGait(.75,1.6,.15).lift-.15)<1e-8);
console.log(JSON.stringify({actualDoomGLB:true,modelUnmodified:true,rotationOnly:true,measured:total},null,2));
