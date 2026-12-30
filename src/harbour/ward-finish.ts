import type {Pen,Point} from './kit.ts';
import type {Lot} from './buildings.ts';
import {Tile as A} from './atlas.ts';
import {face,pair,steel,nickel,blueblack,bronze,coal,porcelain} from './sections.ts';

// Machined address inlays. A readable identifier for all of the actual
// parcel entrances with no font load, texture, extra mesh or hit target.
const strokes=[0x77,0x24,0x5d,0x6d,0x2e,0x6b,0x7b,0x25,0x7f,0x6f];
function number(p:Pen,n:number,x:number,y:number,z:number,scale:number,tile:number){
 const mask=strokes[n];
 for(let s=0;s<7;s++){
  if(!(mask&(1<<s)))continue;
  const bar=s%3===0;
  p.face(0,x+(bar?0:(s%3===1?-.32:.32)*scale),
   y+(bar?1-s/3:s<3?.5:-.5)*scale,z,
   scale*(bar?.609:.154),scale*(bar?.137:.838),tile)
 }
}
export function address(p:Pen,lot:Lot,x:number,y:number,z:number,space:number){
 const w=Math.min(.514,space-.339);if(w<.222)return;
 const metal=lot.style==='works'||lot.style==='lab'?steel:lot.style==='hotel'||lot.style==='loft'?bronze:nickel;
 p.box(x,y,z+.037,w,.742,.066,A.satin,metal,59);
 p.face(0,x,y+.14,z+.073,w-.038,.418,A.satin,coal);
 const digits=String(lot.id);
 for(let i=0;i<3;i++){
  number(p,Number(digits[i]),x+(i-1)*w*.289,y+.146,z+.078,Math.min(.111,w*.251),A.white)
 }
 p.face(0,x,y-.094,z+.073,w-.052,.027,A.jade+lot.mark);
 p.face(0,x,y-.233,z+.073,w-.052,.207,lot.style==='works'?A.hazard:A.district)
}

// Keep the outer skin of the opening flush. Deep inspection fittings
// occupy the soffit of the broad shop canopy, away from doors and stairs.
export function arcadeSoffit(p:Pen,w:number,h:number,d:number,slot:number){
 if(d<.8||w<2.35)return;
 const bottom=-h*.5,metal=slot%2?bronze:nickel;
 p.detail(1,()=>{
  p.box(0,bottom-.034,d*.5-.098,w-.043,.075,.171,A.satin,blueblack,43);
  p.face(0,0,bottom-.047,d*.5-.007,w-.142,.021,A.satin,metal);
  p.face(5,0,bottom-.079,d*.5-.109,w-.245,.057,A.satin,metal);
  // Splayed cavity between the blades. Black inside, silver on its lip.
  for(const side of pair){
   const x=side*(w*.5-.197);
   p.box(x,bottom-.039,0,.128,.096,d-.41,A.satin,coal,43);
   p.face(5,x,bottom-.091,-.042,.067,d-.56,A.satin,nickel);
  }
 });
 p.detail(2,()=>{
  const count=slot%3===0?3:2;
  for(let i=0;i<count;i++){
   const x=(i-(count-1)*.5)*(w-.98)/count;
   const a=-d*.29;
   p.box(x,bottom-.037,a,.56,.094,.277,A.satin,metal,43);
   p.face(5,x,bottom-.09,a,.492,.227,A.perforated,coal);
   p.face(5,x,bottom-.094,a,.341,.047,slot%3===2?A.ice:A.gold)
  }
 })
}

// The cap follows each real cut of a crown. All coordinates are local to
// the destructible crown panel. Leave flight terraces and pads untouched.
export function coping(p:Pen,id:number,shape:string,w:number,d:number,h0:number,h1:number,trim:number){
 if(w<.48)return;
 const high=Math.max(h0,h1),low=Math.min(h0,h1);
 const top=(u:number,v:number,z:number):Point=>[w*(u-.5),h0+(h1-h0)*u+v,z];
 const fin=shape==='fork'||shape==='prow'||shape==='gable';
 const solar=shape==='sail'||shape==='wave'||shape==='ring';
 const chimney=shape==='monitor'||shape==='comb'||shape==='scoop';
 const span=d+(fin?.174:solar?.129:.101);
 const rise=high>2.6?.117:.071;
 // Fold over a distinct crest. Low workshop monitors exhaust into a
 // louvred return. Prows use a folded lip and the glazed wings a visor.
 face(p,top(0,.016,span),top(1,.016,span),top(1,rise,-d),top(0,rise,-d),
  chimney?A.grate:A.satin,solar?porcelain:trim);
 face(p,top(0,-.071,span),top(1,-.071,span),top(1,.016,span),top(0,.016,span),A.satin,fin?trim:blueblack);
 for(const s of [0,1]){
  const a=top(s,-.072,span),b=top(s,.016,span),c=top(s,rise,-d),e=top(s,-.07,-d);
  if(s)face(p,a,e,c,b,A.satin,trim);else face(p,a,b,c,e,A.satin,trim)
 }
 if(w<.98||high<.68)return;
 p.detail(1,()=>{
  if(chimney){
   const n=Math.min(4,Math.max(1,Math.floor(low/.354)));
   for(let i=1;i<=n;i++){
    const t=i/(n+1);
    p.beam(top(.023,-h0*t,d+.081),top(.977,-h1*t,d+.081),.053,.126,A.satin,trim)
   }
  }else if(fin){
   const end=h1>h0?1:0;
   const inset=Math.min(.208,.237/w);
   const x=end===1?1-inset:inset;
   const tip=top(x,-.088,-d-.018);
   p.beam([tip[0],.109,tip[2]],tip,.119,.122,A.satin,trim);
   p.beam([0,.11,-d-.069],tip,.072,.093,A.satin,steel)
  }else if(solar&&high>1.58){
   p.beam(top(.018,-.19,-d-.074),top(.982,-.19,-d-.074),.085,.128,A.satin,nickel)
  }else if(low>.711){
   p.face(2,0,.39,-d-.012,w-.177,.238,id%2===0?A.slat:A.perforated,steel)
  }
 });
 if(high>2.8&&w>1.45){
  const t=h1>h0?.964:.036;
  const point=top(t,.014,-d*.51);
  p.box(point[0],point[1]+.069,point[2],.094,.117,.11,A.satin,coal);
  p.box(point[0],point[1]+.14,point[2],.079,.041,.084,A.crimson)
 }
}

