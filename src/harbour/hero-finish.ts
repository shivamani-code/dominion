import {localAir} from './air-reaction.ts';
import {drape} from './drape.ts';
import {powerHead,powerReturn} from './power-return.ts';
import {harbourPresentation} from './presentation.ts';
import {closeDetail} from './closeup.ts';
import {garmentEdges,garmentResponse} from './garment.ts';
import {micro} from './micro-relief.ts';
import * as T from 'three';
import type {PlayerController} from '../player';
import {harbourCinema} from './polish.ts';
import {landscapeHead,type StreetReturn} from './cinema-surfaces.ts';

// Grazing response from actual deformed normals, expressed in world space.
// The narrow warm key and the broad cool return are directional. The
// fabric keeps its authored green albedo even looking into the shade.
function portrait(cloth:boolean){
 return `#include <lights_fragment_end>
 {
  vec3 n=normalize(normal*mat3(viewMatrix));
  vec3 eye=normalize(vViewPosition*mat3(viewMatrix));
  float edge=1.-clamp(dot(n,eye),0.,1.);
  float wrap=smoothstep(-.36,.96,dot(n,ihKeyWorld));
  vec3 fillN=normalize(vec3(-ihKeyWorld.x,.54,ihKeyWorld.z-.27));
  float open=smoothstep(-.29,1.,dot(n,fillN));
  float skyAccess=smoothstep(-.76,.75,n.y);
  float night=smoothstep(.58,1.,ihClimate.x);
  vec3 tint=mix(vec3(1.,.689,.373),vec3(.217,.604,.99),night);
  float cover=ihProbe(cameraPosition-vViewPosition*mat3(viewMatrix)).a;
  vec3 edgeLight=tint*wrap*wrap*(1.-cover*.67);
  vec3 returnLight=vec3(.312,.632,.849)*(.54*open+.17*skyAccess);
  ${cloth?`
  float nap=edge*edge*(.78+.22*edge);
  vec3 dyed=diffuseColor.rgb/max(.07,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)));
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*(.164+.125*skyAccess)*(1.-.49*cover);
  ${harbourPresentation?`
  // Satin fibres catch light across the drape, driven by the existing
  // scene return and key. No new light, outline or emissive green.
  float pile=pow(edge,2.3)*(.34+.66*skyAccess);
  vec3 satin=mix(dyed,vec3(.96,.962,.923),.29);
  vec3 bounce=reflectedLight.indirectDiffuse+reflectedLight.directDiffuse*.23;
  reflectedLight.indirectSpecular+=satin*pile*(.12*returnLight+.23*bounce+.087*edgeLight);
  `:''}
  reflectedLight.indirectSpecular+=(edgeLight*.241+returnLight*.186)*nap*
     mix(vec3(1.),dyed,.38)*(1.+.12*ihFlow);
  `:`
  ${closeDetail?`
  // Reshape the existing shadowed specular response along the brushed
  // tangent. This uses the same sun, intensity, visibility and reflection.
  if(ihBrushAmount>.001){
   vec3 axis=ihBrushT*mat3(viewMatrix);
   axis-=n*dot(axis,n);axis/=max(.00001,length(axis));
   vec3 halfWay=eye+ihKeyWorld;
   halfWay/=max(length(halfWay),.00001);
   vec2 slope=vec2(dot(axis,halfWay),dot(cross(n,axis),halfWay))/max(.045,roughnessFactor*roughnessFactor);
   float z=dot(n,halfWay);z*=z;
   float isotropic=z+dot(slope,slope);
   float brushed=z+dot(slope*slope,vec2(1.83,.54645));
   float gain=clamp(pow(isotropic/max(.001,brushed),2.),.57,1.69);
   reflectedLight.directSpecular*=mix(1.,gain,ihBrushAmount*.64*smoothstep(.04,.57,dot(n,ihKeyWorld)));
  }
  `:''}
  float exposed=smoothstep(.11,.59,metalnessFactor);
  vec3 reflected=reflect(-eye,n);
  vec3 origin=cameraPosition-vViewPosition*mat3(viewMatrix);
  vec4 facing=ihStreetMirror(origin+n*.12,reflected,ihClimate.x,ihClimate.w<.73);
  vec3 inlay=facing.rgb*(.36+.54*edge)*mix(vec3(.6),diffuseColor.rgb,.4);
  reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,inlay,.72*facing.a*exposed);
  ${harbourPresentation?`
  reflectedLight.indirectSpecular+=ihGlance(origin,n,eye,roughnessFactor,exposed)*(.11+.69*exposed);
  `:''}
  reflectedLight.indirectSpecular+=(edgeLight*.416+returnLight*.304)*edge*edge*edge*(.48+.52*exposed);
  `}
 }
 `;
}

// Use the authored UVs and atlas masks. Fade the weave before its period falls
// below two pixels. This hook never writes to the rig or its material maps.
function response(art:T.Object3D,m:T.MeshStandardMaterial,flow:{value:number},returns:StreetReturn){
 const cloth=/^material_[67]$/.test(m.name);
 if(!cloth&&!/^material_(5|8|9|10)$/.test(m.name))return;
 // The two supplied fabrics are opaque, two-sided skinned sheets.
 // Keep this local to their runtime materials and respect first person.
 if(cloth&&harbourPresentation){
  m.side=T.DoubleSide;m.transparent=false;m.depthWrite=true;m.opacity=1;m.alphaTest=0
 }
 const hem=closeDetail&&cloth?garmentEdges(art,m):null;
 // Approximate metres per full UV repeat from the median edge-to-UV ratio
 // of each supplied primitive at player scale. No skin or map mutation.
 const scale:Record<string,number>={material_5:.40,material_6:3.69,material_7:2.48,material_8:1.70,material_9:1.96,material_10:.68};
 const pattern={value:new T.Vector2(scale[m.name]??1,m.name==='material_6'?1:0)};
 const base=m.onBeforeCompile,key=m.customProgramCacheKey();
 m.onBeforeCompile=(s,r)=>{
  base.call(m,s,r);
  s.uniforms.ihFlow=flow;
  s.fragmentShader='uniform float ihFlow;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',
   `#include <emissivemap_fragment>
   #ifdef USE_MAP
    vec2 ihClothUV=vMapUv*vec2(${cloth?'510.,390.':'410.,102.'});
    float ihFine=1.-smoothstep(.16,.48,max(fwidth(ihClothUV.x),fwidth(ihClothUV.y)));
    float ihPick=sin(6.283185*ihClothUV.x)*cos(6.283185*ihClothUV.y)*ihFine;
    float ihEdge=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
    ${cloth?`
    diffuseColor.rgb*=1.+.037*ihPick+(.064+.072*ihFlow)*ihEdge*ihEdge;
    roughnessFactor=clamp(roughnessFactor+.035*ihPick-.031*ihFlow*ihEdge,.45,1.);
    `:`
    roughnessFactor=clamp(roughnessFactor+metalnessFactor*(.047*ihPick-.037*ihEdge),.26,1.);
    `}
   #endif
   ${harbourCinema&&!cloth?'roughnessFactor=clamp(roughnessFactor*(1.-.26*metalnessFactor),.181,.92);':''}`);
  if(closeDetail){
   s.uniforms.ihDetailMicro=micro;s.uniforms.ihPattern=pattern;
   if(hem)s.uniforms.ihHem={value:hem};
   // Apply after the fibre response, ahead of physical lighting.
   s.fragmentShader='uniform sampler2D ihDetailMicro; uniform vec2 ihPattern;\n'+(hem?'uniform sampler2D ihHem;\n':'')+
    s.fragmentShader.replace('#include <lights_physical_fragment>',garmentResponse(cloth)+'\n#include <lights_physical_fragment>');
  }
  if(harbourCinema){
   if(harbourPresentation&&!cloth){
    Object.assign(s.uniforms,powerReturn(returns).uniforms);
    s.fragmentShader=powerHead+s.fragmentShader
   }
   Object.assign(s.uniforms,returns);
   s.fragmentShader=landscapeHead+s.fragmentShader.replace('#include <lights_fragment_end>',portrait(cloth));
  }
 };
 m.customProgramCacheKey=()=>key+'-harbour-fibre-'+Number(cloth)+(harbourCinema?'-portrait':'')+(closeDetail?'-tailored':'')+(harbourPresentation?'-atelier-3':'');
 m.needsUpdate=true;
}

// Two thin wakes tracing the actual outer hem paths, stored in world space.
// Both use one draw. Drop history on camera mode switches, jumps and resets.
function hemWake(scene:T.Scene,art:T.Object3D){
 const match=/^Cloak(?:[._]|\d{3}_|$)/i,roots:T.Object3D[]=[];
 art.traverse(o=>{if(match.test(o.name)&&!match.test(o.parent?.name??''))roots.push(o)});
 if(roots.length!==4)return;
 const localX=(o:T.Object3D)=>art.worldToLocal(o.getWorldPosition(new T.Vector3())).x;
 roots.sort((a,b)=>localX(a)-localX(b));
 const ends=[roots[0],roots[3]].map(o=>{
  while(o.children.length===1&&match.test(o.children[0].name))o=o.children[0];return o;
 });
 const n=10,geo=new T.BufferGeometry(),idx:number[]=[],xyz=new T.BufferAttribute(new Float32Array(12*n),3),
  rgba=new T.BufferAttribute(new Float32Array(16*n),4);
 xyz.setUsage(T.DynamicDrawUsage);rgba.setUsage(T.DynamicDrawUsage);
 for(let k=0;k<2;k++)for(let i=0;i<n-1;i++){
  const a=(k*n+i)*2;idx.push(a,a+1,a+2,a+2,a+1,a+3);
 }
 geo.setAttribute('position',xyz);geo.setAttribute('color',rgba);geo.setIndex(idx);
 const mat=new T.MeshBasicMaterial({transparent:true,vertexColors:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending});
 mat.forceSinglePass=true;
 const wake=new T.Mesh(geo,mat);wake.frustumCulled=false;wake.visible=false;wake.name='Harbour / hem condensation';scene.add(wake);
 const age=new Float32Array(n),path=ends.map(()=>Array.from({length:n},()=>new T.Vector3())),width=new T.Vector3();
 let count=0;
 return (dt:number,strength:number)=>{
  if(strength<=.001||dt>.09){wake.visible=false;count=0;return}
  if(dt<=0)return;
  for(let i=0;i<count;i++)age[i]+=dt;
  while(count&&age[count-1]>.16)count--;
  if(count<2||age[1]>=.013){
   count=Math.min(n,count+1);
   for(let i=count-1;i>0;i--){age[i]=age[i-1];for(const row of path)row[i].copy(row[i-1]);}
  }
  age[0]=0;
  for(let k=0;k<2;k++)ends[k].getWorldPosition(path[k][0]);
  wake.visible=count>=3;if(!wake.visible)return;
  for(let i=0;i<count;i++){
   const t=age[i]/.16,a=i===count-1?0:.115*strength*(1-t)**2;
   width.subVectors(path[1][i],path[0][i]).normalize().multiplyScalar(.012+.072*t);
   for(let k=0;k<2;k++){
    const p=path[k][i];
    for(let j=0;j<2;j++){
     const q=(k*n+i)*2+j,s=2*j-1;
     xyz.setXYZ(q,p.x+s*width.x,p.y+s*width.y+t*t*.055,p.z+s*width.z);
     rgba.setXYZW(q,.56,.79,.85,a);
    }
   }
  }
  // Degenerate the unused tail of each strip without allocating another group.
  for(let k=0;k<2;k++)for(let i=count*2;i<n*2;i++){
   const q=k*n*2+i;xyz.copyAt(q,xyz,k*n*2+count*2-1);rgba.setXYZW(q,0,0,0,0);
  }
  xyz.needsUpdate=rgba.needsUpdate=true;
 };
}

export function harbourHero(scene:T.Scene,player:PlayerController,returns:StreetReturn,motionMode:()=>string=()=>"full"){
 const art=scene.getObjectByName('DoomVisual');if(!art)return;
 const touched=new Set<T.Material>(),flow={value:0};
 const fabric=harbourPresentation&&new URLSearchParams(location.search).get('cloak')!=='0'?drape():null;
 art.traverse(o=>{
  const mesh=o as T.Mesh;if(!mesh.isMesh)return;
  for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
   if(m instanceof T.MeshStandardMaterial&&!touched.has(m)){
    response(art,m,flow,returns);
    if(/^material_[67]$/.test(m.name))fabric?.attach(mesh,m);
    touched.add(m)
   }
  }
 });
 const boots=['Left','Right'].map(side=>{
  const foot=art.getObjectByName(side+'Foot')??art.getObjectByName('mixamorig'+side+'Foot');
  let ankle=foot,toe:T.Object3D|undefined;
  art.traverse(o=>{if(o.name.includes(side+'Foot_'))ankle=o;if(o.name.includes(side+'ToeBase'))toe=o;});
  return {ankle,toe,at:new T.Vector3(),tip:new T.Vector3(),sample:new T.Vector3(),age:1,y:NaN};
 });
 const contact=scene.getObjectByName('Player contact-only occlusion') as T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>|undefined;
 const shadows=contact&&boots.every(b=>b.ankle)?new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI/2),contact.material.clone(),harbourPresentation?4:2):undefined;
 if(shadows){
  shadows.name='Harbour / boot contact';shadows.frustumCulled=false;shadows.renderOrder=1;shadows.visible=false;
  shadows.material.opacity=.32;shadows.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(shadows);
 }
 const pose=new T.Object3D(),origin=new T.Vector3(),down=new T.Vector3(0,-1,0),last=player.position.clone();
 const facing=new T.Vector3();
 const breeze=harbourPresentation&&new URLSearchParams(location.search).get('effects')!=='0'?localAir(scene):null;
 let support=false,airTime=0,cooldown=0,fall=0,tracked=false;
 const floorAt=new T.Vector3(),chest=new T.Vector3();
 let wake:ReturnType<typeof hemWake>,hemBound=false;
 return (dt:number,quality:string,fullMotion:boolean,sky?:T.Vector3,skyDt=0)=>{
  if(sky){
   if(shadows)shadows.visible=false;
   if(art.parent)art.parent.getWorldDirection(facing);else facing.copy(player.forward);
   fabric?.update(Math.min(skyDt,.045),sky,facing,true,.23,motionMode()!=='full');
   tracked=false;
   return true
  }
  const dy=player.position.y-last.y;
  const air=player.flying(),speed=dt>0?last.distanceTo(player.position)/dt:0;last.copy(player.position);
  if(dt>0)flow.value=T.MathUtils.lerp(flow.value,air&&speed<49?T.MathUtils.smoothstep(speed,3,17):0,1-Math.exp(-dt*11));
  if(fabric){
   const mode=motionMode();
   // Art's parent is the rendered body yaw. Orbiting the camera alone
   // should not change the wind or drag the cape across the shoulders.
   if(art.parent)art.parent.getWorldDirection(facing);else facing.copy(player.forward);
   fabric.update(dt,player.position,facing,air,flow.value,mode==='reduced'||mode==='off')
  }
  if(breeze&&dt>0){
   const onFloor=player.grounded()&&!air,mode=motionMode();
   const live=mode!=='off'&&mode!=='reduced'&&quality!=='low'&&speed<56&&dt<.17;
   cooldown=Math.max(0,cooldown-dt);
   if(live&&fabric){
    chest.copy(player.position);chest.y+=1.12;
    breeze.sweep(chest,fabric.push,dt*1.49);fabric.push.clampLength(0,.084)
   }
   if(live&&tracked&&cooldown===0){
    if(support&&!onFloor&&(air||dy>.015)){
     breeze.wake?.(floorAt,false,air?.72:.38);cooldown=.16
    }else if(!support&&onFloor&&airTime>.16&&fall>1.35){
     breeze.wake?.(player.position,true,Math.min(1,fall/11));cooldown=.24
    }
   }
   if(onFloor){floorAt.copy(player.position);airTime=fall=0}
   else{airTime+=dt;fall=Math.max(fall*Math.exp(-dt*4),-dy/dt)}
   tracked=live;support=onFloor
  }
  const active=art.visible&&air&&quality==='high'&&fullMotion&&speed<49;
  if(active&&!hemBound&&flow.value>.3){
   hemBound=true;wake=hemWake(scene,art);
  }
  wake?.(dt,active?T.MathUtils.smoothstep(flow.value,.40,.92):0);
  if(!shadows)return false;
  shadows.visible=art.visible&&!air&&player.grounded()&&quality!=='low';
  if(!shadows.visible){for(const b of boots)b.age=1;return false}
  shadows.count=0;
  for(const b of boots){
   b.ankle!.getWorldPosition(b.at);
   if(b.toe)b.toe.getWorldPosition(b.tip);else b.tip.copy(b.at).addScaledVector(player.forward,.14);
   const yaw=Math.atan2(b.tip.x-b.at.x,b.tip.z-b.at.z);
   b.at.lerp(b.tip,.43);b.age+=dt;
   if(b.age>.115||b.sample.distanceToSquared(b.at)>.026||Math.abs(b.sample.y-b.at.y)>.065){
    b.sample.copy(b.at);b.age=0;origin.copy(b.at);origin.y=player.position.y+.38;
    const hit=player.raycastWorld(origin,down,.79,true);
    b.y=hit==null?NaN:origin.y-hit+.012;
   }
   if(!Number.isFinite(b.y)||Math.abs(b.y-player.position.y)>.33)continue;
   const weight=1-T.MathUtils.smoothstep(b.at.y-b.y,.11,.34);if(weight<.04)continue;
   if(harbourPresentation){
    // The boot rolls from heel to ball. Both lobes use the same confirmed
    // ground sample, without additional queries into the world.
    const pitch=T.MathUtils.clamp((b.tip.y-b.at.y)*7.8,-1,1);
    const x=Math.sin(yaw),z=Math.cos(yaw);
    for(let i=0;i<2;i++){
     const shift=i?.098:-.073;
     const ratio=weight*(1-.69*Math.max(0,i?pitch:-pitch));
     if(ratio<.08)continue;
     pose.position.set(b.at.x+x*shift,b.y,b.at.z+z*shift);
     pose.rotation.y=yaw;pose.scale.set((i?.384:.317)*ratio,1,(i?.447:.368)*ratio);pose.updateMatrix();
     shadows.setMatrixAt(shadows.count++,pose.matrix)
    }
    continue
   }
   pose.position.set(b.at.x,b.y,b.at.z);pose.rotation.y=yaw;pose.scale.set(.435*weight,1,.67*weight);pose.updateMatrix();
   shadows.setMatrixAt(shadows.count++,pose.matrix);
  }
  shadows.instanceMatrix.needsUpdate=true;
  return !harbourPresentation||shadows.count>0;
 };
}
