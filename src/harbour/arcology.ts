import {closeDetail} from './closeup.ts';
import {Pen,type HarbourKit,type Member,type Point,type Side} from './kit.ts';
import {letters} from './lettering.ts';
import {anchored,offset,equipment,type Built} from './buildings.ts';
import {Tile as A} from './atlas.ts';
import {blueblack,bronze,coal,nickel,porcelain,steel,pair,rolled,cornerPoint,
 shaped,wrap,face,suspend,closest,rimHull,type Outline} from './sections.ts';
import {planting} from './envelope.ts';
import {towers as plateLofts} from './lofts.generated.ts';
import {coping} from './terraces.ts';
import {fascia} from './exchange.ts';

type Tower={actor:number,above:number,title:string,x:number,z:number,w:number,d:number,base:number,
 floors:number,paint:number,trim:number,ink:number,link?:{floor:number,side:Side}};
const towers:Tower[]=[
 {actor:302,above:43,title:'AERIS',x:-15.22,z:-48.75,w:14.57,d:26.44,base:38.29,floors:18,paint:0xa6c2ce,trim:porcelain,ink:A.white},
 {actor:303,above:65,title:'SORA',x:7.68,z:-48.75,w:14.43,d:25.65,base:38.29,floors:11,paint:0xabc5d1,trim:steel,ink:A.ice},
 {actor:304,above:25,title:'VALE',x:-37.15,z:18.3,w:27.2,d:14.53,base:23.24,floors:9,paint:0xd5c3a9,trim:bronze,ink:A.gold},
 {actor:305,above:53,title:'MIRA',x:49.9,z:20.5,w:26.07,d:14.32,base:22.97,floors:16,paint:0xb6c2c6,trim:nickel,ink:A.flame}
];
const height=4.26,thickness=.42;
type Foot={x:number,y:number,z:number,w:number,d:number,r:number};
// Authored floor loops from the Blender model. Use the same dimensions for
// the landings, sloped curtain walls, roof rooms and physical floor hulls.
function footprint(t:Tower,i:number):Foot{
 const [x,z,w,d,r]=plateLofts[t.actor][i];
 return {x,z,w,d,r,y:t.base+thickness+height*i}
}
function extent(t:Tower,i:number){
 if(!i)return .174;
 if(i===t.floors)return t.actor===305?1.62:1.01;
 if(t.actor===304)return (i===3||i===6)?2.24:1.17;
 if(t.actor===303)return i===6?1.48:(i%3===0?.91:.215);
 if(t.actor===302)return i===5||i===12?1.97:(i%5===0?.89:.235);
 return (i===4||i===10)?1.97:(i%4===3?.887:.251)
}
function floor(kit:HarbourKit,t:Tower,i:number,base:Member[]){
 const top=footprint(t,i),lip=extent(t,i),w=top.w+2*lip,d=top.d+2*lip,r=top.r+lip;
 const last=i===t.floors,terrace=lip>1.24,west=t.actor===304;
 const center:Point=[top.x,top.y-thickness/2,top.z];
 const part=kit.member(t.actor,last?'Observation roof':'Arcology floor',center,[w,thickness,d],0,'concrete',(p,w,h,d)=>{
  const a={w:w-.16,d:d-.16,r:r-.08,y:-.21},b={w,d,r,y:-.083};
  wrap(p,a,b,A.satin,steel,5,1);
  wrap(p,b,{...b,y:.21},A.satin,terrace?coal:t.trim,5);
  // Single floor plate, including the rounded quadrants. No large
  // rectangular extension over the chamber at a corner.
  const rear={...b,y:.21};
  for(let s=0;s<4;s++){
   const face0=cornerPoint(rear,(s+3)%4,1),face1=cornerPoint(rear,s,0);
   const u:Point=[Math.sign(face0[0])*(w/2-r),.21,Math.sign(face0[2])*(d/2-r)];
   const v:Point=[Math.sign(face1[0])*(w/2-r),.21,Math.sign(face1[2])*(d/2-r)];
   face(p,face0,face1,v,u,last?A.roof:A.floor,0xbcb5a7);
   for(let j=0;j<5;j++){
    face(p,cornerPoint(rear,s,j/5),cornerPoint(rear,s,(j+1)/5),v,v,A.floor,0xbcb5a7)
   }
  }
  p.face(4,0,.21,0,w-2*r,d-2*r,last?A.roof:A.floor,0xbcb5a7);
  if(terrace||last)p.detail(1,()=>coping(p,w,d,r,.218,5,t.trim,t.ink));
  if(terrace||last||i%5===3){
   rolled(p,0,.122,0,w+.044,.092,d+.044,r+.022,A.satin,terrace?bronze:t.trim,5,0);
   rolled(p,0,.046,0,w+.028,.038,d+.028,r+.014,t.ink,porcelain,5,0);
  }
  if(terrace||west||last){
   // Chamfered underside and recessed washes illuminate the public decks.
   for(const k of pair){
    p.face(5,0,-.216,k*(d*.5-.67),w-2*r,.104,west?A.gold:A.white);
    p.face(5,k*(w*.5-.65),-.216,0,.086,d-2*r,A.gold)
   }
  }
  if(last){
   for(const k of pair){
    p.box(0,.229,k*(d*.5-1.21),w-2*r,.047,.48,A.grate,steel);
    p.box(k*(w*.5-1.22),.23,0,.58,.054,d-2*r,A.grate,steel)
   }
  }else{
   p.face(5,0,-.217,0,Math.min(4.46,w-2*r),.134,i%3?A.white:A.gold);
   if(i%4===2)p.face(4,0,.217,0,w*.26,d*.32,A.paving,0xaca99e)
  }
 },base,Math.max(1,Math.floor(base.length*.3)));
 rimHull(part,w,d,thickness,r);
 if(!i&&!base.length)anchored(part,t.above,[t.x,t.base-.15,t.z]);
 if(last||terrace){
  for(const side of [0,1,2,3] as const){
   if((t.link?.floor===i&&t.link.side===side)||(t.actor===303&&i===6&&side===3)||(t.actor===304&&i===3&&side===2))continue;
   const reach=(side%2?w:d)*.5-.23,breadth=(side%2?d:w)-r*2;
   const c=offset([top.x,top.y+.458,top.z],side,0,0,reach);
   kit.member(t.actor,last?'Roof guard':'Garden rim',c,[breadth,.916,.28],side,'metal',(p,w,h,d)=>{
    p.box(0,-.287,0,w,.342,d,A.satin,steel);
    for(const k of [-.48,0,.48])p.box(w*k,0,0,.072,h,.107,A.satin,nickel);
    p.box(0,.402,0,w,.092,.14,A.satin,nickel);
    for(const l of [.017,.215])p.box(0,l,0,w,.039,.054,A.satin,bronze);
    p.detail(2,()=>{
     const n=Math.ceil(w/2.748);
     for(let j=0;j<n;j++){
      const x=w*((j+.5)/n-.5);
      p.face(0,x,-.306,d*.5+.009,w/n-.086,.192,A.perforated,blueblack);
      if(j>0)p.box(x-w/n*.5,0,0,.066,h,.135,A.satin,steel);
      if(j%3===0)p.face(0,x,-.196,d*.5+.012,w/n*.365,.021,t.ink)
     }
    });
    if(!last&&breadth>3.48){
     for(const k of pair)planting(p,[w*.274*k,.001,-.13],Math.min(w*.38,4.88),t.actor+side+i+k,west)
    }
   },[part],1,true)
  }
 }
 return part
}
function interpolate(a:Point,b:Point,f:number):Point{
 return [a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1]),a[2]+f*(b[2]-a[2])]
}
// Straight window panels and individual 45-degree curved returns.
// A recessed mechanical floor parts the glazing at the garden terraces.
function skin(kit:HarbourKit,t:Tower,i:number,base:Member){
 const lo=footprint(t,i),hi=footprint(t,i+1);hi.y-=thickness;
 const panels:Member[]=[];
 const balcony=extent(t,i)>1.32,hotel=t.actor===304;
 const ring=(a:Foot,shift:number):Outline=>({...a,w:a.w+2*shift,d:a.d+2*shift,r:a.r+shift});
 for(const side of [0,1,2,3] as const){
  const size=side%2?lo.d:lo.w,n=size>17?3:1;
  for(let j=0;j<n+2;j++){
   const curve=j>=n,mid=!curve&&j===Math.floor(n/2);
   const doorway=mid&&(
    (t.link?.floor===i&&t.link.side===side)||
    (t.actor===302&&side===1&&i===6)||(t.actor===303&&side===3&&i===6)||
    (t.actor===304&&side===2&&i===3)||
    (balcony&&side===(size>17?0:1)&&n===3));
   if(doorway)continue;
   const get=(plate:Foot,s:number,shift=0)=>{
    const o=ring(plate,shift);
    if(curve)return cornerPoint(o,side,(j-n+s)*.5);
    return interpolate(cornerPoint(o,(side+3)%4,1),cornerPoint(o,side,0),(j+s)/n)
   };
   const loop=(a:Foot):[Point,Point,Point,Point]=>[get(a,0),get(a,1),get(a,1,-.245),get(a,0,-.245)];
   const inset=balcony&&curve&&j===n;
   const tint=(i*11+t.actor+j+side*7)%4;
   const glass=A.vision+tint;
   const part=shaped(kit,t.actor,curve?'Bent vision unit':'Curtain wall unit',loop(lo),loop(hi),'glass',p=>{
    const divisions=curve?3:1;
    for(let v=0;v<divisions;v++){
     const sa=v/divisions,sb=(v+1)/divisions;
     const a=get(lo,sa),b=get(lo,sb),c=get(hi,sb),d=get(hi,sa);
     const tile=inset?A.slat:glass;
     if(curve){
      const normal=(s:number):Point=>{
       const theta=(side+(j-n+s)*.5)*Math.PI*.5;
       return [Math.sin(theta),0,Math.cos(theta)]
      };
      const left=normal(sa),right=normal(sb);
      p.batch.quad(a,b,c,d,left,tile,t.paint,[sa,0,sb,1],[left,right,right,left])
     }else face(p,a,b,c,d,tile,t.paint,[0,0,1,1]);
     face(p,get(lo,sb,-.244),get(lo,sa,-.244),get(hi,sa,-.244),get(hi,sb,-.244),glass,0x737878,[sb,0,sa,1])
    }
    const shade=hotel?bronze:t.trim;
    const jamb=curve?.094:.177,dist=curve?.047:.1;
    p.beam(get(lo,0,dist),get(hi,0,dist),jamb,jamb,A.satin,shade);
    if(!curve){
     const divisions=t.actor===316||t.actor===304?[.333,.667]:
      t.actor===317?[.134,.5,.866]:t.actor===318?[.5]:[.25,.5,.75];
     for(const k of divisions){
      const s=k===.5?.088:.049;
      p.beam(get(lo,k,.023),get(hi,k,.023),s,s,A.satin,nickel);
     }
     p.beam(get(lo,0,.071),get(lo,1,.071),.228,.16,A.satin,blueblack);
     // Distinct local shading systems, owned by the individual glass bay.
     if(t.actor===302){
      // Staggered double-height aluminium splines between the outriggers.
      const u=(side+j+Math.floor(i/2))%2?.25:.75;
      p.beam(get(lo,u,.192),get(hi,u,.192),.211,.385,A.satin,porcelain);
      if(i%2)p.beam(get(hi,u-.128,.113),get(hi,u+.128,.113),.332,.298,A.slat,steel)
     }else if(t.actor===303){
      // A continuous horizontal brow, a second layer at the shaded corners.
      p.beam(get(hi,0,.219),get(hi,1,.219),.147,.471,A.satin,steel);
      if((j+side)%2===0)p.beam(get(lo,0,.041),get(lo,1,.041),.541,.115,A.frit,nickel)
     }else if(hotel){
      const u=j%2?.667:.333;
      p.beam(get(lo,u,.152),get(hi,u,.152),.096,.341,A.satin,bronze);
      p.detail(1,()=>p.beam(get(lo,u-.057,.096),get(hi,u-.057,.096),.052,.168,A.satin,bronze))
     }else if(t.actor===305){
      const u=j%2?.735:.265;
      p.beam(get(lo,u,.143),get(hi,u,.143),.292,.311,A.perforated,blueblack);
      if(i%4===0)p.beam(get(lo,u,.315),get(hi,u,.315),.045,.046,t.ink,porcelain)
     }else if(!inset&&t.actor===316){
      for(const s of [.333,.667])p.beam(get(lo,s,.148),get(hi,s,.148),.086,.33,A.satin,bronze)
     }else if(!inset&&t.actor===317){
      const s=j%2?.134:.866;
      p.beam(get(lo,s,.116),get(hi,s,.116),.248,.265,A.satin,steel);
      if(i%3===1)p.beam(get(lo,s,.261),get(hi,s,.261),.042,.045,t.ink,porcelain)
     }else if(!inset&&t.actor===318){
      p.beam(get(hi,0,.208),get(hi,1,.208),.112,.468,A.satin,bronze);
      p.beam(get(lo,0,.082),get(lo,1,.082),.468,.201,A.perforated,steel)
     }else if(!inset&&t.actor===319&&j%3===0){
      const left=(i+j)%2===0;
      p.beam(get(lo,left?.04:.96,.166),get(hi,left?.96:.04,.166),.156,.187,A.satin,nickel)
     }
     if(balcony||i%6===4){
      p.beam(get(hi,0,.17),get(hi,1,.17),.42,.36,A.satin,coal);
      p.beam(get(hi,.064,.356),get(hi,.936,.356),.067,.057,t.ink,porcelain)
     }
    }
    if(j===n){
     // External runners turn into swept buttresses at the setbacks.
     const drift=(i+side)%6;
     const delta=drift<3?drift/3:(6-drift)/3;
     const end=delta+(drift<3?1:-1)/3;
     if(t.actor===303||t.actor===318){
      // Continue the eyebrow around the return. A return stays on this
      // glass unit, never on its neighbour or across a balcony opening.
      for(let k=0;k<3;k++){
       const a=k/3,b=(k+1)/3;
       p.beam(get(hi,a,.213),get(hi,b,.213),.158,.476,A.satin,t.actor===303?steel:bronze)
      }
     }else if(t.actor===305||t.actor===317){
      const u=t.actor===305?.728:.263;
      p.beam(get(lo,u,.268),get(hi,u,.268),.474,.459,A.satin,blueblack);
      p.beam(get(lo,u,.514),get(hi,u,.514),.104,.079,A.satin,nickel);
      if(i%3===0)p.beam(get(lo,u,.559),get(hi,u,.559),.059,.055,t.ink,porcelain)
     }else if(t.actor===316){
      for(const u of [.217,.716])p.beam(get(lo,u,.203),get(hi,u,.203),.124,.366,A.satin,bronze)
     }else if(t.actor===319){
      const u=(i+side)%2===0;
      p.beam(get(lo,u?.12:.88,.192),get(hi,u?.88:.12,.192),.29,.315,A.satin,steel)
     }else if(!hotel){
      p.beam(get(lo,delta,.38),get(hi,end,.38),.529,.504,A.satin,shade);
      p.beam(get(lo,delta,.647),get(hi,end,.647),.099,.119,A.satin,blueblack)
     }else{
      p.beam(get(lo,.21,.25),get(hi,.21,.25),.338,.276,A.satin,bronze);
      p.beam(get(lo,.21,.416),get(hi,.21,.416),.061,.047,A.gold,porcelain)
     }
    }
   },[base]);
   panels.push(part)
  }
 }
 return panels
}


// The roof service rooms are offset to one end. The remaining flat area
// is a real landing pad. In profile the screens flare into distinct sails.
function crown(kit:HarbourKit,t:Tower,base:Member){
 const f=footprint(t,t.floors),wide=f.w>f.d,side:Side=wide?0:1;
 const length=wide?f.w:f.d,b=wide?f.d:f.w;
 const signSide:Side=wide?2:0;
 const c:Point=[f.x,f.y,f.z];
 const service=offset(c,side,-length*.217,0,0);
 equipment(kit,t.actor,service,'chiller',[base],4);
 equipment(kit,t.actor,offset(c,side,length*.232,0,.31),'solar',[base],3);
 for(const k of pair){
  const x=k*b*.5;
  const heights:Record<number,number[]>={302:[9.8,14.9],303:[4,4],304:[3.25,3.25],305:[8.83,5],316:[2.4,4.6],317:[10.8,6],318:[2.7,2.7],319:[5,11.6]};
  const rise=heights[t.actor][k>0?1:0];
  const depth=.729,width=length*.56;
  const sign=k>0?side:((side+2)%4) as Side;
  const at=offset(c,side,-length*.041,rise*.5,x);
  const wing=kit.member(t.actor,'Crown sun shield',at,[width,rise,depth],sign,'metal',(p,w,h,d)=>{
   for(let j=0;j<6;j++){
    const u=(j-2.5)*w/6,q=j/5;
    const r=t.actor===303||t.actor===318?1:t.actor===317?.35+.65*Math.abs(2*q-1):
     t.actor===319||t.actor===305?.38+.62*(k>0?q:1-q):t.actor===316?.52+.24*Math.floor(j/2):
     t.actor===304?.68+.32*Math.sin(Math.PI*q):1-Math.abs((j-2.61)*.167)**1.33;
    const h0=h*r,y=(h0-h)*.5;
    p.box(u,y,0,w/6-.083,h0,d,A.slat,blueblack);
    p.box(u-w/12+.053,y,d*.5,.11,h0,.237,A.satin,t.trim);
    p.box(u,y+h0/2-.131,0,w/6,.262,d+.18,A.satin,nickel);
    p.face(0,u,y+h0/2-.147,d*.5+.096,w/6-.063,.069,t.ink);
    if(j===1||j===4)p.beam([u,-h*.5,-1.53],[u,h*.168,-d*.51],.133,.166,A.satin,steel)
   }
  },[base]);
  if(t.actor===302&&k>0)equipment(kit,t.actor,offset(at,sign,-width*.08,rise*.5-.371,0),'mast',[wing],7)
 }
 const center=offset(c,signSide,0,-2.31,(wide?f.d:f.w)*.5+.616);
 const tag=kit.member(t.actor,'Backlit fascia',center,[Math.min(8.27,(wide?f.w:f.d)-1.8),1.974,.484],signSide,'metal',(p,w,h,d)=>{
  fascia(p,w,h,d,t.title,t.ink);
  for(const k of pair)p.box(k*w*.33,.54,-.435,.24,2.46,.89,A.satin,steel)
 },[base],1,true);
 kit.radiance.add(tag,offset(center,signSide,0,0,.411),signSide,11.42,3.62,t.ink-A.jade,.164)
}
function tower(kit:HarbourKit,t:Tower,seats:Member[]=[]){
 kit.lots.set(t.actor,t.title+' / upper city');
 const decks:Member[]=[floor(kit,t,0,seats)];
 for(let j=0;j<t.floors;j++){
  const panels=skin(kit,t,j,decks[j]);
  const f=footprint(t,j),size=Math.min(f.d,f.w),wide=f.w>f.d;
  const at:Point=[f.x+(wide?f.w*.257:0),f.y+(height-thickness)/2,f.z-(wide?0:f.d*.239)];
  kit.member(t.actor,'Arcology lift',[...at],[size*.359,height-thickness,1.36],wide?3:0,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.seam,blueblack);
   p.face(0,0,-.29,.686,2.3,2.92,A.door);
   p.face(2,0,.216,-.686,w-.48,1.018,A.slat,nickel);
   p.face(0,0,1.37,.688,1.86,.062,A.gold)
  },[decks[j]]);
  decks.push(floor(kit,t,j+1,panels))
 }
 crown(kit,t,decks[t.floors]);return decks
}
type Link={id:number,name:string,from:Point,to:Point,alongZ:boolean,bays:number,width:number,roof:boolean,ink:number};
function bridge(kit:HarbourKit,link:Link,west:Member,east:Member){
 const {id,name,from,to,alongZ,bays,width,roof,ink}=link;
 kit.lots.set(id,name);
 const deck:Member[]=[];
 const at=(u:number,k:number,y:number):Point=>{
  const pos=interpolate(from,to,u/bays);
  return [pos[0]-(alongZ?k:0),pos[1]+y,pos[2]+(alongZ?0:k)]
 };
 const r=width/2;
 for(let i=0;i<bays;i++){
  const edge=(x:number,z:number,h:number):[Point,Point,Point,Point]=>[at(i,z,h),at(i+1,z,h),at(i+1,x,h),at(i,x,h)];
  const beam=(p:Pen,k:number,y:number,h:number,d:number,tile:number,c:number)=>{
   p.beam(at(i,k,y),at(i+1,k,y),h,d,tile,c)
  };
  // The sign follows the deck's slope and skew. Its back, channels,
  // lettering and retaining clips are part of one existing deck segment.
  const nameplate=(p:Pen,s:number)=>{
   if(i!==Math.floor((bays-1)/2))return;
   const label=id===306?'AERIS':id===307?'VALE':id===308?'HIKARI':id===320?'KINO':'TIDE';
   const length=Math.hypot(to[0]-from[0],to[2]-from[2])/bays;
   const panel=(x:number,y:number,z:number)=>at(i+.5+s*x/length,s*(r+.128+z),y-.291);
   const width=length*.855,a=width*.5;
   face(p,panel(-a,-.461,0),panel(a,-.461,0),panel(a,.461,0),panel(-a,.461,0),A.satin,blueblack);
   face(p,panel(a,-.461,-.102),panel(-a,-.461,-.102),panel(-a,.461,-.102),panel(a,.461,-.102),A.slat,coal);
   for(const k of pair){
    p.beam(panel(-a,.441*k,-.047),panel(a,.441*k,-.047),.069,.153,A.satin,bronze);
    p.beam(panel(a*k,-.45,-.047),panel(a*k,.45,-.047),.07,.153,A.satin,nickel);
    p.beam(panel(.804*k*a,-.333,-.116),panel(.804*k*a,-.333,-.465),.149,.196,A.satin,steel)
   }
   const lettering=new Pen(p.batch,[0,0,0],0);
   lettering.point=panel;
   p.detail(1,()=>letters(lettering,label,0,0,.071,width*.832,.434,ink,.107,.067,5.84))
  };
  const slab=shaped(kit,id,'Upper walkway',edge(-r+.31,r-.31,-.775),edge(-r,r,0),'metal',p=>{
   const upper=edge(-r,r,0),lower=edge(-r+.31,r-.31,-.775);
   face(p,...upper,A.decking,steel);
   if(!i||i===bays-1){
    // Sliding joint and bearing plate. Lay the outer edge parallel to the
    // host, even where the centre line comes in on the diagonal.
    const u=i?bays:0,sign=i?-1:1;
    const run=Math.abs(alongZ?to[2]-from[2]:to[0]-from[0])/bays;
    const joint=(length:number,k:number,y:number)=>at(u+length*sign/run,k,y);
    p.beam(joint(.11,r-.172,.011),joint(.11,.172-r,.011),.022,.219,A.grate,steel);
    p.beam(joint(.234,r-.172,.012),joint(.234,.172-r,.012),.023,.038,A.satin,bronze);
    if(closeDetail)p.detail(3,()=>{
     // Sliding shoes, service loops and a flexible compression seal.
     for(const s of pair){
      const k=(r-.515)*s;
      for(const u of [.194,.672]){
       p.beam(joint(u,k-.296,-.864),joint(u,k+.296,-.864),.128,.225,A.satin,coal);
       p.beam(joint(u,k-.32,-.953),joint(u,k+.32,-.953),.047,.247,A.satin,nickel)
      }
      const a=joint(.08,s*.72,-.78),b=joint(.38,s*.72,-1.124),c=joint(.814,s*.72,-1.124),d=joint(1.041,s*.72,-.774);
      p.beam(a,b,.058,.064,A.satin,bronze);p.beam(b,c,.058,.064,A.satin,bronze);
      p.beam(c,d,.058,.064,A.satin,bronze)
     }
     for(let j=0;j<5;j++)p.beam(joint(.313+j*.043,.227-r,.009),joint(.313+j*.043,r-.227,.009),.012,.022,A.satin,steel)
    });
    for(const s of pair){
     const x=(r-.41)*s;
     p.beam(joint(.022,x,-.52),joint(.939,x,-.721),.492,.457,A.satin,steel);
     p.beam(joint(.021,x,-.692),joint(.271,x,-.692),.246,.551,A.satin,bronze);
    }
    if(id===308&&!i){
     // Turn the corner onto the round Oriel slab with two splayed cheeks.
     for(const s of pair){
      const toe=(k:number,z:number):Point=>[from[0]-s*k,from[1]+.012,from[2]+z];
      const a=toe(1.084,-.031),b=toe(r,-.23),c=toe(r,.01),e=toe(1.084,.01);
      if(s>0)face(p,a,b,c,e,A.satin,nickel);
      else face(p,b,a,e,c,A.satin,nickel);
      p.beam(toe(r,-.227),toe(r,.018),.119,.088,A.satin,bronze)
     }
    }
   }
   p.detail(2,()=>{
    p.beam(at(i+.011,r-.201,.006),at(i+.011,.201-r,.006),.009,.056,A.seam,coal);
    for(const s of pair){
     const k=s*(r-.28);
     p.beam(at(i+.029,k,.007),at(i+.968,k,.007),.015,.112,A.grate,blueblack)
    }
   });
   for(const s of pair){
    beam(p,s*1.26,.012,.014,.046,A.satin,bronze);
    p.beam(at(i+.12,s*1.18,.015),at(i+.48,s*1.18,.015),.016,.048,ink,porcelain)
   }
   face(p,lower[3],lower[2],lower[1],lower[0],A.seam,steel);
   p.taper(lower,upper,A.satin,blueblack);
   // The centre keel, drains and transverse plates register to each
   // bridge bay, including the skew Exchange-to-Hikari crossing.
   p.detail(1,()=>{
    beam(p,0,-.852,.186,.423,A.satin,blueblack);
    beam(p,0,-.946,.036,.266,A.perforated,steel);
    p.beam(at(i+.032,r-.272,-.803),at(i+.032,.241-r,-.803),.097,.141,A.satin,nickel);
    if(i%2===0)p.beam(at(i+.411,0,-.974),at(i+.596,0,-.974),.037,.187,ink,porcelain)
   });
   for(const s of pair){
    nameplate(p,s);
    beam(p,s*(r-.064),-.238,.343,.212,A.satin,nickel);
    beam(p,s*(r-.017),-.411,.069,.102,ink,porcelain);
    beam(p,s*(r-.65),-.777,.152,.38,A.satin,coal);
    beam(p,s*(r-.65),-.861,.032,.114,A.white,porcelain);
    beam(p,s*(r-.476),.013,.012,.086,A.satin,bronze);
    p.beam(at(i,0,-.81),at(i+.5,s*(r-.45),-.811),.17,.156,A.satin,steel);
    p.beam(at(i+1,0,-.81),at(i+.5,s*(r-.45),-.811),.17,.156,A.satin,steel)
   }
  });
  deck.push(slab);
  const posts:Member[]=[];
  for(const s of pair){
   const k=(r-.118)*s;
   shaped(kit,id,'Upper guard',edge(k-.083,k+.083,0),edge(k-.083,k+.083,1.065),'metal',p=>{
    beam(p,k,.157,.307,.112,A.satin,steel);
    beam(p,k,.986,.122,.174,A.satin,nickel);
    beam(p,k,.908,.044,.131,ink,porcelain);
    for(let j=0;j<4;j++)p.beam(at(i+j*.25,k,.295),at(i+j*.25,k,.97),.066,.076,A.satin,blueblack);
    for(const j of [.478,.696])beam(p,k,j,.037,.052,A.satin,steel);
    p.detail(2,()=>{
     for(const u of [.027,.527]){
      const l=at(i+u,k+s*.044,.321),v=at(i+u+.196,k+s*.044,.321);
      const w=at(i+u+.196,k+s*.044,.837),d=at(i+u,k+s*.044,.837);
      if(s>0)face(p,l,v,w,d,A.frit,steel);
      else face(p,v,l,d,w,A.frit,steel);
      p.beam(at(i+u,k+s*.071,.857),at(i+u+.196,k+s*.071,.857),.039,.064,A.satin,bronze)
     }
    })
   },[slab],true);
   if(!roof)continue;
   const brace=(a:number,h:number):[Point,Point,Point,Point]=>[at(a-.027,k+.143,h),at(a+.027,k+.143,h),at(a+.027,k-.143,h),at(a-.027,k-.143,h)];
   const a=i+(i%2?.977:.023),b=i+(i%2?.023:.977);
   posts.push(shaped(kit,id,'Sky truss',brace(a,0),brace(b,3.32),'metal',p=>{
    p.beam(at(a,k,0),at(b,k,3.33),.376,.291,A.satin,id===308?steel:nickel);
    for(const end of [false,true]){
     const u=end?b:a,t=end?a:b,y=end?3.31:.028,dy=end?-.417:.417;
     p.beam(at(u,k,y),at(u+(t-u)*.125,k,y+dy),.458,.391,A.satin,blueblack);
     p.beam(at(u,k-.247,y+dy*.45),at(u,k+.247,y+dy*.45),.335,.317,A.satin,steel);
     p.detail(2,()=>{
      const side=k+s*.264;
      p.beam(at(u,side,y+dy*.45),at(u,side+s*.046,y+dy*.45),.157,.157,A.satin,bronze)
     })
    }
    p.beam(at(a,k+s*.16,0),at(b,k+s*.16,3.33),.143,.054,A.satin,bronze);
    p.beam(at(a,k+s*.197,0),at(b,k+s*.197,3.33),.041,.032,ink,porcelain);
    p.detail(1,()=>{
     for(const j of [1,2,3]){
      const u=a+(b-a)*(j/4);
      p.beam(at(u,k-.205,j*.825),at(u,k+.205,j*.825),.137,.432,A.satin,steel)
     }
     p.beam(at(b,k-.17,3.198),at(b,k+.17,3.198),.239,.413,A.satin,bronze)
    })
   },[slab]))
  }
  if(roof&&(id===308||id===320)){
   // A ribbed vault over the public concourse. Each sloping cassette
   // follows the skew of the crossing and owns its physical underside.
   const half=r+.19;
   const rise=(k:number)=>3.32+1.14*(1-(k/half)**2);
   for(let j=0;j<6;j++){
    const a=half*(j-3)/3,b=half*(j-2)/3;
    const skin=(t:number):[Point,Point,Point,Point]=>[
     at(i,b,rise(b)+t),at(i+1,b,rise(b)+t),at(i+1,a,rise(a)+t),at(i,a,rise(a)+t)];
    const low=skin(0),high=skin(.172);
    shaped(kit,id,'Concourse vault',low,high,'metal',p=>{
     p.taper(low,high,A.satin,coal);
     face(p,...high,j===2||j===3?A.solar:A.satin,steel);
     face(p,low[3],low[2],low[1],low[0],A.perforated,blueblack);
     for(const u of i===bays-1?[i,i+1]:[i]){
      const entry=u===0||u===bays;
      p.beam(at(u,a,rise(a)+.089),at(u,b,rise(b)+.089),.318,entry?.32:.186,A.satin,entry?blueblack:nickel);
      if(entry){
       const lip=u===0?-.018:.018;
       p.beam(at(u+lip,a,rise(a)+.085),at(u+lip,b,rise(b)+.085),.071,.265,A.satin,bronze);
       p.beam(at(u,a,rise(a)-.086),at(u,b,rise(b)-.086),.046,.228,ink,porcelain)
      }
      p.beam(at(u,a,rise(a)-.075),at(u,b,rise(b)-.075),.035,.047,A.satin,bronze)
     }
     if(j===0||j===5){
      const k=j===0?a:b;
      p.detail(1,()=>{
       beam(p,k*.965,3.186,.257,.176,A.satin,blueblack);
       beam(p,k*.965,3.064,.043,.188,A.satin,bronze);
       p.beam(at(i+.094,k*.965,3.044),at(i+.65,k*.965,3.044),.042,.078,A.white,porcelain)
      });
      beam(p,k,3.407,.302,.189,A.satin,nickel);
      beam(p,k*1.044,3.417,.053,.038,ink,porcelain)
     }
     if(j===1||j===4){
      const k=j===1?b:a;
      beam(p,k,rise(k)-.018,.065,.106,A.white,porcelain)
     }
    },posts)
   }
  }else if(roof){
   shaped(kit,id,'Skywalk baffle',edge(-r-.19,r+.19,3.32),edge(-r-.19,r+.19,3.745),'metal',p=>{
    const low=edge(-r-.19,r+.19,3.32),high=edge(-r-.19,r+.19,3.745);
    face(p,...high,A.solar,nickel);p.taper(low,high,A.satin,coal);
    face(p,low[3],low[2],low[1],low[0],A.perforated,steel);
    for(const k of pair){
     beam(p,k*(r+.16),3.619,.197,.184,A.satin,bronze);
     beam(p,k*(r-1.056),3.291,.062,.089,A.white,porcelain)
    }
   },posts)
  }
 }
 suspend(deck,west,east);
 return deck
}
export function arcologies(kit:HarbourKit,buildings:Built[],oriel:Member){
 const [aeris,sora,vale]=towers.map(t=>tower(kit,t));
 const line=6,west=footprint(towers[0],line),east=footprint(towers[1],line);
 bridge(kit,{id:306,name:'Upper city / east atrium',from:[west.x+west.w*.5+extent(towers[0],line),west.y,west.z],
  to:[east.x-east.w*.5-extent(towers[1],line),east.y,east.z],alongZ:false,bays:3,width:3.96,roof:true,ink:A.ice},aeris[line],sora[line]);
 const hotel=footprint(towers[2],3),hotelZ=hotel.z-hotel.d*.5-extent(towers[2],3);
 const shoe=anchored(kit.member(307,'Roof arrival',[-37.4,38.183,-33.098],[4.449,.42,1.17],0,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.seam,steel);p.face(4,0,h*.5+.002,0,w-.273,.131,A.gold)
 }),44,[-37.4,37.8,-33.53]);
 bridge(kit,{id:307,name:'Vale / garden skyway',from:[-37.4,38.393,-32.516],to:[hotel.x,hotel.y,hotelZ],
  alongZ:true,bays:9,width:4.33,roof:false,ink:A.gold},shoe,vale[3]);
 // The Hikari entrance is the left-hand bay when viewed from the road.
 // Its upper deck has two bays across, so the door is off the centreline.
 const hikari=buildings.find(b=>b.lot.id===201)!,level=hikari.lot.link!.floor;
 const end:Point=[hikari.lot.x-(hikari.lot.w-2*hikari.lot.setback!)/4,hikari.levels[level-1][0].box.max.y,
  hikari.lot.z-hikari.lot.d/2+hikari.lot.setback!];
 bridge(kit,{id:308,name:'Exchange crossing / Hikari',from:[12.11,oriel.box.max.y,oriel.box.max.z],to:end,
  alongZ:true,bays:8,width:4.09,roof:true,ink:A.white},oriel,closest(hikari.levels[level-1],end))
}

// The Palace Road terraces step to three different heights. Build a
// transfer storey up from every occupied roof under a tower. Gaps between
// the pitched roofs are enclosed and a surviving pier has a real bearing.
export function southTowers(kit:HarbourKit,caps:Member[]){
 const parcels:[Tower,number,number][]=[
  [{actor:316,above:0,title:'KINO',x:-43.77,z:63.056,w:17.63,d:13.74,base:0,floors:9,paint:0xc7bdad,trim:bronze,ink:A.gold,link:{floor:6,side:1}},0,3],
  [{actor:317,above:0,title:'IRIS',x:-11.54,z:63.12,w:21.93,d:15.37,base:0,floors:17,paint:0x94b6c6,trim:nickel,ink:A.white,link:{floor:5,side:3}},6,10],
  [{actor:318,above:0,title:'RIN',x:25.77,z:63.07,w:17.314,d:14.36,base:0,floors:7,paint:0xcdbfaa,trim:steel,ink:A.flame,link:{floor:4,side:1}},14,17],
  [{actor:319,above:0,title:'TIDE',x:50.747,z:63.035,w:17.862,d:15.217,base:0,floors:13,paint:0x9ab8c1,trim:blueblack,ink:A.ice,link:{floor:4,side:3}},19,22]
 ];
 const stops=parcels.map(([t,i,j])=>{
  const roofs=caps.slice(i,j+1);
  t.base=Math.max(...roofs.map(m=>m.box.max.y))+.871;
  const feet=roofs.map((m,k)=>{
   const {min,max}=m.box,top=max.y,h=t.base-top,edge=k===0||k===roofs.length-1;
   const x=(min.x+max.x)/2;
   const span=max.x-min.x-.08,depth=edge?12.83:15.39;
   return kit.member(t.actor,'Sky lobby plinth',[x,top+h*.5,t.z],[span,h,depth],0,'metal',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.perforated,blueblack);
    for(const s of pair){
     const side=s>0?0:2;
     p.face(side,0,0,s*(d*.5+.014),w-.11,h-.237,h>2?A.vision+((i+k)%4):A.slat,0xbab9b2);
     for(const u of [-.471,0,.471])p.box(w*u,0,s*d*.5,.116,h,.189,A.satin,nickel);
     p.box(0,h*.5-.124,s*(d*.5+.111),w,.223,.317,A.satin,t.trim);
     p.face(side,0,h*.5-.162,s*(d*.5+.273),w-.215,.044,t.ink)
    }
   },[m])
  });
  const decks=tower(kit,t,feet),f=t.link!.floor;
  const level=footprint(t,f);
  const x=level.x+(level.w*.5+extent(t,f))*(t.link!.side===1?1:-1);
  return {point:[x,level.y,level.z] as Point,deck:decks[f]}
 });
 for(const i of [0,2]){
  const a=stops[i],b=stops[i+1];
  bridge(kit,{id:320+i/2,name:i?'Station / east gallery':'Station / upper concourse',from:a.point,to:b.point,
   alongZ:false,bays:i?3:4,width:3.757,roof:!i,ink:i?A.ice:A.gold},a.deck,b.deck)
 }
}
