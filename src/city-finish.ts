import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { Quality, TimeOfDay } from './lighting';
import {createDuskStoneFinish} from './town10-dusk-look.ts';

// Hold source UVs and map channels fixed. The film of oxidized armor, the woven
// cape and municipal glazing should not react like the same gray plastic.
const plateSlots=new Set(['material_5','material_8','material_9','material_10']);
const fabricSlots=new Set(['material_6','material_7']);
const windows=new Set(['MI_Block14_Glass','MI_Skyscraper_01_Glass','MI_Skyscraper_02_Glass','MI_Skyscraper_03_Glass','MI_Glass_Block12','MI_Glass_Apartment04','MI_SKY_05_Glass','MI_Ap_Glass','MI_Hotel_Glass','MI_Hotel_Glass1']);
const mineral=/^(?:MI_(?:Sidewalk(?:_|$)|Asphalt|Road_01$|Concrete_0[123]$)|M_Asphalt01$|M_Stone$)/;
const localProbeUrl=new URL('./assets/town10-boulevard-probe.hdr',import.meta.url).href;
const clamp=T.MathUtils.clamp;

export function heroSkyExposure(time:TimeOfDay,slot:'cloth'|'plate'){
 return time==='evening'?(slot==='cloth'?.92:.49):time==='night'?(slot==='cloth'?.98:.63):1;
}
export async function finishTownMaterials(scene:T.Scene,quality:Quality,initialTime:TimeOfDay,liveSky=false){
 const touched=new Set<T.Material>(),armorNames=new Set<string>(),clothNames=new Set<string>(),glassNames=new Set<string>(),stoneNames=new Set<string>();
 const targets=new Map<T.MeshStandardMaterial,number>();
 const components=new Map<T.MeshStandardMaterial,'cloth'|'plate'>();
 // The sky still provides all indirect light. Film-style exposure compensation
 // only on dark hero materials: no billboard glow or camera-following lamp.
 const applyHeroFill=()=>{for(const [m,kind] of components){
   const twilight=time==='evening'||time==='night',tex=twilight?scene.environment:null;
   if(m.envMap!==tex){m.envMap=tex;m.needsUpdate=true;}
   m.envMapIntensity=tex?heroSkyExposure(time,kind):1;
   if(tex)m.envMapRotation.copy(scene.environmentRotation);else m.envMapRotation.set(0,0,0);
 }};
 let probe:T.Texture|undefined,pending:Promise<T.Texture|undefined>|undefined,current=quality,time=initialTime;
 function setProbe(m:T.MeshStandardMaterial,strength:number){targets.set(m,strength);}
 async function setQuality(next:Quality){
   current=next;
   // The original street probe predates the Harbour towers. The cinematic
   // path uses the current rotated sky and the surviving district geometry.
   if(liveSky||time!=='day'||next==='low'){
     if(probe){
       for(const m of targets.keys()){m.envMap=null;m.envMapIntensity=1;m.needsUpdate=true;}
       probe.dispose();probe=undefined;
     }
     applyHeroFill();return;
   }
   if(probe)return;
   // Do not start a second fetch on repeated preset presses. Low may have been requested
   // during the asynchronous decode; discard in that case rather than leaking an extra PMREM.
   pending??=new HDRLoader().loadAsync(localProbeUrl).catch(e=>{console.warn('Local probe unavailable; using existing sky.',e);return undefined;});
   const nextProbe=await pending;pending=undefined;
   if(!nextProbe||probe)return;
   if((current as Quality)==='low'||(time as TimeOfDay)!=='day'){nextProbe.dispose();return;}
   probe=nextProbe;probe.mapping=T.EquirectangularReflectionMapping;probe.name='Town10 boulevard · actual rendered geometry / HDR sky';
   for(const [m,strength] of targets){m.envMap=probe;m.envMapRotation.set(0,0,0);m.envMapIntensity=strength;m.needsUpdate=true;}
 }
 function process(m:T.MeshStandardMaterial,actor:boolean){
   if(!m?.isMeshStandardMaterial||touched.has(m))return;touched.add(m);
   const name=m.name;
   if(actor&&plateSlots.has(name)){
      // Mask / collar / vambraces use the source atlas's actual metal mask, not a uniform chrome override.
      m.metalness=clamp(m.metalness*2.55,.37,.67);m.roughness=clamp(m.roughness*.96,.36,.54);setProbe(m,1.16);components.set(m,'plate');armorNames.add(name);
   }else if(actor&&fabricSlots.has(name)){
      m.metalness=0;
      const physical=m as T.MeshPhysicalMaterial;
      if(physical.isMeshPhysicalMaterial){physical.clearcoat=0;physical.sheen=.22;physical.sheenRoughness=.90;physical.sheenColor.setRGB(.14,.20,.15);}
      // Broad, low-energy fibre response only; existing normals, packed AO and folds stay intact.
      setProbe(m,.95);components.set(m,'cloth');clothNames.add(name);
   }else if(!actor&&windows.has(name)&&!m.map&&!m.transparent){
      // Opaque architectural proxy, not a new opening. An actual street reflection gives plane
      // orientation a visual cue without a fake interior, alpha sorting or a screen trace.
      m.metalness=clamp(m.metalness+.10,0,.65);m.roughness=clamp(m.roughness-.04,.16,.23);setProbe(m,1.2);glassNames.add(name);
   }else if(!actor&&mineral.test(name)&&m.map&&m.normalMap){
      // Match the existing authored channels. Glazed windows and porous mineral surfaces must not share the same sky fill.
      if(m.aoMap)m.aoMapIntensity=Math.min(1.2,m.aoMapIntensity*1.10);
      setProbe(m,1.0);stoneNames.add(name);
   }else return;
   m.needsUpdate=true;
 }
 const actor=scene.getObjectByName('DoomVisual');actor?.traverse(n=>{const m=(n as T.Mesh).material;if(m)for(const x of Array.isArray(m)?m:[m])process(x as T.MeshStandardMaterial,true)});
 scene.traverse(n=>{const m=(n as T.Mesh).material;if(m)for(const x of Array.isArray(m)?m:[m])process(x as T.MeshStandardMaterial,false)});
 await setQuality(quality);
 const duskStone=await createDuskStoneFinish(scene,initialTime);
 const stats=()=>({profile:time,probe:probe?.name??'original photographic sky',probeBytes:probe?425674:0,armor:[...armorNames].sort(),cloth:[...clothNames].sort(),facades:[...glassNames].sort(),stone:[...stoneNames].sort(),runtimeReflectionCaptures:0,heroSkyFill:time==='night'||time==='evening'?{source:'same photographic sky',materials:components.size,cloth:heroSkyExposure(time,'cloth'),plate:heroSkyExposure(time,'plate')}:null,duskStone:duskStone.stats()});
 return {stats,setQuality,setTime:async(next:TimeOfDay)=>{time=next;await setQuality(current);await duskStone.setTime(next)}};
}
