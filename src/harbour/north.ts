import type {HarbourKit,Member,Point,Pen} from './kit.ts';
import type {Built} from './buildings.ts';
import {Tile as A} from './atlas.ts';
import {letters} from './lettering.ts';
import {coping} from './terraces.ts';
import {closest,cornerPoint,shaped,rimHull,pair,rolled,suspend,wrap,face,bronze,coal,nickel,porcelain,blueblack,steel,soot} from './sections.ts';

type Ring=[Point,Point,Point,Point];
type Floor={x:number,y:number,z:number,w:number,d:number,r:number};
const pi=Math.PI;
const polar=0x83c9cf,ceramic=0xdad6ce,amber=0xc88852,cyan=0x70eaff;
const corners=(c:Floor):Ring=>[
 [c.x-c.w/2,c.y,c.z+c.d/2],[c.x+c.w/2,c.y,c.z+c.d/2],
 [c.x+c.w/2,c.y,c.z-c.d/2],[c.x-c.w/2,c.y,c.z-c.d/2]
];
function splice(a:Floor,b:Floor,k:number,rim=0):Floor{
 const mix=(l:number,h:number)=>l+k*(h-l);
 return {x:mix(a.x,b.x),z:mix(a.z,b.z),y:mix(a.y,b.y),r:mix(a.r,b.r)+rim,
  w:mix(a.w,b.w)+2*rim,d:mix(a.d,b.d)+2*rim}
}
// Crescent lift shafts peel away from the existing occupied floor plates.
// Height, outward bow and the narrowing at the top are independent so the
// silhouettes separate even when viewed lengthwise along the northern road.
function spine(kit:HarbourKit,b:Built,k:-1|1){
 const {lot:l,roof}=b,meridian=l.id===225,cobalt=l.id===224;
 const y0=b.levels[l.step!-1][0].box.max.y;
 const startZ=l.z+l.d*.5-l.setback!;
 const steps=meridian?14:cobalt?11:9;
 const reach=meridian?(k>0?24:12):cobalt?1.5:4;
 const paint=meridian?porcelain:cobalt?0x8098a8:0x739595;
 const trim=meridian?bronze:cobalt?nickel:0x588594;
 const glass=meridian?0x96aebb:cobalt?0x6b8aab:polar;
 const point=(t:number):Floor=>{
  const phase=cobalt?0:meridian?Math.sin(pi*t):Math.sin(pi*t)**2,nose=cobalt?0:Math.pow(Math.max(0,(t-.74)/.26),2);
  const x=l.x+k*((l.w/2-l.setback!)*(.746+.251*phase)-nose*(meridian?1.4:.2));
  const y=y0+(roof+reach-y0)*t;
  const relief=1+(meridian?3.02:cobalt?.91:1.74)*phase;
  const w=(meridian?4.64:cobalt?3.45:3.93)+phase*1.4-nose*2.1;
  const d=(meridian?4.8:3.82)+phase*2.66-nose*2.22;
  return {x,y,z:startZ+relief,w,d,r:Math.min(w,d)*(cobalt?.085:meridian?.4:.22)}
 };
 let prev:Member|undefined;
 for(let i=0;i<steps;i++){
  const a=point(i/steps),c=point((i+1)/steps);
  const lev=Math.min(l.levels-1,Math.max(0,Math.round((a.y-.165)/4.12)-1));
  const support=closest(b.levels[lev],[a.x,a.y,startZ]);
  const seats:Member[]=prev?[prev]:[support];
  if(i&&a.y<roof-.65&&i%3===0)seats.push(support);
  const skin=(q:Floor,f:number,r=0):Point=>[q.x+q.w*f,q.y,q.z+q.d*.5+r];
  const stage=shaped(kit,l.id,'Lift spine',corners(a),corners(c),'metal',p=>{
   const section=(u:number,r=0)=>splice(a,c,u,r);
   wrap(p,a,section(.094),A.satin,paint,4,1);
   wrap(p,section(.094),section(.137),A.slat,coal,4);
   wrap(p,section(.137),section(.92),A.vision+(i+1)%4,glass,5);
   wrap(p,section(.92),c,A.satin,paint,4,2);
   for(const t of [.39,.657])wrap(p,section(t,.023),section(t+.014,.023),A.satin,trim,4);
   for(const s of pair){
    const piste=(u:Floor):Point=>[u.x+s*u.w*.49,u.y,u.z];
    const stripe=(u:Floor):Point=>[u.x+s*u.w*.489,u.y,u.z+u.d*.113];
    p.beam(piste(a),piste(c),.35,.29,A.satin,paint);
    p.beam(stripe(a),stripe(c),.13,.16,A.satin,trim);
    p.beam(skin(a,s*.071,.018),skin(c,s*.071,.018),.09,.089,A.satin,coal)
   }
   if(i%3===0&&a.y<roof-.65){
    const seat:Point=[a.x,support.box.max.y,startZ-.12];
    p.beam(seat,[a.x,a.y+.63,a.z],.69,a.w*.82,A.satin,blueblack);
    p.beam([a.x,seat[1]+.09,seat[2]],[a.x,a.y+.167,a.z+.7],.21,a.w*.68,A.satin,trim)
   }
   if(i===steps-1){
    rolled(p,c.x,c.y+.058,c.z,c.w+.032,.123,c.d+.032,c.r,A.satin,trim,4);
    p.cylinder(c.x,c.y+.191,c.z,.148,.142,A.crimson,0xffffff,8)
   }
  },seats);
  kit.signals.quad(stage,skin(a,-.026,.024),skin(c,-.026,.024),skin(c,.026,.024),skin(a,.026,.024),
   a.y,c.y,meridian?0xffcd88:cobalt?0x869aff:cyan,k*(meridian?9.81:6.42),41.2,1.36);
  prev=stage
 }
}
function floorPlate(p:Pen,w:number,d:number,h:number,upper:boolean,radius:number){
 const foot={w:w-1.9,d:d-1.046,y:-h*.5,r:radius-.56},rim={w,d,y:h*.5,r:radius};
 const edge={...rim,y:h*.5-.22};
 if(!upper)wrap(p,foot,edge,A.satin,0x797e7b,6,1);
 else wrap(p,{...rim,y:-h*.5},edge,A.perforated,blueblack,6,1);
 wrap(p,edge,rim,A.satin,ceramic,6,2);
 rolled(p,0,h*.5-.254,0,w+.037,.071,d+.037,radius,A.gold,0xffffff,6,0);
 for(const k of pair){
  const a=k*w*.29;
  p.box(a,-h*.5-.037,0,.163,.092,d*.71,A.satin,bronze);
  p.face(5,a,-h*.5-.087,.627,.085,d*.43,A.white)
 }
}
// Oval observation rooms sit outside the street-facing elevation. The
// window band, floor and sunshade can fail separately from the core.
function observatory(kit:HarbourKit,b:Built,level:number,name:string,w:number,d:number,shift:number){
 const {lot:l}=b;
 const y=b.levels[level-1][0].box.max.y,x=l.x+shift;
 // The three lounges share the same mounting points, overall dimensions
 // and landing height. The room corners and hull are cut to one pattern.
 const rail=l.id===226,bank=l.id===223;
 const curve=rail?.218:bank?.379:.496;
 const front=l.z+l.d/2-(level>=(l.step??l.levels)?l.setback??0:0);
 const z=front+d*.5-.534,height=4.32;
 const mounts:Member[]=[];
 for(const s of pair){
  const at=x+s*w*.265;
  const base=b.levels[level-2];
  const q:Point=[at,base[0].box.max.y,front];
  const a={x:at,y:q[1],z:front,w:1.28,d:1.03,r:.17};
  const rim={x:at,y:y-.89,z:z+1.17,w:1.48,d:1.38,r:.33};
  mounts.push(shaped(kit,l.id,'Outlook brace',corners(a),corners(rim),'metal',p=>{
   p.taper(corners(a),corners(rim),A.satin,steel);
   p.beam(q,[at,y-.86,z+1.51],.29,.74,A.satin,bronze);
   p.box(at,y-.926,z,1.46,.37,d*.62,A.satin,coal)
  },[closest(base,q)]))
 }
 const bottom=kit.member(l.id,'Observation deck',[x,y-.49,z],[w,.98,d],0,'metal',p=>floorPlate(p,w,d,.98,false,d*curve),mounts);
 rimHull(bottom,w,d,.98,d*curve);
 const wall=kit.member(l.id,'Outlook lounge',[x,y+height*.5,z],[w-.87,height,d-.72],0,'glass',(p,b,h,e)=>{
  const r=e*curve;
  rolled(p,0,0,0,b,h,e,r,A.vision+(rail?2:bank?3:1),bank?0xc7b299:0xb7cace,7);
  // Turn each jamb around the glazing. On Bay Line the upper sunbreak
  // continues round the side, while Hana has full-height bronze fins.
  const arc=(s:number,t:number,y:number,v:number)=>cornerPoint({w:b+2*v,d:e+2*v,r:r+v,y},s,t);
  for(const side of [0,1,2,3]){
   const count=rail?2:bank?4:3;
   for(let n=0;n<count;n++){
    const t=(n+.5)/count;
    p.beam(arc(side,t,-h*.5,.081),arc(side,t,h*.5,.081),bank?.127:.075,bank?.219:.141,A.satin,bank?bronze:steel)
   }
   if(rail)for(let j=0;j<4;j++)
    p.beam(arc(side,j/4,1.577,.112),arc(side,(j+1)/4,1.577,.112),.242,.313,A.satin,porcelain)
  }
  if(curve<.48)for(const s of pair){
   const span=e-2*r;
   p.box(s*(b*.5+.061),0,0,.183,h-.784,.128,A.satin,bank?bronze:steel);
   if(rail)p.box(s*(b*.5+.097),1.577,0,.28,.242,span,A.satin,porcelain);
   else p.face(s===1?1:3,s*(b*.5+.007),-.931,0,span,.652,A.frit,bronze)
  }
  for(const k of pair){
   rolled(p,0,k*(h*.5-.21),0,b+.132,.375,e+.132,r,A.satin,blueblack,6,0);
   rolled(p,0,k*(h*.5-.516),0,b+.094,.075,e+.105,r,A.satin,amber,6,0)
  }
  const run=b-2*r;
  const n=rail?5:bank?8:6;
  for(let j=0;j<=n;j++){
   const u=run*(j/n-.5);
   p.box(u,0,e/2,bank?.097:.124,h,.18,A.satin,bank?bronze:nickel);
   if(j===n)continue;
   const center=u+run/(2*n);
   p.face(0,center,-.068,e/2+.017,run/n-.146,h-1.15,A.room+((j+l.id)%4),0xc3c7c5);
   if(bank){
    p.box(u+.139,0,e/2+.101,.044,h-.759,.27,A.satin,bronze);
    p.box(center,-1.365,e/2+.072,run/n-.072,.367,.294,A.slat,coal)
   }else if(rail){
    p.box(center,1.577,e/2+.104,run/n,.242,.311,A.satin,porcelain);
    p.face(0,center,-1.026,e/2+.027,run/n-.173,.409,A.frit,steel)
   }else if(j%2===0){
    p.beam([u+.118,-1.92,e/2+.12],[u+.546,1.92,e/2+.149],.142,.327,A.satin,nickel)
   }
  }
 },[bottom]);
 rimHull(wall,w-.87,d-.72,height,(d-.72)*curve);
 const top=kit.member(l.id,'Observation roof',[x,y+height+.46,z],[w+1.09,.92,d+.91],0,'metal',(p,b,h,e)=>{
  floorPlate(p,b,e,h,true,e*curve);
  p.detail(1,()=>coping(p,b,e,e*curve,h/2+.013,6,bank?bronze:nickel,rail?A.ice:A.gold));
  const steps=rail?3:bank?5:4,run=b*.64;
  for(let n=0;n<steps;n++){
   const u=run*((n+.5)/steps-.5);
   p.face(4,u,h/2+.018,0,run/steps-.072,e*.56,rail&&n===1?A.grate:bank?A.skylight:A.solar);
   p.box(u,h/2+.031,e*.299,run/steps-.064,.044,.096,A.satin,bank?bronze:steel)
  }
 },[wall]);
 rimHull(top,w+1.09,d+.91,.92,(d+.91)*curve);
 const plate=kit.member(l.id,'Outlook nameplate',[x,y+height+.467,z+d/2+.411],[w*.623,1.619,.271],0,'metal',(p,b,h,e)=>{
  rolled(p,0,0,0,b,h,e,.117,A.satin,coal,3);
  letters(p,name,0,.035,.266,b-.88,1.028,bank?A.gold:A.white,.093,.13,4.91);
  for(const s of pair){
   p.box(s*b*.38,0,-.194,.131,1.414,.233,A.satin,steel);
   p.box(0,s*.761,0,b-.033,.089,.32,A.satin,bank?bronze:nickel)
  }
  p.face(2,0,0,-.143,b-.39,h-.219,A.slat,blueblack)
 },[top],1,true);
 kit.radiance.add(plate,[x,y+height+.467,z+d/2+.699],0,w*.821,3.24,bank?'#ffbc72':'#8bd9ff',.198)
}


// Two inclined ribs leave clear sky over the landing pad. Their extrusion
// follows the local normal of the arch, including its nearly vertical feet.
function tidal(kit:HarbourKit,left:Built,right:Built){
 const center=101.5,y=left.roof,z=-139;
 const steps=18;
 for(const side of pair){
  const lift=side===1?25.76:19.4,row:Member[]=[];
  const frame=(u:number,dr:number,depth:number):Point=>{
   const t=u*pi,s=Math.sin(t),c=Math.cos(t);
   return [center-(10.61+dr)*c,y+(lift+dr)*s,z+side*(6.82-4.27*s)+depth]
  };
  const tube=(t:number):Ring=>[frame(t,.81,1.13),frame(t,-.81,1.13),frame(t,-.81,-1.13),frame(t,.81,-1.13)];
  for(let j=0;j<steps;j++){
   const t=j/steps,f=(j+1)/steps;
   const start=tube(t),end=tube(f);
   const part=shaped(kit,260,'Tidal arch',start,end,'metal',p=>{
    p.taper(start,end,A.satin,porcelain);
    face(p,start[3],start[2],start[1],start[0],A.slat,steel);
    face(p,...end,A.slat,steel);
    for(const s of pair){
     const a=frame(t,.653,s*1.12),b=frame(f,.653,s*1.12);
     p.beam(a,b,.237,.207,A.satin,steel);
     p.beam(frame(t,-.47,s*1.14),frame(f,-.47,s*1.14),.124,.147,A.satin,bronze)
    }
    const q=(u:number,d:number)=>frame(u,d,side*1.149);
    if(side===1)face(p,q(t,-.348),q(f,-.348),q(f,.44),q(t,.44),A.slat,blueblack);
    else face(p,q(f,-.348),q(t,-.348),q(t,.44),q(f,.44),A.slat,blueblack);
    // The two landings have independent steel shoes with exposed
    // maintenance seams. Carry the joint along the actual tilted rib.
    if(j===0||j===steps-1){
     const u=j===0?t:f,v=j===0?t+.011:f-.011;
     for(const s of pair){
      p.beam(frame(u,-.927,s*1.078),frame(u,.927,s*1.078),.291,.373,A.satin,steel);
      p.beam(frame(v,-.841,s*1.091),frame(v,.841,s*1.091),.136,.258,A.satin,bronze)
     }
    }
    p.detail(1,()=>{
     for(const s of pair)p.beam(frame(t,.713,s*.927),frame(t,-.684,s*.927),.098,.137,A.satin,nickel)
    });
    p.beam(frame(t,-.838,0),frame(f,-.838,0),.165,.529,A.satin,coal);
    p.beam(frame(t+.003,-.932,0),frame(f-.003,-.932,0),.083,.143,A.jade);
    if(side===-1&&j>0&&j<steps-1){
     const mate=(u:number):Point=>[center-10.61*Math.cos(u*pi),y+25.76*Math.sin(u*pi),z+6.82-4.27*Math.sin(u*pi)];
     p.beam(frame(t,0,0),mate(t),.19,.231,A.satin,nickel);
     if(j%2===1)p.beam(frame(f,0,0),mate(t),.149,.157,A.satin,bronze)
    }
   });
   const edge=(u:number,r:number)=>frame(u,r,side*1.165);
   kit.signals.quad(part,edge(t,-.125),edge(f,-.125),edge(f,.141),edge(t,.141),
    60*t,60*f,cyan,side*6.17,36,1.41);
   row.push(part)
  }
  suspend(row,closest(left.top,frame(0,0,0)),closest(right.top,frame(1,0,0)))
 }
 const decks=kit.members.filter(m=>m.actor===260&&m.role==='Skywalk deck');
 for(const deck of decks){
  const {min,max}=deck.box;
  for(const k of pair){
   const a:Point=[min.x,max.y-.259,z+k*2.716],b:Point=[max.x,max.y-.259,z+k*2.716];
   kit.signals.strip(deck,a,b,.18,min.x,max.x,0x69ffdd,k*4.4,18)
  }
 }
}
export function skyline(kit:HarbourKit,buildings:Built[]){
 const tower=(id:number)=>buildings.find(v=>v.lot.id===id)!;
 for(const k of pair)spine(kit,tower(225),k);
 spine(kit,tower(222),-1);
 spine(kit,tower(224),1);
 observatory(kit,tower(221),11,'FLUX',19.41,7.15,1.74);
 observatory(kit,tower(223),8,'HANA',15.29,6.35,-1.108);
 observatory(kit,tower(226),14,'BAY LINE',18.18,7.85,1.073);
 tidal(kit,tower(227),tower(228))
}
