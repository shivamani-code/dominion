import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';import path from 'node:path';
const stage=process.env.TRAFFIC_SRC||'evaluation/traffic-damage-review/src';
const {createTrafficSimulation}=await import(pathToFileURL(path.resolve(stage,'traffic-sim.ts')));
const input=JSON.parse(await readFile(path.resolve(stage,'assets/town10-traffic-routes.json'),'utf8'));
const sim=createTrafficSimulation(input),r={checks:{},baseline:{},obstacle:{},impact:{},road:{}};
const finite=c=>[c.x,c.z,c.dx,c.dz,c.speed,c.arc,c.travel].every(Number.isFinite);
function overlap(a,b){
 const dx=b.x-a.x,dz=b.z-a.z;if(Math.hypot(dx,dz)>5)return false;
 const ab=[a.dx,a.dz],ar=[-a.dz,a.dx],bb=[b.dx,b.dz],br=[-b.dz,b.dx];
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
 for(const ax of [ab,ar,bb,br]){
  const d=Math.abs(dot([dx,dz],ax)),ra=a.halfLength*Math.abs(dot(ab,ax))+a.halfWidth*Math.abs(dot(ar,ax)),rb=b.halfLength*Math.abs(dot(bb,ax))+b.halfWidth*Math.abs(dot(br,ax));
  if(d>ra+rb-.03)return false;
 }return true;
}
let intersect=0,minimum=1e9;for(let i=0;i<4800;i++){
 sim.step(1/30);if(i%3===0)for(let x=0;x<sim.cars.length;x++)for(let y=x+1;y<sim.cars.length;y++){
   const a=sim.cars[x],b=sim.cars[y];minimum=Math.min(minimum,Math.hypot(a.x-b.x,a.z-b.z));if(overlap(a,b))intersect++;
 }
}
const base=sim.stats();r.baseline={totalDistance:base.totalDistance,slowest:base.slowest,vehicles:base.vehicles,yields:base.yields,maxSpeed:base.maxSpeed,overlappingSamples:intersect,minCenterDistance:minimum};
r.checks.stableIds=base.vehicles===26&&new Set(sim.cars.map(c=>c.id)).size===26;
r.checks.motion=base.slowest>300&&sim.cars.every(finite);
r.checks.noCollisionBetweenCars=intersect===0;
r.checks.crossingBrakes=base.yields.crossing>0;
function witness(kind){
 sim.reset();let c=sim.cars[0],track=sim.routes[c.route];let p=track.sample(c.arc+12),reasonSeen=false,endedMin=Infinity;
 for(let i=0;i<360;i++){sim.step(1/30,{obstacles:[{x:p[0],z:p[1],radius:kind==='player'?.39:1.05,kind}]});if(c.reason===kind)reasonSeen=true;endedMin=Math.min(endedMin,Math.hypot(c.x-p[0],c.z-p[1]));}
 const stopSpeed=c.speed,stoppedTravel=c.travel,distance=Math.hypot(c.x-p[0],c.z-p[1]);for(let i=0;i<180;i++)sim.step(1/30);
 return {reasonSeen,stopSpeed,distance,endedMin,resumeDistance:c.travel-stoppedTravel};
}
r.obstacle.player=witness('player');r.obstacle.debris=witness('debris');r.checks.playerYield=r.obstacle.player.reasonSeen&&r.obstacle.player.stopSpeed<.4&&r.obstacle.player.endedMin>2.4&&r.obstacle.player.resumeDistance>8;
r.checks.debrisYield=r.obstacle.debris.reasonSeen&&r.obstacle.debris.stopSpeed<.4&&r.obstacle.debris.endedMin>3.1&&r.obstacle.debris.resumeDistance>8;
sim.reset();let a=sim.cars[0];const count=sim.impact(a.x,a.z,5);for(let i=0;i<50;i++)sim.step(.03);r.impact={count,reason:a.reason,speed:a.speed};r.checks.actualImpactBrake=count>=1&&a.reason==='impact'&&a.speed<.4;
sim.reset();a=sim.cars[0];let q=sim.routes[a.route].sample(a.arc+11),seen=false;for(let i=0;i<300;i++){sim.step(1/30,{roadBlocked:(x,z)=>Math.hypot(x-q[0],z-q[1])<1.8});seen||=a.reason==='road'}r.road={seen,stopSpeed:a.speed};r.checks.roadDamageYield=seen&&a.speed<.4;
await mkdir('docs/qa-living-city',{recursive:true});await writeFile('docs/qa-living-city/traffic-damage-baseline-regression-cpu.json',JSON.stringify(r,null,2));console.log(JSON.stringify(r,null,2));if(Object.values(r.checks).some(x=>!x))process.exitCode=1;
