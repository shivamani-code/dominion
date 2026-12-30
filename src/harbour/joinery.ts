import {Pen,type Point,type Side} from './kit.ts';
import {harbourPolish} from './polish.ts';
import {address} from './ward-finish.ts';
import type {Lot} from './buildings.ts';
import {face,bronze,steel,blueblack,coal,nickel,pair} from './sections.ts';
import {Tile as A} from './atlas.ts';

// Anodised reveals and shop hardware live in the wall's own batch slice.
// All measurements are relative to the existing opening, never a second
// wall drawn in front of a doorway.
const amber=0xb49a76,brushed=0x958e80,ceramic=0xb4bab8;
const alloy=(style:Lot['style'])=>style==='hotel'||style==='loft'?amber:
 style==='works'?steel:style==='civic'||style==='lab'?ceramic:brushed;

export function jamb(p:Pen,w:number,h:number,z:number,k:number,lot:Lot,street:boolean){
 const s=k?-1:1,l=w*.5,b=-h*.5,x=s*(l-.153);
 const anodised=alloy(lot.style),light=lot.style==='loft'?A.gold:A.white;
 const out=z+(street?.178:.098);
 // The brushed tread wraps the toe of each post and stops at the opening.
 p.box(x,0,z+.032,.286,h,.062,A.satin,coal,11);
 p.box(x-s*.034,0,out-.062,.191,h,.134,A.satin,anodised,11);
 p.face(0,x-s*.063,.024,out+.009,.024,h-.49,A.satin,nickel);
 if(!street)return;
 p.detail(2,()=>{
  p.box(0,b+.211,z+.091,w-.022,.422,.19,A.precast,steel,27);
  p.box(0,b+.453,z+.109,w-.041,.055,.176,A.satin,anodised,27);
  p.box(0,h/2-.383,z+.139,w-.013,.702,.286,A.satin,blueblack,43);
  p.face(5,0,h/2-.738,z+.15,w-.156,.063,light);
  const q=-s*.091;
  p.face(0,q,b+1.926,z+.006,Math.max(.187,w-.526),1.793,A.perforated,blueblack);
  if(!k){
   // Small intercom, speaker slot and status lamp on one pier only.
   p.box(q,b+1.387,z+.077,.269,.514,.142,A.satin,steel,59);
   p.face(0,q,b+1.424,z+.152,.207,.247,A.way);
   p.face(0,q,b+1.245,z+.152,.164,.025,A.jade)
  }else{
   if(harbourPolish)address(p,lot,q,b+1.747,z+.009,w);
   else p.face(0,q,b+1.906,z+.022,Math.min(.463,w-.387),.932,lot.style==='works'?A.hazard:A.district)
  }
 })
}

// Angled steel lining, a sunken kick plate and a chamfered head above the
// glass. The casing stands proud of the glazing by 190 to 240 mm.
export function reveal(p:Pen,w:number,h:number,d:number,variant:number,trade:boolean){
 const x=w/2,b=-h/2,t=h/2,z=d*.5;
 const trim=variant%4===0?amber:variant%4===1?nickel:steel;
 const out=z+(trade?.167:.107);
 p.detail(2,()=>{
  for(const s of pair){
   const a=s*(x-.071),c=s*(x-.143);
   const v:Point=[a,b+.365,d*.168],o:Point=[c,b+.365,out];
   const u:Point=[a,t-.421,d*.168],q:Point=[c,t-.421,out];
   if(s===1)face(p,o,v,u,q,A.satin,trim);
   else face(p,v,o,q,u,A.satin,trim);
   p.box(c,0,out-.059,.093,h-.044,.151,A.satin,blueblack,11);
   p.face(0,c+.024*s,0,out+.021,.021,h-.068,A.satin,trim)
  }
  const a=x-.125;
  face(p,[-a,t-.451,d*.1],[a,t-.451,d*.1],[a,t-.307,out],[-a,t-.307,out],A.satin,steel);
  face(p,[-a,b+.298,out],[a,b+.298,out],[a,b+.398,d*.16],[-a,b+.398,d*.16],A.satin,trim);
  p.box(0,b+.214,out-.096,w-.198,.179,.191,A.satin,coal,11);
  p.face(0,0,b+.202,out+.006,w-.303,.101,A.slat,steel);
  p.box(0,t-.173,out-.114,w-.041,.298,.229,A.satin,blueblack,59);
  if(trade){
   p.face(5,0,t-.331,out-.078,w-.494,.047,variant%4===1?A.ice:A.white);
   for(const s of pair)p.face(0,s*(x-.313),t-.175,out+.004,.176,.025,A.satin,nickel)
  }
 })
}

// Corners are a matched pair of 45 degree returns. Adjacent slab pieces
// meet on the diagonal, so destruction can remove any individual quarter
// of a floor without leaving a decorative ring in midair.
const curve=[0,Math.PI/8,Math.PI/4].map(t=>[Math.sin(t),Math.cos(t)]);
type Profile=readonly [number,number,number];
function cornice(p:Pen,w:number,h:number,left:boolean,right:boolean,style:Lot['style'],ink:number,roof:boolean){
 const lip=style==='works'?.225:roof?.367:.324;
 const trim=alloy(style),r=.363;
 const l=-w*.5+(left?r:0),u=w*.5-(right?r:0),t=h*.5;
 const shape:Profile[]=[
  [-.015,-t+.012,coal],[lip-.057,-t+.012,coal],[lip,-t+.073,trim],
  [lip,t-.078,blueblack],[lip-.038,t-.018,trim],[-.015,t-.018,steel]
 ];
 // Increasing angle follows the building perimeter from local left to right.
 function run(a:number,b:number,la:number,lb:number){
  const vertex=(x:number,k:number,v:Profile):Point=>[
   x+Math.sign(k)*(r+v[0])*curve[Math.abs(k)][0],v[1],-r+(r+v[0])*curve[Math.abs(k)][1]];
  let c=vertex(a,la,shape[0]),d=vertex(b,lb,shape[0]);
  for(let i=1;i<shape.length;i++){
   const e=vertex(a,la,shape[i]),f=vertex(b,lb,shape[i]);
   face(p,c,d,f,e,A.satin,shape[i][2]);c=e;d=f
  }
 }
 run(l,u,0,0);
 if(left){run(l,l,-2,-1);run(l,l,-1,0)}
 if(right){run(u,u,0,1);run(u,u,1,2)}
 if(u-l<.61)return;
 p.detail(2,()=>{
  const span=u-l;
  p.face(0,(l+u)*.5,0,lip+.009,span-.094,.083,A.slat,steel);
  for(const s of pair){
   const x=s<0?l+.084:u-.084;
   p.box(x,0,lip-.029,.072,h-.069,.116,A.satin,trim,11);
   if(roof||left||right)p.face(5,x-s*.131,-t+.005,.107,.195,.056,ink)
  }
 })
}

export function perimeter(p:Pen,lot:Lot,level:number,roof:boolean,b:number,h:number,d:number){
 // Podium, transfer terraces and crowns punctuate the silhouette. Leave
 // long calm stretches of curtain wall between the mechanical floors.
 const industrial=lot.style==='works';
 if(!roof&&level!==0&&!(level===2&&lot.levels>=6)&&!(level>4&&level%8===5&&lot.levels-level>2))return;
 const retreat=lot.step&&level>=lot.step?(lot.setback??0):0;
 const x=p.x-lot.x,z=p.z-lot.z;
 const w=lot.w*.5-retreat,l=lot.d*.5-retreat;
 const left=x-b/2<-w+.01,right=x+b/2>w-.01,front=z+d/2>l-.01,back=z-d/2<-l+.01;
 const ink=industrial?A.gold:lot.mark%3?A.white:A.ice;
 const side=(index:Side,px:number,pz:number,span:number,a:boolean,c:boolean)=>{
  if(span<.795)return;
  cornice(new Pen(p.batch,[px,p.y,pz],index),span,h,a,c,lot.style,ink,roof)
 };
 if(front)side(0,p.x,p.z+d/2,b,left,right);
 if(right)side(1,p.x+b/2,p.z,d,front,back);
 if(back)side(2,p.x,p.z-d/2,b,right,left);
 if(left)side(3,p.x-b/2,p.z,d,back,front)
}


// A vertical quadrant is split between the two retained faces meeting at
// each corner. The stepped seam covers differences in the old reveal depths.
export function jacketReturn(p:Pen,w:number,h:number,s:number,warm:boolean,top:boolean){
 const trim=warm?bronze:nickel;
 const point=(j:number,y:number,r:number):Point=>[
  s*(w/2+.017-.174+r*curve[j][0]),y,-.399+r*curve[j][1]];
 const cover=(r:number,y0:number,y1:number,c:number,tile:number)=>{
  for(let j=0;j<2;j++){
   const a=s>0?j:j+1,b=s>0?j+1:j;
   face(p,point(a,y0,r),point(b,y0,r),point(b,y1,r),point(a,y1,r),tile,c)
  }
 };
 const t=h*.5;
 cover(.721,-t,t,blueblack,A.satin);
 cover(.734,t-.239,t-.056,top?nickel:trim,A.satin);
 p.detail(2,()=>{
  cover(.736,-t+.072,-t+.134,steel,A.satin);
  p.box(s*(w*.5-.157),0,.301,.049,h-.179,.064,A.satin,trim,11);
  p.face(0,s*(w*.5-.151),-.393,.342,.019,h*.436,A.satin,nickel)
 })
}

// Guardrails at street-facing hotels are open above a solid acoustic apron.
// The original rail collider and the complete walkable deck stay in place.
export function loggiaRail(p:Pen,w:number,h:number,d:number){
 p.box(0,-h*.5+.216,0,w,.432,d,A.satin,blueblack);
 for(const s of pair){
  p.face(s<0?2:0,0,-h*.5+.225,s*(d*.5+.006),w-.135,.232,A.frit,steel);
  p.box(s*(w/2-.067),0,0,.131,h,d,A.satin,steel)
 }
 p.box(0,h*.5-.061,0,w,.122,d,A.satin,bronze);
 p.box(0,h*.5-.118,0,w-.223,.044,d+.014,A.satin,nickel);
 const n=Math.max(2,Math.round(w/1.62));
 for(let i=1;i<n;i++){
  const x=w*(i/n-.5);
  p.box(x,.147,0,.078,.722,.118,A.satin,steel)
 }
 p.detail(2,()=>{
  for(const y of [-.041,.121,.286])p.box(0,y,0,w,.023,.036,A.satin,nickel);
  p.face(0,0,-h*.5+.363,d*.5+.008,w-.414,.023,A.gold)
 })
}

// A cast bracket, narrow shadow joint and warm metal end cap break the
// scale of an uninterrupted upper parapet without adding a roof obstacle.
export function parapet(p:Pen,w:number,h:number,d:number,style:Lot['style'],roof:boolean){
 const trim=alloy(style);
 p.box(0,0,0,w,h,d,A.precast,style==='loft'?0x817870:steel);
 p.box(0,h*.5-.032,0,w,.093,d+.091,A.satin,blueblack);
 p.face(4,0,h*.5+.022,0,w-.102,d+.047,A.satin,nickel);
 p.face(2,0,-.011,-d*.5-.006,w-.118,.268,A.slat,coal);
 if(w<.81)return;
 p.detail(2,()=>{
  const count=Math.ceil(w/2.94);
  for(let i=0;i<count;i++){
   const x=-w/2+(i+.5)*w/count;
   p.box(x,0,0,.105,h+.048,d+.114,A.satin,trim);
   if(!roof)p.face(2,x,-.116,-d*.5-.062,.071,.071,A.white)
  }
 })
}
