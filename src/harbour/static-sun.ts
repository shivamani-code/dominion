import * as T from 'three';

type Stamp={
 mesh:T.Mesh;position:T.BufferAttribute|T.InterleavedBufferAttribute;index:T.BufferAttribute|null;
 pv:number;iv:number;mv:number;count:number;start:number;size:number;side:number;
 world:T.Matrix4;
};

// Compare against the captured transform, never the preceding frame. At
// rest the controller can shift normalized depth by ~3e-11. The tolerance
// is less than 1/50 of one 24-bit depth step and cannot accumulate.
function sameProjection(a:T.Matrix4,b:T.Matrix4){
 for(let i=0;i<16;i++)if(Math.abs(a.elements[i]-b.elements[i])>(i===14?1e-9:1e-14))return false;
 return true;
}

// Keep the exact PCF depth of the fixed Town meshes while the snapped sun
// projection is stationary. The zero-triangle boundary runs *inside* the
// normal shadow pass, before all actors, traffic and detached building parts.
// A moving camera, a damaged source or a changed light can fall back to
// ordinary draws without rendering a second shadow pass.
export function staticSun(scene:T.Scene,root:T.Object3D,sun:T.DirectionalLight,renderer:T.WebGLRenderer){
 const boundary=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({colorWrite:false,depthWrite:false}));
 boundary.name='Town10 / static shadow boundary';
 boundary.geometry.setAttribute('position',new T.Float32BufferAttribute([0,0,0],3));
 boundary.geometry.setDrawRange(0,0);boundary.frustumCulled=false;boundary.castShadow=true;
 const world:T.Object3D[]=[],ordered:T.Object3D[]=[],fixed:T.Mesh[]=[],other:T.Object3D[]=[];
 const batches:T.Object3D[]=[];
 const previous:Stamp[]=[],projection=new T.Matrix4();
 let children:T.Object3D[]|undefined,cache:T.WebGLRenderTarget|undefined;
 let valid=false,replay=false,hidden=false,stable=0,failed=false,captures=0,hits=0,saved=0;
 let target:T.RenderTarget|null=null;
 renderer.domElement.addEventListener('webglcontextrestored',()=>{valid=false;stable=0});

 boundary.onBeforeShadow=(r,_o,_camera,shadowCamera)=>{
  if(r!==renderer||shadowCamera!==sun.shadow.camera||r.getRenderTarget()!==target||!target?.depthTexture)return;
  try{
   if(!cache||cache.width!==target.width||cache.height!==target.height){
    cache?.dispose();
    const depthTexture=new T.DepthTexture(target.width,target.height,T.UnsignedIntType);
    cache=new T.WebGLRenderTarget(target.width,target.height,{format:T.RedFormat,depthTexture});
    r.initRenderTarget(cache);replay=false;
   }
   if(replay){
    r.copyTextureToTexture(cache.depthTexture!,target.depthTexture);
    for(const m of fixed)m.castShadow=false;
    hidden=true;hits++;saved+=fixed.length;
   }else{
    r.copyTextureToTexture(target.depthTexture,cache.depthTexture!);
    valid=true;captures++;
   }
  }catch{
   // If the driver cannot provide an extra depth attachment retain the
   // ordinary full draw list. Never hide a caster before the blit succeeds.
   failed=true;valid=false;cache?.dispose();cache=undefined;
  }finally{r.setRenderTarget(target as T.WebGLRenderTarget)}
 };

 function begin(list:T.Object3D[],view:T.Camera){
  const s=sun.shadow,map=s.map;
  if(failed||!map||!map.depthTexture||map.depthTexture.type!==T.UnsignedIntType||
    renderer.shadowMap.type!==T.PCFShadowMap||root.parent!==scene||!root.visible||
    view.layers.mask!==1||s.camera.layers.mask!==1||s.mapSize.x!==map.width||s.mapSize.y!==map.height||
    map.width>4096||map.height>4096){valid=false;stable=0;return}
  if(target!==map||!sameProjection(projection,s.matrix)){
   target=map;projection.copy(s.matrix);stable=0;valid=false;return
  }
  if(++stable<2)return;
  fixed.length=other.length=batches.length=0;
  let same=valid;
  function track(m:T.InstancedMesh){
   const g=m.geometry,material=m.material as T.MeshStandardMaterial;
   if(Array.isArray(material)||!material.visible||
      material.alphaTest||material.alphaToCoverage||material.displacementMap||material.wireframe||
      material.clippingPlanes||!g.attributes.position||m.layers.mask!==1||
      (m.onBeforeShadow!==T.Object3D.prototype.onBeforeShadow&&!m.userData.staticSubset))return false;
   const pos=g.attributes.position,idx=g.index,pv='data' in pos?pos.data.version:pos.version;
   const iv=idx?.version??0,mv=m.instanceMatrix?.version??0,count=m.userData.staticSubset??m.count??0;
   const start=g.drawRange.start,size=g.drawRange.count,side=material.shadowSide??material.side;
   const i=fixed.length,old=previous[i];fixed.push(m);
   if(!old||old.mesh!==m||old.position!==pos||old.index!==idx||old.pv!==pv||old.iv!==iv||old.mv!==mv||
     old.count!==count||old.start!==start||old.size!==size||old.side!==side||!old.world.equals(m.matrixWorld)){
    same=false;
    previous[i]={mesh:m,position:pos,index:idx,pv,iv,mv,count,start,size,side,world:m.matrixWorld.clone()};
   }
   return true
  }
  for(const object of list){
   const m=object as T.InstancedMesh;
   if(!m.castShadow||!m.customDepthMaterial||!track(m))other.push(m);
  }
  const townCount=fixed.length;
  // Original architecture and foliage batches are direct children of the
  // scene. Keep their child lists, matrix transforms and parentage intact.
  for(const group of scene.children){
   if(!group.userData.townShadowBatch||!group.visible)continue;
   const start=fixed.length;
   let eligible=true;
   for(const obj of group.children){
    if(!obj.visible)continue;
    const m=obj as T.InstancedMesh;
    if(!m.isMesh||m.children.length){eligible=false;break}
    if(!m.castShadow||m.layers.mask!==1||m.frustumCulled&&!m.intersectsFrustum(s.getFrustum()))continue;
    if(!track(m)){eligible=false;break}
   }
   if(eligible)batches.push(group);
   else fixed.length=start
  }
  if(fixed.length!==previous.length)same=false;
  previous.length=fixed.length;
  if(fixed.length<40){valid=false;return}
  replay=same;valid=false;
  ordered.length=0;
  if(replay)ordered.push(boundary);
  for(let i=0;i<townCount;i++)ordered.push(fixed[i]);
  if(!replay)ordered.push(boundary);
  for(const m of other)ordered.push(m);
  children=scene.children;world.length=0;
  if(!replay)for(const b of batches)world.push(b);
  world.push(root);
  if(replay)for(const b of batches)world.push(b);
  for(const c of children)if(c!==root&&!batches.includes(c))world.push(c);
  scene.children=world;root.children=ordered;
 }
 function end(){
  if(!children)return;
  if(hidden){for(const m of fixed)m.castShadow=true;hidden=false;valid=true}
  scene.children=children;children=undefined;
 }
 return {begin,end,stats:()=>({captures,hits,saved,failed})}
}
