import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';import fs from 'node:fs';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {URBAN_NIGHT,urbanScatter,urbanNightFogColor,urbanAerialDensity,addUrbanLightPollution} from '../src/town-urban-atmosphere.ts';
import {heroSkyExposure} from '../src/city-finish.ts';
import {createTownIrradiance} from '../src/town10-irradiance.ts';
import {createTownFacadeBounce} from '../src/town-facade-bounce.ts';
import {createTownCinematicRenderer,townFilmSettings} from '../src/town-cinematic-renderer.ts';
test('Urban photographic-night atmosphere changes actual HDR horizon in linear space; preserves source photo angular detail, alpha and disk',()=>{
 const name='src/assets/qwantani_moon_noon_puresky_2k.hdr',file=fs.readFileSync(name),parsed=new HDRLoader().parse(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength)),sky=new T.DataTexture(parsed.data,parsed.width,parsed.height,T.RGBAFormat,T.HalfFloatType);
 const w=parsed.width,h=parsed.height,original=parsed.data.slice(),q=(x,y,k=0)=>(y*w+x)*4+k;
 addUrbanLightPollution(sky);
 const y=Math.floor(h*.48),a=q(1060,y),b=q(150,y);
 const expected=URBAN_NIGHT.scatter[0]*urbanScatter((.5-(y+.5)/h)*Math.PI),d=T.DataUtils.fromHalfFloat;
 assert.ok(Math.abs(d(parsed.data[a])-d(original[a])-expected)<.002);
 assert.ok(Math.abs((d(parsed.data[a])-d(parsed.data[b]))-(d(original[a])-d(original[b])))<.003);
 assert.equal(parsed.data[a+3],original[a+3]);
 const moon=q(1231,166);assert.ok(Math.abs(d(parsed.data[moon])-d(original[moon]))<.01);
 const fog=urbanNightFogColor(42),ground=urbanNightFogColor(0);assert.ok(fog.r>fog.b&&fog.r>=ground.r&&urbanAerialDensity(.0068,65)<.0068);assert.equal(urbanAerialDensity(.0068,0),.0068);
 assert.ok(heroSkyExposure('night','cloth')>.9&&heroSkyExposure('night','plate')>.60);
 assert.deepEqual(fs.readFileSync(name),file);
});
test('Facade bounce consumes actual shared atlas and world position, only named architectural materials; no new geometry or direct lights',()=>{
 const s=new T.Scene(),atlas=createTownIrradiance([],undefined,{extent:16,resolution:64}),m=new T.MeshStandardMaterial({name:'MI_Block14_v1',map:new T.Texture()}),unknown=new T.MeshStandardMaterial({name:'material_6'}),glass=new T.MeshStandardMaterial({name:'MI_Hotel_Glass'}),g=new T.BoxGeometry();
 s.add(new T.Mesh(g,m),new T.Mesh(g,unknown),new T.Mesh(g,glass),new T.InstancedMesh(g,m,1));
 const hooks=createTownFacadeBounce(s,atlas);assert.equal(hooks.stats().materials,1);assert.equal(s.children.length,4);
 const sh={uniforms:{},vertexShader:'#include <common>\n#include <project_vertex>',fragmentShader:'#include <common>\n#include <lights_fragment_end>'};
 m.onBeforeCompile(sh,{});assert.equal(sh.uniforms.townBounceMap.value,atlas.texture);assert.match(sh.vertexShader,/instanceMatrix\*townBouncePos/);assert.match(sh.fragmentShader,/BRDF_Lambert\(material.diffuseColor\)/);
 hooks.setTime('night');assert.ok(sh.uniforms.townBounceIntensity.value>3);hooks.setTime('day');assert.equal(sh.uniforms.townBounceIntensity.value,0);assert.ok(!unknown.customProgramCacheKey().includes('Town10GroundBounce'));assert.equal(m.map.isTexture,true);
});
test('Film renderer bridge preserves the authoritative incident exposure; one scene render, low-resolution auxiliary targets and direct low/fallback',()=>{
 function fake(support=true){let target=null;const calls=[];return{extensions:{has:()=>support},toneMappingExposure:1.05,autoClear:false,info:{autoReset:true,reset(){}},getDrawingBufferSize:v=>v.set(1920,1080),getRenderTarget:()=>target,setRenderTarget(t){target=t},render(s,c){calls.push({s,c,target,exposure:this.toneMappingExposure})},calls};}
 const r=fake(),film=createTownCinematicRenderer(r),scene=new T.Scene(),cam=new T.PerspectiveCamera(66,1920/1080,.07,365);
 film.setLook('night','medium');film.bridge.toneMappingExposure=.8;film.bridge.render(scene,cam);assert.equal(r.toneMappingExposure,.8);assert.equal(r.calls.length,3);assert.equal(r.calls.filter(x=>x.s===scene).length,1);assert.equal(r.calls[0].target.texture.type,T.HalfFloatType);
 assert.equal(r.calls[1].target.width,Math.round(1920*.32));assert.equal(r.calls[1].target.height,Math.round(1080*.32));assert.equal(r.calls[2].target,null);
 const fragment=r.calls[1].s.children[0].material.fragmentShader;assert.ok(typeof fragment==='string');
 assert.equal(r.autoClear,false);assert.equal(r.info.autoReset,true);assert.equal(film.stats().frames,1);assert.equal(film.stats().fullCityPasses,1);
 film.setLook('day','low');film.bridge.render(scene,cam);assert.equal(r.calls.length,4);assert.equal(film.stats().direct,1);film.dispose();
 const fallbackR=fake(false),fallback=createTownCinematicRenderer(fallbackR);fallback.setLook('night','high');fallback.bridge.render(scene,cam);assert.equal(fallbackR.calls.length,1);assert.equal(fallback.stats().enabled,false);fallback.dispose();
 assert.equal(townFilmSettings('night','low').enabled,false);
});