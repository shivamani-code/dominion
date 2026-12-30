import * as T from 'three';
import type {DestructionImpact} from './impact-fx';

export interface StructuralSupportPlan {
  role:string;
  supports:readonly number[];
  minimumSupports:number;
  physicalMaterial?:DestructionImpact['material'];
}
export interface AuthoredAssemblyPart extends StructuralSupportPlan {
  triangles:readonly number[];
  /** Per-source primitive triangle index lists, for authored multi-material groups. */
  sourceTriangles?:Readonly<Record<string,readonly number[]>>;
}
export interface AuthoredAssemblyPlan {
  id:string;
  sourceTriangleCount:number;
  sourceVertexCount:number;
  primitives?: readonly {vertices:number;triangles:number;material:string}[];
  material?:DestructionImpact['material'];
  parts:readonly AuthoredAssemblyPart[];
}

/** Recover the actual authored mesh islands with the source index order and
 * every original vertex channel. No substitute solids, no caps, no remeshing.
 * The authored plan is checked for loss, overlap and invalid support edges. */
export function splitAuthoredAssembly(source:T.Object3D,plan:AuthoredAssemblyPlan):T.Object3D[]{
  const meshes:T.Mesh[]=[];source.traverse(o=>{if((o as T.Mesh).isMesh)meshes.push(o as T.Mesh)});
  const prims=plan.primitives??[{vertices:plan.sourceVertexCount,triangles:plan.sourceTriangleCount,material:''}];
  if(meshes.length!==prims.length)throw new Error('Authored assembly primitive mismatch: '+plan.id);
  const data=meshes.map((mesh,i)=>{
    const g=mesh.geometry,index=g.index,pos=g.attributes.position,primitive=prims[i];
    if(!index||!pos||pos.count!==primitive.vertices||index.count!==3*primitive.triangles||Array.isArray(mesh.material)||primitive.material&&mesh.material.name!==primitive.material)
      throw new Error('Authored assembly source topology/material mismatch: '+plan.id+' primitive '+i+' '+mesh.name);
    return {mesh,g,index,primitive,seen:new Set<number>()}
  });
  const triLists=(p:AuthoredAssemblyPart,i:number)=>p.sourceTriangles?.[String(i)]??(i===0?p.triangles:[]);
  for(const p of plan.parts){
    for(const [i,d] of data.entries())for(const tri of triLists(p,i)){
      if(!Number.isInteger(tri)||tri<0||tri>=d.primitive.triangles||d.seen.has(tri))throw new Error('Invalid source island triangle '+i+':'+tri);d.seen.add(tri);
    }
    if(p.minimumSupports<0||p.minimumSupports>p.supports.length||p.supports.some(i=>i<0||i>=plan.parts.length))throw new Error('Invalid support graph '+p.role);
  }
  if(data.some(d=>d.seen.size!==d.primitive.triangles)||data.reduce((n,d)=>n+d.seen.size,0)!==plan.sourceTriangleCount)throw new Error('Authored assembly loses source triangles');
  source.updateWorldMatrix(true,true);
  const work=data.map(d=>{const world=d.g.clone().applyMatrix4(d.mesh.matrixWorld);return {...d,world,names:Object.keys(world.attributes).filter(n=>!n.startsWith('skin'))}});
  try{
    return plan.parts.map((p,i)=>{
      const pieces:T.Mesh[]=[];
      for(const [j,d] of work.entries()){
        const triangles=triLists(p,j);if(!triangles.length)continue;
        const geom=new T.BufferGeometry();
        for(const k of d.names){
          const a=d.world.attributes[k],channels=a.itemSize,out=new Float32Array(triangles.length*3*channels);
          let offset=0;for(const tri of triangles)for(let n=0;n<3;n++){const vertex=d.index.getX(tri*3+n);for(let c=0;c<channels;c++)out[offset++]=a.getComponent(vertex,c)}
          geom.setAttribute(k,new T.BufferAttribute(out,channels));
        }
        geom.computeBoundingBox();geom.computeBoundingSphere();const m=new T.Mesh(geom,d.mesh.material);m.castShadow=d.mesh.castShadow;m.receiveShadow=d.mesh.receiveShadow;m.userData.sourceMaterial=d.mesh.userData.sourceMaterial??(d.mesh.material as T.Material).name;m.userData.sourceName=d.mesh.userData.sourceName??d.mesh.name;pieces.push(m);
      }
      if(!pieces.length)throw new Error('Empty authored part '+p.role);
      const node=pieces.length===1?pieces[0]:new T.Group().add(...pieces);
      node.name=source.name+' / island '+i+' '+p.role;node.visible=false;return node;
    })
  }finally{work.forEach(d=>d.world.dispose())}
}
