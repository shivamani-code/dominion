import * as T from 'three';
import type {Pen,Point} from './kit.ts';
import {Tile as A,randomUnit} from './atlas.ts';

const jade=[0x417048,0x669656,0x82a955,0x376d51,0x99b85b];
const russet=[0xb54224,0x972f2a,0xd07631,0x8d2532,0xe39043];
const silver=[0x4d8c71,0x5fa084,0x8fc49d,0x3f6a65,0x679884];

// Two-sided folded leaves. The underside stays darker even when the sun
// is low. No transparent cards, alpha sorting or extra material passes.
function leaf(p:Pen,start:Point,end:Point,width:number,bend:number,angle:number,tint:number){
 const m=start.map((a,i)=>(a+end[i])*.5) as Point;
 m[1]+=bend;
 const side:Point=[Math.cos(angle)*width,0,-Math.sin(angle)*width];
 const t=p.point(...start),tip=p.point(...end);
 const a=p.point(m[0]+side[0],m[1],m[2]+side[2]),b=p.point(m[0]-side[0],m[1],m[2]-side[2]);
 const n=new T.Triangle(new T.Vector3(...t),new T.Vector3(...a),new T.Vector3(...tip)).getNormal(new T.Vector3());
 const l=n.y>=0?a:b,r=n.y>=0?b:a;
 if(n.y<0)n.negate();
 p.batch.quad(t,l,tip,r,n.toArray(),A.blade,tint);
 p.batch.quad(r,tip,l,t,n.negate().toArray(),A.blade,0x425742)
}
export function shrub(p:Pen,w:number,h:number,d:number,index:number,slot:number){
 const seed=randomUnit(index*865+slot*721+763),type=index%5;
 const colors=type===1||type===4?russet:type===0?silver:jade;
 const root=-h*.5;
 if(type===0||type===3){
  for(const k of [-1,1]){
   const base=k*w*.17;
   for(let j=0;j<27;j++){
    const a=j*2.399963+seed()*.29,r=.17+seed()*.36;
    const height=.19*h+(1.-r)*h*.71;
    leaf(p,[base,root,0],[base+r*Math.sin(a),root+height,r*Math.cos(a)],.039+seed()*.061,
      .09+seed()*.23,a,colors[j%5])
   }
  }
  return
 }
 for(const k of [-1,0,1]){
  const x=k*w*.297;
  p.beam([x,root,0],[x+.061,root+h*.51,0],.078,.087,A.bark,0x74523f);
  for(let j=0;j<6;j++){
   const a=j*2.39996+seed()*.61,r=.13+seed()*.19;
   const mid:Point=[x+Math.sin(a)*r*.68,root+h*(.4+seed()*.31),Math.cos(a)*r];
   p.beam([x+.04,root+h*.29,0],mid,.023,.035,A.bark,0x56483e);
   const shade=colors[Math.floor(seed()*colors.length)];
   p.cylinder(...mid,.193,.187,A.foliage,type===1||type===4?0xfba170:0x81b18b,5,.136);
   for(let q=0;q<7;q++){
    const b=seed()*6.283,l=.146+seed()*.197;
    leaf(p,mid,[mid[0]+Math.sin(b)*l,mid[1]+(seed()-.18)*h*.31,mid[2]+Math.cos(b)*l],
     .065+seed()*.072,.059,b,q%2?shade:colors[q%colors.length])
   }
  }
 }
}
