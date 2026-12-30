import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createTownDaylight,createFootContact,parseQuality,qualitySettings,collectSurfaceTextures,configureTextureSampling,correctSandboxShelterGlass} from '../src/lighting.ts';

const fixture=()=>{
 const scene=new T.Scene(),hemi=new T.HemisphereLight(),sun=new T.DirectionalLight(),rim=new T.DirectionalLight();
 scene.add(hemi,sun,sun.target,rim);
 const light=createTownDaylight(scene,hemi,sun,rim);
 return {scene,sun,light};
};

test('quality is strictly bounded and increases rendering resources',()=>{
 assert.equal(parseQuality('invalid','low'),'low');
 assert.equal(parseQuality('medium','high'),'medium');
 const {low,medium,high}=qualitySettings;
 assert.ok(low.pixels<medium.pixels&&medium.pixels<high.pixels);
 assert.ok(low.shadowSize<medium.shadowSize&&medium.shadowSize<high.shadowSize&&high.shadowSize<=3072);
 assert.ok(low.shadowStep===2&&high.shadowStep===1);
});

test('daylight follows movement while keeping solar direction and altitude fixed',()=>{
 const {sun,light}=fixture(),initial=sun.position.clone().sub(sun.target.position).normalize();
 light.follow(new T.Vector3(90,0,-90),new T.Vector3(0,0,1),2,false);
 assert.ok(sun.target.position.distanceTo(new T.Vector3(90,0,-90))<35);
 let newDir=sun.position.clone().sub(sun.target.position).normalize();
 assert.ok(newDir.distanceTo(initial)<1e-12);
 assert.ok(Math.abs(Math.asin(newDir.y)*180/Math.PI-47.9)<.02);
 const before=sun.target.position.clone();
 light.follow(new T.Vector3(12,30,38),new T.Vector3(1,0,1),3,false);
 assert.ok(before.equals(sun.target.position),'Low shadow update cadence');
 light.follow(new T.Vector3(12,30,38),new T.Vector3(1,0,1),4,false);
 assert.ok(light.stats().shadowSpan>62,'elevated flight expands map');
 light.setQuality('high');light.follow(new T.Vector3(12,30,38),new T.Vector3(1,0,0),5,true);
 assert.equal(light.stats().shadowMap,3072);
 newDir=sun.position.clone().sub(sun.target.position).normalize();assert.ok(newDir.distanceTo(initial)<1e-12);
});

test('sandbox atmosphere keeps measured sun direction and legacy look intact',()=>{
 const a=fixture(),scene=new T.Scene(),hemi=new T.HemisphereLight(),sun=new T.DirectionalLight(),rim=new T.DirectionalLight();
 scene.add(hemi,sun,sun.target,rim);
 const b=createTownDaylight(scene,hemi,sun,rim,'sandbox');
 const da=new T.Vector3(...a.light.stats().direction),db=new T.Vector3(...b.stats().direction);
 assert.ok(da.distanceTo(db)<1e-12);
 assert.equal(a.light.stats().look,'city');assert.equal(b.stats().look,'sandbox');
 assert.equal(a.sun.intensity,2.85);assert.equal(sun.intensity,3.05);
 assert.ok(scene.fog.density<a.scene.fog.density);
});

test('contact-only mask never remains floating after losing support',()=>{
 const scene=new T.Scene(),contact=createFootContact(scene);
 const mesh=scene.getObjectByName('Player contact-only occlusion');
 assert.equal(mesh.visible,false);
 contact.update(new T.Vector3(2,4.022,3),new T.Vector3(1,0,0),true,.1);
 assert.equal(mesh.visible,true);assert.ok(Math.abs(mesh.position.y-4.013)<1e-6);
 assert.ok(mesh.material.opacity>0&&mesh.material.opacity<=.22);
 contact.update(new T.Vector3(2,8,3),new T.Vector3(1,0,0),false,.016);
 assert.equal(mesh.visible,false);assert.equal(mesh.material.opacity,0);
});

test('anisotropic filtering touches only compatible trilinear surface textures',()=>{
 const scene=new T.Scene(),good=new T.Texture(),other=new T.Texture();
 good.minFilter=T.LinearMipmapLinearFilter;good.magFilter=T.LinearFilter;
 other.minFilter=T.LinearFilter;
 scene.add(new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({map:good,roughnessMap:good,normalMap:other})));
 const textures=collectSurfaceTextures(scene);
 assert.equal(textures.size,1);assert.ok(textures.has(good));
 const count=configureTextureSampling(textures,{getMaxAnisotropy:()=>8},'high');
 assert.equal(count,8);assert.equal(good.anisotropy,8);assert.equal(other.anisotropy,1);
});

test('only the authored shelter glass material gets clear dielectric treatment',()=>{
 const scene=new T.Scene(),pane=new T.MeshStandardMaterial({name:'MI_BusStopWindows',metalness:.36});
 const tower=new T.MeshStandardMaterial({name:'MI_Skyscraper_03_Glass',metalness:.52});
 const a=new T.Mesh(new T.BoxGeometry(),pane),b=new T.Mesh(new T.BoxGeometry(),pane),c=new T.Mesh(new T.BoxGeometry(),tower);
 for(const mesh of [a,b,c]){mesh.castShadow=true;scene.add(mesh);}
 const stats=correctSandboxShelterGlass(scene);
 assert.equal(stats.materials,1);assert.equal(stats.meshReferences,2);assert.equal(stats.shadowDisabled,2);
 assert.ok(a.material===pane&&b.material===pane,'source material identity remains');
 assert.equal(pane.metalness,0);assert.equal(pane.transparent,true);assert.equal(pane.opacity,.14);
 assert.equal(pane.depthWrite,false);assert.equal(a.castShadow,false);assert.equal(b.castShadow,false);
 assert.equal(tower.metalness,.52);assert.equal(tower.transparent,false);assert.equal(c.castShadow,true);
});
