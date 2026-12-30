import * as T from 'three';
import {createPlasmaAtlas,createPlasmaParticleBatch} from './arcane-beam.ts';
import type {WorldCue} from './world-presentation';
type V=T.Vector3;
type Shot={start?:V;pos:V;vel:V;owner:string;redirect?:number;stasisHeld?:boolean};
type Mote={p:V;v:V;d:V;age:number;life:number;size:number;length:number;tint:T.Color;alpha:number;tile:number;kind:'wake'|'spark'|'flash'};
const TAU=Math.PI*2,clamp=(x:number,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix=T.MathUtils.lerp;
const smooth=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
function rnd(i:number){let h=Math.imul(i|0,0x45d9f3b);h=Math.imul(h^(h>>>16),0x45d9f3b);return ((h^(h>>>16))>>>0)/4294967296}
const hot=new T.Color(0xf2ffda),light=new T.Color(0xb7ff87),green=new T.Color(0x28ff45),cyan=new T.Color(0x0beb57),deep=new T.Color(0x06b83a);
const UP=new T.Vector3(0,1,0);
const isBolt=(s:Shot)=>s.owner==='player'&&!s.redirect;
export function createMysticBoltVisual(parent:T.Group){
 const tex=createPlasmaAtlas(),sprites=createPlasmaParticleBatch(parent,tex,'Mystic tap bolts — hot head, independent wake and sparks',1050,9);
 const tracks=new Map<Shot,{last:V;remaining:number;id:number}>(),particles:Mote[]=[];
 const axis=new T.Vector3(),u=new T.Vector3(),w=new T.Vector3(),p=new T.Vector3(),direction=new T.Vector3(),velocity=new T.Vector3();
 let serial=1,clock=0,heads:number[][]=[],origin:number[][]=[],emissions=0,contacts=0,muzzles=0,wake=0,sparks=0;
 const basis=(d:V)=>{axis.copy(d).normalize();if(axis.lengthSq()<.01)axis.set(0,0,-1);u.crossVectors(axis,UP);if(u.lengthSq()<.001)u.set(1,0,0).cross(axis);u.normalize();w.crossVectors(axis,u).normalize()};
 function spawn(p:V,v:V,d:V,life:number,size:number,length:number,alpha:number,tint:T.Color,tile:number,kind:Mote['kind']){
   if(particles.length>=950)particles.shift();
   particles.push({p:p.clone(),v:v.clone(),d:d.clone().normalize(),age:0,life,size,length,tint,alpha,tile,kind});
 }
 function emit(center:V,seed:number){
   // Original trajectory samples remain where the shot actually passed.
   // Every lobe gets its own age and cross-stream drift; a wake is not a
   // stretched ribbon attached between the muzzle and the moving head.
   const a=TAU*rnd(seed+2),x=Math.cos(a),y=Math.sin(a),r=.028+.075*rnd(seed+5);
   p.copy(center).addScaledVector(u,r*x).addScaledVector(w,r*y);
   velocity.copy(axis).multiplyScalar(2.5+2*rnd(seed+7)).addScaledVector(u,x*(.64+.99*rnd(seed+11))).addScaledVector(w,y*(.64+.99*rnd(seed+13)));
   direction.copy(axis).addScaledVector(u,.35*x).addScaledVector(w,.35*y);
   spawn(p,velocity,direction,.16+.14*rnd(seed+17),.17+.14*rnd(seed+19),.25+.2*rnd(seed+23),.77,seed%3?green:light,seed%12,'wake');
   p.copy(center).addScaledVector(u,-.05*x).addScaledVector(w,-.05*y);
   spawn(p,velocity,axis,.10+.055*rnd(seed+41),.12+.07*rnd(seed+29),.2+.17*rnd(seed+31),.77,light,15,'wake');
   p.copy(center).addScaledVector(u,.09*x).addScaledVector(w,.09*y);
   spawn(p,velocity,direction,.22+.09*rnd(seed+37),.31+.22*rnd(seed+43),.35+.22*rnd(seed+47),.43,deep,seed%12,'wake');
   if(seed%2){
     velocity.copy(axis).multiplyScalar(5.1+4*rnd(seed+51)).addScaledVector(u,x*(1.9+2*rnd(seed+61))).addScaledVector(w,y*(1.9+2*rnd(seed+73)));
     spawn(center,velocity,velocity,.12+.17*rnd(seed+77),.024+.020*rnd(seed+83),.10+.17*rnd(seed+89),.96,seed%3?hot:green,14,'spark');
   }
   emissions++;
 }
 function cue(e:WorldCue){
   if(e.slot!==1||(e.kind!=='impact'&&e.kind!=='release')||!Number.isFinite(e.radius)||e.radius===1.65)return false;
   const impact=e.kind==='impact';if(impact)contacts++;else muzzles++;
   basis(e.direction??new T.Vector3(0,0,-1));const base=e.point.clone().addScaledVector(axis,impact?-.075:.035);
   const zero=new T.Vector3();
   spawn(base,zero,axis,impact?.22:.12,impact?1.05:.48,impact?1.05:.49,.77,green,12,'flash');
   spawn(base,zero,axis,impact?.10:.07,impact?.32:.22,impact?.42:.28,1,hot,13,'flash');
   // Short radial burst only at a confirmed collision, or a small muzzle
   // fan on release; no fake ring in empty space.
   for(let i=0;i<(impact?52:19);i++){
     const seed=(serial++)*317,a=TAU*rnd(seed+2),x=Math.cos(a),y=Math.sin(a);
     const r=(impact?2.0:1.3)+(impact?6.4:2.6)*rnd(seed+13);
     velocity.copy(axis).multiplyScalar(impact?-(.8+4.8*rnd(seed+5)):4+7*rnd(seed+5)).addScaledVector(u,x*r).addScaledVector(w,y*r);
     spawn(base,velocity,velocity,.18+.29*rnd(seed+7),.018+.035*rnd(seed+31),.12+.26*rnd(seed+11),.97,i%5?hot:green,14,'spark');
   }
   if(impact)for(let i=0;i<13;i++){
     const seed=serial++*733,angle=TAU*rnd(seed),r=1.2*rnd(seed+1);
     velocity.copy(axis).multiplyScalar(-.6-rnd(seed+3)).addScaledVector(u,Math.cos(angle)*r).addScaledVector(w,Math.sin(angle)*r);
     spawn(base,velocity,velocity,.20+.16*rnd(seed+11),.32+.24*rnd(seed+3),.39+.25*rnd(seed+13),.47,green,seed%12,'wake');
   }
   return true;
 }
 function update(dt:number,camera:T.Camera,shots:readonly Shot[],charge?:{hand:V;forward:V;progress:number}){
   dt=clamp(dt,0,.10);clock+=dt;sprites.clear();heads=[];origin=[];wake=0;sparks=0;
   for(let i=particles.length-1;i>=0;i--){
     const q=particles[i];q.age+=dt;
     if(q.age>=q.life){particles.splice(i,1);continue}
     q.p.addScaledVector(q.v,dt);
     if(q.kind==='spark'){q.v.y-=5*dt;q.d.copy(q.v).normalize();}
     const t=q.age/q.life,alpha=(1-smooth(q.kind==='flash'?0:.09,1,t))*q.alpha,w=q.size*(q.kind==='wake'?mix(1,1.9,t):1);
     sprites.append(q.p,q.d,q.length*(q.kind==='spark'?mix(1,.40,t):mix(1,1.18,t)),w,alpha,q.tint,q.tile);
     if(q.kind==='spark')sparks++;else if(q.kind==='wake')wake++;
   }
   const active=new Set<Shot>();
   for(const q of shots){
     if(!isBolt(q))continue;active.add(q);if(q.stasisHeld){const heldTrack=tracks.get(q);if(heldTrack)heldTrack.last.copy(q.pos);else tracks.set(q,{last:q.pos.clone(),remaining:0,id:serial++});continue;}heads.push(q.pos.toArray());origin.push((q.start??q.pos).toArray());basis(q.vel);
     let track=tracks.get(q);
     if(!track){track={last:(q.start??q.pos).clone(),remaining:0,id:serial++};tracks.set(q,track);}
     const len=track.last.distanceTo(q.pos),step=.14;
     if(len>.0001){
       const distance=Math.min(len,4.0);
       for(let s=track.remaining;s<=distance;s+=step){
         const from=track.last.clone().lerp(q.pos,s/len);emit(from,serial++*197+track.id*17);
       }
       track.remaining=(track.remaining-distance)%step;if(track.remaining<0)track.remaining+=step;
       track.last.copy(q.pos);
     }
     // Solid-looking condensed, non-spherical comet head: tightly packed
     // soft hot fragments, with a teardrop head and a near-white axial core.
     const power=clamp((q.vel.length()-30)/8),scale=1+.18*power;
     p.copy(q.pos).addScaledVector(axis,-.09*scale);
     sprites.append(p,axis,.44*scale,.23*scale,.96,hot,15);
     sprites.append(p,axis,.52*scale,.30*scale,.83,light,12);
     sprites.append(p,axis,.62*scale,.37*scale,.55,green,15);
     for(let j=0;j<9;j++){
       const seed=j*97+track.id*117+Math.floor(clock*24)*331,angle=TAU*rnd(seed+1),r=(.035+.06*rnd(seed+3))*scale;
       p.copy(q.pos).addScaledVector(axis,-(.05+.25*rnd(seed+7))*scale).addScaledVector(u,r*Math.cos(angle)).addScaledVector(w,r*Math.sin(angle));
       sprites.append(p,axis,(.16+.24*rnd(seed+11))*scale,(.10+.10*rnd(seed+19))*scale,.66,j%2?green:hot,seed%12);
     }
   }
   for(const key of tracks.keys())if(!active.has(key))tracks.delete(key);
   if(charge){
     basis(charge.forward);const s=.15+clamp(charge.progress)*.10;
     sprites.append(charge.hand,axis,s*1.4,s*.77,.72,green,15);sprites.append(charge.hand,axis,s*.82,s*.60,.73,hot,12);
      // A handful of compact motes converge into the real wrist as the
      // held charge grows. No large hand sprite, sphere, halo or orbit.
      for(let i=0;i<7;i++){
        const pulse=(clock*(1.55+.13*i)+rnd(i*91+42))%1,t=1-pulse;
        const a=i*2.399963+.72*rnd(i*101+23),r=(.11+.22*t)*(1-.25*clamp(charge.progress));
        p.copy(charge.hand).addScaledVector(axis,-.22*t+.06).addScaledVector(u,r*Math.cos(a)).addScaledVector(w,r*Math.sin(a));
        direction.copy(charge.hand).sub(p).normalize();const alpha=Math.sin(pulse*Math.PI)*(.24+.37*clamp(charge.progress));
        sprites.append(p,direction,.08+.10*t,.029+.029*t,alpha,i%2?green:light,14);
      }
   }
   sprites.flush(camera);
 }
 function reset(){tracks.clear();particles.length=0;heads=[];origin=[];serial=1;clock=emissions=contacts=muzzles=wake=sparks=0;sprites.clear()}
 return {cue,update,reset,stats:()=>({heads:heads.length,headPositions:heads,origins:origin,emissions,muzzles,contacts,wake,sparks,sprites:sprites.count()}),dispose(){reset();sprites.dispose();tex.dispose()}};
}
