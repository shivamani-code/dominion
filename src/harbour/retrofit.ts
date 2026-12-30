import {HarbourKit,type Point,type Side} from './kit.ts';
import {lip,planting} from './envelope.ts';
import {anchored,offset,equipment,plain,sign} from './buildings.ts';
import {Tile as A} from './atlas.ts';

const slate=0x38495b,steel=0x768394,stone=0xc1b7a7;
export function retrofit(kit:HarbourKit){
 // Use the measured interior faces of the original housing, not the coarse
 // building bounds. Half-spans bear on the nearby original wall sections.
 const wings:[number,number,number,boolean,number[],number,number][]=[
  [25,-37.15,18.3,false,[4.51,8.02,11.54,15.06,18.56],23.066,1],
  [53,49.9,20.5,false,[4.87,8.37,11.87,15.37,18.87],22.516,0],
  [44,-40.2,-48.75,true,[9.02,12.54,16.06,19.58,23.1,26.62,30.14,33.66],38.117,2],
  [43,-15.22,-48.75,true,[9.02,12.54,16.06,19.58,23.1,26.62,30.14,33.66],38.117,3],
  [65,7.68,-48.75,true,[9.02,12.54,16.06,19.58,23.1,26.62,30.14,33.66],38.117,4]
 ];
 for(const [id,x,z,turn,heights,top,mark] of wings){
  const axis:Side=turn?1:0,center:Point=[x,0,z];
  const m=(u:number,v:number,l:number)=>offset(center,axis,u,v,l);
  for(const [level,y] of heights.entries()){
   for(let i=0;i<4;i++)for(const k of [-1,1]){
    const u=(i-1.5)*7.4,loc=m(u,y-.115,k*3.66);
    const deck=kit.member(id,'Retrofit deck',loc,[7.4,.23,7.32],axis,'concrete',(p,w,h,d)=>{
     p.box(0,0,0,w,h,d,A.floor,0xbdbab0);
     p.face(5,0,-.12,0,w*.36,.13,A.white);
     p.face(4,0,.12,-k*3,w-.11,.07,A.metal,slate)
    });
    if(turn&&level===0){
     const column=kit.member(id,'Arcade pilaster',m(u,4.47,k*3.66),[.67,8.64,.67],axis,'concrete',(p,w,h,d)=>{
      p.box(0,0,0,w,h,d,A.stone,stone);
      for(const s of [-1,1])p.box(0,s*4.09,0,1.06,.45,1.06,A.metal,slate);
      p.box(0,-1.85,0,.69,.12,.69,A.jade+mark)
     });
     deck.bearings.push(column);
    }else anchored(deck,id,m(u,y-.64,k*7.5));
    if(i===1&&k===1){
     const h=(heights[level+1]??top)-y-.24;
     kit.member(id,'Office core',m(u,y+h/2,k*2.3),[4.85,h,.31],axis,'metal',(p,b,h,l)=>{
      p.box(0,0,0,b,h,l,A.metal,steel);
      p.face(0,.65,-h/2+1.29,l/2+.008,2.46,2.58,A.door);
      p.face(2,.65,-h/2+1.29,-l/2-.008,2.46,2.58,A.door);
      p.face(0,-1.61,.37,l/2+.009,1,.38,A.board+mark)
     },[deck]);
    }
   }
  }
  const devices=['solar','chiller',id===44?'mast':'stair',turn?'chiller':'tank'] as const;
  for(const [idx,type] of devices.entries()){
   if(id!==44)continue; // The four new roof extensions carry their own plant.
   const u=(idx<2?-1:1)*8.24,l=idx%2?3.8:-3.8;
   const position=m(u,top+.015,l);
   const device=equipment(kit,id,position,type,[],mark);
   anchored(device,id,m(u,top,l));
  }
  // Front-facing service blades, rooftop radio rails and shadowed cornices.
  // Supporting meshes stay on their actual campaign IDs.
  const front:Side=turn?0:2;
  const faceZ=turn?-33.46:z-7.73;
  for(const sx of [-1,1]){
   const px=x+(turn?7.28:14.63)*sx;
   for(const [l,y] of heights.entries()){
    const h=(heights[l+1]??top)-y;
    const face:Point=[px,y+h/2,faceZ+(turn?.3:-.3)];
    const blade=kit.member(id,'Luminous fin',face,[.51,h-.038,.47],front,'metal',(p,b,h,d)=>{
     p.box(0,0,0,b,h,d,A.metal,slate);p.face(0,0,0,d/2+.008,.072,h-.1,id===44||id===25?A.gold:A.white);
     p.box(0,h*.38,0,.65,.08,.66,A.metal,steel);
     for(const s of [-1,1]){
      p.box(s*.226,0,.189,.099,h,.234,A.metal,0xc5cbd1);
      p.face(0,s*.241,0,.313,.034,h-.18,A.metal,0xb38a61);
     }
     p.face(0,0,-h*.36,.255,.32,.64,A.cooling);
    },[],1,true);
    anchored(blade,id,[px,face[1],faceZ]);
   }
  }
  const edge:Point=[x,top-.66,turn?-32.96:z-7.99];
  for(const k of [-1,1]){
   const c=offset(edge,front,k*(turn?3.87:7.44),0,.17),w=turn?7.74:14.88;
   const trim=kit.member(id,'Roof light rail',c,[w,.36,.4],front,'metal',(p,b,h,d)=>{
    lip(p,b,.65,.35,0,0,steel,A.jade+mark);
    p.face(0,0,0,.339,b-.65,.068,A.jade+mark)
   },[],1,true);anchored(trim,id,c);
  }
  if(turn){
   for(const l of [1,4,7])for(const k of [-1,1]){
    const c:Point=[x+3.5*k,heights[l]+.38,-33.29];
    const brim=kit.member(id,'Terrace sill',c,[6.91,.29,.52],0,'metal',(p,w,h,d)=>{
     lip(p,w,.57,.31,0,0,slate,A.jade+mark);
     if(l===1&&k===-1||l===7)planting(p,[0,.276,0],w-.49,id+l,id===44);
     p.face(0,0,0,.294,w-.56,.046,A.jade+mark)
    },[],1,true);
    anchored(brim,id,[c[0],c[1],-33.72])
   }
  }
 }
 // Tie the three apartment stems to the arcade. These floor plates close
 // the interior gaps between the original narrow perimeter roof strips.
 for(const [l,r] of [[-32.8,-22.62],[-7.82,.28]]){
  for(let j=0;j<4;j++){
   const u=(l+r)/2,v=-59.92+7.46*j;
   const column=kit.member(56,'Atrium support',[u,4.46,v],[.88,8.62,.88],0,'concrete',(p,w,h,d)=>{
    p.cylinder(0,0,0,.466,h,A.metal,steel,12);
    for(const s of [-1,1]){
     p.cylinder(0,s*3.86,0,.587,.9,A.metal,slate,12);
     p.cylinder(0,s*3.44,0,.591,.089,A.gold,stone,12);
     p.cylinder(0,s*4.13,0,.667,.34,A.metal,stone,12)
    }
    p.face(0,0,.25,.474,.61,1.31,A.network)
   });
   kit.member(56,'Arcade terrace',[u,8.91,v],[r-l,.26,7.46],0,'concrete',plain(A.floor,0xc4af96),[column]);
  }
 }
 // Reconstruct the missing ten-metre centre strip on each storey of
 // the spiral garage. A former single static roof is now two rows of bays.
 for(let level=1;level<=7;level++)for(let k=0;k<6;k++)for(const signX of [-1,1]){
  const x=31.47+signX*2.5,y=level*3.5+.035,z=-61.5+5*k;
  const deck=kit.member(33,level===7?'Garage roof':'Garage deck',[x,y-.1,z],[5,.2,5],0,'concrete',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.floor,0x888f95);p.face(4,signX*2.02,.106,0,.115,4.2,A.metal,0xfbf0d3);
   p.face(5,0,-.108,0,2,.13,A.white);
   if(level===7){
    p.face(4,signX*2.334,.109,0,.176,4.891,A.grate,slate);
    p.face(4,-signX*2.353,.112,0,.083,4.891,A.satin,steel);
    for(const s of [-1,1]){
     p.face(4,signX*.617,.111,s*2.402,2.802,.077,A.satin,stone);
     p.face(4,signX*1.85,.112,s*2.209,.234,.133,A.hazard)
    }
    if(k===2||k===4)p.face(4,-signX*.841,.113,.021,1.221,1.416,A.way,0xd8cbae)
   }
   p.detail(2,()=>{
    for(const v of [-1,1])p.box(v*1.997,-.143,0,.141,.104,d-.029,A.satin,slate);
    p.face(5,0,-.115,-2.212,3.452,.331,A.perforated,steel)
   })
  });
  anchored(deck,33,[31.47+signX*5.2,y-.27,z]);
 }
 for(const x of [23.96,38.94])for(const [k,y] of [2,5.5,9,12.5,16,19.5,23].entries()){
  const strip=kit.member(33,'Parkway trim',[x,y+1.06,-28.83],[4.97,.33,.42],0,'metal',(p,b,h,d)=>{
   p.box(0,0,0,b,h,d,A.metal,slate);p.face(0,0,0,.22,b-.11,.098,k%3?A.ice:A.jade);
   for(const s of [-1,1]){
    p.box(0,s*.146,.043,b,.067,.481,A.satin,steel);
    p.box(s*1.849,0,.263,.104,h+.071,.122,A.satin,slate);
    p.face(4,s*1.13,.187,0,1.212,.239,A.grate,slate)
   }
  },[],1,true);
  anchored(strip,33,[x,y,-29.25]);
 }
 // The public arcade now carries the stepped exchange in exchange.ts.
 for(const x of [21.8,40.97]){
  for(let i=0;i<7;i++){
   const y=i*3.5+1.74;
   const blade=kit.member(33,'Garage corner frame',[x,y,-28.7],[.66,3.46,.57],0,'metal',(p,b,h,d)=>{
    p.box(0,0,0,b,h,d,A.metal,slate);
    p.face(0,0,0,d/2+.012,.18,h-.14,A.ice);
    p.box(0,1.5,0,.84,.35,.86,A.metal,0x1f292e)
   },[],1,true);
   anchored(blade,33,[x,y,-29.3]);
  }
 }
 anchored(sign(kit,33,[23.86,12.54,-28.31],0,2.72,9.47,3,[],true),33,[23.86,12.55,-29.31]);
 // The southern street now has a two-sided arcade in boulevard.ts.
}
