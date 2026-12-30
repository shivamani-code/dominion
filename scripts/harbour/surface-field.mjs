// Original seamless wear field. Built offline so there is no procedural
// noise loop at startup. Channels are broad staining, granular albedo,
// and the two signed slopes of that same pitted aggregate.
import {writeFileSync} from 'node:fs';
const n=512,mask=n-1,raw=Buffer.alloc(n*n*4),height=new Float32Array(n*n);
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>x*x*(3-2*x);
function hash(x,y,s){
 let h=Math.imul(x,1597334677)^Math.imul(y,3812015801)^Math.imul(s,2798796415);
 h=Math.imul(h^(h>>>16),2246822507);h=Math.imul(h^(h>>>13),3266489909);
 return ((h^(h>>>16))>>>0)/4294967296;
}
function noise(x,y,period,seed){
 const a=x*period,b=y*period,u=Math.floor(a),v=Math.floor(b),f=smooth(a-u),g=smooth(b-v);
 const m=period-1;
 return (hash(u&m,v&m,seed)*(1-f)+hash((u+1)&m,v&m,seed)*f)*(1-g)+
        (hash(u&m,(v+1)&m,seed)*(1-f)+hash((u+1)&m,(v+1)&m,seed)*f)*g;
}
function cells(x,y,p){
 const x0=Math.floor(x),y0=Math.floor(y),m=p-1;
 let a=2,b=2,v=0;
 for(let i=x0-1;i<=x0+1;i++)for(let j=y0-1;j<=y0+1;j++){
  const x1=i+hash(i&m,j&m,98)-x,y1=j+hash(i&m,j&m,42)-y,d=x1*x1+y1*y1;
  if(d<a){b=a;a=d;v=hash(i&m,j&m,723)}
  else if(d<b)b=d
 }
 return [Math.sqrt(a),Math.sqrt(b)-Math.sqrt(a),v];
}
for(let y=0;y<n;y++)for(let x=0;x<n;x++){
 const i=x+n*y,u=x/n,v=y/n,r=hash(x,y,173);
 const s=u+noise(u,v,8,17)*.085,t=v+noise(u,v,8,19)*.071;
 const wet=.36*noise(s,t,4,10)+.26*noise(u,v,8,45)+.16*noise(u,v,16,4)+.105*noise(u,v,32,612)+
 .064*noise(s,t,64,21)+.034*noise(s,t,128,199)+.021*noise(u,v,256,90);
 const [a,b,tone]=cells(u*128,v*128,128);
 const grain=noise(u,v,128,9)*.28+noise(u,v,256,5)*.3+r*.42;
 const gouge=cells(u*8+grain*.069,v*8+noise(u,v,32,219)*.13,8);
 const crack=Math.max(0,1-gouge[1]*78)*clamp(3.5*(noise(s,t,16,811)-.51));
 const facet=smooth(clamp(4.9*b))*tone;
 const stone=grain*.61+facet*.36-.22*Math.max(0,a-.25)+.102-.46*crack;
 const dirt=clamp((wet-.49)*1.73+.5+r*.03);
 raw[i*4]=Math.round(dirt*255);raw[i*4+1]=Math.round(clamp(stone)*255);
 height[i]=stone*.67+Math.min(.42,b)*.46-.24*crack+grain*.28;
}
for(let y=0;y<n;y++)for(let x=0;x<n;x++){
 const i=y*n+x;
 const dx=height[y*n+((x-1)&mask)]-height[y*n+((x+1)&mask)];
 const dy=height[((y-1)&mask)*n+x]-height[((y+1)&mask)*n+x];
 raw[i*4+2]=Math.round(255*clamp(.5+dx*.78));
 raw[i*4+3]=Math.round(255*clamp(.5+dy*.78));
}
writeFileSync(new URL('../../src/harbour/surface-field.bin',import.meta.url),raw);

