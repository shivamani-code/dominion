import * as T from 'three';
import {createInterceptorArt} from './patrol-interceptor-art.ts';
import {createLicensedGroundArt,prepareLicensedPatrolArt,licensedPatrolStats} from './patrol-licensed-art.ts';
export const preparePatrolEnemyArt=prepareLicensedPatrolArt;
export const patrolEnemySourceStats=licensedPatrolStats;
/** Original fictional render-only city-watch adversaries. Every class is a
 * different sculpted silhouette with panel breaks, real PBR surface response
 * and articulated game animation. Arcane sockets are VFX attachments only. */
export type PatrolEnemyKind='soldier'|'robot'|'mech'|'tank'|'drone'|'heavyDrone'|'gunship';
export type PatrolEnemyFrame={health:number;charge:number;hit:number;stasis:boolean;thrust:number;bank:number;pitch:number;dead:boolean;speed?:number;moving?:boolean;exposed?:boolean;guarded?:boolean;stomp?:boolean};
export const PATROL_ENEMY_DIMENSIONS={
 soldier:{ground:true,half:[.43,.95,.32],height:1.9,width:.86,length:.64,radius:.43,centerOffset:[0,.95,0]},
 robot:{ground:true,half:[.64,1.18,.50],height:2.36,width:1.28,length:1.0,radius:.64,centerOffset:[0,1.18,0]},
 mech:{ground:true,half:[1.55,2.45,1.20],height:4.9,width:3.1,length:2.4,radius:1.55,centerOffset:[0,2.45,0]},
 tank:{ground:true,half:[1.89,1.14,2.49],height:2.28,width:3.78,length:4.98,radius:2.49,centerOffset:[0,1.14,0]},
 drone:{ground:false,half:[1.25,.68,1.08],height:1.36,width:2.50,length:2.16,radius:1.25,centerOffset:[0,0,0]},
 heavyDrone:{ground:false,half:[1.90,.84,1.70],height:1.68,width:3.8,length:3.4,radius:1.90,centerOffset:[0,0,0]},
 gunship:{ground:false,half:[4.0,1.575,3.25],height:3.15,width:8.0,length:6.5,radius:4.0,centerOffset:[0,0,0]}
} as const;
type Axis='x'|'y'|'z';type Surface='cloth'|'ceramic'|'alloy'|'rubber';
const skinId:Record<Surface,number>={cloth:0,ceramic:1,alloy:2,rubber:3};
const TAU=Math.PI*2,v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),clamp=T.MathUtils.clamp;
const dark=0x1b252c,black=0x101619,joint=0x3d454a,lightMetal=0x98a5ab,trim=0x5c717b,bronze=0xa47f46,moss=0x48564b,amber=0xff8b35,red=0xff4530,cyan=0x86c9e6;
const color=new T.Color();
type Station={at:number,a:number,b:number,w:number,d:number,bevel?:number,paint?:number};
const st=(at:number,w:number,d:number,a=0,b=0,bevel=.30,paint?:number):Station=>({at,a,b,w,d,bevel,paint});
const loop=(axis:Axis,s:Station,n:number,round:boolean)=>{
 const pts:T.Vector3[]=[];
 for(let i=0;i<n;i++){
   let x:number,y:number;
   if(round){const t=TAU*i/n;x=Math.cos(t)*s.w;y=Math.sin(t)*s.d;}
   else{const k=1-(s.bevel??.30),a=s.w,b=s.d;[x,y]=[[-a*k,-b],[a*k,-b],[a,-b*k],[a,b*k],[a*k,b],[-a*k,b],[-a,b*k],[-a,-b*k]][i];}
   x+=s.a;y+=s.b;
   pts.push(axis==='z'?v(x,y,s.at):axis==='y'?v(x,s.at,-y):v(s.at,x,y));
 }return pts;
};
const trimProfile=new T.BoxGeometry(2,2,2);
class MeshArt {
 private p:number[]=[];private c:number[]=[];private uv:number[]=[];private ix:number[]=[];
 get empty(){return this.ix.length===0;}
 private vert(p:T.Vector3,u:number,y:number,paint:number,s:Surface){
  color.setHex(paint);const i=this.p.length/3;this.p.push(p.x,p.y,p.z);this.c.push(color.r,color.g,color.b);
  this.uv.push((skinId[s]+.035+.93*clamp(u,0,1))/4,.015+.97*clamp(y,0,1));return i;
 }
 private quad(a:number,b:number,c:number,d:number){this.ix.push(a,b,c,a,c,d);}
 loft(axis:Axis,rows:Station[],paint:number,s:Surface='ceramic',round=false,smooth=false){
  const n=round?12:8,r=rows.map(x=>loop(axis,x,n,round)),len=Math.max(.001,rows.at(-1)!.at-rows[0].at);
  if(smooth){const starts:number[]=[];for(let j=0;j<r.length;j++){starts.push(this.p.length/3);for(let i=0;i<n;i++)this.vert(r[j][i],i/n,(rows[j].at-rows[0].at)/len,rows[j].paint??paint,s);}
    for(let j=0;j<r.length-1;j++)for(let i=0;i<n;i++){const k=(i+1)%n;this.quad(starts[j]+i,starts[j]+k,starts[j+1]+k,starts[j+1]+i);}
  }else for(let j=0;j<r.length-1;j++)for(let i=0;i<n;i++){
    const k=(i+1)%n,t0=(rows[j].at-rows[0].at)/len,t1=(rows[j+1].at-rows[0].at)/len;
    const p=rows[j].paint??paint,a=this.vert(r[j][i],i/n,t0,p,s),b=this.vert(r[j][k],(i+1)/n,t0,p,s),c=this.vert(r[j+1][k],(i+1)/n,t1,rows[j+1].paint??p,s),d=this.vert(r[j+1][i],i/n,t1,rows[j+1].paint??p,s);this.quad(a,b,c,d);
  }
  for(const j of [0,r.length-1]){
    const base=this.p.length/3;for(let k=0;k<n;k++)this.vert(r[j][k],.5+.45*Math.cos(k*TAU/n),.5+.45*Math.sin(k*TAU/n),rows[j].paint??paint,s);
    for(let k=1;k<n-1;k++)if(j===0)this.ix.push(base,base+k+1,base+k);else this.ix.push(base,base+k,base+k+1);
  }
  return this;
 }
 // Broadly chamfered sculpted panel. A real bevel band around each edge
 // produces highlight relief without a flat box or line-painted contour.
 shell(x:number,y:number,z:number,w:number,h:number,d:number,paint:number,s:Surface='ceramic',b=.30){
   return this.loft('z',[st(z-d,w*.83,h*.79,x,y,b),st(z-d*.60,w,h,x,y,b,paint),st(z+d*.48,w,h,x,y,b,paint),st(z+d,w*.87,h*.85,x,y,b)],paint,s);
 }
 // Reserve beveled construction for the main silhouette. The thin
 // inlays and individual cleats share this indexed flat profile.
 inlay(x:number,y:number,z:number,w:number,h:number,d:number,paint:number,s:Surface='alloy'){
   const p=trimProfile.attributes.position,u=trimProfile.attributes.uv,ix=trimProfile.index!,base=this.p.length/3;
   for(let i=0;i<p.count;i++)this.vert(v(x+p.getX(i)*w,y+p.getY(i)*h,z+p.getZ(i)*d),u.getX(i),u.getY(i),paint,s);
   for(let i=0;i<ix.count;i++)this.ix.push(base+ix.getX(i));
   return this;
 }
 ellipsoid(x:number,y:number,z:number,rx:number,ry:number,rz:number,paint:number,s:Surface='ceramic'){
    const g=new T.SphereGeometry(1,12,8),p=g.attributes.position,u=g.attributes.uv,ix=g.index!,base=this.p.length/3;
    for(let i=0;i<p.count;i++)this.vert(v(x+p.getX(i)*rx,y+p.getY(i)*ry,z+p.getZ(i)*rz),u.getX(i),u.getY(i),paint,s);
    for(let i=0;i<ix.count;i++)this.ix.push(base+ix.getX(i));g.dispose();return this;
 }
 ring(axis:Axis,center:T.Vector3,width:number,radius:number,paint:number,s:Surface='alloy'){
   const p=axis==='y'?[center.y,center.x,-center.z]:axis==='z'?[center.z,center.x,center.y]:[center.x,center.y,center.z];
   return this.loft(axis,[st(p[0]-width*.5,radius*.86,radius*.86,p[1],p[2]),st(p[0]-width*.28,radius,radius,p[1],p[2]),st(p[0]+width*.28,radius,radius,p[1],p[2]),st(p[0]+width*.5,radius*.86,radius*.86,p[1],p[2])],paint,s,true,true);
 }
 /** Convex beveled armor plate on the dorsal or ventral skin. True gaps
  * between these authored outlines reveal recessed graphite substrata. */
 plate(outline:readonly [number,number][],y:number,h:number,paint:number,s:Surface='ceramic'){
   const n=outline.length,sum=outline.reduce((q,p,i)=>q+p[0]*outline[(i+1)%n][1]-outline[(i+1)%n][0]*p[1],0),o=sum>0?[...outline].reverse():[...outline];
   const center=o.reduce((p,q)=>p.add(v(q[0],0,q[1])),v()).multiplyScalar(1/n);
   const rings=[[-h,.91],[-h*.32,1],[h*.55,1],[h,.91]].map(([yy,ss])=>o.map(([x,z])=>v(center.x+(x-center.x)*ss,y+yy,center.z+(z-center.z)*ss)));
   for(let j=0;j<3;j++)for(let k=0;k<n;k++){const l=(k+1)%n,a=this.vert(rings[j][k],k/n,j/3,paint,s),b=this.vert(rings[j][l],(k+1)/n,j/3,paint,s),c=this.vert(rings[j+1][l],(k+1)/n,(j+1)/3,paint,s),d=this.vert(rings[j+1][k],k/n,(j+1)/3,paint,s);this.quad(a,b,c,d);}
   for(const j of [0,3]){const base=this.p.length/3;for(let k=0;k<n;k++)this.vert(rings[j][k],.5+.45*Math.cos(k*TAU/n),.5+.45*Math.sin(k*TAU/n),paint,s);for(let k=1;k<n-1;k++)if(j===0)this.ix.push(base,base+k+1,base+k);else this.ix.push(base,base+k,base+k+1);}
   return this;
 }
 /** Hollow ornamental optic collar. Its open bore is geometry, not a dark decal. */
 collar(center:T.Vector3,axis:Axis,rx:number,ry:number,depth:number,paint:number,s:Surface='alloy',n=20){
   const rings=[[-.5,.72],[-.5,1],[.15,1.06],[.5,.94],[.5,.76],[-.25,.70]];
   const r=rings.map(([z,f])=>Array.from({length:n},(_,i)=>{const t=i*TAU/n,x=Math.cos(t)*rx*f,y=Math.sin(t)*ry*f;return (axis==='x'?v(depth*z,y,-x):axis==='y'?v(x,depth*z,-y):v(x,y,depth*z)).add(center);}));
   for(let j=0;j<r.length;j++){const k=(j+1)%r.length;for(let i=0;i<n;i++){const l=(i+1)%n;
     const a=this.vert(r[j][i],i/n,j/r.length,paint,s),b=this.vert(r[j][l],(i+1)/n,j/r.length,paint,s),c=this.vert(r[k][l],(i+1)/n,k/r.length,paint,s),d=this.vert(r[k][i],i/n,k/r.length,paint,s);this.quad(a,b,c,d);}}
   return this;
 }
 finish(){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));g.setIndex(this.ix);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();return g;
 }
}
let maps:ReturnType<typeof createSurfaceMaps>|undefined;
function createSurfaceMaps(){
 const w=256,h=64,b=new Uint8Array(w*h*4),r=new Uint8Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const k=Math.floor(x/64),u=(x%64)/64,t=y/64,p=(y*w+x)*4,noise=Math.sin(127.1*x+311.7*y)*43758.5453,n=noise-Math.floor(noise);
   const wear=k===0?.80+.07*Math.sin(u*TAU*15)*Math.cos(t*TAU*19):k===1?.92+.04*n+.026*Math.cos(u*TAU*7):k===2?.91+.05*Math.cos(t*TAU*25)+.035*n:.73+.09*Math.cos(u*TAU*8)+.06*n;
   b[p]=b[p+1]=b[p+2]=Math.round(clamp(wear,.55,1)*255);b[p+3]=255;
   r[p]=255;r[p+1]=Math.round(clamp([.79,.58,.35,.82][k]+(n-.5)*.065,0,1)*255);r[p+2]=Math.round([.03,.26,.83,.02][k]*255);r[p+3]=255;
 }
 const diffuse=new T.DataTexture(b,w,h,T.RGBAFormat),orm=new T.DataTexture(r,w,h,T.RGBAFormat);
 diffuse.colorSpace=T.SRGBColorSpace;orm.colorSpace=T.NoColorSpace;
 for(const t of [diffuse,orm]){t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;}
 return {diffuse,orm};
}
let flightMaps:ReturnType<typeof createFlightSurfaceMaps>|undefined;
function createFlightSurfaceMaps(){
  const w=512,h=128,base=new Uint8Array(w*h*4),orm=new Uint8Array(w*h*4),normal=new Uint8Array(w*h*4),height=new Float32Array(w*h);
  const sample=(x:number,y:number)=>{const z=Math.sin(127.1*x+311.7*y)*43758.5453;return z-Math.floor(z);};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const k=Math.floor(x/128),u=(x%128)/128,v=y/h,p=(y*w+x)*4,n=sample(x,y);
   // Original procedural coating, brushed alloy and elastomer microstructure.
   // Deliberately restrained: relief belongs to the explicit large panel geometry.
   const grain=k===2?.55*Math.sin(y*.89)+.2*Math.sin(y*2.3+x*.035):k===1?.16*Math.sin(x*.75)*Math.sin(y*.88):.28*Math.sin(x*.72)*Math.sin(y*.83);
   const scratch=k===2&&Math.sin(y*.315+x*.021)>.985?.075:k===1&&Math.sin(x*1.91+y*.12)>.996?.035:0;
   height[y*w+x]=.16*(n-.5)+grain+scratch;
   const tint=clamp([.79,.91,.91,.75][k]+(n-.5)*.052+grain*.042+scratch,.62,1);
   base[p]=Math.round(tint*255);base[p+1]=Math.round(tint*255);base[p+2]=Math.round(tint*255);base[p+3]=255;
   orm[p]=255;orm[p+1]=Math.round(clamp([.85,.48,.28,.77][k]+(n-.5)*.10+grain*.055,0,1)*255);orm[p+2]=Math.round([.025,.30,.85,.04][k]*255);orm[p+3]=255;
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=Math.floor(x/128)*128,l=Math.max(k,x-1),r=Math.min(k+127,x+1),d=Math.max(0,y-1),u=Math.min(h-1,y+1),p=(y*w+x)*4;
    const nx=-(height[y*w+r]-height[y*w+l])*.23,ny=-(height[u*w+x]-height[d*w+x])*.23,len=Math.hypot(nx,ny,1);
    normal[p]=Math.round((nx/len*.5+.5)*255);normal[p+1]=Math.round((ny/len*.5+.5)*255);normal[p+2]=Math.round((1/len*.5+.5)*255);normal[p+3]=255;
  }
  const tex=(b:Uint8Array,srgb=false)=>{const t=new T.DataTexture(b,w,h,T.RGBAFormat);t.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;};
  return {diffuse:tex(base,true),orm:tex(orm),normal:tex(normal)};
}
function pivot(parent:T.Object3D,name:string,x=0,y=0,z=0){const o=new T.Group();o.name=name;o.position.set(x,y,z);parent.add(o);return o;}
function atelier(parent:T.Object3D,kind:PatrolEnemyKind,index:number){
 const root=pivot(parent,'DOMINION / '+kind+' / '+index),flight=kind==='heavyDrone'||kind==='gunship'||kind==='tank',assets=flight?(flightMaps??=createFlightSurfaceMaps()):(maps??=createSurfaceMaps()),geometries:T.BufferGeometry[]=[];
 const armor=new T.MeshStandardMaterial({name:kind+' original PBR surface',map:assets.diffuse,metalnessMap:assets.orm,roughnessMap:assets.orm,color:0xffffff,vertexColors:true,metalness:1,roughness:1});
 if(flight){armor.normalMap=flightMaps!.normal;armor.normalScale.set(.45,.45);}
 const lamp=new T.MeshBasicMaterial({name:kind+' optic and status',vertexColors:true,color:0xffffff,toneMapped:false});
 const pulse=new T.MeshBasicMaterial({name:kind+' arcane focus',vertexColors:true,color:0xffffff,toneMapped:false});
 function mesh(owner:T.Object3D,name:string,b:MeshArt,mat=armor as T.Material){if(b.empty)return;const g=b.finish();geometries.push(g);const m=new T.Mesh(g,mat);m.name=name;m.receiveShadow=mat===armor; m.castShadow=mat===armor&&kind!=='heavyDrone'&&kind!=='gunship';owner.add(m);return m;}
 function dispose(){root.removeFromParent();for(const g of geometries)g.dispose();armor.dispose();lamp.dispose();pulse.dispose();}
 function surface(f:PatrolEnemyFrame,phase:number,fall:number){const health=clamp(f.health,0,1),hit=clamp(f.hit,0,1),soot=1-(1-health)*.53-fall*.18;armor.color.setScalar(Math.max(.19,soot));armor.emissive.setRGB(hit*.82,hit*.14,hit*.035);armor.emissiveIntensity=1;
    lamp.color.setScalar(f.dead?Math.max(0,.16-fall*.20):(f.stasis?.34:1.3+health*.35));pulse.color.setScalar(f.dead?0:f.stasis?.18:.12+4.6*clamp(f.charge,0,1)**2+.07*Math.sin(phase*2.5));}
 return {root,armor,lamp,pulse,mesh,surface,dispose};
}
type Art=ReturnType<typeof atelier>;
type Limb={upper:T.Group;lower:T.Group;foot?:T.Group;lengthA:number;lengthB:number;ankle:number;home:number};
const PALETTE=[0x4e5d60,0x5d6567,0x5a5951,0x535d50];
function humanoid(parent:T.Object3D,index:number,kind:'soldier'|'robot'){
 const a=atelier(parent,kind,index),isRobot=kind==='robot',model=pivot(a.root,'Body assembly'),hipY=isRobot?1.18:.96,hip=pivot(model,'Pelvis / gait',0,hipY),body=pivot(hip,'Torso and head');
 const paint=isRobot?0x78858b:PALETTE[index%PALETTE.length],mark=isRobot?0xb79968:0x9c7448,bodyMesh=new MeshArt();
 if(isRobot){
   bodyMesh.loft('y',[st(-.12,.25,.19),st(-.07,.33,.24),st(.12,.29,.20),st(.29,.22,.18)],dark,'alloy')
    .loft('y',[st(.16,.15,.12),st(.25,.21,.16),st(.37,.26,.18)],joint,'rubber',true,true)
    .loft('y',[st(.32,.22,.19),st(.41,.36,.24),st(.77,.39,.25),st(.91,.23,.17)],paint,'alloy');
   for(const s of [-1,1]){bodyMesh.shell(.21*s,.63,.219,.162,.22,.07,paint,'ceramic',.42).shell(.27*s,.40,.176,.095,.093,.06,trim,'alloy').shell(.265*s,.81,-.19,.10,.16,.085,dark,'alloy');}
   bodyMesh.shell(0,.62,.26,.145,.20,.056,dark,'rubber',.48).ring('z',v(0,.61,.309),.06,.127,bronze);
   bodyMesh.loft('y',[st(.85,.126,.11),st(.90,.151,.13),st(.96,.102,.098)],joint,'alloy',true,true);
 }else{
   bodyMesh.loft('y',[st(-.13,.14,.105),st(-.02,.205,.144),st(.19,.192,.133),st(.38,.267,.142),st(.55,.235,.124),st(.65,.135,.10)],dark,'cloth',true,true)
     .loft('y',[st(.055,.176,.151),st(.078,.195,.162),st(.135,.198,.157),st(.155,.176,.147)],joint,'rubber');
   for(let k=0;k<3;k++)bodyMesh.shell(0,.18+.052*k,.144,.168+.013*k,.035,.042,k%2?paint:moss,'ceramic',.19);
   for(const s of [-1,1]){
     bodyMesh.shell(.117*s,.45,.134,.122,.15,.067,paint,'ceramic',.36).shell(.185*s,.345,.079,.06,.10,.078,black,'cloth')
      .shell(.138*s,.535,-.142,.11,.15,.065,dark,'ceramic').shell(.167*s,.09,.078,.075,.082,.072,moss,'cloth');
     for(let k=0;k<3;k++)bodyMesh.shell(.135*s,.40+.045*k,.199,.068,.015,.009,joint,'rubber',.22);
   }
   bodyMesh.shell(0,.405,.204,.026,.10,.016,mark,'alloy').shell(0,.51,-.165,.205,.135,.052,paint,'ceramic');
   bodyMesh.ring('y',v(0,.65,0),.10,.093,dark,'rubber');
 }
 a.mesh(body,'Articulated body armor and fabric',bodyMesh);
 const torsoLamp=new MeshArt();
 torsoLamp.shell(0,isRobot?.61:.47,isRobot?.345:.222,isRobot?.085:.028,isRobot?.10:.016,.012,isRobot?amber:cyan,'alloy');
 a.mesh(body,'Power/status signature',torsoLamp,a.lamp);
 const head=pivot(body,'Helmet / sensor articulation',0,isRobot?.91:.715);
 const h=new MeshArt();
 if(isRobot){h.loft('y',[st(-.085,.125,.135),st(-.035,.172,.173),st(.125,.185,.17),st(.238,.135,.14),st(.28,.070,.07)],paint,'alloy').shell(0,.07,.166,.182,.105,.04,dark,'ceramic',.43);
  for(const s of [-1,1])h.ring('x',v(s*.16,.085,0),.075,.068,trim).shell(.165*s,.17,-.035,.045,.075,.083,dark,'ceramic');}
 else{h.loft('y',[st(-.077,.092,.084),st(-.02,.126,.121),st(.10,.142,.133),st(.185,.107,.103),st(.218,.052,.056)],paint,'ceramic',true,true)
  .shell(0,.006,.115,.103,.075,.038,dark,'rubber',.38).shell(0,.093,.120,.138,.061,.044,joint,'ceramic',.43);
  for(const s of [-1,1])h.shell(s*.132,.035,-.005,.025,.062,.073,dark,'rubber').shell(s*.121,-.037,.073,.035,.047,.053,moss,'ceramic');}
 a.mesh(head,'Sculpted sealed helmet',h);
 const optic=new MeshArt();
 if(isRobot){optic.ellipsoid(0,.072,.213,.08,.045,.014,amber).shell(-.12,.078,.208,.025,.018,.01,red,'alloy').shell(.12,.078,.208,.025,.018,.01,red,'alloy');}
 else optic.loft('x',[st(-.091,.015,.015,.101,.164),st(-.04,.020,.014,.103,.177),st(.04,.020,.014,.103,.177),st(.091,.015,.015,.101,.164)],0x9ccdef,'alloy');
 a.mesh(head,'Recessed visor or optic',optic,a.lamp);
 const legs:Limb[]=[],arms:Limb[]=[];
 const L1=isRobot?.53:.415,L2=isRobot?.49:.408,ankle=isRobot?.17:.135;
 for(const side of [-1,1]){
  const x=side*(isRobot?.217:.139),upper=pivot(hip,'Hip '+side,x,0,0),lower=pivot(upper,'Knee '+side,0,-L1),foot=pivot(lower,'Ankle '+side,0,-L2);
  const thigh=new MeshArt(),shin=new MeshArt(),boot=new MeshArt();
  if(isRobot){
    thigh.ring('x',v(0,-.035,0),.26,.136,trim).loft('y',[st(-L1+.065,.093,.103),st(-L1+.135,.149,.132),st(-.16,.154,.147),st(-.07,.118,.10)],paint,'alloy')
       .shell(0,-.23,.13,.125,.19,.042,paint,'ceramic').shell(side*.115,-.23,-.01,.076,.13,.089,joint,'alloy');
    shin.ring('x',v(0,0,0),.23,.125,joint).shell(0,-.035,.12,.142,.115,.073,paint,'ceramic')
       .loft('y',[st(-L2+.055,.093,.115),st(-L2+.12,.125,.125),st(-.14,.139,.125),st(-.08,.099,.084)],paint,'alloy')
       .shell(0,-.235,.108,.104,.18,.061,trim,'ceramic').shell(side*.106,-.24,-.07,.045,.16,.07,dark,'alloy');
    boot.loft('z',[st(-.17,.112,.065,0,-.067),st(-.11,.14,.085,0,-.068),st(.11,.154,.089,0,-.07),st(.26,.12,.06,0,-.104)],paint,'alloy').shell(0,-.12,.035,.158,.04,.225,dark,'rubber');
    for(const xx of [-.085,.085])boot.shell(xx,-.075,.247,.062,.028,.067,trim,'alloy');
  }else{
    thigh.loft('y',[st(-L1,.08,.086),st(-.23,.099,.111),st(-.055,.112,.125),st(.035,.105,.111)],dark,'cloth',true,true).shell(0,-.19,.095,.088,.144,.035,paint,'ceramic',.36).shell(side*.087,-.12,.016,.055,.09,.065,moss,'cloth');
    shin.loft('y',[st(-L2+.02,.065,.076),st(-.19,.081,.095),st(-.05,.092,.098),st(.065,.075,.071)],dark,'cloth',true,true)
      .shell(0,-.03,.091,.097,.084,.042,paint,'ceramic',.4).shell(0,-.21,.099,.071,.135,.027,paint,'ceramic');
    boot.loft('z',[st(-.10,.071,.055,0,-.065),st(-.01,.085,.077,0,-.048),st(.145,.093,.049,0,-.080),st(.195,.072,.033,0,-.105)],dark,'ceramic')
      .shell(0,-.112,.049,.092,.023,.163,black,'rubber');
    for(let k=0;k<3;k++)boot.shell(0,-.022,-.005+k*.038,.059,.009,.018,joint,'rubber');
  }
  a.mesh(upper,'Thigh layered plate',thigh);a.mesh(lower,'Knee hinge and shin guard',shin);a.mesh(foot,'Articulated heel / boot',boot);
  legs.push({upper,lower,foot,lengthA:L1,lengthB:L2,ankle,home:side});
  const sh=pivot(body,'Shoulder '+side,side*(isRobot?.39:.27),isRobot?.79:.53,0),el=pivot(sh,'Elbow '+side,0,-(isRobot?.40:.30)),lengthB=isRobot?.345:.274;
  const u=new MeshArt(),l=new MeshArt();
  if(isRobot){u.ring('x',v(0,0,0),.26,.155,trim).shell(side*.06,.02,0,.177,.13,.153,paint,'alloy',.4)
       .loft('y',[st(-.33,.092,.087),st(-.23,.125,.106),st(-.09,.153,.137)],paint,'alloy');
    l.ring('x',v(0,0,0),.19,.098,trim).loft('y',[st(-lengthB,.088,.10),st(-.26,.136,.122),st(-.095,.147,.132),st(-.03,.11,.1)],paint,'alloy').shell(0,-.19,.11,.113,.12,.041,dark,'ceramic').ellipsoid(0,-lengthB-.045,0,.085,.073,.08,lightMetal,'alloy');
  }else{u.loft('y',[st(-.29,.061,.069),st(-.18,.083,.083),st(-.05,.095,.091),st(.034,.075,.077)],dark,'cloth',true,true).shell(side*.045,-.017,.0,.11,.097,.105,paint,'ceramic',.42);
    l.loft('y',[st(-lengthB,.054,.062),st(-.17,.070,.076),st(-.045,.076,.076),st(.037,.061,.066)],dark,'cloth',true,true).shell(0,-.135,.064,.068,.126,.028,paint,'ceramic').ellipsoid(0,-lengthB-.032,0,.059,.067,.047,black,'cloth')
      .shell(side*.047,-lengthB-.015,.024,.026,.042,.024,dark,'rubber');
  }
  // Solely a fictional arcane bracer; wrist emitter is the gameplay VFX origin.
  if(side>0){l.shell(0,-lengthB+.02,.075,isRobot?.105:.068,isRobot?.075:.06,isRobot?.058:.037,trim,'alloy',.45);}
  a.mesh(sh,'Shoulder plate and upper arm',u);a.mesh(el,'Forearm and closed manipulator',l);
  if(side>0){const gl=new MeshArt().shell(0,-lengthB+.02,.12,isRobot?.072:.045,isRobot?.053:.037,.014,isRobot?amber:cyan,'alloy');a.mesh(el,'Arcane wrist source',gl,a.pulse);}
  arms.push({upper:sh,lower:el,lengthA:isRobot?.40:.30,lengthB,ankle:0,home:side});
 }
 return animateGround(a,model,hip,body,head,legs,arms,hipY,isRobot?1.0:.80,isRobot?.13:.11,index,false);
}
function animateGround(a:Art,model:T.Group,hip:T.Group,body:T.Group,head:T.Group,legs:Limb[],arms:Limb[],hipY:number,stride:number,lift:number,index:number,mech:boolean){
 let phase=index*.65,fall=0,gait=0,brace=0,exposed=0;const prior=new Map<Limb,number>(),steps:T.Vector3[]=[];
 const aim=arms[1].lower,socket=pivot(aim,'Arcane VFX origin',0,-arms[1].lengthB+.01,mech?.40:.14);
 function update(dt:number,f:PatrolEnemyFrame){
   if(f.stasis&&!f.dead){steps.length=0;return;}if(dt===0&&!f.dead&&(f.speed??0)===0&&!f.moving){phase=index*.65;gait=brace=exposed=fall=0;prior.clear();steps.length=0;}const step=clamp(dt,0,.1),move=clamp(f.speed!==undefined?f.speed/(mech?3.5:4.6):f.moving===false?0:f.thrust,0,1);
   fall=f.dead?Math.min(1,fall+step*1.8):0;gait+=((f.dead?0:move)-gait)*(1-Math.exp(-step*10));phase+=step*gait*(mech?1.02:1.72);brace+=((f.stomp&&!f.dead?1:0)-brace)*(1-Math.exp(-step*8));exposed+=((f.exposed&&!f.dead?1:0)-exposed)*(1-Math.exp(-step*8));if(f.dead)steps.length=0;
   const charge=f.dead?0:clamp(f.charge,0,1),walkStride=stride*gait;
   const bob=gait*(mech?.043:.026)*(1-Math.cos(phase*TAU*2))-.012*Math.sin(phase*TAU);
   hip.position.y=hipY+bob-gait*(mech?.16:.105)-brace*(mech?.22:.09);body.rotation.y=Math.sin(phase*TAU)*.10*gait;body.rotation.x=-gait*.045+brace*.15;body.rotation.z=Math.cos(phase*TAU)*.035*gait;
   for(const leg of legs){
      const p=(phase+(leg.home>0?.5:0))%1,stance=p<.62,sw=stance?0:(p-.62)/.38,z=stance?( .5-p/.62)*walkStride:(-.5+T.MathUtils.smoothstep(sw,0,1))*walkStride;
      const ankleY=leg.ankle+(stance?0:Math.sin(Math.PI*sw)*lift*gait),dy=hip.position.y-ankleY;
      const d=Math.min(leg.lengthA+leg.lengthB-.001,Math.max(Math.abs(leg.lengthA-leg.lengthB)+.001,Math.hypot(dy,z)));
      const bend=Math.acos(clamp((d*d-leg.lengthA**2-leg.lengthB**2)/(2*leg.lengthA*leg.lengthB),-1,1));
      const theta=Math.atan2(-z,dy)-Math.atan2(leg.lengthB*Math.sin(bend),leg.lengthA+leg.lengthB*Math.cos(bend));
      leg.upper.rotation.x=theta;leg.lower.rotation.x=bend;leg.foot!.rotation.x=-(theta+bend);
      const old=prior.get(leg);prior.set(leg,p);if(!f.dead&&gait>.25&&old!==undefined&&p<old&&stance){leg.foot!.updateWorldMatrix(true,false);steps.push(v(0,-leg.ankle,.02).applyMatrix4(leg.foot!.matrixWorld));if(steps.length>2)steps.shift();}
   }
   for(const arm of arms){const swing=Math.sin(phase*TAU+(arm.home>0?Math.PI:0))*.38*gait;
     if(arm.home>0){arm.upper.rotation.x=swing*(1-charge)+(-.15-1.32*charge-clamp(f.pitch,-.8,.9)*charge);arm.lower.rotation.x=-.10+.32*charge;arm.upper.rotation.z=-.07-.05*charge;}
     else{arm.upper.rotation.x=swing+.16*charge;arm.lower.rotation.x=-.24;arm.upper.rotation.z=.07+.08*charge;}}
   head.rotation.x=clamp(-f.pitch*.28,-.19,.22)*(charge+.2);head.rotation.y=Math.sin(phase*TAU*.27)*.11*(1-charge)*(1-gait);
   model.position.y=(mech?.88:.28)*T.MathUtils.smoothstep(fall,0,1);
   model.rotation.x=-1.40*T.MathUtils.smoothstep(fall,0,1);model.rotation.z=fall*.11*Math.sign(index%2-.5);
   a.surface(f,phase,fall);if(f.exposed&&!f.dead)a.lamp.color.multiplyScalar(1+.55*exposed);if(f.stomp&&!f.dead)a.pulse.color.multiplyScalar(1+.55*brace);
 }
 return {root:a.root,update,stepContact(out:T.Vector3){const p=steps.shift();if(!p)return false;out.copy(p);return true;},muzzle(out:T.Vector3){socket.updateWorldMatrix(true,false);return socket.getWorldPosition(out);},dispose:a.dispose};
}
function juggernaut(parent:T.Object3D,index:number){
 const a=atelier(parent,'mech',index),model=pivot(a.root,'Juggernaut assembly'),hipY=2.30,hip=pivot(model,'Industrial pelvis',0,hipY),body=pivot(hip,'Heavy torso'),paint=0x5d4d3d,plate=0x929382;
 const hull=new MeshArt();
 hull.loft('y',[st(-.22,.53,.41),st(.03,.87,.49),st(.37,.92,.45),st(.52,.58,.39)],dark,'alloy')
  .loft('y',[st(.40,.60,.43),st(.60,1.03,.61,.0,0,.4),st(1.44,1.10,.70,0,0,.42),st(1.81,.70,.55,0,0,.42),st(2.0,.41,.35)],paint,'alloy');
 for(const s of [-1,1]){
   hull.loft('y',[st(.67,.31,.26,s*.68,-.28),st(.86,.39,.28,s*.76,-.38),st(1.48,.48,.30,s*.83,-.39),st(1.63,.29,.22,s*.76,-.38)],plate,'ceramic')
    .shell(s*.74,1.12,-.54,.44,.54,.12,dark,'alloy').shell(s*.80,1.50,.40,.25,.29,.36,paint,'alloy');
   for(let i=0;i<4;i++)hull.shell(s*.78,.78+i*.16,.706,.18,.035,.018,dark,'rubber');
   hull.ring('z',v(s*.59,.70,.48),.16,.25,trim);
   for(let n=0;n<3;n++)hull.shell(s*.47,.63+n*.16,-.57,.18,.04,.03,trim,'alloy');
 }
 hull.shell(0,1.14,.66,.48,.52,.17,paint,'ceramic',.48).shell(0,1.29,.83,.38,.24,.075,dark,'rubber',.39)
   .shell(0,.82,.81,.23,.25,.083,plate,'alloy',.39).ring('z',v(0,.83,.889),.12,.23,joint);
 // Tall, asymmetric dorsal power-cowl silhouette, not a scaled human.
 hull.loft('y',[st(1.62,.17,.18,-.61,.22),st(1.75,.24,.21,-.65,.22),st(2.14,.23,.18,-.53,.22),st(2.32,.13,.13,-.47,.17)],plate,'alloy');
 hull.loft('y',[st(1.74,.31,.23,.42,.22),st(1.96,.34,.25,.4,.26),st(2.14,.20,.18,.39,.24)],trim,'ceramic');
 a.mesh(body,'Heavy cast torso, radiator panels and dorsal armor',hull);
 const windows=new MeshArt().shell(0,1.31,.916,.30,.14,.045,amber,'alloy',.35).ellipsoid(0,.84,.965,.15,.15,.045,red);
 for(const s of [-1,1])windows.shell(.64*s,1.54,.68,.14,.055,.018,amber,'alloy');
 a.mesh(body,'Juggernaut broad signature',windows,a.lamp);
 const head=pivot(body,'Sensor tower',0,2.13,.04),headShell=new MeshArt().loft('y',[st(0,.20,.18),st(.10,.29,.23),st(.39,.25,.198),st(.47,.15,.13)],plate,'alloy').shell(0,.18,.22,.31,.125,.065,dark,'rubber',.38);
 a.mesh(head,'Armored sensor crest',headShell);a.mesh(head,'Recessed red crest',new MeshArt().shell(0,.177,.286,.21,.055,.027,red,'alloy'),a.lamp);
 const legs:Limb[]=[],arms:Limb[]=[],L1=1.08,L2=.93,ankle=.38;
 for(const side of [-1,1]){
   const u=pivot(hip,'Mass-bearing hip '+side,side*.62,0),l=pivot(u,'Load knee '+side,0,-L1),f=pivot(l,'Broad foot '+side,0,-L2);
   const g=new MeshArt().ring('x',v(0,-.13,0),.61,.35,joint)
    .loft('y',[st(-L1+.12,.27,.27),st(-L1+.23,.39,.39),st(-.43,.43,.39),st(-.17,.27,.28)],paint,'alloy').shell(0,-.55,.29,.35,.40,.11,plate,'ceramic',.40);
   g.shell(side*.30,-.61,-.09,.22,.27,.27,trim,'alloy');
   const sh=new MeshArt().ring('x',v(0,0,0),.68,.34,trim).shell(0,-.08,.30,.39,.25,.15,plate,'ceramic',.42)
    .loft('y',[st(-L2+.10,.23,.26),st(-L2+.21,.40,.39),st(-.28,.45,.39),st(-.13,.28,.27)],paint,'alloy').shell(0,-.45,.34,.33,.38,.10,paint,'ceramic');
   for(let i=0;i<3;i++)sh.shell(side*.31,-.36-i*.13,-.05,.08,.03,.24,dark,'rubber');
   const boot=new MeshArt().loft('z',[st(-.43,.26,.13,0,-.20),st(-.30,.37,.18,0,-.18),st(.24,.48,.20,0,-.18),st(.58,.37,.10,0,-.27)],plate,'alloy').shell(0,-.32,.08,.49,.055,.56,dark,'rubber',.26);
   for(const toe of [-.28,0,.28])boot.loft('z',[st(.29,.112,.092,toe,-.19),st(.51,.125,.082,toe,-.24),st(.68,.087,.055,toe,-.29)],paint,'alloy');
   a.mesh(u,'Juggernaut thigh cast',g);a.mesh(l,'Load leg and knee housing',sh);a.mesh(f,'Three-lobed heavy boot',boot);
   legs.push({upper:u,lower:l,foot:f,lengthA:L1,lengthB:L2,ankle,home:side});
   const shoulder=pivot(body,'Shoulder nacelle '+side,side*1.02,1.48,0),elbow=pivot(shoulder,'Elbow articulation '+side,0,-.83),lengthB=.77;
   const uArm=new MeshArt().ring('x',v(side*.02,0,0),.48,.38,joint).loft('y',[st(-.22,.27,.32),st(-.08,.46,.46),st(.13,.48,.44),st(.25,.30,.31)],plate,'ceramic').loft('y',[st(-.77,.20,.25),st(-.63,.29,.32),st(-.30,.33,.37),st(-.20,.23,.25)],paint,'alloy');
   const gauntlet=new MeshArt().ring('x',v(0,0,0),.48,.25,trim).loft('y',[st(-lengthB,.22,.24),st(-lengthB+.15,.39,.37),st(-.28,.42,.41),st(-.10,.29,.30)],paint,'alloy').shell(0,-.44,.29,.30,.34,.14,plate,'ceramic',.43)
     .shell(0,-lengthB-.05,0,.28,.18,.25,dark,'alloy',.44);
   if(side>0)gauntlet.ring('z',v(0,-lengthB+.015,.32),.16,.25,bronze);
   a.mesh(shoulder,'Juggernaut shoulder and cast arm',uArm);a.mesh(elbow,'Industrial gauntlet',gauntlet);
   if(side>0)a.mesh(elbow,'Arcane bracer field',new MeshArt().shell(0,-lengthB+.015,.416,.16,.13,.03,amber,'alloy',.44),a.pulse);
   arms.push({upper:shoulder,lower:elbow,lengthA:.83,lengthB,ankle:0,home:side});
 }
 return animateGround(a,model,hip,body,head,legs,arms,hipY,1.55,.22,index,true);
}
/** Basilisk. Segmented basal armor, a floating gimbal and an opening
 * energy iris. The chassis root rests on the road and all query hulls
 * use the same articulated components as the visible model. */
function basilisk(parent:T.Object3D,index:number){
 const a=atelier(parent,'tank',index),chassis=pivot(a.root,'Basilisk • road carriage'),upper=pivot(chassis,'Floating mantlet',0,1.28,.08);
 const emitter=pivot(upper,'Caged prism',0,.31,.57),socket=pivot(emitter,'Arc focus',0,0,1.19);
 const graphite=0x262f32,slate=0x58615b,ash=0x88918a,edge=0xa69a7e,copper=0xc56e39;
 const hull=new MeshArt(),motors=new MeshArt(),cast=new MeshArt(),details=new MeshArt();
 const hitVolumes:{node:T.Object3D;box:T.Box3}[]=[];
 function solid(node:T.Object3D,name:string,data:MeshArt){
   const m=a.mesh(node,name,data);if(!m)return;m.geometry.computeBoundingBox();hitVolumes.push({node:m,box:m.geometry.boundingBox!});
 }
 hull.loft('z',[st(-2.3,.94,.24,0,.82),st(-1.84,1.26,.45,0,.8),st(.8,1.28,.51,0,.79),
   st(1.68,1.20,.36,0,.72,.25,slate),st(2.16,.78,.17,0,.61,.27,graphite)],graphite,'alloy');
 hull.plate([[-1.26,-1.86],[-.84,-2.24],[.84,-2.24],[1.26,-1.83],[1.32,.77],[.89,1.74],[0,1.97],[-.89,1.74],[-1.32,.77]],1.13,.07,slate);
 hull.collar(v(0,1.31,.04),'y',1,.93,.2,trim);
 for(let i=0;i<9;i++)hull.inlay(0,1.235,-2.05+i*.104,.73,.027,.028,i%2?dark:trim,'alloy');
 solid(chassis,'Chamfered bridge and rear cooling deck',hull);
 const tracks:T.Group[]=[],valves:T.Group[]=[];
 for(const s of [-1,1]){
   const guard=new MeshArt(),link=new MeshArt(),well=new MeshArt(),plow=new MeshArt();
   const x=1.32*s,rail=pivot(chassis,'Induction track '+s,x,0,0);tracks.push(rail);
   well.loft('z',[st(-2.36,.275,.20,x,.53),st(-1.84,.425,.49,x,.50),st(1.80,.425,.49,x,.50),st(2.34,.32,.24,x,.59)],black,'rubber');
   for(let j=0;j<7;j++){
     const z=-1.80+j*.60;
     well.collar(v(1.747*s,.455,z),'x',.27,.265,.084,j===0||j===6?bronze:joint,'alloy',12);
     well.inlay(1.792*s,.455,z,.042,.095,.095,trim,'alloy');
   }
   solid(chassis,'Recessed drive skirt '+s,well);
   for(let j=0;j<18;j++){
     const z=-1.79+j*.20;link.inlay(.36*s,.113,z,.099,.103,.084,j%2?dark:joint,'rubber');
     link.inlay(.432*s,.158,z,.041,.033,.058,trim,'alloy');
   }
   a.mesh(rail,'Moving return links',link);
   guard.loft('z',[st(-2.49,.28,.12,x,1.04),st(-1.95,.48,.27,x,1.07),st(.95,.50,.32,x,1.06),st(2.02,.455,.24,x,.98),st(2.47,.33,.12,x,.84)],slate);
   for(let j=0;j<6;j++){
     const z=-1.84+j*.692;
     guard.shell(1.745*s,.937,z,.115,.263,.317,j===4?edge:j%2?slate:0x46504c,'alloy');
     guard.inlay(1.855*s,.956,z,.026,.026,.215,graphite,'rubber');
     guard.shell(x,1.355,z,.31,.052,.31,j<2?graphite:slate,'alloy');
     guard.inlay(1.598*s,1.423,z,.044,.034,.23,ash,'alloy');
     for(const k of [-1,1])guard.inlay(1.868*s,1.045,z+k*.18,.014,.019,.02,edge,'alloy');
   }
   guard.shell(x,.914,2.296,.33,.095,.16,dark,'rubber');
   details.shell(x,.94,2.445,.215,.04,.024,0xffd9a1,'alloy');
   details.shell(1.84*s,.81,1.86,.028,.037,.175,amber,'alloy');
   for(let i=0;i<3;i++)details.shell(x+i*.125*s,.98,-2.40,.033,.082,.021,red,'alloy');
   solid(chassis,'Separated layered graphite skirts '+s,guard);
   plow.loft('z',[st(1.07,.33,.16,.58*s,1.27),st(1.56,.40,.17,.58*s,1.12),st(2.15,.29,.11,.46*s,.89)],ash);
   plow.shell(.56*s,1.19,1.564,.32,.03,.05,copper,'alloy');
   solid(chassis,'Sloped cheek '+s,plow);
   const door=pivot(upper,'Venting armor '+s,.74*s,.12,-.05);valves.push(door);
   const fin=new MeshArt();
   fin.loft('z',[st(-1.22,.18,.13,.17*s,.21),st(-.82,.32,.30,.22*s,.23),st(.31,.33,.31,.2*s,.2),st(.96,.16,.17,0,.17)],slate);
   fin.shell(.22*s,.555,-.25,.23,.035,.5,graphite);
   for(let k=0;k<7;k++)fin.shell(.23*s,.60,-.685+k*.142,.177,.025,.028,ash,'alloy');
   fin.shell(.53*s,.33,-.23,.026,.08,.12,copper);
   solid(door,'Hinged shoulder armor '+s,fin);
   cast.loft('z',[st(.08,.125,.175,.36*s,0),st(.42,.134,.16,.38*s,0),st(1.11,.058,.101,.23*s,0)],trim,'alloy');
 }
 a.mesh(chassis,'Paired driving optics',details,a.lamp);
 motors.loft('z',[st(-1.33,.53,.18,0,.29),st(-.81,.86,.39,0,.31),st(.42,.80,.36,0,.33),st(1.1,.55,.22,0,.28)],graphite,'alloy');
 motors.collar(v(0,.677,-.20),'y',.59,.58,.14,ash);
 motors.shell(0,.74,-.28,.44,.096,.44,slate);
 motors.shell(0,.885,-.38,.24,.104,.24,graphite,'alloy');
 solid(upper,'Pivoting prism housing',motors);
 cast.collar(v(0,0,.83),'z',.296,.3,.39,bronze,'alloy',24);
 cast.collar(v(0,0,1.053),'z',.25,.25,.11,lightMetal,'alloy',24);
 solid(emitter,'Folded arc guides',cast);
 const core=new MeshArt().ellipsoid(0,0,1.052,.178,.178,.134,0xffba70,'alloy');
 core.collar(v(0,0,1.079),'z',.235,.235,.04,0xf05020);
 a.mesh(emitter,'Prism lumen',core,a.pulse);
 const vent=new MeshArt();
 for(const s of [-1,1])vent.shell(.78*s,.29,-.12,.078,.224,.57,0xff7837,'alloy');
 const lit=a.mesh(upper,'Exposed load cells',vent,a.pulse)!;
 let t=0,travel=0,iris=0,fall=0,previousCharge=0,kick=0;
 function update(dt:number,f:PatrolEnemyFrame){
   if(f.stasis&&!f.dead)return;const step=clamp(dt,0,.1);
   if(dt===0&&!f.dead)t=travel=iris=fall=kick=0;
   t+=step;travel=(travel+step*Math.abs(f.speed??0))%.2;
   if(previousCharge>.91&&f.charge<.1)kick=1;
   kick*=Math.exp(-step*8);previousCharge=f.charge;
   fall=f.dead?Math.min(1,fall+step*1.9):0;
   iris+=((f.exposed||f.dead?1:f.charge*.37)-iris)*(1-Math.exp(-step*8));
   upper.position.y=1.28-.18*fall-.12*kick+.012*f.thrust*Math.sin(t*22);
   upper.rotation.z=fall*.19;emitter.rotation.x=clamp(-f.pitch,-1.16,.33)+fall*.49;
   tracks[0].position.z=tracks[1].position.z=-travel;
   valves[0].rotation.z=iris*.59;valves[1].rotation.z=-iris*.59;
   lit.visible=iris>.27&&!f.dead;a.surface(f,t,fall);
   if(lit.visible)a.pulse.color.setScalar(Math.max(a.pulse.color.r,iris*2.42));
 }
 return {root:a.root,update,hitVolumes,muzzle(out:T.Vector3){return socket.getWorldPosition(out)},dispose:a.dispose};
}

function aerial(parent:T.Object3D,index:number,kind:'heavyDrone'|'gunship'){
 const a=atelier(parent,kind,index),large=kind==='gunship',body=pivot(a.root,large?'COMMAND // abyssal citadel':'BULWARK // ward construct');
 const graphite=0x26323b,shadow=0x10191f,steel=0x65767d,metal=large?0x384b58:0x59676c,ceramic=large?0x56636a:0x687574,edge=0xa6b2b0,bronze=large?0xa87038:0xa08346;
 const hull=new MeshArt(),lights=new MeshArt(),hitVolumes:{node:T.Object3D;box:T.Box3}[]=[],panels:{p:T.Group;side:number}[]=[];
 const solid=(owner:T.Object3D,name:string,g:MeshArt)=>{const m=a.mesh(owner,name,g);if(m?.geometry.boundingBox)hitVolumes.push({node:m,box:m.geometry.boundingBox.clone()});return m;};
 const sidePlate=(g:MeshArt,s:number,points:readonly [number,number][],y:number,h:number,c:number,surf:Surface='ceramic')=>g.plate(points.map(([x,z])=>[x*s,z]),y,h,c,surf);
 if(large){
   // A layered fictional city-watch cruiser: tapering deep center keel,
   // split paired swept wards, armored cheek galleries and tall dorsal crown.
   // The geometry is purely an original fantasy game silhouette.
   hull.loft('z',[st(-3.14,.38,.34,0,-.01),st(-2.80,.74,.50,0,.01),st(-1.92,1.14,.66,0,.04),st(-.28,1.25,.68,0,.02),st(1.27,.95,.59,0,-.04),st(2.46,.60,.30,0,-.11),st(3.19,.22,.11,0,-.12)],graphite,'alloy')
     .loft('z',[st(-2.92,.36,.22,0,-.47),st(-2.51,.61,.30,0,-.58),st(-.97,.83,.41,0,-.64),st(.96,.70,.40,0,-.67),st(2.39,.39,.23,0,-.43),st(2.95,.15,.09,0,-.24)],shadow,'alloy');
   // Interleaved physical armor panels and thin exposed gasket seams.
   hull.loft('z',[st(-2.78,.65,.39,0,.19,.43),st(-2.44,1.05,.48,0,.26,.43),st(-1.83,1.08,.49,0,.27,.43)],metal,'ceramic')
     .loft('z',[st(-1.77,1.10,.48,0,.26,.43),st(-1.57,1.24,.52,0,.29,.43),st(-.54,1.27,.54,0,.30,.43),st(-.43,1.21,.51,0,.29,.43)],ceramic,'ceramic')
     .loft('z',[st(-.36,1.24,.52,0,.29,.43),st(.00,1.27,.51,0,.29,.43),st(.90,1.12,.47,0,.26,.43),st(1.39,.85,.36,0,.23,.43)],metal,'ceramic')
     .loft('z',[st(1.47,.84,.35,0,.23,.43),st(1.74,.79,.29,0,.18,.43),st(2.59,.55,.16,0,.06,.43),st(3.06,.22,.07,0,-.03,.43)],ceramic,'alloy');
   hull.loft('z',[st(-1.66,.28,.12,0,.80),st(-1.34,.49,.32,0,1.03),st(-.66,.61,.41,0,1.11),st(.05,.46,.31,0,1.05),st(.44,.26,.15,0,.91)],graphite,'alloy')
     .loft('z',[st(-1.22,.36,.15,0,1.37),st(-.84,.46,.22,0,1.33),st(-.18,.40,.16,0,1.38),st(.28,.16,.08,0,1.32)],metal,'ceramic');
   hull.loft('z',[st(-.95,.36,.11,0,.94),st(-.43,.52,.19,0,1.02),st(.30,.49,.18,0,.93),st(.62,.32,.085,0,.82)],shadow,'rubber');
   // Beveled bridge glazing is inset under a distinct armored brow.
   for(const s of [-1,1]){
      hull.loft('z',[st(-.64,.08,.12,s*.41,1.00),st(-.12,.12,.14,s*.44,1.00),st(.31,.09,.11,s*.37,.92),st(.48,.057,.07,s*.31,.86)],0x253d51,'alloy',false);
      for(let k=0;k<3;k++)hull.shell(s*.48,.96,-.42+k*.29,.025,.115,.022,edge,'alloy',.26);
      lights.loft('z',[st(-.61,.031,.026,s*.46,1.096),st(-.14,.045,.025,s*.52,1.09),st(.31,.032,.025,s*.43,1.02)],0xa5c6d9,'alloy');
      hull.loft('z',[st(-1.21,.12,.064,s*.52,.82),st(-.61,.18,.09,s*.91,.81),st(.20,.19,.08,s*.95,.79),st(.66,.11,.045,s*.80,.73)],shadow,'rubber');
      for(let j=0;j<8;j++)hull.shell(s*(.86+.04*Math.sin(j)),.85,-.44+j*.14,.115,.018,.045,steel,'alloy',.35);
      sidePlate(hull,s,[[.49,-1.6],[1.03,-1.58],[1.09,-.59],[.68,-.55]],.826,.027,ceramic);
      sidePlate(hull,s,[[.54,.08],[1.09,.05],[.91,.83],[.63,1.14]],.804,.024,metal);
      // Genuine relief on the underside, visible from a street-level fight.
      hull.loft('z',[st(-1.96,.13,.07,s*.54,-.85),st(-1.40,.19,.14,s*.65,-1.00),st(.44,.18,.14,s*.65,-1.00),st(1.08,.10,.08,s*.48,-.96)],metal,'ceramic');
      for(let k=0;k<5;k++)hull.shell(s*.62,-1.072,-1.17+k*.32,.095,.018,.102,k%2?steel:graphite,'alloy');
      lights.shell(s*.35,-1.041,-.97,.037,.018,.33,0xffa554,'alloy').shell(s*.37,-1.073,.03,.042,.018,.22,red,'alloy');
      const pod=new MeshArt(),podLamp=new MeshArt();
      // Skin wraps the swept, raised cowl; the gap between cowl and core
      // makes distinct side silhouette and depth at three-quarter angles.
      pod.loft('z',[st(-2.82,.26,.27,s*1.95,.10),st(-2.27,.53,.40,s*2.34,.13),st(-1.01,.70,.47,s*2.70,.13),st(.33,.71,.43,s*2.91,.11),st(1.29,.52,.27,s*2.66,.08),st(2.03,.23,.13,s*2.15,.02)],graphite,'alloy')
       .loft('z',[st(-2.56,.25,.22,s*2.03,.32),st(-1.99,.49,.34,s*2.48,.40),st(-1.20,.59,.35,s*2.72,.43),st(-1.06,.59,.32,s*2.74,.43)],metal,'ceramic')
       .loft('z',[st(-1.00,.59,.33,s*2.77,.43),st(-.22,.63,.343,s*2.86,.44),st(.34,.65,.32,s*2.93,.42),st(.44,.58,.28,s*2.89,.37)],ceramic,'ceramic')
       .loft('z',[st(.51,.56,.26,s*2.88,.37),st(1.19,.46,.21,s*2.71,.27),st(1.93,.23,.11,s*2.18,.10)],metal,'alloy');
      // Extended swept mantle with true outline and exposed top facets.
      sidePlate(pod,s,[[1.08,-2.11],[1.76,-2.19],[3.03,-1.45],[3.94,-.51],[3.86,.30],[3.10,1.26],[2.13,1.55],[1.09,.67]],-.13,.117,graphite,'alloy');
      sidePlate(pod,s,[[1.26,-1.89],[1.83,-1.96],[3.07,-1.22],[3.69,-.55],[3.54,-.22],[2.27,-.42],[1.28,-.69]],.008,.055,ceramic);
      sidePlate(pod,s,[[1.34,-.58],[2.31,-.31],[3.54,-.12],[3.77,.16],[3.04,1.17],[2.18,1.43],[1.33,.58]],.012,.056,metal);
      sidePlate(pod,s,[[3.47,-.61],[3.90,-.50],[3.81,.30],[3.34,.77],[3.48,.12]],.062,.043,bronze,'alloy');
      sidePlate(pod,s,[[1.19,-1.61],[1.79,-1.73],[2.37,-1.26],[2.28,-.78],[1.42,-.86]],-.255,.045,steel,'alloy');
      sidePlate(pod,s,[[2.25,.27],[3.60,.20],[3.12,1.0],[2.20,1.29],[1.49,.69]],-.25,.047,metal);
      // Dark inset banks beneath crown. Broad ribs and panel edge catches
      // deliberately leave a strong value separation, not sprayed greebles.
      pod.loft('z',[st(-1.87,.30,.035,s*2.68,.695),st(-1.14,.35,.050,s*2.76,.777),st(-.31,.36,.048,s*2.88,.794),st(.14,.22,.035,s*2.92,.765)],shadow,'rubber');
      for(let j=0;j<10;j++){const z=-1.62+j*.155,x=s*(2.70+.15*j/9);pod.shell(x,.797,z,.25+.035*Math.sin(j),.025,.044,j%3===0?edge:steel,'alloy',.30);}
      for(let j=0;j<5;j++){const z=-1.17+j*.35,x=s*(3.29+.13*Math.sin(j));pod.shell(x,.30,z,.09,.11,.124,shadow,'rubber',.27).shell(x+s*.074,.29,z,.027,.068,.109,trim,'alloy',.29);}
      for(let j=0;j<5;j++){const z=-1.08+j*.34;pod.shell(s*2.86,-.31,z,.31,.025,.075,shadow,'rubber').shell(s*2.85,-.348,z,.23,.015,.036,steel,'alloy');}
      // A removable elongated outer vented saddle, with emissive markers
      // restricted to actual apertures rather than glowing whole hull.
      pod.loft('z',[st(-2.52,.13,.14,s*2.08,.57),st(-2.12,.27,.30,s*2.38,.68),st(-1.63,.29,.37,s*2.63,.78),st(-1.27,.22,.20,s*2.72,.76)],graphite,'alloy')
       .loft('z',[st(-2.22,.16,.16,s*2.39,.78),st(-1.88,.19,.26,s*2.55,.84),st(-1.58,.15,.18,s*2.66,.87)],metal,'ceramic');
      for(let j=0;j<3;j++)podLamp.shell(s*3.19,.326,-.73+j*.38,.05,.032,.105,j===1?red:amber,'alloy');
      podLamp.loft('z',[st(-.47,.037,.02,s*3.87,.104),st(.19,.037,.02,s*3.79,.105),st(.64,.030,.018,s*3.42,.099)],amber,'alloy');
      podLamp.shell(s*2.86,-.386,-.86,.15,.022,.07,cyan,'alloy').shell(s*2.85,-.391,.53,.13,.022,.076,cyan,'alloy');
      solid(body,'Separate swept side hull / layered ventral armor '+s,pod);a.mesh(body,'Slit status markers '+s,podLamp,a.lamp);
      const fin=pivot(body,'Rear ward fin '+s,s*2.59,.44,-1.74),fg=new MeshArt();
      fg.loft('y',[st(0,.23,.64,0,0,.50),st(.27,.22,.58,s*.04,.05,.40),st(.68,.14,.39,s*.23,.19,.38),st(.96,.09,.26,s*.32,.27,.38),st(1.04,.065,.19,s*.32,.28,.36)],metal,'alloy')
       .loft('y',[st(.13,.18,.36,s*.02,.25),st(.56,.12,.34,s*.16,.38),st(.89,.071,.21,s*.27,.44)],ceramic,'ceramic');
      fg.shell(s*.19,.70,-.33,.065,.14,.09,bronze,'ceramic');
      solid(fin,'Articulated tall swept identifying fin '+s,fg);panels.push({p:fin,side:s});
   }
   // Deep faceted nose visor and individually seated glow eyes.
   hull.loft('z',[st(2.60,.40,.19,0,-.13),st(2.91,.40,.15,0,-.14),st(3.10,.36,.137,0,-.155),st(3.20,.35,.105,0,-.17)],shadow,'rubber')
    .collar(v(0,-.17,3.20),'z',.243,.128,.076,steel,'alloy',16);
   for(const s of [-1,1]){hull.collar(v(s*.276,-.155,3.19),'z',.073,.056,.064,trim,'alloy',12);lights.ellipsoid(s*.276,-.155,3.216,.047,.034,.017,0xffa654,'alloy');}
   lights.ellipsoid(0,-.17,3.221,.145,.062,.025,0xff5634,'alloy');
 }else{
   // Compact guardian with a deep central mask, two sideward shield lobes,
   // hovering articulated skirts and a dark split dorsal dome. Unlike the
   // scout, this fictional construct has no exposed spinning mechanism.
   hull.loft('z',[st(-1.52,.27,.21,0,.01),st(-1.25,.48,.37,0,.04),st(-.64,.75,.49,0,.06),st(.34,.76,.44,0,.08),st(1.10,.57,.32,0,.06),st(1.56,.26,.12,0,.00)],graphite,'alloy')
     .loft('z',[st(-1.34,.26,.21,0,-.35),st(-.84,.49,.24,0,-.47),st(.52,.51,.24,0,-.43),st(1.24,.25,.13,0,-.24)],shadow,'alloy')
     .loft('z',[st(-1.18,.37,.25,0,.23,.43),st(-.84,.65,.35,0,.24,.43),st(-.44,.72,.36,0,.24,.43)],metal,'ceramic')
     .loft('z',[st(-.37,.72,.36,0,.24,.43),st(.21,.77,.34,0,.26,.43),st(.61,.64,.25,0,.26,.43)],ceramic,'ceramic')
     .loft('z',[st(.68,.62,.25,0,.23,.43),st(.98,.55,.21,0,.22,.43),st(1.45,.26,.09,0,.08,.43)],metal,'alloy')
     .loft('z',[st(-.98,.13,.065,0,.52),st(-.64,.31,.16,0,.61),st(-.11,.37,.18,0,.62),st(.46,.27,.11,0,.57),st(.71,.13,.05,0,.51)],graphite,'alloy');
   hull.loft('z',[st(-.54,.19,.06,0,.74),st(-.31,.25,.09,0,.73),st(.05,.27,.085,0,.73),st(.30,.18,.06,0,.71)],metal,'ceramic')
     .shell(0,.775,-.1,.125,.015,.23,shadow,'rubber',.38);
   for(let i=0;i<5;i++)hull.shell(0,.794,-.26+i*.080,.104,.012,.021,steel,'alloy',.28);
   // Central recess is a hollow decorative optic bezel, separate lenses
   // and a narrow protective visor. Floating source behind the mask.
   hull.loft('z',[st(1.20,.37,.15,0,.01),st(1.39,.37,.14,0,.00),st(1.53,.34,.125,0,-.01),st(1.595,.30,.095,0,-.025)],shadow,'rubber')
    .collar(v(0,-.025,1.593),'z',.202,.108,.075,steel,'alloy',24)
    .collar(v(-.24,-.025,1.583),'z',.060,.058,.056,trim,'alloy',16)
    .collar(v(.24,-.025,1.583),'z',.060,.058,.056,trim,'alloy',16);
   lights.ellipsoid(0,-.025,1.618,.125,.050,.022,red,'alloy').ellipsoid(-.24,-.025,1.604,.038,.036,.016,amber).ellipsoid(.24,-.025,1.604,.038,.036,.016,amber);
   for(const s of [-1,1]){
      hull.loft('z',[st(-.65,.075,.068,s*.42,.56),st(-.10,.11,.077,s*.51,.60),st(.42,.09,.060,s*.49,.53)],shadow,'rubber');
      for(let j=0;j<4;j++)hull.shell(s*.478,.617,-.41+j*.18,.065,.018,.042,steel,'alloy',.36);
      hull.loft('z',[st(-1.09,.10,.08,s*.25,-.54),st(-.65,.17,.14,s*.36,-.64),st(.49,.16,.13,s*.37,-.61),st(.84,.075,.059,s*.27,-.50)],metal,'ceramic');
      for(let j=0;j<4;j++)hull.shell(s*.33,-.738,-.52+j*.24,.102,.016,.062,steel,'alloy',.35);
      lights.shell(s*.18,-.684,-.2,.026,.015,.26,0x92cce6,'alloy');
      const pod=new MeshArt(),podLamp=new MeshArt();
      pod.loft('z',[st(-1.41,.22,.17,s*.76,-.05),st(-1.04,.44,.29,s*1.03,.02),st(-.32,.50,.38,s*1.31,.02),st(.38,.47,.35,s*1.33,.02),st(.99,.26,.22,s*1.01,-.03),st(1.21,.14,.085,s*.82,-.08)],graphite,'alloy')
       .loft('z',[st(-1.20,.23,.18,s*.85,.18),st(-.88,.45,.31,s*1.12,.23),st(-.37,.48,.31,s*1.30,.24)],metal,'ceramic')
       .loft('z',[st(-.3,.49,.31,s*1.29,.24),st(.22,.47,.29,s*1.36,.22),st(.50,.39,.23,s*1.27,.19),st(.75,.33,.17,s*1.12,.15)],ceramic,'ceramic')
       .loft('z',[st(.81,.31,.16,s*1.09,.15),st(1.02,.24,.14,s*.99,.08),st(1.18,.13,.07,s*.82,.00)],metal,'alloy');
      // Multiple contour plates make disciplined swept lobes and deep edge.
      sidePlate(pod,s,[[.58,-1.23],[1.20,-1.21],[1.70,-.69],[1.84,-.28],[1.53,.20],[.65,.06]],.211,.049,graphite,'alloy');
      sidePlate(pod,s,[[.62,-1.09],[1.15,-1.11],[1.61,-.66],[1.75,-.33],[1.48,-.12],[.80,-.24]],.292,.052,metal);
      sidePlate(pod,s,[[.78,-.15],[1.40,-.09],[1.72,-.2],[1.74,.29],[1.39,.77],[.90,.96],[.75,.56]],.223,.050,ceramic);
      sidePlate(pod,s,[[1.57,-.63],[1.81,-.28],[1.77,.17],[1.51,.58],[1.49,.18]],.320,.038,bronze,'alloy');
      // Convex cheek covers, dark decorative vents and radial optic details.
      pod.loft('z',[st(-.94,.16,.09,s*1.17,.57),st(-.64,.26,.108,s*1.35,.60),st(-.13,.24,.096,s*1.44,.58),st(.13,.12,.06,s*1.43,.52)],shadow,'rubber');
      for(let i=0;i<7;i++)pod.shell(s*(1.24+.15*i/6),.679,-.76+i*.107,.15,.018,.030,i%3===0?edge:steel,'alloy',.35);
      pod.loft('z',[st(-1.12,.15,.14,s*.92,-.20),st(-.66,.30,.22,s*1.24,-.34),st(.30,.32,.24,s*1.30,-.33),st(.81,.20,.14,s*1.1,-.23)],metal,'alloy')
       .collar(v(s*1.06,-.28,.80),'z',.23,.164,.102,steel,'alloy',20);
      podLamp.ellipsoid(s*1.06,-.28,.845,.137,.091,.022,amber);
      for(let j=0;j<4;j++)pod.shell(s*1.30,-.55,-.39+j*.24,.18,.028,.073,j%2?graphite:steel,'alloy');
      for(let j=0;j<4;j++)podLamp.shell(s*1.76,.11,-.49+j*.19,.015,.043,.063,j===2?red:amber,'alloy',.40);
      solid(body,'Sculpted segmented ward lobe '+s,pod);a.mesh(body,'Protected lobe glow '+s,podLamp,a.lamp);
      // Hinged, canted ornamental side skirts are visually separate from
      // the main armor and visibly brace when its guard rises.
      const p=pivot(body,'Orbital ward mantle '+s,s*1.27,-.24,-.02),g=new MeshArt();
      g.loft('z',[st(-.72,.14,.075),st(-.34,.38,.13,s*.11,-.04),st(.35,.36,.12,s*.16,-.04),st(.74,.14,.075,s*.12,-.025)],graphite,'alloy')
       .loft('z',[st(-.55,.18,.09,s*.13,-.083),st(-.20,.34,.12,s*.14,-.108),st(.37,.28,.10,s*.20,-.10),st(.66,.14,.055,s*.14,-.068)],metal,'ceramic');
      sidePlate(g,s,[[.07,-.43],[.42,-.29],[.43,.24],[.11,.54],[-.02,.21]],-.179,.045,ceramic);
      for(let j=0;j<3;j++)g.shell(s*.19,-.218,-.24+j*.25,.14,.024,.073,bronze,'alloy');
      solid(p,'Articulating ventral ward mantle '+s,g);panels.push({p,side:s});
   }
   // Small areas of incidental registration stripes, not entire weaponized glow.
   lights.shell(0,.834,.12,.048,.015,.11,amber,'alloy');
 }
 solid(body,'Central armored keel, segmented casing and inset panels',hull);a.mesh(body,'Seated navigation glazing and arcane optics',lights,a.lamp);
 const vent=pivot(body,'Command reserve / exposed recovery',0,large?-.48:-.23,large?2.49:1.23);
 const bezel=new MeshArt().shell(0,0,.05,large?.46:.245,large?.28:.156,large?.07:.045,shadow,'rubber',.45)
  .collar(v(0,0,large?.13:.09),'z',large?.43:.233,large?.245:.137,large?.09:.052,steel,'alloy',20);
 solid(vent,'Deep inset reserve hinge frame',bezel);
 const reserve=new MeshArt().ellipsoid(0,0,large?.145:.10,large?.31:.17,large?.165:.085,large?.065:.036,amber);
 const reserveMesh=a.mesh(vent,'Opened command reserve',reserve,a.pulse)!;reserveMesh.visible=false;
 const shutters:T.Group[]=[];
 for(const s of [-1,1]){
   const cover=pivot(vent,'Recovery armor hinge '+s,s*(large?.43:.24),0,0),w=large?.25:.138,h=large?.263:.15;
   const g=new MeshArt().shell(-s*w*.81,0,.16,w,h,.09,graphite,'alloy',.40)
     .shell(-s*w*.83,0,.227,w*.75,h*.76,.041,ceramic,'ceramic',.42);
   for(let j=0;j<3;j++)g.shell(-s*w*.81,-h*.57+j*h*.54,.265,w*.52,.012,.017,j===1?bronze:steel,'alloy');
   solid(cover,'Recessed opening armor / charged recovery shutter',g);shutters.push(cover);
 }
 const focus=pivot(body,'Fictional arcane emitter',0,large?-.73:-.40,large?2.13:1.19),focusBody=new MeshArt();
 focusBody.loft('z',[st(-.22,large?.28:.14,large?.23:.12),st(-.04,large?.39:.25,large?.26:.18),st(.18,large?.37:.24,large?.25:.17),st(.30,large?.29:.19,large?.20:.12)],graphite,'alloy')
  .collar(v(0,0,large?.31:.30),'z',large?.30:.192,large?.206:.124,large?.12:.075,steel,'alloy',24);
 // Focus is an explicitly mystical luminous crystal, not a conventional
 // weapon or mechanical assembly. It is just the gameplay visual socket.
 solid(focus,'Armored mystical crystal seat',focusBody);
 const lens=new MeshArt().ellipsoid(0,0,large?.356:.328,large?.184:.119,large?.127:.078,large?.055:.037,amber);
 a.mesh(focus,'Charged mystic crystal',lens,a.pulse);
 const socket=pivot(focus,'VFX origin',0,0,large?.415:.369);
 let phase=index*.75,fall=0,opening=0,brace=0;
 function update(dt:number,f:PatrolEnemyFrame){
   if(f.stasis&&!f.dead)return;if(dt===0&&!f.dead){phase=index*.75;fall=opening=brace=0;}
   const step=clamp(dt,0,.1),thrust=clamp(f.thrust,0,1);
   fall=f.dead?Math.min(1,fall+step*(large?.70:1.4)):0;phase+=step*(1+thrust*.8);
   opening+=(((f.exposed&&!f.guarded&&!f.dead)?1:0)-opening)*(1-Math.exp(-step*7));brace+=((f.guarded&&!f.dead?1:0)-brace)*(1-Math.exp(-step*9));
   reserveMesh.visible=opening>.055;shutters[0].rotation.y=-opening*1.19;shutters[1].rotation.y=opening*1.19;
   body.rotation.x=clamp(-f.pitch*.31,-.3,.3)+fall*.46;body.rotation.z=f.bank+fall*.58*Math.sign(index%2-.5);
   focus.rotation.x=-f.pitch-body.rotation.x+fall*.45;focus.rotation.z=-body.rotation.z*(1-fall);
   for(const {p,side}of panels){p.rotation.z=side*((large?.022:.035)+(large?.08:.13)*thrust+.16*brace-.06*opening+.38*fall);p.rotation.x=.05*Math.sin(phase*3+side*.6)*(1-fall)-.18*fall;}
   a.surface(f,phase,fall);if(f.exposed&&!f.dead)a.pulse.color.setScalar(Math.max(a.pulse.color.r,opening*3.5));
 }
 return {root:a.root,update,muzzle(out:T.Vector3){socket.updateWorldMatrix(true,false);return socket.getWorldPosition(out);},hitVolumes,dispose:a.dispose};
}
export function createPatrolEnemyArt(parent:T.Object3D,index:number,kind:PatrolEnemyKind){
 const art=kind==='tank'?basilisk(parent,index):kind==='drone'?createInterceptorArt(parent,index):kind==='soldier'||kind==='robot'?(createLicensedGroundArt(parent,index,kind)??humanoid(parent,index,kind)):kind==='mech'?(createLicensedGroundArt(parent,index,kind)??juggernaut(parent,index)):aerial(parent,index,kind);
 // Reset/initial pose is meaningful before the first simulation tick.
 const idle:PatrolEnemyFrame={health:1,charge:0,hit:0,stasis:false,thrust:0,bank:0,pitch:0,dead:false,speed:0};
 art.update(0,idle);return {...art,kind,dimensions:PATROL_ENEMY_DIMENSIONS[kind],hitVolumes:('hitVolumes' in art?art.hitVolumes:undefined) as readonly import('./patrol-licensed-art.ts').PatrolHitVolume[]|undefined,stepContact:(out:T.Vector3)=>'stepContact' in art&&typeof art.stepContact==='function'?art.stepContact(out)===true:false};
}
