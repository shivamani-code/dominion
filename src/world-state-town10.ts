import * as T from 'three';
import {createReactiveRayIndex} from './reactive-ray-index.ts';
import {createWorldState,WORLD_LEAF_HIDE_CHAR,type ReactiveMaterial,type ReactiveState,type WorldImpact} from './world-state.ts';

export interface Town10WorldOptions {
  center?:T.Vector3; radius?:number; vegetationRadius?:number;
  /** The adapter's existing render batches, not collision proxy meshes. */
  terrainRoot?:T.Object3D;
  /** A separately owned deformable authored road. Preserve its geometry object. */
  mutableSurface?:T.Mesh;
}
const LAND_GRID=2.2,GRASS_GRID=2;
const TREE_RX=/^(?:SOURCE_FOLIAGE_)?SM_(?:Cypress|Aporosa|FanPalm|CoconutPalm|Platanus|Oak|Pine)/i;
const GREEN_RX=/^(?:SOURCE_FOLIAGE_)?SM_(?:Grass|Bush|LongLeavesBush|Dandelion|Poppy|Rushes|Flower)/i;
const BARK_RX=/bark|trunk|branch|stem/i;
const LEAF_RX=/leaf|leaves|foliage|poppy|dandelion|rushes|^palm$|^coconutpalm$/i;
const tmp=new T.Vector3(),tmp2=new T.Vector3(),tmp3=new T.Vector3();
const matName=(m:T.Mesh)=>Array.isArray(m.material)?m.material.map(x=>x.name).join(' '):m.material.name;
const actualVisible=(o:T.Object3D)=>{
  let p:T.Object3D|null=o;while(p){if(!p.visible)return false;p=p.parent}return true;
};
const inCircle=(x:number,z:number,c:T.Vector3,r:number)=>(x-c.x)**2+(z-c.z)**2<=r*r;
const withinCircle=(b:T.Box3,c:T.Vector3,r:number)=>{
  const x=Math.max(b.min.x-c.x,0,c.x-b.max.x),z=Math.max(b.min.z-c.z,0,c.z-b.max.z);
  return x*x+z*z<=r*r;
};
const cell=(v:number,size:number)=>Math.floor(v/size);
const terrainKind=(name:string):ReactiveMaterial|undefined=>{
  if(/road_03_lm|asphalt|road_01|road_02|lane.mark/i.test(name))return'asphalt';
  if(/sidewalk|concrete|curb|gutter|pavement|tilesold|tiles01/i.test(name))return'concrete';
  if(/grass1_ground|m_grass01|automaterial|ground_moss|terrain|sandbeach/i.test(name))return'soil';
  return undefined;
};
type SlotBinding={id:string;reactiveId?:string;bounds:T.Box3;point:T.Vector3;material:ReactiveMaterial;apply:(state:ReactiveState)=>void;mesh:T.Mesh;matrix:T.Matrix4;isHidden:()=>boolean};
type GroundColorRef={attr:T.BufferAttribute;at:number;r:number;g:number;b:number};
type GroundCell={bounds:T.Box3;material:ReactiveMaterial;refs:GroundColorRef[]};
type Vertex={p:T.Vector3;n:T.Vector3;uv:T.Vector2;color:T.Color;uv1?:T.Vector2};

/** The visual source surface is subdivided only to place a state attribute on
 * genuine rendered triangles. Every emitted vertex lies on its original
 * triangle, with interpolated authored UV/normal/color. This is not a
 * replacement road, not an overlay, and not a collision/deformation system.
 * For a separately managed mutable road, never replace its geometry. */
function prepareLandGeometry(mesh:T.Mesh,origin:T.Vector3,radius:number,maxVertices:number,mutable:boolean){
  if(mutable)return {geometry:mesh.geometry,subdivided:false,owned:false};
  const src=mesh.geometry,pos=src.getAttribute('position'),normal=src.getAttribute('normal'),uv=src.getAttribute('uv');
  if(!pos||!normal||!uv)return undefined;
  const idx=src.index,uv1=src.getAttribute('uv1'),col=src.getAttribute('color');
  const triCount=Math.floor((idx?.count??pos.count)/3);
  if(triCount*3>maxVertices)return {geometry:src.clone(),subdivided:false,owned:true};
  const matrix=mesh.matrixWorld;
  const va=new T.Vector3(),vb=new T.Vector3(),vc=new T.Vector3();
  const get=(i:number):Vertex=>({
    p:new T.Vector3().fromBufferAttribute(pos,i),n:new T.Vector3().fromBufferAttribute(normal,i),
    uv:new T.Vector2(uv.getX(i),uv.getY(i)),
    color:col?new T.Color(col.getX(i),col.getY(i),col.getZ(i)):new T.Color(1,1,1),
    uv1:uv1?new T.Vector2(uv1.getX(i),uv1.getY(i)):undefined,
  });
  const mid=(a:Vertex,b:Vertex):Vertex=>({p:a.p.clone().lerp(b.p,.5),n:a.n.clone().lerp(b.n,.5).normalize(),
    uv:a.uv.clone().lerp(b.uv,.5),color:a.color.clone().lerp(b.color,.5),uv1:a.uv1&&b.uv1?a.uv1.clone().lerp(b.uv1,.5):undefined});
  const P:number[]=[],N:number[]=[],U:number[]=[],C:number[]=[],U1:number[]=[];
  let split=false,overflow=false;
  function out(v:Vertex){
    P.push(v.p.x,v.p.y,v.p.z);N.push(v.n.x,v.n.y,v.n.z);
    U.push(v.uv.x,v.uv.y);C.push(v.color.r,v.color.g,v.color.b);
    if(v.uv1)U1.push(v.uv1.x,v.uv1.y);
  }
  function emit(a:Vertex,b:Vertex,c:Vertex,depth:number){
    va.copy(a.p).applyMatrix4(matrix);vb.copy(b.p).applyMatrix4(matrix);vc.copy(c.p).applyMatrix4(matrix);
    const minx=Math.min(va.x,vb.x,vc.x),maxx=Math.max(va.x,vb.x,vc.x);
    const minz=Math.min(va.z,vb.z,vc.z),maxz=Math.max(va.z,vb.z,vc.z);
    const dx=Math.max(minx-origin.x,0,origin.x-maxx),dz=Math.max(minz-origin.z,0,origin.z-maxz);
    const edges=[va.distanceToSquared(vb),vb.distanceToSquared(vc),vc.distanceToSquared(va)];
    if(depth<10&&dx*dx+dz*dz<radius*radius&&Math.max(...edges)>2.0*2.0&&P.length/3+6<maxVertices){
      const k=edges.indexOf(Math.max(...edges));split=true;
      if(k===0){const ab=mid(a,b);emit(a,ab,c,depth+1);emit(ab,b,c,depth+1)}
      else if(k===1){const bc=mid(b,c);emit(a,b,bc,depth+1);emit(a,bc,c,depth+1)}
      else {const ca=mid(c,a);emit(a,b,ca,depth+1);emit(ca,b,c,depth+1)}
      return;
    }
    out(a);out(b);out(c);if(P.length/3>maxVertices)overflow=true;
  }
  for(let i=0;i<triCount*3;i+=3){
    emit(get(idx?idx.getX(i):i),get(idx?idx.getX(i+1):i+1),get(idx?idx.getX(i+2):i+2),0);
    if(overflow)break;
  }
  if(overflow||!split)return{geometry:src.clone(),subdivided:false,owned:true};
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));
  g.setAttribute('color',new T.Float32BufferAttribute(C,3));
  if(U1.length===P.length/3*2)g.setAttribute('uv1',new T.Float32BufferAttribute(U1,2));
  g.computeBoundingBox();g.computeBoundingSphere();
  return{geometry:g,subdivided:true,owned:true};
}

/** Source-backed persistent city state, built only for the opt-in sandbox.
 * Authored visual meshes and per-instance placements remain identifiable.
 * Source grass may group by 2m cell to bound simulation, but individual
 * instance colors/matrices are preserved and restored exactly. */
export function createTown10WorldState(root:T.Object3D,options:Town10WorldOptions={}){
  const center=options.center?.clone()??new T.Vector3(0,0,-12);
  const radius=T.MathUtils.clamp(options.radius??68,8,96);
  // The actual city has few grass blades in the central avenue; real park
  // planting lies farther out. Track source slots across bounded playable
  // land, grouping dense grass for economy. Ground remains district-local.
  const vegetationRadius=T.MathUtils.clamp(options.vegetationRadius??176,radius,190);
  const core=createWorldState({maxSources:7300,maxActive:1600,tickSeconds:.1});
  root.updateWorldMatrix(true,true);options.terrainRoot?.updateWorldMatrix(true,true);
  options.mutableSurface?.updateWorldMatrix(true,true);
  const dirtyMatrix=new Set<T.InstancedMesh>(),dirtyColor=new Set<T.InstancedMesh>();
  const dirtyGround=new Map<T.BufferAttribute,{min:number;max:number}>();
  const changedSlots=new Set<string>(),hiddenSlots=new Set<string>(),trackedSlots=new Set<string>();
  const grassCells=new Map<string,{bounds:T.Box3;bindings:SlotBinding[]}>();
  const rayBindings:SlotBinding[]=[];let reactiveRayHits=0;
  const vegetationSample: {id:string;node:string;slot:number;material:ReactiveMaterial;point:number[]}[]=[];
  const groundCells=new Map<string,GroundCell>(),terraMeshes=new Set<T.Mesh>();
  const groundSample:{name:string;material:ReactiveMaterial;position:number[];vertices:number;subdivided:boolean}[]=[];
  let sourceVegetationMeshes=0,sourceGroundMeshes=0,sourceGroundVertices=0,tessellatedSourceMeshes=0,skippedGroundMeshes=0;
  const materialClones=new Map<T.Material,T.Material>();
  const sourceStage=root.children[0]??root;
  function markSlot(mesh:T.InstancedMesh,slot:number){dirtyMatrix.add(mesh);void slot}
  function markGround(attr:T.BufferAttribute,idx:number){
    const d=dirtyGround.get(attr);
    if(d){d.min=Math.min(d.min,idx);d.max=Math.max(d.max,idx)}else dirtyGround.set(attr,{min:idx,max:idx});
  }
  function flush(){
    for(const m of dirtyMatrix){m.instanceMatrix.needsUpdate=true}
    for(const m of dirtyColor){if(m.instanceColor)m.instanceColor.needsUpdate=true}
    for(const [a,d]of dirtyGround){a.clearUpdateRanges();a.addUpdateRange(d.min*3,(d.max-d.min+1)*3);a.needsUpdate=true}
    dirtyMatrix.clear();dirtyColor.clear();dirtyGround.clear();
  }
  function shadowSafeMaterial(m:T.Material){
    let clone=materialClones.get(m);
    if(!clone){clone=m.clone();materialClones.set(m,clone);clone.vertexColors=true;clone.needsUpdate=true}
    return clone;
  }
  function makeSlot(node:T.Object3D,m:T.Mesh,i:number,kind:ReactiveMaterial,index:number):SlotBinding|undefined{
    if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
    const base=m.geometry.boundingBox;if(!base)return;
    const isI=(m as T.InstancedMesh).isInstancedMesh,matrix=m.matrixWorld.clone(),id=node.name+'#'+index+'@'+i;
    let originalMatrix:T.Matrix4|undefined,originalColor:T.Color|undefined,originalMaterial:T.Material|undefined;
    const sourceVisible=m.visible;
    const im=isI?m as T.InstancedMesh:undefined;
    const stableColor=new T.Color(1,1,1);
    if(im){
      originalMatrix=new T.Matrix4();im.getMatrixAt(i,originalMatrix);matrix.multiply(originalMatrix);
      originalColor=stableColor.clone();
      if(im.instanceColor)im.getColorAt(i,originalColor);
    }else{
      const material=Array.isArray(m.material)?undefined:m.material;
      const col=(material as T.MeshStandardMaterial|undefined)?.color;
      if(col)originalColor=col.clone();
    }
    const b=base.clone().applyMatrix4(matrix),point=b.getCenter(new T.Vector3());
    if(!withinCircle(b,center,vegetationRadius)||b.isEmpty()||b.max.y>85||b.min.y< -5)return;
    trackedSlots.add(id);
    if(im&&!im.instanceColor){
      // Allocate before first render. Unselected source slots stay white,
      // and no shader compile/change is needed on first damage.
      im.instanceColor=new T.InstancedBufferAttribute(new Float32Array(im.count*3).fill(1),3);
      im.instanceColor.setUsage(T.DynamicDrawUsage);im.instanceColor.needsUpdate=true;
      im.instanceMatrix.setUsage(T.DynamicDrawUsage);
    }
    let hidden=false,priorChar=-1;
    const tempColor=new T.Color(),hiddenMatrix=new T.Matrix4();
    return {id,material:kind,bounds:b,point,mesh:m,matrix,isHidden:()=>hidden,apply(s){
      const scorched=s.char>.001;
      const shouldHide=(kind==='grass'||kind==='foliage')&&s.char>=WORLD_LEAF_HIDE_CHAR;
      if(shouldHide!==hidden){
        hidden=shouldHide;
        if(im&&originalMatrix){
          // Tiny scale avoids inverse-normal singularity while removing the
          // source foliage silhouette. Translation and baseline transform
          // are not recomputed or lost; repair writes exact original matrix.
          if(hidden){hiddenMatrix.copy(originalMatrix).scale(tmp.setScalar(.0001));im.setMatrixAt(i,hiddenMatrix)}
          else im.setMatrixAt(i,originalMatrix);
          markSlot(im,i);
        }else m.visible=hidden?false:sourceVisible;
      }
      if(hidden)hiddenSlots.add(id);else hiddenSlots.delete(id);
      if(scorched)changedSlots.add(id);else changedSlots.delete(id);
      if(Math.abs(s.char-priorChar)<.006)return;priorChar=s.char;
      if(!originalColor)return;
      // Color multiplication changes the actual original source material/
      // instance color; real diffuse and normal maps remain connected.
      const f=1-s.char*(kind==='wood'?.83:.86);
      tempColor.copy(originalColor).multiplyScalar(f);
      if(im){im.setColorAt(i,tempColor);dirtyColor.add(im)}
      else{
        if(!Array.isArray(m.material)&&!originalMaterial&&scorched){
          originalMaterial=m.material;m.material=m.material.clone();
        }
        if(originalMaterial&&!scorched){
          const damaged=m.material as T.Material;m.material=originalMaterial;damaged.dispose();originalMaterial=undefined;
        }else if(originalMaterial&&!Array.isArray(m.material)){
          const col=(m.material as T.MeshStandardMaterial).color;if(col)col.copy(tempColor);
        }
      }
    }};
  }
  // Exact scene-root placement IDs and original per-part matrices. The
  // tree's leaf and bark primitives are separate in the licensed glTF.
  for(const node of sourceStage.children){
    if(!actualVisible(node))continue;
    const name=node.name;
    const tree=TREE_RX.test(name),green=GREEN_RX.test(name);if(!tree&&!green)continue;
    const meshes:T.Mesh[]=[];node.traverse(o=>{if((o as T.Mesh).isMesh&&actualVisible(o))meshes.push(o as T.Mesh)});
    for(let j=0;j<meshes.length;j++){
      const m=meshes[j],mn=matName(m);
      const kind:ReactiveMaterial=tree?(BARK_RX.test(mn)?'wood':LEAF_RX.test(mn)?'foliage':'wood'):/Grass/i.test(name)?'grass':'foliage';
      const count=(m as T.InstancedMesh).isInstancedMesh?(m as T.InstancedMesh).count:1;
      let didTrack=false;
      for(let i=0;i<count;i++){
        const binding=makeSlot(node,m,i,kind,j);if(!binding)continue;didTrack=true;
        if(kind==='grass'){
          const k=cell(binding.point.x,GRASS_GRID)+':'+cell(binding.point.z,GRASS_GRID)+':'+cell(binding.point.y,3);
          let g=grassCells.get(k);if(!g){g={bounds:new T.Box3(),bindings:[]};grassCells.set(k,g)}
          g.bounds.union(binding.bounds);g.bindings.push(binding);
        }else{
          const id='source:'+binding.id;
          if(core.register({id,material:kind,bounds:binding.bounds,apply:binding.apply})){
            binding.reactiveId=id;rayBindings.push(binding);
            if(vegetationSample.length<120)vegetationSample.push({id,node:name,slot:i,material:kind,point:binding.point.toArray()});
          }
        }
      }
      if(didTrack)sourceVegetationMeshes++;
    }
  }
  for(const [k,g]of grassCells){
    const id='source:grass-cell:'+k;
    if(core.register({id,material:'grass',bounds:g.bounds,apply(s){for(const b of g.bindings)b.apply(s)}})){
      for(const b of g.bindings){b.reactiveId=id;rayBindings.push(b)}
      if(vegetationSample.length<160)vegetationSample.push({id,node:g.bindings[0]?.id.split('#')[0]??'grass',slot:g.bindings.length,material:'grass',point:g.bounds.getCenter(tmp).toArray()});
    }
  }

  // Collect the existing visible authored terrain surfaces, including the
  // renderer's merged source batches. Don't alter hidden source meshes or
  // collision proxy geometry or normal map/UV bindings.
  const candidates:{m:T.Mesh;material:ReactiveMaterial;b:T.Box3;distance:number}[]=[];
  const seen=new Set<string>();
  function consider(m:T.Mesh){
    if(seen.has(m.uuid)||!m.geometry)return;seen.add(m.uuid);
    if(!m.userData.mutableGround&&m!==options.mutableSurface&&!actualVisible(m))return;
    if((m as T.InstancedMesh).isInstancedMesh||Array.isArray(m.material))return;
    const mutable=!!m.userData.mutableGround||m===options.mutableSurface;const kind=mutable?'asphalt':terrainKind(matName(m));
    if(!kind)return;
    if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
    const b=m.geometry.boundingBox?.clone().applyMatrix4(m.matrixWorld);if(!b||b.isEmpty()||(!mutable&&!withinCircle(b,center,radius)))return;
    const localSize=b.getSize(tmp);
    if(!mutable&&(b.min.y< -2||b.max.y>2||localSize.y>1.75||Math.max(localSize.x,localSize.z)<1))return;
    const q=b.getCenter(tmp2);candidates.push({m,material:kind,b,distance:Math.hypot(q.x-center.x,q.z-center.z)});
  }
  const scan=(r:T.Object3D)=>r.traverse(o=>{if((o as T.Mesh).isMesh)consider(o as T.Mesh)});
  if(options.mutableSurface)consider(options.mutableSurface);
  scan(root);if(options.terrainRoot)scan(options.terrainRoot);
  candidates.sort((a,b)=>Number(!!b.m.userData.mutableGround||b.m===options.mutableSurface)-Number(!!a.m.userData.mutableGround||a.m===options.mutableSurface)||a.distance-b.distance);
  const MAX_GROUND_VERTICES=360000;
  for(const {m,material,b}of candidates){
    const pos=m.geometry.getAttribute('position');
    if(!pos||sourceGroundVertices+pos.count>MAX_GROUND_VERTICES){skippedGroundMeshes++;continue}
    const limit=Math.min(65000,MAX_GROUND_VERTICES-sourceGroundVertices);
    const prepared=prepareLandGeometry(m,center,radius,limit,!!m.userData.mutableGround||m===options.mutableSurface);
    if(!prepared){skippedGroundMeshes++;continue}
    let geo=prepared.geometry;
    const pp=geo.getAttribute('position');if(!pp||sourceGroundVertices+pp.count>MAX_GROUND_VERTICES){if(prepared.owned)geo.dispose();skippedGroundMeshes++;continue}
    // Track exact original visual placement and texture maps. Collision still
    // points to the unmodified original source (or mutableSurface's owner).
    const oldColor=geo.getAttribute('color');
    const colorArray=new Float32Array(pp.count*3);
    for(let i=0;i<pp.count;i++){colorArray[i*3]=oldColor?.getX(i)??1;colorArray[i*3+1]=oldColor?.getY(i)??1;colorArray[i*3+2]=oldColor?.getZ(i)??1}
    const attr=new T.BufferAttribute(colorArray,3);attr.setUsage(T.DynamicDrawUsage);
    geo.setAttribute('color',attr);m.geometry=geo;m.material=shadowSafeMaterial(m.material as T.Material);
    terraMeshes.add(m);sourceGroundMeshes++;sourceGroundVertices+=pp.count;if(prepared.subdivided)tessellatedSourceMeshes++;
    for(let i=0;i<pp.count;i++){
      tmp.fromBufferAttribute(pp,i).applyMatrix4(m.matrixWorld);
      if(!m.userData.mutableGround&&!inCircle(tmp.x,tmp.z,center,radius))continue;
      const ix=cell(tmp.x,LAND_GRID),iz=cell(tmp.z,LAND_GRID),iy=cell(tmp.y,1.1);
      const k=material+':'+ix+':'+iy+':'+iz;
      let g=groundCells.get(k);if(!g){
        const b=new T.Box3(new T.Vector3(ix*LAND_GRID,tmp.y-.12,iz*LAND_GRID),new T.Vector3((ix+1)*LAND_GRID,tmp.y+.12,(iz+1)*LAND_GRID));
        g={material,bounds:b,refs:[]};groundCells.set(k,g);
      }
      g.bounds.min.y=Math.min(g.bounds.min.y,tmp.y-.12);g.bounds.max.y=Math.max(g.bounds.max.y,tmp.y+.12);
      g.refs.push({attr,at:i,r:colorArray[i*3],g:colorArray[i*3+1],b:colorArray[i*3+2]});
    }
    if(groundSample.length<30)groundSample.push({name:m.name||matName(m),material,position:b.getCenter(tmp3).toArray(),vertices:pp.count,subdivided:prepared.subdivided});
  }
  // One cell can correspond to multiple source terrain meshes, retaining
  // exact original colors at each vertex and restoring only local cells.
  for(const [id,g]of groundCells){
    core.register({id:'source:terrain:'+id,bounds:g.bounds,material:g.material,apply(s){
      const strength=s.char;
      const f=1-strength*(g.material==='asphalt'?.81:.91);
      for(const v of g.refs){
        v.attr.setXYZ(v.at,v.r*f,v.g*f*(1-.04*strength),v.b*f*(1-.10*strength));markGround(v.attr,v.at);
      }
    }});
  }
  flush();
  // Preindex immutable original placement AABBs and exact original triangle buffers.
  // Visibility, nearest ties and finite hit cap remain identical to Mesh.raycast.
  const reactiveRayIndex=createReactiveRayIndex(rayBindings);
  function raycastReactive(origin:T.Vector3,direction:T.Vector3,maxDistance:number){
    const closest=reactiveRayIndex.raycast(origin,direction,maxDistance);
    if(closest)reactiveRayHits++;
    return closest;
  }
  function impact(event:WorldImpact){const e=core.impact(event);flush();return e}
  function update(dt:number){core.update(dt);flush()}
  function repair(point:T.Vector3,r:number){const v=core.repair(point,r);flush();return v}
  function reset(){const v=core.reset();reactiveRayHits=0;reactiveRayIndex.resetStats();flush();return v}
  function snapshot(){return {...core.snapshot(),sourceVegetationMeshes,sourceVegetationSlots:trackedSlots.size,grassCells:grassCells.size,
    sourceGroundMeshes,sourceGroundVertices,tessellatedSourceMeshes,groundCells:groundCells.size,skippedGroundMeshes,
    changedSourceSlots:changedSlots.size,hiddenSourceSlots:hiddenSlots.size,reactiveRayTargets:rayBindings.length,reactiveRayHits,reactiveRayIndex:reactiveRayIndex.stats(),scope:{center:center.toArray(),terrainRadius:radius,vegetationRadius},
    actualSourceGeometry:true,originalSourceUVs:true,materialColorState:true,sourceGroundSample:groundSample.slice(0,12),
    sourceVegetationSample:vegetationSample.slice().sort((a,b)=>Math.hypot(a.point[0]-center.x,a.point[2]-center.z)-Math.hypot(b.point[0]-center.x,b.point[2]-center.z)).slice(0,12),
    mutableSurfaceColored:!!options.mutableSurface&&terraMeshes.has(options.mutableSurface),mutableRoadMeshesColored:[...terraMeshes].filter(m=>m.userData.mutableGround).length}}
  const raycastCameraWood=(origin:T.Vector3,direction:T.Vector3,max:number)=>reactiveRayIndex.cameraWood(origin,direction,max)?.distance;
  const cameraWoodProximity=(point:T.Vector3,radius:number)=>reactiveRayIndex.cameraWoodProximity(point,radius)?.distance;
  const woodBindings=rayBindings.filter(b=>b.material==='wood');
  const cameraWoodNear=(point:T.Vector3,range:number)=>woodBindings.some(b=>b.bounds.distanceToPoint(point)<=range&&!b.isHidden()&&actualVisible(b.mesh));
  return {impact,update,repair,reset,snapshot,raycastReactive,raycastCameraWood,cameraWoodNear,cameraWoodProximity,cameraWoodStats:reactiveRayIndex.cameraStats,hotspots:core.hotspots,inspect:core.inspect,sourcesNear:core.sourcesNear};
}
export type Town10WorldState=ReturnType<typeof createTown10WorldState>;




