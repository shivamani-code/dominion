import {closeDetail} from './closeup.ts';
import {trimRing} from './fittings.ts';
import type {WalkPoint,WalkRouteInput} from '../pedestrian-sim.ts';
import type {HarbourKit,Member,Pen,Point} from './kit.ts';
import {anchored,offset} from './buildings.ts';
import {Tile as A} from './atlas.ts';
import {bronze,blueblack,coal,nickel,steel,pair} from './sections.ts';
import {arcadeCover,serviceHead,shopWindow} from './palace.ts';
import {showcase} from './frontage.ts';
import {fascia} from './exchange.ts';

// Actual retained frontage on the southern approach, west to east. The
// two outside skins and the cap go back to each HOUSE, never to the
// neighbouring tenement. The original doors keep a clear central reveal.
const row:[number,number,number][]=[
 [107,-51.18,2],[6,-46.24,3],[117,-41.29,2],[108,-36.30,2],
 [7,-31.37,3],[118,-26.49,3],[119,-21.52,4],[111,-16.59,2],
 [8,-11.56,2],[120,-6.59,4],[116,-1.60,4],[9,3.38,2],
 [2,8.38,3],[112,13.36,2],[10,18.32,2],[3,23.31,2],
 [115,28.30,3],[11,33.29,2],[4,38.26,2],[114,43.25,3],
 [15,48.25,3],[5,53.26,2],[113,58.24,3],[14,63.34,2]
];
const ink=[A.white,A.gold,A.ice,A.white,A.gold,A.flame,A.white,A.jade];
const hues=['#ffd69c','#ffac66','#72d9ff','#e9f5ff','#ffd694','#ff734e','#dda2fd','#64e2d7'];
const name=['KINO','RIN','KAI','ORIEL','TOKI','YOHA','NIVA','MORI'];
const tenant=[0,0,1,4,2,2,6,4,5,3,3,7,4,4,1,6,6,3,5,2,7,7,1,0];
const role=314;
const smoked=0x343a3c,alloy=0xa9957e;
// A unitised frame with a deep sill, a shadowed louvre at the top, a
// protected slot light and a different interior behind each glass unit.
// Local Z=0 is the middle of the steelwork. Local +Z always faces out.
export function curtain(p:Pen,w:number,h:number,d:number,variant:number,terrace:boolean,light:number=A.white){
 const front=d*.5,skin=front-(terrace?.397:.211),lo=-h*.5,hi=h*.5;
 const back=variant%3===0?blueblack:coal,trim=variant%4===1?bronze:variant%4===2?steel:alloy;
 const w0=w-.25;
 p.box(0,0,(skin-front)*.5,w,h,skin+front,A.satin,back,62);
 p.face(0,0,-.021,skin+.003,w0,h-.614,A.vision+variant%4,variant%3===2?0xe0cfc0:0xc7d5d8);
 if(closeDetail)p.detail(3,()=>{
  trimRing(p,0,-.021,skin+.008,w0-.037,h-.627,.069,.052,trim);
  for(const k of pair){
   p.box(k*(w0*.5-.203),lo+.439,skin+.056,.225,.177,.105,A.satin,back);
   p.face(0,k*(w0*.5-.203),lo+.43,skin+.112,.157,.071,A.perforated,steel)
  }
 });
 const n=Math.max(3,Math.round(w/1.68));
 for(let i=1;i<n;i++){
  const x=w0*(i/n-.5);
  p.box(x,0,skin+.017,.076,h-.394,.111,A.satin,coal);
  if(variant%3===1)p.box(x-.012,0,skin+.077,.018,h-.419,.021,A.satin,nickel)
 }
 for(const s of pair){
  p.box(s*(w*.5-.079),0,front-.212,.158,h,.424,A.satin,smoked);
  p.face(0,s*(w*.5-.053),0,front+.004,.038,h-.106,A.satin,trim);
  p.box(0,s*(h*.5-.106),front-.216,w,.212,.436,A.satin,back)
 }
 p.face(0,0,hi-.308,skin+.021,w0,.207,A.slat,steel);
 p.face(5,0,hi-.218,front-.126,w*.679,.067,light);
 p.box(0,lo+.218,front-.122,w-.022,.051,.239,A.satin,trim);
 if(terrace){
  p.box(0,lo+.991,front-.041,w-.143,.064,.091,A.satin,nickel);
  for(const y of [.499,.707])p.box(0,lo+y,front-.042,w-.199,.021,.038,A.satin,steel);
  for(const k of [-.399,0,.399])p.box(w*k,lo+.58,front-.047,.049,.821,.072,A.satin,blueblack);
  if(variant%2===0)p.face(0,0,lo+.11,front+.007,w*.507,.035,light)
 }
}
function portico(kit:HarbourKit,actor:number,x:number,w:number,i:number){
 const k=tenant[i],hue=ink[k],color=hues[k];
 const canopy=anchored(kit.member(role,'Market arcade',[x,4.045,53.686],[w-.019,.423,4.08],2,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.satin,blueblack);
  p.face(4,0,.22,0,w-.126,d-.069,A.seam,steel);
  arcadeCover(p,w,d,i,k,hue);
  p.face(5,0,-.221,0,w-.099,d-.138,A.perforated,0x746453);
  p.box(0,.082,d/2,w,.186,.116,A.satin,smoked);
  p.box(0,-.143,d/2,w,.051,.093,A.satin,bronze);
  for(const n of [-1.91,-1.47,-1.03,-.59,.59,1.03,1.47,1.91]){
   p.box(n,-.254,.23,.062,.065,3.24,A.satin,alloy)
  }
  for(const s of pair){
   p.box(s*1.231,-.266,1.237,.278,.109,.974,A.satin,coal);
   p.face(5,s*1.231,-.325,1.237,.132,.814,A.white)
  }
 },[],1,true),actor,[x,4.13,55.684]);
 kit.radiance.grid.put(canopy,[x,3.72,52.41],2,w*.712,6.92,.941,i%4?'#ffcfa0':'#8eeaff',true);
 // Merchant cases stop either side of the old entrance. 2.1 m clear.
 for(const s of pair){
  const span=(w-2.11)*.5,at:Point=[x+s*(w-span)/2,1.977,53.037];
  const shop=anchored(kit.member(role,'South shop return',at,[span-.019,3.65,.428],2,'glass',(p,b,h,d)=>{
   showcase(p,b,h,d,(k+(s>0?1:0))%4);
   p.box(s*(b*.5-.103),0,.281,.193,h,.173,A.satin,smoked);
   p.face(0,s*(b*.5-.098),.11,.371,.032,2.27,hue);
   p.box(0,-1.587,.271,b,.459,.183,A.precast,steel)
  },[],1,true),actor,[at[0],2.12,54.87]);
  if(i%2===0&&s>0)kit.radiance.grid.put(shop,[at[0],1.955,52.805],2,1.22,4.937,.715,color)
 }
 const joined=i&&tenant[i-1]===k;
 const sign=kit.member(role,'Backlit fascia',[x,4.831,52.034],[w-.072,1.146,.623],2,'metal',(p,b,h,d)=>{
  if(!joined)fascia(p,b,h,d,name[k],hue);
  else{
   p.box(0,0,0,b,h,d,A.satin,coal);
   p.face(0,0,0,d/2+.01,b-.089,h-.092,A.business+((k+4)%7))
  }
  for(const s of pair)p.box(s*b*.413,0,-.399,.087,h,.35,A.satin,steel)
 },[canopy],1,true);
 kit.radiance.add(sign,[x,4.835,51.67],2,w+1.438,2.16,color,.17);
 if(i%4===2){
  const at:Point=[x+1.9,3.08,52.286];
  const blade=kit.member(role,'Projecting neon blade',at,[.146,1.36,.915],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.satin,blueblack);
   for(const s of pair)p.face(s>0?1:3,s*.078,0,0,d-.072,h-.078,A.marquee+k);
   p.box(0,.698,0,.114,.143,.355,A.satin,bronze);
   p.face(5,0,-.684,0,.067,d-.084,hue)
  },[canopy],1,true);
  kit.radiance.add(blade,offset(at,1,0,0,.108),1,2.319,2.66,color,.179)
 }
}
export function southBoulevard(kit:HarbourKit){
 kit.lots.set(role,'Palace Road / south arcade');
 const caps:Member[]=[];
 for(let i=0;i<row.length;i++){
  const [actor,mid,n]=row[i],left=(mid+(row[i-1]?.[1]??mid-4.95))*.5,right=(mid+(row[i+1]?.[1]??mid+4.95))*.5;
  const x=(left+right)*.5,w=right-left;
  portico(kit,actor,x,w,i);
  const k=tenant[i];
  for(const side of [0,2] as const){
   const front=side===2;
   for(let j=0;j<n;j++){
    const y=5.397+3.613*j,cent=y+1.805;
    const at:Point=[x,cent,front?54.666:72.425];
    const bay=anchored(kit.member(role,'Palace Road curtain',at,[w-.023,3.603,front?1.165:.923],side,'metal',(p,b,h,d)=>{
     curtain(p,b,h,d,i+j*3,front&&(j===0||i%3===1),ink[k]);
     shopWindow(p,b,h,d,i,k,j,front,j===n-1,ink[k]);
     // Furring channels reach the deepest setback of the retained wall.
     for(const s of pair)p.box(s*b*.418,0,-d*.5-.434,.166,h-.21,.936,A.satin,steel);
     if(front&&i%4===0)p.box(b*.443,0,d*.5+.042,.176,h,.18,A.satin,bronze)
    },[],1,true),actor,[mid,cent-.362,front?56.34:71.093]);
    if(!j&&front){
     const slab=kit.member(role,'South gallery visor',[x,y+.189,53.159],[w-.016,.345,2.17],2,'metal',(p,w,h,d)=>{
      p.box(0,0,0,w,h,d,A.satin,coal);
      p.face(4,0,.179,0,w-.182,d-.058,A.decking,nickel);
      p.face(0,0,.059,1.091,w-.111,.067,A.satin,bronze);
      for(const s of pair)p.beam([s*w*.386,-.1,.781],[s*w*.386,-1.203,-.142],.115,.173,A.satin,steel)
     },[bay],1,true);
     kit.signals.strip(slab,[left,y+.081,52.062],[right,y+.081,52.062],.06,left,right,k%3===1?0xffb365:0x9deaff,4.7,37,.69)
    }
   }
  }
  const y=5.397+3.613*n;
  const cap=anchored(kit.member(role,'Palace roof',[x,y+.413,63.217],[w-.018,.827,19.967],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.satin,coal);
   p.face(4,0,.421,0,w-.08,d-.113,A.roof,0xbcbab5);
   for(const s of pair){
    p.box(s*(w/2-.171),.457,0,.133,.099,d-.174,A.satin,steel);
    p.box(0,.311,s*(d/2),w,.179,.133,A.satin,nickel);
    p.face(s>0?0:2,0,-.131,s*(d/2+.012),w-.209,.189,A.slat,steel);
    if(i%3!==2)p.face(4,0,.432,5.013*s,w-.756,6.58,A.solar);
    else p.face(4,0,.43,5.013*s,w-.756,6.58,A.decking,0xaca396);
    p.face(4,0,.432,9.224*s,w-.511,.312,A.grate,steel);
    p.face(4,(w*.5-.309)*s,.434,0,.076,d-.438,A.satin,bronze)
   }
  }),actor,[mid,y-.651,60.16]);
  caps.push(cap)
 }
 return caps
}


// Both walk loops are on the original 152 mm pavement. The tree tubs
// end at z=50.33 and the nearest display case starts beyond 52.64.
// Stay clear of the centre approach to the waterfront mission.
export function arcadeWalks():WalkRouteInput[]{
 function loop(name:string,l:number,r:number,spawnPhases:number[]):WalkRouteInput{
  const points:WalkPoint[]=[],z=51.493,radius=.528;
  const n=Math.ceil((r-l)/.375);
  for(const s of [1,-1]){
   for(let j=0;j<n;j++)points.push([s>0?l+(r-l)*j/n:r-(r-l)*j/n,z-s*radius,.1524,false]);
   for(let j=0;j<8;j++){
    const t=j*Math.PI/8;
    points.push([(s>0?r:l)+s*radius*Math.sin(t),z-s*radius*Math.cos(t),.1524,false])
   }
  }
  return {name,points,count:spawnPhases.length,spawnPhases}
 }
 return [loop('Palace Road / cinema row',-49.53,-8.4,[.14,.297,.687]),
  loop('Palace Road / tide shops',10.24,58.62,[.087,.416,.763])]
}

// Close the end faces exposed by different original house heights. Work
// above door height and trim each cassette to the neighbouring plinth.
// The old face at mid +/-2.70 is retained behind the new joint.
export function palaceReturns(kit:HarbourKit){
 const bank=323,step=3.613,sill=5.397;
 kit.lots.set(bank,'Palace Road / service court');
 const plinths=kit.members.filter(m=>m.role==='Sky lobby plinth');
 for(let i=0;i<row.length;i++){
  const [actor,mid,levels]=row[i],key=tenant[i];
  const left=(mid+(row[i-1]?.[1]??mid-4.95))*.5,right=(mid+(row[i+1]?.[1]??mid+4.95))*.5;
  const width=right-left;
  // Cap the old base, which sits further out than the rear windows.
  anchored(kit.member(bank,'Court flashing',[(left+right)*.5,5.208,73.168],[width-.032,.363,1.929],0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.satin,blueblack);
   p.face(4,0,h*.5+.004,0,w-.067,d-.121,A.seam,steel);
   p.box(0,.042,d*.5,w-.03,.19,.117,A.satin,i%3===2?bronze:nickel);
   serviceHead(p,w,d,i,key,ink[key]);
   for(const s of pair)p.box(s*(w*.5-.167),0,.007,.107,h+.056,d+.036,A.satin,coal)
  },[],1,true),actor,[mid,4.779,72.28]);
  for(const s of pair){
   const next=row[i+s],other=next?.[2]??0;
   if(other>=levels)continue;
   const x=mid+2.756*s,side=s>0?1:3;
   const beside=plinths.find(m=>x>m.box.min.x-.01&&x<m.box.max.x+.01);
   for(let j=other;j<levels;j++){
    const y=sill+j*step+(other&&j===other?.826:0);
    const top=sill+(j+1)*step+(j===levels-1?.824:0);
    const spans=beside&&beside.box.min.y<top-.165&&beside.box.max.y>y+.165?
     [[54.091,beside.box.min.z],[beside.box.max.z,72.864]]:[[54.091,72.864]];
    for(const [a,b] of spans){
     if(b-a<.41)continue;
     const n=Math.ceil((b-a)/6.34),w=(b-a)/n;
     for(let q=0;q<n;q++){
      const z=a+(q+.5)*w,h=top-y-.022;
      const c:Point=[x,(y+top)*.5,z];
      anchored(kit.member(bank,'Party wall return',c,[w-.029,h,.337],side,'metal',(p,w,h,d)=>{
       p.box(0,0,0,w,h,d,A.satin,blueblack);
       p.face(0,0,.047,.174,w-.196,h-.51,next?A.perforated:A.vision+((q+j)%4),next?steel:0xc0c8c9);
       for(const k of pair){
        p.box(k*(w*.5-.082),0,.172,.123,h,.105,A.satin,steel,11);
        p.box(0,k*(h*.5-.103),.124,w,.194,.244,A.satin,k>0?nickel:coal,59)
       }
       if(w>1.04){
        p.box(0,h*.5-.427,.216,w-.151,.351,.164,A.slat,coal,59);
        if((i+q+j)%3===0)p.face(0,0,h*.5-.452,.301,w*.698,.053,ink[key]);
        p.detail(2,()=>{
         const seams=Math.ceil(w/1.68);
         for(let v=1;v<seams;v++)p.box(w*(v/seams-.5),-.09,.193,.065,h-.386,.109,A.satin,bronze,11)
        })
       }
      },[],1,true),actor,[mid+2.21*s,Math.min(c[1],sill+(j+1)*step-.64),Math.max(56.78,Math.min(z,70.94))])
     }
    }
   }
  }
 }
}
