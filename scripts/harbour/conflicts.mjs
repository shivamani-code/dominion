import {loadCity} from './inspect.mjs';
import {Vector3,Box3} from 'three';
import {writeFileSync} from 'node:fs';
const {city,env}=await loadCity();
const {members,lots}=env.harbour.kit;
const conflicts=[],pairs={},ext=[],agents=[];
const size=new Vector3(),cross=new Box3(),mid=new Vector3();
const rounded=p=>p.toArray().map(v=>+v.toFixed(2));
for(const m of members){
 const c=m.part;
 if(!c.supports.length&&c.box.min.y>.32)agents.push([c.actor,c.name,rounded(c.home)]);
 for(const a of city.near(c.home,c.box.getSize(size).length()*.5)){
  if(a===c||a.harbour&&a.id>=c.id||!a.harbour&&(!lots.has(c.actor)&&c.actor<270))continue;
  cross.copy(a.box).intersect(c.box);
  if(cross.isEmpty())continue;
  cross.getSize(size);
  if(Math.min(size.x,size.y,size.z)<.052)continue;
  const tag=c.name+' / '+a.name;
  pairs[tag]??=[0,c.actor,a.actor,rounded(cross.getCenter(mid))];pairs[tag][0]++;
  conflicts.push([c.actor,c.name,a.actor,a.name,rounded(cross.getCenter(mid)),rounded(size),c.id,a.id]);
 }
}
const probes=members.filter(m=>(lots.has(m.actor)||m.actor>265&&m.actor<300)&&m.box.min.y<.41);
const dummies=env.destructionOptions.objects;
for(const node of dummies){
 const box=new Box3().setFromObject(node);if(box.isEmpty())continue;
 for(const m of probes)if(box.intersectsBox(m.box)){
  const d=cross.copy(box).intersect(m.box).getSize(size);
  if(Math.min(d.x,d.y,d.z)>.067)ext.push([m.actor,m.role,node.name,rounded(cross.getCenter(mid))])
 }
}
const report={agents,conflicts,pairs,ext};writeFileSync('docs/harbour/conflicts.json',JSON.stringify(report,null,2));
console.log('unanchored',agents.length,JSON.stringify(agents.slice(0,4)));
console.log('collisions',conflicts.length,'types',Object.keys(pairs).length,'external',ext.length);
for(const [k,a] of Object.entries(pairs).sort((a,b)=>b[1][0]-a[1][0]).slice(0,42))console.log(k,...a);
console.log('ext',JSON.stringify(ext.slice(0,7)));

