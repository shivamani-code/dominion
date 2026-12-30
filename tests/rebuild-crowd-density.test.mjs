import r from '../src/assets/town10-pedestrian-routes.json' with {type:'json'};
import tr from '../src/assets/town10-traffic-routes.json' with {type:'json'};
import {createPedestrianSimulation as P,prepareWalkRoute as R} from '../src/pedestrian-sim.ts';
import {town10LivingRoutes} from '../src/town10-living-routes.ts';
import {createTrafficSimulation as C} from '../src/traffic-sim.ts';

const print=(data)=>console.log(JSON.stringify(data));
const expanded=town10LivingRoutes(r),baseline=P(r);
const p=P(expanded),cars=C(tr);
const checks={stableOriginals:baseline.people.every(a=>p.people.some(b=>b.id===a.id&&b.x===a.x&&b.z===a.z&&b.model===a.model)),expandedCount:p.people.length===33};
const init=p.people.map(a=>({id:a.id,x:a.x,z:a.z,c:a.crossing}));
let overlaps=0,carOverlaps=0,crossingSamples=0,carYields=0,min=Infinity,first=[];
function sample(i){for(let j=0;j<p.people.length;j++){let a=p.people[j];crossingSamples+=Number(a.crossing);for(let k=j+1;k<p.people.length;k++){let b=p.people[k],d=Math.hypot(a.x-b.x,a.z-b.z);min=Math.min(min,d);if(d<.43){overlaps++;if(first.length<10)first.push({t:i/30,a:a.id,b:b.id,d})}}
 for(let c of cars.cars){let x=a.x-c.x,z=a.z-c.z,along=x*c.dx+z*c.dz,side=x*c.dz-z*c.dx;if(Math.abs(along)<c.halfLength-.08&&Math.abs(side)<c.halfWidth-.04&&a.y<1.4){carOverlaps++;if(first.length<10)first.push({t:i/30,a:a.id,c:c.id})}}
}}
const obs=()=>p.people.map(a=>({x:a.x,z:a.z,radius:.26,minY:a.y,maxY:a.y+1.84,kind:'pedestrian'}));sample(0);
for(let i=1;i<5400;i++){p.step(1/30,{cars:cars.stats().agents});cars.step(1/30,{obstacles:obs()});if(cars.cars.some(c=>c.reason==='pedestrian'&&c.speed<.8))carYields++;sample(i)}
const minTravel=Math.min(...p.people.map(a=>a.travel)),totalDistance=p.stats().totalDistance;
Object.assign(checks,{noBodyOverlap:overlaps===0&&min>.44,noCarBodyOverlap:carOverlaps===0,allActorsReallyMoved:minTravel>14&&totalDistance>3100,crossingWithVehicleYield:crossingSamples>100&&carYields>0,trafficRemainsMoving:cars.stats().moving>10});
const resetBefore=JSON.stringify(init);p.reset();checks.resetPositionsExactly=JSON.stringify(p.people.map(a=>({id:a.id,x:a.x,z:a.z,c:a.crossing})))===resetBefore;
print({checks,overlaps,carOverlaps,min,first,totalDistance,minTravel,crossingSamples,carYields});
if(Object.values(checks).some(v=>!v))process.exitCode=1;

