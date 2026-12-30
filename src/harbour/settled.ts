import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

type Item={source:T.Mesh,bucket:Bucket,offset:number,length:number};
type Bucket={items:Item[],key:string,age:number,mesh?:T.Mesh,live:number,indices:number};
const maxIndices=36000,maxItems=32;
// A physical section keeps its transform, ID, collision and solver lifetime.
// After it comes to rest, adjacent opaque pieces can share a single draw.
// Sealed batches never need rebuilding. Waking or repairing one component
// removes just its own triangles and exposes the original immediately.
export class SettledDraws{
 private root:T.Group;
 private open=new Map<string,Bucket>();
 private sealed=new Set<Bucket>();
 private sources=new Map<T.Object3D,Item[]>();
 private clock=0;
 private saved=0;
 constructor(parent:T.Object3D){
  this.root=new T.Group();this.root.name='Harbour / settled sections';
  parent.add(this.root);
 }
 collect(node:T.Object3D,pos:T.Vector3){
  if(this.sources.has(node))return;
  const items:Item[]=[];
  node.traverseVisible(n=>{
   const m=n as T.Mesh;
   if(!m.isMesh||m.children.length||m.layers.mask!==1||m.morphTargetInfluences||
      (m as T.InstancedMesh).isInstancedMesh||(m as T.SkinnedMesh).isSkinnedMesh)return;
   const mat=m.material,g=m.geometry;
   if(Array.isArray(mat)||mat.transparent||!mat.depthWrite||!mat.visible||(mat as T.ShaderMaterial).isShaderMaterial)return;
   const length=g.index?.count??g.attributes.position?.count;
   if(!length||length>7200||g.drawRange.start||g.drawRange.count<length)return;
   const fields=Object.entries(g.attributes);
   if(fields.some(([k,a])=>!/^(position|normal|tangent|uv[0-3]?|color)$/.test(k)||(a as T.InterleavedBufferAttribute).isInterleavedBufferAttribute))return;
   const key=[Math.floor((pos.x+6)/32),Math.floor((pos.z-1)/32),mat.id,m.castShadow,m.receiveShadow,m.renderOrder,
      ...fields.map(([k,a])=>k+a.itemSize+a.array.constructor.name+a.normalized)].join('/');
   let bucket=this.open.get(key);
   if(!bucket){bucket={key,items:[],age:this.clock,live:0,indices:0};this.open.set(key,bucket)}
   const row:Item={source:m,bucket,length,offset:0};
   bucket.items.push(row);bucket.indices+=length;items.push(row);
  });
  if(items.length)this.sources.set(node,items);
 }
 private seal(bucket:Bucket){
  this.open.delete(bucket.key);
  const source=bucket.items[0].source;
  const local=new T.Matrix4(),inverse=new T.Matrix4();
  this.root.updateWorldMatrix(true,false);inverse.copy(this.root.matrixWorld).invert();
  const pieces:T.BufferGeometry[]=[];
  let offset=0;
  for(const row of bucket.items){
   const m=row.source;m.updateWorldMatrix(true,false);
   const g=m.geometry.clone().applyMatrix4(local.multiplyMatrices(inverse,m.matrixWorld));
   if(!g.index)g.setIndex(Array.from({length:row.length},(_,i)=>i));
   pieces.push(g);row.offset=offset;offset+=row.length;
  }
  const g=mergeGeometries(pieces,false);
  for(const piece of pieces)piece.dispose();
  if(!g?.index)return;
  g.index.setUsage(T.DynamicDrawUsage);g.computeBoundingSphere();
  const mesh=bucket.mesh=new T.Mesh(g,source.material);
  mesh.name='Rubble / '+source.material.toString();mesh.castShadow=source.castShadow;
  mesh.receiveShadow=source.receiveShadow;mesh.renderOrder=source.renderOrder;
  mesh.matrixAutoUpdate=false;this.root.add(mesh);
  bucket.live=bucket.items.length;this.saved+=bucket.live-1;
  for(const row of bucket.items)row.source.visible=false;
  this.sealed.add(bucket);
 }
 flush(){
  this.clock++;
  if(!this.open.size)return;
  // Cap uploads during a chain collapse. Small sets stay on the usual path.
  for(const b of this.open.values()){
   if(b.items.length>=maxItems||b.indices>=maxIndices||b.items.length>=4&&this.clock-b.age>=24){
    this.seal(b);return;
   }
  }
 }
 release(node:T.Object3D){
  const rows=this.sources.get(node);if(!rows)return;
  this.sources.delete(node);
  for(const row of rows){
   const b=row.bucket;
   const i=b.items.indexOf(row);if(i!==-1)b.items.splice(i,1);
   if(!b.mesh){
    b.indices-=row.length;
    if(!b.items.length&&this.open.get(b.key)===b)this.open.delete(b.key);
    continue;
   }
   row.source.visible=true;
   if(!--b.live){
    this.sealed.delete(b);b.mesh.removeFromParent();b.mesh.geometry.dispose();
    continue;
   }
   this.saved--;
   const index=b.mesh.geometry.index!;
   index.array.fill(0,row.offset,row.offset+row.length);index.addUpdateRange(row.offset,row.length);index.needsUpdate=true;
  }
 }
 clear(){
  for(const b of this.sealed){
   for(const row of b.items)row.source.visible=true;
   b.mesh!.removeFromParent();b.mesh!.geometry.dispose();
  }
  this.sealed.clear();this.open.clear();this.sources.clear();this.saved=this.clock=0;
 }
 stats(){return {sections:this.sources.size,draws:this.sealed.size,combined:this.saved}}
}
