import {type HarbourKit,type Member,type Point} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {plain,sign} from './buildings.ts';

const ink=0x202f43,ivory=0xe2ded2,brass=0xdc9b4f,copper=0xbb6a36,gun=0x53657a;
const id=235,base=.175,cz=-4;
// The gallery sits between two occupied wings. Structure runs in the
// direction of the roof folds. Every rib, glazing strip and hanging piece
// follows the bay it is bolted to, including the suspended sculpture.
export function gallery(kit:HarbourKit){
 kit.lots.set(id,'Meridian / Museum of Light');
 const top=[15.78,18,20.52,23,20.52,18,15.78],vault:Member[][]=[];
 const width=9.5;
 for(let i=0;i<3;i++){
  const x=115+(i+.5)*width;
  const row:Member[]=[],columns:Member[]=[];
  for(let j=0;j<7;j++){
   const z=cz+(j-3)*6,high=top[j];
   kit.ground([x,base-.18,z],[width,.36,6],(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.floor,ivory);
    for(const s of [-1,1])p.face(4,0,.186,s*2.88,w,.09,A.metal,brass);
   });
   if(j===1||j===5||j===0||j===6){
    const u=x-(i===0?3.96:0),v=z+Math.sign(j-3)*1.6;
    const span=(high-.47-base)/3;
    let last:Member|undefined;
    for(let k=0;k<3;k++){
     last=kit.member(id,'Gallery rib',[u,base+span*(k+.5),v],[1.09,span,1.36],3,'concrete',(p,w,h,d)=>{
      p.box(0,0,0,w,h,d,A.stone,ivory);
      p.box(0,0,.69,.5,h,.1,A.metal,copper);p.face(0,0,0,.746,.19,h-.02,k===0?A.gold:A.white);
      p.box(0,h/2-.14,0,1.24,.28,1.5,A.metal,ink);
      if(k===2)for(const l of [-1,1])p.beam([.35*l,h/2-2,0],[2.35*l,h/2,0],.35,.48,A.metal,brass)
     },last?[last]:[]);
    }
    columns[j]=last!;
   }
   // This section faces west, so local width runs along Z. Keep the
   // six-metre bay on that axis and cover the 9.5 m span between ribs.
   const slab=kit.member(id,'Folded canopy',[x,high-.235,z],[6,.47,width],3,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.metal,ivory);
    p.face(4,0,.243,0,w-.62,d-.72,A.solar,0xa0e3ed);
    p.face(5,0,-.24,0,w-.58,d-.69,A.frit,0x9baeb3);
    p.detail(1,()=>{
     for(const s of [-1,1]){
      p.box(s*1.38,-.271,0,.111,.103,d-.036,A.satin,ink);
      p.box(0,-.298,s*(d*.5-.071),w,.126,.144,A.satin,gun);
      p.face(5,s*1.38,-.327,0,.043,d*.763,j===3?A.gold:A.white)
     }
    });
    for(const k of [-1,1]){
     p.face(5,k*2.84,-.244,0,.085,d-.12,A.white);
     p.box(k*2.84,.29,0,.21,.15,d,A.metal,brass);
     p.box(0,.273,k*(d/2-.098),w-.01,.119,.185,A.satin,gun);
     if(j===3||i===1)p.beam([-2.71*k,.283,-d/2],[0,.283,d/2],.144,.17,A.satin,ivory);
     else p.box(k*1.422,.292,0,.096,.117,d,A.satin,brass);
    }
   },columns[j]?[columns[j]]:[]);
   row.push(slab);
   // The waterfront wall has two actual walk-through doorways. There is
   // no full-height invisible plate across the openings.
   if(i===2){
    const dh=(high-.47-base)/4;
    let wall:Member|undefined;
    for(let l=0;l<4;l++){
     if(l===0&&(j===1||j===5))continue;
     const deps:Member[]=wall?[wall]:l===1?[columns[j]]:[];
     wall=kit.member(id,'Gallery window',[143.33,base+(l+.5)*dh,z],[6,dh,.34],1,'glass',(p,w,h,d)=>{
      p.box(0,0,0,w,h,d,A.vision+(l+j)%4,0xcad2cd);
      for(const s of [-1,1]){
       p.box(s*1.417,0,.189,.087,h,.214,A.satin,gun);
       p.box(s*1.417,0,-.184,.054,h,.111,A.satin,brass);
       p.detail(2,()=>p.face(0,s*1.403,-h*.5+.339,.177,2.678,.428,A.frit,gun))
      }
      p.box(0,h*.5-.211,.328,w-.078,.113,.442,A.satin,ink);
      if(l===1&&(j===1||j===5)){
       p.box(0,-h*.5+.074,.42,w,.186,1.113,A.satin,gun);
       p.face(5,0,-h*.5-.023,.728,4.721,.089,A.gold);
       p.face(0,0,-h*.5+.393,.178,w-.632,.393,A.way)
      }
      p.box(0,h/2-.1,0,w,.2,.59,A.metal,brass);
      p.box(2.87,0,0,.24,h,.57,A.metal,ink);
      if(j===0||j===6)p.beam([-2.83,l%2?h/2:-h/2,-.32],[2.85,l%2?-h/2:h/2,-.32],.19,.19,A.metal,ivory);
      else p.box(0,0,-.269,.096,h,.26,A.satin,ivory);
     },deps);
    }
    slab.bearings.push(wall!);
   }
   if(i===0){
    const lip=kit.member(id,'Folded portico',[112.54,high-.39,z],[6,.78,4.92],3,'metal',(p,w,h,d)=>{
     p.box(0,0,0,w,h,d,A.stone,ivory);
     for(let k=-2;k<=2;k++)p.box(k*1.18,-.51,0,.16,.25,d,A.metal,copper);
     p.face(0,0,.03,d/2+.009,w-.28,.12,A.gold);
     p.face(4,0,.395,0,w-.43,d-.48,A.roof);
     p.box(0,.198,d*.5+.041,w-.014,.102,.16,A.satin,gun);
     p.box(0,-.233,d*.5+.037,w-.014,.144,.179,A.satin,brass);
     p.face(5,0,-.399,0,w-.348,d-.157,A.perforated,gun);
     p.detail(2,()=>{
      for(const s of [-1,1]){
       p.face(4,0,.401,s*1.803,w-.213,.267,A.grate,gun);
       p.box(0,-.482,s*1.871,w,.156,.11,A.satin,ink);
       p.face(5,0,-.566,s*1.871,w-.433,.053,A.white)
      }
     })
    },[slab]);
    const lower=j===3?12.32:j%2===1?5:7.4;
    const h=high-.78-lower;
    const frieze=kit.member(id,'Clerestory',[111.13,lower+h/2,z],[6,h,.52],3,'glass',(p,w,h,d)=>{
     p.box(0,0,0,w,h,d,A.blue);
     for(const k of [-2.87,-1.42,0,1.42,2.87])p.box(k,0,.38,.18,h,.32,A.metal,brass);
     for(const k of [-1,1]){
      if(j===0||j===6)p.beam([-2.85,k*h*.5,.6],[2.85,-k*h*.5,.6],.26,.24,A.metal,ivory);
      else if(j===1||j===5)p.beam([2.68*k,-h*.5,.558],[.112*k,h*.5,.558],.202,.247,A.satin,ivory);
      else{
       const reach=j===3?.484:.371;
       for(const x of [1.89,2.276,2.677])p.box(x*k,0,.427,.096,h,reach,A.satin,ivory);
       p.box(0,k*h*.247,.35,w,.089,.474,A.satin,gun)
      }
      p.box(0,k*(h*.5-.16),0,w,.32,1.36,A.metal,ink);
      p.face(0,0,k*(h*.5-.16),.686,w,.087,A.gold)
     }
    },[lip]);
    if(j===3)sign(kit,id,[110.17,15.01,z],3,12.89,4.06,7,[frieze]);
    if(j===1||j===5)sign(kit,id,[110.21,10.28,z],3,2.73,9.62,7,[frieze],true);
    if(j!==3)for(const k of [-1,1]){
     const v=z+k*2.89;
     kit.member(id,'Portico fin',[111.15,(base+lower)*.5,v],[.22,lower-base,1.12],3,'metal',(p,w,h,d)=>{
      p.box(0,0,0,w,h,d,A.metal,brass);p.face(0,0,0,d/2+.008,.076,h-.42,A.white)
     });
    }
   }
  }
  for(let j=0;j<6;j++){
   const mid=(top[j]+top[j+1])*.5,diff=Math.abs(top[j]-top[j+1]);
   const lower=j<3?j:j+1,upper=j<3?j+1:j;
   const web=kit.member(id,'Lantern strip',[x,mid-.235,cz+(j-2.5)*6],[width,diff,.31],0,'glass',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.blue+1);
    for(const k of [-1,1]){
     p.box(0,k*(h*.5-.11),0,w,.21,.43,A.metal,copper);
     p.face(k>0?0:2,0,0,k*.165,w-.2,.09,A.gold)
    }
   },[row[lower]]);
   if(upper===2||upper===3||upper===4)row[upper].bearings.push(web);
  }
  vault.push(row);
 }
 // Two independently-supported halves of a tilted, articulated brass orbit.
 const cx=129.25,cy=9.84,radius=5.66;
 for(const a of [0,Math.PI*.41]){
  const ringTop=cy+radius,span=top[3]-.47-ringTop;
  let link=kit.member(id,'Suspension rod',[cx+(a?.12:-.12),ringTop+span/2,cz],[.17,span,.18],0,'metal',plain(A.metal,brass),[vault[1][3]]);
  const at=(t:number):Point=>[cx+radius*Math.sin(t)*Math.sin(a),cy+radius*Math.cos(t),cz+radius*Math.sin(t)*Math.cos(a)];
  for(const side of [-1,1]){
   let holder=link;
   for(let j=0;j<14;j++){
    const u=at(side*j*Math.PI/14),v=at(side*(j+1)*Math.PI/14);
    const mid=u.map((x,i)=>(x+v[i])*.5) as Point,delta=u.map((x,i)=>x-mid[i]) as Point;
    const dims=delta.map(x=>Math.abs(x)*2+.32) as Point;
    holder=kit.member(id,'Orbital sculpture',mid,dims,0,'metal',p=>{
     const other=delta.map(x=>-x) as Point;
     p.beam(delta,other,.32,.32,j%4?A.metal:(a?A.jade:A.gold),j%4?brass:0xffffff);
     p.box(...delta,.41,.41,.41,A.metal,copper);
    },[holder],1,true);
   }
  }
 }
 const plinth=kit.member(id,'Meridian dais',[cx,base+.3,cz],[4.9,.6,4.9],0,'concrete',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.stone,ink);p.cylinder(0,.36,0,2.2,.13,A.gold,0xffffff,16);
 });
 const emitter=kit.member(id,'Meridian core',[cx,base+2.3,cz],[1.12,3.4,1.12],0,'metal',p=>{
  p.cylinder(0,0,0,.56,3.4,A.metal,brass,8,.26);p.cylinder(0,1.54,0,.41,.32,A.white,0xffffff,8)
 },[plinth]);
 kit.member(id,'Meridian crystal',[cx,7.31,cz],[2.72,6.28,2.72],0,'glass',p=>{
  p.cylinder(0,-1.57,0,.23,3.14,A.jade,0xffffff,6,1.36);
  p.cylinder(0,1.57,0,1.36,3.14,A.ice,0xffffff,6,.03)
 },[emitter]);
}

