import * as T from 'three';
import {loadRoomLights,roomStyle} from './patrol-room-light.ts';
import {createPracticalBank} from './patrol-practical-bank.ts';
import {createTownIrradiance,fitTownIrradiance} from './town10-irradiance.ts';
import {createTownFacadeBounce} from './town-facade-bounce.ts';
import {createWhiteWindowLights} from './city-white-windows';
import type {CityDestructionIndex} from './town10-city-destruction';
import type {Quality,TimeOfDay} from './lighting';
import {roomEmissionIntensity,fallbackApartmentEmission,authoredDampRoughness,roomLightTint,roomLightExposure} from './town10-dusk-look.ts';
type Lamp={head:T.Vector3,ground:T.Vector3,color:T.Color,radius:number,yaw:number,kind?:'display'};
// Verified pairs from source primitive-material associations. The occupied and dark
// cards are alternate AUTHOR-made physical planes, not generated grids on the walls.
const exactRooms=/^(?:MI_IntreiorBlock(?:12|14)_01|MI_HotelRoom_0[12](?:_Inst)?|MI_HotelReception|MI_SkyScraper_ON2|MI_Interior_01|MI_FakeInterior_0[12](?:_2|_Inst[12]?)?|MI_Ap_Interior02)$/i;
const darkRooms=/^(?:MI_IntreiorBlock(?:12|14)_01_Off|MI_HotelRoom_0[12]_Off(?:_Inst)?|MI_SkyScraper_OFF2|MI_Interior_01_Off|MI_FakeInterior_0[12]_Off(?:_1|_Inst)?|MI_Ap_Interior02_Off)$/i;
const roomGlazing=/^(?:MI_Block14_Glass|MI_Glass_Block12|MI_Hotel_Glass1?|MI_Skyscraper_0[123]_Glass|MI_SKY_05_Glass|MI_Ap_Glass)$/i;
const opaqueGlazing=/^MI_Glass_Apartment04$/i;
const lightboxes=/^(?:M_LightBox|M_Building_Master_Inst)$/i;
const carLens=/^Vh_Car_(?:MiniCooperS|SeatLeon)_Light(?:Back|Front)Mat_BaseColor_Mat$/i;
const shopTextures=import.meta.glob('./assets/street-display-*.webp',{eager:true,query:'?url',import:'default'}) as Record<string,string>;
const localPaneUrl=new URL('./assets/town10-apartment-window-mask.png',import.meta.url).href;
const asphalt=/^(?:MI_Road_01|MI_Asphalt08|M_Asphalt01)$/i;
const streetName=/SM_(?:Streetlight[23]_group[123]|parkLightV2)/i;
const hash=(x:number)=>{const f=Math.sin(x*131.57+41.937)*43758.5453;return f-Math.floor(f)};
function practicalHaloTexture(){
 const n=96,a=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const dx=(x+.5)/n*2-1,dy=(y+.5)/n*2-1,r2=dx*dx+dy*dy,i=(y*n+x)*4;
   // Compact bright filament, scattered air skirt. Fade at outer edge;
   // no broad fog-glow applied to unlit geometry.
   const light=Math.max(0,.64*Math.exp(-r2*23)+.26*Math.exp(-r2*7.8)+.10*Math.exp(-r2*3)-.005);
   a[i]=a[i+1]=a[i+2]=255;a[i+3]=Math.round(Math.min(1,light)*255);
 }const tex=new T.DataTexture(a,n,n,T.RGBAFormat);tex.colorSpace=T.SRGBColorSpace;tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true;return tex;
}
/** Street sockets are extracted from real source hierarchy and per-instance matrices,
 * even when the loader subsequently batches source visibility. No arbitrary new posts. */
function sourceLamps(scene:T.Scene):Lamp[]{
 const root=scene.getObjectByName('CARLA Town10HD / original authored layout');const lamps:Lamp[]=[],seen=new Set<string>(),local=new T.Matrix4(),world=new T.Matrix4();
 root?.updateWorldMatrix(true,true);
 for(const node of root?.children[0]?.children??[]){
   if(!streetName.test(node.name))continue;let sample:T.Mesh|undefined;
   node.traverse(n=>{const m=n as T.Mesh;if(m.isMesh&&!sample)sample=m});if(!sample)continue;
   const m=sample as T.Mesh;const inst=m as T.InstancedMesh;
   const park=/parkLight/i.test(node.name),wide=/group3/i.test(node.name),tall=/group1/i.test(node.name),double=/Streetlight2/i.test(node.name);
   const offsets=park?[[-.53,0,3.76],[.53,0,3.76]]:wide?(double?[[-2.43,0,7.93],[2.43,0,7.93]]:[[3.16,0,7.56]]):tall?[[.81,0,12.14],[-.81,0,12.14]]:[[.88,.30,4.25]];
   for(let j=0;j<(inst.isInstancedMesh?inst.count:1);j++){
     world.copy(m.matrixWorld);if(inst.isInstancedMesh){inst.getMatrixAt(j,local);world.multiply(local)}
     const base=new T.Vector3().applyMatrix4(world);
     for(const [x,y,z] of offsets){const head=new T.Vector3(x,y,z).applyMatrix4(world);
       const dy=head.y-base.y;if(dy<2.4||dy>15)continue;
       const key=head.toArray().map(c=>Math.round(c*2)).join('/');if(seen.has(key))continue;seen.add(key);
       const ground=new T.Vector3(head.x,base.y+.055,head.z);const color=new T.Color(park?0xffcc85:wide?0xffbf73:tall?0xffd49a:0xe2edff);
       const dx=head.x-base.x,dz=head.z-base.z;const yaw=Math.hypot(dx,dz)>.3?Math.atan2(dx,dz):0;
       lamps.push({head,ground,color,radius:park?5:wide?9:tall?11:7,yaw});
     }
   }
 }return lamps;
}
/** Original standing advertisements emit from their actual sign panel, not from
 * an arbitrary road coordinate or full facade. Use transformed geometry bounds,
 * only named source meshes with the sign material. No new display geometry. */
export function sourceDisplaySockets(scene:T.Scene):Lamp[]{
 const root=scene.getObjectByName('CARLA Town10HD / original authored layout'),out:Lamp[]=[],seen=new Set<string>();
 const world=new T.Matrix4(),instMatrix=new T.Matrix4(),center=new T.Vector3(),size=new T.Vector3(),origin=new T.Vector3();
 root?.updateWorldMatrix(true,true);
 for(const node of root?.children[0]?.children??[]){
   if(!/^SM_LightBox[12]_\(/i.test(node.name))continue;
   node.traverse(o=>{const mesh=o as T.Mesh;
     if(!mesh.isMesh||!(Array.isArray(mesh.material)?mesh.material:[mesh.material]).some(m=>m.name==='M_LightBox'&&(m as T.MeshStandardMaterial).map))return;
     const g=mesh.geometry;if(!g.boundingBox)g.computeBoundingBox();if(!g.boundingBox)return;g.boundingBox.getCenter(center);g.boundingBox.getSize(size);
     if(size.lengthSq()<.3)return;
     const im=mesh as T.InstancedMesh;
     for(let i=0;i<(im.isInstancedMesh?im.count:1);i++){
       world.copy(mesh.matrixWorld);if(im.isInstancedMesh){im.getMatrixAt(i,instMatrix);world.multiply(instMatrix);}
       if(Math.abs(world.determinant())<1e-7)continue;const head=center.clone().applyMatrix4(world);origin.setFromMatrixPosition(world);
       if(head.y-origin.y<.22||head.y-origin.y>4.4)continue;
       const key=head.toArray().map(n=>Math.round(n*20)).join('/');if(seen.has(key))continue;seen.add(key);
       const color=new T.Color(/LightBox2/i.test(node.name)?0xf5be87:0xb8d9ff);
       out.push({head,ground:origin.clone(),color,radius:3.6,yaw:0,kind:'display'});
     }});
 }
 return out;
}
/** Visible sources and low-cost floor irradiance proxy; nearby 3 unshadowed point
 * lights genuinely shade PBR geometry and the character. No per-lamp shadow map. */
export async function createCityNight(scene:T.Scene,quality:Quality,city?:CityDestructionIndex,stableLights=false){
 const roomArt=await loadRoomLights();
 const whiteWindows=createWhiteWindowLights(scene,city,roomArt.atlas);
 const lamps=sourceLamps(scene),displays=sourceDisplaySockets(scene),practicals=[...lamps,...displays],group=new T.Group();group.name='Town10 actual luminaire and room lighting';scene.add(group);
 const bulbs=new T.InstancedMesh(new T.SphereGeometry(1,8,6),new T.MeshBasicMaterial({color:0xffffff}),Math.max(1,lamps.length));bulbs.name='Bulbs at actual Town10 source sockets';bulbs.count=lamps.length;
 const atlas=createTownIrradiance(practicals,city),streetLighting=fitTownIrradiance(scene,atlas),facadeBounce=createTownFacadeBounce(scene,atlas);
 const mat=new T.Matrix4(),scale=new T.Vector3(),identity=new T.Quaternion();
 for(let i=0;i<lamps.length;i++){const l=lamps[i];mat.compose(l.head,identity,scale.set(.22,.085,.145));bulbs.setMatrixAt(i,mat);bulbs.setColorAt(i,l.color.clone().multiplyScalar(2.5));}
 bulbs.instanceMatrix.needsUpdate=true;bulbs.computeBoundingSphere();group.add(bulbs);
 const lights=Array.from({length:3},()=>new T.PointLight(0xffda9d,0,20,2));for(const l of lights){l.name='Nearest real streetlamp Ãƒâ€šÃ‚Â· local PBR irradiance';(stableLights?scene:group).add(l)}
 const haloMaterial=new T.MeshBasicMaterial({map:practicalHaloTexture(),color:0xffffff,transparent:true,depthWrite:false,depthTest:true,blending:T.AdditiveBlending,opacity:.70,toneMapped:false});
 const halos=new T.InstancedMesh(new T.PlaneGeometry(1,1),haloMaterial,Math.max(1,lamps.length));
 halos.name='Distance-scaled lens glows at actual streetlight heads';halos.count=lamps.length;halos.frustumCulled=false;group.add(halos);
 const loader=new T.TextureLoader();const paneMask=await loader.loadAsync(localPaneUrl);
 paneMask.colorSpace=T.SRGBColorSpace;paneMask.flipY=false;paneMask.wrapS=paneMask.wrapT=T.RepeatWrapping;
 paneMask.name='Apartment04 occupied glass islands / source UV mask';
 const rooms=new Set<T.MeshStandardMaterial>(),off=new Set<T.MeshStandardMaterial>(),glass=new Set<T.MeshStandardMaterial>(),fallbackGlass=new Set<T.MeshStandardMaterial>(),wet=new Set<T.MeshStandardMaterial>(),signs=new Set<T.MeshStandardMaterial>(),lenses=new Set<T.MeshStandardMaterial>(),shops=new Map<T.MeshStandardMaterial,T.Texture>(),shopMaps=new Map<string,T.Texture>();
 await Promise.all(Object.entries(shopTextures).map(async ([path,url])=>{const name=path.split('street-display-').at(-1)!.replace('.webp','');
   try{const tex=await loader.loadAsync(url);tex.flipY=false;tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;shopMaps.set(name,tex)}catch(err){console.warn('Missing optional source display texture',name,err);}
 }));
 const originals=new Map<T.MeshStandardMaterial,{emission:T.Color,emissionMap:T.Texture|null,emissionIntensity:number,transparent:boolean,opacity:number,depthWrite:boolean,roughness:number,metalness:number,forceSinglePass:boolean}>();
 scene.traverse(n=>{const mesh=n as T.Mesh;if(!mesh.isMesh)return;for(const item of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
   const m=item as T.MeshStandardMaterial;if(!m?.isMeshStandardMaterial||originals.has(m))continue;
   if(exactRooms.test(m.name))rooms.add(m);else if(darkRooms.test(m.name))off.add(m);else if(roomGlazing.test(m.name))glass.add(m);else if(opaqueGlazing.test(m.name))fallbackGlass.add(m);else if(asphalt.test(m.name))wet.add(m);else if(lightboxes.test(m.name)&&m.map)signs.add(m);else if(carLens.test(m.name)&&m.map)lenses.add(m);else if(m.map&&shopMaps.has(m.name)){shops.set(m,shopMaps.get(m.name)!);}else continue;
   originals.set(m,{emission:m.emissive.clone(),emissionMap:m.emissiveMap,emissionIntensity:m.emissiveIntensity,transparent:m.transparent,opacity:m.opacity,depthWrite:m.depthWrite,roughness:m.roughness,metalness:m.metalness,forceSinglePass:m.forceSinglePass});
 }});
 const bank=createPracticalBank(practicals,lights.length),scratchColor=new T.Color();
 let current:TimeOfDay='day',preset=quality,lastFrame=-100,active=0,activeDisplays=0,previousTime=0;
 function setTime(next:TimeOfDay){
   current=next;whiteWindows.setTime(next);const night=next==='night',evening=next==='evening';group.visible=night||evening;streetLighting.setTime(next);facadeBounce.setTime(next);
   for(const [m,o] of originals){m.emissive.copy(o.emission);m.emissiveMap=o.emissionMap;m.emissiveIntensity=o.emissionIntensity;m.transparent=o.transparent;m.opacity=o.opacity;m.depthWrite=o.depthWrite;m.roughness=o.roughness;m.metalness=o.metalness;m.forceSinglePass=o.forceSinglePass;
      if(night||evening){
         if(rooms.has(m)){
           m.emissive.set(roomLightTint(m.name));
           const nameSeed=Array.from(m.name).reduce((s,c)=>s*1.07+c.charCodeAt(0),0);
           m.emissiveIntensity=roomEmissionIntensity(m.name,night?'night':'evening',hash(nameSeed));
           // glTF's ON cards have real UV islands but no texture. Restore visual
           // room depth on those existing apertures only; no fake holes or models.
           const kind=roomStyle(m.name),room=kind&&roomArt.rooms.get(kind);
           if(room&&!o.emissionMap){m.emissiveMap=room;m.emissiveIntensity=roomLightExposure(m.name,night?'night':'evening',hash(nameSeed));}
         }
         if(off.has(m)){m.emissive.set(0x7889b0);m.emissiveIntensity=night?.006:.005;}
         if(glass.has(m)){// actual interior ON/OFF cards exist behind these particular panes
           m.transparent=true;m.depthWrite=false;m.forceSinglePass=true;m.opacity=night?.10:.16;m.metalness=.08;m.roughness=.25;
         }
         if(fallbackGlass.has(m)){m.emissive.set(0xffddb0);m.emissiveMap=paneMask;m.emissiveIntensity=fallbackApartmentEmission(night?'night':'evening');}
         // Retain the actual existing sign/lens textures. No new logos or fabricated moving traffic.
         if(shops.has(m)){m.emissive.set(0xffe2bc);m.emissiveMap=shops.get(m)!;m.emissiveIntensity=night?1.51:1.34;}
         if(signs.has(m)){m.emissiveMap=m.map;m.emissive.set(0xffead7);m.emissiveIntensity=night?1.24:1.04;}
         if(lenses.has(m)){m.emissiveMap=m.map;m.emissive.set(0xffffff);m.emissiveIntensity=night?.60:.33;}
         if((night||evening)&&wet.has(m)){m.roughness*=authoredDampRoughness(m.name,night?'night':'evening');/* distinct source road/asphalt masks retain their real texture roughness */ }
      }
      m.needsUpdate=true;
   }
   lastFrame=-100;active=0;activeDisplays=0;bank.clear();previousTime=0;for(const l of lights)l.intensity=0;
 }
 const update=(pos:T.Vector3,frame:number,viewRotation:T.Quaternion)=>{
   whiteWindows.update();if(!group.visible)return;atlas.update(frame);
   const sample=frame-lastFrame>=8||frame<lastFrame,now=performance.now()*.001;
   if(sample)bank.select(pos,preset==='low'?1:3);
   const slots=bank.step(previousTime?now-previousTime:1/60);previousTime=now;active=0;activeDisplays=0;
   for(let i=0;i<lights.length;i++){const l=lights[i],s=slots[i];if(s.source<0||s.gain<=0){l.intensity=0;continue;}
      const lamp=practicals[s.source];l.position.copy(lamp.head);l.color.copy(lamp.color);l.distance=lamp.radius*2.7;
      l.intensity=(lamp.kind==='display'?(current==='night'?25:19):(current==='night'?98:82)*Math.min(1,lamp.radius/7))*s.gain;active++;if(lamp.kind==='display')activeDisplays++;}
   if(!sample)return;lastFrame=frame;
   haloMaterial.opacity=current==='night'?.91:.74;
   const showHalo=preset!=='low';halos.visible=showHalo;
   if(showHalo){
     for(let i=0;i<lamps.length;i++){
       const l=lamps[i],d=l.head.distanceTo(pos);
       const size=T.MathUtils.clamp(1.05+d*.032,1.05,5.2);
       mat.compose(l.head,viewRotation,scale.set(size,size,1));halos.setMatrixAt(i,mat);
       halos.setColorAt(i,scratchColor.copy(l.color).multiplyScalar(1.65+1.30*T.MathUtils.smoothstep(d,16,70)));
       // Physical lamp highlights remain at the source; road irradiance
       // is independent of camera distance and evaluated on the true material.
     }
     halos.instanceMatrix.needsUpdate=true;if(halos.instanceColor)halos.instanceColor.needsUpdate=true;

   }

 };
 setTime('day');
 return {setTime,update,setQuality:(q:Quality)=>{preset=q;lastFrame=-100;},stats:()=>({time:current,sourceSockets:lamps.length,sourceDisplaySockets:displays.length,activeDisplays,activeLights:active,litRoomMaterials:rooms.size,originalRoomMaps:roomArt.rooms.size,activeTexturedRoomMaterials:[...rooms].filter(m=>m.emissiveMap&&m.emissiveIntensity>0).length,darkRoomMaterials:off.size,transparentGlazing:glass.size,proxyGlazing:fallbackGlass.size,streetSpill:group.visible,irradiance:streetLighting.stats(),facadeBounce:facadeBounce.stats(),whiteWindows:whiteWindows.stats(),shopDisplayMaterials:shops.size,signMaterials:signs.size,carLensMaterials:lenses.size,farHaloCount:halos.visible&&group.visible?halos.count:0,roomGeometry:'verified original ON/OFF cards; exact pane UV mask only on apartment fallback'})};
}
