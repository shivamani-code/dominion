import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildTown10Environment} from '../src/environment-town10.ts';
import {createImportedDestruction} from '../src/imported-destruction.ts';
import {createMapNavigation} from '../src/player-navigation.ts';
import {freemem} from 'node:os';
import {mkdir,writeFile} from 'node:fs/promises';
const mb=n=>Math.round(n/1024/1024),v=(x,y,z)=>new T.Vector3(x,y,z),dist=(a,b)=>v(...a).distanceTo(v(...b));
const report={kind:'actual-source CPU replay of recorded browser power parameters and scoped repair aim/feet; no renderer',checks:{},startFreeMb:mb(freemem()),asset:'http://127.0.0.1:5197/assets/environment-town10/town10-v6.gltf'};
if(report.startFreeMb<3000){console.log('RAM guard',report.startFreeMb);process.exit(2)}
globalThis.ProgressEvent??=class ProgressEvent{constructor(type,init={}){this.type=type;Object.assign(this,init)}};
globalThis.location=new URL('http://127.0.0.1:5197/?map=town10&feel=1&sandbox=1&physics=cpu');
const loader=new GLTFLoader();loader.loadAsync=async(url)=>{let g=await (await fetch(url)).json();const strip=o=>{if(!o||typeof o!=='object')return;for(const k of Object.keys(o)){if(/Texture$/.test(k))delete o[k];else strip(o[k])}};for(const m of g.materials??[])strip(m);return loader.parseAsync(JSON.stringify(g),new URL('.',url).href)};
const scene=new T.Scene();let env,D,nav;
const guard=()=>{const f=mb(freemem());report.minFreeMb=Math.min(report.minFreeMb??f,f);report.peakRssMb=Math.max(report.peakRssMb??0,mb(process.memoryUsage().rss));if(f<1500)throw Error('RAM guard runtime '+f)};
const targets=()=>D.getTargets(),step=(n)=>{for(let i=0;i<n;i++){D.update(1/60);if(i%60===0)guard()}nav.sync();};
try{
 env=await buildTown10Environment(scene,report.asset,loader);guard();D=await createImportedDestruction(scene,env.destructionOptions);guard();nav=await createMapNavigation({surface:env.collisionMesh,bounds:env.navigationBounds,getDynamicColliders:()=>D.navigationColliders()});
 const before=D.getStats();
 // Actual Raze/Rupture world target, aim direction, strength and radius from
 // docs/qa-town10-sandbox/repair-followup-720/report.json.
 const northRaze={at:[4.402140964786037,1.1239696392212417,-19.039860521051168],direction:[-.6691922817838107,-.19514615371166708,-.7170074397748739],r:5.2,impulse:52};
 const northRelease=D.blast(v(...northRaze.at),northRaze.r,northRaze.impulse,v(...northRaze.direction));step(250);
 const farBefore=targets().filter(t=>t.loose&&t.connectedGroup?.includes('Bus Stop'));report.north={...northRaze,initialRelease:northRelease,loose:farBefore.length};
 const rupture={at:[36.07189346030832,1.7071668187341773,-29.117143830900645],direction:[-.7864232739365268,-.0200612914561137,-.6173621131848531],r:8.2,impulse:27};
 const parkingRelease=D.blast(v(...rupture.at),rupture.r,rupture.impulse,v(...rupture.direction));step(560);
 const parking=()=>targets().filter(t=>t.connectedGroup?.includes('Parking'));
 const preParking=parking(),preLoose=targets().filter(t=>t.loose);
 report.parking={...rupture,initialRelease:parkingRelease,loose:preParking.filter(t=>t.loose).length,additionalLoose:preLoose.filter(t=>!t.connectedGroup?.includes('Parking')&&!t.connectedGroup?.includes('Bus Stop')).map(t=>({id:t.id,name:t.name,position:t.position,center:t.center,cause:t.cause}))};
 report.checks.replayedIndependentDamage=farBefore.length>=3&&preParking.filter(t=>t.loose).length>=20&&preLoose.length>farBefore.length+10;
 const center=v(36.453937918353745,1.0242039427234402,-27.644098247037974);
 // First intentionally unsafe capsule to verify refusal is explicit and no
 // unrelated prop is restored as pretend success.
 const inside=v(31.45392371864297,0,-31.501661915398994);
 const denied=D.restoreNearby(center,11,inside);
 report.unsafe={returned:denied,status:D.getRestoreStatus(),unchanged:D.getStats().destroyed===preLoose.length};
 report.checks.unsafePlayerRefusesAtomically=denied===0&&report.unsafe.status.code==='player-overlap'&&report.unsafe.unchanged;
 const actualFeet=v(42.24868195409269,.17450000245677086,-23.479974580547825);
 const n=D.restoreNearby(center,11,actualFeet);nav.sync();
 const post=parking();const farAfter=targets().filter(t=>t.loose&&t.connectedGroup?.includes('Bus Stop'));
 report.repair={aim:center.toArray(),feet:actualFeet.toArray(),returned:n,status:D.getRestoreStatus(),parkingLooseAfter:post.filter(t=>t.loose).length,sourceRestored:post.every(t=>t.sourceIntact&&dist(t.position,t.center)<.001),farBefore:farBefore.length,farAfter:farAfter.length,exact:nav.removableColliders(),stats:D.getStats()};
 report.checks.actualParkingAtomicRestore=n>0&&report.repair.status.code==='restored'&&post.every(t=>!t.loose&&t.sourceIntact&&dist(t.position,t.center)<.001);
 report.checks.farSourceBodiesPreserved=farBefore.every(t=>farAfter.some(x=>x.id===t.id&&x.loose))&&farBefore.length===farAfter.length;
 report.checks.exactCollidersConsistent=nav.removableColliders()===D.getStats().exactCollidersIntact;
 report.repair.restoredExtra=n-preParking.filter(t=>t.loose).length;
 D.reset();nav.sync();report.checks.globalResetExact=D.getStats().destroyed===0&&nav.removableColliders()===before.exactColliders;
 report.checks.noTargetReason=D.restoreNearby(v(1000,0,1000),6,actualFeet)===0&&D.getRestoreStatus().code==='no-target';
 guard();
}catch(e){report.error=e.stack??String(e)}finally{nav?.dispose();D?.dispose();report.endFreeMb=mb(freemem());await mkdir('docs/qa-town10-sandbox',{recursive:true});await writeFile('docs/qa-town10-sandbox/repair-transaction-source-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2))}
if(report.error||Object.values(report.checks).some(x=>!x))process.exitCode=1;
