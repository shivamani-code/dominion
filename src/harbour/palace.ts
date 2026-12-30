import type {Pen} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {blueblack,bronze,coal,nickel,steel,pair,rolled} from './sections.ts';

// West to east along the 24 original party walls. Signed bay counts set the
// handedness and module width of each property, independent of its tenant.
// Paired premises share a cornice but turn the deep return towards one another.
const fronts=[
 [5,.38],[-3,.24],[4,.31],[-2,.47], [3,.45],[-5,.36],[2,.51],[-4,.27],
 [-3,.37],[4,.43],[-6,.29],[3,.34], [2,.35],[-5,.46],[-3,.31],[4,.48],
 [-3,.36],[3,.28],[5,.44],[-4,.42], [3,.29],[-4,.34],[6,.32],[-3,.5]
];
const trims=[bronze,nickel,steel,nickel,bronze,steel,nickel,0xa16e50];

export function shopWindow(p:Pen,w:number,h:number,d:number,i:number,k:number,level:number,front:boolean,top:boolean,light:number){
 const [pitch,depth]=fronts[i],side=Math.sign(pitch),n=Math.abs(pitch);
 const z=d*.5,y=h*.5,trim=trims[k],run=w-.373,hand=side*run;
 const at=(v:number)=>(v-.5)*hand;
 if(!front){
  // Frosted bathroom returns, operable grilles and occasional projecting
  // utility bays give the harbour-facing elevations a separate rhythm.
  const x=at(.5/n),b=run/n;
  if(level%2===0||n===2){
   p.box(x,0,z-.021,b-.042,h-.458,.213,A.satin,blueblack);
   p.face(0,x,.132,z+.092,b-.116,h-.946,k===3||k===7?A.frit:A.slat,steel);
   p.box(x,-y+.436,z+.041,b-.068,.08,.283,A.satin,trim)
  }else{
   p.box(x,y-.411,z+.023,b,.376,.35,A.perforated,steel)
  }
  p.detail(2,()=>{
   p.box(at(.986),0,z+.047,.094,h,.123,A.satin,steel);
   for(const t of pair)p.box(at(.986),t*y*.686,z+.054,.167,.071,.159,A.satin,nickel);
   if(top)p.box(0,y-.19,z+.092,w,.142,.382,A.satin,trim)
  });
  return
 }
 // The recessed glass remains behind the new frame. Lower edges stay
 // above the balcony guard and well back from the public arcade.
 switch(k){
  case 0: // Movie house, vertical flutes and a stepped crown
   for(let j=0;j<n;j++){
    const a=(j+.5)/n;
    p.box(at(a),.18,z+.048,.107,h-.839,.184+depth*(1-Math.abs(2*a-1)),A.satin,trim);
    if(top)p.box(at(a),y-.212,z+.14,run/n-.034,.157+.268*a,depth,A.satin,blueblack)
   }
   break;
  case 1: // Clinic, two lengths of wraparound visor
   for(const t of pair){
    const b=run*(t<0?.631:.369);
    rolled(p,side*t*(run-b)*.5,t*.583,z+.051,b,.152,depth+.176,.132,A.satin,nickel,3);
   }
   p.box(at(.631),0,z+.031,.131,h-.454,.273,A.satin,steel);
   break;
  case 2: // Fabrication shop, slim oblique saw fins
   for(let j=0;j<n;j++){
    const x=at((j+.5)/n);
    p.beam([x-side*.184,-y+.284,z],[x+side*.184,y-.24,z+.161],.095,depth,A.satin,trim)
   }
   break;
  case 3: // Gallery, dark shadow box with offset bronze reveals
   for(const t of pair){
    p.box(at(.47+.361*t),.082,z+.086,.163,h-.703,depth,A.satin,blueblack);
    p.box(at(.47),.082+t*(y-.398),z+.086,run*.724,.109,depth,A.satin,trim)
   }
   p.face(5,at(.47),y-.373,z+.136,w*.42,.053,A.gold);
   break;
  case 4: // Watchmakers, displaced glazed vitrines
   for(let j=0;j<n;j++){
    const x=at((j+.5)/n),a=run/n-.042,b=(j+level)%2?depth:.134;
    p.box(x,.082,z+.021,a,2.274,b,A.satin,trim);
    p.face(0,x,.08,z+.026+b/2,a-.091,2.129,A.vision+((j+level)%4),0xc7d2d0)
   }
   break;
  case 5: // Print works, deep reveal and mechanical sun blind
   for(let j=0;j<3;j++)p.box(at(.627),y-.332-j*.215,z+.086-j*.04,run*.747,.075,depth,A.satin,trim);
   p.box(at(.128),.053,z,.25*run,h-.641,.281,A.perforated,steel);
   break;
  case 6: // Radio suites, asymmetric ventilated spine
   p.box(at(.845),0,z+.022,run*.307,h-.209,depth,A.satin,coal);
   p.face(0,at(.845),.012,z+.026+depth/2,run*.269,h-.571,A.grille,steel);
   p.box(at(.684),0,z+.153,.111,h-.02,.132,A.satin,trim);
   if(!level)p.face(0,at(.684),.167,z+.222,.041,h*.594,light);
   break;
  case 7: // Tea rooms, timber lattice around a centre opening
   for(const t of pair)for(let j=0;j<n;j++)
    p.box(at(.5+t*(.281+j*.203/n)),.153,z+.061,.068,h-.756,depth,A.cedar,trim);
   p.box(0,-y+.571,z+.041,run,.158,depth+.14,A.satin,blueblack)
 }
 if(top){
  p.box(0,y-.085,z+.067,w-.021,.131,depth+.181,A.satin,trim);
  p.detail(2,()=>p.face(5,at(.433),y-.154,z+.142,run*.683,.047,light))
 }
}

export function arcadeCover(p:Pen,w:number,d:number,i:number,k:number,light:number){
 const [pitch,depth]=fronts[i],s=Math.sign(pitch),n=Math.abs(pitch),trim=trims[k];
 const offset=s*(w*.5-.388);
 // Servicing strip, water channels and replaceable collector cassettes,
 // either side of the seam between properties.
 for(const t of pair)p.face(4,t*(w*.5-.092),.224,0,.103,d-.174,A.grate,coal);
 for(let j=0;j<n;j++){
  const a=(w-.713)/n;
  p.face(4,(j+.5-n/2)*a,.226,-.189,a-.041,2.525,k===3||k===0?A.skylight:A.solar,0x959997)
 }
 p.box(offset,.011,d*.5+.086,.411,.319,.117,A.satin,trim);
 p.face(0,offset,.006,d*.5+.149,.265,.149,A.perforated,coal);
 p.detail(2,()=>{
  for(const t of pair){
   p.box(t*(w*.5-.107),-.249,.071,.146,.074,d-.283,A.satin,steel);
   p.box(offset+t*.154,-.218,d*.5-.294,.044,.013,.453,light)
  }
  p.face(5,-s*.051,-.226,.156,.821,2.621,A.slat,coal);
  p.face(5,-s*.051,-.233,.263,.109,depth*4,light);
 })
}

export function serviceHead(p:Pen,w:number,d:number,i:number,k:number,light:number){
 const [pitch,depth]=fronts[i],n=Math.abs(pitch),x=Math.sign(pitch)*(w*.5-.552);
 p.box(0,-.294,d*.5-.224,w-.357,.216,.467,A.satin,steel);
 p.face(0,0,-.31,d*.5+.014,w-.498,.121,A.slat,nickel);
 p.box(x,-.43,d*.5-.145,.602,.487,.393,A.satin,blueblack);
 p.face(0,x,-.444,d*.5+.063,.482,.321,A.business+(k%7));
 p.detail(2,()=>{
  for(let j=0;j<n;j++){
   const a=(w-.642)/n;
   p.face(4,(j+.5-n/2)*a,.193,-.175,a-.084,.647,A.grate,steel)
  }
  for(const t of pair)p.beam([t*w*.386,-.14,d*.5-.097],[t*w*.386,-.46-depth,0],.095,.102,A.satin,trims[k]);
  p.face(5,0,-.407,d*.5-.143,w*.413,.071,light)
 })
}

