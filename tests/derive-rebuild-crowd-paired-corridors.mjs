// Generate independent paired-spine pedestrian corridors only where BOTH lanes and
// every turnaround pass the real player capsule on exact original glTF triangles.
import * as T from 'three';
import {readFile,writeFile} from 'node:fs/promises';
import {createMapNavigation} from '../src/player-navigation.ts';
const out='docs/qa-pedestrians',raw=await readFile(out+'/expansion-corridor-source.f32');
const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(raw.buffer,raw.byteOffset,Math.floor(raw.length/4)),3));
const root=new T.Group();root.add(new T.Mesh(g));
const nav=await createMapNavigation({surface:root,bounds:new T.Box3(new T.Vector3(-174,-1,-178),new T.Vector3(151,120,167))});
const routes=JSON.parse(await readFile(out+'/expansion-raster-routes.json','utf8')),base=JSON.parse(await readFile('src/assets/town10-pedestrian-routes.json','utf8'));
const accepted=[],result={triangles:nav.triangles,checks:{},routes:[],rejected:[],scope:'Exact original non-porous source triangles within 1.8m route corridor and walking height; same .34m radius, 1.88m high controller, no full renderer.'};
const V=(...a)=>new T.Vector3(...a),used=base.flatMap(r=>r.points.filter((_,i)=>i%3===0));
const nearUsed=(x,z)=>used.some(p=>(x-p[0])**2+(z-p[1])**2<1.65**2);
function support(x,z){try{const q=nav.support(V(x,.03,z));const y=q.y-.03;return y>-.1&&y<.25?[+x.toFixed(3),+z.toFixed(3),+y.toFixed(4),false]:null}catch{return null}}
function validate(p){let minY=Infinity,maxY=-Infinity,maxStep=0,worst=0;for(let i=0;i<p.length;i++){
 const a=p[i],b=p[(i+1)%p.length];
 const from=V(a[0],a[2]+.03,a[1]),target=V(b[0],b[2]+.03,b[1]);
 minY=Math.min(minY,a[2]);maxY=Math.max(maxY,a[2]);maxStep=Math.max(maxStep,Math.abs(a[2]-b[2]));
 for(let j=0;j<3;j++){const d=target.clone().sub(from);nav.move(from,d.x,-.025,d.z,false)}
 const err=Math.hypot(from.x-target.x,from.z-target.z),yerr=Math.abs(from.y-target.y);worst=Math.max(worst,err);
 if(err>.15||yerr>.18||maxStep>.22)return null;
}return {minY,maxY,maxStep,worstSweepError:worst}}
function distance(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1])}
function connector(a,b){const m=[];for(let i=1;i<Math.ceil(distance(a,b)/.28);i++){const n=Math.ceil(distance(a,b)/.28),t=i/n,p=support(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t);if(!p)return null;m.push(p)}return m}
try{
 for(let ri=0;ri<routes.length;ri++){
   const r=routes[ri],data=r.points,limit=ri===0?6:ri===3?2:1;let made=0;
   const pairs=data.map((p,i)=>{
     const a=data[Math.max(0,i-1)],b=data[Math.min(data.length-1,i+1)],d=distance(a,b);
     if(d<.12||nearUsed(p[0],p[1]))return null;
     const tx=(b[0]-a[0])/d,tz=(b[1]-a[1])/d;
     // Fixed side pair, both truly clear. Do not 'snap' onto road.
     const l=support(p[0]+tz*.44,p[1]-tx*.44),rr=support(p[0]-tz*.44,p[1]+tx*.44);
     return l&&rr?[l,rr]:null;
   });
   const spans=[];let start=-1;
   for(let i=0;i<=pairs.length;i++){
     const ready=i<pairs.length&&pairs[i]!==null&&(!i||!pairs[i-1]||Math.max(distance(pairs[i][0],pairs[i-1][0]),distance(pairs[i][1],pairs[i-1][1]))<.68);
     if(ready){if(start===-1)start=i;continue;}
     if(start!==-1){if(i-start>=46)spans.push([start,i]);start=-1}
   }
   // Large distinct source walks spread over the city. First choose longest;
   // subsequent spans are geographically separated from existing routes.
   spans.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]));
   if(ri===0)console.log('Outer candidate spans',JSON.stringify(spans.map(([a,b])=>({n:b-a,mid:data[Math.floor((a+b)/2)].slice(0,2)}))));
   for(let [a,b] of spans){
     if(made>=limit)break;
     // Max 52m each direction so the living population remains geographically useful.
     for(let attempt=0;attempt<3&&b-a>=46;attempt++){
       let n=Math.min(126,b-a),off=Math.floor((b-a-n)/2),k=a+off,j=k+n;
       let left=pairs.slice(k,j).map(x=>x[0]),right=pairs.slice(k,j).map(x=>x[1]).reverse();
       if(left.some(p=>nearUsed(p[0],p[1]))||right.some(p=>nearUsed(p[0],p[1]))){a+=Math.floor((b-a)/3);continue}
       const c1=connector(left.at(-1),right[0]),c2=connector(right.at(-1),left[0]);if(!c1||!c2){a+=10;b-=10;continue}
       const path=[...left,...c1,...right,...c2],audit=validate(path);if(!audit){a+=10;b-=10;continue}
       const meters=path.reduce((s,p,i)=>s+distance(p,path[(i+1)%path.length]),0),count=Math.max(2,Math.min(5,Math.round(meters/20)));
       const name=r.name+' / '+String.fromCharCode(65+made),spawnPhases=Array.from({length:count},(_,i)=>(i+.48)/count);
       accepted.push({name,count,points:path,spawnPhases});result.routes.push({name,samples:path.length,meters,count,...audit,mid:left[Math.floor(left.length*.5)].slice(0,2)});
       used.push(...path.filter((_,i)=>i%2===0));made++;break;
     }
   }
   if(made===0)result.rejected.push({name:r.name,safeSpans:spans.map(([a,b])=>b-a)});
 }
 result.checks.realAdditionalRoutes=accepted.length>=4;result.checks.allVerified=accepted.every(r=>r.points.length>90);
 await writeFile(out+'/expanded-paired-routes-source-audit.json',JSON.stringify(result,null,2));
 await writeFile(out+'/expanded-paired-routes.json',JSON.stringify(accepted));
 console.log(JSON.stringify(result,null,2));if(Object.values(result.checks).some(v=>!v))process.exitCode=1;
}finally{nav.dispose()}
