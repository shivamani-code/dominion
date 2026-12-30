import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createImportedDestruction} from '../src/imported-destruction.ts';
import {createMapNavigation} from '../src/player-navigation.ts';

const v=(x,y,z)=>new T.Vector3(x,y,z);

test('actual source instance slots, clipped UV geometry and exact removable navigation triangles',async()=>{
  const scene=new T.Scene(),surface=new T.Group(),sourceRoot=new T.Group();scene.add(sourceRoot);
  const ground=new T.Mesh(new T.BoxGeometry(40,.5,40));ground.position.y=-.25;surface.add(ground);
  const mats=Array.from({length:6},(_,i)=>new T.MeshStandardMaterial({name:'concrete '+i,color:0xa1a5a6+i}));
  const g=new T.BoxGeometry(8,3,.3,4,2,1);
  const originals=new T.InstancedMesh(g,mats,2);
  const original=new T.Matrix4().makeTranslation(0,1.5,-5),other=new T.Matrix4().makeTranslation(0,1.5,-15);
  originals.setMatrixAt(0,original);originals.setMatrixAt(1,other);sourceRoot.add(originals);
  const clone=new T.Mesh(g,mats);clone.name='source concrete modular wall';clone.matrixAutoUpdate=false;clone.matrix.copy(original);clone.visible=false;sourceRoot.add(clone);
  scene.updateMatrixWorld(true,true);
  const read=(i)=>{const out=new T.Matrix4();originals.getMatrixAt(i,out);return out};
  const binding=new Map([[clone,{structural:true,exactCollider:true,sourceIntact:()=>read(0).equals(original),setReleased(state){originals.setMatrixAt(0,state?original.clone().setPosition(1e6,1e6,1e6):original);originals.instanceMatrix.needsUpdate=true}}]]);
  const D=await createImportedDestruction(scene,{objects:[],fracture:[{mesh:clone,cellSize:1.6,maxCells:16}],bindings:binding,collisionSurface:surface,maxDynamic:24});
  let nav;
  const events=[];D.onImpact(e=>events.push(e));
  try {
    nav=await createMapNavigation({surface,bounds:new T.Box3(v(-20,-1,-20),v(20,10,20)),getDynamicColliders:()=>D.navigationColliders()});
    const targets=D.getTargets(),stats=D.getStats();assert.ok(targets.length>=6);assert.equal(stats.fractureGroups,1);assert.equal(nav.removableColliders(),targets.length);assert.equal(D.navigationColliders().length,0);
    const sources=surface.userData.removableSourceCollision;
    let area=0;const a=v(0,0,0),b=v(0,0,0),c=v(0,0,0);
    for(const {mesh} of sources){assert.equal(mesh.material,mats);assert.ok(mesh.geometry.attributes.uv);assert.ok(mesh.geometry.attributes.normal);
      const pos=mesh.geometry.attributes.position;for(let i=0;i<pos.count;i+=3){a.fromBufferAttribute(pos,i);b.fromBufferAttribute(pos,i+1);c.fromBufferAttribute(pos,i+2);area+=b.sub(a).cross(c.sub(a)).length()/2}}
    assert.ok(Math.abs(area-54.6)<.001,'clipped triangle surface area must match source: '+area);
    const target=targets.find(t=>Math.abs(t.center[0])<.1&&t.center[1]>1.5)??targets[0];
    const origin=v(target.center[0],target.center[1],-2),direction=v(0,0,-1);
    const initialRay=nav.ray(origin,direction,8);assert.ok(initialRay>2.7&&initialRay<3.1,'intact source surface must block ray');
    const released=D.blast(v(...target.center),.28,100);
    assert.equal(released,1,'release only selected chip');assert.equal(events.length,1);assert.ok(events[0].fractured&&events[0].material==='concrete');
    assert.equal(read(0).equals(original),false);assert.equal(read(1).equals(other),true,'unselected authored slot remains byte-identical');assert.equal(clone.visible,false);
    assert.equal(nav.ray(origin,direction,8),undefined,'destroyed source chip no longer obstructs real triangle navigation');
    assert.equal(nav.removableColliders(),targets.length-1);assert.equal(D.getStats().exactCollidersIntact,targets.length-1);
    for(let i=0;i<90;i++)D.update(1/60);
    const loose=D.getTargets().find(x=>x.loose);assert.ok(loose&&!loose.sourceIntact);assert.ok(v(...loose.position).distanceTo(v(...loose.center))>.1,'actual rigid-body displacement');
    D.reset();assert.ok(read(0).equals(original)&&read(1).equals(other));assert.ok(D.getTargets().every(x=>x.sourceIntact&&!x.loose));assert.ok(Math.abs(nav.ray(origin,direction,8)-initialRay)<.0001);assert.equal(nav.removableColliders(),targets.length);
    console.log(JSON.stringify({cells:targets.length,area,navTriangles:nav.removableTriangles,initialRay,afterRelease:loose.position,resetRay:nav.ray(origin,direction,8)}));
  }finally{nav?.dispose();D.dispose()}
});

test('bounded real dynamic activation, deterministic reset and event budget',async()=>{
  const scene=new T.Scene(),objects=[];
  const mat=new T.MeshStandardMaterial({name:'wood'});
  for(let i=0;i<7;i++){const m=new T.Mesh(new T.BoxGeometry(.45,.45,.45),mat);m.position.set(i*1.5,1,0);scene.add(m);objects.push(m);}
  const D=await createImportedDestruction(scene,{objects,groundY:0,maxDynamic:16,maxLiveBodies:3,maxReleasesPerBlast:2});
  const events=[];D.onImpact(e=>events.push(e));
  try{
    assert.equal(D.getStats().pieces,7);assert.equal(D.blast(v(2,0,0),100,100),2);assert.equal(D.blast(v(2,0,0),100,100),1);
    assert.equal(D.blast(v(2,0,0),100,100),0);assert.equal(D.getStats().destroyed,3);assert.equal(events.length,3);
    for(let i=0;i<900;i++){D.update(1/60);assert.ok(D.getStats().active<=3)}
    assert.equal(D.getStats().active,0);assert.equal(D.blast(v(2,0,0),100,100),2,'settled bodies return capacity');
    D.reset();assert.equal(D.getStats().destroyed,0);assert.equal(D.colliders().length,7);assert.ok(D.getTargets().every(x=>!x.loose&&v(...x.position).distanceTo(v(...x.center))<1e-8));
    assert.equal(D.blast(v(2,0,0),100,100),2);D.reset();
  }finally{D.dispose()}
});
