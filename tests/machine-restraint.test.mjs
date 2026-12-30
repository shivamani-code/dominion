import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createMachineRestraint} from '../src/machine-restraint.ts';
function rig(options={}){
 const base=new Vector3(2,.15,4),events=[];
 const c=createMachineRestraint({
   base,translate:(x,z)=>{base.x+=x;base.z+=z},ground:options.ground??(()=>.15),
   clearance:p=>Math.max(0,(options.ceiling??9)-p.y-2.3),
   interrupt:()=>events.push('break'),impulse:(d,s)=>events.push([d.toArray(),s])
 });
 const tick=(n,grip)=>{for(let i=0;i<n;i++){if(grip&&i%5===0)c.grip(grip,false);c.advance(1/60)}};
 return {base,c,events,tick};
}
test('surge interrupts once, lifts with finite acceleration and lands at the previous height',()=>{
 const {base,c,tick,events}=rig();c.snare(1.5);tick(1);
 assert.ok(base.y>.15&&base.y<.2);tick(53);assert.ok(c.stats().height>1.36);
 assert.equal(c.frame().kind,'surge');assert.equal(c.frame().ground,.15);
 tick(39);assert.equal(c.stats().mode,'fall');const descent=c.stats().speed;tick(10);
 assert.ok(c.stats().speed<descent);tick(150);assert.equal(base.y,.15);
 assert.equal(c.stats().mode,'free');assert.deepEqual(events,['break']);
});
test('a low ceiling limits physical lift, and cancel releases without imparting a throw',()=>{
 const {c,base,tick,events}=rig({ceiling:2.89});
 const target=new Vector3(2,4.9,4);assert.equal(c.grip(target,false),false);
 assert.equal(c.grip(target,true),true);tick(92,target);
 assert.ok(base.y>.35&&base.y<=2.89-2.3);c.release();tick(88);
 assert.deepEqual(events,['break']);assert.equal(base.y,.15);assert.equal(c.frame(),undefined);
});
test('a held machine follows the grasp only over reachable floor and receives the directed release once',()=>{
 const {c,base,tick,events}=rig({ground:p=>p.x>3?undefined:.15});
 const target=new Vector3(5,4.3,4);c.grip(target,true);tick(105,target);
 assert.ok(base.x>2.9&&base.x<=3);assert.ok(base.y>2);assert.equal(c.stats().acquired,1);
 const aim=new Vector3(0,.1,-.9);c.release(aim,true);c.release(aim,true);tick(100);
 assert.equal(events.length,2);assert.deepEqual(events[1],[aim.toArray(),19]);assert.equal(base.y,.15);
});
test('lost sight does not leave a machine suspended, and reset forgets the old hold',()=>{
 const {base,c,tick}=rig();const target=new Vector3(2,3,4);
 c.grip(target,true);tick(52,target);tick(15);assert.equal(c.stats().mode,'fall');
 c.clear(true);assert.equal(base.y,.15);assert.equal(c.stats().peak,0);assert.equal(c.advance(1/60),false);
});
