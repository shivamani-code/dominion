import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3 as V} from 'three';
import {createBattlePressure} from '../src/battle-pressure.ts';
import {createPedestrianSimulation} from '../src/pedestrian-sim.ts';
import {createTrafficSimulation} from '../src/traffic-sim.ts';
import {streetBuffer} from '../src/street-audio.ts';
import {serviceRank,CAMPAIGN_ACTS,encounterFor,newCampaign,createCampaign} from '../src/patrol-campaign.ts';
import {createAirspace} from '../src/patrol-interceptors.ts';
const once=(alarm,x,z)=>alarm.pulse('shot',{x,y:1,z},1);
test('a bounded street alarm stays local, coalesces, expires, and rejects high or invalid contacts',()=>{
 const a=createBattlePressure();once(a,NaN,0);a.pulse('shot',{x:2,y:46,z:1},.99);assert.equal(a.active(),false);
 for(let i=0;i<110;i++)once(a,1+i*.018,1);assert.equal(a.stats().merges,109);
 assert.ok(a.sample(3,0)?.amount>.86);assert.equal(a.sample(36,27),undefined);
 for(let i=0;i<130;i++)once(a,i*6,7);assert.equal(a.stats().peak,18);
 a.step(0);assert.equal(a.stats().clock,0);a.step(10);assert.equal(a.active(),false);
 a.reset();assert.equal(a.stats().pulses,0);
});
test('nearby civilians run under sustained attack, keep moving, then recover while an unrelated street stays calm',()=>{
 const make=z=>({name:'sidewalk'+z,count:1,points:[[0,z,.15,false],[50,z,.15,false],[50,z+9,.15,false],[0,z+9,.15,false]],spawnPhases:[.18]});
 const a=createBattlePressure(),p=createPedestrianSimulation([make(0),make(90)]);
 const [near,far]=p.people,x=near.x,z=near.z,hp=near.hp;
 for(let i=0;i<240;i++){if(i%9===0)once(a,x-2,z);a.step(1/60);p.step(1/60,{alarm:a});}
 assert.ok(near.runDistance>5);assert.equal(far.runDistance,0);assert.equal(near.hp,hp);
 assert.ok(Math.hypot(near.x-x+2,near.z-z)>5);
 for(let i=0;i<780;i++){a.step(1/60);p.step(1/60,{alarm:a})}
 assert.ok(near.alertUntil<p.clock());assert.ok(near.speed<2.05);p.reset();assert.equal(p.stats().running,0);
});
test('a threat ahead stops traffic. Safe evacuation stays within the certified lane and respects a blocking object',()=>{
 const r={name:'loop',speed:8,count:1,yieldStops:[],points:[[0,0],[110,0],[110,90],[0,90]]};
 const a=createBattlePressure(),sim=createTrafficSimulation([r]);const c=sim.cars[0];
 for(let i=0;i<120;i++)sim.step(1/60);
 const hp=c.hp;
 once(a,c.x+c.dx*11,c.z+c.dz*11);for(let i=0;i<105;i++){a.step(1/60);sim.step(1/60,{alarm:a})}
 assert.ok(sim.stats().panicStops>=1);assert.ok(c.speed<.5);
 a.reset();const x=c.x,z=c.z;once(a,c.x-c.dx*3+3*c.dz,c.z-c.dz*3-3*c.dx);
 const debris={x:x+c.dx*10,z:z+c.dz*10,radius:1,kind:'debris',minY:0,maxY:3};
 for(let i=0;i<240;i++){a.step(1/60);sim.step(1/60,{alarm:a,obstacles:[debris]});assert.ok(Math.abs(c.slip)<=.216)}
 assert.ok(sim.stats().evaded>=1);assert.ok(Math.hypot(x-c.x,z-c.z)<9);assert.equal(c.hp,hp);
 sim.reset();assert.equal(sim.stats().panicStops,0);
});
test('eight independent, bounded original sound effects have finite envelopes and quiet endpoints',()=>{
 const sizes=new Set();
 for(const name of ['steps','crowd','brake','horn','alarm','fall','rubble','drive']){
  const x=streetBuffer(name);sizes.add(x.length);let peak=0;for(const y of x)peak=Math.max(peak,Math.abs(y));
  assert.ok(peak>.60&&peak<.83,name);assert.equal(Math.abs(x[0]),0);assert.ok(Math.abs(x.at(-1))<.01,name);
 }
 assert.equal(sizes.size,8);
});
test('four increasing districts retain 84 distinct assignments with five Basilisks and a single final Regent',()=>{
 const ids=new Set(),roster=[];
 CAMPAIGN_ACTS.forEach((a,act)=>{
   assert.equal(a.waves.length,2);
   for(let wave=0;wave<2;wave++){
    const spec=encounterFor({...newCampaign(),act,wave,onDuty:true,stage:'secure'});
    assert.equal(spec.capacity,[6,7,8,8][act]);spec.units.forEach((u,i)=>{ids.add(spec.key+':'+i);roster.push(u)});
   }
 });
 assert.equal(ids.size,84);assert.equal(roster.filter(x=>x.kind==='tank').length,5);assert.equal(roster.filter(x=>x.kind==='gunship').length,1);
 assert.equal(roster.at(-1).kind,'gunship');assert.equal(roster.at(-1).hp,680);
});
function machine(kind){
 const scene=new Scene(),down=[],shots=[],feet=new V(0,0,0);
 const air=createAirspace(scene,{clip:(o,d,m)=>d.y<-.999&&o.y<=m?o.y:undefined,visible:()=>true,
 civilian:()=>[],car:()=>[],flash(){},fire:(...args)=>shots.push(args),down:id=>down.push(id),pending:()=>0,stasis:()=>false},false);
 const ref=CAMPAIGN_ACTS.flatMap(a=>a.waves.flat()).find(u=>u.kind===kind);
 air.setEncounter({key:'test',units:[{...ref,home:[0,kind==='tank'?.15:10,-16]}]},feet);
 air.step(1/60,feet);scene.updateMatrixWorld(true);return {down,air,shots,feet};
}
test('Basilisk is a grounded machine with moving parts, real contacts, charge and a vulnerable window',()=>{
 const {air,down,shots,feet}=machine('tank');const b=air.units()[0];
 assert.ok(b.grounded);assert.ok(b.hitParts.length>5);
 let windup=false,open=false;for(let i=0;i<480;i++){air.step(1/60,feet);windup ||= b.charge>0;open ||= b.exposed>0}
 assert.ok(windup&&shots.length>0&&open);
 const o=b.p.clone().add(new V(0,0,10)),d=new V(0,0,-1),hit=air.raycast(o,d,24);
 assert.equal(hit?.id,b.id);assert.equal(air.raycast(o.clone().add(new V(0,8,0)),d,24),undefined);
 const e={kind:'direct',point:hit.point,strength:4,sequence:'real',targetId:b.id,direction:d};
 assert.equal(air.damage({...e,point:o}),0);assert.equal(air.damage(e),1);assert.equal(air.damage(e),0);
 assert.deepEqual(air.state().retired,down);assert.equal(down.length,1);air.reset();assert.deepEqual(air.state().retired,[]);air.dispose();
});
test('the Regent transitions on genuine HP changes. The same attack cannot collect multiple retirements',()=>{
 const {air,down}=machine('gunship');const b=air.units()[0];const phases=new Set();
 for(let i=1;i<36&&b.hp>0;i++){
  phases.add(b.phaseIndex);const hit={kind:'area',strength:.65,sequence:'hit'+i,point:b.p.clone(),radius:6};
  assert.equal(air.damage(hit),1);assert.equal(air.damage(hit),0);
 }
 assert.deepEqual([...phases],[1,2,3]);assert.equal(b.hp,0);assert.deepEqual(down,[b.id]);air.dispose();
});
test('old craters and unrelated siege events cannot replace fresh damage at the active landing strip',()=>{
 const state=newCampaign(),campaign=createCampaign(()=>state,()=>{});campaign.action();
 const point=[3,0,-12.6],road={center:point,changed:250,depth:1.05,revision:11};
 const frame={armor:90,paused:false,player:new V(2,.15,-22),air:{units:[]},battle:{releases:[],ground:[road],siegeImpacts:[]}};
 campaign.step(frame,1);const s=campaign.encounter();
 frame.air.encounter={key:s.key,ids:s.units.map((_,i)=>'interceptor:'+s.key+':'+i),defeated:[]};
 const valid=()=>campaign.view().objectives.find(o=>o.goal.kind==='road')?.passed;
 campaign.step(frame,2);assert.equal(valid(),false);
 frame.battle.ground=[{...road,revision:12,changed:300}];
 frame.battle.siegeImpacts=[{id:'outside',point:[30,0,-40],kind:'deform',slot:0,affected:300}];
 campaign.step(frame,3);assert.equal(valid(),false);
 frame.battle.siegeImpacts.push({id:'current',point,kind:'deform',slot:0,affected:300});
 campaign.step(frame,4);assert.equal(valid(),true);assert.equal(state.results.length,0);
});

test('protecting the city is rewarded independently of destruction points and never gates a district',()=>{
 const a={collateral:0,recoveries:0},b={collateral:1,recoveries:1},c={collateral:5,recoveries:10};
 assert.deepEqual(serviceRank([a,a,a,a]),{losses:0,breaches:0,rank:'CITY PROTECTOR'});
 assert.equal(serviceRank([a,b,a,b]).rank,'IRON SOVEREIGN');
 assert.deepEqual(serviceRank([a,b,c,a]),{losses:6,breaches:11,rank:'SIEGEBREAKER'});
});
