import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createReactiveRayIndex} from '../src/reactive-ray-index.ts';
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),m=(side=T.DoubleSide)=>new T.MeshBasicMaterial({side});
function binding(id,geometry,material,matrix=new T.Matrix4(),hidden=false){geometry.computeBoundingBox();geometry.computeBoundingSphere();const mesh=new T.Mesh(geometry,material),parent=new T.Group();parent.add(mesh);let h=hidden;return {id,reactiveId:'source:'+id,bounds:geometry.boundingBox.clone().applyMatrix4(matrix),material:'foliage',mesh,matrix,isHidden:()=>h,setHidden:x=>{h=x},parent};}
function old(bindings,origin,direction,maxDistance){const max=Math.min(240,maxDistance),cast=new T.Raycaster(origin,direction.clone().normalize(),.025,max),tmp=v(),mesh=new T.Mesh(),candidates=[];for(const source of bindings){let a=source.mesh,visible=true;while(a){if(!a.visible){visible=false;break}a=a.parent}if(source.isHidden()||!visible||!source.reactiveId)continue;const q=cast.ray.intersectBox(source.bounds,tmp);if(!q&&!source.bounds.containsPoint(origin))continue;const near=source.bounds.containsPoint(origin)?0:tmp.distanceTo(origin);if(near<=max)candidates.push({source,near});}candidates.sort((a,b)=>a.near-b.near||a.source.id.localeCompare(b.source.id));let best;for(const {source,near}of candidates.slice(0,96)){if(best&&near>best.distance)break;mesh.geometry=source.mesh.geometry;mesh.material=source.mesh.material;mesh.matrixWorld.copy(source.matrix);const hits=[];mesh.raycast(cast,hits);for(const h of hits)if(h.distance<=max&&(!best||h.distance<best.distance))best={distance:h.distance,point:h.point.clone(),material:source.material,sourceId:source.reactiveId};}return best;}
function equal(index,bs,origin,dir,len){const a=old(bs,origin,dir,len),b=index.raycast(origin,dir,len);assert.equal(a?.sourceId,b?.sourceId);assert.equal(a?.material,b?.material);if(a){assert.ok(Math.abs(a.distance-b.distance)<1e-8);assert.ok(a.point.distanceTo(b.point)<1e-8)}return b;}
test('exact indexed and unindexed triangles, three material sidedness modes, mirrored/nonuniform transformed geometry, finite near/far',()=>{
 for(const indexed of [true,false]){
   const g=new T.PlaneGeometry(4,4,24,24),geo=indexed?g:g.toNonIndexed(),matrix=new T.Matrix4().compose(v(2,1,-6),new T.Quaternion().setFromEuler(new T.Euler(.37,.18,-.29)),v(-1.25,.67,1.4)),b=binding('plane',geo,m(T.FrontSide),matrix),index=createReactiveRayIndex([b]);
   assert.equal(index.stats().indexedGeometries,1);const local=v(.2,.1,4),target=v(.2,.1,0).applyMatrix4(matrix),front=local.applyMatrix4(matrix),back=v(.2,.1,-4).applyMatrix4(matrix);
   for(const side of [T.FrontSide,T.BackSide,T.DoubleSide]){
     b.mesh.material.side=side;
     const h=equal(index,[b],front,target.clone().sub(front),7),q=equal(index,[b],back,target.clone().sub(back),7);
     assert.equal(!!h,side!==T.BackSide);assert.equal(!!q,side!==T.FrontSide);
     equal(index,[b],front,target.clone().sub(front),2);
     equal(index,[b],v(.2,.1,.005).applyMatrix4(matrix),target.clone().sub(v(.2,.1,.005).applyMatrix4(matrix)),3);
   }
   assert.ok(index.stats().triangleTests<4000&&index.stats().fallbackQueries===0);
 }
});
test('same source ordering/ties, dynamic hide, parent visibility and material side changes without stale hit result',()=>{
 const geo=new T.PlaneGeometry(4,4,20,20),mat=m(),a=binding('a',geo,mat,new T.Matrix4().makeTranslation(0,0,-3)),z=binding('z',geo,mat,new T.Matrix4().makeTranslation(0,0,-3)),far=binding('far',geo,mat,new T.Matrix4().makeTranslation(0,0,-5)),bs=[z,far,a],index=createReactiveRayIndex(bs),cast=()=>equal(index,bs,v(),v(0,0,-1),10);
 assert.equal(cast().sourceId,'source:a');a.setHidden(true);assert.equal(cast().sourceId,'source:z');z.parent.visible=false;assert.equal(cast().sourceId,'source:far');a.setHidden(false);assert.equal(cast().sourceId,'source:a');
 z.parent.visible=true;mat.side=T.BackSide;assert.equal(cast(),undefined);mat.side=T.FrontSide;assert.equal(cast().sourceId,'source:a');
 assert.equal(index.stats().indexedGeometries,1,'shared source geometry indexed once');index.resetStats();assert.equal(index.stats().queries,0);assert.equal(cast().sourceId,'source:a');
});
test('changed position/index versions, drawRange and material arrays fall back to original Mesh.raycast, no hidden simplification',()=>{
 const g=new T.PlaneGeometry(4,4,20,20),b=binding('edited',g,m(),new T.Matrix4().makeTranslation(0,0,-2)),index=createReactiveRayIndex([b]),origin=v(0,0,1),direction=v(0,0,-1);assert.ok(equal(index,[b],origin,direction,10));
 g.setDrawRange(0,6);equal(index,[b],origin,direction,10);assert.equal(index.stats().fallbackQueries,1);
 g.setDrawRange(0,Infinity);const p=g.getAttribute('position');p.setX(0,p.getX(0)+.01);p.needsUpdate=true;equal(index,[b],origin,direction,10);assert.equal(index.stats().fallbackQueries,2);
 const c=binding('group',new T.PlaneGeometry(4,4,20,20),[m(),m()],new T.Matrix4().makeTranslation(0,0,-2));c.mesh.geometry.addGroup(0,c.mesh.geometry.index.count,0);const cIndex=createReactiveRayIndex([c]);assert.ok(equal(cIndex,[c],origin,direction,10));assert.equal(cIndex.stats().fallbackQueries,1);
});
test('original finite candidate cap and porous geometry miss retained, no AABB damage, no hit on invalid ray',()=>{
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute([-2,-2,0,-1,-2,0,-2,-1,0, 1,1,0,2,1,0,2,2,0],3));const bs=[];
 for(let i=0;i<96;i++)bs.push(binding(String(i).padStart(3,'0'),geo,m(),new T.Matrix4().makeTranslation(0,0,-3)));
 bs.push(binding('999',new T.PlaneGeometry(4,4),m(),new T.Matrix4().makeTranslation(0,0,-3)));const index=createReactiveRayIndex(bs);
 assert.equal(equal(index,bs,v(),v(0,0,-1),10),undefined);assert.equal(index.stats().fallbackQueries,96);assert.equal(index.stats().maxCandidates,97);
 bs[0].setHidden(true);assert.equal(equal(index,bs,v(),v(0,0,-1),10).sourceId,'source:999');
 for(const [o,d,len]of [[v(Infinity,0,0),v(0,0,-1),10],[v(),v(),10],[v(),v(0,0,-1),NaN],[v(),v(0,0,-1),0]])assert.equal(index.raycast(o,d,len),undefined);
});
test('degenerate and coincident triangle bounds remain exact, index data change uses fallback',()=>{
 const points=[];for(let i=0;i<768;i++)points.push(0,0,0,0,0,0,0,0,0);points.push(-1,-1,0,1,-1,0,0,1,0);const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.setIndex(points.map((_,i)=>i).filter(i=>i<points.length/3));
 const b=binding('degenerate',geo,m(),new T.Matrix4().makeTranslation(0,0,-4)),index=createReactiveRayIndex([b]);assert.equal(index.stats().indexedGeometries,1);assert.equal(equal(index,[b],v(),v(0,0,-1),6).sourceId,'source:degenerate');equal(index,[b],v(.9,.9,0),v(0,0,-1),6);
 geo.index.needsUpdate=true;assert.equal(equal(index,[b],v(),v(0,0,-1),6).sourceId,'source:degenerate');assert.equal(index.stats().fallbackQueries,1);
});
