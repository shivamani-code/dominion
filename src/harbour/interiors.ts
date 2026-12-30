import * as T from 'three';
import {type Member,type HarbourKit,type Point} from './kit.ts';
import {type Built,offset} from './buildings.ts';
import {opening} from './atria.ts';
import {Tile as A,randomUnit} from './atlas.ts';

const ink=0x202e3a,bone=0xe2ddce,navy=0x37455c,amber=0xd89c64;
const fabrics=[0x297f7f,0xb65c3f,0xa33464,0x314e81,0x88623b,0xac302c,0x608351,0x9da8aa];
const floors=(p:Member)=>p.role==='Roof slab'||p.role==='Floor slab';
// Keep the centres of public entrances clear of furniture and preserve
// the connecting doorways. Room layouts are stable for a given address.
function furnish(kit:HarbourKit,b:Built,parts:Member[],level:number){
 const {lot}=b,{front,style,mark,id}=lot;
 const ground=!level;
 const inside=level>=(lot.step??Infinity)?lot.setback??0:0;
 const along=(front%2?lot.d:lot.w)/2-inside,reach=(front%2?lot.w:lot.d)/2-inside;
 const y=ground?.165:b.levels[level-1][0].box.max.y;
 const high=b.levels[level][0].box.min.y-y;
 const at=(u:number,h:number,l:number)=>offset([lot.x,y,lot.z],front,u,h,l);
 const rand=randomUnit(157*id+level);
 const occupied=parts.filter(p=>!floors(p)&&p.box.max.y>y+.05&&p.box.min.y<y+2.5).map(p=>p.box);
 // A door can face any wall, including the ends of the high crossing.
 // Reserve the path from each real lintel to the middle of this storey.
 for(const p of parts){
  if(p.role!=='Entrance lintel'||Math.abs(p.box.max.y-(y+high))>.02)continue;
  const c=p.box.getCenter(new T.Vector3()),side=p.side;
  const centreLine=side%2?new T.Vector3(lot.x,y,c.z):new T.Vector3(c.x,y,lot.z);
  const path=new T.Box3().setFromPoints([centreLine,c]);
  occupied.push(path.expandByVector(new T.Vector3(1.25,0,1.25)));
 }
 if(lot.atrium){
  const extent=opening+.32;
  occupied.push(new T.Box3(new T.Vector3(lot.x-extent,y,lot.z-extent),new T.Vector3(lot.x+extent,y+high,lot.z+extent)))
 }
 const bed=(c:Point)=>{
  if(ground)return [];
  const point=new T.Vector3(...c);point.y=y;
  return [b.levels[level-1].slice().sort((a,b)=>a.box.distanceToPoint(point)-b.box.distanceToPoint(point))[0]];
 };
 function reserve(c:Point,w:number,h:number,d:number){
  const dims=front%2?[d,h,w] as Point:[w,h,d] as Point;
  const box=new T.Box3().setFromCenterAndSize(new T.Vector3(...c),new T.Vector3(...dims));
  box.expandByVector(new T.Vector3(.16,0,.16));
  if(occupied.some(q=>q.intersectsBox(box)))return false;
  occupied.push(box);return true;
 }
 const accent=A.jade+mark,colour=fabrics[mark];
 const isBar=style==='loft'||style==='hotel';
 const service=style==='lab'||style==='works';
 const attach=(c:Point)=>{
  const v=new T.Vector3(...c);
  return [b.levels[level].slice().sort((a,b)=>a.box.distanceToPoint(v)-b.box.distanceToPoint(v))[0]];
 };
 // The light above the counter is attached to a removable ceiling panel.
 if(ground||level===lot.link?.floor){
  const shift=lot.atrium?-reach*.65:0;
  const lamp=at(0,high-.175,shift);
  const panel=kit.member(id,'Lobby luminaire',lamp,[4.24,.31,1.33],front,'metal',(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.metal,ink);
   p.face(5,0,-.17,0,w-.2,d-.24,level?A.jade:A.white);
   p.box(0,.02,0,w+.02,.075,d+.04,accent)
  },attach(lamp),1,true);
  kit.radiance.add(panel,at(0,.024,shift),front,10,7,mark,.25,true);
 }
 if(!service){
  let placed=false;
  for(const u of [-(along-3),along-3,0]){
   if(placed)break;
   const pos=at(u,.58,-reach*.39);
   if(!reserve(pos,3.68,1.16,1.15))continue;
   const desk=kit.member(id,isBar?'Café counter':'Reception desk',pos,[3.68,1.16,1.15],front,isBar?'wood':'metal',(p,w,h,d)=>{
    p.box(0,-.04,0,w-.19,h-.095,d-.15,A.metal,isBar?0x875541:navy);
    p.box(0,.51,0,w,.14,d,A.stone,isBar?amber:bone);
    p.face(0,0,0,.508,1.77,.65,A.board+mark);
    p.face(2,.41,.28,-.51,1.44,.2,A.grille);
    p.box(0,-.44,0,w-.12,.062,d-.092,accent);
    if(isBar){
     for(const s of [-1,1])p.cylinder(s*1.17,.69,0,.11,.23,A.stone,bone,8,.17)
    }
   },bed(pos),1,true);
   kit.member(id,'Counter terminal',at(u+.97,1.52,-reach*.39),[.92,.72,.37],front,'metal',(p,w,h,d)=>{
    p.box(0,.075,0,w,h-.15,.13,A.metal,ink);p.face(0,0,.075,.072,w-.09,h-.22,A.marquee+mark);
    p.box(0,-.24,0,.18,.24,.18,A.metal,navy);p.box(0,-.32,0,.57,.08,.36,A.metal,ink)
   },[desk],1,true);
   placed=true;
  }
 }
 for(const k of [-1,1]){
  const u=(along-1.44)*k;
  if(service){
   for(let j=-1;j<2;j++){
    const c=at(u,.78,j*2.6);
    if(!reserve(c,1.66,1.56,2))continue;
    kit.member(id,'Service crate',c,[1.66,1.56,2],front,'metal',(p,w,h,l)=>{
     p.box(0,0,0,w,h,l,A.shutter,k===1?colour:navy);
     for(const q of [-1,1])p.box(q*.61,0,0,.142,h+.02,l+.02,A.metal,ink);
     p.face(0,0,.18,l/2+.015,.65,.21,A.hazard)
    },bed(c),1,true)
   }
   continue;
  }
  if(ground&&style==='civic'){
   const c=at(u,.47,0);
   if(!reserve(c,1.52,2.86,1.51))continue;
   const plinth=kit.member(id,'Exhibit base',c,[1.55,.94,1.55],front,'concrete',(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.stone,bone);p.face(0,0,0,d/2+.008,.72,.29,A.board+7)
   },bed(c));
   kit.member(id,'Brass abstract',at(u,1.91,0),[1.33,1.94,1.33],front,'metal',p=>{
    for(let j=0;j<7;j++)p.cylinder(0,(j-3)*.26,0,.31+Math.sin(j*.51)*.314,.26,j===3?accent:A.metal,amber,7,.65-j*.051)
   },[plinth],1,true);
  }else{
   const c=at(u,.52,1.01);
   if(!reserve(c,1.23,1.04,3.53))continue;
   kit.member(id,'Banquette',c,[1.23,1.04,3.53],front,'wood',(p,w,h,d)=>{
    p.box(0,-.34,0,w-.13,.36,d,A.metal,ink);
    for(let j=0;j<3;j++)p.box(0,-.07,(j-1)*1.16,w,.27,1.13,A.metal,colour);
    p.box(.5*k,.17,0,.24,.67,d,A.metal,colour);
    for(const l of [-1,1])p.box(0,-.032,l*1.66,w,.72,.19,A.metal,navy)
   },bed(c),1,true);
   const table=at(u-k*1.33,.31,.84);
   if(reserve(table,.91,.62,2.36))kit.member(id,'Low table',table,[.91,.62,2.36],front,'metal',(p,w,h,l)=>{
    p.box(0,.24,0,w,.13,l,A.stone,ground?bone:amber);
    for(const j of [-1,1])p.box(0,-.06,.78*j,w*.66,.52,.16,A.metal,ink)
   },bed(table),1,true)
  }
 }
 if(!ground||isBar||service){
  for(const k of [-1,1]){
   const c=at(k*(along-2.76),1.12,-reach+1.14);
   if(!reserve(c,3.28,2.24,.75))continue;
   kit.member(id,'Display shelving',c,[3.28,2.24,.75],front,'metal',(p,w,h,l)=>{
    p.box(0,0,-.3,w,h,.15,A.metal,ink);
    for(const s of [-1,1])p.box(s*1.58,0,0,.11,h,l,A.metal,navy);
    for(let i=0;i<4;i++){
     p.box(0,(i-2)*.52,0,w,.09,l,A.metal,navy);
     for(let j=0;j<4;j++)p.box((j-1.5)*.73,(i-1.6)*.52,0,.58,.32,.51,A.shutter,fabrics[Math.floor(rand()*8)]);
    }
    p.box(0,1.01,0,w,.18,l,A.metal,ink);p.face(0,0,1.05,l*.5+.006,w-.13,.05,accent)
   },bed(c),1,true)
  }
 }
}
export function interiors(kit:HarbourKit,buildings:Built[]){
 const byId=new Map<number,Member[]>();
 for(const m of kit.members){if(!byId.has(m.actor))byId.set(m.actor,[]);byId.get(m.actor)!.push(m)}
 for(const b of buildings){
  const {id,levels,step,link}=b.lot;
  const selected=new Set([0]);
  if(levels>=5)selected.add(levels-1);
  if(step)selected.add(step);
  if(link)selected.add(link.floor);
  for(const level of selected)furnish(kit,b,byId.get(id)!,level)
 }
}

