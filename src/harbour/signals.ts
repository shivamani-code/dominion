import * as T from 'three';
import {Crossing,signShader} from './crossing.ts';
import type {Member,Point} from './kit.ts';
import type {TimeOfDay} from '../lighting.ts';

// Physically mounted guide lights. Distance is measured along the run,
// so every bay shares the same timing even where the guideway curves.
// A single elapsed clock drives the entire network. A section losing power
// invalidates only its own indices and leaves the phase of its neighbours.
type Band={first:number,end:number};
export class Signals{
 private xyz:number[]=[];
 private profile:number[]=[];
 private rgb:number[]=[];
 private indices:number[]=[];
 private runs=new Map<Member,Band[]>();
 private buffer?:T.BufferAttribute;
 readonly crossing=new Crossing();
 private clock={value:0};
 private power={value:1};
 // The top edge may move in all three axes (e.g. an inclined fascia).
 quad(m:Member,a:Point,b:Point,c:Point,d:Point,from:number,to:number,
      tint:number,speed=8,period=39,intensity=1){
  const base=this.xyz.length/3,start=this.indices.length;
  const ink=new T.Color(tint).multiplyScalar(intensity);
  this.xyz.push(...a,...b,...c,...d);
  for(const [dist,t] of [[from,-1],[to,-1],[to,1],[from,1]]){
   this.profile.push(dist,t,speed,period);
   this.rgb.push(ink.r,ink.g,ink.b)
  }
  this.indices.push(base,base+1,base+2,base,base+2,base+3);
  let runs=this.runs.get(m);
  if(!runs)this.runs.set(m,runs=[]);
  const last=runs[runs.length-1];
  if(last&&last.end===start)last.end+=6;
  else runs.push({first:start,end:start+6})
 }
 strip(m:Member,a:Point,b:Point,height:number,from:number,to:number,
       tint:number,speed=8,period=39,intensity=1){
  const dy=(p:Point,h:number):Point=>[p[0],p[1]+h,p[2]];
  this.quad(m,dy(a,-height/2),dy(b,-height/2),dy(b,height/2),dy(a,height/2),
   from,to,tint,speed,period,intensity)
 }
 finish(root:T.Group){
  if(!this.indices.length)return;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3));
  g.setAttribute('band',new T.Float32BufferAttribute(this.profile,4));
  g.setAttribute('pigment',new T.Float32BufferAttribute(this.rgb,3));
  const ids=this.xyz.length>65535*3?new Uint32Array(this.indices):new Uint16Array(this.indices);
  this.buffer=new T.BufferAttribute(ids,1).setUsage(T.DynamicDrawUsage);
  g.setIndex(this.buffer);g.computeBoundingSphere();
  const mat=new T.ShaderMaterial({
   uniforms:{uSeconds:this.clock,uEnergy:this.power,uCross:this.crossing.state},
   side:T.DoubleSide,depthTest:true,depthWrite:false,transparent:true,
   blending:T.AdditiveBlending,
   vertexShader:`
    attribute vec4 band;
    attribute vec3 pigment;
    varying vec4 run;
    varying vec3 ink;
    varying float distanceToEye;
    void main(){
     run=band;ink=pigment;
     vec4 positionVS=modelViewMatrix*vec4(position,1.);
     distanceToEye=length(positionVS.xyz);
     gl_Position=projectionMatrix*positionVS;
    }`,
   fragmentShader:`
    uniform float uSeconds,uEnergy;
    varying vec4 run;
    varying vec3 ink;
    varying float distanceToEye;
    ${signShader}
    void main(){
     vec3 light=vec3(0.);
     if(run.w<0.)light=crossingInk(run,uSeconds)*mix(1.23,1.52,uEnergy*.43);
     else{
     float along=run.x;
     float across=abs(run.y);
     float head=fract((uSeconds*abs(run.z)-along*sign(run.z))/run.w);
     float arc=1.-smoothstep(.10,.13,head);
     float wave=smoothstep(.0,.012,head)*arc*exp(-head*13.);
     float dots=abs(fract(along*3.)-.5);
     float mask=1.-smoothstep(.36,.43,dots);
     float grid=mix(mask,.84,smoothstep(.04,.24,fwidth(along)));
     float trim=1.-smoothstep(.17,.99,across);
     float led=.045+.77*wave+.32*arc*smoothstep(.021,.058,head)*grid;
      light=(ink+wave*.15)*uEnergy*led*(trim+.22);
     }
     float fog=exp(-.000021*distanceToEye*distanceToEye);
     gl_FragColor=vec4(light*fog,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`
  });
  mat.forceSinglePass=true;
  const mesh=new T.Mesh(g,mat);
  mesh.name='Harbour / guided light strips';mesh.renderOrder=2;
  mesh.matrixAutoUpdate=false;root.add(mesh);
  this.xyz=[];this.profile=[];this.rgb=[]
 }
 hide(m:Member,off:boolean){
  const ref=this.runs.get(m),index=this.buffer;
  if(!ref||!index)return;
  for(const {first,end} of ref){
   if(off)index.array.fill(0,first,end);
   else for(let i=first;i<end;i++)index.array[i]=this.indices[i];
   index.addUpdateRange(first,end-first)
  }
  index.needsUpdate=true
 }
 setTime(time:TimeOfDay){this.power.value=({day:.42,morning:.64,evening:1.65,night:2.1})[time]}
 update(dt:number){this.clock.value+=Math.min(Math.max(dt,0),.12)}
}

