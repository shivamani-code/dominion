import {Vector3} from 'three';

// Match the initial velocity to the actual release position, including
// objects lagging behind the grip during a quick change of camera angle.
export function launchVelocity(from:Vector3,aim:Vector3,goal:Vector3|undefined,speed:number){
 const v=goal?.clone().sub(from)??aim.clone().multiplyScalar(24);
 if(v.dot(aim)<.8)v.copy(aim).multiplyScalar(16);
 const time=Math.min(1.45,v.length()/speed);
 return v.normalize().multiplyScalar(speed).addScaledVector(new Vector3(0,1,0),4.905*time);
}
