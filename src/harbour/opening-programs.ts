import * as T from 'three';
const fractureVariants=new WeakMap<T.Material,T.Material>();
export function registerFractureVariant(intact:T.Material,loose:T.Material){
 fractureVariants.set(intact,loose)
}

// Forward the visible draw candidates to WebGLRenderer.compile in one batch.
// In particular, don't let compile() walk the dormant fracture replicas,
// hidden Town10 sources, or reparent the real scene.
export function queueOpeningPrograms(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera){
 if(!renderer.extensions.get('KHR_parallel_shader_compile'))return;
 const shadow=renderer.shadowMap,auto=shadow.autoUpdate,dirty=shadow.needsUpdate;
 const candidates=new T.Group();
 // The first mouse sweep can expose any side of the skyline. Queue material
 // variants from all active directions without uploading offscreen geometry.
 const queued=new Set<T.Material>();
 const impact=scene.getObjectByName('Physical impact residue / cosmetic');
 candidates.traverse=visit=>{
  // Street actors are out of range during the airborne intro. Link one
  // representative per material/geometry pair without unhiding any actor.
  const actors=new Map<T.Material,Set<T.BufferGeometry>>();
  for(const name of ['Real imported CARLA ambient pedestrians','Town10 active authored-car traffic']){
   scene.getObjectByName(name)?.traverse(o=>{
    const mesh=o as T.Mesh;
    if(!mesh.isMesh||Array.isArray(mesh.material)||!mesh.material.visible)return;
    let shapes=actors.get(mesh.material);
    if(!shapes)actors.set(mesh.material,shapes=new Set());
    if(shapes.has(mesh.geometry))return;
    shapes.add(mesh.geometry);visit(mesh);
   })
  }
  // Zero-count instanced effects are deliberately invisible until the
  // first impact. Link the real variants without spawning anything.
  impact?.traverse(o=>{
   const item=o as T.InstancedMesh;
   if(!item.isInstancedMesh||Array.isArray(item.material)||queued.has(item.material))return;
   queued.add(item.material);visit(item)
  });
  scene.traverseVisible(o=>{
   const mesh=o as T.Mesh;
   if(!mesh.isMesh||!mesh.layers.test(camera.layers)||!mesh.material)return;
   if(!Array.isArray(mesh.material)&&!mesh.material.visible)return;
   visit(mesh)
   // A detached panel has the same attributes as the intact batch.
   // Link its unique material now, without constructing any debris,
   // allocating GPU geometry or visiting the collision replicas.
   const loose=!Array.isArray(mesh.material)&&fractureVariants.get(mesh.material);
   if(loose&&!queued.has(loose)){
    queued.add(loose);
    visit(new T.Mesh(mesh.geometry,loose))
   }
  })
 };
 try{
  // Three r188 normally renders shadow maps inside compile(). Preserve
  // the exact light and shadow defines, but leave the sole shadow update
  // to the real scene render. The linear film target is already bound.
  shadow.autoUpdate=shadow.needsUpdate=false;
  renderer.compile(candidates,camera,scene);
 }finally{
  shadow.autoUpdate=auto;
  shadow.needsUpdate=dirty
 }
}
