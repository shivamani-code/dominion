/** Source-triangle subset clearance for actual campaign ground homes.
 * Authenticated CARLA transforms and nearby static/ground source triangles,
 * no full city decode, no renderer. Dynamic traffic excluded (tested separately). */
import * as T from 'three';import R from '@dimforge/rapier3d-compat';import fs from 'node:fs';
import {CAMPAIGN_ACTS} from '../src/patrol-campaign.ts';
import {PATROL_ENEMY_DIMENSIONS} from '../src/patrol-enemy-art.ts';
const base='public/assets/environment-town10/',doc=JSON.parse(fs.readFileSync(base+'town10-v6.gltf','utf8')),fd=fs.openSync(base+doc.buffers[0].uri,'r');
const v=(...a)=>new T.Vector3(...a),types={5121:[Uint8Array,1],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]},sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function attr(id){const a=doc.accessors[id],b=doc.bufferViews[a.bufferView],[C,w]=types[a.componentType],n=sizes[a.type],stride=b.byteStride??w*n;const data=Buffer.alloc((a.count-1)*stride+w*n);fs.readSync(fd,data,0,data.length,(a.byteOffset??0)+(b.byteOffset??0));const out=new C(a.count*n);for(let i=0;i<a.count;i++)for(let j=0;j<n;j++){const k=i*stride+j*w;out[i*n+j]=a.componentType===5126?data.readFloatLE(k):a.componentType===5125?data.readUInt32LE(k):a.componentType===5123?data.readUInt16LE(k):data.readUInt8(k)}return new T.BufferAttribute(out,n)}
const homes=CAMPAIGN_ACTS.slice(1).flatMap((a,j)=>a.waves.flatMap((w,k)=>w.map((u,i)=>({...u,act:j+2,wave:k+1,unit:i})).filter(u=>PATROL_ENEMY_DIMENSIONS[u.kind??'drone'].ground)));
const regions=homes.map(u=>{const d=PATROL_ENEMY_DIMENSIONS[u.kind],r=d.radius+1.2;return new T.Box3(v(u.home[0]-r,-.8,u.home[2]-r),v(u.home[0]+r,d.height+1,u.home[2]+r))});
const stage=new T.Matrix4().compose(v(-22.5,0,-26.967),new T.Quaternion().fromArray(doc.nodes[0].rotation),v(1,1,1));
const good=/Town10HD_(?:Road_(?:Road|Curb|Gutter|Sidewalk|Marking)|Terrain_Ground)|SM_.*(?:Building|wall|roof|floor|skyscraper|museum|base|station|facade|block|corner|door|column|hotel|bridge|platform|parapet|fence|stairs|ramp|sidewalk|curb|gutter|terrain|Bench|TrashCan|StreetBench|ParkingBarrier|BusStop|Pergola|Bollard|StreetLight|TrafficLight|TrafficSign|Chair|Table|PlantPot|Cart|Dumpster|MailBox|ParkingBike|Vespa|ShoppinCart|Car_prop|Mustang_prop|MiniCooperS|SeatLeon|TreeTrunk)/i;
const porous=/leaf|leaves|grass|foliage|bush|plantfoliage|decal|billboard|letter/i;
await R.init();const world=new R.World({x:0,y:0,z:0}),names=new Map(),q=new T.Quaternion(),a=v(),b=v(),c=v(),tb=new T.Box3();let tris=0,colliders=0;
for(const node of doc.nodes){
 if(node.mesh==null||!good.test(node.name??'')||porous.test(node.name?.replace(/^SOURCE_FOLIAGE_/,'')??''))continue;
 const local=new T.Matrix4().compose(v(...(node.translation??[0,0,0])),new T.Quaternion(...(node.rotation??[0,0,0,1])),v(...(node.scale??[1,1,1]))).premultiply(stage);
 const ext=node.extensions?.EXT_mesh_gpu_instancing?.attributes,tr=ext?attr(ext.TRANSLATION):null,ro=ext?attr(ext.ROTATION):null,sc=ext?attr(ext.SCALE):null;
 for(const p of doc.meshes[node.mesh].primitives){const acc=doc.accessors[p.attributes.POSITION];if(!acc?.min||!acc?.max)continue;const box=new T.Box3(v(...acc.min),v(...acc.max));let pos,idx;
  for(let j=0;j<(tr?.count??1);j++){
    const matrix=ext?local.clone().multiply(new T.Matrix4().compose(v().fromBufferAttribute(tr,j),q.fromArray(ro.array,j*4),v().fromBufferAttribute(sc,j))):local;
    const w=box.clone().applyMatrix4(matrix),near=regions.filter(r=>r.intersectsBox(w));if(!near.length)continue;
    pos??=attr(p.attributes.POSITION);idx??=attr(p.indices);const P=[];
    for(let t=0;t<idx.count;t+=3){
      a.fromBufferAttribute(pos,idx.getX(t)).applyMatrix4(matrix);b.fromBufferAttribute(pos,idx.getX(t+1)).applyMatrix4(matrix);c.fromBufferAttribute(pos,idx.getX(t+2)).applyMatrix4(matrix);tb.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
      if(!near.some(r=>r.intersectsBox(tb)))continue;P.push(...a.toArray(),...b.toArray(),...c.toArray());
    }
    if(!P.length)continue;
    const I=Uint32Array.from({length:P.length/3},(_,i)=>i),col=world.createCollider(R.ColliderDesc.trimesh(Float32Array.from(P),I,R.TriMeshFlags.FIX_INTERNAL_EDGES|R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES));names.set(col.handle,node.name);tris+=I.length/3;colliders++;
  }
 }
}
fs.closeSync(fd);world.step();const rows=[];
for(const u of homes){
 const [x,,z]=u.home,d=PATROL_ENEMY_DIMENSIONS[u.kind],points=[];const down={x:0,y:-1,z:0};
 for(const [dx,dz] of [[0,0],[d.radius,0],[-d.radius,0],[0,d.radius],[0,-d.radius],[d.radius*.7,d.radius*.7],[-d.radius*.7,d.radius*.7],[d.radius*.7,-d.radius*.7],[-d.radius*.7,-d.radius*.7]]){
  const q=world.castRayAndGetNormal(new R.Ray({x:x+dx,y:1.6,z:z+dz},down),2.6,true);points.push(q?{y:1.6-q.timeOfImpact,normal:q.normal.y,source:names.get(q.collider.handle)}:null);
 }
 const y=points[0]?.y??0,h=d.half,shape=new R.Cuboid(h[0],h[1]-.04,h[2]),pos={x,y:y+h[1]+.045,z},rot={x:0,y:0,z:0,w:1};
 const obstruction=world.intersectionWithShape(pos,rot,shape);
 const path=[];
 for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
  const hit=world.castShape(pos,rot,{x:dx,y:0,z:dz},shape,0,.65,true);path.push(hit?{distance:hit.time_of_impact,source:names.get(hit.collider.handle)}:null);
 }
 const good=points.every(p=>p&&Math.abs(p.y)<.28&&p.normal>.65);
 rows.push({act:u.act,wave:u.wave,unit:u.unit,kind:u.kind,home:u.home,centerY:y,support:good,heights:points.map(p=>p?.y??null),sources:[...new Set(points.filter(Boolean).map(p=>p.source))],clear:!obstruction,obstruction:obstruction?names.get(obstruction.handle):null,paths:path});
}
world.free();const dir='docs/qa-town10-world/rebuild-major-collapse';fs.mkdirSync(dir,{recursive:true});const report={rows,triangles:tris,colliders,scope:'actual authored static subset; no dynamic traffic; no full map movement claims',rssMiB:Math.round(process.memoryUsage().rss/1048576)};fs.writeFileSync(dir+'/campaign-later-ground-source-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
if(rows.some(r=>!r.support||!r.clear))process.exitCode=1;