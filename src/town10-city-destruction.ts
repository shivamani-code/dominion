import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {CITY_ACTORS,CITY_ACTOR_COUNT} from './town10-city-actors.ts';
import {splitHousingShell,shellTemplateStats,shellFamily,type ShellPartition,type ShellCell} from './town10-shell-fragments.ts';
import {createDetachedRoomMaterialCache} from './town10-detached-room.ts';
export interface CityMeshPiece {mesh:T.Mesh;matrix:T.Matrix4;bounds:T.Box3;sourceVisual?:T.Mesh}
export interface CityPlacement {node:T.Object3D;name:string;instance:number;pieces:CityMeshPiece[];bounds:T.Box3;distance:number}
export interface CityPart {harbour?:boolean;kind:'architecture'|'fixture';id:string;actor:number;name:string;box:T.Box3;home:T.Vector3;source:CityPlacement;loose:boolean;supports:CityPart[];above:CityPart[];replica:()=>T.Object3D;show:(released:boolean)=>void;proxies:T.Mesh[];tile:string;last:number;shellCell?:string;shellFamily?:'white'|'block12'|'ny-tower'|'heritage';sourceCellKeys?:string[];compoundBoxes?:T.Box3[];minimumSupports?:number}
export function createCityDestructionIndex(slots:Map<T.Object3D,Map<number,number>>, associations:Map<T.Object3D,number>,all:CityPlacement[],reserved:Set<string>,shellScene?:T.Scene,extendedShells=1) {
 const parts:CityPart[]=[],byPiece=new Map<CityMeshPiece,CityPart>(),grids=new Map<string,CityPart[]>(),seen=new Set<number>(),covered=new Set<number>(),notEligible=new Set<number>(),acceptedByActor=new Map<number,number>(),tileRoots=new Map<string,T.Group>(),dirty=new Set<string>();
 const detachedRoomMaterials=createDetachedRoomMaterialCache();
 // Only the audited actor53 damaged source floor placement loses its actual
 // room-plane illumination. No neighbor source material is mutated.
 const roomPowerLoss=typeof location!=='undefined'&&new URLSearchParams(location.search).get('roomPowerLoss')==='1';
 const shellTemplates=new Map(),shellSources=new Map<CityPlacement,ShellPartition>(),roomPowerShells=new Set<ShellPartition>();let shellCells=0,shellPlacements=0;const shellActors=new Set<number>();
 const excluded:Record<number,{name:string;size:number[];at:number[]}[]>={};const s=new T.Vector3();let candidates=0,legacyOverlaps=0,largeOrOpen=0;
 const h=(x:number,z:number)=>Math.floor(x/14)+':'+Math.floor(z/14);
 function occupied(b:T.Box3,op:(k:string)=>void){for(let x=Math.floor(b.min.x/14);x<=Math.floor(b.max.x/14);x++)for(let z=Math.floor(b.min.z/14);z<=Math.floor(b.max.z/14);z++)op(x+':'+z)}
 const add=(p:CityPlacement,actor:number,cell?:ShellCell)=>{
   const kind=/AirConditioner|\bAC_|Chair|Table|Ladder|Mannequin|Advertise|PlantPot|machineGate|antenna|trashcan|awning|walllight|lamp|letter|screen|cable|banner|blind|shutter|decor|satellite/i.test(p.name)?'fixture' as const:'architecture' as const;
   const home=p.bounds.getCenter(new T.Vector3()),tile=h(home.x,home.z),id='town10:'+actor+':'+associations.get(p.node)+':'+p.instance+(cell?':cell:'+cell.key:'');
   const originals=cell?[]:p.pieces.flatMap(k=>{const m=k.mesh as T.InstancedMesh;if(!m.isInstancedMesh)return [];const mat=new T.Matrix4();m.getMatrixAt(p.instance,mat);return [{m,mat}]});
   let released=false;const orig=p.node.visible,hide=new T.Matrix4().makeScale(0,0,0);const c:CityPart={kind,id,actor,name:p.name,box:p.bounds,home,source:p,loose:false,supports:[],above:[],tile,proxies:[],last:0,shellCell:cell?.key,sourceCellKeys:cell?.sourceCellKeys,compoundBoxes:cell?.compoundBoxes,shellFamily:cell?shellFamily(p.name,extendedShells,actor):undefined,
     replica(){
       const r=new T.Group();r.name=p.name+' / building '+actor+' / '+id;r.userData.cityReplicaId=id;r.visible=false;
       const emit=(q:CityMeshPiece,geometry:T.BufferGeometry,owned=false)=>{
         const visual=q.sourceVisual??q.mesh,material=cell?detachedRoomMaterials.forSource(visual.material):visual.material,m=new T.Mesh(geometry,material);
         m.matrixAutoUpdate=false;m.matrix.copy(q.matrix);m.castShadow=visual.castShadow;m.receiveShadow=true;m.userData.ownedMacroGeometry=owned;r.add(m);
       };
       if(cell?.compoundBoxes){
         // Actual contiguous original child cells share source-local
         // transforms. Combine those triangle/UV buffers per source material
         // to keep one draw per original primitive, not six duplicated draws.
         const groups=new Map<T.Mesh,CityMeshPiece[]>();
         for(const q of p.pieces){const visual=q.sourceVisual??q.mesh;let g=groups.get(visual);if(!g)groups.set(visual,g=[]);g.push(q)}
         for(const group of groups.values()){
           const same=group.every(q=>q.matrix.elements.every((x,i)=>Math.abs(group[0].matrix.elements[i]-x)<1e-5));
           const combined=group.length>1&&same?mergeGeometries(group.map(q=>q.mesh.geometry),false):null;
           if(combined)emit(group[0],combined,true);else group.forEach(q=>emit(q,q.mesh.geometry));
         }
       }else p.pieces.forEach(q=>emit(q,q.mesh.geometry));
       return r;
     },
     show(loose){if(loose===released)return;released=loose;c.loose=loose;if(cell)cell.setReleased(loose);else if(!originals.length)p.node.visible=orig&&!loose;else for(const {m,mat} of originals){m.setMatrixAt(p.instance,loose?hide:mat);m.instanceMatrix.addUpdateRange(p.instance*16,16);m.instanceMatrix.needsUpdate=true}for(const m of c.proxies)m.userData.cityReleased=loose;dirty.add(tile)}
   };parts.push(c);covered.add(actor);acceptedByActor.set(actor,1+(acceptedByActor.get(actor)??0));for(const q of p.pieces)byPiece.set(q,c);occupied(c.box,k=>{let xs=grids.get(k);if(!xs)grids.set(k,xs=[]);xs.push(c)});
 };
 for(const p of all){const actor=slots.get(p.node)?.get(p.instance);if(actor===undefined)continue;
   // Bounding envelope matches authored walkable land, not the distant nonplayable skyline. Roads/trees/repair templates have no eligible child-actor tag.
   if(p.bounds.max.x< -174.12||p.bounds.min.x>151.28||p.bounds.max.z< -177.94||p.bounds.min.z>167.16)continue;
   seen.add(actor);candidates++;if(reserved.has(p.node.uuid+':'+p.instance)){legacyOverlaps++;continue}
   p.bounds.getSize(s);const horiz=[s.x,s.z].sort((a,b)=>a-b);
   // A complete shell, roof ring or courtyard is never released as a single block. Only bounded panels, facade modules and attached trims.
   if(extendedShells>=4&&shellFamily(p.name,extendedShells,actor)==='heritage'||horiz[1]>16.5||s.y>9.0||horiz[0]>6.4||horiz[1]<.36||s.y<.18||p.pieces.some(x=>x.mesh.geometry.morphAttributes.position?.length)){const shell=shellScene?splitHousingShell(p,shellTemplates,shellScene,extendedShells,actor,roomPowerLoss&&actor===53?detachedRoomMaterials.forSource:undefined):undefined;if(shell){shellSources.set(p,shell);if(roomPowerLoss&&actor===53)roomPowerShells.add(shell);shellPlacements++;shellActors.add(actor);shellCells+=shell.cells.reduce((n,c)=>n+(c.sourceCellKeys?.length??1),0);for(const cell of shell.cells)add({...p,bounds:cell.box,pieces:cell.pieces},actor,cell);continue}(excluded[actor]??=[]).push({name:p.name,size:s.toArray(),at:p.bounds.getCenter(new T.Vector3()).toArray()});notEligible.add(actor);largeOrOpen++;continue}
   if(/(?:^|_)(?:bush|grass|plantfoliage|tree|ivy|vines?|leaves)(?:_|\d|$)/i.test(p.name)){notEligible.add(actor);largeOrOpen++;continue}
   add(p,actor);
 }
 let serial=0;function near(v:T.Vector3,r:number){const visit=++serial,res:CityPart[]=[];for(let x=Math.floor((v.x-r)/14);x<=Math.floor((v.x+r)/14);x++)for(let z=Math.floor((v.z-r)/14);z<=Math.floor((v.z+r)/14);z++)for(const c of grids.get(x+':'+z)??[])if(c.last!==visit){c.last=visit;if(c.box.distanceToPoint(v)<=r)res.push(c)}return res}
 // Exact source shell aim. The coarse walk/capsule trimesh remains bounded,
 // but a projectile must NEVER target a hidden shell behind a visible one.
 // Traverse only the actual X/Z tiles crossed by the ray, then order local
 // candidate AABBs by entry distance. Intersect ORIGINAL clipped triangles
 // in each cell's shared local geometry, respecting material face winding.
 // No resident solver objects and no whole-city scan per frame.
 const inverses=new Map<T.Matrix4,T.Matrix4>();
 function inverse(matrix:T.Matrix4){let m=inverses.get(matrix);if(!m)inverses.set(matrix,m=matrix.clone().invert());return m}
 let lastRayCells=0,lastRayTriangles=0,exactRayCalls=0;
 const raycastShell=(start:T.Vector3,dir:T.Vector3,limit:number)=>{
   if(!shellSources.size||!(limit>0)||!Number.isFinite(limit))return undefined;
   const magnitude=dir.length();if(magnitude<1e-9)return undefined;
   const ray=new T.Ray(start,dir.clone().multiplyScalar(1/magnitude)),range=limit*magnitude,visit=++serial,enter=new T.Vector3(),candidates:{c:CityPart;distance:number}[]=[];
   let ix=Math.floor(start.x/14),iz=Math.floor(start.z/14),distance=0;
   const dx=ray.direction.x,dz=ray.direction.z,sx=Math.sign(dx),sz=Math.sign(dz),stepX=sx?14/Math.abs(dx):Infinity,stepZ=sz?14/Math.abs(dz):Infinity;
   let tx=sx?((ix+(sx>0?1:0))*14-start.x)/dx:Infinity,tz=sz?((iz+(sz>0?1:0))*14-start.z)/dz:Infinity;
   while(distance<=range){
     for(const c of grids.get(ix+':'+iz)??[]){if(c.last===visit)continue;c.last=visit;if(!c.shellCell||c.loose)continue;
       if(c.box.containsPoint(start))candidates.push({c,distance:0});
       else if(ray.intersectBox(c.box,enter)){const d=enter.distanceTo(start);if(d<=range)candidates.push({c,distance:d});}
     }
     if(tx===Infinity&&tz===Infinity)break;
     if(tx<=tz){distance=tx;ix+=sx;tx+=stepX}else{distance=tz;iz+=sz;tz+=stepZ}
   }
   candidates.sort((a,b)=>a.distance-b.distance);let closest=range,answer:CityPart|undefined;lastRayCells=0;lastRayTriangles=0;exactRayCalls++;
   const localRay=new T.Ray(),v0=new T.Vector3(),v1=new T.Vector3(),v2=new T.Vector3(),contact=new T.Vector3();
   for(const entry of candidates){if(entry.distance>closest+1e-5)break;lastRayCells++;
     for(const q of entry.c.source.pieces){const g=q.mesh.geometry,position=g.attributes.position,indices=g.index;if(!position)continue;
       // Each primitive can be rejected by its own smaller actual bounds.
       if(!q.bounds.containsPoint(start)&&(!ray.intersectBox(q.bounds,enter)||enter.distanceTo(start)>closest+1e-5))continue;
       localRay.copy(ray).applyMatrix4(inverse(q.matrix));
       const mat=q.sourceVisual?.material??q.mesh.material,side=Array.isArray(mat)?T.FrontSide:mat.side;
       for(let i=0;i+2<(indices?.count??position.count);i+=3){
         v0.fromBufferAttribute(position,indices?indices.getX(i):i);v1.fromBufferAttribute(position,indices?indices.getX(i+1):i+1);v2.fromBufferAttribute(position,indices?indices.getX(i+2):i+2);lastRayTriangles++;
         if(!(side===T.BackSide?localRay.intersectTriangle(v2,v1,v0,true,contact):localRay.intersectTriangle(v0,v1,v2,side!==T.DoubleSide,contact)))continue;
         const d=contact.applyMatrix4(q.matrix).distanceTo(start);
         if(d<closest+1e-6){closest=d;answer=entry.c}
       }
     }
   }
   return answer?{distance:closest/magnitude,part:answer}:undefined;
 };
 // Precision casts use actual source-face distance, never an enclosing cell's
 // void or window hole. This is event-local, not a second per-frame query.
 const shellSurfaceDistance=(c:CityPart,pos:T.Vector3,budget:number)=>{
   if(!c.shellCell)return c.box.distanceToPoint(pos);
   let nearest=budget+1e-4;const a=new T.Vector3(),b=new T.Vector3(),d=new T.Vector3(),point=new T.Vector3(),triangle=new T.Triangle();
   for(const q of c.source.pieces){if(q.bounds.distanceToPoint(pos)>nearest)continue;const g=q.mesh.geometry,p=g.attributes.position,index=g.index;if(!p)continue;
     for(let i=0;i+2<(index?.count??p.count);i+=3){a.fromBufferAttribute(p,index?index.getX(i):i).applyMatrix4(q.matrix);b.fromBufferAttribute(p,index?index.getX(i+1):i+1).applyMatrix4(q.matrix);d.fromBufferAttribute(p,index?index.getX(i+2):i+2).applyMatrix4(q.matrix);triangle.set(a,b,d).closestPointToPoint(pos,point);nearest=Math.min(nearest,point.distanceTo(pos));if(nearest<.0001)return nearest}
   }return nearest;
 };
 // True surface-to-surface bearing: same original actor, horizontal overlap, adjoining floor heights. No inter-building propagation or radial shortcut.
 let links=0;
 const overlap=(a:T.Box3,b:T.Box3)=>{
   if(Math.abs(b.max.y-a.min.y)>.49||Math.max(a.min.x,b.min.x)>Math.min(a.max.x,b.max.x)+.08||Math.max(a.min.z,b.min.z)>Math.min(a.max.z,b.max.z)+.08)return 0;
   const ax=Math.max(.045,Math.min(a.max.x,b.max.x)-Math.max(a.min.x,b.min.x)),az=Math.max(.045,Math.min(a.max.z,b.max.z)-Math.max(a.min.z,b.min.z)),w=ax*az;
   return w/Math.max(.02,Math.min((a.max.x-a.min.x)*(a.max.z-a.min.z),(b.max.x-b.min.x)*(b.max.z-b.min.z)))>=.18?w:0;
 };
 for(const c of parts){
   const a=c.box,bc=c.home,cs=a.getSize(s),base=a.min.y,found:{p:CityPart;w:number}[]=[];
   for(const p of near(new T.Vector3(bc.x,base,bc.z),Math.min(c.compoundBoxes?16:10,cs.length()*.5+1))){if(c===p||p.kind!=='architecture'||p.actor!==c.actor||p.home.y>bc.y-.45)continue;
     // Compound upper sections use bearing overlap of their original
     // constituent cells, not their broad enclosing footprint/void.
     let w=0;for(const ab of c.compoundBoxes??[a])for(const bb of p.compoundBoxes??[p.box])w+=overlap(ab,bb);
     if(w>0)found.push({p,w});
   }
   found.sort((a,b)=>b.w-a.w);
   for(const f of found.slice(0,c.compoundBoxes?8:4)){if(f.w<found[0].w*.18)continue;c.supports.push(f.p);f.p.above.push(c);links++}
   if(c.compoundBoxes&&c.supports.length)c.minimumSupports=Math.max(1,Math.ceil(c.supports.length*.60));
 }
 // Authored planar roof slabs often have no vertical AABB bearing because
 // their source roof rim sits in adjacent cells. For roof-only components,
 // connect real shared perimeter edges to already bearing-supported source
 // sections of the SAME placement. No link to a different building or
 // disconnected geometry. Propagate outward from bearings without cycles.
 const roofEdge=(a:T.Box3,b:T.Box3)=>{
   if(Math.abs(a.max.y-b.max.y)>.32)return 0;
   const x=Math.min(a.max.x,b.max.x)-Math.max(a.min.x,b.min.x),z=Math.min(a.max.z,b.max.z)-Math.max(a.min.z,b.min.z);
   const meetX=Math.min(Math.abs(a.min.x-b.max.x),Math.abs(a.max.x-b.min.x))<.11;
   const meetZ=Math.min(Math.abs(a.min.z-b.max.z),Math.abs(a.max.z-b.min.z))<.11;
   return Math.max(meetX&&z>.18?z:0,meetZ&&x>.18?x:0);
 };
 for(let pass=0;pass<3;pass++){
   const pending: {c:CityPart;bearing:CityPart[]}[]=[];
   for(const c of parts){
     if(!c.compoundBoxes||c.supports.length||!/(?:Roof|Top)/i.test(c.name))continue;
     const candidates:{p:CityPart;w:number}[]=[];
     for(const p of near(c.home,18)){if(p===c||p.actor!==c.actor||p.source.node!==c.source.node||p.source.instance!==c.source.instance||!p.supports.length)continue;
       let w=0;for(const a of c.compoundBoxes)for(const b of p.compoundBoxes??[p.box])w+=roofEdge(a,b);if(w>.18)candidates.push({p,w});
     }
     candidates.sort((a,b)=>b.w-a.w);
     if(candidates.length)pending.push({c,bearing:candidates.slice(0,4).map(v=>v.p)});
   }
   if(!pending.length)break;
   for(const {c,bearing} of pending){for(const p of bearing){c.supports.push(p);p.above.push(c);links++}c.minimumSupports=Math.max(1,Math.ceil(c.supports.length*.60))}
 }
 const register=(piece:CityMeshPiece,m:T.Mesh)=>{const c=byPiece.get(piece);if(!c)return false;c.proxies.push(m);m.userData.cityProxy=true;m.userData.cityReleased=false;m.userData.cityIntact=()=>!c.loose;
   let g=tileRoots.get(c.tile);if(!g){g=new T.Group();g.name='Town10 removable source tile '+c.tile;tileRoots.set(c.tile,g)}g.add(m);return true};
 const candidateNodes=new Set(parts.filter(p=>p.source.instance<0).map(p=>p.source.node));
 // Only where the normal CPU nav reduction retained zero triangles: keep up to twelve highest-area triangles
 // from the actual source, not a filled bounding proxy. The added triangles share exactly the render transform.
 const fillMissing=(mat:T.Material)=>{let n=0;const a=new T.Vector3(),b=new T.Vector3(),d=new T.Vector3();
   for(const c of parts){if(c.proxies.length)continue;const best:{q:CityMeshPiece;ids:number[];area:number}[]=[];
   for(const q of c.source.pieces){const g=q.mesh.geometry,pos=g.attributes.position,idx=g.index;if(!pos)continue;
     for(let j=0;j+2<(idx?.count??pos.count);j+=3){const ids=idx?[idx.getX(j),idx.getX(j+1),idx.getX(j+2)]:[j,j+1,j+2];a.fromBufferAttribute(pos,ids[0]).applyMatrix4(q.matrix);b.fromBufferAttribute(pos,ids[1]).applyMatrix4(q.matrix);d.fromBufferAttribute(pos,ids[2]).applyMatrix4(q.matrix);const area=b.sub(a).cross(d.sub(a)).lengthSq();
       if(area<1e-8||best.length===12&&area<=best[11].area)continue;best.push({q,ids,area});best.sort((x,y)=>y.area-x.area);if(best.length>12)best.pop()}}
   for(const q of c.source.pieces){const abc=best.filter(o=>o.q===q);if(!abc.length)continue;const g=new T.BufferGeometry(),coords:number[]=[];const pos=q.mesh.geometry.attributes.position;for(const t of abc)for(const i of t.ids){coords.push(pos.getX(i),pos.getY(i),pos.getZ(i))}
      g.setAttribute('position',new T.Float32BufferAttribute(coords,3));const m=new T.Mesh(g,mat);m.matrixAutoUpdate=false;m.matrix.copy(q.matrix);m.matrixWorld.copy(q.matrix);m.userData.sourceName=q.mesh.name;m.userData.sourceMaterial=(Array.isArray(q.mesh.material)?q.mesh.material.map(x=>x.name).join(' '):q.mesh.material.name);register(q,m);n+=abc.length}
   }return n};
 // The new kit owns compact tile draws. Only detached members become
 // individual render objects. They share the same collision invalidation,
 // blast query, environmental damage, restoration and debris path as V6.
 const extend=(x:{id:string;actor:number;box:T.Box3;mesh:T.Mesh;name:string;fixture:boolean;replica:()=>T.Object3D;release:(loose:boolean)=>void})=>{
   const {id,actor,box,mesh,name,replica}=x;
   const home=box.getCenter(new T.Vector3()),tile='port/'+h(home.x,home.z);
   const piece={mesh,matrix:mesh.matrix,bounds:box};
   const source={node:mesh,instance:-1,name,pieces:[piece],bounds:box,distance:Math.hypot(home.x,home.z)};
   const c:CityPart={kind:x.fixture?'fixture':'architecture',id,actor,name,home,source,box,replica,harbour:true,
     loose:false,proxies:[],supports:[],above:[],tile,last:0,
     show(loose){if(c.loose===loose)return;x.release(loose);c.loose=loose;mesh.userData.cityReleased=loose;dirty.add(tile)}
   };
   parts.push(c);byPiece.set(piece,c);register(piece,mesh);
   occupied(box,k=>{let xs=grids.get(k);if(!xs)grids.set(k,xs=[]);xs.push(c)});
   covered.add(actor);acceptedByActor.set(actor,(acceptedByActor.get(actor)??0)+1);
   return c;
 };
 const bear=(part:CityPart,supports:CityPart[],minimum:number)=>{
   for(const other of new Set(supports)){
     if(!other||part===other)throw Error('Invalid support for '+part.id);
     part.supports.push(other);other.above.push(part);links++;
   }
   part.minimumSupports=Math.max(1,Math.min(part.supports.length,minimum));
 };
 const roomPowerStats=()=>({enabled:roomPowerLoss,trackedPlacements:roomPowerShells.size,activePlacements:[...roomPowerShells].filter(p=>p.unpoweredRoomDraws()>0).length,activeRoomDraws:[...roomPowerShells].reduce((n,p)=>n+p.unpoweredRoomDraws(),0)});
 return {extend,bear,excluded,parts,near,shellSources,roomPowerStats,raycastShell,shellSurfaceDistance,detachedRoomVariantCount:detachedRoomMaterials.count,disposeDetachedRoomMaterials:detachedRoomMaterials.dispose,exactAimStats:()=>({exactRayCalls,lastRayCells,lastRayTriangles}),register,fillMissing,tileRoots,dirty,candidateNodes,byPiece,stats:()=>({sourceCityActors:CITY_ACTOR_COUNT,insideLandActors:seen.size,insideLandChildModules:candidates,eligibleActors:covered.size,eligibleModules:parts.length,sourceModulesEquivalent:parts.reduce((n,p)=>n+(p.sourceCellKeys?.length??1),0),coherentSections:parts.filter(p=>p.compoundBoxes).length,coherentSectionActors:[...new Set(parts.filter(p=>p.compoundBoxes).map(p=>p.actor))],architectureModules:parts.filter(c=>c.kind==='architecture').length,attachedFixtures:parts.filter(c=>c.kind==='fixture').length,architectureActors:new Set(parts.filter(c=>c.kind==='architecture').map(c=>c.actor)).size,legacyOverlaps,staticLargeOrOpen:largeOrOpen,shellCells,shellPlacements,extendedShells,whiteShellCells:parts.filter(c=>c.shellFamily==='white').length,block12ShellCells:parts.filter(c=>c.shellFamily==='block12').length,block12Actors:[...new Set(parts.filter(c=>c.shellFamily==='block12').map(c=>c.actor))],nyTowerCells:parts.filter(c=>c.shellFamily==='ny-tower').length,nyTowerActors:[...new Set(parts.filter(c=>c.shellFamily==='ny-tower').map(c=>c.actor))],shellActors:[...shellActors].sort((a,b)=>a-b),shellTemplates:shellTemplateStats(shellTemplates),detachedRoomMaterialVariants:detachedRoomMaterials.count(),activeShellSources:[...shellSources.values()].filter(s=>s.active()>0).length,shellRemainderDraws:[...shellSources.values()].reduce((s,p)=>s+p.remainderDraws(),0),roomPowerLoss,unpoweredRetainedRoomDraws:roomPowerStats().activeRoomDraws,unpoweredRetainedPlacements:roomPowerStats().activePlacements,supportLinks:links,sourceCollisionTiles:tileRoots.size,collidableModules:parts.reduce((n,c)=>n+Number(!!c.proxies.length),0),actorCounts:Object.fromEntries(acceptedByActor)})};
}
export type CityDestructionIndex=ReturnType<typeof createCityDestructionIndex>;
export function sourceCitySlots(stage:T.Object3D,ids:Map<T.Object3D,number>){const map=new Map<T.Object3D,Map<number,number>>();for(const n of stage.children){const i=ids.get(n);if(i!==undefined&&CITY_ACTORS[i])map.set(n,new Map(CITY_ACTORS[i].map(([k,a])=>[k,a])))}return map}


