/** CARLA geometry + real Rapier in default Patrol, without a renderer or server.
 * Test does not claim native input, FPS or presentation quality. */
import * as T from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import fs from 'node:fs';import os from 'node:os';import assert from 'node:assert/strict';
import {buildTown10Environment} from '../src/environment-town10.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';
import {createMapNavigation} from '../src/player-navigation.ts'; import {performance} from 'node:perf_hooks';
import {buildLandmarkSurfaceBank,buildLandmarkGroundBank} from '../src/landmark-source-contact.ts';

if(os.freemem()<3.2*2**30)throw Error('Not enough free RAM for full-city CPU test');
const v=(...xs)=>new T.Vector3(...xs);
globalThis.location=new URL('http://127.0.0.1/?patrol=1&map=town10&world=1&feel=1&sandbox=1&physics=cpu&cityShells=2');
globalThis.ProgressEvent??=class{constructor(t,o){this.type=t;Object.assign(this,o)}};
const base='public/assets/environment-town10/',manifest=JSON.parse(fs.readFileSync(base+'town10-v6.gltf','utf8'));
function strip(obj){if(!obj||typeof obj!=='object')return;for(const k of Object.keys(obj)){if(/Texture$/.test(k))delete obj[k];else strip(obj[k])}}
manifest.materials.forEach(strip);
const originalFetch=globalThis.fetch;globalThis.fetch=async req=>{
 const u=new URL(typeof req==='string'?req:req.url);assert.equal(u.origin,'http://127.0.0.1');assert.equal(u.pathname,'/assets/environment-town10/'+manifest.buffers[0].uri);
 return new Response(fs.readFileSync(base+manifest.buffers[0].uri),{headers:{'Content-Type':'application/octet-stream'}});
};
const loader=new GLTFLoader();loader.loadAsync=async()=>loader.parseAsync(JSON.stringify(manifest),'http://127.0.0.1/assets/environment-town10/');
const scene=new T.Scene(),env=await buildTown10Environment(scene,undefined,loader),city=env.destructionOptions.city;
const pts=city.parts,actors=[...new Set(pts.map(p=>p.actor))],rows=[];
for(const actor of actors){const list=pts.filter(p=>p.actor===actor),box=list.reduce((b,p)=>b.union(p.box),new T.Box3()),center=box.getCenter(v());if(box.distanceToPoint(v(2.4,0,-21.6))>55&&actor!==53)continue;
 const files=new Map();for(const p of list){const key=p.name+'/'+p.source.instance;const q=files.get(key)??{name:p.name,instance:p.source.instance,box:new T.Box3(),n:0,shell:p.shellFamily,links:0};q.box.union(p.box);q.n++;q.links+=p.supports.length;files.set(key,q)}
 rows.push({actor,center:center.toArray(),bounds:[box.min.toArray(),box.max.toArray()],parts:list.length,shells:list.filter(p=>p.shellFamily).length,placements:[...files.values()].map(p=>({name:p.name,instance:p.instance,bounds:[p.box.min.toArray(),p.box.max.toArray()],n:p.n,shell:p.shell,links:p.links})),excluded:city.excluded[actor]??[]});
}
fs.writeFileSync('docs/qa-town10-world/rebuild-multi-district/near-siege-audit.json',JSON.stringify(rows,null,2));console.log(JSON.stringify(rows.map(r=>({actor:r.actor,center:r.center,parts:r.parts,shells:r.shells,size:r.bounds[1].map((x,i)=>x-r.bounds[0][i])})),null,1))