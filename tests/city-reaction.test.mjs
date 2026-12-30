import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {classifyCityImpact,createCityReactionDirector} from '../src/city-reaction.ts';
import {createPedestrianSimulation} from '../src/pedestrian-sim.ts';
import {createTrafficSimulation} from '../src/traffic-sim.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';
const routes=JSON.parse(fs.readFileSync(new URL('../src/assets/town10-pedestrian-routes.json',import.meta.url)));
const lanes=JSON.parse(fs.readFileSync(new URL('../src/assets/town10-traffic-routes.json',import.meta.url)));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const impact=(point,energy=1,size=4,extra={})=>({position:{...point},size,energy,kind:'release',fractured:true,...extra});
function city(){
 const p=createPedestrianSimulation(routes),t=createTrafficSimulation(lanes),warnings=[];
 const reaction=createCityReactionDirector(a=>p.impact(a.point.x,a.point.z,a.radius,a.strength),a=>t.alert(a.point.x,a.point.z,a.radius,a.strength),w=>warnings.push(w));
 const actors=p.people,taxis=t.cars;
 const obs=()=>actors.map(a=>({id:a.id,x:a.x,z:a.z,radius:.26,minY:a.y,maxY:a.y+1.84,kind:'pedestrian'}));
 const tick=(other=[])=>{reaction.step(1/60);p.step(1/60,{cars:t.stats().agents,obstacles:other});t.step(1/60,{obstacles:[...obs(),...other]});};
 const run=(seconds,other=[])=>{for(let i=0;i<Math.round(seconds*60);i++)tick(other)};
 const nearest=actors.flatMap(a=>taxis.map(c=>({a,c,d:dist(a,c)}))).sort((a,b)=>a.d-b.d)[0];
 const a=nearest.a,c=nearest.c,point={x:(a.x+c.x)/2,y:.55,z:(a.z+c.z)/2};
 return {p,t,reaction,warnings,actors,taxis,tick,run,point,a,c};
}
test('Only physically meaningful solver signals cluster: tiny contact, settling, invalid and high airy release controls',()=>{
 const q={x:1,y:.1,z:2};
 assert.equal(classifyCityImpact(impact(q,.12,.24,{kind:'contact'})),0);
 assert.equal(classifyCityImpact(impact(q,1,3,{kind:'contact',contact:{phase:'settling'}})),0);
 assert.equal(classifyCityImpact(impact({...q,x:NaN})),0);
 assert.ok(classifyCityImpact(impact(q,.35,4))>.45);
 const high=impact({...q,y:24},.30,3),ground=impact(q,.3,3,{kind:'contact',groundedContact:true});
 assert.ok(classifyCityImpact(ground)>classifyCityImpact(high));
 assert.ok(classifyCityImpact(impact(q,.12,4,{source:{id:'actual-structural-support',structural:true,cause:'lost-support'}}))>.19);
 const calls=[],d=createCityReactionDirector(v=>{calls.push(v);return 1},v=>({count:2}),()=>{});
 for(let i=0;i<80;i++)d.impact(impact({x:1+(i%5)*.12,y:.1,z:2},.35+(i%6)*.10,4));
 for(let i=0;i<20;i++)d.step(1/60);
 assert.equal(d.stats().received,80);assert.equal(d.stats().pulses,1);assert.equal(d.stats().coalesced,79);assert.equal(calls[0].strength,1);
 for(let i=0;i<20;i++){d.impact(impact(q,.5,4));d.step(1/60)}
 assert.equal(d.stats().pulses,1);assert.ok(d.stats().suppressed>0);
 d.impact(impact({x:90,y:.1,z:90}));for(let i=0;i<12;i++)d.step(1/60);
 assert.equal(d.stats().pulses,2);d.reset();assert.equal(d.stats().pulses,0);assert.equal(d.stats().pending,0);
});
test('Real Town10 source paths: nearby actors withdraw and brake, distant controls unaffected, cues originate at real cars, bounded recovery',()=>{
 const c=city();assert.equal(c.actors.length,12);assert.equal(c.taxis.length,26);
 const ids=[...c.actors,...c.taxis].map(a=>a.id),far=c.actors.filter(a=>dist(a,c.point)>20),farCars=c.taxis.filter(a=>dist(a,c.point)>20);
 const initialDist=dist(c.a,c.point),initialSpeed=c.c.speed,old={x:c.c.x,z:c.c.z};
 for(let i=0;i<45;i++)c.reaction.impact(impact({x:c.point.x+(i%4)*.08,y:.1,z:c.point.z},.86,4));
 c.run(.24);assert.ok(c.a.alertUntil>c.p.clock());assert.ok(c.c.alertUntil>c.t.clock());
 assert.ok(far.every(a=>a.alertUntil<0)&&farCars.every(a=>a.alertUntil<0));
 assert.equal(c.warnings.length,1);const w=c.warnings[0];assert.equal(w.actor,c.c.id);assert.ok(dist(w.point,old)<1.3);
 const aUntil=c.a.alertUntil,tUntil=c.c.alertUntil;
 c.run(2.0);assert.ok(c.a.reason==='flee'&&c.a.travel>1.7&&dist(c.a,c.point)>initialDist+.25);assert.ok(c.c.speed<initialSpeed*.52);
 // Actual repeating source contacts cannot blindly keep extending one episode.
 for(let i=0;i<120;i++){c.reaction.impact(impact(c.point,.73,4,{kind:'contact',groundedContact:true}));c.tick()}
 assert.ok(c.a.alertUntil<=aUntil+.3&&c.c.alertUntil<=tUntil+.3);assert.ok(dist(c.a,c.point)>initialDist+1.0);
 const carTravel=c.c.travel,pedTravel=c.a.travel;
 c.run(6.5);assert.ok(c.a.alertUntil<c.p.clock());assert.ok(c.c.alertUntil<c.t.clock());
 assert.ok(c.c.travel>carTravel+1.5&&c.a.travel>pedTravel+1.0);
 assert.deepEqual([...c.actors,...c.taxis].map(a=>a.id),ids);
 console.log('Town10 genuine route response',JSON.stringify({actor:c.a.id,vehicle:c.c.id,sourceAlert:initialDist,pedDistance:dist(c.a,c.point),carResume:c.c.travel-carTravel,pedResume:c.a.travel-pedTravel,warnings:c.warnings.length,stats:c.reaction.stats()}));
});
test('Source sidewalk escape remains obstacle-aware: never teleports, stays on authored route, and can turn away',()=>{
 const c=city(),a=c.actors[0],r=c.p.routes[a.route];
 const q=r.sample(a.arc+a.sign*2.5),hazard={x:q[0],y:q[2],z:q[1]};
 const obstacle={id:'real-debris',x:q[0],z:q[1],radius:.49,minY:q[2],maxY:q[2]+1.2,kind:'debris'};
 c.tick([obstacle]);const old={x:a.x,z:a.z},distance=dist(old,hazard),prior=a.sign;
 c.reaction.impact(impact(hazard,1,3));
 let closest=Infinity,largest=0,oldx=a.x,oldz=a.z,wrongRoute=0;
 for(let i=0;i<260;i++){c.tick([obstacle]);closest=Math.min(closest,dist(a,obstacle));largest=Math.max(largest,Math.hypot(a.x-oldx,a.z-oldz));oldx=a.x;oldz=a.z;const p=r.sample(a.arc);if(Math.hypot(a.x-p[0],a.z-p[1])>.0001)wrongRoute++}
 assert.equal(a.sign,-prior);assert.ok(dist(a,hazard)>distance+1.2);assert.ok(closest>.73&&largest<.03);assert.equal(wrongRoute,0);
});
test('Real Rapier destruction adapter emits actual release and contact into unchanged city route actors',async()=>{
 globalThis.location=new URL('http://127.0.0.1:5197/?physics=cpu');
 const c=city(),scene=new T.Scene(),p=c.point;
 // Small compact fixture, actual project fracture solver, NOT a simulated
 // cast cue. Location uses real CARLA lane/sidewalk midpoint.
 const material=new T.MeshStandardMaterial({color:0x90918a});material.name='Concrete test panel';
 const m=new T.Mesh(new T.BoxGeometry(1.8,2.2,.4),material);m.name='source_concrete_panel';m.position.set(p.x,2.8,p.z);scene.add(m);
 const d=await createImportedDestruction(scene,{objects:[m],groundY:0,maxDynamic:8,sandbox:true,feel:true});
 const signals=[];d.onImpact(e=>{signals.push({kind:e.kind,energy:e.energy,size:e.size,ground:e.groundedContact});c.reaction.impact(e)});
 const before=c.reaction.stats().received;assert.equal(before,0);
 try{
   const release=d.blast(new T.Vector3(p.x,2.8,p.z),2.4,30,new T.Vector3(0,-.25,1));
   assert.ok(release>0);
   for(let i=0;i<280;i++){d.update(1/60);c.tick()}
   assert.ok(signals.some(e=>e.kind==='release'));
   assert.ok(signals.some(e=>e.kind==='contact'));
   assert.ok(c.reaction.stats().pulses>0);
   assert.ok(c.reaction.stats().pedestrians>0||c.reaction.stats().traffic>0);
   console.log('Actual solver reaction',JSON.stringify({signals:signals.length,release,first:signals[0],contact:signals.find(e=>e.kind==='contact'),stats:c.reaction.stats()}));
 }finally{d.dispose()}
});
test('Main dispatch only sends destruction onImpact to city director; no visual spell cue triggers it',()=>{
 const main=fs.readFileSync(new URL('../src/main.ts',import.meta.url),'utf8');
 assert.match(main,/onImpact\?\.\(cityReaction\.impact\)/);
 assert.doesNotMatch(main,/event\.kind==='impact'\)\{traffic\?\.impact/);
 assert.doesNotMatch(main,/onImpact\?\.\(e=>traffic\?\.impact/);
 assert.match(main,/cityReaction\?\.reset\(\);sound\.stopCityWarning/);
});



