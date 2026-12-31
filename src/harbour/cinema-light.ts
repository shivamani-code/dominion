import * as T from 'three';
import type {TimeOfDay} from '../lighting';

// Azimuth is measured from +X towards +Z. At the patrol start, the
// afternoon ray passes the garage corner before crossing the quay market.
// The same elevation drives the HDR latitude projection and shadow camera.
const radians=T.MathUtils.degToRad;
export const afternoon={elevation:radians(23.5),azimuth:radians(-21.4)};
export type SkyAim=typeof afternoon;

// A pure-sky equirectangular source can move its disk vertically without
// tipping the sea horizon. A monotone latitude curve fixes the horizon,
// disk and pole. The slope at the sun matches the angular scale along its
// parallel, so the disk does not become elliptical. Both environment and
// visible sky are derived from the same rows of the loaded copy.
export function lowerDaySky(sky:T.DataTexture,originalElevation:number){
 const {width,height,data}=sky.image;
 if(!(data instanceof Uint16Array)||data.length!==4*width*height)return;
 const stride=width*4,projected=new Uint16Array(data.length);
 const disk=afternoon.elevation,pole=Math.PI*.5;
 const tangent=Math.cos(originalElevation)/Math.cos(disk);
 function arc(x:number,width:number,height:number,a:number,b:number){
  const u=x/width;
  return height*u*u*(3-2*u)+width*u*(1-u)*((1-u)*a-u*b)
 }
 const decode=T.DataUtils.fromHalfFloat,encode=T.DataUtils.toHalfFloat;
 for(let y=0;y<height;y++){
  const altitude=(.5-(y+.5)/height)*Math.PI;
  const angle=Math.abs(altitude);
  const src=Math.sign(altitude)*(angle<disk?
   arc(angle,disk,originalElevation,originalElevation/disk,tangent):
   originalElevation+arc(angle-disk,pole-disk,pole-originalElevation,tangent,(pole-originalElevation)/(pole-disk)));
  const row=T.MathUtils.clamp((.5-src/Math.PI)*height-.5,0,height-1);
  const base=Math.floor(row),t=row-base;
  let a=base*stride,b=Math.min(base+1,height-1)*stride,k=y*stride;
  for(let x=0;x<width;x++,a+=4,b+=4,k+=4){
   for(let c=0;c<3;c++){
    const lo=decode(data[a+c]),hi=decode(data[b+c]);
    projected[k+c]=encode(lo+(hi-lo)*t);
   }
   projected[k+3]=data[a+3];
  }
 }
 data.set(projected);sky.needsUpdate=true;
}

// One shadow-casting key. The cool return is directional and deliberately
// weak, with a separate, material-dependent edge response on the player.
const lighting={
 day:    {yaw:0,    key:0xffdfb9,power:6.61,sky:0xc3ddff,ground:0xb29a83,fill:.437,
          edge:0xc0e0ff,rim:.188,ibl:.653,background:.945,shade:1,blur:1.93,exposure:1.062},
 morning:{yaw:-2.82,key:0xffe2c3,power:3.87,sky:0xb8dcff,ground:0x857676,fill:.378,
          edge:0xc8e5ff,rim:.161,ibl:.694,background:.863,shade:.958,blur:2.48,exposure:1.016},
 evening:{yaw:-.86, key:0xffb476,power:2.8,sky:0xaacafa,ground:0xaf8170,fill:.315,
          edge:0x9cd1ff,rim:.158,ibl:.193,background:.162,shade:.93,blur:2.45,exposure:1.104},
 night:  {yaw:0,    key:0x9bc6ff,power:.432,sky:0x8abaff,ground:0x985474,fill:.262,
          edge:0x80dfff,rim:.161,ibl:.312,background:null,shade:.81,blur:2.36,exposure:1.156}
} as const;
export const cinemaExposure=(time:TimeOfDay)=>lighting[time].exposure;
export const seaAir={
 day:{color:0xcbd4da,density:.00279},
 morning:{color:0xd4dfe1,density:.00378},
 evening:{color:0xbf9680,density:.00333},
 night:{color:0x254161,density:.00362}
} as const;
export function crosslight(scene:T.Scene,sun:T.DirectionalLight,hemi:T.HemisphereLight,
 rim:T.DirectionalLight,time:TimeOfDay,orient?:(offset:number,aim?:SkyAim)=>void){
 const a=lighting[time];
 orient?.(a.yaw,time==='day'?afternoon:undefined);
 hemi.color.set(a.sky);hemi.groundColor.set(a.ground);hemi.intensity=a.fill;
 sun.color.set(a.key);sun.intensity=a.power;
 sun.shadow.intensity=a.shade;sun.shadow.radius=a.blur;
 rim.color.set(a.edge);rim.intensity=a.rim;
 rim.position.set(time==='morning'?32:-32,19,-23);
 scene.environmentIntensity=a.ibl;
 if(a.background!=null)scene.backgroundIntensity=a.background;
}
