import assert from 'node:assert/strict';
import {Box3,BoxGeometry,Group,Mesh,Vector3} from 'three';
import {createMapNavigation, collectMapTriangles} from '../src/player-navigation.ts';
const v=(x,y,z)=>new Vector3(x,y,z);
const b=(x0,y0,z0,x1,y1,z1)=>new Box3(v(x0,y0,z0),v(x1,y1,z1));
const surface=new Group();
function block(x,y,z,w,h,d){
  const mesh=new Mesh(new BoxGeometry(w,h,d));mesh.position.set(x,y,z);surface.add(mesh);return mesh;
}
// Test-only authored-layout analogue: two walls with real doorway, three 0.2m
// steps, raised platform, and a wall behind the player for camera sweep.
block(0,-.25,0,24,.5,24);
block(-4,1.4,0,6,2.8,.35);block(4,1.4,0,6,2.8,.35);
block(0,.10,-2.1,2.0,.20,.55);
block(0,.20,-2.65,2,.4,.55);
block(0,.30,-3.2,2,.6,.55);
block(0,.30,-5.45,2,.6,4);
block(-2,1.5,5,3,3,.25);
const dynamic=[];
const nav=await createMapNavigation({surface,bounds:b(-12,-.5,-12,12,3,12),getDynamicColliders:()=>dynamic});
try {
const close=(actual,expected,tol=.06)=>assert.ok(Math.abs(actual-expected)<tol,`${actual} != ${expected}`);
const fall=(p,dx=0,dz=0,n=180)=>{let grounded=false,vertical=0;for(let i=0;i<n;i++){
  vertical=Math.max(-19,vertical-19.6/60);
  const s=nav.move(p,dx/60,vertical/60,dz/60,false);grounded=s.grounded;
  if(grounded)vertical=0;
}return grounded;};
const p=nav.support(v(0,0,4));
close(p.y,.03);
assert(fall(p,0,-2,150));
assert(p.z<-.8,`Doorway blocked: ${p.toArray()}`);
assert(fall(p,0,-1.5,150));
assert(p.z<-3.3,`Stair path blocked: ${p.toArray()}`);close(p.y,.622,.12);
assert(fall(p,0,2,130));assert(p.z>-1.5);close(p.y,.022,.09);
const q=nav.support(v(4,0,4));
fall(q,0,-3,120);assert(q.z>.45,`Walked through authored wall: ${q.toArray()}`);
const roof=v(4,5,0);fall(roof);close(roof.y,2.822,.08);
const camera=nav.cameraDistance(v(-2,1.7,4),v(-2,1.7,8));assert(camera<1.1&&camera>.3);
const ray=nav.ray(v(-2,1.7,4),v(0,0,1),9);close(ray,.875);
const fly=v(4,.03,4);for(let i=0;i<90;i++)nav.move(fly,0,3/60,0,true);assert(fly.y>4.3);
dynamic.push(b(-1,0,7,1,2,9));
const d=nav.support(v(0,0,10));fall(d,0,-2,120);assert(d.z>9.2);
dynamic.length=0;fall(d,0,-2,120);assert(d.z<6.5);
console.log(JSON.stringify({triangles:nav.triangles,doorAndStair:p.toArray(),stoppedAtWall:q.toArray(),roof:roof.toArray(),cameraDistance:camera,aimDistance:ray,flying:fly.toArray(),afterRemoval:d.toArray()},null,2));
}finally{nav.dispose()}
