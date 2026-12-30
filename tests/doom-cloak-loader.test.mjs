import fs from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {AnimationMixer,Box3,Group,Texture,Vector3} from 'three';
import {createDoomCloakMotion} from '../src/doom-cloak-motion.ts';

test('original GLB through the actual Three GLTFLoader enables the sanitized cloak layer',async()=>{
 // Only images are intercepted so the source can be parsed in a CPU-only
 // Node process. Geometry, skin association, inverse binds, bones and
 // AnimationClips are loaded by the real GLTFLoader from untouched bytes.
 const loader=new GLTFLoader();loader.register(()=>({name:'CPU-only-texture-stub',loadTexture:()=>Promise.resolve(new Texture())}));
 const bytes=fs.readFileSync(new URL('../public/assets/character/doom.glb',import.meta.url));
 const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 const art=new Group(),model=gltf.scene;art.add(model);art.updateWorldMatrix(true,true);
 const box=new Box3().setFromObject(model,true),height=box.max.y-box.min.y;
 if(height<1.65||height>2.18)model.scale.multiplyScalar(1.9/height);
 model.updateMatrixWorld(true);box.setFromObject(model,true);model.position.y-=box.min.y;
 let bones=0,skinCount=0;model.traverse(o=>{if(/^Cloak(?:[._]|\d{3}_|$)/i.test(o.name))bones++;if(o.isSkinnedMesh)skinCount++});
 assert.equal(bones,36);assert(skinCount>0);
 const motion=createDoomCloakMotion(art,model);assert(motion,'sanitized loader hierarchy must enable the cloak');
 assert.equal(motion.stats().controlledLinks,16);assert.deepEqual(motion.strands.map(s=>s.chain.length),[9,9,9,9]);
 assert(motion.strands.some(s=>s.chain[0].name==='Cloak007_088_132'),'GLTFLoader sanitized attachment absent');
 const fly=gltf.animations.find(c=>c.name.toLowerCase()==='fly');assert(fly);
 const mixer=new AnimationMixer(model);mixer.clipAction(fly).play();
 const poses=motion.strands.flatMap(s=>s.chain.map(o=>({o,position:o.position.clone(),scale:o.scale.clone()})));
 const dt=1/60;art.rotation.x=1.15;
 for(let i=0;i<80;i++){
  motion.restore();mixer.update(dt);motion.capture();
  motion.apply({velocity:new Vector3(0,0,13.6),flying:true,grounded:false,casting:false,bank:0,turnRate:0,dt});
 }
 const d=motion.stats();assert(d.windSpeed>12&&d.maxBoneBend>.08&&d.maxBoneBend<.25&&d.wave>.012&&Number.isFinite(d.hemBack));
 for(const p of poses){assert(p.o.position.distanceTo(p.position)<1e-8);assert(p.o.scale.distanceTo(p.scale)<1e-8)}
 console.log(JSON.stringify({sourceLoader:true,cloaks:bones,skinMeshes:skinCount,height,metrics:d}));
});
