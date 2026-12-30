import {face as leafFace} from './sections.ts';
import type {Lot} from './buildings.ts';
import type {Pen,Point,Side} from './kit.ts';
import {randomUnit,Tile as A} from './atlas.ts';

const ceramic=0xe7e5d8,aluminium=0xafc2cc,graphite=0x25313e,basalt=0x131f28,copper=0xbd834a;
const both=[-1,1] as const;

// Geometry here is authored directly into a section's original interval.
// Detachment, repair, clearances and aiming all retain their original IDs.
function contour(w:number,d:number,r:number,y:number,z:number){
 const result:Point[]=[];
 for(let k=0;k<4;k++){
  const cx=k<2?w/2-r:-w/2+r,cz=z+(k===0||k===3?d/2-r:r-d/2);
  for(let j=0;j<=3;j++){
   const a=(k+j/3)*Math.PI*.5;
   result.push([cx+Math.sin(a)*r,y,cz+Math.cos(a)*r])
  }
 }
 return result
}
export function lip(p:Pen,w:number,d:number,h:number,y:number,z:number,color:number,accent:number){
 const r=Math.min(d*.43,w*.19),cut=Math.min(.056,h*.19);
 const a=contour(w-cut*2,d-cut*2,r-cut,y-h/2,z);
 const b=contour(w,d,r,y-h/2+cut,z),c=contour(w,d,r,y+h/2-cut,z);
 const e=contour(w-cut*2,d-cut*2,r-cut,y+h/2,z);
 p.taper(a,b,accent);p.taper(b,c,A.metal,color);p.taper(c,e,A.metal,aluminium);
 const top=e.map(v=>[0,v[1],z] as Point),low=a.map(v=>[0,v[1],z] as Point);
 p.taper(e,top,A.roof,color);p.taper(low,a,A.metal,graphite)
}

// A planted sill in cross-section. Pendulous leaves use narrow bent
// geometry so gaps cast fine shadows on the cladding behind them.
export function planting(p:Pen,c:Point,w:number,seed:number,autumn=false){
 const [x,y,z]=c,r=randomUnit(seed);
 const leaves=autumn?[0x944428,0xc97838,0x843a2e,0xb75329]:[0x386448,0x78964b,0x427554,0x98ad68];
 p.box(x,y,z,w,.298,.48,A.satin,graphite);
 p.box(x,y+.119,z,w+.036,.074,.518,A.satin,copper);
 p.face(4,x,y+.159,z,w-.04,.44,A.stone,0x312923);
 // Two folded facets per leaf. Keep roots above the soil and clear of the rim.
 const n=Math.min(18,Math.ceil(w*3));
 for(let j=0;j<n;j++){
  const u=x+w*((j+.5)/n-.5),phase=r()*6.283,scale=.68+r()*.45;
  for(let k=0;k<8;k++){
   const angle=phase+2.4*k,dx=Math.cos(angle),dz=Math.sin(angle);
   const reach=Math.min(w*.36,.13+.043*k),height=scale*(.59-.047*k);
   const point=(along:number,h:number,span:number):Point=>[u+dx*along-dz*span,y+.16+h,z+dz*along+dx*span];
   const root=point(0,0,0),tip=point(reach,height,0);
   // Retain a silhouette from the other side of the street; the smallest
   // leaves are grouped with the rest of the near balcony fittings.
   p.detail(k%3===0?1:2,()=>{for(const side of both){
    const edge=point(reach*.39,height*.61,.084*side),ridge=point(reach*.33,height*.72,0);
    const l=side>0?edge:ridge,b=side>0?ridge:edge;
    leafFace(p,root,l,tip,b,A.stone,leaves[(j+k+(side>0?1:0))%4])
   }})
  }
 }
}

export function arcade(p:Pen,w:number,h:number,d:number,id:number,bay:number,style:Lot['style'],mark:number,entrance:boolean){
 const warm=style==='loft'||style==='hotel';
 const metal=warm?copper:aluminium;
 const hue=A.jade+mark;
 // The canopy edge returns round the end of each shop unit.
 lip(p,w-.036,.54,.247,.035,d*.5-.168,warm?0x49322b:graphite,hue);
 for(const k of both){
  const u=k*(w*.5-.294);
  p.beam([u,-.478,-d*.5+.03],[u,-.103,d*.31],.074,.108,A.metal,metal);
  p.box(u,-.126,0,.17,.086,d-.1,A.metal,graphite);
  for(const v of [-.27,.45]){
   p.cylinder(u,-.194,v,.099,.09,A.metal,metal,8);
   p.cylinder(u,-.248,v,.071,.019,A.white,0xffe0ae,8);
  }
 }
 // A perforated soffit and alternating timber strips form a sheltered
 // ceiling even directly underneath the canopy.
 for(let j=-2;j<=2;j++)p.box(0,-h*.5-.027,j*.254,w-.72,.052,.17,warm?A.cedar:A.grate,0x9a9994);
 if(!entrance&&(id+bay)%3===1&&w>4.45){
  for(const k of both)planting(p,[k*w*.377,.277,d*.22],w*.207,id*91+bay+11*k,warm)
 }
}

// The existing footprint stays rectangular. Curved ceramic ribs and
// recessed mullions break reflections into recognisable storeys and bays.
export function envelope(p:Pen,lot:Lot,side:Side,level:number,i:number,bays:number,
 width:number,h:number,z:number,split:boolean,part:number,clear:boolean){
 const {id,mark,style}=lot,w=width;
 const sheen=style==='glass'||style==='office'||style==='lab',hotel=style==='hotel';
 const near=level<4;
 const end=(i===0&&part===0)||(i===bays-1&&(!split||part===1));
 const sign=i===0&&part===0?-1:1;
 const edge=sign*(w/2-.17),code=id*31+side*19+level*7+i*2+part;
 const warm=style==='loft'||hotel,metal=warm?copper:aluminium;
 if(level===0){
  // Shop shutters, pilasters, bronze reveal and an inset service plate.
  const x=-w/2+.128;
  p.box(x,0,z+.058,.247,h,.116,A.metal,graphite,11);
  p.box(x-.044,0,z+.132,.049,h-.1,.039,A.metal,metal,11);
  p.box(x+.031,-h/2+.309,z+.115,.316,.618,.128,A.stone,basalt);
  p.face(0,x,.06,z+.121,.159,.49,A.cooling);
  if(!clear&&style!=='works'){
   p.box(0,h*.5-.063,z+.123,w,.114,.26,A.metal,metal,49);
   p.face(0,0,h*.5-.24,z+.022,w-.08,.14,A.grille)
  }
  if(code%4===0){
   const l=w*.5-.157;
   for(let j=0;j<2;j++){
    const a=l-j*.102;
    p.cylinder(a,0,z+.054,.046,h,A.metal,j?graphite:metal,6);
    for(const k of both)p.box(a,k*.92,z+.045,.11,.088,.145,A.metal,graphite);
   }
  }
  return
 }
 if(near&&!clear){
  // Window divisions follow the 242-pixel printed opening.
  const n=style==='loft'||style==='civic'?3:5;
  const jamb=style==='loft'?.105:.071;
  const sill=-h*.5+(n===3?.185:.118)*h;
  const head=h*.5-(n===3?.103:.039)*h;
  for(let j=1;j<n;j++){
   const x=w*(j/n-.5)*.985;
   p.box(x,(sill+head)/2,z+.052,jamb,head-sill,.116,A.metal,graphite,11);
   p.face(0,x-jamb*.32,(sill+head)/2,z+.114,.018,head-sill,A.metal,metal)
  }
  p.box(0,sill,z+.078,w-.04,.091,.17,A.metal,graphite,49);
  p.box(0,head,z+.091,w-.05,.087,.193,A.metal,metal,49);
 }
 const line=level+1;
 if(sheen&&end){
  // One continuous wave on the corner returns. Use absolute level so
  // independent pieces line up until one of them physically breaks.
  const rib=(q:number):Point=>[edge-sign*(.34+.31*Math.sin((level+q)*.68+mark)),
    (q-.5)*(h+.30),z+.347+.093*Math.sin((level+q)*.68+mark)];
  for(let j=0;j<2;j++){
   const a=rib(j/2),b=rib((j+1)/2);
   p.beam(a,b,.294,.286,A.metal,id%2?ceramic:aluminium);
   if(near||line%4===0)p.beam([a[0],a[1],a[2]+.151],[b[0],b[1],b[2]+.151],.105,.047,A.metal,bronzeTint(id));
  }
 }
 if(!clear&&((line+mark)%5===0||line===2)&&!hotel&&style!=='works'){
  const inset=style==='loft'?.33:.47;
  p.box(0,-h/2+.105,z+inset*.5,w-.04,.163,inset,A.metal,basalt,49);
  p.face(0,0,-h/2+.155,z+inset+.009,w-.068,.051,A.metal,metal);
  if(id%3!==0&&(i+side+line)%3===0&&w>3.4&&level<10&&side!==lot.front){
   planting(p,[0,-h/2+.336,z+.241],Math.min(4.46,w-.56),code,id%4===2)
  }
 }
 if((style==='civic'||hotel)&&end){
  const left=edge-sign*.19;
  for(let j=0;j<3;j++)p.box(left+j*sign*.12,0,z+.14,.076,h+.22,.23+.074*j,A.metal,hotel?copper:ceramic,11);
 }
 if(sheen&&level>2&&level%6===2&&!clear){
  p.box(0,h*.5-.18,z+.147,w,.21,.3,A.grille,graphite,49);
  for(const a of both)p.face(0,w*.372*a,h*.5-.18,z+.306,w*.18,.025,A.white);
 }
}
function bronzeTint(id:number){return id%3===0?0x837055:0x55636b}

