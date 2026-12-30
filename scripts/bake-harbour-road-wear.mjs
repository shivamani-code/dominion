import {readFileSync,writeFileSync} from 'node:fs';
import {crc32,deflateSync} from 'node:zlib';
import {Vector3,Matrix4,Quaternion} from 'three';
// Run from project root. World XZ metres, 4 texels/m. RGB = wear, curb, signed utility distance.
const folder='public/assets/environment-town10/',g=JSON.parse(readFileSync(folder+'town10-v6.gltf')),bin=readFileSync(folder+g.buffers[0].uri);
const size=1024,stride=size*3+1,data=Buffer.alloc(stride*size);
for(let i=0;i<size;i++)for(let j=0;j<size;j++)data[i*stride+3+j*3]=128;
function stamp(x,z,c,r,strength=1){
 const u=(x+150)*4-.5,v=(z+122)*4-.5,R=r*4;
 for(let y=Math.max(0,Math.ceil(v-R));y<=Math.min(size-1,v+R);y++)
 for(let a=Math.max(0,Math.ceil(u-R));a<=Math.min(size-1,u+R);a++){
  const t=1-Math.hypot(a-u,y-v)/R;if(t<=0)continue;
  const i=y*stride+1+3*a+c;
  if(c===2){if(Math.abs(data[i]-128)<127*t)data[i]=128+Math.round(127*t*strength)}
  else data[i]=Math.max(data[i],Math.round(255*strength*t*t*(3-2*t)));
 }
}
const drains=[];
for(const n of g.nodes)for(const p of g.meshes[n.mesh]?.primitives??[]){
 if(g.materials[p.material]?.name!=='MI_dirtyCurb')continue;
 const mat=new Matrix4().compose(new Vector3(...n.translation),new Quaternion(...n.rotation),new Vector3(...n.scale));
 const view=k=>{const a=g.accessors[k],b=g.bufferViews[a.bufferView];return [a,(a.byteOffset||0)+(b.byteOffset||0),b.byteStride]};
 const [a,o,s]=view(p.attributes.POSITION),[idx,j]=view(p.indices);
 const pts=Array.from({length:a.count},(_,i)=>new Vector3(...[0,4,8].map(d=>bin.readFloatLE(o+i*(s||12)+d))).applyMatrix4(mat));
 const id=i=>idx.componentType===5123?bin.readUInt16LE(j+2*i):bin.readUInt32LE(j+4*i);
 for(let i=0;i<idx.count;i++){
  const u=id(i),v=id(i%3===2?i-2:i+1);if(u>=v)continue;
  const A=pts[u],B=pts[v],len=A.distanceTo(B);
  for(let k=0;k<=len;k+=.18){
   const t=k/Math.max(.001,len),x=A.x+(B.x-A.x)*t,z=-A.y-(B.y-A.y)*t;
   stamp(x,z,1,1.35);
   if(len>1&&Math.min(Math.abs(B.x-A.x),Math.abs(B.y-A.y))<.01&&drains.every(([a,b])=>Math.hypot(a-x,b-z)>21)){
    drains.push([x,z]);stamp(x,z,2,1.3,-1);
   }
  }
 }
}
for(const {points} of JSON.parse(readFileSync('src/assets/town10-traffic-routes.json'))){
 for(let i=1;i<points.length;i++){
  const [x,z]=points[i-1],dx=points[i][0]-x,dz=points[i][1]-z,L=Math.hypot(dx,dz);
  if(L<.01||L>3)continue;
  if(i%103===47)stamp(x,z,2,1);
  for(let t=0;t<1;t+=.12/L)for(const side of [-1,1]){
   const d=side*.79+.063*Math.sin(i*.094);
   stamp(x+t*dx+d*dz/L,z+t*dz-d*dx/L,0,.43,.45+.14*Math.cos(i*.046)+(i%173<13?.38:0));
  }
 }
}
const word=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
const chunk=(name,body)=>{const b=Buffer.concat([Buffer.from(name),body]);return Buffer.concat([word(body.length),b,word(crc32(b))])};
writeFileSync('src/harbour/road-wear.png',Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([word(size),word(size),Buffer.from([8,2,0,0,0])])),chunk('IDAT',deflateSync(data)),chunk('IEND',Buffer.alloc(0))]));
console.log(drains.length);
