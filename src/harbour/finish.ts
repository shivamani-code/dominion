import {retainedPart,shelfMaterial} from './surface-parts.ts';
import {substrates,substrateReady,loadSubstrates} from './substrates.ts';
import {harbourPresentation} from './presentation.ts';
import {powerHead,powerReturn} from './power-return.ts';
import {closeDetail} from './closeup.ts';
import {loadMicro,micro,relief} from './micro-relief.ts';
import * as T from 'three';
import type {TimeOfDay} from '../lighting.ts';
import type {HarbourKit} from './kit.ts';
import {canyonHead,canyonSurface} from './canyon.ts';
import {gridHead,gridLighting} from './light-grid.ts';
import {retainedFinish,reclad} from './reclad.ts';
import {sidewalkFinish,asphaltFinish,roadSpecular} from './paving.ts';
import {atlasSize} from './atlas.ts';
import {harbourPolish,harbourCinema} from './polish.ts';
import {finishLobby,reflectionBasis,reflectionOutput,harbourAlloy,harbourGlazing,originalGlazing,streetSurface,streetSpecular,type StreetReturn} from './cinema-surfaces.ts';
import {metalAndStone,bayBasis,windowKey,windowDetail,harbourAir} from './surface-polish.ts';
import {displayPlates,displayHead,displaySurface} from './shopglass.ts';

// Packed, tileable field shared between the asphalt and masonry shaders and
// the optical pass. Only UV frequency changes between soot and aggregate.
const fieldUrl=new URL('./surface-field.bin',import.meta.url);
// Start the local detail streams alongside the HDR and map requests.
// Keep the existing neutral maps valid on a failed or truncated response.
let streaming:ReturnType<typeof startSurfaceReads>|undefined;
function startSurfaceReads(){
 const field=fetch(fieldUrl).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null);
 const wear=new T.TextureLoader().loadAsync(new URL('./road-wear.png',import.meta.url).href).catch(()=>null);
 const detail=closeDetail?Promise.all([loadMicro(),loadSubstrates()]):Promise.resolve();
 return {field,wear,detail}
}
export function streamSurfaces(){return streaming??=startSurfaceReads()}
const retainedMineral=/^(?:MI_Wall12|M_MuseumWall|T_Wall15|MI_StreetFountain|MI_PlantPot0[26]|M_PlantPot03|M_planter01|MI_tilesOLD_v2)$/i;
const ground=/^(?:MI_(?:Sidewalk|Asphalt|Road_01|Concrete_0[123])|M_Asphalt01|M_Stone|M_Road_03_LM[YW])/i;
const windowSlot=/^MI_(?:Block14_Glass|Glass_Block12|Hotel_Glass1?|Skyscraper_0[123]_Glass|SKY_05_Glass|Ap_Glass|Glass_Apartment04)$/i;
const older=/^(?:MI_(?:Block14|Glass_Apartment|Glass_Block|Ap_|Hotel|Skyscraper|SKY_05)|IM_Block13)/i;
const head=`
uniform sampler2D ihField;
uniform vec4 ihClimate; // dusk, surface moisture, seconds, close detail
float ihSeed(vec2 n){
 vec3 p=fract(vec3(n.xyx)*vec3(.1031,.1197,.1273));
 p+=dot(p,p.yzx+31.17);return fract((p.x+p.y)*p.z);
}
`;

// The inner room is a view-dependent intersection with five virtual
// surfaces behind the real outer pane. It has no navigation or depth write.
// The optical grid uses the same dimensions as the window atlas painter.
const rooms=`
 if(ihId>=8.0 && ihId<32.0 && ihWall>.76 && ihDistance<143.0){
  bool stone=ihId>=16.0&&ihId<24.0;
  bool retail=ihId>=24.0&&ihId<28.0;
  float count=stone?3.0:(retail?4.0:5.0);
  float pad=stone?13.0:3.0;
  float pitch=242.0/count;
  float cell=floor((ihPx.x-7.0)/pitch);
  vec2 pane=vec2((ihPx.x-7.0-cell*pitch-pad)/(pitch-2.0*pad),
   1.-(ihPx.y-(stone?30.0:(retail?48.0:13.0)))/(stone?174.0:(retail?188.0:201.0)));
  if(cell>=0.0&&cell<count&&all(greaterThan(pane,vec2(.018)))&&all(lessThan(pane,vec2(.982)))){
   vec3 tangent=normalize(cross(vec3(0,1,0),ihN))*ihMirror;
   vec3 eye=ihEye;
   float incidence=clamp(dot(ihN,eye),.025,1.0);
   float openLight=ihSeed(vec2(cell+ihId*4.,floor(ihPos.y/3.9)));
   vec3 ray=vec3(-dot(tangent,eye)*1.71,-eye.y*.98,incidence);
   vec2 border=mix(pane,1.-pane,step(vec2(0),ray.xy))/max(abs(ray.xy),vec2(.001));
   float depth=min(1./incidence,min(border.x,border.y));
   vec3 hit=vec3(pane,0)+ray*depth;
   float rear=step(.996,hit.z);
   float ceiling=step(.994,hit.y);
   float floorBand=1.-step(.004,hit.y);
   float corner=min(min(pane.x,1.-pane.x),min(pane.y,1.-pane.y));
   float viewWeight=(1.-smoothstep(76.,144.,ihDistance))*smoothstep(.02,.063,corner);
   ${harbourCinema?'ihPane=viewWeight;':''}
   float division=abs(fract(hit.x*3.+.5)-.5);
   float furnishing=(1.-smoothstep(.17,.205,hit.y))*step(.075,division)*rear;
   float interior=mix(.55,.77,rear)+.35*ceiling-.29*floorBand-.36*furnishing;
   interior*=.61+.39*smoothstep(.02,.28,hit.z);
   float glassEdge=pow(1.-incidence,3.);
   float shade=mix(.31,.95,incidence);
   vec3 ink=mix(vec3(.036,.051,.065),vec3(.18,.154,.111),openLight);
   vec3 recess=mix(ink*.43,diffuseColor.rgb*interior,.81);
   diffuseColor.rgb=mix(diffuseColor.rgb,recess*shade,viewWeight*.89);
   float strip=ceiling*(1.-smoothstep(.033,.061,abs(hit.z-.53)))*step(.12,hit.x)*step(hit.x,.88);
   vec3 warm=mix(vec3(1.,.63,.31),vec3(.62,.89,1.),step(.61,openLight));
   totalEmissiveRadiance*=mix(1.,.47+interior*.52,viewWeight);
   totalEmissiveRadiance+=viewWeight*warm*strip*(.02+ihClimate.x*.72)*step(.42,openLight);
   float skyline=pow(clamp(.51+reflect(-eye,ihN).y*.72,0.,1.),2.);
   ${harbourCinema?'':'totalEmissiveRadiance+=(1.-ihClimate.x*.95)*vec3(.147,.211,.273)*skyline*(.37+.76*glassEdge);'}
   roughnessFactor=mix(roughnessFactor,.152+.066*openLight,viewWeight);
   metalnessFactor=.025;
  }
 }
`;
const paneFinish=harbourPolish?rooms
 .replace('float openLight=ihSeed(vec2(cell+ihId*4.,floor(ihPos.y/3.9)));',windowKey)
 .replace('metalnessFactor=.025;','metalnessFactor=.025;'+windowDetail):rooms;
const mapped=`
 vec2 ihUV=vec2(vMapUv.x,1.-vMapUv.y)*${atlasSize}.;
 float ihId=dot(floor(ihUV),vec2(1.,${atlasSize}.));
 vec2 ihPx=fract(ihUV)*256.;
 vec2 ihDx=dFdx(vMapUv),ihDy=dFdy(vMapUv);
 float ihMirror=sign(ihDx.x*ihDy.y-ihDx.y*ihDy.x);
 bool ihFacade=ihId>=8.&&ihId<32.;
 bool ihScreen=(ihId>=32.&&ihId<56.)||(ihId>=64.&&ihId<68.)||(ihId>=72.&&ihId<80.)||(ihId>=88.&&ihId<98.)||(ihId>=108.&&ihId<=118.&&ihId!=109.);
 bool ihSensitive=ihScreen||ihId==80.||ihId==99.||ihId==6.||(ihId>=56.&&ihId<60.);
 float ihMineral=(ihId==101.||ihId==1.||ihId==2.||ihId==3.||ihId==85.||ihId==16.||ihId==19.)?1.:.32;
`;
const finish=`
 if(ihDistance<108.&&!ihSensitive){
  // Use world metres rather than panel UVs. The original map still
  // determines road markings, colour, seams and worn pavement normals.
  vec2 coord=abs(ihN.y)>.64?ihPos.xz:(abs(ihN.x)>.64?ihPos.zy:ihPos.xy);
  vec4 small=texture2D(ihField,coord*.294);
  vec4 large=texture2D(ihField,coord*.037+vec2(.113,.741));
  float grime=smoothstep(.43,.92,large.r)*(.25+.75*(1.-smoothstep(.25,3.4,ihPos.y)));
  float closeUp=(1.-smoothstep(37.,107.,ihDistance))*ihClimate.w;
  float variation=(small.g-.5)*.55+(large.g-.5)*.17+(large.r-.5)*.115;
  float porous=ihMineral;
  diffuseColor.rgb*=1.+closeUp*(variation*porous-.21*grime);
  diffuseColor.rgb*=mix(vec3(1),vec3(1.,.923,.854),grime*closeUp*.76);
  roughnessFactor=clamp(roughnessFactor+closeUp*(.115*(small.r-.5)+.084*grime),.095,1.);
  vec2 grit=(small.ba-.5)*(.27*porous+.046)*closeUp;
  vec3 worldBump=abs(ihN.y)>.64?vec3(grit.x,0.,grit.y):(abs(ihN.x)>.64?vec3(0.,grit.y,grit.x):vec3(grit,0.));
  normal=normalize(normal+mat3(viewMatrix)*worldBump);
  if(ihN.y>.82 && ihPos.y<.57 && ihPos.y>-.63){
   float basin=large.r*.72+small.r*.28;
   float wet=smoothstep(.76-.415*ihClimate.y,.92-.37*ihClimate.y,basin)*ihClimate.y;
   float pooling=smoothstep(.29,.74,wet);
   diffuseColor.rgb*=1.-.31*wet;
   roughnessFactor=mix(roughnessFactor,mix(.42,.089,pooling),min(1.,wet*1.62));
   normal=normalize(mix(normal,mat3(viewMatrix)*ihN,pooling*.59));
  }
 }
`;
// At distance, high glass is above the densest part of the sea haze.
const fog=`
#if defined(USE_FOG) && defined(FOG_EXP2)
 float ihAir=1.-.435*smoothstep(24.,217.,ihPos.y*.73+cameraPosition.y*.27);
 float ihDepth=max(0.,vFogDepth)*fogDensity*ihAir;
 float ihOpacity=1.-exp(-ihDepth*ihDepth);
 vec3 ihAtmosphere=fogColor*mix(vec3(1.),vec3(.77,.909,1.087),smoothstep(28.,214.,ihPos.y));
 gl_FragColor.rgb=mix(gl_FragColor.rgb,ihAtmosphere,ihOpacity);
#else
 #include <fog_fragment>
#endif
`;

export function finishes(kit:HarbourKit){
 const tiny=new T.DataTexture(new Uint8Array([128,128,128,128]),1,1);tiny.needsUpdate=true;
 const field={value:tiny},climate={value:new T.Vector4(0,.4,0,1)};
 const neutralRoad=new T.DataTexture(new Uint8Array([0,0,128,255]),1,1);
 neutralRoad.needsUpdate=true;
 const wear={value:neutralRoad as T.Texture};
 const displays=displayPlates(),grid=kit.radiance.grid,district={value:grid.map};
 const canyon=kit.radiance.canyon;
 const returns:StreetReturn={ihKeyWorld:{value:new T.Vector3(0,1,0)},ihHeights:{value:canyon.texture},ihClimate:climate,ihDistrict:district};
 let source:T.DirectionalLight|undefined;
 function aim(){
  if(source)returns.ihKeyWorld.value.subVectors(source.position,source.target.position).normalize()
 }
 const materials=new Set<T.MeshStandardMaterial>();
 const setTime=(time:TimeOfDay)=>{
  climate.value.x=({day:0,morning:.05,evening:.72,night:1})[time];
  climate.value.y=({day:.29,morning:.54,evening:.77,night:.94})[time];
 };
 function attach(m:T.MeshStandardMaterial,kind:'skin'|'road'|'block'|'loose'){
  const oldGlass=harbourCinema&&kind==='block'&&windowSlot.test(m.name);
  const curb=closeDetail&&kind==='road'&&/curb|gutter/i.test(m.name);
  if(!m.isMeshStandardMaterial||materials.has(m)||(!oldGlass&&(m.transparent||(!m.map&&!curb))))return;
  materials.add(m);
  const previous=m.onBeforeCompile,original=m.customProgramCacheKey();
  const loose=kind==='loose',atlas=kind==='skin'||loose;
  const lining=kind==='block'&&!oldGlass?retainedFinish(m.name):'';
  const pavement=loose?'loose':curb?'curb':kind==='road'?/sidewalk/i.test(m.name)?'walk':/asphalt|road_01/i.test(m.name)?'asphalt':/^M_Road_03_LM/i.test(m.name)?'paint':/^(?:M_Stone|MI_tilesOLD|MI_StreetFountain)/i.test(m.name)?'stone':'concrete':'';
  if(pavement==='asphalt'){
   // Drop the old baked hardware shadows and relief, retain the light map.
   m.aoMap=null;m.normalMap=null;m.bumpMap=null;m.metalnessMap=null;m.roughnessMap=null;
  }
  const packed=!!m.roughnessMap&&m.roughnessMap===m.aoMap&&m.roughnessMap===m.metalnessMap;
  const local=harbourCinema&&!loose&&(atlas||oldGlass||pavement==='asphalt'||!!lining);
  m.customProgramCacheKey=()=>original+(harbourCinema?'/harbour-cinema-1/':harbourPolish?'/harbour-finish-12/':'/harbour-finish-11/')+kind+pavement+lining+(oldGlass?'pane':'')+(closeDetail?'-substrates3':'')+(packed?'-orm':'')+(harbourPresentation?'-glance2':'');
  m.onBeforeCompile=function(program,renderer){
   previous.call(this,program,renderer);
   if(!program.fragmentShader.includes('#include <normal_fragment_begin>')||
      !program.fragmentShader.includes('#include <emissivemap_fragment>'))return;
   program.uniforms.ihClimate=climate;program.uniforms.ihField=field;program.uniforms.ihDistrict=district;
   if(pavement==='asphalt'){
    program.uniforms.ihRoadWear=wear;
    program.fragmentShader='uniform sampler2D ihRoadWear;\n'+program.fragmentShader;
   }
   if(atlas&&!loose)Object.assign(program.uniforms,displays.uniforms,{ihHeights:{value:canyon.texture}});
   if(local)Object.assign(program.uniforms,returns);
   const microDetail=closeDetail&&pavement!=='paint'?relief(kind==='loose'?'skin':kind,pavement,oldGlass,!!lining):'';
   if(microDetail){
    if(atlas){
     const vary='varying vec3 ihAssembly;\n';
     program.vertexShader=vary+program.vertexShader.replace('#include <begin_vertex>',
       '#include <begin_vertex>\n ihAssembly=position;');
     program.fragmentShader=vary+program.fragmentShader;
    }
    // The source ORM is one texture. Reuse its exact UV and sample on all
    // channels, leaving texture units free for local glass and shadows.
    let ao=T.ShaderChunk.aomap_fragment;
    if(packed){
     ao=ao.replace('texture2D( aoMap, vAoMapUv )','texelRoughness');
     program.fragmentShader=program.fragmentShader.replace('#include <metalnessmap_fragment>',
      T.ShaderChunk.metalnessmap_fragment.replace('texture2D( metalnessMap, vMetalnessMapUv )','texelRoughness'));
    }
    // The scan and the tile describe the same face. Use the stronger
    // occlusion only, applied to the indirect contribution by Three.
    ao=ao.replace('aoMapIntensity + 1.0;', 'aoMapIntensity + 1.0;\n ambientOcclusion=min(ambientOcclusion,ihOcclusion);');
    program.fragmentShader=program.fragmentShader.replace('#include <aomap_fragment>',ao+`
     #ifndef USE_AOMAP
      reflectedLight.indirectDiffuse*=ihOcclusion;
      reflectedLight.indirectSpecular*=mix(1.,ihOcclusion,roughnessFactor);
     #endif
    `);
    program.uniforms.ihMicro=micro;
    program.uniforms.ihLibrary=substrates;program.uniforms.ihScanReady=substrateReady;
    program.fragmentShader='uniform highp sampler2DArray ihLibrary; uniform float ihScanReady;\n'+program.fragmentShader;
    program.fragmentShader='uniform sampler2D ihMicro;\n'+program.fragmentShader;
   }
   const basis=`
     vec3 ihN=normalize(normal*mat3(viewMatrix));
     vec3 ihPos=cameraPosition-vViewPosition*mat3(viewMatrix);
     float ihDistance=length(vViewPosition);
     vec3 ihEye=(cameraPosition-ihPos)/max(.001,ihDistance);
     float ihWall=1.-abs(ihN.y);
     ${local?reflectionBasis:loose?'float ihPlate=0.;float ihPane=0.;':''}
     ${pavement==='asphalt'?'float ihRoadBed=1.;':''}
   `;
   const metal=harbourPolish?metalAndStone+(harbourCinema?harbourAlloy:''):'';
   const mirror=harbourCinema?harbourGlazing+streetSurface:canyonSurface;
   const bay=harbourPolish?bayBasis.replaceAll('IH_ATLAS',atlasSize+'.'):'';
   const visual=loose?mapped+`
    ihPlate=(ihId==100.||ihId==0.||ihId==106.||ihId==107.)?.58:0.;
    ihPane=ihId==99.?1.:0.;
   `:pavement==='paint'?`
    vec2 ink=texture2D(ihField,ihPos.xz*.63).rg;
    float chip=smoothstep(.69,.91,ink.g)*ihClimate.w*(1.-smoothstep(12.,39.,ihDistance));
    diffuseColor.rgb=mix(diffuseColor.rgb*(.84+.19*ink.r),vec3(.056,.06,.065),chip*.81);
    ${harbourPolish?`
    float chalk=1.-smoothstep(18.,64.,ihDistance);
    float scuff=chalk*smoothstep(.36,.82,ink.r+.27*(ink.g-.5));
    diffuseColor.rgb*=mix(vec3(1.),vec3(.876,.864,.826),.67*chalk);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.066,.068,.072),.19*scuff);
    `:''}

    roughnessFactor=clamp(.71+.14*chip-.24*ihClimate.y,.35,.95);
   `:pavement==='asphalt'?asphaltFinish:atlas?mapped+bay+finish+metal+paneFinish+displaySurface+mirror+`
    // Only the luminous ink scrolls. The type and frame stay stable.
    if(ihScreen){
     float signGain=ihId<40.?1.58:1.23;
     float refresh=1.-smoothstep(0.,.049,abs(fract(ihPx.y/256.-ihClimate.z*.165+ihId*.17)-.5));
     float signMask=ihId>=64.&&ihId<80.?1.:0.;
     totalEmissiveRadiance*=mix(.77,signGain,ihClimate.x)+refresh*.163*signMask;
     diffuseColor.rgb*=mix(.75,.59,ihClimate.x);
    }
   `:`bool ihSensitive=false;float ihMineral=`+(kind==='road'?'1.':'.57')+';\n'+finish+(pavement==='walk'?sidewalkFinish:'');
   const skinCoat=lining?'bool ihIndustrial='+(lining==='garage')+';bool ihArchive='+(lining==='archive')+';\n'+reclad:'';
   const liningReflection=!local||atlas||pavement==='asphalt'?'':(oldGlass?originalGlazing:
    'ihPlate=.53*ihWall*(1.-smoothstep(.44,.65,roughnessFactor));')+streetSurface;
   // A power near a doorway also reaches the kerb and pavement. Reuse the
   // event lights without enabling facade reflections on dry stone.
   const streetEdge=pavement==='walk'||pavement==='curb';
   const spill=harbourPresentation&&(local||streetEdge)?`
    if(ihDistance<42.){
     float gloss=(1.-roughnessFactor);
     reflectedLight.indirectSpecular+=ihGlance(ihPos,normalize(normal*mat3(viewMatrix)),ihEye,roughnessFactor,metalnessFactor)
       *${streetEdge?'(.016+.12*gloss*gloss)':'(.027+.26*gloss*gloss)'}*(1.-smoothstep(29.,42.,ihDistance));
    }
   `:'';
   if(spill){
    Object.assign(program.uniforms,powerReturn(returns).uniforms);
    program.fragmentShader=powerHead+program.fragmentShader
   }
   const specular=local?(pavement==='asphalt'?roadSpecular:streetSpecular):'';
   const leaf=closeDetail&&atlas?`
    if(ihId==80.){
     float young=step(128.,ihPx.x);
     float rangeFade=1.-smoothstep(13.,48.,ihDistance);
     float leafTone=sin(dot(ihAssembly,vec3(.83,1.22,.79))+.42*sin(ihAssembly.y*2.87));
     vec3 variation=mix(vec3(.96,1.04,.927),vec3(1.092,.974,.896),.5+.5*leafTone);
     diffuseColor.rgb*=mix(vec3(1.),variation,rangeFade);
     roughnessFactor=clamp(.78-.122*young+.058*leafTone,.56,.88);
     metalnessFactor=0.;
    }
   `:'';
   const scatter=closeDetail&&atlas?`
    #if NUM_DIR_LIGHTS > 0
     if(ihId==80.){
      vec3 sunDir=directionalLights[0].direction;
      float back=max(0.,dot(-normal,sunDir));
      float lobe=pow(max(0.,dot(-normalize(vViewPosition),sunDir)),3.);
      float scatter=(.012+.053*back+.042*lobe)*mix(.39,1.,step(128.,ihPx.x));
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.09,.993,.71)*directionalLights[0].color*scatter;
     }
    #endif
   `:'';
   if(local)program.fragmentShader=program.fragmentShader.replace('#include <opaque_fragment>',reflectionOutput);
   program.fragmentShader=head+(loose?'':gridHead)+(atlas&&!loose?displayHead:'')+((atlas||local)&&!loose?canyonHead:'')+program.fragmentShader
    .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\n'+basis)
    .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+visual+skinCoat+liningReflection+microDetail+leaf)
    .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n'+(loose?'':gridLighting)+specular+spill+scatter)
    .replace('#include <fog_fragment>',harbourPolish?harbourAir:fog);
  };
  m.needsUpdate=true
 }
 async function install(root:T.Object3D,sun?:T.DirectionalLight){
  if(typeof document==='undefined')return;
  if(harbourCinema){
   source=sun;aim();
   const panes=new Set<T.MeshStandardMaterial>();
   kit.root.traverse(node=>{
    const m=(node as T.Mesh).material;
    if(m instanceof T.MeshStandardMaterial&&m.name==='Harbour / laminated storefront glazing')panes.add(m);
    else if(closeDetail&&m instanceof T.MeshLambertMaterial&&node.name==='Estuary / tidal shelf, forest and distant ridges')
      shelfMaterial(m,field);
   });
   for(const m of panes)finishLobby(m,returns);
  }
  const streams=streamSurfaces();
  displays.load();grid.init(kit.members);canyon.init(kit.members);
  attach(kit.atlas.surface,'skin');
  if(closeDetail)attach(kit.atlas.off,'loose');
  root.traverse(node=>{
   const m=node as T.Mesh;if(!m.isMesh)return;
   for(const mat of Array.isArray(m.material)?m.material:[m.material]){
    if(ground.test(mat.name)||(closeDetail&&(retainedMineral.test(mat.name)||/^(?:MI_|M_)(?:dirty)?(?:Curb|Gutter)/i.test(mat.name))))attach(mat as T.MeshStandardMaterial,'road');
    else if(older.test(mat.name)||retainedFinish(mat.name))attach(mat as T.MeshStandardMaterial,'block');
    else if(closeDetail&&mat instanceof T.MeshStandardMaterial)retainedPart(mat,returns)
   }
  });
  try{
   const [data,road]=await Promise.all([streams.field,streams.wear,streams.detail]);
   streaming=undefined;
   if(road){
    road.flipY=false;road.anisotropy=2;road.name='Harbour / road survey';
    road.needsUpdate=true;wear.value=road;neutralRoad.dispose()
   }
   if(!data)return;
   const bytes=new Uint8Array(data);
   if(bytes.length!==512*512*4)return;
   const map=new T.DataTexture(bytes,512,512);
   map.wrapS=map.wrapT=T.RepeatWrapping;map.minFilter=T.LinearMipmapLinearFilter;
   map.magFilter=T.LinearFilter;map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true;
   map.name='Harbour / rain, aggregate and relief';field.value=map;tiny.dispose()
  }catch{ /* Original PBR maps stay active on an interrupted asset read. */ }
 }
 function stats(){
  const dimensions=(t:T.Texture)=>{const image=t.image as {width?:number,height?:number,depth?:number}|null;return [image?.width??0,image?.height??0,image?.depth??1]};
  const atlas=kit.atlas.surface;
  return {attached:materials.size,field:dimensions(field.value),wear:dimensions(wear.value),
   micro:dimensions(micro.value),library:dimensions(substrates.value),scans:substrateReady.value,
   atlas:[atlas.map,atlas.normalMap,atlas.roughnessMap,atlas.emissiveMap].map(t=>t&&dimensions(t))}
 }
 return {field,climate,district,returns,setTime,install,stats,update(dt:number,low:boolean,balanced=false){
  if(harbourCinema)aim();
  grid.flush();canyon.flush();climate.value.z+=dt;climate.value.w=low?.62:balanced?.944:1;
 }};
}
