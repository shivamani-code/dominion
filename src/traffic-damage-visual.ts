import * as T from 'three';
import type {Quality} from './lighting';
import type {TrafficState} from './traffic-sim.ts';
import type {CityDamageTransition} from './city-damage.ts';
type Puff={p:T.Vector3;velocity:T.Vector3;age:number;life:number;size:number;spin:number;seed:number;color:T.Color};
const clamp=T.MathUtils.clamp;
function smokeTexture(){
 const n=48,data=new Uint8Array(n*n*4),hash=(x:number,y:number)=>{const z=Math.sin(x*117.1+y*311.7+.73)*43758.5453;return z-Math.floor(z)};
 function noise(x:number,y:number){const i=Math.floor(x),j=Math.floor(y),p=x-i,q=y-j,a=p*p*(3-2*p),b=q*q*(3-2*q);return T.MathUtils.lerp(T.MathUtils.lerp(hash(i,j),hash(i+1,j),a),T.MathUtils.lerp(hash(i,j+1),hash(i+1,j+1),a),b)}
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const u=(x+.5)/n*2-1,w=(y+.5)/n*2-1,r=Math.hypot(u,w),coarse=noise(u*3.1+8,w*3.1+8),fine=noise(u*8.5+15,w*8.5+15);
  const alpha=clamp(Math.pow(Math.max(0,1-r),1.75)*(.28+.85*coarse+.34*fine),0,1);
  const i=(y*n+x)*4;data[i]=data[i+1]=data[i+2]=255;data[i+3]=Math.round(alpha*255);
 }
 const texture=new T.DataTexture(data,n,n,T.RGBAFormat);texture.magFilter=texture.minFilter=T.LinearFilter;texture.colorSpace=T.SRGBColorSpace;texture.needsUpdate=true;texture.name='Original fictional vehicle damage haze';return texture;
}
function flameTexture(){
 const n=64,h=96,p=new Uint8Array(n*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<n;x++){
   const t=y/(h-1),xx=x/(n-1)*2-1;
   // Hot tapered, uneven tongue at the source. No generic spherical glow.
   const bend=.16*Math.sin(t*12)+.055*Math.sin(t*31),width=.71*(1-t)**.67+.05;
   const plume=Math.max(0,1-Math.abs(xx-bend)/width),fade=Math.min(1,t*8)*Math.min(1,(1-t)*10);
   const grain=.77+.23*Math.sin(x*1.71+y*.79)*Math.sin(y*1.11);
   const k=(y*n+x)*4;p[k]=255;p[k+1]=Math.round(74+170*plume*(1-t));p[k+2]=Math.round(12+88*plume*(1-t)**2);p[k+3]=Math.round(Math.max(0,plume**1.22*fade*grain)*255);
 }
 const tex=new T.DataTexture(p,n,h,T.RGBAFormat);tex.colorSpace=T.SRGBColorSpace;tex.needsUpdate=true;tex.minFilter=tex.magFilter=T.LinearFilter;return tex;
}
/** Source-owned persistent smoky visual state only. Shared impact FX/foley
 * exclusively own the transient confirmed hit/disable pulse. No duplicate
 * flash, spark, simulated explosion or fake solver event here. */
export function createTrafficDamageVisual(parent:T.Group,initial:Quality,cars:()=>readonly TrafficState[],matrices:()=>readonly T.Matrix4[]){
 const group=new T.Group();group.name='Actual vehicle damage state haze';group.visible=false;parent.add(group);
 const plane=new T.PlaneGeometry(1,1),map=smokeTexture();
 const make=(name:string,opacity:number)=>{const mat=new T.MeshBasicMaterial({color:0xffffff,map,transparent:true,depthWrite:false,depthTest:true,opacity,side:T.DoubleSide});const m=new T.InstancedMesh(plane,mat,66);m.name=name;m.frustumCulled=false;m.count=0;m.visible=false;m.renderOrder=20;group.add(m);return m};
 const buckets=[make('Soft source-car haze / fading',.22),make('Vehicle haze / body',.42),make('Vehicle haze / fresh',.58)];
 const flame=new T.InstancedMesh(plane,new T.MeshBasicMaterial({color:0xffffff,map:flameTexture(),transparent:true,depthWrite:false,depthTest:true,opacity:.89,side:T.DoubleSide,blending:T.AdditiveBlending}),6);
 flame.name='Source-anchored disabled wreck fire';flame.count=0;flame.visible=false;flame.frustumCulled=false;flame.renderOrder=21;group.add(flame);
 const fires:{p:T.Vector3;heat:number;seed:number}[]=[];const flameBorn=new Map<string,number>(),up=new T.Vector3(0,1,0);
 const particles:Puff[]=[];let preset=initial,clock=0,serial=1,hitCount=0,disableCount=0,skipped=0,activeEmitters=0,rendered=0;
 const emissionNext=new Map<string,number>(),matrix=new T.Matrix4(),orientation=new T.Quaternion(),twist=new T.Quaternion(),q=new T.Quaternion(),scale=new T.Vector3(),z=new T.Vector3(0,0,1),local=new T.Vector3(),origin=new T.Vector3();
 const rand=()=>{const x=Math.sin(serial++*12.9898+.42)*43758.5453;return x-Math.floor(x)};
 const limit=()=>preset==='low'?24:preset==='medium'?45:66;
 function add(position:T.Vector3,velocity:T.Vector3,life:number,size:number,color:number){
   if(particles.length>=limit()){skipped++;return}
   particles.push({p:position.clone(),velocity,life,age:0,size,spin:(rand()-.5)*1.8,seed:rand()*Math.PI*2,color:new T.Color(color)});
 }
 function hit(e:CityDamageTransition){
   hitCount++;if(e.state==='disabled'&&e.previousState!=='disabled'){disableCount++;flameBorn.set(e.id,clock);}
   // Start the source-attached persistent state promptly; do not spawn a
   // second impact burst. Actual state and distance are checked in step.
   emissionNext.delete(e.id);
 }
 function step(dt:number,player:T.Vector3){
  dt=clamp(dt,0,.05);if(dt<=0)return;clock+=dt;
  for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.age+=dt;if(p.age>=p.life){particles.splice(i,1);continue}
   p.velocity.x+=Math.sin(p.seed+clock*1.1)*dt*.12;p.velocity.z+=Math.cos(p.seed+clock*.92)*dt*.10;p.velocity.multiplyScalar(Math.exp(-dt*.34));p.p.addScaledVector(p.velocity,dt);
  }
  const list=cars(),world=matrices();
  const sorted=list.map((c,i)=>({c,i,d:(c.x-player.x)**2+(c.z-player.z)**2})).filter(o=>o.c.damageState!=='intact'&&o.d<55*55&&Math.abs(player.y-world[o.i].elements[13])<36).sort((a,b)=>a.d-b.d);
  const active=sorted.slice(0,preset==='low'?3:preset==='medium'?5:7);activeEmitters=active.length;
  fires.length=0;for(const {c,i} of active.filter(({c})=>c.damageState==='disabled').slice(0,preset==='low'?1:3)){
    const age=Math.max(0,clock-(flameBorn.get(c.id)??c.disabledAt));if(age>=18)continue;
    origin.set(c.halfLength*.53,0,.94).applyMatrix4(world[i]);fires.push({p:origin.clone(),heat:clamp((18-age)/7,.14,1),seed:i*.78});
  }
  for(const {c,i}of active){if(clock<(emissionNext.get(c.id)??0))continue;
   const disabled=c.damageState==='disabled';emissionNext.set(c.id,clock+(disabled?.25:.48)*(preset==='low'?1.6:1));
   // Original car meshes are local X-front, Z-up. This source-local visible
   // edge stays attached to the rendered body, not a world-fixed plume.
   local.set(c.halfLength*.58,(rand()-.5)*.25,1.02+rand()*.10);origin.copy(local).applyMatrix4(world[i]);
   add(origin,new T.Vector3((rand()-.5)*.45-c.dx*c.speed*.15,.70+rand()*.35,(rand()-.5)*.45-c.dz*c.speed*.15),1.8+rand()*1.25,disabled?.46+rand()*.18:.30+rand()*.13,disabled?0x605d58:0xa6a5a0);
  }
 }
 function render(camera:T.Camera){
  group.visible=particles.length>0||fires.length>0;flame.count=0;flame.visible=false;if(!group.visible){for(const m of buckets){m.count=0;m.visible=false;}rendered=0;return;}
  camera.updateWorldMatrix(true,false);camera.getWorldQuaternion(orientation);
  const counts=[0,0,0];rendered=0;
  for(const p of particles){
   const t=clamp(p.age/p.life,0,1);if(p.p.distanceToSquared(camera.position)>90*90)continue;
   const bucket=t>.65?0:t>.23?1:2,w=p.size*(.86+t*1.80),h=w*(1.03+.28*t),turn=p.seed+p.spin*p.age;
   const m=buckets[bucket],index=counts[bucket];if(index>=m.instanceMatrix.count)continue;
   twist.setFromAxisAngle(z,turn);q.copy(orientation).multiply(twist);matrix.compose(p.p,q,scale.set(w,h,1));
   m.setMatrixAt(index,matrix);m.setColorAt(index,p.color);counts[bucket]++;rendered++;
  }
  let fireCount=0;
  for(const f of fires){if(f.p.distanceToSquared(camera.position)>65*65)continue;
    // Two independent tapered tongues, upright at the real source hood.
    const heading=Math.atan2(camera.position.x-f.p.x,camera.position.z-f.p.z);
    for(let i=0;i<2;i++){const pulse=.86+.14*Math.sin(clock*(9+i*3)+f.seed+i*2),h=(.52+i*.18)*f.heat*pulse;
      local.copy(f.p);local.y+=h*.48;local.x+=i*.11-.055;
      q.setFromAxisAngle(up,heading+(i?-.24:.22));matrix.compose(local,q,scale.set((.31+i*.06)*f.heat,h,1));flame.setMatrixAt(fireCount++,matrix);
    }
  }
  flame.count=fireCount;flame.visible=fireCount>0;if(fireCount)flame.instanceMatrix.needsUpdate=true;
  for(let i=0;i<buckets.length;i++){const m=buckets[i];m.count=counts[i];m.visible=m.count>0;if(m.count){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}}
 }
 function reset(){particles.length=0;fires.length=0;flameBorn.clear();flame.count=0;flame.visible=false;emissionNext.clear();clock=0;serial=1;hitCount=disableCount=skipped=activeEmitters=rendered=0;group.visible=false;for(const m of buckets){m.count=0;m.visible=false;}}
 return {hit,step,render,reset,setQuality:(q:Quality)=>{preset=q},stats:()=>({confirmedHits:hitCount,disableTransitions:disableCount,activeSmoke:particles.length,activeEmitters,rendered,skipped,budget:limit(),drawBudget:3,flameDrawBudget:1,burningWrecks:fires.length,renderedFlames:flame.count,visible:group.visible,style:'persistent smoking original source chassis; hot hood flames on confirmed disables; shared impact FX owns every transient'})};
}
