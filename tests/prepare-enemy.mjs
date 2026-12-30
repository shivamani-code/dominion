import fs from 'node:fs';
import path from 'node:path';
const source='docs/evidence/combat/candidate';
const b=fs.readFileSync(path.join(source,'robot.glb')),n=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+n)),bin=b.subarray(28+n);
g.animations=g.animations.filter(a=>['Idle-cycle','Idlecombat-cycle','Idlecombatrest-cycle','running_nogun-cycle','walking_nogun-cycle','Cannon_Charge','flinch_heavy'].includes(a.name));
g.nodes.forEach(n=>{if(n.name==='00Robot_Cannons.002'){delete n.mesh;delete n.skin;}});
const used=new Set();g.meshes.forEach(m=>m.primitives.forEach(p=>{used.add(p.indices);Object.values(p.attributes).forEach(a=>used.add(a));}));
g.skins.forEach(s=>used.add(s.inverseBindMatrices));g.animations.forEach(a=>a.samplers.forEach(s=>{used.add(s.input);used.add(s.output)}));
const old=[...used].filter(Number.isInteger).sort((a,b)=>a-b),ai=new Map(old.map((a,i)=>[a,i])),acc=old.map(a=>g.accessors[a]);g.accessors=acc;
g.meshes.forEach(m=>m.primitives.forEach(p=>{p.indices=ai.get(p.indices);for(const k of Object.keys(p.attributes))p.attributes[k]=ai.get(p.attributes[k]);}));g.skins.forEach(s=>s.inverseBindMatrices=ai.get(s.inverseBindMatrices));g.animations.forEach(a=>a.samplers.forEach(s=>{s.input=ai.get(s.input);s.output=ai.get(s.output);}));
const views=[...new Set(acc.map(a=>a.bufferView))].sort((a,b)=>a-b),vi=new Map(views.map((v,i)=>[v,i]));g.bufferViews=views.map(v=>g.bufferViews[v]);acc.forEach(a=>a.bufferView=vi.get(a.bufferView));
let offset=0,blocks=[];const append=(data)=>{const i=offset;blocks.push(data);offset+=data.length;const pad=(-offset)&3;blocks.push(Buffer.alloc(pad));offset+=pad;return i;};
for(const v of g.bufferViews){const data=bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);v.byteOffset=append(data);}
g.images=[];g.textures=[];g.samplers=[{}];
for(const n of ['albedo','normal','orm','emissive']){const png=fs.readFileSync(path.join(source,'player_robot_'+n+'.png')),v=g.bufferViews.length;g.bufferViews.push({buffer:0,byteOffset:append(png),byteLength:png.length});g.images.push({bufferView:v,mimeType:'image/png'});g.textures.push({source:g.images.length-1,sampler:0});}
const m=g.materials.find(m=>m.name==='playerobot');m.pbrMetallicRoughness={baseColorFactor:[.25,.27,.31,1],baseColorTexture:{index:0},metallicFactor:1,roughnessFactor:1,metallicRoughnessTexture:{index:2}};m.normalTexture={index:1};m.occlusionTexture={index:2};m.emissiveTexture={index:3};m.emissiveFactor=[.7,.18,.05];
const e=g.materials.find(m=>m.name==='robotemitter');e.pbrMetallicRoughness={baseColorFactor:[1,.36,.12,1],metallicFactor:.1,roughnessFactor:.36};e.emissiveFactor=[1,.28,.05];
g.asset.copyright='Juan Linietsky, Fernando Miguel Calabró (2018), CC BY 3.0, Godot TPS demo; modified GLB with materials, retained subset of clips, removed a separate cannon detail.';
g.buffers=[{byteLength:offset}];const packed=Buffer.concat(blocks),raw=Buffer.from(JSON.stringify(g)),json=Buffer.concat([raw,Buffer.alloc((-raw.length)&3,32)]);
const header=Buffer.alloc(20),bh=Buffer.alloc(8);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+packed.length,8);header.writeUInt32LE(json.length,12);header.write('JSON',16);bh.writeUInt32LE(packed.length,0);bh.write('BIN\0',4);
fs.mkdirSync('public/assets/enemy',{recursive:true});fs.writeFileSync('public/assets/enemy/sable-mech.glb',Buffer.concat([header,json,bh,packed]));console.log({clips:g.animations.map(a=>a.name),bytes:28+json.length+packed.length});


