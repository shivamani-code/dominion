import * as T from 'three';
import assert from 'node:assert/strict';
import {createManipulationVisual} from '../src/manipulation-visual.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),root=new T.Group(),x=createManipulationVisual(root),rotation=new T.Quaternion();
const hand={left:V(-.2,1.3,0),right:V(.2,1.3,0)};
const bodies=Array.from({length:32},(_,i)=>({id:'actual-test-id-'+i,position:V(Math.sin(i)*1.8,3+Math.sin(i*.3),-8+Math.cos(i)),half:V(.52,.46,.43),rotation:rotation.clone(),mode:'bind',velocity:V(1,2,0)}));
const frame={bodies,shots:[]},state={selected:3,active:true,target:[0,3,-8],progress:.5,load:32};
x.update(1/60,state,hand,frame);const grip=x.stats();assert.equal(grip.bindBodies,32);assert(grip.bindTethers>=4&&grip.bindTethers<=6&&grip.manipulationTriangles>4000);
const oldPositions=bodies.map(q=>q.position.clone());for(const q of bodies){q.position.x+=1.0;q.mode='outgoing'}
x.update(1/60,{...state,active:false},hand,frame);const release=x.stats();assert.equal(release.bindReleaseBodies,32);
for(let i=0;i<30;i++)x.update(1/60,{...state,active:false},hand,frame);assert.equal(x.stats().bindReleaseBodies,0);
for(const [i,q] of bodies.entries()){q.mode='stasis';q.position.copy(oldPositions[i])}
const stasis={selected:6,active:true,target:[0,3,-8],progress:.24};
const fieldFrame={...frame,frozenMachine:V(3,0,-6),shots:[{pos:V(0,2,-5),vel:V(1,0,0),stasisHeld:true,owner:'enemy'}]};
x.update(1/60,stasis,hand,fieldFrame);const locked=x.stats();assert.equal(locked.stasisBodiesVisual,32);assert.equal(locked.stasisActorLocks,1);assert.equal(locked.stasisProjectileLocks,1);assert(locked.stasisStationaryDust===306&&locked.stasisBoundarySegments>45&&locked.bindTethers===0);
const snap=()=>root.children[0].children.map(m=>{const g=m.geometry,idx=g.getIndex(),p=g.getAttribute('position'),n=new Float32Array(g.drawRange.count*3);for(let i=0;i<g.drawRange.count;i++){const k=idx.getX(i);n[i*3]=p.getX(k);n[i*3+1]=p.getY(k);n[i*3+2]=p.getZ(k)}return n});
const first=snap();for(let i=0;i<60;i++)x.update(1/60,stasis,hand,fieldFrame);const second=snap();
assert.deepEqual(first,second,'stasis geometry remains exactly stationary despite effect clock');
x.update(1/60,{...stasis,active:false},hand,frame);assert.equal(x.stats().manipulationTriangles,0);
x.reset();x.dispose();assert.equal(root.children.length,0);
console.log(JSON.stringify({scope:'CPU presentation geometry/lifecycle; not live rendered or physics evidence',grip,release,locked,geometryDriftM:0,cleanRelease:true,disposal:true},null,2));

