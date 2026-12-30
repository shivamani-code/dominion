import * as T from 'three';

// Four narrow strips share the same vertices at the quay corners. The
// concealed centre needs no tessellation. Concentrate vertices near the
// wharves, stretching to the visible horizon. Only requested on High.
export function tideMesh(){
 function axis(lo:number,hi:number){
  const a=[-985];
  for(const d of [640,451,324,235,174,131,104,84,69,57,47,39,32,26,21,17,13,10,7,4,2])a.push(lo-d);
  const start=a.length,n=Math.ceil((hi-lo)/3.1);
  for(let j=0;j<=n;j++)a.push(lo+(hi-lo)*j/n);
  const end=a.length-1;
  for(const d of [2,4,7,10,13,17,21,26,32,39,47,57,69,84,104,131,174,235,324,451,640])a.push(hi+d);
  a.push(985);
  return {a,start,end}
 }
 const x=axis(-171,148),z=axis(-175,164),stride=x.a.length;
 const points:number[]=[],index:number[]=[];
 for(let j=0;j<z.a.length;j++)for(let i=0;i<stride;i++){
  points.push(x.a[i],-z.a[j],0);
  if(j===0||i===0||(i>x.start&&i<=x.end&&j>z.start&&j<=z.end))continue;
  const k=j*stride+i;index.push(k-stride-1,k-1,k-stride,k-1,k,k-stride)
 }
 // Keep a single coarse centre quad underneath the subgrade, even when
 // it is revealed by an unusual view through a damaged roadway.
 const a=z.start*stride+x.start,b=z.start*stride+x.end,c=z.end*stride+x.start,d=z.end*stride+x.end;
 index.push(a,c,b,c,d,b);
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(index);
 g.computeBoundingSphere();g.boundingSphere!.radius+=1;return g
}

export const tideVertex=`
 varying vec3 wp;
 varying vec3 ihSwell;
 uniform float uT,uWaves;
 void swell(vec2 positionOnSea,vec2 axis,float period,float size,float phase,inout vec3 offset,inout vec3 slope){
  float k=6.2831853/period;
  float a=k*dot(positionOnSea,axis)-sqrt(9.81*k)*uT+phase;
  vec2 drift=axis*(.45*size*cos(a));
  offset+=vec3(drift.x,size*sin(a),drift.y);
  slope.xz-=axis*(size*k*cos(a));slope.y+=size*sin(a);
 }
 void main(){
  wp=(modelMatrix*vec4(position,1.)).xyz;
  ihSwell=vec3(0.);
  if(uWaves>.5){
   vec3 move=vec3(0.);
   vec2 p=wp.xz;
   float border=max(abs(p.x+11.5)-159.5,abs(p.y+5.5)-169.5);
   float scale=smoothstep(-.7,7.,border)*(1.-smoothstep(109.,272.,border));
   swell(p,vec2(.8,.6),56.,.163,1.9,move,ihSwell);
   swell(p,vec2(.5145,.8575),34.,.102,4.2,move,ihSwell);
   swell(p,vec2(.9778,.2095),22.,.061,.4,move,ihSwell);
   swell(p,vec2(.66,.7513),13.,.031,2.2,move,ihSwell);
   wp+=move*scale;ihSwell*=scale;
  }
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
 }
`;

// Local winds fragment long swells. Fade sub-pixel detail on an oblique
// view from flight. No additional offscreen scene capture.
export const chopNormal=`
  float footprint=max(length(dFdx(p)),length(dFdy(p)));
  float closeSea=1.-smoothstep(.074,.84,footprint);
  float surface=1.-smoothstep(.42,3.7,footprint);
  float capillary=sin(dot(p,vec2(.668,.35))-.96*uT+a*.39)*.034
                +cos(dot(p,vec2(.471,1.32))-1.79*uT+b*.39)*.018;
  a*=surface;b*=surface;chop*=closeSea;
  vec3 normal=normalize(vec3(ihSwell.x+b*.14+.043*chop+capillary*surface,1.,
                             ihSwell.z+a*.19+.064*chop+capillary*.54*surface));
`;

export const shoreBreak=`
  // The foam starts at the outer face of each quay, including all
  // three pier fingers, instead of following an imaginary square coast.
  float d0=max(abs(p.x+11.5)-163.95,abs(p.y+5.5)-173.95);
  float west=max(abs(p.x+204.)-29.,abs(p.y-107.)-8.5);
  float east=max(abs(p.x-179.)-27.,abs(p.y-93.)-9.);
  float north=max(abs(p.x-26.)-5.5,abs(p.y+198.5)-19.5);
  float lee=max(0.,min(min(d0,north),min(east,west)));
  float shelf=1.-smoothstep(.71,17.4,lee+1.7*b);
  float crest=smoothstep(.023,.263,ihSwell.y+.12*a);
  water=mix(water,water*vec3(.76,1.26,1.128)+vec3(.011,.033,.024),(.52*shelf+.42*crest)*(1.-.91*uDark));
  float broken=smoothstep(-.38,.34,b+.55*chop+.38*a);
  float foam=(1.-smoothstep(.04,1.47,lee+.6*b+.26*sin(uT*1.14+.68*p.x+.51*p.y)))*broken;
  water*=.71+.29*smoothstep(.01,3.49,lee);
  water+=vec3(.24,.345,.337)*foam*(.59+.41*closeSea)*(1.-.74*uDark);
`;

