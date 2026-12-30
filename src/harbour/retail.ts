import type {HarbourKit,Member,Point,Pen} from './kit.ts';
import {Tile as A,randomUnit} from './atlas.ts';
import {letters} from './lettering.ts';
import {bronze,blueblack,coal,nickel,porcelain,steel,soot,pair,rolled,tube} from './sections.ts';

// Recessed, two-bay premises on the actual Exchange landings. Leave a
// double doorway between the reveals and a through aisle in front of it.
// Tables, products, the luminaires and signage belong to the nearest floor.
const actor=301;
const oak=0x946243,indigo=0x253745,honey=0xddaf76,sand=0xcfbd9e;
function cups(p:Pen,x:number,y:number,z:number,r:number,j:number){
 const ink=[0xceb38c,0xb5c3b9,0x716252,0xc5c2b0,0x638994][j%5];
 p.cylinder(x,y+.061,z,r*.72,.122,A.satin,ink,9,r);
 p.cylinder(x,y+.125,z,r*.848,.006,A.satin,0x4b3021,9)
}
function frames(p:Pen,x:number,y:number,z:number,w:number){
 for(const s of pair){
  const points:Point[]=[];
  for(let i=0;i<=10;i++){
   const a=2*Math.PI*i/10;
   points.push([x+w*(s*.26+.225*Math.cos(a)),y+w*.169*Math.sin(a),z])
  }
  tube(p,points,.011,A.satin,bronze,4);
  p.beam([x+w*s*.482,y+.006,z],[x+w*s*.414,y+.027,z-.179],.017,.018,A.satin,coal);
 }
 p.box(x,y+.017,z,.061,.018,.016,A.satin,bronze)
}
function cabinet(kit:HarbourKit,floor:Member,x:number,y:number,tea:boolean,sign:number){
 const width=4.483;
 const back=kit.member(actor,'Shop cabinet',[x,y+1.265,-32.517],[width,2.53,.556],0,'wood',(p,w,h,d)=>{
  p.box(0,0,-.205,w,h,.14,tea?A.cedar:A.perforated,tea?oak:indigo);
  p.box(0,-.917,0,w,.679,d,A.satin,tea?oak:nickel);
  p.face(0,0,-.91,.287,w-.172,.51,tea?A.cedar:A.slat);
  for(const i of [-1,0,1])p.box(i*(w/2-.049),0,0,.081,h,d,A.satin,tea?bronze:nickel);
  for(const dh of [-.556,.038,.624,1.204]){
   p.box(0,dh,0,w,.074,d,tea?A.cedar:A.satin,tea?honey:nickel);
   if(dh>-.54)p.face(5,0,dh-.043,.164,w-.153,.077,tea?A.gold:A.white)
  }
  const rnd=randomUnit(151+sign);
  for(let i=0;i<3;i++)for(let j=0;j<6;j++){
   const x=(j-2.5)*.706,y=i*.59-.514;
   if(tea){
    const h=.175+.196*rnd(),r=.087+.062*rnd();
    const col=[0xa15439,0x3b5b52,0x975f42,0x564939,0xb68946][(i+j)%5];
    p.cylinder(x,y+h/2,.096,r,h,A.satin,col,8);
    p.cylinder(x,y+h+.021,.096,r+.008,.042,A.satin,brass,8);
    p.face(0,x,y+h*.536,r+.104,r*1.163,h*.541,A.satin,porcelain);
    if(j%3===1)cups(p,x+.236,y,.158,.084,j+i)
   }else{
    const col=j%2?steel:nickel;
    p.box(x,y+.077,.058,.333,.154,.274,A.satin,col);
    p.box(x,y+.203,.033,.112,.103,.11,A.satin,col);
    frames(p,x,y+.253,.186,.341);
    p.face(0,x,y+.071,.199,.191,.033,A.white)
   }
  }
 },[floor],1,true);
 kit.radiance.grid.put(back,[x,y+1.539,-32.191],0,4.316,3.86,.84,tea?'#ffb668':'#d4eeff');
 return back
}
const brass=0xc39451;
function counter(kit:HarbourKit,floor:Member,x:number,y:number,tea:boolean){
 const counter=kit.member(actor,'Shop service island',[x,y+.524,-31.72],[3.93,1.048,1.024],0,'metal',(p,w,h,d)=>{
  rolled(p,0,-.455,0,w-.15,.138,d-.176,.252,A.satin,coal,3);
  rolled(p,0,-.019,0,w-.09,.771,d-.093,.274,tea?A.cedar:A.perforated,tea?oak:blueblack,4);
  rolled(p,0,.374,0,w-.033,.062,d-.035,.29,tea?A.gold:A.ice,0xffffff,4,0);
  rolled(p,0,.465,0,w,.119,d,.303,A.precast,porcelain,4);
  for(let n=-8;n<=8;n++)p.box(n*.187,-.027,.463,.04,.663,.041,A.satin,tea?bronze:steel)
 },[floor]);
 kit.member(actor,'Counter equipment',[x-.084,y+1.264,-31.772],[3.418,.432,.542],0,'metal',p=>{
  if(tea){
   p.box(-1.068,-.196,0,.992,.04,.484,A.cedar,honey);
   for(const s of [-1,0,1])cups(p,-1.075+s*.267,-.172,.063,.094,s+1);
   p.cylinder(-.331,-.074,0,.168,.285,A.satin,nickel,12,.127);
   p.cylinder(-.331,.084,0,.13,.046,A.satin,coal,12);
   p.beam([-.49,-.05,0],[-.676,.108,0],.062,.066,A.satin,steel);
   for(const a of [.236,.572,.908]){
    p.cylinder(a,-.185,.062,.15,.06,A.satin,sand,10,.162);
    p.cylinder(a,-.119,.062,.137,.069,A.satin,porcelain,10,.151)
   }
  }else{
   for(const j of [-1.21,-.522,.161,.814]){
    p.box(j,-.141,0,.518,.15,.417,A.satin,j<0?steel:porcelain);
    frames(p,j,.018,.136,.45)
   }
  }
  p.box(1.441,-.177,.062,.358,.083,.267,A.satin,coal);
  p.box(1.441,.023,.039,.067,.313,.064,A.satin,steel);
  p.box(1.441,.134,.079,.455,.289,.071,A.satin,blueblack);
  p.face(0,1.441,.134,.12,.412,.247,A.marquee+(tea?7:0))
 },[counter],1,true);
 if(tea)for(const s of pair)kit.member(actor,'Counter stool',[x+s*.868,y+.376,-30.676],[.54,.752,.542],0,'metal',p=>{
  p.cylinder(0,-.34,0,.22,.072,A.satin,blueblack,10);
  p.cylinder(0,-.026,0,.051,.611,A.satin,bronze,8);
  p.cylinder(0,.293,0,.268,.166,A.cedar,oak,12);
  p.cylinder(0,-.169,0,.164,.021,A.satin,nickel,10)
 },[floor],1,true)
}
function island(kit:HarbourKit,floor:Member,x:number,y:number,tea:boolean){
 kit.member(actor,'Shop window island',[x,y+.43,-30.144],[2.39,.86,.727],0,'wood',(p,w,h,d)=>{
  rolled(p,0,0,0,w,h,d,.27,tea?A.cedar:A.satin,tea?oak:steel,3);
  rolled(p,0,.388,0,w+.024,.101,d+.026,.274,A.precast,porcelain,3);
  p.face(0,0,-.352,d/2+.008,1.54,.036,tea?A.gold:A.ice);
  for(let j=-1;j<=1;j++){
   const u=j*.671;
   if(tea){
    p.cylinder(u,.527,0,.153,.176,A.satin,0x6d563c,10,.192);
    p.cylinder(u,.651,0,.192,.072,A.satin,0x9a754a,10,.125);
    p.cylinder(u,.704,0,.051,.034,A.satin,bronze,8)
   }else{
    p.box(u,.537,-.041,.466,.196,.362,A.satin,blueblack);
    frames(p,u,.742,.111,.411)
   }
  }
 },[floor],1,true)
}
export function galleryRetail(kit:HarbourKit,floors:Member[][],first:number,level:number,left:number,right:number){
 const tea=level===0,x=(left+right)/2;
 const y=floors[level][first].box.max.y,h=floors[level+1][first].box.min.y-y;
 const width=right-left,ink=tea?A.gold:A.ice;
 const door=3.37,half=(width-door)/2;
 for(const s of pair){
  const j=first+(s>0?1:0),floor=floors[level][j],ceiling=floors[level+1][j];
  const u=x+s*width*.25;
  const rear=kit.member(actor,'Retail lining',[u,y+h/2,-33.121],[width*.5,h,.218],0,'wood',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,tea?A.cedar:A.perforated,tea?oak:blueblack);
   p.face(0,0,h*.5-.31,d/2+.014,w-.38,.412,A.slat,steel)
  },[floor]);
  kit.member(actor,'Shop return',[x+s*(width/2-.07),y+h/2,-31.389],[3.492,h,.134],1,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,tea?A.cedar:A.seam,tea?0xb38861:steel);
   for(const k of pair)p.box(k*(w*.5-.151),0,0,.179,h,.19,A.satin,bronze);
  },[rear,floor]);
  const faceX=x+s*(door*.5+half*.5);
  const pane=kit.member(actor,'Display return',[faceX,y+(h-.68)*.5,-29.642],[half,h-.68,.147],0,'glass',(p,w,h,d)=>{
   for(const k of pair){
    p.box(k*(w*.5-.068),0,0,.136,h,d,A.satin,tea?bronze:steel);
    p.box(0,k*(h*.5-.133),0,w,.266,d,A.satin,blueblack)
   }
   p.box(s*.279,0,0,.048,h,d*.84,A.satin,nickel);
   p.face(0,0,-h*.5+.181,.081,w-.291,.044,ink)
  },[floor]);
  kit.glaze(pane);
  cabinet(kit,floor,u,y,tea,s);
  if(s<0)counter(kit,floor,u,y,tea);else island(kit,floor,u+.553,y,tea);
  const lamp=kit.member(actor,'Pendant lamp',[u,y+h-.493,-31.13],[3.643,.986,.21],0,'metal',p=>{
   for(const j of pair)p.box(j*1.442,.05,0,.034,.901,.039,A.satin,steel);
   rolled(p,0,-.371,0,3.635,.171,.199,.082,A.satin,tea?bronze:coal,2);
   p.face(5,0,-.463,0,3.512,.152,tea?A.gold:A.white)
  },[ceiling],1,true);
  kit.radiance.add(lamp,[u,y+.013,-30.792],0,5.54,4.71,tea?'#ffba78':'#abd6ff',.306,true)
 }
 const sign=kit.member(actor,'Gallery shop sign',[x,y+h-.341,-29.636],[width,.682,.23],0,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.satin,coal);
  p.face(0,0,0,.121,w-.074,h-.076,A.perforated,soot);
  for(const k of pair){
   p.box(0,k*.299,.105,w-.104,.077,.129,A.satin,tea?bronze:nickel);
   p.box(k*4.173,0,.134,2.31,.026,.024,ink)
  }
  letters(p,tea?'TOKI / TEA':'NIVA / OPTICS',0,0,.213,5.619,.37,tea?A.gold:A.white,.129,.087,4.29)
 },floors[level+1].slice(first,first+2),1,true);
 kit.radiance.add(sign,[x,y+h-.334,-29.48],0,8.37,2.25,tea?'#ffab75':'#80d4ff',.214)
}

