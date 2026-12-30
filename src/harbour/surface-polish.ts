import {closeDetail} from './closeup.ts';
// All samples use Harbour's existing mipmapped field. The surface is
// specified in metres, independently of the length of the drawn member.
export const metalAndStone=`
 if(ihDistance<73. && !ihSensitive){
  bool alloy=ihId==0.||ihId==100.||ihId==106.||ihId==107.||ihId==120.;
  bool castStone=ihId==101.||ihId==1.||ihId==3.||ihId==85.;
  if(alloy||castStone){
   vec2 p=abs(ihN.y)>.65?ihPos.xz:(abs(ihN.x)>.7?ihPos.zy:ihPos.xy);
   float scale=(1.-smoothstep(29.,72.,ihDistance))*ihClimate.w;
   float toe=1.-smoothstep(.24,2.86,ihPos.y);
   float wall=smoothstep(.58,.93,ihWall);
   // Fine drawn grain follows the extrusion. Suppress line breakup as
   // the footprint broadens, especially in flight along the train deck.
   vec4 finishField=texture2D(ihField,p*(alloy?vec2(.071,2.67):vec2(.716,.046)));
   float draw=finishField.g-.5;
   float streak=smoothstep(.54,.89,finishField.r)*wall;
   float stain=streak*(.38+.62*toe);
   if(alloy){
    float brushed=(ihId==100.?.86:.57);
    float micro=draw*scale;
    float fleck=clamp(.34*micro+.062*stain*scale,-.083,.13);
    roughnessFactor=clamp(mix(roughnessFactor,.364,brushed*.61)+fleck,.23,.72);
    metalnessFactor=mix(metalnessFactor,brushed,.63)*(1.-.32*toe*scale);
    diffuseColor.rgb*=1.+.117*micro-.103*stain*scale;
    vec3 slope=abs(ihN.y)>.65?vec3(0.,0.,1.):vec3(0.,1.,0.);
    normal=normalize(normal+(mat3(viewMatrix)*slope)*micro*.067);
   }else{
    float chalk=smoothstep(.58,.92,ihN.y)*(.38+.62*finishField.g);
    diffuseColor.rgb*=vec3(1.)+vec3(.091,.079,.057)*chalk*scale
      -vec3(.152,.169,.182)*stain*scale;
    roughnessFactor=clamp(roughnessFactor+scale*(.052*draw+.068*chalk-.093*stain),.42,.96);
    metalnessFactor=0.;
   }
  }
 }
`;

// Differentiating the atlas coordinates gives the two world-space panel
// axes. Reconstruct the centre of the actual quad to give each pane one
// stationary seed across the triangle diagonal, camera motion and UV flips.
export const bayBasis=`
 vec2 ihScaledDx=ihDx*256.*IH_ATLAS;
 vec2 ihScaledDy=ihDy*256.*IH_ATLAS;
 float ihDet=ihScaledDx.x*ihScaledDy.y-ihScaledDx.y*ihScaledDy.x;
 vec2 ihOffset=vec2(128.-ihPx.x,ihPx.y-128.);
 vec2 ihDelta=vec2(dot(ihOffset,vec2(ihScaledDy.y,-ihScaledDy.x)),
                   dot(ihOffset,vec2(-ihScaledDx.y,ihScaledDx.x)));
 vec3 ihWallCenter=ihPos+(dFdx(ihPos)*ihDelta.x+dFdy(ihPos)*ihDelta.y)*
      (sign(ihDet)/max(abs(ihDet),.0000001));
`;
export const windowKey=`
   vec3 unit=floor(ihWallCenter*1.65+vec3(.73,.31,.61));
   float openLight=ihSeed(unit.xz+vec2(unit.y*3.731+cell*7.43,ihId*3.67+unit.y*.283));
`;

// Virtual fittings stay behind the pane. The real foyers use their own
// room plates, so there is no ray marching or geometry behind an entrance.
export const windowDetail=`
   if(!retail){
    float occupant=smoothstep(.634,.72,openLight);
    float woven=ihSeed(vec2(openLight*71.,ihId*.54));
    float shutter=mix(.06,.74,woven)*step(.57,woven);
    float shadeTop=smoothstep(1.-shutter-.018,1.-shutter+.005,pane.y);
    float sideFold=1.-smoothstep(.039,.084,abs(pane.x-.185-.095*woven));
    float curtain=sideFold*step(.74,woven)*smoothstep(.066,.12,pane.y);
    float fabric=max(curtain,shadeTop)*viewWeight;
    float transom=smoothstep(.014,.031,abs(pane.y-.73));
    float field=viewWeight*transom;
    // Dark mullion shadow on the side wall. The distant shelf and
    // bookcase are in room coordinates, not painted on the glazing.
    float furniture=rear*(1.-smoothstep(.011,.022,abs(hit.y-.353)))*
      smoothstep(.09,.12,hit.x)*(1.-smoothstep(.71,.74,hit.x));
    float books=rear*step(.37,hit.y)*step(hit.y,.423+.081*division)*step(.16,hit.x)*step(hit.x,.46);
    float tint=ihSeed(vec2(woven*41.7,openLight*38.));
    vec3 bulb=mix(mix(vec3(1.,.51,.24),vec3(1.,.826,.62),tint),
                  vec3(.55,.806,1.),smoothstep(.83,.97,woven));
    float interiorLight=ihClimate.x*occupant*(.14+.107*tint);
    totalEmissiveRadiance*=1.-field*ihClimate.x*(.88-.64*occupant);
    totalEmissiveRadiance+=bulb*interiorLight*field*shade*(.42+.58*rear);
    totalEmissiveRadiance*=1.-.78*field*max(furniture,books);
    diffuseColor.rgb*=1.-.37*max(furniture,books)*field;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.134,.126,.109)*(.7+.3*incidence),fabric*.72);
    totalEmissiveRadiance=mix(totalEmissiveRadiance,bulb*interiorLight*.315,fabric*.82);
    roughnessFactor=clamp(roughnessFactor+fabric*.07+.036*(tint-.5)*viewWeight,.112,.84);
    ${closeDetail?`
    // A mid-room object and a second blind plane occupy different depths.
    // Clip both against the original room volume, including at oblique
    // incidence. These masks only belong to opaque, non-retail windows.
    float weight=field*(1.-smoothstep(26.,71.,ihDistance))*(1.-fabric);
    if(weight>.002){
     float style=ihSeed(unit.zx+vec2(cell*31.1+unit.y,openLight*4.9));
     float z=.29+.40*style;
     vec2 middle=pane+ray.xy*(z/incidence);
     float seesMid=smoothstep(z-.015,z+.022,hit.z);
     float facing=step(.5,ihSeed(unit.xz+vec2(ihId,cell)));
     float along=mix(middle.x,1.-middle.x,facing);
     float aa=.006+ihDistance*.00045;
     vec2 local=vec2(along,middle.y);
     float bench=(1.-smoothstep(.018,.018+aa,abs(local.y-.279)))*smoothstep(.11,.18,along)*(1.-smoothstep(.71,.74,along));
     vec2 display=abs(local-vec2(.442,.423))-vec2(.153,.079);
     float monitor=(1.-smoothstep(0.,aa,max(display.x,display.y)))*step(.48,style);
     float stand=(1.-smoothstep(.014,.014+aa,abs(along-.442)))*
       smoothstep(.25,.27,local.y)*(1.-smoothstep(.373,.391,local.y))*step(.48,style);
     vec2 cushion=abs(local-vec2(.398,.211))-vec2(.257,.131);
     float seat=(1.-smoothstep(.006,aa+.009,length(max(cushion,vec2(0.)))))*(1.-step(.48,style));
     float cabinet=(1.-smoothstep(.18,.18+aa,along))*(1.-smoothstep(.731,.746,local.y));
     float shelf=step(.776,style)*cabinet;
     float objects=max(max(monitor,stand),max(bench,max(seat,shelf)))*seesMid;
     float blindDepth=.078;
     vec2 inner=pane+ray.xy*(blindDepth/incidence);
     float down=.09+.51*openLight;
     float slats=(1.-smoothstep(.22,.36,abs(fract(inner.y*19.)-.5)))*
       smoothstep(1.-down,1.03-down,inner.y)*step(.72,style)*step(blindDepth,hit.z)*
       (1.-smoothstep(19.,43.,ihDistance));
     vec3 stain=mix(vec3(.035,.045,.059),vec3(.091,.065,.045),tint);
     float silhouette=weight*clamp(.79*objects+.56*slats,0.,1.);
     diffuseColor.rgb=mix(diffuseColor.rgb,stain*(.26+.23*incidence),silhouette);
     totalEmissiveRadiance*=1.-.87*silhouette;
     totalEmissiveRadiance+=vec3(.029,.079,.093)*weight*monitor*seesMid*occupant*(.29+.49*ihClimate.x);
    }
    `:''}
   }
`;

// The sky key and its forward scattering share one direction. Retain
// contrast at the player's depth. Keep aerial views layered at sea level.
export const harbourAir=`
#if defined(USE_FOG) && defined(FOG_EXP2)
 float ihSea=1.-.39*smoothstep(14.,195.,ihPos.y*.74+cameraPosition.y*.26);
 float ihDepth=max(0.,vFogDepth-8.)*fogDensity*ihSea;
 float ihVeil=1.-exp(-ihDepth*ihDepth);
 float ihSide=0.;
 #if NUM_DIR_LIGHTS > 0
  ihSide=clamp(dot(-normalize(vViewPosition),directionalLights[0].direction),0.,1.);
 #endif
 float ihMist=ihSide*ihSide;
 vec3 ihHorizon=fogColor*mix(vec3(.91,.998,1.051),vec3(1.119,1.048,.934),ihMist*ihMist*(1.-ihClimate.x));
 vec3 ihAtmosphere=ihHorizon*mix(vec3(1.),vec3(.793,.916,1.057),smoothstep(37.,204.,ihPos.y));
 gl_FragColor.rgb=mix(gl_FragColor.rgb,ihAtmosphere,ihVeil);
#else
 #include <fog_fragment>
#endif
`;

