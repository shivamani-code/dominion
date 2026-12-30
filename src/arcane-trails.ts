import * as T from 'three';
import type {EncounterClass} from './patrol-campaign.ts';
import {createBarrier,createRadiance,guardNormal,shieldRadius} from './arcane-optics.ts';
import {createBeamLumen} from './arcane-beam.ts';
import {createMysticBoltVisual} from './arcane-bolt.ts';
import {createApparitionVisual} from './apparition-visual.ts';
import {createManipulationVisual} from './manipulation-visual.ts';
import type {StasisAimPreview} from './doom-powers.ts';
import {createEnergyChainVisual} from './energy-chain-visual.ts';
import {createTechnicalPowerVisual,type MachineCircuitSockets} from './technical-power-visual.ts';
import type { WorldCue } from './world-presentation';
import type {SentinelIncident} from './sentinel-presentation';

type V=T.Vector3;
export type StrandBody={id?:string;position:V;half:V;rotation:T.Quaternion;mode?:'bind'|'stasis'|'outgoing';velocity?:V};
export type ArcaneFrame={
  gesture?:{slot:number;age:number;released:boolean;power:number};
  feet:V;forward:V;guard?:boolean;beam?:{start:V;point:V;dir:V;hit:boolean;age:number};
  shots:{start?:V;pos:V;vel:V;owner:string;redirect?:number;stasisHeld?:boolean;patrolKind?:EncounterClass}[];
  bodies:StrandBody[];swarm:{pos:V;trail:V[];dir:V;age:number;lane?:number}[];
  channel?:V;machine?:V;machineSockets?:MachineCircuitSockets;rise?:number;armor?:V;armorRecallStatus?:string;docking?:boolean;detached?:boolean;
  restraint?:{kind:'bind'|'surge';base:V;ground:number;age:number};
  frozenMachine?:V;sentinelIncident?:SentinelIncident;
};
type HandPair={left:V;right:V};
type Action={selected:number;active:boolean;progress:number;target?:readonly number[]|null;targetHit?:boolean;stasisPreview?:StasisAimPreview|null;storedEnergy?:number;directed?:boolean;load?:number;rivalEnergy?:number};
const {sin,cos,PI}=Math, TAU=PI*2, up=new T.Vector3(0,1,0);
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const emerald=new T.Color(0x27ff89), ash=new T.Color(0x11191c), jade=new T.Color(0x03693d),
      mint=new T.Color(0xd7ffdc), blue=new T.Color(0x8edfff), soot=new T.Color(0x273439);
const hostileLook={soldier:[.105,1.1,new T.Color(0xffd2a0)],robot:[.15,1.7,new T.Color(0xff8c5f)],tank:[.32,2.4,new T.Color(0xffb340)],mech:[.34,2.8,new T.Color(0xff7d3e)],drone:[.18,2.1,blue],heavyDrone:[.27,2.7,new T.Color(0xff9b58)],gunship:[.38,3.2,new T.Color(0xff6441)]} as const;
const noise=(x:number)=>{const t=sin(x*34.121+7.29)*8427.31;return t-Math.floor(t)};

// Small, periodic turbulence atlas for both WebGPU and WebGL. Cross-section
// UVs follow the moving curves, so detail rolls along a body rather than
// swimming across the screen. No external textures or extra scene passes.
function turbulence(){
 const N=128,data=new Uint8Array(N*N*4);
 function smooth(t:number){return t*t*(3-2*t)}
 function lattice(x:number,y:number,n:number){
   const i=Math.floor(x),j=Math.floor(y),a=smooth(x-i),b=smooth(y-j);
   const h=(u:number,v:number)=>noise((u%n)+n*(v%n)+n*13);
   return (1-b)*((1-a)*h(i,j)+a*h(i+1,j))+b*((1-a)*h(i,j+1)+a*h(i+1,j+1));
 }
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const u=x/N,v=y/N,o=4*(x+y*N);
   const d=.48*lattice(5*u,5*v,5)+.28*lattice(11*u,11*v,11)+.16*lattice(23*u,23*v,23)+.08*lattice(52*u,52*v,52);
   const hot=Math.pow(Math.max(0,d-.53)*3.1,2);
   data[o]=Math.min(255,105+120*d);data[o+1]=Math.min(255,135+120*d+hot*57);data[o+2]=Math.min(255,143+96*d);
   data[o+3]=Math.round(255*smooth(T.MathUtils.clamp((d-.25)*2,0,1)));
 }
 const tex=new T.DataTexture(data,N,N);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.magFilter=T.LinearFilter;
 tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.needsUpdate=true;return tex;
}

// One dynamic mesh per blend mode. Every filament has a real tapered cross-section
// and is depth tested by both the native WebGPU and WebGL fallback pipelines.
function batch(parent:T.Group,glow:boolean){
 const sides=5,capacity=glow?3500:4300;
 const g=new T.BufferGeometry(),p=new T.BufferAttribute(new Float32Array(capacity*sides*3),3).setUsage(T.DynamicDrawUsage),
 c=new T.BufferAttribute(new Float32Array(capacity*sides*4),4).setUsage(T.DynamicDrawUsage);
 const ix=new T.BufferAttribute(new Uint16Array(capacity*sides*6),1).setUsage(T.DynamicDrawUsage);
 g.setAttribute('position',p);g.setAttribute('color',c);g.setIndex(ix);
 const tex=glow?null:turbulence(),uv=tex?new T.BufferAttribute(new Float32Array(capacity*sides*2),2).setUsage(T.DynamicDrawUsage):null;
 if(uv)g.setAttribute('uv',uv);
 const m=new T.MeshBasicMaterial({map:tex,vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,
    side:T.DoubleSide,blending:glow?T.AdditiveBlending:T.NormalBlending});
 m.forceSinglePass=true;
 const mesh=new T.Mesh(g,m);mesh.name=glow?'Ion filaments':'Carbon mantle';
 mesh.renderOrder=glow?7:5;mesh.frustumCulled=false;mesh.visible=false;parent.add(mesh);
 let rings=0,indices=0;
 const axis=v(),u=v(),w=v();
 const ca=Array.from({length:sides},(_,j)=>cos(TAU*j/sides)),sa=Array.from({length:sides},(_,j)=>sin(TAU*j/sides));
 function vine(a:V,b:V,r:number,tint:T.Color,alpha:number,phase:number,bend=0,turn=1.5,n=12,bulge=1){
   if(rings+n+1>capacity||alpha<=.002||r<=0)return;
   axis.subVectors(b,a);const len=axis.length();if(len<.0001)return;
   axis.divideScalar(len);u.set(0,1,0);if(Math.abs(axis.y)>.92)u.set(1,0,0);
   u.cross(axis).normalize();w.crossVectors(axis,u);
   for(let i=0;i<=n;i++){
     const t=i/n,s=Math.max(.001,sin(PI*t)),phi=phase+t*turn*TAU;
     const width=r*Math.pow(s,bulge)*(.87+.13*sin(phi*2.18+phase));
     const x=bend*s*(cos(phi)+.23*sin(2.7*phi)),y=bend*s*(sin(phi)+.2*cos(3.13*phi));
     const start=rings++*sides,cs=cos(.21*phi),sn=sin(.21*phi);
     const lsin=glow?0:sin(1.21*phi),lcos=glow?0:cos(1.21*phi);
     const ax=a.x+axis.x*len*t,ay=a.y+axis.y*len*t,az=a.z+axis.z*len*t,fade=alpha*Math.min(1,4*s);
     for(let j=0;j<sides;j++){
       const dx=x+width*(ca[j]*cs-sa[j]*sn),dy=y+width*(sa[j]*cs+ca[j]*sn);
       const k=start+j;
       p.setXYZ(k,ax+u.x*dx+w.x*dy,ay+u.y*dx+w.y*dy,az+u.z*dx+w.z*dy);
       if(uv)uv.setXY(k,t*1.4+phase*.14,j/sides+.1*phi);
       const lum=glow?1:.93+.68*(sa[j]*lcos+ca[j]*lsin);
       c.setXYZW(k,tint.r*lum,tint.g*lum,tint.b*lum,fade);
       if(i){const h=start+(j+1)%sides;ix.setXYZ(indices,k-sides,h-sides,k);ix.setXYZ(indices+3,k,h-sides,h);indices+=6;}
     }
   }
 }
 function flush(){
   mesh.visible=indices>0;g.setDrawRange(0,indices);
   if(indices)for(const attr of [p,c,ix,uv]){if(!attr)continue;attr.clearUpdateRanges();attr.addUpdateRange(0,attr===ix?indices:rings*sides*attr.itemSize);attr.needsUpdate=true}
 }
 return {vine,flush,clear(){rings=indices=0},count:()=>indices/3,dispose(){mesh.removeFromParent();m.dispose();g.dispose();tex?.dispose()}};
}

export function createArcaneTrails(parent:T.Group){
 const shadow=batch(parent,false),glint=batch(parent,true);
 const haze=createRadiance(parent),barrier=createBarrier(parent),lumen=createBeamLumen(parent);
 const bolt=createMysticBoltVisual(parent),apparition=createApparitionVisual(parent);
 const manipulation=createManipulationVisual(parent);
 const energy=createEnergyChainVisual(parent);
 const technical=createTechnicalPowerVisual(parent);
 const em=new T.Color(0x23ff70),white=new T.Color(0xe2ffcc),aqua=new T.Color(0x73ff9f);
 let clock=0;
 const events:{e:WorldCue;age:number;life:number}[]=[];
 function cue(e:WorldCue){
   contact(e);
   if(e.slot===10&&e.kind==='release'&&e.affected){
     if(events.length===8)events.shift();
     events.push({e:{...e,point:e.point.clone()},age:0,life:.48});return;
   }
   if(technical.cue(e))return;
   if(e.slot===5&&e.apparitionVictim){apparition.cue(e);return;}
   if(!['impact','absorb','release','deform','command'].includes(e.kind)||e.slot===5&&e.kind==='impact')return;
   if(bolt.cue(e))return;
   if(energy.cue(e))return;
   if(e.slot===2&&e.kind==='impact'){barrier.strike(e.point,e.direction,e.barrierContact);return;}
   if(events.length===8)events.shift();
   events.push({e:{...e,point:e.point.clone(),direction:e.direction?.clone()},age:0,life:e.slot===8||e.slot===11?.82:e.kind==='release'?.22:.46});
 }
 function knot(p:V,size:number,seed:number,color=emerald,power=1){
   for(let i=0;i<10;i++){
     const ph=clock*(i%2?-5:4)+i*2.4+seed;
     const a=p.clone().addScaledVector(v(cos(ph),sin(ph*.82),sin(ph)),size*(.4+noise(i)));
     const b=p.clone().addScaledVector(v(sin(ph*.9),.8+noise(i*2),cos(ph)),size*.97);
     shadow.vine(a,b,size*(i%2?.34:.55),i%3?ash:jade,.76*power,ph,size*.3,1.4,9);
     glint.vine(a,p,size*.10,color,power,ph,size*.28,1.25,9);
   }
   for(let i=0;i<4;i++){const a=seed+TAU*i/4,d=v(cos(a),sin(a),cos(2*a)).multiplyScalar(size*.61);
     glint.vine(p.clone().sub(d),p.clone().add(d),size*.32,mint,power,a,size*.09,.72,7)}
 }
 function lash(a:V,b:V,width:number,phase:number,swirl:number,opacity=1,color=emerald){
   shadow.vine(a,b,width,ash,opacity*.84,phase,swirl,1.25,17,.68);
   glint.vine(a,b,width*.22,color,opacity*.85,phase+.12,swirl*1.08,1.25,17,.9);
 }
 function projectile(q:ArcaneFrame['shots'][number]){
   if(q.owner==='player')return; // precision bolt and captured redirect have dedicated particle emitters
   const dir=q.vel.clone().normalize(),enemy=q.owner==='enemy',style=enemy&&q.patrolKind?hostileLook[q.patrolKind]:undefined,size=q.redirect?.315:enemy?(style?.[0]??.18):q.owner==='ally'?.12:.215;
   const travel=q.start?q.start.distanceTo(q.pos):1;
   const trail=Math.min(travel,enemy?(style?.[1]??2.1):q.redirect?7.5:7.2);
   const tail=q.pos.clone().addScaledVector(dir,-trail),tint=enemy?(style?.[2]??blue):em;
   haze.glow(q.pos,size*3.35,tint,.73);haze.glow(q.pos,size*1.7,enemy?tint:mint,.79);
   haze.band(q.pos,tail,size*1.8,tint,.47,0);
   knot(q.pos,size*.72,clock,tint);
   glint.vine(q.pos,q.pos.clone().addScaledVector(dir,-Math.min(.58,trail)),size*.64,enemy?tint:white,.95,clock,.019,.51,9);
   for(let j=0;j<9;j++){
     const width=size*(.77+noise(j)*1.59),phase=j*2.4+clock*(j%2?5:-7),spin=j%2?1.33:-1.5;
     const end=q.pos.clone().lerp(tail,.61+.39*noise(j+3));
     if(j<4)shadow.vine(q.pos,end,size*.37,j%2?ash:enemy?soot:jade,.85,phase,width,spin,23,.81);
     glint.vine(q.pos,end,size*(.075+noise(j)*.109),j%3?tint:enemy?tint:mint,.76,phase+.12,width,spin,23,.92);
   }
 }
 function corona(a:V,dir:V,t:number,scale:number,seed:number,color=em){
   const u=v().crossVectors(dir,Math.abs(dir.y)>.94?v(1,0,0):up).normalize(),w=v().crossVectors(u,dir);
   const center=a.clone().addScaledVector(dir,-.085),k=1-t;
   const offset=(phi:number,r:number,z:number)=>center.clone().addScaledVector(u,cos(phi)*r).addScaledVector(w,sin(phi)*r).addScaledVector(dir,-z);
   haze.glow(center,scale*(1.35+t),color,.72*k*k);
   haze.glow(center,scale*.53,mint,.86*k);
   const r=(.13+.99*(1-k*k))*scale;
   for(let i=0;i<26;i++){
     const phi=TAU*i/26+seed;
     if(t<.66){
       const p=offset(phi,r,.08),q=offset(phi+TAU/26,r,.08);
       haze.band(p,q,.104*scale,color,.68*(1-t/.66));
       glint.vine(p,q,.035*scale*k,i%3?color:aqua,.82*k,phi,.018,.66,4,.22);
     }
     const theta=phi+.13*noise(i),length=scale*(.56+1.18*noise(i+4)),z=(.32+noise(i+11))*scale;
     const edge=(x:number)=>offset(theta,length*x,z*x).addScaledVector(up,-1.43*x*x);
     const start=edge(Math.max(0,t-.18*k)),end=edge(t);
     glint.vine(start,end,.027*k*scale,i%3?mint:color,k,phi,.006,.52,3);
     haze.band(start,end,.04*scale,color,.45*k);
   }
 }
 // Swirling charcoal rises from ground contact. The forks track the same
 // lifted actor whose AI and collision are under the active restraint.
 function snare(g:NonNullable<ArcaneFrame['restraint']>,h:HandPair){
   const fade=Math.min(1,g.age*6),bind=g.kind==='bind',p=g.base;
   const height=p.y-g.ground;
   for(let j=0;j<13;j++){
     const angle=j*2.4+clock*.76,span=.6+noise(j)*.73;
     const root=v(p.x+cos(angle)*span,g.ground+.06,p.z+sin(angle)*span);
     const tip=p.clone().add(v(.48*cos(angle+1.37),.8+noise(j+31)*1.24,.46*sin(angle+1.37)));
     const curl=.24+.07*height;
     if(!bind){
       shadow.vine(root,tip,.18+noise(j)*.13,j%3?ash:soot,.88*fade,angle,curl,.58,16,.47);
       if(j%2===0)glint.vine(root,tip,.021,emerald,.48*fade,angle+.3,curl,.58,16);
     }
     const b=tip.clone().add(v(-.92*cos(angle+1.37),.17*sin(j),-.92*sin(angle+1.37)));
     lash(tip,b,bind?.098:.14,angle,.42,fade,bind?emerald:jade);
     if(j<3&&bind){
       const a=j%2?h.left:h.right;
       lash(a,tip,.09,angle+clock,.19,fade);
       haze.band(a,tip,.14,emerald,.16*fade);
     }
   }
   if(!bind)for(let j=0;j<42;j++){
     const t=(clock*(.4+noise(j)*.55)+noise(j+89))%1,ph=j*2.4+t*1.2;
     const a=v(p.x+cos(ph)*(.51+noise(j)*.71),g.ground+t*(height+2.45),p.z+sin(ph)*.89);
     shadow.vine(a,a.clone().add(v(.03,.046+noise(j)*.082,.03)),.034*(1-t),soot,fade,ph,0,0,3);
   }
 }
 function stillCage(base:V){
   // Fixed rays cross at the suspended joints. Nothing orbits a paused body.
   for(let i=0;i<10;i++){
     const ph=TAU*i/10;
     const a=base.clone().add(v(.72*cos(ph),.08,.72*sin(ph)));
     const b=base.clone().add(v(.67*cos(ph+1.5),2.28,.67*sin(ph+1.5)));
     shadow.vine(a,b,.043,jade,.89,ph,.08,.6);
     glint.vine(a,b,.014,aqua,.8,ph,.08,.6);
     haze.band(a,b,.081,aqua,.24);
   }
 }
 // Only instantiated on a verified live drain. Pull from the machine's
 // chest into each palm, with the bright packet moving in the same direction.
 function siphon(at:V,h:HandPair){
   for(let j=0;j<21;j++){
     const phi=j*2.4+clock*.8,k=(clock*.94+j*.31)%1;
     const width=.44+noise(j)*.32,x=width*cos(phi),z=width*sin(phi);
     const base=at.clone().add(v(x,-.62+.76*noise(j+3),z));
     const tip=at.clone().add(v(x*.61,.34+noise(j+1)*.98,z*.61));
     const radius=.09+.087*noise(j+22);
     shadow.vine(base,tip,radius,j%3?ash:jade,.91,clock*3+j,.156,.83,10,.55);
     glint.vine(base,tip,radius*.29,em,.43,clock*3+j+.2,.169,.83,10);
     const mote=base.clone().lerp(tip,k);
     if(j%3===0)haze.glow(mote,.42,em,.39*(1-k));
   }
   for(let j=0;j<7;j++){
     const a=at.clone().add(v(.51*cos(j),.58*sin(j*4),.48*sin(j))),b=j%2?h.left:h.right;
     const ph=clock*3+j*1.31,t=(clock*1.16+j*.17)%1;
     lash(a,b,.063,ph,.21,.85);
     const knot=a.clone().lerp(b,t);
     glint.vine(knot,a.clone().lerp(b,Math.min(1,t+.074)),.033,mint,.98,ph,.035,.75,8);
     haze.glow(knot,.25,aqua,.76);
   }
 }
 function bracer(p:V,hand:V,moving:boolean){
   const flow=moving?1:.42;
   const axis=hand.clone().sub(p).normalize(),side=v().crossVectors(axis,up).normalize();
   for(let j=0;j<7;j++){
     const a=j*2.4+clock*4,src=p.clone().addScaledVector(side,.103*cos(a)).addScaledVector(up,.067*sin(a));
     const to=src.clone().addScaledVector(axis,moving?-.34:.4).addScaledVector(up,moving?-.21:.04);
     shadow.vine(src,to,.071,ash,.97,a,.086,.67,7);
     glint.vine(src,to,.026,emerald,.82,a,.073,.67,7);
     if(j<3)lash(src,hand,.042,clock*5+j,.12,flow);
   }
   for(let j=0;j<24;j++){
     const age=(clock*1.61+j*.63)%1,angle=j*2.4+age;
     const a=p.clone().add(v(.18*cos(angle),age*.58,.18*sin(angle))).addScaledVector(axis,-age*.31);
     shadow.vine(a,a.clone().addScaledVector(up,.064),.018,ash,.95*(1-age),angle,0,0,3);
   }
   haze.glow(p,.34,em,.42);
 }
 const spark=v(),sparkColor=new T.Color(.18,1,.32);
 function motes(center:V,half:V,rotation?:T.Quaternion){
   for(let j=0;j<12;j++){
     const phase=j*2.39996,life=(clock*.66+j*.618)%1;
     const scale=1.08/Math.max(Math.abs(cos(phase)),Math.abs(sin(phase)));
     spark.set(cos(phase)*(half.x+.09)*scale,(life*2-1)*(half.y+.12),sin(phase)*(half.z+.09)*scale);
     if(rotation)spark.applyQuaternion(rotation);
     spark.add(center);
     haze.glow(spark,.085+.045*(j%3),sparkColor,.95*sin(life*Math.PI));
   }
 }
 // A separate bounded batch keeps debris-heavy Bind scenes from starving wrist trails.
 const accents=createRadiance(parent),cyan=new T.Color(0x8efaff),gold=new T.Color(0xffcc75);
 const trace=[v(),v()],tip=v(),tail=v(),across=v(),normal=v(),axis=v(),center=v();
 let previous=0;
 const hits=Array.from({length:4},()=>({point:v(),axis:v(),age:2,slot:0,size:0}));
 let cursor=0;
 function contact(e:WorldCue){
   const remote=e.kind==='command'||e.slot===10&&e.kind==='release'&&e.affected;
   if(!remote&&!(e.kind==='impact'&&[1,2,3,4,5,7,8].includes(e.slot))&&!(e.slot===11&&e.kind==='release'))return;
   const hit=hits[cursor++%hits.length];
   hit.slot=e.slot;hit.point.copy(e.point);hit.age=0;
   hit.axis.copy(e.direction??up).normalize();
   if(e.direction&&!remote)hit.axis.negate();
   if(hit.axis.lengthSq()<.1||e.slot===11)hit.axis.copy(up);
   hit.size=e.slot===11?4.2:e.slot===8?3.5:e.slot===2?.56:e.slot===1&&e.contact?.mode==='beam'?.63:1.24;
 }
 function choreography(dt:number,camera:T.Camera,h:HandPair|null,f?:ArcaneFrame){
   accents.begin(camera);
   const g=f?.gesture;
   if(g&&h&&f){
     const id=g.slot,t=g.age,weight=g.power;
     axis.copy(f.forward).normalize();across.crossVectors(axis,up).normalize();
     normal.crossVectors(across,axis).normalize();
     const color=id===6?cyan:id===7?gold:id===4||id===9?aqua:em;
     const two=id===3||id===5||id===6||id===8||id===11;
     for(let n=0;n<2;n++){
       const hand=n?h.right:h.left,prev=trace[n],sign=n?1:-1;
       const lead=two||n===(id===1||id===4&&g.released?1:0);
       const distance=prev.distanceTo(hand);
       if(lead&&previous===id&&distance>.018&&distance<.8&&dt>0){
         accents.band(hand,prev,.072,color,.48*weight,.025);
         accents.band(hand,prev,.017,white,.78*weight,.04);
       }
       prev.copy(hand);
       if(!lead)continue;
       if(g.released){
         if(t>.32)continue;
         // Outward, wrist-aligned streaks follow the actual release pose.
         for(let j=0;j<9;j++){
           const angle=j*2.4+sign,life=Math.min(1,t*(3.3+j*.14));
           const spread=(id===11?1.45:.27)*life;
           tip.copy(hand).addScaledVector(axis,life*(id===10?-.38:id===11?.15:.65))
             .addScaledVector(across,spread*(Math.cos(angle)+(id===11?sign:0)))
             .addScaledVector(normal,spread*Math.sin(angle));
           tail.copy(tip).lerp(hand,.29);
           accents.band(tip,tail,.019,j%3?color:white,(1-life)*weight,.04);
         }
         continue;
       }
     }
     previous=id;
   }else previous=0;
   for(const hit of hits){
     if(hit.age>.43)continue;
     hit.age+=dt;
     const u=Math.min(1,hit.age/.43),k=1-u,id=hit.slot;
     const tint=id===7?gold:id===2||id===4?aqua:em;
     axis.copy(hit.axis);across.crossVectors(axis,Math.abs(axis.y)>.94?center.set(1,0,0):up).normalize();
     normal.crossVectors(across,axis);
     const collapse=id===10||id===7;
     accents.glow(hit.point,hit.size*(.12+.45*k),white,.78*k**5);
     for(let j=0;j<21;j++){
       const a=j*2.39996,r=hit.size*(.33+.67*((j*17)%23)/23);
       const dist=r*(collapse?k*k:1-k**3);
       tip.copy(hit.point).addScaledVector(across,Math.cos(a)*dist).addScaledVector(normal,Math.sin(a)*dist)
          .addScaledVector(axis,dist*(id===11?.18:.25+(j%5)*.17));
       if(!collapse)tip.y-=u*u*r*.38;
       tail.copy(tip).lerp(hit.point,collapse?-.25:.22*k);
       accents.band(tip,tail,.016+.022*k,j%4?tint:white,k,.06);
     }
   }
   accents.flush();
 }
 function update(dt:number,s:Action|null,h:HandPair|null,f:ArcaneFrame|undefined,camera:T.Camera){
   choreography(dt,camera,h,f);
   clock+=dt;shadow.clear();glint.clear();haze.begin(camera);
   if(f)barrier.update(dt,f.feet,f.forward,!!f.guard,camera);else barrier.reset();
   lumen.update(f?.beam,camera,clock);
   const slot=s?.selected??0,held=s?.active,p=s?.progress??0;
   bolt.update(dt,camera,f?.shots??[],f&&h&&held&&slot===1&&!f.beam?{hand:h.right,forward:f.forward,progress:p}:undefined);
   apparition.update(dt,camera,f?.swarm??[],f&&held&&slot===5?{feet:f.feet,forward:f.forward,progress:p}:undefined,f?.restraint);
   manipulation.update(dt,s,h,f);
   if(held&&slot===3&&f){
     for(const body of f.bodies)if(body.mode==='bind'||body.mode===undefined)motes(body.position,body.half,body.rotation);
     if(f.restraint?.kind==='bind')motes(f.restraint.base.clone().addScaledVector(up,1),v(.5,1,.5));
   }
   energy.update(dt,camera,s,h,f);
   if(f&&h){
     if(held&&slot===2&&f.guard){
         const axis=guardNormal(f.forward),center=f.feet.clone().addScaledVector(up,1.12).addScaledVector(axis,shieldRadius);
         const side=v().crossVectors(axis,up).normalize();
         for(let j=0;j<4;j++){const hand=j%2?h.right:h.left;const anchor=center.clone().addScaledVector(side,(j%2?1:-1)*(.20+.15*Math.floor(j/2))).addScaledVector(up,(j<2?.18:-.27));lash(hand,anchor,.015,j+clock*2.4,.095,.44);}
     }
     for(const q of f.shots)if(!q.stasisHeld)projectile(q);
     // Slot 5 owns its anatomical figures and ground fog in apparition-visual.
     // Actual stasis actor lock is rendered by manipulation.
     // Actual Bind machine grip is rendered by manipulation.
   }
   technical.update(dt,f,h,s,camera);
   for(let i=events.length-1;i>=0;i--){
     const ev=events[i];ev.age+=dt;if(ev.age>=ev.life){events.splice(i,1);continue}
     const {point:a,slot:id,kind,radius}=ev.e,t=ev.age/ev.life,k=1-t;
     if(id===10&&kind==='release'){
       for(let j=0;j<42;j++){
         const ph=j*2.4,r=k*(.5+.5*sin(j*1.7));
         spark.set(r*cos(ph),k*(j/17-1.2)+t*.4,r*sin(ph)).add(a);
         haze.glow(spark,.09+.16*k,sparkColor,k);
       }
       haze.glow(a,.35+1.5*k,mint,k);continue;
     }
     if((id===2||id===4&&kind==='absorb')&&h&&kind!=='release'){
       const dest=h.left;
       const incoming=a.clone().lerp(dest,id===4?1-k*k:t*.18);
       knot(incoming,.21*k+.04,i,blue,k);
       const side=v().crossVectors(ev.e.direction??up,up).normalize();
       for(let j=0;j<11;j++){
         const ph=TAU*j/11,edge=incoming.clone().addScaledVector(side,cos(ph)*.69*k).addScaledVector(up,sin(ph)*.75*k);
         lash(incoming,edge,.12,j+clock*2,.13,k,j%3?blue:emerald);
         if(id===4)lash(incoming,dest,.047,ph+clock*2,.18,k,blue);
       }
       continue;
     }
     if(kind==='release'&&id!==11)continue;
     if(id===1||id===4||id===7&&kind==='impact'){
       const beamHit=id===1&&radius===1.65;
       if(beamHit)continue; // contact-specific emission is owned by the live plasma batch
       knot(a,.4*k+.05,2,emerald,k);
       corona(a,ev.e.direction??up,t,id===4?1.64:1.25,i);
       continue;
     }
     const big=id===8||id===11,r=(big?radius??4:1.25)*(1-k*k);
     const pivot=a.clone().addScaledVector(up,id===11?.05:.12);
     for(let j=0;j<(big?32:14);j++){
       const ang=TAU*noise(j+3),len=r*(.54+noise(j)*.46);
       const dx=cos(ang)*len,dz=sin(ang)*len;
       const end=pivot.clone().add(v(dx,(big?.15:.37)+noise(j+1)*k*(big?1.8:1.5),dz));
       const start=pivot.clone().lerp(end,t*.94);
       lash(start,end,(big?.21:.068)*k,j+t*3,(big?.41:.13)*k,k);
       if(big){
         const phase=TAU*j/32,arc=(u:number)=>pivot.clone().add(v(cos(u)*r,.15+noise(j)*.18,sin(u)*r));
         lash(arc(phase),arc(phase+TAU/32),.118*k,j,.065,k);
       }
     }
   }
   shadow.flush();glint.flush();haze.flush();
 }
 return {cue,update,stats:()=>({barrier:barrier.visible(),barrierVisual:barrier.stats(),glows:haze.count(),strandTriangles:shadow.count()+glint.count(),events:events.length,...lumen.stats(),boltVisual:bolt.stats(),...apparition.stats(),...manipulation.stats(),...energy.stats(),...technical.stats()}),
   reset(){previous=0;for(const hit of hits)hit.age=2;clock=0;events.length=0;bolt.reset();apparition.reset();manipulation.reset();energy.clear();technical.reset();update(0,null,null,undefined,new T.Camera())},dispose(){accents.dispose();shadow.dispose();glint.dispose();haze.dispose();barrier.dispose();lumen.dispose();bolt.dispose();apparition.dispose();manipulation.dispose();energy.dispose();technical.dispose()}};
}
