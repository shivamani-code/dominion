import * as T from 'three';
import type {ReactiveMaterial} from './world-state';
/** Exact authored triangle query, no collision proxy, temporal ray cache, or
 * renderer dependency. Immutable original placement matrices and geometry are
 * indexed once; dynamic visibility and material side are checked per query. */
export type ReactiveRayBinding={id:string;reactiveId?:string;bounds:T.Box3;material:ReactiveMaterial;mesh:T.Mesh;matrix:T.Matrix4;isHidden:()=>boolean};
export type ReactiveRayHit={distance:number;point:T.Vector3;sourceId:string;material:ReactiveMaterial};
type TreeNode={box:T.Box3;start:number;end:number;left?:TreeNode;right?:TreeNode};
type Tree={root:TreeNode;order:Int32Array;nodes:number};
const LEAF=12,MIN_TRIANGLES=320,MAX_GEOMETRY_TRIANGLES=100000,MAX_INDEX_TRIANGLES=180000;
const finite=(p:T.Vector3)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
const visible=(o:T.Object3D)=>{let p:T.Object3D|null=o;while(p){if(!p.visible)return false;p=p.parent}return true;};
const setBox=(a:Float64Array,i:number,x:number,y:number,z:number,X:number,Y:number,Z:number)=>{const k=i*6;a[k]=x;a[k+1]=y;a[k+2]=z;a[k+3]=X;a[k+4]=Y;a[k+5]=Z;};
/** Median hierarchy over original double-precision bounds. Every leaf keeps
 * the original source/triangle ordinal; no simplification, welding, or LOD. */
function buildTree(boxes:Float64Array,leafSize=LEAF):Tree{
 const count=boxes.length/6,order=Int32Array.from({length:count},(_,i)=>i),centers=new Float64Array(count*3);
 for(let i=0;i<count;i++)for(let a=0;a<3;a++)centers[i*3+a]=(boxes[i*6+a]+boxes[i*6+3+a])*.5;
 let nodes=0;
 function make(start:number,end:number):TreeNode{
   nodes++;
   let x=Infinity,y=Infinity,z=Infinity,X=-Infinity,Y=-Infinity,Z=-Infinity,cx=Infinity,cy=Infinity,cz=Infinity,CX=-Infinity,CY=-Infinity,CZ=-Infinity;
   for(let j=start;j<end;j++){const i=order[j],k=i*6,c=i*3;
     x=Math.min(x,boxes[k]);y=Math.min(y,boxes[k+1]);z=Math.min(z,boxes[k+2]);X=Math.max(X,boxes[k+3]);Y=Math.max(Y,boxes[k+4]);Z=Math.max(Z,boxes[k+5]);
     cx=Math.min(cx,centers[c]);cy=Math.min(cy,centers[c+1]);cz=Math.min(cz,centers[c+2]);CX=Math.max(CX,centers[c]);CY=Math.max(CY,centers[c+1]);CZ=Math.max(CZ,centers[c+2]);
   }
   const node:TreeNode={box:new T.Box3(new T.Vector3(x,y,z),new T.Vector3(X,Y,Z)),start,end};
   if(end-start>leafSize){const dx=CX-cx,dy=CY-cy,dz=CZ-cz,axis=dx>=dy&&dx>=dz?0:dy>=dz?1:2;
     order.subarray(start,end).sort((a,b)=>centers[a*3+axis]-centers[b*3+axis]||a-b);
     const mid=(start+end)>>>1;node.left=make(start,mid);node.right=make(mid,end);}
   return node;
 }
 const root=make(0,count);return{root,order,nodes};
}
function entry(ray:T.Ray,box:T.Box3,temp:T.Vector3){if(box.containsPoint(ray.origin))return 0;const p=ray.intersectBox(box,temp);return p?p.distanceTo(ray.origin):Infinity;}
type GeoIndex={tree:Tree;position:T.BufferAttribute|T.InterleavedBufferAttribute;index:T.BufferAttribute|null;posVersion:number;indexVersion:number;start:number;count:number;triangles:number};
const version=(a:T.BufferAttribute|T.InterleavedBufferAttribute|null)=>!a?0:a instanceof T.InterleavedBufferAttribute?a.data.version:a.version;
function geometryRange(g:T.BufferGeometry){
 const p=g.attributes.position,i=g.index;if(!p||p.itemSize!==3||g.morphAttributes.position?.length)return undefined;
 const size=i?.count??p.count,start=Math.max(0,g.drawRange.start),end=Math.min(size,g.drawRange.start+g.drawRange.count);
 // Match ordinary Mesh.raycast drawRange. Unsupported odd range or mutable
 // geometry goes to original implementation, never an approximate answer.
 if(!Number.isInteger(start)||!Number.isInteger(end)||start%3||end%3||end<start)return undefined;
 return {p,i,start,count:end-start,triangles:(end-start)/3};
}
function makeGeometryIndex(g:T.BufferGeometry):GeoIndex|undefined{
 const r=geometryRange(g);if(!r||r.triangles<MIN_TRIANGLES||r.triangles>MAX_GEOMETRY_TRIANGLES)return;
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),boxes=new Float64Array(r.triangles*6);
 for(let i=0;i<r.triangles;i++){
   const k=r.start+i*3,ia=r.i?r.i.getX(k):k,ib=r.i?r.i.getX(k+1):k+1,ic=r.i?r.i.getX(k+2):k+2;
   if(!Number.isInteger(ia)||!Number.isInteger(ib)||!Number.isInteger(ic)||Math.min(ia,ib,ic)<0||Math.max(ia,ib,ic)>=r.p.count)return;
   a.fromBufferAttribute(r.p,ia);b.fromBufferAttribute(r.p,ib);c.fromBufferAttribute(r.p,ic);
   if(!finite(a)||!finite(b)||!finite(c))return;
   setBox(boxes,i,Math.min(a.x,b.x,c.x),Math.min(a.y,b.y,c.y),Math.min(a.z,b.z,c.z),Math.max(a.x,b.x,c.x),Math.max(a.y,b.y,c.y),Math.max(a.z,b.z,c.z));
 }
 return{tree:buildTree(boxes),position:r.p,index:r.i,posVersion:version(r.p),indexVersion:version(r.i),start:r.start,count:r.count,triangles:r.triangles};
}
function stillExact(g:T.BufferGeometry,idx:GeoIndex){const r=geometryRange(g);return !!r&&idx.position===r.p&&idx.index===r.i&&idx.posVersion===version(r.p)&&idx.indexVersion===version(r.i)&&idx.start===r.start&&idx.count===r.count;}
/** Source material/visibility and finite near/far semantics are those of
 * three r188 Mesh.raycast. Triangle acceleration is only used for ordinary
 * immutable single-material buffers; unusual groups, morphs, edits, budget
 * overflow, or nonfinite transforms fall back to original Mesh.raycast. */
export function createReactiveRayIndex(bindings:readonly ReactiveRayBinding[]){
 const started=performance.now(),boxes=new Float64Array(bindings.length*6),geometryIndices=new Map<T.BufferGeometry,GeoIndex|undefined>(),inverse: (T.Matrix4|undefined)[]=[];
 let indexedTriangles=0,indexedGeometries=0,indexedTriangleNodes=0;
 for(const [i,s]of bindings.entries()){
   const b=s.bounds;setBox(boxes,i,b.min.x,b.min.y,b.min.z,b.max.x,b.max.y,b.max.z);
   const det=s.matrix.determinant();inverse.push(Number.isFinite(det)&&Math.abs(det)>1e-15?s.matrix.clone().invert():undefined);
   const geo=s.mesh.geometry;
   if(Array.isArray(s.mesh.material)||geometryIndices.has(geo))continue;
   const r=geometryRange(geo);if(!r||r.triangles<MIN_TRIANGLES||r.triangles>MAX_GEOMETRY_TRIANGLES||indexedTriangles+r.triangles>MAX_INDEX_TRIANGLES){geometryIndices.set(geo,undefined);continue;}
   const idx=makeGeometryIndex(geo);geometryIndices.set(geo,idx);if(idx){indexedTriangles+=idx.triangles;indexedGeometries++;indexedTriangleNodes+=idx.tree.nodes;}
 }
 const hierarchy=bindings.length?buildTree(boxes,16):undefined,buildMs=performance.now()-started;
 // Numeric storage lower bound: ordinal arrays, node bounds/start/end and
 // cached inverses; JS object/reference overhead is not represented.
 const numericIndexBytes=(indexedTriangles+bindings.length)*4+(indexedTriangleNodes+(hierarchy?.nodes??0))*64+inverse.filter(Boolean).length*16*8;
 const caster=new T.Raycaster(),proxy=new T.Mesh(),dir=new T.Vector3(),wp=new T.Vector3(),boxPoint=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),triPoint=new T.Vector3();
 const localRay=new T.Ray(),sphereRay=new T.Ray(),sphere=new T.Sphere(),sphereAt=new T.Vector3();
 const stats={queries:0,bindingNodes:0,bindingBoxes:0,candidates:0,triangleQueries:0,triangleNodes:0,triangleTests:0,fallbackQueries:0,fallbackTriangleEstimate:0,hits:0};
 const cameraStats={...stats};
 let maxCandidates=0;
 function exactTriangle(s:ReactiveRayBinding,i:number,max:number,stats:typeof cameraStats):{distance:number;point:T.Vector3}|undefined|null{
   const geometry=s.mesh.geometry,material=s.mesh.material,idx=geometryIndices.get(geometry),inv=inverse[i];
   if(!idx||!inv||Array.isArray(material)||!material||!stillExact(geometry,idx))return null; // original fallback
   stats.triangleQueries++;
   if(geometry.boundingSphere===null)geometry.computeBoundingSphere();
   if(!geometry.boundingSphere)return;
   sphere.copy(geometry.boundingSphere).applyMatrix4(s.matrix);sphereRay.copy(caster.ray).recast(caster.near);
   if(!sphere.containsPoint(sphereRay.origin)){const p=sphereRay.intersectSphere(sphere,sphereAt);if(!p||sphereRay.origin.distanceToSquared(p)>(max-caster.near)**2)return;}
   localRay.copy(caster.ray).applyMatrix4(inv);
   if(geometry.boundingBox&&!localRay.intersectsBox(geometry.boundingBox))return;
   // Local normalized ray length per unit world distance after a general
   // affine transform. World point and distance still use Three's exact math.
   const e=inv.elements,d=caster.ray.direction,scale=Math.hypot(e[0]*d.x+e[4]*d.y+e[8]*d.z,e[1]*d.x+e[5]*d.y+e[9]*d.z,e[2]*d.x+e[6]*d.y+e[10]*d.z);
   if(!Number.isFinite(scale)||scale<=0)return null;
   let bestLocal=max*scale,best:{distance:number;point:T.Vector3}|undefined;
   const eps=1e-7*(1+bestLocal);
   function visit(node:TreeNode,near:number){
     stats.triangleNodes++;if(near>bestLocal+eps)return;
     if(node.left&&node.right){const l=entry(localRay,node.left.box,boxPoint),r=entry(localRay,node.right.box,boxPoint);if(l<=r){if(l<=bestLocal+eps)visit(node.left,l);if(r<=bestLocal+eps)visit(node.right,r)}else{if(r<=bestLocal+eps)visit(node.right,r);if(l<=bestLocal+eps)visit(node.left,l)}return;}
     for(let j=node.start;j<node.end;j++){
       const k=idx!.start+idx!.tree.order[j]*3,p=idx!.position,index=idx!.index;
       a.fromBufferAttribute(p,index?index.getX(k):k);b.fromBufferAttribute(p,index?index.getX(k+1):k+1);c.fromBufferAttribute(p,index?index.getX(k+2):k+2);
       stats.triangleTests++;
       const side=(material as T.Material).side;
       const hit=side===T.BackSide?localRay.intersectTriangle(c,b,a,true,triPoint):localRay.intersectTriangle(a,b,c,side===T.FrontSide,triPoint);
       if(!hit)continue;
       wp.copy(hit).applyMatrix4(s.matrix);const distance=caster.ray.origin.distanceTo(wp);
       if(distance<caster.near||distance>max||best&&distance>=best.distance)continue;
       bestLocal=hit.distanceTo(localRay.origin);best={distance,point:wp.clone()};
     }
   }
   const first=entry(localRay,idx.tree.root.box,boxPoint);if(first<=bestLocal+eps)visit(idx.tree.root,first);
   return best;
 }
 function query(origin:T.Vector3,direction:T.Vector3,maxDistance:number,stats:typeof cameraStats,cameraWood=false):ReactiveRayHit|undefined{
   if(!hierarchy||!finite(origin)||!finite(direction)||direction.lengthSq()<1e-10||!Number.isFinite(maxDistance)||maxDistance<=0)return;
   const max=Math.min(240,maxDistance);dir.copy(direction).normalize();caster.set(origin,dir);caster.near=.025;caster.far=max;stats.queries++;
   const candidates:{source:ReactiveRayBinding;near:number;i:number}[]=[];
   function collect(n:TreeNode){stats.bindingNodes++;if(entry(caster.ray,n.box,boxPoint)>max)return;
     if(n.left&&n.right){collect(n.left);collect(n.right);return;}
     for(let k=n.start;k<n.end;k++){const i=hierarchy!.order[k],source=bindings[i];stats.bindingBoxes++;
       const near=entry(caster.ray,source.bounds,boxPoint);
       if(cameraWood&&(source.material!=='wood'||Array.isArray(source.mesh.material)||source.mesh.material.transparent||source.mesh.material.alphaTest>0||!geometryIndices.get(source.mesh.geometry)))continue;
       if(near<=max&&source.reactiveId&&!source.isHidden()&&visible(source.mesh))candidates.push({source,near,i});}
   }
   collect(hierarchy.root);candidates.sort((a,b)=>a.near-b.near||a.source.id.localeCompare(b.source.id));
   stats.candidates+=candidates.length;if(!cameraWood)maxCandidates=Math.max(maxCandidates,candidates.length);
   let result:ReactiveRayHit|undefined;
   // Preserve original nearest-box ordering and original safety cap, including
   // ties on source ID. An untested box never becomes a hit.
   for(let j=0;j<Math.min(96,candidates.length);j++){
     const {source,near,i}=candidates[j];if(result&&near>result.distance)break;
     const hit=exactTriangle(source,i,max,stats);
     if(hit===null){
       if(cameraWood)continue; // do not brute force unknown geometry for camera composition
       stats.fallbackQueries++;stats.fallbackTriangleEstimate+=(geometryRange(source.mesh.geometry)?.triangles??0);
       proxy.geometry=source.mesh.geometry;proxy.material=source.mesh.material;proxy.matrixWorld.copy(source.matrix);
       const hits:T.Intersection[]=[];proxy.raycast(caster,hits);
       for(const h of hits)if(h.distance<=max&&(!result||h.distance<result.distance))result={distance:h.distance,point:h.point.clone(),sourceId:source.reactiveId!,material:source.material};
     }else if(hit&&(!result||hit.distance<result.distance))result={...hit,sourceId:source.reactiveId!,material:source.material};
   }
   if(result)stats.hits++;
   return result;
 }
 // Exact local BVH candidate pruning, actual world-space closest point on
 // opaque source triangle. A diagonal branch can fill the near plane while
 // missing every finite set of view rays (native frame1251).
 const proximityStats={queries:0,bindingNodes:0,triangleNodes:0,triangleTests:0,hits:0,capped:0};
 const proxLocal=new T.Vector3(),proxTriangle=new T.Triangle(),proxHit=new T.Vector3(),proxBest=new T.Vector3();
 function cameraWoodProximity(point:T.Vector3,radius:number):ReactiveRayHit|undefined{
   if(!hierarchy||!finite(point)||!Number.isFinite(radius)||radius<=0)return;
   proximityStats.queries++;
   let best=Math.min(.65,radius),bestSource:string|undefined,tests=0,nodes=0,capped=false;
   function geometry(source:ReactiveRayBinding,i:number){
     const mat=source.mesh.material,idx=geometryIndices.get(source.mesh.geometry),inv=inverse[i];
     if(source.material!=='wood'||!source.reactiveId||source.isHidden()||!visible(source.mesh)||Array.isArray(mat)||mat.transparent||mat.alphaTest>0||!idx||!inv||!stillExact(source.mesh.geometry,idx))return;
     proxLocal.copy(point).applyMatrix4(inv);
     // ||A^-1||_F is a conservative bound on local radius even with
     // arbitrary nonuniform scale or rotated affine source transforms.
     const e=inv.elements,M=source.matrix.elements;
     const c0=Math.hypot(M[0],M[1],M[2]),c1=Math.hypot(M[4],M[5],M[6]),c2=Math.hypot(M[8],M[9],M[10]);
     const orthogonal=Math.abs(M[0]*M[4]+M[1]*M[5]+M[2]*M[6])<1e-7*c0*c1&&Math.abs(M[0]*M[8]+M[1]*M[9]+M[2]*M[10])<1e-7*c0*c2&&Math.abs(M[4]*M[8]+M[5]*M[9]+M[6]*M[10])<1e-7*c1*c2;
     const localScale=orthogonal?1.0000001/Math.min(c0,c1,c2):Math.hypot(e[0],e[1],e[2],e[4],e[5],e[6],e[8],e[9],e[10]);
     if(!Number.isFinite(localScale)||localScale<=0)return;
     function visit(n:TreeNode){
       if(++nodes>4500||tests>=8000){capped=true;return;}
       proximityStats.triangleNodes++;
       if(n.box.distanceToPoint(proxLocal)>best*localScale+1e-6)return;
       if(n.left&&n.right){
         const a=n.left.box.distanceToPoint(proxLocal),b=n.right.box.distanceToPoint(proxLocal);
         if(a<=b){visit(n.left);visit(n.right);}else{visit(n.right);visit(n.left);}return;
       }
       for(let z=n.start;z<n.end;z++){
         if(tests>=8000){capped=true;return;}
         const k=idx!.start+idx!.tree.order[z]*3,p=idx!.position,index=idx!.index;
         proxTriangle.a.fromBufferAttribute(p,index?index.getX(k):k).applyMatrix4(source.matrix);
         proxTriangle.b.fromBufferAttribute(p,index?index.getX(k+1):k+1).applyMatrix4(source.matrix);
         proxTriangle.c.fromBufferAttribute(p,index?index.getX(k+2):k+2).applyMatrix4(source.matrix);
         tests++;proxTriangle.closestPointToPoint(point,proxHit);
         const d=proxHit.distanceTo(point);
         if(Number.isFinite(d)&&d<best){best=d;bestSource=source.reactiveId;proxBest.copy(proxHit);}
       }
     }
     visit(idx.tree.root);
   }
   function collect(n:TreeNode){
     proximityStats.bindingNodes++;if(capped||n.box.distanceToPoint(point)>best)return;
     if(n.left&&n.right){const a=n.left.box.distanceToPoint(point),b=n.right.box.distanceToPoint(point);if(a<=b){collect(n.left);collect(n.right);}else{collect(n.right);collect(n.left);}return;}
     for(let k=n.start;k<n.end&&!capped;k++){const i=hierarchy!.order[k],source=bindings[i];if(source.bounds.distanceToPoint(point)<=best)geometry(source,i);}
   }
   collect(hierarchy.root);proximityStats.triangleTests+=tests;if(capped)proximityStats.capped++;if(bestSource){proximityStats.hits++;return {distance:best,point:proxBest.clone(),sourceId:bestSource,material:'wood'};}
 }
 function resetStats(){for(const k of Object.keys(stats) as (keyof typeof stats)[]){stats[k]=0;cameraStats[k]=0;}for(const k of Object.keys(proximityStats) as (keyof typeof proximityStats)[])proximityStats[k]=0;maxCandidates=0;}
 const raycast=(origin:T.Vector3,direction:T.Vector3,max:number)=>query(origin,direction,max,stats);
 const cameraWood=(origin:T.Vector3,direction:T.Vector3,max:number)=>query(origin,direction,Math.min(max,16),cameraStats,true);
 return{raycast,cameraWood,cameraWoodProximity,cameraStats:()=>({...cameraStats,proximity:{...proximityStats}}),resetStats,stats:()=>({...stats,bindings:bindings.length,indexedGeometries,indexedTriangles,indexedTriangleNodes,bindingIndexNodes:hierarchy?.nodes??0,numericIndexBytes,buildMs,maxCandidates})};
}
