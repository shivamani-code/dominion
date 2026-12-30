// Offline provenance audit. Match original per-actor placement transforms to exported glTF slots, never infer a building ID by proximity.
import fs from 'node:fs';import path from 'node:path';import * as T from 'three';
const base=process.env.DOMINION_PROJECT??process.cwd(), dir=path.join(base,'public/assets/environment-town10');
const j=JSON.parse(fs.readFileSync(path.join(dir,'town10-v6.gltf'))), bin=fs.readFileSync(path.join(dir,j.buffers[0].uri));
const raw=JSON.parse(fs.readFileSync(path.join(base,'evaluation/carla-town10/town10-v5-origin.json')));
const actor=s=>s.match(/^\/Root\/ProceduralBuilding_(\d+)\//)?.[1];
const key=(m,t)=>m+':'+t.map(x=>Math.round(x*100)).join(',');
const refs=new Map(),buildings=new Set();for(const g of raw)for(const a of g.placements??[]){const b=actor(a.path);if(!b)continue;buildings.add(+b);const k=key(g.mesh,a.matrix[3].slice(0,3));const old=refs.get(k);if(!old)refs.set(k,new Set([+b]));else old.add(+b)}
const out={},column=(ai,n,b)=>{const a=j.accessors[ai],v=j.bufferViews[a.bufferView];return Array.from({length:b},(_,i)=>bin.readFloatLE((v.byteOffset??0)+(a.byteOffset??0)+4*(n*b+i)))};
const summary={sourceActors:buildings.size,totalMatched:0,ambiguous:0};
for(let ni=1;ni<j.nodes.length;ni++){const n=j.nodes[ni],a=n.extensions?.EXT_mesh_gpu_instancing?.attributes,slots=a?j.accessors[a.TRANSLATION].count:1,arr=[];for(let i=0;i<slots;i++){if(/RootComponent/.test(n.name))continue;const t=a?column(a.TRANSLATION,i,3):(n.translation??[0,0,0]);const ids=refs.get(key(n.mesh,t));if(!ids)continue;if(ids.size!==1){summary.ambiguous++;continue;}const id=[...ids][0];arr.push([a?i:-1,id]);summary.totalMatched++}
if(arr.length)out[ni]=arr}
fs.writeFileSync(path.join(process.cwd(),'src/town10-city-actors.ts'),'// Generated from licensed Town10 source actor transforms (matrix translation to 1cm, same mesh, unambiguous actor only).\nexport const CITY_ACTOR_COUNT='+buildings.size+';\nexport const CITY_ACTORS:Record<number,number[][]>='+JSON.stringify(out)+';\n'); console.log(summary);
