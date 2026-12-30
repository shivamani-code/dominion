// Actual Town10 collision route and moving-traffic OBB verification, geometry-only.
// No render, no production source changes.
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createServer} from 'vite';
import {freemem} from 'node:os';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
const stage=path.resolve('evaluation/living-city-review'),v=(...a)=>new T.Vector3(...a),mb=()=>Math.round(freemem()/1048576);
const result={checks:{},runs:[],startFreeMB:mb()};
if(mb()<4500)throw Error('CPU route preflight, preserve room for sibling');
const url='http://127.0.0.1:5216/?map=town10&quality=medium&physics=cpu&feel=1&sandbox=1&world=1&cityShells=1&traffic=1';
globalThis.location=new URL(url);globalThis.ProgressEvent??=class ProgressEvent{constructor(type,o={}){Object.assign(this,o);this.type=type}};
const guard=()=>{result.minFreeMB=Math.min(result.minFreeMB??mb(),mb());if(mb()<2550)throw Error('CPU route RAM safety gate')};
const vite=await createServer({root:stage,configFile:false,server:{middlewareMode:true,hmr:false,watch:null}});let nav;
try{
 const {buildTown10Environment}=await vite.ssrLoadModule('/src/environment-town10.ts'),{createCityTraffic}=await vite.ssrLoadModule('/src/city-traffic.ts'),{createMapNavigation}=await vite.ssrLoadModule('/src/player-navigation.ts');
 const loader=new GLTFLoader(),source='/assets/environment-town10/town10-v6.gltf';
 loader.loadAsync=async url=>{url=new URL(url,globalThis.location).href;const raw=await(await fetch(url)).json();const strip=o=>{if(!o||typeof o!=='object')return;for(const k of Object.keys(o)){if(/Texture$/.test(k))delete o[k];else strip(o[k])}};for(const m of raw.materials)strip(m);return loader.parseAsync(JSON.stringify(raw),new URL('.',url).href)};
 const scene=new T.Scene(),env=await buildTown10Environment(scene,source,loader);guard();
 const traffic=createCityTraffic(scene,'medium','night',()=>[],env.destructionOptions.mutableSurface);if(!traffic)throw Error('Actual source cars unavailable');
 let includeTraffic=false,player=env.spawn.clone();
 nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds,getTrafficBodies:()=>includeTraffic?traffic.navigationBodies(player):[]});
 const spawn=nav.support(env.spawn);result.spawn=spawn.toArray();result.navTriangles=nav.triangles+nav.removableTriangles;result.worldMode=env.destructionOptions.worldMode;
 function route(withTraffic,time,x=2.5,z=-11.5){
   includeTraffic=withTraffic;traffic.reset();player=spawn.clone();
   for(let i=0;i<time*60;i++)traffic.step(1/60,player);
   const log={withTraffic,startTime:time,initial:player.toArray(),trace:[]},direct=v(x-player.x,0,z-player.z).normalize();
   if(Math.abs(player.x-x)>10)throw Error('QA route too far');
   const toward=()=>v(x-player.x,0,z-player.z);let vertical=0,reason=null,run=0;
   for(let i=0;i<180;i++){
      if(withTraffic)traffic.step(1/60,player);
      let to=toward();if(to.length()<.11)break;
      const d=to.normalize().multiplyScalar(Math.min(1.85/60,Math.hypot(x-player.x,z-player.z)));
      vertical-=19.6/60;const pre=player.clone(),m=nav.move(player,d.x,vertical/60,d.z,false);
      if(m.grounded)vertical=0;
      if(i%15===0){const from=player.clone();from.y+=.85;const hit=nav.ray(from,direct,3.5),close=traffic.stats().agents.filter(a=>Math.hypot(a.position[0]-player.x,a.position[2]-player.z)<7);log.trace.push({i,pos:player.toArray(),grounded:m.grounded,hit:hit??null,near:close,delta:player.distanceTo(pre)})}
      run++;
   }
   log.walkEnd=player.toArray();log.reached=Math.abs(player.z-z)<.4&&Math.abs(player.x-x)<.4;log.frames=run;
   if(withTraffic&&log.reached){
     for(let i=0;i<1800;i++){traffic.step(1/60,player);const a=traffic.stats().agents.find(a=>a.reason==='player'&&a.speed<.8&&Math.hypot(a.position[0]-player.x,a.position[2]-player.z)<8);if(a){reason=a;break}}
     if(reason){const o=player.clone();o.y=.95;const target=v(reason.position[0],.95,reason.position[2]),dir=target.clone().sub(o).normalize(),d=o.distanceTo(target);
        const b=traffic.navigationBodies().find(x=>x.id===reason.id),q=b.rotation.clone().invert(),localO=o.clone().sub(b.position).applyQuaternion(q),localD=dir.clone().applyQuaternion(q),hs=b.half.toArray(),os=localO.toArray(),ds=localD.toArray();let lo=0,hi=d;
        for(let k=0;k<3;k++){if(Math.abs(ds[k])<1e-7){if(Math.abs(os[k])>hs[k])hi=-1;continue}const u=(-hs[k]-os[k])/ds[k],w=(hs[k]-os[k])/ds[k];lo=Math.max(lo,Math.min(u,w));hi=Math.min(hi,Math.max(u,w))}
        log.hit={id:reason.id,reason,actual:nav.ray(o,dir,d+1),expected:lo,valid:hi>=lo,player:o.toArray()};
        const retreat=player.clone();
        for(let i=0;i<200;i++){traffic.step(1/60,player);const d=spawn.clone().sub(player);d.y=0;if(d.length()<.1)break;d.clampLength(0,1.85/60);nav.move(player,d.x,-.03,d.z,false)}
        for(let i=0;i<420;i++)traffic.step(1/60,player);
        log.retreat=player.toArray();log.resumed=traffic.stats().agents.find(a=>a.id===reason.id);log.retreatDistance=retreat.distanceTo(player);
     }
   }
   result.runs.push(log);guard();return log;
 }
 const staticResult=route(false,0);
 result.checks.actualStaticRoute=staticResult.reached;
 for(const t of [0,1,4,7,8,10,12,16,20])route(true,t);
 const witness=result.runs.find(r=>r.hit&&r.hit.valid&&Math.abs(r.hit.actual-r.hit.expected)<.12&&r.resumed.travel>r.hit.reason.travel+3);
 result.checks.actualMovingRoute=result.runs.some(r=>r.withTraffic&&r.reached);
 result.checks.actualOBBQuery=!!witness;
 result.checks.actualYieldAndResume=!!witness;
 result.recommendedStartTime=witness?.startTime;
}catch(e){result.error=e.stack??String(e)}finally{nav?.dispose();await vite.close();await writeFile('docs/qa-living-city/actual-route-cpu.json',JSON.stringify(result,null,2));console.log(JSON.stringify({checks:result.checks,error:result.error,spawn:result.spawn,runs:result.runs.map(r=>({time:r.startTime,traffic:r.withTraffic,end:r.walkEnd,reached:r.reached,hit:r.hit,resume:r.resumed?.travel,retreat:r.retreat})),minFreeMB:result.minFreeMB},null,2));}
if(result.error||Object.values(result.checks).some(x=>!x))process.exitCode=1;
