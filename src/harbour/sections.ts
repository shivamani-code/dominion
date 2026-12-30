import * as T from 'three';
import {Pen,type Point,type HarbourKit,type Member,type Surface} from './kit.ts';
import {Tile as A} from './atlas.ts';

export const coal=0x161d23,blueblack=0x26333b,steel=0x738087,nickel=0xb7b9b2,
 porcelain=0xe0ded4,bronze=0xaf855e,soot=0x0e1318;
export const pair=[-1,1] as const;
export function closest(members:Member[],c:Point){
 const v=new T.Vector3(...c);
 let choice=members[0],d=Infinity;
 for(const m of members){
  const dist=m.box.distanceToPoint(v);
  if(dist<d){choice=m;d=dist}
 }
 return choice
}
type Rect=[number,number,number,number];
export function face(p:Pen,a:Point,b:Point,c:Point,d:Point,tile:number,color=0xffffff,uv?:Rect){
 const q=p.point(...a),r=p.point(...b),s=p.point(...c),t=p.point(...d);
 const x=r[0]-q[0],y=r[1]-q[1],z=r[2]-q[2],u=s[0]-q[0],v=s[1]-q[1],w=s[2]-q[2];
 const i=y*w-z*v,j=z*u-x*w,k=x*v-y*u,l=1/(Math.hypot(i,j,k)||1);
 p.batch.quad(q,r,s,t,[i*l,j*l,k*l],tile,color,uv)
}
// Use the same cross sections for render and collision. The points go
// around the perimeter from the near left corner towards the right.
type Corners=[Point,Point,Point,Point];
export function shaped(kit:HarbourKit,id:number,role:string,low:Corners,high:Corners,
 material:Surface,draw:(world:Pen)=>void,base:Member[]=[],fixture=false){
 const all=[...low,...high],box=new T.Box3();
 for(const pt of all)box.expandByPoint(new T.Vector3(...pt));
 const center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3());
 const m=kit.member(id,role,center.toArray(),size.toArray(),0,material,
  p=>draw(new Pen(p.batch,[0,0,0],0)),base,1,fixture);
 const g=new T.BufferGeometry(),indices=[0,2,1,0,3,2,4,5,6,4,6,7];
 for(let i=0;i<4;i++){
  const k=(i+1)%4;indices.push(i,k,k+4,i,k+4,i+4)
 }
 g.setAttribute('position',new T.Float32BufferAttribute(all.flatMap(pt=>[pt[0]-center.x,pt[1]-center.y,pt[2]-center.z]),3));
 g.setIndex(indices);g.computeVertexNormals();g.computeBoundingBox();m.hull=g;
 return m
}
// Take load inwards from both abutments. No mutual support loop if the
// bearings at both ends have been severed. A keystone can rest on either.
export function suspend(row:Member[],a:Member,b:Member){
 for(let i=0;i<row.length;i++){
  const j=row.length-1-i;
  if(i<=j)row[i].bearings.push(i?row[i-1]:a);
  if(i>=j)row[i].bearings.push(j?row[i+1]:b);
 }
}
// Rounded rectangle with a different radius and footprint at each end.
// True smooth normals on the rolls prevent facets in direct sunlight.
// Each quarter turn uses one continuous piece of the material, including
// bent glass. Straight runs have their own jambs.
export type Outline={w:number,d:number,r:number,y:number,x?:number,z?:number};
function corner(c:Outline,side:number,theta:number):Point{
 const signX=side<2?1:-1,signZ=side===0||side===3?1:-1;
 const r=Math.min(c.r,c.d*.499,c.w*.499);
 return [(c.x??0)+(c.w*.5-r)*signX+r*Math.sin(theta),c.y,(c.z??0)+(c.d*.5-r)*signZ+r*Math.cos(theta)]
}
export function wrap(p:Pen,l:Outline,h:Outline,tile:number,color:number,steps=4,caps=0){
 const origin=p.side*Math.PI/2,glass=tile>=A.vision&&tile<A.vision+4;
 const top=(a:Point,b:Point,c:Outline,up:boolean)=>{
  const q:Point=[c.x??0,c.y,c.z??0];
  face(p,up?a:b,up?b:a,q,q,tile,color)
 };
 for(let s=0;s<4;s++){
  const heading=s*Math.PI/2,prev=(s+3)%4;
  for(let j=-1;j<steps;j++){
   const begin=heading+Math.max(0,j)*Math.PI*.5/steps,end=heading+(j+1)*Math.PI*.5/steps;
   const a=corner(l,j<0?prev:s,begin),b=corner(l,s,end),c=corner(h,s,end),d=corner(h,j<0?prev:s,begin);
   const normal=(pt:Point,upper:Point,t:number):Point=>{
    const x=Math.sin(t),z=Math.cos(t),dy=upper[1]-pt[1];
    const rise=dy===0?0:((pt[0]-upper[0])*x+(pt[2]-upper[2])*z)/dy;
    const k=1/Math.sqrt(1+rise*rise);
    return [Math.sin(origin+t)*k,rise*k,Math.cos(origin+t)*k]
   };
   const n=normal(a,d,begin),m=normal(b,c,end);
   const plate=glass?A.vision+((s+tile-A.vision+(j<0?0:1))%4):tile;
   const uv:Rect=j<0?[0,0,1,1]:[j/steps,0,(j+1)/steps,1];
   p.batch.quad(p.point(...a),p.point(...b),p.point(...c),p.point(...d),n,plate,color,uv,[n,m,m,n]);
   if(caps&1)top(a,b,l,false);
   if(caps&2)top(d,c,h,true)
  }
 }
}
export function rolled(p:Pen,x:number,y:number,z:number,w:number,h:number,d:number,r:number,tile:number,color:number,steps=4,caps=3){
 const low={x,y:y-h*.5,z,w,d,r};
 wrap(p,low,{...low,y:y+h*.5},tile,color,steps,caps)
}
// Pairs of arc segments follow the cladding of round-ended towers.
export function cornerPoint(o:Outline,side:number,t:number){return corner(o,side,(side+t)*Math.PI*.5)}
// Tubes bend in any plane. Parallel transport retains a clean reflection
// through inflections and around vertical members.
export function tube(p:Pen,points:Point[],radius:number,tile:number,color:number,segments=8){
 let previous:T.Vector3[]|undefined,prevNormals:Point[]|undefined;
 let axis=new T.Vector3(0,1,0);
 const path=points.map(v=>new T.Vector3(...p.point(...v)));
 for(let j=0;j<path.length;j++){
  const pos=path[j],f=path[Math.min(j+1,path.length-1)].clone().sub(path[Math.max(0,j-1)]).normalize();
  if(Math.abs(axis.dot(f))>.997)axis.set(1,0,0);
  const b=f.clone().cross(axis).normalize();axis=b.clone().cross(f).normalize();
  const next:T.Vector3[]=[],normals:Point[]=[];
  for(let i=0;i<segments;i++){
   const angle=2*Math.PI*i/segments;
   const normal=axis.clone().multiplyScalar(Math.cos(angle)).addScaledVector(b,Math.sin(angle));
   normals.push(normal.toArray());next.push(pos.clone().addScaledVector(normal,radius))
  }
  if(previous&&prevNormals)for(let i=0;i<segments;i++){
   const k=(i+1)%segments;
   p.batch.quad(previous[i].toArray(),previous[k].toArray(),next[k].toArray(),next[i].toArray(),
    prevNormals[i],tile,color,undefined,[prevNormals[i],prevNormals[k],normals[k],normals[i]])
  }
  previous=next;prevNormals=normals
 }
}


// Convex ring proxy for rounded slabs. Use the visible radius at the
// corners, so gliding past a rolled edge cannot catch a square collider.
export function rimHull(part:Member,w:number,d:number,h:number,r:number,steps=2){
 const low:Point[]=[],high:Point[]=[];
 for(let s=0;s<4;s++)for(let j=0;j<=steps;j++){
  const q=cornerPoint({w,d,r,y:-h/2},s,j/steps);
  low.push(q);high.push([q[0],h/2,q[2]])
 }
 const n=low.length,index:number[]=[];
 for(let i=0;i<n;i++){
  const k=(i+1)%n;
  index.push(i,k,n+k,i,n+k,n+i);
  if(i>0&&i<n-1)index.push(0,k,i,n,n+i,n+k)
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute([...low,...high].flat(),3));
 g.setIndex(index);g.computeVertexNormals();g.computeBoundingBox();part.hull=g;
 return part
}
