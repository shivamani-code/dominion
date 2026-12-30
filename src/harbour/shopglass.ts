import * as T from 'three';

import {harbourCinema} from './polish.ts';
import {closeDetail} from './closeup.ts';
const outdoor=new URL('./exchange-outdoor.png',import.meta.url);
const interior=new URL('./exchange-rooms.png',import.meta.url);
// Shared samplers. Before the two local plates finish loading, the
// regular drawn material underneath them is already complete.
export function displayPlates(){
 const state={value:new T.Vector2()};
 const adverts:{value:T.Texture|null}={value:null},rooms:{value:T.Texture|null}={value:null};
 function load(){
  const loader=new T.TextureLoader();
  const plate=(name:string,url:URL,onReady:()=>void)=>{
   const t=loader.load(url.href,onReady);
   t.name='Exchange / '+name;t.colorSpace=T.SRGBColorSpace;
   t.anisotropy=4;t.minFilter=T.LinearMipmapLinearFilter;
   return t
  };
  adverts.value=plate('commercial artwork',outdoor,()=>state.value.x=1);
  rooms.value=plate('window interiors',interior,()=>state.value.y=1)
 }
 return {load,uniforms:{ihDisplays:adverts,ihShops:rooms,ihReady:state}}
}
export const displayHead=`
uniform sampler2D ihDisplays,ihShops;
uniform vec2 ihReady;
vec2 ihSheet(vec2 p,float id){
 vec2 uv=(clamp(p,vec2(.012),vec2(.988))+vec2(mod(id,2.),floor(id*.5)))*.5;
 return vec2(uv.x,1.-uv.y);
}
`;
export const displaySurface=`
 vec2 ihLocal=clamp((ihPx-5.5)/245.,0.,1.);
 if(ihId>=64.&&ihId<68.&&ihReady.x>.5){
  vec3 panel=texture2D(ihDisplays,ihSheet(ihLocal,ihId-64.)).rgb;
  float detail=1.-smoothstep(2.,12.,ihDistance);
  float screen=1.-detail*.065*pow(abs(sin(ihLocal.y*792.)),6.);
  diffuseColor.rgb=panel*vec3(.64,.62,.60);
  totalEmissiveRadiance=panel*mix(.62,1.52,ihClimate.x)*screen;
  roughnessFactor=.265;metalnessFactor=.045;
 }
 bool ihCase=(ihId>=68.&&ihId<72.)||ihId==109.;
 bool ihCurve=(ihId>=102.&&ihId<106.);
 bool ihLowShops=(ihId>=24.&&ihId<28.);
 if(ihReady.y>.5 && ihWall>.77 && ihDistance<152. && (ihCase||ihCurve||ihLowShops)){
  float inc=clamp(dot(ihN,ihEye),.01,1.);
  vec3 tx=normalize(cross(vec3(0,1,0),ihN))*ihMirror;
  vec2 roomUv=ihLocal;
  float roomId=ihCase?(ihId==109.?0.:ihId-68.):ihLowShops?mod(ihId,3.):3.;
  float mixAmount=1.;
  ${closeDetail?`
  vec3 locationKey=floor(ihWallCenter*vec3(.68,.53,.68)+vec3(.37,.14,.13));
  float roomSeed=ihSeed(locationKey.xz+vec2(1.51*locationKey.y,ihId*48.7));
  `:''}
  if(ihCurve){
   // One room per pair of panes. Retain real edge seals, glazed corners,
   // printed blinds and opaque sills, including on a curved return.
   float paneX=(ihPx.x-6.)/61.;
   float rim=min(fract(paneX),1.-fract(paneX));
   roomUv=vec2(fract(paneX*.5),(ihPx.y-13.)/196.);
   float closed=step(.5,mod(ihId+floor(${closeDetail?'ihWallCenter':'ihPos'}.y/4.)+floor(paneX*.5),3.));
   ${closeDetail?`roomSeed=fract(roomSeed+floor(paneX*.5)*.391);`:''}
   mixAmount=smoothstep(.02,.068,rim)*(.44+.38*closed)*step(102.5,ihId);
  }else if(ihLowShops){
   float paneX=(ihPx.x-7.)/(242./4.);
   float rim=min(fract(paneX),1.-fract(paneX));
   roomUv=vec2(ihLocal.x,(ihPx.y-48.)/188.);
   mixAmount=smoothstep(.048,.077,rim);
  }
  if(mixAmount>.001 && all(greaterThanEqual(roomUv,vec2(0))) && all(lessThanEqual(roomUv,vec2(1)))){
   // The glass and shop fixtures are at different depths. Intersect
   // the ray with a shallow display volume, using a narrow return on
   // either side. Shadows at the reveals stay still in the window frame.
   vec2 travel=vec2(-dot(ihEye,tx),ihEye.y)/max(.24,inc);
   travel*=ihCurve?vec2(.253,.22):vec2(.162,.199);
   ${closeDetail?'travel*=.77+.46*roomSeed;':''}
   vec2 dist=mix(roomUv,1.-roomUv,step(vec2(0),travel))/max(abs(travel),vec2(.0001));
   float reach=min(1.,min(dist.x,dist.y));
   vec2 uv=.5+(roomUv-.5)*.818+travel*reach*.818;
   uv+=(1.-reach)*.074*sign(travel)*step(dist,vec2(reach+.001));
   float rim=min(min(roomUv.x,1.-roomUv.x),min(roomUv.y,1.-roomUv.y));
   float edge=smoothstep(0.,.066,rim);
   vec3 room=texture2D(ihShops,ihSheet(uv,roomId)).rgb;
   ${closeDetail?`
   // Set the front counter or partition just behind the pane. Mask it
   // against the already-computed side walls of this room. The accessible
   // shops use separate real transparent glass and do not visit this path.
   float nearPlate=(1.-smoothstep(26.,62.,ihDistance))*edge;
   if(nearPlate>.01){
    float z=.205+.226*roomSeed;
    vec2 front=roomUv+travel*z;
    float inset=smoothstep(z-.021,z+.032,reach);
    float upright=1.-smoothstep(.004,.013+ihDistance*.00017,abs(front.x-(.18+.68*roomSeed)));
    float fascia=1.-smoothstep(.009,.027,abs(front.y-(ihCurve?.71:.817)));
    float shelf=fascia*smoothstep(.071,.126,front.x)*(1.-smoothstep(.82,.932,front.x));
    float bar=step(.48,roomSeed)*upright*(1.-smoothstep(.83,.97,front.y));
    float baffle=step(.756,roomSeed)*(1.-smoothstep(.116,.141,front.y));
    float mask=max(max(.85*bar,.68*shelf),.61*baffle)*nearPlate*inset;
    room=mix(room,room*vec3(.19,.252,.291)+vec3(.013,.017,.018),mask);
    room*=mix(vec3(.974,1.,1.038),vec3(1.054,1.01,.94),roomSeed);
   }
   `:''}
   float access=(.51+.49*edge)*(.46+.54*reach)*(.63+.37*inc);
   float factor=(1.-smoothstep(90.,151.,ihDistance))*mixAmount;
   ${harbourCinema?'ihPane=max(ihPane,edge*factor);':''}
   float glare=pow(1.-inc,4.);
   room*=access;
   float light=ihCurve?mix(.27,.78,ihClimate.x):mix(.59,1.17,ihClimate.x);
   vec3 glass=vec3(.009,.012,.015)+room*(ihCurve?.128:.223);
   diffuseColor.rgb=mix(diffuseColor.rgb,glass,factor);
   totalEmissiveRadiance=mix(totalEmissiveRadiance,room*light*(1.-.66*glare),factor);
   roughnessFactor=mix(roughnessFactor,.146+.032*glare,factor);
   metalnessFactor=mix(metalnessFactor,.026,factor);
  }
 }
`;

