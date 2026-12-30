import * as T from 'three';

const SOURCE=/^SOURCE_FOLIAGE_SM_Aporosa/i;
const SOURCE_DATA_LAYER=31;
const visible=(o:T.Object3D)=>{for(let p:T.Object3D|null=o;p;p=p.parent)if(!p.visible)return false;return true};
type Chunk={slots:number[];mesh:T.InstancedMesh;activeSlots:number[]};
type Entry={source:T.InstancedMesh;mask:number;chunks:Chunk[];count:number;matrixVersion:number;colorVersion:number;material:T.Material|T.Material[];geometry:T.BufferGeometry;disabled:boolean;lastVisible:boolean;transforms:T.Matrix4};
const worldMatrix=new T.Matrix4(),instance=new T.Matrix4(),inverseScene=new T.Matrix4(),tmp=new T.Vector3(),color=new T.Color();
const noncollapsed=(m:T.Matrix4)=>{const e=m.elements;return e[0]*e[0]+e[1]*e[1]+e[2]*e[2]>.000025&&e[4]*e[4]+e[5]*e[5]+e[6]*e[6]>.000025&&e[8]*e[8]+e[9]*e[9]+e[10]*e[10]>.000025};
const triangles=(g:T.BufferGeometry)=>Math.floor((g.index?.count??g.attributes.position?.count??0)/3);
/** Cluster only original adjacent source slots; cap pair size so one small
 * off-camera tree cannot force all the other high-triangle crowns in tile.
 * Deterministic source order retained, no geometry reduction or invented LOD. */
export function foliagePairs(centers:readonly T.Vector3[],radius=12){
 const remaining=new Set(centers.map((_,i)=>i)),out:number[][]=[];
 while(remaining.size){
  const i=remaining.values().next().value as number;remaining.delete(i);let best=-1,d=radius*radius;
  for(const j of remaining){const x=centers[i].distanceToSquared(centers[j]);if(x<=d){best=j;d=x;}}
  const pair=[i];if(best>=0){remaining.delete(best);pair.push(best)}out.push(pair);
 }
 return out;
}
/**
 * Opt-in source-visibility optimization for the largest measured Aporosa
 * tree batch family. Original glTF InstancedMesh remains the authority for
 * world-state bindings, reactive raycasts, canopy camera bounds, original
 * transforms, and per-instance scorch/repair colors. Only its render layer
 * changes. The separate scene group reuses exact geometry/material objects
 * and mirrors original matrix/color attributes by stable slot ID. Small
 * spatial batches receive the normal independent main and shadow frustum
 * tests. No distance disappearance, no deleted source, no new art asset.
 */
export function createAporosaVisualBatches(scene:T.Scene,sourceRoot:T.Object3D,withLevels=false){
 const group=new T.Group();group.name='Town10 Aporosa / original slot visual pairs';scene.add(group);
 group.userData.townShadowBatch=true;
 scene.updateWorldMatrix(true,true);inverseScene.copy(scene.matrixWorld).invert();
 const entries:Entry[]=[];const originalGeometry=new Set<T.BufferGeometry>(),originalMaterials=new Set<T.Material>();
 sourceRoot.traverse(o=>{
  const m=o as T.InstancedMesh;if(!m.isInstancedMesh||!visible(m)||m.count<2||!m.geometry?.attributes.position)return;
  let source=false;for(let p:T.Object3D|null=m;p;p=p.parent){if(SOURCE.test(p.name)){source=true;break}if(p===sourceRoot)break}
  if(!source||m.layers.mask!==1)return;
  const centers:T.Vector3[]=[];
  for(let i=0;i<m.count;i++){m.getMatrixAt(i,instance);worldMatrix.multiplyMatrices(m.matrixWorld,instance);centers.push(new T.Vector3().setFromMatrixPosition(worldMatrix));}
  const groups=foliagePairs(centers);if(groups.length<2&&!withLevels)return;
  const entry:Entry={source:m,mask:m.layers.mask,chunks:[],count:m.count,matrixVersion:-1,colorVersion:-2,material:m.material,geometry:m.geometry,disabled:false,lastVisible:false,transforms:m.matrixWorld.clone()};
  originalGeometry.add(m.geometry);for(const mat of Array.isArray(m.material)?m.material:[m.material])originalMaterials.add(mat);
  for(const slots of groups){
   const mesh=new T.InstancedMesh(m.geometry,m.material,slots.length);
   mesh.name=m.name+' / source render slots '+slots.join(',');
   mesh.matrixAutoUpdate=false;mesh.matrix.multiplyMatrices(inverseScene,m.matrixWorld);
   mesh.layers.mask=entry.mask;mesh.frustumCulled=true;mesh.castShadow=m.castShadow;mesh.receiveShadow=m.receiveShadow;mesh.renderOrder=m.renderOrder;
   mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);if(m.instanceColor){mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(slots.length*3).fill(1),3);mesh.instanceColor.setUsage(T.DynamicDrawUsage);}
   mesh.userData.originalFoliageSlots=slots.slice();mesh.userData.originalFoliageNode=m.name;
   group.add(mesh);entry.chunks.push({slots,mesh,activeSlots:[]});
  }
  // Renderer layer only, not visible=false. Source ray state and canopy
  // lookups traverse the original authoritatively visible source objects.
  m.layers.set(SOURCE_DATA_LAYER);entries.push(entry);
 });
 let updates=0,mirroredSlots=0;
 function sync(){
  let dirty=false;
  for(const e of entries){
   if(e.disabled)continue;const s=e.source,show=visible(s);
   // Unexpected upstream replacement/count mutation: restore the original
   // rendering immediately rather than hiding an unmirrored source slot.
   if(s.count!==e.count||s.geometry!==e.geometry){
    s.layers.mask=e.mask;e.disabled=true;dirty=true;for(const c of e.chunks)c.mesh.visible=false;continue;
   }
   const mv=s.instanceMatrix.version,cv=s.instanceColor?.version??-1;
   const moved=!e.transforms.equals(s.matrixWorld),changed=e.matrixVersion!==mv||e.colorVersion!==cv||e.material!==s.material||e.lastVisible!==show||moved;
   if(!changed)continue;e.matrixVersion=mv;e.colorVersion=cv;e.material=s.material;e.transforms.copy(s.matrixWorld);e.lastVisible=show;updates++;dirty=true;
   for(const c of e.chunks){
    const p=c.mesh;p.material=s.material;p.castShadow=s.castShadow;p.receiveShadow=s.receiveShadow;
    if(moved){p.matrix.multiplyMatrices(inverseScene,s.matrixWorld);p.matrixWorldNeedsUpdate=true;}
    c.activeSlots.length=0;
    if(show)for(const index of c.slots){
      s.getMatrixAt(index,instance);if(!noncollapsed(instance))continue;
      const j=c.activeSlots.length;c.activeSlots.push(index);p.setMatrixAt(j,instance);
      if(s.instanceColor){s.getColorAt(index,color);p.setColorAt(j,color);}
    }
    p.count=c.activeSlots.length;p.visible=p.count>0;p.instanceMatrix.needsUpdate=true;
    if(p.instanceColor){if(!s.instanceColor){p.instanceColor=null;}else p.instanceColor.needsUpdate=true;}
    // Two or fewer source instances, cheap actual geometry sphere updated
    // only on a source mutation. Renderer then culls both passes correctly.
    if(p.count){p.computeBoundingBox();p.computeBoundingSphere();}
    mirroredSlots+=p.count;
   }
  }
  if(dirty)group.updateWorldMatrix(true,true);
 }
 sync();
 let lastCamera:T.Camera|null=null;
 const frustum=new T.Frustum(),projection=new T.Matrix4();
 const noteView=(view:T.Camera)=>{lastCamera=view};
 function stats(){
  let sourceDraws=0,sourceTriangles=0,chunkDraws=0,chunkTriangles=0,slots=0,active=0;
  if(lastCamera){lastCamera.updateMatrixWorld(true);frustum.setFromProjectionMatrix(projection.multiplyMatrices(lastCamera.projectionMatrix,lastCamera.matrixWorldInverse));}
  for(const e of entries){if(e.disabled)continue;slots+=e.count;
   if(visible(e.source)&&(!lastCamera||frustum.intersectsObject(e.source))){sourceDraws++;sourceTriangles+=triangles(e.geometry)*e.count;}
   for(const c of e.chunks){active+=c.mesh.count;if(c.mesh.visible&&(!lastCamera||frustum.intersectsObject(c.mesh))){chunkDraws++;chunkTriangles+=triangles(c.mesh.geometry)*c.mesh.count;}}
  }
  return {enabled:true,sourceBatches:entries.filter(e=>!e.disabled).length,renderBatches:entries.filter(e=>!e.disabled).reduce((n,e)=>n+e.chunks.length,0),sourceSlots:slots,visibleSourceSlots:active,updates,mirroredSlots,sharedGeometries:originalGeometry.size,sharedMaterials:originalMaterials.size,copyTextures:0,
    sourceFrustumEstimate:{draws:sourceDraws,triangles:sourceTriangles},chunkFrustumEstimate:{draws:chunkDraws,triangles:chunkTriangles},estimatedAvoidedMainTriangles:sourceTriangles-chunkTriangles,mode:withLevels?'source slots with distance detail':'render-only exact source slot pairs; no distance LOD'};
 }
 function dispose(){for(const e of entries){e.source.layers.mask=e.mask;for(const c of e.chunks){group.remove(c.mesh);c.mesh.dispose();}}scene.remove(group);}
 return {sync,noteView,stats,dispose,entries};
}
