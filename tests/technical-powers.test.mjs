import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DOOM_BRACER_SOURCE as plateSource} from '../src/doom-bracer-source.ts';
import {createBracer} from '../src/armor-module.ts';
import {createTechnicalPowerVisual,circuitStage,pressureStage} from '../src/technical-power-visual.ts';
import {createTechnicalFoley,technicalCuePlan} from '../src/technical-sound.ts';
import {createDoomPowers} from '../src/doom-powers.ts';
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
function sourceGLB(path){
  const b=fs.readFileSync(path),n=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+n)),bin=b.subarray(28+n);
  const access=i=>{const a=j.accessors[i],view=j.bufferViews[a.bufferView],width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],size={5123:2,5125:4,5126:4}[a.componentType],method={5123:'readUInt16LE',5125:'readUInt32LE',5126:'readFloatLE'}[a.componentType],off=(view.byteOffset??0)+(a.byteOffset??0);
    const out=[];for(let k=0;k<a.count;k++)for(let q=0;q<width;q++)out.push(bin[method](off+k*(view.byteStride??width*size)+q*size));return out;};
  return {j,access};
}
test('actual user source forearm exterior: exact triangle subset/UV, existing material and coherent solid adaptation',()=>{
  const g=sourceGLB('public/assets/character/doom.glb'),user=sourceGLB('C:/drive D/pkb/victor_von_doom.glb');
  const prim=o=>o.j.meshes[o.j.nodes.find(n=>n.name===plateSource.mesh).mesh].primitives[0];
  const p=prim(g),q=prim(user);
  assert.deepEqual(g.access(p.indices),user.access(q.indices));
  assert.deepEqual(g.access(p.attributes.POSITION),user.access(q.attributes.POSITION));
  assert.deepEqual(g.access(p.attributes.TEXCOORD_0),user.access(q.attributes.TEXCOORD_0));
  const mat=g.j.materials[p.material];
  assert.equal(mat.name,'material_9');assert.ok(mat.pbrMetallicRoughness.baseColorTexture&&mat.normalTexture);
  assert.equal(plateSource.sourceTriangles,871);
  const ix=g.access(p.indices),uv=g.access(p.attributes.TEXCOORD_0),remap=plateSource.sourceVertexIds;
  for(let i=0;i<remap.length;i++)for(let k=0;k<2;k++)assert.ok(Math.abs(plateSource.uv[i*2+k]-uv[remap[i]*2+k])<1e-6);
  for(let j=0;j<plateSource.sourceTriangleIds.length;j++)for(let k=0;k<3;k++){
    assert.equal(remap[plateSource.indices[j*6+k]],ix[plateSource.sourceTriangleIds[j]*3+k]);
  }
  assert.ok(plateSource.positions.every(Number.isFinite)&&plateSource.normals.every(Number.isFinite));
  assert.equal(plateSource.indices.length/3,1944);
  assert.ok(plateSource.outwardOffset>plateSource.thickness&&plateSource.seams.length/6>20);
  // Position-welded exterior + rim + backing must form one closed rigid
  // surface, despite UV seams. No zero-area triangle or exposed cut edge.
  const weld=new Map(),ids=[];
  for(let i=0;i<plateSource.positions.length;i+=3){const k=plateSource.positions.slice(i,i+3).map(n=>Math.round(n*1e5)).join(',');if(!weld.has(k))weld.set(k,weld.size);ids.push(weld.get(k));}
  const edges=new Map();
  for(let i=0;i<plateSource.indices.length;i+=3){
    const [a,b,c]=plateSource.indices.slice(i,i+3).map(j=>ids[j]);assert.ok(a!==b&&a!==c&&b!==c);
    for(const e of [[a,b],[b,c],[c,a]]){const k=e.sort((x,y)=>x-y).join(':');edges.set(k,(edges.get(k)??0)+1)}
  }
  assert.ok([...edges.values()].every(n=>n===2));
});
test('physical source-backed reinforcement shares original material texture, same id and actual moving dock event',()=>{
  const root=new T.Group(),texture=new T.Texture(),source=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({map:texture,name:'material_9'}));source.name='Object_171';root.add(source);
  const wrist=v(-.4,1.33,-.33),elbow=v(-.39,1.23,-.04),events=[];
  const ray=(p,d,n)=>{const floor=-p.y/d.y;return d.y<0&&floor<=n?floor:undefined};
  const plate=createBracer(root,()=>wrist.clone(),v(),v(0,0,-1),ray,()=>({elbow,outer:v(-1,0,0)}),(kind,p)=>events.push([kind,p.toArray()]));
  const original=plate.state();assert.ok(original.visual.sourceMaterialMatched&&original.visual.sharedTexture);
  plate.detach();for(let i=0;i<90;i++)plate.update(1/60);assert.equal(plate.state().phase,'grounded');assert.equal(plate.ready(),false);
  plate.recall();for(let i=0;i<10;i++)plate.update(1/60);assert.equal(plate.ready(),false);assert.ok(plate.state().visual.intensity>.5);
  wrist.x+=.75;elbow.x+=.75;for(let i=0;i<120;i++)plate.update(1/60);
  const docked=plate.state();assert.equal(docked.id,original.id);assert.ok(plate.ready()&&docked.dockError<.02&&docked.docks===1&&docked.travel>1);
  assert.deepEqual(events.map(x=>x[0]),['armorDetach','armorReturn','armorDock']);
  plate.dispose();assert.equal(root.children.length,1);assert.equal(source.material.map,texture);
});
test('machine progress is source socket-local, sequential, bounded and clears; actual cue only',()=>{
  const scene=new T.Scene(),camera=new T.Camera(),fx=createTechnicalPowerVisual(scene),s={footL:v(-.4,.12,0),footR:v(.4,.12,0),kneeL:v(-.3,.55,0),kneeR:v(.3,.55,0),hips:v(0,1,0),chest:v(0,1.7,0),armL:v(-.6,1.4,0),armR:v(.6,1.4,0),optic:v(0,2.1,0)};
  assert.equal(circuitStage(.1).optic,0);assert.equal(circuitStage(.5).legs,1);assert.ok(circuitStage(.9).optic>.7);
  assert.equal(fx.cue({slot:5,kind:'release',point:v()}),false);
  fx.cue({slot:7,kind:'command',point:v(0,.02,0),direction:v(0,0,-1)});
  fx.update(.016,{feet:v(),forward:v(0,0,-1),machine:v(),rise:.18,machineSockets:s},null,null,camera);
  const a=fx.stats().technical;assert.ok(a.machineSockets>0&&a.machineSockets<10&&a.bars>0&&a.circuit.optic===0);
  fx.update(.016,{feet:v(),forward:v(0,0,-1),machine:v(),rise:.98,machineSockets:s},null,null,camera);
  const b=fx.stats().technical;assert.equal(b.machineSockets,10);assert.ok(b.circuit.optic===1&&b.bars<181);
  fx.reset();assert.equal(fx.stats().technical.bars,0);assert.equal(fx.stats().technical.machineCueCount,0);fx.dispose();
});
test('radial pressure visual derives exact authorized radius and reaches edge within two 60Hz frames; no fake damage',()=>{
  const scene=new T.Scene(),camera=new T.Camera(),fx=createTechnicalPowerVisual(scene);
  assert.ok(pressureStage(1/60,4.65).front<4.65);assert.equal(pressureStage(2/60,4.65).front,4.65);
  fx.cue({slot:11,kind:'release',point:v(1,.14,-2),radius:4.65,strength:37,affected:7});
  fx.update(1/60,undefined,null,null,camera);fx.update(1/60,undefined,null,null,camera);
  const s=fx.stats().technical;assert.ok(s.radialActive&&s.radialAffected===7&&s.radialPeakFront===4.65&&s.dust>0&&s.dust<=28);
  for(let i=0;i<40;i++)fx.update(1/60,undefined,null,null,camera);
  assert.equal(fx.stats().technical.radialActive,false);assert.equal(fx.stats().technical.dust,0);
  fx.cue({slot:11,kind:'release',point:v(),radius:3.3,strength:20,affected:0});fx.update(1/60,undefined,null,null,camera);
  assert.equal(fx.stats().technical.dust,0);fx.reset();assert.equal(fx.stats().technical.radialCount,0);fx.dispose();
});
test('recall trace follows moving real plate only; all technical sound names distinct and muted cleanly',()=>{
  const scene=new T.Scene(),cam=new T.Camera(),fx=createTechnicalPowerVisual(scene),f={feet:v(),forward:v(0,0,-1),armor:v(0,.1,-1),docking:true,detached:true};
  for(let i=0;i<8;i++){f.armor.add(v(.12,.06,.02));fx.update(1/60,f,{left:v(1,1,0),right:v(0,1,0)},{selected:10,active:false,progress:0},cam);}
  assert.ok(fx.stats().technical.recallTrail>2);
  f.docking=false;for(let i=0;i<24;i++)fx.update(1/60,f,null,null,cam);
  assert.equal(fx.stats().technical.recallTrail,0);
  const names=['sentinelCommand','sentinelGround','sentinelServo','sentinelWake','sentinelShot','armorDetach','armorReturn','armorBlocked','armorDock','radialCharge','radialBurst'];
  const plans=names.map(x=>JSON.stringify(technicalCuePlan(x)));assert.equal(new Set(plans).size,names.length);
  const sfx=createTechnicalFoley();for(const n of names)assert.equal(sfx.play(undefined,undefined,undefined,n,v(),{position:v(),right:v(1,0,0)},false),true);
  assert.equal(sfx.play(undefined,undefined,undefined,'bindRelease',v(),{position:v(),right:v(1,0,0)},false),false);
  sfx.stop();assert.equal(sfx.stats().recallLoop,false);fx.dispose();
});
test('radial actual gameplay callback uses player center, not aimed remote surface, and distinct SFX',()=>{
  let energy=100,near=true,actual=[],emitted=[],cues=[],poses=[];
  const feet=v(12,2,-3),fakeAim=v(100,8,100);
  const powers=createDoomPowers({
    armorReady:()=>true,detach:()=>true,recall:()=>true,siphon:()=>({drained:0,reason:'none'}),look:()=>v(0,0,-1),
    energy:()=>energy,spend:n=>(energy>=n?(energy-=n,true):false),gain:n=>{energy+=n},
    bolt:{begin:()=>false,release:()=>false,cancel(){},state:()=>({released:0}),cooldown:()=>0},
    acquire:()=>({point:fakeAim,direction:v(0,0,-1),hit:true}),ground:p=>({point:p,blocked:false}),
    prepare:id=>poses.push(id),releasePose:id=>poses.push(id),cancelPose(){},
    burst:(c,r,s)=>{actual.push([c.clone(),r,s]);return {staggered:near,deflected:near?1:0,released:near?2:0}},
    blast:()=>0,ward(){},emit:(kind,p)=>emitted.push(kind),self:out=>out.copy(feet).add(v(0,1.2,0)),feet:out=>out.copy(feet),
    redirect:()=>false,waveActors:()=>0,command:()=>false,opponentEnabled:()=>true,ally:()=>({enabled:false,status:'dormant',position:null}),cue:e=>cues.push(e)
  });
  powers.select(11);assert.ok(powers.begin());powers.update(.3);assert.ok(powers.release());
  assert.equal(actual.length,1);assert.equal(actual[0][0].distanceTo(feet.clone().add(v(0,.88,0))),0);
  assert.ok(actual[0][1]>=3.3&&actual[0][1]<=4.65);assert.ok(emitted.includes('radialBurst')&&!emitted.includes('bindRelease'));
  assert.equal(cues[0].slot,11);assert.equal(cues[0].radius,actual[0][1]);assert.ok(cues[0].affected>0);
  assert.deepEqual(poses,['radial-burst','radial-burst']);
  powers.reset();near=false;energy=100;powers.select(11);powers.begin();powers.update(.3);powers.release();
  assert.equal(powers.state().lastCast.affected,0);assert.equal(powers.state().lastCast.targetHit,false);
});
