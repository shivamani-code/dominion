import * as T from 'three';
import {createGuardGroundDust,type BarrierContactPose} from './guard-contact-effects.ts';

type V=T.Vector3;
const up=new T.Vector3(0,1,0),tau=Math.PI*2;
const clamp=T.MathUtils.clamp,smooth=T.MathUtils.smoothstep;
const random=(i:number)=>{const x=Math.sin(i*12.9898+73.618)*43758.5453;return x-Math.floor(x)};
const v=()=>new T.Vector3();

// A curved ward on the *same* spherical cap used by combat. A luminous cellular
// membrane, translucent carbon/emerald eddies and drifting shards each have
// their own state. These are entirely render effects: only a confirmed combat
// interception can initiate a contact flare, and none alters hit geometry.
export function createCinematicBarrier(parent:T.Group,radius:number,angle:number,normalFor:(view:V,out:V)=>V){
 const root=new T.Group();root.name='Sorcerous barrier · churning emerald ward';root.visible=false;parent.add(root);
 const groundDust=createGuardGroundDust(parent);
 const normal=v(),side=v(),vertical=v(),basis=new T.Matrix4(),inverse=new T.Quaternion(),localUp=v(),scratch=v();
 const hit=v(),hitAxis=v(),hitSide=v(),hitUp=v(),hitSurface=v(),reflected=v(),impactWorld=v();
 const impactWorldAxis=v(),impactWorldSide=v(),impactWorldUp=v(),impactWorldReflect=v();
 let visibility=0,clock=0,age=5,spin=0,impactCount=0,visibleParticles=0;
 let contactPoseExact=false,contactDent=0,peakContactDent=0,impactFeetY=0;
 const decay=.55;
 function project(x:number,y:number,r:number,p:V){
   const a=Math.hypot(x,y),k=a>1e-6?Math.sin(a)/a:1;
   return p.set(r*k*x,r*k*y,r*Math.cos(a));
 }
 const elevation=(p:V)=>smooth(p.dot(localUp)+1.12,-.045,.115);
 const cells:{x:number;y:number;rad:number;theta:number;seed:number;start:number}[]=[];
 const cell=.12,tri:number[]=[],edge:number[]=[];
 for(let row=-7;row<=7;row++)for(let col=-7;col<=7;col++){
   const x=(col+(Math.abs(row)%2)*.5)*Math.sqrt(3)*cell,y=row*1.5*cell,rad=Math.hypot(x,y)/angle;
   if(rad>.98)continue;
   const start=cells.length*13;
   cells.push({x,y,rad,theta:Math.atan2(y,x),seed:random(row*27+col*7+147),start});
   for(let j=0;j<6;j++){
     const i=start+1+j,n=start+1+(j+1)%6;tri.push(start,i,n);edge.push(i,i+6,n,n,i+6,n+6);
   }
 }
 const positions=new T.BufferAttribute(new Float32Array(cells.length*39),3).setUsage(T.DynamicDrawUsage);
 // The actual cap still uses the original collision sphere. The continuous
 // mottled opacity crosses cell boundaries, eroding the former uniformly
 // mint wiregrid into connected emerald islands and soft black recesses.
 // One tiny procedural texture is shared by the two existing plate meshes.
 const plateUV=new T.BufferAttribute(new Float32Array(cells.length*26),2).setUsage(T.DynamicDrawUsage);
 function membraneTexture(){
   const n=128,rgba=new Uint8Array(n*n*4);
   const hash=(i:number,j:number,k:number)=>random(((i%k+k)%k)+k*((j%k+k)%k)+k*147);
   function noise(u:number,w:number,k:number){
     const x=u*k,y=w*k,i=Math.floor(x),j=Math.floor(y);
     let a=x-i,b=y-j;a=a*a*(3-2*a);b=b*b*(3-2*b);
     return (1-b)*((1-a)*hash(i,j,k)+a*hash(i+1,j,k))+b*((1-a)*hash(i,j+1,k)+a*hash(i+1,j+1,k));
   }
   for(let j=0;j<n;j++)for(let i=0;i<n;i++){
     const u=i/n,w=j/n,wx=u+.18*(noise(u+.27,w+.14,5)-.5),wy=w+.22*(noise(u+.67,w+.36,7)-.5);
     const strata=.52*noise(wx,wy,6)+.28*noise(wx,wy,13)+.14*noise(wx,wy,29)+.06*noise(wx,wy,61);
     const fold=smooth(strata,.25,.74),vein=smooth(noise(wx+wy*.04,wy+.21,19),.37,.81);
     const mottled=.24+.58*fold+.14*vein*fold,off=(j*n+i)*4;
     const tone=Math.round(221+34*fold);
     rgba[off]=rgba[off+1]=rgba[off+2]=tone;
     rgba[off+3]=Math.round(255*clamp(mottled,0,1));
   }
   const tex=new T.DataTexture(rgba,n,n,T.RGBAFormat);
   tex.name='Original warped continuous ward opacity';tex.wrapS=tex.wrapT=T.RepeatWrapping;
   tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;return tex;
 }
 const membrane=membraneTexture();
 function membraneUV(i:number,x:number,y:number){
   plateUV.setXY(i,.53+x/(2*angle)*1.28+clock*.029+.022*Math.sin(y*4.8+clock*.65),
     .48+y/(2*angle)*1.28-clock*.021+.019*Math.sin(x*4.4-clock*.54));
 }
 function makeSurface(index:number[],rim:boolean){
   const g=new T.BufferGeometry(),color=new T.BufferAttribute(new Float32Array(cells.length*52),4).setUsage(T.DynamicDrawUsage);
   g.setAttribute('position',positions);g.setAttribute('color',color);g.setAttribute('uv',plateUV);g.setIndex(index);
   const mat=new T.MeshBasicMaterial({map:membrane,vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,blending:rim?T.AdditiveBlending:T.NormalBlending});
   mat.forceSinglePass=true;
   const mesh=new T.Mesh(g,mat);mesh.name=rim?'Ward luminous faceted edges':'Ward variable-opacity emerald plates';
   mesh.renderOrder=rim?6:4;mesh.frustumCulled=false;root.add(mesh);
   return {color,dispose(){g.dispose();mat.dispose()}};
 }
 const glass=makeSurface(tri,false),rim=makeSurface(edge,true);
 // Original, periodic density maps with warped fBm and wispy cores. Keep
 // the soft smoke body and its green ionized veins separate so the effect
 // has dark pockets, light-filled folds and gaps, rather than one bright ring.
 // Each map follows curved world-space ribbons (not a camera overlay).
 function veilTexture(glow:boolean){
   const W=256,H=96,pixels=new Uint8Array(W*H*4);
   function lattice(x:number,y:number,n:number,seed:number){
     const i=Math.floor(x),j=Math.floor(y),u=x-i,w=y-j,a=u*u*(3-2*u),b=w*w*(3-2*w);
     const hash=(u:number,w:number)=>random(((u%n+n)%n)+n*w+n*89+seed*173);
     return (1-b)*((1-a)*hash(i,j)+a*hash(i+1,j))+b*((1-a)*hash(i,j+1)+a*hash(i+1,j+1));
   }
   function fbm(u:number,w:number,seed:number){
     return .49*lattice(u*7,w*4,7,seed)+.27*lattice(u*17,w*10,17,seed)+
       .16*lattice(u*41,w*24,41,seed)+.08*lattice(u*91,w*51,91,seed);
   }
   for(let y=0;y<H;y++)for(let x=0;x<W;x++){
     const u=x/W,w=y/(H-1);
     const warpX=(fbm(u+.21,w+.16,1)-.5)*.24,
       warpY=(fbm(u+.53,w+.4,3)-.5)*.38;
     const xWarp=u+warpX,yWarp=w+warpY;
     const center=.5+.095*Math.sin(u*tau*2)+.045*Math.sin(u*tau*7+.3);
     const cross=Math.abs(w-center)/(.48+.055*Math.sin(u*tau*3.0));
     const edge=Math.pow(Math.sin(Math.PI*w),.85);
     const density=fbm(xWarp,yWarp,9),cavity=fbm(xWarp+.14,yWarp-.11,15);
     const fold=clamp(1-cross*.82,0,1),bank=smooth(density,.30,.73);
     const filaments=1-Math.abs(lattice(xWarp*17,yWarp*9,17,21)-.52)*2;
     const bright=smooth(bank*(.58+.6*filaments),.32,.84);
     const erosion=smooth(cavity,.18,.61);
     const opacity=glow?edge*Math.pow(fold,1.15)*(.085+.85*bright)*smooth(density,.20,.59)*(.30+.70*erosion):
       edge*Math.pow(fold,.91)*smooth(density,.19,.60)*(.47+.53*erosion);
     const i=4*(y*W+x);
     if(glow){
       // Broader emerald folds with yellow-green pinpoints in dense cores.
       pixels[i]=Math.round(255*(.09+.43*bright));
       pixels[i+1]=Math.round(255*(.53+.47*bright));
       pixels[i+2]=Math.round(255*(.14+.20*bright));
     }else{
       // Near-black recesses mixed with a very low emerald scattering term.
       const lit=smooth(bank+filaments*.12,.35,.8);
       pixels[i]=Math.round(255*(.014+.033*lit));
       pixels[i+1]=Math.round(255*(.037+.19*lit));
       pixels[i+2]=Math.round(255*(.021+.067*lit));
     }
     pixels[i+3]=Math.round(clamp(opacity,0,1)*255);
   }
   const tex=new T.DataTexture(pixels,W,H,T.RGBAFormat);
   tex.wrapS=T.RepeatWrapping;tex.magFilter=tex.minFilter=T.LinearFilter;
   tex.needsUpdate=true;return tex;
 }
 const veil=veilTexture(false),veins=veilTexture(true);
 function ribbonLayer(count:number,glow:boolean){
   const segs=23,cap=count*(segs+1)*2;
   const geom=new T.BufferGeometry(),
       p=new T.BufferAttribute(new Float32Array(cap*3),3).setUsage(T.DynamicDrawUsage),
       c=new T.BufferAttribute(new Float32Array(cap*4),4).setUsage(T.DynamicDrawUsage),
       uv=new T.BufferAttribute(new Float32Array(cap*2),2).setUsage(T.DynamicDrawUsage);
   const ix:number[]=[];
   for(let j=0;j<count;j++)for(let i=0;i<segs;i++){const k=j*(segs+1)*2+2*i;ix.push(k,k+1,k+2,k+2,k+1,k+3)}
   geom.setAttribute('position',p);geom.setAttribute('color',c);geom.setAttribute('uv',uv);geom.setIndex(ix);
   const mat=new T.MeshBasicMaterial({map:glow?veins:veil,vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,blending:glow?T.AdditiveBlending:T.NormalBlending});
   mat.forceSinglePass=true;
   const mesh=new T.Mesh(geom,mat);mesh.name=glow?'Ward ionised emerald currents':'Ward turbulent carbon and green vapour';
   mesh.renderOrder=glow?7:5;mesh.frustumCulled=false;mesh.visible=glow;root.add(mesh);
   function update(){
     for(let j=0;j<count;j++){
       // Broken vortices rather than a continuous neon ring. Opposing curl
       // directions and layered radii make irregular wisps advect around glass.
       const s=random(j+15),phase=j*2.399+spin*(j%3===1?-.44:.76)+s*.42+.18*Math.sin(clock*.81+j*.67),span=.46+s*1.08;
       // Outer flowing lobes and a few overlapping inward tongues. Keep the
       // central view open, and vary silhouette/depth rather than adding
       // additional transparent draw calls or a screen-wide glow.
       const inner=j%4===0,mid=inner?.425+.15*random(j+82):.66+.22*random(j+82),
         wide=(glow?.18:.34)+random(j+49)*(glow?.17:.24);
       const lifetime=.52+.48*Math.sin(clock*(.92+.43*s)+j*1.83)**2;
       for(let i=0;i<=segs;i++){
         const t=i/segs,taper=Math.pow(Math.sin(Math.PI*t),.73);
         const ph=phase+t*span+(.09+.06*s)*Math.sin(t*tau+clock*.75+j)+.055*Math.sin(t*12.5-clock*.86+j*5);
         const r=mid+.17*Math.sin(t*tau+j+spin*.8)+.074*Math.sin(t*14-clock*1.95+j*3);
         const width=wide*(.35+.65*taper)*(.76+.21*Math.sin(t*12+j+clock*1.3)+.12*Math.sin(t*21-j*2-clock*.6));
         for(let k=0;k<2;k++){
           const a=clamp(r+(k?1:-1)*width*.63,.26,1.08)*angle,dist=radius+(glow?.054:-.038)+.094*Math.sin(t*5+j+clock*.8)+.042*Math.sin(t*14-j+clock*.9);
           project(a*Math.cos(ph),a*Math.sin(ph),dist,scratch);
           const jx=(j*(segs+1)+i)*2+k;p.setXYZ(jx,scratch.x,scratch.y,scratch.z);
           uv.setXY(jx,t*(1.12+.78*s)+clock*(j%2?-.085:.13)+s*3,k);
           const fade=visibility*taper*elevation(scratch)*lifetime*(.70+.30*Math.sin(clock*1.4+j+t*6))*smooth(a/angle,glow?.25:.23,glow?.54:.50);
           const pulse=age<decay?Math.exp(-scratch.distanceToSquared(hitSurface)*2.2)*(1-age/decay):0;
           if(glow)c.setXYZW(jx,.41+.21*pulse,.91+.26*pulse,.67+.18*pulse,smooth(a/angle,.76,.95)*(fade*.48+pulse*.15));
           else c.setXYZW(jx,.86,1,.90,fade*(.92+.08*s));
         }
       }
     }
     for(const a of [p,c,uv])a.needsUpdate=true;
   }
   return {update,dispose(){mat.dispose();geom.dispose()}};
 }
 const smoke=ribbonLayer(10,false),currents=ribbonLayer(11,true);
 // A bounded world-space particle batch: fluttering shards orbit the edges;
 // hot mint-green/white sparks burst exclusively from actual hit coordinates.
 // Each diamond has a luminous core and softly fading edges.
 const idleCount=58,contactCount=46,capacity=idleCount+contactCount+1;
 const particleGeometry=new T.BufferGeometry(),
   pp=new T.BufferAttribute(new Float32Array(capacity*15),3).setUsage(T.DynamicDrawUsage),
   pc=new T.BufferAttribute(new Float32Array(capacity*20),4).setUsage(T.DynamicDrawUsage);
 const pi:number[]=[];
 for(let i=0;i<capacity;i++){const k=i*5;for(let j=0;j<4;j++)pi.push(k,k+j+1,k+(j+1)%4+1)}
 particleGeometry.setAttribute('position',pp);particleGeometry.setAttribute('color',pc);particleGeometry.setIndex(pi);
 const pm=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,blending:T.AdditiveBlending});pm.forceSinglePass=true;
 const particles=new T.Mesh(particleGeometry,pm);particles.name='Ward particles · shell embers and contact sparks';particles.frustumCulled=false;particles.renderOrder=8;root.add(particles);
 const pos=v(),along=v(),across=v(),edgePos=v(),pAxis=v();
 function shard(center:V,tangent:V,transverse:V,len:number,width:number,r:number,g:number,b:number,alpha:number){
   if(alpha<.008||visibleParticles>=capacity)return;
   const index=visibleParticles++*5;
   pp.setXYZ(index,center.x,center.y,center.z);pc.setXYZW(index,r,g,b,alpha);
   for(let j=0;j<4;j++){
     edgePos.copy(center);
     if(j%2===0)edgePos.addScaledVector(tangent,(j===0?1:-1)*len);
     else edgePos.addScaledVector(transverse,(j===1?1:-1)*width);
     pp.setXYZ(index+j+1,edgePos.x,edgePos.y,edgePos.z);pc.setXYZW(index+j+1,r*.65,g*.75,b*.65,.14*alpha);
   }
 }
 function particleUpdate(){
   visibleParticles=0;
   for(let j=0;j<idleCount;j++){
     const n=random(j+11),s=random(j+55),life=(clock*(.30+.29*n)+s)%1,ph=j*2.399+spin*(j%2?1.1:-.8)+life*.71;
     const spread=angle*(.77+.27*life+.075*Math.sin(ph*3+clock*1.8));
     project(spread*Math.cos(ph),spread*Math.sin(ph),radius+.04+life*.22,pos);
     along.set(-Math.sin(ph),Math.cos(ph),.19*Math.sin(ph+clock)).normalize();pAxis.copy(pos).normalize();across.crossVectors(pAxis,along).normalize();
     const envelope=Math.pow(Math.sin(Math.PI*life),.88)*visibility*elevation(pos);
     const flash=.72+.28*Math.sin(clock*(3.5+1.8*n)+j*.91);
     shard(pos,along,across,.013+.047*n*n,.006+.010*s,.11+.36*n*n,.64+.38*n,.20+.20*s,envelope*(.60+.4*n)*flash);
   }
   if(age<decay){
     const k=1-age/decay;
     for(let j=0;j<contactCount;j++){
       const n=random(j+301),ph=j*2.399+random(j+108)*.3;
       const turn=.67+2.25*n,kick=.20+.73*random(j+73);
       along.copy(hitSide).multiplyScalar(Math.cos(ph)).addScaledVector(hitUp,Math.sin(ph));
       // Deflected energy debris only, not a second projectile or damage.
       // Oblique hits drive a reflected fan away from their actual cap normal.
       pos.copy(hit).addScaledVector(along,age*turn).addScaledVector(hitAxis,age*kick)
         .addScaledVector(reflected,age*(.36+1.15*n)).addScaledVector(localUp,-age*age*1.9);
       along.addScaledVector(reflected,.30+kick*.26).normalize();across.crossVectors(hitAxis,along).normalize();
       const alpha=k*k*smooth(pos.dot(localUp)+root.position.y-impactFeetY,-.045,.115);
       shard(pos,along,across,(.044+.185*n*n)*(.36+.64*k),.008+.024*n,j%4?.19:.91,1.32,j%4?.33:.72,alpha);
     }
     // A short, spatially-localised impact core; the ring-like ripple across
     // glass is separately derived from its real hit location.
     shard(hit,hitSide,hitUp,(.097+age*.52),(.097+age*.52),.58,1.15,.59,k*k);
   }
   particles.visible=visibleParticles>0;particleGeometry.setDrawRange(0,visibleParticles*12);pp.needsUpdate=pc.needsUpdate=true;
 }
 function place(feet:V,view:V){
   root.position.copy(feet).addScaledVector(up,1.12);normalFor(view,normal);
   side.crossVectors(up,normal).normalize();vertical.crossVectors(normal,side);
   root.quaternion.setFromRotationMatrix(basis.makeBasis(side,vertical,normal));
   inverse.copy(root.quaternion).invert();localUp.copy(up).applyQuaternion(inverse);
 }
 function strike(position:V,incoming?:V,pose?:BarrierContactPose){
   if(!Number.isFinite(position.x+position.y+position.z))return;
   // Physics can run several fixed steps before render. Rebuild the cap at
   // the ACTUAL interception pose, not a stale prior rendered transform.
   contactPoseExact=!!pose&&Number.isFinite(pose.feet.x+pose.feet.y+pose.feet.z+pose.view.x+pose.view.y+pose.view.z)&&Math.hypot(pose.view.x,pose.view.z)>.001;
   if(contactPoseExact&&pose)place(pose.feet,pose.view);
   inverse.copy(root.quaternion).invert();localUp.copy(up).applyQuaternion(inverse);
   impactWorld.copy(position);hit.copy(position).sub(root.position).applyQuaternion(inverse);
   hitAxis.copy(hit).normalize();if(hitAxis.lengthSq()<.5)hitAxis.set(0,0,1);
   hitSurface.copy(hitAxis).multiplyScalar(radius);
   hitSide.crossVectors(hitAxis,Math.abs(hitAxis.y)>.96?side.set(1,0,0):up).normalize();
   hitUp.crossVectors(hitAxis,hitSide).normalize();
   if(incoming&&Number.isFinite(incoming.x+incoming.y+incoming.z)&&incoming.lengthSq()>.001){
     reflected.copy(incoming).normalize().applyQuaternion(inverse).reflect(hitAxis).normalize();
     if(reflected.dot(hitAxis)<.1)reflected.addScaledVector(hitAxis,.23-reflected.dot(hitAxis)).normalize();
   }else reflected.copy(hitAxis);
   // Preserve the emission origin and fan in world coordinates. Freecast may
   // keep guarding while walking or turning; contact sparks cannot ride
   // along with the moving caster. The impact material patch stays on the cap.
   impactWorldAxis.copy(hitAxis).applyQuaternion(root.quaternion);
   impactWorldSide.copy(hitSide).applyQuaternion(root.quaternion);
   impactWorldUp.copy(hitUp).applyQuaternion(root.quaternion);
   impactWorldReflect.copy(reflected).applyQuaternion(root.quaternion);
   impactFeetY=root.position.y-1.12;
   age=0;impactCount++;contactDent=peakContactDent=0;
   groundDust.hit(contactPoseExact?pose?.ground:undefined);
 }
 function update(dt:number,feet:V,view:V,enabled:boolean,camera?:T.Camera){
   dt=clamp(dt,0,.12);age+=dt;clock+=dt;spin+=dt*(.68+.18*Math.sin(clock*.83));
   groundDust.update(dt,camera);contactDent=0;
   visibility=clamp(visibility+dt*(enabled?6.8:-4.8),0,1);
   root.visible=visibility>.008||age<decay;
   if(!root.visible){visibleParticles=0;particles.visible=false;return}
   if(enabled||age>=decay)place(feet,view);
   inverse.copy(root.quaternion).invert();localUp.copy(up).applyQuaternion(inverse);
   if(age<decay){
     hit.copy(impactWorld).sub(root.position).applyQuaternion(inverse);
     hitAxis.copy(impactWorldAxis).applyQuaternion(inverse);
     hitSide.copy(impactWorldSide).applyQuaternion(inverse);
     hitUp.copy(impactWorldUp).applyQuaternion(inverse);
     reflected.copy(impactWorldReflect).applyQuaternion(inverse);
   }
   for(const c of cells){
     project(c.x,c.y,radius,scratch);
     const edgeWeight=smooth(c.rad,.50,.96),border=smooth(c.rad,.68,.99);
     // Coherent, neighboring cells flare in connected irregular groups.
     // Stable microvariation is small; avoid every rim advertising itself.
     const wave=.5+.5*Math.cos(spin*1.74+c.theta*2.0+c.rad*2.8),
       fold=.5+.5*Math.sin(c.theta*3.1-c.rad*5.4-clock*.86+.42*Math.sin(c.theta*2.3+clock*.40)),
       eddy=.5+.5*Math.cos(c.theta*5+c.rad*3.1+spin*.74),
       cluster=smooth(.48*wave+.34*fold+.18*eddy,.32,.76),
       tide=smooth(wave,.30,.89),flicker=.5+.5*Math.sin(clock*2.4+c.seed*7+c.rad*5),
       lit=clamp(cluster*.82+tide*.10+flicker*.08,0,1),
       fringe=smooth(cluster,.27,.81)*smooth(c.rad,.36,.92);
     const fill=smooth(visibility*1.38-c.rad*.58,0,.72)*elevation(scratch);
     const distance=scratch.distanceTo(hitSurface);
     const liveContact=age<decay,ring=liveContact?Math.exp(-Math.pow((distance-age*4.95)*3.7,2))*(1-age/decay):0;
     const impulse=liveContact?Math.exp(-distance*distance*6.2)*Math.exp(-age*11.8):0;
     // The visual membrane compresses once and relaxes into a traveling
     // ripple. Collision remains on the original 1.63 m spherical cap.
     const dent=.139*impulse,rebound=.047*ring;
     const ripple=ring+.72*impulse;
     contactDent=Math.max(contactDent,dent);peakContactDent=Math.max(peakContactDent,contactDent);
     const displace=border*(.011+.025*tide)*(.3+.7*c.seed),shrink=1-border*(.045+.115*cluster);
     const x=c.x*(1+displace),y=c.y*(1+displace),z=radius+border*.022*Math.sin(clock*2.1+c.seed*18)-dent+rebound;
     project(x,y,z,scratch);positions.setXYZ(c.start,scratch.x,scratch.y,scratch.z);membraneUV(c.start,x,y);
     for(let j=0;j<12;j++){
       const a=tau*(j%6)/6,scale=(j<6?.936:.985)*shrink;
       const px=x+cell*scale*Math.sin(a),py=y+cell*scale*Math.cos(a);
       project(px,py,z,scratch);
       positions.setXYZ(c.start+1+j,scratch.x,scratch.y,scratch.z);membraneUV(c.start+1+j,px,py);
     }
     // Most central tiles are a dark mostly-clear optical membrane.
     // Only connected outer sectors receive sizeable fill, and the thin
     // rim is subordinate to these irregular masks except on a real hit.
     const plateAlpha=clamp(fill*border*(.045+.15*lit+fringe*.05)+.39*ripple,0,.65);
     const lineAlpha=clamp(fill*(.022+.030*lit+edgeWeight*(.051+.17*cluster)+border*.040)+.72*ripple,0,.86);
     for(let i=0;i<13;i++){
       const j=c.start+i,light=(i===0?.78:1)*(.82+.18*Math.sin(c.theta*3+clock*.8+i*.35));
       glass.color.setXYZW(j,.009+.047*lit*edgeWeight+.18*ripple,(.083+.47*lit*edgeWeight+.31*ripple)*light,.045+.15*lit*edgeWeight+.22*ripple,plateAlpha);
       rim.color.setXYZW(j,.016+.057*lit+.29*ripple,.44+.40*cluster+.28*ripple,.18+.20*cluster+.35*ripple,lineAlpha);
     }
   }
   positions.needsUpdate=plateUV.needsUpdate=glass.color.needsUpdate=rim.color.needsUpdate=true;
   currents.update();particleUpdate();
 }
 return {update,strike,visible:()=>root.visible,stats:()=>({cellCount:cells.length,particles:visibleParticles,impacts:impactCount,alpha:visibility,contactPoseExact,contactOrigin:impactCount?impactWorld.toArray():null,contactDentM:contactDent,peakContactDentM:peakContactDent,...groundDust.stats(),triangles:tri.length/3+edge.length/3+21*23*2+visibleParticles*4+groundDust.stats().groundDustInstances*2}),
   reset(){visibility=clock=spin=impactCount=0;age=5;visibleParticles=contactDent=peakContactDent=0;contactPoseExact=false;groundDust.reset();particles.visible=root.visible=false;particleGeometry.setDrawRange(0,0)},
   dispose(){glass.dispose();rim.dispose();smoke.dispose();currents.dispose();particleGeometry.dispose();pm.dispose();veil.dispose();veins.dispose();membrane.dispose();groundDust.dispose();root.removeFromParent()}};
}

