import type {Quality,TimeOfDay} from '../lighting';

// Quality changes sampling density, never the direction of the key, colour
// transform or the existence of the optical pass. All presets use one scene.
export function cinemaSettings(time:TimeOfDay,quality:Quality){
 const low=quality==='low',high=quality==='high',dark=time==='night',late=time==='evening';
 return {
  enabled:true,scale:high?.625:low?.317:.50,contact:dark?.833:late?.884:.963,
  halation:dark?.168:late?.139:time==='morning'?.096:.108,grade:0,
  radius:dark?.88:late?.98:.92,threshold:dark?1.21:late?1.37:1.62,
  rays:high?32:low?13:23,beams:high?28:low?9:18,taps:high?18:low?8:13
 };
}

export const cinemaAnalysis=`
varying vec2 vUv;
uniform sampler2D sceneColor,sceneDepth;
uniform vec2 pixel,projectionScale;
uniform mat4 invProjection;
uniform float threshold,sampleRadius,nearPlane,farPlane;
uniform int ihTaps;
float ihDepthAt(vec2 uv){
 float depth=textureLod(sceneDepth,uv,0.).x;
 return nearPlane*farPlane/(nearPlane+(1.-depth)*(farPlane-nearPlane));
}
vec3 ihEyeAt(vec2 uv){
 vec4 view=invProjection*vec4(uv*2.-1.,1.,1.);
 return view.xyz*(ihDepthAt(uv)/max(.00001,-view.z));
}
vec3 ihHot(vec2 uv){
 float d=texture2D(sceneDepth,uv).x;
 vec3 c=max(vec3(0.),texture2D(sceneColor,uv).rgb);
 float peak=max(max(c.r,c.b),c.g);
 // Keep bright plaster and pale sky out of the bloom. The measured
 // HDR sun disk and narrow solar glints can still scatter on the lens.
 float knee=d>=.999999?max(5.4,threshold*3.5):threshold;
 float gain=smoothstep(knee*.877,knee*1.65,peak);
 return c*(gain*min(3.7,max(0.,peak-knee*.674))/max(.001,peak));
}
float ihContact(vec2 uv){
 vec3 p=ihEyeAt(uv);
 if(-p.z>106.)return 0.;
 vec2 x=vec2(1.75*pixel.x,0.),y=vec2(0.,1.75*pixel.y);
 vec3 r=ihEyeAt(uv+x)-p,l=p-ihEyeAt(uv-x);
 vec3 up=ihEyeAt(uv+y)-p,b=p-ihEyeAt(uv-y);
 vec3 n=cross(abs(r.z)<abs(l.z)?r:l,abs(up.z)<abs(b.z)?up:b);
 n/=max(.00000001,length(n));
 float grazing=dot(n,normalize(-p));
 if(grazing<.02)return 0.;
 vec2 span=min(vec2(.119),projectionScale*sampleRadius/max(.87,-p.z));
 float blocked=0.,count=0.;
 for(int j=0;j<18;j++){
  if(j>=ihTaps)break;
  float t=(float(j)+.52)/float(ihTaps);
  float theta=float(j)*2.39996323;
  vec2 offset=vec2(cos(theta),sin(theta))*span*(.065+.94*t*t);
  vec2 at=uv+offset;
  if(any(lessThan(at,vec2(.001)))||any(greaterThan(at,vec2(.999))))continue;
  vec3 delta=ihEyeAt(at)-p;
  float len=length(delta);
  if(len<.013||len>sampleRadius*1.25)continue;
  float floorBias=.038+.065*(1.-grazing);
  float horizon=max(0.,dot(n,delta)/len-floorBias);
  float local=1.-smoothstep(.112,sampleRadius*1.25,len);
  blocked+=horizon*local;
  count+=.76+.24*local;
 }
 float fade=1.-smoothstep(53.,106.,-p.z);
 return min(.74,blocked*1.72/max(3.2,count))*fade;
}
void main(){
 vec2 uv=(floor(vUv/pixel)+.5)*pixel;
 vec2 p=1.33*pixel;
 vec3 hot=.32*ihHot(uv)+.17*(ihHot(uv+p)+ihHot(uv-p)+
   ihHot(uv+vec2(-p.x,p.y))+ihHot(uv+vec2(p.x,-p.y)));
 gl_FragColor=vec4(hot,ihContact(uv));
}
`;

// A single scene-linear to display transform. Output conversion is left
// to Three's colorspace chunk. The stock ACES fragment is not called here.
export const cinemaResolve=`
varying vec2 vUv;
uniform sampler2D sceneDepth,analysis,ihScatter;
uniform vec2 analysisPixel;
uniform float contact,halation,nearPlane,farPlane,ihAirDensity;
uniform vec4 ihClimate;
uniform mat4 ihCamera,invProjection;
uniform vec3 ihAirColor,ihKeyWorld;
const vec3 ihWeights=vec3(.2126,.7152,.0722);
float ihZ(vec2 uv){
 float d=texture2D(sceneDepth,uv).x;
 return nearPlane*farPlane/(nearPlane+(1.-d)*(farPlane-nearPlane));
}
// Use each tap's own depth so the face of the cape never picks up a
// reflected sign from the road behind it. Only the low frequency lens
// highlight is allowed to diffuse across a silhouette.
vec3 ihResolveOptics(vec2 uv,float z,out float occlusion){
 vec2 cell=uv/analysisPixel-.5,part=fract(cell);
 vec2 base=(floor(cell)+.5)*analysisPixel;
 float sum=0.;occlusion=0.;
 vec3 lighting=vec3(0.);
 for(int j=0;j<4;j++){
  vec2 off=vec2(float(j%2),float(j/2));
  vec2 at=base+off*analysisPixel;
  vec2 weight=mix(1.-part,part,off);
  vec4 info=textureLod(ihScatter,at,0.);
  float disjoint=abs(info.w-z)/max(.083,z*.032);
  float w=weight.x*weight.y*(1.-smoothstep(.38,2.57,disjoint));
  sum+=w;
  lighting+=info.rgb*w;
  occlusion+=textureLod(analysis,at,0.).a*w;
 }
 occlusion/=max(.42,sum);
 return lighting/max(.43,sum);
}
vec3 ihDiffusion(vec2 uv){
 vec2 x=vec2(1.34*analysisPixel.x,0.),y=vec2(0.,1.34*analysisPixel.y);
 vec3 tight=texture2D(analysis,uv).rgb*.28;
 tight+=.18*(texture2D(analysis,uv+x).rgb+texture2D(analysis,uv-x).rgb+
             texture2D(analysis,uv+y).rgb+texture2D(analysis,uv-y).rgb);
 return tight*halation*vec3(1.058,.964,.881);
}
float ihDensity(float y){
 return .287+.713*exp(-.0138*max(0.,y-4.));
}
// Integrate the lower marine layer along the camera ray. At altitude,
// distant foundations soften first and the upper spires keep their colour.
// Never add fog to the photographed sky itself.
vec3 ihAerial(vec3 c,float z){
 if(z<=7.||z>=farPlane*.998)return c;
 vec4 p=invProjection*vec4(vUv*2.-1.,1.,1.);
 vec3 delta=mat3(ihCamera)*(p.xyz*z/max(.00001,-p.z));
 float range=length(delta);
 vec3 ray=delta/max(.001,range);
 float h0=ihCamera[3].y,h1=h0+delta.y;
 float mass=(ihDensity(h0)+4.*ihDensity(.5*(h0+h1))+ihDensity(h1))/6.;
 float path=max(0.,range-10.)*mass*ihAirDensity;
 // A clearer gap between the camera and the first buildings. Retain the
 // dense far layer so that the skyline still recedes into the horizon.
 float daylight=1.-smoothstep(.08,1.,ihClimate.x);
 float opacity=1.-exp(-path*(.309-.164*daylight+(.862+.105*daylight)*path));
 opacity*=smoothstep(9.,36.,range);
 float toward=pow(max(0.,dot(ray,ihKeyWorld)),4.);
 float day=1.-ihClimate.x;
 // Skylight dominates above roof level. Low, long sightlines pick up
 // warmer sunlit moisture, particularly when looking along the key.
 float horizon=1.-smoothstep(.025,.33,abs(ray.y));
 float distant=smoothstep(165.,640.,range);
 vec3 sea=ihAirColor*mix(vec3(.838,.981,1.072),vec3(1.286,1.047,.806),toward*day);
 vec3 upper=mix(vec3(.729,.872,1.095),vec3(.815,.923,1.04),daylight);
 sea*=mix(vec3(1.),upper,smoothstep(29.,192.,h1));
 sea=mix(sea,ihAirColor*vec3(1.12,1.01,.93),day*horizon*distant*(.28+.46*toward));
 // Hold just enough contrast on a distant hot emitter for combat clarity.
 float high=max(c.r,max(c.g,c.b)),low=min(c.r,min(c.g,c.b));
 float energized=smoothstep(.51,1.61,high-low);
 // Retain some silhouette contrast between successive ridgelines.
 float limit=.968-.118*daylight*smoothstep(70.,215.,h1);
 return mix(c,sea,min(limit,opacity)*(1.-.57*energized));
}
vec3 ihPrint(vec3 scene){
 vec3 rgb=max(scene,vec3(0.));
 #if defined(TONE_MAPPING)
  rgb*=toneMappingExposure;
 #endif
 float l=max(.00001,dot(rgb,ihWeights));
 float high=max(rgb.r,max(rgb.g,rgb.b)),low=min(rgb.r,min(rgb.g,rgb.b));
 float keepGreen=smoothstep(.027,.223,rgb.g-max(rgb.r,rgb.b))*
                 smoothstep(.12,.51,(rgb.g-low)/max(.001,high));
 float energy=smoothstep(.69,1.89,high-low);
 float protect=max(keepGreen,energy);
 float night=smoothstep(.62,.98,ihClimate.x);
 float toe=1.-smoothstep(.037,.318,l);
 float key=smoothstep(.297,1.27,l);
 float mids=smoothstep(.019,.182,l)*(1.-smoothstep(.37,1.45,l));
 vec3 shadows=mix(vec3(.912,.995,1.068),vec3(.899,1.005,1.084),night);
 vec3 highlights=mix(vec3(1.086,1.008,.907),vec3(1.026,1.,.993),night);
 vec3 balance=mix(vec3(1.),shadows,toe)*mix(vec3(1.),highlights,key);
 float saturation=.964+mix(.064,.137,night)*mids-.072*key;
 vec3 graded=mix(vec3(l),rgb,saturation)*balance;
 rgb=max(vec3(0.),mix(graded,rgb,.92*protect));
 // Preserve separation in the darkest folds. The positive power toe and
 // continuous shoulder form one curve; no second camera exposure or LUT.
 rgb*=1.+toe*(.143+.126*night+.224*keepGreen);
 float y=dot(rgb,ihWeights);
 float peak=max(max(rgb.r,rgb.g),rgb.b);
 float pivot=mix(.531,.48,night);
 float slope=mix(1.402,1.318,night);
 vec3 p=pow(max(rgb,vec3(0.))/pivot,vec3(slope));
 vec3 printRGB=p/(1.+p);
 // Preserve hues through the shoulder, in particular spell telegraphs.
 float stim=mix(max(y,.00001),max(peak,.00001),.70);
 float signal=pow(stim/pivot,slope);
 vec3 preserved=rgb*(signal/(stim*(1.+signal)));
 float convergence=smoothstep(.71,5.2,peak);
 float chroma=.109+.573*protect+.157*convergence;
 vec3 outputColor=mix(printRGB,preserved,chroma);
 float white=max(max(outputColor.r,outputColor.g),outputColor.b);
 outputColor/=max(1.,white);
 return mix(outputColor,vec3(1.),.055*convergence*(1.-protect));
}
void main(){
 vec3 c=ihResolve(vUv);
 float z=ihZ(vUv),ao=0.;
 vec3 optical=ihResolveOptics(vUv,z,ao);
 float y=dot(c,ihWeights);
 float shadow=1.-smoothstep(.26,1.24,y);
 c*=1.-min(.443,ao*contact*shadow);
 c=ihAerial(c,z);
 c+=optical+ihDiffusion(vUv);
 gl_FragColor=vec4(ihPrint(c),1.);
 #include <colorspace_fragment>
}
`;
