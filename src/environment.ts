import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/examples/jsm/loaders/DRACOLoader.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const ASSETS='/assets/environment-bistro/';
const OFFSET=new T.Vector3(9,-.24,-7);

export async function buildEnvironment(scene:T.Scene){
  if(typeof location!=='undefined'&&new URLSearchParams(location.search).get('map')==='town10'){
    const {buildTown10Environment}=await import('./environment-town10');
    return buildTown10Environment(scene);
  }
  const draco=new DRACOLoader();draco.setDecoderPath(ASSETS+'draco/');draco.setWorkerLimit(Math.max(2,Math.min(4,navigator.hardwareConcurrency||2)));
  const loader=new GLTFLoader();loader.setDRACOLoader(draco);
  const root=(await loader.loadAsync(ASSETS+'bistro-exterior.glb')).scene;draco.dispose();
  root.name='Amazon Lumberyard Bistro - authored exterior';
  root.position.copy(OFFSET);scene.add(root);root.updateMatrixWorld(true);
  const center=new T.Vector3(0,0,-2);
  const named:T.Object3D[]=[];const candidates:{o:T.Object3D;d:number;kind:string}[]=[];
  const rx=/Paris_(Table_01|Chair_01_Mesh_01|PlantPot_01A|MenuSign_01a|Bistroawning)|lod0_Vespa/i;
  root.traverse(o=>{
    const match=o.name.match(rx);
    if(match&&!o.parent?.name.match(rx)){
      const box=new T.Box3().setFromObject(o);
      if(!box.isEmpty()){
        const p=box.getCenter(new T.Vector3()),dist=p.distanceTo(center);
        if(dist<30)candidates.push({o,d:dist,kind:match[1]??'Vespa'});
      }
    }
  });
  // Preserve the source object hierarchy of nearby moveable props rather than
  // synthesizing debris shapes or breaking entire occupied buildings.
  candidates.sort((a,b)=>a.d-b.d);
  const picks=candidates.slice(0,48);
  const fracture:{mesh:T.Mesh;cellSize:number;maxCells:number}[]=[];
  const awning=picks.find(a=>a.o.name.includes('BistroAwning_02B6_4125')&&(a.o as T.Mesh).isMesh)
    ??picks.find(a=>a.o.name.includes('BistroAwning_02B_4113')&&(a.o as T.Mesh).isMesh);
  if(awning)fracture.push({mesh:awning.o as T.Mesh,cellSize:.65,maxCells:18});
  for(const a of picks)if(a!==awning)named.push(a.o);
  const movable=new Set<T.Object3D>(); for(const o of [...named,...fracture.map(f=>f.mesh)])o.traverse(n=>movable.add(n));
  const collisionMesh=new T.Group();collisionMesh.name='Authoritative authored triangle collision';
  const renderBatches=new Map<string,{material:T.Material;geometries:T.BufferGeometry[]}>();
  const staticMeshes:T.Mesh[]=[];
  const all:T.Mesh[]=[];
  root.traverse(o=>{if((o as T.Mesh).isMesh)all.push(o as T.Mesh);});
  const collisionRE=/(paris_street|paris_building|paris_bistro|paris_wall|sidewalk|stairs|fountain|hedge_box|paris_fence)/i;
  const porousRE=/(foliage|leaf|leaves|grass|ivy|flower|stringlight|decal|poster|windowcurtain|spotlight)/i;
  const glassDone=new Set<T.Material>();
  const staticColliders:T.Box3[]=[];
  const cameraPropColliders:T.Box3[]=[];
  const box=new T.Box3();const p=new T.Vector3(),size=new T.Vector3();
  for(const m of all){
    const mat=m.material as T.MeshStandardMaterial;
    // BistroExterior omits the separate authored café interior. Windows use
    // the original glass maps with tinted opacity instead of exposing void.
    if(!glassDone.has(mat)&&/window|glass/i.test(mat.name)&&!mat.alphaTest&&(/glass/i.test(mat.name))&&!/lamp|light|vespa|bulb|bottle/i.test(mat.name)){
      glassDone.add(mat);mat.transparent=false;mat.opacity=1;mat.depthWrite=true;mat.color.multiplyScalar(.73);mat.roughness=Math.max(.2,mat.roughness);
    }
    box.setFromObject(m);box.getCenter(p);box.getSize(size);
    if(/Paris_(Bollard|StreetLight)/i.test(m.name+' '+(m.parent?.name??'')) && size.y>.35 && size.x<3 && size.z<3)cameraPropColliders.push(box.clone());
    if(/paris_building/i.test(m.name+" "+(m.parent?.name??""))&&size.x*size.z>18&&size.y>4)staticColliders.push(box.clone());
    m.receiveShadow=true;
    m.castShadow=movable.has(m)|| (size.y>1 && !porousRE.test(m.name));
    if(movable.has(m))continue;
    const n=m.name+' '+(m.parent?.name??'')+' '+mat.name;
    // Static geometry collision derives from the real surfaces, not rotated
    // building AABBs that can block an otherwise open cobbled street.
    if(collisionRE.test(n)&&!porousRE.test(n)&&(!mat.transparent||size.y>.8)){
      const c=new T.Mesh(m.geometry,new T.MeshBasicMaterial());c.name=m.name;c.matrixAutoUpdate=false;c.matrix.copy(m.matrixWorld);c.matrixWorld.copy(m.matrixWorld);collisionMesh.add(c);
    }
    // Batch static material primitives into ~24 m tiles, preserving culling,
    // material maps and world transforms. Keep source prop objects separate.
    if(Array.isArray(m.material)||!m.geometry.attributes.position||!m.geometry.attributes.normal||!m.geometry.attributes.uv)continue;
    if(mat.transparent)continue;
    const tile=Math.floor(p.x/24)+','+Math.floor(p.z/24);
    const large=(size.x>30||size.z>30)?'large':'tile'+tile;
    const key=mat.uuid+':'+large;
    let batch=renderBatches.get(key);if(!batch){batch={material:mat,geometries:[]};renderBatches.set(key,batch);}
    const g=m.geometry.clone();for(const name of Object.keys(g.attributes))if(!['position','normal','uv'].includes(name))g.deleteAttribute(name);
    g.applyMatrix4(m.matrixWorld);batch.geometries.push(g);staticMeshes.push(m);
  }
  const batchRoot=new T.Group();batchRoot.name='Static source-material render batches';scene.add(batchRoot);
  let merged=0;
  const success=new Set<T.BufferGeometry>();
  for(const batch of renderBatches.values()){
    const valid=batch.geometries.filter(g=>!!g.index);
    const ni=batch.geometries.filter(g=>!g.index);
    for(const subset of [valid,ni]){
      if(!subset.length)continue;
      const geometry=subset.length===1?subset[0]:mergeGeometries(subset,false);
      if(!geometry)continue;
      geometry.computeBoundingSphere();
      const mesh=new T.Mesh(geometry,batch.material);mesh.castShadow=geometry.boundingSphere!.center.distanceTo(center)<(45+geometry.boundingSphere!.radius);mesh.receiveShadow=true;batchRoot.add(mesh);merged++;
      for(const g of subset){success.add(g);if(g!==geometry)g.dispose();}
    }
  }
  // All source render primitives have matching position, normal, UV and
  // equivalent normalized index state; successful batches replace them only.
  if([...renderBatches.values()].every(v=>v.geometries.every(g=>success.has(g))))for(const m of staticMeshes)m.removeFromParent();
  else{batchRoot.removeFromParent();console.warn('Bistro: using separate authored meshes; material batch incompatible.')}
  const spawn=new T.Vector3(2.4,.13,3.6);
  const enemySpawn=new T.Vector3(4.614,.1519,-.4548);
  const navigationBounds=new T.Box3(new T.Vector3(-42,-.5,-65),new T.Vector3(105,39,64));
  const label='Lumberyard Bistro';
  console.info('Bistro imported source:',all.length,'meshes;',named.length,'authored destructible objects;',merged,'render batches.');
  return {root,colliders:[] as T.Box3[],cameraPropColliders,collisionMesh,navigationBounds,spawn,spawnHeading:.50,enemySpawn,label,
    destructionOptions:{objects:named,fracture,groundY:0,staticColliders,maxDynamic:72}};
}



