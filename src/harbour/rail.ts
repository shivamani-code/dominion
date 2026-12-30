import {closeDetail} from './closeup.ts';
import {transitRail} from './public-realm.ts';
import {HarbourKit,type Member,type Point} from './kit.ts';
import {plain,sign} from './buildings.ts';
import {rolled,blueblack,nickel,steel,bronze,coal} from './sections.ts';
import {Tile as A} from './atlas.ts';

const ink=0x253344,body=0xe8edf4,red=0xce4328,mid=0x6e8793,shell=0xa2afb2;
const station=250,train=251,cx=-10,span=7.5,track=8.62,level=9.6;
const pos=(i:number)=>77.75+i*span;

// The stopped express is two articulated coaches. The doors along the
// eastern platform are open. Floor, cab, carriage sides and roof can fail
// separately, and both carriages transfer their load to the guideway.
function express(kit:HarbourKit,viaduct:Member[]){
 kit.lots.set(train,'Bay Line / No. 9');
 const x=cx+2.46;
 for(let i=1;i<=6;i++){
  const z=pos(i),cab=i===1||i===6;
  const length=cab?5:7.45,shift=cab?(i===1?1:-1)*1.25:0;
  const car=kit.member(train,'Maglev bogie',[x,9.21,z+shift],[3.67,.78,length],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.metal,ink);
   for(const k of [-1,1]){
    p.box(k*1.76,.11,0,.19,.39,d,A.metal,red);
    p.face(k<0?3:1,k*1.87,.16,0,d-.2,.074,A.flame)
   }
   p.face(4,0,.396,0,w,d,A.floor,shell);
  },[viaduct[i]]);
  const hull:Member[]=[];
  for(const k of [-1,1]){
   const door=k===1&&(i===2||i===5);
   for(const j of door?[-1,1]:[0]){
    const b=door?(length-2.46)*.5:length,off=j*(length-b)*.5;
    const wall=kit.member(train,'Express window',[x+k*1.736,10.87,z+shift+off],[b,2.54,.22],k===1?1:3,'metal',(p,w,h,d)=>{
     p.box(0,0,0,w,h,d,A.metal,body);
     p.box(0,.02,0,w,1.52,.25,A.metal,ink);
     p.face(0,0,.09,.13,w-.11,1.27,A.blue+1);p.face(2,0,.09,-.13,w-.1,1.27,A.blue+3);
     p.box(0,-.88,0,w,.25,.26,A.metal,red);
     p.face(0,0,.9,.12,w-.1,.047,A.white);
     if(!door&&!cab)p.face(0,0,-1.15,.12,1.11,.21,A.board+5);
     if(door)p.box(j*w*.5,0,0,.09,2.53,.28,A.gold);
    },[car]);hull.push(wall);
   }
   if(!cab&&!door)kit.member(train,'Train seating',[x+k*1.18,10,z+shift],[.82,.8,length-.36],0,'metal',(p,w,h,d)=>{
    p.box(0,-.23,0,.44,.34,d,A.metal,ink);p.box(0,.08,0,.77,.28,d,A.metal,0x277d87);
    p.box(k*.3,.31,0,.19,.58,d,A.metal,0x2e7086)
   },[car],1,true);
  }
  kit.member(train,'Express shell',[x,12.35,z+shift],[3.78,.42,length],0,'metal',(p,w,h,d)=>{
   p.box(0,-.058,0,w,.304,d,A.metal,body);
   p.box(0,.11,0,w-.54,.2,d,A.metal,shell);
   p.face(4,0,.216,0,1.5,d*.43,A.grille);
   // Flush thermal panels and inter-car seals are carried on the express
   // shell. Nothing spans the coupling from one destructible coach to another.
   for(const s of [-1,1]){
    p.box(0,.134,s*(d*.5-.091),w-.383,.186,.182,A.satin,coal);
    p.box(s*1.516,.184,0,.134,.115,d-.223,A.satin,nickel);
    p.face(4,0,.219,s*d*.353,2.263,d*.174,i%2?A.seam:A.slat,steel);
    p.detail(2,()=>{
     p.face(4,s*1.093,.22,0,.492,d*.49,A.perforated,ink);
     p.box(s*1.723,.079,0,.109,.077,d-.401,A.satin,red)
    })
   }
   for(const k of [-1,1])p.face(5,k*.98,-.216,0,.18,d-.3,A.white);
  },hull,2);
  if(cab){
   const side=i===1?2:0;
   kit.member(train,'Streamlined cab',[x,10.7,z-2*shift],[3.76,3.73,2.5],side,'metal',p=>{
    p.z+=shift;
    const outline=(y:number,w:number,nose:number):Point[]=>[
     [-w*.51,y,nose],[w*.51,y,nose],[w*.83,y,nose-.36],[w,y,nose-1.14],[w,y,0],[ -w,y,0],[-w,y,nose-1.14],[-w*.83,y,nose-.36]
    ];
    const parts:[number,number,number,number,number][]=[
     [-1.85,1.49,2.01,A.metal,ink],[-1.33,1.83,2.41,A.metal,ink],[-.95,1.88,2.43,A.metal,red],
     [-.49,1.86,2.36,A.metal,body],[-.1,1.84,2.24,A.metal,body],[1.36,1.69,1.27,A.metal,0x132536],
     [1.67,1.48,1.19,A.metal,body],[1.85,.89,1.16,A.metal,shell]
    ];
    let last:Point[]=[];
    for(const [y,w,n,tile,col] of parts){const next=outline(y,w,n);if(last.length)p.taper(last,next,tile,col);last=next}
    p.box(0,1.793,.513,1.62,.112,1.02,A.metal,shell);
    p.box(0,-1.76,.88,2.97,.19,1.76,A.metal,ink);
    p.box(0,.32,.01,3.26,2.71,.12,A.blue,0x858fa4);
    for(const k of [-1,1]){
     p.box(k*.69,-.69,2.38,.48,.17,.14,side?A.white:A.crimson);
     p.beam([k*1.83,-.27,1.09],[k*1.69,1.29,.3],.11,.1,A.flame);
    }
    p.box(0,.78,1.714,.86,.098,.152,A.gold);
   },[viaduct[i]]);
  }
 }
}

function steps(kit:HarbourKit,side:number,deck:Member,j:number){
 const x=cx+side*12.58,z=pos(j);
 const landing=kit.member(station,'Station landing',[x,level-.23,z],[3.52,.46,3.25],0,'concrete',(p,b,h,d)=>{
  p.box(0,0,0,b,h,d,A.floor,shell);p.face(4,0,.236,-side*1.44,b-.22,.3,A.hazard)
 },[deck]);
 // 21 cm rise is under the player's auto-step height. No solid box
 // spanning the air underneath the flight, even on an intact stair.
 let step=landing;
 const tread=side===1?.33:.37,n=44,dh=(level-.15)/n;
 for(let i=0;i<n;i++){
  const bottom=level-dh*i;
  step=kit.member(station,'Station step',[x,bottom-.24,z-side*(1.625+(i+.5)*tread)],[3.44,.48,tread],0,'concrete',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.floor,shell);
   p.face(4,0,.246,-side*.14,w-.19,.069,i%4?A.metal:A.gold,body)
  },[step]);
  if(i%4===2)for(const k of [-1,1]){
   kit.member(station,'Escalator guard',[x+k*1.628,bottom+.49,z-side*(1.625+(i+.5)*tread)],[.14,1.09,tread*4],0,'metal',p=>{
    p.box(0,0,0,.093,1.03,.093,A.metal,mid);
    p.beam([0,.52+dh*2,side*tread*2],[0,.52-dh*2,-side*tread*2],.104,.116,A.metal,ink);
    p.beam([0,.34+dh*2,side*tread*2],[0,.34-dh*2,-side*tread*2],.062,.08,A.ice)
   },[step],1,true);
  }
 }
}

export function railway(kit:HarbourKit){
 kit.lots.set(station,'Bay Line / Harbour Central');
 const guideway:Member[]=[],piers=new Map<number,Member>();
 // Four lanes and their sidewalks stay open beneath the truss.
 for(const i of [0,2,6,8,10,11]){
  const z=pos(i),pair:Member[]=[];
  for(const k of [-1,1]){
   pair.push(kit.member(station,'Transit pier',[cx+k*3.94,3.37,z],[1.62,6.47,2.14],0,'concrete',(p,w,h,d)=>{
    rolled(p,0,0,0,w,h,d,.297,A.precast,0xb6b5ac,4);
    rolled(p,0,2.441,0,w+.083,.176,d+.15,.309,A.satin,blueblack,4);
    for(const t of [-1,1]){
     p.box(t*.532,.392,0,.113,4.34,d+.107,A.satin,steel,15);
     p.face(t>0?0:2,0,.088,t*(d/2+.01),.795,3.234,A.perforated,coal);
     p.face(t>0?0:2,0,1.094,t*(d/2+.021),.467,.671,A.way)
    }
    p.detail(2,()=>{
     for(const t of [-1,1])p.box(0,t*1.715+.345,0,w+.029,.074,d+.156,A.satin,nickel,15)
    });
    p.box(0,-2.57,0,1.82,1.33,2.29,A.metal,ink);
    p.box(0,-2.06,0,1.87,.41,2.34,A.hazard);
    p.box(0,2.95,0,2.24,.62,2.57,A.metal,red);
    p.face(k===1?1:3,k*.817,.5,0,.14,3.84,A.flame)
   }));
  }
  const cap=kit.member(station,'Pier cap',[cx,7.02,z],[10.16,.86,2.1],0,'concrete',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.precast,shell);
   p.box(0,-.347,0,w+.016,.167,d+.234,A.satin,blueblack);
   for(const k of [-1,1]){
    p.face(k>0?0:2,0,0,k*(d/2+.008),w-.428,.421,A.slat,steel);
    p.face(5,k*1.298,-.438,0,1.546,.119,A.white)
   }
   for(const k of [-1,1])p.beam([k*4,-.45,0],[k*1.84,-1.61,0],.37,.44,A.metal,red);
  },pair);
  piers.set(i,cap);
 }
 for(let i=0;i<12;i++){
  const z=pos(i);
  const supports=piers.has(i)?[piers.get(i)!]:[];
  const guide=kit.member(station,'Viaduct span',[cx,8.035,z],[9.98,1.17,span],0,'concrete',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.precast,0x859294);
   p.face(5,0,-.59,0,7.361,d-.153,A.seam,steel);
   p.detail(1,()=>{
    for(const s of [-1,1]){
     p.box(s*2.398,-.641,0,.81,.184,d-.015,A.satin,blueblack);
     p.face(5,s*2.398,-.741,0,.503,d-.294,A.perforated,steel);
     p.box(s*3.277,-.622,0,.11,.136,d,A.satin,bronze);
     p.box(0,-.679,s*3.561,w-.11,.253,.267,A.satin,steel);
     p.face(5,0,-.812,s*3.561,w-.617,.096,A.satin,nickel)
    }
    if(!piers.has(i)){
     p.box(0,-.614,0,.677,.204,d-.316,A.satin,blueblack);
     for(const s of [-1,1])p.face(5,0,-.722,1.742*s,.119,1.925,A.gold)
    }
   });
   for(const k of [-1,1]){
    p.box(k*2.46,.61,0,4.64,.12,d,A.rail);
    for(const a of [-1,1])p.box(k*2.46+a*.99,.74,0,.22,.18,d,A.metal,body);
    p.box(k*4.92,.02,0,.33,.88,d,A.metal,red);
    p.face(k===1?1:3,k*5.096,.19,0,d-.13,.087,A.flame);
    p.face(5,k*3.98,-.594,0,.19,d-.17,A.white);
   }
  },supports);guideway.push(guide);
  if(i===0)for(const k of [-1,1]){
   kit.member(station,'Track stop',[cx+2.46*k,9.68,z-2.25],[4.45,1.79,.69],0,'metal',(p,b,h,l)=>{
    p.box(0,0,0,b,h,l,A.metal,ink);p.face(0,0,0,l/2+.007,b-.23,.49,A.hazard)
   },[guide]);
  }
  if(i>=8){
   for(const k of [-1,1])kit.member(station,'Track guard',[cx+k*4.94,9.12,z],[.32,1,span],0,'metal',closeDetail?(p,w,h,d)=>transitRail(p,w,h,d,k):plain(A.metal,mid),[guide],1,true);
   continue
  }
  const awnings:Member[]=[];
  for(const side of [-1,1] as const){
   const x=cx+side*7.93,k=side===1?1:3;
   const platform=kit.member(station,'Boarding platform',[x,8.87,z],[span,1.46,5.84],k,'concrete',(p,b,h,l)=>{
    p.box(0,0,0,b,h,l,A.metal,mid);p.face(4,0,.736,0,b,l,A.floor,0xdad4c0);
    p.face(4,0,.745,-2.48,b,.27,A.hazard);
    p.face(4,0,.747,-1.973,b,.098,A.satin,bronze);
    p.face(4,0,.746,2.076,b,.231,A.grate,steel);
    p.detail(2,()=>{
     for(const s of [-1,1]){
      p.face(4,2.423*s,.751,-1.266,1.022,.596,A.way);
      p.face(4,2.423*s,.748,.087,.063,1.811,A.satin,bronze);
      p.face(4,s*3.346,.749,-2.25,.49,.053,side>0?A.ice:A.flame)
     }
    });
    p.face(5,0,-.738,0,b-.15,l-.118,A.perforated,steel);
    p.detail(2,()=>{
     for(const s of [-1,1]){
      p.box(0,-.774,s*1.83,b,.176,.208,A.satin,coal);
      p.face(5,0,-.868,s*1.83,b-.587,.074,A.white);
      p.box(s*3.39,-.804,0,.158,.186,l-.127,A.satin,nickel)
     }
    });
    p.box(0,-.29,2.86,b,.68,.31,A.metal,ink);p.face(0,0,-.23,3.022,b-.17,.095,side>0?A.ice:A.crimson);
    for(const a of [-1,1])p.beam([a*2.65,-.6,2.76],[a*2.65,-1.39,-2.91],.25,.31,A.metal,red)
   },[guide]);
   const access=side>0?i===2:i===6;
   if(access)steps(kit,side,platform,i);
   else kit.member(station,'Platform screen',[cx+side*10.65,10.45,z],[span,1.7,.22],k,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.vision+2);
    p.box(0,.82,0,w,.11,.29,A.satin,ink);
    p.box(0,-.703,0,w,.287,.287,A.satin,blueblack);
    p.face(0,0,.41,.118,w-.25,.09,side>0?A.ice:A.flame);
    for(const a of [-.486,-.166,.166,.486])p.box(w*a,0,0,.095,h,.292,A.satin,nickel);
    p.detail(2,()=>{
     for(const a of [-1,0,1])p.face(2,w*a*.328,.094,-.118,w*.288,.446,A.frit,steel)
    })
   },[platform]);
   if(!access&&(i===3||i===5)){
    // The guide faces passengers and reuses the North Pier diagram.
    const opposite=side>0?3:1;
    const map=kit.member(station,'Bay Line diagram',[cx+side*10.44,11.02,z],[1.82,2.68,.19],opposite,'metal',(p,w,h,d)=>{
     p.box(0,0,0,w,h,d,A.metal,ink);
     p.face(0,0,0,d/2+.006,w-.097,h-.108,A.network);
     p.face(2,0,.64,-d/2-.007,w-.1,.64,A.board+5);
     p.box(0,1.31,0,w+.09,.1,.29,A.metal,red)
    },[platform],1,true);
    kit.radiance.add(map,[cx+side*10.31,11.02,z],opposite,3.4,4,0,.26)
   }
   const post=kit.member(station,'Station stanchion',[cx+side*9.87,12.52,z+3.36],[.48,5.84,.61],k,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.metal,red);
    p.box(0,-2.46,0,.75,.92,.79,A.metal,ink);
    p.beam([0,.46,0],[0,2.8,-3.75],.31,.36,A.metal,red);
    p.face(0,0,.21,.316,.19,4.45,A.flame);
    for(const t of [-1,1])p.box(t*.237,.314,0,.081,h-.951,.351,A.satin,nickel);
    p.box(0,2.732,0,.757,.348,.962,A.satin,ink);
    p.box(0,2.526,0,.663,.086,.72,A.satin,bronze);
    p.face(2,0,-.907,-.314,.414,1.316,A.district)
   },[platform]);
   const shelter=kit.member(station,'Platform awning',[cx+side*7.83,15.78,z],[span,.68,7.26],k,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.metal,ink);
    p.face(4,0,.349,0,w-.16,d-.31,A.solar,mid);
    // Fan out the canopy edge with an aerodynamic eave and deep shadow gap.
    rolled(p,0,-.046,d*.5-.064,w-.031,.441,.494,.224,A.satin,steel,4);
    rolled(p,0,.024,d*.5-.004,w-.042,.213,.416,.189,A.satin,ink,4);
    p.face(0,0,.014,d*.5+.208,w-.368,.057,side>0?A.ice:A.crimson);
    for(const t of [-1,1]){
     p.box(t*3.64,.367,0,.122,.088,d-.497,A.satin,nickel);
     p.box(0,.373,t*3.329,w,.083,.256,A.grate,blueblack);
     p.face(5,0,-.354,t*1.237,w-.489,.095,A.white)
    }
    p.detail(1,()=>{
     for(const n of [-1,0,1])p.box(n*1.82,.376,0,.059,.072,6.39,A.satin,blueblack)
    });
    p.face(5,0,-.345,0,w-.109,d-.614,A.seam,steel);
    p.detail(2,()=>{
     for(const j of [-3,-2,-1,0,1,2,3])p.box(.924*j,-.372,0,.061,.116,d-.075,A.satin,bronze);
     for(const t of [-1,1])p.box(0,t*.226,d/2-.011,w,.095,.204,A.satin,nickel)
    });
    p.face(0,0,0,d/2+.007,w-.16,.106,side>0?A.ice:A.crimson);
    for(const a of [-1,1]){
     p.face(5,0,-.347,a*2.16,w-.62,.26,A.white);
     p.box(a*3.52,.43,0,.22,.28,d,A.metal,red);
     p.beam([a*3.52,.42,-3.47],[a*3.52,2.18,-7.88],.46,.43,A.metal,red);
    }
   },[post]);awnings.push(shelter);
   if(i===3||i===4||i===7){
    const at:Point=[cx+side*10.62,13.37,z];
    kit.member(station,'Station lattice',at,[span,4.14,.36],k,'metal',(p,w,h,d)=>{
     p.box(0,0,0,w,h,d,A.vision+(i%4),0x9aafba);
     for(const a of [-1,1]){
      p.box(a*w*.483,0,.132,.231,h,.331,A.satin,steel);
      p.box(0,a*h*.478,0,w,.178,.516,A.satin,ink);
      if(i===4)p.beam([a*w*.465,h*.463,.29],[0,-h*.478,.29],.29,.316,A.satin,red);
      else if(i===3)p.beam([a*w*.448,-h*.474,.294],[a*w*.256,h*.469,.294],.18,.28,A.satin,nickel);
      else p.box(a*w*.271,0,.249,.25,h,.353,A.satin,red);
      p.detail(2,()=>p.box(a*w*.175,0,-.224,.109,h,.175,A.satin,nickel))
     }
     if(i===7)p.face(0,0,0,.191,w*.474,2.033,A.departures)
    },[shelter]);
   }
   if(i===7&&side>0||i===0&&side<0||access){
    sign(kit,station,[cx+side*11.46,13.88,z],k,6.9,2.6,5,[shelter]);
    if(access)sign(kit,station,[cx+side*11.02,5.98,z+2.37],k,1.74,6.02,5,[platform],true);
   }
  }
  const skylight=kit.member(station,'Station skylight',[cx,18.12,z],[8.46,.43,span],0,'glass',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.skylight);
   // Four serviceable roof lights per span. Curved tie-downs carry the
   // outside rail down to the inner rim of the lower canopy.
   for(const s of [-1,1]){
    for(const u of [-1,1]){
     p.face(4,s*1.976,.223,u*1.758,3.745,3.304,(i+u)%3===0?A.solar:A.skylight,0xa3b4bc);
     p.face(5,s*1.976,-.223,u*1.758,3.761,3.316,A.frit,0xbcc8ca)
    }
    p.box(s*1.968,.246,0,3.931,.083,.124,A.satin,steel);
    for(const t of [-1,1]){
     const v=3.54*t;
     p.beam([s*3.647,-.031,v],[s*4.163,-.48,v],.179,.218,A.satin,steel);
     p.beam([s*4.163,-.48,v],[s*4.393,-1.242,v],.217,.238,A.satin,nickel);
     p.beam([s*4.393,-1.242,v],[s*4.393,-2.024,v],.261,.266,A.satin,ink)
    }
   }
   p.box(0,0,0,.161,h+.157,d,A.satin,steel);
   for(const k of [-1,1]){
    p.box(k*4.09,0,0,.26,.52,d,A.metal,red);
    p.box(0,0,k*3.57,w,.59,.22,A.metal,ink);
    p.face(5,0,-.301,k*3.57,w-.37,.085,A.white)
   }
  },awnings);
  if(!i)sign(kit,station,[cx,16.84,73.91],2,12.58,3.39,5,[skylight]);
 }
 for(const [a,b] of [[1,0],[1,2],[3,2],[5,6],[4,3],[4,5],[7,6],[7,8],[9,8],[9,10]])guideway[a].bearings.push(guideway[b]);
 express(kit,guideway);
 // Continue beyond the flight fence to the container port. The far side
 // belongs to the background. No active collision beyond the playable quay.
 for(let i=0;i<14;i++){
  const p=kit.pen([cx,0,167.75+i*span],0,true);
  p.box(0,8.035,0,9.98,1.17,span,A.stone,mid);
  for(const k of [-1,1]){
   p.box(k*2.46,track+.11,0,4.62,.2,span,A.rail);p.box(k*4.94,9.12,0,.32,1,span,A.metal,mid);
   if(i%2===1){
    p.box(k*3.94,2.09,0,1.86,10.72,2.17,A.stone,shell);
    p.box(k*4.94,9.62,0,.41,.57,.53,A.crimson)
   }
  }
 }
}

