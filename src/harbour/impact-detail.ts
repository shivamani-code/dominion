import {harbourPresentation} from './presentation.ts';
import * as T from 'three';
import type {localAir} from './air-reaction.ts';
import type {ImpactQuality} from '../impact-fx.ts';

function sequence(initial:number){
 let x=initial;return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296)
}

// Four soft-edged contact transfers in the same instanced ground batch.
// The metal streaks and glass flecks are deliberately much sparser than
// pulverised masonry. No persistent geometry is applied to a falling body.
function transfers(){
 const sheet=document.createElement('canvas');sheet.width=sheet.height=512;
 const c=sheet.getContext('2d')!,rand=sequence(21973);
 for(let i=0;i<4;i++){
  c.save();c.translate(128+256*(i%2),128+256*Math.floor(i/2));
  const bed=c.createRadialGradient(0,0,0,0,0,107);
  bed.addColorStop(0,'rgba(255,255,255,.84)');bed.addColorStop(.56,'rgba(255,255,255,.39)');bed.addColorStop(1,'rgba(255,255,255,0)');
  c.fillStyle=bed;c.globalAlpha=i<2?.87:.21;c.fillRect(-110,-110,220,220);
  c.fillStyle=c.strokeStyle='#fff';c.lineCap='round';
  for(let j=0;j<[480,255,35,57][i];j++){
   const a=rand()*6.283185,r=96*Math.sqrt(rand()),x=r*Math.cos(a),y=r*Math.sin(a);
   c.globalAlpha=(.4+rand()*.6)*(1-r/148);
   c.save();c.translate(x,y);c.rotate(i===2?.08*rand():a+rand()*.34);
   c.beginPath();
   if(i===2){
    c.lineWidth=.8+2*rand();c.moveTo(-18*rand(),0);c.lineTo(19*rand(),0);c.stroke()
   }else if(i===3){
    c.moveTo(-4,0);c.lineTo(2+rand()*7,-2);c.lineTo(2,2+rand()*3);c.fill()
   }else{
    c.ellipse(0,0,1+rand()*(i?12:5),.8+rand()*2,0,0,Math.PI*2);c.fill()
   }
   c.restore()
  }
  if(harbourPresentation&&i===0){
   // Broken mortar fans out from the centre of the existing transfer.
   for(let k=0;k<9;k++){
    const a=k*2.399;
    c.save();c.rotate(a);c.beginPath();c.moveTo(6,0);
    for(let j=1;j<=5;j++)c.lineTo(j*(14+k%4),6*Math.sin(k*4+j*3.7));
    c.lineWidth=1.25+1.1*Math.sin(k*.67);c.globalAlpha=.78;c.stroke();c.restore()
   }
  }
  c.restore()
 }
 const t=new T.CanvasTexture(sheet);t.flipY=false;t.name='Harbour / mineral, soil, abrasion, cullet';return t
}

export function impactDetail(root:T.Group,card:T.BufferGeometry,mat:T.MeshBasicMaterial,capacity:number){
 const atlas=transfers();
 const tile=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
 card.setAttribute('ihTrace',tile);
 mat.map=atlas;mat.opacity=.44;
 mat.customProgramCacheKey=()=>'harbour-solver-transfers-1';
 mat.onBeforeCompile=s=>{
  s.vertexShader='attribute vec3 ihTrace; varying float ihDensity;\n'+s.vertexShader.replace('#include <uv_vertex>',`
   #include <uv_vertex>
   vMapUv=(vMapUv+ihTrace.xy)*.5;
   ihDensity=ihTrace.z;`);
  s.fragmentShader='varying float ihDensity;\n'+s.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   diffuseColor.a*=ihDensity;`);
 };
 // A cut perimeter, thin edge faces and a slightly off-centre bevel.
 const pane=new T.BufferGeometry();
 pane.setAttribute('position',new T.Float32BufferAttribute([
   -.48,-.2,0, .51,-.09,0, -.17,.36,0, -.34,.31,0,
   -.48,-.2,-.044, .51,-.09,-.044, -.17,.36,-.044, -.34,.31,-.044, -.19,.04,.022
 ],3));
 pane.setIndex([0,1,8,1,2,8,2,3,8,3,0,8,6,5,4,7,6,4,0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0]);
 const cut=pane.toNonIndexed();pane.dispose();cut.computeVertexNormals();
 const glass=new T.MeshStandardMaterial({color:0xa6ccd2,metalness:.28,roughness:.116,transparent:true,opacity:.66,depthWrite:false,flatShading:true});
 const batch=new T.InstancedMesh(cut,glass,48);
 batch.name='Harbour / confirmed glazing fragments';batch.count=0;batch.visible=false;
 // Use the live fragment shader during opening preparation. Adding instance
 // colour only on impact would invalidate the already linked program.
 batch.setColorAt(0,new T.Color(0xffffff));
 batch.instanceColor!.setUsage(T.DynamicDrawUsage);
 batch.instanceMatrix.setUsage(T.DynamicDrawUsage);batch.frustumCulled=false;batch.renderOrder=28;root.add(batch);
 const tint=new T.Color(),pose=new T.Object3D(),pieces=Array.from({length:48},()=>({
  p:new T.Vector3(),v:new T.Vector3(),u:0,spin:0,age:0,life:0,length:0,width:0,ground:null as number|null,bounce:false
 }));
 let rand=sequence(72411);
 function burst(p:T.Vector3,n:T.Vector3,scale:number,power:number,floor:number|null,limit:number){
  let count=0;
  for(let j=0;j<limit&&count<Math.round(4+8*power);j++){
   const f=pieces[j];if(f.age<f.life)continue;
   const az=rand()*Math.PI*2,r=(.44+rand()*3.7)*Math.sqrt(power);
   f.p.copy(p).addScaledVector(n,.018);
   f.v.set(Math.cos(az)*r,.65+rand()*2.2,Math.sin(az)*r).addScaledVector(n,.27+2.3*power*rand());
   f.spin=(rand()-.5)*42;f.u=rand()*6.28;f.age=0;f.life=.37+rand()*.67;
   f.length=(.049+rand()*.113)*Math.min(1.35,scale);
   f.width=.29+.68*rand();f.ground=floor;f.bounce=false;count++
  }
  return count
 }
 function cap(q:ImpactQuality,gentle:boolean){return gentle?0:q==='high'?48:q==='medium'?32:12}
 function update(dt:number,limit:number,air?:ReturnType<typeof localAir>){
  let count=0;
  for(let j=0;j<pieces.length;j++){
   const f=pieces[j];if(f.age>=f.life)continue;
   if(j>=limit){f.life=0;continue}
   f.age+=dt;if(f.age>=f.life)continue;
   // Read the same short-lived pressure fronts as dust and sparks. Only
   // airborne cosmetic chips receive the push, never a settled or real body.
   if(air&&!f.bounce)air.sweep(f.p,f.v,dt*7.2);
   f.v.y-=9.81*dt;f.p.addScaledVector(f.v,dt);
   if(f.ground!==null&&f.p.y<f.ground+.016&&f.v.y<0){
    f.p.y=f.ground+.016;
    if(f.bounce){f.life=0;continue}
    f.v.multiplyScalar(.54);f.v.y*=-.58;f.spin*=.54;f.bounce=true;f.life=Math.min(f.life,f.age+.24)
   }
   const turn=f.spin*f.age,l=f.length*(1-T.MathUtils.smoothstep(f.age/f.life,.71,1));
   pose.position.copy(f.p);pose.rotation.set(turn+f.u,.61*turn-f.u,2*f.u+turn*.92);
   pose.scale.set(l,l*f.width,l);pose.updateMatrix();
   if(harbourPresentation){
    const edge=.61+.33*Math.cos(turn+f.u)**8;
    tint.setRGB(edge*.78,edge,edge*1.04);batch.setColorAt(count,tint)
   }
   batch.setMatrixAt(count++,pose.matrix)
  }
  if(batch.instanceColor&&count)batch.instanceColor.needsUpdate=true;
  batch.count=count;batch.visible=count>0;if(count)batch.instanceMatrix.needsUpdate=true
 }
 function reset(){for(const f of pieces)f.life=0;batch.count=0;batch.visible=false;rand=sequence(72411)}
 return {burst,cap,update,batch,tile,reset,dispose(){batch.removeFromParent();batch.dispose();glass.dispose();cut.dispose();atlas.dispose()}}
}

