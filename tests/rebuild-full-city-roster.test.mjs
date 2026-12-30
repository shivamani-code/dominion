import r from '../src/assets/town10-pedestrian-routes.json' with {type:'json'};
import tr from '../src/assets/town10-traffic-routes.json' with {type:'json'};
import {createPedestrianSimulation as P,prepareWalkRoute as R} from '../src/pedestrian-sim.ts';
import {town10CityTrafficRoutes} from '../src/town10-living-traffic.ts';
import {town10CityWalkNetwork} from '../src/town10-living-routes.ts';
import {createTrafficSimulation as C} from '../src/traffic-sim.ts';

const print=(data)=>console.log(JSON.stringify(data));
const expanded=town10CityWalkNetwork(r),baseline=P(r),basecars=C(tr);
const p=P(expanded),cars=C(town10CityTrafficRoutes(tr));
const checks={stableOriginals:baseline.people.every(a=>p.people.some(b=>b.id===a.id&&b.x===a.x&&b.z===a.z&&b.model===a.model)),expandedCount:p.people.length===86&&p.routes.length===16&&cars.cars.length===35,stableCars:basecars.cars.every(a=>cars.cars.some(b=>a.id===b.id&&a.x===b.x&&a.z===b.z&&a.model===b.model))};
const init=p.people.map(a=>({id:a.id,x:a.x,z:a.z,c:a.crossing}));
let overlaps=0,carOverlaps=0,vehicleOverlaps=0,crossingSamples=0,carYields=0,min=Infinity,first=[];
const start=performance.now();
function overlap(a,b){const dx=b.x-a.x,dz=b.z-a.z;if(Math.hypot(dx,dz)>5)return false;const ab=[a.dx,a.dz],ar=[-a.dz,a.dx],bb=[b.dx,b.dz],br=[-b.dz,b.dx];const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];for(const ax of [ab,ar,bb,br]){const d=Math.abs(dot([dx,dz],ax)),ra=a.halfLength*Math.abs(dot(ab,ax))+a.halfWidth*Math.abs(dot(ar,ax)),rb=b.halfLength*Math.abs(dot(bb,ax))+b.halfWidth*Math.abs(dot(br,ax));if(d>ra+rb-.03)return false;}return true;}
function sample(i){for(let a=0;a<cars.cars.length;a++)for(let b=a+1;b<cars.cars.length;b++)if(overlap(cars.cars[a],cars.cars[b])){vehicleOverlaps++;if(first.length<10)first.push({t:i/30,a:cars.cars[a].id,b:cars.cars[b].id})}for(let j=0;j<p.people.length;j++){let a=p.people[j];crossingSamples+=Number(a.crossing);for(let k=j+1;k<p.people.length;k++){let b=p.people[k],d=Math.hypot(a.x-b.x,a.z-b.z);min=Math.min(min,d);if(d<.43){overlaps++;if(first.length<10)first.push({t:i/30,a:a.id,b:b.id,d})}}
 for(let c of cars.cars){let x=a.x-c.x,z=a.z-c.z,along=x*c.dx+z*c.dz,side=x*c.dz-z*c.dx;if(Math.abs(along)<c.halfLength-.08&&Math.abs(side)<c.halfWidth-.04&&a.y<1.4){carOverlaps++;if(first.length<10)first.push({t:i/30,a:a.id,c:c.id})}}
}}
const obs=()=>p.people.map(a=>({x:a.x,z:a.z,radius:.26,minY:a.y,maxY:a.y+1.84,kind:'pedestrian'}));sample(0);
for(let i=1;i<5400;i++){p.step(1/30,{cars:cars.stats().agents});cars.step(1/30,{obstacles:obs()});if(cars.cars.some(c=>c.reason==='pedestrian'&&c.speed<.8))carYields++;sample(i)}
const minTravel=Math.min(...p.people.map(a=>a.travel)),totalDistance=p.stats().totalDistance,slowest=p.people.slice().sort((a,b)=>a.travel-b.travel).slice(0,10).map(a=>[a.id,a.travel]);
Object.assign(checks,{noBodyOverlap:overlaps===0&&min>.44,noCarBodyOverlap:carOverlaps===0,noVehicleOverlap:vehicleOverlaps===0,allActorsReallyMoved:minTravel>12&&totalDistance>7500,crossingWithVehicleYield:crossingSamples>100&&carYields>0,trafficRemainsMoving:cars.stats().moving>10});
const resetBefore=JSON.stringify(init);p.reset();checks.resetPositionsExactly=JSON.stringify(p.people.map(a=>({id:a.id,x:a.x,z:a.z,c:a.crossing})))===resetBefore;
print({checks,overlaps,carOverlaps,vehicleOverlaps,min,first,totalDistance,minTravel,crossingSamples,carYields,seconds:(performance.now()-start)/1000,slowest});
if(Object.values(checks).some(v=>!v))process.exitCode=1;

