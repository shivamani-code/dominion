import {ShaderChunk} from 'three';

// Harbour keeps fixed light slots so time changes and attacks do not relink
// every surface. Most fragments are outside all the local lights. Keep the
// stock Three lighting equations and accumulation order for contributing
// lights, but don't expand the full material BRDF nine times in every shader.
export function installHarbourLighting(){
 const src=ShaderChunk.lights_fragment_begin;
 const start=src.indexOf('#pragma unroll_loop_start',src.indexOf('PointLight pointLight;'));
 const end=src.indexOf('#pragma unroll_loop_end',start);
 if(start<0||end<0||src.includes('harbourLightIndex'))return;
 const loop=src.slice(start,end+'#pragma unroll_loop_end'.length);
 if(!loop.includes('pointLights[ i ]')||!loop.includes('getPointLightInfo('))return;
 const replacement=`
 #if NUM_POINT_LIGHT_SHADOWS == 0 && NUM_POINT_LIGHTS >= 4 && defined( STANDARD )
   for ( int harbourLightIndex = 0; harbourLightIndex < NUM_POINT_LIGHTS; ++harbourLightIndex ) {
     pointLight = pointLights[ harbourLightIndex ];
     if ( all( equal( pointLight.color, vec3( 0.0 ) ) ) ) continue;
     vec3 offsetToLight = pointLight.position - geometryPosition;
     if ( pointLight.distance > 0.0 && dot( offsetToLight, offsetToLight ) > pointLight.distance * pointLight.distance ) continue;
     getPointLightInfo( pointLight, geometryPosition, directLight );
     RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
   }
 #else
 ${loop}
 #endif
 `;
 ShaderChunk.lights_fragment_begin=src.replace(loop,replacement);
}
