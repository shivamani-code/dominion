import * as T from 'three';

type V = T.Vector3;
type Beam = {start:V;point:V;dir:V;hit:boolean;age:number};
const clamp=(x:number,a=0,b=1)=>T.MathUtils.clamp(x,a,b);
const smooth=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const mix=T.MathUtils.lerp,TAU=Math.PI*2,frac=(x:number)=>x-Math.floor(x);
const MAX=256,SIDES=12,STRIDE=SIDES+1,TILE=64,PARTS=4;
const cs=Array.from({length:STRIDE},(_,j)=>Math.cos(TAU*j/SIDES)),sn=Array.from({length:STRIDE},(_,j)=>Math.sin(TAU*j/SIDES));
// Deterministic, integer lattice random; no coherent periodic sine-wave
// displacement of the beam. Advected aperiodic cells break up its density.
function random(i:number){let h=Math.imul(i|0,0x45d9f3b);h=Math.imul(h^(h>>>16),0x45d9f3b);return ((h^(h>>>16))>>>0)/4294967296}
const signed=(i:number)=>random(i)*2-1;
function noise(x:number,seed:number){const i=Math.floor(x);return mix(random(i+seed*991),random(i+1+seed*991),smooth(0,1,x-i))}
function field(x:number,y:number,seed:number){
 const i=Math.floor(x),j=Math.floor(y),u=smooth(0,1,x-i),v=smooth(0,1,y-j),h=(a:number,b:number)=>random(a*3571+b*17401+seed*997);
 return mix(mix(h(i,j),h(i+1,j),u),mix(h(i,j+1),h(i+1,j+1),u),v);
}
function atlas(){
 const size=TILE*PARTS,pixels=new Uint8Array(size*size*4);
 for(let k=0;k<16;k++)for(let j=0;j<TILE;j++)for(let i=0;i<TILE;i++){
   const x=2*(i+.5)/TILE-1,y=2*(j+.5)/TILE-1,r=Math.hypot(x,y),fade=1-smooth(.64,.98,r);
   const n=.53*field(x*2.9+11,y*3.1+17,k+7)+.29*field(x*6.7+37,y*7.6+9,k+29)+.18*field(x*16.4+3,y*14.7+12,k+51);
   let a=0;
   if(k<12){
     // Unstructured, porous luminous plasma; clear irregular gradients rather
     // than a circle, hard mesh shell or sprite with a square boundary.
     const eddy=field(x*3.7+17+(n-.5)*2,y*5.6+19,k+77);
     const profile=Math.exp(-2.7*r*r)*fade;
     a=profile*(.09+.91*smooth(.30,.79,n+.22*(eddy-.5)));
   }else if(k===12)a=Math.exp(-4.9*r*r)*fade;
   else if(k===13){
     const cross=Math.exp(-Math.abs(x)*4.9-y*y*140)+Math.exp(-Math.abs(y)*5-x*x*155);
     a=clamp(.80*Math.exp(-18*r*r)+.39*cross)*fade;
   }else if(k===14){
     const profile=Math.exp(-y*y*16/(.37+.63*smooth(-1,.38,x)));
     a=profile*smooth(-.98,.58,x)*(1-smooth(.61,.99,x));
   }else a=fade*Math.exp(-3.7*r*r)*(.53+.47*smooth(.24,.77,n));
   if(i===0||j===0||i===TILE-1||j===TILE-1)a=0;
   const pos=4*(((k%PARTS)*TILE+i)+(((k/PARTS)|0)*TILE+j)*size);
   pixels[pos]=pixels[pos+1]=pixels[pos+2]=255;pixels[pos+3]=255*clamp(a);
 }
 const tex=new T.DataTexture(pixels,size,size,T.RGBAFormat);
 tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearFilter;tex.needsUpdate=true;
 return tex;
}

const STRANDS=5;
function jagged(x:number,seed:number){const i=Math.floor(x);return mix(random(i+seed*5987),random(i+1+seed*5987),x-i)}
function core(parent:T.Group){
 const g=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array((MAX+1)*STRIDE*STRANDS*3),3).setUsage(T.DynamicDrawUsage),
 color=new T.BufferAttribute(new Float32Array((MAX+1)*STRIDE*STRANDS*4),4).setUsage(T.DynamicDrawUsage),
 uv=new T.BufferAttribute(new Float32Array((MAX+1)*STRIDE*STRANDS*2),2);
 const indices=new T.BufferAttribute(new Uint16Array(MAX*SIDES*6*STRANDS),1).setUsage(T.DynamicDrawUsage);
 g.setAttribute('position',pos);g.setAttribute('color',color);g.setAttribute('uv',uv);g.setIndex(indices);g.setDrawRange(0,0);
 const material=new T.MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending});
 const mesh=new T.Mesh(g,material);mesh.name='Mystic beam — jagged electrical spine and four insulated filaments';mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=9;parent.add(mesh);
 let oldN=-1;
 function render(n:number,length:number,start:V,axis:V,u:V,w:V,age:number,clock:number,hit:boolean){
   const raise=mix(.75,1,smooth(0,.12,age)),chain=(n+1)*STRIDE;
   if(n!==oldN){
     for(let strand=0;strand<STRANDS;strand++)for(let i=0;i<n;i++)for(let j=0;j<SIDES;j++){
       const k=strand*chain+i*STRIDE+j,index=(strand*n*SIDES+i*SIDES+j)*6;
       indices.array.set([k,k+1,k+STRIDE,k+1,k+STRIDE+1,k+STRIDE],index);
     }
     indices.clearUpdateRanges();indices.addUpdateRange(0,STRANDS*n*SIDES*6);indices.needsUpdate=true;oldN=n;
   }
   for(let i=0;i<=n;i++){
     const s=length*i/n,x=s-clock*11,span=smooth(0,.15,s)*smooth(0,hit?.07:.32,length-s),
       near=1-smooth(.2,2.9,s);
     // Piecewise linear noise produces jagged, angled electrical channels.
     // Its magnitude is small; the full ray never takes a serpentine path.
     const ox=(jagged(x*3.9,31)-.5)*(.084+.073*near)*span,
       oy=(jagged(x*4.1,59)-.5)*(.084+.073*near)*span;
     for(let strand=0;strand<STRANDS;strand++){
       const seed=337*strand+71,theta=strand*2.399963+s*(strand%2?1.8:-2.1)+clock*(strand%2?-5.5:4.2)+(jagged(x*2.9,seed)-.5)*2.2,
         dist=strand?(.078+.075*near+.076*jagged(x*3.7,seed+3))*span:0,
         thx=ox+dist*Math.cos(theta),thy=oy+dist*Math.sin(theta);
       const gate=strand?(.29+.71*smooth(.10,.72,jagged(x*1.1,seed+5))):1;
       const width=(strand?(.008+.013*gate+.009*near):(.039+.037*near))*raise*span*(.74+.37*jagged(x*7.9,seed+11));
       for(let j=0;j<STRIDE;j++){
         const q=strand*chain+i*STRIDE+j,k=j%SIDES,r=width*(.88+.24*jagged(x*5.7,seed+19+k)),a=thx+r*cs[j],b=thy+r*sn[j];
         pos.setXYZ(q,start.x+s*axis.x+u.x*a+w.x*b,start.y+s*axis.y+u.y*a+w.y*b,start.z+s*axis.z+u.z*a+w.z*b);
         const hot=.80+.20*jagged(x*13,seed+47+k);
         color.setXYZW(q,(strand?.49:.95)*hot,1,(strand?.53:.87)*hot,span*gate*(strand?.93:1));
       }
     }
   }
   g.setDrawRange(0,STRANDS*n*SIDES*6);mesh.visible=n>0;
   for(const a of [pos,color]){a.clearUpdateRanges();a.addUpdateRange(0,STRANDS*chain*a.itemSize);a.needsUpdate=true}
 }
 return {render,clear(){mesh.visible=false;g.setDrawRange(0,0)},dispose(){mesh.removeFromParent();material.dispose();g.dispose()}};
}
type Particle={p:V,d:V,length:number,width:number,alpha:number,tint:T.Color,tile:number};
const tint={
 hot:new T.Color(0xf2ffe1),snow:new T.Color(0xd8ffcf),lime:new T.Color(0x68ff28),
 glow:new T.Color(0x25ff35),green:new T.Color(0x0bd92c),emerald:new T.Color(0x06be42)
};
// A sprite cloud is true 3D density, not a stretched strip. Each world
// position is depth-tested and independently projected using the camera that
// actually renders it, including a near-axial ray and QA observer angles.
function particleBatch(parent:T.Group,texture:T.Texture,name:string,capacity:number,order:number){
 const g=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(capacity*4*3),3).setUsage(T.DynamicDrawUsage),
 color=new T.BufferAttribute(new Float32Array(capacity*4*4),4).setUsage(T.DynamicDrawUsage),
 uv=new T.BufferAttribute(new Float32Array(capacity*4*2),2).setUsage(T.DynamicDrawUsage);
 const indices=new Uint16Array(capacity*6);
 for(let i=0;i<capacity;i++)indices.set([i*4,i*4+1,i*4+2,i*4+2,i*4+1,i*4+3],i*6);
 g.setAttribute('position',pos);g.setAttribute('color',color);g.setAttribute('uv',uv);g.setIndex(new T.BufferAttribute(indices,1));g.setDrawRange(0,0);
 const material=new T.MeshBasicMaterial({map:texture,vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending});
 const mesh=new T.Mesh(g,material);mesh.frustumCulled=false;mesh.name=name;mesh.renderOrder=order;mesh.visible=false;parent.add(mesh);
 const items:Particle[]=Array.from({length:capacity},()=>({p:new T.Vector3(),d:new T.Vector3(),length:0,width:0,alpha:0,tint:tint.glow,tile:0}));
 let count=0,lastView:T.Camera|undefined;
 const right=new T.Vector3(),up=new T.Vector3(),xaxis=new T.Vector3(),yaxis=new T.Vector3();
 function append(p:V,d:V,length:number,width:number,opacity:number,color:T.Color,tile:number){
   if(count>=capacity||opacity<.008||length<.001||width<.001)return;
   const q=items[count++];q.p.copy(p);q.d.copy(d).normalize();q.length=length;q.width=width;q.alpha=opacity;q.tint=color;q.tile=tile;
 }
 function draw(camera:T.Camera){
   lastView=camera;
   right.setFromMatrixColumn(camera.matrixWorld,0).normalize();up.setFromMatrixColumn(camera.matrixWorld,1).normalize();
   for(let i=0;i<count;i++){
     const q=items[i],dx=q.d.dot(right),dy=q.d.dot(up),proj=Math.hypot(dx,dy),
       ux=proj>.006?dx/proj:1,uy=proj>.006?dy/proj:0,
       halfX=Math.max(q.width*.72,q.length*proj*.5),halfY=q.width*.5;
     xaxis.copy(right).multiplyScalar(ux*halfX).addScaledVector(up,uy*halfX);
     yaxis.copy(right).multiplyScalar(-uy*halfY).addScaledVector(up,ux*halfY);
     const s=(q.tile%PARTS*TILE+.5)/(PARTS*TILE),t=(((q.tile/PARTS)|0)*TILE+.5)/(PARTS*TILE),tile=(TILE-1)/(PARTS*TILE);
     for(let j=0;j<4;j++){
       const k=4*i+j,x=j%2?1:-1,y=j>=2?1:-1;
       pos.setXYZ(k,q.p.x+xaxis.x*x+yaxis.x*y,q.p.y+xaxis.y*x+yaxis.y*y,q.p.z+xaxis.z*x+yaxis.z*y);
       uv.setXY(k,s+(x+1)*.5*tile,t+(y+1)*.5*tile);
       color.setXYZW(k,q.tint.r,q.tint.g,q.tint.b,q.alpha);
     }
   }
   for(const a of [pos,color,uv]){a.clearUpdateRanges();a.addUpdateRange(0,count*4*a.itemSize);a.needsUpdate=true}
 }
 // The initial projection is also populated in update, for deterministic
 // CPU sanity checks. onBeforeRender is only needed if the render view differs.
 mesh.onBeforeRender=(_r,_s,c)=>{if(c!==lastView)draw(c)};
 return {append,flush(camera:T.Camera){mesh.visible=count>0;g.setDrawRange(0,count*6);if(count)draw(camera)},
   clear(){count=0;mesh.visible=false;g.setDrawRange(0,0)},count:()=>count,dispose(){mesh.removeFromParent();g.dispose();material.dispose()}};
}

type Ion={p:V;v:V;d:V;age:number;life:number;size:number;length:number;hot:boolean;dot:boolean};
export function createBeamLumen(parent:T.Group){
 const texture=atlas(),spine=core(parent),cloud=particleBatch(parent,texture,'Mystic beam turbulent radiance',950,8),spark=particleBatch(parent,texture,'Mystic beam 3D emitted spark shower',720,10);
 const axis=new T.Vector3(),u=new T.Vector3(),w=new T.Vector3(),worldUp=new T.Vector3(0,1,0),p=new T.Vector3(),dir=new T.Vector3(),vel=new T.Vector3();
 const pool:Ion[]=[];
 let sections=0,cloudCount=0,sparkCount=0,lastClock=-1,serial=1,emissionCredit=0,wasHit=false,impactEmitted=0;
 function clear(){sections=cloudCount=sparkCount=0;lastClock=-1;pool.length=0;serial=1;emissionCredit=0;wasHit=false;impactEmitted=0;spine.clear();cloud.clear();spark.clear()}
 function addIon(origin:V,kind:'impact'|'plume'|'palm',initialAge=0){
   if(pool.length>=680)pool.shift();
   const seed=serial++*103,a=TAU*random(seed+1),x=Math.cos(a),y=Math.sin(a),
     impact=kind==='impact',plume=kind==='plume',r=impact?2.5+8*random(seed+3):plume?1.1+4.9*random(seed+3):.8+4*random(seed+3),
     axial=impact?-(.3+3.4*random(seed+5)):plume?4+9*random(seed+5):1.5+5.5*random(seed+5);
   vel.copy(axis).multiplyScalar(axial).addScaledVector(u,x*r).addScaledVector(w,y*r);
   const dot=random(seed+7)<.46,life=(impact?.68:.32)+(impact?.72:.45)*random(seed+9),
     size=.020+.045*random(seed+11),length=dot?size*1.15:.115+.30*random(seed+13);
   const point=origin.clone().addScaledVector(u,x*.055).addScaledVector(w,y*.055).addScaledVector(vel,initialAge);
   point.y-=4.8*initialAge*initialAge;
   pool.push({p:point,v:vel.clone().addScaledVector(worldUp,-9.6*initialAge),d:vel.clone().normalize(),age:initialAge,life,size,length,hot:random(seed+17)>.28,dot});
   if(impact)impactEmitted++;
 }
 function update(b:Beam|undefined,camera:T.Camera,clock:number){
   if(!b){if(sections)clear();return}
   axis.subVectors(b.point,b.start);const length=axis.length();
   if(!Number.isFinite(length)||length<.035){clear();return}
   const first=lastClock<0,dt=first?0:clamp(clock-lastClock,0,.095);lastClock=clock;
   axis.divideScalar(length);u.crossVectors(axis,worldUp);if(u.lengthSq()<.0001)u.set(1,0,0).cross(axis);
   u.normalize();w.crossVectors(axis,u).normalize();cloud.clear();spark.clear();
   sections=Math.min(MAX,Math.max(18,Math.ceil(length*10.5)));spine.render(sections,length,b.start,axis,u,w,b.age,clock,b.hit);
   const count=Math.min(190,Math.max(9,Math.ceil(length*12))),raise=smooth(0,.10,b.age);
   const footprint=(s:number)=>mix(.65,1,smooth(0,.8,s))*smooth(0,.16,s)*smooth(0,b.hit?.05:.34,length-s);
   const pos=(s:number,x:number,y:number)=>p.copy(b.start).addScaledVector(axis,s).addScaledVector(u,x).addScaledVector(w,y);
   for(let i=0;i<count;i++){
     const seed=i*89+31,t=frac(i/count+clock*(.8+.25*random(seed+1))*14/length),s=t*length,
       size=footprint(s),n=clock*5.6+random(seed+3)*71,phi=TAU*random(seed+5),
       phase=(noise(n,seed+7)-.5)*3.8,rad=.12+.28*random(seed+11),x=Math.cos(phi+phase)*rad*size,y=Math.sin(phi+phase)*rad*size,
       V=clock*9.2+random(seed+14)*134,life=.37+.63*noise(V,seed+17),palm=1-smooth(.3,2.7,s);
     dir.copy(axis).addScaledVector(u,.39*signed(seed+13)).addScaledVector(w,.34*signed(seed+19));
     // Porous green volume and subtle white granules behind real electric
     // channels. Hot layer is deliberately narrow and low alpha; do not
     // saturate the entire cross section into an opaque white tube.
     cloud.append(pos(s,x,y),dir,(.34+.28*random(seed+23))*size,(.34+.39*random(seed+24))*size,.42*life*size*raise,tint.glow,seed%12);
     cloud.append(pos(s,x*.20,y*.20),axis,(.17+.21*random(seed+27))*size,(.10+.08*random(seed+29))*size,.43*life*size*raise,tint.snow,15);
     cloud.append(pos(s,x*1.6,y*1.6),dir,(.48+.46*random(seed+40))*size,(.64+.44*random(seed+41)+palm*.19)*size,.18*life*size*raise,tint.emerald,(seed+5)%12);
   }
   // Tightly located palm and verified contact starbursts, feathered in
   // world depth. The sharpest white area remains a small physical source.
   const source=Math.min(.13,length*.24),flicker=.78+.22*noise(clock*13,51);
   cloud.append(pos(source,0,0),axis,1.4,1.15,.88*flicker,tint.glow,12);
   cloud.append(p,axis,.52,.58,.97,tint.hot,13);
   cloud.append(p,axis,.37,.39,.95,tint.snow,12);
   if(b.hit){
     const s=Math.max(0,length-.11);
     cloud.append(pos(s,0,0),w,2.1,1.85,.95*flicker,tint.glow,12);
     cloud.append(p,w,.58,.60,1,tint.hot,13);
     cloud.append(p,w,.65,.69,.85,tint.snow,12);
     for(let i=0;i<19;i++){
       const a=i*2.399963+noise(clock*12,410+i),rad=.07+.36*random(601+i),off=.08+.28*random(501+i);
       cloud.append(pos(Math.max(0,length-off),Math.cos(a)*rad,Math.sin(a)*rad),w,.22+.30*random(901+i),.22+.29*random(901-i),.31+.21*noise(clock*12,i+500),tint.lime,i%12);
     }
   }
   // Real detached particles. They keep their own position, velocity and
   // lifetime even as Doom steers, unlike a repeating animated ring pattern.
   for(let i=pool.length-1;i>=0;i--){
     const q=pool[i];q.age+=dt;if(q.age>=q.life){pool.splice(i,1);continue}
     q.p.addScaledVector(q.v,dt).addScaledVector(worldUp,-4.8*dt*dt);
     q.v.y-=9.6*dt;q.d.copy(q.v).normalize();
   }
   if(first){for(let i=0;i<26;i++)addIon(pos(source,0,0),'palm',.015+.10*random(i+5));}
   if(b.hit&&!wasHit){for(let i=0;i<65;i++)addIon(pos(Math.max(0,length-.13),0,0),'impact',.008+.16*random(i+7));}
   wasHit=b.hit;
   emissionCredit+=dt*(b.hit?610:270);const newCount=Math.min(65,Math.floor(emissionCredit));emissionCredit-=newCount;
   for(let i=0;i<newCount;i++){
     const key=serial*197+55,v=random(key),impact=b.hit&&v<.58,palm=v>.87;
     const at=impact?Math.max(0,length-.13):palm?source:length*random(key+17);
     addIon(pos(at,0,0),impact?'impact':palm?'palm':'plume',random(key+23)*dt);
   }
   for(const q of pool){
     const t=q.age/q.life,alpha=smooth(0,.035,q.age)*(1-smooth(.44,1,t))*.98;
     const size=q.size*mix(1,.63,t),len=q.dot?size*1.1:q.length*mix(1,.65,t);
     spark.append(q.p,q.d,len,size,alpha,q.hot?tint.hot:tint.lime,q.dot?12:14);
   }
   cloudCount=cloud.count();sparkCount=spark.count();cloud.flush(camera);spark.flush(camera);
 }
 return {update,clear,stats:()=>({beamSections:sections,beamDraws:sections?3:0,beamRadialSides:SIDES,beamFilaments:sections?STRANDS:0,beamPlasmaParticles:cloudCount,beamSparkParticles:sparkCount,beamImpactEmitted:impactEmitted}),dispose(){clear();spine.dispose();cloud.dispose();spark.dispose();texture.dispose()}};
}
// Shared original particle texture and batch implementation. This does not
// alter the held-ray effect; discrete bolts use a separate emitter/material.
export {atlas as createPlasmaAtlas,particleBatch as createPlasmaParticleBatch};
