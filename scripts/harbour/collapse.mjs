import {simulate} from './inspect.mjs';
import {Vector3} from 'three';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const {nav,city,env,D}=await simulate(),kit=env.harbour.kit;
const report={tests:[],errors:[],backend:D.getStats().backend,cap:D.getStats().activeBudget};
const v=(...a)=>new Vector3(...a),rnd=n=>Math.round(n*1000)/1000;
const tick=n=>{for(let i=0;i<n;i++)D.update(1/60);nav.sync()};
const pick=(id,cond=()=>true)=>city.parts.filter(c=>c.actor===id&&c.harbour&&cond(c));
const strike=(p,d=v(.5,.25,1))=>{if(!p.loose)D.blast(p.home,.32,55,d)};
const physical=()=>D.getTargets().filter(t=>t.cityId&&t.loose);
const check=(name,fn)=>{
 const test={name},start=performance.now();
 try{
  fn(test);
  const s=physical(),stats=D.getStats();
  test.direct=s.filter(p=>p.cause==='direct').length;
  test.secondary=s.filter(p=>p.cause==='lost-support').length;
  test.moved=s.filter(p=>v(...p.position).distanceTo(v(...p.center))>.15).length;
  test.loose=s.length;
  test.live=s.filter(p=>p.active).length;
  assert.ok(test.live<=report.cap);
  assert.ok(s.every(t=>[...t.position,...t.rotation].every(Number.isFinite)));
  for(const p of kit.members.filter(m=>m.part.loose)){
   const {start,end,batch}=p.art,indices=batch.index.array;
   assert.equal(indices[start*6],indices[end*6-1],'not hidden '+p.part.id);
   assert.equal(p.part.proxies[0].userData.cityReleased,true);
  }
  test.shards=stats.shards;
  assert.ok(test.shards.peak<=test.shards.cap);
  assert.ok(test.moved>0);
 }catch(e){report.errors.push([name,e.message]);console.error(e.stack.slice(0,370))}
 finally{
  D.reset();nav.sync();
  assert.equal(D.getStats().shards.live,0);assert.equal(city.parts.filter(p=>p.loose).length,0,'Loose after reset');
  assert.ok(kit.members.every(p=>p.art.batch.index.array[p.art.start*6+1]===p.art.start*4+1),'Index corruption on reset');
  test.ms=rnd(performance.now()-start);report.tests.push(test);
  console.log(JSON.stringify(test))
 }
};
check('Local wall breach',t=>{
 const wall=pick(202,c=>c.name==='Window bay'&&c.home.z>-29&&c.home.y<7)[0];
 const start=wall.home.clone().add(v(.95,0,1.6)),dir=v(0,0,-1);
 t.before=nav.ray(start,dir,4);strike(wall,dir);tick(180);
 t.after=nav.ray(start,dir,4)??null;t.target=wall.id;
 assert.ok(wall.loose);assert.ok(t.before<2);assert.ok(t.after===null||t.after>2.3);
 const p=start.clone();p.y-=.75;
 for(let k=0;k<34;k++)nav.move(p,0,0,-.092,true);
 t.passed=rnd(start.z-p.z);assert.ok(t.passed>2.25&&p.z<wall.box.min.z-.34);
 const intact=pick(202,c=>c.name==='Window bay'&&!c.loose);
 assert.ok(intact.length);
});
check('Detached roof apparatus',t=>{
 const mast=pick(201,c=>c.name==='Communications mast')[0],roof=mast.supports[0];
 strike(roof,v(1,-.21,.6));tick(260);
 t.mast=physical().find(p=>p.cityId===mast.id)?.cause;
 assert.equal(t.mast,'lost-support');assert.ok(roof.loose);
});
check('Wall carried by campaign building',t=>{
 const trim=pick(53,c=>c.name==='Luminous fin')[1],wall=trim.supports[0];
 // The pointer shape is the actual retained wall, not the trim in front.
 D.blast(wall.home,3.4,94);tick(220);
 t.wall=wall.id;t.attached=trim.id;t.lost=trim.loose;
 assert.ok(wall.loose&&trim.loose);
});
check('Local building collapse',t=>{
 const list=pick(217),base=list.filter(c=>!c.supports.length);
 t.sections=list.length;t.bearingHits=base.length;
 for(const p of base){strike(p);tick(3)}
 tick(850);t.gone=list.filter(c=>c.loose).length;
 t.remaining=list.filter(c=>!c.loose).slice(0,3).map(c=>[c.name,c.supports.length,c.supports.filter(p=>p.loose).length]);
 t.nextDoor=pick(214,c=>c.loose).length;
 assert.equal(t.nextDoor,0);assert.equal(t.gone,list.length);
});
check('Station span and express',t=>{
 const piers=pick(250,c=>c.name==='Transit pier'&&Math.abs(c.home.z-92.75)<.1);
 for(const p of piers){strike(p);tick(8)}
 tick(640);t.viaduct=pick(250,c=>c.loose&&c.name==='Viaduct span').length;
 t.express=pick(251,c=>c.loose).length;
 assert.ok(t.viaduct>0);assert.ok(t.express>0);assert.ok(pick(250,c=>!c.loose&&c.name==='Viaduct span').length>0);
});
check('Museum orbit',t=>{
 for(const s of pick(235,c=>c.name==='Suspension rod'))strike(s);
 tick(500);t.links=pick(235,c=>c.loose&&c.name==='Orbital sculpture').length;
 assert.equal(t.links,56);
});
check('Observation skywalk',t=>{
 const supports=[...new Set(pick(260,c=>c.name==='Skywalk deck').flatMap(c=>c.supports).filter(c=>c.actor!==260))];
 assert.equal(supports.length,2);
 strike(supports[0],v(-.1,-1,.1));tick(180);t.first=pick(260,c=>c.name==='Skywalk deck'&&c.loose).length;
 strike(supports[1],v(.1,-1,.1));tick(480);t.second=pick(260,c=>c.name==='Skywalk deck'&&c.loose).length;
 assert.equal(t.first,2);assert.equal(t.second,5)
});
check('Safe repair of a broken window',t=>{
 const wall=pick(202,c=>c.name==='Window bay'&&c.home.z>-29&&c.home.y<7)[0];
 const dir=v(0,0,-1),player=wall.home.clone().add(v(1.58,-1.27,0));
 strike(wall,dir);tick(30);
 const blocked=D.restoreNearby(wall.home,3,player);
 t.blocked=D.getRestoreStatus().code;
 assert.equal(blocked,0);assert.equal(t.blocked,'player-overlap');assert.equal(wall.loose,true);
 assert.equal(D.getStats().shards.live,8);
 const clear=wall.home.clone().add(v(0,-1,4));
 t.repaired=D.restoreNearby(wall.home,3,clear);nav.sync();
 assert.equal(wall.loose,false);assert.equal(D.getStats().shards.live,0);
 const distance=nav.ray(wall.home.clone().add(v(.95,0,1.6)),dir,3);
 t.restoredDistance=rnd(distance);
 assert.equal(t.restoredDistance,rnd(report.tests[0].before));
 // Strike a second real component to exercise the post-repair launch path.
 strike(wall,dir);tick(150);
});
check('Rebuild supports before roof equipment',t=>{
 const mast=pick(201,c=>c.name==='Communications mast')[0],slab=mast.supports[0];
 strike(slab,v(.9,-.2,.8));tick(320);
 t.before=[mast.loose,slab.loose];assert.ok(mast.loose&&slab.loose);
 t.restored=D.restoreNearby(mast.home,5,mast.home.clone().add(v(0,35,0)));t.code=D.getRestoreStatus().code;
 assert.ok(t.restored>=2);assert.ok(!mast.loose&&!slab.loose);tick(30);
 strike(slab,v(.9,-.2,.8));tick(220);assert.ok(mast.loose&&slab.loose)
});
nav.dispose();D.dispose();writeFileSync('docs/harbour/collapse.json',JSON.stringify(report,null,2));
if(report.errors.length)process.exitCode=1;

