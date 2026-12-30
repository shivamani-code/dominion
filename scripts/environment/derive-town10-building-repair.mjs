// Audit the immutable, licensed CARLA/NEWSLab conversion. No source asset is edited.
// Run from the project: node scripts/environment/derive-town10-building-repair.mjs
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const read = path => JSON.parse(fs.readFileSync(path));
const base = 'public/assets/environment-town10/';
const json = read(base+'town10-v6.gltf');
const original = read('evaluation/carla-town10/town10-v5-origin.json');
const bin = fs.readFileSync(base+'town10-v5.bin');
const cache = new Map();
function digest(i) {
  if (cache.has(i)) return cache.get(i);
  const a=json.accessors[i],v=json.bufferViews[a.bufferView];
  const width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
  const bytes={5123:2,5125:4,5126:4}[a.componentType];
  assert.ok(width&&bytes&&!v.byteStride,'Unexpected accessor format');
  const start=(a.byteOffset??0)+(v.byteOffset??0);
  const h=crypto.createHash('sha256').update(bin.subarray(start,start+a.count*width*bytes)).digest('hex');
  cache.set(i,h); return h;
}
function signature(p) {
  return [p.attributes.POSITION,p.attributes.NORMAL,p.attributes.TEXCOORD_0,p.indices].map(digest).join(':');
}
const groups=new Map();
for(const m of original) for(const s of m.placements??[]) {
  const actor=s.path.match(/^\/Root\/(ProceduralBuilding_\d+)(?:\/|$)/)?.[1];
  if(!actor) continue;
  if(!groups.has(actor)) groups.set(actor,[]);
  groups.get(actor).push({m,s});
}
const roots=[],proof=[];
let triangles=0,duplicates=0;
for (const [actor,g] of groups) {
  const root=g.find(x=>x.s.path==='/Root/'+actor);
  if(!root) continue;
  const matches=new Map();
  for (const {m,s} of g.filter(x=>x!==root)) {
    for (const [primitive,p] of json.meshes[m.mesh].primitives.entries()) {
      const key=signature(p);
      if(!matches.has(key)) matches.set(key,[]);
      matches.get(key).push({source:m.source,path:s.path,mesh:m.mesh,primitive});
    }
  }
  const remove=[];
  for(const [i,p] of json.meshes[root.m.mesh].primitives.entries()) {
    const child=matches.get(signature(p));
    if(!child) continue;
    const n=json.accessors[p.indices].count/3;
    remove.push(i); duplicates++; triangles+=n;
    proof.push({actor,rootPrimitive:i,triangles:n,match:child[0],placedMatches:child.length});
  }
  if(remove.length) roots.push({actor,mesh:root.m.mesh,remove,count:json.meshes[root.m.mesh].primitives.length});
}

// Explicitly verified closed rectangular tiles, not a whole-block envelope.
// All are existing authored flat roof primitives stranded in exported root templates.
// Coordinates below use original Z-up metre coordinates, before scene translation.
const roofs=[];
const addRoof=(id,material,tile,rect,level,nx,ny,childPattern)=>{
  const actor='ProceduralBuilding_'+id,g=groups.get(actor);
  const root=g.find(x=>x.s.path==='/Root/'+actor),ps=json.meshes[root.m.mesh].primitives;
  const i=ps.findIndex(p=>json.materials[p.material].name===material&&json.accessors[p.indices].count===6&&
    Math.abs(json.accessors[p.attributes.POSITION].min[0]+tile)<.025&&
    Math.abs(json.accessors[p.attributes.POSITION].max[1]-tile)<.025&&
    Math.abs(json.accessors[p.attributes.POSITION].max[2]-json.accessors[p.attributes.POSITION].min[2])<.01);
  assert.ok(i>=0,actor+' authored roof template missing');
  const a=json.accessors[ps[i].attributes.POSITION],w=a.max[0]-a.min[0],h=a.max[1]-a.min[1];
  const [xmin,ymin,xmax,ymax]=rect;
  assert.ok(Math.abs((xmax-xmin)/nx-w)<.1&&Math.abs((ymax-ymin)/ny-h)<.1,actor+' tile mismatch');
  const walls=g.filter(x=>childPattern.test(x.m.source));
  assert.ok(walls.length>=4,actor+' roof ring absent');
  const r=roots.find(x=>x.actor===actor);
  assert.ok(r&&!r.remove.includes(i),actor+' roof already placed');
  roofs.push({actor,mesh:root.m.mesh,primitive:i,rect,level,nx,ny,material,
    local:[a.min[0],a.min[1],a.min[2],a.max[0],a.max[1],a.max[2]]});
};
// SM_Wall_01/02 has four complete, 14.10m wall runs. Tile fills their
// internal courtyard-like top only, with a small recess below wall tops.
addRoof(55,'MI_Apartment_04',14.096,[47.31,-113.51,61.40,-99.42],14.23,1,1,/SM_Wall_01/);
addRoof(54,'MI_Apartment_04',14.096,[33.06,-113.51,47.15,-99.42],18.95,1,1,/SM_Wall_01/);
addRoof(71,'MI_Apartment_04',14.096,[61.78,-113.51,75.87,-99.42],18.95,1,1,/SM_Wall_02/);
// SM_Ap_TopCorner/TopWin already furnish the outer 4m-wide roof ring.
// Fill only the central tile grid, preserving the authored ring and roof details.
addRoof(86,'MI_Ap_Body',4,[-142.43,18.81,-134.43,30.81],32.37,2,3,/SM_Ap_Top/);
addRoof(106,'MI_Ap_Body',4,[-113.22,-267.66,-73.22,-255.66],24.12,10,3,/SM_Ap_Top/);

roots.sort((a,b)=>a.mesh-b.mesh);
const totals={rootObjects:roots.length,fullRootObjects:roots.filter(x=>x.remove.length===x.count).length,
  duplicatePrimitives:duplicates,duplicateTriangles:triangles,restoredRoofObjects:roofs.length,
  restoredRoofTiles:roofs.reduce((n,r)=>n+r.nx*r.ny,0)};
const data={totals,roots,roofs};
const out='src/town10-building-repair-manifest.ts';
fs.writeFileSync(out,'// Generated from byte-identical POSITION/NORMAL/TEXCOORD_0/index streams and original actor IDs.\n'+
  '// Reproduce with scripts/environment/derive-town10-building-repair.mjs; do not hand edit.\n'+
  'export const TOWN10_BUILDING_REPAIR = '+JSON.stringify(data,null,2)+' as const;\n');
fs.mkdirSync('docs/qa-town10-buildings',{recursive:true});
fs.writeFileSync('docs/qa-town10-buildings/geometry-proof.json',JSON.stringify({totals,roofs,proof},null,2));
console.log(totals);
