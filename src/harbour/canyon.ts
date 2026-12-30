import * as T from 'three';
import {harbourCinema} from './polish.ts';
import type {Member} from './kit.ts';

// A plan of the actual built floors, for the off-screen shapes reflected
// in glazing. The left half carries height and palette, the right the
// footprint of that storey. A narrow ray can then intersect the actual
// plane of a wall instead of showing an entire row of marching steps.
// This is intentionally a low-frequency reflection, not a second scene.
const size=256,unit=1.5;
const coordinate=(v:number)=>Math.max(0,Math.min(255,Math.round(v/unit+size/2)));
const level=/^(?:Floor slab|Roof slab|Palace roof|Retrofit deck|Arcology floor|Observation roof|Exchange (?:roof|floor)|Oriel belvedere|Folded canopy|Garage (?:deck|roof))$/;
type Plan={actor:number,x0:number,z0:number,x1:number,z1:number,h:number,parts:Member[]};
export class Canyon{
 private data=new Uint8Array(size*size*8);
 readonly texture=new T.DataTexture(this.data,size*2,size,T.RGBAFormat);
 private plans:Plan[]=[];
 private dirty=false;
 private lost=new Set<Member>();
 constructor(){
  this.texture.name='Harbour / reflecting street elevations';
  this.texture.generateMipmaps=false;
  this.texture.minFilter=this.texture.magFilter=T.NearestFilter;
  this.texture.needsUpdate=true
 }
 init(all:Member[]){
  const catalog=new Map<string,Plan>();
  for(const m of all){
   if(!level.test(m.role))continue;
   const {min,max}=m.box;
   const y=max.y,actor=m.actor;
   const key=actor+'/'+Math.round(y*10);
   let f=catalog.get(key);
   if(!f)catalog.set(key,f={actor,x0:255,z0:255,x1:0,z1:0,h:Math.min(255,Math.ceil(y/unit)),parts:[]});
   f.parts.push(m);
   f.x0=Math.min(f.x0,coordinate(min.x));f.x1=Math.max(f.x1,coordinate(max.x));
   f.z0=Math.min(f.z0,coordinate(min.z));f.z1=Math.max(f.z1,coordinate(max.z))
  }
  this.plans=[...catalog.values()].sort((a,b)=>a.h-b.h);
  this.dirty=true;this.flush()
 }
 power(m:Member,off:boolean){
  if(!level.test(m.role))return;
  if(off)this.lost.add(m);else this.lost.delete(m);
  this.dirty=true
 }
 flush(){
  if(!this.dirty||!this.plans.length)return;
  const tex=this.data;tex.fill(0);
  // During a collapse, resolve the exposed lower storey in place of a
  // disappearing roof. Only one upload per frame, even for a whole tower.
  for(const row of this.plans){
   const {actor,h,x0,x1,z0,z1}=row;
   for(const m of row.parts){
    if(this.lost.has(m))continue;
    const {min,max}=m.box;
    const west=coordinate(min.x),east=coordinate(max.x);
    const north=coordinate(min.z),south=coordinate(max.z);
    for(let z=north;z<south;z++){
     let j=4*(z*size*2+west);
     for(let x=west;x<east;x++,j+=4){
      tex[j]=h;tex[j+1]=actor*97%255;tex[j+2]=actor*73%255;tex[j+3]=255;
      const k=j+4*size;
      tex[k]=x0;tex[k+1]=z0;tex[k+2]=x1;tex[k+3]=z1
     }
    }
   }
  }
  this.texture.needsUpdate=true;this.dirty=false
 }
}

export const canyonHead=`
 uniform sampler2D ihHeights;
 ${harbourCinema?'uniform vec3 ihKeyWorld;':''}
 vec4 ihStreetMirror(vec3 start,vec3 ray,float dusk,bool localOnly){
  vec2 dir=ray.xz;
  if(dot(dir,dir)<.047)return vec4(0.);
  vec2 invRay=1./mix(vec2(.0001),dir,step(vec2(.0001),abs(dir)));
  // The tower across an avenue may lie outside the screen image.
  // Search only the first street. Farther scenery stays in the HDR probe.
  float t=localOnly?5.1:${harbourCinema?'2.72':'3.3'};
  // Find the first valid wall before evaluating its windows and light.
  // Both halves of the plan texture have exactly one mip level.
  float dist=0.,roof=0.;
  vec4 story=vec4(0.),rect=vec4(0.);
  bool east=false;
  for(int i=0;i<${harbourCinema?13:9};i++){
   if(localOnly&&i>=5)break;
   vec3 p=start+ray*t;
   if(p.y<.1||max(abs(p.x),abs(p.z))>181.)break;
   vec2 uv=(p.xz/384.+.5)*vec2(.5,1.);
   story=textureLod(ihHeights,uv,0.);
   roof=story.r*382.5;
   if(roof>p.y-.7&&story.a>.5){
    rect=textureLod(ihHeights,uv+vec2(.5,0.),0.)*382.5-192.;
    vec2 v0=(rect.xy-start.xz)*invRay;
    vec2 v1=(rect.zw-start.xz)*invRay;
    vec2 entry=min(v0,v1);
    float candidate=max(entry.x,entry.y);
    if(candidate>1.8){
     dist=candidate;
     east=entry.x>entry.y;
     break;
    }
   }
   t=localOnly?t*1.53+1.96:${harbourCinema?'t*1.225+1.27':'t*1.328+1.11'};
  }
  if(dist<=1.8)return vec4(0.);
     vec3 pos=start+ray*dist;
     float w=east?pos.z:pos.x;
     float edge=min(east?min(w-rect.y,rect.w-w):min(w-rect.x,rect.z-w),min(roof-pos.y,pos.y));
     float coverage=smoothstep(-.26,.65+dist*.013,edge);
     float floorY=pos.y*.24272;
     float paneX=w*(.37+.15*story.b);
     float mullion=smoothstep(.09,.21,abs(fract(paneX)-.5));
     float band=smoothstep(.26,.41,abs(fract(floorY)-.5));
     float tenancy=ihSeed(floor(vec2(paneX,floorY))+story.gb*227.);
     vec3 paint=mix(vec3(.109,.161,.196),vec3(.292,.241,.187),story.b);
     vec3 sunlit=paint*(.29+story.g*.46+band*.19+mullion*.17)*(east?1.32:.8);
     vec3 tint=mix(vec3(1.,.57,.26),vec3(.41,.754,1.),step(.51,story.g));
     float occupied=smoothstep(.55,.81,tenancy)*(1.-band)*mullion;
     vec3 night=paint*.069+tint*(occupied*.417+.031*band);
     ${harbourCinema?`
     // Light the plane the return actually struck, in world space. Tall
     // bands pick up the key above the shadowed foot of the opposite wall.
     vec3 faceN=east?vec3(-sign(ray.x),0.,0.):vec3(0.,0.,-sign(ray.z));
     float key=max(0.,dot(faceN,ihKeyWorld));
     float openSky=smoothstep(-.11,.94,pos.y/max(roof,2.));
     float frame=max(band,mullion*.64);
     float pane=1.-frame;
     vec3 siding=mix(paint,vec3(.047,.089,.118),pane);
     vec3 fill=vec3(.49,.695,.937)*(.49+.65*openSky);
     vec3 direct=vec3(1.,.696,.41)*key*(.53+1.92*openSky);
     sunlit=siding*(fill+direct)*(.616+.54*story.g+.321*band);
     sunlit+=vec3(.153,.243,.343)*pane*openSky*(.54+.77*tenancy);
     sunlit+=vec3(.69,.413,.179)*key*openSky*step(.82,tenancy)*frame;
     night*=vec3(.85,1.076,1.13);
     `:''}
     vec3 reflected=mix(sunlit,night,dusk);
     if(dusk>.12&&pos.y<55.&&dist<42.)reflected+=ihProbe(pos-ray*1.82).rgb*dusk*.14;
     return vec4(reflected,coverage*(1.-smoothstep(49.,89.,dist)));
 }
`;
export const canyonSurface=`
 bool ihGlassFace=ihCase||ihCurve||ihLowShops||
    (ihFacade&&(ihId<16.||ihId>=28.)&&ihPx.y>12.&&ihPx.y<214.);
 bool ihShort=ihClimate.w<.99;
 if(ihGlassFace&&ihWall>.81&&ihDistance<(ihShort?72.:113.)&&ihClimate.w>.7){
  vec3 rn=normalize(mix(ihN,normal*mat3(viewMatrix),.105));
  vec3 reflected=reflect(-ihEye,rn);
  vec4 skyline=ihStreetMirror(ihPos+rn*.42,reflected,ihClimate.x,ihShort);
  float incidence=clamp(dot(ihEye,rn),0.,1.);
  float blend=skyline.w*(1.-smoothstep(ihShort?43.:71.,ihShort?72.:113.,ihDistance));
  float strength=(ihCase?.17:.37)+.42*pow(1.-incidence,3.);
  float tint=min(.813,blend*strength);
  totalEmissiveRadiance=mix(totalEmissiveRadiance,skyline.rgb,tint);
  diffuseColor.rgb*=1.-.47*tint;
  roughnessFactor=mix(roughnessFactor,.166,tint);
 }
`;

