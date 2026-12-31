import type * as T from 'three';
import {closeDetail} from './closeup.ts';
import {atlasSize} from './atlas.ts';
import {canyonHead} from './canyon.ts';
import {gridHead} from './light-grid.ts';

// Shared by the atlas, retained façades, asphalt, the transparent lobby
// panes and armour. A damaged floor changes the height texture in place.
export type StreetReturn={
 ihKeyWorld:{value:T.Vector3},ihHeights:{value:T.Texture},
 ihClimate:{value:T.Vector4},ihDistrict:{value:T.Texture}
};
export const landscapeHead=`
uniform vec4 ihClimate;
float ihSeed(vec2 n){
 vec3 p=fract(vec3(n.xyx)*vec3(.1031,.1197,.1273));
 p+=dot(p,p.yzx+31.17);return fract((p.x+p.y)*p.z);
}
`+gridHead+canyonHead;

// Specular coverage is stored in the unused alpha of opaque HDR pixels.
// Values are continuous. Non-reflectors write 1, as do sky and clear colour.
// This is the same scene draw and the same depth buffer used by gameplay.
export const reflectionOutput=`
 #include <opaque_fragment>
 #if defined(OPAQUE) && !defined(TONE_MAPPING)
  gl_FragColor.a=1.-clamp(ihTrace,0.,.96);
 #endif
`;
export const reflectionBasis=`
 float ihTrace=0.;
 float ihDamp=0.;
 float ihPane=0.;
 float ihPlate=0.;
 vec4 ihLocalReturn=vec4(0.);
`;

// Broad directional brushing in physical space. Screen derivatives take
// the narrow streaks out of the specular lobe before they start to crawl.
export const harbourAlloy=`
 if(ihId==0.||ihId==100.||ihId==106.||ihId==107.||ihId==120.){
  vec2 milling=abs(ihN.y)>.72?ihPos.xz:(abs(ihN.z)>.67?ihPos.xy:ihPos.zy);
  float wide=texture2D(ihField,milling*vec2(.069,.418)).g-.5;
  vec4 grain=texture2D(ihField,milling*vec2(.149,3.44)+.23);
  float distanceFade=1.-smoothstep(31.,101.,ihDistance);
  float satin=ihId==100.?1.:ihId==0.?.71:.41;
  float brushed=grain.g-.5;
  float wear=clamp(.14*wide+.207*brushed,-.108,.155);
  float shown=smoothstep(.033,.169,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)));
  float exposed=satin*(.67+.33*shown);
  metalnessFactor=mix(metalnessFactor,.79,.76*exposed);
  // Broad variations in the brushed finish survive at middle distance,
  // while fine directional scratches fade before they start to shimmer.
  float sheetFinish=.069*wide*(1.-smoothstep(56.,134.,ihDistance));
  roughnessFactor=mix(roughnessFactor,clamp(.318+sheetFinish+wear*distanceFade,.18,.51),.82*exposed);
  float slope=(grain.b-.5)*.119*exposed*distanceFade;
  vec3 brush=abs(ihN.y)>.72?vec3(0.,0.,1.):vec3(0.,1.,0.);
  normal=normalize(normal+mat3(viewMatrix)*brush*slope);
  ihPlate=exposed*distanceFade;
 }
`;

// Screen-print, framing and signage never reflect like the adjacent pane.
// The room plates already carry perspective. Keep them readable at night,
// with visibly lower transmittance beneath the top edge of each window.
export const harbourGlazing=`
 // A dark or shuttered room is still glass. The four curved vision
 // variants share the same 61-texel bays and the same mullion profile.
 if(ihCurve){
  float bayU=(ihPx.x-6.)/61.;
  float localU=fract(bayU);
  float sides=smoothstep(.041,.068,localU)*(1.-smoothstep(.977,.999,localU));
  float span=smoothstep(14.,17.,ihPx.y)*(1.-smoothstep(228.,231.,ihPx.y));
  float cap=smoothstep(1.18,2.93,abs(ihPx.y-209.5));
  float paneMask=sides*span*cap*step(0.,bayU)*step(bayU,3.97);
  ihPane=paneMask*max(.78,ihPane);
 }
 if(ihCase){
  vec2 side=min(ihLocal,1.-ihLocal);
  ihPane=max(ihPane,.78*smoothstep(.008,.053,min(side.x,side.y)));
 }
 if(ihId==119.)ihPane=max(ihPane,.91-.39*smoothstep(192.,211.,ihPx.y));
 if(ihId==99.)ihPane=max(ihPane,.73);
 if(ihId>=56.&&ihId<60.)ihPane=max(ihPane,.39);
 if(ihPane>.001){
  float dayGlass=1.-ihClimate.x;
  float viewCos=clamp(dot(ihEye,ihN),0.,1.);
  float turn=(1.-viewCos)*(1.-viewCos);
  float bay=ihSeed(floor(ihWallCenter.xz*.93+ihWallCenter.y*.27+vec2(.27,.72)));
  // Slight bow in each sheet, kept out of the silhouettes and the frames.
  vec2 filmUV=ihPx/256.;
  float nearGlass=1.-smoothstep(19.,86.,ihDistance);
  vec2 bow=sin(filmUV*6.2831853)*vec2(.0047,.0069)*(.42+nearGlass*(.31+.55*bay));
  vec3 bowN=abs(ihN.x)>.69?vec3(0.,bow.y,bow.x):vec3(bow,0.);
  normal=normalize(mix(normal,mat3(viewMatrix)*(ihN+bowN),.89*ihPane));
  float reveal=mix(.63,1.,smoothstep(.04,.29,filmUV.y));
  ${closeDetail?`
  // A thin inner seal catches light under the edge of the glazing.
  float corner=min(min(filmUV.x,1.-filmUV.x),min(filmUV.y,1.-filmUV.y));
  float gasket=(1.-smoothstep(.037,.069,corner))*(1.-smoothstep(24.,55.,ihDistance));
  reveal*=1.-.44*gasket;
  `:''}
  vec3 absorption=mix(vec3(.69,.776,.861),vec3(.284,.387,.487),dayGlass);
  diffuseColor.rgb*=mix(vec3(1.),absorption*reveal*(.79+.31*bay),ihPane);
  float roomEnergy=(ihLowShops||ihCase)?.797:.48;
  totalEmissiveRadiance*=mix(1.,mix(.952,roomEnergy,dayGlass)*reveal,ihPane);
  // A softer reflection close to the lower seal. Reuse the pane's UV
  // and existing variation so this follows the glass during destruction.
  float residue=nearGlass*(1.-smoothstep(.035,.23,filmUV.y))*(.035+.086*bay);
  roughnessFactor=mix(roughnessFactor,.094+.061*bay+.032*turn+residue,ihPane);
  metalnessFactor=mix(metalnessFactor,.077,ihPane);
 }
`;

// Several retained Town10 windows have no albedo map. Their original
// interior cards remain visible when CityNight opens the glass. In the
// closed daytime material a shallow reveal still moves with the viewer.
export const originalGlazing=`
 {
  float vertical=smoothstep(.68,.96,ihWall);
  vec3 axis=abs(ihN.x)>.7?vec3(0.,0.,1.):vec3(1.,0.,0.);
  vec2 plane=vec2(dot(ihPos,axis),ihPos.y);
  float angle=clamp(dot(ihN,ihEye),.05,1.);
  float tint=ihSeed(floor(plane/vec2(2.85,3.52)+vec2(.18,.14)));
  ihPane=(.76+.16*tint)*vertical;
  roughnessFactor=mix(roughnessFactor,.10+.056*tint,vertical);
  metalnessFactor=mix(metalnessFactor,.125,vertical);
  #ifdef OPAQUE
   vec2 cell=plane/vec2(2.85,3.52)+vec2(.18,.14);
   vec2 roomUV=fract(cell);
   vec2 travel=-vec2(dot(ihEye,axis),ihEye.y)*vec2(.938,.76)/angle;
   vec2 endAt=mix(roomUV,1.-roomUV,step(vec2(0.),travel))/max(vec2(.0001),abs(travel));
   float depth=min(1.,min(endAt.x,endAt.y));
   vec2 behind=roomUV+depth*travel;
   float back=smoothstep(.86,1.,depth);
   float blind=(1.-smoothstep(.051,.134,abs(behind.x-.25)))*step(.58,tint);
   float desk=(1.-smoothstep(.037,.062,abs(behind.y-.317)))*back;
   vec3 interior=mix(vec3(.009,.018,.027),vec3(.071,.062,.054),tint);
   interior*=.47+.58*back+.65*blind-.325*desk;
   ${closeDetail?`
   float nearRange=1.-smoothstep(22.,65.,ihDistance);
   float offset=.239+.32*tint;
   vec2 divider=roomUV+offset*travel;
   float dividerMask=(1.-smoothstep(.015,.036,abs(divider.x-mix(.72,.31,tint))))*
      smoothstep(offset-.02,offset+.02,depth)*(1.-smoothstep(.69,.81,divider.y));
   float panel=step(.43,tint)*(1.-smoothstep(.008,.024,abs(divider.y-.476)))*
      smoothstep(offset-.02,offset+.02,depth);
   interior*=1.-nearRange*(.45*dividerMask+.27*panel);
   `:''}
   diffuseColor.rgb=mix(diffuseColor.rgb,interior+.124*diffuseColor.rgb,vertical);
  #else
   // Keep the alpha selected by CityNight on the original transparent
   // sheets, with just a grazing increase in outside reflection.
   diffuseColor.a=min(.37,diffuseColor.a*(1.+1.24*pow(1.-angle,3.)));
  #endif
 }
`;

// Off-camera fallback. Replace the sky specular inside the footprint of
// an opposite wall. Out of bounds the photographed sky remains visible.
// The full-resolution material still supplies the sun glint and fine normal.
export const streetSurface=`
 {
  float exposed=max(ihPane,ihPlate*.49);
  float closeStreet=1.-smoothstep(77.,151.,ihDistance);
  if(exposed>.019&&closeStreet>.0){
   vec3 wallN=normalize(mix(ihN,normal*mat3(viewMatrix),ihPane>.1?.825:.35));
   float theta=clamp(dot(wallN,ihEye),0.,1.);
   vec3 ray=reflect(-ihEye,wallN);
   ihLocalReturn=ihStreetMirror(ihPos+wallN*.38,ray,ihClimate.x,ihClimate.w<.73);
   ihLocalReturn.a*=exposed*closeStreet;
   float roll=pow(1.-theta,3.);
   ihTrace=exposed*closeStreet*(.27+.61*roll);
  }
 }
`;
export const streetSpecular=`
 {
  float facing=clamp(dot(ihN,ihEye),0.,1.);
  float fr=pow(1.-facing,3.);
  if(ihPlate>.024&&ihClimate.x<.79){
   // Redistribute the existing shadowed key into an anisotropic lobe.
   // Reciprocal axes preserve projected area. No extra light in shade.
   vec3 n=normalize(normal*mat3(viewMatrix));
   vec3 guide=abs(n.y)>.83?vec3(0.,0.,1.):vec3(0.,1.,0.);
   vec3 along=normalize(cross(guide,n)),across=cross(n,along);
   vec3 h=ihEye+ihKeyWorld;
   h/=max(.00001,length(h));
   vec2 slope=vec2(dot(along,h),dot(across,h))/max(.042,roughnessFactor*roughnessFactor);
   float zz=dot(n,h)*dot(n,h);
   float roundD=zz+dot(slope,slope);
   float drawnD=zz+dot(slope*slope,vec2(2.81,.356));
   float shape=clamp(pow(roundD/max(.0001,drawnD),2.),.38,2.84);
   float directional=ihPlate*smoothstep(.12,.78,dot(n,ihKeyWorld))*(1.-ihClimate.x);
   reflectedLight.directSpecular*=mix(1.,shape,directional);
  }
  float amount=ihLocalReturn.a;
  float windowReflect=ihPane*(.161+.595*fr);
  float alloyReflect=ihPlate*(.295+.27*fr);
  vec3 facingLight=ihLocalReturn.rgb*(windowReflect+alloyReflect);
  reflectedLight.indirectSpecular*=1.+ihPane*(.538+.48*fr);
  reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,facingLight,amount);
 }
`;

// At the surviving street-level transparent panes keep the actual interior
// and the sightline. Reflected buildings show up mostly at oblique angles.
export function finishLobby(glass:T.MeshStandardMaterial,returns:StreetReturn){
 const previous=glass.onBeforeCompile;
 glass.customProgramCacheKey=()=>closeDetail?'Harbour / laminated lobby edge 3':'Harbour / layered lobby glazing 2';
 glass.onBeforeCompile=function(shader,renderer){
  previous.call(this,shader,renderer);
  Object.assign(shader.uniforms,returns);
  if(closeDetail)shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
   #include <emissivemap_fragment>
   float ihEtch=0.,ihSeal=0.;
   #ifdef USE_MAP
    vec2 ihSheetUV=clamp((fract(vMapUv*${atlasSize}.)*256.-5.5)/245.,0.,1.);
    vec2 ihNearEdge=min(ihSheetUV,1.-ihSheetUV);
    vec2 ihAA=clamp(fwidth(ihSheetUV),vec2(.0001),vec2(.052));
    float ihFrost=1.-smoothstep(.002,.005+ihAA.y,abs(ihSheetUV.y-.427));
    float ihDots=1.-smoothstep(.095,.164+ihAA.x*29.,abs(fract(ihSheetUV.x*29.)-.5));
    float ihClose=1.-smoothstep(7.,24.,length(vViewPosition));
    ihSeal=ihClose*(1.-smoothstep(.003,.013+ihAA.x,min(ihNearEdge.x,ihNearEdge.y)));
    ihEtch=ihFrost*ihDots*ihClose;
    roughnessFactor=clamp(roughnessFactor+.32*ihEtch+.19*ihSeal,.073,.84);
   #endif
  `);
  shader.fragmentShader=landscapeHead+shader.fragmentShader.replace('#include <opaque_fragment>',`
   vec3 point=cameraPosition-vViewPosition*mat3(viewMatrix);
   vec3 sight=normalize(cameraPosition-point);
   vec3 glassN=normalize(normal*mat3(viewMatrix));
   vec3 mirror=reflect(-sight,glassN);
   vec4 otherSide=ihStreetMirror(point+glassN*.24,mirror,ihClimate.x,ihClimate.w<.73);
   float grazing=pow(clamp(1.-abs(dot(glassN,sight)),0.,1.),2.);
   outgoingLight*=vec3(.621,.756,.864);
   outgoingLight=mix(outgoingLight,otherSide.rgb,otherSide.a*(.38+.41*grazing));
   diffuseColor.a=clamp(.153+.47*grazing+.132*otherSide.a,.13,.689);
   ${closeDetail?`
    outgoingLight=mix(outgoingLight,vec3(.034,.046,.052),.68*ihSeal);
    outgoingLight=mix(outgoingLight,vec3(.49,.56,.52),.48*ihEtch);
    diffuseColor.a=mix(diffuseColor.a,.63,max(ihSeal,.64*ihEtch));
   `:''}
   #include <opaque_fragment>
  `);
 };
 glass.needsUpdate=true;
}
