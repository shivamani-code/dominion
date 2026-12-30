import {finishPart} from './harbour/surface-parts.ts';
import type {StreetReturn} from './harbour/cinema-surfaces.ts';
import {harbourPresentation} from './harbour/presentation.ts';
import {scuffs,scuffShader} from './harbour/vehicle-wear.ts';
import {closeDetail} from './harbour/closeup.ts';
import {cabin,motorDetail} from './harbour/motor-detail.ts';
import type {Alarm} from './battle-pressure.ts';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {Quality,TimeOfDay} from './lighting';
import type {DynamicSourceDebris} from './source-collision';
import type {MutableSurface} from './mutable-surface';
import {createTrafficSimulation} from './traffic-sim';
import {town10CityTrafficRoutes} from './town10-living-traffic.ts';
import {createTrafficDamageController} from './traffic-damage.ts';
import {createTrafficDamageVisual} from './traffic-damage-visual.ts';
import {noCityDamage} from './city-damage.ts';
import type {CityDamageEvent,CityDamageReachable,CityDamagePoint} from './city-damage.ts';
import type {TrafficRouteInput,TrafficObstacle,TrafficState} from './traffic-sim';
import paths from './assets/town10-traffic-routes.json';
import {bindTraffic,type CarPorts} from './bind-traffic.ts';

type ModelID=0|1;
type Spec={prefix:string;head:T.Vector3;tail:T.Vector3;body:string;halfHeight:number;centerHeight:number;wheelRadius:number};
const specs:Record<ModelID,Spec>={
 0:{prefix:'SM_MiniCooperS_',head:new T.Vector3(1.785,.638,.795),tail:new T.Vector3(-1.795,.67,.825),body:'MI_BodyWStaticMesh7',halfHeight:.70,centerHeight:.72,wheelRadius:.335},
 1:{prefix:'SM_SeatLeon_',head:new T.Vector3(2.005,.685,.57),tail:new T.Vector3(-2.02,.665,.896),body:'MI_BodyWStaticMesh4',halfHeight:.72,centerHeight:.74,wheelRadius:.335}
};
type WheelSlice={geometry:T.BufferGeometry,pivot:T.Vector3,key:number};
type Batch={model:ModelID; mesh:T.InstancedMesh; ids:number[]; local:T.Matrix4; pivot?:T.Vector3;frontAxle?:boolean; radius?:number;damageKind?:"paint"|"glass"|"lamp";damageRevision?:Int32Array};
const white=new T.Color(0xffffff),headWarm=new T.Color(0xffedd0),tailRed=new T.Color(0xff210c),indicatorAmber=new T.Color(0xff9a17),lampTint=new T.Color(),gainTint=new T.Color();
const palette=[0xffffff,0x8f9aa8,0x597a97,0xb1a392,0x874d43,0x52565d];
const paint=(i:number,model:ModelID,out=new T.Color())=>out.setHex(palette[(i*7+model*3)%palette.length]);
const sinHash=(n:number)=>{const f=Math.sin(n*17.19+.31)*43758.5453;return f-Math.floor(f)};
function shadingTexture(kind:'halo'|'contact'|'beam'){
 const w=kind==='beam'?128:48,h=kind==='beam'?64:48,data=new Uint8Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=(x+.5)/w,v=(y+.5)/h,xx=u*2-1,zz=v*2-1;
  let a=0;
  if(kind==='beam'){
   // Two lamps, tapered lengthwise illumination; no fullscreen flare.
   const taper=Math.max(0,Math.sin(Math.PI*u))**.75;
   const width=.18+u*.25,l0=Math.exp(-Math.pow((zz-.33)/width,2)),l1=Math.exp(-Math.pow((zz+.33)/width,2));
   a=Math.min(1,(l0+l1)*taper*(1-u*.65));
  }else a=Math.pow(Math.max(0,1-xx*xx-zz*zz),kind==='contact'?2.5:3.5);
  const k=(y*w+x)*4;data[k]=data[k+1]=data[k+2]=255;data[k+3]=Math.round(a*255);
 }
 const tex=new T.DataTexture(data,w,h,T.RGBAFormat);tex.colorSpace=T.SRGBColorSpace;tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true;return tex;
}
function wheelSlices(g:T.BufferGeometry):WheelSlice[]{
 const p=g.attributes.position,idx=g.index;if(!idx)return [];
 const groups=[[],[],[],[]] as number[][];
 for(let i=0;i+2<idx.count;i+=3){
   const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2);
   const x=p.getX(a)+p.getX(b)+p.getX(c),y=p.getY(a)+p.getY(b)+p.getY(c);
   groups[(x>=0?2:0)+(y>=0?1:0)].push(a,b,c);
 }
 const v=new T.Vector3();return groups.flatMap((indices,key)=>{
   if(indices.length<12)return [];
   // Reuse original immutable vertex buffers; only triangle index slices are new.
   const geometry=new T.BufferGeometry();for(const [name,attr] of Object.entries(g.attributes))geometry.setAttribute(name,attr);
   geometry.setIndex(indices);const b=new T.Box3();for(const i of indices)b.expandByPoint(v.fromBufferAttribute(p,i));
   return [{geometry,pivot:b.getCenter(new T.Vector3()),key}];
 });
}
function modelSource(root:T.Object3D,spec:Spec){
 return root.children[0]?.children.find(n=>n.name.startsWith(spec.prefix));
}

/** Vehicles are real source meshes moving on audited lane loops. Moving
 * traffic is a persistent kinematic game actor with explicit HP damage. The
 * same original meshes and oriented query hull remain visible even disabled.
 */
export function createCityTraffic(scene:T.Scene,quality:Quality,initialTime:TimeOfDay,
 getDebris:()=>DynamicSourceDebris[],surface?:MutableSurface,ports?:CarPorts,harbour=false,streetReturn?:StreetReturn){
 const root=scene.getObjectByName('CARLA Town10HD / original authored layout');
 if(!root)return null;
 const sources=[modelSource(root,specs[0]),modelSource(root,specs[1])];if(sources.some(x=>!x))return null;
 const sim=createTrafficSimulation(town10CityTrafficRoutes(paths as TrafficRouteInput[]));
 const group=new T.Group();group.name='Town10 active authored-car traffic';scene.add(group);
 const finishWear=harbour&&harbourPresentation?scuffs():null;
 const batches:Batch[]=[],sourceTriangleCounts=[0,0],tireSupport:[T.Vector3[],T.Vector3[]]=[[],[]];let wheelBatches=0;
 // The V6 converter mapped both vehicle body slots to asphalt diffuse + normal
 // (t_asphalt02), not a real authored paint material. Never edit shared parked
 // source cars. These cloned, simple PBR surface responses correct only traffic.
 const coats:T.MeshPhysicalMaterial[]=[];
 const trafficMats=new Map<T.Material,T.Material>();
 const trafficMaterial=(original:T.Material)=>{
   let replacement=trafficMats.get(original);if(replacement)return replacement;
   if(/^MI_BodyWStaticMesh[47]$/.test(original.name)){
     replacement=new T.MeshPhysicalMaterial({name:original.name,side:original.side,
       color:0xffffff,metalness:.14,roughness:.32,clearcoat:.58,clearcoatRoughness:.21,envMapIntensity:1.11});
     if(harbour&&replacement instanceof T.MeshPhysicalMaterial){
       const coat=replacement;coats.push(coat);
       coat.clearcoat=quality==='high'?.74:0;coat.clearcoatRoughness=.15;
       coat.metalness=.34;coat.roughness=quality==='high'?.36:.296;
       // CARLA body parts are Z-up before the per-car world transform. Keep
       // the fine paint and wheel spray tied to their own local coordinates.
       coat.onBeforeCompile=s=>{
         const body='varying vec3 ihBody;\n';
         s.vertexShader=body+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nihBody=position;');
         s.fragmentShader=body+s.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
           float ihDirt=1.-smoothstep(.13,.70,ihBody.z+.025*sin(ihBody.x*13.+ihBody.y*4.));
           float ihMetal=sin(ihBody.x*245.+ihBody.y*96.)*sin(ihBody.z*311.+ihBody.x*86.);
           ihMetal*=1.-smoothstep(.003,.012,length(fwidth(ihBody)));
           diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.101,.086,.07),.15*ihDirt);
           roughnessFactor+=.168*ihDirt+.029*ihMetal;

         `);
       };
       coat.customProgramCacheKey=()=>'harbour-lacquer-v1';
       if(closeDetail)finishPart(coat,'paint',streetReturn);
       if(finishWear)scuffShader(coat,false);
     }
   } else if(original instanceof T.MeshStandardMaterial&&/^(Rubber(_Inst)?|plastiCbLACK)$/.test(original.name)){
     const m=original.clone();m.color.setHex(original.name==='plastiCbLACK'?0x292d30:0x232629);
     m.metalness=0;m.roughness=original.name==='plastiCbLACK'?.66:.88;m.envMapIntensity=.64;
     if(harbour&&closeDetail)finishPart(m,'rubber');
     replacement=m;
   } else if(harbour&&closeDetail&&original instanceof T.MeshStandardMaterial&&/CoverWheelMat/i.test(original.name)){
     const m=original.clone();finishPart(m,'steel');replacement=m;
   } else if(original instanceof T.MeshStandardMaterial&&original.name==='GlassInstance'){
     const m=original.clone();m.color.setHex(0x26343f);m.metalness=harbour?.39:.20;m.roughness=harbour?.157:.24;m.envMapIntensity=harbour?1.08:.94;
     if(harbour&&closeDetail){cabin(m);finishPart(m,'glass',streetReturn)}
     if(finishWear)scuffShader(m,true);
     replacement=m;
   } else return original;
   trafficMats.set(original,replacement);return replacement;
 };
 for(let model=0 as ModelID;model<=1;model=(model+1) as ModelID){
  const ids=sim.cars.flatMap((c,i)=>c.model===model?[i]:[]),node=sources[model]!,spec=specs[model],inv=node.matrixWorld.clone().invert();
  const staticParts=new Map<T.Material,{geometry:T.BufferGeometry;local:T.Matrix4}[]>();
  const wheels:{material:T.Material;slice:WheelSlice;local:T.Matrix4;isTire:boolean}[]=[];
  node.traverse(n=>{
    const m=n as T.Mesh;if(!m.isMesh||Array.isArray(m.material)||!m.geometry.attributes.position)return;
    const g=m.geometry,p=g.attributes.position;sourceTriangleCounts[model]+=(g.index?.count??p.count)/3;
    if(!g.boundingBox)g.computeBoundingBox();
    const local=inv.clone().multiply(m.matrixWorld);
    const tire=m.material.name==='Rubber_Inst'&&p.count>3000&&g.boundingBox!.max.z<.77;
    const rim=/CoverWheelMat/i.test(m.material.name);
    if(tire||rim){for(const slice of wheelSlices(g))wheels.push({material:m.material,slice,local,isTire:tire});}
    else {let parts=staticParts.get(m.material);if(!parts)staticParts.set(m.material,parts=[]);parts.push({geometry:g,local});}
  });
  // Aggressively reduce primitive drawcalls while preserving exact authored attributes/materials.
  for(const [mat,parts] of staticParts){
    const groups=new Map<string,typeof parts>();
    for(const part of parts){const k=Object.keys(part.geometry.attributes).sort().join('|');let a=groups.get(k);if(!a)groups.set(k,a=[]);a.push(part);}
    for(const a of groups.values()){
      let list=a;
      if(a.length>1){
        const gs=a.map(x=>x.geometry.clone().applyMatrix4(x.local));const merged=mergeGeometries(gs,false);for(const g of gs)g.dispose();
        if(merged)list=[{geometry:merged,local:new T.Matrix4()}];
      }
      for(const part of list){
        const mesh=new T.InstancedMesh(part.geometry,trafficMaterial(mat),ids.length);mesh.name='Traffic '+spec.prefix+mat.name;mesh.frustumCulled=false;
        mesh.castShadow=mat.name===spec.body;mesh.receiveShadow=true;group.add(mesh);
        const damageKind=mat.name===spec.body?"paint":mat.name==="GlassInstance"?"glass":/LightFrontMat|LightBackMat|CarLight_Glass|Lights_Normal_Mat/i.test(mat.name)?"lamp":undefined;
        const damageRevision=damageKind?new Int32Array(ids.length).fill(-1):undefined;
        if(damageKind)for(let j=0;j<ids.length;j++)mesh.setColorAt(j,damageKind==="paint"?paint(ids[j],model):white);
        if(damageKind==='glass'||damageKind==='paint')finishWear?.register(mesh,ids,part.local);
        batches.push({model,mesh,ids,local:part.local,damageKind,damageRevision});
      }
    }
  }
  const tirePivot=new Map<number,T.Vector3>();
  for(const w of wheels)if(w.isTire){tirePivot.set(w.slice.key,w.slice.pivot.clone());const foot=w.slice.pivot.clone().applyMatrix4(w.local);foot.z-=spec.wheelRadius;tireSupport[model].push(foot);}
  for(const w of wheels){const mesh=new T.InstancedMesh(w.slice.geometry,trafficMaterial(w.material),ids.length);mesh.name='Traffic actual rotating wheel '+spec.prefix+w.slice.key;mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=true;group.add(mesh);
    batches.push({model,mesh,ids,local:w.local,pivot:tirePivot.get(w.slice.key)??w.slice.pivot,frontAxle:w.slice.key>=2,radius:spec.wheelRadius});wheelBatches++;
  }
 }
 const count=sim.cars.length,plane=new T.PlaneGeometry(1,1),sphere=new T.SphereGeometry(1,7,5);
 const headCore=new T.InstancedMesh(sphere,new T.MeshBasicMaterial({color:0xffffff}),count*2);
 const tailCore=new T.InstancedMesh(sphere,new T.MeshBasicMaterial({color:0xffffff}),count*2);
 headCore.name='Actual front lamp sockets';tailCore.name='Actual brake/tail lamp sockets';
 const haloMat=new T.MeshBasicMaterial({map:shadingTexture('halo'),color:0xffffff,transparent:true,depthWrite:false,depthTest:true,blending:T.AdditiveBlending,opacity:.50});
 const halos=new T.InstancedMesh(plane,haloMat,count*4);halos.name='Near-to-far lens glow, no full-screen bloom';
 const beamMat=new T.MeshBasicMaterial({map:shadingTexture('beam'),color:0xffffff,transparent:true,depthWrite:false,depthTest:true,blending:T.AdditiveBlending,opacity:.12});
 const beams=new T.InstancedMesh(plane,beamMat,count);beams.name='Distant soft headlamp pavement irradiance proxy';
 const contactMat=new T.MeshBasicMaterial({map:shadingTexture('contact'),color:0x090c11,transparent:true,depthWrite:false,depthTest:true,opacity:.31});
 const contacts=new T.InstancedMesh(plane,contactMat,count);contacts.name='Actual moving vehicle contact occlusion';
 for(const m of [headCore,tailCore,halos,beams,contacts]){m.frustumCulled=false;group.add(m)}
 const spotlight=new T.SpotLight(0xffecd1,0,22,.29,.75,2);spotlight.name='Nearest visible car actual headlight irradiance';group.add(spotlight,spotlight.target);
 const zero=new T.Matrix4().makeScale(0,0,0),tmp=new T.Matrix4(),wheel=new T.Matrix4(),steer=new T.Matrix4(),pivotMove=new T.Matrix4(),back=new T.Matrix4();
 const xaxis=new T.Vector3(),yaxis=new T.Vector3(),up=new T.Vector3(0,1,0),p=new T.Vector3(),localP=new T.Vector3(),scale=new T.Vector3(),q=new T.Quaternion(),identity=new T.Quaternion();
 const worldMatrices=sim.cars.map(()=>new T.Matrix4()),bodyPositions=sim.cars.map(()=>new T.Vector3());
 const bodies=sim.cars.map((c,i)=>({id:c.id,position:bodyPositions[i],rotation:new T.Quaternion(),half:new T.Vector3(c.halfLength-.07,c.halfWidth-.04,specs[c.model].halfHeight)}));
 const bounds=sim.cars.map(()=>new T.Box3());
 const grip=bindTraffic(sim.cars,bodies,ports);
 const fittings=harbour&&closeDetail?motorDetail(group,sim.cars,specs,tireSupport):undefined;
 const wrecks=new Map<string,{roll:number;pitch:number}>(),rotX=new T.Matrix4(),rotY=new T.Matrix4();
 let mode=initialTime,preset=quality,activeSpot:string|null=null,dirty=true,visibleHeadCount=0,visibleTailCount=0;
 const damageTint=new T.Color(),scuffTint=new T.Color(0x625b54);
 const obstacleTmp:TrafficObstacle[]=[],rotM=new T.Matrix4();
 const containsSurface=(x:number,z:number)=>surface?((surface as MutableSurface&{containsXZ?:(x:number,z:number)=>boolean}).containsXZ?.(x,z)??(x>=-5&&x<=11&&z>=-20&&z<=-5)):false;
 const height=(x:number,z:number)=>{
   // The authored road is genuinely level. Only the registered local terrain
   // patch can change it; reject holes as route obstructions rather than fly over them.
   if(!surface||!containsSurface(x,z))return 0;
   const d=surface.sampleHeight(x,z);return d?.current??0;
 };
 const roadBlocked=(x:number,z:number)=>{
   if(!surface||!containsSurface(x,z))return false;
   // Untouched/restored authored road has no meaningful surface loss; avoid
   // exact per-car lookahead triangle rays until actual deformation exists.
   if(!surface.hasDeformation())return false;
   const d=surface.sampleHeight(x,z);return d?.current!=null&&d.original!=null&&Math.abs(d.current-d.original)>.18;
 };
 function updateTransforms(){
   for(let i=0;i<sim.cars.length;i++){
     const c=sim.cars[i],s=specs[c.model],w=worldMatrices[i],load=grip.loads.get(c.id);
     const y=load?load.p.y-s.centerHeight:height(c.x,c.z);
     xaxis.set(c.dx,0,c.dz);yaxis.crossVectors(up,xaxis).normalize();
     w.makeBasis(xaxis,yaxis,up).setPosition(c.x,y,c.z);
     const wreck=wrecks.get(c.id);
     if(c.damageState==='disabled'&&wreck&&(!load||load.phase==='rest')){
       // Rotate the original whole source car and its exact query hull together.
       // Rest on a measured original wheel contact rather than sinking wheels
       // through asphalt or spawning an unrelated wreck placeholder.
       w.multiply(rotX.makeRotationX(wreck.roll)).multiply(rotY.makeRotationY(wreck.pitch));
       let floor=Infinity,base=Infinity;const e=w.elements;
       for(const q of tireSupport[c.model]){base=Math.min(base,q.z);floor=Math.min(floor,e[1]*q.x+e[5]*q.y+e[9]*q.z);}
       if(Number.isFinite(floor)&&Number.isFinite(base))w.elements[13]+=Math.max(0,base-floor);
     }
     const b=bodies[i],e=w.elements;b.rotation.setFromRotationMatrix(w);b.position.set(0,0,s.centerHeight).applyMatrix4(w);
     const eX=Math.abs(e[0])*b.half.x+Math.abs(e[4])*b.half.y+Math.abs(e[8])*b.half.z;
     const eY=Math.abs(e[1])*b.half.x+Math.abs(e[5])*b.half.y+Math.abs(e[9])*b.half.z;
     const eZ=Math.abs(e[2])*b.half.x+Math.abs(e[6])*b.half.y+Math.abs(e[10])*b.half.z;
     bounds[i].min.set(b.position.x-eX,b.position.y-eY,b.position.z-eZ);bounds[i].max.set(b.position.x+eX,b.position.y+eY,b.position.z+eZ);
   }
 }
 updateTransforms();
 let damageEnabled=false,damageVisual:ReturnType<typeof createTrafficDamageVisual>|null=null;
  const confirmedDamage=createTrafficDamageController(sim,bodies,hit=>{
   dirty=true;damageVisual?.hit(hit);
   if(finishWear){
    const i=sim.cars.findIndex(c=>c.id===hit.id);
    if(i>=0)finishWear.hit(i,worldMatrices[i],hit.point,hit.strength)
   }
   if(hit.state==='disabled'&&!wrecks.has(hit.id)){
     const c=sim.cars.find(a=>a.id===hit.id);if(!c)return;
     const direction=hit.direction??{x:c.x-hit.point.x,y:0,z:c.z-hit.point.z};
     const side=direction.x*c.dz-direction.z*c.dx,forward=direction.x*c.dx+direction.z*c.dz;
     // Small lasting impact-dependent cant; contact/collider/source matrix
     // change atomically at the same real hit, no moving invisible obstacle.
     wrecks.set(hit.id,{roll:(side===0?(sinHash(c.arc)>.5?1:-1):Math.sign(side))*(.056+hit.strength*.032),pitch:Math.max(-.036,Math.min(.036,forward*.036))});
     updateTransforms();
   }
 });
 const setDamageEnabled=(enabled:boolean)=>{if(damageEnabled===enabled)return;damageEnabled=enabled;
   if(enabled&&!damageVisual)damageVisual=createTrafficDamageVisual(group,preset,()=>sim.cars,()=>worldMatrices);
   if(!enabled){finishWear?.clear();confirmedDamage.reset();damageVisual?.reset();}dirty=true;};
 function step(dt:number,player:T.Vector3,walkers:readonly TrafficObstacle[]=[],alarm?:Alarm){
   const debris=getDebris();if(damageEnabled)confirmedDamage.stepDebris(dt,debris);
   obstacleTmp.length=0;
   obstacleTmp.push({x:player.x,z:player.z,radius:.36,kind:'player',minY:player.y,maxY:player.y+1.88});
   obstacleTmp.push(...walkers);
   for(const piece of debris){
     rotM.makeRotationFromQuaternion(piece.rotation);const a=rotM.elements,h=piece.half;
     const hx=Math.abs(a[0])*h.x+Math.abs(a[4])*h.y+Math.abs(a[8])*h.z,hy=Math.abs(a[1])*h.x+Math.abs(a[5])*h.y+Math.abs(a[9])*h.z,hz=Math.abs(a[2])*h.x+Math.abs(a[6])*h.y+Math.abs(a[10])*h.z;
     if(piece.position.y-hy>1.68||piece.position.y+hy<.04)continue;
     obstacleTmp.push({x:piece.position.x,z:piece.position.z,radius:Math.max(.15,Math.max(hx,hz)),kind:'debris',minY:piece.position.y-hy,maxY:piece.position.y+hy});
   }
   grip.step(dt);
   for(const l of grip.loads.values())if(l.p.y<2.4)obstacleTmp.push({x:l.p.x,z:l.p.z,radius:2,kind:'static'});
   sim.step(dt,{obstacles:obstacleTmp,roadBlocked,alarm,displaced:grip.displaced});updateTransforms();if(damageEnabled)damageVisual?.step(dt,player);dirty=true;
 }
 function reset(){finishWear?.clear();grip.reset();sim.reset();wrecks.clear();updateTransforms();confirmedDamage.reset();damageVisual?.reset();dirty=true;activeSpot=null;spotlight.intensity=0;visibleHeadCount=visibleTailCount=0;}
 // All parts of a car share one conservative visibility decision. Keep
 // simulation IDs untouched and append offscreen casters for the sun pass.
 const rows=new Map<number[],{order:Uint32Array,visible:number,casters:number}>();
 const extents=new Map<ModelID,number>();
 for(const b of batches){
  if(!rows.has(b.ids))rows.set(b.ids,{order:new Uint32Array(b.ids.length),visible:0,casters:0});
  const row=rows.get(b.ids)!;
  if(b.mesh.castShadow){
   b.mesh.onBeforeShadow=()=>{b.mesh.count=row.casters};
   b.mesh.onAfterShadow=()=>{b.mesh.count=row.visible};
  }
  const g=b.mesh.geometry;
  if(!g.boundingSphere)g.computeBoundingSphere();
  const bound=g.boundingSphere!;
  // Any wheel spin and steering rotation are bounded by the orbit
  // about the original pivot, even during a turn or a rollover.
  const radius=bound.radius+(b.pivot?b.pivot.length()+bound.center.distanceTo(b.pivot):bound.center.length());
  const reach=new T.Vector3().setFromMatrixPosition(b.local).length()+radius*b.local.getMaxScaleOnAxis();
  extents.set(b.model,Math.max(extents.get(b.model)??0,reach+.12));
 }
 const inView=new Uint8Array(sim.cars.length).fill(255),carClip=new T.Matrix4(),lastClip=new T.Matrix4();
 const carFrustum=new T.Frustum(),carSphere=new T.Sphere();
 const lastSunClip=new T.Matrix4();
 function render(camera:T.Camera,player:T.Vector3,sun?:T.DirectionalLight){
   fittings?.(camera,worldMatrices,preset);
   carClip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
   const changed=dirty;let visibilityChanged=false;
   // Keep off-camera bodies that are inside the sun's frustum. A change in
   // light direction also invalidates a stationary vehicle's draw order.
   const shadow=sun?.castShadow?sun.shadow:undefined;
   if(shadow&&sun)shadow.updateMatrices(sun);
   if(!dirty&&carClip.equals(lastClip)&&(!shadow||lastSunClip.equals(shadow.matrix))){if(damageEnabled)damageVisual?.render(camera);return;}dirty=false;
   if(shadow)lastSunClip.copy(shadow.matrix);
   const lightView=shadow?.getFrustum();
   lastClip.copy(carClip);carFrustum.setFromProjectionMatrix(carClip,camera.coordinateSystem);
   for(let i=0;i<worldMatrices.length;i++){
    const w=worldMatrices[i];carSphere.center.setFromMatrixPosition(w);
    carSphere.radius=(extents.get(sim.cars[i].model)??Infinity)*w.getMaxScaleOnAxis();
    const visible=carFrustum.intersectsSphere(carSphere)?1:!lightView||lightView.intersectsSphere(carSphere)?2:0;
    if(inView[i]!==visible)visibilityChanged=true;
    inView[i]=visible;
   }
   if(visibilityChanged)for(const [ids,row] of rows){
     let visible=0;
     for(let j=0;j<ids.length;j++){
       if(inView[ids[j]]===1)row.order[visible++]=j;
     }
     row.visible=visible;
     for(let j=0;j<ids.length;j++)if(inView[ids[j]]===2)row.order[visible++]=j;
     row.casters=visible;
     for(let j=0;j<ids.length;j++)if(!inView[ids[j]])row.order[visible++]=j;
   }
   finishWear?.pack(rows,visibilityChanged);
   if(changed||visibilityChanged)for(const batch of batches){
     const row=rows.get(batch.ids)!;
     const end=batch.mesh.castShadow?row.casters:row.visible;
     let count=0;
     for(let slot=0;slot<end;slot++){
       const j=row.order[slot];
       const i=batch.ids[j],c=sim.cars[i];tmp.copy(worldMatrices[i]).multiply(batch.local);
       if(batch.pivot){pivotMove.makeTranslation(batch.pivot.x,batch.pivot.y,batch.pivot.z);back.makeTranslation(-batch.pivot.x,-batch.pivot.y,-batch.pivot.z);wheel.makeRotationY(c.travel/(batch.radius??.335));tmp.multiply(pivotMove);if(batch.frontAxle)tmp.multiply(steer.makeRotationZ(c.steering));tmp.multiply(wheel).multiply(back);}
       batch.mesh.setMatrixAt(count++,tmp);
       if(batch.damageKind&&(visibilityChanged||batch.damageRevision![j]!==c.damageRevision)){
        batch.damageRevision![j]=c.damageRevision;const wear=1-c.hp/100;
        if(batch.damageKind==="paint"){paint(i,c.model,damageTint);damageTint.lerp(scuffTint,wear*.66).multiplyScalar(1-.23*wear);}
        else if(batch.damageKind==="glass")damageTint.copy(white).multiplyScalar(1-.43*wear);
        else damageTint.copy(white).multiplyScalar(c.damageState==="disabled"?.42:1-.25*wear);
        batch.mesh.setColorAt(slot,damageTint);if(batch.mesh.instanceColor)batch.mesh.instanceColor.needsUpdate=true;
       }
     }
     batch.mesh.count=row.visible;
     if(count){
       const attr=batch.mesh.instanceMatrix;
       attr.clearUpdateRanges();
       if(count<attr.count)attr.addUpdateRange(0,count*16);
       attr.needsUpdate=true;
     }
   }
   const lit=mode==='evening'||mode==='night';let closest=22*22,spotIndex=-1;visibleHeadCount=visibleTailCount=0;
   headCore.visible=true;tailCore.visible=true;halos.visible=lit&&preset!=='low';beams.visible=lit&&preset!=='low';contacts.visible=true;
   for(let i=0;i<sim.cars.length;i++){
     const c=sim.cars[i],w=worldMatrices[i],spec=specs[c.model],dist=Math.hypot(c.x-camera.position.x,c.z-camera.position.z);
     const dPlayer=(c.x-player.x)**2+(c.z-player.z)**2;
     if(lit&&(c.lamps&3)!==0&&c.damageState!=='disabled'&&dPlayer<closest&&Math.abs(player.y-bodyPositions[i].y)<7){closest=dPlayer;spotIndex=i;}
     const hazards=c.damageState==='damaged'||c.alertUntil>sim.clock()&&c.alertLevel>.48;
     const blink=c.damageState!=='disabled'&&((sim.clock()+c.lampPhase)%.83)<.40;
     for(let side=0;side<2;side++){
       const sgn=side?1:-1;localP.set(spec.head.x,spec.head.y*sgn,spec.head.z);
       // Actual core shape follows vehicle's original local basis.
       const indicating=blink&&(hazards||c.signal===sgn);
       const frontAmber=indicating&&(c.lamps&(1<<side))!==0;
       const rearAmber=indicating&&(c.lamps&(1<<(2+side)))!==0;
       const headOn=lit&&(c.lamps&(1<<side))!==0&&c.damageState!=="disabled";if(headOn)visibleHeadCount++;
       tmp.compose(localP,identity,scale.set(.034,.118,.075)).premultiply(w);headCore.setMatrixAt(i*2+side,headOn||frontAmber?tmp:zero);headCore.setColorAt(i*2+side,frontAmber?indicatorAmber:headWarm);
       p.copy(localP).applyMatrix4(w);
       const facing=T.MathUtils.clamp(((camera.position.x-p.x)*c.dx+(camera.position.z-p.z)*c.dz)/Math.max(1,dist),0,1);
       q.copy(camera.quaternion);const glowSize=T.MathUtils.clamp(.43+dist*.010+Math.abs(camera.position.y-p.y)*.011,.43,1.92);
       tmp.compose(p,q,scale.set(glowSize,glowSize,1));halos.setMatrixAt(i*4+side,headOn||frontAmber?tmp:zero);halos.setColorAt(i*4+side,gainTint.copy(frontAmber?indicatorAmber:headWarm).multiplyScalar(.38+facing*1.45));
       localP.set(spec.tail.x,spec.tail.y*sgn,spec.tail.z);
       tmp.compose(localP,identity,scale.set(.031,.095,.075)).premultiply(w);
       const tailOn=(lit||c.braking||rearAmber)&&(c.lamps&(1<<(2+side)))!==0&&c.damageState!=="disabled";if(tailOn)visibleTailCount++;tailCore.setMatrixAt(i*2+side,tailOn?tmp:zero);
       const tailColor=rearAmber?indicatorAmber:lampTint.copy(tailRed).multiplyScalar(c.braking?2.6:.85);tailCore.setColorAt(i*2+side,tailColor);
       p.copy(localP).applyMatrix4(w);const backFacing=T.MathUtils.clamp(-((camera.position.x-p.x)*c.dx+(camera.position.z-p.z)*c.dz)/Math.max(1,dist),0,1);
       tmp.compose(p,q,scale.set(glowSize*.64,glowSize*.64,1));halos.setMatrixAt(i*4+2+side,tailOn?tmp:zero);halos.setColorAt(i*4+2+side,gainTint.copy(tailColor).multiplyScalar(.38+backFacing*.78));
     }
     // Projected spill remains deliberately understated. The nearest spot
     // physically illuminates geometry, and distant cars do not each add lights.
     localP.set(spec.head.x+4.8,0,.028);tmp.compose(localP,identity,scale.set(9.8,3.5,1)).premultiply(w);beams.setMatrixAt(i,lit&&(c.lamps&3)!==0?tmp:zero);
     beams.setColorAt(i,gainTint.copy(headWarm).multiplyScalar((dist>50?1.2:.7)*((c.lamps&3)===3?1:.48)));
     localP.set(0,0,.015);tmp.compose(localP,identity,scale.set(c.halfLength*2.22,c.halfWidth*2.28,1)).premultiply(w);contacts.setMatrixAt(i,grip.displaced.has(c.id)&&grip.loads.get(c.id)?.phase!=='rest'?zero:tmp);
   }
   for(const m of [headCore,tailCore,halos,beams,contacts]){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
   beamMat.opacity=mode==='night'?.23:.16;
   if(spotIndex>=0&&preset!=='low'){
     const c=sim.cars[spotIndex],spec=specs[c.model];localP.set(spec.head.x+.08,0,spec.head.z);spotlight.position.copy(localP).applyMatrix4(worldMatrices[spotIndex]);
     spotlight.target.position.set(c.x+c.dx*15,height(c.x,c.z)+.02,c.z+c.dz*15);
     spotlight.intensity=(mode==='night'?76:49)*((c.lamps&3)===3?1:.48);activeSpot=c.id;
   }else{spotlight.intensity=0;activeSpot=null;}
   if(damageEnabled)damageVisual?.render(camera);
 }
 const setQuality=(v:Quality)=>{
   preset=v;damageVisual?.setQuality(v);dirty=true;
   for(const coat of coats){coat.clearcoat=v==='high'?.74:0;coat.roughness=v==='high'?.36:.296;}
 };
 const setTime=(t:TimeOfDay)=>{mode=t;dirty=true;if(t==='day'||t==='morning')spotlight.intensity=0;};
 const nearby=(player?:T.Vector3)=>sim.cars.flatMap((c,i)=>!player||(c.x-player.x)**2+(c.z-player.z)**2<36*36?[i]:[]);
 const repair=(id:string)=>{if(!damageEnabled||!sim.restore(id))return false;finishWear?.clear(sim.cars.findIndex(c=>c.id===id));wrecks.delete(id);updateTransforms();dirty=true;return true};
 return {repair,cars:()=>sim.cars as readonly Readonly<(typeof sim.cars)[number]>[],step,render,reset,setQuality,setTime,setDamageEnabled,damage:(e:CityDamageEvent,reachable?:CityDamageReachable)=>damageEnabled?confirmedDamage.damage(e,reachable):noCityDamage(),raycast:(o:CityDamagePoint,d:CityDamagePoint,m:number)=>damageEnabled?confirmedDamage.raycast(o,d,m):undefined,drainDamageEvents:()=>damageEnabled?confirmedDamage.drainDamageEvents():[],damageStats:()=>({enabled:damageEnabled,...confirmedDamage.damageStats(),visual:damageVisual?.stats()??null}),impact:(p:T.Vector3)=>sim.impact(p.x,p.z,7.5),
  alert:(p:{x:number;z:number},radius:number,strength:number,urgency?:'hostile')=>sim.alert(p.x,p.z,radius,strength,urgency),
  grip,navigationBodies:(player?:T.Vector3)=>nearby(player).map(i=>bodies[i]),
  pedestrianCarStates:()=>sim.cars.filter(c=>!grip.displaced.has(c.id)||grip.loads.get(c.id)?.phase==='rest').map(c=>({id:c.id,position:[c.x,0,c.z],heading:[c.dx,0,c.dz],speed:c.speed,model:c.model})),
  audioSources:()=>sim.cars.map((c,i)=>({id:c.id,point:bodies[i].position,speed:c.speed,
    vx:harbour?c.dx*c.speed:undefined,vz:harbour?c.dz*c.speed:undefined,disabled:c.damageState==='disabled'})),
  cameraBounds:(player?:T.Vector3)=>nearby(player).map(i=>bounds[i]),
  stats:()=>({...sim.stats(),sourceModels:specs[0].prefix+' + '+specs[1].prefix,sourceTriangleCounts,correctedTrafficMaterials:[...trafficMats.keys()].map(m=>m.name),batches:batches.length,rotatingWheelBatches:wheelBatches,visibleHeadLamps:visibleHeadCount,visibleTailLamps:visibleTailCount,activeHeadlight:activeSpot,mode,actualDamage:{enabled:damageEnabled,...confirmedDamage.damageStats(),visual:damageVisual?.stats()??null},wrecks:[...wrecks].map(([id,v])=>({id,...v,body:bodies.find(b=>b.id===id)?.position.toArray()})),collisionMode:'original oriented source hull shares normal or impact-canted chassis matrix; disabled remains stationary physical obstacle'})};
}
