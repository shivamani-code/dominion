import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Group,Vector3} from 'three';
import {createBracer} from '../src/armor-module.ts';
function scene(){
 const root=new Group(),wrist=new Vector3(-.4,1.33,-.33),elbow=new Vector3(-.39,1.23,-.04);
 let obstacle=false;
 const ray=(p,v,n)=>{
   if(obstacle&&v.y>.05)return .005;
   const floor=-p.y/v.y;return v.y<0&&floor<=n?floor:undefined;
 };
 const plate=createBracer(root,()=>wrist.clone(),new Vector3(),new Vector3(0,0,-1),ray,()=>({elbow,outer:new Vector3(-1,0,0)}));
 const tick=n=>{for(let i=0;i<n;i++)plate.update(1/60)};
 plate.reset();return {plate,wrist,elbow,tick,root,block:()=>{obstacle=true}};
}
test('the original accessory leaves a real forearm, rises and rotates to its moving dock before guard is ready',()=>{
 const {plate,wrist,elbow,root,tick}=scene();const node=root.getObjectByName(plate.state().id);
 assert.ok(node);assert.ok(plate.detach());assert.ok(!plate.ready());tick(85);
 const down=plate.state();assert.equal(down.phase,'grounded');assert.ok(down.position[1]<.1);
 assert.ok(plate.recall());tick(10);const lift=plate.state();
 assert.equal(lift.phase,'returning');assert.ok(lift.position[1]>down.position[1]+.25);
 assert.ok(!plate.ready());wrist.x+=.9;elbow.x+=.9;tick(90);
 const dock=plate.state();assert.equal(dock.docks,1);assert.ok(plate.ready());
 assert.equal(dock.dockError,0);assert.ok(dock.angleError<.0001);assert.equal(node,root.getObjectByName(dock.id));
 assert.ok(node.position.distanceTo(wrist)<.19);assert.ok(node.position.distanceTo(elbow)<.24);
 plate.dispose();assert.equal(root.children.length,0);
});
test('a blocked recall and a distant module cannot falsely replenish armor',()=>{
 const {plate,wrist,elbow,tick,block}=scene();plate.detach();tick(100);
 wrist.x+=32;elbow.x+=32;assert.equal(plate.recall(),false);
 wrist.x-=32;elbow.x-=32;block();assert.ok(plate.recall());tick(1);
 assert.equal(plate.state().phase,'returning');assert.equal(plate.state().recallStatus,'waiting');assert.ok(!plate.ready());
 tick(85);assert.equal(plate.state().recallStatus,'path-blocked');assert.equal(plate.state().blocked,1);assert.equal(plate.state().docks,0);assert.ok(!plate.ready());assert.ok(plate.state().waitSeconds<=1.32);
 plate.reset();assert.ok(plate.ready());assert.equal(plate.state().detaches,0);
});
