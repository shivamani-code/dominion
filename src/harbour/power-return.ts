import * as T from 'three';
import type {StreetReturn} from './cinema-surfaces.ts';

// Share the actual three presentation light positions with the existing
// forward materials. No additional lights or copied gameplay state.
function lightBank(){
 const vectors=()=>Array.from({length:3},()=>new T.Vector4());
 const uniforms={ihEventSource:{value:vectors()},ihEventColour:{value:vectors()}};
 function clear(){for(const c of uniforms.ihEventColour.value)c.w=0}
 function record(i:number,source:T.PointLight){
  const p=source.position,c=source.color;
  uniforms.ihEventSource.value[i].set(p.x,p.y,p.z,Math.min(6.5,source.distance));
  uniforms.ihEventColour.value[i].set(c.r,c.g,c.b,source.visible?Math.min(1,source.intensity*.079):0)
 }
 function capture(hand:T.PointLight,beam:T.PointLight,impact:T.PointLight){
  record(0,hand);record(1,beam);record(2,impact)
 }
 return {uniforms,capture,clear}
}
const banks=new WeakMap<StreetReturn,ReturnType<typeof lightBank>>();
export function powerReturn(ref:StreetReturn){
 let found=banks.get(ref);
 if(!found){found=lightBank();banks.set(ref,found)}
 return found
}

export const powerHead=`
 uniform vec4 ihEventSource[3], ihEventColour[3];
 vec3 ihGlance(vec3 point,vec3 n,vec3 eye,float rough,float metal){
  vec3 sheen=vec3(0.);
  for(int j=0;j<3;j++){
   vec4 tint=ihEventColour[j];
   if(tint.w<.004)continue;
   vec4 src=ihEventSource[j];
   vec3 toLight=src.xyz-point;
   float distance2=dot(toLight,toLight);
   float t=distance2/max(.01,src.w*src.w);
   if(t>=1.)continue;
   vec3 L=toLight*inversesqrt(max(.00001,distance2));
   float facing=max(0.,dot(n,L));
   float s=clamp(dot(reflect(-eye,n),L),0.,1.);
   float lobe=pow(s,mix(36.,5.,rough));
   float attenuation=tint.w*(1.-t)*(1.-t)/(.73+distance2);
   sheen+=tint.rgb*attenuation*facing*(.062+lobe*(.53+.36*metal));
  }
  return min(sheen,vec3(.82));
 }
`;

