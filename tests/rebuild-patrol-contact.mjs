/** CARLA geometry + real Rapier in default Patrol, without a renderer or server.
 * Test does not claim native input, FPS or presentation quality. */
import * as T from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import fs from 'node:fs';import os from 'node:os';import assert from 'node:assert/strict';
import {buildTown10Environment} from '../src/environment-town10.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';
import {buildLandmarkSurfaceBank,buildLandmarkGroundBank} from '../src/landmark-source-contact.ts';

if(os.freemem()<3.5*2**30)throw Error('Not enough free RAM for full-city CPU test');
const v=(...xs)=>new T.Vector3(...xs);
globalThis.location=new URL('http://127.0.0.1/?patrol=1&map=town10&world=1&feel=1&sandbox=1&physics=cpu&cityShells=1');
globalThis.ProgressEvent??=class{constructor(t,o){this.type=t;Object.assign(this,o)}};
const base='public/assets/environment-town10/',manifest=JSON.parse(fs.readFileSync(base+'town10-v6.gltf','utf8'));
function strip(obj){if(!obj||typeof obj!=='object')return;for(const k of Object.keys(obj)){if(/Texture$/.test(k))delete obj[k];else strip(obj[k])}}
manifest.materials.forEach(strip);
const originalFetch=globalThis.fetch;globalThis.fetch=async req=>{
 const u=new URL(typeof req==='string'?req:req.url);assert.equal(u.origin,'http://127.0.0.1');assert.equal(u.pathname,'/assets/environment-town10/'+manifest.buffers[0].uri);
 return new Response(fs.readFileSync(base+manifest.buffers[0].uri),{headers:{'Content-Type':'application/octet-stream'}});
};
const loader=new GLTFLoader();loader.loadAsync=async()=>loader.parseAsync(JSON.stringify(manifest),'http://127.0.0.1/assets/environment-town10/');
const report={checks:{},type:'DOMINION Patrol / Town10 V6 / actual CPU geometry and Rapier contacts'},out=(key,pass)=>{assert.ok(pass,key);report.checks[key]=true};
let D;
try{
 const scene=new T.Scene(),env=await buildTown10Environment(scene,undefined,loader),city=env.destructionOptions.city;
 D=await createImportedDestruction(scene,env.destructionOptions);

 const target=v(-22.2539,1.5923,11.015),origin=v(-10.6539,2.245,9.915),dir=target.clone().sub(origin).normalize(),id='town10:25:1958:-1:cell:-2:4',source=city.parts.find(p=>p.id===id);
 const witnessed=[];D.onImpact(e=>{if(e.kind==='contact'&&e.source?.actor===25)witnessed.push({id:e.source.id,point:e.position.toArray(),isGround:e.contact?.groundSource==='authored',against:e.contact?.againstSourceId})});
 const stats=()=>D.getStats().cityBuildings.landmark;
 out('enabled in short-entry Patrol without new flags',stats().enabled&&stats().cityContactEnabled&&stats().contactPolicy==='audited patrol landmarks');
 out('dormant source colliders allocate only when needed',stats().activeSurfaces===0);
 out('actual facade aim is the selected source',city.raycastShell(origin,dir,30)?.part.id===id);
 const bank=buildLandmarkGroundBank(city,env.collisionMesh,buildLandmarkSurfaceBank(city,source));const remote=city.parts.find(p=>p.actor===17&&!p.loose);
 const activeMax={bodies:0,solver:0};const h1=D.blast(target,1.65,8.8,dir);for(let i=0;i<9;i++)D.update(1/60);const intact=!source.loose,h2=D.blast(target,1.65,8.8,dir);for(let i=0;i<30;i++)D.update(1/60);out('precision strike accrues before original support breaks',h1===0&&intact&&h2>=1&&source.loose);const released=D.blast(v(-27.56136,1.86448,11.03297),9.2,74);for(let i=0;i<480;i++){D.update(1/60);if(i%20===0){const s=D.getStats();activeMax.bodies=Math.max(activeMax.bodies,s.active);activeMax.solver=Math.max(activeMax.solver,s.cityBuildings.solverBodies)}}
 const b=stats(),actual=D.getTargets().filter(t=>t.loose&&t.cityId?.startsWith('town10:25:'));
 out('supported facade pieces release causally and persist',source.loose&&actual.length>=20&&b.supportReleases>=10&&b.uniqueReleased>=20&&actual.length>=b.uniqueReleased);
 out('rubble collides with retained facade and original pavement',b.uniqueRetainedContactPairs>=3&&b.uniqueAuthoredGroundBodies>=5&&witnessed.some(e=>e.against)&&witnessed.some(e=>e.isGround));
 const pav=bank.positions,tri=new T.Triangle(),scratch=v(),point=v(),ds=[];
 for(const ev of witnessed.filter(e=>e.isGround).slice(0,32)){point.fromArray(ev.point);let min=Infinity;for(let i=0;i<pav.length;i+=9){tri.a.fromArray(pav,i);tri.b.fromArray(pav,i+3);tri.c.fromArray(pav,i+6);min=Math.min(min,tri.closestPointToPoint(point,scratch).distanceTo(point))}ds.push(min)}
 out('contact points agree with actual source road triangles',ds.filter(x=>x<.25).length>=5);
 out('retained surfaces, ground triangles and bodies respect caps',b.registeredTriangles<=4096&&b.registeredSurfaces<=192&&b.authoredGroundTriangles<=8192&&activeMax.bodies<=88&&activeMax.solver<=120);
 out('distant control building remains intact',remote&&!remote.loose);
 report.result={physicalScoreNotRender:true,releasedAtCast:released,uniqueReleased:b.uniqueReleased,direct:b.directReleases,causal:b.supportReleases,uniqueRetainedPairs:b.uniqueRetainedContactPairs,pavementContacts:b.authoredGroundContacts,distinctPavementBodies:b.uniqueAuthoredGroundBodies,sourceColliders:b.registeredSurfaces,sourceTriangles:b.registeredTriangles,groundTriangles:b.authoredGroundTriangles,activeMax,closestGroundContactMetres:Math.min(...ds),rssMiB:Math.round(process.memoryUsage().rss/1048576)};
 D.reset();out('reset restores original facade and unloads local bank',!source.loose&&stats().activeSurfaces===0&&city.raycastShell(origin,dir,30)?.part.id===id);
 const rows=[];
 for(const actor of [...new Set(city.parts.filter(c=>c.shellFamily==='white').map(c=>c.actor))]){
   const cells=city.parts.filter(c=>c.shellCell&&c.actor===actor).sort((a,b)=>a.home.y-b.home.y);let hit,dir;
   search:for(const c of cells){for(const q of c.source.pieces){const g=q.mesh.geometry,p=g.attributes.position,ix=g.index;
     for(let t=0;t<(ix?.count??p.count)-2;t+=3){
       const [a,b,z]=[0,1,2].map(k=>v().fromBufferAttribute(p,ix?.getX(t+k)??t+k).applyMatrix4(q.matrix)),face=a.clone().add(b).add(z).multiplyScalar(1/3),n=b.clone().sub(a).cross(z.clone().sub(a));
       if(face.y<.35||n.lengthSq()<.02||Math.abs(n.normalize().y)>.4)continue;
       for(const d of [n,n.clone().negate()]){const o=face.clone().addScaledVector(d,-6),h=city.raycastShell(o,d,7);if(h?.part!==c||Math.abs(h.distance-6)>.06)continue;hit={...h,point:face};dir=d;break search;}
     }
   }}
   assert.ok(hit,'real facade aim '+actor);D.blast(hit.point,1.7,24,dir);for(let i=0;i<8;i++)D.update(1/60);
   D.blast(hit.point,7,62);for(let i=0;i<420;i++)D.update(1/60);
   const l=stats(),parts=D.getTargets().filter(x=>x.cityId?.startsWith('town10:'+actor+':')&&x.loose);
   rows.push({actor,aim:hit.part.id,bankActor:l.actor,registered:l.registeredSurfaces,triangles:l.registeredTriangles,ground:l.authoredGroundTriangles,released:l.uniqueReleased,retained:l.uniqueRetainedContactPairs,pavement:l.uniqueAuthoredGroundBodies,escaped:parts.filter(p=>p.position.some(q=>!Number.isFinite(q))||Math.abs(p.position[0])>190||Math.abs(p.position[2])>190||p.position[1]<-1.5).length});
   D.reset();
 }
 report.neighborhoods=rows;console.log('Audited current-level city contact',rows);out('all shipped White-family neighborhoods admit actual wall banks without escaped debris',rows.length===8&&rows.every(r=>r.actor===r.bankActor&&r.registered>0&&r.registered<=192&&r.triangles<=4096&&r.ground>0&&r.ground<=8192&&r.released>0&&!r.escaped));
 const where='docs/qa-town10-world/rebuild-street-fracture';fs.mkdirSync(where,{recursive:true});fs.writeFileSync(where+'/patrol-contact-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{D?.dispose();globalThis.fetch=originalFetch}
