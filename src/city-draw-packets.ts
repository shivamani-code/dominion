import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
type Item={mesh:T.Mesh;inst?:T.InstancedMesh;count:number;version:number;colorVersion:number;transform:T.Matrix4;
  mask:number;start:number;end:number;faces:number;live:boolean};
type Packet={mesh:T.Mesh;items:Item[];index:T.BufferAttribute;remaining:number};
type Repetition={mesh:T.InstancedMesh;items:Item[];remaining:number};
// Static repetitions use their original vertex buffers. Slot invalidation
// is rare (the first hit, detach or material switch) and remains permanent
// so future damage and repair go through the original live mesh.
function repeat(items:Item[]):Repetition|undefined{
 const first=items[0].mesh;
 if(items.some(it=>it.inst||it.mesh.geometry!==first.geometry||it.transform.determinant()<=1e-12))return;
 const mesh=new T.InstancedMesh(first.geometry,first.material,items.length);
 mesh.name='Town10 / shared opaque detail';mesh.castShadow=first.castShadow;
 mesh.receiveShadow=first.receiveShadow;mesh.renderOrder=first.renderOrder;
 mesh.matrixAutoUpdate=false;
 for(let i=0;i<items.length;i++){
   const it=items[i];mesh.setMatrixAt(i,it.transform);it.mesh.layers.set(31);
 }
 mesh.computeBoundingBox();mesh.computeBoundingSphere();
 return {mesh,items,remaining:items.length};
}
const variable=/foliage|ap[o0]rosa|road.?mark|tree|leaves|palm|vegetation|grass|water|skybox|terrain|ocean|busstop|pergola/i;
function visible(n:T.Object3D|null){while(n){if(!n.visible)return false;n=n.parent}return true}
function makePacket(items:Item[],material:T.Material):Packet|null{
 const tmp:T.BufferGeometry[]=[],tm=new T.Matrix4();
 let offset=0;
 try{
   for(const it of items){
     const g=it.mesh.geometry;it.start=offset;
     for(let j=0;j<it.count;j++){
       if(it.inst)it.inst.getMatrixAt(j,tm);else tm.identity();
       tm.premultiply(it.transform);
       // Keep mirrored, collapsed or mutable instance batches in the original draw path.
       if(!(tm.determinant()>1e-12))return null;
       const copy=g.clone();tmp.push(copy);copy.applyMatrix4(tm);offset+=g.index!.count;
     }
     it.end=offset;
   }
   const geo=mergeGeometries(tmp,false);
   if(!geo||!geo.index)return null;
   geo.computeBoundingBox();geo.computeBoundingSphere();
   const first=items[0].mesh,mesh=new T.Mesh(geo,material);mesh.name='Town10 / '+(material.name||'authored')+' / local batch';
   mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;mesh.renderOrder=first.renderOrder;mesh.matrixAutoUpdate=false;
   for(const it of items)it.mesh.layers.set(31);
   return {mesh,items,index:geo.index,remaining:items.length};
 }finally{for(const g of tmp)g.dispose()}
}

/** Collapse repeated small static draws only. Source objects, physics
 * bindings and damage/repair IDs remain authoritative. On any change,
 * remove just that source's triangles before the next render, and return
 * it to the original live draw path for damage, repair and visibility. */
export function createCityDrawPackets(scene:T.Object3D,root:T.Object3D){
 const group=new T.Group();group.name='Town10 / opaque architecture';
 group.userData.townShadowBatch=true;
 const lists=new Map<string,Item[]>(),packets:Packet[]=[];
 const repetitions:Repetition[]=[],copies=new Map<string,Item[]>();
 const center=new T.Vector3();
 let inspected=0,submitted=0,emitted=0,changed=0,bytes=0;
 root.updateWorldMatrix(true,true);
 root.traverseVisible(o=>{
   const m=o as T.Mesh;
   if(!m.isMesh||m.layers.mask!==1||(m as T.SkinnedMesh).isSkinnedMesh||m.morphTargetInfluences||!m.frustumCulled)return;
   const mat=m.material,g=m.geometry,p=g.attributes.position;
   if(Array.isArray(mat)||!mat.visible||mat.transparent||!mat.depthWrite||!p||!g.index||g.drawRange.start!==0||g.drawRange.count<g.index.count)return;
   if(variable.test(m.name)||variable.test(m.parent?.name??'')||mat instanceof T.ShaderMaterial)return;
   const inst=(m as T.InstancedMesh).isInstancedMesh?m as T.InstancedMesh:undefined;
   if(inst?.morphTexture)return;
   if(inst?.instanceColor&&inst.instanceColor.array.some(c=>Math.abs(c-1)>.00001))return;
   const count=inst?.count??1,faces=count*g.index.count/3;
   if(!Number.isInteger(faces)||faces>44000||faces<1)return;
   const names=Object.keys(g.attributes).sort();
   if(names.some(k=>!/^(position|normal|tangent|uv[0-3]?|color)$/.test(k)))return;
   if(!g.boundingSphere)g.computeBoundingSphere();
   if(inst){if(!inst.boundingSphere)inst.computeBoundingSphere();center.copy(inst.boundingSphere!.center)}
   else center.copy(g.boundingSphere!.center);
   center.applyMatrix4(m.matrixWorld);
   const k=[mat.uuid,m.castShadow,m.receiveShadow,m.renderOrder,Math.floor((center.x+64)/128),Math.floor((center.z+64)/128),
       names.map(k=>{const a=g.attributes[k];return [k,a.itemSize,a.normalized,a.array.constructor.name].join(':')}).join('/')].join(',');
   inspected++;
   const it={mesh:m,inst,count,version:inst?.instanceMatrix.version??0,colorVersion:inst?.instanceColor?.version??-1,
     transform:m.matrixWorld.clone(),mask:m.layers.mask,start:0,end:0,faces,live:true};
   if(!inst&&faces>=220){
     const id=g.uuid+','+k;
     let refs=copies.get(id);if(!refs){refs=[];copies.set(id,refs)}refs.push(it);
   }
   if(faces>8200||p.count*count>18100)return;
   let list=lists.get(k);if(!list){list=[];lists.set(k,list)}
   list.push(it);
 });
 for(const items of copies.values()){
   if(items.length<3)continue;
   const rep=repeat(items);if(!rep)continue;
   repetitions.push(rep);group.add(rep.mesh);submitted+=items.length;
   emitted+=items.length*items[0].faces;bytes+=rep.mesh.instanceMatrix.array.byteLength;
 }
 const candidates=[...lists.values()].map(a=>a.filter(it=>it.mesh.layers.mask===1)).filter(a=>a.length>=2).sort((a,b)=>b.length-a.length);
 for(const list of candidates){
   const estimate=list.reduce((v,i)=>v+i.faces*12+i.mesh.geometry.attributes.position.count*i.count*40,0);
   if(bytes+estimate>106*1024*1024)continue;
   const batch=makePacket(list,list[0].mesh.material as T.Material);
   if(!batch)continue;
   bytes+=batch.index.array.byteLength;for(const attr of Object.values(batch.mesh.geometry.attributes))bytes+=attr.array.byteLength;
   packets.push(batch);group.add(batch.mesh);submitted+=list.length;emitted+=batch.index.count/3;
 }
 scene.add(group);
 function sync(){
   for(const rep of repetitions){
     if(!rep.remaining)continue;
     let dirty=false;
     for(const it of rep.items){
       if(!it.live)continue;
       const m=it.mesh;
       if(visible(m)&&m.material===rep.mesh.material&&m.geometry===rep.mesh.geometry&&
           m.castShadow===rep.mesh.castShadow&&it.transform.equals(m.matrixWorld))continue;
       it.live=false;dirty=true;changed++;rep.remaining--;m.layers.mask=it.mask;
     }
     if(!dirty)continue;
     let j=0;for(const it of rep.items)if(it.live)rep.mesh.setMatrixAt(j++,it.transform);
     rep.mesh.count=j;rep.mesh.visible=j>0;rep.mesh.instanceMatrix.needsUpdate=true;
   }
   for(const batch of packets){
     if(!batch.remaining)continue;
     for(const it of batch.items){
       if(!it.live)continue;
       const m=it.mesh,i=it.inst;
       if(visible(m)&&m.material===batch.mesh.material&&m.castShadow===batch.mesh.castShadow&&
         (!i||(it.version===i.instanceMatrix.version&&it.colorVersion===(i.instanceColor?.version??-1)&&i.count===it.count))&&
         it.transform.equals(m.matrixWorld))continue;
       it.live=false;changed++;
       if(!--batch.remaining)batch.mesh.visible=false;
       batch.index.array.fill(0,it.start,it.end);
       batch.index.addUpdateRange(it.start,it.end-it.start);
       batch.index.needsUpdate=true;
       m.layers.mask=it.mask;
     }
   }
 }
 function dispose(){
   for(const rep of repetitions){
     for(const it of rep.items)it.mesh.layers.mask=it.mask;
     rep.mesh.dispose();
   }
   for(const batch of packets){
     for(const it of batch.items)it.mesh.layers.mask=it.mask;
     batch.mesh.geometry.dispose();
   }
   group.removeFromParent();packets.length=0;
 }
 return {sync,dispose,stats:()=>({inspected,submitted,packets:packets.length+repetitions.length,shared:repetitions.length,emitted,bytes,changed})};
}
