import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Object3D,Vector3} from 'three';
import {createFlightFeel} from '../src/flight-feel.ts';
test('automatic lift is timestep-stable and settles to hover',()=>{
 for(const hz of [30,60,120]){
  const f=createFlightFeel(),dt=1/hz;f.begin(true);let v=0,y=0;
  for(let i=0;i<2*hz;i++){v=f.lift(v,0,false,dt);y+=v*dt;}
  assert(y>2.8&&y<3.3&&v===0,'height at '+hz+'Hz: '+y);
 }
});
test('cruise, boost, reversal, dash braking are bounded',()=>{
 const f=createFlightFeel(),dt=1/60,v=new Vector3(),g=new Vector3(0,0,8);
 for(let i=0;i<60;i++)f.steer(v,g,dt);assert(v.distanceTo(g)<1e-4);
 g.set(0,0,13.6);for(let i=0;i<60;i++)f.steer(v,g,dt);assert(v.distanceTo(g)<1e-4);
 v.set(0,0,24.5);g.set(0,0,0);f.endDash();f.steer(v,g,dt);assert(v.length()>22&&v.length()<24.5);
 let distance=0;for(let i=0;i<90;i++){f.steer(v,g,dt);distance+=v.length()*dt;}
 assert.equal(v.length(),0);assert(distance<3.1,'post-dash braking distance '+distance);
 v.set(0,0,8);g.set(0,0,-8);for(let i=0;i<60;i++)f.steer(v,g,dt);assert(v.distanceTo(g)<1e-4);
});
test('lean and bank preserve middle pivot, recover for casts and ground',()=>{
 const f=createFlightFeel(),dt=1/60;
 const sample={active:true,supported:false,speed:13.6,vertical:0,turn:.8,strafe:.65,casting:false,clearance:2.05,dt};
 for(let i=0;i<45;i++)f.updatePose(sample);
 const boost=f.stats();assert(boost.flightPitch>1.08&&boost.flightPitch<1.18&&boost.flightBank<-.35&&boost.flightBank>=-.42);
 const art=new Object3D();f.pose(art);const center=art.localToWorld(new Vector3(0,.93,0));assert(center.distanceTo(new Vector3(0,.93,0))<1e-4);
 for(let i=0;i<24;i++)f.updatePose({...sample,casting:true});assert(f.stats().flightPitch<.13&&Math.abs(f.stats().flightBank)<.05);
 f.updatePose({...sample,active:false,supported:true});assert.equal(f.stats().flightPitch,0);assert.equal(f.stats().flightBank,0);
 f.begin(true);let fall=f.lift(0,-1,false,dt);assert(fall<0&&f.stats().flightLaunch===0);
});

test('real Rapier capsule launch, wall sweep, descent and floor support (CPU fixture, not Town10)',async()=>{
 const {Group,Mesh,Box3,BoxGeometry}=await import('three');
 const {createMapNavigation}=await import('../src/player-navigation.ts');
 const surface=new Group();
 function block(x,y,z,w,h,d){const m=new Mesh(new BoxGeometry(w,h,d));m.position.set(x,y,z);surface.add(m)}
 block(0,-.25,0,40,.5,40);block(5,3,0,.35,6,20);
 const nav=await createMapNavigation({surface,bounds:new Box3(new Vector3(-20,-1,-20),new Vector3(20,20,20))});
 try{
  const feet=nav.support(new Vector3()),before=feet.clone(),f=createFlightFeel(),dt=1/60;let v=0,state;
  f.begin(true);
  for(let i=0;i<120;i++){v=f.lift(v,0,false,dt);state=nav.move(feet,0,v*dt,0,true);if(state.ceiling||(state.grounded&&v<=0))v=0;}
  assert(feet.y>2.8&&feet.y<3.4&&v===0);
  const hover=feet.clone();for(let i=0;i<30;i++)nav.move(feet,0,0,0,true);assert(feet.distanceTo(hover)<.03);
  const speed=new Vector3(),goal=new Vector3(13.6,0,0);
  for(let i=0;i<80;i++){f.steer(speed,goal,dt);const prior=feet.clone();nav.move(feet,speed.x*dt,0,0,true);const resolved=(feet.x-prior.x)/dt;if(resolved+.7<speed.length())speed.set(resolved,0,0);}
  assert(feet.x<4.55&&feet.x>4.30);
  for(let i=0;i<120;i++){v=f.lift(v,-1,false,dt);state=nav.move(feet,0,v*dt,0,true);if(state.grounded||state.ceiling){v=0;if(state.grounded)break}}
  assert(state.grounded&&Math.abs(feet.y-before.y)<.05);
 }finally{nav.dispose()}
});
