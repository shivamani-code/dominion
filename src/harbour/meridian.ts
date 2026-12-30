import type {HarbourKit,Member,Point} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {letters} from './lettering.ts';
import {closest,bronze,coal,nickel,porcelain,steel,blueblack,pair,rolled,shaped} from './sections.ts';
import {shell,spar,type SurfacePoint} from './shell.ts';

const id=235,pi=Math.PI;
const ribs=[0,.092,.212,.341,.42,.508,.69,.875,1];
const breadth=10;
// The two ridges lean towards each other. A graphite clerestory separates
// them. The west eave reaches out over the forecourt as a low brow while
// the high point of the rear shell faces the inlet.
const sail:SurfacePoint=(u,v,h=0)=>{
 const crown=Math.sin(v*pi);
 const ridge=(c:number,r:number)=>Math.exp(-Math.pow((u-c)/r,2));
 const west=ridge(.204+.07*v,.178),east=ridge(.768-.084*v,.18);
 const fold=8.48*west*(1.33-v*.78)+11.81*east*(.54+v*.96);
 const x=109.81+u*33.61-crown*((1-u)*5.12+Math.sin(pi*u)*2.81)+2.16*(1-u)*(v-.5);
 const y=16.68+crown*(10.26+fold+1.9*Math.sin(pi*2*v+u*3.6));
 return [x,y+h,-25+42*v]
};
function socket(kit:HarbourKit,u:number,v:number,foot:Point,base:Member){
 const b=sail(u,v,-.23);
 const ring=(a:Point,d:number):[Point,Point,Point,Point]=>[
  [a[0]-d,a[1],a[2]+d],[a[0]+d,a[1],a[2]+d],
  [a[0]+d,a[1],a[2]-d],[a[0]-d,a[1],a[2]-d]
 ];
 const low=ring(foot,.397),top=ring(b,.267);
 const m=shaped(kit,id,'Sail bearing',low,top,'metal',p=>{
  p.taper(low,top,A.satin,steel);
  for(const k of pair){
   const a:Point=[foot[0]+k*.281,foot[1],foot[2]+.414];
   p.beam(a,[b[0]+k*.226,b[1],b[2]+.264],.12,.124,A.satin,bronze)
  }
  p.box(...foot,1.27,.192,1.13,A.satin,coal);
  p.box(...b,.849,.165,.8,A.satin,blueblack)
 },[base]);
 return m
}
function ribsAndSkin(kit:HarbourKit,vault:Member[]){
 for(let i=0;i<ribs.length-1;i++){
  const u=ribs[i],width=ribs[i+1]-u,mid=u+width/2;
  const sky=i===3||i===4,lip=i===0||i===ribs.length-2;
  const seat=(j:number)=>{
   const z=-25+42*j/breadth;
   const top=j===5?23:15.78;
   const point:Point=[Math.max(110.64,Math.min(142.91,sail(mid,j/breadth)[0])),top,
    j===0?-24.51:j===breadth?16.51:z];
   return socket(kit,mid,j/breadth,point,closest(vault,point))
  };
  const feet=[seat(0),seat(breadth)],keel=i===2||i===5?seat(5):undefined;
  const chain:Member[]=[];
  for(let j=0;j<breadth;j++){
   const v=j/breadth;
   const leaf=shell(kit,id,'Solar sail',{
    surface:sail,u,v,width,length:1/breadth,gauge:lip?.47:.314,steps:3,
    top:sky?[A.frit,0x81abbd]:[A.satin,lip?0xd7d3ca:i===1||i===5?0xa1b1b4:porcelain],
    bottom:sky?[A.vision+1,0xb2c5c9]:[A.perforated,i===0?0x975b31:0x697578],
    edge:[A.satin,blueblack],
    detail(p,q){
     // Narrow standing seams cross the sloping glass from the atrium to
     // the shoreline. Reinforcing ribs are visible from beneath the eave.
     spar(p,q,0,0,0,1,.046,.091,.12,A.satin,sky?coal:nickel,3);
     spar(p,q,0,.016,1,.016,.032,.071,.089,A.satin,steel,3);
     spar(p,q,.505,0,.505,1,lip?-.54:-.395,.186,.197,A.satin,sky?coal:bronze,3);
     if(!sky){
      for(const t of [.255,.5,.755])spar(p,q,t,0,t,1,.023,.041,.063,A.satin,nickel,3);
     }else{
      spar(p,q,0,.957,1,.035,.065,.099,.087,A.satin,porcelain,3);
      spar(p,q,.075,0,.075,1,-.35,.06,.14,A.ice,0xffffff,3)
     }
     if(lip){
      const edge=i===0?0:1;
      spar(p,q,edge,0,edge,1,-.227,.693,.396,A.satin,porcelain,3);
      spar(p,q,edge,0,edge,1,-.621,.17,.36,A.satin,bronze,3);
      spar(p,q,i===0?.243:.79,0,i===0?.243:.79,1,-.509,.058,.118,A.gold,0xffffff,3);
      for(const a of [.14,.39,.64,.89])spar(p,q,0,a,1,a,-.49,.085,.124,A.satin,nickel,2)
     }
    }
   },[]);
   if(lip){
    const normal=i===0?-1:1;
    const edge=(t:number):Point=>{const r=sail(i===0?0:1,t,-.246);r[0]+=.214*normal;return r};
    for(let l=0;l<3;l++){
     const a=(j+l/3)/breadth,b=(j+(l+1)/3)/breadth;
     kit.signals.strip(leaf,edge(a),edge(b),.16,53*a,53*b,0xffc873,3.17*normal,54,1.21)
    }
    kit.radiance.grid.put(leaf,sail(i===0?.02:.978,v+.05,-.6),i===0?3:1,4.1,9.2,.8,'#ffbe79',true)
   }
   chain.push(leaf)
  }
  // The main arches can also transfer load to their central masts.
  for(let j=0;j<breadth;j++){
   const s=j<5?0:1;
   chain[j].bearings.push(j===0||j===9?feet[s]:chain[j+(s===0?-1:1)]);
   if(keel&&(j===4||j===5))chain[j].bearings.push(keel)
  }
 }
}
function portal(kit:HarbourKit,frieze:Member[]){
 // The museum entrance is at x=111, with a 5.78 m clear opening.
 // The projecting canopy stays above the doors and outside the hall.
 const bases:Member[]=[];
 for(const k of pair){
  const z=-4+k*4.39;
  const root=closest(frieze,[110.74,11.92,z]);
  const arm=kit.member(id,'Museum outrider',[109.18,12.38,z],[.49,.88,3.81],3,'metal',p=>{
   p.beam([0,.26,-1.88],[0,-.26,1.88],.32,.39,A.satin,bronze);
   p.beam([0,-.4,-1.88],[0,-.26,1.88],.09,.16,A.satin,coal);
   p.box(0,0,-1.79,.56,1.05,.3,A.satin,steel)
  },[root]);
  bases.push(arm)
 }
 const canopy=kit.member(id,'Museum entablature',[108.51,11.74,-4],[13.86,1.42,3.34],3,'metal',(p,w,h,d)=>{
  rolled(p,0,.56,0,w,.283,d,1.31,A.satin,bronze,6);
  rolled(p,0,-.06,0,w-.08,1.04,d-.14,1.22,A.satin,coal,6);
  rolled(p,0,-.585,0,w,.19,d,1.28,A.satin,nickel,6);
  rolled(p,0,-.711,0,w-.176,.069,d-.136,1.22,A.gold,0xffffff,6,0);
  letters(p,'MUSEUM OF LIGHT',0,-.019,1.77,10.12,.69,A.white,.088,.167,4.7);
  for(let j=-8;j<=8;j++){
   const x=j*.659;
   p.box(x,-.733,.06,.065,.098,2.56,A.satin,bronze);
   if(j%2===0)p.face(5,x,-.79,.796,.061,.75,A.white)
  }
 },bases);
 kit.radiance.add(canopy,[106.68,11.82,-4],3,15,3.21,'#ffd095',.28);
 kit.radiance.grid.put(canopy,[108.35,10.86,-4],3,11.31,15.98,2.54,'#ffc57e',true);
}
export function museum(kit:HarbourKit){
 const all=kit.members.filter(m=>m.actor===id);
 const folded=all.filter(m=>m.role==='Folded canopy'||m.role==='Folded portico');
 ribsAndSkin(kit,folded);
 portal(kit,all.filter(m=>m.role==='Clerestory'));
 for(const m of all){
  const {min,max}=m.box;
  const center:Point=[(min.x+max.x)/2,min.y,(min.z+max.z)/2];
  if(m.role==='Meridian crystal'){
   for(const s of pair){
    kit.radiance.add(m,[center[0]+s*1.38,min.y+3.14,center[2]],s===1?1:3,7.2,10.15,'#34edff',.36);
    kit.radiance.grid.put(m,[center[0],min.y+2.21,center[2]],s===1?0:2,2.83,15.98,2.41,'#58deff')
   }
  }
  if(m.role==='Folded portico')kit.radiance.grid.put(m,center,3,5.31,15.5,1.07,'#ffd1a2',true);
  if(m.role==='Gallery rib'&&min.y<1)kit.radiance.grid.put(m,[min.x,2.83,center[2]],3,.42,7.09,1.19,'#ffb35b')
 }
}

