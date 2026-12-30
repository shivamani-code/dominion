import {Tile as A,randomUnit} from './atlas.ts';
import type {Pen,Point} from './kit.ts';
import {blueblack,steel,coal,bronze,nickel,pair,rolled,face} from './sections.ts';

// A folded two-sided leaf with a raised vein. Each clump is rooted in
// its own planter range, including loose leaves on the soil.
export function understory(p:Pen,w:number,d:number,y:number,seed:number,coast=false){
 const rnd=randomUnit(7511+Math.abs(Math.round(37*seed)));
 const width=w*.5-.28,depth=d*.5-.23;
 if(width<.26||depth<.21)return;
 p.detail(3,()=>{
  for(let i=0;i<(coast?11:6);i++){
   const x=(rnd()*2-1)*width,z=(i%2?1:-1)*depth*(.71+.21*rnd());
   const hue=coast?[0x637a54,0x65754d,0x9d925a]:[0x3f705a,0x78934d,0x849d69];
   for(let j=0;j<3;j++){
    const a=2.094*j+rnd(),dx=Math.sin(a),dz=Math.cos(a);
    const reach=.081+rnd()*.129,h=.11+rnd()*(coast?.362:.208);
    const pt=(l:number,v:number,k:number):Point=>[x+dx*l+dz*k,y+v,z+dz*l-dx*k];
    const root=pt(0,-.009,0),tip=pt(reach,h*.72,0),rib=pt(reach*.57,h,0);
    for(const s of pair){
     const edge=pt(reach*.46,h*.82,s*.046);
     const a=s>0?tip:root,b=s>0?root:tip;
     face(p,a,edge,b,rib,A.blade,hue[(i+j)%3]);
     face(p,b,edge,a,rib,A.blade,0x455138)
    }
   }
  }
 });
 p.detail(4,()=>{
  for(let i=0;i<21;i++){
   const x=(rnd()*2-1)*width,z=(rnd()*2-1)*depth,t=rnd()*6.283;
   const a=Math.cos(t),b=Math.sin(t),r=.043+rnd()*.033;
   const pt=(u:number,v:number,h:number):Point=>[x+a*u-b*v,y+h,z+a*v+b*u];
   const l=pt(-r,0,.007),tip=pt(r,0,.004);
   const rim=pt(0,.027,.013),ridge=pt(.009,0,.021),base=pt(-.018,-.022,.007);
   face(p,l,rim,tip,ridge,A.blade,i%2?0x967044:0xc5a059);
   face(p,l,ridge,tip,base,A.blade,i%3?0xb78741:0x76653c);
  }
 })
}

export function chargeSeat(p:Pen,x:number,y:number,z:number){
 p.detail(3,()=>{
  rolled(p,x,y,z,.241,.074,.385,.048,A.satin,blueblack,3);
  p.face(4,x,y+.041,z,.187,.306,A.perforated,coal);
  for(let i=-1;i<=1;i++)p.face(4,x+.039*i,y+.045,z-.01,.016,.117-.032*Math.abs(i),A.ice);
  p.box(x,y-.044,z+.165,.199,.084,.067,A.satin,steel);
  p.face(0,x,y-.044,z+.201,.152,.041,A.satin,coal);
  for(const s of pair)p.face(0,x+s*.036,y-.044,z+.205,.044,.012,A.satin,nickel)
 })
}
export function seawall(p:Pen,w:number,slot:number){
 p.detail(3,()=>{
  // Twin folded zinc returns on the seaward and promenade sides.
  for(const s of pair){
   p.box(0,.53,.054*s,w-.046,.039,.047,A.satin,steel);
   for(const x of [-.25*w,.25*w]){
    p.box(x,-.248,s*.092,.149,.121,.037,A.satin,nickel);
    p.box(x,.171,s*.084,.189,.088,.038,A.satin,coal);
    p.face(s>0?0:2,x,.171,s*.107,.127,.042,slot%4?A.gold:A.white)
   }
  }
  for(const x of [-.488*w,0,.488*w]){
   p.box(x,.492,0,.161,.13,.193,A.satin,steel);
   p.face(4,x,.562,0,.11,.117,A.satin,bronze)
  }
 })
}

export function transitRail(p:Pen,w:number,h:number,d:number,k:number){
 p.box(0,0,0,w,h,d,A.metal,0x6e8793);
 p.detail(3,()=>{
  const edge=w*.5;
  for(const y of [-.27,.22]){
   p.box(k*(edge+.034),y,0,.079,.168,d-.029,A.satin,blueblack);
   p.box(k*(edge+.079),y+.047,0,.031,.056,d-.029,A.satin,nickel);
  }
  for(let i=-1;i<=1;i++){
   const z=d*i/3;
   p.box(k*(edge+.075),0,z,.119,h-.023,.108,A.satin,steel);
   p.face(k===1?1:3,k*(edge+.139),.013,z,.067,.166,A.flame)
  }
  p.face(4,0,h*.5+.005,0,w-.052,d-.036,A.grate,coal)
 })
}
