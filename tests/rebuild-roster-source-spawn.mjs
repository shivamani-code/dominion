/** CPU-only true V6 source triangle placement audit. Regions around the
 * authored campaign ground homes, same source transforms as runtime.
 * Not a claim about full live city/dynamic traffic or rendered output. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {freemem} from 'node:os';
import {Scene,Group,Mesh,Box3,Matrix4,Quaternion,Vector3,BufferGeometry,BufferAttribute,Texture} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createMapNavigation} from '../src/player-navigation.ts';
import {createAirspace,PATROL_ROSTER} from '../src/patrol-interceptors.ts';
import {CAMPAIGN_ACTS} from '../src/patrol-campaign.ts';
import {preparePatrolEnemyArt} from '../src/patrol-enemy-art.ts';
const V=Vector3,v=(...x)=>new V(...x);
if(freemem()<1.9*1024**3)throw new Error('Memory guard; no source decode started.');
const j=JSON.parse(await readFile(new URL('../public/assets/environment-town10/town10-v6.gltf',import.meta.url),'utf8'));
const b=await readFile(new URL('../public/assets/environment-town10/town10-v5.bin',import.meta.url));
const groundHomes=CAMPAIGN_ACTS.flatMap(a=>a.waves.flatMap(w=>w.filter(u=>PATROL_ROSTER[u.kind].ground).map(u=>u.home)));
const world=new Group(),positions=new Map(),indices=new Map();
const nodeTransform=n=>n.matrix?new Matrix4().fromArray(n.matrix):new Matrix4().compose(v(...(n.translation??[0,0,0])),new Quaternion(...(n.rotation??[0,0,0,1])),v(...(n.scale??[1,1,1])));
const solid=/Town10HD_(?:Road|Terrain_Ground)|SM_.*(?:Base|Building|Wall|Skyscraper|Museum|Station|Ramp|Stairs|Roof|Column|Facade|Bridge|ParkingBarrier|Fence|BusStop|Door|Pergola|SideWalk|Pavement|Curb)/i;
const porous=/foliage|leaf|leaves|grass|tree|palm|vine|plant|road.?mark|sign|flag|wire|billboard|streetlight|trafficlight|lamp/i;
const read=(id,n)=>{
 const cache=n===3?positions:indices;if(cache.has(id))return cache.get(id);
 const a=j.accessors[id],bv=j.bufferViews[a.bufferView],sizes={5121:1,5123:2,5125:4,5126:4},sz=sizes[a.componentType],step=bv.byteStride??n*sz,base=(bv.byteOffset??0)+(a.byteOffset??0),out=a.componentType===5123?new Uint16Array(a.count*n):a.componentType===5125?new Uint32Array(a.count*n):a.componentType===5121?new Uint8Array(a.count*n):new Float32Array(a.count*n),method={5121:'readUInt8',5123:'readUInt16LE',5125:'readUInt32LE',5126:'readFloatLE'}[a.componentType];
 for(let i=0;i<a.count;i++)for(let k=0;k<n;k++)out[i*n+k]=b[method](base+i*step+k*sz);cache.set(id,out);return out;
};
function scan(id,parent,tag=''){
 const n=j.nodes[id],m=parent.clone().multiply(nodeTransform(n)),name=tag+'/'+n.name;
 if(n.mesh!==undefined&&!n.extensions?.EXT_mesh_gpu_instancing&&solid.test(name)&&!porous.test(name)){
   for(const p of j.meshes[n.mesh].primitives){
     const a=j.accessors[p.attributes.POSITION];if(!a.min||!a.max)continue;
     const box=new Box3(v(...a.min),v(...a.max)).applyMatrix4(m);
     if(!groundHomes.some(h=>Math.hypot(Math.max(box.min.x-h[0],0,h[0]-box.max.x),Math.max(box.min.z-h[2],0,h[2]-box.max.z))<19))continue;
     const geometry=new BufferGeometry();geometry.setAttribute('position',new BufferAttribute(read(p.attributes.POSITION,3),3));if(p.indices!==undefined)geometry.setIndex(new BufferAttribute(read(p.indices,1),1));
     const mesh=new Mesh(geometry);mesh.name=n.name;mesh.matrixAutoUpdate=false;mesh.matrix.copy(m);world.add(mesh);
   }
 }
 for(const c of n.children??[])scan(c,m,name);
}
for(const s of j.scenes[0].nodes)scan(s,new Matrix4().makeTranslation(-22.5,0,-26.967));
const nav=await createMapNavigation({surface:world,bounds:new Box3(v(-176,-8,-176),v(176,115,176))});
const scene=new Scene();
if(process.env.ROSTER_LICENSED==='1'){
 const loader=new GLTFLoader();loader.register(()=>({name:'CPU-image-stub-only',loadTexture:()=>Promise.resolve(new Texture())}));
 const load=async path=>{const b=await readFile(new URL(path,import.meta.url));return loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')};
 const s=await load('../public/assets/enemy/sable-mech.glb'),m=await load('../public/assets/pedestrians/walker-male.glb'),source=new Group();
 source.name='Sable Warden imported mech';source.animations=s.animations;source.add(s.scene);source.visible=false;scene.add(source);
 const ready=await preparePatrolEnemyArt(scene,m,{loadAsync(){throw Error('Expected licensed source reuse')}});
 assert(ready.usedExistingSable&&ready.usedExistingMale&&!ready.failures.length);
}
const air=createAirspace(scene,{civilian:()=>[],car:()=>[],visible:()=>true,clip:(o,d,n)=>nav.ray(o,d,n),pending:()=>0,
 fire(){},stasis:()=>false,flash(){},down(){}},false);
const placements=[];
try{
 for(const a of CAMPAIGN_ACTS)for(let i=0;i<a.waves.length;i++)for(let offset=0;offset<a.waves[i].length;offset+=6){
   // Audit all authored entries, including ones held in the rolling queue
   // until a real defeat. Spawn each authored subgroup independently here;
   // the separate controller test exercises the actual rolling scheduler.
   const w=a.waves[i].slice(offset,offset+6),key=a.id+':'+i+':'+offset;air.setEncounter({units:w,key,bombard:a.bombard,capacity:6});
   const s=air.state(),ground=s.units.filter(u=>PATROL_ROSTER[u.kind].ground);
   for(const u of ground){
     const source=w[Number(u.id.split(':').at(-1))].home,root=v(...u.rootPosition),d=nav.ray(root.clone().add(v(0,.4,0)),v(0,-1,0),1.2);
     const support=d===undefined?null:root.y+.4-d;
     placements.push({act:a.id,wave:i,groupOffset:offset,kind:u.kind,authored:source,ground:[root.x,support,root.z],offset:Math.hypot(root.x-source[0],root.z-source[2]),rootHeightError:support===null?null:Math.abs(root.y-support),grounded:u.grounded});
   }
   assert.equal(ground.length,w.filter(u=>PATROL_ROSTER[u.kind].ground).length,a.id+'/'+i+' missing actual ground units '+JSON.stringify(s.encounter.unplaced));
   assert.deepEqual(s.encounter.unplaced,[]);
 }
 assert.equal(placements.length,groundHomes.length);assert(placements.every(p=>p.grounded&&p.rootHeightError!==null&&p.rootHeightError<.12));
 console.log(JSON.stringify({scope:'actual Town10 V6 nearby original ground+structural source triangles, CPU query; excludes some runtime dynamic bodies/repair metadata',licensedSourceRigs:process.env.ROSTER_LICENSED==='1',triangles:nav.triangles,sourceParts:world.children.length,placements},null,2));
}finally{air.dispose();nav.dispose();for(const m of world.children){m.geometry.dispose();m.material.dispose();}}
