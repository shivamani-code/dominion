import * as T from 'three';
import {readFile,writeFile} from 'node:fs/promises';
import {createMapNavigation} from '../src/player-navigation.ts';
const out='docs/qa-pedestrians',raw=await readFile(out+'/expansion-corridor-source.f32');
const points=new Float32Array(raw.buffer,raw.byteOffset,Math.floor(raw.length/4)),g=new T.BufferGeometry();
g.setAttribute('position',new T.BufferAttribute(points,3));
const mesh=new T.Mesh(g),root=new T.Group();root.add(mesh);
const bounds=new T.Box3(new T.Vector3(-174,-1,-178),new T.Vector3(151,120,167));
const nav=await createMapNavigation({surface:root,bounds});
const routes=JSON.parse(await readFile(out+'/expansion-raster-routes.json','utf8')),accepted=[],result={checks:{},routes:[],triangles:nav.triangles,scope:'Original glTF corridor triangles, actual .34m x 1.88m player character controller; excludes porous scenery like live navigation; no full GPU or production collision build.'};
const v=(...a)=>new T.Vector3(...a);
try{
for(const r of routes){
 const bad=[],moveBad=[];let minimum=Infinity,maximum=-Infinity,maxStep=0;
 for(let i=0;i<r.points.length;i++){
  const p=r.points[i];
  try {let at=nav.support(v(p[0],.03,p[1]));const y=at.y-.03;p[2]=Math.round(y*10000)/10000;minimum=Math.min(y,minimum);maximum=Math.max(y,maximum);}
  catch(e){bad.push({i,x:p[0],z:p[1],reason:String(e)});}
 }
 if(!bad.length){for(let i=0;i<r.points.length;i++){
  const a=r.points[i],b=r.points[(i+1)%r.points.length],from=v(a[0],a[2]+.03,a[1]),target=v(b[0],b[2]+.03,b[1]);
  maxStep=Math.max(maxStep,Math.abs(a[2]-b[2]));
  for(let j=0;j<3;j++){const d=target.clone().sub(from);nav.move(from,d.x,-.025,d.z,false)}
  const err=Math.hypot(from.x-target.x,from.z-target.z),yErr=Math.abs(from.y-target.y);
  if(err>.17||yErr>.22)moveBad.push({i,x:a[0],z:a[1],err,yErr});
 }}
 const valid=bad.length===0&&moveBad.length===0&&minimum>-.3&&maximum<.8&&maxStep<.35;
 if(valid)accepted.push(r);
 result.routes.push({name:r.name,valid,samples:r.points.length,minimum,maximum,maxStep,bad,moveBad});
 console.log(JSON.stringify({name:r.name,valid,samples:r.points.length,minimum,maximum,maxStep,bad:bad.length,moveBad:moveBad.length,firstBad:bad.slice(0,5),firstMoveBad:moveBad.slice(0,5)}));
}
result.checks.atLeastFourRoutes=accepted.length>=4;result.accepted=accepted.map(r=>r.name);
await writeFile(out+'/expansion-exact-collision-audit.json',JSON.stringify(result,null,2));
await writeFile(out+'/expansion-exact-routes.json',JSON.stringify(accepted));
}catch(e){console.error(e);process.exitCode=1}finally{nav.dispose();if(Object.values(result.checks).some(v=>!v))process.exitCode=1}
