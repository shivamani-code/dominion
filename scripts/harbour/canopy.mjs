// Optional offline asset step. Never changes the supplied glTF. Only the
// index lists are stored. Runtime meshes borrow the exact source vertices.
import {MeshoptSimplifier as opt} from 'meshoptimizer';
import fs from 'node:fs';
const dir='public/assets/environment-town10/';
const {meshes,nodes,materials,accessors,bufferViews,buffers}=JSON.parse(fs.readFileSync(dir+'town10-v6.gltf'));
const data=fs.readFileSync(dir+buffers[0].uri);
function array(i,n){
 const a=accessors[i],b=bufferViews[a.bufferView],T=({5123:Uint16Array,5126:Float32Array,5125:Uint32Array})[a.componentType];
 if(b.byteStride||!T)throw Error('Unexpected interleaved mesh');
 return new T(data.buffer,data.byteOffset+(a.byteOffset||0)+(b.byteOffset||0),a.count*n);
}
await opt.ready;
const foliage=meshes[nodes.find(n=>/^SOURCE_FOLIAGE_SM_Aporosa/i.test(n.name)).mesh];
const tables=[Uint32Array.of(0x48435231,foliage.primitives.length)];
for(const m of foliage.primitives){
 const index=array(m.indices,1),pos=array(m.attributes.POSITION,3),uv=array(m.attributes.TEXCOORD_0,2);
 const leaf=materials[m.material].name.includes('leaves');
 let signature=0;
 for(const i of index)signature=Math.imul(signature^i,16777619)>>>0;
 const record=[pos.length/3,index.length,signature];
 const arrays=[];
 for(const r of [0,1]){
  const weight=leaf?.018:.007;
  const [ix,err]=opt.simplifyWithAttributes(Uint32Array.from(index),pos,3,uv,2,[weight,weight],null,
   Math.floor(index.length*(leaf?(r?.32:.62):(r?.068:.22))/3)*3,r?.0095:.0036,leaf?['Prune']:['Prune','Permissive']);
  if(ix.some(i=>i>=65536)||!ix.length)throw Error('Unexpected canopy index range');
  record.push(ix.length);
  const out=new Uint16Array(ix.length+(ix.length%2));out.set(ix);arrays.push(out);
  console.log(materials[m.material].name,r,index.length/3,'to',ix.length/3,'maximum error',err.toFixed(5));
 }
 tables.push(Uint32Array.from(record),...arrays);
}
const output='src/harbour/canopy.bin';
const bytes=Buffer.concat(tables.map(a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength)));
if(!fs.existsSync(output))fs.writeFileSync(output,bytes,{flag:'wx'});
else if(!fs.readFileSync(output).equals(bytes))throw Error('Tree source changed. Review geometry before replacing existing levels.');
console.log('Verified',output,bytes.length);

