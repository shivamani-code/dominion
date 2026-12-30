import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Group,Mesh,BoxGeometry,Box3,Vector3 as V} from 'three';
import {createMapNavigation} from '../src/player-navigation.ts';
import {createAirspace,PATROL_ROSTER} from '../src/patrol-interceptors.ts';
import {PATROL_ENEMY_DIMENSIONS} from '../src/patrol-enemy-art.ts';
import {CAMPAIGN_ACTS} from '../src/patrol-campaign.ts';
import {preparePatrolEnemyArt} from '../src/patrol-enemy-art.ts';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {readFile} from 'node:fs/promises';
import {Texture} from 'three';
const v=(...x)=>new V(...x),classes=Object.keys(PATROL_ROSTER);
const unit=(kind,home,hp=220,role='guardian')=>({kind,home,hp,role,delay:.02,agility:1,charge:.85});
const attack=(air,u,sequence,strength=.15)=>{
 const target=v(...u.aimCenter),o=target.clone().add(v(0,0,12)),d=target.clone().sub(o).normalize();
 const hit=air.raycast(o,d,22);assert.equal(hit?.id,u.id,JSON.stringify({u,hit}));assert(air.damage({kind:'direct',targetId:u.id,point:hit.point,strength,sequence,direction:d})===1);return hit;
};
if(process.env.ROSTER_LICENSED==='1'){
 const loader=new GLTFLoader();loader.register(()=>({name:'CPU-image-stub-only',loadTexture:()=>Promise.resolve(new Texture())}));
 const load=async path=>{const b=await readFile(new URL(path,import.meta.url));return loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')};
 const s=await load('../public/assets/enemy/sable-mech.glb'),m=await load('../public/assets/pedestrians/walker-male.glb'),scene=new Scene(),source=new Group();
 source.name='Sable Warden imported mech';source.animations=s.animations;source.add(s.scene);source.visible=false;scene.add(source);
 const ready=await preparePatrolEnemyArt(scene,m,{loadAsync(){throw Error('Expected licensed source reuse')}});
 assert(ready.usedExistingSable&&ready.usedExistingMale&&!ready.failures.length);
}
async function setup({roof=false,blocked=false}={}){
 const scene=new Scene(),surface=new Group(),events={fire:[],flash:[],down:[],steps:[],stomps:[],deploy:[]};let frozen=false;
 const add=(x,y,z,w,h,d)=>{const m=new Mesh(new BoxGeometry(w,h,d));m.position.set(x,y,z);surface.add(m);return m;};
 add(0,-.25,0,135,.5,135);
 if(roof)add(-24,5.75,0,8,.5,8);
 if(blocked)add(12,2,0,2.8,4,4);
 const nav=await createMapNavigation({surface,bounds:new Box3(v(-65,-5,-65),v(65,65,65))});
 const air=createAirspace(scene,{civilian:()=>[],car:()=>[],visible:()=>true,clip:(o,d,max)=>nav.ray(o,d,max),pending:()=>0,
   fire:(id,p,d,heavy,kind)=>events.fire.push({id,p:p.clone(),d:d.clone(),heavy,kind}),
   flash:(k,p,d,id,kind,strength)=>events.flash.push({k,p:p.clone(),id,kind,strength}),
   down:(id,kind)=>events.down.push({id,kind}),stasis:()=>frozen,
   footstep:(id,kind,p,strength)=>events.steps.push({id,kind,p:p.clone(),strength}),
   deploy:(id,kind,p,grounded)=>events.deploy.push({id,kind,p:p.clone(),grounded}),
   stomp:(id,p,radius,strength)=>events.stomps.push({id,p:p.clone(),radius,strength})},false);
 const step=(n,feet=v(20,0,-20))=>{for(let i=0;i<n;i++)air.step(1/60,feet)};
 const get=()=>air.state().units;
 return {air,nav,events,get,step,setFreeze:x=>frozen=x,close(){air.dispose();nav.dispose();for(const m of surface.children){m.geometry.dispose();m.material.dispose()}}};
}
test('six distinct actual art classes have true hit surfaces, ground support, bounded live roster and unique defeat IDs',async()=>{
 const q=await setup({roof:true});
 try{
  const homes=[[-24,.2,0],[-8,.2,0],[8,.2,0],[22,9,0],[-24,13,-23],[2,13,-23]];
  const spec={key:'mixed-proof',units:classes.map((k,i)=>unit(k,homes[i],160))};
  q.air.setEncounter(spec);let units=q.get();assert.equal(units.length,6);assert.deepEqual(q.air.state().encounter.unplaced,[]);
  assert.deepEqual(units.map(u=>u.kind),classes);
  for(const u of units){
   const ground=PATROL_ROSTER[u.kind].ground,expected=PATROL_ENEMY_DIMENSIONS[u.kind];
   assert.equal(u.grounded,ground);assert.equal(u.airborne,!ground);
   if(ground){assert(Math.abs(u.rootPosition[1])<.12,'ground spawn must be on road even if roof above');assert(Math.abs(u.p[1]-expected.height*.5)<.20);}
   else assert(u.p[1]>7);
   assert(Math.abs(u.half[0]*2-expected.width)<.75,JSON.stringify({kind:u.kind,measured:u.half,expected:expected.width}));
   if(ground&&process.env.ROSTER_LICENSED==='1'){
    const b=q.air.units().find(b=>b.id===u.id);
    assert(b.art.source?.sourceBones>20&&b.hitParts.length>=10&&b.hitParts.every(h=>!h.node.isSkinnedMesh),'licensed source must use actual weighted bone-local contact volumes');
   }
  }
  const gun=units.find(u=>u.kind==='gunship'),wingRay=v(gun.p[0]+3.3,gun.p[1],gun.p[2]+12),wing=q.air.raycast(wingRay,v(0,0,-1),25);
  assert(wing?.id===gun.id,'visible gunship outer wing has actual independent hit surface, not drone radius');
  const before=units.map(u=>u.hp);
  for(let i=0;i<units.length;i++)attack(q.air,units[i],'single-'+i,.18);
  assert(q.get().every((u,i)=>u.hp<before[i]&&u.hp>0));
  assert(q.air.audioSources().every(b=>b.explicitSteps&&b.position instanceof V));
  q.setFreeze(true);const frozen=q.get().map(u=>u.p);q.step(16);assert(q.get().every((u,i)=>u.frozen&&v(...u.p).distanceTo(v(...frozen[i]))===0));q.setFreeze(false);
  for(const u of q.get()){
    for(let j=0;j<6;j++){const now=q.get().find(x=>x.id===u.id);if(!now||now.hp<=0)break;attack(q.air,now,'defeat-'+u.id+'-'+j,1);}
  }
  assert.equal(new Set(q.events.down.map(x=>x.id)).size,6);assert.equal(q.events.down.length,6);
  assert.deepEqual(q.air.state().encounter.defeated.sort(),spec.units.map((_,i)=>'interceptor:mixed-proof:'+i));
  assert(!q.air.setEncounter(spec),'same wave cannot recreate defeated units');
  console.log('mixed actual art',units.map(u=>({class:u.kind,p:u.p,half:u.half,grounded:u.grounded})));
 }finally{q.close();}
});
test('over-capacity assigned group rolls legitimate reserves after defeat at bounded population and preserves all stable IDs',async()=>{
 const q=await setup();
 try{
  const feet=v(0,0,0),view=v(0,0,-1),spec={key:'rolling-proof',capacity:8,units:[
    unit('soldier',[-22,.2,0],100),unit('robot',[-12,.2,0],120),unit('mech',[12,.2,0],140),
    unit('drone',[22,8,-14],100),unit('heavyDrone',[-22,11,-14],120),unit('gunship',[8,15,-22],160),
    unit('soldier',[-16,.2,12],100),unit('robot',[16,.2,12],100),
    // Deliberately authored too close/in-front: reserve safety must find
    // a real separate road/air route, not teleport within player contact.
    unit('soldier',[0,.2,-1.5],100),unit('robot',[0,.2,-2.2],115),
    unit('heavyDrone',[0,4,-2],125),unit('mech',[4,.2,3],135)]};
  q.air.setEncounter(spec,feet,view);let e=q.air.state().encounter;
  const ids=spec.units.map((_,i)=>'interceptor:rolling-proof:'+i);
  assert.equal(e.active.length,8);assert.equal(e.ids.length,12);assert.deepEqual(e.ids,ids);
  assert.deepEqual(e.queued,ids.slice(8));assert.equal(q.events.deploy.length,0);
  assert.equal(q.air.damage({kind:'direct',targetId:ids[10],sequence:'not-a-real-spawn',point:v(0,4,-2),strength:1}),0);
  const kill=(id)=>{
   for(let j=0;j<6;j++){
    const state=q.get().find(u=>u.id===id);if(!state||state.hp<=0)return;
    const u=q.air.units().find(b=>b.id===id);let hit;
    for(const {node,box} of u.hitParts){const center=box.getCenter(v()).applyMatrix4(node.matrixWorld);
      for(const direction of [v(0,0,1),v(0,0,-1),v(1,0,0),v(-1,0,0),v(0,1,0)]){
        const o=center.clone().addScaledVector(direction,4),h=q.air.raycast(o,direction.clone().negate(),9);
        if(h?.id===id){hit=h;break;}
      }if(hit)break;
    }
    assert(hit,id+' actual part ray');assert.equal(q.air.damage({kind:'direct',targetId:id,point:hit.point,sequence:'rolling-'+id+'-'+j,strength:1}),1);
   }
   assert(q.air.state().encounter.defeated.includes(id),id+' should be defeated only by applied combat');
  };
  const check=()=>{
    const s=q.air.state(),e=s.encounter;assert.deepEqual(e.ids,ids);
    assert(e.active.length<=8&&s.units.filter(u=>u.hp<=0).length<=1&&s.units.length<=9);
    assert(!e.queued.some(id=>e.defeated.includes(id)||e.active.includes(id)));
    assert.equal(e.active.length+e.queued.length+e.defeated.length,12);
    return e;
  };
  kill(ids[0]);kill(ids[1]);q.step(39,feet);e=check();assert.equal(e.defeated.length,2);assert.equal(e.queued.length,4);assert.equal(q.events.deploy.length,0,'no instant replacement before actual hold-off');
  q.step(26,feet);e=check();assert.equal(e.active.length,8);assert.equal(e.queued.length,2);assert.equal(q.events.deploy.length,2);
  assert(e.lastDeployment.time>=.72&&e.lastDeployment.time<1.1);
  for(const d of q.events.deploy){
    assert(d.grounded);assert(d.p.distanceTo(feet)>7.2);assert(Math.abs(d.p.y)<.04);
    const bearing=d.p.clone().sub(feet.clone().add(v(0,1.3,0))).normalize();assert(bearing.dot(view)<.68,'safe alternate must prefer out-of-view');
  }
  // More simultaneous actual defeats, then all remaining assigned contacts,
  // including air reinforcements, are individually encountered and defeated.
  kill(ids[2]);kill(ids[3]);for(let i=0;i<84;i++){q.step(1,feet);check();}
  e=check();assert.equal(e.queued.length,0);assert.equal(e.active.length,8);assert.equal(e.reinforcements,4);
  assert.deepEqual(q.events.deploy.map(x=>x.id),ids.slice(8));
  for(const id of [...e.active])kill(id);
  q.step(1,feet);e=check();assert.deepEqual([...e.defeated].sort(),[...ids].sort());assert.equal(e.active.length,0);assert.equal(q.events.down.length,12);assert.equal(new Set(q.events.down.map(d=>d.id)).size,12);
  q.step(260,feet);assert.equal(check().active.length,0);assert.equal(q.air.setEncounter(spec,feet,view),false);assert.equal(q.events.deploy.length,4);
  console.log('rolling reserve proof',{assigned:ids.length,cap:e.activeCap,corpseCap:e.corpseCap,actualDefeats:e.defeated.length,deployments:q.events.deploy.map(d=>({id:d.id,kind:d.kind,at:d.p.toArray(),grounded:d.grounded}))});
 }finally{q.close()}
});
test('blocked ground spawn searches genuine nearby support instead of jumping to cover roof or skipping encounter',async()=>{
 const q=await setup({blocked:true});
 try{
  q.air.setEncounter({key:'obstructed',units:[unit('robot',[12,.2,0])]});
  const a=q.get()[0];assert(a&&a.placed!==false);assert(Math.abs(a.rootPosition[1])<.12);assert(Math.hypot(a.p[0]-12,a.p[2])>1.7);assert.deepEqual(q.air.state().encounter.unplaced,[]);
 }finally{q.close()}
});
test('overflow falling bodies retain actual source collision after their visible art retires; no fake crash in culling',async()=>{
 const q=await setup();
 try{
   const spec={key:'all-falling',capacity:6,units:Array.from({length:6},(_,i)=>unit(i===0?'gunship':'drone',[-30+i*12,15+i*.7,0],20))};
   q.air.setEncounter(spec);const state=q.air.state();assert.equal(state.encounter.active.length,6);
   for(const u of q.get())attack(q.air,u,'airfall-'+u.id,1);
   q.step(1);const early=q.air.state();assert.equal(early.units.length,2);
   assert.equal(early.encounter.falling.length,6);
   assert.equal(q.events.flash.filter(e=>e.k==='crash').length,0,'disposal by itself cannot emit crash');
   for(let i=0;i<300&&q.air.state().encounter.falling.length;i++)q.step(1);
   const after=q.air.state(),impacts=q.events.flash.filter(e=>e.k==='crash');
   assert.deepEqual(after.encounter.falling,[]);assert.equal(impacts.length,6);
   assert.equal(new Set(impacts.map(e=>e.id)).size,6);
   assert(impacts.every(e=>Math.abs(e.p.y)<.07),'actual ray/source ground contact rather than floating center');
   assert(after.units.length<=2);console.log('physical aftermath under render cap',{visibleOnFirstFrame:early.units.length,actualFalling:early.encounter.falling.length,actualSourceCrashes:impacts.length});
 }finally{q.close()}
});
test('ground infantry walk on source, planted foot contacts and Bind lift/release restore real support; never hover after normal patrol',async()=>{
 const q=await setup();
 try{
  q.air.setEncounter({key:'foot',units:[unit('soldier',[0,.2,0],220)]});
  const a=q.get()[0];q.step(190,v(13,0,0));const b=q.get()[0];
  assert(b.grounded&&b.p[0]>a.p[0]+3&&b.speed>.3&&Math.abs(b.rootPosition[1])<.12);
  assert(q.events.steps.length>0&&q.events.steps.every(e=>e.kind==='soldier'&&Math.abs(e.p.y)<.02));
  const hold=v(...b.p).add(v(0,2.65,0));assert(q.air.grip(hold,true,v(5,2,0)));
  q.air.grip(hold.clone().add(v(0,4,0)),true,v(5,2,0));q.step(60,v(13,0,0));
  const raised=q.get()[0];assert(raised.bound&&raised.airborne&&raised.p[1]>b.p[1]+2);
  q.air.release();q.step(180,v(13,0,0));const settled=q.get()[0];assert(settled.grounded&&!settled.bound&&Math.abs(settled.rootPosition[1])<.12);
  console.log('ground and actual foot plants',{walk:b.p,stepCount:q.events.steps.length,boundY:raised.p[1],settledRootY:settled.rootPosition[1]});
 }finally{q.close()}
});
test('giant mech and gunship have non-invulnerable guard, actual charge/contact and readable exposed counter window',async()=>{
 const q=await setup();
 try{
  q.air.setEncounter({key:'mech',units:[unit('mech',[0,.2,0],420)]});
  let u=q.get()[0],before=u.hp;attack(q.air,u,'guarded',.2);u=q.get()[0];const guardDamage=before-u.hp;assert(guardDamage>0&&guardDamage<19);
  for(let i=0;i<260&&!q.events.stomps.length;i++)q.step(1,v(4,0,0));
  assert.equal(q.events.stomps.length,1);const contact=q.events.stomps[0];assert(Math.abs(contact.p.y)<.02&&contact.radius>5);
  u=q.get()[0];assert.equal(u.phase,'exposed');assert(u.exposed>1.8);before=u.hp;attack(q.air,u,'exposed',.2);assert(before-q.get()[0].hp>guardDamage*1.6);
  q.air.setEncounter({key:'gunship',units:[unit('gunship',[0,12,0],440)]});
  u=q.get()[0];assert(u.airborne&&u.half[0]>3.5);before=u.hp;attack(q.air,u,'closed-air',.2);const closed=before-q.get()[0].hp;
  for(let i=0;i<300&&!q.events.fire.some(f=>f.kind==='gunship');i++)q.step(1,v(4,12,0));
  const shot=q.events.fire.find(f=>f.kind==='gunship');assert(shot?.heavy&&shot.p.y>5&&Math.abs(shot.d.length()-1)<1e-5);
  u=q.get()[0];assert.equal(u.phase,'exposed');before=u.hp;attack(q.air,u,'open-air',.2);assert(before-q.get()[0].hp>closed*1.6);
  console.log('heavy genuine windows',{mechGuardDamage:guardDamage,gunshipGuardDamage:closed,gunshipOpenDamage:before-q.get()[0].hp,stomp:contact.p.toArray(),gunshipMuzzle:shot.p.toArray()});
 }finally{q.close()}
});
