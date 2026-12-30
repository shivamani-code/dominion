const fs=require('fs'),path=require('path'),Module=require('module');
const root=path.resolve(__dirname,'../..'),d=path.resolve(__dirname,'cache/tiles');
const wasm=path.join(root,'node_modules/three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js');
const mod=new Module(wasm,module);mod.filename=wasm;mod.paths=module.paths;mod._compile(fs.readFileSync(wasm,'utf8'),wasm);
(async()=>{const D=await mod.exports({wasmBinary:fs.readFileSync(wasm.replace('draco_wasm_wrapper.js','draco_decoder.wasm'))});
const rows=JSON.parse(fs.readFileSync(path.join(d,'catalogue.json'),'utf8'));let count=0;
for(const row of rows){for(const p of row.prims){const buf=fs.readFileSync(path.join(d,p.name)); const decoder=new D.Decoder(),mesh=new D.Mesh;let stat=decoder.DecodeArrayToMesh(buf,buf.length,mesh);if(!stat.ok())throw Error(stat.error_msg());const exists={};
for(const [name,id] of Object.entries(p.attrs)){const a=decoder.GetAttributeByUniqueId(mesh,id),size=mesh.num_points()*a.num_components(),len=size*4,ptr=D._malloc(len);if(!decoder.GetAttributeDataArrayForAllPoints(mesh,a,D.DT_FLOAT32,len,ptr))throw Error(name);const binary=Buffer.from(new Uint8Array(D.HEAPF32.buffer,ptr,len));fs.writeFileSync(path.join(d,p.name+'.'+name),binary);D._free(ptr);exists[name]=a.num_components()}
const len=mesh.num_faces()*12,ptr=D._malloc(len);decoder.GetTrianglesUInt32Array(mesh,len,ptr);fs.writeFileSync(path.join(d,p.name+'.tri'),Buffer.from(new Uint8Array(D.HEAPU32.buffer,ptr,len)));D._free(ptr);D.destroy(mesh);D.destroy(decoder);count++;}}
console.log('Decoded '+count+' primitives')})().catch(e=>{console.error(e);process.exitCode=1});
