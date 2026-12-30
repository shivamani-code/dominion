import {closeDetail} from './closeup.ts';
import {chargeSeat} from './public-realm.ts';
import type {HarbourKit,Member,Point,Side} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {letters} from './lettering.ts';
import {bronze,blueblack,coal,nickel,porcelain,steel,soot,pair,rolled} from './sections.ts';
import {shell,spar,type SurfacePoint} from './shell.ts';

const id=250,axis=-10,z0=74,bay=7.5;
const ruby=0xa23627,coral=0xff542e,blue=0x51d9ff;
// A pair of folded wings over the existing elevated platforms. The
// shallow valley drains into the old steelwork. The taller lip opens up
// towards the city on the east, the estuary on the west.
function wing(kit:HarbourKit,k:-1|1,i:number,awning:Member,glass:Member){
 const direction:Side=k===1?1:3;
 const surface:SurfacePoint=(u,v,up=0)=>{
  const swell=Math.sin(Math.PI*v);
  const tip=Math.pow(swell,2)*(1.24+k*(v-.5)*1.62);
  const flare=.52+.48*Math.cos(2*Math.PI*v);
  const out=4.06+u*(10.12+3.34*tip+1.63*flare);
  const y=18.68-7.3*u+u*u*(9.87+6.87*tip)+1.58*u*flare;
  return [axis+k*out,y+up,z0+60*v+u*u*(v-.5)*3.03]
 };
 const intervals=[0,.245,.624,1];
 for(let half=0;half<2;half++){
  const v=(i*2+half)/16;
  let prev=glass;
  for(let row=0;row<3;row++){
   const u=intervals[row],width=intervals[row+1]-u;
   const outer=row===2,inner=row===0;
   const steelwork=shell(kit,id,'Station turbine',{
    surface,u,v,width,length:1/16,gauge:.32,
    top:inner?[A.slat,steel]:outer?[A.satin,porcelain]:[A.solar,0xb1c0cc],
    bottom:outer?[A.perforated,nickel]:[A.satin,blueblack],edge:[A.satin,steel],
    detail(p,q){
     spar(p,q,0,.04,1,.04,-.42,.33,.235,A.satin,outer?porcelain:steel,3);
     spar(p,q,0,0,1,0,.034,.077,.105,A.satin,nickel);
     if(!inner){
      spar(p,q,0,.5,1,.5,-.354,.11,.085,A.satin,bronze);
      spar(p,q,.02,.034,.02,.99,.021,.09,.105,A.satin,nickel);
      spar(p,q,.025,.176,.978,.176,-.358,.043,.071,k>0?A.white:A.gold);
     }
     if(inner){
      p.beam(q(.76,.046,-.32),[axis+k*7.42,16.08,q(0,0)[2]+.16],.21,.25,A.satin,steel);
      spar(p,q,.32,0,.32,1,.025,.115,.104,A.satin,coal)
     }
     if(outer){
      spar(p,q,1,0,1,1,-.185,.48,.21,A.satin,coal);
      spar(p,q,.983,0,.983,1,.077,.092,.101,A.satin,nickel);
      spar(p,q,.92,0,.92,1,-.37,.126,.096,A.satin,ruby);
      for(const s of [.34,.68])spar(p,q,s,0,s,1,.018,.038,.079,A.satin,steel);
      if(half===0){
       const root=surface(.45,v,-.54);
       p.beam(root,q(.84,.05,-.5),.16,.172,A.satin,bronze);
       p.beam(q(.32,.05,-.37),q(.32,.05,-1.09),.11,.11,A.satin,blueblack)
      }
     }
    }
   },row===0?[glass,awning]:[prev]);
   if(outer){
    for(const j of [0,1]){
     const a=v+j/32,b=a+1/32;
     const lip=(v:number):Point=>{const q=surface(1,v,-.191);q[0]+=k*.117;return q};
     kit.signals.strip(steelwork,lip(a),lip(b),.188,a*60,b*60,k>0?blue:coral,8*k,27,1.68)
    }
   }
   prev=steelwork
  }
 }
 const z=z0+(i+.5)*bay;
 kit.radiance.grid.put(awning,[axis+k*7.37,15.366,z],direction,6.8,8.54,1.15,k>0?'#bbebff':'#ffdcc1',true);
 kit.radiance.grid.put(awning,[axis+k*11.55,15.77,z],direction,6.43,11,.96,k>0?'#50cafc':'#ff502a');
}
// Moving cues track the open platform edge. Notice boards hang above
// head height. Seats are kept away from the stairs, maps and car doors.
function concourse(kit:HarbourKit,k:-1|1,i:number,deck:Member,roof:Member){
 const z=z0+(i+.5)*bay,side:Side=k===1?1:3;
 const x=axis+10.97*k;
 const hue=k>0?blue:coral;
 const tint=k>0?'#5cdcff':'#ff6745';
 const a=z-bay/2,b=z+bay/2;
 kit.signals.strip(deck,[x,8.89,a],[x,8.89,b],.129,a,b,hue,k*8.7,24,1.34);
 kit.radiance.grid.put(deck,[axis+8.286*k,8.03,z],side,6.91,11.82,.93,tint,true);
 if(i===1||i===4||i===7){
  const at:Point=[axis+k*9.73,10.176,z-.53];
  kit.member(id,'Platform bench',at,[4.92,1.14,.87],k>0?3:1,'metal',p=>{
   p.box(0,-.24,0,4.68,.13,.431,A.satin,coal);
   for(const s of pair)p.box(s*1.83,-.398,0,.19,.36,.58,A.satin,steel);
   for(let j=-2;j<=2;j++){
    const x=j*.965;
    rolled(p,x,-.056,0,.94,.145,.78,.173,A.cedar,0xb28a67,2);
    p.box(x,.233,-.298,.936,.506,.123,A.cedar,0xb78a63);
    p.box(x,.497,-.298,.943,.045,.132,A.satin,steel)
   }
   if(closeDetail)for(const s of pair)chargeSeat(p,s*.482,.313,.029);
   for(const s of [-2.4,-.482,.482,2.4]){
    p.box(s,.072,-.13,.044,.431,.087,A.satin,nickel);
    p.box(s,.256,.029,.066,.073,.47,A.satin,nickel)
   }
  },[deck],1,true)
 }
 if(i===1||i===5){
  const at:Point=[axis+k*7.64,14.244,z-1.39];
  const screen=kit.member(id,'Platform departures',at,[3.94,1.69,.25],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.satin,coal);
   for(const s of pair){
    p.box(s*1.27,1.01,0,.075,.48,.093,A.satin,nickel);
    p.face(s>0?0:2,0,0,s*.131,3.76,1.48,A.departures);
    p.box(s*1.948,0,0,.046,1.64,.263,A.satin,bronze)
   }
   p.box(0,-.843,0,3.82,.044,.213,A.white)
  },[roof],1,true);
  kit.radiance.grid.put(screen,[at[0],13.34,at[2]],0,3.78,5,.78,'#9ffbff',true)
 }
}
export function terminal(kit:HarbourKit){
 const all=kit.members.filter(m=>m.actor===id);
 const row=(name:string)=>all.filter(m=>m.role===name);
 const glass=row('Station skylight'),decks=row('Boarding platform'),canopies=row('Platform awning');
 for(const k of pair){
  const side:Side=k>0?1:3;
  for(let i=0;i<8;i++){
   const j=2*i+(k>0?1:0);
   wing(kit,k,i,canopies[j],glass[i]);
   concourse(kit,k,i,decks[j],canopies[j])
  }
  // Backlit stainless letters cantilever from the middle two platform bays.
  const z=104,at:Point=[axis+k*11.79,14.48,z];
  const girder=kit.member(id,'Central station fascia',at,[14.89,2.59,.558],side,'metal',(p,w,h,d)=>{
   rolled(p,0,0,0,w,h,d,.176,A.satin,blueblack,4);
   p.face(0,0,0,.286,14.57,2.33,A.perforated,soot);
   letters(p,'HARBOUR',.85,.03,.455,10.9,1.39,A.white,.117,.153,5.35);
   letters(p,k>0?'01':'02',-5.89,.036,.455,1.61,.89,k>0?A.ice:A.flame,.15,.155,3);
   p.box(-4.92,0,.318,.043,1.83,.04,A.satin,nickel);
   for(const s of pair)p.box(0,s*1.243,.244,14.76,.075,.17,A.satin,bronze)
  },[canopies[k>0?7:6],canopies[k>0?9:8]],1,true);
  kit.radiance.add(girder,[at[0]+k*.514,at[1],at[2]],side,16.6,4.42,k>0?'#9ce8ff':'#ffbb85',.227)
 }
}

