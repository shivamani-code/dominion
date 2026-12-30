import {closeDetail} from './closeup.ts';
import {compressor} from './fittings.ts';
import * as T from 'three';
import type {Built} from './buildings.ts';
import type {HarbourKit,Member,Point,Pen} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {opening} from './atria.ts';

const dark=0x26374a,silver=0xb6c7d3,copper=0xba7337,light=0xdeebe6,blue=0x42748d;
const sides=[-1,1] as const;

// Small maintenance gardens give the lower apartment roofs an inhabited
// silhouette. Every screen and canopy is carried by the actual deck below.
function arbor(kit:HarbourKit,id:number,pos:Point,support:Member[]){
 const [x,y,z]=pos;
 const floor=kit.member(id,'Roof terrace',[x,y+.082,z],[5.7,.164,4.26],0,'wood',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.metal,dark);p.face(4,0,.086,0,w-.12,d-.12,A.cedar)
 },support);
 const beams:Member[]=[];
 for(const k of sides){
  const post=kit.member(id,'Pergola end',[x+k*2.56,y+1.55,z],[.28,2.78,3.72],0,'wood',(p,w,h,d)=>{
   for(const s of sides)p.box(0,0,s*1.74,w,h,.24,A.cedar);
   for(let i=0;i<7;i++)p.box(0,-.16+(i-3)*.32,0,.12,.18,d,A.cedar,light);
   p.box(0,1.27,0,.31,.24,d,A.metal,copper);
   p.face(0,0,.06,1.87,.076,2.14,A.gold)
  },[floor]);
  beams.push(post);
 }
 const top=kit.member(id,'Slatted solar shade',[x,y+3.05,z],[5.62,.23,4.13],0,'metal',(p,w,h,d)=>{
  for(const s of sides){
   p.box(0,-.034,s*1.74,w,.18,.26,A.metal,dark);
   p.face(5,0,-.131,s*1.74,w-.29,.076,A.gold)
  }
  for(let j=0;j<9;j++){
   p.box((j-4)*.64,.046,0,.44,.136,d,A.cedar);
   p.face(4,(j-4)*.64,.123,0,.423,d-.12,A.solar)
  }
 },beams);
 kit.radiance.add(top,[x,y+.181,z],0,5.69,4.66,4,.28,true);
 kit.member(id,'Herb trough',[x,y+.85,z-1.4],[4.55,1.37,.86],0,'wood',(p,w,h,d)=>{
  p.box(0,-.31,0,w,.75,d,A.cedar);
  p.face(4,0,.071,0,w-.06,d-.09,A.foliage);
  for(let i=0;i<6;i++)p.cylinder((i-2.5)*.733,.24,0,.29,.52+.19*Math.sin(3.65*i),A.foliage,0xbbd6ad,6,.42)
 },[floor],1,true)
}
function cooling(kit:HarbourKit,id:number,pos:Point,support:Member[]){
 const [x,y,z]=pos;
 const tank=kit.member(id,'Heat exchanger',[x,y+.925,z],[4.84,1.85,2.74],0,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.metal,blue);
  if(closeDetail)p.detail(3,()=>{
   for(const s of sides){
    p.box(1.84*s,0,1.437,.156,h-.09,.173,A.satin,dark);
    for(const t of sides){
     p.beam([s*1.84,t*.709,1.408],[s*1.84,t*.709,1.647],.124,.134,A.satin,silver);
     p.box(1.84*s,.46*t,1.608,.164,.059,.16,A.satin,copper)
    }
    p.beam([s*1.84,-.714,1.609],[s*1.84,.714,1.609],.098,.093,A.satin,silver)
   }
   for(let i=0;i<3;i++)p.box(0,-.491+i*.49,-1.406,3.81,.043,.083,A.satin,silver)
  });
  for(const a of sides){
   p.box(a*2.19,0,0,.24,h+.03,d+.09,A.metal,dark);
   p.face(a===1?1:3,a*2.426,0,0,d-.29,h-.19,A.cooling);
   p.face(a===1?0:2,0,0,a*1.376,w-.91,h-.24,A.grille);
  }
 },support);
 for(const k of sides){
  kit.member(id,'Extractor fan',[x+1.13*k,y+2.36,z],[2.19,1.02,2.19],0,'metal',p=>{
   p.cylinder(0,-.075,0,1.09,.87,A.metal,silver,12,.91);
   p.cylinder(0,.41,0,.96,.2,A.grille,dark,12);
   p.face(4,0,.514,0,1.43,1.43,A.fan);
   if(closeDetail)compressor(p,0,.514,0,.888,18);
   p.cylinder(0,.32,0,.935,.066,A.ice,light,12);
  },[tank],1,true)
 }
}
function reflector(p:Pen,sign:number){
 // Parabolic profile tilted skyward. Multiple rings preserve the curve
 // from underneath and from a flying player's view over the feed.
 const ring=(r:number,lift:number):Point[]=>Array.from({length:14},(_,i)=>{
  const a=i*Math.PI/7,u=Math.sin(a)*r,v=Math.cos(a)*r;
  return [u,.06+.73*lift-.683*v,sign*(.683*lift+.73*v)] as Point
 });
 let inner=ring(.016,0);
 for(const r of [.54,1.13,1.78]){
  const outer=ring(r,r*r*.14);
  const a=sign===1?inner:outer,b=sign===1?outer:inner;
  p.taper(a,b,A.metal,light);p.taper(b,a,A.metal,blue);
  if(r>1.5)for(let j=0;j<outer.length;j++)p.beam(outer[j],outer[(j+1)%outer.length],.067,.071,A.metal,silver);
  inner=outer;
 }
 const focus:Point=[0,1.12,1.01*sign];
 for(const i of [0,5,9])p.beam(inner[i],focus,.057,.05,A.metal,dark);
 p.box(...focus,.24,.24,.26,A.metal,copper);
 p.cylinder(0,1.28,1.01*sign,.087,.11,A.crimson,0xffffff,6)
}
function uplink(kit:HarbourKit,id:number,pos:Point,support:Member[]){
 const [x,y,z]=pos;
 const foot=kit.member(id,'Dish pedestal',[x,y+.97,z],[1.39,1.94,1.51],0,'metal',p=>{
  p.box(0,-.76,0,1.39,.42,1.51,A.stone,dark);
  p.cylinder(0,0,0,.55,1.31,A.metal,silver,8,.32);
  p.box(0,.7,0,.96,.54,1.06,A.metal,blue)
 },support);
 kit.member(id,'Microwave reflector',[x,y+2.61,z],[3.59,3.16,3.22],0,'metal',p=>{
  p.box(0,-.37,0,.32,.87,.33,A.metal,dark);
  reflector(p,id%2?1:-1)
 },[foot],1,true)
}

export function roofscape(kit:HarbourKit,buildings:Built[]){
 const groups=new Map<number,Member[]>();
 for(const m of kit.members){
  if(!groups.has(m.actor))groups.set(m.actor,[]);
  groups.get(m.actor)!.push(m);
 }
 for(const {lot,top,roof} of buildings){
  const {id,x,z}=lot,cut=lot.setback??0;
  const w=lot.w/2-cut,d=lot.d/2-cut;
  const hardware=groups.get(id)!.filter(m=>m.box.max.y>roof+.045);
  const pad=hardware.find(m=>m.role==='Emergency landing pad');
  const blocked=hardware.map(m=>m.box.clone().expandByScalar(.23));
  const at=(px:number,pz:number)=>{
   const p=new T.Vector3(px,roof,pz);
   let best=top[0],dist=Infinity;
   for(const q of top){const r=q.box.distanceToPoint(p);if(r<dist){best=q;dist=r}}
   return best
  };
  if(lot.atrium||pad){
   const r=pad?4.56:opening+.41;
   blocked.push(new T.Box3(new T.Vector3(x-r-.44,roof,z-r-.44),new T.Vector3(x+r+.44,roof+7,z+r+.44)));
   for(const i of sides)for(const j of sides){
    const px=x+i*r,pz=z+j*r;
    if(hardware.some(m=>m.box.distanceToPoint(new T.Vector3(px,roof,pz))<.31))continue;
    const owner=at(px,pz),lamp=kit.member(id,'Approach light',[px,roof+.206,pz],[.34,.412,.34],0,'metal',p=>{
     p.cylinder(0,-.082,0,.17,.248,A.metal,dark,8);
     p.cylinder(0,.103,0,.136,.17,pad?A.jade:A.gold,0xffffff,8);
     p.cylinder(0,.189,0,.136,.035,A.metal,silver,8)
    },[owner],1,true);
    kit.radiance.add(lamp,[px,roof+.032,pz],0,1.93,1.93,pad?0:4,.4,true);
   }
  }else{
   // Leave a clear touchdown area even on unmarked roofs.
   blocked.push(new T.Box3(new T.Vector3(x-1.78,roof,z-1.78),new T.Vector3(x+1.78,roof+5,z+1.78)))
  }
  const garden=['loft','hotel','civic'].includes(lot.style);
  const plant=['lab','works'].includes(lot.style);
  const a=garden?2.86:plant?2.44:1.86,b=garden?2.16:plant?1.38:1.77;
  const dx=w-a-.68,dz=d-b-.68;
  if(dx<=0||dz<=0)continue;
  const order=[[1,1],[0,1],[1,0],[-1,1],[1,-1],[-1,0],[0,-1],[-1,-1]];
  for(const [i,j] of order){
   const u=x+i*dx,v=z+j*dz;
   const box=new T.Box3(new T.Vector3(u-a,roof,v-b),new T.Vector3(u+a,roof+4.5,v+b));
   if(blocked.some(other=>box.intersectsBox(other)))continue;
   const support=[at(u,v)];
   (garden?arbor:plant?cooling:uplink)(kit,id,[u,roof,v],support);
   break;
  }
 }
}
