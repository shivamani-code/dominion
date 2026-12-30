// A broken source room is electrically isolated. Keep original façade and
// glazing maps/UVs untouched; only real interior light-plane materials get a
// shared, non-emissive variant on a detached source cell. Never mutate city
// night/material registry or manufacture a black plane over an opening.
import * as T from 'three';
const SOURCE_ROOM=/^(?:MI_IntreiorBlock(?:12|14)_01(?:_Off)?|MI_HotelRoom_0[12](?:_Off)?(?:_Inst)?|MI_HotelReception|MI_SkyScraper_(?:ON|OFF)2|MI_Interior_01(?:_Off)?|MI_FakeInterior_0[12](?:_2|_Inst[12]?|_Off(?:_1|_Inst)?)?|MI_Ap_Interior02(?:_Off)?)$/i;
export function isSourceRoomLight(material:T.Material){return (material as T.MeshStandardMaterial).isMeshStandardMaterial===true&&SOURCE_ROOM.test(material.name)}
export function createDetachedRoomMaterialCache(){
 const variants=new Map<T.Material,T.Material>();
 function fromOne(material:T.Material){
   if(!isSourceRoomLight(material))return material;
   let cached=variants.get(material);if(cached)return cached;
   const source=material as T.MeshStandardMaterial,unpowered=source.clone();
   unpowered.name=source.name+' / severed unpowered source room';
   // Existing UVs/maps/normal/texture references remain. Inhabitants' room
   // emission belongs to the building, not a panel tumbling through air.
   // Gray emissive plane becomes an unpowered rough neutral interior surface.
   unpowered.emissive.setRGB(0,0,0);unpowered.emissiveIntensity=0;
   unpowered.color.multiplyScalar(.28);unpowered.roughness=Math.max(.82,source.roughness);
   unpowered.metalness=0;unpowered.envMapIntensity=Math.min(.22,source.envMapIntensity);
   variants.set(source,unpowered);return unpowered;
 }
 return {forSource(material:T.Material|T.Material[]):T.Material|T.Material[]{
   return Array.isArray(material)?material.map(fromOne):fromOne(material)
 },count:()=>variants.size,dispose(){for(const m of variants.values())m.dispose();variants.clear()}};
}
