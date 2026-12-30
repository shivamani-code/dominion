// Final material on the retained V6 substrate. The primary purpose is to
// close the gaps between a shaped old reveal and the new metal inserts.
// Original glass, illuminated rooms, doors, road paint and floor surfaces
// are left on their own materials. Normals and original damage stay local.
export function retainedFinish(name:string){
 if(/^(?:MI_Skyscraper_04|IM_Block13_F01|MI_Block13Gr)(?:$|[_. ])/i.test(name))return 'archive';
 if(/^(?:MI_Block14_v[123]|MI_Block12(?:_v2)?)(?:$|[. ])/i.test(name))return 'residence';
 if(/^MI_Parking(?:_Ramp)?(?:$|[. ])/i.test(name))return 'garage';
 return ''
}
export const reclad=`
 // The garage roof has an inset inspection path, with the helix mouth left
 // unobstructed. This lives in the retained material on the roof itself.
 if(ihIndustrial && ihN.y>.92 && ihPos.y>24.32 && ihPos.y<24.69){
  vec2 extent=vec2(10.,20.)-abs(ihPos.xz-vec2(31.45,-49.));
  float dist=min(extent.x,extent.y);
  if(dist>0. && !(ihPos.x>38.65 && abs(ihPos.z+59.)<5.23)){
   float seam=abs(fract((extent.x+extent.y)*.64)-.5);
   float tread=1.-smoothstep(.33,.362,abs(dist-1.263));
   float paint=1.-smoothstep(.037,.062,abs(dist-1.716));
   vec3 surface=mix(vec3(.127,.154,.161),vec3(.219,.226,.233),tread);
   float ticks=step(.319,seam)*tread;
   diffuseColor.rgb=mix(diffuseColor.rgb,surface,.58);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.79,.478,.124),max(paint,ticks*.47));
   roughnessFactor=.69;
  }
 }
 if(ihWall>.31&&ihPos.y>.11){
  vec2 panel=vec2(abs(ihN.x)>abs(ihN.z)?ihPos.z:ihPos.x,ihPos.y);
  vec2 cell=panel/vec2(ihIndustrial?2.074:1.426,ihIndustrial?1.75:.895);
  vec2 along=abs(fract(cell+.5)-.5);
  float aa=clamp(max(fwidth(cell.x),fwidth(cell.y)),.0008,.069);
  float seam=1.-smoothstep(.002,.009+aa,min(along.x,along.y));
  float detail=1.-smoothstep(.014,.069,aa);
  float wear=texture2D(ihField,panel*vec2(.235,.137)).g;
  float panelId=ihSeed(floor(cell+.5));
  float luma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
  vec3 enamel=ihIndustrial?vec3(.116,.149,.167):ihArchive?
   vec3(.102,.115,.121):vec3(.128,.137,.139);
  vec3 edge=ihIndustrial?vec3(.23,.265,.28):vec3(.274,.203,.129);
  float corner=smoothstep(.03,.29,min(abs(ihN.x),abs(ihN.z)));
  float trim=max(corner,smoothstep(.14,.34,abs(ihN.y)));
  vec3 cladding=mix(enamel,edge,.647*trim);
  cladding*=(.64+.56*sqrt(max(.0,luma)))*(.785+.184*panelId+.225*wear);
  cladding*=1.-.47*seam*detail;
  if(ihIndustrial){
   // Follow the original ramp normals around the helix. The steel reveals
   // stay on its actual walls, with no freestanding cage at the ramp exits.
   vec2 radial=ihPos.xz-vec2(53.065,-58.925);
   float rho=length(radial);
   bool spiral=ihPos.x>41.45&&rho<12.63;
   float arc=spiral?atan(radial.y,radial.x+.00001)*3.8197186:panel.x*.4;
   float joint=abs(fract(arc+.5)-.5);
   float rib=1.-smoothstep(.013,.042+aa,joint);
   float slit=smoothstep(.11,.14+aa,joint)*(1.-smoothstep(.145,.19+aa,joint));
   float level=mod(ihPos.y+.014,3.5);
   float band=1.-smoothstep(.064,.097+aa,abs(level-2.968));
   float upper=smoothstep(24.42,24.54,ihPos.y);
   cladding=mix(cladding,vec3(.03,.048,.067),rib*.76*detail);
   cladding=mix(cladding,vec3(.36,.268,.171),.51*max(band,slit*detail));
   float roofLine=(1.-smoothstep(.032,.057+aa,abs(ihPos.y-25.398)))*upper;
   float marker=spiral?slit*detail*.42:band*.34;
   totalEmissiveRadiance+=mix(vec3(.24,.71,.93),vec3(1.,.53,.174),upper)
      *max(roofLine,marker)*(.079+ihClimate.x*.63)*smoothstep(.67,.93,ihWall);
  }
  float zone=smoothstep(.31,.83,ihWall);
  diffuseColor.rgb=mix(diffuseColor.rgb,cladding,zone);
  metalnessFactor=mix(metalnessFactor,.381+.227*trim,zone);
  roughnessFactor=mix(roughnessFactor,.462+.075*wear-.121*trim+.154*seam*detail,zone);
  normal=normalize(mix(normal,mat3(viewMatrix)*ihN,.69*zone));
 }
`;

