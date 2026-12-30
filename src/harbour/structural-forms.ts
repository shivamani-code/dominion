import {closeDetail} from './closeup.ts';
import {inserts} from './lofts.generated.ts';
import {anchored,type Built} from './buildings.ts';
import type {HarbourKit,Member,Point,Pen} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {closest,shaped,face,steel,blueblack,bronze,coal,nickel,porcelain} from './sections.ts';

type Ring=[Point,Point,Point,Point];
const centre=(a:Point,b:Point):Point=>[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2];
const skins=[A.vision,A.seam,A.slat,A.vision+3,A.frit,A.vision+1];
const glass=[0xa3b9c7,0x8a999e,0x5c6b77,0xb4a18a,0xa9c1c0,0x88b7a6];
const frames=[nickel,porcelain,steel,bronze,porcelain,blueblack];
const lights=[A.white,A.ice,A.flame,A.gold,A.white,A.jade];

// Rebuild the original closed Blender solid inside the game's existing atlas
// batch. The eight coordinates also supply its individual physical hull.
function skin(p:Pen,id:number,level:number,kind:number,low:Ring,high:Ring,first:boolean,last:boolean){
 const frame=frames[kind],lit=lights[kind];
 face(p,...high,last?(kind===5?A.skylight:A.seam):A.roof,steel);
 face(p,low[3],low[2],low[1],low[0],A.perforated,first?steel:blueblack);
 face(p,low[2],low[3],high[3],high[2],A.seam,coal);
 for(const j of [0,1,3]){
  const k=(j+1)%4,l=low[j],r=low[k],u=high[j],v=high[k];
  const breadth=Math.hypot(l[0]-r[0],l[2]-r[2]);
  const front=j===0,backing=!front&&(kind===2||kind===1);
  const n=Math.min(7,Math.max(1,Math.round(breadth/[2.74,3.67,4.57,1.66,3.96,1.87][kind])));
  const section=(s:number,h:number):Point=>{
   const a=1-h,b=1-s;
   return [
    a*(l[0]*b+r[0]*s)+h*(u[0]*b+v[0]*s),
    l[1]*a+u[1]*h,
    a*(l[2]*b+r[2]*s)+h*(u[2]*b+v[2]*s)
   ]
  };
  for(let i=0;i<n;i++){
   const a=i/n,b=(i+1)/n;
   const tile=backing?A.perforated:kind===0?A.vision+((level+i+id)%3):skins[kind];
   face(p,section(a,0),section(b,0),section(b,1),section(a,1),tile,glass[kind]);
   if(i>0)p.detail(1,()=>p.beam(section(a,0),section(a,1),kind===3?.153:.087,kind===3?.241:.147,A.satin,frame))
  }
  // A slab edge runs around the entire return. Keep the external frame on
  // its own lift. There is no multi-storey mesh left standing after a hit.
  p.beam(l,r,first?.273:.157,.198,A.satin,blueblack);
  p.beam(u,v,last?.264:.136,.213,A.satin,frame);
  p.beam(l,u,front?.166:.128,.205,A.satin,frame);
  if(closeDetail&&(front||first||last))p.detail(3,()=>{
   // Work on the authored trapezoid, including tapered and inclined bays.
   const a=section(.037,.058),b=section(.963,.058);
   p.beam(a,b,.041,.069,A.satin,coal);
   if((id+level)%3===1||first||last){
    p.beam(section(.059,.935),section(.941,.935),.074,.109,A.perforated,steel);
    for(const s of [.074,.926]){
     p.beam(section(s,.048),section(s,.181),.106,.128,A.satin,frame)
    }
   }
  });
  if(!front)continue;
  p.beam(r,v,.166,.205,A.satin,frame);
  if(kind===1||kind===4){
   // Folded structural leaves and the glazed crowns of public buildings.
   const lean=((id+level)&1)!==0;
   if(kind===1)p.beam(lean?l:r,lean?v:u,.221,.277,A.satin,steel);
   else for(const s of [0,1])p.beam(section(s,.031),section(.5,.949),.187,.182,A.satin,nickel)
  }else if(kind===2){
   const offset=level%2?.66:.31;
   p.beam(section(offset,0),section(offset,1),.42,.355,A.satin,steel);
   p.detail(2,()=>p.beam(section(0,.76),section(1,.76),.14,.211,A.satin,nickel))
  }else if(kind===3){
   p.beam(section(0,.186),section(1,.186),.28,.236,A.perforated,blueblack);
   p.beam(section(0,.803),section(1,.803),.119,.318,A.satin,bronze)
  }else if(kind===5){
   p.beam(section(0,.165),section(1,.165),.39,.312,A.satin,steel);
   p.detail(1,()=>p.beam(section(0,.714),section(1,.714),.103,.147,A.satin,bronze))
  }else{
   p.detail(1,()=>p.beam(section(0,.837),section(1,.837),.081,.176,A.satin,nickel))
  }
  if(first||last||level%4===1){
   const y=first?.135:.902;
   p.beam(section(.071,y),section(.929,y),.061,.093,lit,porcelain)
  }
  if(first)p.detail(2,()=>{
   const s=centre(low[2],low[1]),t=centre(low[3],low[0]);
   p.beam(t,s,.097,.164,A.satin,steel);
   for(const k of [0,1]){
    const inner=low[3-k],edge=low[k];
    const m=centre(inner,edge);
    p.beam(m,centre(m,edge),.15,.19,A.satin,bronze)
   }
  });
  if(last)p.detail(1,()=>{
   const a=centre(high[0],high[3]),b=centre(high[1],high[2]);
   p.beam(a,b,.052,.163,A.grate,blueblack);
   for(const k of [0,1])p.beam(high[k],high[3-k],.086,.094,A.satin,nickel)
  })
 }
}

const special=new Map<number,string[]>([
 [235,['Gallery window','Folded canopy']],[250,['Station lattice','Platform awning','Station stanchion']],
 [283,['Ferry canopy']]
]);

export function structuralForms(kit:HarbourKit,buildings:Built[]){
 const lots=new Map(buildings.map(b=>[b.lot.id,b]));
 const mounts=new Map<number,Member[]>();
 for(const m of kit.members){
  const roles=special.get(m.actor);
  if(!roles?.includes(m.role))continue;
  let list=mounts.get(m.actor);
  if(!list)mounts.set(m.actor,list=[]);
  list.push(m)
 }
 // Sorted by Blender collection and by wing, with any extra lobe starting
 // again at its own lower floor. Ground-level campaign routes stay clear.
 for(let i=0;i<inserts.length;i++){
  const [id,level,kind,q]=inserts[i];
  const low:Ring=[q[0],q[1],q[2],q[3]],high:Ring=[q[4],q[5],q[6],q[7]];
  const prev=inserts[i-1],next=inserts[i+1];
  const first=!prev||prev[0]!==id||prev[1]+1!==level;
  const last=!next||next[0]!==id||next[1]!==level+1;
  const foot=centre(low[2],low[3]),head=centre(high[2],high[3]);
  const support=lots.get(id)?.levels[level]??mounts.get(id);
  const host=support?.length?[closest(support,head)]:[];
  const m=shaped(kit,id,'Architectural bay',low,high,kind===0||kind===5?'glass':'metal',
   p=>skin(p,id,level,kind,low,high,first,last),host,true);
  if(!host.length){
   // Original actors use their real damage slots. Anchor through the
   // existing recladding and into the retained wall behind this floor.
   const mid=centre(foot,head),edge=centre(low[0],low[1]);
   const x=foot[0]-edge[0],z=foot[2]-edge[2],len=Math.max(.01,Math.hypot(x,z));
   const inset=id===35?.16:id===34?.21:id<=120&&![25,33,43,44,53,56,65].includes(id)?1.34:.736;
   anchored(m,id,[mid[0]+inset*x/len,mid[1],mid[2]+inset*z/len])
  }
 }
}

