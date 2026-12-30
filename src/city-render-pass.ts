import * as T from 'three';
import {wallTest} from './harbour/occlusion.ts';
import {casterMaterials,sunReach} from './harbour/sun-casters.ts';
import {staticSun} from './harbour/static-sun.ts';

// Only the authored tree parts, including the original instanced render slots.
// A car, hostile, wall, or broken facade must still occlude a cast.
const tree=/^(?:SOURCE_FOLIAGE_)?SM_(?:Cypress|Aporosa|FanPalm|CoconutPalm|Platanus|Oak|Pine)/i;
export function treeCover(root:T.Object3D){
 const protectedAt={value:new T.Vector3(0,0,1)};
 const materials=new Set<T.Material>();
 root.traverse(n=>{
   if(!tree.test(n.name))return;
   n.traverse(q=>{
    const m=q as T.Mesh;if(!m.isMesh)return;
    for(const mat of Array.isArray(m.material)?m.material:[m.material])if(!(mat as T.ShaderMaterial).isShaderMaterial)materials.add(mat);
   });
 });
 let compiled=0;
 for(const material of materials){
   const previous=material.onBeforeCompile,priorKey=material.customProgramCacheKey();
   material.customProgramCacheKey=()=>priorKey+'/patrol-tree-view-v1';
   material.onBeforeCompile=function(program,renderer){
     previous.call(this,program,renderer);
     const project='#include <project_vertex>',clip='#include <clipping_planes_fragment>';
     if(!program.vertexShader.includes(project)||!program.fragmentShader.includes(clip))return;
     program.uniforms.uPatrolCenter=protectedAt;
     program.vertexShader='varying vec3 vBranchView;\n'+program.vertexShader.replace(project,project+'\n vBranchView = mvPosition.xyz;');
     program.fragmentShader='varying vec3 vBranchView;\nuniform vec3 uPatrolCenter;\n'+program.fragmentShader.replace(clip,clip+`
     // Dither out just the foreground cone. Work in view space to follow
     // a shoulder change, including a moving lens on an aerial cast.
     float heroDepth = -uPatrolCenter.z;
     float twigDepth = -vBranchView.z;
     if(heroDepth>0.8 && twigDepth<heroDepth+0.86) {
       vec2 onPlane = vBranchView.xy*heroDepth/max(.06,twigDepth);
       vec2 offset = onPlane-uPatrolCenter.xy;
       float hero = length(offset/vec2(1.02,1.64));
       vec2 axis = uPatrolCenter.xy;
       vec2 corridor = onPlane-axis*clamp(dot(onPlane,axis)/max(.001,dot(axis,axis)),0.,1.);
       float zone = min(hero,length(corridor)/.81);
       float cut = (1.-smoothstep(1.02,1.73,zone))*(1.-smoothstep(heroDepth+.38,heroDepth+.86,twigDepth));
       float noise = fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
       if(cut>noise) discard;
     }`);
     compiled++;
   };
   material.needsUpdate=true;
 }
 function sync(view:T.Camera,feet:T.Vector3){
   protectedAt.value.copy(feet);protectedAt.value.y+=1.01;
   protectedAt.value.applyMatrix4(view.matrixWorldInverse);
 }
 return {sync,stats:()=>({materials:materials.size,compiled,center:protectedAt.value.toArray()})};
}

type StaticLeaf={mesh:T.Mesh;bounds:T.Box3;geometry:T.BufferGeometry;instance?:T.InstancedMesh;version:number;subset?:ReturnType<typeof staticRows>};
// Clustered sources retain one GPU draw, with only the live instance
// transforms. Material-specific attributes, custom hooks and mutable
// sources continue through Three directly. Never edit collision IDs.
function staticRows(mesh:T.InstancedMesh){
 const g=mesh.geometry,mat=mesh.material,n=mesh.count;
 if(n<3||n*(g.index?.count??g.attributes.position.count)<24000||mesh.instanceColor||mesh.morphTexture||
    Array.isArray(mat)||mat.transparent||mesh.onBeforeRender!==T.Object3D.prototype.onBeforeRender||
    Object.values(g.attributes).some(a=>(a as T.InstancedBufferAttribute).isInstancedBufferAttribute))return;
 if(!g.boundingBox)g.computeBoundingBox();
 if(!mesh.boundingSphere)mesh.computeBoundingSphere();
 const boxes:T.Box3[]=[],m=new T.Matrix4(),src=mesh.instanceMatrix,world=mesh.matrixWorld.clone();
 for(let i=0;i<n;i++){
  mesh.getMatrixAt(i,m);
  boxes.push(g.boundingBox!.clone().applyMatrix4(m.premultiply(world)).expandByScalar(.35))
 }
 const proxy=new T.InstancedMesh(g,mat,n);
 proxy.matrixAutoUpdate=proxy.matrixWorldAutoUpdate=false;proxy.matrixWorld.copy(world);
 proxy.boundingSphere=mesh.boundingSphere;proxy.name=mesh.name;proxy.instanceMatrix.setUsage(T.DynamicDrawUsage);
 const keys=new Int32Array(n).fill(-1),tail=new Uint32Array(n);
 // Pack shadow-only instances *after* the color span. WebGL uploads
 // the matrix attribute once. Both passes see the same source transforms.
 let color=0,total=0,dirty=false;
 proxy.onBeforeShadow=()=>{proxy.count=total};
 proxy.onAfterShadow=()=>{proxy.count=color};
 function append(i:number){
  if(keys[total]!==i){
   keys[total]=i;mesh.getMatrixAt(i,m);proxy.setMatrixAt(total,m);dirty=true
  }
  total++
 }
 return (included:(box:T.Box3,cast:boolean)=>number)=>{
  if(mesh.count!==n||mesh.instanceMatrix!==src||mesh.instanceColor||mesh.material!==mat||!world.equals(mesh.matrixWorld))return mesh;
  total=0;dirty=false;
  let shadows=0;
  for(let i=0;i<n;i++){
   const pass=included(boxes[i],mesh.castShadow);
   if(pass===1)append(i);
   else if(pass===2)tail[shadows++]=i
  }
  color=total;
  for(let j=0;j<shadows;j++)append(tail[j]);
  if(dirty)proxy.instanceMatrix.needsUpdate=true;
  proxy.userData.staticSubset=total;
  proxy.count=color;proxy.layers.mask=mesh.layers.mask;proxy.castShadow=mesh.castShadow;
  proxy.receiveShadow=mesh.receiveShadow;proxy.renderOrder=mesh.renderOrder;
  return total?proxy:null
 }
}
/**
 * Build a temporary draw list for the immutable Town10 placement hierarchy.
 * No copied render geometry, no change to object parentage. The original tree
 * is restored synchronously before the next update or query. Detached sources
 * live under simulation groups and always take the ordinary animated path.
 */
export function createTownRenderPass(scene:T.Scene,root:T.Object3D,primarySun?:T.DirectionalLight,renderer?:T.WebGLRenderer){
 const leaves:StaticLeaf[]=[],list:T.Object3D[]=[];
 const frustum=new T.Frustum(),clip=new T.Matrix4();
 const cover=treeCover(root),walls=wallTest(scene);
 const reach=primarySun?sunReach(frustum,primarySun):undefined;
 const configure=primarySun?casterMaterials():undefined;
 const fixedSun=primarySun&&renderer?staticSun(scene,root,primarySun,renderer):undefined;
 const exclude:T.Mesh[]=[];
 let singleSun=false;
 let activeShadows=0,occluded=0,shadowOnly=0;
 function included(b:T.Box3,casts:boolean){
  if(frustum.intersectsBox(b)){
   if(!walls.hidden(b))return 1;
   occluded++
  }
  if(casts)for(let j=0;j<activeShadows;j++)if(shadowViews[j].intersectsBox(b)&&(!singleSun||reach!.reaches(b))){shadowOnly++;return 2}
  return 0
 }
 const originalChildren=root.children,stage=root.children[0],layout=stage?.children.length;
 let supported=!!stage,rendered=0,culled=0,shadow=false;
 const suns:T.DirectionalLight[]=[],shadowViews:T.Frustum[]=[];
 scene.traverse(o=>{if((o as T.DirectionalLight).isDirectionalLight)suns.push(o as T.DirectionalLight)});
 root.updateWorldMatrix(true,true);
 root.traverse(n=>{
   const m=n as T.Mesh;
   if((n as T.Light).isLight||(n as T.Line).isLine||(n as T.Sprite).isSprite||(n as T.Points).isPoints||
     ((n as T.Group).isGroup&&n.renderOrder!==0)||(m as T.SkinnedMesh).isSkinnedMesh)supported=false;
   if(!m.isMesh)return;
   if(m.castShadow)configure?.(m);
   if(m.children.length||m.morphTargetInfluences){supported=false;return}
   const instance=(m as T.InstancedMesh).isInstancedMesh?m as T.InstancedMesh:undefined;
   if(instance){if(!instance.boundingBox)instance.computeBoundingBox()}
   else if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
   const bounds=(instance?.boundingBox??m.geometry.boundingBox)?.clone().applyMatrix4(m.matrixWorld).expandByScalar(.22);
   if(!bounds||bounds.isEmpty()){supported=false;return}
   leaves.push({mesh:m,geometry:m.geometry,bounds,instance,version:instance?.instanceMatrix.version??0,subset:instance?staticRows(instance):undefined});
 });
 function onStage(m:T.Mesh){
   let k:T.Object3D|null=m;
   while(k&&k!==root){if(!k.visible)return false;k=k.parent}
   return k===root;
 }
 function begin(view:T.Camera,feet:T.Vector3){
   view.updateWorldMatrix(true,false);cover.sync(view,feet);
   if(!supported||stage.children.length!==layout||root.children!==originalChildren||!scene.matrixWorldAutoUpdate)return false;
   frustum.setFromProjectionMatrix(clip.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse),view.coordinateSystem);
   let shadowCount=0;
   for(const s of suns){
     if(!s.castShadow||!(s.shadow.autoUpdate||s.shadow.needsUpdate))continue;
     s.updateWorldMatrix(true,false);s.target.updateWorldMatrix(true,false);
     s.shadow.updateMatrices(s);
     shadowViews[shadowCount++]=s.shadow.getFrustum();
   }
   shadow=shadowCount>0;
   singleSun=!!primarySun&&shadowCount===1&&shadowViews[0]===primarySun.shadow.getFrustum();
   if(singleSun)reach!.prepare();
   activeShadows=shadowCount;occluded=shadowOnly=0;walls.prepare(view,frustum);
   list.length=0;culled=0;
   for(let i=0;i<leaves.length;i++){
     const l=leaves[i],m=l.mesh;if(!m.visible||!m.layers.test(view.layers)||!onStage(m))continue;
     if(m.frustumCulled&&m.geometry===l.geometry&&(!l.instance||l.version===l.instance.instanceMatrix.version)){
       const pass=included(l.bounds,m.castShadow);
       if(!pass){culled++;continue}
       // A large sphere on a narrow building often overlaps the light even
       // when its exact world box cannot possibly enter the shadow map.
       if(pass===1&&singleSun&&m.castShadow&&!shadowViews[0].intersectsBox(l.bounds)){
        m.castShadow=false;exclude.push(m)
       }
       if(l.subset){
        const part=l.subset(included);
        if(part){if(part!==m)part.customDepthMaterial=m.customDepthMaterial;list.push(part)}else culled++;
        continue
       }
     }
     list.push(m);
   }
   rendered=list.length;
   // Three ordinarily visits every hidden skeleton and each original mesh
   // consumed by an opaque batch on every frame. Static stage transforms were
   // resolved above. Dynamic roots still receive their normal matrix updates.
   for(const item of scene.children)if(item.visible&&item!==root)item.updateMatrixWorld();
   root.children=list;scene.matrixWorldAutoUpdate=false;
   if(singleSun)fixedSun?.begin(list,view);
   return true;
 }
 function end(){
  fixedSun?.end();
  for(const mesh of exclude)mesh.castShadow=true;
  exclude.length=0;root.children=originalChildren;scene.matrixWorldAutoUpdate=true
 }
 return {begin,end,walls,stats:()=>({supported,leaves:leaves.length,rendered,culled,occluded,blockers:walls.count,shadowOnly,shadow,sunCache:fixedSun?.stats(),cover:cover.stats()})};
}

