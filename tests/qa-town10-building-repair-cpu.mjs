import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildTown10Environment} from '../src/environment-town10.ts';
import {createMapNavigation} from '../src/player-navigation.ts';
import {TOWN10_BUILDING_REPAIR as plan} from '../src/town10-building-repair-manifest.ts';
import {freemem} from 'node:os';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

// CPU only. Load the user's actual map geometry, without browser or texture decoding.
globalThis.ProgressEvent??=class ProgressEvent{constructor(type,init={}){this.type=type;Object.assign(this,init)}};
const mode=process.argv[2]==='before'?'before':'after';
globalThis.location={search:'?map=town10&feel=1&sandbox=1&world=1'+(mode==='before'?'&townRepair=0':'')};
const base=process.env.ART_URL??'http://127.0.0.1:5197/';
const loader=new GLTFLoader();
loader.loadAsync=async url=>{
  const uri=new URL(url,base),r=await fetch(uri);
  if(!r.ok)throw Error('Map asset '+r.status);
  const gltf=await r.json();
  const strip=o=>{if(!o||typeof o!=='object')return;for(const k of Object.keys(o)){if(/Texture$/.test(k))delete o[k];else strip(o[k]);}};
  for(const m of gltf.materials??[])strip(m);
  return loader.parseAsync(JSON.stringify(gltf),new URL('.',uri).href);
};
const report={mode,freeMb:Math.round(freemem()/1048576),checks:{}};
if(report.freeMb<3000)throw Error('RAM safety guard, refusing CPU map QA');
const scene=new T.Scene();
const env=await buildTown10Environment(scene,undefined,loader);
const stats=env.root.userData.town10Stats;
report.repair=stats.buildingRepair;report.navigationBounds=[env.navigationBounds.min.toArray(),env.navigationBounds.max.toArray()];
report.roadBounds=stats.roadBounds;report.sourceTriangles=stats.sourceRenderedTriangles;
report.collisionTriangles=stats.collisionTriangles;report.selected={props:stats.propPlacements,shells:stats.structuralPlacements,
  fracture:stats.fracturePlacements,connected:stats.connectedAssemblies,detachable:stats.detachable};
report.checks.loader=mode==='before'?!report.repair.enabled:report.repair.skipped.length===0&&
  report.repair.duplicatePrimitives===plan.totals.duplicatePrimitives&&
  report.repair.removedTriangles===plan.totals.duplicateTriangles&&report.repair.restoredRoofTiles===plan.totals.restoredRoofTiles;
const cameraRay=(x,y,z,meshes)=>{
  const ray=new T.Raycaster(new T.Vector3(x,y,z),new T.Vector3(0,-1,0),0,500);
  const visible=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true};
  return ray.intersectObjects(meshes,true).filter(h=>visible(h.object)).map(h=>({height:h.point.y,name:h.object.name})).slice(0,1)[0];
};
scene.updateMatrixWorld(true);
const renderSurfaces=[env.root,scene.getObjectByName('Town10 source material render batches')].filter(Boolean);
report.roofProof=[];
for(const r of plan.roofs){
  // Choose an interior point where the original roof was absent, outside the
  // surrounding parapet ring. Original Z-up -> glTF Y-up, then scene offset.
  const [xmin,ymin,xmax,ymax]=r.rect;
  const x=xmin+(xmax-xmin)*.43-22.5,z=-(ymin+(ymax-ymin)*.42)-26.967;
  const rendered=cameraRay(x,r.level+3,z,renderSurfaces);
  const collision=cameraRay(x,r.level+10,z,[env.collisionMesh]);
  report.roofProof.push({actor:r.actor,world:[x,r.level,z],rendered,collision});
}
// Ensure all roof physics surfaces in detailed/playable region agree.
const inside=report.roofProof.filter(r=>env.navigationBounds.containsPoint(new T.Vector3(...r.world)));
report.checks.roofVisible=mode==='before'||report.roofProof.every(r=>r.rendered&&Math.abs(r.rendered.height-r.world[1])<.015);
report.checks.roofCollision=mode==='before'||inside.every(r=>r.collision&&Math.abs(r.collision.height-r.world[1])<.06);
const nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds});
const ground=[env.spawn.clone(),new T.Vector3(3,0,-12.5),new T.Vector3(-100.7,0,-4)];
report.ground=ground.map(p=>({point:p.toArray(),supported:nav.ray(p.clone().add(new T.Vector3(0,.45,0)),new T.Vector3(0,-1,0),1.4)}));
report.checks.spawnGround=Number.isFinite(report.ground[0].supported)&&Math.abs(report.ground[0].supported-.45)<.12;
nav.dispose();
report.checks.collisionBudget=stats.collisionTriangles<=480000;
await mkdir('docs/qa-town10-buildings',{recursive:true});
await writeFile('docs/qa-town10-buildings/'+mode+'-cpu.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({checks:report.checks,repair:report.repair,roofProof:report.roofProof},null,2));
assert.ok(Object.values(report.checks).every(Boolean));
