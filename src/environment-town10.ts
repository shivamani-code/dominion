import * as T from 'three';
import {constructHarbour} from './harbour/index.ts';
import {timeOfDay} from './lighting.ts';
import {clearParcels} from './harbour/site.ts';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {ImportedSourceBinding,SourceFracture} from './imported-destruction';
import {createCityDestructionIndex,sourceCitySlots} from './town10-city-destruction.ts';
import {TOWN10_PERGOLA} from './town10-pergola.ts';
import {TOWN10_DISTRICT} from './town10-district.ts';
import {TOWN10_PARKING_MODULES,TOWN10_PARKING_PLAN} from './town10-parking.ts';
import type {AuthoredAssemblyPlan} from './authored-assembly';
import {createMutableSurface,combineMutableSurfaces,type MutableSurface} from './mutable-surface.ts';
import {createTown10WorldState} from './world-state-town10.ts';
import {repairTown10BuildingGeometry,isTown10ArchitecturalComponent} from './town10-building-repair.ts';
import {registerCameraRenderedBatch} from './camera-composition.ts';

// Coordinate frame in original authored, metre-scale Y-up export. Translation
// is the only change to the authored layout; keep the road centre near origin.
const SOURCE_SPAWN=new T.Vector3(22.5,0,26.967);
const PLAY_RADIUS=176; // collect the complete authored land rather than clipping at the spawn district
const DETAIL_RADIUS=185;
const NAVIGATION_LIMIT=480_000;
const V5_ASSET='/assets/environment-town10/town10-v5.gltf';
const V6_ASSET='/assets/environment-town10/town10-v6.gltf';
const primaryLandRE=/^Town10HD_(?:Road_(?:Road|Curb|Gutter|Sidewalk)|Terrain_Ground)/i;
const groundRE=/Town10HD_Road_(?:Road|Curb|Gutter|Sidewalk)|Town10HD_Terrain_Ground|SM_Road_SideWalk_Town10HD|SM_.*(?:Ramp|Stairs|Steps|SkatePark|Pavement)/i;
const porousRE=/foliage|leaf|leaves|grass|\btree|SM_tree|palm|conifer|shrub|fern|vegetation|bush|flower|ivy|decal|road.?mark|road.?sign|crosswalk|line.?mark|flag|wire|billboard|lamp|streetlight|trafficlight|sign/i;
const structuralRE=/building|wall|roof|floor|skyscraper|museum|base|station|facade|block|corner|door|column|hotel|bridge|platform|parapet|fence|stairs|ramp|sidewalk|curb|gutter|terrain/i;
// Whitelist complete, real CARLA objects; never detach vegetation/road,
 // individual sign letters, lightbulbs or the supporting planter of live trees.
const detachableRE=/(?:^|SOURCE_FOLIAGE_)SM_(?:Bench\d*|StreetBench|TrashCan\d*|Bin|Container|BigContainer|ParkingBarrier(?:_Short)?|BikeParking|RoadBike|PlantPot\d+|Chair|Table(?:_Round|_Square)?|Vespa|Kawasaki|Yamaha|Mustang_prop|MiniCooperS|SeatLeon|BusStop|Awning\d+|FoodCart__cart|Barrel|Box\d+|ShoppinCart|MailBox|Dumpster|MapTable|RailingCube|StandNews|MachineGate|GuardShelter|AtmCashier|Pergola|AirConditioner_\d+|laddersNY)(?:_|$)/i;
const openPropRE=/SM_(?:BusStop|Pergola|ParkingBarrier(?:_Short)?|BikeParking|RoadBike|Chair|Table(?:_Round|_Square)?|Bench\d*|StreetBench|RailingCube|laddersNY|Awning\d+|FoodCart__cart|GuardShelter|MachineGate)(?:_|$)/i;
const facadeRE=/^SM_(?:Parking_Wall|Parking_Corner|Wall_0[12]|Hotel_BodyWin\d+|Sky_\d+_BodyWin\d+|SSny_mid_wall|museum_base_column|fenceV\d+)(?:_|$)/i;
const fractureRE=/^SM_(?:block14White|Skyscraper_04_Base_0[1-5])(?:_|$)/i;
const cameraRE=/bollard|streetlight|trafficlight.*pole|SM_.*sign|parkingbarrier/i;
const oceanRE=/ocean|water.?plane|sky.?sphere|background.?plane/i;
const roadMarkingRE=/^Town10HD_Road_Marking_/i;
// Verified against the exact V6 road and lane marking source triangles by
// projected area, full-rect coverage and independent Rapier queries. No road
// strip is synthesized, and each uses a different source module.
const MUTABLE_ROAD_REGIONS=[
  {road:21,x:3,z:-12.6}, {road:20,x:-44,z:-13}, {road:22,x:44,z:-13},
   {road:15,x:3,z:40},{road:16,x:44,z:40},
  {road:23,x:79,z:0},{road:19,x:-90,z:0},{road:32,x:0,z:-89},

] as const;
const size=new T.Vector3(),center=new T.Vector3(),box=new T.Box3(),local=new T.Matrix4(),world=new T.Matrix4();
type Piece={mesh:T.Mesh;matrix:T.Matrix4;bounds:T.Box3};
type Placement={node:T.Object3D;name:string;instance:number;pieces:Piece[];bounds:T.Box3;distance:number;detachable:boolean};

function triangleCount(g:T.BufferGeometry){return Math.floor((g.index?.count??g.attributes.position?.count??0)/3)}
function within(b:T.Box3,r:number){return b.max.x>=-r&&b.min.x<=r&&b.max.z>=-r&&b.min.z<=r;}
function sourceMesh(p:Piece,material:T.Material){const m=new T.Mesh(p.mesh.geometry,material);m.matrixAutoUpdate=false;m.matrix.copy(p.matrix);m.matrixWorld.copy(p.matrix);m.userData.sourceMaterial=Array.isArray(p.mesh.material)?p.mesh.material.map(x=>x.name).join(' '):p.mesh.material.name;m.userData.sourceName=p.mesh.name;return m;}

// Source primitives remain exact for road/curb surfaces. For buildings only,
// retain large source triangles and omit micro-detail triangles. No fabricated
// flat floor, whole-building AABB, heap of generated cubes or guessed road.
function collisionGeometry(p:Piece,threshold:number){
  const g=p.mesh.geometry,index=g.index,positions=g.attributes.position;
  if(!positions||triangleCount(g)===0)return null;
  if(threshold<=0)return g;
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),ab=new T.Vector3(),ac=new T.Vector3();
  const out:number[]=[], count=index?.count??positions.count;
  for(let i=0;i+2<count;i+=3){
    const i0=index?index.getX(i):i,i1=index?index.getX(i+1):i+1,i2=index?index.getX(i+2):i+2;
    a.fromBufferAttribute(positions,i0).applyMatrix4(p.matrix);b.fromBufferAttribute(positions,i1).applyMatrix4(p.matrix);c.fromBufferAttribute(positions,i2).applyMatrix4(p.matrix);
    if(ab.subVectors(b,a).cross(ac.subVectors(c,a)).lengthSq()>=threshold*threshold*4)out.push(i0,i1,i2);
  }
  if(!out.length)return null;
  const remap=new Map<number,number>(), compact:number[]=[];
  for(let i=0;i<out.length;i++){
    const original=out[i]; let replacement=remap.get(original);
    if(replacement===undefined){replacement=remap.size;remap.set(original,replacement);compact.push(positions.getX(original),positions.getY(original),positions.getZ(original));}
    out[i]=replacement;
  }
  const proxy=new T.BufferGeometry();proxy.setAttribute('position',new T.Float32BufferAttribute(compact,3));
  proxy.setIndex(remap.size<65536?new T.Uint16BufferAttribute(out,1):new T.Uint32BufferAttribute(out,1));
  return proxy;
}

/** The opt-in adapter loads the complete authored source glTF graph. Repeated
 * source transforms are preserved; selected prop instances are extracted
 * individually using their original geometry/materials and actual transforms. */
export async function buildTown10Environment(scene:T.Scene,assetUrl?:string,loader=new GLTFLoader()){
  const params=typeof location==='undefined'?new URLSearchParams():new URLSearchParams(location.search);
  let actualAsset=assetUrl??(params.get('townVersion')==='5'?V5_ASSET:V6_ASSET);
  let gltf;
  try{gltf=await loader.loadAsync(actualAsset)}
  catch(error){if(actualAsset!==V6_ASSET||assetUrl)throw error;console.warn('Town10 V6 unavailable; loading preserved V5 source',error);actualAsset=V5_ASSET;gltf=await loader.loadAsync(actualAsset)}

  const root=gltf.scene;
  root.name='CARLA Town10HD / original authored layout';
  root.position.sub(SOURCE_SPAWN);scene.add(root);root.updateWorldMatrix(true,true);
  const stage=root.children[0];
  if(!stage?.children.length)throw new Error('Town10 source has no placement stage');
  const repairEnabled=params.get('townRepair')!=='0'&&(actualAsset===V5_ASSET||actualAsset===V6_ASSET);
  const buildingRepair=await repairTown10BuildingGeometry(stage,gltf,repairEnabled);
  const rebuilding=actualAsset===V6_ASSET&&params.get('patrol')==='1'&&params.get('world')==='1'&&params.get('harbour')!=='0'&&params.get('cityBreak')!=='0'&&repairEnabled;
  const parcels=rebuilding?clearParcels(stage,gltf):undefined;
  let preservedFarArchitecture=0;
  const actorNodeIds=new Map<T.Object3D,number>();for(const n of stage.children){const ni=gltf.parser.associations.get(n)?.nodes;if(ni!==undefined)actorNodeIds.set(n,ni)}
  const citySlots=params.get('world')==='1'&&params.get('feel')==='1'&&params.get('sandbox')==='1'&&params.get('cityBreak')!=='0'?sourceCitySlots(stage,actorNodeIds):new Map<T.Object3D,Map<number,number>>();
  if(rebuilding)for(const node of stage.children){
    const id=actorNodeIds.get(node);
    if(id===2280)citySlots.set(node,new Map([[-1,56]]));
  }
  const placements:Placement[]=[];
  let sourceRenderMeshes=0,sourceRenderedTriangles=0,sourcePlacements=0;
  const meshesByNode=new Map<T.Object3D,T.Mesh[]>();
  const boundsByNode=new Map<T.Object3D,T.Box3>();
  const markingMaterials=new Map<T.Material,T.Material>();
  const markingMaterial=(m:T.Material)=>{let mark=markingMaterials.get(m);if(!mark){mark=m.clone();mark.polygonOffset=true;mark.polygonOffsetFactor=-1;mark.polygonOffsetUnits=-2;markingMaterials.set(m,mark)}return mark};
  for(const node of stage.children){
    const meshes:T.Mesh[]=[];node.traverse(o=>{if((o as T.Mesh).isMesh)meshes.push(o as T.Mesh);});
    if(!meshes.length)continue;
    meshesByNode.set(node,meshes);
    const hasInstances=meshes.some(m=>(m as T.InstancedMesh).isInstancedMesh);
    const count=hasInstances?(meshes.find(m=>(m as T.InstancedMesh).isInstancedMesh) as T.InstancedMesh).count:1;
    sourcePlacements+=count;
    for(const m of meshes){
      sourceRenderMeshes++;sourceRenderedTriangles+=triangleCount(m.geometry)*((m as T.InstancedMesh).isInstancedMesh?(m as T.InstancedMesh).count:1);
      if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
      m.receiveShadow=true;m.castShadow=false;
      // Source marking faces can be coplanar with their authored road.
      // Bias only paint primitives, not the shared ground/road material.
      if(roadMarkingRE.test(node.name))m.material=Array.isArray(m.material)?m.material.map(markingMaterial):markingMaterial(m.material);
    }
    // Point-instanced vegetation may contain tens of thousands of original
    // placements. Its existing GPU batches need only their aggregate source
    // bounds for visibility. Never expand grass blades into CPU nav metadata.
    const aggregate=new T.Box3().setFromObject(node);boundsByNode.set(node,aggregate);
    const name=node.name;
    const needsDetailed=citySlots.has(node)||groundRE.test(name)||structuralRE.test(name)||detachableRE.test(name)||facadeRE.test(name)||fractureRE.test(name)||cameraRE.test(name)||
       !porousRE.test(name)&&meshes.some(m=>{m.geometry.boundingBox!.getSize(size);return size.x>2.5&&size.y>2.5&&size.z>2.5;});
    if(!within(aggregate,DETAIL_RADIUS+30)||!needsDetailed||!citySlots.has(node)&&porousRE.test(name)&&!cameraRE.test(name)&&!detachableRE.test(name)&&!groundRE.test(name))continue;
    for(let instance=0;instance<count;instance++){
      const bounds=new T.Box3(), pieces:Piece[]=[];
      for(const mesh of meshes){
        if(!mesh.geometry.boundingBox)continue;
        world.copy(mesh.matrixWorld);
        if((mesh as T.InstancedMesh).isInstancedMesh){(mesh as T.InstancedMesh).getMatrixAt(instance,local);world.multiply(local);}
        box.copy(mesh.geometry.boundingBox).applyMatrix4(world);
        bounds.union(box);pieces.push({mesh,matrix:world.clone(),bounds:box.clone()});
      }
      if(bounds.isEmpty()||!pieces.length)continue;
      bounds.getSize(size);bounds.getCenter(center);
      const distance=Math.hypot(center.x,center.z);
      const detachable=detachableRE.test(name)&&size.y>.13&&size.x<9&&size.y<9&&size.z<9;
      // Retain only relevant placement data after transforming source geometry.
      // Broad ground and skyline remain rendered in original positions.
      if(within(bounds,DETAIL_RADIUS+30))placements.push({node,name,instance:hasInstances?instance:-1,pieces,bounds,distance,detachable});
    }
  }

  // Spread breakable real props across the entire reachable district. Give
  // the spawn intersection first priority, then round-robin occupied tiles so
  // one park's many benches do not starve the rest of the city.
  const byDistance=(a:Placement,b:Placement)=>a.distance-b.distance||a.bounds.min.y-b.bounds.min.y;
  const candidates=placements.filter(p=>p.detachable&&within(p.bounds,PLAY_RADIUS)&&p.bounds.min.y<12).sort(byDistance);
  const selectSpread=(input:Placement[],limit:number,near:number)=>{
    const out=input.filter(p=>p.distance<=near).slice(0,limit),included=new Set(out);
    const tiles=new Map<string,Placement[]>();
    for(const p of input){if(included.has(p))continue;const c=p.bounds.getCenter(new T.Vector3());const k=Math.floor(c.x/26)+':'+Math.floor(c.z/26);
      const bucket=tiles.get(k)??[];bucket.push(p);tiles.set(k,bucket)}
    while(out.length<limit&&tiles.size)for(const [k,bucket] of tiles){
      if(out.length>=limit)break;const item=bucket.shift();if(item)out.push(item);if(!bucket.length)tiles.delete(k)
    }
    return out;
  };
  const feel=params.get('feel')==='1',sandbox=feel&&params.get('sandbox')==='1',worldMode=sandbox&&params.get('world')==='1';
  // Opt-in authored source assemblies. Match exact original transform and
  // source slot; names are sanitized by GLTFLoader but geometry IDs persist.
  const planByPlacement=new Map<Placement,AuthoredAssemblyPlan>();
  let assemblyPick:Placement|undefined;
  const matchPlacement=(s:{name:string;instance:number;center:number[]})=>{
    const name=s.name.replace(/\s+/g,'_'),target=new T.Vector3(...s.center);
    return placements.find(p=>p.instance===s.instance&&p.name.startsWith(name)&&p.bounds.getCenter(center).distanceTo(target)<.5);
  };
  if(sandbox){
    for(const s of TOWN10_DISTRICT){
      const p=matchPlacement(s);if(!p)throw new Error('Missing original district assembly '+s.plan.id);
      planByPlacement.set(p,s.plan);if(!assemblyPick&&s.kind==='pergola')assemblyPick=p;
    }
    if(worldMode){
      // Fourth authentic shelter: original node 2788 has bit-for-bit equal
      // position/normal/UV/index arrays to node2797, different source v2 material.
      const original=TOWN10_DISTRICT.find(x=>x.plan.id.includes('2797'))!.plan;
      const p=matchPlacement({name:'SM_BusStop_(-1, -2)',instance:-1,center:[-29.295679864,1.521868944,48.490671467]});
      if(!p)throw Error('Missing original world bus shelter 2788');
      planByPlacement.set(p,{...original,id:'Town10 Bus Stop / source node 2788',primitives:original.primitives!.map((pr,i)=>i===0?{...pr,material:'MI_BusStop_v2'}:pr)});
    }
  }else if(feel){
    assemblyPick=candidates.find(p=>/^SM_Pergola_/i.test(p.name)&&p.instance===2&&p.pieces.length===1&&p.bounds.getCenter(center).distanceTo(new T.Vector3(-40.1,1.7,26.983))<.5);
    if(!assemblyPick)throw new Error('Expected original Town10 pergola source not found');planByPlacement.set(assemblyPick,TOWN10_PERGOLA);
  }
  const parkingSelections=sandbox?[{plan:TOWN10_PARKING_PLAN,modules:TOWN10_PARKING_MODULES}]:[];
  if(worldMode)parkingSelections.push({plan:{...TOWN10_PARKING_PLAN,id:'Town10 Parking / 24m original west facade bay'},modules:[
    {name:'SM_Parking_Door_(1, 0)',instance:1,center:[23.826349189,1.722521178,-39.001644869]},
    ...[[38,5.223312043,23.953878731,-39.001637762],[29,8.724101208,23.953832954,-39.001629179],[22,12.224894188,23.953802437,-39.001624411],[16,15.725681923,23.953775734,-39.001620596],[9,19.226474427,23.953745216,-39.001618212],[45,22.727267884,23.953710884,-39.001612013]].map(([instance,y,x,z])=>({name:'SM_Parking_Wall_(1, 0)',instance,center:[x,y,z]}))
  ]});
  const parkingGroups=parkingSelections.map(({modules,plan})=>({plan,members:modules.map(s=>{const p=matchPlacement(s);if(!p)throw Error('Missing original parking bay source '+s.name+' slot '+s.instance);return p})}));
  const parkingMembers=parkingGroups.flatMap(g=>g.members);
  const parkingSet=new Set(parkingMembers);
  // Preserve the broader city's real props while reserving most of the
  // bounded sandbox budget for seven genuine connected source assemblies.
  const propPicks=selectSpread(candidates.filter(p=>!planByPlacement.has(p)&&!parkingSet.has(p)),worldMode?88:sandbox?70:assemblyPick?133:134,48);
  const shellPicks=rebuilding?[]:selectSpread(placements.filter(p=>!planByPlacement.has(p)&&!parkingSet.has(p)&&facadeRE.test(p.name)&&within(p.bounds,PLAY_RADIUS)&&p.bounds.min.y<25&&
    p.bounds.getSize(size).x<16&&size.y<13&&size.z<16&&!oceanRE.test(p.name)).sort(byDistance),20,44);
  const floorRings=placements.filter(p=>/^SM_block14White(?:_|$)/i.test(p.name)&&p.pieces.length===1&&p.distance<55&&p.bounds.min.y>4.1&&p.bounds.max.y<18)
    .sort(byDistance);
  const podiums=placements.filter(p=>/^SM_Skyscraper_04_Base_0[1-5](?:_|$)/i.test(p.name)&&p.pieces.length===1&&p.distance<55&&
    p.bounds.min.y<1&&p.bounds.max.y<15).sort(byDistance);
  const fracturePicks=[...(rebuilding?[]:[...floorRings.slice(0,2),...podiums.slice(0,3)]),...planByPlacement.keys(),...parkingMembers];
  const exactOpenProps=new Set<Placement>();let exactOpenTriangles=0;
  for(const p of propPicks.filter(p=>openPropRE.test(p.name))){
    const count=p.pieces.reduce((n,m)=>n+triangleCount(m.mesh.geometry),0);
    exactOpenProps.add(p);exactOpenTriangles+=count;
  }
  const selected=[...propPicks,...shellPicks,...fracturePicks];
  const selectedKeys=new Set(selected.map(p=>p.node.uuid+':'+p.instance));
  const city=citySlots.size?createCityDestructionIndex(citySlots,actorNodeIds,placements,selectedKeys,rebuilding||['1','2','3'].includes(params.get('cityShells')??'')?scene:undefined,rebuilding?4:Number(params.get('cityShells')??'1')):undefined;
  const fractureSet=new Set(fracturePicks),shellSet=new Set(shellPicks);
  const objects:T.Object3D[]=[],fracture:SourceFracture[]=[];
  const bindings=new Map<T.Object3D,ImportedSourceBinding>();
  const dormant=new T.Group();dormant.name='Town10 dormant source replicas (hidden until detached)';scene.add(dormant);
  const units=selected.filter(p=>!parkingSet.has(p)).map(p=>({members:[p],plan:planByPlacement.get(p)}));
  units.push(...parkingGroups);
  for(const {members,plan} of units){
    const first=members[0],structural=!!plan||fractureSet.has(first)||shellSet.has(first);
    const states=members.map(p=>{
      const originalVisible=p.node.visible;
      const slots=p.instance===-1?[]:p.pieces.flatMap(piece=>{
        const im=piece.mesh as T.InstancedMesh;if(!im.isInstancedMesh)return [];
        im.instanceMatrix.setUsage(T.DynamicDrawUsage);
        const matrix=new T.Matrix4();im.getMatrixAt(p.instance,matrix);
        return [{im,matrix,hidden:matrix.clone().setPosition(1e6,1e6,1e6)}];
      });
      return {p,originalVisible,slots};
    });
    const pieces=members.flatMap(p=>p.pieces.map(piece=>{const m=sourceMesh(piece,piece.mesh.material as T.Material);m.name=piece.mesh.name;m.receiveShadow=true;m.castShadow=true;return m}));
    let node:T.Object3D;
    if((plan||fractureSet.has(first))&&pieces.length===1)node=pieces[0];
    else {node=new T.Group();node.add(...pieces)}
    node.name=members.length>1?plan!.id:first.name+' / source '+(first.instance<0?'node':first.instance);
    node.visible=false;dormant.add(node);
    bindings.set(node,{
      structural,exactCollider:structural||exactOpenProps.has(first),
      sourceIntact:()=>states.every(({p,originalVisible,slots})=>p.instance===-1?p.node.visible===originalVisible:slots.every(s=>{const current=new T.Matrix4();s.im.getMatrixAt(p.instance,current);return current.equals(s.matrix)})),
      setReleased(released){for(const {p,originalVisible,slots} of states){
        if(p.instance===-1)p.node.visible=originalVisible&&!released;
        else for(const s of slots){s.im.setMatrixAt(p.instance,released?s.hidden:s.matrix);s.im.instanceMatrix.needsUpdate=true}
      }}
    });
    if(plan)fracture.push({mesh:node,assembly:plan,maxCells:plan.parts.length});
    else if(fractureSet.has(first)&&node instanceof T.Mesh)fracture.push({mesh:node,cellSize:fractureRE.test(first.name)&&/block14/i.test(first.name)?4.6:2.8,maxCells:/block14/i.test(first.name)?24:16});
    else objects.push(node);
  }

  const collisionMesh=new T.Group();collisionMesh.name='Town10 authored collision triangles';
  const batchedRoot=new T.Group();batchedRoot.name='Town10 source material render batches';scene.add(batchedRoot);
  let mutable:MutableSurface|undefined;
  const mutableOriginals=new Set<T.Mesh>(),mutableByRoad=new Map<T.Mesh,MutableSurface>();
  const mutableRejected:{road:number;cause:string}[]=[];
  if(worldMode){
    const plans=actualAsset===V6_ASSET&&params.get('terrainRegions')!=='1'?MUTABLE_ROAD_REGIONS.slice(0,8):MUTABLE_ROAD_REGIONS.slice(0,1);
    for(const [i,plan] of plans.entries()){
      const p=placements.find(q=>q.instance===-1&&q.name.startsWith('Town10HD_Road_Road_'+plan.road+'Node_')&&q.bounds.containsPoint(new T.Vector3(plan.x,q.bounds.min.y,plan.z))&&q.pieces.length===1);
      if(!p){if(i===0)throw Error('Expected exact original Town10 source street missing');mutableRejected.push({road:plan.road,cause:'missing original road'});continue}
      const road=p.pieces[0].mesh,bounds=new T.Box3(new T.Vector3(plan.x-6,-.01,plan.z-4.5),new T.Vector3(plan.x+6,.01,plan.z+4.5));
      const marks=[...meshesByNode].filter(([n])=>n.name.startsWith('Town10HD_Road_Marking_'+(plan.road-1)+'Node')&&boundsByNode.get(n)!.intersectsBox(bounds)).flatMap(([,m])=>m).filter(m=>!(m as T.InstancedMesh).isInstancedMesh);
      if(mutableOriginals.has(road)||marks.some(m=>mutableOriginals.has(m))){mutableRejected.push({road:plan.road,cause:'shared source geometry'});continue}
      try{
        const region=createMutableSurface(road,marks,bounds,batchedRoot,{cellSize:i===0?.28:(plan.road===15||plan.road===19?.55:.50),maxStrokes:4});mutableByRoad.set(road,region);mutableOriginals.add(road);marks.forEach(m=>mutableOriginals.add(m));
      }catch(e){if(i===0)throw e;mutableRejected.push({road:plan.road,cause:String(e)})}
    }
    mutable=combineMutableSurfaces([...mutableByRoad.values()]);collisionMesh.userData.mutableSourceSurface=mutable;
  }
  const proxyMat=new T.MeshBasicMaterial();
  const staticColliders:T.Box3[]=[];const cameraPropColliders:T.Box3[]=[];
  const groundPieces:Piece[]=[],structuralPieces:Piece[]=[];
  let heavyBackdropHidden=0,visibleMeshCount=0,visibleTrianglesEstimate=0;
  // Cull distant tiny detail groups only, never reconstruct or shuffle assets.
  // Large silhouettes persist; cap near-field shadows to reduce shadow pass costs.
  const nodesNear=new Set<T.Object3D>(),nearShadow=new Set<T.Object3D>();
  for(const [node,b] of boundsByNode){
    if(within(b,DETAIL_RADIUS))nodesNear.add(node);
    if(within(b,176)&&b.getSize(size).y>.5&&!porousRE.test(node.name))nearShadow.add(node);
  }
  for(const [node,meshes] of meshesByNode){
    if(!nodesNear.has(node)){
      const bb=boundsByNode.get(node)??new T.Box3().setFromObject(node);
      bb.getSize(size);
      if(porousRE.test(node.name)||Math.max(size.x,size.y,size.z)<28){
        if(repairEnabled&&isTown10ArchitecturalComponent(node.name)&&!porousRE.test(node.name))preservedFarArchitecture++;
        else{node.visible=false;heavyBackdropHidden++;}
      }
    }
    for(const m of meshes){m.castShadow=node.visible&&!roadMarkingRE.test(node.name)&&(nearShadow.has(node)||within(boundsByNode.get(node)!,PLAY_RADIUS)&&!Array.isArray(m.material)&&/M_PlatanusTrunk|MI_Aporosa_trunk|Palm_Bark|M_Cypress_Bark|Palm_Stem/i.test(m.material.name));if(node.visible){visibleMeshCount++;visibleTrianglesEstimate+=triangleCount(m.geometry)*((m as T.InstancedMesh).isInstancedMesh?(m as T.InstancedMesh).count:1);}}
  }

  for(const p of placements){
    if(!within(p.bounds,PLAY_RADIUS+8)||selectedKeys.has(p.node.uuid+':'+p.instance))continue;
    p.bounds.getSize(size);
    if(cameraRE.test(p.name)&&p.distance<PLAY_RADIUS+12&&size.x<3&&size.z<3&&size.y>.5)cameraPropColliders.push(p.bounds.clone());
    const split=city?.shellSources.get(p);if(split){for(const cell of split.cells)structuralPieces.push(...cell.pieces);continue;}
    const cityMember=!!city?.byPiece.has(p.pieces[0]);if(oceanRE.test(p.name)||!cityMember&&porousRE.test(p.name)&&!groundRE.test(p.name))continue;
    const isGround=groundRE.test(p.name);
    const isStructure=cityMember||structuralRE.test(p.name)||size.y>2.5&&size.x>2.5&&size.z>2.5;
    if(!isGround&&!isStructure)continue;
    for(const piece of p.pieces){
      if(isGround){groundPieces.push(piece);continue;}
      if(triangleCount(piece.mesh.geometry)>0&&!piece.mesh.userData.repairedFacadeInterior)structuralPieces.push(piece);
    }
    // Debris-only obstacle proxies for nearby solid source walls; no entire
    // building volume is added to player movement or projectile aim.
    if(!cityMember&&p.distance<43&&p.bounds.min.y<3&&size.y>2&&size.x>.5&&size.z>.5&&size.x*size.z<500&&staticColliders.length<48)staticColliders.push(p.bounds.clone());
  }
  const removableTriangleReserve=Math.min(230000,Math.ceil((exactOpenTriangles+[...shellPicks,...fracturePicks].reduce((sum,p)=>sum+p.pieces.reduce((n,m)=>n+triangleCount(m.mesh.geometry),0),0))*1.18));
  // Exact shell proxies filled after adaptive reduction consume additional space; reserve it before choosing the source threshold rather than stealing the terrain or exceeding the measured navigation cap.
  const multiRegionReserve=mutableByRoad.size>1?9500:0;
  const harbour=rebuilding&&city?constructHarbour(scene,timeOfDay(params.get('time'))):undefined;
  const extra=harbour?.kit.collisionTriangles??0;
  const permanentTriangleLimit=NAVIGATION_LIMIT-removableTriangleReserve-multiRegionReserve-extra;
  let groundTriangles=0,structureTriangles=0,threshold=.065;
  for(const p of groundPieces){
    const region=mutableByRoad.get(p.mesh);if(region){for(const original of region.staticMeshes){const m=new T.Mesh(original.geometry,proxyMat);m.userData.sourceMaterial=original.userData.sourceMaterial;m.userData.sourceName=original.userData.sourceName;collisionMesh.add(m);groundTriangles+=triangleCount(m.geometry)}groundTriangles+=region.stats().triangles;continue;}
    const m=sourceMesh(p,proxyMat);collisionMesh.add(m);groundTriangles+=triangleCount(m.geometry);
  }
  if(groundTriangles> permanentTriangleLimit)throw new Error('Town10 authored ground exceeds navigation budget; collision export needs subdivision.');
  // Adaptive detail reduction preserves road triangles first. Increase
  // minimum world triangle area only for architecture if the CPU budget
  // is exceeded, always using geometric triangles from the source.
  let structures:{p:Piece;g:T.BufferGeometry}[]=[],acceptedThreshold=threshold,lower=0,upper=0;
  // Refine the smallest threshold fitting the fixed triangle budget instead
  // of discarding up to an entire coarse threshold increment worth of walls.
  // Ground-level walls receive priority over high-rise micro-details.
  for(let pass=0;pass<10;pass++){
    let triangles=0;const trial:{p:Piece;g:T.BufferGeometry}[]=[];
    for(const p of structuralPieces){
      const g=collisionGeometry(p,p.mesh.userData.repairedFacadeCollider ? .001 : threshold*(p.bounds.min.y<4?.45:p.bounds.min.y<22?.85:1.4));if(g){triangles+=triangleCount(g);trial.push({p,g});}
    }
    if(groundTriangles+triangles<=permanentTriangleLimit){
      structures.forEach(x=>x.g.dispose());structures=trial;structureTriangles=triangles;acceptedThreshold=threshold;upper=threshold;
      if(!lower||groundTriangles+triangles>=permanentTriangleLimit*.965||upper-lower<.025)break;
      threshold=(lower+upper)*.5;
    }else{
      trial.forEach(x=>x.g.dispose());lower=threshold;
      if(upper&&upper-lower<.025)break;
      threshold=upper?(lower+upper)*.5:threshold*1.9;
    }
  }
  threshold=acceptedThreshold;
  // Preserve additional real ground-storey architectural triangles for the
  // opt-in hollow shell branch. Do NOT force the adaptive budget higher and
  // erase unrelated city geometry. The verified V6 baseline has ~27k spare
  // navigation triangles; spend at most 20k and leave explicit headroom.
  let shellGroundExtraTriangles=0,shellGroundThreshold=0,extendedShellGroundExtraTriangles=0,extendedShellGroundThreshold=0,towerShellGroundExtraTriangles=0,towerShellGroundThreshold=0;
  if(city?.shellSources.size&&actualAsset===V6_ASSET){
    const refineFamily=(family:'white'|'block12'|'ny-tower',budget:number)=>{
      const nearGround=structuralPieces.filter(p=>{const c=city.byPiece.get(p);return c?.shellFamily===family&&c.box.min.y<4});
      const old=new Map(structures.map(s=>[s.p,s]));for(const limit of [.02,.025,.03,.035,.04,.05,.07,.10,.15,.2,.3,.4]){
        const trial:{p:Piece;g:T.BufferGeometry;prior?:{p:Piece;g:T.BufferGeometry};extra:number}[]=[];let extra=0;
        for(const p of nearGround){const g=collisionGeometry(p,limit);if(!g)continue;const prior=old.get(p),delta=triangleCount(g)-(prior?triangleCount(prior.g):0);if(delta<=0){g.dispose();continue}trial.push({p,g,prior,extra:delta});extra+=delta}
        if(extra>budget){for(const t of trial)t.g.dispose();continue}
        for(const t of trial){if(t.prior){t.prior.g.dispose();t.prior.g=t.g}else structures.push({p:t.p,g:t.g})}structureTriangles+=extra;return {extra,threshold:limit};
      }return {extra:0,threshold:0};
    };
    const white=refineFamily('white',20000);shellGroundExtraTriangles=white.extra;shellGroundThreshold=white.threshold;
    // Separate reserve so new families cannot steal the prior white facade
    // fidelity. The entire tested V6 nav budget must still remain under 480k.
    if(Number(params.get('cityShells')??0)>=2){const extended=refineFamily('block12',4500);extendedShellGroundExtraTriangles=extended.extra;extendedShellGroundThreshold=extended.threshold;}
    if(Number(params.get('cityShells')??0)>=3){const extended=refineFamily('ny-tower',1300);towerShellGroundExtraTriangles=extended.extra;towerShellGroundThreshold=extended.threshold;}
  }
  if(!structures.length&&structuralPieces.length)throw new Error('Town10 collision detail budget not met.');
  for(const {p,g} of structures){const m=sourceMesh(p,proxyMat);m.geometry=g;if(!city?.register(p,m))collisionMesh.add(m);}
  const portStats=harbour&&city?harbour.kit.finish(city,collisionMesh):undefined;
  structureTriangles+=extra;
  if(city){structureTriangles+=city.fillMissing(proxyMat);for(const g of city.tileRoots.values())collisionMesh.add(g);collisionMesh.userData.cityBreak=city}
  collisionMesh.updateMatrixWorld(true);
  // Batch non-instanced, non-detachable nearby authored primitives only.
  // Retain source instancing, and preserve per-tile frustum culling. This does
  // not change the geometry, materials, source transform or collision layout.
  const batches=new Map<string,{material:T.Material;items:T.Mesh[];shadow:boolean}>();
  const selectedNodes=new Set(selected.filter(p=>p.instance===-1).map(p=>p.node));
  for(const [node,meshes] of meshesByNode){
    if(!node.visible||selectedNodes.has(node)||city?.candidateNodes.has(node)||!nodesNear.has(node))continue;
    for(const m of meshes){
      if(mutableOriginals.has(m)||(m as T.InstancedMesh).isInstancedMesh||Array.isArray(m.material)||m.material.transparent||m.matrixWorld.determinant()<0)continue;
      if(!m.geometry.index||!m.geometry.attributes.normal||!m.geometry.attributes.uv)continue;
      box.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);box.getCenter(center);box.getSize(size);
      if(size.x>40||size.z>40||size.y>65)continue;
      const tile=Math.floor(center.x/32)+':'+Math.floor(center.z/32);
      const key=m.material.uuid+':'+tile+':'+m.castShadow;
      let batch=batches.get(key);if(!batch){batch={material:m.material,items:[],shadow:m.castShadow};batches.set(key,batch);}
      batch.items.push(m);
    }
  }
  let batchesCreated=0,renderDrawReduction=0;
  for(const {material,items,shadow} of batches.values()){
    if(items.length<2)continue;
    const geometries=items.map(m=>{const g=m.geometry.clone();for(const k of Object.keys(g.attributes))if(!['position','normal','uv'].includes(k))g.deleteAttribute(k);g.applyMatrix4(m.matrixWorld);return g;});
    const geometry=mergeGeometries(geometries,false);geometries.forEach(g=>g.dispose());
    if(!geometry)continue;
    geometry.computeBoundingSphere();const mesh=new T.Mesh(geometry,material);mesh.castShadow=shadow;mesh.receiveShadow=true;batchedRoot.add(mesh);
    // Preserve camera-source visibility for only real successfully merged static shafts.
    items.forEach(m=>{registerCameraRenderedBatch(m,mesh);m.visible=false;});batchesCreated++;renderDrawReduction+=items.length-1;
  }
  // The navigation envelope follows actual original land geometry. The old
  // +/-94m artificial stop bisected real roads and even prevented flying over
  // the tallest authored towers. Keep a small recovery margin only beyond the
  // outer land edge; retain the player's fall/recovery logic for true voids.
  const land=new T.Box3(),roads=new T.Box3();let highest=0;
  for(const p of placements){
    if(primaryLandRE.test(p.name)&&!oceanRE.test(p.name)){land.union(p.bounds);if(/^Town10HD_Road_Road/i.test(p.name))roads.union(p.bounds)}
    if(!oceanRE.test(p.name)&&structuralRE.test(p.name))highest=Math.max(highest,p.bounds.max.y);
  }
  if(land.isEmpty()||roads.isEmpty())throw new Error('Town10 source ground/road extents missing');
  const navigationBounds=new T.Box3(new T.Vector3(land.min.x-2,Math.min(-4,land.min.y-3),land.min.z-2),new T.Vector3(land.max.x+2,Math.max(195,Math.ceil(highest)+18),land.max.z+2));
  const spawn=worldMode?new T.Vector3(2.5,0,-8.5):sandbox?new T.Vector3(6,0,-16):new T.Vector3(0,0,0),spawnHeading=sandbox?0:Math.PI/2,enemySpawn=sandbox?new T.Vector3(9,0,-14):new T.Vector3(8,0,.05);
  const stats={parcels,harbour:portStats,mutablePatches:mutableByRoad.size,mutableRejected,cityBuildings:city?.stats(),sourcePlacements,sourceRenderMeshes,sourceRenderedTriangles,visibleMeshCount,visibleTrianglesEstimate,heavyBackdropHidden,
    nearbyPlacements:placements.length,batchesCreated,renderDrawReduction,groundTriangles,structureTriangles,collisionTriangles:groundTriangles+structureTriangles,
    threshold,shellGroundExtraTriangles,shellGroundThreshold,extendedShellGroundExtraTriangles,extendedShellGroundThreshold,towerShellGroundExtraTriangles,towerShellGroundThreshold,removableTriangleReserve,multiRegionReserve,permanentTriangleLimit,openPropExactCount:exactOpenProps.size,openPropExactTriangles:exactOpenTriangles,navigationBounds:[navigationBounds.min.toArray(),navigationBounds.max.toArray()],roadBounds:[roads.min.toArray(),roads.max.toArray()],markingMaterials:markingMaterials.size,asset:actualAsset,detachable:objects.length,propPlacements:propPicks.length,structuralPlacements:shellPicks.length,fracturePlacements:fracturePicks.length,connectedAssembly:assemblyPick?{name:assemblyPick.name,sourceInstance:assemblyPick.instance,center:assemblyPick.bounds.getCenter(new T.Vector3()).toArray(),parts:TOWN10_PERGOLA.parts.length}:undefined,connectedAssemblies:units.filter(u=>!!u.plan).map(u=>({id:u.plan!.id,parts:u.plan!.parts.length,center:u.members.reduce((b,p)=>b.union(p.bounds),new T.Box3()).getCenter(new T.Vector3()).toArray(),sourcePlacements:u.members.length})),selectedSourceTriangles:selected.reduce((sum,p)=>sum+p.pieces.reduce((n,m)=>n+triangleCount(m.mesh.geometry),0),0),cameraPropColliders:cameraPropColliders.length,staticColliders:staticColliders.length};
  console.info('Town10 authored map adapter',stats);
  Object.assign(stats,{buildingRepair:{...buildingRepair,preservedFarArchitecture}});
  root.userData.town10Stats=stats;
  const worldState=worldMode?createTown10WorldState(root,{terrainRoot:batchedRoot,mutableSurface:mutable?.mesh}):undefined;
  return {root,harbour,colliders:[] as T.Box3[],cameraPropColliders,collisionMesh,navigationBounds,spawn,spawnHeading,enemySpawn,label:'CARLA Town10HD',
    destructionOptions:{objects,fracture,bindings,city,collisionSurface:collisionMesh,groundY:0,groundHalfExtent:190,staticColliders,maxDynamic:worldMode?388:sandbox?320:256,maxLiveBodies:worldMode?88:sandbox?80:64,maxReleasesPerBlast:worldMode?36:sandbox?32:28,feel,sandbox,worldMode,mutableSurface:mutable},stats:{...stats,mutableGround:mutable?.stats()},worldState};
}






