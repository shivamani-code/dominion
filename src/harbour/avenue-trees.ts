import {finishPart} from './surface-parts.ts';
import {closeDetail} from './closeup.ts';
import {understory} from './public-realm.ts';
import * as T from 'three';
import {harbourPolish} from './polish.ts';
import type {HarbourKit,Member,Point,Pen,Side} from './kit.ts';
import {Tile as A,randomUnit} from './atlas.ts';
import {blueblack,bronze,coal,nickel,porcelain,steel,rolled,tube,pair,face} from './sections.ts';

// A small cut-out bough. Each blade has a serrated outline and a central
// vein. Alternating faces are folded around the twig in three dimensions.
function mapleSheet(){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
 const g=canvas.getContext('2d')!,random=randomUnit(19820);
 function leaf(x:number,y:number,a:number,s:number){
  g.save();g.translate(x,y);g.rotate(a);g.scale(s,s);
  g.fillStyle=['#ebe4d4','#babeae','#ecbf91','#ad9782','#e9d8af'][Math.floor(random()*5)];
  g.beginPath();g.moveTo(0,0);
  for(let j=-2;j<=2;j++){
   const angle=j*.64,L=j===0?38:Math.abs(j)===1?31:22;
   for(const [k,l] of [[-.28,.25],[-.3,.54],[-.22,.5],[-.18,.71],[-.12,.66],[0,1],[.13,.65],[.19,.71],[.22,.5],[.28,.55],[.26,.25]]){
    const b=k+angle;g.lineTo(Math.sin(b)*L*l,-Math.cos(b)*L*l)
   }
  }
  g.closePath();g.fill();
  g.strokeStyle='#43362c77';g.lineWidth=.89;g.beginPath();g.moveTo(0,1);g.lineTo(0,-32);g.stroke();
  g.restore()
 }
 function twig(x:number,y:number,a:number,l:number,level:number){
  const u=x+Math.sin(a)*l,v=y-Math.cos(a)*l;
  g.strokeStyle=level>1?'#70604b':'#98836a';g.lineWidth=level*.94+.88;
  g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
  if(!level){
   for(let j=0;j<4;j++)leaf(u+random()*23-11,v+random()*22-10,a+random()*3.7-1.85,.71+.66*random());
   return
  }
  for(let k=-1;k<=1;k++)twig(u,v,a+.83*k+random()*.32-.16,l*(.6+random()*.22),level-1)
 }
 twig(256,501,0,132,4);
 const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t
}
function leafSurface(palm:boolean,kit:HarbourKit){
 const mat=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,alphaTest:palm?.333:.44,roughness:.759,metalness:0});
 mat.name=palm?'Exchange / fan palm':'Exchange / Japanese maple';
 if(typeof document!=='undefined'){
  if(palm){
   const texture=new T.TextureLoader().load('/assets/environment-town10/textures-v6/mexicanfanpalm_leaf_authored_alpha.webp');
   texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;mat.map=texture
  }else mat.map=mapleSheet()
 }
 if(harbourPolish){
  // A single low frequency movement travels from crown to crown. The
  // UV root of each leaf stays on its twig. Adjacent halves share the
  // same offset so the silhouette never tears during a gust.
  mat.customProgramCacheKey=()=>palm?'Harbour palm 2':'Harbour maple 2';
  mat.onBeforeCompile=shader=>{
   shader.uniforms.ihBreeze=kit.breeze;
   shader.vertexShader='uniform vec2 ihBreeze;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    #if defined(USE_MAP)
     float rangeToCrown=distance(cameraPosition,(modelMatrix*vec4(position,1.)).xyz);
     float air=ihBreeze.y*(1.-smoothstep(28.,83.,rangeToCrown));
     if(air>.001){
      float tip=smoothstep(${palm?'.31':'.03'},1.,uv.y);
      float phase=dot(position.xz,vec2(.13,.17))+position.y*.65-ihBreeze.x*1.67;
      float wind=sin(phase)+.39*sin(phase*2.71+position.x*.44+ihBreeze.x);
      transformed+=vec3(.87,-.31,.5)*wind*tip*air*${palm?'.071':'.043'};
     }
    #endif
   `);
   if(!closeDetail)shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`
    #include <lights_fragment_end>
    #if NUM_DIR_LIGHTS > 0
     // Thin backlit foliage shows a little transmitted colour. Scale by
     // actual key colour and intensity so the night canopy stays dark.
     float ihTrans=clamp(dot(-normalize(vViewPosition),directionalLights[0].direction),0.,1.);
     reflectedLight.indirectDiffuse+=diffuseColor.rgb*directionalLights[0].color*(.014+.062*ihTrans*ihTrans);
    #endif
   `)
  }
 }
 if(closeDetail)finishPart(mat,palm?'palm':'leaf');
 return mat
}
function planter(kit:HarbourKit,x:number,z:number,base:number,side:Side,palm:boolean,placed?:Member){
 const width=palm?1.61:2.417,depth=palm?1.41:1.662;
 const pot=kit.member(309,'Tree planter',[x,base+.314,z],[width,.628,depth],side,'concrete',(p,w,h,d)=>{
  rolled(p,0,-.344,0,w-.18,.389,d-.14,.276,A.satin,blueblack,3);
  rolled(p,0,.046,0,w-.058,.394,d-.058,.261,A.precast,nickel,4);
  rolled(p,0,.24,0,w,.148,d,.31,A.satin,porcelain,4);
  rolled(p,0,.304,0,w-.206,.046,d-.212,.224,A.stone,0x49392e,3,2);
  p.face(0,0,-.107,d*.5-.024,w*.56,.033,A.gold);
  if(closeDetail)understory(p,palm?w:1.75,d,.327,x*31+z);
  if(!palm)for(const k of pair)p.box(.829*k,.338,0,.373,.068,d-.218,A.cedar);
  for(let j=0;j<11;j++){
   const a=2.4*j,l=(palm?.46:.674)*Math.sin(a),v=.407*Math.cos(a);
   for(let i=0;i<4;i++){
    const b=a+i*1.57,tip:Point=[l+.167*Math.sin(b),.457+.169*Math.cos(i*1.61),v+.181*Math.cos(b)];
    const foot:Point=[l,.317,v],left:Point=[l+.053*Math.cos(b),.421,v-.053*Math.sin(b)];
    face(p,foot,left,tip,tip,A.satin,0x62714d);face(p,tip,left,foot,foot,A.satin,0x486144)
   }
  }
 },placed?[placed]:[]);
 kit.radiance.add(pot,[x,base+.006,z],side,width+1.09,depth+1.66,'#ffbf75',.128,true);
 return pot
}
function palmTree(kit:HarbourKit,pot:Member,x:number,y:number,z:number,height:number,seed:number,material:T.Material){
 const rnd=randomUnit(seed*71+435);
 const dir=rnd()*6.283,lean=.18+rnd()*.31;
 const branch=(t:number):Point=>[Math.cos(dir)*lean*t*t,(t-.5)*height,Math.sin(dir)*lean*t*t];
 const head=branch(1);
 const leaves:{angle:number,root:Point,dip:number,reach:number,color:number,roll:number}[]=[];
 const trunk=kit.member(309,'Palm trunk',[x,y+height*.5,z],[.417,height,.416],0,'wood',p=>{
  const n=Math.ceil(height/.543);
  for(let i=0;i<n;i++){
   const t=(i+.5)/n,h=height/n,b=branch(t),r=.148+.066*(1-t)+.09*Math.exp(-14*t);
   p.cylinder(...b,r,h+.012,A.bark,0x87705a,8,r-.016);
   p.cylinder(b[0],b[1]+h*.333,b[2],r+.018,h*.13,A.precast,0x765f4a,8,r-.004);
  }
  p.cylinder(head[0],head[1]-.151,head[2],.328,.62,A.bark,0x776148,8,.457);
  for(let i=0;i<26;i++){
   const angle=i*2.39996+rnd()*.28,dip=(i/25)*2.29-.914+rnd()*.27;
   const reach=1.03+rnd()*.46,roll=rnd()*.72-.36;
   const root:Point=[head[0]+Math.cos(dip)*Math.sin(angle)*reach,head[1]+Math.sin(dip)*reach,head[2]+Math.cos(dip)*Math.cos(angle)*reach];
   p.beam(head,root,.056,.083,A.precast,i<5?0x806143:0x87924c);
   leaves.push({angle,root,dip,reach:reach+.55,color:i<4?0xbe8b5c:i<13?0xa8be8d:i%2?0xe9eab3:0xb8d59e,roll});
  }
 },[pot]);
 kit.foliage(trunk,material,p=>{
  for(const {root,dip,angle,reach,color,roll} of leaves){
   const s=Math.sin(angle),c=Math.cos(angle);
   const point=(u:number,v:number):Point=>{
    const along=(v-.314)*reach,width=(u-.5)*reach*1.22;
    const lift=width*roll-width*width*.226-along*along*.366;
    const r=Math.cos(dip)*along-Math.sin(dip)*lift,h=Math.sin(dip)*along+Math.cos(dip)*lift;
    return [root[0]+r*s+width*c,root[1]+h,root[2]+r*c-width*s]
   };
   for(let i=0;i<4;i++)for(let j=0;j<3;j++){
    const a=i/4,b=a+.25,c=j/3,d=(j+1)/3;
    face(p,point(a,c),point(b,c),point(b,d),point(a,d),-1,color,[a,c,b,d])
   }
  }
 })
}
function mapleTree(kit:HarbourKit,pot:Member,x:number,y:number,z:number,h:number,seed:number,material:T.Material,red:boolean){
 const rnd=randomUnit(seed*973+82);
 const clusters:{u:Point,direction:number,slope:number,size:number,tint:number}[]=[];
 const bark=0x654c40;
 const trunk=kit.member(309,'Maple trunk',[x,y+h*.5,z],[.407,h,.423],0,'wood',p=>{
  const elbow:Point=[-.127,-.04*h,.13],top:Point=[.101,.289*h,-.008];
  tube(p,[[0,-h*.5,0],[-.089,-h*.296,.036],elbow,top],.146,A.bark,bark,8);
  for(let j=0;j<8;j++){
   const a=j*2.397+seed*.312,r=.75+rnd()*.78;
   const origin=j<3?elbow:top,dx=Math.sin(a),dz=Math.cos(a);
   const mid:Point=[origin[0]+r*dx*.605,origin[1]+rnd()*.349+.304,origin[2]+r*dz*.605];
   const tip:Point=[origin[0]+r*dx,mid[1]+rnd()*.547+.236,origin[2]+r*dz];
   tube(p,[origin,mid,tip],.064,A.bark,bark,6);
   for(let k=0;k<5;k++){
    const dir=a+k*2.41+seed;
    const s=.226+rnd()*.579,base=k<2?mid:tip;
    const u:Point=[base[0]+Math.cos(dir)*s,base[1]+rnd()*.522,base[2]+Math.sin(dir)*s];
    p.beam(base,u,.026,.033,A.bark,bark);
    const tint=red?[0xa82c22,0xcd4922,0xd8612b,0x9e2e26,0xe3612c]:[0x72874c,0x56683d,0x668653,0x889153,0x99a35d];
    for(let m=0;m<3;m++)clusters.push({u,direction:dir+m*2.14,slope:.49+rnd()*1.13,size:.71+rnd()*.61,tint:tint[Math.floor(rnd()*5)]})
   }
  }
 },[pot]);
 kit.foliage(trunk,material,p=>{
  for(const {u,direction,slope,size,tint} of clusters){
   const dx=Math.sin(direction),dz=Math.cos(direction);
   const point=(t:number,v:number):Point=>{
    const r=size*v*Math.sin(slope),w=(t-.5)*size;
    return [u[0]+dx*r+dz*w,u[1]+size*v*(Math.cos(slope)-v*.31)-.46*w*w,u[2]+dz*r-dx*w]
   };
   for(const i of [0,.5]){
    const a=point(i,0),b=point(i+.5,0),c=point(i+.5,1),d=point(i,1);
    if(!harbourPolish){face(p,a,b,c,d,-1,tint,[i,0,i+.5,1]);continue}
    // Blend normals away from the centre of the crown, keeping the
    // stem side darker than the tips. Share the normals across both cards.
    const outward=(q:Point):Point=>{
     const nx=q[0]+dx*.47,ny=q[1]-.12*h+.731,nz=q[2]+dz*.47;
     const inv=1/Math.max(.0001,Math.hypot(nx,ny,nz));
     return [nx*inv,ny*inv,nz*inv]
    };
    p.batch.quad(p.point(...a),p.point(...b),p.point(...c),p.point(...d),outward(a),
     -1,tint,[i,0,i+.5,1],[outward(a),outward(b),outward(c),outward(d)])
   }
  }
 })
}
export function avenueTrees(kit:HarbourKit){
 const palm=leafSurface(true,kit),maple=leafSurface(false,kit);
 kit.lots.set(309,'Central avenue / gardens');
 // Separate the shade trees from the curbside footpaths and vehicle bays.
 // Positive heights denote tall fan palms, negative ones the smaller maples.
 const places=[
  [-50.73,-25.14,0,7.52],[-43.48,-25.05,0,8.33],[-8.42,-25.09,0,-3.19],[6.42,-24.51,0,8.77],
  [24.14,-25.92,0,7.67],[37.42,-25.66,0,-3.46],[46.32,-25.68,0,9.27],[54.51,-25.64,0,7.53],
  [-14.72,10.08,2,8.22],[3.32,10.14,2,-3.15],[38.46,10.73,2,8.11],[48.06,10.72,2,-3.33],[58.81,10.798,2,9.18],
  [110.98,-42.73,3,-3.93],[111.19,24.15,3,8.53],[110.27,31.15,3,7.84],[109.88,40.94,3,-3.38],
  [-82.22,-30.92,1,8.13],[-82.12,-56.34,1,-3.58],[-81.99,62.88,1,-3.03],
  [75.08,-117.41,0,8.44],[92.81,-117.56,0,7.17],[103.35,-117.91,0,-3.47],
  [-70.66,-115.46,0,8.81],[3.71,-115.98,0,-3.97],[24.38,-115.84,0,8.37]
 ];
 for(const [i,[x,z,s,height]] of places.entries()){
  const base=.15,pot=planter(kit,x,z,base,s as Side,height>0);
  if(height>0)palmTree(kit,pot,x,base+.319,z,height,i+1,palm);
  else mapleTree(kit,pot,x,base+.318,z,-height,i+1,maple,i%3!==1)
 }
 // Reuse the same foliage atlas up on the garden levels. Each planter
 // is supported by its own span and takes its tree down with it.
 return (deck:Member,x:number,z:number,side:Side,h:number,seed:number,red=true)=>{
  const y=deck.box.max.y,pot=planter(kit,x,z,y,side,false,deck);
  mapleTree(kit,pot,x,y+.59,z,h,seed,maple,red)
 }
}
export type GardenTree=ReturnType<typeof avenueTrees>;

