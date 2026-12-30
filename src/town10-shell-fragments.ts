// Source-local surface subdivision of the authored Block14 housing shells.
// The CARLA glTF uses local Z-up; the imported placement transform supplies
// its actual scale, rotation and Y-up position. Keep one template per mesh
// geometry; the original draw/instance remains in place until the first loss.
import * as T from 'three';
import type {CityMeshPiece,CityPlacement} from './town10-city-destruction.ts';

type Vertex={p:number[];n:number[];uv:number[]};
type Range={key:string;start:number;count:number;geometry:T.BufferGeometry};
type Template={packed:T.BufferGeometry;cells:Range[];sourceArea:number;partitionArea:number;bytes:number;vertices:number};
type TemplateCache=Map<T.BufferGeometry,Template>;
export function shellFamily(name:string,level:number,actor?:number){
  if(level>=4&&/^(?:SM_(?:block14NY|ParkingRamp_|roof_cover|Skyscraper_04_Base_)|ProceduralBuilding_56_)/i.test(name))return 'heritage' as const;
  if(/^SM_(?:block14White(?:Top)?|block13NY_baseFloor)(?:_|$)/i.test(name))return 'white' as const;if(level>=2&&/^SM_block12NY_(?:Roof|Floor_0[12]|Base)(?:_v2)?(?:_|$)/i.test(name))return 'block12' as const;if(level>=3&&actor===94&&/^SM_(?:skyscraper_roof_V1|SSny1_mid_procV[123]|SSNy1_base_proc)(?:_|$)/i.test(name))return 'ny-tower' as const;return undefined}
const cellSize=3.8,eps=1e-8;
const triArea=(a:number[],b:number[],c:number[])=>Math.hypot((b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))*.5;
function cut(poly:Vertex[],axis:number,limit:number,lower:boolean){
  const result:Vertex[]=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],da=a.p[axis]-limit,db=b.p[axis]-limit,okA=lower?da>=-eps:da<=eps,okB=lower?db>=-eps:db<=eps;
    if(okA)result.push(a);
    if(okA!==okB&&Math.abs(da-db)>eps){const f=T.MathUtils.clamp(da/(da-db),0,1),mix=(u:number[],v:number[])=>u.map((x,j)=>x+(v[j]-x)*f);const p=mix(a.p,b.p);p[axis]=limit;result.push({p,n:mix(a.n,b.n),uv:mix(a.uv,b.uv)})}
  }
  return result;
}
function createTemplate(g:T.BufferGeometry):Template|undefined{
  const a=g.attributes;
  // Current licensed floor and podium variants contain precisely these three
  // attributes and one glTF primitive/material each. Reject anything different
  // rather than silently losing colors, extra UVs or material subgroups.
  if(!a.position||!a.normal||!a.uv||Object.keys(a).some(k=>!['position','normal','uv'].includes(k))||g.groups.length||g.morphAttributes.position?.length)return;
  const p=a.position,n=a.normal,u=a.uv,idx=g.index;
  if(p.itemSize!==3||n.itemSize!==3||u.itemSize!==2)return;
  const v=(i:number):Vertex=>({p:[p.getX(i),p.getY(i),p.getZ(i)],n:[n.getX(i),n.getY(i),n.getZ(i)],uv:[u.getX(i),u.getY(i)]});
  const cells=new Map<string,{p:number[];n:number[];uv:number[]}>();let sourceArea=0,partitionArea=0;
  const grid=(x:number)=>Math.floor(x/cellSize+.5);
  for(let t=0;t+2<(idx?.count??p.count);t+=3){
    const tri=[v(idx?idx.getX(t):t),v(idx?idx.getX(t+1):t+1),v(idx?idx.getX(t+2):t+2)];
    sourceArea+=triArea(tri[0].p,tri[1].p,tri[2].p);
    const [loX,hiX,loY,hiY]=[grid(Math.min(...tri.map(x=>x.p[0]))),grid(Math.max(...tri.map(x=>x.p[0]))),grid(Math.min(...tri.map(x=>x.p[1]))),grid(Math.max(...tri.map(x=>x.p[1])))];
    for(let x=loX;x<=hiX;x++)for(let y=loY;y<=hiY;y++){
      let poly=tri;
      for(const [axis,i] of [[0,x],[1,y]]){if(poly.length<3)break;poly=cut(poly,axis,(i-.5)*cellSize,true);if(poly.length>2)poly=cut(poly,axis,(i+.5)*cellSize,false)}
      for(let i=1;i+1<poly.length;i++){const area=triArea(poly[0].p,poly[i].p,poly[i+1].p);if(area<1e-10)continue;
        const key=x+':'+y;let data=cells.get(key);if(!data)cells.set(key,data={p:[],n:[],uv:[]});
        partitionArea+=area;for(const q of [poly[0],poly[i],poly[i+1]]){data.p.push(...q.p);data.n.push(...q.n);data.uv.push(...q.uv)}
      }
    }
  }
  // Strict area conservation catches coplanar seam duplication or missing
  // triangles; no extra faces are fabricated across the hollow interior.
  if(!cells.size||sourceArea<1e-5||Math.abs(partitionArea-sourceArea)/sourceArea>.00002)return;
  const vertices=[...cells.values()].reduce((s,c)=>s+c.p.length/3,0),positions=new Float32Array(vertices*3),normals=new Float32Array(vertices*3),uv=new Float32Array(vertices*2);
  const packed=new T.BufferGeometry(),ranges:Range[]=[];let start=0;
  packed.setAttribute('position',new T.BufferAttribute(positions,3));packed.setAttribute('normal',new T.BufferAttribute(normals,3));packed.setAttribute('uv',new T.BufferAttribute(uv,2));
  for(const [key,data] of [...cells.entries()].sort(([a],[b])=>a.localeCompare(b))){const count=data.p.length/3,end=start+count;
    positions.set(data.p,start*3);normals.set(data.n,start*3);uv.set(data.uv,start*2);
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(positions.subarray(start*3,end*3),3));
    geometry.setAttribute('normal',new T.BufferAttribute(normals.subarray(start*3,end*3),3));geometry.setAttribute('uv',new T.BufferAttribute(uv.subarray(start*2,end*2),2));
    geometry.computeBoundingBox();geometry.computeBoundingSphere();ranges.push({key,start,count,geometry});start=end;
  }
  let packedArea=0;for(let i=0;i+8<positions.length;i+=9)packedArea+=triArea(Array.from(positions.subarray(i,i+3)),Array.from(positions.subarray(i+3,i+6)),Array.from(positions.subarray(i+6,i+9)));if(Math.abs(packedArea-sourceArea)/sourceArea>.00002)return;packed.computeBoundingBox();packed.computeBoundingSphere();return {packed,cells:ranges,sourceArea,partitionArea:packedArea,bytes:positions.byteLength+normals.byteLength+uv.byteLength,vertices};
}
export type ShellCell={key:string;pieces:CityMeshPiece[];box:T.Box3;setReleased:(loose:boolean)=>void;sourceCellKeys?:string[];compoundBoxes?:T.Box3[]};
export type ShellPartition={cells:ShellCell[];original:CityPlacement;active:()=>number;remainderDraws:()=>number;unpoweredRoomDraws:()=>number};
export function splitHousingShell(p:CityPlacement,cache:TemplateCache,scene:T.Scene,level=1,actor?:number,remainderRoomMaterial?:(material:T.Material|T.Material[])=>T.Material|T.Material[]):ShellPartition|undefined{
  if(!shellFamily(p.name,level,actor))return;
  // All placement primitives must share the actual source-local coordinates.
  const ref=p.pieces[0].matrix,worldUp=new T.Vector3(0,0,1).transformDirection(ref);
  if(Math.abs(worldUp.y)<.999||p.pieces.some(q=>Array.isArray(q.mesh.material)||q.matrix.elements.some((x,j)=>Math.abs(x-ref.elements[j])>1e-5)||p.instance>=0&&!(q.mesh as T.InstancedMesh).isInstancedMesh||q.mesh.userData.repairedFacadeInterior))return;
  const templates:{source:CityMeshPiece;template:Template}[]=[];
  for(const q of p.pieces){let t=cache.get(q.mesh.geometry);if(!t){t=createTemplate(q.mesh.geometry);if(!t)return;cache.set(q.mesh.geometry,t)}templates.push({source:q,template:t})}
  const map=new Map<string,ShellCell>(),released=new Set<string>(),remain=new Map<CityMeshPiece,T.Mesh>();let originalVisible:boolean|undefined;
  const originalMatrices=p.pieces.flatMap(q=>{const m=q.mesh as T.InstancedMesh;if(!m.isInstancedMesh)return [];const matrix=new T.Matrix4();m.getMatrixAt(p.instance,matrix);return [{m,matrix}]});
  const zero=new T.Matrix4().makeScale(0,0,0);
  const setOriginal=(hide:boolean)=>{
    if(!originalMatrices.length){if(hide){originalVisible=p.node.visible;p.node.visible=false}else if(originalVisible!==undefined){p.node.visible=originalVisible;originalVisible=undefined};return}
    for(const {m,matrix} of originalMatrices){m.setMatrixAt(p.instance,hide?zero:matrix);m.instanceMatrix.addUpdateRange(p.instance*16,16);m.instanceMatrix.needsUpdate=true}
  };
  const updateRemainder=()=>{
    if(!released.size){
      for(const m of remain.values()){m.removeFromParent();m.geometry.dispose()}remain.clear();setOriginal(false);return;
    }
    for(const {source,template} of templates){let mesh=remain.get(source);
      if(!mesh){
        const geometry=new T.BufferGeometry();for(const key of ['position','normal','uv']){const a=template.packed.attributes[key] as T.BufferAttribute;geometry.setAttribute(key,new T.BufferAttribute(a.array,a.itemSize,a.normalized))}
        geometry.boundingBox=template.packed.boundingBox!.clone();geometry.boundingSphere=template.packed.boundingSphere!.clone();
        const data=template.vertices<65536?new Uint16Array(template.vertices):new Uint32Array(template.vertices);geometry.setIndex(new T.BufferAttribute(data,1).setUsage(T.DynamicDrawUsage));
        const selected=remainderRoomMaterial?.(source.mesh.material)??source.mesh.material;mesh=new T.Mesh(geometry,selected);mesh.userData.sourceRoomPowerLost=selected!==source.mesh.material;mesh.name='Town10 source shell remainder / '+p.name;mesh.userData.cityShellSource={node:p.node.uuid,instance:p.instance,primitive:source.mesh.uuid};mesh.matrixAutoUpdate=false;mesh.matrix.copy(source.matrix);mesh.castShadow=source.mesh.castShadow;mesh.receiveShadow=source.mesh.receiveShadow;
        scene.add(mesh);remain.set(source,mesh);
      }
      const index=mesh.geometry.index!,data=index.array as Uint16Array|Uint32Array;let offset=0;
      for(const c of template.cells)if(!released.has(c.key))for(let i=0;i<c.count;i++)data[offset++]=c.start+i;
      mesh.geometry.setDrawRange(0,offset);index.clearUpdateRanges();index.addUpdateRange(0,offset);index.needsUpdate=true;mesh.visible=offset>0;
    }
  };
  const setReleasedMany=(keys:string[],loose:boolean)=>{
    if(keys.every(key=>released.has(key)===loose))return;
    if(loose){if(!released.size)setOriginal(true);for(const key of keys)released.add(key)}
    else for(const key of keys)released.delete(key);
    updateRemainder();
  };
  const setReleased=(key:string,loose:boolean)=>setReleasedMany([key],loose);
  for(const {source,template} of templates)for(const r of template.cells){let cell=map.get(r.key);
    if(!cell){cell={key:r.key,pieces:[],box:new T.Box3(),setReleased:loose=>setReleased(r.key,loose)};map.set(r.key,cell)}
    const mesh=new T.Mesh(r.geometry,source.mesh.material);mesh.name=source.mesh.name;mesh.castShadow=source.mesh.castShadow;mesh.receiveShadow=source.mesh.receiveShadow;
    const bounds=r.geometry.boundingBox!.clone().applyMatrix4(source.matrix);cell.box.union(bounds);cell.pieces.push({mesh,matrix:source.matrix,bounds,sourceVisual:source.mesh});
  }
  // Entire footprint represented. Bound all detached cell spans so no open
  // shell is swapped for a 30m invisible solver box. Keep the original static
  // if the transform or source content violates the partition contract.
  const cells=[...map.values()];if(cells.length<2||cells.some(c=>{const b=c.box.getSize(new T.Vector3());return Math.max(b.x,b.z)>5.5||b.y>(level>=4?11:9)||b.length()<.025}))return;
  // Large original upper-building sections in ordinary Patrol. Keep the
  // lower strikeable bearing cells small and precise. Bundle *adjacent*
  // existing clipped source triangles; never synthesize a solid city box.
  // Separate hulls preserve the open core and real windows/recesses of
  // the parent chunk. Two-to-six original child cells become one body.
  const major=typeof location!=='undefined'&&new URLSearchParams(location.search).get('patrol')==='1'&&new URLSearchParams(location.search).get('majorCollapse')!=='0'&&p.bounds.min.y>=(actor===53?8.5:12.4)&&shellFamily(p.name,level,actor)!=='ny-tower';
  let result=cells;
  if(major){
    const bins=new Map<string,ShellCell[]>();for(const c of cells){const [x,y]=c.key.split(':').map(Number),key=Math.floor((x+1)/3)+':'+Math.floor((y+1)/3);let b=bins.get(key);if(!b)bins.set(key,b=[]);b.push(c)}
    result=[];
    for(const members of bins.values()){
      const remaining=new Map(members.map(c=>[c.key,c]));
      while(remaining.size){
        const first=remaining.values().next().value!;remaining.delete(first.key);
        const group=[first],bounds=first.box.clone();let cursor=0;
        // Breadth-first connected components; avoid joining disjoint roof
        // rings or arbitrary parallel facade strips.
        while(cursor<group.length&&group.length<6){
          const [x,y]=group[cursor++].key.split(':').map(Number);
          for(const key of [x+1+':'+y,x-1+':'+y,x+':'+(y+1),x+':'+(y-1)]){
            const neighbor=remaining.get(key);if(!neighbor||group.length>=6)continue;
            const union=bounds.clone().union(neighbor.box),size=union.getSize(new T.Vector3());
            if(Math.max(size.x,size.z)<=12.1&&size.y<=9){remaining.delete(key);group.push(neighbor);bounds.copy(union)}
          }
        }
        if(group.length<2){result.push(first);continue}
        const keys=group.map(c=>c.key).sort(),size=bounds.getSize(new T.Vector3());
        if(Math.max(size.x,size.z)<5.8){result.push(...group);continue}
        result.push({key:'section:'+keys.join('|'),box:bounds,pieces:group.flatMap(c=>c.pieces),sourceCellKeys:keys,compoundBoxes:group.map(c=>c.box.clone()),setReleased:loose=>setReleasedMany(keys,loose)});
      }
    }
  }
  return {cells:result,original:p,active:()=>released.size,remainderDraws:()=>remain.size,unpoweredRoomDraws:()=>[...remain.values()].filter(m=>m.visible&&m.userData.sourceRoomPowerLost===true).length};
}
export function shellTemplateStats(cache:TemplateCache){return {uniqueTemplates:cache.size,geometryBytes:[...cache.values()].reduce((s,t)=>s+t.bytes,0),largestAreaError:Math.max(0,...[...cache.values()].map(t=>Math.abs(t.sourceArea-t.partitionArea)/t.sourceArea)),templateTriangles:[...cache.values()].reduce((s,t)=>s+t.vertices/3,0)}}
