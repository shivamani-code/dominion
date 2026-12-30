import type {HarbourKit,Point,Member} from './kit.ts';
import type {Built} from './buildings.ts';
import {Tile as A} from './atlas.ts';
import {closest,shaped,suspend,pair,blueblack,bronze,nickel,steel,rolled} from './sections.ts';
import {span,type Junction,type Section} from './highline.ts';

// The western and eastern junctions start at the actual edge vertices of
// the high line. No independent floating bridges or straight cuts across
// the existing route. Horizontal Hermite tangents are in world metres.
type Knot={at:Point,dx:number,dz:number,seat:Member,join?:Section};
type Corners=[Point,Point,Point,Point];
function junction(q:Junction,east:boolean):Knot{
 const a=q.a(3.14,0),b=q.b(3.14,0);
 const k=(east?1:-1),dx=b[0]-a[0],dz=b[2]-a[2];
 const f=k/Math.hypot(dx,dz);
 const join:Section=(u,v)=>{
  const t=.5+u*k/6.28;
  return [a[0]+dx*t,a[1]+(b[1]-a[1])*t+v,a[2]+dz*t]
 };
 return {at:join(0,0),dx:dz*f,dz:-dx*f,seat:q.seat,join}
}
function slice(a:Knot,b:Knot,t:number):Section{
 if(t===0&&a.join)return a.join;
 if(t===1&&b.join)return b.join;
 const [x,y,z]=a.at,[u,v,w]=b.at;
 const length=Math.hypot(u-x,w-z);
 const k=t*t*(3-2*t),l=length*t*(1-t)*(1-t),r=length*t*t*(t-1);
 const kl=6*t*(1-t),ll=length*(1-4*t+3*t*t),rl=length*(3*t*t-2*t);
 const px=x+(u-x)*k+a.dx*l+b.dx*r,pz=z+(w-z)*k+a.dz*l+b.dz*r;
 const dx=(u-x)*kl+a.dx*ll+b.dx*rl,dz=(w-z)*kl+a.dz*ll+b.dz*rl;
 const f=1/Math.hypot(dx,dz);
 return (width,rise)=>[px-dz*f*width,y+(v-y)*k+rise,pz+dx*f*width]
}
function fork(kit:HarbourKit,at:Point,bearing:Point,base:Member,dx:number,dz:number){
 const [x,y,z]=at;
 const arms:Member[]=[];
 for(const k of pair){
  const low:Point=[bearing[0]+k*dx*.596,bearing[1],bearing[2]+k*dz*.596];
  const top:Point=[x+dx*k*1.434,y-2.197,z+dz*k*1.434];
  const ring=([x,y,z]:Point,r:number):Corners=>[[x-r,y,z+r],[x+r,y,z+r],[x+r,y,z-r],[x-r,y,z-r]];
  const foot=ring(low,.37),tip=ring(top,.48);
  arms.push(shaped(kit,300,'Guideway corbel',foot,tip,'metal',p=>{
   p.taper(foot,tip,A.satin,steel);
   // Follow each sloped bearing rather than projecting a vertical trim through it.
   const length=Math.hypot(top[0]-low[0],top[1]-low[1],top[2]-low[2]);
   const bays=Math.min(8,Math.ceil(length/3.6));
   const section=(t:number)=>ring([low[0]+(top[0]-low[0])*t,low[1]+(top[1]-low[1])*t,low[2]+(top[2]-low[2])*t],.433+.11*t);
   for(let j=1;j<bays;j++){
    const mid=j/bays;
    p.taper(section(mid-.09/length),section(mid+.09/length),A.satin,blueblack);
    p.taper(section(mid+.09/length),section(mid+.136/length),A.satin,bronze)
   }
   p.detail(1,()=>{
    for(let j=0;j<4;j++){
     const mid=(t:number):Point=>{
      const q=section(t),v=q[j],u=q[(j+1)%4];
      return [(v[0]+u[0])/2,v[1],(v[2]+u[2])/2]
     };
     p.beam(mid(.07),mid(.93),.115,.135,A.satin,blueblack);
     p.beam(mid(.78),mid(.92),.143,.146,A.white,nickel)
    }
   });
   p.box(...low,1.241,.691,1.29,A.satin,blueblack);
   for(const i of [0,2]){
    p.beam(foot[i],tip[i],.183,.194,A.satin,nickel);
    p.beam(foot[i+1],tip[i+1],.092,.117,A.satin,bronze)
   }
  },[base]))
 }
 return kit.member(300,'Guideway saddle',[x,y-1.989,z],[4.119,.479,4.119],0,'metal',(p,w,h,d)=>{
  rolled(p,0,0,0,w,h,d,1.316,A.satin,blueblack,4);
  rolled(p,0,-.126,0,w+.018,.076,d+.018,1.316,A.satin,bronze,4,0);
  for(const k of pair)p.face(5,0,-.252,k*.837,2.317,.103,A.white)
 },arms)
}
export function circuit(kit:HarbourKit,buildings:Built[],caps:Member[],joins:Junction[]){
 const hotel=buildings.find(b=>b.lot.id===211)!;
 const retro=(actor:number)=>kit.members.filter(m=>m.actor===actor&&m.role==='Retrofit deck');
 const museum=kit.members.filter(m=>m.role==='Folded portico');
 const node=(x:number,y:number,z:number,theta:number,list:Member[],mount:Point):Knot=>{
  const dx=Math.cos(theta),dz=Math.sin(theta),at:Point=[x,y,z];
  const base=closest(list,mount);
  const snap=(t:number,v:number,w:number)=>Math.max(v+.019,Math.min(t,w-.019));
  const seat:Point=[snap(mount[0],base.box.min.x,base.box.max.x),base.box.max.y-.084,
   snap(mount[2],base.box.min.z,base.box.max.z)];
  return {at,dx,dz,seat:fork(kit,at,seat,base,dx,dz)}
 };
 const knots=[
  junction(joins[0],false),
  node(-74.46,26.58,13.74,1.131,hotel.levels[4],[-89.81,20.765,16.89]),
  node(-44.62,25.041,35.18,.346,retro(25),[-44.6,18.56,25.57]),
  node(-11.55,28.179,46.29,.098,caps,[-11.55,13.45,53.56]),
  node(23.47,26.525,46.419,-.123,caps,[23.47,13.45,53.56]),
  node(55.774,24.966,37.623,-.267,retro(53),[55.71,18.87,27.707]),
  node(95.673,23.51,7.859,-1.347,museum,[110.14,18,7.862]),
  junction(joins[1],true)
 ];
 let index=81;
 for(let i=0;i<knots.length-1;i++){
  const a=knots[i],b=knots[i+1];
  const count=Math.ceil(Math.hypot(a.at[0]-b.at[0],a.at[2]-b.at[2])/3.54),bays:Member[]=[];
  let before=slice(a,b,0);
  for(let j=1;j<=count;j++){
   const after=slice(a,b,j/count);
   bays.push(span(kit,before,after,index++));
   before=after
  }
  suspend(bays,a.seat,b.seat)
 }
}

