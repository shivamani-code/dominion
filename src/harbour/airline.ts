import * as T from 'three';
import {Batch,Pen,type HarbourKit,type Point} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {bronze,nickel,steel,blueblack,coal,pair,face} from './sections.ts';

// A harbour commuter with a pressurised cabin, daylight strip, swept
// stabilisers and four recessed lift fans. Local +Z points at the nose.
// Windows, undertray, nacelles and navigation lights share one draw.
function commuter(p:Pen){
 const enamel=0xd2d1c8,teal=0x30535c,glass=0x435760;
 const sections=[
  // tail -> nose, half beam, height, vertical offset
  [-10.35,.56,.45,.769],[-8.921,1.314,.991,.398],[-6.41,1.923,1.538,.186],
  [-3.23,2.071,1.644,.109],[1.69,2.044,1.697,.104],[5.45,1.923,1.507,.053],
  [7.448,1.546,1.134,-.094],[8.936,.763,.591,-.478],[9.186,.281,.286,-.499]
 ];
 const body=(i:number,t:number):Point=>{
  const [z,w,h,y]=sections[i],theta=2*Math.PI*t/16;
  const shape=(a:number)=>Math.sign(a)*Math.abs(a)**.705;
  return [shape(Math.sin(theta))*w,y+shape(Math.cos(theta))*h,z]
 };
 for(let i=0;i<sections.length-1;i++){
  for(let j=0;j<16;j++){
   const k=j%16<=7?j:15-j;
   const windshield=i>=5&&i<7&&k<4;
   const window=i>0&&i<5&&k===3;
   const skin=windshield||window?glass:k===4?teal:k>5?blueblack:i<1?steel:enamel;
   face(p,body(i,j),body(i+1,j),body(i+1,j+1),body(i,j+1),windshield||window?A.vision:A.satin,skin);
   if(window){
    const q=(s:number,t:number):Point=>{
     const a=body(i,j+t),b=body(i+1,j+t);
     return [a[0]+(b[0]-a[0])*s+(j>7?-.025:.025),a[1]+(b[1]-a[1])*s,a[2]+(b[2]-a[2])*s]
    };
    for(const l of [.19,.53,.87]){
     face(p,q(l-.117,.371),q(l+.117,.371),q(l+.117,.653),q(l-.117,.653),i%2?A.gold:A.white,0xb2c8cd);
     p.beam(q(l-.144,.04),q(l-.144,.978),.06,.06,A.satin,nickel)
    }
   }
  }
 }
 for(const i of [0,8]){
  const q:Point=[0,sections[i][3],sections[i][0]];
  for(let t=0;t<16;t++){
   const a=body(i,t),b=body(i,t+1);
   face(p,i?b:a,i?a:b,q,q,A.satin,i?nickel:coal)
  }
 }
 for(const s of pair){
  const nose=(i:number)=>body(i,s>0?4:12);
  for(let i=5;i<7;i++)p.beam(nose(i),nose(i+1),.091,.086,A.satin,nickel);
  p.beam(body(6,s>0?5:11),body(7,s>0?5:11),.134,.106,A.white);
  // Canted tailplane with a separate rudder and a fine leading edge.
  const lobe=(offset:number):Point[]=>[
   [s*(.91+offset),.668,-8.851],[s*(2.28+offset),3.76,-10.97],
   [s*(2.34+offset),3.77,-9.61],[s*(1.29+offset),.72,-5.32]
  ];
  const outer=lobe(.135),inner=lobe(-.127);
  p.taper(s>0?inner:outer,s>0?outer:inner,A.satin,steel);
  if(s>0){inner.reverse()}else outer.reverse();
  face(p,outer[0],outer[1],outer[2],outer[3],A.satin,teal);
  face(p,inner[0],inner[1],inner[2],inner[3],A.satin,nickel);
  const q=lobe(.14);
  p.beam(q[1],q[2],.128,.189,s<0?A.crimson:A.jade);
  p.beam(q[3],q[2],.123,.14,A.satin,nickel);
  const wing=(dy:number):Point[]=>[
   [1.59*s,.456+dy,4.208],[5.75*s,.611+dy,2.126],[6.71*s,.658+dy,-5.459],
   [5.81*s,.585+dy,-6.11],[1.42*s,.158+dy,-5.91]
  ];
  const above=wing(.17),below=wing(-.157);
  if(s<0){above.reverse();below.reverse()}
  p.taper(below,above,A.satin,blueblack);
  for(let j=1;j<4;j++){
   face(p,above[0],above[j],above[j+1],above[j+1],A.satin,enamel);
   face(p,below[0],below[j+1],below[j],below[j],A.satin,steel)
  }
  p.beam([2.26*s,.679,3.841],[5.266*s,.836,2.317],.082,.107,A.satin,bronze);
  p.beam([2.19*s,.262,-5.89],[5.951*s,.65,-5.89],.108,.123,A.satin,coal);
  for(const k of pair){
   const z=k>0?2.022:-4.51,x=(k>0?4.51:5.631)*s;
   p.cylinder(x,.168,z,1.067,.825,A.satin,coal,12,1.452);
   p.cylinder(x,.711,z,1.468,.401,A.satin,enamel,14,1.331);
   p.cylinder(x,.926,z,1.171,.106,A.slat,blueblack,14);
   p.face(4,x,.989,z,1.647,1.648,A.fan,0x9ba2a2);
   p.cylinder(x,-.268,z,1.016,.113,A.satin,steel,12,.994);
   p.cylinder(x,-.359,z,.854,.083,A.ice,0xa7c9d1,12);
   p.cylinder(x,-.414,z,.713,.045,A.slat,coal,12);
   p.box(x+s*1.423,.635,z,.12,.162,.433,s<0?A.crimson:A.jade)
  }
 }
}
export function airLine(kit:HarbourKit){
 const batch=new Batch('Harbour / intercity air service',true);
 commuter(new Pen(batch,[0,0,0],0));
 // One fixed mesh, three scheduled flights. They pass along separated
 // offshore corridors outside the playable shoreline and flight limits.
 const holder=new T.Group();
 batch.finish(holder,kit.atlas.surface);
 const fleet=new T.InstancedMesh(batch.geometry,kit.atlas.surface,3);
 fleet.name=batch.name;fleet.frustumCulled=false;
 fleet.instanceMatrix.setUsage(T.DynamicDrawUsage);
 kit.root.add(fleet);
 const dummy=new T.Object3D(),axis=new T.Vector3(),ahead=new T.Vector3(),current=new T.Vector3();
 let time=0;
 function route(out:T.Vector3,a:number,fast:boolean){
  const radius=(fast?283:267)+3.95*Math.cos(a*3-.23);
  const height=(fast?118:64)+13*Math.sin(a*2+.77)+6.7*Math.cos(a*3);
  return out.set(radius*Math.sin(a),height,radius*Math.cos(a))
 }
 function update(dt:number){
  time+=Math.max(0,Math.min(.11,dt));
  for(let i=0;i<3;i++){
   const fast=i===2,speed=fast?-.104:.082;
   const t=(i===0?2.61:i===1?-.73:1.361)+time*speed;
   route(current,t,fast);route(ahead,t+.087*speed,fast);
   axis.subVectors(ahead,current).normalize();
   dummy.position.copy(current);
   dummy.rotation.set(-Math.asin(axis.y),Math.atan2(axis.x,axis.z),speed*1.56+.041*Math.sin(t*3),'YXZ');
   dummy.scale.setScalar(fast?1.01:.884);
   dummy.updateMatrix();fleet.setMatrixAt(i,dummy.matrix)
  }
  fleet.instanceMatrix.needsUpdate=true
 }
 update(0);return update
}

