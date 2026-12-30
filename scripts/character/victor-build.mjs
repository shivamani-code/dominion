import fs from 'node:fs';
import * as T from 'three';
import crypto from 'node:crypto';
const file='C:/drive D/pkb/victor_von_doom.glb',raw=fs.readFileSync(file),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const j=JSON.parse(raw.subarray(20,20+raw.readUInt32LE(12))),off=20+raw.readUInt32LE(12),bin=raw.subarray(off+8,off+8+raw.readUInt32LE(off));
const pristine=JSON.parse(JSON.stringify(j));const output='public/assets/character/doom.glb';const Q=T.Quaternion,V=T.Vector3,M=T.Matrix4;
const V3=(a)=>new V(...a),ident=()=>new Q(),sources=j.nodes.map((n,i)=>{const t=new V(),r=new Q(),s=new V();if(n.matrix)new M().fromArray(n.matrix).decompose(t,r,s);else{t.fromArray(n.translation||[0,0,0]);r.fromArray(n.rotation||[0,0,0,1]);s.fromArray(n.scale||[1,1,1])}return {n,i,t,r,s,p:-1}});
for(const o of sources)for(const c of o.n.children||[])sources[c].p=o.i;
const rev=Object.fromEntries(sources.map(o=>[o.n.name,o.i])),find=name=>sources.find(o=>o.n.name.startsWith('mixamorig:'+name+'_'))?.i;
const roll=new Q(); const qq=(x,y,z)=>new Q().setFromEuler(new T.Euler(x,y,z,'XYZ'));
function pose(){
 let rot=sources.map(o=>o.r.clone()),trans=sources.map(o=>o.t.clone()),ms=[],rs=[];
 function update(){ms=[];rs=[];function go(i){if(ms[i])return;let o=sources[i];if(o.p>=0)go(o.p);const m=new M().compose(trans[i],rot[i],o.s);ms[i]=o.p>=0?new M().multiplyMatrices(ms[o.p],m):m;rs[i]=new Q();ms[i].decompose(new V(),rs[i],new V());}for(const o of sources)go(o.i)}
 update();
 function aim(i,c,d){if(i===undefined||c===undefined)return;update();let a=new V().setFromMatrixPosition(ms[i]),b=new V().setFromMatrixPosition(ms[c]);let swing=new Q().setFromUnitVectors(b.sub(a).normalize(),V3(d).normalize());let worldQ=swing.multiply(rs[i]);let pq=sources[i].p>=0?rs[sources[i].p]:ident();rot[i]=pq.clone().invert().multiply(worldQ).normalize();update()}
 function offset(i,w){if(i===undefined)return;update();const old=rs[i],p=sources[i].p>=0?rs[sources[i].p]:ident();rot[i]=p.clone().invert().multiply(w).multiply(old).normalize();update()}
 return {rot,trans,aim,offset,update,world:()=>ms};
}
const hips=find('Hips'),spine=find('Spine'),spine1=find('Spine1'),spine2=find('Spine2'),head=find('Head');
const sides=['Left','Right'].map((name,k)=>({s:k===0?1:-1,arm:find(name+'Arm'),fore:find(name+'ForeArm'),hand:find(name+'Hand'),up:find(name+'UpLeg'),leg:find(name+'Leg'),foot:find(name+'Foot'),toe:find(name+'ToeBase')}));
const mantle=sources.filter(o=>/^Cloak(?:\.\d+)?_/.test(o.n.name)).map(o=>o.i);
const animated=new Set([hips,spine,spine1,spine2,head,...mantle,...sides.flatMap(s=>[s.arm,s.fore,s.hand,s.up,s.leg,s.foot])]);animated.delete(undefined);
const R=Math.PI/180;
function frame(clip,t){let b=pose(),u=t*2*Math.PI,w=Math.sin(u),c=Math.cos(u);
 if(clip==='Idle'){b.offset(spine,qq(.012*w,0,.009*c));b.offset(head,qq(-.012*w,.016*c,0));for(const s of sides){b.offset(s.arm,qq(.012*c,0,s.s*.01*w));b.offset(s.fore,qq(-.015*w,0,0))}for(let k=0;k<mantle.length;k++)b.offset(mantle[k],qq((.006*Math.sin(u-k*.29)),0,0))}
 if(clip==='Run'){
  b.offset(hips,qq(.045,.03*w,0));b.offset(spine,qq(.11,.08*w,0));b.offset(head,qq(-.11,-.04*w,0));
  for(const s of sides){let a=u+(s.s===1?0:Math.PI),p=Math.cos(a),lift=Math.max(0,Math.sin(a));
   b.aim(s.up,s.leg,[s.s*.13,-1,.59*p]);b.aim(s.leg,s.foot,[s.s*.015,-1,-.71*lift-.12]);b.aim(s.foot,s.toe,[s.s*.12,-.25-.23*lift,1]);
   b.aim(s.arm,s.fore,[s.s*.35,-1,-.61*p]);b.aim(s.fore,s.hand,[s.s*.10,-.30,.96]);
  }for(let k=0;k<mantle.length;k++)b.offset(mantle[k],qq((k%7===0?-.18:-.02)+.011*Math.sin(u-k*.30),0,0))
 }
 if(clip==='Fly'){b.offset(spine,qq(.12,0,0));b.offset(head,qq(-.08,0,0));
  for(const s of sides){b.aim(s.up,s.leg,[s.s*.12,-1,.10]);b.aim(s.leg,s.foot,[s.s*.10,-1,-.26]);b.aim(s.foot,s.toe,[s.s*.11,-.78,1]);b.aim(s.arm,s.fore,[s.s*.33,-1,s.s>0?.20:-.34]);b.aim(s.fore,s.hand,[s.s*.15,-1,.10]);}
  for(let k=0;k<mantle.length;k++)b.offset(mantle[k],qq((k%7===0?-.32:-.055)+.018*Math.sin(u-k*.36),0,0))
 }
 if(clip==='Cast'){let charge=Math.max(0,1-Math.abs(t-.25)/.25),release=Math.max(0,1-Math.abs(t-.50)/.43);charge=charge*charge*(3-2*charge);release=release*release*(3-2*release);b.offset(spine,qq(.07*charge+.05*release,.18*charge-.23*release,0));b.offset(head,qq(-.04*release,0,0));
  let s=sides[1];b.aim(s.arm,s.fore,[-.30,-1+.83*release,-.25*charge+1.12*release]);b.aim(s.fore,s.hand,[-.07,-1+1.00*charge+.93*release,1.05*charge+1.55*release]);let l=sides[0];b.offset(l.arm,qq(-.14*charge+.18*release,0,.10*release));b.offset(l.fore,qq(.24*charge,0,0));for(let k=0;k<mantle.length;k++)b.offset(mantle[k],qq(-.040*release+(.012*Math.sin(k*.5))*charge,0,0))
  // exact original pose at start and end; smoothly mix into the deliberate action
  const f=Math.min(1,t/.15,(1-t)/.13);for(const i of animated)b.rot[i]=sources[i].r.clone().slerp(b.rot[i],Math.max(0,f));b.update();
 }
 return b;
}
let dat=[bin],pos=bin.length;
function addFloat(a,type){while(pos%4){dat.push(Buffer.alloc(1));pos++}let f=Buffer.from(new Float32Array(a).buffer);let v=j.bufferViews.length;j.bufferViews.push({buffer:0,byteOffset:pos,byteLength:f.length});pos+=f.length;dat.push(f);let ix=j.accessors.length;let c={SCALAR:1,VEC4:4}[type];let acc={bufferView:v,componentType:5126,count:a.length/c,type};if(type==='SCALAR'){acc.min=[a[0]];acc.max=[a.at(-1)]}j.accessors.push(acc);return ix}
j.animations=[];
for(const [name,duration,count] of [['Idle',2.8,36],['Run',.8,25],['Fly',2.2,32],['Cast',1,32]]){const time=addFloat(Array.from({length:count+1},(_,i)=>i/count*duration),'SCALAR'),keys=Array.from({length:count+1},(_,i)=>frame(name,i/count));const samplers=[],channels=[];for(const i of animated){let prev=null;const vals=[];for(const b of keys){let q=b.rot[i].normalize().clone();if(prev&&prev.dot(q)<0){q.x*=-1;q.y*=-1;q.z*=-1;q.w*=-1}vals.push(...q.toArray());prev=q}let out=addFloat(vals,'VEC4');j.nodes[i].rotation=sources[i].r.toArray();j.nodes[i].translation=sources[i].t.toArray();j.nodes[i].scale=sources[i].s.toArray();delete j.nodes[i].matrix;channels.push({sampler:samplers.length,target:{node:i,path:'rotation'}});samplers.push({input:time,output:out,interpolation:'LINEAR'})}j.animations.push({name,samplers,channels})}
const sc=1.9/5.5063;
j.nodes.push({name:'Doom_Normalized_190cm',scale:[sc,sc,sc],translation:[.027,.0883*sc,0],children:[...j.scenes[0].nodes]});j.scenes[0].nodes=[j.nodes.length-1];
while(pos%4){dat.push(Buffer.alloc(1));pos++}j.buffers[0].byteLength=pos;
function write(j,b,path){let js=Buffer.from(JSON.stringify(j));let jp=(4-js.length%4)%4;if(jp)js=Buffer.concat([js,Buffer.alloc(jp,32)]);let h=Buffer.alloc(20);h.write('glTF');h.writeUInt32LE(2,4);h.writeUInt32LE(28+js.length+b.length,8);h.writeUInt32LE(js.length,12);h.writeUInt32LE(0x4e4f534a,16);let bh=Buffer.alloc(8);bh.writeUInt32LE(b.length,0);bh.writeUInt32LE(0x004e4942,4);fs.writeFileSync(path,Buffer.concat([h,js,bh,b]));}
pristine.nodes.push({name:'Doom_Normalized_SourceOnly',scale:[sc,sc,sc],translation:[.027,.0883*sc,0],children:[...pristine.scenes[0].nodes]});pristine.scenes[0].nodes=[pristine.nodes.length-1];
write(pristine,bin,'source/character/victor-source-normalized.glb');
// Correct source's mirror-like materials. Source textures, bind matrices and skin buffers untouched.
const corrected={2:[.23,.0169,.08],3:[.23,.0169,.08],4:[.56,.22,.08],5:[.43,.18,.13],6:[.80,.04,.025],7:[.84,.04,.015],8:[.49,.26,.08],9:[.52,.24,.08],10:[.47,.18,.07]};
for(const [id,[roughness,metallic,coat]] of Object.entries(corrected)){
 const m=j.materials[id],p=m.pbrMetallicRoughness;p.roughnessFactor=roughness;p.metallicFactor=metallic;
 const cc=m.extensions?.KHR_materials_clearcoat;if(cc){cc.clearcoatFactor=coat;cc.clearcoatRoughnessFactor=.5;delete cc.clearcoatNormalTexture}
}
write(j,Buffer.concat(dat),output);
const report={source:file,sourceSHA:sha(raw),after:sha(fs.readFileSync(file)),output,outputSHA:sha(fs.readFileSync(output)),bytes:fs.statSync(output).size,originalTriangles:95333,preservedJoints:j.skins[0].joints.length,originalImages:j.images.length,clips:j.animations.map(a=>[a.name,a.channels.length]),scale:sc};
fs.writeFileSync('docs/character/downloaded-report.json',JSON.stringify(report,null,2));console.log(report);


