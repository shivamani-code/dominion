import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createInterceptorArt} from '../src/patrol-interceptor-art.ts';

const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const frame={health:1,charge:0,hit:0,stasis:false,dead:false,bank:0,pitch:0,thrust:.4};
const close=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} differs from ${b}`);
function craft(id=0){
  const parent=new T.Group();
  const art=createInterceptorArt(parent,id);
  const part=name=>art.root.getObjectByName(name);
  const meshes=[];
  art.root.traverse(o=>{if(o.isMesh) meshes.push(o)});
  return {parent,art,part,meshes};
}
function sight(root,point,direction){
  const from=point.clone().addScaledVector(direction,3);
  return new T.Raycaster(from,direction.clone().negate()).intersectObject(root,true)[0];
}

test('variants fit a common meter-scale silhouette, valid normals and opaque draw budget',()=>{
  const colors=[];
  for(const id of [0,1,2]){
    const {parent,art,part,meshes}=craft(id);
    assert.deepEqual(parent.children,[art.root]);
    const size=new T.Box3().setFromObject(art.root,true).getSize(v());
    close(size.x,2.45,.1);
    close(size.y,1.1,.1);
    close(size.z,1.95,.1);
    let triangles=0;
    assert.ok(meshes.length<=12);
    art.root.traverse(o=>assert.ok(!o.isLight));
    for(const {geometry:g,material:m} of meshes){
      assert.ok(g.isBufferGeometry&&g.index);
      assert.ok(!Array.isArray(m)&&!m.transparent&&m.vertexColors&&!m.map);
      assert.equal(g.groups.length,0);
      triangles+=g.index.count/3;
      const {position,normal,color}=g.attributes;
      assert.equal(position.count,normal.count);
      assert.equal(position.count,color.count);
      assert.ok(position.array.every(Number.isFinite));
      assert.ok(color.array.every(Number.isFinite));
      const n=v();
      for(let i=0;i<normal.count;i++) close(n.fromBufferAttribute(normal,i).length(),1,1e-5);
      const a=v(),b=v(),c=v();
      for(let i=0;i<g.index.count;i+=3){
        a.fromBufferAttribute(position,g.index.getX(i));
        b.fromBufferAttribute(position,g.index.getX(i+1));
        c.fromBufferAttribute(position,g.index.getX(i+2));
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>1e-15,`collapsed face: ${i/3}`);
      }
    }
    assert.ok(triangles<=15000);
    colors.push(part('Ceramic armor').geometry.attributes.color.array);
    art.dispose();
  }
  assert.notDeepEqual(colors[0],colors[1]);
  assert.notDeepEqual(colors[1],colors[2]);
});

test('an unobstructed blue-white bore follows elevation under bank and moving parents',()=>{
  const {parent,art}=craft();
  const out=v(),forward=v(0,0,1);
  for(const bank of [-.68,0,.68]){
    for(let degrees=-90;degrees<=90;degrees+=5){
      const pitch=degrees*Math.PI/180;
      parent.rotation.y=.29+pitch*.8;
      parent.position.set(-11+pitch,4,27+bank);
      art.root.rotation.y=.9+bank;
      art.root.position.set(3,5,-2);
      art.update(1/60,{...frame,bank,pitch,charge:.9});
      // Query before the scene has propagated any new transforms.
      assert.equal(art.muzzle(out),out);
      const dir=v(0,Math.sin(pitch),Math.cos(pitch)).transformDirection(art.root.matrixWorld);
      parent.updateMatrixWorld();
      const hit=sight(art.root,out,dir);
      assert.equal(hit?.object.name,'Capacitor',`blocked at ${degrees}° and ${bank} rad`);
      close(hit.point.distanceTo(out),0);
      close(forward.clone().transformDirection(hit.object.matrixWorld).dot(dir),1);
    }
  }
  art.dispose();
});

test('optics and underbody indicators are visible from the street and respond to damage and charge',()=>{
  const {parent,art,part}=craft();
  art.update(0,{...frame,thrust:0});
  parent.updateMatrixWorld();
  for(const [x,y] of [[-.044,-.005],[.057,.008],[.114,-.018]]){
    const hit=sight(art.root,v(x,y,.819),v(0,-.5,1).normalize());
    assert.equal(hit.object,part('Identification lights'));
  }
  for(const sign of [-1,1]){
    const hit=sight(art.root,v(sign*.807,-.096,.014),v(0,-1,0));
    assert.equal(hit.object.name,'Position lamps');
  }
  const lamp=part('Capacitor').material;
  const armor=part('Ceramic armor').material;
  const idle=lamp.color.r;
  art.update(.05,{...frame,charge:1,hit:1,health:.25});
  assert.ok(lamp.color.r>idle*4);
  assert.ok(armor.emissive.r>.5&&armor.color.r<1);
  art.update(.05,{...frame,health:.25});
  close(lamp.color.r,idle);
  close(armor.emissive.r,0);
  art.dispose();
});

test('mirrored fans counter-rotate inside the shrouds, freeze and then resume',()=>{
  const {parent,art,part}=craft();
  const left=part('Left nacelle'),right=part('Right nacelle');
  const l=left.getObjectByName('Impeller'),r=right.getObjectByName('Impeller');
  assert.equal(l.geometry,r.geometry);
  const pos=l.geometry.attributes.position;
  for(let i=0;i<pos.count;i++) assert.ok(Math.hypot(pos.getX(i),pos.getZ(i))<.341);
  const tip=(rotor)=>v(.32,0,0).transformDirection(rotor.matrixWorld);
  parent.updateMatrixWorld();
  const a=tip(l),b=tip(r);
  art.update(.01,{...frame,bank:.2,thrust:1});
  parent.updateMatrixWorld();
  assert.ok(a.cross(tip(l)).y*b.cross(tip(r)).y<0);
  assert.ok(left.rotation.x<right.rotation.x);
  const muzzle=art.muzzle(v());
  const phase=l.rotation.y;
  art.update(.1,{...frame,stasis:true,bank:-.5,pitch:1});
  assert.ok(muzzle.equals(art.muzzle(v())));
  assert.equal(l.rotation.y,phase);
  art.update(.01,{...frame,pitch:1});
  assert.notEqual(l.rotation.y,phase);
  assert.ok(muzzle.distanceTo(art.muzzle(v()))>.2);
  art.dispose();
});

test('downed craft wind down without moving the gameplay root or inheriting crash state on reuse',()=>{
  const {art,part}=craft(2);
  art.root.visible=false;
  art.root.position.set(2,4,6);
  art.root.rotation.y=.31;
  art.update(.05,frame);
  const before=art.muzzle(v());
  const fan=part('Impeller');
  for(let i=0;i<80;i++) art.update(.05,{...frame,charge:1,stasis:true,dead:true});
  const angle=fan.rotation.y;
  art.update(.05,{...frame,dead:true});
  close(fan.rotation.y,angle,1e-5);
  assert.ok(part('Chin gun').rotation.x>.7);
  for(const name of ['Capacitor','Identification lights','Position lamps'])
    close(part(name).material.color.r,0);
  art.update(.05,frame);
  close(before.distanceTo(art.muzzle(v())),0);
  assert.equal(art.root.visible,false);
  assert.ok(art.root.position.equals(v(2,4,6)));
  close(art.root.rotation.y,.31);
  art.dispose();
});

test('dispose releases each shared wing buffer and material exactly once',()=>{
  const {parent,art,meshes}=craft();
  const sibling=new T.Group();
  parent.add(sibling);
  const resources=new Set(meshes.flatMap(o=>[o.geometry,o.material]));
  const disposed=new Map();
  for(const item of resources)
    item.addEventListener('dispose',()=>disposed.set(item,(disposed.get(item)??0)+1));
  art.dispose();
  art.dispose();
  assert.deepEqual(parent.children,[sibling]);
  for(const item of resources) assert.equal(disposed.get(item),1);
});
