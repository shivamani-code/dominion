import * as T from 'three';
import type {PatrolAir} from './patrol-interceptors.ts';
import type {PatrolCare} from './patrol-care.ts';
type Flash='contact'|'fall'|'crash'|'shot'|'restore';
const tau=2*Math.PI;
const clamp=T.MathUtils.clamp;
const norm=(x:number)=>clamp(x,0,1);
const seed=(i:number)=>{const x=Math.sin(i*23.742+11.41)*11222.5;return x-Math.floor(x)};
const v=()=>new T.Vector3();
const dark=new T.Color(.006,.094,.047),aqua=new T.Color(.17,1,.63),hot=new T.Color(.85,1,.9);
const alarm=new T.Color(1,.091,.015),amber=new T.Color(1,.605,.14),ice=new T.Color(.63,.88,1);

/** A single bounded transparent batch. Aid threads grow from a real palm.
 * Warnings trace the current muzzle and are clipped before walls. */
export function createPatrolSignals(root:T.Scene,clip:(o:T.Vector3,d:T.Vector3,n:number)=>number|undefined){
 const geometry=new T.BufferGeometry(),capacity=1560;
 const positions=new T.BufferAttribute(new Float32Array(capacity*12),3).setUsage(T.DynamicDrawUsage);
 const colors=new T.BufferAttribute(new Float32Array(capacity*16),4).setUsage(T.DynamicDrawUsage);
 const indices=new Uint16Array(capacity*6);
 for(let i=0;i<capacity;i++){
   const j=i*4;indices.set([j,j+1,j+2,j+1,j+2,j+3],i*6);
 }
 geometry.setIndex(new T.BufferAttribute(indices,1));geometry.setAttribute('position',positions);geometry.setAttribute('color',colors);
 const material=new T.MeshBasicMaterial({vertexColors:true,transparent:true,side:T.DoubleSide,depthTest:true,depthWrite:false,toneMapped:false,fog:false});
 material.forceSinglePass=true;
 const mesh=new T.Mesh(geometry,material);mesh.name='City • energy threads';mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=18;root.add(mesh);
 const light=new T.PointLight(0x58ffb1,0,3.4,1.55);root.add(light);
 const emitters=Array.from({length:192},()=>({pos:v(),velocity:v(),age:Infinity,life:0,tint:hot,width:0,drag:0}));
 let cursor=0,count=0,clock=0,eye=v();
 const edge=v(),ab=v(),view=v(),a=v(),b=v(),d=v(),cross=v(),u=v(),w=v(),tip=v(),trail=v(),up=new T.Vector3(0,1,0);
 function strip(from:T.Vector3,to:T.Vector3,wa:number,wb:number,tint:T.Color,oa:number,ob=oa){
   if(count>=capacity||wa<=0||oa<=0&&ob<=0)return;
   ab.subVectors(to,from);view.subVectors(eye,from);edge.crossVectors(ab,view);
   if(edge.lengthSq()<1e-10)edge.set(1,0,0);else edge.normalize();
   const j=count++*4;
   positions.setXYZ(j,from.x+wa*edge.x,from.y+wa*edge.y,from.z+wa*edge.z);
   positions.setXYZ(j+1,from.x-wa*edge.x,from.y-wa*edge.y,from.z-wa*edge.z);
   positions.setXYZ(j+2,to.x+wb*edge.x,to.y+wb*edge.y,to.z+wb*edge.z);
   positions.setXYZ(j+3,to.x-wb*edge.x,to.y-wb*edge.y,to.z-wb*edge.z);
   for(let k=0;k<4;k++)colors.setXYZW(j+k,tint.r,tint.g,tint.b,k<2?oa:ob);
 }
 function flash(kind:Flash,p:T.Vector3,dir:T.Vector3){
   const aid=kind==='restore',muzzle=kind==='shot',small=kind==='contact';
   const total=aid?38:muzzle?18:small?13:47;
   for(let n=0;n<total;n++){
     const i=cursor++,f=emitters[i%emitters.length],angle=seed(i)*tau;
     const radius=aid?.45+.18*seed(i+1):muzzle?.062:.17;
     f.age=0;f.life=(aid?.58:muzzle?.085:small?.18:.27)*(1+seed(i+22));f.drag=aid?-.95:8.8;
     f.pos.copy(p).addScaledVector(cross.set(Math.cos(angle),0,Math.sin(angle)),radius*seed(i*2));
     f.velocity.copy(cross).multiplyScalar(aid?.19:(muzzle?.95:3.2)*seed(i+7));
     f.velocity.y=(aid?.6:muzzle?.28:1.8)*(1+seed(i*6+3));
     if(!aid)f.velocity.addScaledVector(dir,muzzle?4:small?-1.3:.35);
     f.tint=aid?(n%3?aqua:hot):muzzle?ice:n%4?amber:alarm;
     f.width=(.5+seed(i*7+1))*(aid?.015:.021);
   }
 }
 function update(dt:number,camera:T.Camera,air:PatrolAir,care:PatrolCare,hand:T.Vector3){
   clock+=dt;count=0;eye.copy(camera.position);light.intensity=0;
   const active=care.active();
   for(const unit of air.units()){
     if(!unit.art.root.visible||unit.hp<=0)continue;
     if(unit.bound||unit.frozen||unit.stun>.08){
       const locked=unit.frozen;
       for(let k=0;k<4;k++){
         const phase=k*1.57+(locked?0:clock*2.5);
         for(let j=0;j<=17;j++){
           const t=j/17;
           a.copy(unit.p);a.x+=Math.cos(phase+2.4*t)*(unit.half.x+.20);a.z+=Math.sin(phase+2.4*t)*(unit.half.z+.18);
           a.y+=(t-.5)*(unit.half.y*2+.28);
           if(j)strip(b,a,.021,.021,locked?ice:aqua,.7*Math.sin(Math.PI*t));
           b.copy(a);
         }
       }
     }
     if(unit.charge<.01||!unit.subject||unit.frozen)continue;
     const start=unit.muzzle,focus=unit.charge;
     d.subVectors(unit.aim,start);const n=d.length();if(n<.05)continue;d.divideScalar(n);
     const span=Math.min(n,clip(start,d,n)??n),opacity=norm(focus*3.8)*(.48+.28*focus);
     tip.copy(start).addScaledVector(d,span);
     const bright=focus>.79?amber:alarm;
     const pressure=unit.kind==='gunship'||unit.kind==='tank';
     if(unit.zone&&span>n-.36||unit.stomp){
       // A shrinking set of four inward chevrons leaves most of the
       // pavement visible. Ground effects never ignore the depth buffer.
       const at=unit.stomp?unit.p:unit.aim,extent=unit.stomp?5.8:unit.zone;
       const y=unit.stomp?unit.groundY+.065:unit.aim.y+.04;
       for(let j=0;j<4;j++){
         const angle=j*1.5708+.17,len=extent*(1-.82*focus);
         const x=Math.cos(angle),z=Math.sin(angle);
         a.set(at.x+x*len,y,at.z+z*len);
         for(const s of [-1,1]){
           b.set(at.x+x*(len+.52)+z*s*.42,y,at.z+z*(len+.52)-x*s*.42);
           strip(a,b,.092,.018,amber,opacity,.20);
         }
         for(let k=0;k<11;k++){
           const q=angle+(k-5)*.117,c=q+.116;
           a.set(at.x+extent*Math.cos(q),y,at.z+extent*Math.sin(q));
           b.set(at.x+extent*Math.cos(c),y,at.z+extent*Math.sin(c));
           strip(a,b,.075,.066,bright,opacity*.92);
         }
       }
     }
     if(unit.pattern==='crossfire'||unit.pattern==='scour'){
       cross.crossVectors(d,up).normalize();
       const limit=unit.pattern==='scour'?.084:unit.phaseIndex===3?.19:.156;
       for(const side of [-1,1]){
         a.copy(d).addScaledVector(cross,side*limit).normalize();
         b.copy(start).addScaledVector(a,Math.min(n,clip(start,a,n)??n));
         strip(start,b,.014,.012,alarm,opacity*.76,opacity*.3);
       }
     }
     strip(start,tip,pressure?.077:.04,.022,alarm,opacity*.32,opacity*.08);
     strip(start,tip,pressure?.028:.012,.009,bright,opacity*.82,opacity*.56);
     for(let i=0;i<6;i++){
       const t=(i/6+focus*1.9)%1;
       a.copy(start).lerp(tip,t);b.copy(start).lerp(tip,Math.min(1,t+.052));
       strip(a,b,.008,.018,amber,.05,.83);
     }
     a.copy(start);a.x-=.13+.26*focus;b.copy(start);b.x+=.13+.26*focus;
     strip(a,b,.025+.01*focus,.018,ice,.42*opacity);
     for(let j=0;j<4;j++){
       const angle=1.57*j+.78;
       cross.set(Math.cos(angle),0,Math.sin(angle));a.copy(tip).addScaledVector(cross,.06);
       b.copy(tip).addScaledVector(cross,.18+.35*(1-focus));strip(a,b,.024,.009,bright,opacity,.16);
     }
   }
   if(active){
     const progress=care.state().progress,goal=active.point;
     d.subVectors(goal,hand).normalize();u.crossVectors(d,up);
     if(u.lengthSq()<.01)u.set(0,0,1);else u.normalize();
     w.crossVectors(d,u).normalize();
     const grow=norm(progress*5.5);
     for(let k=0;k<5;k++){
       for(let i=0;i<=26;i++){
         const t=i*grow/26,angle=k*1.257+clock*5.2+t*5.6+.36*Math.sin(t*9-clock*3+k);
         const radius=Math.sin(t*Math.PI)*(.082+.027*k+Math.sin(t*6+clock*7)*.023);
         a.copy(hand).lerp(goal,t).addScaledVector(u,radius*Math.sin(angle)).addScaledVector(w,radius*Math.cos(angle));
         a.y+=Math.sin(t*Math.PI)*(.18+.038*k);
         if(i){
           const energy=.44+.55*Math.pow(norm(Math.cos(t*12-clock*12+k)),4);
           strip(b,a,.018,.016,dark,.73);
           strip(b,a,.009,.007,k===0?hot:aqua,energy);
         }
         b.copy(a);
       }
     }
     light.position.copy(goal);light.position.y+=.42;light.intensity=3.6*grow*(1+.13*Math.sin(13*clock));
   }
   for(const f of emitters){
     if(f.age>=f.life)continue;
     f.age+=dt;f.velocity.y-=dt*f.drag;f.pos.addScaledVector(f.velocity,dt);
     const fade=norm(1-f.age/f.life);trail.copy(f.pos).addScaledVector(f.velocity,-.061*fade);
     strip(f.pos,trail,f.width*fade,0,f.tint,fade,.03);
   }
   mesh.visible=count>0;
   if(count){
     geometry.setDrawRange(0,count*6);
     positions.clearUpdateRanges();positions.addUpdateRange(0,count*12);positions.needsUpdate=true;
     colors.clearUpdateRanges();colors.addUpdateRange(0,count*16);colors.needsUpdate=true;
   }
 }
 function reset(){for(const f of emitters)f.age=Infinity;mesh.visible=false;light.intensity=clock=cursor=count=0}
 return {flash,update,reset,dispose(){mesh.removeFromParent();light.removeFromParent();geometry.dispose();material.dispose();light.dispose()}};
}
