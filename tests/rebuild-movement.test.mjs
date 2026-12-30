import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Box3,BoxGeometry,Group,Mesh,PerspectiveCamera,Scene,Texture,Vector3,BufferGeometry,BufferAttribute,Matrix4,Quaternion,Ray,Sphere} from 'three';
import {createPlayer,sampleArmoredSole,landingWeight,LAND_SETTLE_SECONDS,cityDashVector} from '../src/player.ts';
import {createFlightFeel,cruiseCommand,cityFlightPlan,cityFlightSafeSpeed,CITY_FLIGHT,CITY_FLIGHT_MOTION} from '../src/flight-feel.ts';
import {shoulderContinuityPenalty} from '../src/camera-composition.ts';
import {createMapNavigation,collectMapTriangles} from '../src/player-navigation.ts';
import {createCastStance} from '../src/cast-stance.ts';

test('direct air dash follows free look, dodges stay level, old vertical dash remains vertical',()=>{
 const follow=cityDashVector(Math.PI/4,.5,0,1,false,true,false);
 assert(Math.abs(follow.length()-1)<1e-7&&follow.y>.45&&follow.x>.6&&follow.z<-.60);
 const dive=cityDashVector(0,-.5,0,0,false,true,false);assert(dive.y<-.45&&dive.z<-.8);
 assert.equal(Math.abs(cityDashVector(0,.5,1,0,false,true,false).y),0);
 assert.equal(Math.abs(cityDashVector(0,.5,0,-1,false,true,false).y),0);
 assert.equal(Math.abs(cityDashVector(0,.5,0,1,false,true,true).y),0);
 assert.deepEqual(cityDashVector(0,.5,1,0,true,true,false).toArray(),[0,1,0]);
});

test('city flight reaches 16/29 m/s, materially different aim and side controls, decisive no-drift braking',()=>{
 const f=createFlightFeel(CITY_FLIGHT),v=new Vector3(),goal=new Vector3(0,0,-CITY_FLIGHT.normalSpeed),dt=1/120;
 for(let i=0;i<120;i++)f.steer(v,goal,dt);
 assert(v.distanceTo(goal)<.01);goal.z=-CITY_FLIGHT.boostSpeed;
 for(let i=0;i<120;i++)f.steer(v,goal,dt);assert(v.distanceTo(goal)<.01);
 goal.set(0,0,0);let drift=0,elapsed=0;while(v.length()>.025&&elapsed<2){f.steer(v,goal,dt);drift+=v.length()*dt;elapsed+=dt;}
 assert(elapsed<.85&&drift<10.5,`brake ${drift}m after ${elapsed}s`);
 assert.equal(cityFlightPlan(0,1,0,0,true,true).forward,CITY_FLIGHT_MOTION.aimSpeed);
 assert.equal(cityFlightPlan(1,0,0,0,false,true).side,CITY_FLIGHT_MOTION.boostSideSpeed);
 assert.equal(cityFlightPlan(0,-1,0,0,false,true).forward,-CITY_FLIGHT_MOTION.reverseSpeed);
 assert(cityFlightSafeSpeed(29,3)<18&&cityFlightSafeSpeed(29,undefined)===29);
 console.log('city acceleration/stop',{top:29,brakeSeconds:elapsed,brakeDisplacement:drift});
});

test('deliberate bank from resolved acceleration, readable uphill cruise, fast landing load and slower release',()=>{
 const f=createFlightFeel(),base={active:true,supported:false,speed:13.6,vertical:2.5,turn:0,strafe:0,casting:false,clearance:3,dt:1/60,viewPitch:.19,lateralAcceleration:12};
 for(let i=0;i<42;i++)f.updatePose(base);
 assert(f.stats().flightPitch>.7&&f.stats().flightPitch<.94);assert(f.stats().flightBank<-.065);
 for(let i=0;i<36;i++)f.updatePose({...base,lateralAcceleration:0});
 assert(Math.abs(f.stats().flightBank)<.007);
 const peak=LAND_SETTLE_SECONDS-.07;
 assert(Math.abs(landingWeight(peak,1)-1)<1e-6);
 assert(landingWeight(LAND_SETTLE_SECONDS-.045,1)>.60);
 assert(landingWeight(.10,1)>0&&landingWeight(0,1)===0);
 assert(shoulderContinuityPenalty(.94,.94,true)===0&&shoulderContinuityPenalty(-.94,.94,true)>5);
});

test('forward cruise follows the look axis; flat horizon, strafe, reverse, cast and manual lift remain independent',()=>{
 for(const fast of [false,true]){
  const speed=fast?13.6:8,vs=fast?9:5.75;
  const drive=cruiseCommand(1,.53,0,false,fast);
  assert(Math.abs(drive.forward*speed-Math.cos(.53)*speed)<1e-6);
  assert(Math.abs(drive.lift*vs-Math.sin(.53)*speed)<1e-6);
  assert.equal(Math.abs(cruiseCommand(1,-.025,0,false,fast).lift),0);
  assert.equal(cruiseCommand(0,-.8,0,false,fast).lift,0);
  assert.equal(cruiseCommand(-1,.8,0,false,fast).lift,0);
  assert.equal(cruiseCommand(1,-.8,0,true,fast).lift,0);
  assert.equal(cruiseCommand(1,-.8,1,false,fast).lift,1);
  assert.equal(cruiseCommand(1,-.8,1,false,fast).forward,1);
  assert(cruiseCommand(1,-.55,0,false,fast).lift<0);
 }
});
test('soles follow the local road grade, reject a stair edge, missing support or steep discontinuity',()=>{
 const plane=(x,z)=>x*.1+z*.21,angle=sampleArmoredSole(0,0,0,0,0,plane);
 assert(Math.abs(angle.pitch+Math.atan(.21))<1e-8);
 assert(Math.abs(angle.roll-Math.atan(.1))<1e-8);
 const reverse=sampleArmoredSole(0,0,0,Math.PI,0,plane);
 assert(Math.abs(angle.pitch+reverse.pitch)<1e-8&&Math.abs(angle.roll+reverse.roll)<1e-8);
 for(const q of [(x,z)=>z>.06?.15:0,()=>undefined,()=>NaN,(x,z)=>z*.72]){
  const s=sampleArmoredSole(0,0,0,0,0,q);assert.equal(Math.abs(s.pitch),0);assert.equal(Math.abs(s.roll),0);
 }
});
test('actual player controller + supplied Doom skin + Rapier: grounded feet/weight shift, pitch flight, hold cast, descend, reset',async t=>{
 // No renderer. Only the DOM input surface and texture decoding are stubbed.
 // Exercise the real player factory and public control API, not a recreation
 // of the gait, flight or navigation implementation.
 const win=Object.assign(new EventTarget(),{performance}),doc=Object.assign(new EventTarget(),{querySelector:()=>null,activeElement:null,pointerLockElement:null});
 const canvas=Object.assign(new EventTarget(),{focus(){},requestPointerLock(){doc.pointerLockElement=canvas;doc.dispatchEvent(new Event('pointerlockchange'));return Promise.resolve()}});
 doc.exitPointerLock=()=>{doc.pointerLockElement=null;doc.dispatchEvent(new Event('pointerlockchange'))};
 const key=(code,type='keydown')=>win.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{code,repeat:false,ctrlKey:false,metaKey:false,altKey:false,shiftKey:code==='ShiftLeft'}));
 const old={window:globalThis.window,document:globalThis.document,location:globalThis.location};
 Object.assign(globalThis,{window:win,document:doc,location:new URL('http://localhost/?patrol=1&world=1&feel=1&sandbox=1')});
 const bytes=await readFile(new URL('../public/assets/character/doom.glb',import.meta.url)),loader=new GLTFLoader();
 loader.register(()=>({name:'fixture-images-only',loadTexture:()=>Promise.resolve(new Texture())}));
 const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 const mock=t.mock.method(GLTFLoader.prototype,'loadAsync',async path=>{assert.equal(path,'/assets/character/doom.glb');return gltf});
 const scene=new Scene(),surface=new Group(),floor=new Mesh(new BoxGeometry(130,.4,130));floor.rotation.x=-.075;floor.position.y=-.2;surface.add(floor);
 // Model a wide real leaf primitive's collision-free camera envelope. The
 // preferred side must travel farther to leave it than the shortcut on
 // the left, matching the native launch's source foliage side-flap.
 const tree=new Group();tree.name='SM_Aporosa_camera_fixture';const leaves=new Mesh(new BoxGeometry(4.9,6,8.9));
 leaves.material.name='leaves';leaves.position.set(1.55,5.5,-.8);tree.add(leaves);scene.add(tree);
 const camera=new PerspectiveCamera(66,16/9,.07,290);
 let occluders=[],targetSphere=null;
 const ray=new Ray(),hit=new Vector3();
 const player=await createPlayer(scene,camera,canvas,new Vector3(0,.03,0),()=>[],{surface,getCameraColliders:()=>occluders,
  getAimTarget:(o,d,m)=>{if(!targetSphere)return undefined;const h=ray.set(o,d).intersectSphere(targetSphere,hit);if(!h)return undefined;const dist=h.distanceTo(o);return dist<=m?dist:undefined},
  bounds:new Box3(new Vector3(-60,-10,-60),new Vector3(60,42,60))});
 const step=(frames)=>{for(let i=0;i<frames;i++)player.update(1/60)};
 try{
  assert(player.loaded(),player.assetError());assert.equal(player.mobility().upperMask,10);
  assert(!player.mouseLookActive(),'must not steal cursor on load');
  player.setEnabled(false);assert(!player.requestMouseLook());player.setEnabled(true);
  assert(player.requestMouseLook(),'explicit Start gesture request');assert(player.mouseLookActive());assert.equal(player.mobility().castState,'idle');
  const initialForward=player.forward.clone();win.dispatchEvent(Object.assign(new Event('pointermove'),{movementX:85,movementY:0}));
  // Instant tap before a fixed step must still resolve the exact new logical
  // reticle and the optional real actor ray, without first-person scripting.
  const aimEye=player.aimOrigin();targetSphere=new Sphere(aimEye.clone().addScaledVector(player.forward,8),.75);
  const aimTarget=player.aimPoint(72),projection=aimTarget.clone().project(camera);
  assert(Math.abs(aimTarget.distanceTo(aimEye)-7.25)<.0001);
  assert(Math.abs(projection.x)<1e-6&&Math.abs(projection.y)<1e-6&&player.mobility().view==='third');
  const wrist=player.castOrigin(),handRay=new Ray(wrist,aimTarget.clone().sub(wrist).normalize());
  assert(handRay.intersectSphere(targetSphere,new Vector3()),'third-person hand ray should converge on visible actor');
  targetSphere=null;
  assert(player.forward.distanceTo(initialForward)>.1);
  win.dispatchEvent(new Event('blur'));assert(!player.mouseLookActive());assert.equal(doc.pointerLockElement,null);player.reset();
  key('KeyK');assert(player.mouseLookActive());player.releaseMouseLook();assert(!player.mouseLookActive());
  step(90);const a=player.mobility();assert(a.stance.every(Boolean));
  assert(a.soleAngles.every(([p,r])=>Math.abs(p-.075)<.015&&Math.abs(r)<.01),JSON.stringify(a.soleAngles));
  const art=scene.getObjectByName('DoomVisual'),root=scene.getObjectByName('Player');
  const footprint=()=>{
    // Actual skinned vertex bounds projected through the unmodified logical
    // game camera. Measures framing, not a substitute for a lit capture.
    const box=new Box3(),v=new Vector3();scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
    art.traverse(o=>{if(!o.isSkinnedMesh)return;o.skeleton.update();for(let i=0;i<o.geometry.attributes.position.count;i+=29){
      o.getVertexPosition(i,v);box.expandByPoint(v.applyMatrix4(o.matrixWorld).project(camera));}});
    return {height:(box.max.y-box.min.y)*.5,width:(box.max.x-box.min.x)*.5,centerX:(box.max.x+box.min.x)*.25+.5};
  };
  const standFrame=footprint();
  const boomClear=player.mobility().flightCamera.boom;
  occluders=[new Box3(new Vector3(-40,-8,2),new Vector3(40,8,2.5))];step(1);
  const boomObstructed=player.mobility().flightCamera.boom;
  assert(boomObstructed<boomClear-.8&&camera.position.z<1.6,'actual lens failed to retract on first obstructed frame');
  assert(camera.getWorldDirection(new Vector3()).dot(player.forward)>.9999,'camera must not alter ray to fake clearance');
  occluders=[];step(1);const earlyBoom=player.mobility().flightCamera.boom;step(90);
  assert(earlyBoom<boomClear-.25&&player.mobility().flightCamera.boom>boomClear-.1,'release of obstruction must ease, not teleport');
  const base=player.position.clone(),xs=[],steps=[];player.onContact((k,e)=>{if(k==='footstep')steps.push(e.position.clone())});
  player.setVirtualMove(0,1);
  for(let i=0;i<120;i++){step(1);xs.push(art.position.x);assert(root.position.distanceTo(player.position)<1e-5)}
  assert(steps.length>=3,'true contacts '+steps.length);assert(Math.max(...xs)-Math.min(...xs)>.033,'missing alternating load transfer');
  assert(Math.abs(player.position.z-base.z)>2.8);player.setVirtualMove(0,0);step(60);
  const walkContacts=steps.length;
  player.setVirtualMove(0,1);key('ShiftLeft');let sprintSpeed=0;
  for(let i=0;i<126;i++){step(1);sprintSpeed=Math.max(sprintSpeed,player.mobility().actualSpeed)}
  key('ShiftLeft','keyup');player.setVirtualMove(0,0);step(45);const sprintContacts=steps.length-walkContacts;
  assert(sprintSpeed>4.1&&sprintSpeed<4.5&&sprintContacts>=4,`sprint ${sprintSpeed}, footfalls ${sprintContacts}`);
  player.reset();step(60);player.setVirtualMove(0,1);step(120);player.setVirtualMove(0,0);step(60);
  const beforeFlight=player.position.clone();player.toggleFlight();const launchShoulders=[];let escapeCount=0;
  for(let i=0;i<105;i++){step(1);const f=player.mobility().flightCamera;
    launchShoulders.push(camera.position.x-player.position.x);escapeCount+=Number(f.escaped);
    assert(camera.getWorldDirection(new Vector3()).dot(player.forward)>.9999);
  }
  const hover=player.position.clone();assert(player.flying()&&hover.y-beforeFlight.y>2.6);
  assert(escapeCount>0,'fixture must exercise canopy escape');
  const sideChanges=launchShoulders.slice(1).filter((side,i)=>side*launchShoulders[i]<0).length;
  assert(sideChanges<=1,'camera repeatedly flipped at foliage boundary');
  assert(launchShoulders.slice(0,12).every(x=>x>.5),'clear lift-off changed shoulder');
  assert(player.mobility().flightCamera.boom<5.9,'camera should not preserve shoulder by retreating into a long tiny-avater view');
  assert(tree.visible&&leaves.visible&&leaves.scale.x===1&&leaves.material.opacity===1,'camera must not modify foliage');
  const obstructedHover={...player.mobility().flightCamera};
  tree.visible=false;step(35);assert(camera.position.x-player.position.x>.65,'should return to preferred shoulder after clear hysteresis');
  player.setVirtualMove(0,1);step(60);const flatCruiseFrame=footprint(),climbOrigin=player.position.clone();
  assert(Math.abs(climbOrigin.y-hover.y)<.08);
  assert(flatCruiseFrame.height>.12&&flatCruiseFrame.centerX>.15&&flatCruiseFrame.centerX<.5,JSON.stringify(flatCruiseFrame));
  player.look(0,-240);player.setVirtualMove(0,1);step(90);const climbed=player.position.clone();
  const cruiseFrame=footprint();
  assert(cruiseFrame.centerX>.15&&cruiseFrame.centerX<.5,'character must stay left of center aim and clear of edge');
  assert(cruiseFrame.height>.12&&cruiseFrame.width>.07,'cruising avatar should not collapse to a distant dot');
  assert(climbed.y-climbOrigin.y>4&&climbed.z<climbOrigin.z-7,`up ${climbed.y-climbOrigin.y}`);
  player.prepareCast('mystic-bolt');step(40);const aimStart=player.position.y;step(38);
  assert(Math.abs(player.position.y-aimStart)<.025,'camera look must not climb during progress of a held cast');
  player.cancelCast();player.setVirtualMove(0,0);player.setVirtualLift(-1);step(24);
  const descent=player.mobility().cloak;assert(descent.windSpeed>2&&descent.drive>.07,JSON.stringify(descent));
  step(200);assert(!player.flying()&&player.grounded(),'swept controlled landing');
  player.reset();step(30);
  assert(player.position.distanceTo(base)<.04);assert(player.mobility().stance.every(Boolean));assert.equal(player.mobility().dashCount,0);
  player.toggleFlight();step(100);player.setVirtualMove(0,1);key('ShiftLeft');step(90);
  const boost=player.mobility();assert(boost.actualSpeed>28.5&&boost.flightPose.flightBoostPose>.85&&boost.cloak.windSpeed>25);
  const releaseAt=player.position.clone();key('ShiftLeft','keyup');player.setVirtualMove(0,0);step(90);
  const stopDistance=player.position.distanceTo(releaseAt);assert(stopDistance<11&&player.mobility().actualSpeed<.02);
  player.reset();step(20);
  // Grounded backpedal remains world-space motion but avatar and cast
  // socket follow the view. No camera switch to get an aligned hand.
  const stance=createCastStance(scene,player,()=>1);
  const sstep=(n)=>{for(let i=0;i<n;i++){stance.beforeStep();player.update(1/60);stance.apply(1/60)}};
  const backAt=player.position.clone();player.setVirtualMove(0,-1);stance.actor.prepareCast('mystic-bolt');sstep(54);
  const bodyForward=root.getWorldDirection(new Vector3());bodyForward.y=0;bodyForward.normalize();
  const aimHorizontal=player.forward.clone();aimHorizontal.y=0;aimHorizontal.normalize();
  assert(player.position.z-backAt.z>.8&&bodyForward.dot(aimHorizontal)>.90,'cast should face target while actual travel goes backward');
  assert(player.mobility().view==='third'&&stance.stats().power>.95&&stance.stats().right.alignment>.50);
  stance.actor.cancelCast();player.setVirtualMove(0,0);player.reset();step(30);
  player.toggleFlight();step(90);player.look(0,-210);player.syncAim();const dashAt=player.position.clone();
  key('KeyV');step(12);key('KeyV','keyup');const airDash=player.position.clone();
  assert(player.mobility().view==='third'&&player.mobility().dashCount===1&&airDash.y-dashAt.y>2&&dashAt.z-airDash.z>4,'V must be a swept directional dash, not camera toggle');
  key('KeyB');step(1);assert.equal(player.mobility().view,'first');key('KeyB','keyup');key('KeyB');step(1);assert.equal(player.mobility().view,'third');
  key('KeyB','keyup');player.reset();step(20);
  console.log(JSON.stringify({fixture:'actual controller, supplied GLB, tilted collider; no render',bootGrade:a.soleAngles,walkFootfalls:walkContacts,
    sideTravelCm:(Math.max(...xs)-Math.min(...xs))*100,forwardClimbM:climbed.y-climbOrigin.y,forwardTravelM:climbOrigin.z-climbed.z,
    capeDescentDrive:descent.drive,boomClearM:boomClear,boomRetractedM:boomObstructed,
    projectedUnlitFootprints:{stand:standFrame,flatCruise:flatCruiseFrame,climbingCruise:cruiseFrame},
    launchMinShoulderM:Math.min(...launchShoulders),escapeCount,sideChanges,obstructedHover,sprintSpeed,sprintContacts,
    cityBoostSpeed:boost.actualSpeed,cityBoostCapeWind:boost.cloak.windSpeed,cityBoostPose:boost.flightPose.flightBoostPose,stopDistance,explicitMouseLook:true,
    thirdPersonTapConvergence:7.25,combatBackpedalFacing:bodyForward.dot(aimHorizontal),directDashTravel:airDash.distanceTo(dashAt),resetAndGrounded:true}));
 }finally{player.dispose();mock.mock.restore();for(const [k,v] of Object.entries(old)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}floor.geometry.dispose();floor.material.dispose();leaves.geometry.dispose();leaves.material.dispose();}
});
test('high-speed flight sweep against actual Town10 V6 stone facade, not a substitute box or rendered test',async()=>{
 const j=JSON.parse(await readFile(new URL('../public/assets/environment-town10/town10-v6.gltf',import.meta.url),'utf8'));
 const b=await readFile(new URL('../public/assets/environment-town10/town10-v5.bin',import.meta.url));
 const source=j.nodes[2296];assert.match(source.name,/SM_Skyscraper_04_Base_01/);
 const v=(...a)=>new Vector3(...a),transform=n=>n.matrix?new Matrix4().fromArray(n.matrix):new Matrix4().compose(v(...(n.translation??[0,0,0])),new Quaternion(...(n.rotation??[0,0,0,1])),v(...(n.scale??[1,1,1])));
 const world=new Matrix4().makeTranslation(-22.5,0,-26.967).multiply(transform(j.nodes[j.scenes[0].nodes[0]])).multiply(transform(source));
 const read=(id,n)=>{const a=j.accessors[id],bv=j.bufferViews[a.bufferView],sz=a.componentType===5123?2:4,out=a.componentType===5123?new Uint16Array(a.count*n):a.componentType===5125?new Uint32Array(a.count*n):new Float32Array(a.count*n),read=a.componentType===5123?'readUInt16LE':a.componentType===5125?'readUInt32LE':'readFloatLE',step=bv.byteStride??n*sz,base=(bv.byteOffset??0)+(a.byteOffset??0);
  for(let i=0;i<a.count;i++)for(let k=0;k<n;k++)out[i*n+k]=b[read](base+i*step+k*sz);return out};
 const surface=new Group();
 for(const p of j.meshes[source.mesh].primitives){
  const g=new BufferGeometry();g.setAttribute('position',new BufferAttribute(read(p.attributes.POSITION,3),3));if(p.indices!==undefined)g.setIndex(new BufferAttribute(read(p.indices,1),1));
  g.applyMatrix4(world);const m=new Mesh(g);m.name=source.name;surface.add(m);
 }
 const nav=await createMapNavigation({surface,bounds:new Box3(v(-55,-3,-55),v(55,30,55))});
 try {
  const direction=v(0,0,-1),at=Array.from({length:10},(_,i)=>v(-1.25+i*.46,5.2,20)).find(p=>{const d=nav.ray(p.clone().add(v(0,.98,0)),direction,80);return d!==undefined&&d>44&&d<57;});
  assert(at,'real façade must be ahead');const ray=nav.ray(at.clone().add(v(0,.98,0)),direction,80),boundary=at.z-ray;
  const f=createFlightFeel(CITY_FLIGHT),velocity=v(0,0,0),goal=v(0,0,0),step=1/60;let maxSpeed=0,maxPenetration=0;
  for(let i=0;i<210;i++){const d=nav.ray(at.clone().add(v(0,.98,0)),direction,CITY_FLIGHT.boostSpeed**2/(2*CITY_FLIGHT_MOTION.brake)+1.45);
   goal.set(0,0,-cityFlightSafeSpeed(29,d));f.steer(velocity,goal,step);const prior=at.clone();nav.move(at,0,0,velocity.z*step,true);
   const speed=(prior.z-at.z)/step;if(speed+.7<velocity.length())velocity.set(0,0,-Math.max(0,speed));
   maxSpeed=Math.max(maxSpeed,speed);maxPenetration=Math.max(maxPenetration,boundary-at.z);
  }
  assert(maxSpeed>28.5&&maxPenetration<.025&&Math.abs(at.z-boundary)<.72,`real wall ${maxSpeed}, ${maxPenetration}, end ${at.z}, face ${boundary}`);
  console.log('actual V6 swept façade',{source:source.name,triangles:nav.triangles,maxSpeed,boundary,end:at.toArray(),maxPenetration});
 } finally {nav.dispose();for(const m of surface.children){m.geometry.dispose();m.material.dispose();}}
});
test('multi-road region physics replaces only the changed source collider, preserving distant collision',async()=>{
 const make=(x,y)=>{const root=new Group(),mesh=new Mesh(new BoxGeometry(4,.4,4));mesh.position.set(x,y-.2,0);root.add(mesh);
  let rev=0,cooks=0;return {revision:()=>rev,collisionData:()=>{cooks++;return collectMapTriangles(root)},stats:()=>({triangles:12}),
    lower(h){mesh.position.y-=h;rev++},cooks:()=>cooks,root}};
 const a=make(-5,0),b=make(5,.3),base=make(0,-4).root;
 base.userData.mutableSourceSurface={regions:[a,b],revision:()=>a.revision()+b.revision(),stats:()=>({triangles:24}),collisionData(){throw Error('Do not cook an aggregate replacement')}};
 const v=(...d)=>new Vector3(...d),nav=await createMapNavigation({surface:base,bounds:new Box3(v(-10,-5,-6),v(10,12,6))});
 try{
  const height=(x)=>4-nav.ray(v(x,4,0),v(0,-1,0),10);
  assert(Math.abs(height(-5))<.01&&Math.abs(height(5)-.3)<.01);
  a.lower(.65);assert(Math.abs(height(-5)+.65)<.012&&Math.abs(height(5)-.3)<.01);
  assert.deepEqual([a.cooks(),b.cooks()],[2,1]);
  b.lower(.24);assert(Math.abs(height(5)-.06)<.012&&Math.abs(height(-5)+.65)<.012);assert.deepEqual([a.cooks(),b.cooks()],[2,2]);
 }finally{nav.dispose();for(const o of [base,a.root,b.root])for(const m of o.children){m.geometry.dispose();m.material.dispose();}}
});
