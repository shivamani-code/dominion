import {closeDetail} from './closeup.ts';
import {access,paneEdge,compressor,serviceDoor,solarService} from './fittings.ts';
import * as T from 'three';
import {HarbourKit,type Member,type Point,type Draw,type Side,type Pen} from './kit.ts';
import {feature} from './sky.ts';
import {wallDetails,portalDetail,roofSurface} from './elevations.ts';
import {jamb,perimeter,reveal,loggiaRail,parapet} from './joinery.ts';
import {letters} from './lettering.ts';
import {arcade,envelope} from './envelope.ts';
import {opening,rimDeck} from './atria.ts';
import {Tile as A,randomUnit} from './atlas.ts';

// Parcel coordinates are in the release's world/metre frame. Front numbers
// denote outward normals (+Z,+X,-Z,-X). Each lot has its own load path.
export type Lot={
 id:number,name:string,x:number,z:number,w:number,d:number,levels:number,
 front:Side,mark:number,style:'loft'|'office'|'hotel'|'lab'|'works'|'civic'|'glass',
 height?:number,step?:number,setback?:number,pad?:boolean,antenna?:boolean,
 link?:{floor:number,side:Side},open?:boolean,atrium?:boolean,poster?:boolean,entrances?:Side[],noShop?:boolean
};
const ink=0x28303c,slate=0x506070,iron=0x343842,pearl=0xcad1d1,brass=0xd0975a;
const tints=[0x95e0dc,0xf4b481,0xc5acc2,0x9dc7e7,0xe8bc8e,0xf38b78,0xc5dca0,0xd6e0ec];
const paint=[0x356566,0x86543b,0x654756,0x455d72,0x956e4d,0x934438,0x6d7951,0x878b8f];
export const outward:Point[]=[[0,0,1],[1,0,0],[0,0,-1],[-1,0,0]];
export function offset(center:Point,side:Side,along:number,up:number,out:number):Point{
 const [x,y,z]=center,[a,,c]=outward[side];
 return [x+along*c+out*a,y+up,z-along*a+out*c];
}
export const plain=(id:number,color:number):Draw=>(p,w,h,d)=>p.box(0,0,0,w,h,d,id,color);
export const panel=(id:number,color=0xffffff,trim=ink):Draw=>(p,w,h,d)=>{
 p.box(0,0,0,w,h,d,A.metal,trim,62);
 p.face(0,0,0,d/2,w,h,id,color);
};
export function anchored(m:Member,actor:number,point:Point){
 m.anchor={actor,point:new T.Vector3(...point)};return m;
}
// Main doors carry their own place names. Secondary signs retain their
// original graphics. Both use the canopy's support and power circuit.
const entries:Record<number,string>={
 201:'HIKARI',202:'QUAY',210:'ARCHIVE',211:'KOYO',212:'KOYO EAST',213:'ORCHID',214:'PIER',215:'GRID',216:'BREAKWATER',217:'HAVEN',
 220:'SEAWALL',221:'FLUX',222:'ARCADE',223:'HANA',224:'COBALT',225:'MERIDIAN',226:'RAIL',
 227:'TIDAL W',228:'TIDAL E',229:'BOTANICA',230:'GALLERY N',231:'GALLERY S',232:'MARINE',233:'CANAL',234:'EAST WORKS',
 240:'KINO',241:'MARKET',242:'STATION',243:'CUSTOMS',244:'BRICK',245:'RELAY',246:'FREIGHT',247:'CENTRAL',248:'TERMINAL'
};
export function sign(kit:HarbourKit,id:number,pos:Point,side:Side,w:number,h:number,mark:number,holders:Member[],vertical=false,identity?:string){
 const tile=(vertical?A.banner:A.board)+mark;
 const box=kit.member(id,vertical?'Projecting neon blade':'Backlit fascia',pos,[w,h,.28],side,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.metal,ink,vertical?58:62);
  if(identity){
   const tint=[A.gold,A.white,A.ice,A.white,A.gold,A.flame,A.jade,A.white][mark]??A.white;
   const inset=id%3===0;
   p.face(0,0,0,d/2,w-.021,h-.025,A.satin,inset?0x332e29:0x18232c);
   p.face(0,0,-.023,d/2+.008,w-.164,h-.205,A.perforated,0x242625);
   for(const s of [-1,1]){
    p.box(s*(w*.5-.104),0,d/2+.012,.128,h-.027,.166,A.satin,inset?brass:slate);
    p.face(0,s*(w*.5-.134),0,d/2+.103,.039,h*.616,tint)
   }
   if(id%3===1)p.face(0,0,-h*.391,d/2+.016,w-.558,.025,tint);
   letters(p,identity,0,.022,d/2+.102,w-.683,h*(inset?.452:.501),tint,inset?.091:.116,.086,inset?5.241:3.43)
  }else p.face(0,0,0,d/2,w,h,tile);
  if(vertical)p.face(2,0,0,-d/2,w,h,tile);
  for(const dy of [-1,1])p.box(0,dy*h*.5,0,w+.08,.075,d+.06,A.metal,slate);
 },holders,1,true);
 kit.radiance.add(box,offset(pos,side,0,0,.17),side,w+(vertical?3.92:2.84),h+(vertical?3.3:3.8),mark,vertical?.36:.28);
 return box;
}
export function equipment(kit:HarbourKit,id:number,c:Point,type:'chiller'|'solar'|'stair'|'tank'|'mast'|'pad',bearings:Member[],mark=0){
 const [x,y,z]=c;
 if(type==='chiller')return kit.member(id,'Cooling unit',[x,y+.71,z],[3.3,1.42,1.88],0,'metal',(p,w,h,d)=>{
  p.box(0,-.56,0,w,.3,d,A.metal,ink);
  p.box(0,.1,0,w-.1,1.09,d-.15,A.metal,0xb7bcbe);
  for(const k of [-1,1]){
   p.face(4,k*.78,.652,0,1.44,1.44,A.fan);
   if(closeDetail)compressor(p,k*.78,.652,0,.681,14);
   p.face(k<0?2:0,0,.06,k*.872,2.84,.78,A.grille);
  }
  p.box(.68,-.19,0,.24,.19,d+.05,A.metal,brass);p.face(0,1.33,.29,.876,.16,.05,A.jade);
 },bearings,1,true);
 if(type==='solar')return kit.member(id,'Photovoltaic rack',[x,y+.27,z],[5.5,.54,3.4],0,'glass',(p,w,h,d)=>{
  for(const k of [-1,1])p.box(k*2.1,-.06,0,.16,.42,d,A.metal,iron);
  p.box(0,.17,0,w,.2,d,A.metal,slate);p.face(4,0,.279,0,w-.14,d-.14,A.solar);
  if(closeDetail)solarService(p,w,d);
 },bearings,1,true);
 if(type==='stair')return kit.member(id,'Service penthouse',[x,y+1.69,z],[4.8,3.38,3.55],0,'concrete',(p,w,h,d)=>{
  p.box(0,-.07,0,w-.32,h-.14,d-.32,A.stone,0xbdc2bb);
  p.box(0,1.52,0,w,.34,d,A.metal,ink);p.face(0,-.52,-.31,1.625,2.12,2.74,A.door);
  if(closeDetail)serviceDoor(p,-.52,-.31,1.629,2.12,2.74,mark);
  p.face(0,1.29,.23,1.626,.88,.88,A.grille);
  p.face(1,2.247,.18,0,2.6,.7,A.grille);p.face(0,0,1.51,d/2+.006,w-.25,.07,A.jade+mark);
 },bearings);
 if(type==='mast')return kit.member(id,'Communications mast',[x,y+4,z],[1.15,8,1.15],0,'metal',p=>{
  p.box(0,-3.3,0,1.14,1.4,1.14,A.metal,ink);
  for(let k=0;k<7;k++)p.cylinder(0,k-2.5,0,.17,1,k%2?A.metal:A.stone,k%2?0xdb4031:pearl,6);
  for(const k of [-1,1]){p.box(.36*k,1,0,.22,2.4,.4,A.metal,pearl);p.box(.24*k,1,0,.32,.15,.13,A.metal,ink)}
  p.box(0,3.95,0,.31,.22,.31,A.crimson);
 },bearings,1,true);
 if(type==='pad')return kit.member(id,'Emergency landing pad',[x,y+.07,z],[8.4,.14,8.4],0,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.metal,iron,47);p.face(4,0,h/2,0,w,d,A.helipad);
 },bearings,1,true);
 return kit.member(id,'Water cistern',[x,y+2.65,z],[3.6,5.3,3.6],0,'metal',p=>{
  for(const a of [-1,1])for(const b of [-1,1]){
   p.box(a*1.05,-1.86,b*1.05,.18,1.58,.18,A.metal,ink);
   p.beam([a*1.05,-2.55,b*1.05],[-a*1.05,-1.2,b*1.05],.1,.1,A.metal,iron);
  }
  p.cylinder(0,.27,0,1.68,2.92,A.metal,0x936b57,14);p.cylinder(0,2.18,0,1.8,.93,A.metal,0x455466,14,.14);
  for(const dy of [-1.1,.52,1.65])p.cylinder(0,dy,0,1.74,.095,A.metal,ink,14);
 },bearings,1,true);
}
// Use solid display bases and recessed glass. Frame, merchandise and
// glazing all belong to the same panel. Doors remain true empty openings.
function shopfront(p:Pen,w:number,h:number,d:number,mark:number,variant:number,retail:boolean){
 const bottom=-h/2,top=h/2,trim=variant%2?ink:slate;
 const fascia=retail?A.tenant+variant%6:A.board+mark;
 const n=Math.max(2,Math.ceil(w/2.14));
 reveal(p,w,h,d,variant,retail);
 p.box(0,bottom+.19,0,w,.38,d,A.stone,trim);
 p.box(0,top-.23,0,w,.46,d,A.metal,trim);
 for(let j=0;j<=n;j++){
  const x=(j/n-.5)*(w-.1);
  p.box(x,-.04,0,j===0||j===n?.116:.062,h-.84,d,A.metal,trim);
  if(!j||j===n)p.face(0,x,-.04,d*.5+.003,.029,h-.95,A.metal,brass);
 }
 p.box(0,top-.92,.024,w,.082,d*.76,A.metal,trim);
 p.face(0,0,bottom+.325,d*.5+.011,w-.18,.041,A.jade+mark);
 p.face(2,0,top-.212,-d*.5-.005,w-.3,.062,A.white);
 const s=variant%2?1:-1,at=s*(w-.1)*(.5-.5/n),length=(w-.1)/n;
 p.box(at,top-.714,-d*.26,length-.1,.467,.065,A.metal,ink);
 p.face(0,at,top-.714,-d*.26+.034,length-.18,.423,fascia);
 p.face(2,at,top-.714,-d*.26-.034,length-.18,.423,fascia);
 if(!retail)return;
 const wood=variant%3===0?A.cedar:A.metal;
 const u=-at;
 // The display fits inside the case, behind the glass plane.
 p.box(u,bottom+.609,-.05,length-.21,.454,d*.55,wood,variant%3?slate:0xffffff);
 p.face(0,u,bottom+.64,d*.275-.045,length-.29,.288,fascia);
 p.box(u,bottom+.86,-.045,length-.16,.058,d*.64,A.metal,pearl);
 for(let j=0;j<4;j++){
  const x=u+(j-1.5)*(length-.27)*.24;
  const height=.165+((j*3+variant)%5)*.047;
  const color=paint[(j+variant)%8];
  if(variant%3===0){
   p.cylinder(x,bottom+.897+height*.5,-.047,.068,height,A.metal,color,6,.055);
   p.cylinder(x,bottom+.923+height,-.047,.033,.057,A.metal,brass,6);
  }else{
   p.box(x,bottom+.89+height*.5,-.054,(length-.26)*.18,height,.121,A.metal,color);
   p.face(0,x,bottom+.93,.013,(length-.26)*.13,.036,A.white)
  }
 }
}

export type Built={lot:Lot,roof:number,top:Member[],levels:Member[][]};
export function building(kit:HarbourKit,lot:Lot):Built{
 const {x,z,w,d,levels,front,id,style,mark}=lot;
 if(kit.lots.has(id))throw Error('Repeated building '+id);kit.lots.set(id,lot.name);
 const rand=randomUnit(id*907),accent=A.jade+mark,frame=paint[mark];
 const trim=style==='civic'?pearl:style==='loft'?0x5c504a:style==='hotel'?brass:style==='lab'?0xc4cccd:ink;
 const floor=lot.height??(style==='works'?5:style==='loft'?3.65:4.12),slab=.3;
 const glazing=({glass:A.blue,office:A.office,civic:A.ivory,loft:A.brick,hotel:A.bronze,works:A.office,lab:A.blue})[style];
 const steel=style==='glass'||style==='office'||style==='lab',enter=lot.entrances??[front];
 const decks:Member[][]=[];
 const sy=.165;
 kit.ground([x,sy-.23,z],[w,.46,d],(p,w,h,d)=>p.box(0,0,0,w,h,d,A.floor,0x949fa4));
 const setbacks=lot.setback??0;
 let prev:Member[]=[],all:Member[]=[];
 function carriers(tx:number,tz:number,list=prev){
  if(!list.length)return [];
  const point=new T.Vector3(tx,list[0].box.max.y,tz);
  let best=list[0],dist=Infinity;
  for(const t of list){const ds=t.box.distanceToPoint(point);if(ds<dist){dist=ds;best=t}}
  return [best];
 }
 const deckDraw=(roof:boolean,level:number):Draw=>(p,b,h,l)=>{
  perimeter(p,lot,level,roof,b,h,l);
  p.box(0,0,0,b,h,l,A.metal,trim,15);
  p.face(4,0,h/2,0,b,l,roof?A.roof:A.floor,roof?0xf2f2f2:0xb0aca3);
  p.face(5,0,-h/2,0,b,l,A.stone,0x828790);
  if(roof)roofSurface(p,b,l,h,lot,level);
  if(!roof||id%2)p.face(5,0,-h/2-.009,1.15,b*.41,.12,id%3?A.white:A.gold,pearl);
 };
 // Steel posts and panels share the weight of individual deck bays.
 // The same network drives a small breach and a floor-by-floor failure.
 for(let level=0;level<levels;level++){
  const floorY=sy+level*floor,baseY=floorY+(floor-slab)*.5,topY=floorY+floor;
  const recess=lot.step&&level>=lot.step?setbacks:0;
  const width=w-recess*2,depth=d-recess*2;
  const nx=Math.ceil(width/10.45),nz=Math.ceil(depth/10.45),dx=width/nx,dz=depth/nz;
  const supports:Member[][]=Array.from({length:nx*nz},()=>[]),walls:Member[]=[],deck:Member[]=[];
  const top=level===levels-1,street=level===0;
  const surfaceHeight=floor-slab;
  // At a terrace or upper transit level there is a real entry from
  // outside. The glass around it still belongs to the same floor.
  const skyPortal=level>0&&(
   level===lot.link?.floor||level===lot.step&&setbacks>2.9||
   !lot.step&&level===levels-1&&levels>3&&id!==230&&id!==231
  );
  const flightSide:Side=lot.link&&level===lot.link.floor?0:((front+2)%4) as Side;
  const passage=(side:Side)=>street&&enter.includes(side)||skyPortal&&side===flightSide||
   level===lot.link?.floor&&side===lot.link.side;
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
   const u=x-width/2+(i+.5)*dx,v=z-depth/2+(j+.5)*dz;
   // Keep the path ahead of the door clear. At street level the transfer
   // beam sets the column to one side of the middle bay.
   const gateX=((passage(0)&&j===nz-1&&i===Math.floor(nx/2))||(passage(2)&&j===0&&i===nx-1-Math.floor(nx/2)));
   const gateZ=((passage(1)&&i===nx-1&&j===nz-1-Math.floor(nz/2))||(passage(3)&&i===0&&j===Math.floor(nz/2)));
   let px=u+(gateX?dx*.32:0),pz=v+(gateZ?dz*.32:0);
   if(lot.atrium&&Math.abs(px-x)<opening+.52&&Math.abs(pz-z)<opening+.52){
    if(gateZ)pz=z+(pz<z?-3.03:3.03);else px=x+(px<=x?-3.03:3.03);
   }
   const post=kit.member(id,'Bearing column',[px,baseY,pz],[.6,surfaceHeight,.6],0,'concrete',(p,b,h,l)=>{
    p.box(0,0,0,b,h,l,A.stone,style==='works'?0xadb4b3:0x84919a);
    p.box(0,h/2-.15,0,.93,.3,.93,A.metal,iron);p.box(0,-h/2+.23,0,.74,.46,.74,A.metal,ink);
    if(street){p.box(0,.25,0,.63,.075,.63,accent)}
   },carriers(px,pz));
   supports[i*nz+j].push(post);
   if((i===nx-1&&j===nz-1)&&!lot.open&&!lot.atrium&&!gateX&&!gateZ&&nx>1&&nz>1){
    const c:Point=[u,baseY,v-1.1];
    kit.member(id,'Lift bulkhead',c,[Math.min(dx-1,4.1),surfaceHeight,.48],0,'metal',(p,b,h,l)=>{
     p.box(0,0,0,b,h,l,A.metal,slate);
     p.face(0,0,-h/2+1.36,.247,2.1,2.7,A.door);p.face(2,0,-h/2+1.36,-.247,2.1,2.7,A.door);
     p.face(0,b*.35,.42,.25,.12,.68,accent);
     if(closeDetail&&b>2.15)serviceDoor(p,0,-h*.5+1.36,.251,2.1,2.7,mark);
    },carriers(c[0],c[2]));
   }
  }
  for(const side of [0,1,2,3] as const){
   const along=side%2?depth:width,bays=side%2?nz:nx,reach=side%2?width:depth;
   const span=along/bays,face:Point=[x,baseY,z];
   for(let i=0;i<bays;i++){
    const sideIndex=side===0?i*nz+nz-1:side===1?(nx-1)*nz+nz-1-i:side===2?(nx-1-i)*nz:i;
    const portal=passage(side)&&i===Math.floor(bays/2);
    const shop=street&&!lot.noShop&&style!=='works'&&style!=='civic';
    const thickness=steel?.28:.42;
    const middle=offset(face,side,-along/2+(i+.5)*span,0,reach/2-thickness/2);
    const split=!portal&&level<2&&span>=6.45&&style!=='works';
    const widths=portal?[span*.22,span*.22]:split?[span*.5,span*.5]:[span];
    const facade:Member[]=[];
    const stone=style==='loft'||style==='civic';
    for(let k=0;k<widths.length;k++){
     const full=widths[k],left=side%2&&i===0&&k===0?thickness:0,right=side%2&&i===bays-1&&k===widths.length-1?thickness:0;
     const c=offset(middle,side,(portal||split?(k?1:-1)*(span-full)*.5:0)+(left-right)*.5,0,0);
     const skin=portal?A.stone:shop?A.shops+(mark+i+k)%4:style==='works'&&street?A.shutter:glazing+Math.floor(rand()*4);
     const clear=!portal&&(shop&&(side===front||enter.includes(side)||i%2===1)||
      skyPortal&&(side===flightSide||level===lot.link?.floor));
     const strut=!portal&&(side===front||level<6||style==='glass');
     const panel=kit.member(id,portal?'Entrance pier':shop?'Shop window':stone?'Window bay':'Glazed bay',
      c,[full-left-right,surfaceHeight,thickness],side,clear?'glass':portal||stone?'concrete':shop||steel?'glass':'metal',(p,b,h,l)=>{
       const out=l*.5;
       if(clear)shopfront(p,b,h,l,mark,(id*7+i*3+side*11+k)%18,shop);
       else{
        p.box(0,0,0,b,h,l,A.metal,trim,58);
        p.face(0,0,0,out,b,h,skin,portal?trim:0xffffff);
        p.face(2,0,0,-out,b,h,portal?A.stone:skin,0xa4a8a7);
       }
       if(strut){
        p.box(-b*.5+.095,0,out+.073,.19,h,.15,A.metal,trim,11);
        p.box(0,-h*.5+.105,out+.083,b,.21,.18,A.metal,trim,17);
       }
       if(portal)jamb(p,b,h,out,k,lot,street);
       if(closeDetail){
        if(portal)access(p,lot,b,h,k,out,street);
        else paneEdge(p,lot,side,level,i+k,b,h,out,clear);
       }
       if(portal&&lot.atrium)for(const s of [-1,1]){
        p.face(s>0?0:2,(k?-1:1)*(b*.5-.107),-.17,s*(out+.013),.058,h-.66,A.jade);
       }
       if(!portal){
        feature(p,lot,side,level,i,bays,b,h,out);
        envelope(p,lot,side,level,i,bays,b,h,out,split,k,clear);
        wallDetails(p,lot,side,level,i,bays,b,h,out,k,clear);
       }
       if(!portal&&(style==='lab'||style==='glass')&&i===0&&!k){
        p.box(-b*.5+.33,0,out+.13,.48,h,.26,A.metal,frame,11);
        p.face(0,-b*.5+.33,0,out+.265,.09,h-.04,accent);
       }
       if(style==='works'&&!portal&&!street){p.face(0,0,.07,out+.01,b*.64,h*.5,A.grille)}
       if((top||level===(lot.step??0)-1||level%6===4)&&!portal){
        p.box(0,h*.5-.15,out+.14,b,.3,.28,A.metal,frame,49);
        p.face(0,0,h*.5-.10,out+.286,b-.14,.079,accent);
       }
      },carriers(c[0],c[2]));
     if(clear)kit.glaze(panel);
     supports[sideIndex].push(panel);facade.push(panel);walls.push(panel);
    }
    if(portal){
     const lintel=kit.member(id,'Entrance lintel',offset(middle,side,0,surfaceHeight/2-.31,0),[span*.56,.62,thickness],side,'metal',(p,w,h,d)=>{
      p.box(0,0,0,w,h,d,A.metal,trim);
      p.face(5,0,-h*.5-.004,0,w-.23,.076,lot.atrium?A.jade:A.white);
      if(street)portalDetail(p,lot,side,w,h,d*.5);
      if(!lot.atrium)return;
      for(const dir of [-1,1]){
       const out=dir*(d*.5+.014),toward=dir>0?0:2;
       p.face(toward,0,-.154,out,w-.074,.272,A.metal,ink);
       for(const s of [-1,1]){
        p.face(toward,s*w*.32,-.166,out+dir*.005,w*.27,.052,A.jade);
        for(const i of [-1,1])p.beam([s*.169+i*.12,-.219,out+dir*.014],[s*.169,-.074,out+dir*.014],.047,.018,A.jade)
       }
      }
     },facade);
     if(lot.atrium)kit.radiance.add(lintel,offset(middle,side,0,surfaceHeight/2-.459,thickness*.5+.044),side,span*.56,1.29,0,.26);
     walls.push(lintel);
     if(!street&&flightSide===side){
      const bay=kit.member(id,'Flight threshold',offset(middle,side,0,-surfaceHeight/2+.056,1.26+thickness/2),[span*.74,.112,2.52],side,'metal',(p,b,h,l)=>{
       p.box(0,0,0,b,h,l,A.metal,ink);
       p.face(4,0,.065,0,b-.14,l-.09,A.floor,slate);
       for(const k of [-1,1]){
        p.face(4,k*(b*.5-.13),.078,0,.099,l-.17,A.jade);
        for(const m of [-.35,.39])p.beam([0,.087,m-.24],[k*.64,.087,m+.17],.061,.085,A.jade);
       }
       p.face(0,0,0,l/2+.009,b-.16,.066,A.jade)
      },facade,1,true);
      kit.radiance.add(bay,offset(middle,side,0,-surfaceHeight/2+.19,1.58),side,span*.89,3.46,0,.28,true)
     }
    }
    if(street&&side===front&&!lot.noShop){
     const over=offset(middle,side,0,surfaceHeight/2-.14,.972+thickness/2);
     const canopy=kit.member(id,'Street canopy',over,[span-.08,.21,1.94],side,'metal',(p,b,h,l)=>{
      p.box(0,0,0,b,h,l,A.metal,ink);p.face(0,0,0,l/2+.006,b-.16,.086,accent);
      arcade(p,b,h,l,id,i,style,mark,portal);
      p.face(5,0,-.169,.37,b*.8,.095,A.white);
     },facade,1,true);
     kit.radiance.add(canopy,offset(over,side,0,sy+.028-over[1],1.26),side,span*1.5,6,mark,.35,true);
     if(id!==201&&(portal||!enter.includes(front)&&i===0))sign(kit,id,offset(over,side,0,.6,.69),side,Math.min(6.2,span-.45),1.05,mark,[canopy],false,entries[id]);
    }
    if(!street&&style==='hotel'&&side===front&&level%2){
     const balcony=kit.member(id,'Balcony',offset(middle,side,0,-surfaceHeight/2+.128,.825),[span-.48,.25,1.34],side,'concrete',(p,b,h,l)=>{
      p.box(0,0,0,b,h,l,A.satin,slate);
      p.face(4,0,h*.5+.003,0,b-.091,l-.067,A.decking,pearl);
      p.face(5,0,-h*.5-.003,0,b-.234,l-.109,A.cedar,0xb9a489);
      p.face(0,0,.041,l*.5+.007,b-.083,.062,A.satin,brass);
      p.detail(2,()=>{
       for(const s of [-1,1]){
        p.box(.371*s*b,-.136,.097,.117,.096,.924,A.satin,iron);
        p.face(5,.371*s*b,-.192,.117,.061,.532,A.white)
       }
      })
     },facade,1,true);
     kit.member(id,'Balcony rail',offset(middle,side,0,-surfaceHeight/2+.827,1.4),[span-.48,1.15,.13],side,'metal',(p,b,h,l)=>{
      loggiaRail(p,b,h,l)
     },[balcony],1,true);
    }
   }
  }
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
   const u=x-width/2+(i+.5)*dx,v=z-depth/2+(j+.5)*dz;
   const below=supports[i*nz+j];
   if(lot.atrium&&rimDeck(kit,id,x,z,u,topY-slab*.5,v,dx,slab,dz,top,
    deckDraw(top||level+1===lot.step,level),below,deck))continue;
   const tile=kit.member(id,top?'Roof slab':'Floor slab',[u,topY-slab*.5,v],[dx,slab,dz],0,'concrete',
    deckDraw(top||level+1===lot.step,level),below,Math.max(1,Math.ceil(below.length*.5)));
   deck.push(tile);
  }
  if(lot.poster&&id%3!==0&&style!=='hotel'&&level===Math.min(2,levels-1)){
   const s=front,along=s%2?depth:width,reach=s%2?width:depth;
   const c=offset([x,baseY,z],s,-along*.5+1.05,0,reach*.5+.53);
   const near=walls.slice().sort((a,b)=>a.box.distanceToPoint(new T.Vector3(...c))-b.box.distanceToPoint(new T.Vector3(...c)));
   sign(kit,id,c,s,2.15,Math.min(10.8,2.8*floor),mark,[near[0]],true);
  }
  if(level===levels-2&&levels>=5&&style!=='loft'){
   const s=front,reach=s%2?width:depth;
   const c=offset([x,baseY,z],s,0,0,reach*.5+.43);
   const point=new T.Vector3(...c),holders=walls.filter(m=>m.box.distanceToPoint(point)<3);
   if(holders.length)sign(kit,id,c,s,Math.min(9,(s%2?depth:width)*.7),2.6,mark,holders,false,entries[id]);
  }
  if(top||level+1===lot.step){
   for(const side of [0,1,2,3] as const){
    const n=side%2?nz:nx,b=(side%2?depth-.42:width)/n,l=side%2?width:depth;
    for(let i=0;i<n;i++){
     const c=offset([x,topY+.26,z],side,(i+.5-n*.5)*b,0,l/2-.11);
     // Leave the two garden walk entrances flush with the stepped roof.
     const access=side===1&&((id===211&&!top&&i===1)||(id===213&&top&&i===1));
     const length=access?(b-3.54)/2:b;
     for(const end of access?[-1,1]:[0]){
      const at=offset(c,side,end*(b-length)*.5,0,0);
      kit.member(id,'Parapet',at,[length,.52,.21],side,'concrete',(p,w,h,d)=>{
      parapet(p,w,h,d,style,top);
      if(steel||i===0)p.face(0,0,.038,.112,w-.09,.054,accent);
      },carriers(at[0],at[2],deck));
     }
    }
   }
  }
  prev=deck;decks.push(deck);all=deck;
 }
 const roof=sy+levels*floor,b=w-setbacks*2,l=d-setbacks*2;
 const install=(u:number,v:number,type:Parameters<typeof equipment>[3])=>{
  const bearings=type==='pad'?all.filter(t=>t.box.distanceToPoint(new T.Vector3(x+u,roof,z+v))<4.15):carriers(x+u,z+v);
  return equipment(kit,id,[x+u,roof,z+v],type,bearings,mark);
 };
 if(lot.atrium){
  // Service runs sit outside the marked flight corridor, including at
  // the narrowest upper setback. Keep approach and exit clear of fans.
  const trim=[201,210,221,222,225].includes(id)?2.04:.58;
  if(b/2-trim>=6.28)install(-b/2+trim+1.84,0,'chiller');
  if(l/2-trim>=5.0)install(-.11*b,l/2-trim-1.19,'chiller');
  if(l/2-trim>=6.57&&b>16)install(-.14*b,-l/2+trim+1.91,style==='loft'?'tank':'solar');
  if(lot.antenna)install(b/2-trim-.77,l/2-trim-.81,'mast');
 }else if(lot.pad&&b>=13&&l>=13){
  install(0,0,'pad');if(b>20.45)install(-b*.3,0,'chiller');
 }else {
  if(b>=10&&l>=10)install(-b*.21,-l*.21,style==='loft'?'tank':'stair');
  install(b*.23,-l*.22,'chiller');
  if(l>12&&b>13)install(-b*.21,l*.24,id%3?'solar':'chiller');
  if((l>14&&b>14)||lot.antenna)install(b*.24,l*.22,lot.antenna?'mast':style==='works'?'tank':'chiller');
 }
 return {lot,roof,top:all,levels:decks};
}
