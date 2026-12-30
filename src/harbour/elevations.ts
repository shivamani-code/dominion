import type {Pen,Point,Side} from './kit.ts';
import type {Lot} from './buildings.ts';
import {Tile as A} from './atlas.ts';
import {face,steel,coal,blueblack,bronze,nickel,pair} from './sections.ts';

// Street, return, back, then opposite return. Bays are measured between
// the actual expansion joints, including short bays next to a doorway.
type Bay='lantern'|'fin'|'oriel'|'loggia'|'pleat'|'arch'|'forge'|'ribbon'|'screen'|'keel'|'terrace'|'tracery'|'stack'|'shutter';
type Cap='steps'|'sail'|'gable'|'monitor'|'ring'|'scoop'|'cowl'|'fork'|'prow'|'comb'|'wave'|'visor';
type Scheme={
 street:Bay,flank:Bay,back:Bay,return:Bay,cap:Cap,
 channels:number,storeys:number,depth:number,trim:number,light:number
};
function parcel(street:Bay,flank:Bay,back:Bay,end:Bay,cap:Cap,
 channels:number,storeys:number,depth:number,trim:number,light:number):Scheme{
 return {street,flank,back,return:end,cap,channels,storeys,depth,trim,light}
}
const champagne=0xb39870,zinc=0x788388,ivory=0xc9c6bb,gunmetal=0x454e52,clay=0xa96042,copper=0x906745;
export const design:Record<number,Scheme>={
 // Hikari and the food market.
 201:parcel('loggia','lantern','fin','ribbon','ring',4,3,.48,champagne,A.white),
 202:parcel('arch','shutter','forge','terrace','monitor',3,2,.52,copper,A.gold),
 // West archive, garden complex, workshops, sea wall, chapel.
 210:parcel('tracery','fin','screen','tracery','steps',3,4,.49,ivory,A.white),
 211:parcel('lantern','loggia','fin','terrace','sail',3,2,.33,champagne,A.gold),
 212:parcel('pleat','arch','oriel','shutter','gable',2,3,.35,copper,A.gold),
 213:parcel('ribbon','keel','fin','screen','wave',4,2,.47,ivory,A.jade),
 214:parcel('forge','oriel','shutter','forge','visor',2,2,.43,zinc,A.gold),
 215:parcel('screen','stack','forge','fin','comb',5,3,.38,gunmetal,A.chartreuse),
 216:parcel('keel','ribbon','screen','pleat','prow',3,4,.61,nickel,A.ice),
 217:parcel('tracery','arch','tracery','arch','fork',3,2,.46,ivory,A.gold),
 // The north road. Each of the two Tidal towers faces the link differently.
 220:parcel('stack','forge','shutter','ribbon','steps',2,3,.43,zinc,A.flame),
 221:parcel('pleat','fin','forge','keel','comb',5,4,.56,clay,A.flame),
 222:parcel('lantern','ribbon','pleat','loggia','wave',3,3,.38,champagne,A.jade),
 223:parcel('fin','lantern','screen','stack','cowl',4,5,.29,bronze,A.gold),
 224:parcel('ribbon','keel','fin','screen','scoop',4,7,.36,nickel,A.ice),
 225:parcel('fin','tracery','keel','stack','fork',3,6,.47,ivory,A.white),
 226:parcel('stack','ribbon','screen','forge','visor',2,4,.41,clay,A.flame),
 227:parcel('keel','oriel','pleat','screen','sail',5,3,.42,0x69949d,A.jade),
 228:parcel('pleat','ribbon','tracery','keel','prow',3,5,.56,steel,A.ice),
 // Botanical Institute, the gallery wings, lab, dining hall, instrument works.
 229:parcel('arch','terrace','screen','fin','sail',4,3,.6,0x719388,A.jade),
 230:parcel('fin','screen','tracery','oriel','cowl',5,2,.5,ivory,A.white),
 231:parcel('oriel','tracery','fin','screen','scoop',2,3,.43,copper,A.gold),
 232:parcel('keel','pleat','shutter','stack','ring',4,2,.54,nickel,A.ice),
 233:parcel('terrace','lantern','forge','shutter','wave',2,2,.48,clay,A.gold),
 234:parcel('screen','forge','pleat','stack','monitor',3,4,.38,champagne,A.white),
 // South interchange, cinema, customs and freight.
 240:parcel('lantern','screen','shutter','stack','steps',3,2,.58,bronze,A.flame),
 241:parcel('loggia','pleat','forge','fin','visor',4,2,.44,champagne,A.white),
 242:parcel('fin','oriel','screen','lantern','gable',3,3,.28,copper,A.gold),
 243:parcel('stack','shutter','forge','screen','comb',3,2,.42,zinc,A.ice),
 244:parcel('arch','shutter','tracery','oriel','gable',3,3,.43,clay,A.gold),
 245:parcel('screen','keel','fin','stack','fork',5,4,.5,nickel,A.white),
 246:parcel('pleat','terrace','forge','arch','monitor',3,2,.45,0x638f8c,A.jade),
 247:parcel('forge','stack','screen','forge','scoop',4,2,.59,clay,A.flame),
 248:parcel('ribbon','lantern','keel','screen','prow',2,3,.55,ivory,A.ice)
};

const sideBay=(s:Scheme,relative:number)=>relative===0?s.street:relative===1?s.flank:relative===2?s.back:s.return;

// Thin folded extrusions use the two returns and cut face only. Nothing
// here owns a second collision box or creates another material batch.
function blade(p:Pen,x:number,y:number,z:number,h:number,d:number,width:number,skew:number,tint:number){
 const l=x-width*.5,r=x+width*.5,b=y-h*.5,t=y+h*.5;
 const a:Point=[l,b,z],c:Point=[r,b,z],e:Point=[x+skew-width*.26,b,z+d],g:Point=[x+skew+width*.26,b,z+d];
 const high=(v:Point):Point=>[v[0],t,v[2]];
 face(p,a,e,high(e),high(a),A.satin,blueblack);
 face(p,e,g,high(g),high(e),A.satin,tint);
 face(p,g,c,high(c),high(g),A.satin,steel);
 face(p,high(e),high(g),high(c),high(a),A.satin,nickel);
 face(p,a,c,g,e,A.satin,coal)
}
function hood(p:Pen,x:number,y:number,z:number,w:number,d:number,fall:number,tint:number){
 const l=x-w/2,r=x+w/2,f=z+d;
 const a:Point=[l,y,z],b:Point=[r,y,z],c:Point=[r,y-fall,f],e:Point=[l,y-fall,f];
 const base=(v:Point):Point=>[v[0],v[1]-.104,v[2]];
 face(p,e,c,b,a,A.seam,tint);face(p,base(a),base(b),base(c),base(e),A.satin,coal);
 face(p,base(e),base(c),c,e,A.satin,tint);
 face(p,a,base(a),base(e),e,A.satin,steel);face(p,c,base(c),base(b),b,A.satin,steel)
}
function frame(p:Pen,x:number,y:number,z:number,w:number,h:number,depth:number,tint:number,round:boolean){
 const left=x-w*.5,right=x+w*.5,b=y-h*.5,t=y+h*.5;
 const r=Math.min(w*.36,h*.32),yh=round?t-r:t-.191;
 const a=round?r:.191;
 const points:Point[]=[[left,b,z],[left,yh,z],[left+a*.27,yh+a*.668,z],[left+a,yh+a,z],
  [right-a,yh+a,z],[right-a*.27,yh+a*.668,z],[right,yh,z],[right,b,z]];
 for(let j=1;j<points.length;j++){
  const u=points[j-1],v=points[j];
  const port=(pt:Point,delta:number):Point=>[pt[0],pt[1],pt[2]+delta];
  face(p,u,v,port(v,depth),port(u,depth),A.satin,steel);
  p.beam(port(u,depth),port(v,depth),.117,.102,A.satin,tint)
 }
}
export function wallDetails(p:Pen,lot:Lot,side:Side,level:number,bay:number,panels:number,w:number,h:number,z:number,part:number,clear:boolean){
 const s=design[lot.id];if(!s||w<1.11)return;
 const rel=(side-lot.front+4)%4,kind=sideBay(s,rel);
 const {channels,storeys,trim}=s;
 const top=h*.5,low=-top;
 const corner=bay===0||bay===panels-1;
 const service=rel===2;
 const rhythm=level%storeys,major=rhythm===storeys-1;
 const d=s.depth*(service?.72:1),a=w*.5,reverse=(bay+side+part)%2?-1:1;
 const n=Math.max(1,Math.min(channels,Math.floor(w/1.29)));
 const pitch=(w-.34)/n;
 if(!level){
  // On the service elevations use the actual solid panels between doors.
  // The clear panes elsewhere keep an uninterrupted view of the interior.
  if(!clear&&service){
   p.detail(2,()=>{
    p.box(0,top-.391,z+.128,w-.581,.609,.249,A.satin,blueblack,59);
    p.face(0,0,top-.389,z+.259,w-.711,.434,A.slat,zinc);
    p.face(0,a-.353,low+1.718,z+.038,.279,.533,A.seal);
    p.box(a-.342,0,z+.097,.088,h,.146,A.satin,trim,11);
    p.box(0,low+.129,z+.067,w-.072,.254,.142,A.satin,steel,27)
   })
  }else if(rel!==0||lot.noShop){
   p.detail(2,()=>{
    hood(p,0,top-.078,z,w-.176,.331,.081,trim);
    if(w>2.9)p.face(5,0,top-.257,z+.263,w*.366,.058,s.light)
   })
  }
  if(clear&&kind==='lantern')p.face(0,0,top-.184,z+.181,w*.74,.116,A.perforated,steel);
  return
 }
 // Metal around the sightline of an accessible upper-floor window.
 // Leave existing door panels, mechanical galleries and advertisements clear.
 if(clear)return;
 const faceDepth=lot.style==='hotel'&&!rel&&level%2?.135:d;
 if(level===lot.levels-2&&rel===0&&lot.levels>=5)return;
 const lower=level<4,topFloor=level===lot.levels-1;
 const accent=lower||topFloor||major;
 const sideSign=part?1:bay===0?-1:1;
 const serviceBand=service&&(level===1||major&&level>3);
 if(serviceBand&&kind!=='arch'&&kind!=='tracery'&&kind!=='loggia'){
  const y=top-.526;
  p.detail(1,()=>{
   p.box(0,y,z+.122,w-.12,.831,.246,A.satin,coal,59);
   p.face(0,0,y,z+.251,w-.251,.65,A.slat,steel);
   for(let i=0;i<n;i++)p.box(-a+.17+pitch*(i+.5),y,z+.283,.081,.825,.122,A.satin,trim,11);
   p.face(0,w*.24,y+.263,z+.261,w*.21,.04,s.light)
  })
 }
 if(kind==='fin'){
  if(!accent&&!corner)return;
  p.detail(lower?2:1,()=>{
   const lean=reverse*d*.274;
   for(let j=0;j<n;j++){
    const x=-a+.17+pitch*(j+.5);
    blade(p,x,0,z,h-.082,faceDepth*(.74+.25*Math.sin((level+j)*.784)),.185,lean,trim)
   }
  })
 }else if(kind==='tracery'){
  if(!major&&!lower&&!topFloor)return;
  const u=w*.366;
  p.detail(1,()=>{
   for(const t of pair)p.beam([u*t,low+.21,z+.207],[0,top-.224,z+.207],.16,.279,A.satin,trim);
   p.box(0,low+.233,z+.138,w-.079,.222,.301,A.satin,blueblack,59);
   p.face(0,0,low+.238,z+.297,w*.698,.059,A.satin,nickel)
  })
 }else if(kind==='arch'||kind==='oriel'){
  if(!accent)return;
  const bow=kind==='oriel';
  const q=w>6.54&&!bow?2:1;
  p.detail(1,()=>{
   for(let i=0;i<q;i++){
    const x=w*((i+.5)/q-.5),l=w/q-.489;
    frame(p,x,.008,z+.04,l,h-.451,faceDepth,trim,!bow);
    hood(p,x,low+.315,z,l+.131,faceDepth+.119,.015,bronze)
   }
  })
 }else if(kind==='forge'){
  if(!accent)return;
  p.detail(1,()=>{
   const f=top-.316;
   p.box(0,f,z+.078,w-.157,.319,.29,A.satin,blueblack,59);
   for(const k of pair){
    const x=k*(a-.527);
    p.beam([x,top-.52,z+.172],[x-k*.591,top-.52,z+.176],part?.166:.131,.281,A.satin,trim);
    p.beam([x,top-1.083,z+.076],[x-k*.591,top-.52,z+.217],.144,.187,A.satin,trim)
   }
   p.face(0,0,f,z+.231,w*.535,.107,A.hazard)
  })
 }else if(kind==='lantern'||kind==='loggia'){
  if(!accent&&!lower)return;
  const line=top-(kind==='lantern'?.474:.183);
  p.detail(1,()=>{
   hood(p,0,line,z,w-.063,faceDepth+.049,.047,trim);
   p.face(5,0,line-.151,z+.257,w*.526,.069,s.light);
   for(const k of pair)blade(p,k*(a-.236),-.094,z,h-.327,.26,.138,-k*.076,steel);
   if(kind==='loggia'){
    p.box(0,low+.587,z+.174,w-.23,.398,.36,A.satin,blueblack,59);
    p.face(0,0,low+.603,z+.362,w-.48,.179,A.frit,trim);
    p.box(0,low+1.053,z+.325,w-.279,.087,.117,A.satin,trim,57);
    for(const t of pair)p.box(t*w*.34,low+.891,z+.316,.059,.321,.088,A.satin,nickel)
   }
  })
 }else if(kind==='pleat'||kind==='shutter'){
  if(!accent)return;
  p.detail(1,()=>{
   for(let j=0;j<n;j++){
    const l=-a+.185+j*pitch,dir=kind==='shutter'?1:(j%2?1:-1)*reverse;
    const x=l+pitch*.5;
    if(kind==='shutter'){
     p.box(x,0,z+.062,pitch*.413,h-.541,.201,A.satin,trim,11);
     p.face(0,x,0,z+.171,pitch*.382,h-.637,A.slat,steel)
    }else{
     const x0=x-dir*pitch*.283,x1=x+dir*pitch*.145;
     const u:Point=[x0,low+.064,z+.051],v:Point=[x1,low+.064,z+faceDepth];
     const lft=dir>0?u:v,rgt=dir>0?v:u;
     face(p,lft,rgt,[rgt[0],top-.087,rgt[2]],[lft[0],top-.087,lft[2]],A.frit,trim);
     p.box(x1,0,z+faceDepth,.069,h-.11,.091,A.satin,nickel,11)
    }
   }
  })
 }else if(kind==='screen'){
  if(!corner&&!accent)return;
  const x=sideSign*(a-.386);
  p.box(x,0,z+.147,.494,h,.31,A.satin,blueblack,11);
  p.face(0,x,0,z+.315,.338,h-.173,A.perforated,trim);
  if(major)p.face(0,x,top-.411,z+.323,.263,.041,s.light)
 }else if(kind==='ribbon'||kind==='terrace'){
  if(!accent)return;
  const brim=kind==='terrace'?faceDepth+.195:faceDepth;
  p.box(0,top-.419,z+brim*.5,w-.014,.36,brim,A.satin,coal,59);
  p.face(0,0,top-.427,z+brim+.006,w-.086,.224,A.satin,trim);
  p.detail(2,()=>{
   p.box(0,top-.626,z+brim*.801,w-.142,.078,brim*.384,A.satin,steel);
   if(major||lower)p.face(5,0,top-.677,z+brim*.785,w*.757,.043,s.light)
  })
 }else if(kind==='keel'){
  if(!corner&&!major)return;
  const u=sideSign*(a-.671),bend=Math.sin((level+bay)*Math.PI/storeys),v=Math.sin((level+1+bay)*Math.PI/storeys);
  const axis=(x:number,y:number,dz:number):Point=>[u+x*.266,y,z+dz];
  p.beam(axis(bend,low-.15,d*.48),axis(v,top+.15,d*.48),.273,d,A.satin,trim);
  p.detail(1,()=>p.beam(axis(bend,low-.15,d+.012),axis(v,top+.15,d+.012),.062,.059,A.satin,blueblack))
 }else if(kind==='stack'){
  if(!accent)return;
  p.detail(1,()=>{
   const x=w*.218*reverse;
   p.box(x,.073,z+.143,w*.375,h-.641,.298,A.satin,trim,59);
   p.face(0,x,.044,z+.301,w*.375-.175,h-.827,A.slat,coal);
   p.box(x,low+.274,z+.186,w*.375+.06,.159,.468,A.satin,steel,59)
  })
 }
}


export function portalDetail(p:Pen,lot:Lot,side:Side,w:number,h:number,z:number){
 const s=design[lot.id];if(!s)return;
 const main=lot.front===side;
 const style=sideBay(s,(side-lot.front+4)%4);
 const loft=style==='forge'||style==='stack'||style==='shutter';
 const garden=style==='arch'||style==='tracery'||style==='terrace';
 const tech=style==='keel'||style==='ribbon'||style==='lantern';
 const depth=main?.211:.115;
 // At the lintel only. The opening underneath keeps its original width.
 p.box(0,.071,z+depth*.5,w-.068,.286,depth,A.satin,blueblack,59);
 const n=loft?3:garden?5:tech?2:1;
 for(let j=0;j<n;j++){
  const x=w*((j+.5)/n-.5);
  if(garden){
   hood(p,x,.158,z+.022,w/n-.035,depth+.163,.132,s.trim)
  }else{
   p.face(0,x,.052,z+depth+.008,w/n-.091,.189,loft?A.slat:tech?A.frit:A.perforated,s.trim)
  }
 }
 if(main){
  p.detail(2,()=>{
   for(const k of pair){
    const edge=k*(w/2-.175);
    p.box(edge,.04,z+.117,.131,h-.102,.311,A.satin,s.trim,59);
    p.face(0,edge,.045,z+.28,.063,.189,s.light)
   }
   if(loft)p.face(0,0,.059,z+depth+.022,w*.238,.161,A.hazard);
   if(tech)p.face(0,0,.021,z+depth+.021,w*.679,.053,s.light)
  })
 }
}
export function roofSurface(p:Pen,w:number,d:number,h:number,lot:Lot,level:number){
 if(w<1.03||d<1.03)return;
 const s=design[lot.id],y=h*.5+.009;
 if(!s)return;
 const terrace=level+1!==lot.levels;
 // Scuppers run around the outside, never across a flight opening.
 const cut=lot.step&&level>=lot.step?(lot.setback??0):0;
 const dx=lot.w*.5-cut,dz=lot.d*.5-cut;
 const wood=lot.style==='loft'||lot.style==='hotel'||lot.id===229;
 const tint=wood?0x947863:lot.style==='lab'?0x93a4a9:0x747a7c;
 const technical=lot.style==='works'||s.back==='forge';
 p.face(4,0,y,0,w-.116,d-.116,wood?A.cedar:technical?A.grate:terrace?A.decking:A.seam,tint);
 p.detail(1,()=>{
  for(const k of pair){
   const endX=k*(p.x-lot.x)+w/2,endZ=k*(p.z-lot.z)+d/2;
   if(endX>dx-.013)p.face(4,k*(w*.5-.443),y+.003,0,.211,d-.144,A.grate,steel);
   if(endZ>dz-.013)p.face(4,0,y+.005,k*(d*.5-.443),w-.146,.198,A.grate,steel)
  }
  if(lot.pad||w<2.91||d<2.9)return;
  if(technical){
   p.face(4,w*.274,y+.007,0,.341,d-.362,A.slat,coal);
   p.face(4,w*.274-.219,y+.007,0,.039,d-.47,A.satin,s.trim)
  }else if(terrace){
   for(const k of pair)p.face(4,0,y+.009,k*(d*.5-.826),w-.898,.062,A.satin,s.trim)
  }else{
   p.face(4,-.319*w,y+.007,d*.246,.641,.673,A.satin,nickel);
   p.face(4,-.319*w,y+.009,d*.246,.56,.594,A.perforated,blueblack)
  }
 })
}
