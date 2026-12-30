import {closeDetail} from './closeup.ts';
import {steel} from './sections.ts';
import * as T from 'three';
import {HarbourKit,type Point,type Member,type Pen,type Side} from './kit.ts';
import {type Built,type Lot,offset,plain} from './buildings.ts';
import {Tile as A} from './atlas.ts';

const ink=0x203247,teal=0x225e70,white=0xd4e2e1,silver=0x94a6b1,ochre=0xde973e;
const cold=0x7896a9;
function supportAt(list:Member[],c:Point){
 const v=new T.Vector3(...c);
 return list.slice().sort((a,b)=>a.box.distanceToPoint(v)-b.box.distanceToPoint(v))[0];
}

// Four separate soffits between actual doorways in occupied towers.
// Each end is cantilevered from its own host. A single surviving outer
// beam can hold the centre joint, never an entire unsupported crossing.
function crossing(kit:HarbourKit,buildings:Built[]){
 const id=260,west=buildings.find(o=>o.lot.id===227)!,east=buildings.find(o=>o.lot.id===228)!;
 kit.lots.set(id,'Tidal / Observation crossing');
 const level=west.lot.link!.floor;
 const a=west.lot.x+west.lot.w*.5-west.lot.setback!,b=east.lot.x-east.lot.w*.5+east.lot.setback!;
 const y=west.levels[level-1][0].box.max.y,z=west.lot.z,width=(b-a)/5;
 const line:Member[]=[];
 for(let j=0;j<5;j++){
  const x=a+(j+.5)*width;
  const holder=j===0?[supportAt(west.levels[level-1],[a,y,z])]:j===4?[supportAt(east.levels[level-1],[b,y,z])]:[];
  const slab=kit.member(id,'Skywalk deck',[x,y-.43,z],[width,.86,4.96],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.satin,ink);p.face(4,0,.438,0,w,d,A.decking,silver);
   p.face(5,0,-.439,0,w-.123,d-.434,A.perforated,cold);
   p.detail(1,()=>{
    p.box(0,-.463,0,w,.154,.62,A.satin,ink);
    if(closeDetail)p.detail(3,()=>{
     for(const s of [-1,1]){
      const x=s*(w*.5-.183);
      p.box(x,-.519,0,.224,.191,4.812,A.satin,ink);
      p.box(x,-.636,0,.283,.057,4.812,A.satin,silver);
      p.box(x,.009,2.423*s,.148,.801,.127,A.satin,ochre);
      if(j===0||j===4)p.box(x,-.746,s*1.78,.314,.194,.664,A.satin,steel)
     }
    });
    p.face(5,0,-.549,0,w-.281,.393,A.slat,silver);
    for(const k of [-1,1]){
     p.beam([-w*.48,-.49,k*.293],[0,-.47,k*2.278],.143,.174,A.satin,silver);
     p.beam([w*.48,-.49,k*.293],[0,-.47,k*2.278],.143,.174,A.satin,silver);
     p.box(0,-.444,1.936*k,w,.184,.211,A.satin,ink);
     p.face(5,0,-.541,1.936*k,w*.676,.106,A.white)
    }
   });
   for(const s of [-1,1]){
    p.face(4,0,.443,2.13*s,w,.14,A.jade);
    p.box(0,-.29,2.44*s,w,.38,.49,A.metal,white);p.face(s===1?0:2,0,.12,2.489*s,w-.02,.16,A.jade)
   }
  },holder);
  line.push(slab);
  const frame:Member[]=[];
  for(const k of [-1,1]){
   const side=k>0?0:2;
   const post=kit.member(id,'Skywalk column',[x-width/2+.12,y+1.91,z+k*2.37],[.24,3.82,.26],side,'metal',plain(A.metal,white),[slab]);
   frame.push(post);
   kit.member(id,'Observation rail',[x,y+.59,z+k*2.34],[width,1.18,.21],side,'metal',(p,w,h,d)=>{
    p.box(0,-.5,0,w,.18,.2,A.metal,teal);
    p.box(0,.53,0,w,.12,.21,A.metal,white);p.face(0,0,.52,.112,w-.09,.071,A.jade);
    for(const r of [-1,0,1])p.box(w*r*.27,0,0,.069,1,.12,A.metal,silver);
    for(const v of [.19,-.16])p.box(0,v,0,w,.047,.07,A.metal,ink);
   },[slab],1,true);
   const r=(j%2?1:-1)*k;
   kit.member(id,'Skywalk diagonal',[x,y+1.91,z+2.61*k],[width,3.87,.31],side,'metal',(p,w,h,d)=>{
    p.beam([-w*.5,h*.5*r,0],[w*.5,-h*.5*r,0],.34,.31,A.metal,white);
    p.beam([-w*.5,h*.5*r,.16],[w*.5,-h*.5*r,.16],.08,.056,A.jade)
   },[post],1,true);
  }
  kit.member(id,'Skywalk lightbox',[x,y+4.14,z],[width,.64,5.43],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.satin,ink);p.face(4,0,.327,0,w-.21,d-.31,A.solar);
   p.face(5,0,-.327,0,w-.101,d-.29,A.seam,cold);
   p.detail(2,()=>{
    for(const a of [-1,1]){
     p.box(a*(w*.5-.091),-.343,0,.149,.107,d+.097,A.satin,silver);
     p.box(0,-.184,2.702*a,w,.063,.132,A.satin,silver);
     p.box(0,.221,2.725*a,w,.101,.173,A.satin,cold)
    }
   });
   for(const s of [-1,1]){
    p.face(s===1?0:2,0,.08,2.725*s,w,.19,A.jade);p.face(5,0,-.33,s*1.68,w,.12,A.white);
   }
  },frame);
 }
 line[1].bearings.push(line[0]);line[3].bearings.push(line[4]);line[2].bearings.push(line[1],line[3]);
}
export function feature(p:Pen,lot:Lot,side:Side,level:number,bay:number,bays:number,w:number,h:number,z:number){
 const {id,step,mark}=lot,accent=A.jade+mark;
 const edge=bay===0||bay===bays-1,s=bay===0?-1:1;
 if(level===0)return;
 const column=(x:number,width:number,color:number,glow=false,depth=.48)=>{
  p.box(x,0,z+depth/2,width,h+.04,depth,A.metal,color,11);
  if(glow)p.face(0,x,0,z+depth+.009,width*.25,h-.04,accent)
 };
 if((id===222||id===225||id===210||id===234)&&level>2){
  // Half-bay chevrons across two storeys. Leave the sign clear.
  if(level===lot.levels-2&&side===lot.front)return;
  const cycle=level%4,j=cycle===0?0:cycle===1?1:cycle===2?2:1,dx=(cycle<2?1:-1)*.5*w;
  const start=(bay%2?1:-1)*(j*.5-.5)*w,end=start+(bay%2?1:-1)*dx;
  const col=id===222?teal:id===225?white:silver;
  const v=h*.5+.15;
  p.beam([start,-v,z+.29],[end,v,z+.29],id===225?.59:.36,.42,A.metal,col);
  if(id===225||id===222)p.beam([start,-v,z+.51],[end,v,z+.51],.095,.05,accent);
  if(edge&&id!==234)column(s*(w*.5-.27),.57,col,false,.52);
 }else if(id===227||id===228){
  if(level===(lot.link?.floor)&&side===lot.link.side)return;
  if(edge){
   const run=level>=(step??0);
   column(s*(w*.5-.38),run?.84:1.14,teal,true,.6);
   if(run&&side%2===0)column(s*(w*.5-1.19),.21,silver,false,.81)
  }
  if(level%4===3){
   p.box(0,h*.5-.23,z+.27,w,.47,.57,A.metal,cold,17);
   p.face(0,0,h*.5-.29,z+.568,w,.21,A.jade);
  }
 }else if(id===224||id===226){
  const face=id===224?0x89a4c0:0x873833;
  if(bay===0||bay===bays-1)column(s*(w*.5-.55),1.21,face,true,.48);
  if(id===224){
   for(const a of [-.25,0,.25])column(a*w,.13,silver,false,.5);
   if(level%8<2)p.box(0,.01,z+.16,w,1.68,.33,A.grille,ink,1);
  }else if(level%2){
   p.box(0,-h*.5+.37,z+.37,w,.74,.83,A.metal,0xb0b9c1,49);
   p.face(0,0,-h*.5+.5,z+.799,w-.07,.13,A.crimson);
  }
 }else if(id===201||id===221||id===232){
  const shell=id===201?0x4a5054:0xa1acb6;
  p.box(0,-h*.5+.31,z+.31,w,.65,.74,A.metal,shell,49);
  if(level%3===1)p.face(0,0,-h*.5+.42,z+.688,w,.066,id===201?A.white:accent);
  if(edge)column(s*(w*.5-1.01),.37,ink,false,.52);
 }else if(lot.style==='loft'){
  const w2=w/3;
  for(const c of [-w2,0,w2])p.box(c,-h*.5+.69,z+.2,w2*.81,.126,.42,A.stone,0xbfa78a,51);
  if(level%2===1&&bay%2===0){
   p.box(0,h*.5-.55,z+.23,1.28,.71,.49,A.metal,0xbac2c0);
   p.face(0,0,h*.5-.55,z+.482,.95,.57,A.grille);
  }
 }else if(lot.style==='civic'){
  column(-w*.5+.24,.55,white,false,.54);
  p.box(0,h*.5-.19,z+.27,w,.36,.56,A.stone,0xd0bb9f,49)
 }else if(lot.style==='works'&&level%2){
  const a=(bay+side)%2?1:-1;
  p.beam([-w/2,h*a*.5,z+.26],[w/2,-h*a*.5,z+.26],.34,.43,A.metal,ochre)
 }
}
function crown(kit:HarbourKit,{top,lot,roof}:Built){
 const {id,x,z,mark}=lot,s=(lot.setback??0)*2,w=lot.w-s,d=lot.d-s;
 if(![201,210,211,221,222,224,225,226,227,228,245].includes(id))return;
 const color=mark===0?teal:mark===7?white:ink;
 const glow=id===201?A.white:id===222?A.ice:id===224?A.white:A.jade+mark;
 const needle=id===225||id===222;
 const twin=id===227||id===228;
 const holders:Member[]=[];
 for(const side of [0,1,2,3] as const){
  const along=(side%2?d:w),reach=(side%2?w:d)*.5-1;
  const n=Math.ceil(along/4.85);
  for(let k=0;k<n;k++){
   const f=(k+.5)/n;
   const sweep=side===0?f:side===2?1-f:side===1?1:0;
   const h=id===225?6+12*sweep:id===222?4+6*Math.sin(f*Math.PI):twin?4.3+6.2*(id===227?1-sweep:sweep):
    id===224?4.6:id===226?6:id===221?5.72:2.75;
   const c=offset([x,roof+h*.5,z],side,(along-2)*(f-.5),0,reach);
   const bed=supportAt(top,c);
   const width=(along-2)/n-(side%2?.48:0);
   const fin=kit.member(id,'Crown fin',c,[width,h,.46],side,'metal',(p,b,h,l)=>{
    p.box(0,0,0,b-.13,h,l,A.satin,color);
    p.face(0,.063,0,.237,b-.361,h-.756,A.slat,cold);
    p.face(2,0,0,-.239,b-.327,h-.376,A.grille,ink);
    // Lantern housings taper inside the outline of the original guards.
    // Blades stand clear of the slats, catching alternating sun and shade.
    p.detail(1,()=>{
     const n=needle?3:twin?2:1;
     for(let j=0;j<n;j++){
      const u=-b*.5+.395+(b-.592)*(j+.5)/n;
      const lean=(needle?sweep-.5:twin?id===227?.42:-.42:0)*.426;
      p.beam([u-lean,.394-h/2,.278],[u+lean,h/2-.394,.347],.117,.361,A.satin,needle?white:cold);
      p.beam([u-lean,.394-h/2,.467],[u+lean,h/2-.394,.536],.046,.044,A.satin,silver)
     }
     p.box(0,h*.5-.041,0,b-.006,.088,.881,A.satin,silver);
     p.face(4,0,h*.5+.009,0,b-.34,.46,A.perforated,cold)
    });
    p.box(-b*.5+.18,0,.28,.34,h,.53,A.metal,needle?white:silver);
    p.face(0,-b*.5+.18,0,.551,.068,h-.07,glow);
    for(const k of [-1,1]){
     p.box(0,k*(h*.5-.22),0,b,.46,.84,A.metal,color);
     p.face(0,0,k*(h*.5-.22),.427,b-.04,.059,glow)
    }
    if(id===224||twin)p.face(0,0,0,.245,b*.066,h*.72,glow);
   },[bed]);
   holders.push(fin);
  }
 }
 if(needle){
  const tx=x+w*.27,tz=z-d*.15;
  let holder=supportAt(top,[tx,roof,tz]);
  for(let j=0;j<5;j++){
   const h=6.25,r=1.1-j*.18;
   holder=kit.member(id,'Spire stage',[tx,roof+(j+.5)*h,tz],[2*r,h,r*2],0,'metal',p=>{
    p.cylinder(0,0,0,r,h,A.metal,white,7,r-.18);
    p.cylinder(0,1,0,r+.05,.64,A.metal,ink,7);
    p.cylinder(0,1.32,0,r+.02,.16,glow,0xffffff,7);
    if(j===4)p.cylinder(0,2.79,0,.37,.66,A.crimson,0xffffff,7)
   },[holder]);
  }
 }
 if(id===224||id===221||id===245){
  // Antenna crown broken into individual spans. Each is held from below,
  // leaving the helipad and central approach completely unobstructed.
  for(const side of [0,1,2,3] as const){
   const along=side%2?d:w,reach=(side%2?w:d)/2-.91;
   const n=Math.ceil(along/8);
   const h=id===224?4.6:id===221?5.72:2.75;
   for(let i=0;i<n;i++){
    const c=offset([x,roof+h+.26,z],side,(i+.5-n*.5)*along/n,0,reach);
    kit.member(id,'Signal band',c,[along/n,.56,1.87],side,'metal',(p,b,h,d)=>{
     p.box(0,0,0,b,h,d,A.metal,ink);
     p.face(0,0,0,.943,b-.02,.34,glow);p.face(4,0,.291,.34,b-.1,.17,glow)
    },[supportAt(holders,c)],1,true);
   }
  }
 }
}
export function horizon(kit:HarbourKit,buildings:Built[]){
 for(const b of buildings)crown(kit,b);
 crossing(kit,buildings);
}

