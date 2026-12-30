import * as T from 'three';
import {micro} from './micro-relief.ts';
import {substrates,substrateReady} from './substrates.ts';
import {landscapeHead,type StreetReturn} from './cinema-surfaces.ts';

type Finish='paint'|'parked'|'steel'|'bronze'|'rubber'|'glass'|'lens'|'trunk'|'leaf'|'palm';
const finished=new WeakSet<T.Material>();

// The CARLA components are in Z-up metres, the Harbour kit in Y-up metres.
// Use the source point before deformation, vehicle transforms and leaf wind.
const vertex=`
 #include <begin_vertex>
 mat4 ihPartMatrix=modelMatrix;
 #ifdef USE_INSTANCING
  ihPartMatrix=modelMatrix*instanceMatrix;
 #endif
 ihObjectPoint=position*vec3(length(ihPartMatrix[0].xyz),length(ihPartMatrix[1].xyz),length(ihPartMatrix[2].xyz));
`;

const surfaceFrame=`
 vec3 p=ihObjectPoint;
 vec3 dx=dFdx(p),dy=dFdy(p);
 vec3 vx=-dFdx(vViewPosition),vy=-dFdy(vViewPosition);
 vec3 n=cross(dx,dy);
 n*=inversesqrt(max(1.e-18,dot(n,n)));
 vec3 a=cross(abs(n.z)>.78?vec3(0.,1.,0.):vec3(0.,0.,1.),n);
 a*=inversesqrt(max(1.e-15,dot(a,a)));
 vec3 b=cross(n,a);
 vec2 plane=vec2(dot(a,p),dot(b,p));
 vec2 du=vec2(dot(a,dx),dot(b,dx)),dv=vec2(dot(a,dy),dot(b,dy));
 float footprint=max(length(dx),length(dy));
 float fade=(1.-smoothstep(9.,39.,length(vViewPosition)))*(1.-smoothstep(.009,.052,footprint));
 vec3 U=vx*dv.y-vy*du.y;
 U*=inversesqrt(max(1.e-20,dot(U,U)));
 vec3 V=cross(normal,U);
`;

// All fine layers are energy-neutral in the distance. Debris tint, damage
// and the real traffic glass interior are supplied by their original hooks.
function partDetail(kind:Finish){
 const glass=kind==='glass'||kind==='lens';
 return `{
  ${surfaceFrame}
  if(fade>.001){
   ${kind==='trunk'?`
    if(ihPartReady>.5){
     // Fixed radial wraps are unsuitable for forked branches. Project the
     // same bark along two orthogonal vertical planes, including the seesaw
     // between them near 45 degrees. Both samples share their vertical axis.
     float w=smoothstep(.24,.82,abs(n.x));
     vec2 x=vec2(p.x,p.z),y=vec2(-p.y,p.z);
     vec4 xBark=textureGrad(ihPartBark,vec3(x,4.),dx.xz,dy.xz);
     vec4 yBark=textureGrad(ihPartBark,vec3(y,4.),vec2(-dx.y,dx.z),vec2(-dy.y,dy.z));
     vec4 bark=mix(xBark,yBark,w);
     vec3 woodX=textureGrad(ihPartBark,vec3(x,9.),dx.xz,dy.xz).rgb;
     vec3 woodY=textureGrad(ihPartBark,vec3(y,9.),vec2(-dx.y,dx.z),vec2(-dy.y,dy.z)).rgb;
     diffuseColor.rgb*=mix(vec3(1.),mix(woodX,woodY,w)*(255./128.),.231*fade);
     vec2 slope=vec2(mix(-(2.*xBark.r-1.)*sign(n.y),-(2.*yBark.r-1.)*sign(n.x),w),bark.g*2.-1.);
     float upright=1.-smoothstep(.58,.94,abs(n.z));
     normal=normalize(normal+(U*slope.x+V*slope.y)*(.39*fade*upright));
     roughnessFactor=mix(roughnessFactor,clamp(.53+.4*bark.b,.54,.958),.69*fade);
     float base=1.-smoothstep(.08,1.1,p.z);
     diffuseColor.rgb*=mix(vec3(1.),vec3(.90,.951,.87),base*fade);
     ihWoodAO=1.-fade*min(.208,.285*(1.-bark.a));
    }
   `:`
    vec2 scale=${glass?'vec2(.46,.133)':kind==='steel'||kind==='bronze'?'vec2(.192,1.97)':'vec2(1.78,1.41)'};
    vec3 grit=textureGrad(ihPartMicro,plane*scale,du*scale,dv*scale).rgb-.502;
    ${glass?`
     float edge=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
     normal=normalize(normal+(U*grit.x+V*grit.y)*.012*fade);
     roughnessFactor=clamp(roughnessFactor+fade*(.088*grit.b+.016*edge),.068,.86);
    `:kind==='rubber'?`
     float ribs=sin(length(p.xz)*604.)*(1.-smoothstep(.001,.006,footprint));
     normal=normalize(normal+fade*(U*.132*grit.r+V*(.15*grit.g+.018*ribs)));
     roughnessFactor=clamp(roughnessFactor+fade*(.174*grit.b+.034*ribs),.57,.975);
     diffuseColor.rgb*=1.+fade*(.088*grit.b+.029*ribs);
    `:kind==='paint'||kind==='parked'?`
     // Orange peel beneath the varnish and individual flakes are resolved
     // only inside a few metres. Body tint and wear remain per instance.
     float flake=smoothstep(.661,.873,grit.r-grit.g+.37)*
       (1.-smoothstep(.001,.005,footprint));
     float wear=1.-smoothstep(.14,.58,p.z);
     ${kind==='parked'?`
      roughnessFactor=mix(roughnessFactor,.319+.104*wear,.80*fade);
      metalnessFactor=mix(metalnessFactor,.218,.77*fade);
     `:''}
     float peel=grit.b*(.097+wear*.066);
     roughnessFactor=clamp(roughnessFactor+fade*(peel-.065*flake),.167,.88);
     normal=normalize(normal+fade*(U*.025*grit.r+V*.031*grit.g));
     #ifdef USE_CLEARCOAT
      clearcoatNormal=normalize(clearcoatNormal+fade*.012*(U*grit.r+V*grit.g));
     #endif
     diffuseColor.rgb*=1.+fade*(.043*grit.b+.046*flake);
    `:`
     float polish=(1.-smoothstep(.002,.014,footprint));
     float brush=fade*(.39+.61*polish);
     float broad=textureGrad(ihPartMicro,plane*.24,du*.24,dv*.24).b-.5;
     float seat=1.-smoothstep(.21,.65,metalnessFactor);
     roughnessFactor=clamp(roughnessFactor+brush*(.265*grit.b+.089*broad+.052*seat),.192,.929);
     normal=normalize(normal+brush*(U*.027*grit.r+V*.156*grit.g));
     diffuseColor.rgb*=1.+brush*(.116*grit.b+.081*broad);
     ${kind==='bronze'?'diffuseColor.rgb*=mix(vec3(1.),vec3(.82,.975,.94),smoothstep(.063,.34,broad)*brush*.54);':''}
    `}
   `}
  }
 }`
}

const glazing=`
 {
  float range=length(vViewPosition);
  if(range<51.&&roughnessFactor<.49){
   vec3 n=normalize(normal*mat3(viewMatrix));
   vec3 eye=normalize(vViewPosition*mat3(viewMatrix));
   vec3 p=cameraPosition-vViewPosition*mat3(viewMatrix);
   float grazing=pow(1.-clamp(dot(eye,n),0.,1.),2.);
   vec4 returnLight=ihStreetMirror(p+n*.16,reflect(-eye,n),ihClimate.x,true);
   float share=(1.-smoothstep(25.,51.,range))*returnLight.a*(.16+.41*grazing);
   reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,
    returnLight.rgb*(.18+.58*grazing),share*(1.-smoothstep(.21,.62,roughnessFactor)));
  }
 }`;

function leafSkin(palm:boolean){return `{
 vec3 root=ihObjectPoint;
 float leafRange=length(vViewPosition);
 float factor=1.-smoothstep(14.,66.,leafRange);
 vec2 grain=vec2(root.x+.43*root.z,root.y-.35*root.x+.19*root.z);
 vec2 uv=grain*${palm?'vec2(.74,1.29)':'vec2(1.23,1.57)'};
 #ifdef USE_MAP
  uv+=vMapUv*vec2(.109,.23);
 #endif
 vec2 gradX=dFdx(uv),gradY=dFdy(uv);
 if(factor>.001){
  vec3 veins=textureGrad(ihPartMicro,uv,gradX,gradY).rgb-.5;
  float cluster=.5+.5*sin(dot(root,vec3(.84,.47,.97))+2.17*sin(dot(root,vec3(.127,.89,.32))));
  float fibre=veins.b*.123;
  vec3 autumn=mix(vec3(1.069,.99,.912),vec3(.93,1.083,1.016),cluster);
  diffuseColor.rgb*=mix(vec3(1.),autumn*(1.+fibre),factor);
  roughnessFactor=clamp(roughnessFactor+factor*(veins.b*.22-.108*cluster),.467,.94);
  // Perturb by a small vector in the surface tangent plane. This does
  // not displace any alpha silhouette or change root/branch movement.
  vec3 along=mat3(viewMatrix)*vec3(.173,.955,.237);
  along-=normal*dot(along,normal);
  normal=normalize(normal+factor*.129*(along*veins.g+cross(normal,along)*veins.r));
  metalnessFactor=0.;
 }
}`}

const transmission=`
 #if NUM_DIR_LIGHTS > 0
 {
  vec3 key=directionalLights[0].direction;
  float through=clamp(dot(-normalize(vViewPosition),key),0.,1.);
  float leafBack=max(0.,dot(-normal,key));
  float shape=.008+.034*leafBack+.069*through*through;
  // Scale by the available diffuse return to avoid glowing in deep shade.
  float shelter=clamp(dot(reflectedLight.indirectDiffuse,vec3(1.4,2.3,1.6)),.21,1.);
  vec3 dye=diffuseColor.rgb*vec3(1.12,1.054,.81);
  reflectedLight.indirectDiffuse+=dye*directionalLights[0].color*shape*shelter;
 }
 #endif
`;

export function finishPart(m:T.MeshStandardMaterial,kind:Finish,returns?:StreetReturn){
 if(finished.has(m))return;
 finished.add(m);
 const prior=m.onBeforeCompile,key=m.customProgramCacheKey();
 const leaf=kind==='leaf'||kind==='palm';
 const mirror=(kind==='glass'||kind==='paint'||kind==='parked')&&!!returns;
 // All five retained vehicle paint slots point to the same road texture
 // in Town10 V6. Substitute only those channels in the Harbour program.
 // Preserve source tint, instance colour, light maps and the actual mesh.
 const paint=kind==='parked'?new T.Color([0x59666d,0x754841,0x7892ac,0x365964,0x745b41,0x999d99][Number(m.name.at(-1))-2]??0x50636a):null;
 m.customProgramCacheKey=()=>key+'/harbour-part-2/'+kind+(mirror?'/mirror':'');
 m.onBeforeCompile=function(shader,renderer){
  prior.call(this,shader,renderer);
  const vary='varying vec3 ihObjectPoint;\n';
  shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',vertex);
  let head=vary;
  if(kind==='trunk'){
   head+='uniform highp sampler2DArray ihPartBark; uniform float ihPartReady;\n';
   shader.uniforms.ihPartBark=substrates;shader.uniforms.ihPartReady=substrateReady
  }else{
   head+='uniform sampler2D ihPartMicro;\n';shader.uniforms.ihPartMicro=micro
  }
  if(mirror){head+=landscapeHead;Object.assign(shader.uniforms,returns)}
  let source=shader.fragmentShader;
  if(paint){
   head+='uniform vec3 ihParkPaint;\n';
   shader.uniforms.ihParkPaint={value:paint};
   source=source.replace('#include <map_fragment>','diffuseColor.rgb*=ihParkPaint;')
    .replace('#include <roughnessmap_fragment>','float roughnessFactor=.32;')
    .replace('#include <metalnessmap_fragment>','float metalnessFactor=.26;')
    .replace('#include <normal_fragment_maps>','')
    .replace('#include <aomap_fragment>','')
  }
  if(leaf){
   // Preserve the imported alpha test and foreground cutaway. Reduce the
   // dark fringe of the filtered silhouette without growing the cards.
   source=source.replace('#include <alphatest_fragment>',`
    #if defined(USE_MAP) && defined(USE_ALPHATEST)
     float border=1.-smoothstep(alphaTest,min(1.,alphaTest+.28),diffuseColor.a);
     diffuseColor.rgb*=1.+.103*border;
    #endif
    #include <alphatest_fragment>
   `);
  }
  const response=leaf?leafSkin(kind==='palm'):partDetail(kind);
  const shading=leaf?transmission:mirror?glazing:'';
  source=source.replace('#include <emissivemap_fragment>',
   '#include <emissivemap_fragment>\n'+(kind==='trunk'?'float ihWoodAO=1.;\n':'')+response)
   .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n'+shading);
  if(kind==='trunk'&&!m.aoMap)source=source.replace('#include <aomap_fragment>',
   '#include <aomap_fragment>\n reflectedLight.indirectDiffuse*=ihWoodAO;');
  shader.fragmentShader=head+source
 };
 m.needsUpdate=true
}


// The outer shelf is one vertex-coloured mesh, hundreds of metres from the
// play area. Keep its existing Lambert lighting. Project the shared field at
// landscape scale so the material remains readable in flight without tiny
// repeating road textures, added geometry or another backdrop layer.
export function shelfMaterial(m:T.MeshLambertMaterial,field:{value:T.Texture}){
 const prior=m.onBeforeCompile,key=m.customProgramCacheKey();
 m.customProgramCacheKey=()=>key+'/harbour-tidal-shelf-1';
 m.onBeforeCompile=function(s,r){
  prior.call(this,s,r);
  s.uniforms.ihShoreField=field;
  s.fragmentShader='uniform sampler2D ihShoreField;\n'+s.fragmentShader.replace('#include <normal_fragment_maps>',`
   #include <normal_fragment_maps>
   {
    vec3 p=cameraPosition-vViewPosition*mat3(viewMatrix);
    vec3 face=normal*mat3(viewMatrix);
    float steep=smoothstep(.18,.69,1.-abs(face.y));
    vec2 site=p.xz*.0037;
    vec4 runoff=texture2D(ihShoreField,site+vec2(.37,.17));
    vec2 slopeUV=vec2(dot(p.xz,vec2(.82,.575))*.0057,p.y*.023);
    vec4 ledge=texture2D(ihShoreField,slopeUV+runoff.rg*.06);
    vec4 grove=texture2D(ihShoreField,mat2(.8,.6,-.6,.8)*site*3.17+.071*runoff.ba);
    float damp=1.-smoothstep(-2.6,.8,p.y+.8*(runoff.g-.5));
    float rock=smoothstep(.19,.78,steep+.36*(ledge.r-.5));
    float distanceFade=1.-smoothstep(485.,985.,length(vViewPosition));
    float forest=(1.-rock)*smoothstep(2.,13.,p.y)*(1.-smoothstep(76.,195.,p.y));
    float height=mix(.25*(grove.g-.5),.32*(ledge.g-.5),rock)+.187*(runoff.r-.5);
    vec3 tint=mix(vec3(1.),mix(vec3(.84,.954,.82),vec3(1.073,1.038,.941),grove.r),forest);
    tint=mix(tint,vec3(1.112,1.037,.928),rock*.49);
    diffuseColor.rgb*=mix(vec3(1.),tint*(1.+height-.239*damp),distanceFade);
    vec2 grit=mix(grove.ba-.5,ledge.ba-.5,rock);
    vec3 delta=vec3(grit.x,rock*grit.y,grit.y);
    normal=normalize(normal+mat3(viewMatrix)*delta*.273*distanceFade);
   }
  `)
 };
 m.needsUpdate=true
}

// Match actual Town10 material slots. Transparent water, windows with an
// authored interior, lamp emitters and road paint retain their own paths.
export function retainedPart(m:T.MeshStandardMaterial,returns:StreetReturn){
 const n=m.name;
 const kind:Finish|undefined=
  /^(?:MexicanFanPalm_Main_Trunk[13]?|Palm_Branch_Section|Palm_Bark|Palm_Stem|M_Cypress_Bark|M_PlatanusTrunk|MI_Aporosa_trunk)$/i.test(n)?'trunk':
  /^(?:MexicanFanPalm_Main_Leaf|Palm|CoconutPalm)$/i.test(n)?'palm':
  /^(?:MI_(?:Cypress_leaves_01|Aporosa_leaves_01|GrassLeaf_0[1-5]|Grass_01|Bush|longLeavesBush|Dandelion)|M_Poppy|Harbour reeds)$/i.test(n)?'leaf':
  /^(?:GlassInstance|Glass_Inst|M_GuardShelterWin|MI_StandNewsGlass|MI_BusStopWindows|MI_Glass_(?:Ext|Int)|MI_FactoryGlassDark|VolvoFm7Truck_Glass_mat)$/i.test(n)?'glass':
  /^(?:CarLight_Glass|MI_ParkLights_glass|MI_Focus_Light)$/i.test(n)?'lens':
  /^(?:Rubber(?:_Inst)?|plastiCbLACK|MI_BinWheels)$/i.test(n)?'rubber':
  /^MI_BodyWStaticMesh[24567]$/i.test(n)?'parked':
  /^(?:M_GuardShelterWalls|MI_(?:BusStop(?:_v[123])?|Barrel|Bench03|TrashCans?|TrashCan0[13]|MuseumGate|machineGate)|M_(?:TrafficLight|LightPost))$/i.test(n)?'paint':
  /^(?:Twilight bronze)$/i.test(n)?'bronze':
  /^(?:M_AdvertiseMetal|Metal|VespaMetal|YamahaMetal|MI_RailTrack02|M_aluminium_2|PolishedAluminiumWhite(?:_Inst)?|BrushedAluminiumBlack_Inst|M_StreetLight_Group[123]|Vh_Car_\w+_CoverWheelMat_BaseColor_Mat)$/i.test(n)?'steel':undefined;
 if(kind)finishPart(m,kind,returns)
}

