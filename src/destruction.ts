import * as T from 'three';
import type { Body as GPUBox, World as GPUWorld } from 'three-avbd';
import type { DestructionImpact } from './impact-fx';

type Triple=[number,number,number];
type PoseBody={wake:(v:T.Vector3,w:T.Vector3)=>void; restore:()=>void; sync:(p:T.Vector3,q:T.Quaternion)=>boolean};
type Dynamics={name:string;box:(p:Triple,s:Triple)=>PoseBody;tick:(dt:number)=>void;dispose:()=>void};
type Part={id:number; tag:string; pos:T.Vector3; size:T.Vector3; q:T.Quaternion; home:T.Vector3; homeBox:T.Box3; hp:number; loose:boolean; supports:number[]; body?:PoseBody};
type Stamp={part:Part; offset:T.Vector3; scale:T.Vector3; rotation:T.Quaternion; tint:T.Color; index:number};
const groundZ=-18, height=3.1, width=13.2, depth=9.4;
const I=new T.Quaternion(), M=new T.Matrix4(), N=new T.Matrix4();
function rapierWorld(R:typeof import('@dimforge/rapier3d-compat').default):Dynamics {
 const w=new R.World({x:0,y:-9.81,z:0}); w.timestep=1/60;
 w.createCollider(R.ColliderDesc.cuboid(80,0.25,80).setTranslation(0,-0.25,0).setFriction(.68));
 let carry=0;
 return {name:'Rapier WASM (CPU)',box:(p,s)=>{
  const b=w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...p)); 
  w.createCollider(R.ColliderDesc.cuboid(s[0]*.495,s[1]*.495,s[2]*.495).setDensity(.8).setFriction(.72).setRestitution(.035),b);
  b.setLinearDamping(.14); b.setAngularDamping(.42);
  return {wake:(v,a)=>{b.setBodyType(R.RigidBodyType.Dynamic,true);b.setLinvel(v,true);b.setAngvel(a,true);},restore:()=>{b.setBodyType(R.RigidBodyType.Fixed,true);b.setTranslation({x:p[0],y:p[1],z:p[2]},false);b.setRotation({x:0,y:0,z:0,w:1},false);b.setLinvel({x:0,y:0,z:0},false);b.setAngvel({x:0,y:0,z:0},false);},sync:(v,q)=>{v.copy(b.translation());q.copy(b.rotation());const l=b.linvel(),a=b.angvel();return l.x*l.x+l.y*l.y+l.z*l.z+a.x*a.x+a.y*a.y+a.z*a.z>.009;}} 
 },tick:(dt)=>{carry=Math.min(carry+Math.max(dt,0),.067);while(carry>=1/60){w.step();carry-=1/60}},dispose:()=>w.free()};
}
async function dynamics(capacity:number):Promise<Dynamics>{
 const params=typeof location==='undefined'?new URLSearchParams():new URLSearchParams(location.search);
 const gpu=typeof navigator==='undefined'?undefined:(navigator as Navigator & {gpu?:GPU}).gpu;
 if(gpu && params.get('physics')!=='cpu'){
  let device:GPUDevice|undefined,world:GPUWorld|undefined;
  try{
   const adapter=await gpu.requestAdapter({powerPreference:'high-performance'});if(!adapter||adapter.info?.isFallbackAdapter)throw Error('no physical WebGPU adapter');
   const lim=adapter.limits;
   device=await adapter.requestDevice({requiredLimits:{maxStorageBuffersPerShaderStage:lim.maxStorageBuffersPerShaderStage,maxStorageBufferBindingSize:lim.maxStorageBufferBindingSize,maxBufferSize:lim.maxBufferSize}});
   const {World}=await import('three-avbd');
   world=await World.create({device,maxBodies:capacity+3,dt:1/60,iterations:4});
   // Do not advertise GPU physics based on navigator.gpu alone: test a real body.
   const probe=world.addBox({size:[.5,.5,.5],position:[0,2,0]});if(!probe)throw Error('GPU capacity');
   device.pushErrorScope('validation');
   for(let i=0;i<6;i++)world.step();
   await world.read([probe]);
   const err=await device.popErrorScope();if(err||!(probe.position[1]<1.999&&probe.position[1]>1.6))throw Error(err?.message??'GPU validation body did not fall');
   probe.remove();
   const w=world,d=device;w.maxSubsteps=3;w.readbackEvery=0;
   if(!w.addBox({size:[120,.5,120],position:[0,-.25,0],fixed:true,friction:.68}))throw Error('GPU floor unavailable');
   const moving=new Set<GPUBox>(); let pending=false,disposed=false;
   return {name:'three-avbd 0.3 / WebGPU',box:(p,s)=>{
    const b=w.addBox({size:s.map(x=>x*.992) as Triple,position:p,density:.8,friction:.72,fixed:true});
    if(!b)throw Error('GPU body budget');
    return {wake:(v,a)=>{b.setFixed(false);b.set({velocity:v.toArray() as Triple,angularVelocity:a.toArray() as Triple});moving.add(b)},restore:()=>{b.setFixed(true);b.set({position:p,rotation:[0,0,0,1],velocity:[0,0,0],angularVelocity:[0,0,0]});moving.delete(b)},sync:(v,q)=>{v.fromArray(b.position);q.fromArray(b.rotation);return b.velocity.some(x=>Math.abs(x)>.065)||b.angularVelocity.some(x=>Math.abs(x)>.13)}};
   },tick:(dt)=>{w.update(Math.min(Math.max(dt,0),.05));if(!pending && moving.size){pending=true;w.read(Array.from(moving)).catch(e=>{if(!disposed)console.warn('Debris GPU readback:',e)}).finally(()=>{pending=false})}},dispose:()=>{disposed=true;w.destroy();d.destroy()}};
  }catch(e){console.info('Debris GPU validation unavailable, using Rapier.',e instanceof Error?e.message:String(e));world?.destroy();device?.destroy()}
 }
 const {default:R}=await import('@dimforge/rapier3d-compat');await R.init();return rapierWorld(R);
}

// Painted concrete, smudged glass and brushed brass are generated once as shared maps.
function surface(hex:number,kind:'stone'|'glass'|'bronze'|'steel'|'lamp'):T.MeshStandardMaterial {
 const m=new T.MeshStandardMaterial({color:hex,roughness:kind==='glass'?.25:kind==='bronze'?.39:.82,metalness:kind==='glass'?.48:kind==='bronze'?.62:kind==='steel'?.35:.06});
 if(kind==='lamp'){m.emissive.setHex(0xf3b26a);m.emissiveIntensity=.6}
 if(typeof document==='undefined')return m;
 const c=document.createElement('canvas');c.width=128;c.height=128;const g=c.getContext('2d');if(!g)return m;
 let seed=4465;function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
 const img=g.createImageData(128,128);
 for(let y=0;y<128;y++)for(let x=0;x<128;x++){
   const seam=kind==='stone'&&(y%32===0||((x+32*(Math.floor(y/32)%2))%64===0));
   const band=kind==='glass'?(y/128)*20+Math.sin(x/20)*6:kind==='bronze'?Math.sin(y*.7)*5:Math.sin(x/51+y/19)*4;
   const n=212+rand()*31-band-(seam?24:0);const k=4*(128*y+x);img.data[k]=n;img.data[k+1]=n;img.data[k+2]=n;img.data[k+3]=255;
 }g.putImageData(img,0,0);
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;m.map=t;return m;
}
function signMaterial(word:string){
 const m=new T.MeshStandardMaterial({color:0xffffff,roughness:.49,metalness:.19,emissive:0x2b2112,emissiveIntensity:.4});
 if(typeof document==='undefined')return m;
 const c=document.createElement('canvas');c.width=512;c.height=64;const g=c.getContext('2d');if(!g)return m;
 g.fillStyle='#203128';g.fillRect(0,0,512,64);g.strokeStyle='#bc9d69';g.lineWidth=1;g.strokeRect(3,3,506,58);
 g.font='bold 38px Georgia, serif';g.textAlign='center';g.textBaseline='middle';g.fillStyle='#e7ce9d';
 const gap=46;for(let i=0;i<word.length;i++)g.fillText(word[i],256+(i-(word.length-1)/2)*gap,34);
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;m.map=tex;return m;
}
export interface RestoreStatus {
 code:'idle'|'restored'|'no-target'|'player-overlap'|'debris-overlap'|'budget'|'unavailable';
 message:string;target?:string;blockers?:string[];restored:number;groups:number;
}
export interface DestructionStats {pieces:number;active:number;destroyed:number;backend:string; props?:number; structuralPieces?:number; fractureGroups?:number; exactColliders?:number; exactCollidersIntact?:number; activeBudget?:number; perBlastBudget?:number; connectedAssemblies?:number; connectedParts?:number; supportLinks?:number; directReleases?:number; secondaryReleases?:number; reimpulsed?:number; contactEvents?:number; simulationTime?:number;fieldApplications?:number;fieldAffected?:number;fieldReleases?:number;fieldUniqueBodies?:number;impactReleases?:number;reconstructed?:number;debrisColliders?:number;lastRestore?:RestoreStatus;mutableGround?:import('./mutable-surface').MutableGroundStats;terrainSolver?:{regions:number;fallbackRects:number;colliderBuilds:number};capturedIds?:string[];opposed?:number;heaviestLoad?:number;worldFieldCalls?:number;worldFieldAffected?:number;worldFieldReleased?:number;worldFieldUniqueBodies?:number;stasisApplications?:number;stasisBodies?:number}
export interface Destruction {
 blast(position:T.Vector3,radius:number,impulse:number,direction?:T.Vector3):number;update(dt:number):void;reset():void;getStats():DestructionStats;colliders():T.Box3[];dispose():void;
 /** AABB navigation proxies only; exact removable triangles are synchronized separately. */
 navigationColliders?():T.Box3[];
 getMissionTarget?(id:string):{id:string;point:[number,number,number];loose:boolean;sourceIntact:boolean}|undefined;
 getTargets?():{name:string;center:number[];position:number[];bounds:number[][];kind:'prop'|'structure';fractured:boolean;loose:boolean;active:boolean;exactCollider:boolean;sourceIntact:boolean;connectedGroup?:string;role?:string;islandId?:number;supports?:readonly number[];minimumSupports?:number;cause?:'direct'|'lost-support'|'field'|'impact';releaseOrder?:number;releasedAt?:number;failedSupports?:readonly number[];velocity?:number[];id?:string;fieldHits?:number;fieldStress?:number;fieldImpulse?:number;fieldLastMode?:'pull'|'repel';fieldLastAt?:number;rotation?:number[];half?:number[];worldFieldHits?:number;worldFieldLastMode?:'bind'|'repel'|'stasis'|'wave'|'throw';stasis?:boolean}[];
 /** Whole live structural body poses for actual residue trails, distinct from compound collision hulls. */
 residueBodies?():import('./source-collision').DynamicSourceDebris[];
 raycastLoose?(origin:T.Vector3,direction:T.Vector3,length:number):number|undefined;
 applyField?(center:T.Vector3,direction:T.Vector3,mode:'pull'|'repel',radius:number,strength:number,dt:number):{affected:number;released:number};
 applyWorldField?(center:T.Vector3,direction:T.Vector3,mode:'bind'|'repel'|'stasis'|'wave'|'throw',radius:number,strength:number,dt:number,goal?:T.Vector3):{affected:number;released:number;load?:number};
 fieldBodies?():{id?:string;position:T.Vector3;half:T.Vector3;rotation:T.Quaternion;mode?:'bind'|'stasis'|'outgoing';velocity?:T.Vector3}[];
 releaseWorldField?(mode:'bind'|'stasis'):void;
 deformGround?(point:T.Vector3,radius:number,depth:number,source?:'player'|'hostile'):{changed:number;depth:number};
 restoreNearby?(center:T.Vector3,radius:number,playerFeet:T.Vector3):number;
 getRestoreStatus?():RestoreStatus;
 onImpact?(listener:(event:DestructionImpact)=>void):()=>void;
}
export async function createDestruction(scene:T.Scene):Promise<Destruction>{
 const group=new T.Group();group.name='MERIDIAN EXCHANGE · breakable';const parts:Part[]=[];
 const mats=[
  surface(0xb8aa8d,'stone'),surface(0x635f57,'stone'),surface(0x4c665e,'bronze'),
  surface(0x4d6470,'glass'),surface(0x353c44,'steel'),surface(0xfac48a,'lamp'),
  surface(0x9d8a68,'bronze'),surface(0x4c4f50,'stone'),signMaterial('MERIDIAN'),signMaterial('EXCHANGE')
 ];
 const buckets:Stamp[][]=mats.map(()=>[]);const geom=new T.BoxGeometry(1,1,1);
 function part(tag:string,p:Triple,s:Triple,baseMat:number,supports:number[]):Part{
   const pos=new T.Vector3(...p),size=new T.Vector3(...s);
   const a:Part={id:parts.length,tag,pos,home:pos.clone(),size,q:I.clone(),hp:1,loose:false,supports,
   homeBox:new T.Box3().setFromCenterAndSize(pos,size)};
   parts.push(a);stamp(a,baseMat,[0,0,0],s);return a;
 }
 function stamp(p:Part,material:number,loc:Triple,scale:Triple,rotY=0,rotZ=0,tint=1){
   const b=buckets[material];b.push({part:p,offset:new T.Vector3(...loc),scale:new T.Vector3(...scale),rotation:new T.Quaternion().setFromEuler(new T.Euler(0,rotY,rotZ,'YXZ')),tint:new T.Color().setRGB(tint,tint,tint),index:b.length});
 }
 const rings:number[][]=[],slabs:number[][]=[];
 for(let level=0;level<4;level++){
  const shrink=level===3?.32:0, w=width-2*shrink,d=depth-2*shrink;
  const alongX=4,alongZ=3,t=.52;
  const faces:[number,number,number,number,number,number][]=[];
  for(let n=0;n<alongX;n++)faces.push([-w/2+(n+.5)*w/alongX,d/2,0,w/alongX,n,0]);
  for(let n=0;n<alongZ;n++)faces.push([w/2,d/2-(n+.5)*d/alongZ,Math.PI/2,(d-t)/alongZ,n,1]);
  for(let n=0;n<alongX;n++)faces.push([w/2-(n+.5)*w/alongX,-d/2,Math.PI,w/alongX,n,2]);
  for(let n=0;n<alongZ;n++)faces.push([-w/2,-d/2+(n+.5)*d/alongZ,-Math.PI/2,(d-t)/alongZ,n,3]);
  const ring:number[]=[];
  for(let i=0;i<faces.length;i++){
   const [x,z,ry,bay,n,side]=faces[i],h=height-.035;
   const vertical=side%2===0, dims:Triple=vertical?[bay-.025,h,t]:[t,h,bay-.025];
   const below=level?[rings[level-1][i]]:[];
   const p=part('facade '+level+'/'+i,[x,(level+.5)*height,groundZ+z],dims,level===0?1:0,below);
   ring.push(p.id);
   // Facade-attached visible elements always travel with their own rigid body.
   function panel(mat:number,u:number,v:number,out:number,sx:number,sy:number,sz:number,tint=1,roll=0){
    const s=Math.sin(ry),c=Math.cos(ry);stamp(p,mat,[u*c+out*s,v,-u*s+out*c],[sx,sy,sz],ry,roll,tint);
   }
   const door=side===0&&level===0&&(n===1||n===2);
   const glassW=bay*(door?.71:.61),glassH=h*(door?.73:.55),glassY=door?-.18:.02,front=t*.5;
   panel(4,0,glassY,front+.016,glassW+.12,glassH+.14,.035);
   const warm=(level*11+i*7)%13===0&&!door;
   panel(warm?5:3,0,glassY,front+.038,glassW,glassH,.035,.8+(i%4)*.07);
   for(const k of [-.5,0,.5])panel(door?6:4,glassW*k,glassY,front+.072,.052,glassH+.05,.06);
   panel(door?6:4,0,glassY+glassH*.23,front+.077,glassW,.048,.065);
   for(const k of [-1,1]){
    panel(level===0?0:1,k*bay*.455,0,front+.05,level===0?.20:.15,h,.15);
    panel(6,k*bay*.455,0,front+.134,.034,h*.94,.028);
   }
   panel(0,0,glassY-glassH*.5-.095,front+.1,glassW+.32,.12,.27);
   panel(level===3?2:1,0,h*.5-.10,front+.06,bay-.01,.18,level===3?.38:.22);
   if(level>0){panel(2,0,-h*.405,front+.043,glassW*.66,.22,.065);
    for(const k of [-1,0,1])panel(6,k*glassW*.19,-h*.405,front+.083,.065,.22,.032)}
   if(door){panel(6,0,.99,front+.23,bay+.01,.19,.64);panel(n===1?8:9,0,1.21,front+.103,bay*.87,.37,.21)}
  }
  rings.push(ring);
  const slab:number[]=[];
  for(let ix=0;ix<2;ix++)for(let iz=0;iz<2;iz++){
   const sx=(w-t-.12)/2,sz=(d-t-.12)/2;
   const quadrant = iz===1 ? (ix===0 ? [0,1,13] : [2,3,4]) : (ix===0 ? [9,10,11] : [7,8,6]);
   const supports=quadrant.map(i=>ring[i]);
   const p=part('floor '+level+'/'+ix+iz,[(ix-.5)*sx,(level+1)*height-.19,groundZ+(iz-.5)*sz],[sx-.02,.28,sz-.02],7,supports);slab.push(p.id);
   if(level===3){stamp(p,2,[0,.175,0],[sx-.055,.07,sz-.055]);}
  }
  slabs.push(slab);
 }
 // A restrained, stepped Art Deco crown breaks the silhouette against the skyline.
 const roofTop=4*height;
 const crown=part('rooftop service hall',[0,roofTop+.68,groundZ-.35],[5.2,1.48,3.8],1,[...slabs[3]]);
 stamp(crown,2,[0,.77,0],[5.6,.16,4.12]);stamp(crown,0,[0,.94,0],[4.62,.24,3.18]);
 for(const side of [-1,1])for(let k=0;k<8;k++)stamp(crown,4,[(k-3.5)*.5,0,side*1.92],[.32,.64,.08]);
 for(const side of [-1,1])for(let n=0;n<3;n++)stamp(crown,2,[side*(1.62+n*.26),.96-n*.1,0],[.17,.84-n*.18,3.17]);
 for(let k=0;k<5;k++)stamp(crown,6,[(k-2)*.24,1.04,1.48],[.13,.35+.18*(2-Math.abs(k-2)),.10]);
 const groups=buckets.map((b,mi)=>{const mesh=new T.InstancedMesh(geom,mats[mi],b.length);mesh.name='Exchange / '+['stone','ashlar','patina','glazing','iron','interior','bronze','slabs','sign west','sign east'][mi];mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);b.forEach(s=>mesh.setColorAt(s.index,s.tint));group.add(mesh);return mesh});
 let dirty=true;
 function syncDraw(){
   for(let mi=0;mi<buckets.length;mi++){const b=buckets[mi],mesh=groups[mi];
    for(const s of b){if(!dirty&&!s.part.loose)continue;M.compose(s.part.pos,s.part.q,UNIT);N.compose(s.offset,s.rotation,s.scale);M.multiply(N);mesh.setMatrixAt(s.index,M)}
    mesh.instanceMatrix.needsUpdate=true;
   }dirty=false;
 }
 const UNIT=new T.Vector3(1,1,1);
 const dyn=await dynamics(parts.length);
 parts.forEach(p=>{p.body=dyn.box(p.home.toArray() as Triple,p.size.toArray() as Triple)});
 syncDraw();scene.add(group);
 let broken=0,active=0,activityTime=0,boxes:T.Box3[]=parts.map(p=>p.homeBox);
 const dir=new T.Vector3(),velocity=new T.Vector3(),spin=new T.Vector3();
 function release(p:Part,at:T.Vector3,r:number,force:number,carried:boolean){
   if(p.loose)return;
   p.loose=true;p.hp=0;broken++;active++;p.pos.copy(p.home);p.q.identity();
   dir.subVectors(p.home,at);const d=dir.length();if(d<.001)dir.set(.22,.15,-.8);dir.normalize();
   const kick=carried?.38:Math.min(12,Math.max(1.1,force*.45))*Math.max(.18,1-d/(r+2));
   const wave=Math.sin(p.id*13.914+3);velocity.copy(dir).multiplyScalar(kick);velocity.y+=carried?.0:.45;
   if(!carried&&p.tag.startsWith('facade')){
    // Fictional outward panel kick keeps the hit legible instead of wedging a bay in its neighbors.
    if(p.size.x>p.size.z)velocity.z+=Math.sign(p.home.z-groundZ)*kick*1.2;
    else velocity.x+=Math.sign(p.home.x)*kick*1.2;
   }
   spin.set(wave,Math.cos(p.id*.75),Math.sin(p.id*2.2)).multiplyScalar(carried?.08:kick*.22);
   p.body!.wake(velocity,spin);
 }
 function blast(position:T.Vector3,radius:number,impulse:number){
   if(!Number.isFinite(position.x+position.y+position.z+radius+impulse)||radius<=0||impulse<=0)return 0;
   const before=broken,r=Math.min(100,radius);const power=Math.min(150,impulse);
   for(const p of parts){if(p.loose)continue;const d=p.homeBox.distanceToPoint(position);if(d>r)continue;
    const exposure=1-d/r;p.hp-=((.6+Math.min(3,power*.12))*exposure*exposure);if(p.hp<=1e-5)release(p,position,r,power,false);
   }
   // Compartment support game graph: directly supported bays carry a neighboring edge.
   // The upper storeys and ceiling tiles visibly fall when their path to a base vanishes.
   for(let level=1;level<4;level++){
    const ring=rings[level],below=rings[level-1];
    const direct=below.map(j=>!parts[j].loose);
    ring.forEach((id,i)=>{if(parts[id].loose)return;const n=ring.length;
      if(!direct[i]&&!(direct[(i+n-1)%n]&&direct[(i+1)%n]))release(parts[id],position,r,power,true)});
   }
   for(const slab of slabs)slab.forEach(id=>{const p=parts[id];if(!p.loose&&p.supports.every(j=>parts[j].loose))release(p,position,r,power,true)});
   if(!crown.loose&&crown.supports.every(j=>parts[j].loose))release(crown,position,r,power,true);
   if(broken>before){boxes=parts.filter(p=>!p.loose).map(p=>p.homeBox);activityTime=0;}
   return broken-before;
 }

 function reset(){parts.forEach(p=>{p.loose=false;p.hp=1;p.pos.copy(p.home);p.q.identity();p.body!.restore()});broken=0;active=0;activityTime=0;boxes=parts.map(p=>p.homeBox);dirty=true;syncDraw()}
 return {blast,update(dt){if(!broken||!Number.isFinite(dt)||dt<=0)return;activityTime+=Math.min(dt,.05);dyn.tick(dt);active=0;for(const p of parts){if(!p.loose)continue;const moving=p.body!.sync(p.pos,p.q);if(activityTime<.5||moving)active++;}syncDraw()},reset,
   getStats:()=>({pieces:parts.length,active,destroyed:broken,backend:dyn.name}),colliders:()=>boxes,
   dispose(){group.removeFromParent();dyn.dispose();groups.forEach(x=>x.dispose());mats.forEach(m=>{m.map?.dispose();m.dispose()});geom.dispose()}};
}





