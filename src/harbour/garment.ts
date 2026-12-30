import {harbourPresentation} from './presentation.ts';
import * as T from 'three';

// The supplied hood and cape use one negative V repeat. A doubled or
// mirrored UV island has *two* copies of its perimeter. Keep the edge if
// the triangles cover just one side, irrespective of their winding.
export function garmentEdges(art:T.Object3D,m:T.MeshStandardMaterial){
 const canvas=document.createElement('canvas'),size=1024;
 canvas.width=canvas.height=size;
 const ink=canvas.getContext('2d')!;
 ink.fillStyle='#000';ink.fillRect(0,0,size,size);ink.lineCap='round';
 const path=new Path2D();
 const repeat=(q:number,wrap:T.Wrapping|undefined)=>wrap===T.RepeatWrapping?q-Math.floor(q):q;
 const w=m.name==='material_6'?.72:1;
 art.traverse(o=>{
  const mesh=o as T.Mesh;if(!mesh.isMesh)return;
  const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material];
  if(!mats.includes(m))return;
  const g=mesh.geometry,uv=g.getAttribute('uv'),ix=g.index;if(!uv)return;
  const edges=new Map<number,number>(),stride=16777216;
  const index=(i:number)=>ix?ix.getX(i):i;
  function point(i:number){
   const u=repeat(uv.getX(i),m.map?.wrapS),v=repeat(uv.getY(i),m.map?.wrapT);
   return u<0||u>1||v<0||v>1?-1:Math.round(u*4095)+4096*Math.round(v*4095)
  }
  function edge(a:number,b:number,c:number){
   if(a<0||b<0||c<0||a===b)return;
   if(a>b){const tmp=b;b=a;a=tmp}
   const x=a%4096,y=Math.floor(a/4096);
   const side=(b%4096-x)*(Math.floor(c/4096)-y)-(c%4096-x)*(Math.floor(b/4096)-y);
   if(side===0)return;
   const key=a*stride+b;
   edges.set(key,(edges.get(key)??0)|(side<0?1:2))
  }
  function faces(start:number,count:number){
   for(let i=start;i+2<start+count;i+=3){
    const a=point(index(i)),b=point(index(i+1)),c=point(index(i+2));
    edge(a,b,c);edge(b,c,a);edge(c,a,b)
   }
  }
  if(Array.isArray(mesh.material)){
   for(const group of g.groups)if(mats[group.materialIndex??0]===m)faces(group.start,group.count)
  }else faces(0,ix?ix.count:uv.count);
  const k=size/4095;
  for(const [key,coverage] of edges){
   if(coverage===3)continue;
   const a=Math.floor(key/stride),b=key%stride;
   path.moveTo((a%4096)*k,Math.floor(a/4096)*k);
   path.lineTo((b%4096)*k,Math.floor(b/4096)*k)
  }
 });
 if(harbourPresentation){
  // Blue holds the rolled edge and a narrow secondary row of stitches.
  // Keep them in the same mask and mip chain as the original topstitch.
  ink.lineWidth=14*w;ink.strokeStyle='#00004a';ink.stroke(path);
  ink.lineWidth=10*w;ink.strokeStyle='#0000ef';ink.setLineDash([2.6*w,2.9*w]);ink.stroke(path);
  ink.setLineDash([]);ink.lineWidth=7.8*w;ink.strokeStyle='#000024';ink.stroke(path);
 }
 ink.lineWidth=6*w;ink.strokeStyle='#c00000';ink.stroke(path);
 ink.lineWidth=2.9*w;ink.strokeStyle='#ff0000';ink.stroke(path);
 ink.lineWidth=1.35*w;ink.strokeStyle='#ffff00';ink.setLineDash([3.8*w,2.8*w]);ink.stroke(path);
 const trim=new T.CanvasTexture(canvas);
 trim.name='Harbour / folded cloth and topstitch';
 trim.flipY=m.map?.flipY??false;trim.anisotropy=4;
 trim.wrapS=m.map?.wrapS??T.ClampToEdgeWrapping;trim.wrapT=m.map?.wrapT??T.ClampToEdgeWrapping;
 m.addEventListener('dispose',()=>trim.dispose());
 return trim
}

// Estimate signed surface curvature in metres before the weave perturbs
// the normals. The front side of a rounded edge has positive curvature.
// Faces with constant normals receive only the authored finish.
const reliefFrame=`
 vec3 dxP=-dFdx(vViewPosition),dyP=-dFdy(vViewPosition);
 float surfaceFootprint=dot(dxP,dxP)+dot(dyP,dyP);
 float bend=0.;
 #ifndef FLAT_SHADED
  vec3 baseN=vNormal*inversesqrt(max(dot(vNormal,vNormal),.0000001));
  bend=(dot(dFdx(baseN),dxP)+dot(dFdy(baseN),dyP))/max(.0000001,surfaceFootprint);
 #endif
 float resolved=closeUp*(1.-smoothstep(.0004,.0027,surfaceFootprint));
 float valley=smoothstep(2.,21.,-bend)*resolved;
 float convex=smoothstep(4.,34.,bend)*resolved;
`;

const clothFinish=`
 // A broader warp crosses the original fine pick. Keep slight variation
 // in the green dye, using the underlying cloth as the colour reference.
 vec2 yarn=metres*vec2(78.,67.);
 float filterWidth=max(fwidth(yarn.x),fwidth(yarn.y));
 float yarnWeight=(1.-smoothstep(.18,.53,filterWidth))*resolved;
 vec2 turns=6.283185*vec2(yarn.x+yarn.y*.33,yarn.y-.14*yarn.x);
 vec2 weave=sin(turns)*yarnWeight;
 // Do not turn an atlas island into a bright wire when it is subpixel.
 float stitchCoverage=1.-smoothstep(.0037,.016,max(length(dFdx(metres)),length(dFdy(metres))));
 float selvedge=hem.b*resolved*stitchCoverage;
 float stitch=hem.g*resolved*stitchCoverage;
 float fold=hem.r*resolved;
 // A directional sateen response turns with the yarn. The hood's
 // downturned inner folds have a shorter, less reflective pile.
 vec3 intoEye=normalize(vViewPosition);
 float down=1.-smoothstep(-.72,.12,(normal*mat3(viewMatrix)).y);
 float lining=ihPattern.y*down*(.43+.57*valley);
 float napBias=(abs(dot(U,intoEye))-abs(dot(V,intoEye)))*resolved;
 float warpShade=dot(weave,vec2(.043,.021));
 float dye=texture2D(ihDetailMicro,metres*vec2(.86,1.79)).b-.5;
 diffuseColor.rgb*=1.+resolved*(.097*dye-.113*lining+.037*napBias);
 roughnessFactor+=.068*lining+.054*napBias-.034*fold;
 metalnessFactor*=.12;
 diffuseColor.rgb*=1.+warpShade-.196*valley+.064*convex-.105*fold+.085*selvedge;
 diffuseColor.rgb+=vec3(.045,.067,.039)*(.51*stitch+.33*selvedge);
 roughnessFactor=clamp(roughnessFactor+.093*valley-.077*convex-.115*stitch-.075*selvedge+.022*weave.y,.41,.967);
 vec2 roll=vec2(dFdx(hem.r-hem.b*.49),dFdy(hem.r-hem.b*.49));
 vec3 sewn=roll.x*dxP/max(.00001,length(dxP))+roll.y*dyP/max(.00001,length(dyP));
 normal=normalize(normal+U*(.059*weave.x)+V*(.042*weave.y)-.16*resolved*stitchCoverage*sewn);
`;

const plateFinish=`
 // Only polish an already metallic convex feature. A slow variation in
 // temper breaks up the fine milling without outlining every silhouette.
 // The imported metallic factors span .18 to .26. Restrict polishing
 // to silver faces with metallic source data, leaving the inlays alone.
 float chroma=max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b)-min(min(diffuseColor.r,diffuseColor.g),diffuseColor.b);
 float alloy=smoothstep(.076,.219,metalnessFactor)*(1.-smoothstep(.107,.303,chroma));
 vec2 brushUv=metres*vec2(.28,4.73);
 float fineBrush=1.-smoothstep(.0018,.0087,max(length(dFdx(metres)),length(dFdy(metres))));
 vec3 mill=texture2D(ihDetailMicro,brushUv).rgb-.502;
 float cut=alloy*resolved*(.34+.66*fineBrush);
 float scratch=smoothstep(.164,.326,mill.b)*fineBrush;
 metalnessFactor=mix(metalnessFactor,.568+.127*convex,.72*alloy);
 roughnessFactor+=cut*(mill.b*.234-.075*scratch);
 normal=normalize(normal+cut*(U*mill.x*.027+V*mill.y*.125));
 ihBrushT=U;ihBrushAmount=cut;
 vec3 stock=texture2D(ihDetailMicro,metres*vec2(.51,.66)).rgb-.5;
 float wear=convex*alloy*smoothstep(-.196,.18,stock.b+fibre.x*.65);
 float seat=valley*alloy;
 float temper=stock.b*alloy*resolved;
 vec3 bright=mix(diffuseColor.rgb,vec3(.59,.603,.602),.22*wear);
 diffuseColor.rgb=bright*(1.+temper*.14-.138*seat);
 roughnessFactor=clamp(roughnessFactor+temper*.25+.138*seat-.096*wear,.156,.96);
 normal=normalize(normal+(U*stock.x+V*stock.y)*(.067*steel)*(1.-wear*.74));
`;

export function garmentResponse(cloth:boolean){return `
 vec3 ihBrushT=vec3(0.);
 float ihBrushAmount=0.;
#ifdef USE_MAP
 {
  // View-space derivatives keep the grain locked to skinned surfaces.
  vec2 st=vMapUv;
  vec2 metres=st*ihPattern.x;
  vec2 du=dFdx(st),dv=dFdy(st);
  float handed=sign(du.x*dv.y-du.y*dv.x);
  vec3 U=(dFdy(vViewPosition)*du.y-dFdx(vViewPosition)*dv.y)*handed;
  U-=normal*dot(normal,U);
  U/=max(length(U),.000000001);
  vec3 V=cross(normal,U)*handed;
  vec3 fibre=texture2D(ihDetailMicro,metres*vec2(${cloth?'1.13,1.13':'.75,2.81'})).rgb-.502;
  float closeUp=1.-smoothstep(2.8,12.,length(vViewPosition));
  ${harbourPresentation?reliefFrame:''}
  ${cloth?`
   vec3 hem=texture2D(ihHem,st).rgb;
   vec2 warp=metres*vec2(143.,127.);
   float twillCoverage=1.-smoothstep(.21,.56,max(fwidth(warp.x),fwidth(warp.y)));
   float twill=twillCoverage*sin(6.283185*(warp.x-.5*warp.y))*cos(3.141593*warp.y);
   float thread=hem.g-.42*hem.r;
   diffuseColor.rgb*=1.+closeUp*(.046*twill+.133*fibre.b+.26*thread);
   roughnessFactor=clamp(roughnessFactor+closeUp*(.12*fibre.b-.096*hem.g+.035*twill),.44,1.);
   normal=normalize(normal+closeUp*(U*(.19*fibre.x+.048*twill)+V*(.19*fibre.y+.12*thread)));
   ${harbourPresentation?clothFinish:''}
  `:`
   float steel=metalnessFactor*closeUp;
   float line=sin(6.283185*metres.y*208.)*(1.-smoothstep(.18,.51,fwidth(metres.y)*208.));
   normal=normalize(normal+steel*(U*.06*fibre.x+V*(.18*fibre.y+.018*line)));
   roughnessFactor=clamp(roughnessFactor+steel*(.19*fibre.b+.022*line),.17,1.);
   diffuseColor.rgb*=1.+steel*.084*fibre.b;
   ${harbourPresentation?plateFinish:''}
  `}
 }
#endif
`}

