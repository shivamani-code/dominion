import type {Lot} from './buildings.ts';
import type {Pen,Side,Point} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {design} from './elevations.ts';
import {face,steel,nickel,bronze,coal,porcelain,soot,pair,rolled,blueblack} from './sections.ts';

// Independent of the building generator's random stream. The entry system,
// seal depth in mm and service interval belong to an address, not a colour.
type Entry='gallery'|'ticket'|'marine'|'parcel'|'sterile'|'hotel'|'works'|'secure';
const hardware:Record<number,[Entry,number,number]>={
 201:['secure',76,4],202:['parcel',48,3],
 210:['gallery',102,6],211:['hotel',63,4],212:['hotel',43,3],213:['sterile',92,2],
 214:['marine',61,2],215:['works',84,3],216:['marine',116,4],217:['gallery',128,5],
 220:['parcel',83,4],221:['works',113,2],222:['ticket',74,6],223:['secure',108,3],
 224:['secure',65,5],225:['gallery',106,8],226:['ticket',89,4],
 227:['marine',66,3],228:['marine',97,5],229:['sterile',77,3],
 230:['gallery',121,4],231:['gallery',91,3],232:['sterile',101,4],
 233:['hotel',53,2],234:['works',96,4],
 240:['ticket',69,3],241:['parcel',51,5],242:['hotel',89,5],243:['secure',125,2],
 244:['works',114,5],245:['secure',68,2],246:['parcel',79,2],247:['works',136,3],248:['ticket',116,3]
};

// A bevelled recess around a real panel. Ring vertices run anticlockwise
// viewed from the street. The opening itself is left clear.
export function trimRing(p:Pen,x:number,y:number,z:number,w:number,h:number,b:number,d:number,metal:number){
 if(Math.min(w,h)<=b*2)return;
 const corners=(r:number,depth:number):Point[]=>[
  [x-w/2+r,y-h/2+r,depth],[x+w/2-r,y-h/2+r,depth],
  [x+w/2-r,y+h/2-r,depth],[x-w/2+r,y+h/2-r,depth]
 ];
 const a=corners(0,z),l=corners(.34*b,z+d),q=corners(b,z+.003);
 for(let i=0;i<4;i++){
  const j=(i+1)%4;
  face(p,a[i],a[j],l[j],l[i],A.satin,metal);
  face(p,l[i],l[j],q[j],q[i],A.satin,i===0?steel:soot)
 }
}
export function pull(p:Pen,x:number,y:number,z:number,length:number,tint:number){
 const r=length*.5;
 for(const s of pair){
  p.box(x,y+s*r,z+.046,.054,.069,.098,A.satin,tint,59);
  p.face(0,x,y+s*r,z+.098,.034,.043,A.satin,coal)
 }
 p.beam([x,y-r-.039,z+.077],[x,y+r+.039,z+.077],.042,.047,A.satin,tint);
 p.face(0,x,y,z+.103,.017,length*.84,A.satin,steel)
}
function louvers(p:Pen,x:number,y:number,z:number,w:number,h:number,n:number,tint:number){
 p.face(0,x,y,z+.004,w,h,A.perforated,soot);
 const pitch=h/n;
 for(let i=0;i<n;i++){
  const a=y-h/2+i*pitch;
  face(p,[x-w*.483,a,z+.056],[x+w*.483,a,z+.056],
   [x+w*.483,a+pitch*.73,z+.009],[x-w*.483,a+pitch*.73,z+.009],A.satin,tint)
 }
}
export function access(p:Pen,lot:Lot,w:number,h:number,k:number,z:number,street:boolean){
 const spec=hardware[lot.id];if(!spec||w<.59)return;
 const [purpose,mm]=spec,b=-h/2,trim=design[lot.id].trim,accent=design[lot.id].light;
 const mount=(k?-1:1)*(w/2-.153);
 p.detail(3,()=>{
  const lip=z+(street?.187:.108);
  // Pull runs up the pocketed door edge, never across the traverse lane.
  const length=purpose==='hotel'||purpose==='gallery'?1.138:purpose==='works'?.387:.686;
  pull(p,mount,b+1.145,lip,length,trim);
  if(k||!street)return;
  // House the existing intercom and operate entirely within its pier.
  const x=-.091,y=b+1.387;
  trimRing(p,x,y,z+.149,.292,.537,.028,.017,nickel);
  const industrial=purpose==='works'||purpose==='marine';
  const reach=mm*.001;
  p.box(x,y+.299,z+.102,.352,.053,.161+reach,A.satin,industrial?steel:trim,59);
  if(industrial){
   p.box(x,y-.417,z+.073,.379,.266,.139,A.satin,coal);
   louvers(p,x,y-.416,z+.144,.30,.182,4,nickel);
   for(const s of pair)p.box(x+s*.186,y,z+.104,.044,.57,.112,A.satin,trim);
  }else if(purpose==='secure'||purpose==='sterile'){
   const casing=purpose==='sterile'?porcelain:blueblack;
   rolled(p,x,y-.351,z+.084,.311,.127,.165,.039,A.satin,casing,2);
   p.face(0,x,y-.35,z+.17,.214,.077,A.satin,soot);
   p.face(0,x,y-.349,z+.175,.144,.017,accent);
   for(let j=0;j<3;j++)p.face(0,x+(j-1)*.052,y+.187,z+.158,.029,.018,A.satin,soot)
  }else if(purpose==='parcel'||purpose==='ticket'){
   p.box(x,y-.394,z+.079,.356,.22,.155,A.satin,trim);
   p.face(0,x,y-.367,z+.161,.266,.039,A.satin,soot);
   p.box(x,y-.455,z+.147,.303,.02,.166,A.satin,steel);
   p.face(4,x,y-.442,z+.186,.175,.065,A.satin,porcelain)
  }else{
   p.box(x,y-.41,z+.042,.258,.24,.087,A.satin,trim);
   for(let j=-2;j<=2;j++)p.face(0,x+.036*j,y-.41,z+.091,.014,.103+.047*(2-Math.abs(j)),A.satin,soot)
  }
 })
}

export function paneEdge(p:Pen,lot:Lot,side:Side,level:number,column:number,w:number,h:number,z:number,clear:boolean){
 const spec=hardware[lot.id];if(!spec||w<1.22||h<1.1)return;
 const [kind,mm,repeat]=spec,profile=design[lot.id],tint=profile.trim;
 const back=side===(lot.front+2)%4;
 const service=(level+column+side+lot.id)%repeat===0;
 const foot=-h/2,depth=mm*.001,ledge=foot+(clear?.424:.251);
 const x=w/2-.224;
 p.detail(3,()=>{
  if(clear){
   const n=Math.max(2,Math.ceil(w/2.14));
   const line=z*.36+.001;
   for(let j=0;j<n;j++){
    const cx=((j+.5)/n-.5)*(w-.1);
    trimRing(p,cx,-.04,line,(w-.1)/n-.067,h-.866,.033,.021,steel);
   }
  }else{
   // Gasket, raked drainage sill and a knife edge catching the sky.
   face(p,[-x,ledge,z+depth],[x,ledge,z+depth],[x,ledge+.064,z+.005],[-x,ledge+.064,z+.005],A.satin,tint);
   p.face(0,0,ledge-.018,z+depth,2*x,.036,A.satin,coal);
   p.face(0,0,ledge+.077,z+.004,2*x,.024,A.satin,soot);
   if(level<2||service){
    const rise=h-.69;
    for(const s of pair){
     p.face(0,x*s,.015,z+.009,.036,rise,A.satin,coal);
     p.face(0,(x-.026)*s,.015,z+.013,.014,rise,A.satin,tint)
    }
   }
  }
  if(!service)return;
  if(back||kind==='works'||kind==='sterile'){
   const run=Math.min(1.27,2*x-.16),y=h*.5-.495;
   p.box(0,y,z+.047,run,.293,.107,A.satin,blueblack,59);
   louvers(p,0,y,z+.104,run-.067,.229,kind==='sterile'?5:3,tint);
   for(const s of pair)p.face(0,s*(run*.5-.033),y,z+.159,.029,.256,A.satin,nickel)
  }else{
   const shoe=kind==='marine'?.273:.182;
   for(const s of pair){
    const a=(x-shoe*.61)*s;
    p.box(a,ledge+.083,z+.056,shoe,.178,.12,A.satin,tint,59);
    p.face(0,a,ledge+.071,z+.12,shoe*.69,.045,A.satin,soot)
   }
  }
 })
}

export function serviceDoor(p:Pen,x:number,y:number,z:number,w:number,h:number,slot:number){
 p.detail(3,()=>{
  trimRing(p,x,y,z,w,h,.077,.051,nickel);
  for(const s of pair)pull(p,x+s*.131,y-.204,z+.011,.47,steel);
  p.box(x,y+h*.5-.189,z+.04,.641,.165,.066,A.satin,coal);
  p.face(0,x,y+h*.5-.187,z+.078,.41,.047,A.jade+slot%8)
 })
}

export function compressor(p:Pen,x:number,y:number,z:number,r:number,n:number){
 // Stamped fan shroud and guards. The distant fan tile stays underneath.
 p.detail(3,()=>{
  for(let i=0;i<n;i++){
   const a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n;
   const tip=(theta:number,size:number,up:number):Point=>[x+Math.sin(theta)*size*r,y+up,z+Math.cos(theta)*size*r];
   face(p,tip(a,.89,.046),tip(a,1,.011),tip(b,1,.011),tip(b,.89,.046),A.satin,nickel);
   if(i%2===0){
    face(p,tip(a,.211,.029),tip(a-.237,.84,.016),tip(b+.025,.82,.034),tip(b+.224,.197,.03),A.satin,blueblack)
   }
  }
  p.cylinder(x,y+.05,z,.157*r,.097,A.satin,steel,8);
  for(const s of pair)p.beam([x-r*.694,y+.076,z+s*r*.694],[x+r*.694,y+.076,z-s*r*.694],.025,.034,A.satin,steel)
 })
}
export function solarService(p:Pen,w:number,d:number){
 p.detail(3,()=>{
  for(const s of pair){
   p.box(s*(w/2-.032),.286,0,.044,.054,d,A.satin,nickel);
   p.box(0,.286,s*(d/2-.029),w,.041,.046,A.satin,nickel);
  }
  p.box(0,-.036,0,.623,.203,.493,A.satin,coal);
  for(const s of pair){
   p.beam([s*.232,-.093,0],[s*2.09,-.108,.081],.051,.054,A.satin,steel);
   p.box(s*.344,-.073,.064,.144,.125,.207,A.satin,bronze)
  }
 })
}
