import * as T from 'three';
/** A simple light-pollution term on the original photographed HDR. It is
 * broadband air-column scatter (strongest along the long horizon path), not
 * a replacement sky, generated scene, or full-frame color overlay. Sun/moon
 * disk peak and all photographed structures remain in the source. */
export const URBAN_NIGHT=Object.freeze({backgroundExposure:.29,horizon:[.344970703125,.362548828125,.39794921875] as const,scatter:[.405,.208,.145] as const});
export function urbanScatter(altitude:number){return Math.exp(-Math.pow(Math.abs(altitude)/.205,1.38));}
export function addUrbanLightPollution(sky:T.DataTexture){
 const im=sky.image,w=im.width,h=im.height,src=im.data as Uint16Array;
 for(let y=0;y<h;y++){
   const alt=(.5-(y+.5)/h)*Math.PI,s=urbanScatter(alt);
   if(s<.00008)continue;
   for(let x=0;x<w;x++){const q=(y*w+x)*4;for(let k=0;k<3;k++)src[q+k]=T.DataUtils.toHalfFloat(Math.min(65500,T.DataUtils.fromHalfFloat(src[q+k])+URBAN_NIGHT.scatter[k]*s));}
 }
 sky.needsUpdate=true;return sky;
}
/** Estimated band scatter at 2.8deg, within the measured horizon band.
 * Match actual exposed HDR horizon to distant geometry rather than a flat
 * electric-blue blanket. Ground/city bounce remains warm and elevated air
 * becomes slightly less dense. */
export function urbanNightFogColor(altitude:number,out=new T.Color()){
 const f=urbanScatter(.049),h=T.MathUtils.smoothstep(altitude,8,72),exp=URBAN_NIGHT.backgroundExposure;
 return out.setRGB((URBAN_NIGHT.horizon[0]+URBAN_NIGHT.scatter[0]*f)*exp*(.86+.13*h),
 (URBAN_NIGHT.horizon[1]+URBAN_NIGHT.scatter[1]*f)*exp*(.90+.09*h),
 (URBAN_NIGHT.horizon[2]+URBAN_NIGHT.scatter[2]*f)*exp*(.99+.01*h));
}
export function urbanAerialDensity(base:number,altitude:number){return base*(1-.18*T.MathUtils.smoothstep(Math.max(0,altitude),5,88));}