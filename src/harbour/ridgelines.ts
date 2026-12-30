import {harbourPolish} from './polish.ts';
import {coping} from './ward-finish.ts';
import {Pen,type HarbourKit,type Member,type Point,type Side} from './kit.ts';
import {type Built,offset} from './buildings.ts';
import {Tile as A} from './atlas.ts';
import {design} from './elevations.ts';
import {face,shaped,steel,blueblack,coal,nickel,bronze,pair} from './sections.ts';

// Each profile runs around one existing parapet, in metres above that
// parapet. Reading from the street, 0 is the main face, 2 its opposite.
// Leave the middle of the roof free for the existing access and equipment.
type Run=[number,number[],number?];
const cuts:Record<number,Run[]>={
 201:[[1,[.3,.42,1.45,2.46,1.5,.46,.3]],[3,[.3,1.43,2.29,2.29,.42,.3]]],
 202:[[2,[.38,2.1,.42,2.1,.42,2.1,.38]],[1,[.36,.36,.86,.86,.36]]],
 210:[[0,[.45,.45,1.27,1.27,2.38,2.38,1.27,1.27,.45,.45]]],
 211:[[1,[.33,.47,.84,1.61,2.28,2.84]],[3,[1.72,1,.56,.24]]],
 212:[[3,[.27,1.82,.42,1.82,.27]],[1,[.27,1.82,.42,1.82,.27]]],
 213:[[2,[.46,1.2,1.53,1.14,.67,.37,.41,1.09]]],
 214:[[0,[.28,.61,.61,.6,.86,1.29,1.71]],[2,[1.23,.4,.39]]],
 215:[[2,[.31,3.38,.39,3.38,.39,3.38,.29]],[1,[.35,.51,1.37,1.42]]],
 216:[[2,[.29,.71,1.71,3.63,2.71,.77,.38]],[1,[.31,.42,1.14,2.66]]],
 217:[[1,[.33,1.04,2.33,5.24,3.75,1.06,.27]],[3,[.27,1.06,3.75,5.24,2.33,1.04,.33]]],
 220:[[0,[.53,.53,2.2,2.2,3.94,3.94]],[2,[3.94,3.94,2.2,2.2,.53,.53]]],
 221:[[1,[.49,3.29,1.61,4.67,1.61,3.29,.47]]],
 222:[[3,[.33,1.91,2.88,3.32,3.19,1.83,.38]],[2,[.46,1.56,2.7,1.56,.46]]],
 223:[[2,[.42,.73,2.18,2.31,2.32,2.18,.73,.42]]],
 224:[[3,[.26,1.78,2.33,3.7,6.54]],[2,[6.54,3.66,1.89,.47,.32]]],
 225:[[2,[.6,2.74,5.81,3.76,.47,.44,6.17,9.11,4,1.19]]],
 226:[[1,[.38,2.35,2.05,1.66,1.23,.92,.39]],[3,[.4,.73,1.24,1.8,2.21,2.6,.39]]],
 227:[[3,[.44,1.05,1.64,2.57,4.47,6.23]]],
 228:[[1,[7.43,5.65,3.48,1.94,.53,.39]],[2,[.3,1.98,4.01,5.66]]],
 229:[[2,[.38,.92,1.68,2.63,3.1,3.57]],[1,[.28,.48,.93,1.37,1.83]]],
 230:[[3,[.34,1.55,2.46,2.89,2.52,1.2,.4]]],
 231:[[1,[.33,.64,.95,1.25,1.73,2.52,3.37]]],
 232:[[0,[.32,.9,1.26,1.35,1.24,.9,.32]],[2,[.33,.9,1.33,1.33,.89,.33]]],
 233:[[0,[.43,1.26,1.47,.77,.31,.68,.98,.49]]],
 234:[[2,[.36,2.59,.51,2.59,.51,2.59,.51,2.59,.38]]],
 240:[[0,[.48,.48,1.39,1.39,2.61,2.61,1.39,1.39,.48,.48]]],
 241:[[1,[1.73,1.26,.77,.44]],[3,[.44,.77,1.26,1.73]]],
 242:[[1,[.34,1.41,2.46,1.45,.34]],[3,[.34,1.45,2.46,1.41,.34]]],
 243:[[0,[.42,1.77,.34,1.77,.34,1.77,.42]]],
 244:[[3,[.31,2.74,.31,2.74,.31]],[1,[.31,2.74,.31,2.74,.31]]],
 245:[[2,[.39,.49,1.36,5.3,1.77,.47,.31,2.46,3.55]]],
 246:[[1,[.46,1.76,.36,1.76,.46]],[3,[.46,1.76,.36,1.76,.46]]],
 247:[[2,[2.77,1.67,1.01,.41,.64,1.36,2.11]]],
 248:[[0,[.32,.81,1.46,3.7,2.43,.71,.39]],[2,[.36,1.3,1.98,.37]]]
};
type Corners=[Point,Point,Point,Point];
function cap(kit:HarbourKit,owner:Member,at:Point,side:Side,width:number,h0:number,h1:number){
 const s=design[owner.actor],e=s.cap;
 const glazing=e==='sail'||e==='cowl'||e==='ring'||e==='wave',louver=e==='comb'||e==='monitor'||e==='scoop';
 const depth=glazing?.335:louver?.461:.397;
 const a=width*.5,d=depth*.5,w=width-.024;
 const q=(x:number,v:number,z:number)=>offset(at,side,x,v,z);
 const low:Corners=[q(-a,0,d),q(a,0,d),q(a,0,-d),q(-a,0,-d)];
 const high:Corners=[q(-a,h0,d),q(a,h1,d),q(a,h1,-d),q(-a,h0,-d)];
 shaped(kit,324,'Crown panel',low,high,'metal',world=>{
  const p=new Pen(world.batch,at,side),l=-w/2,r=w/2;
  const tile=glazing?A.vision+2:louver?A.slat:e==='fork'?A.seam:A.perforated;
  const metal=glazing?0x93a6ae:louver?steel:blueblack;
  const sill=.046;
  if(harbourPolish)coping(p,owner.actor,e,w,d,h0,h1,s.trim);
  const height=(k:number)=>h0+(h1-h0)*k;
  const atHeight=(k:number,z:number,c:number):Point=>[w*(k-.5),c*height(k),z];
  face(p,[l,sill,d],[r,sill,d],[r,h1,d],[l,h0,d],tile,metal);
  face(p,[r,sill,-d],[l,sill,-d],[l,h0,-d],[r,h1,-d],A.slat,steel);
  face(p,[l,h0,d],[r,h1,d],[r,h1,-d],[l,h0,-d],A.satin,nickel);
  p.box(0,.072,0,width,.147,depth+.104,A.satin,coal);
  p.beam([l,h0-.042,0],[r,h1-.042,0],.121,depth+.089,A.satin,s.trim);
  for(const k of [0,1]){
   const h=height(k);
   p.box(w*(k-.5),h/2,0,.079,h,depth+.058,A.satin,steel,15)
  }
  if(e==='prow'||e==='fork'||e==='gable'){
   p.beam(atHeight(.023,d+.039,h0<h1?.111:.933),atHeight(.977,d+.039,h0<h1?.933:.111),.106,.13,A.satin,s.trim)
  }
  if(glazing||louver){
   const m=Math.max(2,Math.ceil(w/(glazing?1.33:.874)));
   for(let j=1;j<m;j++){
    const t=j/m;
    p.box(w*(t-.5),height(t)*.5,d+.034,.072,height(t),.119,A.satin,s.trim,11)
   }
  }
  if(Math.max(h0,h1)>1.09&&e!=='comb'){
   p.beam([l,h0-.103,d+.053],[r,h1-.103,d+.053],.032,.031,s.light,0xf1e6d6)
  }
  p.detail(2,()=>{
   if(Math.min(h0,h1)>.52){
    p.box(0,.211,-d-.05,w-.061,.09,.122,A.satin,bronze);
    p.face(2,0,.204,-d-.121,w*.53,.043,A.white)
   }
  })
 },[owner],true)
}
export function rooflines(kit:HarbourKit,buildings:Built[]){
 kit.lots.set(324,'Rooftop sun screens');
 const byId=new Map<number,Member[]>();
 for(const m of kit.members)if(m.role==='Parapet'){
  const list=byId.get(m.actor)??[];list.push(m);byId.set(m.actor,list)
 }
 for(const {lot,roof} of buildings){
  for(const [rel,shape] of cuts[lot.id]??[]){
   const side=((lot.front+rel)%4) as Side,along=side%2?lot.d:lot.w;
   const length=along-(lot.setback??0)*2-(side%2?.42:0);
   const rise=(u:number)=>{
    const x=Math.min(1,Math.max(0,u/length+.5))*(shape.length-1);
    const i=Math.min(shape.length-2,Math.floor(x));
    return shape[i]+(x-i)*(shape[i+1]-shape[i])
   };
   for(const m of byId.get(lot.id)??[]){
    if(m.side!==side||m.box.min.y<roof-.01)continue;
    const {min,max}=m.box;
    const centre:Point=[(min.x+max.x)/2,max.y,(min.z+max.z)/2];
    const u=(centre[0]-lot.x)*[1,0,-1,0][side]+(centre[2]-lot.z)*[0,-1,0,1][side];
    const span=side%2?max.z-min.z:max.x-min.x;
    const l=u-span/2,r=u+span/2;
    const split=[l];
    for(let k=1;k<shape.length-1;k++){
     const x=length*(k/(shape.length-1)-.5);
     if(x>l+.29&&x<r-.29)split.push(x)
    }
    split.push(r);
    for(let i=1;i<split.length;i++){
     const a=split[i-1],b=split[i];
     if(b-a<.36)continue;
     cap(kit,m,offset(centre,side,(a+b)*.5-u,0,0),side,b-a,rise(a),rise(b))
    }
   }
  }
 }
}

