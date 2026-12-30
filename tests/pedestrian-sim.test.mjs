import {readFile,writeFile} from 'node:fs/promises';import path from 'node:path';import {pathToFileURL} from 'node:url';
const stage=path.resolve('evaluation/living-pedestrians-review/src');
const {createPedestrianSimulation}=await import(pathToFileURL(path.join(stage,'pedestrian-sim.ts')));
const {createTrafficSimulation}=await import(pathToFileURL(path.join(stage,'traffic-sim.ts')));
const route=JSON.parse(await readFile(path.join(stage,'assets/town10-pedestrian-routes.json'),'utf8'));
const tr=JSON.parse(await readFile(path.join(stage,'assets/town10-traffic-routes.json'),'utf8'));
const p=createPedestrianSimulation(route),cars=createTrafficSimulation(tr),r={checks:{},baseline:{},reaction:{}};
const obs=()=>p.people.map(a=>({x:a.x,z:a.z,radius:.26,minY:a.y,maxY:a.y+1.84,kind:'pedestrian'}));const carState=()=>cars.stats().agents;
const initial=p.stats();let minGap=1000,personOverlaps=0,carOverlaps=0,moving=0,crossingSamples=0,carYield=0;
function sample(){
 for(let i=0;i<p.people.length;i++){
  const a=p.people[i];for(let j=i+1;j<p.people.length;j++){const b=p.people[j],d=Math.hypot(a.x-b.x,a.z-b.z);minGap=Math.min(minGap,d);if(d<.41)personOverlaps++}
  for(const c of cars.cars){const dx=a.x-c.x,dz=a.z-c.z,localFront=dx*c.dx+dz*c.dz,localSide=dx*c.dz-dz*c.dx;
   // Actual center must never enter car physical body; both moving actors
   // share the same scene positions, not decorative animation-only stops.
   if(Math.abs(localFront)<c.halfLength-.08&&Math.abs(localSide)<c.halfWidth-.04&&a.y<1.4)carOverlaps++;
  }
  moving+=a.speed>.2?1:0;crossingSamples+=a.crossing?1:0;
 }carYield+=cars.cars.some(c=>c.reason==='pedestrian'&&c.speed<.8)?1:0;
}
sample();
for(let i=0;i<5400;i++){p.step(1/30,{cars:carState()});cars.step(1/30,{obstacles:obs()});if(i%6===0)sample()}
const after=p.stats(),t=cars.stats();r.baseline={people:after.people,sourceRoutes:route.length,peopleDistance:after.totalDistance,slowest:Math.min(...after.agents.map(a=>a.travel)),minGap,personOverlaps,carOverlaps,crossingSamples,carYield,crosswalkCarStops:t.yields.pedestrian,reasons:after.reasons};
r.checks.stableIds=initial.people===12&&after.agents.every((a,i)=>a.id===initial.agents[i].id);
r.checks.realWalking=after.totalDistance>1200&&after.agents.every(a=>a.travel>8);
r.checks.noPersonInterpenetration=personOverlaps===0;
r.checks.noCarInterpenetration=carOverlaps===0;
r.checks.sourceCrossingUsed=crossingSamples>20;
r.checks.carActuallyYields=carYield>0&&t.yields.pedestrian>0;
r.checks.idleVariety=after.reasons.idle>5;
p.reset();let a=p.people[0],target=p.routes[a.route].sample(a.arc+a.sign*3.1),seen=false,nearMin=Infinity,start=a.travel;
for(let i=0;i<220;i++){p.step(1/30,{obstacles:[{id:'player',x:target[0],z:target[1],radius:.34,minY:target[2],maxY:target[2]+1.88,kind:'player'}]});seen||=a.reason==='player';nearMin=Math.min(nearMin,Math.hypot(a.x-target[0],a.z-target[1]))}
const stopped=a.travel;for(let i=0;i<150;i++)p.step(1/30);
r.reaction.player={seen,nearMin,travelDuring:stopped-start,resume:a.travel-stopped};r.checks.playerYieldAndResume=seen&&nearMin>.43&&a.travel-stopped>2.2;
p.reset();a=p.people[0];const hx=a.x+a.dx*2.4,hz=a.z+a.dz*2.4,prior=Math.hypot(a.x-hx,a.z-hz),count=p.impact(hx,hz,5);let fled=false;
for(let i=0;i<140;i++){p.step(1/30);fled||=a.reason==='flee';}
r.reaction.alert={count,prior,distanceAfter:Math.hypot(a.x-hx,a.z-hz),traveled:a.travel,alerted:timeAlert(a,p)};r.checks.alertUsesActualActor=count>0&&fled&&r.reaction.alert.distanceAfter>prior+1.3;
p.reset();r.checks.resetStable=initial.agents.every((a,i)=>a.id===p.stats().agents[i].id&&a.position.every((v,j)=>v===p.stats().agents[i].position[j]));
await writeFile('docs/qa-pedestrians/simulation-cpu.json',JSON.stringify(r,null,2));console.log(JSON.stringify(r,null,2));if(Object.values(r.checks).some(x=>!x))process.exitCode=1;
function timeAlert(a,p){return a.alertUntil>p.clock()}
