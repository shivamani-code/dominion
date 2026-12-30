import * as T from 'three';
import type {CityPart,CityDestructionIndex} from './town10-city-destruction';
// One original mid-rise block inside the fictional Town10 map. This is a
// game-side contact model, not structural engineering or complete demolition.
export const LANDMARK_ACTOR=53, LANDMARK_SOURCE_LIMIT=192, LANDMARK_TRI_LIMIT=4096;
export type SolverSurface={id:string;positions:Float32Array;indices:Uint32Array;triangles:number;ground?:boolean};
export type SourceSurface=SolverSurface&{source:CityPart};
export const LANDMARK_GROUND_TRI_LIMIT=8192;
// Town10 attaches its sources once during import. Keep the original array
// order within each actor so triangle budgets and solver IDs stay stable.
const actors=new WeakMap<CityDestructionIndex,{size:number,groups:Map<number,CityPart[]>}>();
function cohort(city:CityDestructionIndex,actor:number){
 let index=actors.get(city);
 if(!index||index.size!==city.parts.length){
  index={size:city.parts.length,groups:new Map()};
  for(const c of city.parts){
   let group=index.groups.get(c.actor);
   if(!group)index.groups.set(c.actor,group=[]);
   group.push(c)
  }
  actors.set(city,index)
 }
 return index.groups.get(actor)??[]
}
// Only these permanent authored sources can provide road contacts. The
// mutable terrain, displaced props and thousands of building proxies are
// independent. Keep references, never cached vertices or world matrices.
const roads=new WeakMap<T.Object3D,T.Mesh[]>();
function roadMeshes(surface:T.Object3D){
 let meshes=roads.get(surface);
 if(meshes)return meshes;
 const result:T.Mesh[]=[];
 surface.traverse(o=>{
  const m=o as T.Mesh,name=m.userData.sourceName;
  if(m.isMesh&&!m.userData.cityProxy&&typeof name==='string'&&/^Town10HD_(?:Road_(?:Road|Curb|Gutter|Sidewalk)|Terrain_Ground)_/i.test(name))result.push(m)
 });
 roads.set(surface,result);
 return result
}
/** Existing exact visual-aligned reduced navigation triangles, copied only
 * into a local debris solver. No new player collision, no synthetic caps. */
export function buildLandmarkSurfaceBank(city:CityDestructionIndex,seed?:CityPart){
 const actor=seed?.actor??LANDMARK_ACTOR,all=cohort(city,actor).filter(p=>Boolean(p.harbour)===Boolean(seed?.harbour));let candidates=all,radius=0;
 // The earlier audited actor53 full mid-rise fits. For other source shells
 // retain a single vertical bay and adjacent genuine original components
 // from the actual struck source cell, never all skyscraper floors/skins.
 if(seed&&(actor!==LANDMARK_ACTOR||seed.harbour)){const center=seed.home;let selected:CityPart[]|undefined;
   for(const r of [12,10,8,6,4]){const near:CityPart[]=all.filter(c=>{const x=Math.max(0,c.box.min.x-center.x,center.x-c.box.max.x),z=Math.max(0,c.box.min.z-center.z,center.z-c.box.max.z);return x*x+z*z<=r*r&&(!seed.harbour||c.box.min.y<=center.y+5&&c.box.max.y>=center.y-14)});const n=near.reduce((sum,c)=>sum+c.proxies.reduce((s,m)=>s+(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0),0);if(near.length<=LANDMARK_SOURCE_LIMIT&&n<=LANDMARK_TRI_LIMIT&&near.includes(seed)){selected=near;radius=r;break}}
   if(!selected)return;candidates=selected;
 }
 const rows=new Map<string,SourceSurface>(),bounds=new T.Box3();let tris=0;
 if(candidates.length>LANDMARK_SOURCE_LIMIT)return;for(const c of candidates)bounds.union(c.box);
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),ab=new T.Vector3(),ac=new T.Vector3();
 for(const source of candidates){const coords:number[]=[];
   for(const m of source.proxies){m.updateWorldMatrix(true,false);const g=m.geometry,p=g.attributes.position,index=g.index;if(!p)continue;
     for(let i=0;i+2<(index?.count??p.count);i+=3){a.fromBufferAttribute(p,index?.getX(i)??i).applyMatrix4(m.matrixWorld);b.fromBufferAttribute(p,index?.getX(i+1)??i+1).applyMatrix4(m.matrixWorld);c.fromBufferAttribute(p,index?.getX(i+2)??i+2).applyMatrix4(m.matrixWorld);if(!Number.isFinite(a.x+a.y+a.z+b.x+b.y+b.z+c.x+c.y+c.z)||ab.subVectors(b,a).cross(ac.subVectors(c,a)).lengthSq()<1e-12)continue;if(m.matrixWorld.determinant()<0)coords.push(a.x,a.y,a.z,c.x,c.y,c.z,b.x,b.y,b.z);else coords.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z)}
   }
   const count=coords.length/9;if(!count)continue;tris+=count;if(tris>LANDMARK_TRI_LIMIT)return;
   const indices=Uint32Array.from({length:coords.length/3},(_,i)=>i);rows.set(source.id,{id:source.id,source,positions:Float32Array.from(coords),indices,triangles:count});
 }
 if(!rows.size)return;
 return {rows,triangles:tris,sourceCount:candidates.length,actorSourceCount:all.length,actor,radius,key:actor===LANDMARK_ACTOR&&!seed?.harbour?'actor53':('actor'+actor+' / '+seed?.id),seedId:seed?.id,bounds};
}

// Use only real original road, curb, sidewalk, gutter and ground mesh names;
// road paint and decorative props are deliberately excluded. Retain genuine
// triangles intersecting a bounded local slab; never synthesize a flat cap.
export function buildLandmarkGroundBank(city:CityDestructionIndex,surface:T.Object3D,region?:{actor:number;key:string;bounds:T.Box3}):SolverSurface&{sourceNames:string[]}|undefined{
 const bounds=region?region.bounds.clone():new T.Box3();if(!region)for(const c of city.parts)if(c.actor===LANDMARK_ACTOR&&!c.harbour)bounds.union(c.box);if(bounds.isEmpty())return;
 bounds.expandByScalar(12);bounds.min.y=-.55;bounds.max.y=1.6;
 const names=new Set<string>(),coords:number[]=[],a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),ab=new T.Vector3(),ac=new T.Vector3(),triangleBounds=new T.Box3(),worldBox=new T.Box3();
 for(const m of roadMeshes(surface)){
   if(!m.geometry?.attributes.position||m.userData.cityProxy)continue;
   const name=m.userData.sourceName;
   m.updateWorldMatrix(true,false);
   const g=m.geometry,p=g.attributes.position,index=g.index;if(!g.boundingBox)g.computeBoundingBox();if(!g.boundingBox||!worldBox.copy(g.boundingBox).applyMatrix4(m.matrixWorld).intersectsBox(bounds))continue;
   const reverse=m.matrixWorld.determinant()<0;
   for(let i=0;i+2<(index?.count??p.count);i+=3){a.fromBufferAttribute(p,index?.getX(i)??i).applyMatrix4(m.matrixWorld);b.fromBufferAttribute(p,index?.getX(i+1)??i+1).applyMatrix4(m.matrixWorld);c.fromBufferAttribute(p,index?.getX(i+2)??i+2).applyMatrix4(m.matrixWorld);
     triangleBounds.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);if(!triangleBounds.intersectsBox(bounds)||ab.subVectors(b,a).cross(ac.subVectors(c,a)).lengthSq()<1e-12)continue;
     if(coords.length/9>=LANDMARK_GROUND_TRI_LIMIT)return;if(reverse)coords.push(a.x,a.y,a.z,c.x,c.y,c.z,b.x,b.y,b.z);else coords.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);names.add(name);
   }
 }
 if(!coords.length)return;
 return {id:'Town10 '+(region?.key??'actor53')+' authored roadway',ground:true,positions:Float32Array.from(coords),indices:Uint32Array.from({length:coords.length/3},(_,i)=>i),triangles:coords.length/9,sourceNames:[...names]};
}
