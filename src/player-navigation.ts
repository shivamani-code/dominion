import type {CityDestructionIndex} from './town10-city-destruction';
import { Box3, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import type {RemovableSourceCollision,DynamicSourceDebris} from './source-collision';
import type {MutableSurface} from './mutable-surface';
import {createCameraSourceOcclusion} from './camera-source-occlusion.ts';

/** Geometry of the authored map, or a deliberately simplified triangle collision export.
 * Never pass decorative proxies that fill doorways or entire occupied blocks. */
export interface PlayerNavigationOptions {
  surface: Object3D;
  bounds?: Box3;
  heading?: number;
  getMachineBounds?:()=>Box3|undefined;
  getDynamicColliders?: () => Box3[];
  getTrafficBodies?: () => DynamicSourceDebris[];
  getPatrolBodies?: () => DynamicSourceDebris[];
  /** Visible moving actors/obstacles, used only for chase camera occlusion. */
  getCameraColliders?: () => Box3[];
  /** Actual scene, camera-only source facade and loose replica geometry. */
  cameraSourceScene?: Object3D;
  /** Optional exact live actor sight ray. Unlike camera occluder AABBs, it
   * is used only to converge real hand casting with the on-screen reticle. */
  getAimTarget?: (origin:Vector3,direction:Vector3,max:number)=>number|undefined;
  /** Same existing source triangle index, camera-only opaque wood filter. */
  raycastCameraWood?: (origin:Vector3,direction:Vector3,max:number)=>number|undefined;
  cameraWoodNear?: (point:Vector3,range:number)=>boolean;
  cameraWoodProximity?: (point:Vector3,radius:number)=>number|undefined;
}

const radius=.34, height=1.88, margin=.022, half=height*.5;
const xyz=new Vector3();
// Most navigation boxes are the same authored objects for thousands of
// revisions. Check all six coordinates before reusing a rounded collider key.
const colliderKeys=new WeakMap<Box3,{bounds:Box3;key:string}>();
function boxKey(b:Box3){
  let prior=colliderKeys.get(b);
  if(prior?.bounds.equals(b))return prior.key;
  const key=[b.min.x,b.min.y,b.min.z,b.max.x,b.max.y,b.max.z].map(n=>n.toFixed(4)).join(',');
  if(prior){prior.bounds.copy(b);prior.key=key}
  else colliderKeys.set(b,{bounds:b.clone(),key});
  return key;
}

/** Converts source-authored triangles from their actual scene transforms to world space.
 * Indexed geometry is retained; no AABB replacement for an arch, curb, stairs or slope. */
export function collectMapTriangles(surface:Object3D,mode:'all'|'permanent'|'intactCity'='all'){
  surface.updateWorldMatrix(true,true);
  let verts=0,indices=0;
  const meshes:Mesh[]=[];
  surface.traverse(o=>{const m=o as Mesh;if(m.isMesh&&m.geometry?.attributes.position&&!m.userData.noCollision&&!(mode==='permanent'&&m.userData.cityProxy)&&!(mode==='intactCity'&&m.userData.cityReleased)){
    meshes.push(m);verts+=m.geometry.attributes.position.count;indices+=m.geometry.index?.count??m.geometry.attributes.position.count;
  }});
  const positions=new Float32Array(verts*3), index=new Uint32Array(indices);
  let vertexOffset=0,indexOffset=0;
  for(const mesh of meshes){
    const a=mesh.geometry.attributes.position,i=mesh.geometry.index;
    for(let n=0;n<a.count;n++){
      xyz.fromBufferAttribute(a,n).applyMatrix4(mesh.matrixWorld);
      const offset=(vertexOffset+n)*3;positions[offset]=xyz.x;positions[offset+1]=xyz.y;positions[offset+2]=xyz.z;
    }
    // glTF spec uses TRIANGLES for collision surfaces. Negative scale changes winding.
    const reverse=mesh.matrixWorld.determinant()<0;
    const count=i?.count??a.count;
    for(let n=0;n+2<count;n+=3){
      const va=i?i.getX(n):n,vb=i?i.getX(n+1):n+1,vc=i?i.getX(n+2):n+2;
      index[indexOffset++]=vertexOffset+va;index[indexOffset++]=vertexOffset+(reverse?vc:vb);index[indexOffset++]=vertexOffset+(reverse?vb:vc);
    }
    vertexOffset+=a.count;
  }
  if(indexOffset<3)throw new Error('The authored map collision surface has no triangles.');
  return {positions,index:index.subarray(0,indexOffset),triangles:Math.floor(indexOffset/3)};
}

export async function createMapNavigation(options:PlayerNavigationOptions){
  const {default:R}=await import('@dimforge/rapier3d-compat');
  await R.init();
  const city=options.surface.userData.cityBreak as CityDestructionIndex|undefined;
  const data=collectMapTriangles(options.surface,city?'permanent':'all'), bounds=options.bounds?.clone()??new Box3().setFromObject(options.surface,true);
  if(bounds.isEmpty() || !Number.isFinite(bounds.min.y))throw new Error('Invalid map navigation bounds');
  const world=new R.World({x:0,y:0,z:0});
  const dynamic=new Map<string,Collider>();
  const debris=new Map<string,{collider:Collider;position:Vector3;rotation:Quaternion;half:Vector3}>();
  const patrolHandles=new Set<number>();
  const movableHandles=new Set<number>();
  const getDebris=options.surface.userData.dynamicSourceDebris as (()=>DynamicSourceDebris[])|undefined;
  const char=world.createCollider(R.ColliderDesc.capsule(half-radius,radius).setSensor(true));
  const ctrl=world.createCharacterController(margin);
  ctrl.setMaxSlopeClimbAngle(Math.PI*.26);
  ctrl.setMinSlopeSlideAngle(Math.PI*.28);
  ctrl.setSlideEnabled(true);
  ctrl.enableAutostep(.32,.16,false);
  ctrl.enableSnapToGround(.27);
  const flags=R.TriMeshFlags.FIX_INTERNAL_EDGES|R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES;
  const collider=world.createCollider(R.ColliderDesc.trimesh(data.positions,data.index,flags));
  const cityColliders=new Map<string,Collider>();let cityTris=0;
  function syncCityTile(key:string,initial=false){
    const group=city?.tileRoots.get(key);if(!group)return;
    let next:Collider|undefined;
    if(group.children.some(m=>!m.userData.cityReleased)){const d=collectMapTriangles(group,'intactCity');next=world.createCollider(R.ColliderDesc.trimesh(d.positions,d.index,flags));if(initial)cityTris+=d.triangles}
    const old=cityColliders.get(key);if(old)world.removeCollider(old,false);if(next)cityColliders.set(key,next);else cityColliders.delete(key);
  }
  if(city){for(const key of city.tileRoots.keys())syncCityTile(key,true);city.dirty.clear()}
  const mutable=options.surface.userData.mutableSourceSurface as MutableSurface|undefined;
  let mutableRevision=-1;
  const mutableColliders=new Map<MutableSurface,{revision:number;collider:Collider}>();
  const syncMutable=()=>{
    if(!mutable)return false;
    const revision=mutable.revision();
    if(mutableRevision===revision)return false;
    // Multi-road damage keeps independent source meshes. A strike changes
    // only the affected region's trimesh; untouched city regions retain
    // collider identities, which also avoids needless physics recooking.
    const regions=(mutable as MutableSurface&{regions?:readonly MutableSurface[]}).regions??[mutable];
    let changed=false;
    for(const region of regions){
      const revision=region.revision(),prev=mutableColliders.get(region);
      if(prev?.revision===revision)continue;
      const d=region.collisionData(),next=world.createCollider(R.ColliderDesc.trimesh(d.positions,d.index,flags));
      if(prev)world.removeCollider(prev.collider,false);
      mutableColliders.set(region,{revision,collider:next});changed=true;
    }
    mutableRevision=revision;return changed;
  };
  syncMutable();
  // These are actual source surface triangles, separate from the permanent
  // map trimesh. Capture once while all original chips are at rest. On a
  // release remove precisely those colliders; reset re-adds the same data.
  const sources:RemovableSourceCollision[]=options.surface.userData.removableSourceCollision??[];
  const removable=sources.map(item=>{
    const d=collectMapTriangles(item.mesh);
    return {item,data:d,collider:item.isIntact()?world.createCollider(R.ColliderDesc.trimesh(d.positions,d.index,flags)):undefined as Collider|undefined}
  });
  world.step();
  const ball=new R.Ball(.15), rotation={x:0,y:0,z:0,w:1};
  const cameraSource=options.cameraSourceScene?createCameraSourceOcclusion(city,options.cameraSourceScene):undefined;
  const origin=new Vector3(), direction=new Vector3();
  // The robot blocks the player, but its own line-of-sight and foot probes
  // must not collide with the robot. Actor hit tests are resolved by combat.
  let machine:Collider|undefined;
  const center=new Vector3(),extents=new Vector3(),lastCenter=new Vector3(),lastExtents=new Vector3();
  // A movement step performs many rays against the exact same snapshot
  // (foot supports, spring arm, stance and reticle). Refresh animated
  // colliders once per revision, never cache the actual ray result.
  const queryRevision=options.surface.userData.queryRevision as (()=>number)|undefined;
  const alive=new Set<string>(),keys=new Set<string>();
  const emptyBodies:DynamicSourceDebris[]=[];
  let syncedRevision=-1;
  const sync=()=>{
    let changed=syncMutable();
    if(queryRevision){
      const stamp=queryRevision();
      if(!changed&&stamp===syncedRevision&&!city?.dirty.size)return;
      syncedRevision=stamp;
    }
    if(city?.dirty.size){for(const key of city.dirty)syncCityTile(key);city.dirty.clear();changed=true}
    for(const entry of removable){
      const intact=entry.item.isIntact();
      if(intact&&!entry.collider){entry.collider=world.createCollider(R.ColliderDesc.trimesh(entry.data.positions,entry.data.index,flags));changed=true}
      else if(!intact&&entry.collider){world.removeCollider(entry.collider,false);entry.collider=undefined;changed=true}
    }
    // Sandbox only: keep live oriented debris shapes in the player's query
    // world using stable source IDs. Move existing colliders as actual solver
    // transforms change, instead of generating a new solid box every frame.
    if(getDebris||options.getTrafficBodies||options.getPatrolBodies){
      const sources=getDebris?.()??emptyBodies,traffic=options.getTrafficBodies?.()??emptyBodies,patrol=options.getPatrolBodies?.()??emptyBodies;
      alive.clear();patrolHandles.clear();
      for(let i=0;i<3;i++)for(const part of i===0?sources:i===1?traffic:patrol){
        const {id,position,rotation:rot,half:h}=part;
        if(!Number.isFinite(position.x+position.y+position.z+rot.x+rot.y+rot.z+rot.w+h.x+h.y+h.z)||Math.min(h.x,h.y,h.z)<=0)continue;
        alive.add(id);const prev=debris.get(id);
        // A person who falls or stands back up changes dimensions as well
        // as position. Keep the physical hull aligned with that visible pose.
        if(!prev||prev.half.distanceToSquared(h)>.000004){
          if(prev)world.removeCollider(prev.collider,false);
          const collider=world.createCollider(R.ColliderDesc.cuboid(h.x,h.y,h.z).setTranslation(position.x,position.y,position.z).setRotation(rot));
          debris.set(id,{collider,position:position.clone(),rotation:rot.clone(),half:h.clone()});changed=true;
        }else if(prev.position.distanceToSquared(position)>.0001||Math.abs(prev.rotation.dot(rot))<.99996){
          prev.collider.setTranslation(position);prev.collider.setRotation(rot);prev.position.copy(position);prev.rotation.copy(rot);changed=true;
        }
      }
      for(const [id,prev] of debris)if(!alive.has(id)){world.removeCollider(prev.collider,false);debris.delete(id);changed=true}
      for(const {id} of patrol){const b=debris.get(id);if(b)patrolHandles.add(b.collider.handle)}
      movableHandles.clear();for(const b of debris.values())movableHandles.add(b.collider.handle);
    }
    const robot=options.getMachineBounds?.();
    if(robot){
      robot.getCenter(center);robot.getSize(extents).multiplyScalar(.5);
      if(!machine||lastExtents.distanceToSquared(extents)>.0001){
        if(machine)world.removeCollider(machine,false);
        machine=world.createCollider(R.ColliderDesc.cuboid(extents.x,extents.y,extents.z).setTranslation(center.x,center.y,center.z));
        lastCenter.copy(center);lastExtents.copy(extents);changed=true;
      }else if(lastCenter.distanceToSquared(center)>.00001){machine.setTranslation(center);lastCenter.copy(center);changed=true}
    }else if(machine){world.removeCollider(machine,false);machine=undefined;changed=true;}
    const currentBoxes=options.getDynamicColliders?.()??[];
    keys.clear();
    for(const b of currentBoxes){
      if(b.isEmpty())continue;
      const k=boxKey(b);
      keys.add(k);if(dynamic.has(k))continue;
      const size=b.getSize(new Vector3()).multiplyScalar(.5), c=b.getCenter(new Vector3());
      if(Math.min(size.x,size.y,size.z)<=0)continue;
      const ob=world.createCollider(R.ColliderDesc.cuboid(size.x,size.y,size.z).setTranslation(c.x,c.y,c.z));
      dynamic.set(k,ob);changed=true;
    }
    for(const [k,ob] of dynamic){if(!keys.has(k)){world.removeCollider(ob,false);dynamic.delete(k);changed=true;}}
    if(changed)world.step();
  };
  const ray=(start:Vector3,dir:Vector3,distance:number,staticOnly=false)=>{
    const excluded=staticOnly?movableHandles:patrolHandles;
    sync();const hit=world.castRay(new R.Ray(start,dir),distance,true,undefined,undefined,char,undefined,machine||excluded.size?c=>(!machine||c.handle!==machine.handle)&&!excluded.has(c.handle):undefined);
    const coarse=hit?.timeOfImpact;
    const exact=city?.raycastShell(start,dir,Math.min(distance,coarse??distance))?.distance;
    return exact===undefined?coarse:Math.min(coarse??distance,exact);
  };
  const support=(requested:Vector3)=>{
    sync();
    origin.copy(requested);origin.y+=.72;
    const down=new Vector3(0,-1,0);
    const result=world.castRayAndGetNormal(new R.Ray(origin,down),2.2,true,undefined,undefined,char);
    if(!result||result.normal.y<.62)throw new Error('Authored-map spawn has no nearby walkable floor: '+requested.toArray().join(', '));
    const spawn=requested.clone();
    spawn.y=origin.y-result.timeOfImpact+margin+.008;
    const obstruction=world.intersectionWithShape({x:spawn.x,y:spawn.y+half,z:spawn.z},rotation,new R.Capsule(half-radius,radius),undefined,undefined,char);
    if(obstruction)throw new Error('Authored-map spawn intersects solid geometry: '+spawn.toArray().join(', '));
    return spawn;
  };
  const move=(pos:Vector3,dx:number,dy:number,dz:number,flying:boolean)=>{
    sync();
    if(flying){ctrl.disableAutostep();ctrl.disableSnapToGround();}
    else {if(!ctrl.autostepEnabled())ctrl.enableAutostep(.32,.16,false);if(!ctrl.snapToGroundEnabled())ctrl.enableSnapToGround(.27);}
    char.setTranslation({x:pos.x,y:pos.y+half,z:pos.z});
    ctrl.computeColliderMovement(char,{x:dx,y:dy,z:dz},R.QueryFilterFlags.EXCLUDE_SENSORS);
    const delta=ctrl.computedMovement();
    // Bounds are an explicit edge-of-map safety limit, not substitutes for walls.
    pos.x=Math.max(bounds.min.x+radius,Math.min(bounds.max.x-radius,pos.x+delta.x));
    pos.z=Math.max(bounds.min.z+radius,Math.min(bounds.max.z-radius,pos.z+delta.z));
    pos.y=Math.min(bounds.max.y+24,pos.y+delta.y);
    return {grounded:ctrl.computedGrounded(),ceiling:dy>0&&delta.y<dy-.006,fallen:pos.y<bounds.min.y-5};
  };
  const cameraDistance=(eye:Vector3,target:Vector3,forward?:Vector3,forecast=false)=>{
    sync();const length=direction.copy(target).sub(eye).length();if(length<.001)return 0;
    direction.divideScalar(length);
    const hit=world.castShape(eye,rotation,direction,ball,0,length,true,undefined,undefined,char);
    const coarse=hit?Math.max(.08,hit.time_of_impact-.035):length;
    // The look-ahead is advisory only. Keep the detailed source tree
    // anchored to the current eye for the real corridor test.
    return cameraSource?.clearance(eye,target,coarse,forward,forecast)??coarse;
  };
  return {move,ray,support,cameraDistance,beginCameraFrame:(eye:Vector3)=>cameraSource?.begin(eye),cameraSourceStats:()=>cameraSource?.stats(),sync,triangles:data.triangles+cityTris+(mutable?.stats().triangles??0),mutableRevision:()=>mutableRevision,removableTriangles:removable.reduce((n,e)=>n+e.data.triangles,0),removableColliders:()=>removable.filter(e=>e.collider).length,debrisColliders:()=>debris.size,bounds,dispose:()=>world.free()};
}



