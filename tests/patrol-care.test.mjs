import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createCare} from '../src/patrol-care.ts';
import {createCareer} from '../src/patrol-career.ts';
import {createPedestrianSimulation} from '../src/pedestrian-sim.ts';
import {createTrafficSimulation} from '../src/traffic-sim.ts';
const citizen=()=>createPedestrianSimulation([{name:'west',count:1,points:[[0,0,.15,false],[25,0,.15,false],[25,9,.15,false],[0,9,.15,false]],spawnPhases:[0]}]);
function rig(){
 const sim=citizen(),actor=sim.people[0],career=createCareer(),poses=[];
 let blocked=false;
 const care=createCare({career,actors:()=>sim.people,visible:()=>!blocked,restore:(_,id)=>sim.aid(id),pose:s=>poses.push(s),inform(){}});
 const hit=sim.damage({kind:'direct',sequence:'a',sourceId:'interceptor:0',targetId:actor.id,point:{x:actor.x,y:actor.y+1,z:actor.z},strength:1});
 assert.equal(hit.hits.length,1);assert.equal(actor.hp,0);care.notice(hit.hits[0]);care.notice(hit.hits[0]);
 const frame={player:new Vector3(actor.x,0,actor.z+1.2),health:100,busy:false,grounded:true};
 const ticks=n=>{for(let i=0;i<n;i++){sim.step(1/60);care.step(1/60,frame)}};
 return {care,sim,actor,frame,career,poses,ticks,block(){blocked=true}};
}
test('an existing injured walker rises, re-enters its own route and grants one credit',()=>{
 const {care,sim,actor,career,poses,ticks}=rig();
 assert.equal(care.pending(),1);assert.ok(!sim.aid(actor.id));ticks(35);care.hold(true);ticks(75);
 assert.equal(care.pending(),0);assert.equal(sim.people[0],actor);assert.equal(actor.hp,100);
 assert.equal(actor.damageState,'knockdown');ticks(160);assert.equal(actor.damageState,'normal');
 assert.ok(actor.travel>0);assert.equal(career.state.stats.rescues,1);assert.deepEqual(poses,['reach','release']);
 assert.ok(!sim.aid(actor.id));care.hold(true);ticks(100);assert.equal(career.state.stats.rescues,1);
});
for(const reason of ['cover','flight','movement','damage','cast','released key','pause'])test('interrupt aid on '+reason,()=>{
 const {care,actor,frame,career,poses,ticks,block}=rig();
 ticks(36);care.hold(true);ticks(25);assert.ok(care.state().progress>.2);
 if(reason==='cover')block();if(reason==='flight')frame.grounded=false;if(reason==='movement')frame.player.z+=6;
 if(reason==='damage')frame.health=89;if(reason==='cast')frame.busy=true;if(reason==='released key')care.hold(false);if(reason==='pause')care.cancel();
 ticks(110);assert.equal(actor.hp,0);assert.equal(career.state.stats.rescues,0);assert.deepEqual(poses,['reach','cancel']);assert.equal(care.state().progress,0);
});
test('repair preserves lane identity, clears broken lamps and respects the obstacle ahead without reward for self-inflicted damage',()=>{
 const traffic=createTrafficSimulation([{name:'east',count:1,speed:7,points:[[0,0],[60,0],[60,40],[0,40]],yieldStops:[]}]);
 const a=traffic.cars[0],book=createCareer(),arc=a.arc;
 traffic.damageById(a.id,100,'direct',15);assert.equal(a.hp,0);
 const care=createCare({career:book,actors:()=>traffic.cars,visible:()=>true,restore:(_,id)=>traffic.restore(id),pose(){},inform(){}});
 const incident={damage:100,hp:0,state:'disabled',actor:'vehicle',id:a.id,point:{x:a.x,y:1,z:a.z}};
 care.notice(incident);care.notice(incident);
 const frame={player:new Vector3(a.x,0,a.z+2.7),health:100,busy:false,grounded:true};
 care.step(.6,frame);care.hold(true);for(let i=0;i<100;i++)care.step(1/60,frame);
 assert.equal(a.arc,arc);assert.equal(a.hp,100);assert.equal(a.lamps,15);assert.equal(a.speed,0);
 assert.equal(book.state.stats.repairs,0);assert.equal(book.state.stats.collateral,1);assert.ok(!traffic.restore(a.id));
 for(let i=0;i<90;i++)traffic.step(1/60,{obstacles:[{x:a.x+a.dx*2.5,z:a.z+a.dz*2.5,radius:.65,kind:'player'}]});
 assert.ok(a.speed<.1);for(let i=0;i<140;i++)traffic.step(1/60);assert.ok(a.speed>1);
});
