import assert from 'node:assert/strict';
import {Box3,Vector3} from 'three';
import {sweepPlayer} from '../src/player.ts';
const b=(x0,y0,z0,x1,y1,z1)=>new Box3(new Vector3(x0,y0,z0),new Vector3(x1,y1,z1));
const v=(x,y,z)=>new Vector3(x,y,z);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
const wall=b(-2,0,-2,2,2,2);
for(const sign of [-1,1]){
  const x=v(4*sign,0,0);
  sweepPlayer(x,-10*sign,-1,0,[wall]);
  near(x.x,2.34*sign);near(x.y,0);
  const z=v(0,0,4*sign);
  sweepPlayer(z,0,-1,-10*sign,[wall]);
  near(z.z,2.34*sign);
}
const roof=v(0,5,0);
assert(sweepPlayer(roof,0,-10,0,[wall]).grounded);near(roof.y,2);
sweepPlayer(roof,1,-.02,0,[wall]);near(roof.x,1);near(roof.y,2);
const head=v(0,0,0);
assert(sweepPlayer(head,0,2,0,[b(-1,2.5,-1,1,3,1)]).ceiling);near(head.y,.62);
const sliding=v(0,0,3);
sweepPlayer(sliding,.4,-.01,-5,[wall]);near(sliding.x,.4);near(sliding.z,2.34);
const drop=v(0,2,0);
sweepPlayer(drop,0,-1,0,[]);near(drop.y,1);
const bounds=v(69,37,69);
sweepPlayer(bounds,10,4,10,[]);near(bounds.x,70);near(bounds.z,70);near(bounds.y,38);
console.log('PASS: 4 high-speed wall approaches, rooftop landing/traversal, ceiling, wall slide, removed-building drop, world bounds.');
