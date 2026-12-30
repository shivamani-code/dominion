import * as T from 'three';
import {createCinematicBarrier} from './barrier-visual.ts';
type V=T.Vector3;
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const up=v(0,1,0);
export const shieldRadius=1.63,shieldAngle=1.17;
export function guardNormal(view:V,out=v()){
 out.copy(view);out.y=T.MathUtils.clamp(view.y,-.48,.65);return out.normalize();
}
// The visible panel and interception use the same spherical cap. Solve
// the entire incoming segment, even when the projectile crosses in one tick.
export function guardContact(feet:V,view:V,from:V,dir:V,length:number,absorb=false){
 const axis=guardNormal(view),center=feet.clone().addScaledVector(up,1.12);
 const shell=new T.Sphere(center,absorb?1.4:shieldRadius);
 if(dir.dot(axis)>-.04)return null;
 const hit=shell.containsPoint(from)?from.clone():new T.Ray(from,dir).intersectSphere(shell,v());
 if(!hit||hit.distanceTo(from)>length+1e-6)return null;
 const relative=hit.clone().sub(center).normalize();
 return relative.dot(axis)>=Math.cos(absorb?.84:shieldAngle)?hit:null;
}

// A single additive draw for all depth-tested glows. A sampled radial
// density curve gives a soft penumbra in both WebGPU and WebGL2.
export function createRadiance(group:T.Group){
 const cap=256,g=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(cap*12),3),
 col=new T.BufferAttribute(new Float32Array(cap*16),4),uv=new T.BufferAttribute(new Float32Array(cap*8),2);
 for(const a of [pos,col,uv])a.setUsage(T.DynamicDrawUsage);
 g.setAttribute('position',pos);g.setAttribute('color',col);g.setAttribute('uv',uv);
 const indices=[];
 for(let i=0;i<cap;i++){const j=i*4;indices.push(j,j+1,j+2,j,j+2,j+3)}
 g.setIndex(indices);
 const size=96,texels=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const r2=((x+.5)/size*2-1)**2+((y+.5)/size*2-1)**2;
   const o=(x+size*y)*4;
   texels[o]=texels[o+1]=texels[o+2]=255;
   texels[o+3]=Math.round(255*Math.max(0,.69*Math.exp(-r2*8)+.31*Math.exp(-r2*2.9)-.017));
 }
 const tex=new T.DataTexture(texels,size,size);tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true;
 const mat=new T.MeshBasicMaterial({map:tex,transparent:true,vertexColors:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,side:T.DoubleSide});
 mat.forceSinglePass=true;
 const mesh=new T.Mesh(g,mat);mesh.name='Local arcane scattering';mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=8;group.add(mesh);
 const right=v(),top=v(),look=v(),tangent=v(),a=v(),b=v(),h=v(),k=v();
 let count=0;
 function begin(view:T.Camera){
   count=0;right.setFromMatrixColumn(view.matrixWorld,0);top.setFromMatrixColumn(view.matrixWorld,1);
   look.setFromMatrixColumn(view.matrixWorld,2);
 }
 function quad(p:V,q:V,width:V,tint:T.Color,opacity:number,tube=false,falloff=1){
   if(opacity<.002||count>=cap)return;
   for(let i=0;i<4;i++){
     const id=4*count+i,begin=i===0||i===3,bot=i<2;
     h.copy(begin?p:q).addScaledVector(width,bot?-1:1);
     pos.setXYZ(id,h.x,h.y,h.z);uv.setXY(id,tube?.5:begin?0:1,bot?0:1);
     col.setXYZW(id,tint.r,tint.g,tint.b,opacity*(begin?1:falloff));
   }
   count++;
 }
 function glow(center:V,radius:number,color:T.Color,opacity:number){
   a.copy(center).addScaledVector(right,-radius);b.copy(center).addScaledVector(right,radius);
   quad(a,b,k.copy(top).multiplyScalar(radius),color,opacity);
 }
 function band(from:V,to:V,radius:number,color:T.Color,opacity:number,falloff=1){
   tangent.subVectors(to,from).cross(look);
   if(tangent.lengthSq()<1e-6)return;
   quad(from,to,tangent.normalize().multiplyScalar(radius),color,opacity,true,falloff);
 }
 function flush(){
   g.setDrawRange(0,count*6);mesh.visible=count>0;
   if(count)for(const a of [pos,col,uv]){a.clearUpdateRanges();a.addUpdateRange(0,count*4*a.itemSize);a.needsUpdate=true}
 }
 return {begin,glow,band,flush,count:()=>count,dispose(){mesh.removeFromParent();tex.dispose();mat.dispose();g.dispose()}};
}

// A dedicated visual layer, with the original shared collision cap unchanged.
export function createBarrier(parent:T.Group){
 return createCinematicBarrier(parent,shieldRadius,shieldAngle,guardNormal);
}
