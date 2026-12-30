import type {HarbourKit,Member,Pen,Point} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {face,shaped} from './sections.ts';

// A breakable bay of a swept roof. Each drawing station yields a physical
// point, including the underside. The top tessellates smoothly across
// piece boundaries while the structural hull follows its four corners.
export type SurfacePoint=(u:number,v:number,lift?:number)=>Point;
export type Finish=[number,number];
type Ring=[Point,Point,Point,Point];
type Shell={
 surface:SurfacePoint,u:number,v:number,width:number,length:number,
 gauge:number,top:Finish,bottom:Finish,edge:Finish,steps?:number,
 detail?:(p:Pen,at:SurfacePoint)=>void
};
function normal(at:SurfacePoint,u:number,v:number):Point{
 const l=at(u-.0007,v),r=at(u+.0007,v),a=at(u,v-.0007),b=at(u,v+.0007);
 const [x,y,z]=[r[0]-l[0],r[1]-l[1],r[2]-l[2]];
 const [i,j,k]=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];
 const nx=j*z-k*y,ny=k*x-i*z,nz=i*y-j*x;
 const h=(ny<0?-1:1)/Math.max(.000000000001,Math.hypot(nx,ny,nz));
 return [nx*h,ny*h,nz*h]
}
export function shell(kit:HarbourKit,actor:number,name:string,s:Shell,base:Member[]){
 const n=s.steps??2,thick=s.gauge;
 const station:SurfacePoint=(i,j,r=0)=>s.surface(s.u+s.width*i,s.v+s.length*j,r);
 const o=station(0,0),a=station(1,0),b=station(0,1);
 const flip=(a[0]-o[0])*(b[2]-o[2])<(a[2]-o[2])*(b[0]-o[0]);
 const w:SurfacePoint=(i,j,r=0)=>station(flip?1-i:i,j,r);
 const ring=(h:number):Ring=>[w(0,1,h),w(1,1,h),w(1,0,h),w(0,0,h)];
 const draw=(p:Pen)=>{
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
   const x=i/n,t=(i+1)/n,z=j/n,q=(j+1)/n;
   const normals:Ring=[normal(w,x,q),normal(w,t,q),normal(w,t,z),normal(w,x,z)];
   p.batch.quad(w(x,q),w(t,q),w(t,z),w(x,z),normals[0],...s.top,[x,1-q,t,1-z],normals);
   const back=normals.map(([x,y,z]):Point=>[-x,-y,-z]).reverse() as Ring;
   p.batch.quad(w(x,z,-thick),w(t,z,-thick),w(t,q,-thick),w(x,q,-thick),back[0],...s.bottom,[x,z,t,q],back);
  }
  function edge(x:number,y:number,t:number,r:number){
   for(let i=0;i<n;i++){
    const q=(k:number,h=0)=>w(x+(t-x)*k/n,y+(r-y)*k/n,h);
    face(p,q(i,-thick),q(i+1,-thick),q(i+1),q(i),...s.edge,[i/n,0,(i+1)/n,1])
   }
  }
  edge(0,1,1,1);edge(1,1,1,0);edge(1,0,0,0);edge(0,0,0,1);
  s.detail?.(p,station)
 };
 return shaped(kit,actor,name,ring(-thick),ring(0),'metal',draw,base)
}
// One continuous extruded batten on any curve. The builder can place
// these above the membrane, below it or along a free, illuminated edge.
export function spar(p:Pen,at:SurfacePoint,u0:number,v0:number,u1:number,v1:number,
 height:number,width:number,depth:number,tile:number=A.satin,color=0xffffff,n=2){
 const q=(i:number)=>at(u0+(u1-u0)*i/n,v0+(v1-v0)*i/n,height);
 for(let i=0;i<n;i++)p.beam(q(i),q(i+1),width,depth,tile,color)
}

