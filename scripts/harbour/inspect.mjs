import * as T from 'three';
import {stageLoader} from './geometry.mjs';
import {buildTown10Environment} from '../../src/environment-town10.ts';
import {createMapNavigation} from '../../src/player-navigation.ts';
import {createImportedDestruction} from '../../src/imported-destruction.ts';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export async function loadCity(harbour=1){
 globalThis.location=new URL('http://127.0.0.1:5234/?patrol=1&map=town10&feel=1&sandbox=1&world=1&physics=cpu&cityShells=2&cityDamage=1&harbour='+harbour);
 const scene=new T.Scene(),loader=await stageLoader(),log=console.info;console.info=()=>{};
 const env=await buildTown10Environment(scene,undefined,loader);console.info=log;
 const city=env.destructionOptions.city;
 return {scene,env,city};
}
export async function simulate(harbour=1){
 const data=await loadCity(harbour),{scene,env}=data;
 const D=await createImportedDestruction(scene,env.destructionOptions);
 const nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds,getDynamicColliders:()=>D.navigationColliders()});
 return {...data,D,nav};
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const {scene,env,city,D,nav}=await simulate(Number(process.argv[2]??1));
 const s=env.stats;
 console.log({parcels:s.parcels,parts:city.parts.length,bare:city.parts.filter(c=>!c.proxies.length).length,ground:s.groundTriangles,th:s.threshold,structure:s.structureTriangles,removable:nav.removableTriangles,nav:nav.triangles,total:nav.triangles+nav.removableTriangles,excluded:Object.values(city.excluded).flat().length});
 const x=new Set(Object.values(city.excluded).flat().map(r=>r.name.split('_(')[0]));
 console.log([...x].slice(0,40));
 writeFileSync('docs/harbour/cpu-'+process.argv[2]+'.json',JSON.stringify({stats:s,excluded:city.excluded,active:D.getStats().cityBuildings},null,2));
 console.log('MB',Math.round(process.memoryUsage().rss/1e6));
 nav.dispose();D.dispose();
}
