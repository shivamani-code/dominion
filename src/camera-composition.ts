import {Box3,InstancedMesh,Matrix4,MathUtils,Mesh,Object3D,Vector3} from 'three';
const STREET=/^SM_Streetlight/i;
const visible=(o:Object3D|null)=>{for(let p:Object3D|null=o;p;p=p.parent)if(!p.visible)return false;return true};
// A static source mesh may be hidden only because the renderer merged its
// exact geometry into a visible batch. Never infer this from a hidden flag:
// destroyed, culled, or otherwise hidden sources have no such registration.
// Weak references stay outside Object3D.userData and never affect scene clones.
const renderedBatches=new WeakMap<Mesh,Mesh>();
const sourceStreet=(m:Mesh)=>{for(let n:Object3D|null=m;n;n=n.parent)if(STREET.test(n.name)&&!/glass/i.test(n.name))return true;return false};
export function registerCameraRenderedBatch(source:Mesh,batch:Mesh){
 if(!(source as InstancedMesh).isInstancedMesh&&sourceStreet(source))renderedBatches.set(source,batch);
}
function sourceVisible(mesh:Mesh){
 if(visible(mesh))return true;
 const batch=renderedBatches.get(mesh);
 return !!(batch?.parent&&mesh.parent&&visible(mesh.parent)&&visible(batch));
}
type Shaft={mesh:Mesh;instance:number;box:Box3};
const axis=new Vector3(0,1,0);
const va=new Vector3(),vb=new Vector3(),v=new Vector3(),clip=new Vector3();
/** Real lower triangles of source streetlight, not its overhanging lamp
 * arm's giant full bounds. Intersections at the top of the slab preserve
 * long, unsplit triangles from the floor to the light's top. Camera-only. */
export function streetlightShaft(mesh:Mesh,world:Matrix4){
 const geo=mesh.geometry,p=geo.attributes.position;if(!p)return null;
 if(!geo.boundingBox)geo.computeBoundingBox();
 const box=geo.boundingBox?.clone().applyMatrix4(world);if(!box||box.max.y-box.min.y<2)return null;
 const ceiling=box.min.y+Math.min(3.6,(box.max.y-box.min.y)*.56),shaft=new Box3(),index=geo.index;
 for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(world);if(v.y<=ceiling)shaft.expandByPoint(v);}
 const count=index?.count??p.count;
 for(let i=0;i+2<count;i+=3)for(let e=0;e<3;e++){
  const a=index?index.getX(i+e):i+e,b=index?index.getX(i+(e+1)%3):i+(e+1)%3;
  va.fromBufferAttribute(p,a).applyMatrix4(world);vb.fromBufferAttribute(p,b).applyMatrix4(world);
  if((va.y<=ceiling)===(vb.y<=ceiling))continue;
  clip.copy(va).lerp(vb,(ceiling-va.y)/(vb.y-va.y));shaft.expandByPoint(clip);
 }
 if(shaft.isEmpty())return null;shaft.getSize(v);
 return v.x<1.35&&v.z<1.35&&v.y>.5?shaft:null;
}
/** Query source shafts near camera, without altering map meshes, materials,
 * visibility, physical collision or the real center reticle. Built once. */
export function createCameraShafts(root:Object3D){
 const src=root.getObjectByName('CARLA Town10HD / original authored layout')??root;
 src.updateWorldMatrix(true,true);const shafts:Shaft[]=[],near:Box3[]=[],wm=new Matrix4(),local=new Matrix4();
 src.traverse(o=>{
  const m=o as Mesh;if(!m.isMesh||!sourceVisible(m)||!m.geometry?.attributes.position)return;
  let street=false;for(let n:Object3D|null=m;n;n=n.parent){if(STREET.test(n.name)&&!/glass/i.test(n.name)){street=true;break}if(n===src)break}
  if(!street||(Array.isArray(m.material)?m.material:[m.material]).every(q=>/glass/i.test(q.name)))return;
  const im=m as InstancedMesh,count=im.isInstancedMesh?im.count:1;
  for(let i=0;i<count;i++){wm.copy(m.matrixWorld);if(im.isInstancedMesh){im.getMatrixAt(i,local);wm.multiply(local)}
   const box=streetlightShaft(m,wm);if(box)shafts.push({mesh:m,instance:im.isInstancedMesh?i:-1,box});
  }
 });
 // Static source bounds. Recheck live visibility and destruction every tick.
 const localSet:typeof shafts=[],origin=new Vector3();
 let extent=-1;
 const prepare=(eye:Vector3,range=11)=>{
   if(range>extent||origin.distanceToSquared(eye)>64){
     origin.copy(eye);extent=range;localSet.length=0;
     for(const item of shafts)if(item.box.distanceToPoint(eye)<=range+8)localSet.push(item);
   }near.length=0;for(const s of localSet){
   if(s.box.distanceToPoint(eye)>range||!sourceVisible(s.mesh))continue;
   if(s.instance>=0){(s.mesh as InstancedMesh).getMatrixAt(s.instance,local);const m=local.elements;if(m[0]*m[0]+m[1]*m[1]+m[2]*m[2]<.000025)continue;}
   near.push(s.box);
  }return near;};
 return {prepare,count:()=>shafts.length};
}
const center=new Vector3(),half=new Vector3(),rel=new Vector3(),vertical=new Vector3();
const radiusOn=(half:Vector3,dir:Vector3)=>Math.abs(dir.x)*half.x+Math.abs(dir.y)*half.y+Math.abs(dir.z)*half.z;
const saturate=(n:number)=>MathUtils.clamp(n,0,1);
/** Penalty only for actual near-lens lower source shaft boxes, when their
 * projected volume intersects the useful center of the natural frame.
 * A background streetlight is never an obstruction for this purpose. */
export function nearShaftClutter(lens:Vector3,forward:Vector3,right:Vector3,shafts:readonly Box3[]){
 vertical.crossVectors(right,forward).normalize();let peak=0;
 for(const b of shafts){
  const distance=b.distanceToPoint(lens);if(distance>2.8)continue;
  b.getCenter(center);b.getSize(half).multiplyScalar(.5);rel.subVectors(center,lens);
  const z=rel.dot(forward),rz=radiusOn(half,forward);if(z+rz<.06||z-rz>3)continue;
  const depth=Math.max(.2,z-rz),x=Math.max(0,Math.abs(rel.dot(right))-radiusOn(half,right)),y=Math.max(0,Math.abs(rel.dot(vertical))-radiusOn(half,vertical));
  const lateral=saturate(1-(x/depth-.42)/.50),height=saturate(1-(y/depth-.34)/.34);
  peak=Math.max(peak,saturate((2.8-distance)/1.95)*lateral*height);
 }
 return peak;
}
export type ContextCameraCandidate={side:number;raise:number;rear:number};
export const ordinaryShoulder=(side:number):ContextCameraCandidate=>({side,raise:0,rear:1});
/** Bounded fallback search only. Rear and lateral bounds keep the actual
 * unobstructed camera aim direction; no scene cut, orbit or aim lock. */
export function alternateShoulders(defaultSide:number,insideCanopy:boolean,shortBoom:boolean,clutter:boolean):ContextCameraCandidate[]{
 const sign=Math.sign(defaultSide)||1;
 const normal=[ordinaryShoulder(defaultSide),ordinaryShoulder(-defaultSide),ordinaryShoulder(1.3),ordinaryShoulder(-1.3)];
 if(insideCanopy)return [...normal,ordinaryShoulder(2.1),ordinaryShoulder(-2.1),
  {side:1.35*sign,raise:.85,rear:1},{side:1.35*sign,raise:-.85,rear:1},
  {side:2.1*sign,raise:1.2,rear:.93},{side:2.1*sign,raise:-1.2,rear:.93}];
 if(!shortBoom&&!clutter)return normal;
 const wider=[{side:2.1*sign,raise:0,rear:1},{side:-2.1*sign,raise:0,rear:1}];
 // Elevated and modest downward paths help a lens at the edge of a
 // real canopy, but a fully blocked crown remains physically visible.
 if(shortBoom)wider.push({side:3.15*sign,raise:1.2,rear:.83},{side:-3.15*sign,raise:1.2,rear:.83},{side:2.7*sign,raise:-1.05,rear:.87},{side:-2.7*sign,raise:-1.05,rear:.87});
 return [...normal,...wider];
}
const delta=new Vector3(),clipPoint=new Vector3(),feet=new Vector3();
/** Score useful forward depth over mere diagonal camera distance. Penalize
 * extreme side framing and a near lens shaft; preserve avatar in frame.
 * The caller still tests every candidate with actual navigation/canopies. */
export function contextPathScore(eye:Vector3,candidate:Vector3,available:number,forward:Vector3,right:Vector3,choice:ContextCameraCandidate,defaultSide:number,shafts:readonly Box3[]){
 const length=delta.subVectors(candidate,eye).length();
 clipPoint.copy(eye).addScaledVector(delta,Math.min(1,available/Math.max(.001,length)));
 const depth=-delta.subVectors(clipPoint,eye).dot(forward),side=Math.abs(delta.dot(right));
 const unframed=Math.max(0,side/Math.max(.25,depth)-.61);
 // In a short boom the projected feet/torso are more useful than just
 // distance. A safe lower path can rescue full-character readability.
 vertical.crossVectors(right,forward).normalize();feet.copy(eye).addScaledVector(axis,-1.7).sub(clipPoint);
 const feetRatio=Math.abs(feet.dot(vertical))/Math.max(.25,feet.dot(forward));
 const crop=Math.max(0,feetRatio-.76);
 const clutter=nearShaftClutter(clipPoint,forward,right,shafts);
 return depth-1.9*clutter-1.35*unframed-2.2*crop-.075*Math.abs(choice.side-defaultSide)-.06*Math.abs(choice.raise);
}
/** Opposite-shoulder composition is a last resort, not a shortcut to save
 * a little boom length. In an obstructed crown, a genuinely clear opposite
 * side still beats a buried primary path. In open air maintain the 180°
 * screen-direction continuity expected of a chase camera. */
export function shoulderContinuityPenalty(candidateSide:number,preferredSide:number,inCanopy:boolean){
 return candidateSide*preferredSide<0?(inCanopy?6.5:1.8):0;
}
