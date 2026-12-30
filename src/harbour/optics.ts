import * as T from 'three';
import {harbourPolish,harbourCinema} from './polish.ts';
import {cinemaOptics} from './cinema-optics.ts';
import {cinemaResolve} from './cinema-print.ts';
import {gridHead} from './light-grid.ts';

export type HarbourOptics={
 full?:boolean,
 field:{value:T.Texture},district:{value:T.Texture},climate:{value:T.Vector4},sun:T.DirectionalLight
};

// Low-resolution linear-light pass. All sampling uses the same frame as
// combat and destruction. Nothing is drawn through the scene a second time.
export const opticsFragment=gridHead+`
varying vec2 vUv;
uniform sampler2D sceneColor,sceneDepth,analysis,ihField;
uniform vec2 pixel,analysisPixel,projectionScale;
uniform mat4 invProjection,ihCamera;
uniform vec4 ihClimate;
uniform vec3 ihSun;
uniform float halation;
vec3 positionAt(vec2 uv,float d){
 vec4 v=invProjection*vec4(uv*2.-1.,d*2.-1.,1.);
 return v.xyz/max(.000001,v.w);
}
float screenEdge(vec2 uv){
 vec2 rim=min(uv,1.-uv);
 return smoothstep(.003,.095,min(rim.x,rim.y));
}
vec3 reflection(vec3 pos,vec3 world,float uphill){
 float depth=-pos.z;
 if(uphill<.78||depth>58.||world.y>.34||world.y<-.41||ihCamera[3].y>34.)return vec3(0.);
 vec4 fine=texture2D(ihField,world.xz*.294);
 vec4 broad=texture2D(ihField,world.xz*.037+vec2(.113,.741));
 float moisture=ihClimate.y;
 float pool=smoothstep(.76-.415*moisture,.92-.37*moisture,broad.r*.72+fine.r*.28);
 float gloss=moisture*(.18+.82*pool);
 if(gloss<.076)return vec3(0.);
 vec2 slope=(broad.ba-.5)*.017+(fine.ba-.5)*mix(.052,.009,pool);
 vec3 up=normalize(vec3(slope.x,1.,slope.y)*mat3(ihCamera));
 vec3 eye=normalize(pos);
 float cosTheta=clamp(dot(-eye,up),0.,1.);
 if(cosTheta<.035)return vec3(0.);
 vec3 ray=reflect(eye,up);
 vec3 origin=pos+up*.038;
 float reach=.16,prev=.01;
 vec2 projected=vUv;
 for(int i=0;i<18;i++){
  vec3 q=origin+ray*reach;
  if(q.z>-.12)break;
  projected=vec2(.5)+projectionScale*q.xy/(-q.z);
  if(any(lessThan(projected,vec2(.002)))||any(greaterThan(projected,vec2(.998))))break;
  vec3 observed=positionAt(projected,texture2D(sceneDepth,projected).x);
  float delta=observed.z-q.z;
  if(delta>.004 && delta<.27+1.31*(reach-prev)){
   float high=reach,low=prev;
   // Resolve the first crossing to keep narrow rails and neon edges.
   for(int j=0;j<3;j++){
    float t=.5*(low+high);
    vec3 candidate=origin+ray*t;
    vec2 uv=.5+projectionScale*candidate.xy/(-candidate.z);
    float z=positionAt(uv,texture2D(sceneDepth,uv).x).z;
    if(z>candidate.z){high=t;projected=uv;}else low=t;
   }
   float separation=length((projected-vUv)/pixel);
   vec2 blur=pixel*vec2(1.1,3.6)*(.21+1.-pool)*(1.+high*.077);
   vec3 light=texture2D(sceneColor,projected).rgb*.46;
   light+=.27*(texture2D(sceneColor,projected-blur).rgb+texture2D(sceneColor,projected+blur).rgb);
   float weight=screenEdge(projected)*smoothstep(3.,17.,separation)*(1.-smoothstep(28.,58.,depth));
   float fresnel=.075+.78*pow(1.-cosTheta,3.);
   return min(light,vec3(3.6))*weight*gloss*fresnel*smoothstep(.78,.98,uphill);
  }
  prev=reach;reach=reach*1.33+.068;
 }
 return vec3(0.);
}
vec3 scatterSun(float depth){
 if(ihSun.z<=.001||depth<2.5)return vec3(0.);
 vec2 delta=ihSun.xy-vUv;
 float mask=max(0.,1.-length(delta)*.77);
 if(mask<.009)return vec3(0.);
 float air=0.;
 for(int j=0;j<10;j++){
  float t=(float(j)+.5)*.086;
  vec2 q=vUv+delta*t;
  float d=texture2D(sceneDepth,clamp(q,vec2(.002),vec2(.998))).x;
  air+=smoothstep(.99981,.999987,d)*screenEdge(q)*(1.-t);
 }
 return vec3(1.,.746,.488)*(.016*ihSun.z*mask*air*smoothstep(2.5,39.,depth));
}
void main(){
 float z=texture2D(sceneDepth,vUv).r;
 vec3 p=positionAt(vUv,z);
 vec3 crossP=cross(dFdx(p),dFdy(p));
 vec3 n=crossP/max(.000001,length(crossP));
 vec3 world=(ihCamera*vec4(p,1.)).xyz;
 float uphill=(mat3(ihCamera)*n).y;
 vec3 wet=reflection(p,world,uphill);
 // A second, broad lobe distinct from the tight halo in the final pass.
 vec3 soft=vec3(0.);
 for(int j=0;j<12;j++){
  float a=float(j)*2.39996323;
  vec2 dir=vec2(cos(a),sin(a));
  float radius=2.8+float(j)*.76;
  soft+=texture2D(analysis,vUv+analysisPixel*dir*radius).rgb*(1.25-float(j)*.054);
 }
 vec3 glow=soft*halation*.037;
 vec3 mist=scatterSun(-p.z);
 // Integrate coloured light through the near air, stopping at the
 // nearest visible surface. Sampling world positions keeps the haze
 // attached to the lamp during a fast fly-by or a camera cut.
 if(ihClimate.x>.2&&ihCamera[3].y<80.&&-p.z>1.){
  vec3 delta=world-ihCamera[3].xyz;
  float reach=min(37.,length(delta));
  vec3 stepRay=normalize(delta)*(reach/5.);
  vec3 path=ihCamera[3].xyz+.5*stepRay;
  vec3 air=vec3(0.);
  for(int i=0;i<5;i++){
   if(path.y<63.&&abs(path.x)<182.&&abs(path.z)<184.){
    vec4 light=ihProbe(path);
    air+=light.rgb*(1.-.61*light.a)*exp(-max(0.,path.y)*.05);
   }
   path+=stepRay;
  }
  mist+=min(air*reach*.00081*ihClimate.x,vec3(.128));
 }
 // At night the humid air near the quay catches only existing emission.
 float humid=(1.-smoothstep(1.,21.,abs(world.y)))*smoothstep(4.,32.,-p.z);
 glow*=1.+humid*ihClimate.x*.42;
 gl_FragColor=vec4(wet+glow+mist,max(0.,-p.z));
}
`;

// Small aerial veil, print response and edge falloff. Preserve the
// silhouette and green ability colours. ACES and display conversion remain
// in the existing final pass. HUD and menus never pass through this lens.
const scatter=`
 vec4 ihOptical=texture2D(ihScatter,vUv);
 float ihMatch=1.-smoothstep(.08,max(.56,z*.116),abs(z-ihOptical.a));
 c+=ihOptical.rgb*ihMatch;
`;
// One scene-referred grade before ACES. Chroma protection keeps spell
// telegraphs, emissive typography and the hero's fabric out of the toe.
const harbourPrint=`
 float ihY=max(0.,dot(c,vec3(.2126,.7152,.0722)));
 float ihChroma=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));
 float ihProtect=smoothstep(.075,.43,c.g-max(c.r,c.b));
 ihProtect=max(ihProtect,smoothstep(.56,1.6,ihChroma));
 float ihDark=1.-smoothstep(.023,.28,ihY);
 float ihBright=smoothstep(.24,1.36,ihY);
 vec3 ihShade=mix(vec3(.957,1.012,1.047),vec3(.944,1.018,1.068),ihClimate.x);
 vec3 ihCast=mix(vec3(1.),ihShade,ihDark);
 ihCast*=mix(vec3(1.),vec3(1.043,1.009,.961),ihBright*(1.-.68*ihClimate.x));
 float ihAir=smoothstep(54.,340.,z);
 float ihSat=mix(1.006,.924,ihAir)-.032*ihDark;
 vec3 ihResult=mix(vec3(ihY),c,ihSat)*ihCast;
 // No global lift at black. A small toe opens detail inside the arcade.
 ihResult+=min(vec3(.0043),max(c,vec3(0.))*.104)*ihDark;
 c=mix(c,ihResult,(1.-ihProtect)*.91);
 vec2 ihUv=vUv-.5;
 c*=1.-.087*smoothstep(.108,.54,dot(ihUv,ihUv));
`;
const print=`
 float ihLum=dot(c,vec3(.2126,.7152,.0722));
 float ihBody=1.-smoothstep(.025,.22,c.g-max(c.r,c.b));
 float ihDay=1.-ihClimate.x;
 vec3 ihCold=mix(vec3(.94,1.016,1.071),vec3(.961,1.004,1.033),ihDay);
 vec3 ihWarm=vec3(1.035,1.003,.944);
 vec3 ihTint=mix(ihCold,ihWarm,smoothstep(.05,.83,ihLum));
 vec3 ihPrint=mix(vec3(ihLum),c,1.-.047*ihDay)*ihTint;
 c=mix(c,ihPrint,ihBody*.84);
 vec2 ihUv=vUv-.5;
 c*=1.-.123*smoothstep(.092,.54,dot(ihUv,ihUv));
`;
// Edge resolve for the offscreen HDR target. Filter across a thin
// high-contrast edge only. Flat streets and tiny emitters retain colour.
const edge=`
uniform vec2 ihTexel;
float ihLuma(vec3 v){return sqrt(max(0.,dot(v,vec3(.2126,.7152,.0722))));}
vec3 ihResolve(vec2 p){
 vec3 mid=texture2D(sceneColor,p).rgb;
 vec2 x=vec2(ihTexel.x,0.),y=vec2(0.,ihTexel.y);
 vec3 a=texture2D(sceneColor,p-x).rgb,b=texture2D(sceneColor,p+x).rgb;
 vec3 c=texture2D(sceneColor,p-y).rgb,d=texture2D(sceneColor,p+y).rgb;
 float l=ihLuma(mid),l0=ihLuma(a),l1=ihLuma(b),l2=ihLuma(c),l3=ihLuma(d);
 float lo=min(l,min(min(l0,l1),min(l2,l3))),hi=max(l,max(max(l0,l1),max(l2,l3)));
 float span=hi-lo;
 if(span<max(.049,.166*hi)||l>1.35)return mid;
 vec2 axis=vec2(l3-l2,l0-l1);
 axis*=inversesqrt(.0001+dot(axis,axis));
 vec3 nearby=(texture2D(sceneColor,p+axis*ihTexel*.76).rgb+texture2D(sceneColor,p-axis*ihTexel*.76).rgb)*.5;
 float nl=ihLuma(nearby);
 return nl<lo||nl>hi?mid:mix(mid,nearby,.49);
}
`;
export function coastalComposition(base:string,compact=false){
 if(harbourCinema&&!compact)return 'uniform sampler2D sceneColor;\n'+edge+cinemaResolve;
 return (compact?'':'uniform sampler2D ihScatter;\n')+'uniform vec4 ihClimate;\n'+base
 .replace('void main(){',edge+'\nvoid main(){')
 .replace('vec3 c=texture2D(sceneColor,vUv).rgb;','vec3 c=ihResolve(vUv);')
 .replace(
  'gl_FragColor=vec4(max(c,vec3(0.)),1.);',(compact?'':scatter)+(harbourPolish?harbourPrint:print)+'\n gl_FragColor=vec4(max(c,vec3(0.)),1.);')
}
export function coastalContact(base:string,compact=false){
 if(harbourPolish){
  // Reject distant and nearly edge-on depth derivatives before the tap
  // loop. Walkable edges get a metre-scale contact penumbra without a
  // grey ring around the skyline or the edges of the casting silhouette.
  base=base.replace('if(nn>0.0000001){',
   'if(nn>0.0000001&&-p.z<94.&&abs(dot(n,p))>.038*nn*length(p)){')
   .replace('dot(n,delta)/len-.115','dot(n,delta)/len-.136')
   .replace('occ+=horizon*atten;weight+=1.;',
    'float support=1.-smoothstep(60.,94.,-p.z);occ+=horizon*atten*support;weight+=1.;');
 }
 if(compact)return base.replace('rr=mix(.36,1.,fi/7.)','rr=mix(.103,.98,(fi+.5)/8.)')
   .replace('len>.045','len>.025')
   .replace('occ/max(2.5,weight)*1.38','occ/max(1.92,weight)*1.62');
 return base.replace('i<8;i++','i<12;i++')
 .replace('rr=mix(.36,1.,fi/7.)','rr=mix(.085,.99,(fi+.5)/12.)')
 .replace('len>.045','len>.019')
 .replace('occ/max(2.5,weight)*1.38','occ/max(2.5,weight)*1.72')
 .replace('min(vec3(2.6)','min(vec3(3.4)')
}
export function opticalLayer(options:HarbourOptics,source:Record<string,T.IUniform>,vert:string){
 const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,
  depthBuffer:false,stencilBuffer:false});
 target.texture.name='Harbour / street reflections and diffusion';
 target.texture.colorSpace=T.LinearSRGBColorSpace;target.texture.generateMipmaps=false;
 const direction=new T.Vector3(),projected=new T.Vector3(),cam=new T.Matrix4();
 const uniforms={
  ...source,ihCamera:{value:cam},ihSun:{value:projected},ihField:options.field,ihDistrict:options.district,ihClimate:options.climate,
  ihKeyWorld:{value:new T.Vector3()},ihKeyTint:{value:new T.Color()},ihCenter:{value:new T.Vector2(.5,.5)},
  ihSunDepth:{value:null as T.DepthTexture|null},ihToSun:{value:new T.Matrix4()},ihSunEnergy:{value:0},
  ihRaySteps:{value:23},ihBeamSteps:{value:18}
 };
 const aerial={ihAirColor:{value:new T.Color()},ihAirDensity:{value:0}};
 const material=new T.ShaderMaterial({uniforms,vertexShader:vert,fragmentShader:harbourCinema?cinemaOptics:opticsFragment,
   depthTest:false,depthWrite:false,toneMapped:false});
 function setSamples(rays:number,beams:number){
  uniforms.ihRaySteps.value=rays;uniforms.ihBeamSteps.value=beams;
 }
 function update(view:T.PerspectiveCamera,fog?:T.FogExp2|null){
  cam.copy(view.matrixWorld);
  if(harbourCinema){
   const {sun}=options,shadow=sun.shadow;
   // Read after the scene draw, including the first frame after resizing
   // the light target. Do not retain a disposed quality preset's texture.
   const depth=shadow.map?.depthTexture??null;
   uniforms.ihSunDepth.value=depth;
   uniforms.ihToSun.value.copy(shadow.matrix);
   uniforms.ihKeyWorld.value.subVectors(sun.position,sun.target.position).normalize();
   uniforms.ihKeyTint.value.copy(sun.color);
   const sunUp=1-T.MathUtils.smoothstep(options.climate.value.x,.731,.997);
   uniforms.ihSunEnergy.value=depth&&sun.visible&&sun.castShadow?
    Math.min(1.17,sun.intensity*.201)*sunUp:0;
   const projection=view.projectionMatrix.elements;
   uniforms.ihCenter.value.set(.5-.5*projection[8],.5-.5*projection[9]);
   aerial.ihAirDensity.value=fog?.density??0;
   if(fog)aerial.ihAirColor.value.copy(fog.color);
   return
  }
  direction.subVectors(options.sun.position,options.sun.target.position).normalize().transformDirection(view.matrixWorldInverse);
  const fade=T.MathUtils.smoothstep(-direction.z,.21,.76)*(1-options.climate.value.x);
  if(fade<=0){projected.set(0,0,0);return}
  projected.copy(direction).applyMatrix4(view.projectionMatrix).multiplyScalar(.5).addScalar(.5);
  projected.z=fade
 }
 return {target,material,update,setSamples,bindings:{
   ihScatter:{value:target.texture},ihClimate:options.climate,ihTexel:source.pixel,
   ...(harbourCinema?{ihCamera:uniforms.ihCamera,ihKeyWorld:uniforms.ihKeyWorld,invProjection:source.invProjection,...aerial}:{})
  },
  dispose(){target.dispose();material.dispose()}}
}
