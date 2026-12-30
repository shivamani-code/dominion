import {harbourPolish} from './polish.ts';
import type {Built} from './buildings.ts';
import type {HarbourKit,Member,Point,Pen} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {bronze,blueblack,coal,nickel,porcelain,steel,soot,closest,face,pair,rolled,wrap,suspend,shaped} from './sections.ts';

// West archive terrace to the north museum wing. Traced through the actual
// blocks in metres. Piers sit in the back of the pavement or in the median.
// No footings in the traffic lanes, siege strip or the pedestrian circuit.
const route=[
 // x     z       deck     dz/dx    pier position z
 [-86.38,-37.2, 20.765, 0],
 [-46.4, -24.8, 20.88, .235,-25.12],
 [-13.1, -17.6, 21.67, .37,-25.19],
 [ 24.5,  -6.16,22.08, 0,-6.16],
 [ 59.9, -16.8, 21.41,-.59,-25.86],
 [ 99.9, -39.3, 19.04,-.365,-39.3],
 [118.53,-43.1, 16.645,0]
];
const id=300,half=3.14;
export type Section=(lateral:number,rise:number)=>Point;
export type Junction={a:Section,b:Section,seat:Member};
function station(i:number,t:number):Section{
 const [x,z,y,s]=route[i],[u,v,h,r]=route[i+1];
 const d=u-x,a=t*t*(3-2*t),b=t*(1-t)*(1-t),c=t*t*(t-1);
 const z0=z+(v-z)*a+(s*b+r*c)*d;
 const dz=6*t*(1-t)*(v-z)/d+s*(1-4*t+3*t*t)+r*(3*t*t-2*t);
 const length=Math.hypot(1,dz);
 return (k,j)=>[x+d*t-dz*k/length,y+a*(h-y)+j,z0+k/length]
}
function pier(kit:HarbourKit,i:number){
 const [x,z,y,,baseZ]=route[i],reach=z-baseZ;
 const height=y-2.26,base=.151,slim=i===3;
 const ratio=slim?.83:1,section=(height-base-1.36)/3;
 const foot=kit.member(id,'High line plinth',[x,base+.68,baseZ],[2.36*ratio,1.36,2.24*ratio],0,'concrete',(p,w,h,d)=>{
  rolled(p,0,-.39,0,w,.58,d,d*.4,A.precast,steel,6);
  const lower={w:w-.03,d:d-.03,y:-.12,r:d*.41};
  const upper={w:w-.32,d:d-.32,y:.48,r:d*.32};
  wrap(p,lower,upper,A.precast,porcelain,6);
  rolled(p,0,.573,0,w-.31,.21,d-.31,d*.34,A.satin,coal,6);
  for(const k of pair){
   p.face(k===1?0:2,0,-.377,k*(d*.5+.007),.57,.22,A.hazard);
   p.box(k*w*.32,-.37,0,.065,.47,d*.96,A.satin,steel)
  }
 });
 let last=foot;
 for(let j=0;j<3;j++){
  const u=base+1.36+(j+.5)*section,w=(j===0?2.03:1.73)*ratio,d=(j===0?1.84:1.54)*ratio;
  last=kit.member(id,'High line pier',[x,u,baseZ],[w,section,d],0,'concrete',(p,w,h,d)=>{
   const low={w,d,r:d*.38,y:-h*.5},high={...low,w:1.73*ratio,d:1.54*ratio,r:ratio*.55,y:h*.5};
   wrap(p,low,high,A.precast,0xd4d2c9,6,3);
   for(const k of pair){
    const s=k>0?1:3;
    p.beam([k*w*.5,-h*.5,0],[k*high.w*.5,h*.5,0],.12,.46,A.satin,blueblack);
    for(const z of [-.242,.242])
     p.beam([k*w*.5,-h*.5,z],[k*high.w*.5,h*.5,z],.096,.069,A.satin,bronze);
    p.face(s,k*((w+high.w)*.25+.068),0,0,.194,h*.32,A.perforated,steel)
   }
   rolled(p,0,h*.5-.131,0,high.w+.105,.25,high.d+.12,high.r,A.satin,steel,5);
   for(const k of pair){
    const q=k>0?0:2;
    p.box(0,0,k*d*.499,.63,h,.18,A.satin,blueblack);
    p.box(-.255,0,k*(d*.5+.098),.071,h,.041,A.satin,bronze);
    if(!j){
     p.face(q,0,-.21,k*(d*.5+.1),.556,1.21,A.district);
     p.face(q,0,1.04,k*(d*.5+.104),.079,.98,A.white)
    }else p.face(q,0,0,k*(d*.5+.108),.068,h-.65,A.gold);
    p.box(k*(w*.5-.061),0,-.19,.14,h,.17,A.satin,nickel);
   }
  },[last]);
 }
 // V-shaped struts share the pier cap but are severable in their own
 // right. An oblique hull follows each arm, including the long outriggers.
 const arms:Member[]=[];
 for(const k of pair){
  const a=x+k*.51,b=x+k*3.06,lo=height-(Math.abs(reach)>2?5.51:3.78);
  const shape=(x:number,y:number,z:number,dx:number,dz:number):[Point,Point,Point,Point]=>
   [[x-dx,y,z+dz],[x+dx,y,z+dz],[x+dx,y,z-dz],[x-dx,y,z-dz]];
  const endZ=z+k*route[i][3]*2.03;
  const bottom=shape(a,lo,baseZ,.46,.54),top=shape(b,height,endZ,.61,.72);
  arms.push(shaped(kit,id,'High line fork',bottom,top,'metal',p=>{
   p.taper(bottom,top,A.satin,0xa9b0ae);
   // Carry the fork's changing width into two cast-banded collars. The
   // flanges leave with this individual arm when the span shears away.
   const hoop=(u:number)=>shape(a+(b-a)*u,lo+(height-lo)*u,baseZ+(endZ-baseZ)*u,.505+.15*u,.588+.18*u);
   for(const t of [.161,.878]){
    const l=hoop(t),h=hoop(t+.047);
    p.taper(l,h,A.satin,steel);
    face(p,...h,A.satin,nickel);
    face(p,l[3],l[2],l[1],l[0],A.satin,blueblack)
   }
   for(const sign of pair){
    p.beam([a,lo,baseZ+sign*.535],[b,height,endZ+sign*.72],.35,.23,A.satin,coal);
    p.beam([a+k*.46,lo,baseZ+sign*.34],[b+k*.625,height,endZ+sign*.51],.17,.155,A.satin,bronze)
   }
  },[last]))
 }
 const wide=Math.abs(reach)>2;
 return kit.member(id,'High line bearing',[x,height+.39,z],[7.31,.78,3.66],0,'metal',(p,w,h,d)=>{
  rolled(p,0,0,0,w,h,d,1,A.satin,blueblack,5);
  rolled(p,0,-.2,0,w+.04,.13,d+.04,1,A.satin,nickel,5,0);
  for(const k of pair){
   p.box(k*2.17,.376,0,1.54,.32,2.68,A.slat,coal);
   p.face(k===1?0:2,0,.014,k*(d/2+.005),2.05,.197,A.gold);
   if(wide)p.box(k*2.68,-.37,0,.72,.34,1,A.satin,steel)
  }
 },arms)
}
export function span(kit:HarbourKit,a:Section,b:Section,index:number,junction=false){
 const corners=(left:number,right:number,y:number):[Point,Point,Point,Point]=>[a(right,y),b(right,y),b(left,y),a(left,y)];
 const stroke=(p:Pen,x:number,y:number,u:number,v:number,tile:number,color=0xffffff)=>{
  face(p,a(x,y),b(x,y),b(u,v),a(u,v),tile,color)
 };
 const strip=(p:Pen,x:number,y:number,w:number,h:number,tile:number,color:number)=>{
  stroke(p,x+w*.5,y+h*.5,x-w*.5,y+h*.5,tile,color);
  stroke(p,x-w*.5,y+h*.5,x-w*.5,y-h*.5,tile,color);
  stroke(p,x-w*.5,y-h*.5,x+w*.5,y-h*.5,tile,color);
  stroke(p,x+w*.5,y-h*.5,x+w*.5,y+h*.5,tile,color)
 };
 const body=shaped(kit,id,'High line box girder',corners(-1.48,1.48,-1.78),corners(-half,half,0),'metal',p=>{
  stroke(p,half,0,-half,0,A.decking,0x81898b);
  stroke(p,2.42,.009,-2.42,.009,A.rail,0xd6d7d2);
  stroke(p,.58,.014,-.58,.014,index%6===3?A.way:A.slat,0xd0cdc1);
  // Ribbed undertray and longitudinal service channels. The depth and
  // paint separation are visible even on the underside at street level.
  stroke(p,-1.46,-1.78,1.46,-1.78,A.seam,steel);
  strip(p,0,-1.81,.48,.13,A.satin,coal);
  // Work in the actual cross section rather than world Z. A light stays
  // the same width as the guideway turns north, even through the junction.
  const at=(t:number,k:number,y:number):Point=>{
   const l=a(k,y),r=b(k,y);
   return [l[0]+(r[0]-l[0])*t,l[1]+(r[1]-l[1])*t,l[2]+(r[2]-l[2])*t]
  };
  const tray=(c:number,start:number,end:number,width:number,y:number,tile:number,color=0xffffff)=>{
   face(p,at(start,c-width/2,y),at(end,c-width/2,y),at(end,c+width/2,y),at(start,c+width/2,y),tile,color)
  };
  p.detail(1,()=>{
   tray(0,.059,.942,.374,-1.879,index%6===0?A.hazard:A.perforated,steel);
   if(harbourPolish){
    // Power and coolant runs sit in the two channels inside the
    // lamp rails. Use the same spline stations at every curved joint.
    for(const s of pair){
     const x=s*.51;
     strip(p,x,-1.866,.107,.094,A.satin,s<0?bronze:steel);
     strip(p,x+s*.133,-1.834,.064,.084,A.satin,blueblack);
     for(const t of [.187,.813]){
      p.beam(at(t,s*.352,-1.917),at(t,s*.704,-1.917),.049,.044,A.satin,nickel);
      p.beam(at(t,s*.352,-1.786),at(t,s*.352,-1.917),.047,.044,A.satin,steel)
     }
    }
   }
   if(junction||index%5===0){
    // Broad inspection saddles where the route changes load path.
    for(const t of [.081,.913]){
     p.beam(at(t,-1.496,-1.846),at(t,1.496,-1.846),.199,.183,A.satin,steel);
     for(const s of pair){
      p.beam(at(t,s*1.466,-1.849),at(t,s*2.312,-.976),.185,.185,A.satin,nickel);
      p.beam(at(t,s*2.309,-.97),at(t,s*2.967,-.754),.153,.18,A.satin,blueblack)
     }
    }
   }
   // Recess at each expansion joint, with a bright stainless return.
   p.beam(at(.027,-1.482,-1.882),at(.027,1.482,-1.882),.104,.107,A.satin,blueblack);
   p.beam(at(.057,-1.47,-1.927),at(.057,1.47,-1.927),.036,.054,A.satin,nickel)
  });
  for(const k of pair){
   const skin=(l:number,y:number,r:number,v:number,tile:number,color=0xffffff)=>{
    if(k>0)stroke(p,l,y,r,v,tile,color);else stroke(p,-r,v,-l,y,tile,color)
   };
   skin(1.46,-1.78,1.82,-1.62,A.satin,nickel);
   skin(1.82,-1.62,2.23,-.93,A.precast,0xa29f99);
   skin(2.23,-.93,2.99,-.68,A.slat,blueblack);
   skin(2.99,-.68,half,-.37,A.satin,0x8f8676);
   skin(half,-.37,half,0,A.satin,porcelain);
   skin(half+.01,-.31,half+.01,-.15,A.satin,coal);
   skin(half+.016,-.27,half+.016,-.222,index%8===0?A.gold:A.white);
   strip(p,k*2.53,-.873,.156,.132,A.satin,bronze);
   strip(p,k*1.01,-1.786,.194,.193,A.satin,blueblack);
   strip(p,k*1.44,.061,.26,.112,A.satin,steel);
   strip(p,k*1.44,.128,.156,.04,A.satin,nickel);
   strip(p,k*2.36,.054,.093,.095,A.satin,bronze);
   p.detail(2,()=>{
    // Hinged access bays sit outside the running rails, including curves.
    const x=k*2.686;
    face(p,at(.098,x+.183,.016),at(.891,x+.183,.016),at(.891,x-.183,.016),at(.098,x-.183,.016),A.grate,steel);
    p.beam(at(.06,k*2.436,.022),at(.06,k*3.017,.022),.034,.127,A.satin,nickel);
    if(index%3===1)p.beam(at(.31,x,.03),at(.447,x,.03),.027,.149,A.gold,porcelain)
   });
   if(index%3!==1){
    const c=k*1.01;
    p.detail(1,()=>{
     p.beam(at(.24,c,-1.879),at(.76,c,-1.879),.116,.341,A.satin,coal);
     tray(c,.274,.726,.294,-1.942,A.satin,bronze);
     tray(c,.3,.7,.174,-1.948,index%5===2?A.gold:A.white);
     for(const j of [.267,.733])p.beam(at(j,c-.136,-1.947),at(j,c+.136,-1.947),.025,.027,A.satin,nickel)
    })
   }
   p.detail(2,()=>{
    tray(k*.568,.092,.922,.439,-1.786,A.perforated,blueblack);
    strip(p,k*.783,-1.818,.06,.081,A.satin,nickel);
    strip(p,k*1.302,-1.816,.071,.075,A.satin,steel);
    if(index%4===1){
     p.beam(at(.154,k*1.436,-1.811),at(.65,k*2.98,-.71),.129,.12,A.satin,bronze);
     p.beam(at(.65,k*2.98,-.71),at(.951,k*1.436,-1.811),.129,.12,A.satin,steel)
    }
   });
   p.beam(a(k*1.51,-1.777),a(k*2.99,-.667),.127,.12,A.satin,steel);
   p.beam(a(k*1.43,-1.807),a(0,-1.807),.112,.135,A.satin,steel)
  }
  // End diaphragms become visible when a neighbouring section falls.
  for(const q of [a,b]){
   const l=q===a?1:-1;
   face(p,q(-l*1.46,-1.776),q(l*1.46,-1.776),q(l*half,-.005),q(-l*half,-.005),A.slat,steel);
  }
 });
 for(const k of pair){
  if(junction&&k===1)continue;
  const edge=k*2.977;
  const stripe=k*(half+.019);
  const a0=a(stripe,-.246),b0=b(stripe,-.246);
  kit.signals.strip(body,a0,b0,.135,index*3,(index+1)*3,k>0?0x46dfff:0xff9468,k*13.3,52,1.32);
  if(index%2===0)kit.radiance.grid.put(body,a(k*1.05,-1.915),0,4.7,10.7,.73,k>0?'#84daff':'#ffe4b9',true);
  const rail=shaped(kit,id,'High line parapet',corners(edge-.16,edge+.16,0),corners(edge-.16,edge+.16,.91),'metal',p=>{
   strip(p,edge,.17,.32,.34,A.satin,blueblack);
   strip(p,edge,.88,.23,.119,A.satin,nickel);
   strip(p,edge,.46,.096,.048,A.satin,steel);
   strip(p,edge,.66,.064,.039,A.satin,steel);
   for(const t of [0,.5]){
    const at=(y:number)=>a(edge,y).map((v,i)=>v*(1-t)+b(edge,y)[i]*t) as Point;
    p.beam(at(.32),at(.86),.082,.117,A.satin,steel)
   }
   if(index%9===5){
    const l=edge+k*.169;
    if(k===1)stroke(p,l,.036,l,.31,A.hazard);
    else stroke(p,l,.31,l,.036,A.hazard)
   }
  },[body],true);
  if(index%6===4){
   const c=a(k*3.167,-.23);
   kit.radiance.add(rail,c,k>0?0:2,2.63,1.26,'#ffd7a5',.11)
  }
 }
 return body
}
export function highLine(kit:HarbourKit,buildings:Built[]){
 kit.lots.set(id,'Archive to Museum / elevated guideway');
 const west=buildings.find(b=>b.lot.id===210)!,east=buildings.find(b=>b.lot.id===230)!;
 const seats=route.map(([x,z,y],i)=>i===0?closest(west.levels[4],[x,y,z]):i===route.length-1?closest(east.top,[x,y,z]):pier(kit,i));
 const joins:Junction[]=[];
 let index=0;
 for(let i=0;i<seats.length-1;i++){
  const [x,z]=route[i],[u,v]=route[i+1];
  const count=Math.ceil(Math.hypot(u-x,v-z)/3.18),bays:Member[]=[];
  const take=i===0?3:i===4?count-3:-4;
  for(let j=0;j<count;j++){
   const a=station(i,j/count),b=station(i,(j+1)/count);
   const open=j===take||j===take+1;
   bays.push(span(kit,a,b,index++,open));
   if(j===take)joins.push({a,b:station(i,(j+2)/count),seat:bays[j]})
  }
  suspend(bays,seats[i],seats[i+1])
 }
 return joins
}

