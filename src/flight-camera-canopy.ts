import {Box3,InstancedMesh,MathUtils,Matrix4,Mesh,Object3D,Ray,Vector3} from 'three';

const TREE=/^(?:SOURCE_FOLIAGE_)?SM_(?:Cypress|Aporosa|FanPalm|CoconutPalm|Platanus|Oak|Pine)/i;
const LEAF=/leaf|leaves|foliage|^palm$|^coconutpalm$/i;
const visible=(o:Object3D)=>{for(let p:Object3D|null=o;p;p=p.parent)if(!p.visible)return false;return true};
type Leaf={mesh:Mesh;index:number;bounds:Box3};

/** A visual-only chase-camera query over real source tree leaf placements.
 * No map material, foliage transform, physical collision or occlusion state
 * is modified. Fully scorched/hidden original instances are excluded live.
 * Conservative per-primitive bounds eliminate a lens buried in vegetation;
 * the character can be obscured while actually inside the leaves. */
export function createFlightCameraCanopies(root:Object3D){
  const source=root.getObjectByName('CARLA Town10HD / original authored layout')??root;
  source.updateWorldMatrix(true,true);
  const leaves:Leaf[]=[],near:Leaf[]=[],world=new Matrix4(),instanceMatrix=new Matrix4(),size=new Vector3();
  source.traverse(o=>{
    const mesh=o as Mesh;
    if(!mesh.isMesh||!visible(mesh)||!mesh.geometry?.attributes.position)return;
    let tree=false;for(let p:Object3D|null=mesh;p;p=p.parent){if(TREE.test(p.name)){tree=true;break}if(p===root)break}
    if(!tree)return;
    const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    if(!mats.some(m=>LEAF.test(m.name)))return;
    if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
    const base=mesh.geometry.boundingBox;if(!base)return;
    const instance=mesh as InstancedMesh;
    const count=instance.isInstancedMesh?instance.count:1;
    for(let i=0;i<count;i++){
      world.copy(mesh.matrixWorld);
      if(instance.isInstancedMesh){instance.getMatrixAt(i,instanceMatrix);world.multiply(instanceMatrix);}
      const bounds=base.clone().applyMatrix4(world);
      bounds.getSize(size);
      // Grass and decorative slivers do not form a canopy. A full source
      // leaf primitive does, including wide Aporosa trees over the streets.
      if(bounds.isEmpty()||Math.max(size.x,size.y,size.z)<.5)continue;
      leaves.push({mesh,index:instance.isInstancedMesh?i:-1,bounds:bounds.expandByScalar(.24)});
    }
  });
  const live=(leaf:Leaf)=>{
    if(!visible(leaf.mesh))return false;
    if(leaf.index<0)return true;
    (leaf.mesh as InstancedMesh).getMatrixAt(leaf.index,instanceMatrix);
    const v=instanceMatrix.elements;
    return v[0]*v[0]+v[1]*v[1]+v[2]*v[2]>.000025;
  };
  // Static source bounds. Recheck live visibility and destruction every tick.
 const localSet:typeof leaves=[],origin=new Vector3();
 let extent=-1;
 const prepare=(eye:Vector3,range=17)=>{
   if(range>extent||origin.distanceToSquared(eye)>64){
     origin.copy(eye);extent=range;localSet.length=0;
     for(const item of leaves)if(item.bounds.distanceToPoint(eye)<=range+8)localSet.push(item);
   }
    near.length=0;
    for(const leaf of localSet)if(leaf.bounds.distanceToPoint(eye)<=range&&live(leaf))near.push(leaf);
    return near.length;
  };
  const inside=(point:Vector3)=>near.some(leaf=>leaf.bounds.containsPoint(point));
  const dir=new Vector3(),hit=new Vector3(),ray=new Ray();
  const cast=(eye:Vector3,target:Vector3)=>{
    dir.subVectors(target,eye);const len=dir.length();
    if(len>1e-6)ray.set(eye,dir.divideScalar(len));
    return len;
  };
  const escape=(eye:Vector3,target:Vector3,max=14)=>{
    const len=cast(eye,target);if(len<1e-6)return false;
    let required=len;
    // If the actor itself is inside a leafy crown, going closer will only
    // bury the lens. Try to leave its actual volume along this camera path.
    for(const {bounds} of near)if(bounds.containsPoint(eye)){
      if(ray.intersectBox(bounds,hit))required=Math.max(required,eye.distanceTo(hit)+.30);
    }
    if(required<=len+.001)return false;
    target.copy(eye).addScaledVector(dir,Math.min(required,max));return true;
  };
  const clearance=(eye:Vector3,target:Vector3)=>{
    const length=cast(eye,target);if(length<1e-6)return length;
    let safe=length;
    for(const {bounds} of near){
      // For an eye already within this canopy, another in-volume retreat
      // does not help. Escape selection is handled separately; new canopies
      // on that path still inhibit the whole camera sweep.
      if(bounds.containsPoint(eye))continue;
      if(ray.intersectBox(bounds,hit)){
        const entry=eye.distanceTo(hit);
        if(entry<safe)safe=Math.max(.08,entry-.15);
      }
    }
    return safe;
  };
  // Outside the crown is not necessarily OUT OF ITS VIEW. A rear lens
  // can escape by several metres only to look through a dense crown at
  // the avatar. Estimate this conservatively using the unchanged source
  // leaf primitive's own AABB, not pixel claims or visibility hacks.
  // Work is bounded by nine short frustum rays + one torso ray per
  // candidate, over nearby *live* source primitives only.
  const sampleDir=new Vector3(),vertical=new Vector3(),relative=new Vector3();
  const opticSamples=[[0,0],[-.49,0],[.49,0],[0,.34],[0,-.34],[-.46,.30],[.46,.30],[-.46,-.30],[.46,-.30]] as const;
  const volumeSpan=(box:Box3,lens:Vector3,d:Vector3,max:number)=>{
    let entry=0,exit=max;
    for(const axis of ['x','y','z'] as const){
      const c=lens[axis],v=d[axis],lo=box.min[axis],hi=box.max[axis];
      if(Math.abs(v)<1e-6){if(c<lo||c>hi)return 0;continue;}
      const a=(lo-c)/v,b=(hi-c)/v;
      entry=Math.max(entry,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));if(exit<=entry)return 0;
    }
    return MathUtils.smoothstep(exit-entry,.18,1.6)*(1-.55*MathUtils.smoothstep(entry,.5,max));
  };
  const opticalClutter=(lens:Vector3,forward:Vector3,right:Vector3,eye:Vector3)=>{
    if(!near.length)return 0;
    relative.subVectors(eye,lens);
    // Do not score an unavoidable last fraction of a metre inside the
    // leaves around Doom. Evaluate foreground visibility and aim instead.
    const max=Math.min(8.5,relative.dot(forward)-.75);if(max<.35)return 0;
    vertical.crossVectors(right,forward).normalize();
    let sum=0,center=0;
    for(const [x,y] of opticSamples){
      sampleDir.copy(forward).addScaledVector(right,x).addScaledVector(vertical,y).normalize();
      let mark=0;for(const {bounds} of near)mark=Math.max(mark,volumeSpan(bounds,lens,sampleDir,max));
      if(x===0&&y===0)center=mark;sum+=mark;
    }
    sampleDir.copy(relative);sampleDir.y-=.77;const torsoReach=sampleDir.length();sampleDir.normalize();
    let torso=0;for(const {bounds} of near)torso=Math.max(torso,volumeSpan(bounds,lens,sampleDir,Math.max(0,torsoReach-.8)));
    return MathUtils.clamp(.63*sum/opticSamples.length+.20*center+.17*torso,0,1);
  };
  return {prepare,inside,escape,clearance,opticalClutter,count:()=>leaves.length,nearCount:()=>near.length};
}
