import {acrossWater} from './estuary.ts';
import {Tile as A,randomUnit} from './atlas.ts';
import type {HarbourKit,Point,Side,Pen} from './kit.ts';
import {pair} from './sections.ts';

const iron=0x243947,steel=0x72848c,pearl=0xd2d9d9,pier=0x566570;
function suspension(kit:HarbourKit){
 // The two red aircraft lights distinguish this end of the island at night.
 const p=kit.pen([-295,0,-16],1,true);
 for(let i=0;i<31;i++){
  const u=24*(i-15);
  p.box(u,19,0,24,2.4,18,A.stone,0x687d88);
  p.box(u,20.26,0,24,.14,16,A.metal,iron);
  p.face(4,u,20.343,0,24,.17,A.metal,0xeac47b);
  for(const k of [-1,1]){
   p.box(u,20.38,k*8.6,24,.85,.69,A.metal,steel);
   p.face(k===1?0:2,u,20.43,k*8.97,24,.054,A.satin,pearl);
   p.box(u,22.96,8.41*k,.23,5,.27,A.metal,iron);
   p.box(u,25.5,7.79*k,.31,.24,1.7,A.gold);
  }
  if(Math.abs(i-15)>9&&i%2===0)p.box(u,7.5,0,4.6,22,6.6,A.stone,pier);
 }
 for(const u of [-126,126]){
  p.box(u,.74,0,18.8,8.1,31.5,A.stone,pier);
  for(const k of [-1,1]){
   p.beam([u,4,k*12],[u,72,k*6.65],4.6,5.2,A.stone,pearl);
   p.beam([u,72,k*6.65],[u,100,k*1.1],4.6,5.2,A.metal,0x999d94);
   p.beam([u,22,k*10.4],[u,72,k*6.8],.176,.177,A.satin,0xb2a896);
   for(const s of [-1,1])for(let j=0;j<11;j++){
    p.beam([u,68+j*2.83,k*(6.65-j*.52)],[u+s*(12+11*j),20.46,k*8.47],.114,.114,A.satin,0xacaea7);
   }
  }
  p.box(u,44,0,3.45,2.76,18,A.stone,pearl);
  p.box(u,100.4,0,4.2,1.89,5.2,A.metal,iron);p.box(u,101.7,0,.92,.8,.92,A.crimson);
 }
}
function ship(p:Pen,cargo:boolean,color:number){
 const lens=cargo?1:.58;
 const section=(y:number,x:number,z:number):Point[]=>[[-x*.93*lens,y,z],[x*.67*lens,y,z],[x*.96*lens,y,z*.42],[x*lens,y,0],[x*.96*lens,y,-z*.42],[x*.67*lens,y,-z],[-x*.93*lens,y,-z],[-x*lens,y,-z*.73],[-x*lens,y,z*.73]];
 const base=section(-2.84,21.92,5.61),deck=section(-.6,23.4,6.2);
 p.taper(base,deck,A.metal,color);p.taper(deck,section(-.31,23.35,6.31),A.metal,pearl);
 p.box(-2.2*lens,-.43,0,38.9*lens,.36,12.2,A.metal,steel);
 p.box(19*lens,-.4,0,5.35*lens,.39,6.63,A.metal,steel);
 p.box(-15*lens,1.31,0,lens*8.1,3.28,9.88,A.metal,pearl);
 p.box(-14*lens,3.82,0,8.6*lens,1.79,10.57,A.blue+1);
 p.box(-14*lens,4.86,0,8.9*lens,.32,10.99,A.metal,pearl);
 p.box(-16*lens,6,0,1.53,2.8,1.3,A.metal,color);
 p.box(-13*lens,6.92,0,.29,4.1,.26,A.metal,steel);p.box(-13*lens,9,0,.25,.4,.26,A.crimson);
 if(cargo){
  for(let j=0;j<4;j++)for(let k=0;k<3;k++){
   const base=[0x773e30,0x475965,0x764534,0x817761][(j+k*k)%4];
   p.box(-7+j*6.32,1.2,(k-1)*3.54,6,2.88,3.27,A.cargo,base);
   if(j===1||j===2&&k===1)p.box(-7+j*6.32,4.12,(k-1)*3.54,6,2.88,3.27,A.cargo,color)
  }
 }else{
  p.box(2.2,1.4,0,15,3.42,10.62,A.metal,pearl);
  p.box(2.2,2,0,14.2,1.55,10.76,A.office+2);
  p.box(2,3.28,0,15.6,.49,11,A.metal,color);
 }
}
export function inlet(kit:HarbourKit){
 acrossWater(kit);
 suspension(kit);
 // Most of the channel is negative space. The few vessels sit at real
 // moorings or well clear of the bridge pylons.
 for(const [x,z,side,cargo,paint] of [
  [-222,104,1,1,0x3c494d],[196,111,3,0,0x405057],
  [94,202,0,1,0x543a31],[52,-214,2,0,0x344956]
 ])ship(kit.pen([x,0,z],side as Side,true),!!cargo,paint);
}
// Moored container stacks and sheds on the port side. They meet the far
// end of the railway at a covered service station, clear of gantry paths.
export function terminal(kit:HarbourKit){
 const p=kit.pen([-10,0,274],0,true),rand=randomUnit(9524);
 p.box(0,-.76,0,284,4.1,55,A.stone,steel);
 p.box(0,7.23,2,28,12,43,A.stone,0x566473);
 p.box(0,15.5,2,31,4.6,45,A.grille,iron);
 p.box(0,8,-19,12,7.5,1,A.metal,0x151923);
 p.box(0,13,-20.69,13.5,.49,.5,A.crimson);
 p.box(0,17.95,0,32,.76,47,A.roof);
 for(const k of [-1,1]){
  for(let j=0;j<8;j++)for(let i=0;i<4;i++){
   const h=Math.floor(rand()*3.3);
   for(let l=0;l<h;l++)p.box(k*(24+j*13.35),2.72+2.92*l,(i-1.5)*8.51,12.3,2.83,6.74,A.cargo,[0x7d4033,0x3c5363,0x787768,0x566670][Math.floor(rand()*4)])
  }
 }
 // The tracks enter the dock throat and continue inland under a roof.
 // An embankment connects the former floating port block to the shore.
 for(let i=0;i<9;i++){
  const u=(i-4)*31.4;
  const reach=112+Math.abs(i-4)*12;
  p.box(u,-1.289,27.5+reach*.5,31.4,5.13,reach,A.precast,0x6d7172);
  p.face(4,u,1.282,27.5+reach*.5,31.38,reach,A.seam,0x8b908d);
  if(i===4){
   for(const k of pair){
    p.box(2.46*k,8.31,58,4.46,.51,78,A.rail);
    p.box(5.07*k,5.82,58,.83,9.38,78,A.precast,0xb9b3a3)
   }
   p.box(0,12.58,59,12,6.2,77,A.slat,0x657580);
   p.box(0,15.93,59,13,.62,78,A.roof);continue
  }
  const height=6.75+rndHeight(i);
  p.box(u,1+height*.5,55,24,height,47,A.seam,i%2?0x8d9594:0x636e72);
  p.box(u,1+height,55,25,.52,48,A.roof);
  for(let j=0;j<3;j++)p.box(u-7.2+j*7.2,height+1.41,55,2,.31,45,A.skylight);
  p.box(u,height*.52,31.31,18,3.27,.52,A.slat,0x394149);
  if(i%3===1)p.box(u+4,height+2.58,37,1.2,3.92,1.54,A.satin,0x8b8b83)
 }
 function rndHeight(i:number){return 2+Math.sin(4.78*i)*2.24}
}
