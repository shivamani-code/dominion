import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createWorldPresentation} from '../src/world-presentation.ts';
import {createCameraFeel} from '../src/camera-feel.ts';
import {createTownDaylight} from '../src/lighting.ts';

const setup=()=>{const scene=new T.Scene(),camera=new T.PerspectiveCamera(66,16/9,.07,320);camera.position.set(2,3,8);camera.lookAt(0,1,0);camera.updateMatrixWorld();const presentation=createWorldPresentation(scene,'medium');return {scene,camera,presentation};};
const socket=()=>({right:new T.Vector3(.5,1.5,0),left:new T.Vector3(-.5,1.5,0)});
const state=(selected,active=true,extra={})=>({selected,active,target:[0,2,-4],targetHit:true,progress:.75,affectedNow:0,...extra});
test('world presentation shows actual held socket(s) and live field bodies only',()=>{
 const {presentation:p,camera}=setup();p.update(.016,camera,state(1),socket());assert.equal(p.stats().activeHands,1);
 p.update(.016,camera,state(3,true,{affectedNow:0}),socket());assert.equal(p.stats().activeHands,2);assert.equal(p.stats().targetFieldVisible,false);
 p.update(.016,camera,state(3,true,{affectedNow:3}),socket());assert.equal(p.stats().targetFieldVisible,true);
 p.update(.016,camera,state(6,true,{stasisAffected:999,stasisBodies:0}),socket());assert.equal(p.stats().targetFieldVisible,false,'cumulative stasis applications are not actual held bodies');
 p.update(.016,camera,state(6,true,{stasisBodies:2}),socket());assert.equal(p.stats().targetFieldVisible,true);
 p.update(.016,camera,state(6,false,{stasisBodies:2}),null);assert.equal(p.stats().activeHands,0);assert.equal(p.stats().targetFieldVisible,false);p.dispose();
});
test('world heat presentation observes burning source points, excludes frozen/false and respects capacity',()=>{
 const {presentation:p,camera}=setup();const spots=Array.from({length:28},(_,i)=>({id:'source-'+i,material:i%2?'grass':'wood',point:new T.Vector3((i%7)*2,0,Math.floor(i/7)*2),heat:.8,burning:i!==0,frozen:i===1,char:.2}));
 for(let i=0;i<3;i++)p.update(.1,camera,null,null,()=>spots);let s=p.stats();assert.equal(s.burningHotspots,26);assert.equal(s.renderedHotspots,12);assert.equal(s.flameInstances,24);assert.equal(s.smokeInstances,36);
 p.setQuality('low');for(let i=0;i<3;i++)p.update(.1,camera,null,null,()=>spots);s=p.stats();assert.equal(s.renderedHotspots,7);assert.equal(s.flameInstances,14);assert.equal(s.smokeInstances,14);
 p.reset();assert.equal(p.stats().flameInstances,0);assert.equal(p.stats().smokeInstances,0);assert.equal(p.stats().activeIncidentLight,false);p.dispose();
});
test('committed release does not falsely flash impact; real impact and low-quality light behavior',()=>{
 const {presentation:p,camera}=setup();const e={kind:'release',slot:1,point:new T.Vector3(1,1,-3),radius:4,strength:20};
 p.cue(e);p.update(.016,camera,null,null);assert.equal(p.stats().cueCount,1);assert.equal(p.stats().activeIncidentLight,false);
 p.cue({...e,kind:'impact',slot:8,affected:4});p.update(.016,camera,null,null);assert.equal(p.stats().cueCounts.impact,1);assert.ok(p.stats().activeIncidentLight);assert.ok(p.stats().incidentIntensity<=42);
 p.setQuality('low');p.update(.016,camera,null,null);assert.equal(p.stats().activeIncidentLight,false);p.reset();assert.equal(p.stats().cueCount,0);p.dispose();
});
test('world camera dash accents derive from actual displacement, preserve real origin and aim ray',()=>{
 const {camera}=setup(),feel=createCameraFeel('full',true),position=new T.Vector3(),forward=new T.Vector3(0,0,-1);const dt=1/60;
 feel.motion({position,forward,grounded:true,flying:false,dt,dashActive:false});
 for(let i=0;i<18;i++){position.z-=20*dt;feel.motion({position,forward,grounded:true,flying:false,dt,dashActive:true});feel.prepare(camera,dt)}
 const s=feel.stats();assert.ok(s.dashAccent>.6);assert.ok(s.fov>69&&s.fov<=73.2);assert.ok(s.aimRayDot>=.999999999);assert.equal(s.aimOriginDelta,0);
 feel.setMode('off');const view=feel.prepare(camera,dt,0,false);assert.equal(view.fov,camera.fov);
});
test('world daylight changes atmosphere without changing photographed sun direction',()=>{
 const scene=new T.Scene(),h=new T.HemisphereLight(),s=new T.DirectionalLight(),r=new T.DirectionalLight();scene.add(h,s,s.target,r);
 const world=createTownDaylight(scene,h,s,r,'world');assert.equal(world.stats().look,'world');assert.equal(s.intensity,3);const d=new T.Vector3(...world.stats().direction);assert.ok(Math.abs(Math.asin(d.y)*180/Math.PI-47.9)<.02);assert.equal(scene.fog.density,.0019);
});
