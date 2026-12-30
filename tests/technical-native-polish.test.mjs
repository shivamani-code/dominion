import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createBracer} from '../src/armor-module.ts';
import {createTechnicalPowerVisual,pressureStage,pressureSurface} from '../src/technical-power-visual.ts';
import {createTechnicalFoley,technicalCuePlan} from '../src/technical-sound.ts';
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);

test('real GLTFLoader association: material_9 texture shared even when plate is on separate combat root',async()=>{
 // CPU parser preserves all source associations/texture objects; only image
 // decode is stubbed because the actual renderer/browser owns image decoding.
 globalThis.self=globalThis;
 globalThis.createImageBitmap=async ()=>({width:2,height:2,close(){}});
 const b=fs.readFileSync('public/assets/character/doom.glb');
 const model=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
 const source=model.scene.getObjectByName('Object_171');
 assert.ok(source?.isMesh&&source.material?.isMeshStandardMaterial);
 assert.deepEqual(model.parser.associations.get(source),{meshes:9,primitives:0,nodes:171});
 assert.deepEqual(model.parser.associations.get(source.material),{materials:9});
 assert.equal(source.material.name,'material_9');
 assert.ok(source.material.map&&source.material.normalMap);
 const scene=new T.Scene(),actor=new T.Group(),combat=new T.Group();
 actor.name='DoomVisual';scene.add(actor,combat);actor.add(model.scene);
 const wrist=v(-.4,1.33,-.33),elbow=v(-.39,1.23,-.04);
 const plate=createBracer(combat,()=>wrist.clone(),v(),v(0,0,-1),()=>undefined,
   ()=>({elbow,outer:v(-1,0,0)}),undefined,scene.getObjectByName('DoomVisual'));
 const outer=combat.getObjectByName('Doom actual source armor reinforcement');
 assert.ok(outer.material!==source.material);
 assert.equal(outer.material.map,source.material.map);
 assert.equal(outer.material.normalMap,source.material.normalMap);
 assert.equal(outer.material.roughness,source.material.roughness);
 assert.ok(plate.state().visual.sourceMaterialMatched&&plate.state().visual.sharedTexture);
 plate.dispose();assert.ok(source.material.map);assert.equal(combat.children.length,0);
});

test('pressure plume has feathered alpha, angular turbulence and physical radius cap',()=>{
 for(const bright of [false,true]){
  const xs=[];
  for(let i=0;i<128;i++){const a=i*Math.PI/64;
    xs.push(pressureSurface(a,.5,.13,bright).alpha);
    assert.ok(pressureSurface(a,0,.13,bright).alpha<1e-7&&pressureSurface(a,1,.13,bright).alpha<1e-7);
  }
  assert.ok(Math.max(...xs)-Math.min(...xs)>.24);
  assert.ok(Math.min(...xs)<.13&&Math.max(...xs)>.30);
 }
 const scene=new T.Scene(),fx=createTechnicalPowerVisual(scene),cam=new T.Camera(),r=4.5;
 fx.cue({kind:'release',slot:11,point:v(1,.02,-1),radius:r,affected:1,strength:35});
 fx.update(1/60,undefined,null,null,cam);fx.update(1/60,undefined,null,null,cam);
 for(const name of ['Radial pressure broken ionized crest','Radial pressure turbulent dense vapor']){
  const mesh=scene.getObjectByName(name),pos=mesh.geometry.attributes.position,color=mesh.geometry.attributes.color;
  assert.ok(mesh.visible&&mesh.material.transparent&&mesh.material.depthWrite===false);
  assert.equal(color.itemSize,4);assert.equal(pos.count,color.count);
  let min=1,max=0,rs=0;
  for(let i=0;i<pos.count;i++){
    const a=color.getW(i);min=Math.min(min,a);max=Math.max(max,a);
    assert.ok(a>=0&&a<=1);rs=Math.max(rs,Math.hypot(pos.getX(i),pos.getZ(i)));
  }
  assert.ok(min<1e-7&&max>.3&&rs<=r+1e-5);
 }
 assert.equal(fx.stats().technical.radialPeakFront,r);
 assert.ok(fx.stats().technical.dust>0&&fx.stats().technical.dust<=28);
 for(let i=0;i<40;i++)fx.update(1/60,undefined,null,null,cam);
 assert.equal(fx.stats().technical.radialActive,false);fx.dispose();
});

test('technical one-shot envelopes survive all ordinary frames; recall stops only its loop, mute/reset kills all voices',()=>{
 const nodes=[];
 const param=()=>({value:0,cancels:[],targets:[],ramps:[],setValueAtTime(v,t){this.value=v},exponentialRampToValueAtTime(v,t){this.ramps.push([v,t])},cancelScheduledValues(t){this.cancels.push(t)},setTargetAtTime(v,t,tau){this.targets.push([v,t,tau])}});
 const context={state:'running',currentTime:10,
  make(type){const node={type,context:this,gain:param(),pan:param(),frequency:param(),Q:param(),connections:[],starts:[],stops:[],
    connect(n){this.connections.push(n);return n},disconnect(){this.disconnected=true},start(t){this.starts.push(t)},stop(t){this.stops.push(t)}};
    nodes.push(node);return node},
  createGain(){return this.make('gain')},createStereoPanner(){return this.make('pan')},
  createOscillator(){return this.make('osc')},createBufferSource(){return this.make('buffer')},createBiquadFilter(){return this.make('filter')}
 };
 const f=createTechnicalFoley(),master=context.createGain(),noise={},listener={position:v(0,1,-1),right:v(1,0,0)};
 const play=k=>{
  const first=nodes.length;
  assert.equal(f.play(context,master,noise,k,v(0,0,0),listener,true),true);
  const voice=nodes[first],cueNodes=nodes.slice(first+1);assert.equal(voice.type,'gain');
  assert.ok(voice.gain.value>0);
  assert.ok(cueNodes.some(n=>n.gain.ramps.some(([value])=>value>.1)));
  const expected=Math.max(...technicalCuePlan(k).map(x=>x.at+x.duration));
  assert.ok(cueNodes.some(n=>n.stops.some(t=>t>=10+expected)));
  return {voice,cueNodes};
 };
 const a=play('sentinelWake');
 for(let i=0;i<15;i++){context.currentTime=10+i/60;f.update(context,master,noise,undefined,listener,true)}
 assert.equal(a.voice.gain.cancels.length,0);assert.equal(a.voice.gain.targets.length,0);
 f.update(context,master,noise,v(1,.4,2),listener,true);assert.ok(f.stats().recallLoop);
 const before=nodes.length;
 const dock=play('armorDock');
 f.update(context,master,noise,undefined,listener,true);
 assert.equal(f.stats().recallLoop,false);assert.equal(dock.voice.gain.cancels.length,0);
 // The completed recall loop is canceled, but dock/wake transients are not.
 assert.ok(nodes.slice(0,before).some(n=>n.stops.some(t=>t>context.currentTime)));
 f.update(context,master,noise,undefined,listener,false);
 assert.ok(a.voice.gain.cancels.length&&dock.voice.gain.cancels.length);
 assert.equal(a.voice.gain.targets.at(-1)[0],.0001);
 assert.equal(dock.voice.gain.targets.at(-1)[0],.0001);
 // The real scheduled-source end callbacks release buses after their tails.
 for(const x of [...a.cueNodes,...dock.cueNodes])if(x.onended)x.onended();
 assert.equal(f.stats().voices,0);
});
