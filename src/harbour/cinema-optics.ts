import {gridHead} from './light-grid.ts';

// One low-resolution optics target, with depth in metres in alpha. Colour
// carries the signed replacement of reflected radiance plus in-scatter.
// Deliberately no history buffer. A broken window or moving character can
// only be seen in the frame in which that geometry is present.
export const cinemaOptics=gridHead+`
varying vec2 vUv;
uniform sampler2D sceneColor,sceneDepth,analysis,ihField;
uniform highp sampler2DShadow ihSunDepth;
uniform mat4 invProjection,ihCamera,ihToSun;
uniform vec3 ihKeyWorld,ihKeyTint;
uniform vec4 ihClimate;
uniform vec2 analysisPixel,pixel,projectionScale,ihCenter;
uniform float halation,nearPlane,farPlane,ihSunEnergy;
uniform int ihRaySteps,ihBeamSteps;

float ihMetres(float d){
 return nearPlane*farPlane/(nearPlane+(1.-d)*(farPlane-nearPlane));
}
vec3 ihPoint(vec2 uv){
 vec4 p=invProjection*vec4(uv*2.-1.,1.,1.);
 return p.xyz*(ihMetres(textureLod(sceneDepth,uv,0.).r)/max(.00001,-p.z));
}
vec2 ihProject(vec3 p){return ihCenter+projectionScale*p.xy/max(.00001,-p.z);}
float ihEdgeWeight(vec2 uv){
 vec2 border=min(uv,1.-uv);
 return smoothstep(.006,.082,min(border.x,border.y));
}
float ihGap(vec3 p){
 // Single-level depth target. A divergent ray search has no valid
 // implicit derivatives and can force the driver to unroll both loops.
 return -p.z-ihMetres(textureLod(sceneDepth,ihProject(p),0.).x);
}
// Reject the discontinuous derivative at a roof, kerb or character edge.
// Choose the neighbour with less depth change on each axis of the face.
vec3 ihPlane(vec2 uv,vec3 p){
 vec2 h=vec2(pixel.x*2.,0.),v=vec2(0.,pixel.y*2.);
 vec3 r=ihPoint(uv+h)-p,l=p-ihPoint(uv-h);
 vec3 t=ihPoint(uv+v)-p,b=p-ihPoint(uv-v);
 vec3 n=cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b);
 return n/max(.0000001,length(n));
}

vec3 ihReflection(vec2 uv,vec3 p,vec3 world,vec4 surface){
 float mask=clamp(1.-surface.a,0.,.95);
 if(mask<.03||p.z< -132.||p.z>-.25)return vec3(0.);
 vec3 normalV=ihPlane(uv,p);
 vec3 normalW=mat3(ihCamera)*normalV;
 bool asphalt=abs(world.y)<.61&&normalW.y>.829;
 if(asphalt){
  vec4 ripple=texture2D(ihField,world.xz*.351);
  vec2 slope=(ripple.ba-.5)*mix(.053,.008,smoothstep(.07,.5,mask));
  normalV=normalize(vec3(slope.x,1.,slope.y)*mat3(ihCamera));
 }
 float facing=dot(normalV,-normalize(p));
 if(facing<.037||dot(normalV,normalV)<.9)return vec3(0.);
 vec3 dir=reflect(normalize(p),normalV);
 vec3 start=p+normalV*max(.026,-p.z*.00087);
 float limit=min(asphalt?66.:91.,dir.z>0.?(-start.z-.13)/max(.0001,dir.z):94.);
 if(limit<.22)return vec3(0.);
 float freeT=0.,stepCount=float(ihRaySteps);
 // Quadratic distances resolve details near the source. A valid crossing
 // must be preceded by free space, including at the bottom of the screen.
 for(int j=1;j<=32;j++){
  if(j>ihRaySteps)break;
  float t=float(j)/stepCount;
  float dist=limit*t*(.053+.947*t);
  vec3 q=start+dir*dist;
  vec2 projected=ihProject(q);
  if(any(lessThan(projected,vec2(.001)))||any(greaterThan(projected,vec2(.999))))break;
  float gap=ihGap(q);
  if(gap<-.006){freeT=dist;continue;}
  if(freeT<=0.||gap<0.)continue;
  float lo=freeT,hi=dist;
  for(int k=0;k<5;k++){
   float m=(lo+hi)*.5;
   if(ihGap(start+dir*m)>0.)hi=m;else lo=m;
  }
  vec3 hit=start+dir*hi;
  vec2 hitUv=ihProject(hit);
  float thickness=abs(ihGap(hit));
  float tolerance=.095+.0075*(-hit.z)+1.1*(hi-lo);
  if(thickness>tolerance*2.1)break;
  float separation=length((hitUv-uv)/pixel);
  float confidence=ihEdgeWeight(hitUv)*smoothstep(3.,14.,separation)
    *(1.-smoothstep(tolerance,tolerance*2.1,thickness))
    *(1.-smoothstep(92.,132.,-p.z))*(1.-smoothstep(51.,94.,hi));
  vec2 blur=(asphalt?vec2(.97,2.69):vec2(1.32,.71))*pixel;
  blur*=mix(1.37,.47,smoothstep(.03,.64,mask))*(1.+min(2.7,hi*.052));
  vec3 incoming=textureLod(sceneColor,hitUv,0.).rgb*.5+
      .25*(textureLod(sceneColor,hitUv+blur,0.).rgb+textureLod(sceneColor,hitUv-blur,0.).rgb);
  // Replace the missing reflected lobe without duplicating the underlying
  // sky return, the direct key, or any local highlight already at this pixel.
  return (min(incoming,vec3(4.75))-min(surface.rgb*.72,vec3(.46)))*mask*confidence;
 }
 return vec3(0.);
}

// Integrate the portion of the camera ray that passes through alternating
// shadow and direct sun. The same PCF depth texture lights the meshes.
// A uniformly open sky, solid shadow or wall in front of the ray contributes
// no shafts. Orthographic light coordinates advance by a constant vector.
vec3 ihBeams(vec3 from,vec3 ray,float distanceToSurface){
 if(ihSunEnergy<=.0||distanceToSurface<3.||from.y>108.)return vec3(0.);
 float alignment=dot(ray,ihKeyWorld);
 if(alignment<-.37)return vec3(0.);
 float reach=min(76.,distanceToSurface-.18);
 float count=float(ihBeamSteps),spacing=reach/count;
 float jitter=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.005837))));
 vec3 start=(ihToSun*vec4(from,1.)).xyz;
 vec3 stepLight=mat3(ihToSun)*ray*spacing;
 vec3 shadowPoint=start+stepLight*(.18+.64*jitter);
 float weight=0.,visible=0.;
 for(int i=0;i<28;i++){
  if(i>=ihBeamSteps)break;
  vec2 edge=min(shadowPoint.xy,1.-shadowPoint.xy);
  if(min(edge.x,edge.y)>.0&&shadowPoint.z>.0&&shadowPoint.z<1.){
   float distanceAlong=(float(i)+.5)*spacing;
   float altitude=max(0.,from.y+distanceAlong*ray.y-3.);
   float cover=smoothstep(.004,.087,min(edge.x,edge.y));
   float mass=cover*exp(-.029*altitude)*smoothstep(.9,5.,distanceAlong);
   float lit=textureLod(ihSunDepth,shadowPoint-vec3(0.,0.,.000047),0.);
   visible+=mass*lit;weight+=mass;
  }
  shadowPoint+=stepLight;
 }
 float interrupted=smoothstep(.027,.239,(weight-visible)/count);
 float forward=max(.0,alignment);
 float phase=smoothstep(-.37,.22,alignment)*(.223+.581*forward*forward+1.54*pow(forward,12.));
 float optical=1.-exp(-.0069*visible*spacing);
 return ihKeyTint*ihSunEnergy*phase*interrupted*optical;
}

vec3 ihStreetAir(vec3 from,vec3 ray,float len){
 if(ihClimate.x<.14||from.y>80.||len<1.5)return vec3(0.);
 float reach=min(39.,len);
 vec3 stepRay=ray*(reach/6.);
 vec3 hit=from+.5*stepRay,light=vec3(0.);
 for(int i=0;i<6;i++){
  if(hit.y<63.&&abs(hit.x)<182.&&abs(hit.z)<184.){
   vec4 lamp=ihProbe(hit);
   light+=lamp.rgb*(1.-.7*lamp.a)*exp(-max(0.,hit.y)*.054);
  }
  hit+=stepRay;
 }
 return min(light*reach*.00077*ihClimate.x,vec3(.115));
}
void main(){
 // Match the mask and the depth at the same full-resolution sample.
 vec2 uv=(floor(vUv/pixel)+.5)*pixel;
 vec3 p=ihPoint(uv);
 vec3 eye=ihCamera[3].xyz,ray=mat3(ihCamera)*p;
 vec3 world=eye+ray;
 vec4 surface=texture2D(sceneColor,uv);
 vec3 reflection=ihReflection(uv,p,world,surface);
 float len=max(.0001,length(ray));ray/=len;
 vec3 air=ihBeams(eye,ray,len)+ihStreetAir(eye,ray,len);
 vec3 wide=vec3(0.);
 for(int j=0;j<12;j++){
  float fi=float(j),a=fi*2.39996323;
  vec2 dir=vec2(cos(a),sin(a));
  // Keep the optical radius in display pixels across quality switches.
  float radius=(3.14+fi*.91)*clamp(2.*pixel.x/analysisPixel.x,.61,1.27);
  wide+=textureLod(analysis,vUv+analysisPixel*radius*dir,0.).rgb*(1.25-.053*fi);
 }
 gl_FragColor=vec4(reflection+air+wide*halation*.033,-p.z);
}
`;
