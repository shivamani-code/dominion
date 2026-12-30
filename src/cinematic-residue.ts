import type {localAir} from './harbour/air-reaction.ts';
import {harbourPresentation} from './harbour/presentation.ts';
import {closeDetail} from './harbour/closeup.ts';
import * as T from 'three';
import type {DestructionImpact,ImpactQuality} from './impact-fx';
import type {DynamicSourceDebris} from './source-collision';
import {terrainCommitStrength,type TerrainCommit} from './terrain-contact-feel.ts';
type Cloud={p:T.Vector3;v:T.Vector3;age:number;life:number;base:number;aspect:number;spin:number;angle:number;alpha:number;floor:number|null;origin:T.Vector3;tint:T.Color;kind:'release'|'ground'|'trail'|'terrain'|'crash'};
type Spark={p:T.Vector3;v:T.Vector3;age:number;life:number;width:number;tint:T.Color;floor:number|null;cold:boolean};
export type HarbourResidue={
 sun:T.DirectionalLight;
 spill:(at:T.Vector3,cold:boolean,power:number)=>void;
 gentle:()=>boolean;
};
const glints=[0xc1f6ff,0x9dddee,0xf2ffff,0x90cdde].map(x=>new T.Color(x));
const hot=new T.Color(0xff6e25),icy=new T.Color(0x7bb9cd);
type Track={id:string;at:T.Vector3;time:number;lastEmission:number;tint:T.Color;scale:number;actor?:number;initialized:boolean};
type Incident={point:T.Vector3;t:number;strength:number;ground:boolean};
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),clamp=(x:number,a=0,b=1)=>Math.min(b,Math.max(a,x)),valid=(p:{x:number;y:number;z:number}|undefined)=>!!p&&Number.isFinite(p.x+p.y+p.z);
const tau=Math.PI*2;
type ContactKind='armor'|'hostile'|'crash';
const dustColors=[0x8e8478,0x9c9285,0xaba090,0x77736f,0x8b837c].map(x=>new T.Color(x));
const charColors=[0x69665e,0x878077,0xa19484,0x635c54].map(x=>new T.Color(x));
const oxide=[0x514d48,0x666663,0x767575].map(x=>new T.Color(x));
const sparkColors=[0xffc989,0xfff0ad,0xff9558,0xf7e3c8,0xcad5cf].map(x=>new T.Color(x));
type Batch={mesh:T.Mesh;g:T.BufferGeometry;position:T.BufferAttribute;color:T.BufferAttribute;uv:T.BufferAttribute;max:number};
/** Fixed-capacity GPU buffers; exactly one draw for all live dust and one
 * draw for all bright short-lived impact streaks. Per-vertex alpha avoids
 * popping between opacity buckets. Explicit depth testing keeps particles
 * behind scene surfaces; no collision, damage or gameplay IDs are added. */
function batch(root:T.Object3D,max:number,name:string,material:T.MeshBasicMaterial):Batch{
 const g=new T.BufferGeometry(),p=new T.BufferAttribute(new Float32Array(max*12),3).setUsage(T.DynamicDrawUsage),
 c=new T.BufferAttribute(new Float32Array(max*16),4).setUsage(T.DynamicDrawUsage),uv=new T.BufferAttribute(new Float32Array(max*8),2);
 const index=new Uint16Array(max*6);
 for(let i=0;i<max;i++){const a=i*4;index.set([a,a+1,a+2,a+1,a+3,a+2],i*6);uv.setXY(a,0,0);uv.setXY(a+1,1,0);uv.setXY(a+2,0,1);uv.setXY(a+3,1,1)}
 g.setAttribute('position',p);g.setAttribute('color',c);g.setAttribute('uv',uv);g.setIndex(new T.BufferAttribute(index,1));g.setDrawRange(0,0);
 const mesh=new T.Mesh(g,material);mesh.name=name;mesh.visible=false;mesh.frustumCulled=false;root.add(mesh);return {mesh,g,position:p,color:c,uv,max};
}
function sync(b:Batch,n:number){
 b.mesh.visible=n>0;b.g.setDrawRange(0,n*6);if(n){b.position.needsUpdate=true;b.color.needsUpdate=true;}
}
export function createCinematicResidue(root:T.Object3D,texture:T.Texture,initial:ImpactQuality,reduced=false,harbour?:HarbourResidue,wind?:ReturnType<typeof localAir>){
 let quality=initial,clock=0,seed=0xf8429d13,dustEvents=0,groundWaves=0,terrainWaves=0,trails=0,hostileContacts=0,armorContacts=0,crashes=0,coalesced=0,maxClouds=0,maxSparks=0,maxGroundReach=0;
 const eye=v(),right=v(1,0,0),up=v(0,1,0),axis=v(),side=v(),back=v(),p0=v(),p1=v(),p2=v(),p3=v(),scratch=v(),direction=v();
 let seenCamera=false;const dust:Cloud[]=[],sparks:Spark[]=[],track=new Map<string,Track>(),incidents=new Map<string,Incident>(),recentActors=new Map<string,number>();
 const dustMat=new T.MeshBasicMaterial({map:texture,transparent:true,depthTest:true,depthWrite:false,vertexColors:true,side:T.DoubleSide});dustMat.forceSinglePass=true;
 const sparkMat=new T.MeshBasicMaterial({transparent:true,depthTest:true,depthWrite:false,toneMapped:false,vertexColors:true,side:T.DoubleSide});sparkMat.forceSinglePass=true;
 const clouds=batch(root,108,'Structural collapse layers / actual event dust',dustMat),streaks=batch(root,96,'Confirmed armor and structural metal impact streaks',sparkMat);
 clouds.mesh.renderOrder=26;streaks.mesh.renderOrder=27;
 const caps={gentle:{clouds:22,sparks:14,tracks:8},low:{clouds:42,sparks:28,tracks:12},
  medium:{clouds:80,sparks:58,tracks:22},high:{clouds:108,sparks:96,tracks:32}};
 const limits=()=>reduced||harbour?.gentle()?caps.gentle:caps[quality];
 // Recycle CPU records as well as the two GPU batches.
 const cloudPool:Cloud[]=Array.from({length:108},()=>({p:v(),v:v(),age:0,life:0,base:0,aspect:0,
   spin:0,angle:0,alpha:0,floor:null,origin:v(),tint:dustColors[0],kind:'ground' as const}));
 const sparkPool:Spark[]=Array.from({length:96},()=>({p:v(),v:v(),age:0,life:0,width:0,tint:sparkColors[0],floor:null,cold:false}));
 const order:Cloud[]=[],sunDir=v(),shade=new T.Color(),flare=new T.Color();
 const sortClouds=(a:Cloud,b:Cloud)=>b.p.distanceToSquared(eye)-a.p.distanceToSquared(eye);
 const recycleCloud=(i:number)=>{cloudPool.push(dust[i]);const tail=dust.pop()!;if(i<dust.length)dust[i]=tail};
 const recycleSpark=(i:number)=>{sparkPool.push(sparks[i]);const tail=sparks.pop()!;if(i<sparks.length)sparks[i]=tail};
 if(harbour){
  sparkMat.customProgramCacheKey=()=> 'Harbour / glancing fragments 1';
  sparkMat.onBeforeCompile=s=>{
   s.vertexShader='varying vec2 ihStreak;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n ihStreak=uv;');
   s.fragmentShader='varying vec2 ihStreak;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
    float x=clamp(ihStreak.x,0.,1.);
    float edge=abs(ihStreak.y-.5)*2.;
    diffuseColor.a*=smoothstep(.0,.51,x)*(1.-smoothstep(.845,1.,x))*
      (1.-smoothstep(.06,.4+.56*x,edge));
    outgoingLight*=.78+.74*smoothstep(.56,.86,x);
    #include <opaque_fragment>
   `)
  }
 }
 const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
 const choose=(color:T.Color[])=>color[Math.floor(rand()*color.length)];
 const nearby=(p:T.Vector3,r:number)=>!seenCamera||eye.distanceToSquared(p)<=r*r;
 const mineralShare=(e:DestructionImpact)=>e.material==='concrete'||e.material==='soil'?1:clamp((e.source?.materialMix?.concrete??0)+(e.source?.materialMix?.soil??0));
 function makeCloud(point:T.Vector3,kind:Cloud['kind'],scale:number,power:number,tint:T.Color){
   const cap=limits().clouds;
   // Reserve substantial local pool headroom for the actual landing wave.
   // Airborne trails cannot starve the source body's eventual ground slam.
   if(dust.length>=cap||kind==='trail'&&dust.length>=cap*.55||kind==='release'&&dust.length>=cap*.72)return false;
   const spread=kind==='terrain'?1.1:kind==='ground'?1.24:kind==='crash'?.55:kind==='release'?.36:.15;
   const theta=rand()*tau,dx=Math.cos(theta),dz=Math.sin(theta),r=scale*spread*(.15+.57*rand()),energy=.7+.3*power;
   const cloud=cloudPool.pop()!;
   cloud.p.set(dx*r,kind==='ground'||kind==='terrain'?scale*(.065+.09*rand()):kind==='trail'?0:(rand()-.36)*scale*.22,dz*r).add(point);
   const ground=kind==='ground'||kind==='terrain',lift=ground?(.20+.29*rand())*Math.min(scale,2.3):kind==='crash'?.48+rand()*.76:kind==='trail'?-.065-rand()*.28:.11+rand()*.59;
   const speed=ground?(2.24+rand()*1.75)*energy:kind==='crash'?1.35+rand():kind==='trail'?.08+.32*rand():.33+rand()*1.05;
   const base=scale*(kind==='ground'||kind==='terrain'?(.84+.38*rand()):kind==='release'?(.80+.46*rand()):kind==='trail'?(.40+.26*rand()):.69);
   const life=(ground?3.85+rand()*1.9:kind==='release'?3.18+rand()*1.88:kind==='crash'?3.6+rand()*1.64:1.4+rand()*.96)*(reduced?.74:1);
   cloud.v.set(dx*speed,lift,dz*speed);cloud.age=0;cloud.life=life;cloud.base=base;
   cloud.aspect=ground?.48+rand()*.23:.79+rand()*.50;cloud.spin=(rand()-.5)*.4;cloud.angle=rand()*tau;
   cloud.tint=tint;cloud.alpha=(ground?.63:kind==='trail'?.34:kind==='release'?.53:.62)*energy;
   cloud.floor=ground?point.y:null;cloud.origin.copy(point);cloud.kind=kind;dust.push(cloud);
   maxClouds=Math.max(maxClouds,dust.length);return true
 }
 function puff(point:T.Vector3,kind:Cloud['kind'],scale:number,power:number,count:number,tints:T.Color[]){
   let n=0;const detail=quality==='low'?.61:quality==='medium'?.90:1;
   const cap=Math.max(1,Math.round(count*detail*(reduced?.36:1)));
   for(let i=0;i<cap;i++)n+=Number(makeCloud(point,kind,scale,power,choose(tints)));
   return n;
 }
 function spark(point:T.Vector3,normal:T.Vector3,scale:number,power:number,n:number,cold=false,floor:number|null=null){
   n=Math.max(2,Math.round(n*(quality==='low'?.59:quality==='medium'?.88:1)*(reduced?.32:1)));let made=0;
   for(let i=0;i<n&&sparks.length<limits().sparks;i++){
     const a=rand()*tau,z=rand()*2-1,r=Math.sqrt(Math.max(0,1-z*z));
     direction.set(Math.cos(a)*r,z,Math.sin(a)*r).multiplyScalar(.72);
     if(normal.lengthSq()>.001)direction.addScaledVector(normal,.72);
     direction.normalize();const speed=(3.9+rand()*12.0)*power;
     const item=sparkPool.pop()!;
     item.p.copy(point).addScaledVector(direction,.05+rand()*.12*scale);
     item.v.copy(direction).multiplyScalar(speed*(cold?.74:1));item.age=0;
     item.life=(.16+rand()*.39)*(cold?.64:1);
     item.width=(.015+rand()*.030)*clamp(scale,.7,1.65);
     item.width*=cold?.79:1;
     item.tint=choose(cold?glints:sparkColors);item.floor=floor;item.cold=cold;
     sparks.push(item);made++
   }
   maxSparks=Math.max(maxSparks,sparks.length);return made;
 }
 function incident(key:string,p:T.Vector3,strength:number,ground:boolean){
   const prev=incidents.get(key);
   if(prev&&clock-prev.t<.24&&prev.point.distanceToSquared(p)<6.8**2&&strength<prev.strength*1.32){coalesced++;return false}
   if(incidents.size>=40&&!prev)incidents.delete(incidents.keys().next().value!);
   incidents.set(key,{point:p.clone(),t:clock,strength,ground});return true;
 }
 if(wind)wind.wake=(at,landing,strength)=>{
  if(reduced||harbour?.gentle()||quality==='low'||dust.length>limits().clouds*.43)return;
  const first=dust.length;
  puff(at,'ground',.39+.34*strength,strength,landing?6:4,dustColors);
  for(let i=first;i<dust.length;i++){
   const d=dust[i];d.life*=.22;d.alpha*=.34;d.base*=.8;d.v.multiplyScalar(.58);d.v.y+=landing?.12:.31
  }
 };
 function emit(e:DestructionImpact){
   if(!e.source?.structural||!valid(e.position)||!Number.isFinite(e.energy+e.source.proxyMass+e.size)||e.energy<.035||!nearby(e.position,94))return;
   const src=e.source,forced=e.kind==='release'&&src.cause==='field';if(forced)return;
   const fine=closeDetail&&harbour&&!reduced&&!harbour.gentle()&&quality!=='low';
   const mineral=mineralShare(e),mass=clamp(Math.log1p(src.proxyMass??0)/3.7,.05,1),scale=clamp(Math.sqrt(Math.max(.2,e.size))*(.95+.25*mass),.65,3.7),power=clamp(Math.sqrt(e.energy)*(.62+.38*mass),.16,1);
   if(e.kind==='release'&&mineral>.32&&src.proxyMass>.65){
     if(src.id&&track.size<limits().tracks&&!track.has(src.id)){track.set(src.id,{id:src.id,at:e.position.clone(),time:clock,lastEmission:clock,tint:choose(dustColors),scale,actor:src.actor,initialized:false})}
     const key='release:'+String(src.actor??src.id);
     if(incident(key,e.position,power,false)&&puff(e.position,'release',scale*(src.cause==='lost-support'?1.27:1),power,(src.cause==='lost-support'?5:9)+(scale>2.6?3:0),dustColors)){dustEvents++;}
     return;
   }
   if(e.kind!=='contact'||e.contact?.phase==='settling')return;
   const ground=e.contact?.grounded===true&&e.groundedContact===true&&e.normal?.y>.65;
   const physical=e.contact&&e.contact.force>40&&e.contact.speed>.45;
   if(ground&&physical&&mineral>.27&&mass>.24){
     if(incident('ground:'+String(src.actor??src.id),e.position,power,true)&&puff(e.position,'ground',scale,power,12+Math.round(scale*2),charColors)){
      groundWaves++;dustEvents++;
      if(fine&&e.material==='concrete'&&e.energy>.25){
       // Fine binder stays airborne above the denser, low rolling front.
       const first=dust.length;
       puff(e.position,'release',scale*.61,power*.84,4,dustColors);
       if(harbourPresentation)for(let i=first;i<dust.length;i++){
        const c=dust[i];c.v.y+=.35*power;c.spin*=2.3;c.alpha*=.67;c.life*=.76
       }
      }
     }
   }else if(physical&&(e.material==='metal'||e.material==='glass')&&e.energy>.22){
     if(incident('spark:'+src.id,e.position,power,false)){
      const cold=!!harbour&&e.material==='glass';
      const floor=harbour&&ground&&e.contact?.groundSource==='authored'?e.position.y:null;
      const made=spark(e.position,e.normal,scale,power,fine?(cold?6:19):cold?7:12,cold,floor);
      if(made&&fine&&!cold&&power>.45&&dust.length<limits().clouds*.62){
       const first=dust.length;
       puff(e.position,'crash',Math.min(1.16,scale*.53),power*.67,3,oxide);
       if(harbourPresentation)for(let i=first;i<dust.length;i++){
        const c=dust[i];c.v.x*=.43;c.v.z*=.43;c.alpha*=.64;c.spin*=1.9;c.life*=.73
       }
      }
      if(made&&harbour&&!reduced&&!harbour.gentle()&&quality!=='low'&&nearby(e.position,28)){
       harbour.spill(e.position,cold,power)
      }
     }
   }
 }
 function terrainCommitted(e:TerrainCommit&{point:T.Vector3}){
   const power=terrainCommitStrength(e);
   if(!power||!nearby(e.point,90)||!incident('terrain',e.point,power,true))return false;
   // Rises from actual changed geometry; no flat ring/decal across a hole,
   // and no contact/body state manufactured from these suspended dust lobes.
   const radius=clamp((e.radius??5)*.34,1.4,3.0),n=puff(e.point,'terrain',radius,power,16,charColors);
   if(n){terrainWaves++;dustEvents++;}return n>0
 }
 function actorContact(point:T.Vector3,out:T.Vector3|undefined,kind:ContactKind,damage?:number){
   if(!valid(point)||!nearby(point,92)||!['armor','hostile','crash'].includes(kind)||kind==='armor'&&(!Number.isFinite(damage)||damage!<=0))return false;
   const cell=[Math.floor(point.x*2.2),Math.floor(point.y*2.2),Math.floor(point.z*2.2)].join(','),key=kind+':'+cell;
   const last=recentActors.get(key);if(last!==undefined&&clock-last<.11)return false;
   if(recentActors.size>40)recentActors.delete(recentActors.keys().next().value!);recentActors.set(key,clock);
   const power=kind==='crash'?.95:kind==='armor'?clamp(.43+damage!/45,.43,1):.66,
    normal=valid(out)&&out!.lengthSq()>.001?out!.clone().normalize().negate():v();
   if(kind==='crash'){crashes++;puff(point,'crash',1.3,power,10,charColors);spark(point,v(0,1,0),1.4,power,28)}
   else{kind==='armor'?armorContacts++:hostileContacts++;spark(point,normal,kind==='armor'?.93:.95,power,kind==='armor'?21:17)}
   return true
 }
 function observe(bodies:readonly DynamicSourceDebris[]){
   if(!track.size)return;
   for(const b of bodies){
    const t=track.get(b.id);if(!t||!valid(b.position))continue;
    if(!t.initialized){t.at.copy(b.position);t.initialized=true;t.time=clock;continue}
    if(clock-t.time<.105)continue;
    const delta=scratch.subVectors(b.position,t.at),distance=delta.length(),age=clock-t.time;t.at.copy(b.position);t.time=clock;
    const speed=distance/Math.max(.025,age);
    // No emitter follows a stopped body, a reset/teleport, or a predicted path.
    if(speed<2.1||distance<.22||distance>Math.max(4,age*38)||!nearby(b.position,86)||clock-t.lastEmission<.13)continue;
    t.lastEmission=clock;
    if(makeCloud(b.position,'trail',Math.min(t.scale*1.18,2.7),clamp(speed/14,.24,1),t.tint))trails++;
   }
   for(const [id,t]of track)if(clock-t.time>2.2)track.delete(id);
 }
 function plane(b:Batch,n:number,pos:T.Vector3,x:T.Vector3,y:T.Vector3,clr:T.Color,a:number){
   const j=n*4;for(let i=0;i<4;i++){
     scratch.copy(pos).addScaledVector(x,i%2?.5:-.5).addScaledVector(y,i>=2?.5:-.5);
     b.position.setXYZ(j+i,scratch.x,scratch.y,scratch.z);b.color.setXYZW(j+i,clr.r,clr.g,clr.b,a);
   }
 }
 function update(dt:number,camera:T.Camera|undefined,bodies:readonly DynamicSourceDebris[]=[]){
   const step=clamp(Number.isFinite(dt)?dt:0,0,.08);clock+=step;if(camera){camera.getWorldPosition(eye);const m=camera.matrixWorld.elements;right.set(m[0],m[1],m[2]).normalize();up.set(m[4],m[5],m[6]).normalize();seenCamera=true}
   observe(bodies);
   wind?.step(step);
   if(wind&&!reduced&&!harbour?.gentle()&&quality!=='low'){
    for(const d of dust)wind.sweep(d.p,d.v,step*24);
    for(const s of sparks)wind.sweep(s.p,s.v,step*11)
   }
   for(let i=dust.length-1;i>=0;i--){
     const d=dust[i];d.age+=step;if(d.age>=d.life){recycleCloud(i);continue}
     d.v.multiplyScalar(Math.exp(-step*(d.floor===null?.54:.67)));if(d.floor===null)d.v.y+=step*(d.kind==='crash'?.53:d.kind==='release'?-.30:.032);
     if(d.kind==='ground'&&d.age>.21&&d.age<1.35)d.v.y+=step*.44;
     d.p.addScaledVector(d.v,step);if(d.floor!==null){d.p.y=clamp(d.p.y,d.floor+.08,d.floor+.72+d.base*.12);maxGroundReach=Math.max(maxGroundReach,Math.hypot(d.p.x-d.origin.x,d.p.z-d.origin.z)+d.base*(.52+1.94*Math.pow(d.age/d.life,.49))*.5)}
     if(harbour&&!reduced&&quality!=='low'){
      // Suspended dust drifts faster than a low, rolling ground plume.
      const gust=.61+.25*Math.sin(clock*.82+.116*d.origin.x+.097*d.origin.z);
      const drift=(d.floor===null?.42:.178)*gust*step;
      d.v.x+=drift;d.v.z+=drift*.56;
      d.angle+=step*.145*Math.sin(d.age*2.83+d.origin.z)
     }
     d.angle+=d.spin*step
   }
   for(let i=sparks.length-1;i>=0;i--){
    const s=sparks[i];s.age+=step;if(s.age>=s.life){recycleSpark(i);continue}
    s.p.addScaledVector(s.v,step);s.v.y-=(harbour?9.81:6.5)*step;s.v.multiplyScalar(Math.exp(-step*2.1));
    if(s.floor!==null&&s.p.y<=s.floor+.014&&s.v.y<0){
     s.p.y=s.floor+.014;s.v.y*=-.33;
     if(harbourPresentation&&harbour&&!s.cold){s.width*=.61;s.tint=hot}
     s.v.x*=.55;s.v.z*=.55;
     s.life=Math.min(s.life,s.age+Math.min(.113,s.v.y*.14));s.floor=null
    }
   }
   if(harbour)sunDir.subVectors(harbour.sun.position,harbour.sun.target.position).normalize();
   order.length=0;for(const d of dust)order.push(d);
   if(order.length>1)order.sort(sortClouds);let n=0;
   for(const d of order){
     if(!nearby(d.p,98))continue;const t=d.age/d.life,distance=eye.distanceTo(d.p),size=d.base*(.52+1.94*Math.pow(t,.49));
     // No near-camera billboard explosion filling the view; the ash thins
     // smoothly if the character walks/flys through the cluster.
     const fade=clamp(d.age/.10)*Math.pow(1-t,1.19)*clamp((distance-.47*size)/Math.max(.8,size*.64));
     if(fade*d.alpha<.013)continue;axis.copy(right).multiplyScalar(Math.cos(d.angle)).addScaledVector(up,Math.sin(d.angle)).multiplyScalar(size);
     side.copy(right).multiplyScalar(-Math.sin(d.angle)).addScaledVector(up,Math.cos(d.angle)).multiplyScalar(size*d.aspect);
     plane(clouds,n++,d.p,axis,side,d.tint,fade*d.alpha);
     if(harbour&&quality!=='low'){
      const j=(n-1)*4,lum=clamp(harbour.sun.intensity/3.6);
      const u=sunDir.dot(axis)/size,v=sunDir.dot(side)/(size*d.aspect);
      for(let k=0;k<4;k++){
       const rim=clamp(.5+(k%2?.42:-.42)*u+(k>=2?.42:-.42)*v);
       shade.copy(d.tint).multiplyScalar(.49+.33*lum+(.13+.39*lum)*rim);
       shade.r*=.87+.19*lum;shade.b*=1.08-.14*lum;
       clouds.color.setXYZ(j+k,shade.r,shade.g,shade.b)
      }
     }
   }
   sync(clouds,n);n=0;
   for(const s of sparks){
     if(!nearby(s.p,95))continue;const life=1-s.age/s.life,velocity=s.v.length();
     if(life<.04||velocity<.08)continue;
     axis.copy(s.v).multiplyScalar((.033+life*.016)*(s.cold?.52:1));back.copy(eye).sub(s.p);
     side.crossVectors(axis,back);if(side.lengthSq()<.000001)side.copy(right);else side.normalize();side.multiplyScalar(s.width*(.35+.65*life));
     const center=p0.copy(s.p).addScaledVector(axis,-.38);if(harbour){
      flare.copy(s.tint).lerp(s.cold?icy:hot,(1-life)**1.56).multiplyScalar(.73+1.61*life*life)
     }
     plane(streaks,n++,center,axis,side,harbour?flare:s.tint,Math.min(1,.25+life*.75));
   }
   sync(streaks,n);
 }
 function setQuality(q:ImpactQuality){quality=q;const cap=limits();while(dust.length>cap.clouds)recycleCloud(dust.length-1);while(sparks.length>cap.sparks)recycleSpark(sparks.length-1);while(track.size>cap.tracks)track.delete(track.keys().next().value!);}
 function reset(){wind?.reset();while(dust.length)recycleCloud(dust.length-1);while(sparks.length)recycleSpark(sparks.length-1);order.length=0;track.clear();incidents.clear();recentActors.clear();clock=dustEvents=groundWaves=terrainWaves=trails=hostileContacts=armorContacts=crashes=coalesced=maxClouds=maxSparks=maxGroundReach=0;seed=0xf8429d13;seenCamera=false;sync(clouds,0);sync(streaks,0)}
 return {emit,terrainCommitted,actorContact,update,setQuality,reset,stats:()=>({clouds:dust.length,sparks:sparks.length,renderedClouds:clouds.g.drawRange.count/6,renderedSparks:streaks.g.drawRange.count/6,tracks:track.size,dustEvents,groundWaves,terrainWaves,trails,hostileContacts,armorContacts,crashes,coalesced,maxClouds,maxSparks,maxGroundReach,drawCalls:Number(clouds.mesh.visible)+Number(streaks.mesh.visible),budget:limits(),ages:dust.reduce((n,d)=>Math.max(n,d.age),0),longestLife:dust.reduce((n,d)=>Math.max(n,d.life),0)}),dispose(){reset();if(wind)wind.wake=undefined;clouds.mesh.removeFromParent();streaks.mesh.removeFromParent();clouds.g.dispose();streaks.g.dispose();dustMat.dispose();sparkMat.dispose()}};
}
