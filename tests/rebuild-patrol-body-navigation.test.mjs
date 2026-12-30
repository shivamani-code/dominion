import test from 'node:test';import assert from 'node:assert/strict';import {Group,BoxGeometry,Mesh,Vector3 as V,Quaternion,Box3} from 'three';
import {createMapNavigation} from '../src/player-navigation.ts';
test('actual ground unit hull obstructs player body but never steals energy/cast line from exact class hit query',async()=>{
 const stage=new Group(),floor=new Mesh(new BoxGeometry(30,.5,30));floor.position.y=-.25;stage.add(floor);
 const at=new V(0,.95,-3),half=new V(.5,.95,.4),rot=new Quaternion();let enabled=true;
 const nav=await createMapNavigation({surface:stage,bounds:new Box3(new V(-15,-3,-15),new V(15,12,15)),getPatrolBodies:()=>enabled?[{id:'patrol-body:fixture',position:at,half,rotation:rot}]:[]});
 const p=nav.support(new V(0,0,0));for(let i=0;i<30;i++)nav.move(p,0,-.05,-.18,false);
 assert.ok(p.z>-2.6&&p.z<-1.5,JSON.stringify(p.toArray()));assert.equal(nav.ray(new V(0,1,0),new V(0,0,-1),8),undefined);
 enabled=false;for(let i=0;i<30;i++)nav.move(p,0,-.05,-.18,false);assert.ok(p.z<-4);
 nav.dispose();floor.geometry.dispose();floor.material.dispose();
});
