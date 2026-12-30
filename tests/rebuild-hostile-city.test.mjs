import assert from 'node:assert/strict';
import pedRoutes from '../src/assets/town10-pedestrian-routes.json' with {type:'json'};
import carRoutes from '../src/assets/town10-traffic-routes.json' with {type:'json'};
import {town10CityWalkNetwork} from '../src/town10-living-routes.ts';
import {town10CityTrafficRoutes} from '../src/town10-living-traffic.ts';
import {createPedestrianSimulation as P} from '../src/pedestrian-sim.ts';
import {createTrafficSimulation as C} from '../src/traffic-sim.ts';
import {createCityReactionDirector} from '../src/city-reaction.ts';
import {pedestrianObstacles} from '../src/pedestrian-pose.ts';
const p=P(town10CityWalkNetwork(pedRoutes)),c=C(town10CityTrafficRoutes(carRoutes));
const warnings=[],director=createCityReactionDirector(
 a=>p.impact(a.point.x,a.point.z,a.radius,a.strength,a.urgency),a=>c.alert(a.point.x,a.point.z,a.radius,a.strength,a.urgency),a=>warnings.push(a)
);
let checks={},details={};
const check=(n,v)=>{checks[n]=!!v;if(!v)console.error('FAIL',n)};
const step=(obs=[],dt=1/30)=>{director.step(dt);p.step(dt,{obstacles:obs,cars:c.stats().agents});c.step(dt,{obstacles:p.people.flatMap(a=>pedestrianObstacles(a,p.clock()))})};
for(let i=0;i<54;i++)step();
const point={x:0,y:5,z:-16},dir={x:0,y:-.7,z:-.7},prior=p.people.map(a=>({id:a.id,x:a.x,z:a.z,travel:a.travel,hp:a.hp}));
const high=director.hostileShot({x:0,y:55,z:-16},dir);
const immediate=director.hostileShot(point,dir),duplicate=director.hostileShot(point,dir);
const alerted=p.people.filter(a=>a.urgentUntil>p.clock()),alertCars=c.cars.filter(a=>a.alertUntil>c.clock());
check('near actual discharge immediately alerts several real civilians and cars',immediate&&alerted.length>=3&&alertCars.length>=1&&director.stats().hostileShots===3);
check('same discharge suppressed and distant high altitude shot does not panic town',!duplicate&&!high&&director.stats().immediate===1&&director.stats().highAltitudeSkipped===1);
check('alert is never actor damage',p.people.every(a=>a.hp===100)&&c.cars.every(a=>a.hp===100)&&p.damageStats().applied===0&&c.damageStats().damageEvents===0);
const close=alerted[0],beforeTravel=close.travel,beforeDist=Math.hypot(close.x-point.x,close.z-point.z),distant=p.people.find(a=>Math.hypot(a.x-point.x,a.z-point.z)>70);
let min=Infinity,overlaps=0,carOverlaps=0,brakeSeen=false,pedRun=false,brace=false;
for(let i=0;i<360;i++){
 if(i<160&&i>0&&i%24===0)director.hostileShot(point,dir);
 step();brakeSeen||=alertCars.some(x=>x.braking&&x.reason==='impact');pedRun||=alerted.some(x=>x.reason==='flee'&&x.speed>.95);brace||=alerted.some(x=>x.attention?.kind==='brace');
 for(let j=0;j<p.people.length;j++){const a=p.people[j];for(let k=j+1;k<p.people.length;k++){const b=p.people[k],d=Math.hypot(a.x-b.x,a.z-b.z);min=Math.min(min,d);if(d<.41)overlaps++;}
  for(const b of c.cars){const x=a.x-b.x,z=a.z-b.z;if(Math.abs(x*b.dx+z*b.dz)<b.halfLength-.08&&Math.abs(x*b.dz-z*b.dx)<b.halfWidth-.04&&a.y<1.4)carOverlaps++}
 }
}
check('physical movement, bracing and lane emergency brakes caused by actual local shot',pedRun&&brace&&brakeSeen&&close.travel-beforeTravel>1.2);
check('no collision while people evacuate and vehicles brake',overlaps===0&&carOverlaps===0);
check('no fake distant panic and alert fades after real shots stop',distant.alertUntil<=p.clock()&&alerted.every(a=>a.urgentUntil<=p.clock())&&c.cars.some(v=>v.speed>3&&v.reason==='cruise'));
details.escape={near:alerted.map(a=>a.id),cars:alertCars.map(a=>a.id),minCenterGap:min,overlaps,carOverlaps,travel:close.travel-beforeTravel,distanceBefore:beforeDist,distanceAfter:Math.hypot(close.x-point.x,close.z-point.z),brakeSeen,brace};
const hit=p.people.find(a=>a.id==='walker:0:0'),originalId=hit.id;
const transition=p.damage({kind:'direct',targetId:hit.id,sourceId:'interceptor:fixture',strength:1,point:{x:hit.x,y:hit.y+.9,z:hit.z},sequence:'actual-hostile-contact'});
const alert=director.hostileContact(transition.hits[0].point,transition.hits[0].strength,'contact');
check('one resolved fictional contact downs exactly that actor; crowd panic leaves bystanders unharmed',alert&&transition.hits.length===1&&hit.hp===0&&p.people.filter(a=>a.hp===0).length===1);
for(let i=0;i<18;i++)step();
const aid=p.aid(originalId);for(let i=0;i<150;i++)step();
check('same original actor can recover and return to actual movement',aid&&hit.hp===100&&hit.damageState==='normal'&&hit.speed>0);
p.reset();c.reset();director.reset();
const walker=p.people[0],path=p.routes[walker.route],blockers=[-1,1].map((s,i)=>{const q=path.sample(walker.arc+s*.75);return{id:'debris:'+i,x:q[0],z:q[1],radius:.36,minY:q[2],maxY:q[2]+1,kind:'debris'}});
step(blockers);
director.hostileContact({x:walker.x,y:1,z:walker.z},1,'crash');
let sheltered=false;for(let i=0;i<50;i++){step(blockers);sheltered||=walker.reason==='shelter'}
check('blocked real sidewalk causes shelter without clipping into source obstacle',sheltered&&walker.speed<.10&&walker.hp===100);
for(let i=0;i<210;i++)step();
check('cleared path returns to real motion',walker.travel>2&&walker.damageState==='normal');
details.shelter={sheltered,recovered:walker.travel,director:director.stats(),warnings:warnings.length};
console.log(JSON.stringify({checks,details},null,2));if(Object.values(checks).some(v=>!v))process.exitCode=1;
