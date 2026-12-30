import * as THREE from 'three';
import {lowerDaySky,type SkyAim} from './harbour/cinema-light.ts';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { WebGPURenderer } from 'three/webgpu';
import {TOWN10_DUSK,duskHazeColor} from './town10-dusk-look.ts';
import {URBAN_NIGHT,addUrbanLightPollution,urbanNightFogColor,urbanAerialDensity} from './town-urban-atmosphere.ts';

export type Quality = 'low' | 'medium' | 'high';
export type TimeOfDay='day'|'morning'|'evening'|'night';
export const timeOfDay=(raw:string|null):TimeOfDay=>raw==='morning'||raw==='night'||raw==='evening'?raw:raw==='golden'?'evening':'day';
export type DaylightLook = 'city'|'sandbox'|'world';
type Renderer = THREE.WebGLRenderer | WebGPURenderer;

// Rendering settings, not simulation settings. Bound both shadow resolution
// and display pixels on the target 4 GB laptop GPU, including high-DPI desktop.
export const qualitySettings = {
  low:    { pixelRatio: 1,    pixels: 1_260_000, shadowSize: 1024, halfSpan: 31, shadowStep: 2, anisotropy: 4, far: 310 },
  medium: { pixelRatio: 1.2,  pixels: 2_080_000, shadowSize: 2048, halfSpan: 43, shadowStep: 1, anisotropy: 8, far: 365 },
  high:   { pixelRatio: 1.45, pixels: 2_920_000, shadowSize: 3072, halfSpan: 52, shadowStep: 1, anisotropy: 12, far: 410 },
} as const;

export const parseQuality = (raw:string|null, fallback:Quality):Quality =>
  raw==='low'||raw==='medium'||raw==='high'?raw:fallback;

// The actual HDRI has its brightest pixel centred near azimuth 0.597 rad,
// altitude 47.9 degrees (pixel 1218,239 in the 2048x1024 scan). Rotate the
// photographed sky and reflected sky identically to place the sun along
// Town10's main street. A dedicated light supplies the single direct sun.
const skyRotation=-2.10;
const solarDirection=new THREE.Vector3(.554562,.741980,.376731)
  .normalize().applyAxisAngle(new THREE.Vector3(0,1,0),skyRotation);
const goldenRotation=-1.78; // southwest key separates visible street-facing planes; reflected/direct sky remains aligned
const goldenSkyUrl='/assets/lighting/qwantani_sunset_puresky_2k.hdr';
// Photometric solar-disk peak of the supplied 2048 Ãƒâ€” 1024 Qwantani HDR: (1228,477), elevation ~6Ã‚Â°.
const goldenPhi=(1228.5/2048-.5)*Math.PI*2,goldenAlt=(.5-477.5/1024)*Math.PI;
const goldenDirection=new THREE.Vector3(Math.cos(goldenAlt)*Math.cos(goldenPhi),Math.sin(goldenAlt),Math.cos(goldenAlt)*Math.sin(goldenPhi)).applyAxisAngle(new THREE.Vector3(0,1,0),goldenRotation);
const skyUrl='/assets/lighting/kloofendal_48d_partly_cloudy_puresky_2k.hdr';


const morningUrl=new URL('./assets/kloofendal_28d_misty_puresky_2k.hdr',import.meta.url).href;
const nightUrl=new URL('./assets/qwantani_moon_noon_puresky_2k.hdr',import.meta.url).href;
function measuredDirection(px:number,py:number,rotation:number){
 const theta=((px+.5)/2048-.5)*2*Math.PI,alt=(.5-(py+.5)/1024)*Math.PI;
 return new THREE.Vector3(Math.cos(alt)*Math.cos(theta),Math.sin(alt),Math.cos(alt)*Math.sin(theta)).applyAxisAngle(new THREE.Vector3(0,1,0),rotation);
}
// Measured brightest disk pixels from each downloaded official HDRI.
const times={
 day:{sky:skyUrl,rotation:skyRotation,direction:solarDirection},
 morning:{sky:morningUrl,rotation:-1.2,direction:measuredDirection(962,349,-1.2)},
 evening:{sky:goldenSkyUrl,rotation:goldenRotation,direction:goldenDirection},
 night:{sky:nightUrl,rotation:-.65,direction:measuredDirection(1231,166,-.65)}
};
/**
 * The unclipped solar disk is appropriate in the visible background but would
 * double count direct sun irradiance in the reflection map. The map used for
 * indirect light is downsampled to 1K and bright solar pixels are bounded in
 * linear space. Ordinary cloud and sky pixels remain unchanged; the directional
 * light provides their missing sun highlight and a real geometric shadow.
 */
function indirectSky(sky:THREE.DataTexture):THREE.DataTexture{
  const src=sky.image.data as Uint16Array;
  const width=sky.image.width,height=sky.image.height;
  const w=Math.floor(width/2),h=Math.floor(height/2),dst=new Uint16Array(w*h*4);
  const decode=THREE.DataUtils.fromHalfFloat,encode=THREE.DataUtils.toHalfFloat;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4;
    let r=0,g=0,b=0;
    for(let oy=0;oy<2;oy++)for(let ox=0;ox<2;ox++){
      const j=((y*2+oy)*width+x*2+ox)*4;
      const cr=decode(src[j]),cg=decode(src[j+1]),cb=decode(src[j+2]);
      const clamp=Math.min(1,6/Math.max(1e-6,cr,cg,cb));
      r+=cr*clamp;g+=cg*clamp;b+=cb*clamp;
    }
    dst[i]=encode(r*.25);dst[i+1]=encode(g*.25);dst[i+2]=encode(b*.25);dst[i+3]=encode(1);
  }
  const tex=new THREE.DataTexture(dst,w,h,THREE.RGBAFormat,THREE.HalfFloatType);
  tex.name='Town10 indirect sky (solar disk bounded, 1K)';
  tex.colorSpace=THREE.LinearSRGBColorSpace;tex.mapping=THREE.EquirectangularReflectionMapping;
  tex.flipY=sky.flipY;tex.minFilter=THREE.LinearFilter;tex.magFilter=THREE.LinearFilter;
  tex.generateMipmaps=false;tex.needsUpdate=true;
  return tex;
}

export async function loadTownDaylight(scene:THREE.Scene,look:DaylightLook='city',time:TimeOfDay='day',cinema=false){
 const preset=times[time],sky=await new HDRLoader().loadAsync(preset.sky);
 if(cinema&&time==='day')lowerDaySky(sky,Math.asin(preset.direction.y));
 if(time==='night')addUrbanLightPollution(sky);
 const env=indirectSky(sky);
 sky.mapping=THREE.EquirectangularReflectionMapping;
 const previousSky=scene.background,previousEnv=scene.environment;
 scene.background=sky;scene.backgroundIntensity=time==='night'?URBAN_NIGHT.backgroundExposure:time==='morning'?.82:time==='evening'?TOWN10_DUSK.backgroundIntensity:look==='world'?1:look==='sandbox'?.95:.92;
 scene.backgroundRotation.y=preset.rotation;
 scene.environment=env;scene.environmentRotation.y=preset.rotation;
 scene.environmentIntensity=time==='night'?.35:time==='morning'?.68:time==='evening'?TOWN10_DUSK.environmentIntensity:look==='world'?1.02:look==='sandbox'?.94:.90;
 if(previousSky instanceof THREE.Texture)previousSky.dispose();
 if(previousEnv&&previousEnv!==previousSky)previousEnv.dispose();
}
/**
 * Tangent-plane snapping stabilises the shadow-map footprint as the player
 * moves. The directional vector never changes when the light's position and
 * target follow the player. All shadow geometry is the original scene mesh
 * (or its authored dynamic fragments), not a fabricated city overlay.
 */
export function createTownDaylight(scene:THREE.Scene,hemi:THREE.HemisphereLight,sun:THREE.DirectionalLight,rim:THREE.DirectionalLight,look:DaylightLook='city',initialTime:TimeOfDay='day',cinema=false){
  const world=look==='world',sandbox=look==='sandbox'||world;
  scene.background=new THREE.Color(0xa1b8d2);
  const direction=new THREE.Vector3(),right=new THREE.Vector3(),vertical=new THREE.Vector3();
  let time=initialTime;
  const zenith=new THREE.Vector3(0,1,0);
  function orientSky(offset:number,aim?:SkyAim){
    const sky=times[time];
    if(aim){
      const {x,z}=sky.direction;
      offset=Math.atan2(z,x)-aim.azimuth;
      const reach=Math.cos(aim.elevation);
      direction.set(Math.cos(aim.azimuth)*reach,Math.sin(aim.elevation),Math.sin(aim.azimuth)*reach);
    }else direction.copy(sky.direction).applyAxisAngle(zenith,offset);
    right.crossVectors(zenith,direction).normalize();
    vertical.crossVectors(direction,right).normalize();
    scene.backgroundRotation.y=scene.environmentRotation.y=sky.rotation+offset;
    sun.position.copy(sun.target.position).addScaledVector(direction,140);
    sun.updateMatrixWorld();sun.shadow.needsUpdate=true;force=true
  }
  function setTime(next:TimeOfDay){
    time=next;direction.copy(times[time].direction);
    scene.fog=new THREE.FogExp2(world?0xabc4d6:0xb6c6d3,world?.0019:sandbox?.00215:.00245);
    hemi.color.set(sandbox?0xd8e9ff:0xdceafa);hemi.groundColor.set(sandbox?0x6b655b:0x54545a);hemi.intensity=world?.70:sandbox?.64:.66;
    sun.color.set(sandbox?0xffefdb:0xfff6e8);sun.intensity=world?3.0:sandbox?3.05:2.85;
    sun.shadow.autoUpdate=false;rim.intensity=sandbox?.09:.12;rim.color.set(0xc4d9f2);
    if(time==='morning'){
      // Real misty 28-degree morning sky; diffuse cool ambient with weak sunlight.
      hemi.color.set(0xcbdff4);hemi.groundColor.set(0x666f70);hemi.intensity=.44;
      sun.color.set(0xffe3bb);sun.intensity=1.40;rim.intensity=.07;
      scene.fog=new THREE.FogExp2(0xb6c4ce,.0073);
    }else if(time==='evening'){
      // Photographed 6-degree low sun and cool upper sky are paired with the
      // actual directional light. Cool shadow fill / warm sun, recognizable
      // facade relief. Further source city tiers naturally blend into haze.
      hemi.color.set(0xaac3f0);hemi.groundColor.set(TOWN10_DUSK.groundColor);hemi.intensity=TOWN10_DUSK.hemiIntensity;
      sun.color.set(0xffbf86);sun.intensity=TOWN10_DUSK.sunIntensity;rim.color.set(0x89a6de);rim.intensity=TOWN10_DUSK.rimIntensity;
      scene.fog=new THREE.FogExp2(duskHazeColor(),TOWN10_DUSK.fogDensity);
    }else if(time==='night'){
      // Low-energy moon and cooler ambient. Lamps and occupied room geometry provide warm local contrast.
      hemi.color.set(0x9ab1d3);hemi.groundColor.set(0x8b655d);hemi.intensity=.34;
      sun.color.set(0xb6c9ea);sun.intensity=.48;rim.color.set(0xb79a91);rim.intensity=.095;
      scene.fog=new THREE.FogExp2(urbanNightFogColor(0),.0068);
    }
    right.crossVectors(new THREE.Vector3(0,1,0),direction).normalize();
    vertical.crossVectors(direction,right).normalize();
    if(time==='day'){sun.shadow.intensity=1;sun.shadow.radius=quality==='low'?1:quality==='medium'?1.15:1.35;}
    if(time==='morning'){sun.shadow.intensity=.72;sun.shadow.radius=2.1;}
    if(time==='night'){sun.shadow.intensity=.77;sun.shadow.radius=1.8;}
    if(time==='evening'){sun.shadow.intensity=TOWN10_DUSK.shadowIntensity;sun.shadow.radius=TOWN10_DUSK.shadowRadius;}
    force=true;sun.shadow.needsUpdate=true;
  }
  const anchor=new THREE.Vector3(),front=new THREE.Vector3(),snapped=new THREE.Vector3();
  const shadowCamera=sun.shadow.camera;
  let quality:Quality='low',span=0,force=true;

  const setQuality=(next:Quality)=>{
    quality=next;
    const settings=qualitySettings[quality];
    const mapSize=cinema?({low:1536,medium:3072,high:4096})[quality]:settings.shadowSize;
    sun.shadow.mapSize.setScalar(mapSize);
    sun.shadow.normalBias=quality==='low'?.023:quality==='medium'?.014:.009;
    sun.shadow.bias=cinema?-.000041:-.00007;
    if(cinema)sun.shadow.normalBias=quality==='low'?.027:quality==='medium'?.019:.015;
    sun.shadow.radius=time==='morning'?2.1:time==='evening'?TOWN10_DUSK.shadowRadius:time==='night'?1.8:quality==='low'?1:quality==='medium'?1.15:1.35;
    sun.shadow.intensity=time==='morning'?.72:time==='evening'?TOWN10_DUSK.shadowIntensity:time==='night'?.77:1;
    force=true;sun.shadow.needsUpdate=true;
  };

  const follow=(pos:THREE.Vector3,forward:THREE.Vector3,frame:number,paused:boolean,efficient=false)=>{
    const preset=qualitySettings[quality];
    if(scene.fog instanceof THREE.FogExp2&&(time==='night'||time==='evening')){scene.fog.density=urbanAerialDensity(time==='night'?.0068:TOWN10_DUSK.fogDensity,pos.y);if(time==='night')urbanNightFogColor(pos.y,scene.fog.color);}
    const interval=!cinema&&efficient&&quality!=='high'?(quality==='medium'?3:4):preset.shadowStep;
    if(!force&&(paused||frame%interval!==0))return;
    // Keep the local street and upcoming corridor in the footprint; retain
    // more ground during elevated flight, without letting a far skyline
    // consume the texture budget when the player is at street level.
    const y=Math.max(0,pos.y);
    const streetSpan=cinema?({low:34,medium:48,high:62})[quality]:efficient&&quality!=='high'?Math.round(preset.halfSpan*.78):preset.halfSpan;
    const nextSpan=streetSpan+Math.round(Math.min(30,y*.42)/2)*2;
    if(nextSpan!==span){
      span=nextSpan;
      Object.assign(shadowCamera,{left:-span,right:span,top:span,bottom:-span,near:1,far:275});
      shadowCamera.updateProjectionMatrix();
    }
    front.copy(forward);front.y=0;if(front.lengthSq()>1e-5)front.normalize();
    anchor.copy(pos);anchor.y=Math.max(0,y*.55)+2;anchor.addScaledVector(front,Math.min(15,span*.33));
    const texel=2*span/sun.shadow.mapSize.x;
    snapped.copy(anchor)
      .addScaledVector(right,Math.round(anchor.dot(right)/texel)*texel-anchor.dot(right))
      .addScaledVector(vertical,Math.round(anchor.dot(vertical)/texel)*texel-anchor.dot(vertical));
    sun.target.position.copy(snapped);
    sun.position.copy(snapped).addScaledVector(direction,140);
    sun.target.updateMatrixWorld();sun.updateMatrixWorld();
    sun.shadow.needsUpdate=true;force=false;
  };
  setTime(initialTime);setQuality('low');follow(new THREE.Vector3(),new THREE.Vector3(1,0,0),0,false);
  return {setQuality,setTime,follow,orientSky,stats:()=>({look,time,sky:times[time].sky,direction:direction.toArray(),shadowSpan:span*2,shadowMap:sun.shadow.mapSize.x,shadowStep:qualitySettings[quality].shadowStep,duskPhotometry:time==='evening'?{backgroundIntensity:TOWN10_DUSK.backgroundIntensity,environmentIntensity:TOWN10_DUSK.environmentIntensity,fogLinear:duskHazeColor().toArray(),fogDensity:TOWN10_DUSK.fogDensity,shadowIntensity:sun.shadow.intensity}:undefined})};
}

export function qualityPixelRatio(quality:Quality){
  const q=qualitySettings[quality],area=Math.max(1,innerWidth*innerHeight);
  return Math.min(window.devicePixelRatio,q.pixelRatio,Math.sqrt(q.pixels/area));
}

/** Cache texture references once; use trilinear mip sampling and bounded
 * anisotropy on eligible authored material maps, preserving source UVs. */
export function collectSurfaceTextures(scene:THREE.Scene){
  const textures=new Set<THREE.Texture>();
  const keys=['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap'] as const;
  scene.traverse(o=>{
    if(!(o as THREE.Mesh).isMesh)return;
    const m=(o as THREE.Mesh).material;
    for(const mat of Array.isArray(m)?m:[m]){
      const p=mat as THREE.MeshStandardMaterial;
      for(const key of keys){
        const tex=p[key];
        if(tex?.isTexture&&tex.generateMipmaps&&tex.minFilter===THREE.LinearMipmapLinearFilter&&tex.magFilter===THREE.LinearFilter)textures.add(tex);
      }
    }
  });
  return textures;
}

export function configureTextureSampling(textures:Set<THREE.Texture>,renderer:Renderer,quality:Quality){
  const limit=renderer instanceof THREE.WebGLRenderer?renderer.capabilities.getMaxAnisotropy():renderer.getMaxAnisotropy();
  const count=Math.max(1,Math.min(limit,qualitySettings[quality].anisotropy));
  for(const t of textures){
    if(t.anisotropy===count)continue;
    t.anisotropy=count;t.needsUpdate=true;
  }
  return count;
}

/**
 * Only the real bus shelter window material is corrected. The authored USD
 * SM_BusStop.usd MI_BusStopWindows/OmniGlass explicitly has cutout opacity
 * .05, pale transmission tint and thin_walled=true. V6's opaque blue metallic
 * conversion was appropriate for opaque skyscraper proxies, not these clear
 * stand-alone panes. Their two thin closed-box shells need only front faces.
 * Use inexpensive dielectric alpha blending (not a full-scene refraction
 * pass) with slight extra opacity to retain visible grazing reflection.
 * Source materials stay the same references so original pieces and debris
 * inherit the correction. No collision, transforms, triangles or UV edits.
 */
export function correctSandboxShelterGlass(scene:THREE.Scene){
  const name='MI_BusStopWindows';
  const materials=new Set<THREE.MeshStandardMaterial>();
  let meshReferences=0,shadowDisabled=0;
  scene.traverse(o=>{
    const mesh=o as THREE.Mesh;if(!mesh.isMesh)return;
    const list=(Array.isArray(mesh.material)?mesh.material:[mesh.material]);
    const matches=list.filter((m):m is THREE.MeshStandardMaterial=>m.name===name&&!!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial);
    if(!matches.length)return;
    meshReferences++;
    if(matches.length===list.length){mesh.castShadow=false;shadowDisabled++;}
    for(const mat of matches){
      if(materials.has(mat))continue;
      materials.add(mat);
      mat.color.setRGB(.876471,.935683,.973653,THREE.LinearSRGBColorSpace);
      mat.metalness=0;mat.roughness=.11;mat.transparent=true;mat.opacity=.14;
      mat.depthWrite=false;mat.side=THREE.FrontSide;mat.forceSinglePass=true;
      mat.needsUpdate=true;
    }
  });
  return {material:name,materials:materials.size,meshReferences,shadowDisabled,opacity:.14,metalness:0,sourceCutoutOpacity:.05};
}

/**
 * Tiny contact-only indirect occlusion. Direct shadows still come from the
 * real sun map. The navigation controller supplies its grounded status and
 * true world-space support height; fade out as soon as feet leave a surface.
 * A sub-metre shallow mask is intentionally preferable to a large floating
 * blob. Depth-testing clips it against higher authored surfaces.
 */
export function createFootContact(scene:THREE.Scene){
  const n=48,data=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const r=Math.hypot((x+.5)/n*2-1,(y+.5)/n*2-1);
    const a=Math.pow(Math.max(0,1-r*r),3.8);
    const i=4*(y*n+x);data[i]=data[i+1]=data[i+2]=0;data[i+3]=Math.round(a*255);
  }
  const tex=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);
  tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearFilter;tex.needsUpdate=true;
  const mat=new THREE.MeshBasicMaterial({map:tex,transparent:true,opacity:0,depthWrite:false,depthTest:true,toneMapped:false});
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(.86,.78),mat);
  mesh.name='Player contact-only occlusion';
  mesh.rotation.set(-Math.PI/2,0,0);mesh.visible=false;mesh.renderOrder=1;
  scene.add(mesh);
  const update=(pos:THREE.Vector3,forward:THREE.Vector3,grounded:boolean,dt:number)=>{
    if(grounded){
      mesh.position.copy(pos);mesh.position.y-=.009;
      mesh.rotation.set(-Math.PI/2,0,Math.atan2(forward.x,-forward.z));
      mat.opacity=THREE.MathUtils.lerp(mat.opacity,.22,1-Math.exp(-dt*20));
    }else mat.opacity=0;
    mesh.visible=mat.opacity>.01;
  };
  return {update};
}
