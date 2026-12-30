import type {HarbourKit,Member,Point} from './kit.ts';
import type {Built} from './buildings.ts';
import {Tile as A} from './atlas.ts';
import {letters} from './lettering.ts';
import {closest,shaped,pair,rolled,suspend,wrap,face,bronze,coal,nickel,porcelain,blueblack,steel,soot} from './sections.ts';

const id=312,cx=-5.6,cy=15.52,cz=6.21,pi=Math.PI;
const brass=0xda9955,copper=0x9e5e3c;
type Ring=[Point,Point,Point,Point];
// The old entrance, two ground-floor doors and the high crossing are
// retained. The entire instrument is carried by the two cheek bearings,
// well over the road. Nothing uses a disk collider across the aperture.
function bracket(kit:HarbourKit,hikari:Built,k:number){
 const x=cx+k*7.52;
 const root:Point=[x,hikari.levels[3][0].box.max.y,12.15];
 const a=closest(hikari.levels[3],root);
 const b=closest(hikari.levels[2],[x,hikari.levels[2][0].box.max.y,12.15]);
 const girder=kit.member(id,'Solarium cantilever',[x,cy,9.33],[1.11,1.792,5.87],0,'metal',(p,w,h,d)=>{
  p.box(0,.38,0,.95,.514,d,A.satin,coal);
  p.box(0,.63,0,1.073,.143,d,A.satin,bronze);
  p.box(0,.039,2.595,1.1,1.76,.649,A.satin,nickel);
  for(const s of pair){
   p.beam([s*.422,-.79,2.69],[s*.422,.17,-2.58],.209,.237,A.satin,brass);
   p.beam([s*.421,-.291,.14],[s*.421,.245,.14],.145,.155,A.satin,nickel);
   p.box(s*.558,.36,0,.053,.069,5.49,A.gold)
  }
  p.beam([0,-.19,-2.58],[0,.456,-2.58],.82,.831,A.satin,blueblack)
 },[a]);
 const low:Ring=[[x-.31,12.443,12.412],[x+.31,12.443,12.412],[x+.31,12.443,11.738],[x-.31,12.443,11.738]];
 const high:Ring=[[x-.423,cy-.087,7.58],[x+.423,cy-.087,7.58],[x+.423,cy-.087,6.899],[x-.423,cy-.087,6.899]];
 const arm=shaped(kit,id,'Solarium brace',low,high,'metal',p=>{
  p.taper(low,high,A.satin,steel);
  for(const j of [1,2])p.beam(low[j],high[j],.119,.132,A.satin,copper)
 },[b]);
 const bearing=kit.member(id,'Orbital hub',[x,cy,cz],[1.461,1.409,1.424],2,'metal',p=>{
  rolled(p,0,0,0,1.404,1.38,1.424,.37,A.satin,coal,5);
  for(const j of pair){
   rolled(p,0,j*.516,0,1.481,.228,1.487,.36,A.satin,bronze,5);
   p.face(0,0,j*.241,.718,.747,.063,A.gold)
  }
  p.box(0,0,.731,.855,.204,.071,A.slat,soot)
 },[girder,arm]);
 kit.radiance.add(bearing,[x,cy,cz-.851],2,3.79,3.83,'#ffc47e',.219);
 return bearing
}
function hoop(kit:HarbourKit,kind:number,anchors:Member[]){
 const outer=kind===0,radius=[7.52,6.18,4.65][kind],yaw=[0,-.842,.985][kind];
 const width=outer?.592:kind===1?.367:.306,depth=outer?.741:.321;
 const count=outer?32:24;
 const pigment=outer?brass:kind===1?0xb8beae:0xcf7f49;
 const point=(t:number,r:number,d:number):Point=>{
  const x=(radius+r)*Math.cos(t);
  return [cx+x*Math.cos(yaw)-d*Math.sin(yaw),cy+(radius+r)*Math.sin(t),cz+x*Math.sin(yaw)+d*Math.cos(yaw)]
 };
 const profile=(t:number):Ring=>[
  point(t,-width/2,depth/2),point(t,width/2,depth/2),point(t,width/2,-depth/2),point(t,-width/2,-depth/2)
 ];
 const items:Member[]=[];
 for(let i=0;i<count;i++){
  const step=2*pi/count,a=step*i+(outer?0:pi/2),b=a+step;
  const low=profile(a),high=profile(b);
  const arc=shaped(kit,id,outer?'Sun dial':'Lunar dial',low,high,'metal',p=>{
   const tip=a+step*.5;
   const mid=profile(tip);
   p.taper(low,mid,A.satin,pigment);p.taper(mid,high,A.satin,pigment);
   face(p,...high,A.satin,copper);face(p,low[3],low[2],low[1],low[0],A.satin,copper);
   for(const j of [0,1]){
    const s=a+j*step/2,e=a+(j+1)*step/2;
    const line=(r:number,d:number,size:number,tile:number,col:number)=>{
     p.beam(point(s,r,d),point(e,r,d),size,size,tile,col)
    };
    line(0,-depth*.5,.109,A.satin,coal);
    line(-width*.44,-depth*.49,.071,A.satin,nickel);
    line(-width*.511,depth*.126,.052,kind===1?A.ice:A.gold,0xffffff);
    if(outer){
     line(width*.387,-depth*.522,.077,A.satin,copper);
     const large=i%2===0&&j===0;
     const t=s+step*.031;
     p.beam(point(t,width*.452,-.314),point(t,width*.452,-(large?.61:.448)),.081,.092,A.satin,coal);
     p.beam(point(t,-.022,-.078),point(t,large?.692:.473,-.078),large?.114:.069,.216,A.satin,large?brass:steel);
     if(large)p.beam(point(t,.553,-.196),point(t,.676,-.196),.069,.063,A.white)
    }
   }
  },[],true);
  for(const j of [0,1]){
   const s=a+j*step/2,e=a+(j+1)*step/2;
   const pointOn=(t:number,h:number)=>point(t,h,-depth*.5-.059);
   kit.signals.quad(arc,pointOn(s,-.049),pointOn(e,-.049),pointOn(e,.049),pointOn(s,.049),
    s*radius,e*radius,kind===1?0x7dffff:0xffc361,kind===1?-1.33:outer?1.91:2.75,pi*radius,2.24)
  }
  items.push(arc)
 }
 const half=count/2;
 suspend(items.slice(0,half),anchors[0],anchors[1]);suspend(items.slice(half),anchors[1],anchors[0]);
 return items
}
function entrance(kit:HarbourKit,b:Built){
 const support=b.levels[0];
 const row=pair.map(k=>closest(support,[cx+k*5.59,4.24,12.1]));
 const awning=kit.member(id,'Hikari portico',[cx,5.16,9.317],[14.56,1.835,5.63],2,'metal',(p,w,h,d)=>{
  const low={w:w-.758,d:d-.49,r:1.67,y:-.914},upper={w,d,r:1.93,y:-.662};
  wrap(p,low,upper,A.satin,bronze,6,1);
  wrap(p,upper,{...upper,y:.687},A.satin,blueblack,6);
  rolled(p,0,.803,0,w+.046,.227,d+.036,1.94,A.satin,porcelain,6);
  rolled(p,0,.658,0,w+.073,.084,d+.073,1.92,A.gold,0xffffff,6,0);
  p.face(0,0,-.04,d/2+.009,10.421,1.219,A.perforated,soot);
  letters(p,'HIKARI',0,-.064,d/2+.216,8.861,.894,A.white,.136,.203,8.01);
  for(let j=-11;j<=11;j++){
   p.box(j*.48,-.934,.106,.082,.106,4.166,A.satin,bronze);
   if(j%3===1||j%3===-2)p.face(5,j*.48,-.992,.603,.061,2.923,A.white)
  }
  for(const k of pair)for(let n=0;n<4;n++){
   p.box(k*(4.997+n*.263),.941,0,.149,.052,4.116-n*.167,A.slat,coal)
  }
 },row);
 kit.radiance.add(awning,[cx,5.24,6.219],2,14.08,3.97,'#ffe0ba',.258);
 kit.radiance.grid.put(awning,[cx,4.156,8.51],2,11.74,8.94,1.25,'#fdba82',true)
}
export function solarium(kit:HarbourKit,b:Built){
 kit.lots.set(id,'Hikari / celestial clock');
 entrance(kit,b);
 const outer=hoop(kit,0,[bracket(kit,b,1),bracket(kit,b,-1)]);
 const pivots=[1,-1].map((k,i)=>{
  const links=outer.slice(i?23:7,i?25:9);
  return kit.member(id,'Polar bearing',[cx,cy+k*6.09,cz],[.749,2.96,.749],0,'metal',p=>{
   p.cylinder(0,0,0,.171,2.96,A.satin,brass,12);
   for(const h of [-1.322,.089,1.29]){
    p.cylinder(0,k*h,0,.375,.363,A.satin,coal,12);
    p.cylinder(0,k*h,0,.382,.096,A.gold,0xffffff,12)
   }
  },links,1,true)
 });
 hoop(kit,1,pivots);hoop(kit,2,pivots)
}

