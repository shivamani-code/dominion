import {type HarbourKit,type Member,type Point} from './kit.ts';
import {Tile as A} from './atlas.ts';

const steel=0x304052,pale=0xd2d8ce,signal=0xf57530,yellow=0xffc547;
const boxes=[0xe66537,0x2e7191,0xf4a035,0x438481,0x934153,0x959eaa];
const road=.152,stack=2.57,boxWidth=2.46,freight=280;

// Boxes are 20 or 40 foot modules. Closed loads travel in one piece.
// A container with both ends open is four independent, thin sections.
// There is no hidden solid box in the walkable passage.
function load(kit:HarbourKit,actor:number,x:number,z:number,y:number,width:number,k:number,
              bearings:Member[]=[],opening=false){
 const color=boxes[k%boxes.length],mark=k%2?A.freight:A.crane;
 if(!opening){
  return kit.member(actor,bearings.length&&actor!==freight?'Suspended load':'Freight container',
   [x,y+stack/2,z],[width,stack,boxWidth],0,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.cargo,color,48);
    p.detail(2,()=>{
     // Flush sockets, seals and ribs read from a flight approach as well
     // as from inside the container aisles. No bars across the open loads.
     for(const s of [-1,1]){
      const end=s*(w/2+.032);
      p.face(4,s*w*.331,h/2+.006,0,w*.223,.711,A.freight,0xabab9e);
      p.box(s*(w*.5-.122),h/2-.014,0,.139,.089,d-.1,A.satin,steel);
      for(const t of [-1,1]){
       p.box(end,.01,t*.483,.071,h-.261,.057,A.satin,pale);
       p.box(end+s*.038,-.451,t*.331,.082,.071,.383,A.satin,steel);
       p.box(s*(w/2-.121),h/2-.064,t*(d/2-.06),.244,.154,.184,A.satin,steel);
       p.face(4,s*(w/2-.121),h/2+.018,t*(d/2-.076),.119,.083,A.seam,0x282b2d)
      }
     }
    });
    for(const s of [-1,1]){
     const face=s===1?0:2;
     p.face(face,0,0,s*d/2,w,h,A.cargo,color);
     p.face(face,-s*w*.22,.23,s*(d/2+.009),w>7?3.77:2.1,1.09,mark);
     p.face(s===1?1:3,s*w/2,0,0,d,h,A.seal);
     for(const a of [-1,1]){
      p.box(0,a*(h/2-.083),s*d/2,w,.16,.093,A.metal,color);
      p.box(a*(w/2-.077),0,s*d/2,.155,h,.093,A.metal,steel);
      p.face(face,a*(w*.5-.35),-1.05,s*(d/2+.02),.3,.13,A.hazard);
     }
    }
   },bearings);
 }
 const deck=kit.member(actor,'Freight skid',[x,y+.087,z],[width,.174,boxWidth],0,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.decking);p.face(4,0,h/2+.004,0,w-.12,d-.16,A.cedar);
  for(const s of [-1,1])p.face(s===1?1:3,s*(w/2+.01),0,0,d-.13,.1,A.hazard)
 },bearings);
 const ribs:Member[]=[];
 for(const s of [-1,1]){
  ribs.push(kit.member(actor,'Freight side',[x,y+1.29,z+s*1.166],[width,2.232,.128],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.cargo,color);
   for(const a of [-1,1])p.box(a*(w*.5-.075),0,0,.15,h,.184,A.metal,steel);
   p.face(s===1?0:2,0,.23,s*.071,w*.5,1.06,A.freight);
  },[deck]));
 }
 const lid=kit.member(actor,'Freight lid',[x,y+2.488,z],[width,.164,boxWidth],0,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.cargo,color);
  for(const a of [-1,1])p.face(5,a*w*.26,-.09,0,w*.38,.075,A.white);
 },ribs);
 kit.radiance.add(lid,[x,y+.186,z],0,width*.95,2.17,3,.21,true);
 return lid
}

function gantry(kit:HarbourKit,id:number,x:number,z:number,shift:number,high:boolean){
 kit.lots.set(id,high?'Berth 09 / West hoist':'Berth 09 / East hoist');
 const loc=(dx:number,h:number,dz:number):Point=>[x+dx,road+h,z+dz];
 const beams:Member[]=[],ends=[-1,1] as const;
 const height=high?15.5:12.35;
 for(const a of ends){
  const row:Member[]=[];
  for(const s of ends){
   const xx=a*3.74,zz=s*8.96;
   const base=kit.member(id,'Crane bogie',loc(xx,.56,zz),[3.46,1.12,1.58],0,'metal',(p,w,h,d)=>{
    p.box(0,-.16,0,w,h-.32,d,A.metal,steel);p.box(0,.31,0,w-.12,.49,d-.13,A.metal,signal);
    for(const side of ends){
     p.face(side>0?0:2,0,.3,side*.734,w-.24,.31,A.hazard);
     for(const i of ends)p.box(i*1.14,-.15,side*.757,.36,.55,.15,A.metal,pale)
    }
   });
   const leg=kit.member(id,'Crane leg',loc(xx,(height+1.12)*.5,zz),[1.06,height-1.12,1.28],0,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.metal,signal);
    for(const side of ends){
     p.box(0,h*.39*side,0,w+.29,.53,d+.21,A.metal,steel);
     p.face(side>0?0:2,.02,0,side*.647,.84,1.74,A.crane);
     p.face(side>0?1:3,side*.536,0,0,.14,h*.71,A.gold);
    }
    for(let i=0;i<7;i++)p.box(0,(i-3)*.41,-.695,.71,.074,.13,A.metal,pale)
   },[base]);
   row.push(leg)
  }
  const rail=kit.member(id,'Crane bridge',loc(a*3.74,height+.72,0),[20.8,1.44,1.28],1,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.metal,signal);
   for(const s of ends){
    p.box(0,s*.61,0,w+.25,.24,d+.2,A.metal,steel);
    p.face(s===1?0:2,0,0,s*.648,4.9,.87,A.freight);
    p.box(s*10,.91,0,.31,.41,.37,A.crimson);
    p.face(5,s*6.85,-.746,0,4.28,.24,A.white)
   }
   for(let i=-4;i<=4;i++)p.box(i*2.1,0,0,.12,h,d+.06,A.metal,signal);
   for(const s of ends){
    p.box(0,.753,s*.437,w,.081,.116,A.satin,pale);
    p.box(0,-.718,s*.441,w,.106,.194,A.satin,steel);
    p.detail(2,()=>{
     for(const t of ends){
      for(let i=1;i<5;i++){
       const u=2.1*i;
       p.beam([t*(u+.069),-.483,s*.67],[t*(u+1.912),.483,s*.67],.109,.111,A.satin,steel)
      }
      p.box(t*9.419,-.018,s*.679,.343,.932,.181,A.satin,pale)
     }
    })
   }
  },row,2);
  beams.push(rail);
  kit.radiance.add(rail,loc(a*3.74,.024,0),0,5.2,17,4,.24,true)
 }
 for(const s of ends){
  kit.member(id,'End tie',loc(0,height+.72,s*8.96),[6.2,1.32,1.07],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.metal,signal);p.face(s>0?0:2,0,0,s*(d/2+.007),w*.86,.51,A.hazard);
  },beams);
 }
 const trolley=kit.member(id,'Transfer carriage',loc(0,height+2,shift),[9.44,1.14,3.09],0,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.metal,yellow);
  for(const u of [-2.83,.55]){
   p.box(u,.586,0,1.377,.163,2.842,A.satin,steel);
   p.box(u,.711,0,.94,.157,2.093,A.grille,pale);
   for(const s of ends){
    p.box(u,s*.533,s*1.452,.941,.338,.291,A.satin,steel);
    p.box(u,-.596,s*.426,.487,.212,.226,A.satin,signal)
   }
  }
  for(const a of ends){
   p.box(a*3.81,.64,0,1.44,.23,d,A.grille,steel);
   p.face(a===1?0:2,0,0,a*(d/2+.006),3.44,.38,A.hazard)
  }
 },beams,2);
 const cab=kit.member(id,'Lift operator cabin',loc(2.04,height-.02,shift),[1.86,2.89,2.06],0,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.metal,pale);
  for(const i of [0,1,2,3])p.face(i,i===1?.937:i===3?-.937:0,.24,i===0?1.04:i===2?-1.04:0,i%2?1.84:1.62,1.55,A.blue+3);
  for(const s of ends){
   p.box(s*.854,.25,0,.092,1.868,d+.145,A.satin,steel);
   p.box(0,1.082,s*1.069,w+.061,.13,.354,A.satin,signal);
   p.box(0,.244,s*1.064,.055,1.602,.059,A.satin,steel);
   p.face(s>0?1:3,s*.937,-.797,0,1.49,.321,A.grille,steel)
  }
  p.box(0,-1.22,0,w+.14,.29,d+.14,A.metal,steel);p.face(5,0,-1.46,0,1.41,.36,A.gold);
 },[trolley],1,true);
 kit.radiance.add(cab,loc(2.04,height+.15,shift+1.05),0,3.63,3.5,4,.27);
 const top=high?9.8:7.45,lines:Member[]=[];
 for(const a of ends){
  const xx=a<0?-2.83:.55;
  const h=height+1.43-top-.42;
  lines.push(kit.member(id,'Hoist cable',loc(xx,top+.42+h/2,shift),[.115,h,.115],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.metal,steel);
   p.box(0,-h*.5+.29,0,.29,.58,.29,A.metal,yellow)
  },[trolley],1,true));
 }
 const spreader=kit.member(id,'Locking spreader',loc(-1.14,top+.21,shift),[5.92,.42,2.39],0,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.metal,steel);
  for(const s of ends)p.face(s===1?0:2,0,0,s*(d/2+.005),w-.11,.32,A.hazard);
 },lines,2);
 // The complete load hangs from the spreader, down to the hook seats.
 load(kit,id,x-1.14,z+shift,road+top-stack,6.06,high?0:3,[spreader]);
}

export function freightYard(kit:HarbourKit){
 kit.lots.set(freight,'KAI / Berth 09');
 const z=-162.4;
 for(let i=0;i<8;i++){
  const x=-160.5+i*16;
  kit.ground([x,road-.16,z],[16,.32,23.44],(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.stone,0x76828a);
   p.face(4,0,h/2+.005,0,w,d,A.roof,0x9eabb5);
   for(const s of [-1,1]){
    p.face(4,0,h/2+.012,3.21*s,w,.11,A.stone,yellow);
    p.face(4,0,h/2+.012,9*s,w,.29,A.grate);
    for(let j=0;j<3;j++)p.beam([j*4-4+.78,h/2+.017,s*1.26],[j*4-4,h/2+.017,0],.014,.24,A.stone,0xe6cc9b);
    for(const j of [-6,1.54])p.face(4,j,h/2+.011,s*5.71,.105,4.67,A.stone,pale);
   }
   if(i===0||i===5)p.face(4,5.1,h/2+.015,0,3.19,3.19,A.crane)
  });
 }
 for(const [i,x] of [-158,-128.8,-115.8,-102.9,-89.75,-54].entries()){
  for(const s of [-1,1]){
   const line=z+s*6.23;
   const open=i===2&&s===1||i===5&&s===-1||i===0&&s===-1;
   const count=(i+(s>0?1:0))%3+1;
   let previous:Member|undefined;
   for(let j=0;j<count;j++){
    const k=(i*3+j+(s>0?2:0))%6;
    previous=load(kit,freight,x,line,road+j*stack,open&&i===2?6.06:12.16,k,previous?[previous]:[],open&&j===0);
   }
   if(!open&&(i+s)%2===0){
    const short=load(kit,freight,x+2.98,line+s*3.72,road,6.06,i+2);
    if(i===1||i===3)load(kit,freight,x+2.98,line+s*3.72,road+stack,6.06,i+1,[short]);
   }
  }
 }
 gantry(kit,281,-143.6,z,-1.6,true);
 gantry(kit,282,-71,z,1.37,false);
}
