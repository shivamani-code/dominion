// Validate every sampled pedestrian point against actual Town10 Rapier source
// triangle support + actual player capsule (larger than pedestrian body).
import * as T from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';import {createServer} from 'vite';import {readFile,writeFile} from 'node:fs/promises';import {freemem} from 'node:os';import path from 'node:path';
const stage=path.resolve('evaluation/living-pedestrians-review'),data=JSON.parse(await readFile('docs/qa-pedestrians/pedestrian-paths-flat.json','utf8'));
const mb=()=>Math.round(freemem()/1048576),v=(...a)=>new T.Vector3(...a),report={checks:{},routes:[],startRam:mb()};
if(mb()<4300)throw Error('CPU navigation preflight memory guard');
globalThis.location=new URL('http://127.0.0.1:5197/?map=town10&quality=medium&physics=cpu&feel=1&sandbox=1&world=1&cityShells=1');globalThis.ProgressEvent??=class ProgressEvent{constructor(type,o={}){Object.assign(this,o);this.type=type}};
const server=await createServer({root:stage,configFile:false,cacheDir:path.join(stage,'.vite-ped-ssr-cache'),server:{middlewareMode:true,hmr:false,watch:null}});let nav;
try{
 const {buildTown10Environment}=await server.ssrLoadModule('/src/environment-town10.ts'),{createMapNavigation}=await server.ssrLoadModule('/src/player-navigation.ts');
 const loader=new GLTFLoader();loader.loadAsync=async url=>{url=new URL(url,globalThis.location).href;const raw=await(await fetch(url)).json(),strip=o=>{if(o&&typeof o==='object')for(const k of Object.keys(o)){if(/Texture$/.test(k))delete o[k];else strip(o[k])}};for(const m of raw.materials)strip(m);return loader.parseAsync(JSON.stringify(raw),new URL('.',url).href)};
 const scene=new T.Scene(),env=await buildTown10Environment(scene,undefined,loader);nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds});
 report.triangles=nav.triangles+nav.removableTriangles;
 const guard=()=>{report.minRam=Math.min(report.minRam??mb(),mb());if(mb()<2650)throw Error('CPU route safety abort');};guard();
 for(const r of data){const bad=[],moveBad=[],crosswalkBridge=[];let min=1e9,max=-1e9,maxStep=0;
  for(let i=0;i<r.points.length;i++){
   const p=r.points[i];try{
     const at=nav.support(v(p[0],.03,p[1]));const y=at.y-.03;p[2]=Math.round(y*10000)/10000;min=Math.min(min,y);max=Math.max(max,y);
    }catch(e){
      // Paint stripes split the asphalt triangles, and exact curb transitions
      // sometimes reject a static spawn capsule where a moving one can step.
      // On a verified source zebra only, sample real surrounding support and
      // demand a successful continuous source capsule sweep below.
      if(p[3]||[-2,-1,1,2].some(n=>r.points[(i+n+r.points.length)%r.points.length][3])){
       const hits=[];for(const ox of [-.27,0,.27])for(const oz of [-.27,0,.27]){const at=v(p[0]+ox,.9,p[1]+oz),h=nav.ray(at,v(0,-1,0),1.3);if(h!==undefined&&h>.45&&h<1.15)hits.push(.9-h)}
       if(hits.length>=2){hits.sort((a,b)=>a-b);const y=hits[Math.floor(hits.length*.5)];p[2]=Math.round(y*10000)/10000;min=Math.min(min,y);max=Math.max(max,y);crosswalkBridge.push({i,x:p[0],z:p[1],neighbors:hits.length,reason:String(e)});continue;}
      }
      bad.push({i,x:p[0],z:p[1],crossing:p[3],reason:String(e)});
   }
   if(i%90===0)guard();
  }
  // Actual adjacent-source sweep from correct supported feet. The player
  // radius .34m is conservative relative to a .24m ambient pedestrian.
  if(!bad.length){
   for(let i=0;i<r.points.length;i++){const a=r.points[i],b=r.points[(i+1)%r.points.length],from=v(a[0],a[2]+.03,a[1]),target=v(b[0],b[2]+.03,b[1]);maxStep=Math.max(maxStep,Math.abs(b[2]-a[2]));
    const expected=from.distanceTo(target);for(let j=0;j<3;j++){const d=target.clone().sub(from);nav.move(from,d.x,-.025,d.z,false)}
    const err=Math.hypot(from.x-target.x,from.z-target.z);if(err>.17||Math.abs(from.y-target.y)>.22)moveBad.push({i,x:a[0],z:a[1],error:err,yError:Math.abs(from.y-target.y),expected});
   }
  }
  const summary={name:r.name,samples:r.points.length,minY:min,maxY:max,maxStep,bad,moveBad,crosswalkBridge};report.routes.push(summary);console.log(JSON.stringify({name:r.name,count:r.points.length,bad:bad.length,moveBad:moveBad.length,min,max,maxStep,bridge:crosswalkBridge.length,firstBad:bad.slice(0,5),firstMoveBad:moveBad.slice(0,4)}));guard();
 }
 report.checks.allSamplesSupported=report.routes.every(r=>r.bad.length===0);report.checks.sourceCapsuleSweeps=report.routes.every(r=>r.moveBad.length===0);report.checks.actualHeight=report.routes.every(r=>r.minY>-.3&&r.maxY<.8&&r.maxStep<.35);
 if(Object.values(report.checks).every(Boolean))await writeFile(path.join(stage,'src/assets/town10-pedestrian-routes.json'),JSON.stringify(data));
}catch(e){report.error=e.stack??String(e)}finally{nav?.dispose();await server.close();await writeFile('docs/qa-pedestrians/source-route-height.json',JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks,error:report.error,minRam:report.minRam}))}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;

