import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {avatarYawFromView} from '../src/player.ts';
for(const heading of [0,.5,Math.PI/2,-Math.PI/2,Math.PI,1.92,-2.6]){
 const avatar=new Vector3(0,0,1).applyAxisAngle(new Vector3(0,1,0),avatarYawFromView(heading));
 const forward=new Vector3(Math.sin(heading),0,-Math.cos(heading));
 assert(avatar.dot(forward)>.99999999,'Spawn/body heading mismatch at '+heading);
}
console.log('PASS: initial/reset/cast avatar +Z orientation agrees with view direction at 7 map headings including Town10 +X and Bistro .5rad.');
