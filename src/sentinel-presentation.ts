import * as T from 'three';

type V=T.Vector3;
type Role='dormant'|'hostile'|'ally'|'frozen'|'destroyed';
type Phase='pursue'|'windup'|'recover';
export interface SentinelVisualFrame {
 role:Role; ally:boolean; awaken:number; energy:number; health:number;
 phase:Phase; strike:'orb'|'sweep'; phaseRemaining:number; windLength:number;
 hitTime:number; base:V; target?:V;
}
export interface SentinelIncident {point:V;color:T.Color;intensity:number;distance:number}
type MaskBuilder=(texture:T.Texture)=>T.Texture|undefined;
const clamp=(n:number)=>T.MathUtils.clamp(Number.isFinite(n)?n:0,0,1);
const smooth=(n:number,a:number,b:number)=>T.MathUtils.smoothstep(n,a,b);
const v=()=>new T.Vector3();
const neutral=new T.Color(0x101819),hostile=new T.Color(0xff8f46),allyGreen=new T.Color(0x45efa0),frost=new T.Color(0x74aeb9),pale=new T.Color(0xffe0b0),mint=new T.Color(0xd5ffe6);
const reserveDark=new T.Color(0x24211c);

export function sentinelStyle(f:SentinelVisualFrame){
 const awake=clamp(f.awaken),reserve=clamp(f.energy/100),active=f.role==='hostile'||f.role==='ally'||f.role==='frozen';
 const freezing=f.role==='frozen',dead=f.role==='destroyed'||f.role==='dormant'||f.health<=0;
 const on=active&&!dead?awake:0,optic=smooth(on,.68,.95),torso=smooth(on,.18,.68);
 const charging=f.phase==='windup'&&on>.999&&!freezing&&!dead;
 const released=f.phase==='recover'&&on>.999&&!freezing&&!dead;
 const progress=charging?clamp(1-f.phaseRemaining/Math.max(.05,f.windLength)):0;
 // Coolant/storage lens follows actual rival reserve; allied machine source
 // retains its own status, not the player's separate absorbed reserve.
 const fuel=f.ally?1:reserve;
 return {
  on,freezing,dead,charging,released,progress,fuel,
  optic:optic*(freezing?.22:.72+.48*fuel),
  chest:torso*(freezing?.16:.055+.82*fuel),
  atlas:torso*(freezing?.16:.20+.30*fuel),
  cannon:charging&&f.strike==='orb'?smooth(progress,.08,.92):0,
  // Real phase-derived range warning; never claims a hit at a target point.
  sweep:charging&&f.strike==='sweep'?smooth(progress,0,.75):0,
  aimWeight:charging&&f.strike==='orb'?smooth(progress,.015,.75):released&&f.strike==='orb'?smooth(f.phaseRemaining,.06,.48):0,
  color:freezing?frost:f.ally?allyGreen:hostile,
 };
}

/** Original cyan emissive atlas carries location/coverage, not an amber hue.
 * Recolor by reusing its exact nonzero coverage as a scalar signal. Source PNG,
 * original material map, UVs and all other PBR texture bytes remain untouched. */
export function neutralMaskRGBA(source:ArrayLike<number>){
 const out=new Uint8ClampedArray(source.length);
 for(let i=0;i<source.length;i+=4){const q=Math.max(source[i]??0,source[i+1]??0,source[i+2]??0);out[i]=out[i+1]=out[i+2]=q;out[i+3]=source[i+3]??255;}
 return out;
}
function authoredMask(texture:T.Texture):T.Texture|undefined{
 if(typeof document==='undefined')return;
 try{
  const image=texture.image as CanvasImageSource & {width:number;height:number};
  if(!image||!Number.isFinite(image.width*image.height)||image.width<2||image.height<2)return;
  // Existing source mask 2048² sparse channels, derive at max 1024 to keep
  // incremental VRAM ~5.33 MiB including mips instead of another 16MiB base.
  const scale=Math.min(1,1024/Math.max(image.width,image.height)),w=Math.ceil(image.width*scale),h=Math.ceil(image.height*scale);
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return;
  ctx.drawImage(image,0,0,w,h);
  const rgba=ctx.getImageData(0,0,w,h);rgba.data.set(neutralMaskRGBA(rgba.data));ctx.putImageData(rgba,0,0);
  const mask=new T.CanvasTexture(canvas);mask.name='Sentinel original emissive atlas scalar coverage';
  mask.colorSpace=texture.colorSpace;mask.flipY=texture.flipY;mask.wrapS=texture.wrapS;mask.wrapT=texture.wrapT;
  mask.minFilter=texture.minFilter;mask.magFilter=texture.magFilter;mask.anisotropy=texture.anisotropy;
  mask.channel=texture.channel;mask.repeat.copy(texture.repeat);mask.offset.copy(texture.offset);mask.center.copy(texture.center);mask.rotation=texture.rotation;mask.matrixAutoUpdate=texture.matrixAutoUpdate;mask.matrix.copy(texture.matrix);
  mask.generateMipmaps=texture.generateMipmaps;mask.needsUpdate=true;return mask;
 }catch{return undefined;}
}
function resolve(root:T.Object3D,name:string){return root.getObjectByName(name)??root.getObjectByName(T.PropertyBinding.sanitizeNodeName(name))}
export function resolveSentinelSockets(root:T.Object3D){
 return {hand:resolve(root,'hand.R'),cannon:resolve(root,'cannon.R'),port:resolve(root,'cannonrotator.R'),
  flaps:[1,2,3].map(i=>resolve(root,'cannonflap'+i+'.R')),eyes:resolve(root,'eyes'),chest:resolve(root,'chest')};
}

type TriRole='eyes'|'chest'|'cannonR';
export function classifySourceEmitter(m:T.SkinnedMesh){
 const index=m.geometry.index,indices=m.geometry.attributes.skinIndex,weights=m.geometry.attributes.skinWeight;
 if(!index||!indices||!weights)return undefined;
 const triangles:Record<TriRole,number[]>={eyes:[],chest:[],cannonR:[]};
 for(let i=0;i<index.count;i+=3){
  let role:TriRole|undefined;
  for(let j=0;j<3;j++){
   const a=index.getX(i+j);let dominant=0,weight=0;
   for(let k=0;k<4;k++){const w=weights.getComponent(a,k);if(w>weight){dominant=indices.getComponent(a,k);weight=w}}
   const n=m.skeleton.bones[dominant]?.name;
   if(weight<.999||!(n==='eyes'||n==='chest'||n==='cannonR'))return undefined;
   if(role&&role!==n)return undefined;role=n;
  }
  if(!role)return undefined;
  for(let j=0;j<3;j++)triangles[role].push(index.getX(i+j));
 }
 return triangles;
}
/** A bounded mechanical swivel on the native cannon joint only. It preserves
 * animated hand/forearm and cannon pivot position, skin binding, original flap
 * animation and existing real projectile origin/direction/timing. */
export function createSourceCannonAim(sockets:ReturnType<typeof resolveSentinelSockets>){
 let saved:T.Quaternion|undefined,angle=0,alignment:number|null=null;
 const axis=v(),desired=v(),pivot=v(),port=v(),current=new T.Quaternion(),inverse=new T.Quaternion(),delta=new T.Quaternion(),limited=new T.Quaternion();
 function restore(){
  if(saved&&sockets.cannon){sockets.cannon.quaternion.copy(saved);sockets.cannon.updateWorldMatrix(true,true);}
  saved=undefined;angle=0;alignment=null;
 }
 function apply(target:V|undefined,weight:number){
  restore();const {cannon,port:portBone}=sockets;if(!target||!cannon?.parent||!portBone||weight<=1e-4)return;
  cannon.getWorldPosition(pivot);portBone.getWorldPosition(port);axis.copy(port).sub(pivot);
  desired.copy(target).sub(pivot);if(axis.lengthSq()<.001||desired.lengthSq()<.001)return;
  axis.normalize();desired.normalize();delta.setFromUnitVectors(axis,desired);
  angle=Math.min(2.02,delta.angleTo(new T.Quaternion()))*clamp(weight);
  const scale=Math.min(1,angle/Math.max(.0001,delta.angleTo(new T.Quaternion())));
  limited.identity().slerp(delta,scale);
  saved=cannon.quaternion.clone();cannon.getWorldQuaternion(current);cannon.parent.getWorldQuaternion(inverse).invert();
  cannon.quaternion.copy(inverse.multiply(limited.multiply(current))).normalize();cannon.updateWorldMatrix(true,true);
  portBone.getWorldPosition(port);alignment=axis.copy(port).sub(pivot).normalize().dot(desired);
 }
 return {restore,apply,stats:()=>({angle,alignment,active:!!saved,maxAngle:2.02})};
}

/** Existing source has no authored melee clip. This small additive mechanical
 * coil/open/recover layer uses native torso and upper-arm joints over the
 * source combat stance (no fictional authored animation, no translations).
 * Melee's actual body-volume/range collision remains completely unchanged. */
export function createSourceSweepPose(root:T.Object3D){
 const bones=[resolve(root,'chest'),resolve(root,'upper_arm.R'),resolve(root,'upper_arm.L')];
 const saved=new Map<T.Object3D,T.Quaternion>(),axis=new T.Vector3(0,1,0),q=new T.Quaternion(),inv=new T.Quaternion(),current=new T.Quaternion();
 let swing=0;
 function restore(){for(const [bone,old] of saved)bone.quaternion.copy(old);if(saved.size)root.updateWorldMatrix(true,true);saved.clear();swing=0}
 function apply(progress:number|undefined,recovery:number|undefined){
  restore();
  if(progress!==undefined){
   const p=clamp(progress);swing=-.20*smooth(p,0,.55)+.40*smooth(p,.58,.98);
  }else if(recovery!==undefined)swing=.20*smooth(clamp(recovery),0,1);
  if(Math.abs(swing)<1e-5)return;
  // Absolute world up is stable while the authored parent rotates; each
  // rotation converts back to the actual parent local orientation.
  for(const [i,b] of bones.entries()){
   if(!b?.parent)continue;
   saved.set(b,b.quaternion.clone());b.getWorldQuaternion(current);b.parent.getWorldQuaternion(inv).invert();
   q.setFromAxisAngle(axis,swing*[.40,1.0,-.42][i]);b.quaternion.copy(inv.multiply(q.multiply(current))).normalize();b.updateWorldMatrix(true,true);
  }
 }
 return {restore,apply,stats:()=>({nativeJoints:bones.filter(Boolean).length,swing,active:saved.size>0})};
}

export function createSentinelPresentation(root:T.Object3D,parent:T.Object3D,maskBuilder:MaskBuilder=authoredMask){
 const sockets=resolveSentinelSockets(root),aim=createSourceCannonAim(sockets),sweepPose=createSourceSweepPose(root);
 function beforePose(){sweepPose.restore();aim.restore()}
 const meshes:T.Mesh[]=[];root.traverse(o=>{if((o as T.Mesh).isMesh)meshes.push(o as T.Mesh)});
 const sourceAtlases=[...new Set(meshes.flatMap(m=>Array.isArray(m.material)?m.material:[m.material]))].filter(m=>m.name==='playerobot'&&(m as T.MeshStandardMaterial).isMeshStandardMaterial) as T.MeshStandardMaterial[];
 const atlasState=sourceAtlases.map(m=>({m,map:m.emissiveMap,color:m.color.clone(),emissive:m.emissive.clone(),intensity:m.emissiveIntensity,normalScale:m.normalScale.clone(),mask:m.emissiveMap?maskBuilder(m.emissiveMap):undefined,base:m.map,normal:m.normalMap,metal:m.metalnessMap,rough:m.roughnessMap,ao:m.aoMap}));
 for(const a of atlasState){
  // The atlas ORM already separates paint/armour, dark elastomer joints
  // and bare metal. Preserve all per-texel channels, restore only a subtle
  // cool gunmetal body factor and slightly more legible authored normals.
  a.m.color.multiply(new T.Color(.76,.83,.91));a.m.normalScale.multiplyScalar(1.09);
  if(a.mask){a.m.emissiveMap=a.mask;a.m.needsUpdate=true;}
 }
 const lenses:Record<TriRole,T.MeshStandardMaterial[]>={eyes:[],chest:[],cannonR:[]};
 const splits:{m:T.SkinnedMesh;geometry:T.BufferGeometry;material:T.Material|T.Material[];clone?:T.BufferGeometry;clones:T.Material[]}[]=[];
 let counts={eyes:0,chest:0,cannonR:0};
 for(const mesh of meshes){
  const m=mesh as T.SkinnedMesh;if(!m.isSkinnedMesh||Array.isArray(m.material)||m.material.name!=='robotemitter'||!(m.material as T.MeshStandardMaterial).isMeshStandardMaterial)continue;
  const groups=classifySourceEmitter(m);if(!groups)continue;
  const raw=m.material as T.MeshStandardMaterial,roles=(['eyes','chest','cannonR'] as const).filter(r=>groups[r].length>0);
  if(!roles.length)continue;
  const clones=roles.map(r=>{const n=raw.clone();n.name='Original source lens / '+r;n.color.copy(neutral);n.emissiveIntensity=0;lenses[r].push(n);counts[r]+=groups[r].length/3;return n});
  const old={m,geometry:m.geometry,material:m.material,clone:undefined as T.BufferGeometry|undefined,clones};
  if(roles.length>1){
   // Only 66 actual rigid emissive triangles; reorder a renderer-owned
   // duplicate index into native eye and chest groups. All position/normal/
   // UV/JOINTS/WEIGHTS values, every face and skeleton stay exact.
   const clone=m.geometry.clone();const index:number[]=[];clone.clearGroups();
   roles.forEach((r,i)=>{const offset=index.length;index.push(...groups[r]);clone.addGroup(offset,groups[r].length,i)});
   clone.setIndex(index);m.geometry=clone;m.material=clones;old.clone=clone;
  }else m.material=clones[0];
  splits.push(old);
 }
 const group=new T.Group();group.name='Sentinel source-driven state cues';parent.add(group);
 const coreG=new T.IcosahedronGeometry(.064,2),coreM=new T.MeshBasicMaterial({color:hostile,toneMapped:false,transparent:true,opacity:0,depthWrite:false});
 const core=new T.Mesh(coreG,coreM);core.visible=false;group.add(core);
 const irisG=new T.BufferGeometry(),irisPos=new Float32Array(18*3);
 irisG.setAttribute('position',new T.BufferAttribute(irisPos,3).setUsage(T.DynamicDrawUsage));
 const irisM=new T.LineBasicMaterial({color:hostile,transparent:true,opacity:0,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending});
 const iris=new T.LineSegments(irisG,irisM);iris.name='Real three cannon electrodes';iris.visible=false;iris.frustumCulled=false;group.add(iris);
 const rangeG=new T.BufferGeometry(),rangePos:number[]=[];
 // Three-dimensional ground footprint has exact 3.1m horizontal reach;
 // segmented warning is a radius, never a guaranteed predicted hit.
 for(let i=0;i<48;i+=2){const a=i*Math.PI*2/48,b=(i+1.2)*Math.PI*2/48;rangePos.push(Math.cos(a)*3.1,.03,Math.sin(a)*3.1,Math.cos(b)*3.1,.03,Math.sin(b)*3.1)}
 rangeG.setAttribute('position',new T.Float32BufferAttribute(rangePos,3));
 const rangeM=new T.LineBasicMaterial({color:hostile,transparent:true,opacity:0,depthWrite:false,toneMapped:false});
 const range=new T.LineSegments(rangeG,rangeM);range.visible=false;group.add(range);
 const flashG=new T.IcosahedronGeometry(.045,1),flashM=new T.MeshBasicMaterial({color:pale,transparent:true,opacity:0,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending});
 const flash=new T.Mesh(flashG,flashM);flash.visible=false;group.add(flash);
 const tip=v(),center=v(),flap=v(),tmp=v(),direction=v();
 let stage=sentinelStyle({role:'dormant',ally:false,awaken:0,energy:100,health:100,phase:'pursue',strike:'sweep',phaseRemaining:0,windLength:.9,hitTime:0,base:v()}),clock=0,shotAge=1,shotCount=0,shotOrigin:V|null=null,shotOwner:'enemy'|'ally'='enemy',incident:SentinelIncident|undefined,role:Role='dormant',irisCount=0;
 function lens(role:TriRole,t:number,color:T.Color){
  for(const m of lenses[role]){
   m.color.copy(role==='chest'?reserveDark:neutral).lerp(color,Math.min(.42,t*.27));
   m.emissive.copy(color);m.emissiveIntensity=t;
  }
 }
 function hide(){core.visible=iris.visible=range.visible=flash.visible=false;coreM.opacity=irisM.opacity=rangeM.opacity=flashM.opacity=0;incident=undefined;irisCount=0}
 function update(dt:number,f:SentinelVisualFrame){
  dt=Math.min(.12,Math.max(0,dt));role=f.role;stage=sentinelStyle(f);
  const c=stage.color;if(!stage.freezing){
   clock+=dt;shotAge+=dt;
   if(f.strike==='sweep'){aim.restore();sweepPose.apply(stage.charging?stage.progress:undefined,stage.released?clamp(f.phaseRemaining/.49):undefined)}
   else{sweepPose.restore();aim.apply(f.target,stage.aimWeight)}
  }
  // No continuous pose update on stasis; preserve actual frozen muzzle angle.
  // State-specific inactive/dead/suppressed signals remain static.
  for(const a of atlasState){
   a.m.emissive.copy(a.mask?c:a.emissive);a.m.emissiveIntensity=stage.atlas;
  }
  const flashAge=shotAge<.18?Math.max(0,1-shotAge/.18):0;
  lens('eyes',stage.optic*1.5,c);lens('chest',stage.chest*.93,c);
  lens('cannonR',stage.dead||stage.freezing?0:stage.cannon*2.1+flashAge*1.15,c);
  hide();if(stage.dead||stage.freezing)return;
  if(stage.cannon>.015&&sockets.port&&sockets.hand&&sockets.flaps.every(Boolean)){
   sockets.port.getWorldPosition(center);sockets.hand.getWorldPosition(tip);direction.copy(center).sub(tip).normalize();
   // Native cannonrotator cavity, not a false target or giant projectile.
   core.position.copy(center).addScaledVector(direction,.018);core.scale.setScalar(.64+stage.cannon*.62);
   core.visible=true;coreM.color.copy(c).lerp(f.ally?mint:pale,.20+stage.cannon*.40);
   coreM.opacity=.25+.58*stage.cannon;let at=0;
   for(const b of sockets.flaps){
    b!.getWorldPosition(flap);tmp.copy(flap).lerp(center,.55).addScaledVector(direction,.035+.015*Math.sin(clock*35+at));
    for(const xyz of [flap,tmp,tmp,center,flap,center]){irisPos[at++]=xyz.x;irisPos[at++]=xyz.y;irisPos[at++]=xyz.z;}
   }
   irisCount=9;irisG.attributes.position.needsUpdate=true;iris.visible=true;
   irisM.color.copy(c).lerp(f.ally?mint:pale,.28);irisM.opacity=.35+.38*stage.cannon;
   incident={point:center.clone(),color:c.clone(),intensity:1.5+stage.cannon*4.3,distance:2.4};
  }
  if(stage.sweep>.015){range.position.copy(f.base);range.visible=true;rangeM.color.copy(c);rangeM.opacity=.12+.41*stage.sweep;}
  if(shotOrigin&&shotAge<.17){
   const fade=1-shotAge/.17;flash.visible=true;flash.position.copy(shotOrigin);
   flash.scale.setScalar(.75+1.35*fade);flashM.opacity=fade*.76;
   flashM.color.copy(shotOwner==='enemy'?pale:mint);
   // If a shot really launched, short flash at its exact starting point.
   incident={point:shotOrigin.clone(),color:(shotOwner==='enemy'?hostile:allyGreen).clone(),intensity:7*fade*fade,distance:2.7};
  }
 }
 function shot(owner:'enemy'|'ally',point:V,_dir:V){shotOrigin=point.clone();shotAge=0;shotOwner=owner;shotCount++}
 function reset(){beforePose();hide();shotAge=1;shotOrigin=null;shotCount=0;clock=0;role='dormant';
  stage=sentinelStyle({role:'dormant',ally:false,awaken:0,energy:100,health:100,phase:'pursue',strike:'sweep',phaseRemaining:0,windLength:.9,hitTime:0,base:v()});
  lens('eyes',0,neutral);lens('chest',0,neutral);lens('cannonR',0,neutral);for(const a of atlasState)a.m.emissiveIntensity=0;
 }
 reset();
 return {beforePose,update,shot,reset,incident:()=>incident,
  stats:()=>({role,sourceAtlases:atlasState.length,neutralMaskCount:atlasState.filter(a=>a.mask).length,
    originalPBRMapsPreserved:atlasState.length>0&&atlasState.every(a=>a.m.map===a.base&&a.m.normalMap===a.normal&&a.m.metalnessMap===a.metal&&a.m.roughnessMap===a.rough&&a.m.aoMap===a.ao),
    sourceLensTriangles:{...counts},nativeSockets:Object.values(sockets).filter(k=>Array.isArray(k)?k.every(Boolean):!!k).length,
    optic:stage.optic,chest:stage.chest,cannon:stage.cannon,reserve:stage.fuel,charging:stage.charging,sweepWarning:range.visible,
    irisSegments:irisCount,muzzle:core.visible?core.position.toArray():null,aim:aim.stats(),sweepPose:sweepPose.stats(),shotCount,lastShot:shotOrigin?.toArray()??null,activeFlash:flash.visible,incident:!!incident}),
  dispose(){reset();group.removeFromParent();for(const {m,geometry,material,clone,clones} of splits){m.geometry=geometry;m.material=material;clone?.dispose();clones.forEach(x=>x.dispose())}
    for(const a of atlasState){a.m.color.copy(a.color);a.m.normalScale.copy(a.normalScale);a.m.emissive.copy(a.emissive);a.m.emissiveIntensity=a.intensity;a.m.emissiveMap=a.map;a.m.needsUpdate=true;a.mask?.dispose()}
    for(const x of [coreG,coreM,irisG,irisM,flashG,flashM,rangeG,rangeM])x.dispose()}};
}
