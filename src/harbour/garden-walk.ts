import type {HarbourKit,Member,Point} from './kit.ts';
import type {Built} from './buildings.ts';
import type {GardenTree} from './avenue-trees.ts';
import {Tile as A} from './atlas.ts';
import {letters} from './lettering.ts';
import {blueblack,bronze,coal,nickel,porcelain,steel,rolled,tube,pair,face,shaped,closest} from './sections.ts';
import {shell,spar,type SurfacePoint} from './shell.ts';

const id=311,base=16.645,inner=-86.2,start=13.15,bay=3.75,count=16;
const edge=(i:number)=>inner+5.37+.947*Math.cos((i-1.5)*.814)+.396*Math.sin(i*1.74);
const along=(i:number)=>start+bay*i;
type Corners=[Point,Point,Point,Point];
function bearing(kit:HarbourKit,b:Built,z:number){
 const anchor=b.lot.x+b.lot.w/2,top=base-.441;
 const shelf=b.levels[2],bottom=shelf[0].box.max.y;
 const mid=(anchor+inner+4.06)*.5;
 const lo=Math.max(b.lot.z-b.lot.d/2+.69,Math.min(z,b.lot.z+b.lot.d/2-.69));
 const plane=(x:number,y:number,z:number,w:number,d:number):Corners=>
  [[x-w,y,z+d],[x+w,y,z+d],[x+w,y,z-d],[x-w,y,z-d]];
 const start=plane(anchor,bottom,lo,.26,.362),end=plane(inner+4.06,top,z,.387,.274);
 const carrier=closest(shelf,[anchor,bottom,lo]);
 return shaped(kit,id,'Garden outrigger',start,end,'metal',p=>{
  p.taper(start,end,A.satin,0x8c908b);
  p.box(anchor,bottom,lo,.42,.565,1.53,A.satin,blueblack);
  p.box(inner+3.67,top-.034,z,1.72,.288,.85,A.satin,steel);
  for(const k of pair){
   p.beam([anchor,bottom,lo+k*.362],[inner+4.06,top,z+k*.29],.16,.152,A.satin,bronze);
   p.beam([mid,(top+bottom)/2,(z+lo)/2+k*.33],[inner+1.85,top,z+k*.17],.12,.12,A.satin,steel)
  }
 },[carrier])
}
function span(kit:HarbourKit,j:number,arm:Member){
 const a=along(j),b=along(j+1),x=edge(j),u=edge(j+1);
 const ring=(y:number,d:number):Corners=>[[inner,y,b],[u-d,y,b],[x-d,y,a],[inner,y,a]];
 const low=ring(base-.49,.241),high=ring(base,0);
 const slab=shaped(kit,id,'Conservatory deck',low,high,'concrete',p=>{
  p.taper(low,high,A.satin,porcelain);
  face(p,...high,A.decking,0xd6b293);
  face(p,low[3],low[2],low[1],low[0],A.perforated,blueblack);
  p.beam([x-.08,base-.137,a],[u-.08,base-.137,b],.24,.191,A.satin,bronze);
  p.beam([x-.554,base-.532,a],[u-.554,base-.532,b],.152,.26,A.satin,steel);
  p.beam([x-.553,base-.613,a+.27],[u-.553,base-.613,b-.27],.042,.146,A.gold);
  p.beam([inner,base-.49,a+.13],[x-.49,base-.49,a+.13],.173,.211,A.satin,nickel);
  for(const v of [.156,1.72]){
   p.face(4,inner+v,base+.008,(a+b)/2,.047,bay,A.satin,bronze);
   if(v<1)p.face(4,inner+v+.091,base+.009,(a+b)/2,.068,bay-.44,A.white)
  }
 },[arm]);
 const outer=(t:number,y:number,d=0):Point=>[x+(u-x)*t-.21+d,base+y,a+bay*t];
 const fence=(h:number):Corners=>[outer(1,h,-.061),outer(1,h,.061),outer(0,h,.061),outer(0,h,-.061)];
 const balustrade=shaped(kit,id,'Garden handrail',fence(0),fence(1.061),'metal',p=>{
  for(const t of [.038,.5])p.beam(outer(t,0),outer(t,1.047),.088,.113,A.satin,coal);
  for(const h of [.118,.42,.683,1.021])p.beam(outer(0,h),outer(1,h),h>1?.094:.048,h>1?.123:.05,A.satin,h>1?bronze:nickel);
  p.beam(outer(.09,.963),outer(.936,.963),.03,.048,A.gold)
 },[slab],true);
 kit.radiance.grid.put(balustrade,outer(.491,.926),1,3.63,4.83,.588,'#ffd990',true);
 kit.radiance.grid.put(slab,outer(.48,-.65,-.44),1,3.67,10.5,.72,j<6?'#ff9d5e':'#73e6d0',true);
 return slab
}
function crossing(kit:HarbourKit,south:Built,path:Member[]){
 // This little link reaches the bath roof from the garden walk. A short
 // brass threshold replaces the missing middle section of parapet.
 const z=66-(17.8-.42)*.25,x=-87.35;
 const deck=kit.member(id,'Bath threshold',[x,base-.168,z],[3.52,.336,2.3],1,'wood',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.satin,steel);
  p.face(4,0,h/2+.004,0,w-.01,d,A.decking,porcelain);
  for(const k of pair)p.box(0,.175,k*1.08,w,.021,.101,A.satin,bronze);
 },[closest(south.top,[-88.5,base,z]),path[Math.floor((z-start)/bay)]]);
 for(const k of pair)kit.member(id,'Bath handrail',[x,base+.536,z+k*1.721],[.101,1.072,2.29],1,'metal',p=>{
  for(const d of pair)p.box(0,0,.996*d,.097,1.072,.086,A.satin,coal);
  p.box(0,.498,0,.112,.08,2.29,A.satin,bronze);
  p.box(0,.438,0,.084,.034,2.16,A.gold);
  p.box(0,-.176,0,.061,.066,2.28,A.satin,steel)
 },[deck],1,true)
}
function arcade(kit:HarbourKit,path:Member[],first:number,length:number){
 const arch:SurfacePoint=(u,v,h=0)=>{
  const z=along(first+v*length);
  return [inner+.196+u*(4.52+.396*Math.sin(Math.PI*v)),base+3.27+
   2.38*Math.sin(Math.PI*u*.87)+.794*Math.sin(v*Math.PI)+h,z]
 };
 for(let i=0;i<length;i++){
  const d=path[i+first],z=along(first+i)+.19;
  const root=arch(0,(i+.05)/length,-.084);
  const post=kit.member(id,'Conservatory pier',[inner+.234,(base+root[1])*.5,z],[.489,root[1]-base,.414],0,'metal',(p,w,h)=>{
   rolled(p,0,0,0,.354,h,.332,.144,A.satin,bronze,3);
   rolled(p,0,-h*.5+.33,0,.488,.66,.41,.166,A.satin,coal,3);
   p.face(1,.187,.051,0,.103,h-.851,A.gold);
   tube(p,[[0,h*.5-1.44,0],[.074,h*.5-.84,0],[.57,h*.5-.16,0],[1.406,h*.5+.47,0],[2.494,h*.5+1.16,0]],.113,A.satin,nickel,6);
   p.beam([.05,h*.5-.639,0],[.676,h*.5+.917,0],.134,.124,A.satin,bronze)
  },[d]);
  let prev=post;
  for(let row=0;row<3;row++){
   const middle=row===1;
   prev=shell(kit,id,'Glass arcade',{
    surface:arch,u:row/3,v:i/length,width:1/3,length:1/length,gauge:.147,
    top:middle?[A.frit,0x95bdb7]:[A.satin,0xc3c2b3],
    bottom:middle?[A.vision+1,0x83d1c1]:[A.cedar,0xaa7a53],
    edge:[A.satin,bronze],steps:3,
    detail(p,q){
     for(const t of [.05,.281,.53,.773]){
      spar(p,q,0,t,1,t,-.205,t===.05?.218:.091,t===.05?.147:.089,A.satin,t===.05?nickel:bronze,3)
     }
     spar(p,q,0,0,0,1,.021,.11,.097,A.satin,nickel);
     if(row===2){
      spar(p,q,1,0,1,1,-.159,.346,.192,A.satin,coal);
      spar(p,q,.987,0,.987,1,-.348,.053,.147,A.gold)
     }
    }
   },[prev]);
  }
  kit.radiance.grid.put(prev,[inner+4.27,base+3.59,z+1.62],1,3.53,6.72,.949,'#ffc984',true);
 }
}
function lantern(kit:HarbourKit,slab:Member,x:number,z:number){
 const m=kit.member(id,'Lantern',[x,base+.937,z],[.374,1.874,.369],0,'metal',p=>{
  p.cylinder(0,-.571,0,.168,.728,A.satin,blueblack,8,.093);
  p.cylinder(0,.321,0,.153,1.081,A.gold,0xffcc93,10,.17);
  for(let j=0;j<5;j++)p.cylinder(0,-.238+j*.285,0,.179,.046,A.satin,bronze,10);
  p.cylinder(0,.896,0,.18,.082,A.satin,coal,10,.152)
 },[slab],1,true);
 kit.radiance.add(m,[x-.18,base+1.26,z],3,2.24,3.71,'#ff954a',.224)
}
export function gardenWalk(kit:HarbourKit,buildings:Built[],tree:GardenTree){
 kit.lots.set(id,'Koyo / suspended gardens');
 const block=(i:number)=>buildings.find(b=>b.lot.id===i)!;
 const hotel=block(211),annex=block(212),baths=block(213);
 const path:Member[]=[];
 for(let j=0;j<count;j+=2){
  const b=j<6?hotel:j<12?annex:baths;
  const arm=bearing(kit,b,along(j+1));
  path.push(span(kit,j,arm),span(kit,j+1,arm))
 }
 crossing(kit,baths,path);
 for(let j=0;j<count;j++){
  const rim=(x:number,z:number,side:0|1,width:number)=>{
   if(width<.18)return;
   kit.member(id,'Walkway rail',[x,base+.522,z],[width,1.044,.119],side,'metal',(p,w,h)=>{
    for(const k of pair)p.box(k*(w*.5-.061),0,0,.09,h,.087,A.satin,blueblack);
    for(const dy of [-.33,.012,.456])p.box(0,dy,0,w,dy>.4?.123:.069,.119,A.satin,dy>.4?bronze:steel)
   },[path[j]],1,true)
  };
  if(j===0||j===count-1){
   const t=j===0?0:count;
   rim((inner+edge(t))/2,along(t),0,edge(t)-inner)
  }
  const z1=along(j),z2=along(j+1);
  const gate=j<7?24.2:61.655;
  if(z1>gate+1.76||z2<gate-1.76)rim(inner+.067,(z1+z2)/2,1,bay);
  else{
   const before=gate-1.76-z1,after=z2-gate-1.76;
   rim(inner+.067,z1+before/2,1,before);
   rim(inner+.067,z2-after/2,1,after)
  }
 }
 for(const j of [1,4,7,9,12,15]){
  const x=(edge(j)+edge(j+1))/2-1.64;
  tree(path[j],x,along(j+.5),1,j===7?3.97:3.04,210+j,j%4!==0)
 }
 for(const j of [0,2,5,8,10,13,14])lantern(kit,path[j],Math.min(edge(j),edge(j+1))-.72,along(j+.34));
 arcade(kit,path,5,3);
 arcade(kit,path,10,2);
 const sign=kit.member(id,'Garden nameplate',[inner+4.73,base+2.83,along(6.5)],[9.39,1.52,.29],1,'metal',(p,w,h,d)=>{
  rolled(p,0,0,0,w,h,d,.139,A.satin,blueblack,3);
  p.face(0,0,0,.151,w-.12,h-.09,A.slat,coal);
  letters(p,'KOYO',0,.03,.296,7.89,.953,A.gold,.076,.14,8.34);
  for(const j of [-1,0,1])p.box(j*3.77,1.064,0,.097,.72,.111,A.satin,bronze);
 },kit.members.filter(m=>m.actor===id&&m.role==='Glass arcade'&&m.box.max.x>inner+4&&m.box.max.z<=along(8)+.015));
 kit.radiance.add(sign,[inner+5.08,base+2.82,along(6.5)],1,10.09,3.38,'#ffc070',.195)
}

