import {Box3,BufferGeometry,Matrix4,Mesh,Object3D,Triangle,Vector3} from 'three';
import type {CityDestructionIndex} from './town10-city-destruction';

// Camera-only source geometry. The movement capsule and cast/aim rays remain
// exactly as authored. No image masking, material changes, whole-city meshes,
// or broad collision box around hollow fallen source facades.
const RADIUS=.17, NUDGE=.035, MAX_DISTANCE=16, CACHE_LIMIT=180_000, BUILD_PER_FRAME=45_000, TEST_PER_QUERY=18_000;
type Tree={box:Box3;left?:Tree;right?:Tree;ids?:number[]};
type Stored={tree:Tree;count:number};
type Piece={geometry:BufferGeometry;matrix:Matrix4;inverse:Matrix4;bounds:Box3;scale:number;kind:'intact'|'loose'};
const read=(g:BufferGeometry,t:number,a:Vector3,b:Vector3,c:Vector3)=>{const p=g.attributes.position,i=g.index,k=t*3;a.fromBufferAttribute(p,i?i.getX(k):k);b.fromBufferAttribute(p,i?i.getX(k+1):k+1);c.fromBufferAttribute(p,i?i.getX(k+2):k+2)};
const count=(g:BufferGeometry)=>Math.floor((g.index?.count??g.attributes.position.count)/3);
const visible=(o:Object3D)=>{for(let p:Object3D|null=o;p;p=p.parent)if(!p.visible)return false;return true};
const opaque=(m:Mesh)=>(Array.isArray(m.material)?m.material:[m.material]).some(q=>q.visible&&(!q.transparent||q.opacity>.26));
// Segment slab entry, with an expanded box only for acceleration. All
// accepted contacts below use real triangles, never these boxes.
function entry(box:Box3,o:Vector3,d:Vector3,max:number,r:number){
 let lo=0,hi=max;
 for(let i=0;i<3;i++){const s=o.getComponent(i),v=d.getComponent(i),min=box.min.getComponent(i)-r,limit=box.max.getComponent(i)+r;
  if(Math.abs(v)<1e-10){if(s<min||s>limit)return Infinity;continue}
  const a=(min-s)/v,b=(limit-s)/v;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));if(lo>hi)return Infinity;
 }return lo;
}
function build(g:BufferGeometry):Stored{
 const n=count(g),a=new Vector3(),b=new Vector3(),c=new Vector3(),xyz=new Float32Array(n*9);
 for(let i=0;i<n;i++){read(g,i,a,b,c);const k=i*9;for(let j=0;j<3;j++){const u=a.getComponent(j),v=b.getComponent(j),w=c.getComponent(j);xyz[k+j]=Math.min(u,v,w);xyz[k+3+j]=Math.max(u,v,w);xyz[k+6+j]=(u+v+w)/3}}
 function split(ids:number[]):Tree{
  const box=new Box3();for(const id of ids){const k=id*9;box.min.min(a.fromArray(xyz,k));box.max.max(b.fromArray(xyz,k+3))}
  if(ids.length<=12)return {box,ids};box.getSize(a);const axis=a.x>=a.y&&a.x>=a.z?0:a.y>=a.z?1:2;
  ids.sort((u,v)=>xyz[u*9+6+axis]-xyz[v*9+6+axis]);const mid=ids.length>>1;
  return {box,left:split(ids.slice(0,mid)),right:split(ids.slice(mid))};
 }return {tree:split(Array.from({length:n},(_,k)=>k)),count:n};
}
const tri=new Triangle(),normal=new Vector3(),closest=new Vector3(),v0=new Vector3(),v1=new Vector3(),v2=new Vector3(),edge=new Vector3(),w=new Vector3(),dp=new Vector3(),wp=new Vector3(),p=new Vector3();
function firstSphere(o:Vector3,d:Vector3,c:Vector3,r:number,max:number){w.subVectors(o,c);const b=w.dot(d),disc=b*b-w.lengthSq()+r*r;if(disc<0)return max;const t=-b-Math.sqrt(disc);return t>=0&&t<max?t:max}
/** Swept optical sphere vs both sides of exact triangle. Face, all edges and
 * vertices included, even for a diagonal near-plane slash; no ray sampling
 * holes. A touching origin can move away from that triangle, not across it. */
export function cameraTriangleContact(o:Vector3,d:Vector3,max:number,r:number,a:Vector3,b:Vector3,c:Vector3){
 tri.set(a,b,c);tri.getNormal(normal);if(normal.lengthSq()<.5)return max;
 tri.closestPointToPoint(o,closest);w.subVectors(o,closest);if(w.lengthSq()<r*r-1e-8){if(w.lengthSq()>1e-8&&w.dot(d)>1e-7)return max;return 0;}
 let best=max;const signed=w.subVectors(o,a).dot(normal),dn=d.dot(normal);
 if(Math.abs(dn)>1e-9)for(const side of [-1,1]){
  if(side*dn>=0)continue;const t=(side*r-signed)/dn;if(t<0||t>=best)continue;
  p.copy(o).addScaledVector(d,t).addScaledVector(normal,-side*r);if(tri.containsPoint(p))best=t;
 }
 const ends=[a,b,c];for(let i=0;i<3;i++){
  const start=ends[i],end=ends[(i+1)%3];best=firstSphere(o,d,start,r,best);
  edge.subVectors(end,start);const len=edge.length();if(len<1e-8)continue;edge.divideScalar(len);w.subVectors(o,start);
  dp.copy(d).addScaledVector(edge,-d.dot(edge));wp.copy(w).addScaledVector(edge,-w.dot(edge));
  const aa=dp.lengthSq(),bb=wp.dot(dp),disc=bb*bb-aa*(wp.lengthSq()-r*r);if(aa<1e-10||disc<0)continue;
  const t=(-bb-Math.sqrt(disc))/aa,along=w.dot(edge)+t*d.dot(edge);if(t>=0&&t<best&&along>0&&along<len)best=t;
 }return best;
}
/** The renderer already owns source pixels and geometry. Keep only a local
 * spatial index and bounded lazy triangle trees. Source replica transforms
 * are refreshed every camera frame, including settled, newly fallen and
 * restored modules. Unchanged static source instances use their exact map
 * matrices; released cells are never treated as their former original wall. */
export function createCameraSourceOcclusion(city:CityDestructionIndex|undefined,scene:Object3D|undefined){
 const root=scene?.getObjectByName('AUTHORED ASSETS · rigid body adapter');
 const cache=new Map<BufferGeometry,Stored>(),pieces:Piece[]=[];
 let cachedTriangles=0,built=0,queries=0,contacts=0,looseContacts=0,intactContacts=0,overflow=0,checks=0,peakChecks=0,peakPieces=0,frames=0,opticalRefusals=0,lastKind:Piece['kind']|null=null;
 const eye=new Vector3(),end=new Vector3(),dir=new Vector3(),lo=new Vector3(),ld=new Vector3(),localEnd=new Vector3();let prepared=false,preparedRange=0;
 const add=(g:BufferGeometry,m:Matrix4,bounds:Box3,kind:Piece['kind'])=>{
  if(bounds.distanceToPoint(eye)>preparedRange+.7||!g.attributes.position||count(g)<1)return;
  const inverse=m.clone().invert(),e=inverse.elements;
  // Conservatively expand local acceleration bounds under arbitrary source
  // scale/rotation; narrowphase remains in world metres.
  const scale=Math.sqrt(e[0]**2+e[1]**2+e[2]**2+e[4]**2+e[5]**2+e[6]**2+e[8]**2+e[9]**2+e[10]**2);
  if(!Number.isFinite(scale)||scale===0)return;
  pieces.push({geometry:g,matrix:m,inverse,bounds,scale,kind});
 };
 function begin(p:Vector3,range=7.5,expand=false){
  if(!expand){eye.copy(p);built=0;frames++;}prepared=true;preparedRange=Math.min(MAX_DISTANCE,range);pieces.length=0;
  // Exact source cells indexed by existing authored 14m spatial tiles.
  for(const c of city?.near(eye,preparedRange+.7)??[]){if(c.loose)continue;for(const q of c.source.pieces){if(!opaque(q.sourceVisual??q.mesh))continue;add(q.mesh.geometry,q.matrix,q.bounds,'intact')}}
  // Only the demolition adapter's visible source replicas (including those
  // intentionally absent from capsule debris hulls). No general scene walk.
  if(root?.visible&&root.parent){root.updateWorldMatrix(true,false);root.traverseVisible(o=>{
   const m=o as Mesh;if(!m.isMesh||!opaque(m)||!m.geometry?.attributes.position||!visible(m))return;
   m.updateWorldMatrix(true,false);const g=m.geometry;if(!g.boundingBox)g.computeBoundingBox();
   if(!g.boundingBox||g.boundingBox.isEmpty())return;
   add(g,m.matrixWorld.clone(),g.boundingBox.clone().applyMatrix4(m.matrixWorld),'loose');
  })}
  peakPieces=Math.max(peakPieces,pieces.length);
 }
 function tree(g:BufferGeometry){const known=cache.get(g);if(known){cache.delete(g);cache.set(g,known);return known.tree}
  const n=count(g);if(n>BUILD_PER_FRAME-built||n>CACHE_LIMIT)return undefined;
  while(cachedTriangles+n>CACHE_LIMIT&&cache.size){const k=cache.keys().next().value!;cachedTriangles-=cache.get(k)!.count;cache.delete(k)}
  const result=build(g);cache.set(g,result);built+=n;cachedTriangles+=n;return result.tree;
 }
 function sweep(start:Vector3,d:Vector3,limit:number,r=RADIUS){
  if(!prepared)begin(start);
  if(limit<=.001)return limit;
  let best=limit,kind:Piece['kind']|null=null,visited=0;
  const candidates=pieces.map(q=>({q,d:entry(q.bounds,start,d,best,r)})).filter(x=>Number.isFinite(x.d)).sort((a,b)=>a.d-b.d);
  for(const row of candidates){if(row.d>=best)break;const q=row.q,acceleration=tree(q.geometry);
   // Explicit work cap. A not-yet-verified near field stays conservatively
   // retracted this frame, NOT reported clear. The next frame can build it.
   if(!acceleration){best=Math.min(best,row.d);kind=q.kind;overflow++;continue}
   lo.copy(start).applyMatrix4(q.inverse);ld.copy(start).add(d).applyMatrix4(q.inverse).sub(lo);
   const radius=r*q.scale;
   const visit=(t:Tree)=>{const hit=entry(t.box,lo,ld,best,radius);if(hit>=best)return;
    if(visited>=TEST_PER_QUERY){best=Math.min(best,hit);kind=q.kind;overflow++;return}
    if(t.ids){for(const i of t.ids){if(visited++>=TEST_PER_QUERY){best=Math.min(best,hit);kind=q.kind;overflow++;break}
     read(q.geometry,i,v0,v1,v2);v0.applyMatrix4(q.matrix);v1.applyMatrix4(q.matrix);v2.applyMatrix4(q.matrix);
     const h=cameraTriangleContact(start,d,best,r,v0,v1,v2);if(h<best){best=h;kind=q.kind;}if(best<=.00001)break;
    }}else{const l=t.left!,r=t.right!,a=entry(l.box,lo,ld,best,radius),b=entry(r.box,lo,ld,best,radius);if(a<=b){visit(l);visit(r)}else{visit(r);visit(l)}}
   };visit(acceleration);
  }
  queries++;checks+=visited;peakChecks=Math.max(peakChecks,visited);if(best<limit){contacts++;if(kind==='loose')looseContacts++;else if(kind==='intact')intactContacts++;lastKind=kind}
  return best;
 }
 function clearance(start:Vector3,target:Vector3,coarse:number,forward?:Vector3,forecast=false){
  if(forecast){
   // Sample only the current local set. Never rebuild around a speculative
   // location or treat this estimate as permission to move the real lens.
   if(!prepared||!pieces.length||coarse<.16)return coarse;
   dir.subVectors(target,start).normalize();
   return sweep(start,dir,coarse)
  }
  if(!prepared||!eye.equals(start))begin(start);
  const n=dir.subVectors(target,start).length();if(n<.001)return 0;dir.divideScalar(n);
  // Only deep canopy escape paths need an expanded local search.
  if(n+.7>preparedRange&&preparedRange<MAX_DISTANCE)begin(start,n+1.0,true);
  const max=Math.min(coarse,n),first=sweep(start,dir,max),safe=first<max-.00001?Math.max(.08,first-NUDGE):max;
  if(!forward||safe<=.16)return safe;
  // The actual shoulder boom can be clear while the near optical frustum
  // looks straight through a neighboring fallen panel. Test only the first
  // 0.42m of optical view, not a legitimate distant gameplay obstacle. A
  // retracted candidate is accepted only after both exact tests agree.
  const f=localEnd.copy(forward).normalize();if(f.lengthSq()<.5)return safe;
  end.copy(start).addScaledVector(dir,safe);if(sweep(end,f,.42,.12)>=.4199)return safe;
  for(const back of [.38,.76,1.14,1.52,1.9,2.28,2.66,3.04]){const next=safe-back;if(next<=.16)break;end.copy(start).addScaledVector(dir,next);if(sweep(end,f,.42,.12)>=.4199)return next}
  // All sampled candidates still blocked. Remain conservative and let
  // existing alternate-shoulder search choose; do not claim visibility.
  opticalRefusals++;return Math.min(safe,.08);
 }
 return {begin,clearance,stats:()=>({frames,queries,contacts,looseContacts,intactContacts,overflow,opticalRefusals,tests:checks,peakTestsPerQuery:peakChecks,peakLocalPieces:peakPieces,cachedTriangles,lastKind})};
}
