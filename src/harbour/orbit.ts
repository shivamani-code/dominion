import * as T from 'three';
import {Batch,Pen,type HarbourKit,type Point} from './kit.ts';
import {Tile as A,randomUnit} from './atlas.ts';
import type {Quality} from '../lighting.ts';

const china=0xe2e4da,rim=0xaec5ca,iron=0x283848,graphite=0x152738,bronze=0xb98546;
const tau=Math.PI*2;
const radial=(r:number,y:number,a:number,x=0,z=0):Point=>[x+Math.sin(a)*r,y,z+Math.cos(a)*r];
const ring=(x:number,y:number,z:number,w:number,d:number,rot:number,n=16)=>{
 const points:Point[]=[];
 for(let i=0;i<n;i++){
  const angle=tau*i/n;
  const u=w*Math.sin(angle),v=d*Math.cos(angle);
  points.push([x+u*Math.cos(rot)+v*Math.sin(rot),y,z+v*Math.cos(rot)-u*Math.sin(rot)]);
 }
 return points;
};
// A folded ceramic shell encloses two independently tapered volumes. The
// terraces tie them together and leave genuine sky visible between them.
function spire(p:Pen,height:number,angle:number,style:number){
 const tower=style%3,light=[A.ice,A.gold,A.jade][tower];
 const rng=randomUnit(9031+style),metal=tower===1?bronze:rim;
 const side=[Math.cos(angle),-Math.sin(angle)];
 function collar(y:number,r:number,h:number,skin:number,color:number){
  const profile=(u:number,k:number)=>ring(0,u,0,r*k,r*k*.83,angle,24);
  const a=profile(y,1),b=profile(y+h,.967);
  p.taper(a,b,skin,color);p.taper(b,profile(y+h,.01),A.roof,iron);
  p.taper(profile(y,.01),a,A.metal,graphite);
 }
 collar(-5,25,9,A.stone,iron);
 collar(4,20,14,A.office,steelBlue);
 collar(17,22,2,A.metal,china);
 collar(19,21,.43,light,0xffffff);
 const floors=Math.round(height/24);
 for(const k of [-1,1]){
  const top=height*(k===1?1:tower===1?.7:.87);
  const columns=(v:number,scale=1)=>{
   const curve=Math.sin(v*Math.PI);
   const offset=(9+curve*(tower===0?8:4)+v*1.24)*k;
   const rad=(9.35-3.8*v+Math.sin(v*tau)*1.2)*scale;
   return ring(side[0]*offset,19.4+(top-19.4)*v,side[1]*offset,rad,rad*(1.37+.26*curve),angle+.37*v*k)
  };
  for(let i=0;i<floors;i++){
   const a=i/floors,b=(i+1)/floors,low=columns(a),high=columns(b);
   p.taper(low,high,A.skyline+(i+style)%4,tower===1?0xbbb4ad:0x93c0ce);
   const ledge=i%3===1,extra=ledge?1.22:1.063;
   const m=columns(b-.091/floors,extra),n=columns(b,extra);
   p.taper(columns(b-.091/floors),m,A.metal,iron);
   p.taper(m,n,A.metal,ledge?china:metal);p.taper(n,high,ledge?A.foliage:A.metal,ledge?0x83bc8c:steelBlue);
   if(ledge||i===floors-1)p.taper(columns(b-.029/floors,extra+.01),columns(b,extra+.01),light,0xffffff);
   for(const s of [0,3,5,8,11,13]){
    p.beam(low[s],high[s],s===0||s===8?1.28:.64,s===0||s===8?1.78:.69,A.metal,china);
   }
   if(ledge)for(let j=0;j<6;j++){
    const t=n[(j*3+style)%16];p.cylinder(t[0]*.99,t[1]+1,t[2]*.99,1.1+rng(),2.1,A.foliage,0x76a78a,5,.64)
   }
  }
  const crown=columns(1),middle=crown[0].map((v,i)=>(v+crown[8][i])*.5) as Point;
  p.taper(crown,ring(middle[0],top+.45,middle[2],.16,.18,0),A.roof,iron);
  for(const t of [1,2,3,4,5,6,7]){
   const pole=crown[t];
   p.beam(pole,[pole[0]*.86,top+2.81+Math.sin(t*.391)*height*.06,pole[2]*.86],.79,1.31,A.metal,china)
  }
  p.cylinder(middle[0],top+11,middle[2],.53,22,A.metal,rim,8,.13);
  p.cylinder(middle[0],top+22,middle[2],.38,1.24,A.crimson,0xffffff,6);
 }
 const band=height*(tower===1?.59:.73);
 collar(band,21,3.4,A.grille,iron);collar(band+3.41,21.2,.46,light,0xffffff);
 if(tower===0){
  // Radial outriggers hold a thin tilted observation ring.
  const loop=(j:number):Point=>radial(32,band+5+Math.cos(tau*j/40+angle)*8,tau*j/40);
  for(let i=0;i<40;i++){
   const a=loop(i),b=loop(i+1);
   p.beam(a,b,2.27,3.22,A.metal,china);
   p.beam([a[0],a[1]+1.21,a[2]],[b[0],b[1]+1.21,b[2]],.34,3.44,light);
   if(i%5===0)p.beam(radial(18,band+.73,tau*i/40),a,1.32,1.45,A.metal,metal)
  }
 }
}
const steelBlue=0x637f92;
// The loop occupies the sea outside the original player envelope.
// Parametric sweep, with the same centreline for rails and vehicles.
function guide(t:number,offset=0,y=0):Point{
 const a=t*tau,s=Math.sin(a),c=Math.cos(a);
 const r=1/Math.pow(s*s*s*s+c*c*c*c,.25);
 return [-7+(226+offset)*s*r,55+8*Math.sin(3*a+.46)+5*Math.cos(5*a)+y,-6+(229+offset)*c*r];
}
function network(kit:HarbourKit){
 const n=216;
 for(let j=0;j<n;j++){
  const f=(a:number,o:number,y:number)=>guide((j+a)/n,o,y);
  const anchor=f(0,0,0),p=kit.pen(anchor,0,true);
  const v=(a:number,o:number,y:number):Point=>{
   const b=f(a,o,y);return [b[0]-anchor[0],b[1]-anchor[1],b[2]-anchor[2]];
  };
  p.beam(v(0,0,0),v(1,0,0),2.78,9.4,A.metal,steelBlue);
  p.beam(v(0,0,-1.59),v(1,0,-1.59),1.5,4.13,A.grille,iron);
  for(const k of [-1,1]){
   p.beam(v(0,4.58*k,.52),v(1,4.58*k,.52),2.46,.76,A.metal,china);
   p.beam(v(0,5.02*k,.45),v(1,5.02*k,.45),.32,.27,j%9===0?A.gold:A.ice);
   p.beam(v(0,k*2.19,1.52),v(1,k*2.19,1.52),.33,2.9,A.rail,iron)
  }
  if(j%9!==0)continue;
  const h=anchor[1]+4;
  p.cylinder(0,-h*.5-1.8,0,2.89,h-4,A.stone,china,10,1.34);
  p.cylinder(0,2.1-h,0,6.6,8.7,A.metal,iron,12,4.25);
  p.cylinder(0,6.65-h,0,4.51,.45,A.gold,china,12);
  for(const k of [-1,1]){
   p.beam([0,-19,0],v(k*1.14,0,-1.56),1.46,1.93,A.metal,china);
   p.beam([0,-9,0],v(0,k*4.2,-.97),1.04,1.41,A.metal,bronze)
  }
  p.cylinder(0,-1.91,0,3.74,1.71,A.metal,iron,8);
  if(j%27===0){
   p.cylinder(0,-5.36,0,7.45,3.12,A.office+2,steelBlue,12);
   p.cylinder(0,-3.73,0,7.68,.59,A.metal,lightCeramic,12)
  }
 }
}
const lightCeramic=0xe2ddca;
// Body axes are local +Z forward, so a heading can be sampled from
// the track tangent without reorienting any imported model.
function coach(p:Pen,aircraft:boolean){
 const w=aircraft?1.13:1.42,h=aircraft?.76:1.28,l=aircraft?3.46:5.08;
 const section=(y:number,r:number,front:number):Point[]=>[
  [-w*r,y,-l*.71],[-.58*w*r,y,-l],[w*r*.58,y,-l],[w*r,y,-l*.71],
  [w*r,y,.61*l],[.65*w*r,y,front*l],[-.65*w*r,y,front*l],[-w*r,y,.61*l]
 ].reverse() as Point[];
 const a=section(-h,.64,.7),b=section(-.42*h,1,1),c=section(h*.48,.95,.79),d=section(h,.67,.56);
 p.taper(a,b,A.metal,iron);p.taper(b,c,A.skylight,0x3a6476);p.taper(c,d,A.metal,china);
 p.taper(d,d.map(():Point=>[0,h,0]),A.metal,rim);
 p.taper(a.map(():Point=>[0,-h,0]),a,A.metal,graphite);
 for(const k of [-1,1]){
  p.box(w*k,-.33*h,0,.091,.132,l*1.32,A.jade);
  p.box(w*.43*k,-.36*h,l*.96,.43,.13,.23,A.white);
  p.box(w*.43*k,-.49*h,-l,.57,.18,.11,A.crimson);
  for(let i=0;i<4;i++)p.box(w*.977*k,0,(i-1.5)*l*.32,.075,h,.08,A.metal,steelBlue);
  if(aircraft){
   p.beam([k*.76,.21,-.68],[2.54*k,.51,-2.37],.23,1.17,A.metal,china);
   p.box(2.34*k,.53,-2.23,.27,.36,2.51,A.metal,steelBlue);
   p.beam([2.34*k,.58,-2.31],[k*2.84,1.43,-3.33],.128,.46,A.metal,china);
   p.box(k*2.34,.51,-3.51,.22,.22,.44,A.ice)
  }
 }
}
function fleet(kit:HarbourKit,aircraft:boolean,count:number){
 const batch=new Batch(aircraft?'Stratospheric tenders':'Outer loop carriages',true),holder=new T.Group();
 coach(new Pen(batch,[0,0,0],0),aircraft);batch.finish(holder,kit.atlas.surface);
 const mesh=new T.InstancedMesh(batch.geometry,kit.atlas.surface,count);
 mesh.name=batch.name;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
 kit.root.add(mesh);return mesh;
}
export function futureCoast(kit:HarbourKit){
 const towers=[
  [-259,-191,236,.34],[-115,-273,287,.76],[59,-281,173,-.38],[207,-273,359,.2],
  [273,-103,214,.73],[275,115,304,.26],[203,269,192,-.35],
  [0,324,297,.65],[-188,271,249,-.34],[-267,164,302,.81]
 ];
 for(const [i,[x,z,h,a]] of towers.entries())spire(kit.pen([x,0,z],0,true),h,a,i);
 network(kit);
 // Convert metres travelled to curve parameter so the trains do not
 // bunch up or stretch when the line bends round a headland.
 const rail=(direction:number)=>{
  const count=864,dist=[0];
  const sample=(t:number)=>guide(t,direction*2.22,3.06);
  for(let i=1;i<=count;i++){
   const a=sample((i-1)/count),b=sample(i/count);
   dist.push(dist[i-1]+Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]))
  }
  return (m:number)=>{
   const total=dist[count],s=(m%total+total)%total;
   let lo=0,hi=count;
   while(hi-lo>1){const mid=(lo+hi)>>1;if(dist[mid]>s)hi=mid;else lo=mid}
   return sample((lo+(s-dist[lo])/(dist[hi]-dist[lo]))/count)
  }
 };
 const inward=rail(-1),outward=rail(1);
 const coaches=fleet(kit,false,20),jets=fleet(kit,true,18);
 const object=new T.Object3D(),ahead=new T.Vector3(),up=new T.Vector3(0,1,0);
 const route=(t:number,i:number):Point=>{
  const a=t*tau,r=212+i%4*12;
  return [r*Math.sin(a),210+i%5*17+11*Math.cos(a*2),r*Math.cos(a)]
 };
 const put=(mesh:T.InstancedMesh,i:number,a:Point,b:Point,size:number,roll=0)=>{
  object.position.set(...a);object.up.copy(up);object.lookAt(ahead.set(...b));object.rotateZ(roll);
  object.scale.setScalar(size);object.updateMatrix();mesh.setMatrixAt(i,object.matrix);
 };
 let seconds=0,previous=-1;
 function update(dt:number,quality:Quality){
  seconds+=dt;
  if(seconds===previous)return;
  previous=seconds;
  for(let j=0;j<5;j++){
   const dir=j%2?1:-1,t=j*328+seconds*36.1*dir,path=dir<0?inward:outward;
   for(let i=0;i<4;i++){
    const k=t-i*dir*10.21;
    put(coaches,j*4+i,path(k),path(k+dir*.18),.986)
   }
  }
  jets.count=quality==='low'?8:18;
  for(let i=0;i<jets.count;i++){
   const dir=i%3?1:-1,t=i*.618034+seconds*(.016+.0021*(i%6))*dir;
   put(jets,i,route(t,i),route(t+dir*.001,i),1.07+i%3*.24,dir*.118*Math.sin(t*tau*2))
  }
  jets.instanceMatrix.needsUpdate=true;coaches.instanceMatrix.needsUpdate=true
 }
 update(0,'medium');
 return update
}
