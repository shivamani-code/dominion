import {closeDetail} from './closeup.ts';
import {utilityDetail} from './micro-relief.ts';
import {harbourPolish,harbourCinema} from './polish.ts';
// Architectural paving is evaluated in world metres on the original
// sidewalk faces. All curb drops, street paint and damage masks remain
// part of the Town10 surface. Edges soften under the pixel footprint.
export const sidewalkFinish=`
 if(ihN.y>.84&&ihPos.y<.49&&ihPos.y>.051&&ihDistance<68.){
  vec2 site=ihPos.xz;
  float east=step(101.,site.x);
  float west=1.-step(-80.,site.x);
  float south=step(69.,site.y);
  bool vertical=east+west>.5;
  vec2 street=vertical?site.yx:site;
  vec2 q=street/vec2(1.246,.614);
  float row=floor(q.y);
  q.x+=mod(row,2.)*.5;
  vec2 box=fract(q)-.5;
  vec2 line=(.5-abs(box))*vec2(1.246,.614);
  float tile=min(line.x,line.y);
  float random=ihSeed(floor(q)+162.);
  float grain=texture2D(ihField,street*vec2(.327,.492)).g;
  float aa=clamp(max(fwidth(site.x),fwidth(site.y)),.0005,.164);
  float baseLine=1.-smoothstep(.0,.008+aa,tile);
  float groove=1.-smoothstep(.0,.027+aa,tile);
  float longView=(1.-smoothstep(31.,67.,ihDistance))*(1.-smoothstep(.031,.151,aa));
  vec3 buff=mix(vec3(.275,.228,.193),vec3(.391,.32,.256),random);
  vec3 silver=mix(vec3(.193,.222,.227),vec3(.272,.301,.312),random);
  float strip=abs(street.y+22.438);
  if(street.y>0.)strip=abs(street.y-8.238);
  float avenue=step(abs(site.x-2.),60.84)*step(strip,4.94)*(1.-east)*(1.-west);
  float localWarm=clamp(avenue*.84+west*.76+.091*south,.0,1.);
  vec3 stone=mix(silver,buff,localWarm);
  float joint=baseLine*min(1.,.014/aa);
  ${closeDetail?`
  float sandLine=baseLine*(.76+.43*grain);
  float insetLip=(1.-smoothstep(.003,.009+aa,abs(tile-.018)))*min(1.,.018/aa);
  float grit=texture2D(ihField,street*.87).r;
  stone*=1.+longView*(.093*insetLip-.119*sandLine-.106*grit*groove);
  roughnessFactor=clamp(roughnessFactor+longView*(.091*joint-.079*insetLip),.101,.968);
  `:''}
  float lip=groove*min(1.,.042/aa);
  stone*=(.925+.166*grain)*(1.-joint*.65+lip*.08);
  float edgeDrip=1.-smoothstep(.012,.073,abs(strip-.47));
  float edgeMask=(1.-smoothstep(.012,.023+aa,abs(strip-.453)))*avenue;
  stone*=1.-.079*edgeDrip*avenue;
  stone=mix(stone,vec3(.239,.139,.06),edgeMask);
  // The two curb approaches have ridged, worn directional tiles.
  float path=avenue*(1.-smoothstep(.172,.194+aa,strip));
  float rise=abs(fract(strip*13.4)-.5);
  float stripe=(1.-smoothstep(.153,.245+aa*5.,rise))*(1.-smoothstep(.013,.047,aa));
  float seam=smoothstep(.023,.051+aa,abs(fract(street.x*2.)-.5));
  vec3 brass=mix(vec3(.254,.144,.055),vec3(.495,.306,.096),.39+stripe*.54);
  stone=mix(stone,brass*mix(.69,1.,seam),path*.787);
  // A tide-clock in the pavement is centred on the surviving bronze work.
  // Evaluate the fine cuts only near the square, on sidewalk material.
  vec2 court=site-vec2(92.08,-95.91);
  if(max(abs(court.x),abs(court.y))<11.67){
   float radius=length(court);
   float rim=abs(radius-6.286);
   float outer=abs(radius-8.43);
   float ring=1.-smoothstep(.043,.073+aa,min(rim,outer));
   float trim=1.-smoothstep(.015,.026+aa,abs(rim-.263));
   float sectors=abs(fract(atan(court.y,court.x+.00001)*5.092958+.5)-.5);
   float spokes=1.-smoothstep(.01,.024+aa*.54,sectors);
   float scale=smoothstep(6.57,6.61+aa,radius)*(1.-smoothstep(7.87,7.92+aa,radius));
   float halo=1.-smoothstep(6.089,6.14+aa,radius);
   float axis=min(abs(court.x),abs(court.y));
   float linework=(1.-smoothstep(.043,.077+aa,abs(axis-1.222)))*smoothstep(8.55,8.62,radius)
     *(1.-smoothstep(10.5,11.57,radius));
   stone=mix(stone,stone*vec3(.34,.429,.48),halo*.934+scale*.437);
   stone=mix(stone,vec3(.081,.104,.141),spokes*scale);
   stone=mix(stone,vec3(.539,.351,.148),max(max(ring,trim),linework)*(.886+.1*grain));
   roughnessFactor=mix(roughnessFactor,.33,ring*.834*longView);
   totalEmissiveRadiance+=vec3(.68,.313,.081)*trim*ihClimate.x*.204*longView;
  }
  // Corrugated bronze lead-ins on the landings of the divided avenue.
  // Keep the markings off the asphalt and out of the lane paint.
  if(abs(site.x-64.76)<2.18 && site.y>-22.6 && site.y<10.3){
   float nearest=min(min(abs(site.y+19.41),abs(site.y-7.051)),min(abs(site.y+6.79),abs(site.y+5.409)));
   float tab=(1.-smoothstep(.675,.717+aa,nearest))*(1.-smoothstep(1.408,1.467+aa,abs(site.x-64.76)));
   float studs=length(fract(site*9.)-.5);
   float brassStud=(1.-smoothstep(.144,.235+aa*6.,studs))*(1.-smoothstep(.009,.052,aa));
   stone=mix(stone,vec3(.37,.212,.078)*(.82+.48*brassStud),tab*(1.-joint*.63));
  }
  float oldLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
  vec3 glazed=stone*(.538+.69*sqrt(max(.002,oldLuma)))*(.955+.131*grain);
  float wet=ihClimate.y*smoothstep(.35,.68,texture2D(ihField,site*.037+vec2(.113,.741)).r);
  diffuseColor.rgb=mix(diffuseColor.rgb,glazed*(1.-.29*wet),longView*.672);
  roughnessFactor=clamp(roughnessFactor+longView*(joint*.19-.123*edgeMask-.049*path),.094,1.);
  vec2 bevel=(line.x<line.y?vec2(sign(box.x),0.):vec2(0.,sign(box.y)))*lip;
  bevel*=.173*(1.-smoothstep(.012,.073,aa))*longView;
  bevel=vertical?bevel.yx:bevel;
  normal=normalize(normal+mat3(viewMatrix)*vec3(bevel.x,0.,bevel.y));
 }
`;
export const asphaltFinish=`
 {
  // Continuous world-space aggregate across road sections and junctions.
  vec2 roadSite=ihPos.xz;
  vec4 bed=texture2D(ihField,roadSite*.037+vec2(.113,.741));
  vec4 chips=texture2D(ihField,roadSite*.351);
  vec4 sand=texture2D(ihField,mat2(.8,.6,-.6,.8)*roadSite*1.63);
  vec2 streetUV=(roadSite+vec2(150.,122.))/256.;
  vec3 survey=texture2D(ihRoadWear,streetUV).rgb;
  float valid=step(max(abs(streetUV.x-.5),abs(streetUV.y-.5)),.499)*step(.78,ihN.y);
  float wear=survey.r*valid;
  float dust=survey.g*valid*(.64+.72*chips.r);
  float nearRoad=(1.-smoothstep(23.,56.,ihDistance))*ihClimate.w;
  float fresh=smoothstep(.66,.71,bed.r+.054*(chips.r-.5));
  ${harbourPolish?`
  // Use the traffic survey as a broad tyre imprint. Break up its edges
  // with aggregate to avoid continuous black rails down each road.
  float polish=wear*smoothstep(.16,.77,chips.r+.22*sand.r);
  wear*=.69+.37*chips.r;
  float sampleSize=max(length(dFdx(roadSite)),length(dFdy(roadSite)));
  float stones=(1.-smoothstep(.005,.064,sampleSize))*nearRoad;
  float silica=stones*smoothstep(.686,.941,sand.g+.13*chips.g);
  float shoulder=smoothstep(.061,.54,dust)*(1.-wear);
  float wash=smoothstep(.39,.84,bed.g+.13*chips.g);
  fresh*=.76+.23*wash;
  `:''}

  float variation=.21*(bed.r-.5)+.14*(wear-.5)+.36*(chips.g-.5)+.58*(sand.g-.5);
  vec3 binder=vec3(.056,.060,.065)*(1.+variation);
  binder*=1.-.18*fresh-.22*wear-.15*smoothstep(.62,.88,wear);
  binder=mix(binder,vec3(.125,.108,.087)*(.61+.83*sand.g),min(.65,dust*.56));
  float wetness=ihClimate.y*smoothstep(.34,.84,.72*bed.r+.28*chips.r+.09*wear+.07*dust);
  ${harbourPolish?`
  // A dry crown, dark tyre polish and a narrower damp margin at the
  // gutter. Retain the original painted mesh and deformation masks.
  wetness=clamp(wetness*(.74+.27*wash)+ihClimate.y*(.22*shoulder+.11*polish),0.,1.);
  binder*=mix(vec3(1.),vec3(.93,.955,.976),fresh*.63);
  binder+=vec3(.044,.042,.037)*silica*(1.-.57*polish);
  binder*=1.-.146*polish-.104*wash*shoulder;
  `:''}
  // Sparse fissures follow irregular noise contours. Fade below pixel size.
  float fissure=abs(chips.r+.048*(sand.r-.5)-.48);
  float aa=max(.003,fwidth(fissure));
  float split=(1.-smoothstep(.002,.006+aa,fissure))*min(1.,.012/aa)
    *smoothstep(.63,.82,bed.g)*(1.-fresh)*nearRoad;
  binder*=1.-.61*split;
  // Flush cast iron. Positive distances mark access lids, negative mark
  // curb inlets. Their shading fades with the texture's mip levels.
  float utility=(survey.b-128./255.)*2.;
  float lid=1.-utility,drain=1.3*(1.+utility);
  float footprint=length(fwidth(roadSite));
  float soft=clamp(footprint,.008,.085);
  float rim=1.-smoothstep(.345,.345+soft,lid);
  float inlet=1.-smoothstep(.54,.54+soft,drain);
  float hardware=max(rim,inlet)*valid*(1.-smoothstep(.045,.12,footprint));
  float ribs=sin(roadSite.x*83.)*sin(roadSite.y*83.);
  float slots=cos((roadSite.x+roadSite.y)*62.);
  float groove=1.-smoothstep(.009,.009+soft,abs(lid-.29));
  float iron=mix(.075+.022*ribs-.047*groove,.043+.031*slots,inlet);
  binder=mix(binder,vec3(.95,.98,1.)*iron,hardware);
  ${closeDetail?utilityDetail:''}
  // Preserve painted pixels on combined maps as well as separate stripe meshes.
  float paint=smoothstep(${harbourCinema?'.54,.83':'.20,.43'},max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)));
  ${harbourCinema?`
  // Keep the white and chromatic road markings. The grey concrete
  // texture of the old importer must not leak through as square panels.
  paint=max(paint,smoothstep(.16,.41,min(diffuseColor.r,diffuseColor.g)-diffuseColor.b));
  `:''}
  diffuseColor.rgb=mix(binder*(1.-.34*wetness),diffuseColor.rgb,paint);
  roughnessFactor=mix(clamp(.87+.12*(chips.r-.5)-.095*wear-.06*fresh-.55*wetness-.24*hardware,.18,.96),roughnessFactor,paint);
  metalnessFactor=.56*hardware*(1.-paint);
  vec2 grit=((chips.ba-.5)*.17+(sand.ba-.5)*.24)*(1.-.65*wetness);
  grit*=1.+.42*dust-.27*wear-.76*hardware;
  ${harbourPolish?`
  float tarmac=(1.-paint)*(1.-hardware);
  float drag=clamp(.099*polish+.057*wetness+.042*silica,0.,.182);
  roughnessFactor=clamp(roughnessFactor-drag*tarmac+.027*split,.143,.955);
  grit*=mix(.08,.78+.34*stones,tarmac);
  grit+=(sand.ba-.5)*.088*stones*tarmac*(1.-polish)*(.8-.45*wetness);
  `:''}
  ${harbourCinema?`
  // An elongated depression in a broader damp verge. The tyre and curb
  // channels were baked from actual routes and edges at four samples/m.
  // No separate puddle planes, decals or regular road-tile borders.
  vec2 streetAxis=(roadSite.x< -76.||roadSite.x>100.)?roadSite.yx:roadSite.xy;
  vec2 drainUV=streetAxis*vec2(.048,.178)+vec2(.317,.133);
  vec4 runnel=texture2D(ihField,drainUV+vec2(bed.r,chips.r)*.061);
  float gutter=smoothstep(.054,.67,dust);
  float track=smoothstep(.06,.64,wear);
  float lowPoint=.31*bed.r+.49*runnel.r+.20*chips.r+
    .114*gutter+.09*track-.036*(1.-max(track,gutter));
  float level=.728-.139*ihClimate.y;
  float roadAA=clamp(fwidth(lowPoint),.008,.073);
  float rain=smoothstep(level-.047-roadAA,level+.051+roadAA,lowPoint);
  float damp=smoothstep(level-.241,level+.045,lowPoint);
  float grade=(1.-smoothstep(.16,.65,abs(ihPos.y)))*smoothstep(.82,.981,ihN.y);
  ihRoadBed=tarmac;
  float safeSurface=grade*tarmac;
  float standing=rain*safeSurface;
  float sheen=damp*safeSurface;
  diffuseColor.rgb*=1.-.234*sheen-.151*standing;
  float wetRough=mix(.319,.106+.071*chips.g,rain);
  roughnessFactor=mix(roughnessFactor,wetRough,sheen);
  grit*=1.-.43*sheen-.53*standing;
  grit+=(runnel.ba-.5)*.047*standing;
  float angle=clamp(dot(ihEye,ihN),0.,1.);
  float glint=pow(1.-angle,3.);
  float clear=1.-smoothstep(50.,112.,ihDistance);
  ihDamp=(.081*sheen+.919*standing)*clear;
  ihTrace=ihDamp*(.126+.781*glint);
  if(ihDamp>.025){
   vec3 flatN=normalize(ihN+vec3(grit.x,0.,grit.y));
   vec3 reflected=reflect(-ihEye,flatN);
   ihLocalReturn=ihStreetMirror(ihPos+flatN*.062,reflected,ihClimate.x,ihClimate.w<.73);
  }
  `:''}
  normal=normalize(mat3(viewMatrix)*(ihN+vec3(grit.x,0.,grit.y)));
 }
`;

export const roadSpecular=`
 if(ihDamp>.0){
  float cosine=clamp(dot(ihN,ihEye),0.,1.);
  float fresnel=.039+.676*pow(1.-cosine,4.);
  vec3 sky=reflectedLight.indirectSpecular;
  vec3 building=ihLocalReturn.rgb*fresnel;
  reflectedLight.indirectSpecular=mix(sky,building,ihDamp*ihLocalReturn.a);
 }
`;

