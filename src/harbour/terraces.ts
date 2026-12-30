import type {Pen,Point} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {blueblack,bronze,steel,nickel,porcelain,face,cornerPoint,pair} from './sections.ts';

// The reveals use the same polygon count as the structural plate. In particular
// the outside line cannot stick out past a chord when flying below a corner.
export function coping(p:Pen,w:number,d:number,r:number,y:number,steps:number,trim:number,lit:number){
 const ring=(setback:number)=>({w:w-setback*2,d:d-setback*2,r:r-setback,y});
 for(let s=0;s<4;s++){
  const at=(j:number,inset:number)=> j<0 ? cornerPoint(ring(inset),(s+3)%4,1)
   :cornerPoint(ring(inset),s,j/steps);
  for(let i=-1;i<steps;i++){
   const band=(x:number,z:number,tile:number,color:number)=>
    face(p,at(i,x),at(i+1,x),at(i+1,z),at(i,z),tile,color);
   band(.025,.213,A.satin,trim);
   band(.213,.339,A.grate,blueblack);
   if(i===1||i===steps-2)band(.339,.389,lit,porcelain);
  }
 }
}

export function orielCourt(p:Pen,w:number,d:number){
 const h=.272,r=2.87,half=d*.5-r;
 const width=(z:number)=>w*.5-r+Math.sqrt(Math.max(0,(r-.391)**2-Math.max(0,Math.abs(z)-half)**2));
 // Cut the stone into transverse courses, then fit two warmer strips of
 // decking beside the bronze guides. Keep clear of the old landing seam.
 const end=d*.5-.409;
 const point=(x:number,z:number):Point=>[Math.sign(x)*Math.min(width(z),Math.abs(x)),h,z];
 for(let i=0;i<18;i++){
  const a=end*(1-i/9)-.009,b=end*(1-(i+1)/9)+.009;
  for(const [x0,x1] of [[-w,-1.39],[-1.329,1.329],[1.39,w]]){
   face(p,point(x0,a),point(x1,a),point(x1,b),point(x0,b),
    x0===-1.329?A.paving:A.decking,x0===-1.329?0xb1afa4:0xa58870);
  }
 }
 coping(p,w,d,r,.278,8,nickel,A.gold);
 p.detail(2,()=>{
  for(const s of pair){
   // Staggered sockets for the rails, and a recessed steel tray beneath the planting.
   const edge=s*(w/2-.19),x=s*(w*.5-1.44);
   for(const z of [-half+.01,0,half-.01]){
    p.box(edge,.308,z,.233,.068,.241,A.satin,blueblack);
    p.box(edge,.384,z,.139,.095,.163,A.satin,nickel);
   }
   p.box(x,.313,.68,1.918,.078,.834,A.satin,blueblack);
   for(const t of pair){
    p.box(x,.372,.68+t*.383,1.86,.118,.072,A.satin,bronze);
    p.box(x,.354,.68+t*.426,1.46,.033,.017,A.gold);
   }
   for(const z of [-3.06,3.06]){
    p.face(4,2.523*s,.282,z,.637,.412,A.grate,steel);
    p.face(4,2.523*s,.284,z+.227,.637,.021,A.satin,bronze);
   }
  }
 });
}

