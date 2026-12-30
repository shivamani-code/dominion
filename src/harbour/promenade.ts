import {closeDetail} from './closeup.ts';
import {chargeSeat,understory} from './public-realm.ts';
import {type HarbourKit,type Member,type Point} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {face,shaped,rolled} from './sections.ts';
import {offset} from './buildings.ts';

const slate=0x24374a,steel=0x526478,ivory=0xf3ede1,bronze=0xc58946,red=0x993e2b;
const ferry=283,park=284,base=.152,sides=[-1,1] as const;
const deck=base+.68,axis=-166.7;

// A wide, open terminal at the landward end of the north finger pier.
// The central bay remains clear in both directions. Each canopy panel
// bears on its two neighbours' post lines, never on the neighbouring roof.
function terminal(kit:HarbourKit){
 kit.lots.set(ferry,'North Pier / Gate 04');
 const x=26,reach=5.1;
 const at=(u:number,h:number,v:number):Point=>[x+u,deck+h,axis+v];
 const seats:Member[][]=[];
 kit.ground([x,base-.18,-159.85],[30,.36,3.5],(p,w,h,d)=>p.box(0,0,0,w,h,d,A.paving));
 const cap=(j:number)=>4.26+1.51*(j/2.5)**2;
 for(let j=-2.5;j<=2.5;j++){
  const posts:Member[]=[];
  const height=cap(j)-.44;
  for(const s of sides){
   const leg=kit.member(ferry,'Pier column',at(j*6,height/2,s*3.64),[.55,height,.61],0,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.metal,slate);
    p.box(0,-h*.5+.39,0,.73,.78,.8,A.stone,ivory);
    p.box(0,-h*.5+.83,0,.63,.09,.74,A.gold);
    for(const a of sides){
     p.box(a*.249,.42,0,.12,h-.97,d+.084,A.cedar);
     p.face(a===1?0:2,0,.43,a*(d/2+.006),.083,h-1.04,A.jade);
     p.beam([0,h*.5-.95,0],[0,h*.5,a*1.04],.14,.17,A.metal,bronze)
    }
   });
   posts.push(leg);
   kit.radiance.add(leg,at(j*6,.031,s*3.64),0,3.19,3.18,4,.32,true);
  }
  const purlin=kit.member(ferry,'Terminal roof rib',at(j*6,height+.22,0),[.53,.44,10.6],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.metal,red);
   p.box(0,.176,0,w-.12,.135,d-.25,A.metal,bronze);
   for(const s of sides){
    p.box(0,-.16,3.64*s,.614,.182,.988,A.satin,slate);
    p.box(0,-.249,3.64*s,.459,.139,.852,A.satin,bronze)
   }
   p.face(5,0,-.224,0,.18,d-.38,A.gold);
   for(const a of sides)p.box(0,.007,a*5.22,.63,h+.18,.19,A.metal,bronze)
  },posts,2);
  seats.push([purlin]);
 }
 for(let j=-2;j<=2;j++){
  const mid=j*6,h=cap(j),v=at(mid,-.45,0);
  // Continuous masonry apron. Both long edges have four shallow risers.
  const platform=kit.member(ferry,'Pier deck',v,[6,.9,reach*2],0,'concrete',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.stone,steel);
   p.face(4,0,.456,0,w,d,A.paving);
   for(const s of sides){
    p.face(4,0,.464,s*4.5,w,.17,A.decking,bronze);
    p.face(4,0,.466,s*4.7,w,.044,A.gold)
   }
   if(!j)for(const s of sides)p.face(4,s*1.59,.467,0,.11,d,A.metal,bronze);
  });
  for(const rib of [...seats[j+2],...seats[j+3]])for(const leg of rib.bearings)leg.bearings.push(platform);
  for(const s of sides)for(let i=0;i<3;i++){
   const height=.17*(3-i);
   kit.ground(at(mid,-.68+height*.5,s*(reach+(i+.5)*.51)),[6,height,.51],(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.stone,ivory);
    p.face(4,0,h/2+.008,0,w,d,A.cedar);
    p.face(s===1?0:2,0,.03,s*.26,w-.09,.042,A.gold)
   })
  }
  // Every panel spans bearing to bearing. The varying chord angle creates
  // one continuous shallow catenary; the damage hull uses the same corners.
  const point=(u:number,v:number,rise:number):Point=>{
   const level=cap(j-.5)*(1-u)+cap(j+.5)*u;
   return at(mid+6*u-3,level+.028+rise,v)
  };
  const outline=(rise:number):[Point,Point,Point,Point]=>[
   point(0,5.24,rise),point(1,5.24,rise),point(1,-5.24,rise),point(0,-5.24,rise)];
  const roof=shaped(kit,ferry,'Ferry canopy',outline(0),outline(.514),'metal',p=>{
   p.taper(outline(0),outline(.514),A.satin,slate);
   for(let t=0;t<3;t++){
    const a=t/3,b=(t+1)/3;
    face(p,point(a,5.24,.514),point(b,5.24,.514),point(b,-5.24,.514),point(a,-5.24,.514),
     t===1?A.skylight:A.solar,0xaebbbf);
    face(p,point(a,-5.24,0),point(b,-5.24,0),point(b,5.24,0),point(a,5.24,0),
     t===1?A.frit:A.cedar,t===1?0xc4d4cf:0xc0aa96);
    p.beam(point(a,-5.19,.539),point(a,5.19,.539),.074,.094,A.satin,steel);
    if(t){
     p.beam(point(a,-5.04,-.032),point(a,5.04,-.032),.114,.168,A.satin,slate);
     p.beam(point(a,-4.84,-.093),point(a,4.84,-.093),.033,.072,A.white,ivory)
    }
   }
   if(j===2)p.beam(point(1,-5.19,.539),point(1,5.19,.539),.074,.094,A.satin,steel);
   for(const s of sides){
    const line=(v:number,y:number,h:number,w:number,tile:number,color:number)=>
     p.beam(point(0,v*s,y),point(1,v*s,y),h,w,tile,color);
    line(5.211,.253,.597,.19,A.satin,red);
    line(5.32,.426,.105,.107,A.satin,bronze);
    line(5.319,.189,.056,.055,A.jade,ivory);
    line(5.018,.52,.052,.274,A.grate,slate);
    line(3.66,-.071,.158,.273,A.satin,slate);
    p.detail(2,()=>{
     for(let n=0;n<4;n++){
      const u=(n+.5)/4;
      p.beam(point(u,3.61*s,-.098),point(u,5.165*s,-.024),.073,.094,A.satin,bronze)
     }
    })
   }
  },[...seats[j+2],...seats[j+3]]);
  kit.radiance.add(roof,at(mid,.031,0),0,7.21,10.2,4,.17,true);
  if(j===0){
   const board=kit.member(ferry,'Ferry departures',at(mid,h-.76,3.65),[5.32,1.53,.32],0,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.metal,slate,58);
    p.face(0,0,0,.16,w,h,A.boarding);p.face(2,0,0,-.16,w,h,A.boarding);
    for(const s of sides){
     p.box(s*w*.376,h*.5+.084,0,.116,.244,.172,A.satin,steel);
     p.box(s*w*.5,0,0,.073,h+.103,d+.062,A.satin,bronze);
     p.box(0,s*h*.5,0,w,.061,d+.097,A.satin,slate)
    }
    p.face(5,0,-h*.5-.034,0,w-.318,.091,A.jade)
   },[roof],1,true);
   kit.radiance.add(board,at(mid,h-.76,3.831),0,7.56,3.91,0,.37);
   continue;
  }
  const gate=Math.abs(j)===1;
  if(gate){
   kit.member(ferry,'Tide board',at(mid,1.56,2.98),[2.03,3.12,.44],0,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.metal,steel);
    p.face(0,0,.36,.229,w-.12,2.23,A.network);
    p.face(2,0,.36,-.229,w-.12,2.23,A.pier);
    p.box(0,-1.46,0,w+.16,.19,d+.26,A.metal,bronze);
    p.face(0,0,-1.12,.224,1.46,.069,A.jade);
   },[platform],1,true);
  }
  for(const k of sides){
   if(k===1&&gate)continue;
   bench(kit,ferry,at(mid,0,k*3.12),k===1?2:0,[platform])
  }
  if(!gate)for(let i=0;i<3;i++){
   const c=at(mid+(i-1)*1.48,h-1.08+.25*(i%2),0);
   const l=kit.member(ferry,'Pendant lamp',c,[.61,2.11,.61],0,'metal',p=>{
    p.box(0,.64,0,.052,1.43,.052,A.metal,bronze);
    p.cylinder(0,-.42,0,.3,.63,A.gold,ivory,8);
    for(const a of sides)p.cylinder(0,-.42+a*.32,0,.311,.073,A.metal,slate,8)
   },[roof],1,true);
   kit.radiance.add(l,offset(c,0,0,-.42,.32),0,2.11,2.18,4,.36)
  }
 }
}

function bench(kit:HarbourKit,id:number,c:Point,side:0|2,supports:Member[]=[]){
 kit.member(id,'Quayside seat',offset(c,side,0,.468,0),[3.84,.936,.82],side,'wood',(p,w,h,d)=>{
  for(const s of sides){
   p.box(1.45*s,-.25,0,.21,.43,.63,A.metal,slate);
   p.box(1.45*s,.08,-.29,.14,.75,.14,A.metal,bronze);
   p.box(s*1.88,.073,0,.074,.46,.64,A.metal,bronze)
  }
  rolled(p,0,-.069,0,w,.072,d,.091,A.satin,slate,3);
  for(let i=-2;i<=2;i++)p.box(0,-.002,.156*i,w-.101,.069,.144,A.cedar,0xc6ad92);
  for(let i=-1;i<=1;i++)p.box(0,.291+i*.115,-.34-.011*i,w-.091,.103,.097,A.cedar,0xc6ad92);
  p.detail(3,()=>{
   for(const s of sides){
    p.box(1.45*s,.152,.169,.063,.273,.084,A.satin,slate);
    p.box(1.45*s,.301,-.023,.079,.065,.533,A.satin,bronze);
    p.box(1.45*s,-.428,0,.321,.081,.737,A.satin,steel)
   }
  });
  if(closeDetail)for(const s of sides)chargeSeat(p,1.45*s,.355,-.023);
  p.face(0,0,-.079,.418,w-.08,.021,A.gold)
 },supports,1,true)
}

// Wind-pruned island pines with low asymmetric crowns. Trunks and
// planting beds have their own supported sections and can fall separately.
function pine(kit:HarbourKit,x:number,z:number,seed:number){
 const bed=kit.member(park,'Planter plinth',[x,base+.384,z],[4.36,.768,2.91],0,'concrete',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.paving,ivory);
  p.box(0,.27,0,w+.21,.186,d+.21,A.cedar);
  p.face(4,0,.39,0,w-.24,d-.21,A.foliage,0xa1a88b);
  if(closeDetail)understory(p,w,d,.39,seed,true);
  p.face(0,0,.05,d/2+.01,w-.24,.064,A.gold)
 });
 const y=base+.768,sign=seed%2?1:-1,h=2.9+.31*(seed%3);
 const trunk=kit.member(park,'Shore pine trunk',[x,y+h/2,z],[.51,h,.54],0,'wood',p=>{
  p.beam([0,-h/2,0],[.22*sign,.13,.14],.4,.42,A.cedar,0x6a5046);
  p.beam([.22*sign,.12,.14],[0,h/2,0],.26,.24,A.cedar,0x6a5046);
  for(const a of sides)p.beam([.15*sign,-.16,0],[a*1.14,h/2-.5+a*.27,a*.19],.139,.14,A.cedar,0x795641)
 },[bed],1,true);
 const crown=kit.member(park,'Shore pine canopy',[x,y+h+.07,z],[3.93,1.96,2.61],0,'wood',p=>{
  for(let i=0;i<6;i++){
   const a=i*2.4+seed,t=i/6;
   const u=Math.cos(a)*t*1.46,v=Math.sin(a)*t*.97,b=.71-1.6*t;
   const color=[0x7eae91,0x9cb995,0x56877b,0x86a085][(i+seed)%4];
   // Leeward fans branch out from the heartwood. Build the upper and lower
   // envelopes together so they also have a silhouette from the promenade.
   const root:Point=[u,b-.249,v],tip:Point=[u+.146*sign,b+.244,v-.037];
   p.beam([0,-.06,0],root,.124,.124,A.cedar,0x5e4539);
   const edge=(j:number):Point=>{
    const phi=j*Math.PI/5+a,r=.827+.17*Math.cos(3*phi+seed);
    return [u+r*Math.cos(phi),b-.074+.103*Math.sin(phi*4),v+.701*r*Math.sin(phi)]
   };
   for(let n=0;n<10;n++){
    const l=edge(n),r=edge(n+1);
    face(p,l,tip,r,r,A.foliage,color);
    face(p,r,root,l,l,A.foliage,0x37574a);
    p.detail(2,()=>{
     // Loose needles break the edge without any alpha-tested cards.
     const e:Point=[u+(l[0]-u)*1.16,l[1]-.157,v+(l[2]-v)*1.26];
     const m:Point=[l[0]*.69+r[0]*.31,l[1]+.075,l[2]*.69+r[2]*.31];
     face(p,m,e,l,l,A.foliage,0x709275);
     face(p,l,e,m,m,A.foliage,0x476553)
    })
   }
  }
 },[trunk],1,true);
 kit.radiance.add(crown,[x,y+.02,z],0,4.5,3.7,0,.19,true)
}

export function promenade(kit:HarbourKit){
 kit.lots.set(park,'Breakwater Walk');
 for(let j=0;j<12;j++){
  const x=-32.5+j*15;
  kit.ground([x,base-.17,-168.52],[15,.34,13.85],(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.stone,steel);
   p.face(4,0,.174,0,w,d,A.paving);
   for(const s of sides){
    p.face(4,0,.183,s*5.38,w,.38,A.cedar);
    p.face(4,0,.188,s*5.06,w,.048,A.metal,bronze);
    for(const u of [-6,-3,0,3,6])p.face(4,u,.188,s*5.54,.064,.11,A.gold);
   }
   if(j===3||j===6)p.face(4,0,.187,1.11,2.21,2.73,A.pier)
  })
 }
 terminal(kit);
 for(const [i,x] of [-34,-18,1,51,70,90,111,131].entries()){
  pine(kit,x,-164.35,i);
  bench(kit,park,[x+5.29,base,-164.41],2);
  if(i%2===0&&i!==2)bench(kit,park,[x+9.83,base,-164.41],2);
 }
}
