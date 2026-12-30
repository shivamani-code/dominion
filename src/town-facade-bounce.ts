import * as T from 'three';
import type {TimeOfDay} from './lighting';
import type {createTownIrradiance} from './town10-irradiance';
const facade=/^(?:IM_Block13_F01|M_(?:Skycraper\d+.*|SkyScraperNY_new|Block10_\d+|MuseumWall|Building_Master_Inst|skyscraperPoly_Inst\d*)|MI_(?:Block(?:1[234](?:_v[123]|Gr)?|13_door)|Apartment_04(?:_ColorVariant)?|Hotel|Museum(?:Gate)?|Skyscraper_0[1234](?:_Corner|_Base|_Top)?|Sky_05|SkyNY_Black|skyscrapperPoly|skyEvo)|T_Wall15)$/i;
/** A source-derived lower-façade bounce term (not a world flood light).
 * The already-lit authored pavement irradiance gives the street-facing wall
 * a restrained warm reflected contribution. Original albedo, AO, metallic,
 * normal and roughness maps still control actual PBR response.
 * World-space evaluation follows existing authored geometry and supports
 * instanced/merged source placements. WebGPU simply uses its existing PBR.
 */
export function createTownFacadeBounce(scene:T.Object3D,atlas:ReturnType<typeof createTownIrradiance>){
 const uv0=atlas.uv(0,0),uv1=atlas.uv(1,1),uvTransform=new T.Vector4(uv1[0]-uv0[0],uv1[1]-uv0[1],uv0[0],uv0[1]);
 const intensity={value:0},materials=new Set<T.MeshStandardMaterial>();
 scene.traverse(o=>{
   const mesh=o as T.Mesh;if(!mesh.isMesh)return;
   for(const item of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
     const m=item as T.MeshStandardMaterial;
     if(!m?.isMeshStandardMaterial||m.transparent||m.lightMap||materials.has(m)||!facade.test(m.name))continue;
     materials.add(m);
     const key=m.customProgramCacheKey(),previous=m.onBeforeCompile;
     m.onBeforeCompile=(shader,renderer)=>{
       previous.call(m,shader,renderer);
       shader.uniforms.townBounceMap={value:atlas.texture};shader.uniforms.townBounceIntensity=intensity;shader.uniforms.townBounceUv={value:uvTransform};
       shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vTownBounceWorld;').replace('#include <project_vertex>',`#include <project_vertex>
       vec4 townBouncePos=vec4(transformed,1.0);
       #ifdef USE_INSTANCING
       townBouncePos=instanceMatrix*townBouncePos;
       #endif
       vTownBounceWorld=(modelMatrix*townBouncePos).xyz;`);
       shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vTownBounceWorld; uniform sampler2D townBounceMap; uniform float townBounceIntensity; uniform vec4 townBounceUv;').replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
       if(townBounceIntensity>0.001&&vTownBounceWorld.y<12.5&&vTownBounceWorld.y>-.5){
          vec3 townWorldN=transpose(mat3(viewMatrix))*geometryNormal;
          float facing=clamp(1.0-abs(townWorldN.y),0.0,1.0),height=max(0.,vTownBounceWorld.y);
          vec2 receiver=vTownBounceWorld.xz+townWorldN.xz*(1.1+height*.27);
          vec2 townUv=receiver*townBounceUv.xy+townBounceUv.zw;
          if(all(greaterThan(townUv,vec2(0.)))&&all(lessThan(townUv,vec2(1.)))){
             vec3 groundRadiance=texture2D(townBounceMap,townUv).rgb;
             float attenuation=facing*exp(-height*.25)*(1.-smoothstep(8.0,12.5,height));
             reflectedLight.indirectDiffuse+=BRDF_Lambert(material.diffuseColor)*groundRadiance*townBounceIntensity*attenuation;
          }
       }`);
     };
     m.customProgramCacheKey=()=>key+'|Town10GroundBounce-v1';m.needsUpdate=true;
   }
 });
 let mode:TimeOfDay='day';
 return {setTime(t:TimeOfDay){mode=t;intensity.value=t==='night'?3.8:t==='evening'?3.25:0;},stats:()=>({mode,materials:materials.size,intensity:intensity.value,noAdditionalGeometry:true,backend:'WebGL physical source pavement bounce; WebGPU direct/atlas fallback'})};
}