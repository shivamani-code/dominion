import * as T from 'three';
import {makeFracture,fractureDrop,createStreetScars,type Fracture} from './street-fracture.ts';

/** A small authored asphalt region, not a replacement map. Original source
 * triangles are clipped only at a fixed rectangular patch and regular grid.
 * Texture coordinates and world transforms are retained; exterior remains original.
 * Dynamic render and both Rapier queries use the same interior positions. */
export interface MutableGroundStats {
  bounds:number[][];center:number[];revision:number;changed:number;depth:number;triangles:number;source:string;area?:number;patches?:MutableGroundStats[];coverageBounds?:number[][];centerHeight:number|null;originalCenterHeight:number|null; fracture?:ReturnType<ReturnType<typeof createStreetScars>['stats']>;
}
export interface MutableSurface {
  mesh:T.Mesh;staticMesh:T.Mesh;overlays:T.Mesh[];staticMeshes:T.Mesh[];bounds:T.Box3;collisionData:()=>{positions:Float32Array;index:Uint32Array};
  regions?:readonly MutableSurface[];containsXZ?:(x:number,z:number)=>boolean;revision:()=>number;hasDeformation:()=>boolean;stats:()=>MutableGroundStats;sampleHeight:(x:number,z:number)=>{original:number|null;current:number|null};
  deform:(point:T.Vector3,radius:number,depth:number)=>{changed:number;depth:number};
  /** Advance heat only while gameplay is running, independent of live debris. */
  updateFracture?:(dt:number)=>void;planRepair?:(center:T.Vector3,radius:number)=>{bounds:T.Box3;distance?:number;apply:()=>number}|undefined;reset:()=>number;
}
type Vertex={p:number[];n:number[];uv:number[]};
type Bucket={p:number[];n:number[];uv:number[];ix:number[];lookup:Map<string,number>};
const EPS=1e-7;
function bucket():Bucket{return {p:[],n:[],uv:[],ix:[],lookup:new Map()}}
function mix(a:Vertex,b:Vertex,t:number):Vertex{
  const lerp=(x:number[],y:number[])=>x.map((v,i)=>v+(y[i]-v)*t);
  return {p:lerp(a.p,b.p),n:lerp(a.n,b.n),uv:lerp(a.uv,b.uv)}
}
function clip(poly:Vertex[],axis:number,limit:number,positive:boolean):Vertex[]{
  const out:Vertex[]=[];if(poly.length<3)return out;
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],u=a.p[axis]-limit,v=b.p[axis]-limit;
    const ai=positive?u>=-EPS:u<=EPS,bi=positive?v>=-EPS:v<=EPS;
    if(ai)out.push(a);
    if(ai!==bi&&Math.abs(u-v)>EPS){const c=mix(a,b,u/(u-v));c.p[axis]=limit;out.push(c)}
  }
  return out;
}
function add(dst:Bucket,poly:Vertex[]){
  const index=(v:Vertex)=>{const key=[...v.p,...v.n,...v.uv].map(x=>Math.round(x*1e6)).join(',');
    let i=dst.lookup.get(key);if(i===undefined){i=dst.p.length/3;dst.lookup.set(key,i);dst.p.push(...v.p);dst.n.push(...v.n);dst.uv.push(...v.uv)}return i};
  for(let i=1;i+1<poly.length;i++){
    const a=poly[0].p,b=poly[i].p,c=poly[i+1].p;
    if(Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))<1e-9)continue;
    const ids=[index(poly[0]),index(poly[i]),index(poly[i+1])];if(new Set(ids).size===3)dst.ix.push(...ids);
  }
}
function geometry(dst:Bucket){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(dst.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(dst.n,3));g.setAttribute('uv',new T.Float32BufferAttribute(dst.uv,2));g.setIndex(dst.ix);g.computeBoundingBox();g.computeBoundingSphere();return g;
}
function split(mesh:T.Mesh,bounds:T.Box3,cell=.28){
  if(Array.isArray(mesh.material))throw Error('Mutable road must use one source material per primitive.'); const material=mesh.material;
  mesh.updateWorldMatrix(true,false);
  const g=mesh.geometry,position=g.attributes.position,normal=g.attributes.normal,uv=g.attributes.uv,ix=g.index;
  if(!position||!normal||!uv)throw Error('Missing authored road position/normal/UV.');
  const nm=new T.Matrix3().getNormalMatrix(mesh.matrixWorld),p=new T.Vector3(),n=new T.Vector3();
  const vertex=(i:number):Vertex=>({p:p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld).toArray(),n:n.fromBufferAttribute(normal,i).applyMatrix3(nm).normalize().toArray(),uv:[uv.getX(i),uv.getY(i)]});
  const outer=bucket(),inner=bucket(),lo=bounds.min,hi=bounds.max;
  const nx=Math.ceil((hi.x-lo.x)/cell),nz=Math.ceil((hi.z-lo.z)/cell),dx=(hi.x-lo.x)/nx,dz=(hi.z-lo.z)/nz;
  const reverse=mesh.matrixWorld.determinant()<0;
  for(let i=0;i+2<(ix?.count??position.count);i+=3){
    const poly=[vertex(ix?ix.getX(i):i),vertex(ix?ix.getX(i+(reverse?2:1)):i+(reverse?2:1)),vertex(ix?ix.getX(i+(reverse?1:2)):i+(reverse?1:2))];
    let cur=poly;
    // Disjoint exterior strips preserve entire original road, without leaving
    // an undeformed overlapping floor beneath the interior.
    for(const [axis,val,positive] of [[0,lo.x,true],[0,hi.x,false],[2,lo.z,true],[2,hi.z,false]] as const){
      if(cur.length<3)break;
      add(outer,clip(cur,axis,val,!positive));cur=clip(cur,axis,val,positive);
    }
    if(cur.length<3)continue;
    const xs=cur.map(v=>v.p[0]),zs=cur.map(v=>v.p[2]);
    const x0=Math.max(0,Math.floor((Math.min(...xs)-lo.x)/dx)),x1=Math.min(nx-1,Math.floor((Math.max(...xs)-lo.x)/dx));
    const z0=Math.max(0,Math.floor((Math.min(...zs)-lo.z)/dz)),z1=Math.min(nz-1,Math.floor((Math.max(...zs)-lo.z)/dz));
    for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
      let q=clip(cur,0,lo.x+x*dx,true);q=clip(q,0,lo.x+(x+1)*dx,false);q=clip(q,2,lo.z+z*dz,true);q=clip(q,2,lo.z+(z+1)*dz,false);add(inner,q);
    }
  }
  const make=(dst:Bucket,suffix:string)=>{const m=new T.Mesh(geometry(dst),material);m.name=mesh.name+' / '+suffix;m.userData.sourceName=mesh.name;m.userData.sourceMaterial=material.name;m.receiveShadow=true;m.castShadow=false;return m};
  return {outer:make(outer,'original perimeter'),inner:make(inner,'mutable authored region')};
}
export function createMutableSurface(road:T.Mesh,markings:T.Mesh[],bounds:T.Box3,parent:T.Object3D,options:{cellSize?:number;maxStrokes?:number}={}):MutableSurface {
  const source=split(road,bounds,options.cellSize),overlays=markings.map(m=>split(m,bounds,options.cellSize));
  if((source.inner.geometry.index?.count??0)<12)throw Error('Original authored road does not cover mutable region');
  // No source hierarchy or material edit until all geometry is validated.
  const area=(g:T.BufferGeometry)=>{const p=g.attributes.position,i=g.index!;let a=0;
    for(let j=0;j<i.count;j+=3){const x=i.getX(j),y=i.getX(j+1),z=i.getX(j+2);
      a+=Math.abs((p.getX(y)-p.getX(x))*(p.getZ(z)-p.getZ(x))-(p.getZ(y)-p.getZ(x))*(p.getX(z)-p.getX(x)))*.5}return a};
  const extent=bounds.getSize(new T.Vector3()),expected=extent.x*extent.z;
  const combinedArea=area(source.inner.geometry)+overlays.reduce((n,o)=>n+area(o.inner.geometry),0);
  if(Math.abs(combinedArea-expected)>expected*.015)throw Error('Mutable road interior has gaps or overlapping source surfaces.');
  const meshes=[source.inner,...overlays.map(m=>m.inner)],staticMeshes=[source.outer,...overlays.map(m=>m.outer)];
  const base=meshes.map(m=>({m,p:new Float32Array(m.geometry.attributes.position.array),n:new Float32Array(m.geometry.attributes.normal.array)}));
  for(const {m} of base){(m.geometry.attributes.position as T.BufferAttribute).setUsage(T.DynamicDrawUsage);(m.geometry.attributes.normal as T.BufferAttribute).setUsage(T.DynamicDrawUsage)}
  for(const mesh of meshes)mesh.userData.mutableGround=true;
  source.inner.name='Mutable Town10 original asphalt / '+road.name;
  parent.add(...staticMeshes,...meshes);road.visible=false;markings.forEach(m=>m.visible=false);parent.updateWorldMatrix(true,true);
  const scars=createStreetScars(parent,meshes);
  const strokes:Fracture[]=[];let revision=0,changed=0,maxDepth=0;
  const smooth=(x:number)=>{const t=T.MathUtils.clamp(x,0,1);return t*t*(3-2*t)};
  function displacement(x:number,z:number){
    const edge=smooth(Math.min(x-bounds.min.x,bounds.max.x-x,z-bounds.min.z,bounds.max.z-z)/1.0);
    let d=0;for(const s of strokes){const value=fractureDrop(s,x,z);if(value>0)d=Math.max(d,value);else if(d<=0)d=Math.min(d,value)}
    return -d*edge;
  }
  function refresh(){
    changed=0;maxDepth=0;let modified=0;
    for(const [i,{m,p,n}] of base.entries()){
      const xyz=m.geometry.attributes.position as T.BufferAttribute,normal=m.geometry.attributes.normal as T.BufferAttribute;

      for(let j=0;j<xyz.count;j++){
        const x=p[j*3],y=p[j*3+1],z=p[j*3+2],d=displacement(x,z);
        if(Math.abs(xyz.getY(j)-(y+d))>.0001)modified++;
        xyz.setXYZ(j,x,y+d,z);
        if(Math.abs(d)>.001){changed++;maxDepth=Math.max(maxDepth,-d)}
      }
      // Normals come from the actual deformed triangles. Do not invent a
      // smooth analytic crater normal that makes the broken slopes look soft.
      if(strokes.length){
        m.geometry.computeVertexNormals();
        // Keep authored unbroken boundaries exactly continuous.
        for(let j=0;j<xyz.count;j++)if(Math.abs(xyz.getY(j)-p[j*3+1])<.0001)normal.setXYZ(j,n[j*3],n[j*3+1],n[j*3+2]);
      }else{normal.array.set(n)}
      xyz.needsUpdate=true;normal.needsUpdate=true;m.geometry.computeBoundingBox();m.geometry.computeBoundingSphere();
    }
    if(modified)revision++;return modified;
  }
  function deform(point:T.Vector3,radius:number,depth:number){
    if(!Number.isFinite(point.x+point.y+point.z+radius+depth)||depth<=0||radius<=0||point.x<bounds.min.x+.7||point.x>bounds.max.x-.7||point.z<bounds.min.z+.7||point.z>bounds.max.z-.7||Math.abs(point.y)>2.2)return {changed:0,depth:0};
    // A hit on a car, wall or rooftop above the street is not a ground hit.
    const actualY=sampleHeight(point.x,point.z).current;
    if(actualY===null||Math.abs(point.y-actualY)>.24)return {changed:0,depth:maxDepth};
    const r=T.MathUtils.clamp(radius,2.8,4.5),d=Math.min(1.35,depth,r*.38);
    const near=strokes.find(s=>Math.hypot(s.x-point.x,s.z-point.z)<.35);
    if(near){if(near.depth>=d&&near.radius>=r)return {changed:0,depth:maxDepth};Object.assign(near,makeFracture(near.x,near.z,Math.max(near.radius,r),Math.max(near.depth,d)))}
    else {if(strokes.length>=(options.maxStrokes??8))return {changed:0,depth:maxDepth};strokes.push(makeFracture(point.x,point.z,r,d))}
    const modified=refresh();if(modified)scars.rebuild(strokes);
    return {changed:modified,depth:maxDepth};
  }
  function reset(){const previous=changed;if(!previous)return 0;strokes.length=0;refresh();scars.rebuild(strokes);return previous}
  function planRepair(center:T.Vector3,radius:number){
    // One targeted scar per repair. Do not erase another street strike merely
    // because both share a collider. Preserve the other scar's age and depth.
    let best:Fracture|undefined,d=Infinity;for(const s of strokes){
      const h=Math.hypot(s.x-center.x,s.z-center.z);
      if(h<=radius&&h<d){d=h;best=s}
    }
    if(!best)return;
    const target=best,stamp=revision,r=target.radius+.4;
    const box=new T.Box3(new T.Vector3(Math.max(bounds.min.x,target.x-r),-1.55,Math.max(bounds.min.z,target.z-r)),new T.Vector3(Math.min(bounds.max.x,target.x+r),.40,Math.min(bounds.max.z,target.z+r)));
    return {bounds:box,distance:d,apply(){const i=strokes.indexOf(target);if(stamp!==revision||i<0)return 0;strokes.splice(i,1);const restored=refresh();scars.rebuild(strokes);return Math.max(1,restored)}};
  }
  // Stable source x/z coordinates allow one 1m spatial index, built once.
  // Traffic and local repair no longer walk thousands of road triangles per
  // foot/wheel probe. Interpolate identical original and current triangle Y.
  type HeightFace={p:T.BufferAttribute;original:Float32Array;a:number;b:number;c:number;den:number};
  const bins=new Map<number,HeightFace[]>();const cellKey=(x:number,z:number)=>Math.floor(x)*10000+Math.floor(z);
  for(const {m,p:original} of base){const p=m.geometry.attributes.position as T.BufferAttribute,index=m.geometry.index!;
    for(let i=0;i<index.count;i+=3){const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
      const ax=p.getX(a),az=p.getZ(a),bx=p.getX(b),bz=p.getZ(b),cx=p.getX(c),cz=p.getZ(c),den=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
      if(Math.abs(den)<1e-10)continue;const row={p,original,a,b,c,den};
      for(let x=Math.floor(Math.min(ax,bx,cx));x<=Math.floor(Math.max(ax,bx,cx));x++)for(let z=Math.floor(Math.min(az,bz,cz));z<=Math.floor(Math.max(az,bz,cz));z++){
        const key=cellKey(x,z);let group=bins.get(key);if(!group)bins.set(key,group=[]);group.push(row);
      }
    }
  }
  function containsXZ(x:number,z:number){return Number.isFinite(x+z)&&x>=bounds.min.x&&x<=bounds.max.x&&z>=bounds.min.z&&z<=bounds.max.z}
  function sampleHeight(x:number,z:number){
    if(!containsXZ(x,z))return {original:null,current:null};
    let original=-Infinity,current=-Infinity;
    for(const f of bins.get(cellKey(x,z))??[]){const {p,a,b,c,den}=f;
      const ax=p.getX(a),az=p.getZ(a),bx=p.getX(b),bz=p.getZ(b),cx=p.getX(c),cz=p.getZ(c);
      const u=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/den,v=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/den,w=1-u-v;
      if(Math.min(u,v,w)<-1e-5)continue;
      original=Math.max(original,u*f.original[a*3+1]+v*f.original[b*3+1]+w*f.original[c*3+1]);
      current=Math.max(current,u*p.getY(a)+v*p.getY(b)+w*p.getY(c));
    }
    return Number.isFinite(current)?{original,current}:{original:null,current:null};
  }
  function collisionData(){
    const verts=meshes.reduce((n,m)=>n+m.geometry.attributes.position.count,0),count=meshes.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count),0);
    const positions=new Float32Array(verts*3),index=new Uint32Array(count);let vo=0,io=0;
    for(const m of meshes){const p=m.geometry.attributes.position,ix=m.geometry.index;positions.set(p.array as ArrayLike<number>,vo*3);
      for(let j=0;j<(ix?.count??p.count);j++)index[io++]=vo+(ix?ix.getX(j):j);vo+=p.count;}
    return {positions,index};
  }
  return {containsXZ,planRepair,updateFracture:scars.advance,mesh:source.inner,staticMesh:source.outer,staticMeshes,collisionData,overlays:overlays.flatMap(x=>[x.inner,x.outer]),bounds:bounds.clone(),revision:()=>revision,hasDeformation:()=>strokes.length>0,stats:()=>({bounds:[bounds.min.toArray(),bounds.max.toArray()],center:bounds.getCenter(new T.Vector3()).toArray(),revision,changed,depth:maxDepth,area:expected,fracture:scars.stats(),triangles:meshes.reduce((n,m)=>n+(m.geometry.index?.count??0)/3,0),source:road.name,centerHeight:sampleHeight((bounds.min.x+bounds.max.x)*.5,(bounds.min.z+bounds.max.z)*.5).current,originalCenterHeight:sampleHeight((bounds.min.x+bounds.max.x)*.5,(bounds.min.z+bounds.max.z)*.5).original}),sampleHeight,deform,reset}
}


/** The union is an API envelope only. Never deform, remove collision or
 * block cars in a gap between these independent audited road rectangles. */
export function combineMutableSurfaces(regions:readonly MutableSurface[]):MutableSurface {
  if(!regions.length)throw Error('No mutable road source regions');
  if(regions.length===1)return regions[0];
  const first=regions[0],bounds=new T.Box3();
  for(const [i,r] of regions.entries()){
    if(regions.slice(0,i).some(other=>other.bounds.intersectsBox(r.bounds)))throw Error('Mutable road regions must not overlap');
    bounds.union(r.bounds);
  }
  const contains=(r:MutableSurface,x:number,z:number)=>r.containsXZ?.(x,z)??(x>=r.bounds.min.x&&x<=r.bounds.max.x&&z>=r.bounds.min.z&&z<=r.bounds.max.z);
  const regionAt=(x:number,z:number)=>regions.find(r=>contains(r,x,z));
  const revision=()=>regions.reduce((sum,r)=>sum+r.revision(),0);
  function collisionData(){
    const data=regions.map(r=>r.collisionData()),vertices=data.reduce((n,d)=>n+d.positions.length,0),indices=data.reduce((n,d)=>n+d.index.length,0);
    const positions=new Float32Array(vertices),index=new Uint32Array(indices);let vo=0,io=0;
    for(const d of data){positions.set(d.positions,vo);const offset=vo/3;for(let j=0;j<d.index.length;j++)index[io++]=d.index[j]+offset;vo+=d.positions.length}
    return {positions,index};
  }
  function stats():MutableGroundStats {
    const patches=regions.map(r=>r.stats()),primary=patches[0];
    const fracture=patches.reduce((a,r)=>{const f=r.fracture;if(f){a.strokes+=f.strokes;a.plates+=f.plates;a.branches+=f.branches;a.triangles+=f.triangles;a.peakHeat=Math.max(a.peakHeat,f.peakHeat);a.updates+=f.updates}return a},{strokes:0,plates:0,branches:0,triangles:0,peakHeat:0,updates:0});
    return {...primary,bounds:[bounds.min.toArray(),bounds.max.toArray()],coverageBounds:[bounds.min.toArray(),bounds.max.toArray()],revision:revision(),patches,changed:patches.reduce((n,p)=>n+p.changed,0),triangles:patches.reduce((n,p)=>n+p.triangles,0),depth:Math.max(...patches.map(p=>p.depth)),area:patches.reduce((n,p)=>n+(p.area??0),0),fracture};
  }
  return {regions,mesh:first.mesh,staticMesh:first.staticMesh,bounds,overlays:[...first.overlays,...regions.slice(1).flatMap(r=>[r.mesh,...r.overlays])],staticMeshes:regions.flatMap(r=>r.staticMeshes),
    containsXZ:(x,z)=>!!regionAt(x,z),revision,stats,hasDeformation:()=>regions.some(r=>r.hasDeformation()),collisionData,
    sampleHeight:(x,z)=>regionAt(x,z)?.sampleHeight(x,z)??{original:null,current:null},
    deform:(point,radius,depth)=>regionAt(point.x,point.z)?.deform(point,radius,depth)??{changed:0,depth:0},
    updateFracture:(dt)=>{for(const r of regions)r.updateFracture?.(dt)},
    planRepair:(center,radius)=>regions.flatMap(r=>{const plan=r.planRepair?.(center,radius);return plan?[plan]:[]}).sort((a,b)=>(a.distance??Infinity)-(b.distance??Infinity))[0],
    reset:()=>regions.reduce((n,r)=>n+r.reset(),0)};
}