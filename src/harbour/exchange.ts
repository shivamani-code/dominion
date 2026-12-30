import {closeDetail} from './closeup.ts';
import {trimRing} from './fittings.ts';
import {harbourPolish} from './polish.ts';
import {arcadeSoffit} from './ward-finish.ts';
import {anchored} from './buildings.ts';
import type {HarbourKit,Member,Point,Pen} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {planting} from './envelope.ts';
import {orielCourt} from './terraces.ts';
import {galleryRetail} from './retail.ts';
import {letters} from './lettering.ts';
import {blueblack,bronze,coal,nickel,porcelain,steel,pair,rolled,shaped,wrap,face,rimHull} from './sections.ts';

const grid=[-47.68,-41.96,-36.24,-30.53,-24.82,-19.11,-13.4,-7.68,-1.97,3.74,9.45];
const lobby=10.86,walk=14.92,head=18.83,front=-26.68,actor=301;
const signal=[A.gold,A.white,A.ice,A.white,A.rose,A.white,A.flame,A.gold] as const;
const type=['KAI','MIRE','NIVA','ORIEL','SEN','KAILA','ARC','TOKI'];
const hues=['#ffcf8a','#8edfcf','#acdbee','#fff1d2','#f3869e','#a1e5ef','#ff9362','#e7c99c'];
// Extruded channel type on a recessed, satin-edged fascia. Preserve the
// lit centre and a very dark surround rather than lighting the whole panel.
export function fascia(p:Pen,w:number,h:number,d:number,label:string,ink:number,accent=bronze){
 rolled(p,0,0,0,w,h,d,Math.min(d*.46,.22),A.satin,blueblack,3);
 p.face(0,0,0,d/2+.004,w-.12,h-.13,A.perforated,coal);
 for(const k of pair){
  p.box(0,k*(h*.5-.043),d*.4,w-.071,.057,d*.32,A.satin,accent);
  p.box(k*(w*.5-.139),0,d*.51,.069,h-.17,.069,A.satin,accent)
 }
 letters(p,label,0,.012,d*.5+.118,w*.79,h*.508,ink,.096,.113,4.1)
}
function column(p:Pen,w:number,h:number,d:number,number:number){
 const brass=number%3===0;
 const base=-h*.5,t=h*.5;
 // Stainless steel skirting, inset lighting and a cast, flared head.
 rolled(p,0,base+.48,0,w+.17,.96,d+.09,.26,A.satin,steel,4);
 rolled(p,0,base+.102,0,w+.23,.205,d+.16,.26,A.precast,nickel,4);
 rolled(p,0,base+1.017,0,w+.16,.111,d+.081,.26,A.satin,coal,4);
 rolled(p,0,base+1.095,0,w+.164,.052,d+.086,.26,A.satin,bronze,4,0);
 rolled(p,0,.056,0,w,h-2.1,d,.254,A.satin,brass?bronze:nickel,5);
 const low={w,d,y:t-.998,r:.24};
 wrap(p,low,{w:w+.38,d:d+.25,y:t,r:.41},A.satin,steel,5,2);
 for(const k of pair){
  p.box(k*(w*.5-.124),.018,d*.5-.062,.074,h-2.15,.086,A.satin,blueblack);
  p.face(0,k*(w*.5-.124),.016,d*.5-.017,.026,h-2.5,brass?A.gold:A.white);
  p.box(k*w*.49,t-.24,0,.32,.196,d+.24,A.satin,coal);
  p.beam([k*w*.36,t-1.28,.075],[k*1.28,t-.13,.065],.168,.264,A.satin,nickel)
 }
 p.box(0,-.19,d*.5-.004,w*.48,h-2.86,.087,A.satin,coal);
 p.face(0,0,-.19,d*.5+.048,w*.34,h-3.11,A.slat,steel);
 p.face(0,0,base+1.99,d*.5+.059,w*.487,.92,number%2?A.district:A.departures)
}
function groundFloor(kit:HarbourKit){
 for(const [i,x] of grid.entries()){
  if(i===10)continue;
  const post=anchored(kit.member(actor,'Arcade pier',[x,3.72,-27.03],[.76,7.13,.74],0,'metal',
   (p,w,h,d)=>column(p,w,h,d,i),[],1,true),56,[x,3.76,-27.86]);
  kit.radiance.add(post,[x,.167,-26.36],0,2.1,2.82,'#ffddad',.25,true);
  const u=(x+grid[i+1])*.5,width=grid[i+1]-x;
  if(i===9)continue;
  const withinStair=i>=1&&i<=5,k=i%8;
  const depth=withinStair?.47:1.81;
  const canopy=anchored(kit.member(actor,'Arcade canopy',[u,4.68,-27.37+depth*.5],[width,.32,depth],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.seam,coal);
   p.box(0,0,d*.5-.024,w-.025,.187,.115,A.satin,bronze);
   p.face(0,0,.014,d*.5+.037,w-.108,.037,A.gold);
   p.face(5,0,-.169,0,w-.69,d*.83,A.cedar,0xbb957b);
   if(harbourPolish&&!withinStair)arcadeSoffit(p,w,h,d,i);
   for(const k of pair){
    p.face(5,k*w*.26,-.178,0,.89,.085,A.white);
    p.beam([k*(w*.5-.45),-.8,-d*.5],[k*(w*.5-.45),-.17,d*.37],.077,.091,A.satin,steel)
   }
  },[],1,true),56,[u,4.7,-27.72]);
  if(!withinStair)kit.radiance.add(canopy,[u,.167,-25.8],0,width+1.31,4.32,hues[k],.38,true);
  const sign=anchored(kit.member(actor,'Backlit fascia',[u,5.53,-26.93],[width-.92,1.315,.5],0,'metal',
   (p,w,h,d)=>fascia(p,w,h,d,i===8?'MUSEUM':type[k],signal[k]),[],1,true),56,[u,5.53,-27.58]);
  kit.radiance.add(sign,[u,5.51,-26.54],0,width+1.06,2.48,hues[k],.17);
  // A deep, occupied upper transom and screened air intake.
  anchored(kit.member(actor,'Exchange transom',[u,7.59,-27.12],[width-.08,2.34,.42],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.satin,coal,62);
   p.face(0,0,.142,.215,w-.27,1.45,A.room+3);
   for(let j=-2;j<=2;j++){
    p.box(j*w*.196,0,.268,.063,h,.137,A.satin,nickel);
    if(harbourPolish&&j!==2)p.detail(2,()=>{
     // Recess each opening between the original jambs. A fixed light
     // shelf shades the upper gallery along the spawn-facing transom.
     const mid=(j+.5)*w*.196;
     p.box(mid,.805,.32,w*.196-.078,.079,.214,A.satin,coal,59);
     p.face(5,mid,.759,.348,w*.173,.047,k%2?A.gold:A.white);
     p.box(mid,-.566,.308,w*.196-.072,.089,.206,A.satin,bronze,19)
    })
   }
   p.box(0,-.868,.313,w-.15,.552,.214,A.slat,steel);
   p.box(0,1.052,.31,w-.02,.232,.37,A.satin,blueblack);
   p.face(0,0,1.012,.502,w*.69,.039,signal[k])
  },[],1,true),56,[u,7.62,-27.81]);
 }
 // Museum blast target on the first floor of the tower stays exposed.
 // The lintel stops before the return of the eastern corner shop.
 const s=anchored(kit.member(actor,'Museum entrance',[2.52,9.49,-26.91],[8.68,1.19,.52],0,'metal',
  (p,w,h,d)=>fascia(p,w,h,d,'MERIDIAN',A.white),[],1,true),56,[2.52,9.32,-27.74]);
 kit.radiance.add(s,[2.52,9.39,-26.514],0,10.36,2.41,'#ffdcad',.16)
}
// Each set of treads has a continuous navigation ramp. Handrails have
// separate, narrow sloping collisions and do not close the centre aisle.
function run(kit:HarbourKit,x:number,y:number,z:number,length:number,rise:number,count:number,width:number,foot:Member,head?:Member){
 const n=Math.ceil(count/5),units=length/count,step=rise/count;
 let last=foot;
 for(let j=0;j<n;j++){
  const start=Math.floor(j*count/n),end=Math.floor((j+1)*count/n);
  const l=x+start*units,r=x+end*units,a=y+start*step,b=y+end*step;
  const shape=(k:number,w:number,h:number):[Point,Point,Point,Point]=>
   [[l,a+h,z+k+w/2],[r,b+h,z+k+w/2],[r,b+h,z+k-w/2],[l,a+h,z+k-w/2]];
  const part=shaped(kit,actor,'Exchange stair',shape(0,width,-.34),shape(0,width,0),'metal',p=>{
   const bottom=shape(0,width,-.34);
   face(p,bottom[3],bottom[2],bottom[1],bottom[0],A.seam,nickel);
   for(let i=start;i<end;i++){
    const u=x+i*units+.5*units,v=y+(i+1)*step;
    p.box(u,v-.18,z,units,.36,width-.08,A.satin,steel,15);
    p.face(4,u,v,z,units,width-.085,A.grate,nickel);
    p.face(4,u-units*.5+.024,v+.004,z,.041,width-.096,A.satin,bronze);
    if(!(i%3))p.face(3,u-units*.5-.003,v-.045,z,width*.81,.034,A.gold);
   }
   for(const k of pair)p.beam([l,a-.165,z+k*width*.47],[r,b-.165,z+k*width*.47],.38,.154,A.satin,blueblack)
  },j===n-1&&head?[last,head]:[last]);
  last=part;
  for(const k of pair){
   const v=k*(width/2-.049);
   const rail=shaped(kit,actor,'Stair balustrade',shape(v,.12,0),shape(v,.12,1.043),'metal',p=>{
    const slope=(h:number,w:number,d:number,mat:number,col:number)=>{
     p.beam([l,a+h,z+v],[r,b+h,z+v],w,d,mat,col)
    };
    slope(.449,.81,.077,A.frit,0xa1acb3);slope(.879,.057,.106,A.satin,bronze);
    slope(.963,.056,.11,A.white,0xffd7ad);slope(1.037,.093,.157,A.satin,coal);
    p.box(l,a+.446,z+v,.069,.942,.1,A.satin,blueblack)
   },[part],true);
   const offset=v+k*.061;
   kit.signals.strip(rail,[l,a+.876,z+offset],[r,b+.876,z+offset],.072,l,r,0xffc680,2.08,9.1,.95);
   if(k>0)kit.radiance.grid.put(rail,[(l+r)/2,(a+b)/2+.934,z+v],0,r-l,4.05,.38,'#ffd39e',true)
  }
 }
 return last
}
function stair(kit:HarbourKit,storeys:Member[][]){
 const rise=(lobby-.151)/3,z=-25.05,width=2.37;
 let start=-40.83;
 let support=kit.member(actor,'Stair foot',[start-.684,.093,z],[1.37,.116,width],0,'concrete',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.paving);p.face(4,.389,.064,0,.27,d-.22,A.hazard)
 });
 for(let i=0;i<3;i++){
  const y=.151+rise*i;
  const top=run(kit,start,y,z,6.12,rise,20,width,support);
  start+=6.12;
  const x=start+.91,h=y+rise;
  const terminal=i===2;
  const stage=kit.member(actor,'Stair landing',[x,h-.188,terminal?z-.222:z],[1.82,.376,terminal?2.814:width],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.seam,coal);p.face(4,0,h*.5+.004,0,w-.07,d-.15,A.decking);
   p.face(0,0,-.028,d*.5+.008,w-.13,.06,A.gold)
  },terminal?[top,storeys[0][5]]:[top]);
  for(const k of pair){
   if(terminal&&k<0)continue;
   kit.member(actor,'Landing balustrade',[x,h+.514,z+k*(width*.5-.048)],[1.82,1.028,.114],0,'metal',(p,w)=>{
    p.box(0,-.062,0,w,.906,.094,A.frit);
    p.box(0,.454,0,w,.091,.159,A.satin,coal);
    p.face(0,0,.389,.049,w,.047,A.white)
   },[stage],1,true)
  }
  if(!terminal){
   const leg=kit.member(actor,'Landing stanchion',[x,.151+(h-.527)*.5,z],[.46,h-.527,.68],0,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.satin,steel);
    for(const k of pair)p.beam([0,h*.5-1,0],[0,h*.5,k*.97],.27,.29,A.satin,nickel)
   });
   stage.bearings.push(leg)
  }
  support=stage;start+=1.82
 }
 const x=grid[2],end=grid[4];
 run(kit,x,lobby,-27.991,end-x,walk-lobby,24,2.04,storeys[0][2],storeys[1][4])
}


// Open-air retail floors with the load returned to the old arcade. The
// upper floor gives up its front half to the second stair. With the roof
// gone these are real decks, posts, shopfronts and furniture.
function mall(kit:HarbourKit){
 const floors:Member[][]=[[],[],[]],posts:Member[][]=[[],[]];
 const top=[lobby,walk,head];
 const rear=-33.26;
 for(let level=0;level<3;level++){
  const y=top[level],cap=level===2;
  for(let i=0;i<8;i++){
   const l=grid[i],r=grid[i+1],x=(l+r)*.5,w=r-l;
   const opening=level===1&&(i===2||i===3),landing=!level&&i===5;
   const edge=opening?-29.27:cap?front-.097:front;
   const depth=edge-rear,z=edge-depth*.5;
   const plate=kit.member(actor,cap?'Exchange roof':'Exchange floor',[x,y-.211,z],[w,.422,depth],0,'concrete',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.precast,nickel);
    p.face(4,0,h*.5+.003,0,w-.05,d-.058,cap?A.roof:A.paving,cap?0xd2d4cf:0xe4d5c2);
    p.face(5,0,-h*.5-.004,0,w-.03,d-.08,A.perforated,0x716354);
    for(const s of pair){
     p.face(5,w*.31*s,-h*.5-.01,0,.055,d-.7,A.gold);
    }
    p.box(0,-.038,d*.5,w-.015,.41,.274,A.satin,blueblack);
    p.box(0,.122,d*.5+.115,w-.015,.16,.135,A.satin,nickel);
    p.face(0,0,-.101,d*.5+.143,w-.126,.058,cap?A.gold:A.white);
    if(cap){
     // A narrow, flush roof garden path between the stair outlet and
     // the hall. Nothing raised in the centre of the roof arrival.
     for(const s of pair){
      p.face(4,0,.219,s*(d*.5-1.077),w-.041,.139,A.grate,blueblack);
      p.face(4,0,.221,s*.738,w-.026,.054,A.satin,bronze);
      p.face(4,s*w*.472,.22,0,.087,d-1.03,A.seam,steel)
     }
     p.face(4,0,.218,0,w-.409,1.358,A.decking,0xbda48f);
     p.detail(2,()=>{
      for(let j=-1;j<=1;j++){
       p.face(4,j*w*.297,.219,-d*.5+1.646,w*.281,.923,i%3===0?A.grate:A.seam,steel);
       p.face(4,j*w*.297,.223,.733,w*.104,.057,A.gold)
      }
     });
     p.box(0,.166,d*.5-.221,w-.006,.37,.3,A.satin,steel);
     if(i===3||i===4||i===5||i===6)planting(p,[0,.433,d*.5-.328],w-.37,i*303,i===3)
    }
   },level?[...posts[level-1].slice(i*2,i*2+2)]:[]);
   if(!level)anchored(plate,56,[x,10.1,-28.58]);
   floors[level].push(plate);
   if(cap)continue;
   const high=top[level+1]-.422-y;
   for(const j of [0,1]){
    const u=j?r-.207:l+.207,v=j?-32.16:((i===2||i===3)?-29.58:-27.23);
    const post=kit.member(actor,'Concourse support',[u,y+.5*high,v],[.32,high,.34],0,'metal',(p,w,h,d)=>{
     p.box(0,0,0,w,h,d,A.satin,steel);
     p.box(0,0,d*.5+.006,.171,h,.042,A.satin,coal);
     p.face(0,0,.046,d*.5+.034,.034,h-.48,A.gold);
     p.detail(2,()=>{
      for(const s of pair){
       p.box(s*.164,.014,0,.041,h-.43,.157,A.satin,bronze);
       p.beam([s*.128,h*.5-.539,.047],[s*.514,h*.5-.057,.047],.094,.117,A.satin,steel)
      }
     });
     for(const s of pair){
      p.box(0,s*(h*.5-.096),0,.416,.192,.435,A.satin,blueblack);
      p.box(0,s*(h*.5-.222),0,.384,.059,.41,A.satin,bronze)
     }
    },[plate]);
    posts[level].push(post)
   }
   if(!landing&&!opening){
    kit.member(actor,'Exchange balustrade',[x,y+.531,edge-.087],[w-.022,1.062,.143],0,'metal',(p,w,h)=>{
     p.box(0,-.318,0,w,.424,.106,A.frit,steel);
     p.box(0,.482,0,w,.084,.142,A.satin,nickel);
     p.box(0,.383,0,w,.062,.123,A.satin,bronze);
     for(const s of [-.46,0,.46])p.box(w*s,0,0,.053,h,.089,A.satin,blueblack);
     for(const v of [-.007,.158])p.box(0,v,0,w,.023,.032,A.satin,nickel);
     p.detail(2,()=>{
      for(const s of pair){
       p.face(0,s*w*.229,-.311,.058,w*.397,.346,A.perforated,blueblack);
       p.box(s*w*.229,.293,.033,w*.393,.041,.062,A.satin,steel);
       p.box(s*w*.229,-.502,.054,w*.41,.054,.081,A.satin,bronze)
      }
     })
    },[plate],1,true)
   }
   if(opening)continue;
   const inside=level===0?i>=6:i<=1;
   const k=inside?(level===0?6:1):(i+level*3)%7;
   if(!inside){
   const shop=kit.member(actor,'Concourse shop',[x,y+high*.5,-31.762],[w-.135,high,.56],0,'glass',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.satin,coal,62);
    p.face(0,0,-.19,d*.5,w-.19,h-.69,A.room+([1,1,2,1,0,2,0][k]));
    for(const s of [-.48,-.16,.16,.48])p.box(w*s,-.043,d*.5,.089,h-.128,.14,A.satin,bronze);
    p.box(0,h*.5-.473,d*.5,w-.044,.934,.236,A.satin,blueblack);
    p.face(0,0,h*.5-.473,d*.5+.126,w-.299,.867,A.business+k);
    p.box(0,-h*.5+.165,d*.5,w,.33,.315,A.satin,steel);
    for(const s of pair)p.box(w*.069*s,-.454,d*.5+.067,.037,.652,.091,A.satin,nickel);
    // Push the surround forward and leave a legible, shadowed threshold
    // between the two display windows. The walk-in bays are drawn elsewhere.
    const z=d*.5,u=h*.5-.961;
    const metal=k===0||k===2||k===4?bronze:nickel;
    const hood=[.491,.303,.584,.472,.351,.539,.396][k];
    rolled(p,0,u,z+hood*.36,w-.049,.156,hood+.116,.113,A.satin,metal,3);
    p.face(5,0,u-.083,z+hood*.52,w*.86,.069,k%2?A.white:A.gold);
    for(const s of pair){
     const x=s*w*.322,span=w*.304;
     p.box(s*w*.459,-.357,z+.086,.206,h-.887,.312,A.satin,blueblack);
     p.box(s*w*.16,-.437,z+.09,.075,h-.977,.306,A.satin,metal);
     p.box(x,-h*.5+.415,z+.103,span,.129,.396,A.satin,metal);
     if(k===1||k===5){
      p.box(x,u-.234,z+.098,span,.381,.287,A.perforated,steel);
      p.box(x,u-.445,z+.166,span,.051,.23,A.satin,nickel)
     }else if(k===2||k===4){
      for(const a of [-1,0,1])p.box(x+a*.372,u-.193,z+.143,.189,.378,.144,A.cedar,bronze)
     }else{
      p.box(x,-.453,z+.062,.091,h-.991,.138,A.satin,steel)
     }
     p.detail(3,()=>{
      p.box(x,-h*.5+.54,z+.144,span-.241,.129,.207,A.satin,coal);
      p.face(0,x,-h*.5+.538,z+.251,span*.594,.078,A.frit,nickel);
      p.box(s*w*.127,-.481,z+.119,.069,.412,.107,A.satin,steel);
      p.face(0,s*w*.127,-.438,z+.177,.033,.142,k===3?A.ice:A.gold)
     })
    }
   },[plate]);
   kit.radiance.add(shop,[x,y+.017,-30.69],0,w,3.92,hues[k],.32,true);
   if((i+level)%3===0&&i!==2&&i!==3){
    kit.member(actor,'Gallery banquette',[x+1.083,y+.294,-28.595],[2.02,.588,.68],0,'wood',(p,w,h,d)=>{
     p.box(0,0,0,w-.51,.47,d-.24,A.precast,steel);
     rolled(p,0,.213,0,w,.16,d,.19,A.cedar,porcelain,3);
     p.face(0,0,.08,d*.5-.116,w-.89,.048,A.gold)
    },[plate],1,true)
   }
   }
   if(!landing){
    const pos:Point=[x,y+high-.304,edge+.183];
    const board=kit.member(actor,'Backlit fascia',pos,[w-.045,1.009,.36],0,'metal',(p,w,h,d)=>{
     p.box(0,0,0,w,h,d,A.satin,coal);
     p.face(0,0,0,d*.5+.009,w-.12,h-.058,A.business+k);
     p.face(2,0,0,-d*.5-.006,w-.399,h-.127,A.slat,steel);
     p.box(0,.476,0,w-.054,.101,d+.127,A.satin,level?nickel:bronze);
     p.box(0,-.469,0,w-.079,.08,d+.046,A.satin,steel);
     p.face(5,0,-.514,0,w-.689,.084,level?A.white:A.gold);
     p.detail(2,()=>{
      for(const s of pair){
       p.box(s*w*.393,0,-.249,.057,h,.166,A.satin,blueblack);
       p.box(s*w*.354,-.171,-.283,.171,.37,.123,A.satin,bronze)
      }
     });
     for(const j of pair)p.box(j*(w*.5-.117),0,-.284,.11,h,.43,A.satin,bronze)
    },[posts[level][i*2]],1,true);
    kit.radiance.add(board,[x,pos[1],pos[2]+.213],0,w+1.76,2.18,hues[k],.17);
   }
  }
 }
 galleryRetail(kit,floors,6,0,grid[6],grid[8]);
 galleryRetail(kit,floors,0,1,grid[0],grid[2]);
 stair(kit,floors)
}
// A curved return at the east corner of the plaza. The base belongs to
// the retained corner block. Upstairs the drum is stepped back and the
// uppermost deck is a garden, with a separate front sign and service core.
function oriel(kit:HarbourKit){
 const x=12.11,z=-26.759,width=8.52,depth=12.25;
 const canopy=anchored(kit.member(actor,'Corner gallery canopy',[x,4.719,-23.7],[8.84,.512,8.29],0,'metal',(p,w,h,d)=>{
  rolled(p,0,0,0,w,h,d,2.82,A.satin,coal,8);
  rolled(p,0,.218,0,w+.077,.063,d+.077,2.82,A.satin,bronze,8,0);
  rolled(p,0,-.154,0,w+.046,.054,d+.046,2.82,A.gold,porcelain,8,0);
  for(const k of pair){
   for(let j=-1;j<=1;j++)p.face(5,k*2.32,-.263,2.889+j*.284,1.32,.071,A.white)
  }
 },[],1,true),56,[x,4.83,-22.67]);
 kit.radiance.add(canopy,[x,.169,-19.75],0,9.25,5.8,'#ffc17e',.28,true);
 for(const k of pair){
  // The front edge of the original bus shelter is immediately outside this reveal.
  const center:Point=[x+2.99*k,2.429,k<0?-21.021:-20.79];
  anchored(kit.member(actor,'Corner lobby pilaster',center,[.69,4.55,k<0?.648:.79],0,'metal',
   (p,w,h,d)=>column(p,w,h,d,2),[],1,true),56,[center[0],2.7,-21.63]);
 }
 const billboard=anchored(kit.member(actor,'Backlit fascia',[x,7.72,-20.535],[6.71,2.64,.469],0,'metal',(p,w,h,d)=>{
  fascia(p,w,h,d,'ORIEL',A.gold);
  p.box(0,-1.89,-.01,w-.06,.95,d-.116,A.slat,steel);
  for(const s of pair)p.box(w*.43*s,-1.81,.01,.097,1.38,.528,A.satin,bronze)
 },[],1,true),56,[x,7.83,-21.47]);
 kit.radiance.add(billboard,[x,7.79,-20.147],0,8.73,4.65,'#ffce85',.22);
 let last=anchored(kit.member(actor,'Oriel transfer',[x,lobby-.223,z],[width,.446,depth],0,'metal',(p,w,h,d)=>{
  rolled(p,0,0,0,w,h,d,2.38,A.satin,blueblack,7);
  rolled(p,0,-.047,0,w+.029,.117,d+.029,2.38,A.satin,bronze,7,0)
 }),56,[x,10.02,-25.724]);
 for(let j=0;j<4;j++){
  // A deep street-facing gallery, a narrow neck and a projecting salon.
  // The fourth plate keeps the precise bridge throat and court radius.
  const y=lobby+j*4.04;
  const [shift,w,d,r]=[[-.34,7.63,10.97,1.28],[-.57,5.94,9.34,2.14],
    [.51,8.29,10.28,.854],[0,width-1.96,depth-2.13,2.47]][j];
  const rim=r+.4,at=x+shift;
  const shop=kit.member(actor,'Oriel showroom',[at,y+1.751,z],[w,3.502,d],0,'glass',(p,w,h,d)=>{
   rolled(p,0,0,0,w,h,d,r,A.vision+[2,1,3,0][j],0xd6d5c6,9);
   for(const k of pair){
    const u=(w*.5-r+.01)*k;
    p.box(u,0,d*.5,.103,h,.213,A.satin,bronze);
    for(let n=-1;n<=1;n++)p.box(k*w*.5,0,n*2.193,.222,h,.087,A.satin,nickel);
    p.box(k*(w*.5-.309),0,-d*.5+1.513,.63,h,1.65,A.slat,blueblack)
   }
   if(closeDetail)p.detail(3,()=>{
    const clear=w-r*2-.14,y=j%2?0:-.529;
    trimRing(p,0,y,d*.5+.007,clear,h-(j%2?.17:1.23),.049,.029,bronze);
    for(const s of pair){
     const side=s>0?1:3,edge=s*(w*.5+.003);
     for(let t=-1;t<=1;t++){
      const x=edge+.13*s,z=2.193*t;
      p.box(x,.91,z,.065,.196,.185,A.satin,blueblack);
      p.face(side,x+.036*s,.911,z,.097,.123,A.satin,nickel);
      p.box(x,-1.343,z,.073,.248,.158,A.satin,bronze)
     }
     p.box(edge,-1.633,0,.145,.081,Math.min(4.319,d-2*r),A.satin,nickel)
    }
   });
   if(j===0||j===2){
    p.box(0,1.041,d*.5+.051,w-.94,.957,.27,A.satin,coal);
    p.face(0,0,1.041,d*.5+.193,w-1.12,.91,A.business+(j===0?4:1))
   }
  },[last]);
  rimHull(shop,w,d,3.502,r);
  last=kit.member(actor,'Oriel belvedere',[at,y+3.771,z],[w+1.489,.538,d+1.485],0,'metal',(p,w,h,d)=>{
   const section={w,d,r:rim,y:-.089};
   wrap(p,{w:w-.58,d:d-.58,r:rim-.21,y:-.269},section,A.satin,steel,8,1);
   wrap(p,section,{...section,y:.269},A.satin,blueblack,8,2);
   rolled(p,0,.194,0,w+.061,.124,d+.065,rim-.01,A.satin,nickel,8,0);
   rolled(p,0,-.01,0,w+.038,.047,d+.041,rim-.01,j===1?A.gold:A.white,porcelain,8,0);
   if(j===3){
    orielCourt(p,w,d);
    for(const s of pair){
     planting(p,[s*(w*.5-1.44),.418,.68],1.69,107+s,true);
     // Keep the entire forward bridge throat unobstructed.
     const edge=s*(w/2-.19),span=d/2-2.88;
     for(const z of [-span,0,span])p.box(edge,.757,z,.075,.976,.097,A.satin,steel);
     p.box(edge,1.237,0,.112,.083,2*span+.1,A.satin,bronze);
     p.box(edge,.566,0,.075,.076,2*span,A.satin,nickel);
     p.box(s*1.36,.275,0,.062,.012,d-.31,A.satin,bronze);
     for(let i=-3;i<=3;i++){
      p.box(s*1.261,.277,i*1.27,.041,.014,.391,A.white);
      p.face(4,s*(w/4-.19),.274,i*1.27,w/2-.615,.021,A.seam,coal)
     }
     if(s>0)continue;
     p.box(0,.45,s*(d*.5-.6),w-3,.362,.54,A.satin,bronze);
     planting(p,[0,.781,s*(d*.5-.6)],w-3,373+s,false)
    }
   }
  },[shop]);
  rimHull(last,w+1.489,d+1.485,.538,rim)
 }
 return last
}
export function exchange(kit:HarbourKit){
 kit.lots.set(actor,'Meridian / Exchange Steps');
 groundFloor(kit);mall(kit);return oriel(kit)
}
