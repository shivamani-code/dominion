import * as T from 'three';
import type {Member,Point,Side} from './kit.ts';

// Each horizontal slice covers the entire playable footprint. Sample
// heights become farther apart towards the roofs. The spare alpha channel
// stores overhead cover so that the open street and a sheltered colonnade
// can have different amounts of skylight without a second shadow camera.
const cells=192,tiles=4,side=cells*tiles,scale=2;
const heights=Array.from({length:tiles*tiles},(_,i)=>i*1.5+i*i*.19);
const cell=(x:number)=>Math.min(cells-1,Math.max(0,Math.floor(x/scale)+cells/2));
const coord=(i:number)=>(i+.5-cells/2)*scale;
const square=(x:number)=>x*x;
const tiny=1/65536;
const floorPanel=/^(?:Exchange (?:roof|floor)|Arcology floor|Observation (?:roof|deck)|Palace roof|Roof slab|Floor slab|Upper walkway|Skywalk deck|High line box girder|Oriel belvedere|Garage (?:roof|deck)|Folded canopy|Platform awning|Street canopy|Arcade canopy|Market arcade|Sky garden|Glass arcade|Conservatory deck|Solar sail|Station turbine|Hikari portico|Museum entablature|Promenade shade|Market roof|Balcony deck)$/;
type Source={x:number,y:number,z:number,face:Side,half:number,reach:number,gain:number,light:T.Color,down:boolean};
const sine=[0,1,0,-1],cosine=[1,0,-1,0];
export class LightGrid{
 private lamps=new Map<Member,Source[]>();
 private detached=new Set<Member>();
 private linear?:Int32Array;
 private readonly bytes=new Uint8Array(side*side*4);
 private lo=new Int32Array(side).fill(side);
 private hi=new Int32Array(side).fill(-1);
 private dirty=false;
 readonly map=new T.DataTexture(this.bytes,side,side,T.RGBAFormat);
 constructor(){
  this.map.name='Iron Harbour / local radiance and canopy cover';
  this.map.wrapS=this.map.wrapT=T.ClampToEdgeWrapping;
  this.map.magFilter=this.map.minFilter=T.LinearFilter;
  this.map.generateMipmaps=false;this.map.needsUpdate=true
 }
 // A finite strip emitter, clipped to the outward hemisphere of the sign
 // or beneath the fixture. A restaurant upstairs should not wash out the
 // shop behind it or the street four floors below.
 put(owner:Member,at:Point,face:Side,span:number,reach:number,gain:number,ink:string|T.Color,down=false){
  const [x,y,z]=at;
  if(y>heights[15]+reach||gain<=0)return;
  const lamp:Source={x,y,z,face,half:span*.5,reach,gain,light:new T.Color(ink),down};
  const list=this.lamps.get(owner);
  if(list)list.push(lamp);else this.lamps.set(owner,[lamp])
 }
 fixture(owner:Member,point:Point,normal:Side,w:number,h:number,c:T.Color,gain:number,flat:boolean){
  if(w*h<3||gain<.048||owner.role==='Approach light')return;
  const ad=owner.role==='Street display';
  const b=owner.box;
  const center:Point=flat?[point[0],Math.min(point[1]+4.6,Math.max(point[1]+.53,b.min.y)),point[2]]:point;
  const length=Math.min(11.5,w*.61);
  const reach=ad?18:Math.min(12.5,3.6+Math.sqrt(w*h)*.752);
  const energy=(ad?6.5:flat?2.1:3.2)*gain;
  this.put(owner,center,normal,length,reach,energy,c,flat)
 }
 init(members:Member[]){
  if(this.linear)return;
  this.linear=new Int32Array(this.bytes.length);
  for(const m of members)if(!this.detached.has(m))this.change(m,1);
  this.flush(true)
 }
 power(m:Member,off:boolean){
  if(!this.lamps.has(m)&&!floorPanel.test(m.role))return;
  if(this.detached.has(m)===off)return;
  if(off)this.detached.add(m);else this.detached.delete(m);
  if(this.linear)this.change(m,off?-1:1)
 }
 private change(m:Member,factor:number){
  const lights=this.lamps.get(m);
  if(lights)for(const l of lights)this.stamp(l,factor);
  if(!floorPanel.test(m.role))return;
  const {min,max}=m.box;
  if(min.y<1||min.y>81)return;
  // Open viaducts also attenuate diffuse sky light down at street level.
  const reach=m.role==='High line box girder'||m.role==='Upper walkway'?36:14;
  const x0=cell(min.x-1),x1=cell(max.x+1),z0=cell(min.z-1),z1=cell(max.z+1);
  for(let layer=0;layer<heights.length;layer++){
   const dy=min.y-heights[layer];
   if(dy<-.32||dy>=reach)continue;
   const fall=Math.max(0,1-dy/reach);
   const tileX=(layer%tiles)*cells,tileZ=Math.floor(layer/tiles)*cells;
   for(let z=z0;z<=z1;z++){
    const row=z+tileZ,c=coord(z);
    const cover=Math.max(0,Math.min(max.z,c+1)-Math.max(min.z,c-1))*.5;
    if(!cover)continue;
    for(let x=x0;x<=x1;x++){
     const u=coord(x),area=cover*Math.max(0,Math.min(max.x,u+1)-Math.max(min.x,u-1))*.5;
     if(!area)continue;
     this.linear![4*(row*side+tileX+x)+3]+=factor*Math.round(area*fall*228)
    }
    this.mark(row,tileX+x0,tileX+x1)
   }
  }
 }
 private mark(row:number,min:number,max:number){
  this.lo[row]=Math.min(min,this.lo[row]);this.hi[row]=Math.max(max,this.hi[row]);this.dirty=true
 }
 private stamp(l:Source,factor:number){
  const {r,g,b}=l.light,rx=cosine[l.face],rz=-sine[l.face];
  const dx=l.reach+l.half*Math.abs(rx),dz=l.reach+l.half*Math.abs(rz);
  const x0=cell(l.x-dx),x1=cell(l.x+dx),z0=cell(l.z-dz),z1=cell(l.z+dz);
  const inv=1/square(l.reach),data=this.linear!;
  for(let layer=0;layer<heights.length;layer++){
   const y=heights[layer]-l.y;
   if(Math.abs(y)>l.reach||l.down&&y>1.25)continue;
   const sy=square(y*(l.down?.88:1.04));
   const tileX=(layer%tiles)*cells,tileZ=Math.floor(layer/tiles)*cells;
   for(let z=z0;z<=z1;z++){
    const row=z+tileZ,v=coord(z)-l.z;
    let first=side,last=-1;
    for(let x=x0;x<=x1;x++){
     const u=coord(x)-l.x;
     const along=Math.max(0,Math.abs(u*rx+v*rz)-l.half);
     const facing=v*rx-u*rz;
     if(!l.down&&facing<-1.45)continue;
     const dist=(sy+square(along)+square(facing))*inv;
     if(dist>=1)continue;
     const beam=l.down?T.MathUtils.smoothstep(1.35-y,0,2.46):T.MathUtils.smoothstep(facing,-1.45,1.17);
     const value=(l.gain/tiny)*beam*square(1-dist)/(1+dist*4.3);
     const col=tileX+x,i=(row*side+col)*4;
     data[i]+=factor*Math.round(value*r);data[i+1]+=factor*Math.round(value*g);data[i+2]+=factor*Math.round(value*b);
     if(col<first)first=col;last=col
    }
    if(last>=0)this.mark(row,first,last)
   }
  }
 }
 flush(first=false){
  if(!this.dirty||!this.linear)return;
  const linear=this.linear,bytes=this.bytes;
  let ranges=0;
  for(let y=0;y<side;y++){
   const x=this.lo[y],count=this.hi[y]+1-x;
   if(count<=0)continue;
   const a=4*(side*y+x);
   for(let i=a;i<a+4*count;i+=4){
    // Linear, integer accumulation before the square-root encode makes a
    // repeated damage/repair perfectly reversible, even under saturation.
    for(let k=0;k<3;k++)bytes[i+k]=Math.min(255,Math.sqrt(Math.max(0,linear[i+k]))*.5);
    bytes[i+3]=Math.min(255,Math.max(0,linear[i+3]))
   }
   if(!first&&++ranges<=96)this.map.addUpdateRange(a,count*4);
   this.lo[y]=side;this.hi[y]=-1
  }
  if(first||ranges>96)this.map.clearUpdateRanges();
  this.map.needsUpdate=true;this.dirty=false
 }
}
export const gridHead=`
 uniform sampler2D ihDistrict;
 vec2 ihTileCoord(vec2 uv,float layer){
  return (uv+vec2(mod(layer,4.),floor(layer*.25)))*.25;
 }
 vec4 ihProbe(vec3 point){
  vec2 p=point.xz/384.+.5;
  float h=clamp((sqrt(2.25+.76*max(point.y,0.))-1.5)/.38,0.,14.999);
  float l=floor(h);
  vec2 q=clamp(p,vec2(.003),vec2(.997));
  // The packed light slices have no mip chain. Reflections and shafts
  // also sample them inside non-uniform branches.
  vec4 a=textureLod(ihDistrict,ihTileCoord(q,l),0.);
  vec4 b=textureLod(ihDistrict,ihTileCoord(q,l+1.),0.);
  vec4 field=mix(a,b,h-l);
  field.rgb*=field.rgb*3.97;
  return field*(1.-smoothstep(55.,68.,point.y));
 }
`;
export const gridLighting=`
 if(ihPos.y<68.&&ihDistance<187.&&max(abs(ihPos.x),abs(ihPos.z))<184.){
  float lightFade=1.-smoothstep(119.,187.,ihDistance);
  vec4 localIrr=ihProbe(ihPos+ihN*.77);
  float cover=localIrr.a*lightFade;
  reflectedLight.indirectDiffuse*=1.-cover*.487;
  reflectedLight.indirectSpecular*=1.-cover*.276;
  float evening=smoothstep(.17,.97,ihClimate.x);
  float gain=mix(.068,1.44,evening)*lightFade;
  reflectedLight.indirectDiffuse+=localIrr.rgb*gain*BRDF_Lambert(material.diffuseContribution);
  if(evening>.02&&ihDistance<91.&&roughnessFactor<.77){
   // A rough off-screen reflection in the same world frame as the light.
   // It fills missing illumination at the edge of a screen-space hit.
   vec3 n=normalize(normal*mat3(viewMatrix));
   vec3 ray=reflect(-ihEye,n);
   float glancing=pow(clamp(1.-dot(n,ihEye),0.,1.),3.);
   float blur=1.-smoothstep(.14,.77,roughnessFactor);
   vec3 bounce=ihProbe(ihPos+ray*(ihN.y>.68?6.1:3.65)).rgb;
   reflectedLight.indirectSpecular+=bounce*evening*blur*(.037+.26*glancing)*(1.-smoothstep(58.,91.,ihDistance));
  }
 }
`;

