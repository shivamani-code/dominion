import type {HarbourKit,Member,Draw} from './kit.ts';
import {Tile as A} from './atlas.ts';

// A through-flight route is a real opening. No additional collider, render
// cutout or movement rule is required. All coordinates use the same vertical
// axis across floor setbacks and changes in the structural module count.
export const opening=2.4;
type Cell={l:number,r:number,n:number,s:number};
const contacts=(a:Cell,p:Member)=>
 p.box.max.x>=a.l-.01&&p.box.min.x<=a.r+.01&&p.box.max.z>=a.n-.01&&p.box.min.z<=a.s+.01;
const distance=(a:Cell,p:Member)=>Math.hypot(Math.max(0,p.box.min.x-a.r,a.l-p.box.max.x),Math.max(0,p.box.min.z-a.s,a.n-p.box.max.z));
const near=(a:number,b:number)=>Math.abs(a-b)<.004;
export function rimDeck(kit:HarbourKit,id:number,x:number,z:number,u:number,y:number,v:number,
 dx:number,h:number,dz:number,roof:boolean,draw:Draw,holders:Member[],deck:Member[]){
 const l=u-dx/2,r=u+dx/2,n=v-dz/2,s=v+dz/2;
 const a=Math.max(l,x-opening),b=Math.min(r,x+opening),c=Math.max(n,z-opening),d=Math.min(s,z+opening);
 if(b-a<.001||d-c<.001)return false;
 const cells:Cell[]=[{l,r:a,n,s},{l:b,r,n,s},{l:a,r:b,n,s:c},{l:a,r:b,n:d,s}];
 const fragments=cells.filter(q=>q.r-q.l>.015&&q.s-q.n>.015);
 const bed=fragments.map(q=>holders.filter(p=>contacts(q,p)));
 const made:Member[]=[];
 // Attach the directly supported strips first. A remaining short lip can
 // transfer weight laterally only to a strip with a proven bearing.
 for(let pass=0;pass<=fragments.length;pass++)for(let i=0;i<fragments.length;i++){
  if(made[i])continue;
  const q=fragments[i];
  let supports=bed[i];
  if(!supports.length){
   if(!pass)continue;
   supports=made.filter(m=>contacts(q,m));
   if(!supports.length){
    if(pass<fragments.length)continue;
    supports=holders.slice().sort((m,p)=>distance(q,m)-distance(q,p)).slice(0,1);
   }
  }
  const cx=(q.l+q.r)/2,cz=(q.n+q.s)/2;
  const section=kit.member(id,roof?'Roof slab':'Floor slab',[cx,y,cz],[q.r-q.l,h,q.s-q.n],0,'concrete',(p,w,h,length)=>{
   draw(p,w,h,length);
   for(const sign of [-1,1]){
    const edgeX=sign===1?q.l:q.r,edgeZ=sign===1?q.n:q.s;
    const x0=Math.max(q.l,x-opening),x1=Math.min(q.r,x+opening);
    const z0=Math.max(q.n,z-opening),z1=Math.min(q.s,z+opening);
    const light=roof?A.gold:A.jade;
    if(near(edgeX,x+sign*opening)&&z1-z0>.01){
     const t=(z0+z1)/2-cz;
     p.face(sign===1?3:1,edgeX-cx-sign*.005,0,t,z1-z0,h*.75,A.hazard);
     for(const k of [-1,1])p.face(k>0?4:5,edgeX-cx+sign*.13,k*(h/2+.01),t,.108,z1-z0,light);
    }
    if(near(edgeZ,z+sign*opening)&&x1-x0>.01){
     const t=(x0+x1)/2-cx;
     p.face(sign===1?2:0,t,0,edgeZ-cz-sign*.005,x1-x0,h*.75,A.hazard);
     for(const k of [-1,1])p.face(k>0?4:5,t,k*(h/2+.01),edgeZ-cz+sign*.13,x1-x0,.108,light);
    }
   }
  },supports,Math.max(1,Math.ceil(supports.length*.5)));
  made[i]=section;deck.push(section)
 }
 return true
}
