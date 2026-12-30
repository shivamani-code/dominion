import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {TOWN10_DUSK,duskHazeColor,roomEmissionIntensity,fallbackApartmentEmission,whiteApertureLevel,whiteApertureExposure,authoredDampRoughness,createDuskStoneFinish} from '../src/town10-dusk-look.ts';
import {createTownDaylight} from '../src/lighting.ts';
import {createDetachedRoomMaterialCache} from '../src/town10-detached-room.ts';
const base='public/assets/environment-town10/',source=JSON.parse(fs.readFileSync(base+'town10-v6.gltf'));
const materialIndex=source.materials.findIndex(m=>m.name==='IM_Block13_F01');
const sourceMaterial=source.materials[materialIndex];
const packedIndex=sourceMaterial.pbrMetallicRoughness.metallicRoughnessTexture.index;
const textureFile=t=>source.images[source.textures[t.index].source??source.textures[t.index].extensions.EXT_texture_webp.source].uri;
function quantile(a,p){a.sort((x,y)=>x-y);return a[Math.round((a.length-1)*p)]}
test('Real photographic sunset HDR median verifies exposed evening haze once, no mismatched fog or added lights',()=>{
 const file=fs.readFileSync('public/assets/lighting/qwantani_sunset_puresky_2k.hdr'),im=new HDRLoader().parse(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength)),values=[[],[],[]];
 for(let y=Math.floor(im.height*.47);y<im.height*.50;y+=2)for(let x=0;x<im.width;x+=3){let index=(y*im.width+x)*4;for(let c=0;c<3;c++)values[c].push(T.DataUtils.fromHalfFloat(im.data[index+c]))}
 const median=values.map(a=>quantile(a,.5));assert.ok(median.every((v,i)=>Math.abs(v-TOWN10_DUSK.horizonLinear[i])<.0001));
 const exposed=median.map(v=>v*TOWN10_DUSK.backgroundIntensity),col=duskHazeColor().toArray();
 assert.ok(col.every((v,i)=>Math.abs(v-exposed[i])<.00001));
 const old=new T.Color(0x9c818d).toArray(),oldExposed=median.map(v=>v*.43),dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
 assert.ok(dist(col,exposed)<.00001&&dist(old,oldExposed)>.08);
 const scene=new T.Scene(),h=new T.HemisphereLight(),s=new T.DirectionalLight(),rim=new T.DirectionalLight();scene.add(h,s,s.target,rim);
 const rig=createTownDaylight(scene,h,s,rim,'world','day'),snap=()=>({fog:scene.fog.color.toArray(),density:scene.fog.density,hemi:h.intensity,key:s.intensity,rim:rim.intensity,shadow:s.shadow.intensity,radius:s.shadow.radius,dir:rig.stats().direction});
 rig.setQuality('medium');const day=snap(),lightCount=scene.children.filter(v=>v.isLight).length;
 rig.setTime('morning');rig.setQuality('medium');const morning=snap();
 rig.setTime('night');rig.setQuality('medium');const night=snap();
 rig.setTime('evening');rig.setQuality('medium');const dusk=snap();
 assert.equal(dusk.key,TOWN10_DUSK.sunIntensity);assert.equal(dusk.hemi,TOWN10_DUSK.hemiIntensity);assert.ok(dusk.key/dusk.hemi>2);
 assert.deepEqual(dusk.fog,col);assert.equal(dusk.shadow,TOWN10_DUSK.shadowIntensity);assert.equal(s.shadow.mapSize.x,2048);
 assert.equal(scene.children.filter(v=>v.isLight).length,lightCount);
 for(const [time,before] of [['day',day],['morning',morning],['night',night]]){rig.setTime(time);rig.setQuality('medium');assert.deepEqual(snap(),before)}
 console.log('Actual HDR horizon',{median,oldExposed,oldFog:old,newExposed:exposed,newFog:col});
});
test('Source texture channel integrity: corrected local 512x512 map alters only named dielectric stone G, R/B identical',()=>{
 assert.equal(sourceMaterial.pbrMetallicRoughness.roughnessFactor,1);assert.equal(sourceMaterial.pbrMetallicRoughness.metallicFactor,1);
 const usages=[];for(const m of source.materials)for(const [k,t] of Object.entries({...m.pbrMetallicRoughness,...m})){if(t&&typeof t==='object'&&t.index===packedIndex)usages.push([m.name,k]);}
 assert.deepEqual(usages,[['IM_Block13_F01','metallicRoughnessTexture'],['IM_Block13_F01','occlusionTexture']]);
 const original=base+textureFile(sourceMaterial.pbrMetallicRoughness.metallicRoughnessTexture),derived=new URL('../src/assets/town10-block13-stone-orm.png',import.meta.url);
 const decode=f=>execFileSync('ffmpeg',['-v','error','-i',f,'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],{maxBuffer:4e6});
 const a=decode(original),b=decode(decodeURIComponent(derived.pathname.replace(/^\/([A-Za-z]:)/,'$1')));
 assert.equal(a.length,b.length);assert.equal(a.length,512*512*3);
 let changes=0,difference=0;for(let i=0;i<a.length;i+=3){
   assert.equal(a[i],b[i],'AO altered');assert.equal(a[i+2],b[i+2],'metal mask altered');
   assert.ok(b[i+1]>=a[i+1],'source roughness unexpectedly lower');
   if(a[i+1]!==b[i+1]){changes++;assert.ok(a[i+2]/255<=.27);difference+=b[i+1]-a[i+1];}
 }
 assert.equal(changes,164942);assert.ok(difference>10000000);
 assert.equal(crypto.createHash('sha256').update(fs.readFileSync(original)).digest('hex'),'5e229d828d035a4f88f3ca0d884ac32446a71cf82f901439099cbc96728c7d35');
 assert.equal(crypto.createHash('sha256').update(fs.readFileSync(derived)).digest('hex'),'f0831ee7b23c6bbcedb0f5e80a513cfba73b5aacea457432a3f8b826a396f49e');
 console.log('Exact packed source bytes', {changes,redBlueDifference:0,extraDiskBytes:fs.statSync(derived).size});
});
/** Actual source primitive/material/texture association; copy just one small
 * genuine primitive's accessors from authorized local glTF/binary. Only the
 * CPU image decode surface is stubbed, no invented shader/material. */
async function loadRealSourceMaterial(){
 globalThis.self=globalThis;globalThis.createImageBitmap=async()=>({width:512,height:512,close(){}});
 globalThis.ProgressEvent??=class{constructor(type,props){Object.assign(this,props)}};
 const all=source.meshes.flatMap(m=>m.primitives.filter(p=>p.material===materialIndex).map(p=>({p,m})));
 const sample=all.sort((a,b)=>source.accessors[a.p.indices].count-source.accessors[b.p.indices].count)[0];
 const p=structuredClone(sample.p),fd=fs.openSync(base+source.buffers[0].uri,'r'),parts=[],bufferViews=[],accessors=[],accessorMap=new Map(),views=new Map();let offset=0;
 function copyAccessor(i){
  if(accessorMap.has(i))return accessorMap.get(i);
  const a=structuredClone(source.accessors[i]),old=a.bufferView;
  if(!views.has(old)){
    const v=structuredClone(source.bufferViews[old]),data=Buffer.alloc(v.byteLength);fs.readSync(fd,data,0,data.length,v.byteOffset??0);
    const pad=(4-offset%4)%4;if(pad){parts.push(Buffer.alloc(pad));offset+=pad}
    v.buffer=0;v.byteOffset=offset;offset+=data.length;views.set(old,bufferViews.length);bufferViews.push(v);parts.push(data);
  }
  a.bufferView=views.get(old);const j=accessors.length;accessors.push(a);accessorMap.set(i,j);return j;
 }
 for(const k of Object.keys(p.attributes))p.attributes[k]=copyAccessor(p.attributes[k]);
 p.indices=copyAccessor(p.indices);p.material=0;fs.closeSync(fd);
 const bytes=Buffer.concat(parts),m=structuredClone(sourceMaterial),textures=[],images=[],texMap=new Map(),imgMap=new Map();
 for(const t of [m.pbrMetallicRoughness.baseColorTexture,m.pbrMetallicRoughness.metallicRoughnessTexture,m.normalTexture,m.occlusionTexture]){
  const index=t.index;if(!texMap.has(index)){
    const tex=structuredClone(source.textures[index]),src=tex.extensions?.EXT_texture_webp?.source??tex.source;
    if(!imgMap.has(src)){const f=source.images[src].uri,img={uri:'data:image/webp;base64,'+fs.readFileSync(base+f).toString('base64')};imgMap.set(src,images.length);images.push(img);}
    if(tex.extensions?.EXT_texture_webp)tex.extensions.EXT_texture_webp.source=imgMap.get(src);else tex.source=imgMap.get(src);
    texMap.set(index,textures.length);textures.push(tex);
  }
  t.index=texMap.get(index);
 }
 const gltf={asset:{version:'2.0'},extensionsUsed:['EXT_texture_webp'],extensionsRequired:['EXT_texture_webp'],scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:sample.m.name}],meshes:[{name:sample.m.name,primitives:[p]}],materials:[m],textures,images,samplers:source.samplers,bufferViews,accessors,buffers:[{byteLength:bytes.length,uri:'data:application/octet-stream;base64,'+bytes.toString('base64')}]};
 const parsed=await new GLTFLoader().parseAsync(JSON.stringify(gltf),'');let mesh;parsed.scene.traverse(n=>{if(n.isMesh)mesh=n});
 assert.ok(mesh&&mesh.material.name==='IM_Block13_F01');return {parsed,mesh};
}
test('Actual source GLTF material + off-scene clones preserve all material/texture/UV identities, exact day/morning and repeated switching, one load',async()=>{
 const {parsed,mesh}=await loadRealSourceMaterial(),m=mesh.material,scene=new T.Scene();scene.add(parsed.scene);
 const color=m.map,norm=m.normalMap,rough=m.roughnessMap,metal=m.metalnessMap,ao=m.aoMap,sourceImage=rough.image,uv=mesh.geometry.attributes.uv;
 assert.ok(color&&norm&&rough&&metal&&ao);assert.equal(rough.source,metal.source);assert.equal(rough.source,ao.source);
 assert.deepEqual(parsed.parser.associations.get(m),{materials:0});
 const hidden=m.clone(),hiddenColor=hidden.color.clone();hidden.color.multiplyScalar(.28);hidden.emissiveIntensity=0;
 const baseTexture={repeat:rough.repeat.toArray(),offset:rough.offset.toArray(),wrapS:rough.wrapS,wrapT:rough.wrapT,flipY:rough.flipY,channel:rough.channel,colorSpace:rough.colorSpace,filter:[rough.minFilter,rough.magFilter]};
 const image={width:512,height:512,source:'derived-fixture'},newTex=new T.Texture(image);let loads=0,disposes=0,resolve;
 newTex.addEventListener('dispose',()=>disposes++);
 const finish=await createDuskStoneFinish(scene,'day',()=>{loads++;return new Promise(r=>resolve=r)});
 assert.equal(loads,0);assert.equal(rough.image,sourceImage);
 const first=finish.setTime('evening');const second=finish.setTime('night');await finish.setTime('day');resolve(newTex);await Promise.all([first,second]);
 assert.equal(rough.image,sourceImage);assert.equal(loads,1);assert.equal(disposes,1);
 for(const time of ['evening','night','day','morning','evening','day','night']){
   await finish.setTime(time);
   assert.equal(m.map,color);assert.equal(m.normalMap,norm);assert.equal(m.roughnessMap,rough);assert.equal(m.metalnessMap,metal);assert.equal(m.aoMap,ao);
   assert.equal(mesh.geometry.attributes.uv,uv);
   assert.equal(rough.image,['night','evening'].includes(time)?image:sourceImage);
   assert.equal(hidden.roughnessMap,rough);assert.equal(hidden.roughnessMap.image,rough.image);
   assert.ok(hidden.color.equals(hiddenColor.clone().multiplyScalar(.28)));assert.equal(hidden.emissiveIntensity,0);
   assert.deepEqual({repeat:rough.repeat.toArray(),offset:rough.offset.toArray(),wrapS:rough.wrapS,wrapT:rough.wrapT,flipY:rough.flipY,channel:rough.channel,colorSpace:rough.colorSpace,filter:[rough.minFilter,rough.magFilter]},baseTexture);
 }
 assert.equal(loads,1);assert.equal(finish.stats().extraGPUTextureSamples,0);assert.equal(finish.stats().sourceImages,1);
 const other=new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial({name:'foreign-test',roughnessMap:rough}));scene.add(other);
 await finish.setTime('evening');assert.equal(rough.image,sourceImage);assert.equal(finish.stats().foreign,1);
 scene.remove(other);await finish.setTime('evening');assert.equal(rough.image,image);
 await finish.setTime('day');assert.equal(rough.image,sourceImage);assert.equal(hidden.roughnessMap.image,sourceImage);
 console.log('Real source GLTF atlas references and bounded load',finish.stats());
});
test('Authentic source room classes remain night-brighter, off/defeated room state cannot gain fake light, individual authored asphalt roughness',()=>{
 const names=source.materials.map(m=>m.name).filter(n=>/^(?:MI_IntreiorBlock(?:12|14)_01|MI_HotelRoom_0[12](?:_Inst)?|MI_HotelReception|MI_SkyScraper_ON2|MI_Interior_01|MI_FakeInterior_0[12](?:_2|_Inst[12]?)?|MI_Ap_Interior02)$/i.test(n));
 assert.ok(names.length>8);for(const n of names)for(const seed of [0,.2,.8,1]){
   const evening=roomEmissionIntensity(n,'evening',seed),night=roomEmissionIntensity(n,'night',seed);assert.ok(evening>0&&night>evening&&evening<1.25&&night<2.0);
   const actual=new T.MeshStandardMaterial({name:n,emissive:new T.Color(0xffcb82),emissiveIntensity:evening});
   const cache=createDetachedRoomMaterialCache(),off=cache.forSource(actual);
   actual.emissiveIntensity=night;assert.equal(off.emissiveIntensity,0);assert.equal(off.emissive.getHex(),0);assert.notEqual(off,actual);
 }
 assert.ok(roomEmissionIntensity('MI_HotelRoom_01','evening',.5)>roomEmissionIntensity('MI_SkyScraper_ON2','evening',.5));
 assert.ok(whiteApertureLevel(.1)<whiteApertureLevel(.9)&&whiteApertureExposure('night')>whiteApertureExposure('evening'));
 assert.ok(fallbackApartmentEmission('night')>fallbackApartmentEmission('evening'));
 assert.equal(authoredDampRoughness('MI_Asphalt08','evening'),.99);
 assert.ok(authoredDampRoughness('MI_Road_01','evening')<authoredDampRoughness('MI_Asphalt08','evening'));
 assert.equal(authoredDampRoughness('other','evening'),1);
 const windows=fs.readFileSync(new URL('../src/city-white-windows.ts',import.meta.url),'utf8');
 assert.match(windows,/hash\(apSeed\)<\.40\)continue/);assert.match(windows,/s\.owners\.some\(c=>c\.loose\)/);assert.match(windows,/hidden\?hiddenMatrix:s\.matrix/);
 const city=fs.readFileSync(new URL('../src/city-night.ts',import.meta.url),'utf8');
 assert.match(city,/m\.emissive\.copy\(o\.emission\)/);assert.match(city,/m\.roughness=o\.roughness/);
});
