import * as T from 'three';
import type {createAporosaVisualBatches} from '../town10-foliage-visibility.ts';
import type {Quality} from '../lighting.ts';

type Visibility=ReturnType<typeof createAporosaVisualBatches>;
type Level={base:T.BufferGeometry,mid:T.BufferGeometry,far:T.BufferGeometry};
type Tree={mesh:T.InstancedMesh,levels:Level,stage:number};
// Read-only secondary indices for the two more distant views. Original
// matrices, reactive burn colours, texture coordinates, bounds and raycast
// surfaces all stay with their source slots. A changed source falls back
// independently, without applying stale indices to replacement geometry.
export function canopyLevels(vis:Visibility,data:ArrayBuffer){
 const header=new Uint32Array(data,0,2);
 if(header[0]!==0x48435231||header[1]!==3)throw Error('Unknown foliage table');
 const bySize=new Map<number,{vertices:number,signature:number,indices:Uint16Array[]}>();
 let at=8;
 for(let j=0;j<header[1];j++){
  const [vertices,count,signature,n,m]=new Uint32Array(data,at,5);at+=20;
  const indices=[n,m].map(length=>{
   const part=new Uint16Array(data,at,length);
   at+=2*(length+length%2);return part;
  });
  bySize.set(count,{vertices,signature,indices});
 }
 const geometries=new Map<T.BufferGeometry,Level>(),draws:Tree[]=[];
 for(const e of vis.entries){
  const base=e.geometry;
  let levels=geometries.get(base);
  if(!levels){
   if(!base.index)continue;
   const source=bySize.get(base.index.count);
   if(!source||base.attributes.position.count!==source.vertices)continue;
   let signature=0;
   for(const i of base.index.array)signature=Math.imul(signature^i,16777619)>>>0;
   if(signature!==source.signature)continue;
   const [mid,far]=source.indices.map(ix=>{
    const g=new T.BufferGeometry();
    for(const [k,a] of Object.entries(base.attributes))g.setAttribute(k,a);
    g.boundingBox=base.boundingBox;g.boundingSphere=base.boundingSphere;
    g.setIndex(new T.BufferAttribute(ix,1));return g
   });
   geometries.set(base,levels={base,mid,far})
  }
  for(const c of e.chunks)draws.push({mesh:c.mesh,levels,stage:0});
 }
 const point=new T.Vector3();
 function update(view:T.Camera,q:Quality){
  const factor=(q==='high'?1.44:q==='low'?.8:1)*T.MathUtils.clamp(view.projectionMatrix.elements[5]/1.6,.88,1.48);
  for(const draw of draws){
   const {mesh,levels,stage}=draw;
   if(!mesh.visible||!mesh.boundingSphere)continue;
   const d=point.copy(mesh.boundingSphere.center).applyMatrix4(mesh.matrixWorld).distanceToSquared(view.position)/(factor*factor);
   const next=d>(stage===2?75:86)**2?2:d>(stage>0?34:41)**2?1:0;
   if(stage===next)continue;
   draw.stage=next;mesh.geometry=next===2?levels.far:next===1?levels.mid:levels.base;
  }
 }
 return {update,stats:()=>[0,1,2].map(stage=>draws.reduce((n,d)=>n+(d.stage===stage&&d.mesh.visible?d.mesh.count:0),0)),
  dispose(){for(const {mesh,levels} of draws)mesh.geometry=levels.base;for(const l of geometries.values()){l.mid.dispose();l.far.dispose()}}
 };
}
export async function loadCanopyLevels(vis:Visibility){
 try{
  const response=await fetch(new URL('./canopy.bin',import.meta.url));
  if(!response.ok)throw Error('Missing optional foliage table');
  return canopyLevels(vis,await response.arrayBuffer())
 }catch(error){console.warn('Keeping original tree detail',error);return undefined}
}
