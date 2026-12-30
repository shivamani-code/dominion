import {closeDetail} from './closeup.ts';
import {trimRing} from './fittings.ts';
import {type Built,anchored,offset} from './buildings.ts';
import type {HarbourKit,Member,Point,Pen,Side} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {blueblack,bronze,coal,nickel,porcelain,steel,pair,rolled,wrap,face,closest} from './sections.ts';
import {letters} from './lettering.ts';
import {fascia} from './exchange.ts';
import {planting} from './envelope.ts';

const arc=310;
export function showcase(p:Pen,w:number,h:number,d:number,k:number){
 p.box(0,0,0,w,h,d,A.satin,coal,62);
 p.face(0,0,.018,d/2,w-.093,h-.39,A.room+k);
 for(const s of pair){
  p.box(s*(w/2-.041),0,d/2,.083,h,.178,A.satin,nickel);
  p.box(s*(w/2-.107),0,d/2+.035,.031,h,.076,A.satin,bronze);
  p.box(0,s*(h/2-.103),d/2,w,.203,.19,A.satin,blueblack)
 }
 p.face(0,0,h*.5-.209,d*.5+.049,w-.24,.036,A.white);
 p.box(0,-h*.5+.13,d*.5+.074,w-.3,.118,.191,A.satin,bronze);
 p.face(0,w*.336,-h*.326,d*.5+.014,w*.157,.147,A.business+((k*2+1)%7));
 if(closeDetail)p.detail(3,()=>{
  // Exterior silicone bead and brass setting blocks inside each rebate.
  const n=w>3?2:1,pitch=(w-.264)/n;
  for(let i=0;i<n;i++){
   const cx=(i+.5-n/2)*pitch;
   trimRing(p,cx,0,d*.5+.001,pitch-.058,h-.437,.046,.031,k%2?steel:bronze);
   for(const s of pair){
    const x=cx+pitch*s*.304;
    p.box(x,-h*.5+.238,d*.5+.042,.187,.108,.093,A.satin,coal);
    p.face(0,x,-h*.5+.243,d*.5+.092,.142,.051,A.satin,nickel)
   }
  }
  p.box(0,-h*.5+.071,d*.5+.089,w-.338,.051,.21,A.satin,coal);
  for(let j=0;j<3;j++)p.face(0,(j-1)*w*.269,-h*.5+.072,d*.5+.197,.203,.023,A.grate)
 });
 if(w>3){
  p.box(0,0,d*.5+.039,.052,h-.349,.092,A.satin,steel)
 }
}
function north(kit:HarbourKit){
 // The two sides of the original entrance remain separated. Do not run
 // an opaque wall or a floating screen across the museum strike opening.
 for(const [x,w,k] of [[-45.04,3.79,1],[-39.14,3.95,0],[-10.64,3.55,2],[-4.79,3.61,0],
  [-.723,1.587,1],[5.992,2.316,2],[10.212,1.69,1],[13.917,1.72,2]]){
  const recess=x>8&&x<12;
  const z=recess?-20.743:x>8?-20.64:-27.163,center:Point=[x,2.166,z];
  const m=anchored(kit.member(arc,'Display case',center,[w,3.775,recess?.123:.375],0,'glass',
   (p,w,h,d)=>showcase(p,w,h,d,k),[],1,true),56,[x,2.167,z-.697]);
  kit.radiance.add(m,[x,.17,z+.77],0,w+.85,2.89,k===1?'#b3ddfd':'#ffc686',.28,true)
 }
 // Recessed LED wall on the car park. The first two storeys and the
 // spiral ramp remain completely clear. The returns hide all cabling.
 // The garage's central opening has no retained wall behind the poster.
 // Return the four visible feet to the two piers, using the same original
 // corner pieces as the neighbouring Parkway trim on each floor.
 const brackets:Member[]=[];
 for(const k of pair)for(const s of pair){
  const x=k<0?23.96:38.94,y=s<0?9:16;
  const foot=32.2+k*4.2882,depth=Math.abs(foot-x)+.372;
  brackets.push(anchored(kit.member(arc,'Garage sign bracket',[(foot+x)/2,y+1.735,-28.941],
   [depth,.417,.507],0,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.satin,blueblack);
    p.box(0,.167,.25,w,.081,.092,A.satin,nickel);
    p.box(k*(w*.5-.207),0,0,.434,.687,.538,A.satin,steel);
    p.beam([k*(w*.5-.251),-.537,-.051],[-k*(w*.5-.225),.033,.065],.171,.168,A.satin,steel)
   },[],1,true),33,[x,y,-29.25]))
 }
 const ad=kit.member(arc,'Street display',[32.2,14.1,-28.098],[10.21,10.21,.752],0,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.seam,coal);
  p.face(0,0,0,d/2+.007,w-.229,h-.229,A.billboard+3);
  for(const s of pair){
   p.box(w*.5*s,0,0,.146,h+.27,d+.28,A.satin,nickel);
   p.box(0,h*.5*s,0,w+.24,.188,d+.28,A.satin,blueblack);
   for(const v of [-.42,.42])p.box(w*v,s*h*.321,-.552,.361,1.31,1.067,A.satin,steel)
  }
 },brackets,1,true);
 kit.radiance.add(ad,[32.2,14.07,-27.687],0,13.5,14.75,'#ffc17e',.179);
 for(const k of [0,1,2]){
  const x=[-40.2,-15.22,7.68][k],source=[44,43,65][k];
  const at:Point=[x,29.26,-32.359];
  const band=anchored(kit.member(arc,'Museum headhouse',at,[13.17,3.99,1.24],0,'metal',(p,w,h,d)=>{
   rolled(p,0,0,0,w,h,d,.548,A.satin,blueblack,5);
   // Position the ventilated screen on the face of the sign housing. The
   // two zeroes are local X / Y. Only the Z coordinate is a depth offset.
   p.face(0,0,0,d/2+.003,w-1.3,h-.47,A.slat,nickel);
   p.face(2,0,0,-d/2-.008,w-1.23,h-.251,A.seam,steel);
   if(k===0){
    for(let i=-4;i<=4;i++){
     const u=i*1.288;
     for(const s of pair)p.box(u+s*.094,0,.707,.061,h-.17,.214,A.satin,bronze)
    }
   }else if(k===1){
    for(let i=-5;i<=5;i++){
     const u=1.047*i;
     p.beam([u-.316,-h*.5+.14,.712],[u+.316,h*.5-.14,.712],.123,.231,A.satin,nickel)
    }
   }else{
    for(const s of pair)for(let i=0;i<3;i++)
     p.box(0,s*(1.08+.241*i),.672,w-1.319,.093,.203,A.satin,steel)
   }
   p.detail(1,()=>{
    for(const s of pair){
     p.box(s*4.96,.021,-.808,.287,h-.346,.534,A.satin,steel);
     p.box(s*4.96,0,-1.064,.537,2.974,.151,A.satin,blueblack);
     p.face(4,s*2.936,h*.5+.007,0,5.523,.792,A.grate,steel);
     p.face(5,s*2.936,-h*.5-.007,0,5.524,.686,A.perforated,steel);
     p.box(s*5.638,0,.68,.154,h-.082,.219,A.satin,k?nickel:bronze)
    }
   });
   for(const s of pair){
    p.box(0,s*(h*.5-.117),.467,w,.27,.49,A.satin,porcelain);
    p.box(0,s*(h*.5-.112),.706,w-.091,.049,.035,A.white)
   }
   rolled(p,0,0,.836,w*.708,1.963,.271,.127,A.satin,coal,4);
   p.box(0,.974,.917,w*.708,.069,.341,A.satin,k===0?bronze:steel);
   p.face(5,0,.935,1.027,w*.647,.069,k===0?A.gold:A.white);
   letters(p,['A T R I U M','AERIS','SORA'][k],0,0,1.074,w*.606,1.12,k?A.white:A.gold,.094,.111);
  },[],1,true),source,[x,29.26,-33.73]);
  kit.radiance.add(band,[x,29.27,-31.248],0,13.02,3.62,k?'#e0ebff':'#ffd7a9',.112);
  for(const s of pair)for(let i=0;i<3;i++){
   const u=x+s*6.076,y=21.07+i*4.012;
   anchored(kit.member(arc,'Museum louvres',[u,y,-32.624],[1.253,4.012,1.139],0,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.slat,coal);
    for(const j of [-.4,0,.4])p.box(j*w,0,d*.5,.152,h,.241,A.satin,k===2?steel:bronze);
    p.face(0,0,0,d*.5+.124,.038,h-.21,A.gold)
   },[],1,true),source,[u,y,-33.78])
  }
 }
}
// Distinct street sections for the west hotel and east observatory.
// Deep curved fascias end before the lower support targets at either end.
function podium(kit:HarbourKit,west:boolean){
 const id=west?25:53,x=west?-37.15:49.9,z=west?10.25:12.827;
 const color=west?bronze:nickel,ink=west?A.gold:A.white;
 const at=(u:number,h:number,d:number):Point=>[x-u,h,z-d];
 for(let j=0;j<5;j++){
  const u=(j-2)*5.52,y=west?4.135:4.405;
  const pos=at(u,y,.994);
  const awning=anchored(kit.member(arc,'Arcade canopy',pos,[5.526,.461,2.089],2,'metal',(p,w,h,d)=>{
   const apron={w,d,r:.37,y:-h*.5},lip={...apron,w:w-.175,d:d-.189,y:h*.5};
   wrap(p,apron,lip,A.satin,blueblack,3,3);
   p.box(0,-.153,d*.5-.041,w-.293,.071,.114,A.satin,color);
   for(let i=-3;i<=3;i++)p.box(i*.75,-.281,.013,.053,.11,d-.32,A.satin,steel);
   for(const s of pair){
    p.face(5,0,-.247,s*.461,w-.45,.078,ink);
    p.beam([s*(w/2-.429),-.27,.79],[s*(w/2-.429),-.82,-.975],.094,.106,A.satin,color)
   }
  },[],1,true),id,at(u,y,-.18));
  kit.radiance.add(awning,at(u,.17,1.711),2,6.66,3.47,west?'#ffc184':'#c6dce3',.288,true);
  if(j===1||j===3){
   const win=anchored(kit.member(arc,'Display case',at(u,2.012,.203),[4.583,3.397,.344],2,'glass',
    (p,w,h,d)=>showcase(p,w,h,d,west?(j===1?0:2):1),[],1,true),id,at(u,2.27,-.381));
   kit.radiance.add(win,at(u,1.413,.426),2,5.33,2.74,west?'#ffbc79':'#abdcff',.105)
  }
  for(let i=0;i<2;i++){
   const y0=west?4.47:4.906,height=i?6.921:6.771;
   const loc=at(u,y0+height/2+i*6.924,.739);
   anchored(kit.member(arc,'Podium window return',loc,[5.48,height,1.26],2,'glass',(p,w,h,d)=>{
    const shade=west?0xbca58b:0x9baeb7;
    p.box(0,0,0,w,h,d,A.satin,blueblack,62);
    for(const s of pair){
     p.face(0,0,s*h*.244,d*.5,w-.137,h*.481,A.vision+(j+(i?1:0)+(s+1))%4,shade);
     p.box(w*.476*s,0,d*.5,.168,h,.315,A.satin,color);
     p.box(w*.429*s,0,d*.5,.059,h,.167,A.satin,steel)
    }
    if(closeDetail)p.detail(3,()=>{
     for(const s of pair){
      trimRing(p,0,s*(h*.25+.081),d*.5+.003,w*.84,h*.5-.224,.047,.031,color);
      const x=s*w*.441;
      for(const y of [-h*.404,h*.403]){
       p.box(x,y,d*.5+.128,.337,.178,.127,A.satin,coal);
       p.face(0,x,y,d*.5+.195,.242,.106,A.satin,nickel)
      }
     }
     p.face(0,0,.042,d*.5+.169,w-.406,.083,A.perforated,steel);
    });
    p.box(0,0,d*.5,w,.363,.329,A.satin,coal);
    if(i||j%2===0){
     for(let k=-1;k<=1;k++)p.box(k*1.151,0,d*.5+.041,.059,h,.158,A.satin,nickel)
    }
    if(j!==2){
     const k=j<2?-1:1;
     for(let n=0;n<3;n++){
      const pos=k*(w*.42-.21*n);
      p.beam([pos,-h/2,d*.5+.19],[pos-k*(west?.419:1.41),h/2,d*.5+.505],.112,.245,A.satin,color)
     }
    }
    if(i===1&&west)planting(p,[0,.299,d*.5+.36],w-.99,j+315,j===3)
   },[],1,true),id,at(u,loc[1],-.408))
  }
  const brand=west?['TOKI','VALE','KAI','RIN','YOHA']:['MIRE','MIRA','NIVA','ARC','KAILA'];
  const loc=at(u,west?6.12:6.33,1.986);
  const s=anchored(kit.member(arc,'Backlit fascia',loc,[5.24,1.41,.469],2,'metal',
   (p,w,h,d)=>fascia(p,w,h,d,brand[j],j%2?ink:A.white,color),[],1,true),id,at(u,loc[1],-.16));
  kit.radiance.add(s,at(u,loc[1],2.391),2,7,2.936,west?'#efbd83':'#b3daef',.18)
 }
 for(let i=0;i<3;i++){
  const y=west?11.37+i*3.51:11.698+i*3.496;
  if(i===1)continue;
  for(const k of pair){
   const pos=at(6.868*k,y,1.06);
   anchored(kit.member(arc,'Podium sun shelf',pos,[13.736,.556,2.663],2,'metal',(p,w,h,d)=>{
    rolled(p,0,0,0,w,h,d,.915,A.satin,blueblack,6);
    rolled(p,0,.181,0,w+.015,.139,d+.038,.921,A.satin,color,6,0);
    p.face(0,0,-.116,d/2+.009,w-2.04,.049,ink);
    for(let j=-3;j<=3;j++)p.box(1.586*j,-.339,.123,.128,.175,d-.46,A.satin,steel);
    p.face(5,0,-.282,.305,w-1.96,.122,A.white)
   },[],1,true),id,at(6.868*k,y,-.371))
  }
 }
}


export function frontage(kit:HarbourKit){
 kit.lots.set(arc,'Exchange / avenue shops');north(kit);podium(kit,true);podium(kit,false)
}
