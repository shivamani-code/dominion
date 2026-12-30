import {closeDetail} from './closeup.ts';
import {understory} from './public-realm.ts';
import {harbourPolish} from './polish.ts';
import * as T from 'three';
import {type Pen,type HarbourKit,type Member,type Point,type Side} from './kit.ts';
import {type Built,offset} from './buildings.ts';
import {Tile as A,randomUnit} from './atlas.ts';
import {steel,nickel} from './sections.ts';
import {shrub} from './botanical.ts';
import {screenInk} from './art.ts';

const ink=0x192633,slate=0x53626e,cream=0xeee4c9,brass=0xc59144;
const reds=[0x863630,0x2c434f,0x653a48,0x836542,0x385b5c,0x835c41,0x334657,0x52474f];
// Actor, facade normal, offset along facade, centre height, width,
// height and screen index. Kept off the entrances and the campaign targets.
const placements:[number,Side,number,number,number,number,number][]=[
 [201,1,.64,12.16,9.16,9.16,1],
 [210,1,5.87,12.43,9.62,9.62,0],
 [214,1,2.17,9.21,7.03,7.03,3],
 [222,0,4.78,18.11,11.73,11.73,1],
 [225,0,3.42,23.46,12.52,12.52,0],
 [229,3,2.31,12.67,9.7,9.7,2],
 [232,3,.29,8.24,6.13,6.13,1],
 [240,0,1.82,10.82,9.36,9.36,3],
 [242,2,2.46,10.88,8.61,8.61,2],
 [246,2,1.62,10.47,7.18,7.18,0]
];
function facade(kit:HarbourKit,actor:number,side:Side,along:number,y:number,b:Built,depth=.8):Point{
 const {lot}=b;
 const level=Math.floor((y-.16)/(lot.height??(lot.style==='works'?5:lot.style==='loft'?3.65:4.12)));
 const reach=(side%2?lot.w:lot.d)*.5-((lot.step??999)<=level?(lot.setback??0):0);
 return offset([lot.x,y,lot.z],side,along,0,reach+depth);
}
function onWall(walls:Member[],point:Point,limit=2){
 const v=new T.Vector3(...point);
 return walls.slice().sort((a,b)=>a.box.distanceToPoint(v)-b.box.distanceToPoint(v)).slice(0,limit)
}
function billboard(kit:HarbourKit,b:Built,side:Side,along:number,y:number,width:number,height:number,k:number,panels:Member[]){
 const actor=b.lot.id;
 const clearance=b.lot.style==='hotel'?2.04:1.08;
 const pos=facade(kit,actor,side,along,y,b,clearance);
 const rear=onWall(panels,pos,2);
 const frame=kit.member(actor,'Street display',pos,[width,height,.44],side,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.satin,ink);
  p.face(0,0,0,d/2+.008,w-.216,h-.216,A.billboard+k);
  for(const s of [-1,1]){
   p.box(s*(w/2-.044),0,.075,.097,h,.481,A.satin,slate);
   p.box(s*w*.38,0,-.26,.28,h,.53,A.seam,ink);
   p.box(0,s*h*.36,-clearance*.52,w,.29,clearance,A.satin,slate);
   p.box(0,s*(h*.5-.056),0,w+.052,.114,.71,A.satin,steel);
   p.box(s*(w/2+.149),0,-.071,.209,h*.937,.46,A.slat,nickel);
   for(const j of [-.433,-.22,0,.22,.433]){
    p.box(s*(w/2+.11),h*j,-.16,.553,.073,.699,A.satin,steel)
   }
  }
  p.box(0,h*.5+.129,-.369,w+.36,.158,1.47,A.seam,steel);
  p.box(0,-h*.5-.159,-.083,w+.36,.206,.79,A.satin,ink);
  p.face(0,0,-h*.5-.17,.319,w*.586,.052,A.white)
 },rear,1,true);
 const hue=screenInk[k];
 kit.radiance.add(frame,offset(pos,side,0,0,.256),side,width*1.43,height*1.47,hue,.137);
 kit.radiance.add(frame,offset(pos,side,0,-height*.47,.45),side,width*1.31,height*.4,hue,.171);
 if(y<14)kit.radiance.add(frame,offset(pos,side,0,.181-y,2.81),side,width*1.24,8.21,hue,.215,true);
}
// Projecting lightboxes are readable while travelling along the street,
// from both directions. Two cantilevered steel arms carry the lightbox.
function blade(kit:HarbourKit,b:Built,side:Side,u:number,k:number,panels:Member[],y=6.34){
 const id=b.lot.id,c=facade(kit,id,side,u,y,b,1.66);
 const holds=onWall(panels,c,1);
 const box=kit.member(id,'Corner marquee',c,[.36,3.53,1.71],side,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.satin,ink);
  for(const s of [-1,1]){
   p.face(s===1?1:3,s*.193,0,0,d-.084,h-.152,A.marquee+k);
   p.detail(2,()=>{
    for(const t of [-1,1]){
     p.box(s*.207,0,t*.812,.066,h-.104,.063,A.satin,k%3===0?brass:steel);
     p.box(s*.207,t*1.672,0,.071,.058,d-.103,A.satin,nickel);
     p.box(s*.135,t*1.26,-.86,.172,.312,.248,A.satin,slate);
     p.beam([s*.103,t*1.253,-1.614],[s*.103,t*.734,-.841],.059,.085,A.satin,steel)
    }
   });
   p.box(0,s*1.26,-1.21,.21,.18,1.01,A.metal,ink);
   p.box(0,s*1.72,0,.43,.103,d+.101,A.metal,ink)
  }
  p.face(0,0,0,.862,.049,h-.23,k%2?A.white:A.gold);
  p.face(5,0,-1.781,0,.116,d-.41,A.white)
 },holds,1,true);
 for(const s of [-1,1])kit.radiance.add(box,offset(c,side,s*.225,0,0),((side+(s>0?1:3))%4) as Side,3.93,5.17,screenInk[k],.183);
}
function vending(kit:HarbourKit,id:number,c:Point,side:Side,k:number){
 const box=kit.member(id,'Service kiosk',c,[1.61,2.48,.97],side,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.metal,reds[k]);
  p.box(0,.32,.49,1.44,1.6,.09,A.metal,ink);p.face(0,0,.71,.54,1.32,.61,A.board+k);
  p.box(.25,-.83,.48,.85,.22,.08,A.metal,ink);
  for(let i=0;i<6;i++)for(let j=0;j<2;j++){
   p.box((i-2.5)*.211,.17-j*.31,.546,.14,.21,.04,A.jade+(k+i*2+j)%8);
  }
  p.face(0,-.53,-.79,.5,.2,.14,A.jade);
  // Steel plinth, recessed service access and a hooded payment pad.
  p.box(0,-1.161,0,w+.037,.158,d+.051,A.satin,ink);
  p.box(0,1.181,.063,w+.063,.119,d+.161,A.satin,steel);
  p.face(2,0,-.192,-.491,1.382,1.932,A.seam,ink);
  p.face(2,0,.576,-.498,1.178,.411,A.grille,steel);
  p.detail(3,()=>{
   p.face(4,0,1.246,0,1.346,.716,A.grate,steel);
   p.box(-.526,-.65,.541,.318,.039,.161,A.satin,nickel);
   if(harbourPolish){
    // A shaded display and a recessed card reader, within the lip of the tray.
    p.box(0,1.063,.564,1.406,.043,.219,A.satin,ink);
    p.face(5,0,1.039,.603,1.262,.067,k%2?A.gold:A.ice);
    p.box(-.529,-.807,.527,.279,.222,.063,A.satin,slate);
    p.face(0,-.529,-.809,.563,.231,.179,A.satin,ink);
    p.face(0,-.529,-.786,.566,.163,.084,k%2?A.jade:A.ice);
    p.box(-.529,-.868,.576,.157,.016,.037,A.satin,steel);
    for(const s of [-1,1]){
     p.box(.253+s*.439,-.812,.554,.037,.174,.153,A.satin,steel);
    }
   }
   p.box(.246,-.702,.532,.924,.058,.186,A.satin,steel);
   p.face(5,.246,-.734,.584,.707,.058,A.white);
   p.box(.246,-.912,.56,.951,.041,.211,A.satin,nickel);
   for(const s of [-1,1]){
    p.face(s>0?1:3,s*.809,.309,0,.754,1.337,A.business+k%7);
    p.face(s>0?1:3,s*.81,-.771,0,.693,.466,A.slat,steel);
    p.box(s*.66,-.322,-.506,.037,1.472,.044,A.satin,nickel)
   }
  });
 },[],1,true);
 kit.radiance.add(box,offset(c,side,0,.31,.61),side,3.38,2.53,k,.32);
 kit.radiance.add(box,offset(c,side,0,-1.22,.97),side,2.69,2.5,k,.37,true)
}
// All vessels sit on the .595 m counter surface. The small parts share
// the counter's draw ranges and disappear with its source on impact.
function wares(p:Pen,kind:number,seed:number){
 const rng=randomUnit(seed),top=.595;
 const glaze=[0x446b70,0x9b543b,0xdfbe83,0x727e54,0xb4ccbf,0x794439];
 const bowl=(x:number,z:number,r:number,tint:number)=>{
  const h=r*.89;
  p.cylinder(x,top+h/2,z,.51*r,h,A.stone,tint,8,r);
  p.detail(3,()=>{
   p.cylinder(x,top+h+.002,z,.864*r,.008,A.stone,0x70422b,8);
   p.beam([x-r*.84,top+h+.022,z-r*.39],[x+r*1.19,top+h+.022,z+r*.32],.016,.014,A.cedar,cream);
  })
 };
 const tray=(x:number,z:number,w:number,deep:number)=>{
  p.box(x,top+.033,z,w,.066,deep,A.cedar,brass);
  p.face(4,x,top+.069,z,w-.034,deep-.034,A.satin,ink)
 };
 if(kind===1||kind===5){
  // A tea service and tins under the rear edge of the canopy.
  tray(-.589,.097,1.073,.447);
  for(let i=0;i<3;i++){
   const x=-.899+.308*i,z=.085+rng()*.083;
   p.cylinder(x,.756,z,.072,.174,A.stone,glaze[(kind+i)%6],7,.098);
   p.detail(3,()=>p.cylinder(x,.845,z,.078,.006,A.stone,0x513722,7));
  }
  for(let i=0;i<3;i++){
   const x=.177+i*.362,h=.28+rng()*.277,z=-.22+rng()*.084;
   p.cylinder(x,top+.5*h,z,.139,h,A.satin,glaze[(i+2)%6],8);
   p.detail(2,()=>{
    p.cylinder(x,top+h+.015,z,.145,.033,A.satin,brass,8);
    p.face(0,x,top+h*.53,z+.141,.122,.151,A.business+(kind+i)%7)
   })
  }
  bowl(.806,.241,.167,cream);
 }else if(kind===2||kind===0){
  // Lacquer lunch trays with a wrapped parcel stack at the till.
  for(let j=0;j<2;j++){
   const x=j*.756-.836,z=.037+(rng()-.5)*.29;
   tray(x,z,.658,.527);
   p.detail(3,()=>{
    p.box(x-.134,.706,z,.283,.084,.403,A.stone,cream);
    for(let i=-1;i<=1;i++)p.box(x+.158,.718,z+.139*i,.185,.107,.102,A.stone,glaze[i+2]);
   })
  }
  for(let i=0;i<3;i++){
   const x=.795+rng()*.061,z=-.07+rng()*.087;
   p.box(x,.672+i*.152,z,.577,.148,.39,A.cedar,i===1?0xa98960:cream);
   p.detail(2,()=>p.box(x,.672+i*.152,z,.091,.151,.397,A.satin,ink));
  }
 }else{
  for(let i=0;i<4;i++)bowl(-.91+i*.617+(rng()-.5)*.105,(i%2?-.158:.115)+rng()*.064,.162+rng()*.067,glaze[(kind+i)%6]);
 }
}
function stall(kit:HarbourKit,id:number,c:Point,side:Side,k:number){
 const at=(u:number,y:number,v:number)=>offset(c,side,u,y,v);
 const post:Member[]=[];
 for(const s of [-1,1]){
  post.push(kit.member(id,'Market post',at(2.01*s,1.54,0),[.24,3.08,.33],side,'wood',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.metal,0x763a2b);
   p.box(0,-1.09,0,.36,.95,.5,A.stone,ink);p.face(0,0,.25,.174,.082,1.5,A.gold)
  }));
 }
 const roof=kit.member(id,'Night market eave',at(0,3.23,0),[4.98,.3,3],side,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.metal,ink);
  for(let i=0;i<10;i++){
   p.box((i-4.5)*.484,.14,0,.148,.19,3.06,A.metal,reds[k]);
   p.box((i-4.5)*.484,-.34,1.37,.454,.44,.08,A.metal,reds[k])
  }
  p.face(5,0,-.159,0,w-.4,.26,A.white);
  p.box(0,.51,0,3.71,.81,.21,A.metal,ink);p.face(0,0,.51,.118,3.65,.78,A.board+k);
  p.face(2,0,.51,-.114,3.65,.732,A.business+k%7);
  for(const s of [-1,1]){
   p.box(s*1.426,.274,-.153,.103,.29,.149,A.satin,nickel);
   p.beam([s*1.426,.754,-.117],[s*1.426,.171,-.787],.082,.085,A.satin,steel);
   p.box(0,.007,s*1.481,w+.016,.153,.101,A.satin,nickel);
   p.box(0,-.134,s*1.498,w-.081,.071,.125,A.satin,steel);
   p.face(5,0,-.176,s*1.518,w-.631,.049,A.gold);
   for(const t of [-1,1])p.beam([s*2.01,-.741,0],[s*2.01,-.142,t*1.163],.093,.081,A.satin,steel)
  }
  p.detail(2,()=>{
   for(let j=0;j<9;j++)p.face(4,(j-4)*.484,.156,-.033,.327,2.747,A.seam,steel);
   for(let j=0;j<10;j++){
    const u=(j-4.5)*.484;
    p.face(0,u,-.358,1.417,.361,.304,j===2||j===7?A.business+k%7:A.frit,cream);
    p.box(u,-.552,1.367,.423,.021,.113,A.satin,nickel)
   }
  })
 },post);
 for(const s of [-1,1]){
  const q=at(1.54*s,2.31,1);
  const lamp=kit.member(id,'Lantern',q,[.56,1.54,.56],side,'metal',p=>{
   p.cylinder(0,0,0,.27,.64,k%2?A.flame:A.rose,0xffffff,8);
   for(const s of [-1,1]){
    p.cylinder(0,s*.39,0,s>0?.27:.18,.16,k%2?A.flame:A.rose,0xffffff,8,s>0?.18:.27);
    p.cylinder(0,s*.48,0,.19,.11,A.metal,ink,8)
   }
   p.box(0,.64,0,.035,.24,.035,A.metal,ink)
  },[roof],1,true);
  kit.radiance.add(lamp,offset(q,side,0,0,.32),side,2.58,2.82,k%2?1:2,.52)
 }
 const bar=kit.member(id,'Market counter',at(0,.58,.52),[3.82,1.16,1.06],side,'wood',(p,b,h,l)=>{
  p.box(0,0,0,b,h,l,A.shutter,0xa17a51);p.box(0,.52,0,b+.26,.15,l+.14,A.metal,cream);
  p.face(0,0,0,.537,2.32,.86,A.board+k);
  p.face(2,0,.014,-l*.5-.006,b-.238,.833,A.cedar,0x91654b);
  p.detail(3,()=>{
   for(const s of [-1,1]){
    p.box(s*.884,.232,-l*.5-.023,.439,.04,.077,A.satin,nickel);
    p.box(s*1.574,.623,.021,.419,.054,.826,A.satin,steel);
    p.cylinder(s*1.574,.837,-.072,.146,.378,A.satin,ink,8,.125);
    p.cylinder(s*1.574,1.034,-.072,.114,.034,A.satin,nickel,8)
   }
  });
  if(harbourPolish)wares(p,k,Math.round(8192+c[0]*47+c[2]*139));
  else for(let i=-2;i<=2;i++){
   const x=i*.58;
   p.cylinder(x,.7,0,.1,.21,A.stone,cream,8,.21);
   p.detail(3,()=>{
    p.cylinder(x,.806,0,.183,.013,A.stone,[0xa55230,0xd3914b,0x71914c][(i+k+3)%3],8);
    p.beam([x-.138,.828,-.033],[x+.237,.833,.068],.021,.019,A.cedar,cream)
   })
  }
 });
 kit.radiance.add(bar,at(0,.027,1.62),side,6.3,4.6,k%2?1:2,.36,true);
}
function garden(kit:HarbourKit,id:number,c:Point,side:Side,index:number){
 const base=kit.member(id,'Garden bed',offset(c,side,0,.42,0),[5.23,.84,1.58],side,'concrete',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.stone,slate);p.box(0,.39,0,w+.12,.18,d+.12,A.stone,cream);
  p.face(4,0,.49,0,w-.21,d-.28,A.stone,0x402d26);
  if(closeDetail)understory(p,w,d,.49,index+376);
  p.box(0,-.311,0,w+.045,.091,d+.023,A.satin,ink);
  for(const s of [-1,1]){
   p.face(s>0?1:3,s*(w*.5+.005),.047,0,d-.187,.397,A.grate,steel);
   p.box(s*1.914,.043,0,.081,.574,d+.043,A.satin,nickel);
   p.detail(2,()=>p.face(4,0,.493,s*(d*.5-.014),w-.324,.123,A.satin,steel))
  }
  if(harbourPolish)p.detail(2,()=>{
   // A pair of scuppers, with the drip edging seated on the stone return.
   for(const side of [-1,1]){
    p.face(0,1.597*side,-.146,d/2+.008,.295,.094,A.grille,ink);
    p.box(1.597*side,-.206,d/2+.018,.313,.022,.065,A.satin,steel);
    p.box(0,.274,side*(d/2+.021),w-.038,.033,.057,A.satin,ink);
   }
  });
  p.face(0,0,.01,d/2+.01,w*.74,.083,index%2?A.gold:A.jade)
 });
 const rand=randomUnit(index*781);
 for(let i=0;i<3;i++){
  const h=.75+rand()*.58;
  kit.member(id,'Quay hedge',offset(c,side,(i-1)*1.59,.9+h*.5,0),[1.59,h,1.22],side,'wood',(p,w,h,d)=>{
   shrub(p,w,h,d,index,i)
  },[base],1,true)
 }
}
export function streets(kit:HarbourKit,buildings:Built[]){
 const byId=new Map(buildings.map(b=>[b.lot.id,b]));
 const walls=new Map<number,Member[]>();
 for(const p of kit.members){
  if(!/^(?:Window bay|Glazed bay|Shop window|Entrance pier)$/.test(p.role))continue;
  let a=walls.get(p.actor);if(!a)walls.set(p.actor,a=[]);a.push(p)
 }
 for(const [id,side,along,y,w,h,k] of placements)billboard(kit,byId.get(id)!,side,along,y,w,h,k,walls.get(id)!);
 for(const b of buildings){
  const {id,front,style,mark,w,d}=b.lot;
  if(style==='works'||style==='hotel'||b.lot.noShop||id===201||id===202||id>=220&&id<230)continue;
  blade(kit,b,front,(front%2?d:w)*.5-.68,(mark+3)%8,walls.get(id)!);
  if(b.lot.poster&&id%3===0)blade(kit,b,((front+1)%4) as Side,-(front%2?w:d)*.5+1.47,(id+3)%8,walls.get(id)!,8.27);
 }
 for(const [x,z,k] of [[-23,80,1],[-20.9,145.5,2],[-13.8,145.5,3],[-6.35,145.5,1],[7.5,85.7,5],[59,80,3],
  [-46,156,1],[-40,156,2],[-34,156,3],[18,153,5],[25,153,1],[32,153,0]]){
  stall(kit,270,[x,.147,z],z>120?2:0,k)
 }
 for(const [x,z,side,k] of [[-23,75,2,0],[6.2,88.1,0,5],[-82,18,1,1],[-82,21,1,2],[-82,24,1,0],
  [113,-51,3,7],[113,-48,3,5],[113,44,3,7],[7.85,13.9,1,2],[51.2,-25.4,0,1],[10.92,82.91,1,3],
  [-24.2,91.3,0,2],[-27,134,1,1],[8.09,15.92,1,3],[10.1,-116.26,0,4],[12.4,-116.26,0,5]]){
  vending(kit,271,[x,1.39,z],side as Side,k)
 }
 let n=0;
 for(const [x,z,side] of [[-81.7,-47,1],[-81.7,-38,1],[-81.7,31,1],[-81.7,52,1],[114,-28,3],[114,19,3],
  [114,34,3],[114,-34,3],[138,52,0],[128,52,0],[114,-71,3],[112,-57,3],[147.2,27,1],[147.2,-6,1],
  [-53,157,2],[-27,157,2],[7,153,2],[43,153,2],[56,153,2],[12.1,89.4,0],[31.6,89.4,0],[57.07,89.7,0],
  [-52,-113,0],[-89,-114,0],[-42,-114,0],[-24,-125,0],[66,-116,0],[41,-116,0],[109,-118,0],[86,-116,0]]){
  garden(kit,272,[x,.136,z],side as Side,n++)
 }
}

