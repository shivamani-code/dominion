import * as T from 'three';
import fs from 'node:fs';
import {loadCity} from './inspect.mjs';
import {createMapNavigation} from '../../src/player-navigation.ts';
import {parcels} from '../../src/harbour/plan.ts';
import {CAMPAIGN_ACTS} from '../../src/patrol-campaign.ts';
const {env,city}=await loadCity();
const nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds});
const pt=(...arr)=>new T.Vector3(...arr),down=pt(0,-1,0);
const surface=new T.Group(),skip=/flag|bush|plant|lamp|sign/i;
env.collisionMesh.traverse(m=>{
 if(!m.isMesh||m.userData.cityProxy||m.name==='Harbour ground'||skip.test(m.name))return;
 if(/Road_Road|Gutter|Curb/.test(m.userData.sourceName??'')){
  let mesh=m.clone();mesh.material=new T.MeshBasicMaterial({side:T.DoubleSide});surface.add(mesh)
 }
});
surface.updateMatrixWorld(true);const r=new T.Raycaster();
function surfaceAt(x,z){
 r.set(pt(x,3,z),down);return r.intersectObjects(surface.children,false)[0]?.object.userData.sourceName
}
const cuts=[];
for(const l of parcels){
 const record=[];
 for(let x=l.x-l.w/2;x<=l.x+l.w/2+.01;x+=.75)for(let z=l.z-l.d/2;z<=l.z+l.d/2+.01;z+=.75){
  const s=surfaceAt(x,z);if(s)record.push([x,z,s])
 }
 if(record.length)cuts.push([l.name,record.length,record[0],record.at(-1)])
}
for(const m of env.harbour.kit.members){
 if(m.box.min.y>.33||m.actor<250||m.actor>=400)continue;
 const footprint=m.box;
 let hit;
 for(let x=footprint.min.x;x<=footprint.max.x+.1&&!hit;x+=.34)
  for(let z=footprint.min.z;z<=footprint.max.z+.1&&!hit;z+=.34){
   const s=surfaceAt(x,z);if(s)hit=[x,z,s];
  }
 if(hit)cuts.push([m.role,m.actor,m.part.home.toArray(),hit])
}
let samples=0,spawns=0;
const kinds=['traffic-routes','pedestrian-routes','pedestrian-expansion'],routes=[];
for(const kind of kinds){
 const paths=JSON.parse(fs.readFileSync('src/assets/town10-'+kind+'.json'));
 for(const {points,name} of paths){
  const bad=[];
  const dense=[];
  for(const [i,a] of points.entries()){
   const b=points[i+1]??a,n=Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/.45));
   for(let j=0;j<n;j++)dense.push(a.map((v,k)=>v+(b[k]-v)*j/n))
  }
  for(const [x,z,y] of dense){
   samples++;
   const p=pt(x,(y??0)+.97,z),rr=kind.startsWith('traffic')?1.24:.43;
   const b=city.near(p,rr).filter(a=>a.harbour&&a.box.max.y>p.y-.76);
   if(b.length)bad.push([x,z,b[0].actor,b[0].name])
  }
  if(bad.length)routes.push([name,bad.length,bad[0],bad.at(-1)])
 }
}
let uncovered=[],trials=0;
for(let x=-173;x<=150;x+=2)for(let z=-176;z<=166;z+=2){
 const hit=nav.ray(pt(x,.52,z),down,2.3);
 trials++;if(hit===undefined)uncovered.push([x,z])
}
const targets=[];
for(const act of CAMPAIGN_ACTS){
 for(const wave of act.waves)for(const item of wave){
  spawns++;const p=item.home;
  if(!p){console.log(item);throw Error('Unknown spawn')}
  const t=pt(...p);if(t.y<1)t.y+=.94;
  const bad=city.near(t,.73).filter(b=>b.harbour&&b.box.max.y>.5);
  if(bad.length)targets.push([act.id,p,bad[0].name,bad[0].actor])
 }
}
const floors=[];
for(const [x,z] of [[-36,19],[-14,-49],[-39,-49],[7,-49],[50,21],[31,-46],[8,63],[58,65],[-13,-32],[122,-4],[110,-4],[101,-4]]){
 let heights=[];
 for(let y=52;y>=0;y-=.53){
  const hit=nav.ray(pt(x,y,z),down,.56);
  if(hit!==undefined)heights.push(+(y-hit).toFixed(3))
 }
 floors.push([x,z,heights]);
}
const report={cuts,routes,targets,samples,spawns,trials,uncovered,floors};
fs.writeFileSync('docs/harbour/survey.json',JSON.stringify(report,null,2));console.log(JSON.stringify({cuts:cuts.slice(0,6),routes:routes.slice(0,6),targets:targets.slice(0,5),samples,spawns,trials,uncovered:uncovered.length}));
if([...cuts,...routes,...targets,...uncovered].length)process.exitCode=1;
nav.dispose();
