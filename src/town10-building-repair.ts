import * as T from 'three';
import type {GLTF} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {TOWN10_BUILDING_REPAIR as plan} from './town10-building-repair-manifest.ts';
import {TOWN10_TOWER_REPAIR as towers} from './town10-tower-repair-manifest.ts';

/**
 * Town10's procedural building USD export contains both the materialized
 * child actors at their authored placements and their redundant component
 * templates collapsed at the parent's origin. The checked manifest contains
 * only exact POSITION/NORMAL/TEXCOORD_0/index byte matches within each
 * original actor; child transforms, geometry, names and IDs stay untouched.
 *
 * Apply before render batching, destructible enrollment and collision
 * extraction. This removes the physical phantom walls too, not merely
 * triangles from the final image. Reuse the source roof template/material
 * for the five independently confirmed closed facade rings.
 */
export async function repairTown10BuildingGeometry(stage:T.Object3D,gltf:GLTF,enabled:boolean){
  const report={enabled,duplicatePrimitives:0,removedTriangles:0,removedRootObjects:0,
    restoredRoofObjects:0,restoredRoofTiles:0,restoredFacadePanels:0,restoredFacadeGroups:0,skipped:[] as string[]};
  if(!enabled)return report;
  const associations=gltf.parser?.associations;
  if(!associations){report.skipped.push('No verified glTF association map');return report;}
  const actorNodes=new Map<string,T.Object3D>();
  for(const node of stage.children){
    const path=node.userData.sourcePath as string|undefined;
    if(path&&/^\/Root\/ProceduralBuilding_\d+$/.test(path))actorNodes.set(path.slice(6),node);
  }
  type Roof=typeof plan.roofs[number]|typeof towers.roofs[number];
  const roofPlans=new Map<string,Roof>([...plan.roofs,...towers.roofs].map(r=>[r.actor,r]));
  const added:T.Group[]=[];
  // Cache the original three glass/body/interior primitive mesh variants
  // before the template cleanup. Retain their exact authored geometry,
  // material references and UVs. The authored GLTF mesh indices are stable.
  const panelSources=new Map<number,Map<number,T.Mesh>>();
  const panelMeshIds=new Set<number>(towers.groups.map(g=>g.mesh));
  stage.traverse(o=>{
    const m=o as T.Mesh,a=associations.get(o);
    if(!m.isMesh||a?.meshes===undefined||a.primitives===undefined||!panelMeshIds.has(a.meshes))return;
    let variants=panelSources.get(a.meshes);
    if(!variants){variants=new Map();panelSources.set(a.meshes,variants);}
    variants.set(a.primitives,m);
  });
  // EXT_mesh_gpu_instancing may omit primitive-level associations on the
  // instantiated clone. The original mesh dependency is still in GLTFLoader's
  // cache with all exact primitives. Do not fall back to a different model.
  for(const id of panelMeshIds){
    const expected=gltf.parser.json.meshes[id].primitives.length;
    if(panelSources.get(id)?.size===expected)continue;
    const dep=await gltf.parser.getDependency('mesh',id) as T.Object3D;
    const variants=new Map<number,T.Mesh>();
    // GLTFLoader.loadMesh returns either its one Mesh or a Group whose direct
    // children are in declared glTF primitive order. The retained scene
    // association map can omit the original cached dependency; validate each
    // ordered primitive against the original accessor counts/material.
    const ordered=(dep as T.Mesh).isMesh?[dep as T.Mesh]:dep.children.filter(o=>(o as T.Mesh).isMesh) as T.Mesh[];
    if(ordered.length===expected)for(const [i,m] of ordered.entries()){
      const p=gltf.parser.json.meshes[id].primitives[i],a=gltf.parser.json.accessors;
      const material=gltf.parser.json.materials[p.material].name;
      if(m.geometry.attributes.position.count===a[p.attributes.POSITION].count&&
         m.geometry.index?.count===a[p.indices].count&&(m.material as T.Material).name===material)variants.set(i,m);
    }
    panelSources.set(id,variants);
  }
  for(const item of plan.roots){
    const node=actorNodes.get(item.actor);
    if(!node){report.skipped.push(item.actor+': original actor absent');continue;}
    const meshes=new Map<number,T.Mesh>();
    node.traverse(o=>{
      const m=o as T.Mesh;
      const a=associations.get(o);
      if(m.isMesh&&a?.meshes===item.mesh&&a.primitives!==undefined)
        meshes.set(a.primitives,m);
    });
    if(meshes.size!==item.count||item.remove.some(i=>!meshes.has(i))){
      report.skipped.push(item.actor+': imported primitive associations differ');continue;
    }
    const roof=roofPlans.get(item.actor);
    const source=roof&&meshes.get(roof.primitive);
    if(roof&&source){
      const group=new T.Group();
      group.name='Town10_repairedRoof_'+roof.actor;
      group.userData.sourcePath='/Root/'+roof.actor;
      group.userData.repairedRoof=true;
      const [xmin,ymin,xmax,ymax]=roof.rect;
      const [lx,ly,lz,hx,hy]=roof.local;
      const w=(xmax-xmin)/roof.nx,h=(ymax-ymin)/roof.ny;
      const sx=w/(hx-lx),sy=h/(hy-ly);
      for(let row=0;row<roof.ny;row++)for(let col=0;col<roof.nx;col++){
        const tile=new T.Mesh(source.geometry,source.material);
        tile.name=group.name+'_tile_'+row+'_'+col;
        // The imported stage is the original Z-up actor coordinate frame.
        // It retains the stock glTF wrapper rotation + world translation.
        tile.scale.set(sx,sy,1);
        tile.position.set(xmin+col*w-lx*sx,ymin+row*h-ly*sy,roof.level-lz);
        tile.receiveShadow=true;tile.castShadow=true;
        group.add(tile);report.restoredRoofTiles++;
      }
      added.push(group);report.restoredRoofObjects++;
      // The exact same material/template is now at its real roof elevation.
      // Remove only the stray template at origin, not other root primitives.
      source.removeFromParent();
    }
    for(const i of item.remove){
      const m=meshes.get(i)!;
      report.removedTriangles+=(m.geometry.index?.count??m.geometry.attributes.position.count)/3;
      m.removeFromParent();report.duplicatePrimitives++;
    }
    // The matched node can itself be a single primitive. Never leave an
    // empty Group in the authored placement adapter.
    if(!node.parent||node.children.length===0&&!(node as T.Mesh).isMesh){
      node.removeFromParent();report.removedRootObjects++;
    }
  }
  // The source SM_Sky_05 tiers have exactly three 10 x 5m modular side runs
  // per floor. Every back run is absent. Place existing front variant meshes
  // at the corresponding rear grid slots with 180-degree rotation. The
  // immutable source IDs aren't enrolled or changed; these named restoration
  // groups are permanent geometry until separate destruction QA.
  const mat=new T.Matrix4(),q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),Math.PI);
  const scale=new T.Vector3(1,1,1),pos=new T.Vector3();
  for(const set of towers.groups){
    const sources=panelSources.get(set.mesh);
    const expected=gltf.parser.json.meshes[set.mesh].primitives.length;
    if(!sources||sources.size!==expected){report.skipped.push(set.actor+': verified rear panel mesh '+set.mesh+' missing');continue;}
    const group=new T.Group();
    group.name='Town10_repairedFacade_'+set.actor+'_mesh_'+set.mesh;
    group.userData.repairedFacade=true;
    group.userData.sourcePath='/Root/'+set.actor;
    for(const [i,source] of sources){
      const instances=new T.InstancedMesh(source.geometry,source.material,set.panels.length);
      instances.name=group.name+'_primitive_'+i;
      // The actual outer wall and glazing participate in collision at
      // near-exact triangle detail. Fake interior cards behind glass never
      // become additional physical surfaces.
      const material=source.material as T.Material;
      instances.userData.repairedFacadeCollider=!/FakeInterior/i.test(material.name);
      instances.userData.repairedFacadeInterior=/FakeInterior/i.test(material.name);
      for(const [k,p] of set.panels.entries()){
        pos.set(p[0],p[1],p[2]);
        mat.compose(pos,q,scale);instances.setMatrixAt(k,mat);
      }
      instances.instanceMatrix.needsUpdate=true;
      instances.computeBoundingBox();instances.computeBoundingSphere();
      instances.castShadow=true;instances.receiveShadow=true;
      group.add(instances);
    }
    added.push(group);report.restoredFacadePanels+=set.panels.length;report.restoredFacadeGroups++;
  }
  if(added.length)stage.add(...added);
  stage.updateWorldMatrix(true,true);
  return report;
}

// Never remove a far wall/roof just because its source component measures
// less than 28m. That original optimization tore holes along tile boundaries
// in the skyline. Keep only authored architecture, not far props/vegetation.
export function isTown10ArchitecturalComponent(name:string){
  return /^ProceduralBuilding_\d+_RootComponent|^Town10_repaired(?:Roof|Facade)_|^SM_(?:block\d+|Skyscraper|Sky_|Skycraper|skyEvo|skyPoly|skysEvo|SSny|Ap_|Hotel_|museum_|Parking_Wall|Parking_Corner|ParkingRamp|Wall_0[12]|Base_0[1-5]|Body_0[1-5]|Station_(?:mid|Corner|roof|door)|roof_cover|roof_tapa|TopWall|TopCorner|TopDoor)(?:_|\d|[A-Z]|$)/i.test(name);
}
