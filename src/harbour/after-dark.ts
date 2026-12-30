import type {HarbourKit,Member,Point} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {bronze,nickel,coal,pair} from './sections.ts';
import {offset} from './buildings.ts';

// Keep a cool service white in the port and rail district, filtered
// amber along the western terraces, vermilion and violet at the markets.
// The source belongs to a physical fitting, even below the middle storeys.
const shops=new Map<number,[number,string]>([
 [202,[A.crimson,'#ff495b']],[211,[A.gold,'#ffba66']],[212,[A.rose,'#fa5c88']],
 [213,[A.jade,'#47e6d9']],[233,[A.flame,'#ff6246']],[240,[A.rose,'#e649c7']],
 [241,[A.ice,'#4cb6ff']],[242,[A.gold,'#ffc27b']],[244,[A.crimson,'#fe433d']],
 [246,[A.jade,'#46e1e6']],[248,[A.ice,'#708fff']]
]);
const center=(m:Member):Point=>{
 const {min:a,max:b}=m.box;return [(a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5]
};
function pendants(kit:HarbourKit,awning:Member,palette:[number,string]){
 const [tile,ink]=palette,{side,box,actor}=awning;
 const c=center(awning);
 const width=side%2?box.max.z-box.min.z:box.max.x-box.min.x;
 const market=actor===202||actor===212||actor===233||actor===244;
 const travel=(x:number,y:number,z:number)=>offset(c,side,x,y,z);
 // Slots in the front reveal. Stagger the two lengths of the ceramic
 // pendant lights to avoid repeating the same silhouette along a row.
 for(const s of pair){
  const u=s*width*.334,h=market?.84:.656;
  const at=travel(u,-.105-h/2,.673);
  const fixture=kit.member(actor,'Market lantern',at,[.381,h,.381],side,'metal',p=>{
   const light=market?tile:A.white;
   p.cylinder(0,h/2-.041,0,.123,.08,A.satin,coal,10);
   p.cylinder(0,h*.306,0,.021,h*.307,A.satin,bronze,6);
   if(market){
    p.cylinder(0,-.096,0,.174,.351,light,0xffeade,12);
    for(const k of pair){
     p.cylinder(0,-.096+.222*k,0,k>0?.174:.102,.094,light,0xffeddc,12,k>0?.102:.174);
     p.cylinder(0,-.096+.296*k,0,.117,.06,A.satin,coal,10);
     for(const t of [.054,.122,.175])p.cylinder(0,-.096+t*k,0,.179,.009,A.satin,bronze,12)
    }
   }else{
    p.cylinder(0,-.036,0,.191,.274,A.satin,nickel,10,.095);
    p.cylinder(0,-.172,0,.192,.063,A.satin,bronze,10);
    p.cylinder(0,-.243,0,.106,.085,light,0xffeacb,10,.156);
    for(const k of pair)p.box(k*.123,-.076,.072,.029,.189,.079,A.satin,coal)
   }
  },[awning],1,true);
  const q=offset(at,side,0,-.111,.216);
  kit.radiance.add(fixture,q,side,1.95,1.96,market?ink:'#ffe8bf',market?.259:.129);
  kit.radiance.grid.put(fixture,q,side,1.01,4.58,market?.518:.377,market?ink:'#ffe2b6',true)
 }
 // Light streaks appear only on a few commercial fronts.
 if(actor===240||actor===241||actor===213){
  const a=travel(-width*.491,.01,.997),b=travel(width*.491,.01,.997);
  kit.signals.strip(awning,a,b,.107,c[0]-width/2,c[0]+width/2,
   actor===240?0xff47a1:actor===213?0x5effeb:0x9b86ff,actor===240?-2.19:2.16,14,1.19)
 }
 kit.radiance.grid.put(awning,travel(0,-.147,.936),side,width*.832,6.3,.693,ink,true)
}
function ceiling(kit:HarbourKit,m:Member){
 const {min,max}=m.box;
 if(min.y>37||min.y<2||min.y>20&&m.actor%2===0)return;
 const dx=max.x-min.x,dz=max.z-min.z;
 if(dx<3.44||dz<3.31)return;
 const c=center(m);
 const foyer=min.y<6;
 const open=m.actor===201||m.actor===225||m.actor===230||m.actor===231;
 const tone=m.actor%3===0?'#ffca8a':m.actor%2===0?'#c8e4ff':'#fff1da';
 if(m.role==='Roof slab'&&m.actor%2===0)return;
 kit.radiance.grid.put(m,[c[0],min.y-.041,c[2]+1.15],0,dx*.398,
  foyer?5.98:4.79,(foyer||open)?.447:.239,tone,true)
}
export function afterDark(kit:HarbourKit){
 const n=kit.members.length;
 for(let i=0;i<n;i++){
  const m=kit.members[i],{actor,side,role,box}=m;
  if(role==='Street canopy'&&shops.has(actor))pendants(kit,m,shops.get(actor)!);
  if(role==='Floor slab'||role==='Roof slab')ceiling(kit,m);
  if(role==='Exchange floor'||role==='Exchange roof'){
   const [x,,z]=center(m);
   kit.radiance.grid.put(m,[x,box.min.y-.084,z],0,4.26,5.77,.684,'#ffd1a3',true)
  }
  if(role==='Quay lamp'){
   const q=center(m);
   kit.radiance.grid.put(m,q,side,.53,6.3,.777,'#ffc377',true)
  }
  if(role==='Skywalk lightbox'||role==='Skywalk baffle'){
   const [x,,z]=center(m);
   kit.radiance.grid.put(m,[x,box.min.y-.069,z],side,3.41,6.37,.967,'#b9edff',true)
  }
  if(role==='Viaduct span'){
   const [x,,z]=center(m);
   for(const k of pair)kit.radiance.grid.put(m,[x+k*3.97,box.min.y-.053,z],1,6.69,11.7,.92,k>0?'#87d6ff':'#ffae7b',true)
  }
  if(role==='Arcade pier'){
   const [x,,z]=center(m);
   kit.radiance.grid.put(m,[x,1.182,z+.45],0,.41,4.55,.417,'#ffcfa2')
  }
 }
}

