import * as T from 'three';
import {createPlasmaAtlas,createPlasmaParticleBatch} from './arcane-beam.ts';
type WorldCue={kind:string;slot:number;point:T.Vector3;direction?:T.Vector3;radius?:number;strength?:number;affected?:number};
type V=T.Vector3;
type Hands={left:V;right:V};
type Frame={feet:V;forward:V;channel?:V;shots:readonly {start?:V;pos:V;vel:V;owner:string;redirect?:number;stasisHeld?:boolean}[]};
type Action={selected:number;active:boolean;progress:number;target?:readonly number[]|null;targetHit?:boolean;storedEnergy?:number;rivalEnergy?:number};
type Cue={kind:'capture'|'redirect'|'redirect-impact'|'amplify';point:V;direction:V;radius:number;strength:number;age:number;serial:number;groundChanged:boolean};
const TAU=Math.PI*2,frac=(x:number)=>x-Math.floor(x),clamp=(x:number,a=0,b=1)=>Math.min(b,Math.max(a,x));
const ease=(x:number)=>{const t=clamp(x);return t*t*(3-2*t)},mix=T.MathUtils.lerp,up=new T.Vector3(0,1,0);
function rnd(i:number){let h=Math.imul(i|0,0x45d9f3b);h=Math.imul(h^(h>>>16),0x45d9f3b);return ((h^(h>>>16))>>>0)/4294967296}
const colors={white:new T.Color(0xdfffbb),ice:new T.Color(0xb4f1ff),blue:new T.Color(0x32a7ff),teal:new T.Color(0x15ffc2),emerald:new T.Color(0x1af54d),lime:new T.Color(0xa6ff29),gold:new T.Color(0xffee77),dark:new T.Color(0x0a8f40)};
const hybrid=Array.from({length:9},(_,i)=>colors.blue.clone().lerp(colors.emerald,i/8));
function ringTexture(){
 const n=128,data=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const dx=(x+.5)/n*2-1,dy=(y+.5)/n*2-1,a=Math.atan2(dy,dx),r=Math.hypot(dx,dy),edge=.89+.018*Math.sin(a*11)+.013*Math.sin(a*29+1.3),d=(r-edge)/.064;
   const alpha=Math.exp(-d*d)*(.70+.30*Math.sin(a*23+Math.sin(a*9)))*ease((1-r)*45);
   const k=4*(x+n*y);data[k]=data[k+1]=data[k+2]=255;data[k+3]=Math.round(255*clamp(alpha));
 }
 const map=new T.DataTexture(data,n,n,T.RGBAFormat);map.magFilter=T.LinearFilter;map.minFilter=T.LinearFilter;map.needsUpdate=true;return map;
}
export function createEnergyChainVisual(parent:T.Group){
 const texture=createPlasmaAtlas(),sprite=createPlasmaParticleBatch(parent,texture,'Energy transfer / pressure particles',1300,9),
   ringmap=ringTexture(),plane=new T.PlaneGeometry(2,2),ringmat=new T.MeshBasicMaterial({map:ringmap,color:0x43ff55,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false}),
   ring=new T.Mesh(plane,ringmat);
 ring.name='Actual remote sorcery pressure front';ring.visible=false;ring.renderOrder=9;ring.frustumCulled=false;parent.add(ring);
 const dustgeo=new T.PlaneGeometry(1,1),uv=dustgeo.attributes.uv;
 for(let k=0;k<uv.count;k++)uv.setXY(k,(uv.getX(k)*63+.5)/256,(uv.getY(k)*63+.5)/256);
 const dustmat=new T.MeshBasicMaterial({map:texture,color:0x28322b,transparent:true,opacity:.43,depthWrite:false,side:T.DoubleSide});
 dustmat.forceSinglePass=true;
 const dust=new T.InstancedMesh(dustgeo,dustmat,100);dust.name='Actual sorcery impact soil/dark vapor density';dust.frustumCulled=false;dust.visible=false;dust.renderOrder=8;dust.count=0;dust.instanceMatrix.setUsage(T.DynamicDrawUsage);parent.add(dust);
 let pendingDeform:{point:V;clock:number;changed:number}|null=null;
 const events:Cue[]=[],axis=new T.Vector3(),u=new T.Vector3(),w=new T.Vector3(),p=new T.Vector3(),d=new T.Vector3(),mid=new T.Vector3(),chest=new T.Vector3(),origin=new T.Vector3(),normal=new T.Vector3(),q=new T.Quaternion(),matrix=new T.Matrix4(),scale=new T.Vector3(),zAxis=new T.Vector3(0,0,1);
 let clock=0,serial=0,dustCount=0,absorbContacts=0,redirects=0,redirectHits=0,amplifiedHits=0,redirectHeads=0,absorbParticles=0,siphonParticles=0,chargeParticles=0,blastParticles=0,activeChannel=false,remoteRadius=0,phase='idle',lastSource:number[]|null=null,lastReceiver:number[]|null=null;
 function basis(dir:V){axis.copy(dir).normalize();if(axis.lengthSq()<.01)axis.set(0,0,-1);u.crossVectors(axis,up);if(u.lengthSq()<.001)u.set(1,0,0).cross(axis);u.normalize();w.crossVectors(axis,u).normalize()}
 function append(at:V,dir:V,l:number,b:number,a:number,color:T.Color,tile=15){sprite.append(at,dir,l,b,a,color,tile)}
 function smoke(at:V,camera:T.Camera,l:number,h:number){
   if(dustCount>=dust.instanceMatrix.count)return;
   matrix.compose(at,camera.quaternion,scale.set(l,h,1));dust.setMatrixAt(dustCount++,matrix);
 }
 function cue(e:WorldCue){
   if(e.slot!==4&&e.slot!==8)return false;
   // Deformation and impact fire together; only the confirmed impact creates
   // the one pressure wave. There is no duplicate blast or extra damage.
   if(e.slot===8&&e.kind==='deform'){if((e.affected??0)>0)pendingDeform={point:e.point.clone(),clock,changed:e.affected!};return true;}
   if(e.slot===8&&e.kind!=='impact')return true;
   const kind=e.slot===8?'amplify':e.kind==='absorb'?'capture':e.kind==='release'?'redirect':e.kind==='impact'?'redirect-impact':null;
   if(!kind)return true;
   if(kind==='capture')absorbContacts++;else if(kind==='redirect')redirects++;else if(kind==='redirect-impact')redirectHits++;else amplifiedHits++;
   if(events.length>=8)events.shift();
   const groundChanged=e.slot===8&&!!pendingDeform&&clock-pendingDeform.clock<.12&&pendingDeform.point.distanceToSquared(e.point)<.04;
   if(e.slot===8)pendingDeform=null;
   events.push({kind,point:e.point.clone(),direction:e.direction?.clone()??new T.Vector3(0,0,-1),radius:e.radius??1,strength:e.strength??1,age:0,serial:serial++,groundChanged});
   return true;
 }
 function pulseIntoArmor(h:Hands,f:Frame,reserve:number){
   if(reserve<=.001)return;
   const before=sprite.count(),full=clamp(reserve/65);chest.copy(f.feet).addScaledVector(up,1.27).addScaledVector(f.forward,.16);
   basis(chest.clone().sub(h.left));
   for(let i=0;i<16;i++){
     const t=frac(clock*1.1+i/16),r=.025+.045*full,k=TAU*rnd(i+719);
     p.copy(h.left).lerp(chest,t).addScaledVector(u,r*Math.cos(k)).addScaledVector(w,r*Math.sin(k));
     append(p,axis,.09+.06*full,.057+.05*full,.3+.35*full,colors.emerald,14);
   }
   append(h.left,axis,.25+.12*full,.27+.09*full,.40+.25*full,colors.teal,12);
   absorbParticles+=sprite.count()-before;
 }
 function catchEnergy(e:Cue,h:Hands,f:Frame){
   const t=clamp(e.age/.52),before=sprite.count();
   const destination=h.left;basis(d.copy(destination).sub(e.point));
   const arrival=mix(.04,1,ease(t));
   // Blue-white fragments are pulled from the actual interception point,
   // contract towards the catching wrist and recolor only near the armor.
   for(let i=0;i<72;i++){
     const seed=e.serial*771+i*113,k=clamp(arrival-(i%8)*.045),
       r=(.09+.47*rnd(seed+3))*(1-k)*(1-.31*t),phase=rnd(seed+7)*TAU+k*4.7;
     p.copy(e.point).lerp(destination,k).addScaledVector(u,r*Math.cos(phase)).addScaledVector(w,r*Math.sin(phase));
     d.copy(destination).sub(p).normalize();
     append(p,d,.19+.25*rnd(seed+11),.08+.14*rnd(seed+13),(.70+.30*rnd(seed+17))*(1-ease((t-.70)/.30)),hybrid[Math.min(8,Math.floor(k*8))],i%4===0?14:i%12);
   }
   p.copy(e.point).lerp(destination,arrival);append(p,axis,.52*(1-t)+.28,.50*(1-t)+.27,.91*(1-t),hybrid[Math.floor(t*8)],13);
   if(t>.45){append(destination,axis,.72,.62,.78*(1-t),colors.teal,12);pulseIntoArmor(h,f,13*ease(t));}
   absorbParticles+=sprite.count()-before;
 }
 function redirectShot(s:Frame['shots'][number]){
   const progress=clamp((s.redirect??0)/65),r=.18+.13*progress;redirectHeads++;basis(s.vel);
   const distance=s.start?s.start.distanceTo(s.pos):0,tail=Math.min(distance,3.5+progress*1.5);
   p.copy(s.pos).addScaledVector(axis,-.10);
   // Compressed, pale teal core, bright cyan-to-green wake; unlike the
   // precision bolt this visibly carries a captured packet of energy.
   append(p,axis,.74+progress*.30,.51+progress*.20,.93,colors.teal,12);
   append(p,axis,.56+progress*.21,.29+progress*.13,.98,colors.white,15);
   for(let i=0;i<64;i++){
     const t=(i+.3)/64,speed=clock*TAU*(.8+rnd(i+31)*.7),angle=i*2.399963+speed,
       rho=r*(.37+.99*t)*(.35+.65*rnd(i+11));
     p.copy(s.pos).addScaledVector(axis,-tail*t).addScaledVector(u,rho*Math.cos(angle)).addScaledVector(w,rho*Math.sin(angle));
     append(p,axis,(.12+.24*rnd(i+13))*(.66+.34*(1-t)),(.11+.14*rnd(i+17)),.62*(1-t),i%2?colors.teal:colors.emerald,i%12);
   }
   for(let i=0;i<18;i++){
     const t=frac(clock*1.45+i/18),a=rnd(i+471)*TAU,rr=(.12+.31*t)*(.7+progress*.7);
     p.copy(s.pos).addScaledVector(axis,-tail*t).addScaledVector(u,rr*Math.cos(a)).addScaledVector(w,rr*Math.sin(a));
     append(p,axis,.14+.12*rnd(i+37),.025+.03*rnd(i+43),.85*(1-t),colors.ice,14);
   }
 }
 function siphon(target:V,h:Hands,f:Frame,state:Action,camera:T.Camera){
   const before=sprite.count(),full=clamp(state.storedEnergy??0,0,65)/65,rival=clamp(state.rivalEnergy??100,0,100)/100;
   // A live hostile chest is the SOURCE. Incoming streams converge at the
   // two receiving sockets; no outbound shot and no fake contact on a miss.
   activeChannel=true;phase='siphoning';dustmat.color.setHex(0x28322b);dustmat.opacity=.25;lastSource=target.toArray();lastReceiver=h.left.toArray();
   const strength=.42+.58*rival;
   for(let i=0;i<28;i++){
     const seed=i*173+57,a=rnd(seed+3)*TAU,t=frac(clock*(.55+rnd(seed+5)*.45)+i/28),height=(rnd(seed+7)-.5)*1.55,r=.18+(.47+full*.15)*rnd(seed+13);
     p.copy(target).addScaledVector(up,height).addScaledVector(f.forward,(rnd(seed+11)-.5)*.38);p.x+=Math.cos(a)*r;p.z+=Math.sin(a)*r;
     append(p,up,.57+.32*rnd(seed+19),.37+.35*rnd(seed+23),.30*strength*(1-t),i%3?colors.dark:colors.lime,i%12);if(i%3===0)smoke(p,camera,.46,.70);
   }
   append(target,up,.67,.58,.54*strength,colors.lime,12);
   for(const [receiver,lane] of [[h.left,-1],[h.right,1]] as const){
     basis(d.copy(receiver).sub(target));const length=receiver.distanceTo(target),width=.35+.025*length;
     const count=Math.min(100,Math.max(22,Math.ceil(length*13)));
     for(let i=0;i<count;i++){
       const seed=i*199+(lane===1?311:711),t=frac(clock*(1.5+rnd(seed+3)*.7)*6/Math.max(2,length)+i/count),bulge=Math.sin(Math.PI*t),
         azimuth=TAU*rnd(seed+5)+t*(lane===1?-5.4:4.8),r=(.05+width*rnd(seed+7))*(1-t)*bulge,offset=width*.40*lane*bulge;
       p.copy(target).lerp(receiver,t).addScaledVector(u,offset+r*Math.cos(azimuth)).addScaledVector(w,r*Math.sin(azimuth));
       d.copy(receiver).sub(p).normalize();
       const brightness=.22+.38*ease(t);
       append(p,d,.19+.26*rnd(seed+11),.12+.20*rnd(seed+13)*(1-t),brightness,i%4?colors.emerald:colors.lime,i%12);
       if(i%4===0)append(p,d,.18+.14*rnd(seed+17),.035+.055*rnd(seed+19),.91,colors.lime,14);
     }
     append(receiver,axis,.48,.36,.76,colors.lime,13);append(receiver,axis,.66,.60,.6,colors.emerald,12);
   }
   pulseIntoArmor(h,f,full*65);siphonParticles=sprite.count()-before;
 }
 function orientPressure(at:V,incoming:V,r:number,alpha:number,color:number){
   normal.copy(at.y<.62?up:incoming).normalize();
   if(at.y>=.62)normal.negate();
   if(normal.lengthSq()<.01)normal.copy(up);
   q.setFromUnitVectors(zAxis,normal);ring.position.copy(at).addScaledVector(normal,.075);ring.quaternion.copy(q);
   ring.scale.set(r,r,r);ringmat.opacity=alpha;ringmat.color.setHex(color);ring.visible=alpha>.01&&r>.02;
 }
 function anticipate(state:Action,h:Hands,f:Frame){
   const before=sprite.count(),progress=clamp(state.progress),boost=clamp((state.storedEnergy??0)/26);
   mid.copy(h.left).lerp(h.right,.5).addScaledVector(f.forward,.17);basis(f.forward);
   if(state.target&&state.targetHit){
     origin.fromArray(state.target);d.copy(origin).sub(mid).normalize();
     const radius=.72+progress*(3.4+.6*boost);
     orientPressure(origin,d,radius,.09+.17*progress,0x91bf80);
     // Only a verified target gets the footprint. No fake world hit sparks.
     for(let j=0;j<48;j++){
       const s=TAU*j/48,rr=radius*(.73+.18*rnd(j+53)),height=.06+.08*rnd(j+71);
       basis(normal);p.copy(origin).addScaledVector(normal,height).addScaledVector(u,rr*Math.cos(s)).addScaledVector(w,rr*Math.sin(s));
       d.copy(origin).sub(p).normalize();append(p,d,.16+.13*rnd(j+19),.07+.055*progress,.23*progress,colors.emerald,j%12);
     }
   }
   chargeParticles=sprite.count()-before;phase='charging';
 }
 function remoteBlast(e:Cue,camera:T.Camera){
   const before=sprite.count(),t=clamp(e.age/1.25),front=1-Math.pow(1-clamp(e.age/.52),2.65),
     radius=Math.max(.1,e.radius),strength=clamp(e.strength/150,.35,1),rr=Math.max(.16,radius*front);
   // The spell's actual pressure radius remains authoritative, but its emerald
   // flash is a short disclosure of the strike, not a luminous opaque cloud.
   // Real structural contact/release dust is rendered by impact-fx, separately.
   orientPressure(e.point,e.direction,rr,.22*(1-ease(clamp(e.age/.30))),0x86b58c);
   remoteRadius=radius;phase='remote-impact';basis(normal);
   if(e.age<.16){const f=1-ease(e.age/.16);append(e.point,normal,.66+radius*.075,.38+radius*.05,.75*f,colors.white,13);}
   // Thin, sparse arcs and hot sparks only, rapidly extinguishing before the
   // collision/collapse becomes dominant. Never render metre-sized green puffs.
   if(e.age<.39)for(let i=0;i<84;i++){
     const seed=e.serial*971+i*157,a=TAU*rnd(seed+5),r=rr*(.56+.44*rnd(seed+7)),
       height=(.10+1.1*rnd(seed+17))*Math.sin(Math.PI*clamp(e.age/.42))*strength+.10;
     p.copy(e.point).addScaledVector(u,r*Math.cos(a)).addScaledVector(w,r*Math.sin(a)).addScaledVector(normal,height);
     d.copy(p).sub(e.point).normalize();const fade=(1-ease(e.age/.39))*(.36+.34*rnd(seed+23));
     append(p,d,.14+.35*rnd(seed+31),.048+.085*rnd(seed+51),fade,i%5?colors.emerald:colors.white,14);
   }
   if(e.age<.68)for(let i=0;i<32;i++){
     const seed=e.serial*647+i*263,a=TAU*rnd(seed+5),r=rr*(.38+.62*rnd(seed+7));
     p.copy(e.point).addScaledVector(u,r*Math.cos(a)).addScaledVector(w,r*Math.sin(a))
       .addScaledVector(normal,Math.max(.06,(.26+3.6*rnd(seed+83))*e.age-2.6*e.age*e.age));
     d.copy(p).sub(e.point).normalize();append(p,d,.12+.30*rnd(seed+89),.028+.040*rnd(seed+91),.65*(1-ease(e.age/.68)),colors.gold,14);
   }
   // Terrain soil dust is justified ONLY by an actual same-point deformation.
   // A wall hit with no confirmed shape change must not invent material grit.
   // Released structures already emit real material-specific contact effects.
   if(e.groundChanged){
     dustmat.color.setHex(0x938578);dustmat.opacity=.34*(1-ease((t-.50)/.50));
     for(let i=0;i<32;i++){
       const seed=e.serial*173+i*419,a=TAU*rnd(seed+3),r=rr*(.30+.67*rnd(seed+7));
       p.copy(e.point).addScaledVector(u,r*Math.cos(a)).addScaledVector(w,r*Math.sin(a))
         .addScaledVector(normal,.09+(0.32+.82*rnd(seed+11))*Math.sin(Math.PI*clamp(t*.90)));
       smoke(p,camera,.50+1.35*t+.40*rnd(seed+19),.32+.86*t+.38*rnd(seed+31));
     }
   }
   blastParticles+=sprite.count()-before;
 }
 function update(dt:number,camera:T.Camera,state:Action|null,h:Hands|null,f:Frame|undefined){
   clock+=clamp(dt,0,.12);sprite.clear();ring.visible=false;dustCount=0;redirectHeads=absorbParticles=siphonParticles=chargeParticles=blastParticles=0;activeChannel=false;remoteRadius=0;phase='idle';lastSource=lastReceiver=null;
   if(f&&h){
     for(const shot of f.shots)if(shot.owner==='player'&&shot.redirect&&!shot.stasisHeld)redirectShot(shot);
     if(state?.active&&state.selected===4){
       phase='catch-ready';basis(f.forward);const full=clamp(state.storedEnergy??0,0,65)/65;
       append(h.left,axis,.22+.16*full,.20+.18*full,.29+.42*full,colors.teal,15);pulseIntoArmor(h,f,full*65);
     }
     if(state?.active&&state.selected===9&&f.channel)siphon(f.channel,h,f,state,camera);
     if(state?.active&&state.selected===8)anticipate(state,h,f);
   }
   for(let i=events.length-1;i>=0;i--){
     const e=events[i];e.age+=clamp(dt,0,.12);
     const life=e.kind==='amplify'?1.25:e.kind==='capture'?.56:.44;
     if(e.age>=life){events.splice(i,1);continue;}
     if(e.kind==='capture'&&h&&f){catchEnergy(e,h,f);phase='converting'}
     else if(e.kind==='amplify')remoteBlast(e,camera);
     else if(e.kind==='redirect'||e.kind==='redirect-impact'){
       const t=e.age/life;basis(e.direction);const at=e.kind==='redirect'&&h?h.left:e.point;
       append(at,axis,.62*(1-t),.60*(1-t),.88*(1-t),colors.teal,13);
       for(let i=0;i<37;i++){
         const a=TAU*rnd(i*137+e.serial*77),r=(.15+1.7*rnd(i+31))*t;p.copy(at).addScaledVector(u,r*Math.cos(a)).addScaledVector(w,r*Math.sin(a)).addScaledVector(axis,-r*.23);
         d.copy(p).sub(at).normalize();append(p,d,.16+.19*rnd(i+301),.028+.038*rnd(i+2),.92*(1-t),colors.ice,14);
       }
     }
   }
   dust.count=dustCount;dust.visible=dustCount>0;if(dustCount)dust.instanceMatrix.needsUpdate=true;
   sprite.flush(camera);
 }
 function clear(){pendingDeform=null;events.length=0;sprite.clear();ring.visible=false;dust.visible=false;dust.count=0;clock=serial=absorbContacts=redirects=redirectHits=amplifiedHits=redirectHeads=absorbParticles=siphonParticles=chargeParticles=blastParticles=remoteRadius=dustCount=0;activeChannel=false;phase='idle';lastSource=lastReceiver=null}
 return {cue,update,clear,stats:()=>({energyChain:{phase,absorbContacts,absorbParticles,redirects,redirectHits,redirectHeads,siphonActive:activeChannel,siphonParticles,inboundSource:lastSource,inboundReceiver:lastReceiver,chargeParticles,amplifiedHits,amplifiedRadius:remoteRadius,blastParticles,dustCount,activeSprites:sprite.count(),pressureVisible:ring.visible}}),dispose(){clear();sprite.dispose();texture.dispose();ringmap.dispose();plane.dispose();ringmat.dispose();ring.removeFromParent();dustgeo.dispose();dustmat.dispose();dust.removeFromParent()}};
}
