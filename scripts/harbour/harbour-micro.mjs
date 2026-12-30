// Author a seamless 1.28 metre PBR relief plate. No source images,
// game modules or package builder. RG encodes signed tangent slopes,
// B is fines / mineral reflectance, A is deposited water and run-off.
import {writeFileSync} from 'node:fs';
const n=1024,N=n*n,raw=new Uint8Array(N*4),height=new Float32Array(N),liquid=new Float32Array(N);
const sat=x=>Math.max(0,Math.min(1,x)),sc=x=>x*x*(3-2*x);
const pixel=(x,y)=>(y&1023)*n+(x&1023);
let state=176901489;
function unit(){
 state^=state<<13;state^=state>>>17;state^=state<<5;
 return (state>>>0)/4294967296
}
const grid=Float32Array.from({length:4096},unit);
function noise(x,y,f){
 const u=x*f/n,v=y*f/n,i=Math.floor(u),j=Math.floor(v);
 const at=(a,b)=>grid[(((j+b)%f)&63)*64+(((i+a)%f)&63)];
 const t=sc(u-i),s=sc(v-j);
 return ((1-t)*at(0,0)+t*at(1,0))*(1-s)+((1-t)*at(0,1)+t*at(1,1))*s;
}
for(let y=0;y<n;y++)for(let x=0;x<n;x++){
 const i=y*n+x;
 const fine=unit(),grain=noise(x,y,64),binder=noise(x,y,16);
 const value=.51*fine+.29*grain+.2*binder;
 height[i]=.12*fine+.113*grain+.04*binder;
 raw[4*i+2]=Math.round(255*value);
}
// Scattered fractured mineral chips and small pores. Superellipses have
// separate inclinations, flattening, shoulder width and pigment.
for(let j=0;j<37400;j++){
 const x=Math.floor(n*unit()),y=Math.floor(n*unit()),r=1.1+5.6*unit()**3,span=Math.ceil(r*1.4);
 const theta=unit()*Math.PI,o=Math.cos(theta),s=Math.sin(theta),slant=.43+.53*unit();
 const tone=unit(),lift=(j%7===0?-1:1)*(.114+.41*unit()),skew=unit()*.53-.25;
 for(let v=-span;v<=span;v++)for(let u=-span;u<=span;u++){
  const a=(u*o+v*s)/r,b=(u*s-v*o)/(r*slant);
  const d=Math.abs(a)**2.64+Math.abs(b+skew*a)**2.64;
  if(d>=1)continue;
  const i=pixel(x+u,y+v),q=4*i+2,k=sc(sat((1-d)*1.48));
  height[i]+=lift*k*(.84+.169*a);raw[q]=Math.round(raw[q]*(1-.65*k)+255*tone*.65*k)
 }
}
// Separate bead and trickle heights so rain can be suppressed indoors.
for(let j=0;j<2957;j++){
 const x=Math.floor(n*unit()),y=Math.floor(n*unit()),r=1.15+4.71*unit()**3;
 const long=j%18===0,stretch=long?1.93:1.11,length=long?53+Math.floor(unit()*231):0;
 const a=unit()*6.283,b=unit()*.58+.4;
 for(let v=-12;v<length+12;v++){
  const drift=long?2.1*(Math.sin(a+.066*v)-Math.sin(a))+.014*v:0;
  for(let u=-7;u<=7;u++){
   const k=pixel(x+Math.round(drift)+u,y+v),bead=1-((u/r)**2+(v/(r*stretch))**2);
   const line=length&&v>=0?.41*sat(1-Math.abs(u)/(r*.45+.32))*(1-v/length):0;
   liquid[k]=Math.max(liquid[k],b*Math.max(line,Math.sqrt(sat(bead))))
  }
 }
}
for(let y=0;y<n;y++)for(let x=0;x<n;x++){
 const i=pixel(x,y),u=height[pixel(x+1,y)]-height[pixel(x-1,y)],v=height[pixel(x,y+1)]-height[pixel(x,y-1)];
 raw[4*i]=Math.round(255*sat(.5-.872*u));raw[4*i+1]=Math.round(255*sat(.5-.872*v));
 raw[4*i+3]=Math.round(255*sat(liquid[i]));
}
writeFileSync(new URL('../../src/harbour/micro-1280.bin',import.meta.url),raw,{flag:'wx'});

