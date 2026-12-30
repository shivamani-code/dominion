import * as T from 'three';

/** Real bounded asphalt failure. A seeded Voronoi mosaic defines coarse
 * polygonal source plates, joint troughs and tilted lips. Positions used by
 * both the rendered source and Rapier are displaced; narrow charcoal/ember
 * bands reveal the joint edges, but are not capsule-sized open holes. */
type Node = {x:number;z:number};
type Cut = {a:Node;b:Node;w:number;core:number};
type Plate = Node & {sink:number;tiltX:number;tiltZ:number};
export type Fracture = {x:number;z:number;radius:number;depth:number;age:number;cuts:Cut[];plates:Plate[]};
const clamp = T.MathUtils.clamp;
function noise(seed:number){let state=seed>>>0;return ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296}}
function bisect(poly:Node[],a:Node,b:Node){
 const out:Node[]=[],dx=b.x-a.x,dz=b.z-a.z,mx=(a.x+b.x)*.5,mz=(a.z+b.z)*.5;
 for(let i=0;i<poly.length;i++){
  const p=poly[i],q=poly[(i+1)%poly.length],u=(p.x-mx)*dx+(p.z-mz)*dz,v=(q.x-mx)*dx+(q.z-mz)*dz;
  if(u<=1e-8)out.push(p);
  if((u<=0)!==(v<=0)){const t=u/(u-v);out.push({x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t})}
 }
 return out;
}
export function makeFracture(x:number,z:number,radius:number,depth:number):Fracture {
 const rng=noise(Math.imul(Math.round(x*431),741103)^Math.imul(Math.round(z*431),18013)^903611);
 const phase=rng()*Math.PI*2,cuts:Cut[]=[],plates:Plate[]=[{x,z,sink:1,tiltX:.015,tiltZ:-.018}];
 // Uneven, but bounded plate size. Distinct interior blocks collapse towards
 // the strike while the outer collar has alternating downturned/upturned lips.
 const add=(count:number,r:number,offset:number)=>{
  for(let i=0;i<count;i++){
   const a=offset+Math.PI*2*i/count+(rng()-.5)*.26,f=r*(.82+.29*rng());
   const sink=f<.60?(.43+.28*rng()):(.10+.18*rng())*(i%3===0?-1:1);
   const tilt=(.10+.18*rng())/radius;
   plates.push({x:x+radius*f*Math.cos(a),z:z+radius*f*Math.sin(a),sink,tiltX:Math.cos(a+.9)*tilt,tiltZ:Math.sin(a+.9)*tilt});
  }
 };
 add(6,.40,phase);add(9,.76,phase+.31);
 const boundary=Array.from({length:36},(_,i)=>{const a=Math.PI*2*i/36;return{x:x+radius*Math.cos(a),z:z+radius*Math.sin(a)}});
 for(const [i,site] of plates.entries()){
  let poly=boundary;
  for(const [j,other] of plates.entries()){if(i!==j)poly=bisect(poly,site,other);if(!poly.length)break}
  for(let k=0;k<poly.length;k++){
   const a=poly[k],b=poly[(k+1)%poly.length],len=Math.hypot(b.x-a.x,b.z-a.z);
   if(len<.10)continue;
   // Every unique shared interior edge exactly once. Do not draw a perfect
   // circular outline or a joint beyond the original impact's radial extent.
   const mx=(a.x+b.x)*.5,mz=(a.z+b.z)*.5,ds=(mx-site.x)**2+(mz-site.z)**2;
   const neighbor=plates.findIndex((p,j)=>j!==i&&Math.abs((mx-p.x)**2+(mz-p.z)**2-ds)<1e-5);
   if(neighbor<0||neighbor<i)continue;
   const n=Math.max(1,Math.ceil(len/.58)),nx=-(b.z-a.z)/len,nz=(b.x-a.x)/len;
   let prev=a;
   for(let l=1;l<=n;l++){
    const t=l/n,kink=l===n?0:(rng()-.5)*.065;
    const end={x:a.x+(b.x-a.x)*t+nx*kink,z:a.z+(b.z-a.z)*t+nz*kink},r=Math.hypot((prev.x+end.x)*.5-x,(prev.z+end.z)*.5-z)/radius;
    const envelope=1-clamp((r-.64)/.36,0,1);
    if(envelope>.05)cuts.push({a:prev,b:end,w:(.065+.040*rng()+.048*depth)*(.45+.55*envelope),core:(.42+.53*envelope)*(.65+.35*rng())});
    prev=end;
   }
  }
 }
 return {x,z,radius,depth,age:0,cuts,plates};
}
/** Same height field is sampled into original source triangles and both
 * collision worlds. Nearest sites are coherent rigid-ish sloped slabs.
 * Joint troughs have finite width and steep, bounded slopes, not a soft bowl.
 * A short outer collar blends back to untouched source and joins exactly. */
export function fractureDrop(s:Fracture,x:number,z:number){
 const r=Math.hypot(x-s.x,z-s.z)/s.radius;if(r>=1)return 0;
 let a=s.plates[0],b=s.plates[1],d1=Infinity,d2=Infinity;
 for(const p of s.plates){
  const d=(x-p.x)**2+(z-p.z)**2;
  if(d<d1){b=a;d2=d1;a=p;d1=d}else if(d<d2){b=p;d2=d;}
 }
 const siteDistance=Math.hypot(a.x-b.x,a.z-b.z);
 const edge=(d2-d1)/(Math.max(.01,siteDistance)*2);
 const value=(p:Plate)=>p.sink+p.tiltX*(x-p.x)+p.tiltZ*(z-p.z);
 const blend=clamp(edge/.27,0,1),j=1-blend*blend*(3-2*blend);
 const own=value(a),other=value(b);
 // Offset, sloped polygon faces with an actual collapsed 0.11–0.22m
 // joint. On the raised edge the slab is attached but breaks the silhouette.
 const height=own+(Math.max(own,other)-own)*j*.78+j*.16;
 const rim=clamp((1-r)/.25,0,1),falloff=rim*rim*(3-2*rim);
 return clamp(height*s.depth,-.24,1.35)*falloff;
}
type V={x:number;y:number;z:number;u:number;v:number};
function cutAxis(poly:V[],axis:'u'|'v',limit:number,sign:number){
 const out:V[]=[];if(!poly.length)return out;
 for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],l=(a[axis]-limit)*sign,r=(b[axis]-limit)*sign;
  if(l>=-1e-8)out.push(a);if((l>=0)===(r>=0)||Math.abs(l-r)<1e-12)continue;
  const t=l/(l-r);out.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,u:a.u+(b.u-a.u)*t,v:a.v+(b.v-a.v)*t});
 }return out;
}
type Face={p:T.BufferAttribute|T.InterleavedBufferAttribute;a:number;b:number;c:number};
const bin=(x:number,z:number)=>Math.floor(x)*10000+Math.floor(z);
/** Each narrow band is clipped in 2D against the actual deformed source
 * triangles, preserving source Y by barycentric interpolation across slopes,
 * markings, holes and borders. No broad coplanar decal or guessed ground Y.
 * One visible draw call for every open scar in the authored street patch. */
export function createStreetScars(parent:T.Object3D,meshes:T.Mesh[]){
 const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
 material.name='Fracture / interior rock and transient thermal core';
 const mesh=new T.Mesh(new T.BufferGeometry(),material);
 mesh.name='Source-bound street fissures / mutable visual detail';mesh.userData.visualOnly=true;
 mesh.visible=false;mesh.raycast=()=>{};mesh.renderOrder=2;parent.add(mesh);
 const bins=new Map<number,Face[]>();
 for(const m of meshes){const p=m.geometry.getAttribute('position'),ix=m.geometry.index!;
  for(let j=0;j<ix.count;j+=3){const a=ix.getX(j),b=ix.getX(j+1),c=ix.getX(j+2),f={p,a,b,c};
   const xs=[p.getX(a),p.getX(b),p.getX(c)],zs=[p.getZ(a),p.getZ(b),p.getZ(c)];
   for(let u=Math.floor(Math.min(...xs));u<=Math.floor(Math.max(...xs));u++)for(let v=Math.floor(Math.min(...zs));v<=Math.floor(Math.max(...zs));v++){
    const k=bin(u,v);if(!bins.has(k))bins.set(k,[]);bins.get(k)!.push(f)}
  }
 }
 let fades=0,tracked:Fracture[]=[],heat=new Float32Array(0),owner=new Uint8Array(0),frames=0,dirty=false;
 const heatAt=(age:number)=>age>=4.0?0:Math.exp(-age*1.25)*Math.min(1,(4-age)/.65);
 let maxHeat=0;
 function recolor(){
  const attr=mesh.geometry.getAttribute('color') as T.BufferAttribute;
  if(!attr)return;
  const hs=tracked.map(s=>heatAt(s.age));maxHeat=0;
  for(const h of hs)maxHeat=Math.max(maxHeat,h);
  for(let n=0;n<heat.length;n++){const w=heat[n],h=w*hs[owner[n]];
   // These are linear-light values. Only thin cores are incandescent.
   attr.setXYZ(n,.010+.012*(1-w)+h*2.25,.007+.009*(1-w)+h*h*.26,.006+.006*(1-w)+h*h*h*.033);
  }
  attr.needsUpdate=true;fades++;dirty=maxHeat>0;
 }
 function rebuild(strokes:Fracture[]){
  tracked=strokes.slice();const pos:number[]=[],strength:number[]=[],own:number[]=[];
  for(const [si,s] of tracked.entries())for(const cut of s.cuts){
   const dx=cut.b.x-cut.a.x,dz=cut.b.z-cut.a.z,len=Math.hypot(dx,dz);if(len<.001)continue;
   const nx=-dz/len,nz=dx/len,pad=cut.w+.005;
   const faces=new Set<Face>();
   for(let x=Math.floor(Math.min(cut.a.x,cut.b.x)-pad);x<=Math.floor(Math.max(cut.a.x,cut.b.x)+pad);x++)for(let z=Math.floor(Math.min(cut.a.z,cut.b.z)-pad);z<=Math.floor(Math.max(cut.a.z,cut.b.z)+pad);z++)for(const f of bins.get(bin(x,z))??[])faces.add(f);
   for(const f of faces){
    const tri=[f.a,f.b,f.c].map(i=>{const x=f.p.getX(i),z=f.p.getZ(i),rx=x-cut.a.x,rz=z-cut.a.z;return{x,y:f.p.getY(i),z,u:(rx*dx+rz*dz)/(len*len),v:(rx*nx+rz*nz)/cut.w}});
    let band=cutAxis(cutAxis(cutAxis(cutAxis(tri,'u',0,1),'u',1,-1),'v',-1,1),'v',1,-1);
    // Interleaved bands have a dark chipped flange and a thin broken red core.
    for(const [lo,hi] of [[-1,-.36],[-.36,0],[0,.36],[.36,1]]){
     const poly=cutAxis(cutAxis(band,'v',lo,1),'v',hi,-1);
     for(let j=1;j<poly.length-1;j++){
      const a=poly[0],b=poly[j],c=poly[j+1];if(Math.abs((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x))<1e-8)continue;
      for(const v of [a,b,c]){pos.push(v.x,v.y+.0025,v.z);strength.push(cut.core*Math.max(0,1-Math.abs(v.v)/.36)*(.67+.33*v.u));own.push(si)}
     }
    }
   }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.BufferAttribute(new Float32Array(pos.length),3).setUsage(T.DynamicDrawUsage));
  if(pos.length){g.computeBoundingBox();g.computeBoundingSphere()}
  mesh.geometry.dispose();mesh.geometry=g;mesh.visible=pos.length>0;heat=new Float32Array(strength);owner=new Uint8Array(own);
  frames=0;dirty=true;recolor();
 }
 function advance(dt:number){
  if(!dirty||!Number.isFinite(dt)||dt<=0)return;
  for(const s of tracked)s.age=Math.min(4,s.age+dt);
  frames+=dt;if(frames<1/18&&tracked.some(s=>s.age<4))return;frames=0;recolor();
 }
 return {mesh,rebuild,advance,stats:()=>({strokes:tracked.length,plates:tracked.reduce((n,s)=>n+s.plates.length,0),branches:tracked.reduce((n,s)=>n+s.cuts.length,0),triangles:heat.length/3,peakHeat:maxHeat,updates:fades})};
}
