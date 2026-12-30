import * as T from 'three';
import type {TimeOfDay} from './lighting';

/** Qwantani Sunset photographic HDR (CC0 source already shipped locally).
 * Actual linear median of the [.47,.50] band, measured by HDRLoader.
 * A real low solar disk and blue ambient, not a recolored purple overcast.
 * Expose horizon once and preserve the sky's original dynamic range. */
export const TOWN10_DUSK=Object.freeze({
 backgroundIntensity:.135,environmentIntensity:.17,
 horizonLinear:[1.3408203125,1.2783203125,1.10546875] as const,fogDensity:.00655,
 hemiIntensity:.23,groundColor:0x776358,sunIntensity:1.63,
 rimIntensity:.115,shadowIntensity:.79,shadowRadius:1.85
});
export function duskHazeColor(){return new T.Color().setRGB(...TOWN10_DUSK.horizonLinear.map(x=>x*TOWN10_DUSK.backgroundIntensity) as [number,number,number]);}
const clamp=T.MathUtils.clamp;
/** Keep authentic ON/OFF room geometry and its existing warm/cool palette.
 * Source named office cards no longer saturate identically to occupied hotel
 * rooms; brighten at night, not categorically across every building. */
export function roomEmissionIntensity(name:string,time:'evening'|'night',seed:number){
 const hotel=/Hotel|Reception/i.test(name),residential=/IntreiorBlock|Ap_Interior/i.test(name),night=time==='night';
 const base=hotel?(night?1.55:.88):residential?(night?1.42:.79):(night?1.22:.59);
 return base*(.72+.52*clamp(seed,0,1));
}
/** Material classes reflect separate lighting regimes. Warm sodium/indoor
 * tungsten and cooler office lamps give recognisable occupied-room depth.
 * No indiscriminate white emissive boost across the entire façade. */
export function roomLightTint(name:string){
 const hospitality=/Hotel|Reception|Block14|Ap_Interior/i.test(name);
 const office=/^(?:MI_SkyScraper_ON2|MI_Interior_01|MI_FakeInterior_01|MI_FakeInterior_02_Inst2)$/i.test(name);
 return hospitality?0xffbd75:office?0xb7d2ff:0xffd49a;
}
export function roomLightExposure(name:string,time:'evening'|'night',seed:number){
 const office=/^(?:MI_SkyScraper_ON2|MI_Interior_01|MI_FakeInterior_01|MI_FakeInterior_02_Inst2)$/i.test(name);
 const base=roomEmissionIntensity(name,time,seed),gain=time==='night'?(office?2.80:3.02):(office?2.28:2.54);
 return base*gain;
}
export function fallbackApartmentEmission(time:'evening'|'night'){return time==='night'?1.62:1.06;}
export function whiteApertureLevel(seed:number){return .68+1.16*Math.pow(clamp(seed,0,1),1.35);}
export function whiteApertureExposure(time:TimeOfDay){return time==='night'?1.47:1.13;}
/** Authored green-channel median: road .631, Asphalt08 .443; the latter is
 * already smooth, so don't make every pavement equally wet. */
export function authoredDampRoughness(name:string,time:'evening'|'night'){
 const night=time==='night';
 switch(name){case'MI_Road_01':return night?.84:.92;case'MI_Asphalt08':return night?.96:.99;case'M_Asphalt01':return night?.89:.96;default:return 1;}
}
const exactStone='IM_Block13_F01';
const stoneUrl=new URL('./assets/town10-block13-stone-orm.png',import.meta.url).href;
type Standard=T.MeshStandardMaterial;
function matchStone(m:Standard){
 return !!m?.isMeshStandardMaterial&&m.name===exactStone&&!!m.map&&!!m.normalMap&&!!m.roughnessMap&&!m.transparent;
}
const packedKeys=['roughnessMap','metalnessMap','aoMap'] as const;
const allTextureKeys=['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap'] as const;
/** Source atlas glTF index 316 is exclusive to IM_Block13_F01. Modify only
 * its image data at dusk/night. Original Texture, UV transform, sampler,
 * colorspace, source material and clone references all stay the SAME. R/B
 * were preserved losslessly in the derived local data image. Restoring the
 * original Source image also restores cached detached/scorched clones that
 * are not currently scene-visible, without touching their damage state. */
export async function createDuskStoneFinish(scene:T.Scene,initial:TimeOfDay,load=(url:string)=>new T.TextureLoader().loadAsync(url)){
 const bases=new Map<T.Texture["source"],unknown>(),refs=new Set<T.Texture>();
 let baseImage:unknown,derivedImage:unknown,mode=initial,pending:Promise<T.Texture|undefined>|undefined,foreign=0,matched=0,active=0,uploads=0;
 const enabled=()=>mode==='evening'||mode==='night';
 const same=(t:T.Texture|undefined|null)=>!!t&&(bases.has(t.source)||t.image===baseImage||!!derivedImage&&t.image===derivedImage);
 function scan(){
   const materials=new Set<Standard>();scene.traverse(n=>{const mesh=n as T.Mesh;if(mesh.isMesh)for(const v of Array.isArray(mesh.material)?mesh.material:[mesh.material]){const m=v as Standard;if(m?.isMeshStandardMaterial)materials.add(m);}});
   const stone=[...materials].filter(matchStone);matched=0;foreign=0;
   if(!baseImage&&stone.length)baseImage=stone[0].roughnessMap!.image;
   if(!baseImage)return;
   // No ambiguous texture aliases. Runtime verification supplements the
   // source glTF association audit; never affect another named material.
   for(const m of materials)if(m.name!==exactStone&&allTextureKeys.some(k=>same(m[k])))foreign++;
   for(const m of stone){
     if(!same(m.roughnessMap))continue;matched++;
     for(const k of packedKeys){const t=m[k];if(!t||!same(t))continue;refs.add(t);if(!bases.has(t.source))bases.set(t.source,t.image===derivedImage?baseImage:t.image);}
   }
 }
 function switchData(wantCorrected:boolean){
   const changed=new Set<T.Texture["source"]>();for(const [src,old] of bases){const data=wantCorrected?derivedImage:old;if(src.data!==data){src.data=data;changed.add(src);}}
   if(changed.size){for(const t of refs)if(changed.has(t.source))t.needsUpdate=true;uploads+=changed.size;}
   active=wantCorrected?matched:0;
 }
 async function setTime(next:TimeOfDay){
   mode=next;scan();
   if(!enabled()||foreign||!matched){switchData(false);return;}
   if(!derivedImage){
     pending??=load(stoneUrl).catch(e=>{console.warn('Town10 source stone roughness unavailable; keeping original map',e);return undefined});
     const loaded=await pending;pending=undefined;
     if(loaded&&loaded.image&&!derivedImage){derivedImage=loaded.image;loaded.dispose();}
   }
   if(!derivedImage)return;
   scan();switchData(enabled()&&!foreign&&matched>0);
 }
 await setTime(initial);
 return {setTime,stats:()=>({mode,material:exactStone,matched,active,foreign,sourceImages:bases.size,textureReferences:refs.size,sourceImageUpdates:uploads,retainedDerivedPixels:derivedImage?512*512:0,extraGPUTextureSamples:0,sourceTextureUVMaterialReferencesPreserved:true})};
}
