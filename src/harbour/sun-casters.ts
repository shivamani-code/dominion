import * as T from 'three';

// A caster can be outside the camera and still shade the street. Intersect
// the interval swept by the box along the sunlight with each camera plane.
// Independent support points err towards keeping an extra caster. The pad
// covers shadow filtering and normal bias at the edge of the view.
export function sunReach(camera:T.Frustum,light:T.DirectionalLight){
 const slopes=new Float64Array(6),direction=new T.Vector3();
 function prepare(){
  direction.subVectors(light.target.position,light.position).normalize();
  for(let i=0;i<6;i++)slopes[i]=camera.planes[i].normal.dot(direction);
 }
 function reaches(box:T.Box3){
  let start=0,end=Infinity;
  const lo=box.min,hi=box.max;
  for(let i=0;i<6;i++){
   const p=camera.planes[i],n=p.normal,s=slopes[i];
   const distance=p.constant+.9+n.x*(n.x>=0?hi.x:lo.x)+n.y*(n.y>=0?hi.y:lo.y)+n.z*(n.z>=0?hi.z:lo.z);
   if(s>0){if(distance<0)start=Math.max(start,-distance/s)}
   else if(s<0)end=Math.min(end,-distance/s);
   else if(distance<0)return false;
   if(end<start)return false;
  }
  return true;
 }
 return {prepare,reaches};
}

// WebGLShadowMap normally switches the same depth material between plain,
// instanced and skinned layouts. Keep one stock material per static layout
// so switching geometry does not recompute the shader parameters each time.
export function casterMaterials(){
 const variants=new Map<number,T.MeshDepthMaterial>();
 return (m:T.Mesh)=>{
  const mat=m.material as T.MeshStandardMaterial;
  if(m.customDepthMaterial||Array.isArray(mat)||mat.alphaTest||mat.alphaToCoverage||
    mat.displacementMap||mat.clippingPlanes||mat.alphaMap||m.morphTargetInfluences||
    (m as T.SkinnedMesh).isSkinnedMesh||(m as T.BatchedMesh).isBatchedMesh)return;
  const instance=m as T.InstancedMesh;
  const key=(mat.shadowSide??mat.side)+(instance.isInstancedMesh?4:0)+(instance.instanceColor?8:0)+(mat.map?16:0);
  let depth=variants.get(key);
  if(!depth)variants.set(key,depth=new T.MeshDepthMaterial());
  m.customDepthMaterial=depth;
 };
}
