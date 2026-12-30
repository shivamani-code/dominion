import * as T from 'three';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {CITY_ACTORS} from '../town10-city-actors.ts';

// Only operate on the verified V6 graph. Keep the three campaign targets,
// the apartment terraces, civic arcade and spiral garage on their original
// instance slots. Replace incomplete shells as whole parcels *before* any
// render batches, navigation data or destruction bindings are constructed.
const retained=new Set([2,3,4,5,6,7,8,9,10,11,14,15,25,33,34,35,43,44,53,56,65,107,108,111,112,113,114,115,116,117,118,119,120]);
const oldScenery=/^(?:BP_SplinePoweLine|SM_ElectricPole|SM_bannerSingle|SOURCE_FOLIAGE_SM_waterDepot|SM_(?:Beach|sea2M|Sea(?:_|$)|Pier|Block10_|skyEvo|skysEvo|Skycraper|MuseumGate|T03_RailTrain|Station_|passenger|Hotel_|Cartel_Add|Pole_Add|Flag_Wall|StreetLightWall|WallBridge|Ap_BodyWin|Sky_05_BaseDoor|stairT10|Town03_SM_stone))/i;
// Attachments on the deleted V6 demonstration piers. The lights, lenses,
// trees and bins are separate slots, sometimes well above the old ground.
const pierSlots=new Set([
 512,513,518,668,879,880,881,885,886,958,959,960,962,963,964,
 1429,1430,1439,1440,1449,1450,1451,1681,1685,1689,1708,1709,1711,
 1720,1721,1722,1736,1737,1739,1748,1749,1750,1764,1765,1767,1776,1777,1778,
 2850,2853,2854,2930,2931,2951,2952,2963,2964,2978,2979,3003,3005,3017,3018,
 3027,3028,3051,3054,3058,3059,3143,3144,3145,3146
]);
// These legacy props use Z-up local coordinates. Keep their placement matrices,
// including the three different scales on the public-art plinth.
function harbourProps(){
 const coast=new Map<T.Material,T.Material>();
 function grass(material:T.Material){
  const m=material as T.MeshStandardMaterial;
  if(!m.isMeshStandardMaterial||!/^MI_(GrassLeaf_0[1-5]|Grass_01|Bush)(?:$|[ ._])/i.test(m.name))return material;
  const cached=coast.get(m);if(cached)return cached;
  // Leave the old alpha channels, wind attributes and instance transforms
  // intact. Cool the base of the beds, with sunlit straw on the reed tips.
  const clone=m.clone();
  const tint=/Bush/.test(m.name)?0xb9c4b7:/Leaf_0[24]/.test(m.name)?0xc1ad98:0x9cacac;
  clone.color.multiply(new T.Color(tint));
  clone.emissiveIntensity*=.15;clone.roughness=.87;clone.metalness=0;
  coast.set(m,clone);
  return clone
 }
 const cache=new Map<string,{geometry:T.BufferGeometry,material:T.MeshStandardMaterial}>();
 function make(reeds:boolean){
  const pos:number[]=[],rgb:number[]=[],uv:number[]=[],indices:number[]=[];
  function vertex(x:number,y:number,z:number,c:T.Color){
   pos.push(x,y,z);rgb.push(c.r,c.g,c.b);uv.push(x*.1,z*.1);
  }
  function strip(i:number){
   indices.push(i,i+1,i+2,i+2,i+1,i+3)
  }
  if(reeds){
   // Folded, arching blades replace opaque white alpha cards.
   for(let j=0;j<35;j++){
    const a=j*2.39996,x=Math.cos(a),y=Math.sin(a),f=Math.sqrt(j/35);
    const tone=new T.Color([0x79894e,0x3d664a,0xa19767,0x517665][j%4]);
    for(let k=0;k<=5;k++){
     const t=k/5,r=f*(.9+2.74*t*t),w=(.18+.36*Math.sin(Math.PI*t))*(1-t**5);
     const h=-.32+(7.94-f*2.14+.38*Math.sin(j*11))*t-2.61*f*t**4;
     const i=pos.length/3;
     for(const s of [-1,0,1]){
      const c=tone.clone().multiplyScalar((.24+.86*t)*(s<0?.72:1));
      vertex(x*r-y*w*s,y*r+x*w*s,h+(s===0?w*.57:0),c)
     }
     if(k)for(const u of [i-3,i-2])indices.push(u,u+1,u+3,u+3,u+1,u+4)
    }
   }
  }else{
   // Three continuous folded bronze ribbons share a dark tapered footing.
   for(let j=0;j<3;j++){
    for(let k=0;k<=36;k++){
     const t=k/36,a=j*Math.PI*2/3+3.76*t;
     const r=.66+1.47*Math.sin(Math.PI*t)**2,w=.77-.54*t;
     const i=pos.length/3;
     for(const s of [-1,0,1]){
      const radius=r+(s===0?.38:0);
      vertex(radius*Math.cos(a)-s*w*Math.sin(a),radius*Math.sin(a)+s*w*Math.cos(a),
       .88+25.62*t,new T.Color(s===0?0xe6b56d:s<0?0x865338:0x344b56))
     }
     if(k)for(const u of [i-3,i-2])indices.push(u,u+1,u+3,u+3,u+1,u+4)
    }
   }
   for(let k=0;k<=24;k++){
    const a=k*Math.PI/12,i=pos.length/3;
    for(const [r,h] of [[2.68,-.5],[2.68,.52],[2.31,.87],[2.31,1.04],[0,1.04]]){
     vertex(r*Math.cos(a),r*Math.sin(a),h,new T.Color(h===.87?0xdfad69:0x33434b))
    }
    if(k)for(let j=0;j<4;j++){const u=i-5+j;indices.push(u,u+5,u+1,u+1,u+5,u+6)}
   }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(new Float32Array(pos.length),3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,
   roughness:reeds?.84:.34,metalness:reeds?0:.56});
  material.name=reeds?'Harbour reeds':'Twilight bronze';
  return {geometry,material}
 }
 return (node:T.Object3D)=>{
  if(/Grass|RepSpline|Bush/i.test(node.name))node.traverse(obj=>{
   const mesh=obj as T.Mesh;
   if(mesh.isMesh)mesh.material=Array.isArray(mesh.material)?mesh.material.map(grass):grass(mesh.material)
  });
  const reeds=/SM_Rushes/i.test(node.name);
  if(!reeds&&!/^SM_Sculpture01/i.test(node.name))return;
  const key=reeds?'garden':'plaza';
  if(!cache.has(key))cache.set(key,make(reeds));
  const asset=cache.get(key)!;
  node.traverse(child=>{
   const mesh=child as T.Mesh;
   if(!mesh.isMesh)return;
   mesh.geometry=asset.geometry;mesh.material=asset.material;
   if((mesh as T.InstancedMesh).isInstancedMesh){
    const group=mesh as T.InstancedMesh;
    group.boundingBox=null;group.boundingSphere=null
   }
  })
 }
}
export function clearParcels(stage:T.Object3D,gltf:GLTF){
 const removed=new Set<number>(),actors=new Set<number>();
 const dress=harbourProps();
 let groups=0;
 for(const node of [...stage.children]){
  dress(node);
  const id=gltf.parser.associations.get(node)?.nodes;
  const path=node.userData.sourcePath as string|undefined;
  const actor=path?.match(/^\/Root\/ProceduralBuilding_(\d+)$/);
  const ids=new Set<number>(id===undefined?[]:CITY_ACTORS[id]?.map(pair=>pair[1]));
  if(actor)ids.add(+actor[1]);
  // Actors 26/27 are literally layered over actor 25. Keep 25's siege
  // target at its precise coordinate. Rebuild the neighbouring parcel.
  
  if(ids.size&&[...ids].some(i=>retained.has(i))){
   if([...ids].some(i=>!retained.has(i)))throw Error('Unexpected mixed parcel '+node.name);
   continue;
  }
  // The source parked cars are also the templates used by the traffic
  // simulation. Preserve their local axes and material bindings, and park
  // them in actual bays beyond the new freight buildings.
  if(id===796||id===797){
   const c=new T.Box3().setFromObject(node).getCenter(new T.Vector3());
   const target=c.clone();target.z=id===796?157.6:154.28;
   node.position.add(stage.worldToLocal(target).sub(stage.worldToLocal(c)));
   node.updateMatrix();node.updateWorldMatrix(false,true)
  }
  // The first three benches stay at the head of the pier.
  if(id===511)node.traverse(child=>{const inst=child as T.InstancedMesh;if(inst.isInstancedMesh)inst.count=Math.min(inst.count,3)});
  if(ids.size||oldScenery.test(node.name)||id!==undefined&&(
    pierSlots.has(id)||id===957||id>=965&&id<=970||id===900||id===1702||id===939||id===944||
    id>=701&&id<=714||id>=716&&id<=724||id===733||id===655||id===521||id===522||id===530||id===597||id===598||id===806||id===809||id===847||
    id>=815&&id<=820||id>=2877&&id<=2879||id===591||id===592||id===580||id===581||
    id>=523&&id<=528||id>=533&&id<=536||
    // Secondary pavement sheets beyond the island; retain original terrain.
    id>=280&&id<=332)){
    node.removeFromParent();groups++;
    if(id!==undefined)removed.add(id);
    for(const i of ids)actors.add(i);
  }
 }
 for(const prefix of ['SM_MiniCooperS_','SM_SeatLeon_']){
  if(!stage.children.some(n=>n.name.startsWith(prefix)))throw Error('Missing traffic model '+prefix);
 }
 return {replacedGroups:groups,retiredNodes:removed.size,replacedActors:actors.size};
}

