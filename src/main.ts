import {harbourHero} from './harbour/hero-finish.ts';
import {harbourPolish,harbourCinema} from './harbour/polish.ts';
import {cinemaExposure} from './harbour/cinema-light.ts';
import {applyHarbourSky} from './harbour/practicals.ts';
import {createTownCinematicRenderer} from './town-cinematic-renderer.ts';
import {arrivalPose} from './arrival-camera.ts';
import {flightView} from './harbour/flight-optics.ts';
import {skylineArrival} from './harbour/sky-arrival.ts';
import {installHarbourLighting} from './harbour/local-lights.ts';
import {createBattleLedger,type BattleGround} from './battle-ledger.ts';
import {createBattleMap} from './battle-map.ts';
import {createCityArrival} from './cinematic-arrival.ts';
import {createPatrolSignals} from './patrol-signals.ts';
import {patrolBoot} from './patrol-config.ts';
import {createAirspace,type PatrolAir} from './patrol-interceptors.ts';
import {preparePatrolEnemyArt,patrolEnemySourceStats} from './patrol-enemy-art.ts';
import {createCare,type PatrolCare} from './patrol-care.ts';
import {createTownRenderPass} from './city-render-pass';
import {createCityDrawPackets} from './city-draw-packets';
import * as THREE from 'three';
import {createCastStance} from './cast-stance';
import {WebGPURenderer} from 'three/webgpu';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {buildEnvironment} from './environment';
import {createImportedDestruction} from './imported-destruction';
import {createPlayer} from './player';
import {createCombat} from './combat';
import {createUI} from './ui';
import {createSandboxUI} from './sandbox-ui';
import {createWorldUI} from './world-ui';
import {createBlackRelay,chooseRelayMount,type MissionPoint} from './mission-black-relay';
import {createBlackRelayUI} from './mission-black-relay-ui';
import {createWorldPresentation} from './world-presentation'; 
 import {createAporosaVisualBatches} from './town10-foliage-visibility.ts';
import {loadCanopyLevels} from './harbour/canopy.ts';
import type {Town10WorldState} from './world-state-town10';
import {createFX} from './fx';
import {createSound} from './sound';
import {createImpactFX} from './impact-fx';
import {createTownDaylight,loadTownDaylight,qualitySettings,parseQuality,qualityPixelRatio,collectSurfaceTextures,configureTextureSampling,timeOfDay,createFootContact,correctSandboxShelterGlass} from './lighting';
import type {Quality,TimeOfDay} from './lighting';
import {createCityTraffic} from './city-traffic';
import {createCityPedestrians} from './city-pedestrians';
import {createCityReactionDirector} from './city-reaction';
import type {CityDamageEvent,CityDamageReachable,CityDamageTransition,CityRayHit} from './city-damage.ts';
import type {DynamicSourceDebris} from './source-collision';
import {createCityNight} from './city-night';
import {finishTownMaterials} from './city-finish';
import {createCameraFeel} from './camera-feel';
import type {MotionMode} from './camera-feel';
const sound=createSound();

type Ability = 'bolt'|'shield'|'pulse'|'ultimate';
const app=document.querySelector<HTMLElement>('#app')!;
let canvas=document.querySelector<HTMLCanvasElement>('#game')!;
const scene = new THREE.Scene();
scene.background=new THREE.Color(0x627681);
scene.fog=new THREE.FogExp2(0x9aa0a1,0.0048);
const camera = new THREE.PerspectiveCamera(62,1,.07,290);
camera.position.set(2,4,12);
const hemi=new THREE.HemisphereLight(0xcbdde9,0x343a3c,.85);
scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffdeb8,1.90);
sun.position.set(-38,58,28);
sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-45,right:45,top:45,bottom:-45,near:1,far:130});
sun.shadow.normalBias=.045;sun.shadow.bias=-.00024;
scene.add(sun,sun.target);
const rim=new THREE.DirectionalLight(0x8cb9d5,.48);rim.position.set(30,15,-35);scene.add(rim);
const params=new URLSearchParams(location.search);
const fastScene=params.get('opt')==='1'&&params.get('world')==='1';
let queryRevision=0;
const townDaylight=params.get('map')==='town10'&&params.get('lighting')!=='legacy';
const feelEnabled=params.get('feel')==='1';
const sandboxEnabled=feelEnabled&&params.get('sandbox')==='1';
const worldEnabled=sandboxEnabled&&params.get('world')==='1'&&params.get('map')==='town10';
const missionEnabled=worldEnabled&&params.get('mission')==='black-relay';
const freecastEnabled=worldEnabled&&!missionEnabled&&params.get('freecast')==='1';
// Opt-in until real browser damage acceptance; no mission changes.
const cityDamageEnabled=worldEnabled&&!missionEnabled&&params.get('cityDamage')==='1';
if(worldEnabled){camera.fov=66;camera.updateProjectionMatrix();}
const artFinish=townDaylight&&worldEnabled&&params.get('cityFinish')!=='0';
let cityTime:TimeOfDay=artFinish?timeOfDay(params.get('time')):'day';
let cityNight:Awaited<ReturnType<typeof createCityNight>>|null=null;
const trafficEnabled=worldEnabled&&params.get('traffic')==='1';
// Real pedestrians follow authored sidewalks. Default on in living open-world mode; explicit 0 disables.
const pedestriansEnabled=worldEnabled&&(params.get('pedestrians')==='1'||(!missionEnabled&&trafficEnabled&&params.get('pedestrians')!=='0'));
let pedestrians:Awaited<ReturnType<typeof createCityPedestrians>>|null=null;
let traffic:ReturnType<typeof createCityTraffic>|null=null;
const disabledVehicleBlasts=new Set<string>();
const career=worldEnabled&&!missionEnabled?patrolBoot?.career:undefined;
// Patrol expands saved settings before main reads its URL. Only the actual
// Harbour path gets the remapped sky. Quality and motion are independent.
const cinemaRequested=harbourCinema&&townDaylight&&!!career&&params.get('harbour')!=='0'&&
 params.get('cityBreak')!=='0'&&params.get('render')==='webgl'&&params.get('townRepair')!=='0'&&params.get('townVersion')!=='5';
if(career)sound.setVolume(career.state.settings.volume);
let air:PatrolAir|undefined,care:PatrolCare|undefined;
let signals:ReturnType<typeof createPatrolSignals>|undefined;
let inform=(label:string)=>{void label};
let cityConfirmedHits=0,cityLastHit:CityDamageTransition|null=null;
function cityRaycast(o:THREE.Vector3,d:THREE.Vector3,max:number,skip?:string):CityRayHit|undefined{
 if(!cityDamageEnabled)return undefined;const a=pedestrians?.raycast(o,d,max),b=traffic?.raycast(o,d,max);
 const near=a&&b?(a.distance<=b.distance?a:b):a??b;
 return air?.raycast(o,d,near?.distance??max,skip)??near;
}
function presentCityDamage(hit:CityDamageTransition){
 if(!cityDamageEnabled||hit.damage<=0)return;
 care?.notice(hit);if(hit.sourceId?.startsWith('interceptor:'))cityReaction?.hostileContact(hit.point,hit.strength,'contact');cityConfirmedHits++;cityLastHit={...hit,point:{...hit.point}};
 impactFx?.emitCityDamage(hit);const e=camera.matrixWorld.elements;
 sound.vehicleDamage(hit,{position:camera.position,right:{x:e[0],y:e[1],z:e[2]}});
 // A single stylized, local virtual scenery impulse on a confirmed disabled car.
 // No recursive city-damage dispatch or new source objects.
 if(hit.actor==='vehicle'&&hit.state==='disabled'&&!disabledVehicleBlasts.has(hit.id)){
   disabledVehicleBlasts.add(hit.id);destruction?.blast(new THREE.Vector3(hit.point.x,hit.point.y,hit.point.z),3.6,12.5);
 }
}
function routeCityDamage(event:CityDamageEvent,reachable?:CityDamageReachable){
 if(!cityDamageEnabled)return 0;
 const airborne=air?.damage(event,reachable)??0;
 if(event.kind==='direct'&&event.targetId.startsWith('interceptor:'))return airborne;
 const a=pedestrians?.damage(event,reachable),b=traffic?.damage(event,reachable);
 const hits=[...(a?.hits??[]),...(b?.hits??[])];for(const hit of hits)presentCityDamage(hit);return hits.length+airborne;
}
const cityReaction=trafficEnabled||pedestriansEnabled?createCityReactionDirector(
 a=>pedestrians?.impact(a.point,a.radius,a.strength,a.urgency)??0,
 a=>traffic?.alert(a.point,a.radius,a.strength,a.urgency)??{count:0},
 warning=>{const e=camera.matrixWorld.elements;sound.cityWarning(warning,{position:camera.position,right:{x:e[0],y:e[1],z:e[2]}});}
):undefined;
let cityFinish:Awaited<ReturnType<typeof finishTownMaterials>>|null=null;
const initialMotion:MotionMode=career?.state.settings.motion??(matchMedia('(prefers-reduced-motion: reduce)').matches?'reduced':'full');
const harbourView=params.get('harbour')==='1'||(cinemaRequested&&!params.has('harbour'));
const cameraFeel=feelEnabled?createCameraFeel(initialMotion,worldEnabled,harbourView):null;
const daylight=townDaylight?createTownDaylight(scene,hemi,sun,rim,worldEnabled?'world':sandboxEnabled?'sandbox':'city',cityTime,cinemaRequested):null;
const footContact=townDaylight?createFootContact(scene):null;

type Renderer=THREE.WebGLRenderer|WebGPURenderer;
let renderer: Renderer;
let film:ReturnType<typeof createTownCinematicRenderer>|undefined;
let renderBackend='initializing';
let paused=false, quality:Quality=parseQuality(params.get('quality'),sandboxEnabled?'medium':townDaylight?'low':'high');
let player:Awaited<ReturnType<typeof createPlayer>>;
let stance:ReturnType<typeof createCastStance>|undefined;
let focusZoom=0;
const aimAxis=new THREE.Vector3(),boom=new THREE.Vector3();
let environment:Awaited<ReturnType<typeof buildEnvironment>>; 
 let foliageVisibility:ReturnType<typeof createAporosaVisualBatches>|undefined;
let treeDetail:Awaited<ReturnType<typeof loadCanopyLevels>>;
let townPass:ReturnType<typeof createTownRenderPass>|undefined;
let packets:ReturnType<typeof createCityDrawPackets>|undefined;
let destruction:Awaited<ReturnType<typeof createImportedDestruction>>;
let combat:ReturnType<typeof createCombat>;
let fx:ReturnType<typeof createFX>;
let heroFinish:ReturnType<typeof harbourHero>;
let impactFx:ReturnType<typeof createImpactFX>;
let ui:ReturnType<typeof createUI>|ReturnType<typeof createSandboxUI>|ReturnType<typeof createWorldUI>;
let sandboxUI:ReturnType<typeof createSandboxUI>|undefined;
let worldUI:ReturnType<typeof createWorldUI>|undefined;
let mission:ReturnType<typeof createBlackRelay>|undefined,missionHud:ReturnType<typeof createBlackRelayUI>|undefined;
let missionWorld={releasedPieces:0,burning:0,groundChanged:0};
const missionPoint=(v:readonly number[]):MissionPoint=>[v[0],v[1],v[2]];
let worldState:Town10WorldState|undefined;
let worldPresentation:ReturnType<typeof createWorldPresentation>|undefined;
let arrival:ReturnType<typeof createCityArrival>|undefined;
let skyline:ReturnType<typeof skylineArrival>|undefined;
let openingStage=0;
const battleLedger=createBattleLedger();let battleMap:ReturnType<typeof createBattleMap>|undefined;
let surfaceTextures:Set<THREE.Texture>|undefined;
let anisotropy=1;
let sandboxGlass:ReturnType<typeof correctSandboxShelterGlass>|null=null;
let frame=0, renderFps=0,last=performance.now(),hudClock=0,worldClock=0,worldStasisBodies=0,accumulator=0;
let ready=false, stopped=false;
let chargePointer:number|null=null,feedbackHp=100,feedbackEnemyHp=100,lastWheel=-Infinity;
let quickCast:{code:string;previous:number}|null=null;
const getColliders=()=>[...(environment?.colliders??[]),...(destruction?.colliders()??[])];
const cancelCharge=()=>{
 chargePointer=null;quickCast=null;care?.cancel();
 sound.stopBeam();sound.stopManipulation();sound.stopResource();sound.stopTechnical();
 if(sandboxEnabled)combat?.cancelSandboxCast?.();else combat?.cancelCharge?.();
 ui?.updateCharge(0,false);
};
const selectPower=(slot:number)=>{
 if(!sandboxEnabled||!ready||paused)return false;
 const previous=combat.getSandboxState();
 const selected=combat.selectSandboxPower(slot);
 // The sandbox controller cancels a held cast when switching slots. Preserve
 // each already-committed outward field instead of treating a later hotbar
 // choice as a cancellation of the real released physics.
 if(selected&&previous&&slot!==previous.selected&&previous.active){chargePointer=null;quickCast=null;ui?.updateCharge(0,false);}
 return selected;
};
function beginQuick(code:string,slot:number){
 if(!ready||paused||!worldEnabled||quickCast||care?.working())return false;
 const previous=combat.getSandboxState()?.selected??1;
 if(combat.getSandboxState()?.active)cancelCharge();
 if(!selectPower(slot))return false;
 sound.init();player.syncAim?.();
 if(!combat.beginSandboxCast()){selectPower(previous);return false;}
 quickCast={code,previous};return true;
}
function finishQuick(code:string){
 if(!quickCast||quickCast.code!==code)return false;
 const before=quickCast.previous;quickCast=null;
 if(ready&&!paused){player.syncAim?.();combat.releaseSandboxCast();selectPower(before);}
 else cancelCharge();return true;
}
const toggleSandboxOpponent=()=>{
 if(!sandboxEnabled||!ready||paused||missionEnabled)return;
 if(combat.getSandboxState()?.active)cancelCharge();
 combat.toggleSandboxOpponent();
 const next=combat.getState();feedbackHp=next.health;feedbackEnemyHp=next.enemyHealth;
};
const reset=()=>{
  if(!ready)return;
  queryRevision++;arrival?.stop();battleLedger.reset();cancelCharge();care?.reset();career?.campaign.resetLive();air?.reset();signals?.reset();cameraFeel?.reset();feedbackHp=feedbackEnemyHp=100;
  sound.resetDestruction();sound.resetSoundscape();destruction.reset(); worldState?.reset(); worldPresentation?.reset();worldStasisBodies=0;worldClock=0;combat.reset(); stance?.clear();focusZoom=0;player.reset();traffic?.reset();pedestrians?.reset();cityReaction?.reset();sound.stopCityWarning();sound.stopVehicleDamage();disabledVehicleBlasts.clear();cityConfirmedHits=0;cityLastHit=null; fx.reset();impactFx.reset();
  mission?.reset();missionWorld={releasedPieces:0,burning:0,groundChanged:0};
  accumulator=0;last=performance.now();
};
const deployMission=()=>{if(!ready||!mission)return;sound.init();reset();mission.start();};
const setQuality=(q:Quality)=>{
 quality=q;
 if(!renderer)return;
 renderer.shadowMap.enabled=true;
 if(daylight){daylight.setQuality(q);camera.far=career&&params.get('harbour')!=='0'?1360:qualitySettings[q].far;}
 else sun.shadow.mapSize.setScalar(q==='low'?1024:2048);
 if(environment&&'harbour' in environment&&environment.harbour)applyHarbourSky(scene,sun,hemi,rim,cityTime,daylight?.orientSky);
 // Both Three render backends resize the existing shadow target on update.
 // Disposing a target here invalidates cached WebGPU node bindings.
 sun.shadow.needsUpdate=true;
 if(surfaceTextures)anisotropy=configureTextureSampling(surfaceTextures,renderer,q);
 impactFx?.setQuality(q);worldPresentation?.setQuality(q);void cityFinish?.setQuality(q);cityNight?.setQuality(q);traffic?.setQuality(q);pedestrians?.setQuality(q);
 resize();
};
function resize(){if(!renderer)return;const w=window.innerWidth,h=window.innerHeight;
 const ratio=daylight?qualityPixelRatio(quality):Math.min(window.devicePixelRatio,quality==='low'?1:1.5);
 if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
 camera.aspect=w/Math.max(h,1);camera.updateProjectionMatrix();renderer.setSize(w,h,false)}
async function initRenderer(){
 // Separate rendering backend from the destruction backend: a WebGPU renderer
 // does not imply that physics is GPU-computed.
 try {
   if(new URLSearchParams(location.search).get('render')==='webgl')throw new Error('WebGL requested');
   if(!('gpu' in navigator))throw new Error('WebGPU unavailable');
   const wgpu=new WebGPURenderer({canvas,antialias:true,powerPreference:'high-performance'});
   await wgpu.init();
   renderer=wgpu;
   renderBackend=(wgpu.backend as unknown as {isWebGPUBackend?:boolean}).isWebGPUBackend?'WebGPU':'WebGL2 (Three WebGPU fallback)';
 }catch(error){
   if(params.get('render')!=='webgl')console.warn('Renderer: WebGPU not available; using WebGL2.',error);
   const fresh=canvas.cloneNode(false) as HTMLCanvasElement;
   canvas.replaceWith(fresh);canvas=fresh;
   renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
   if(harbourView)installHarbourLighting();
   renderBackend='WebGL2';
 }
 renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;
 renderer.toneMappingExposure=townDaylight?(worldEnabled?.99:sandboxEnabled?.96:1.02):.80;
 renderer.shadowMap.enabled=true;
 renderer.shadowMap.type=THREE.PCFShadowMap;
 setQuality(quality);
}
function trigger(ability:Ability){
 if(ready&&!paused){sound.init();combat.trigger(ability);}
}
function input(e:KeyboardEvent){
 const el=e.target as HTMLElement|null;
 if(e.repeat||paused||el?.isContentEditable||['INPUT','TEXTAREA','SELECT','BUTTON'].includes(el?.tagName??''))return;
 if(care&&ready&&e.code==='KeyE'&&!career?.state.campaign.onDuty&&care.state()?.near){e.preventDefault();sound.init();care.hold(true);return}
 if(mission&&e.code==='KeyJ'){e.preventDefault();const m=mission.snapshot();if(m.startable||m.retryable)deployMission();return;}
 if(feelEnabled&&['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','ShiftLeft','ShiftRight','Space','KeyF','KeyC'].includes(e.code))sound.init();
 if(worldEnabled&&['KeyG','KeyQ','KeyE'].includes(e.code)){e.preventDefault();beginQuick(e.code,e.code==='KeyG'?2:e.code==='KeyQ'?8:3);return}
 const abilities:Record<string,Ability>={KeyQ:'shield',KeyE:'pulse',KeyR:'ultimate'};
 if(sandboxEnabled){
   const slot=(worldEnabled?/^(?:Digit|Numpad)([0-9])$/:/^(?:Digit|Numpad)([1-5])$/).exec(e.code);
   if(slot){e.preventDefault();selectPower(Number(slot[1])||10);}
   if(worldEnabled&&(e.code==='Minus'||e.code==='NumpadSubtract')){e.preventDefault();selectPower(11);}
   if(worldEnabled&&e.code==='KeyR'){e.preventDefault();combat.toggleThrow();}
   if(e.code==='KeyX'){e.preventDefault();toggleSandboxOpponent();}
 }else if(abilities[e.code]){e.preventDefault();trigger(abilities[e.code]);}
 if(e.code==='KeyT'){
   e.preventDefault();
   if(sandboxEnabled&&e.shiftKey){cancelCharge();combat.restoreSandboxNearby();}
   else reset();
 }
 if(e.code==='KeyM'){e.preventDefault();sound.toggle();}
 if(e.code==='Escape'&&feelEnabled)cancelCharge();
}
function onWheel(e:WheelEvent){
 if(!worldEnabled||!ready||paused||e.ctrlKey||e.metaKey||(!(e.target===canvas)&&document.pointerLockElement!==canvas)||Math.abs(e.deltaY)<1)return;
 e.preventDefault();const now=performance.now();if(now-lastWheel<100)return;lastWheel=now;
 const s=combat.getSandboxState();if(s?.active&&s.selected===3){combat.adjustGrip(e.deltaY<0?1:-1);return}if(s)selectPower((s.selected-1+(e.deltaY>0?1:s.powerCount-1))%s.powerCount+1);
}
function onPointer(e:PointerEvent){
 if(e.button===2&&document.pointerLockElement===canvas&&worldEnabled){e.preventDefault();beginQuick('Mouse2',1);return}
 if(e.button!==0||paused||!ready||care?.working()||quickCast)return;
 if(!feelEnabled){trigger('bolt');return;}
 if(chargePointer!==null)return;
 sound.init();player.syncAim?.();
 if(sandboxEnabled?combat.beginSandboxCast():combat.beginCharge())chargePointer=e.pointerId;
}
function onPointerUp(e:PointerEvent){
 if(e.button===2&&finishQuick('Mouse2'))return;
 if(!feelEnabled||chargePointer!==e.pointerId||e.button!==0)return;
 chargePointer=null;
 if(ready&&!paused){player.syncAim?.();if(sandboxEnabled)combat.releaseSandboxCast();else combat.releaseCharge();}
 else cancelCharge();
}
// Pointer events fire down/up only for the first and last pressed mouse
// buttons. Forward a chord's intermediate changes to the existing inputs.
// This keeps aiming while casting and casting mid-drag symmetric.
function onCastChord(e:PointerEvent){
 if(e.pointerType!=='mouse'||(e.button!==0&&e.button!==2))return;
 const bit=e.button===0?1:2,pressed=!!(e.buttons&bit);
 if(pressed&&!(e.buttons&~bit)||!pressed&&!e.buttons)return;
 if(pressed&&e.target!==canvas&&document.pointerLockElement!==canvas)return;
 if(e.button===0){if(pressed)onPointer(e);else onPointerUp(e);return;}
 if(document.pointerLockElement===canvas){if(pressed)onPointer(e);else onPointerUp(e);return;}
 canvas.dispatchEvent(new PointerEvent(pressed?'pointerdown':'pointerup',{
  bubbles:true,pointerId:e.pointerId,pointerType:'mouse',button:2,buttons:e.buttons,clientX:e.clientX,clientY:e.clientY
 }));
}
function onPointerCancel(e:PointerEvent){
 if(feelEnabled&&(chargePointer===e.pointerId||quickCast?.code==='Mouse2'))cancelCharge();
}
function onMenu(e:Event){
 paused=Boolean((e as CustomEvent<{open:boolean}>).detail?.open);player?.setEnabled(!paused);
 if(paused&&feelEnabled){cancelCharge();sound.stopVehicleDamage();sound.stopSoundscape();}
 if(paused&&document.pointerLockElement===canvas)document.exitPointerLock();
 last=performance.now();accumulator=0;
}
function tick(now:number){
 if(stopped||!ready)return;
 const elapsed=Math.min(.10,Math.max(0,(now-last)/1000));last=now;
 frame++;
 let simulated=0;
 if(elapsed>0)renderFps=renderFps===0?1/elapsed:THREE.MathUtils.lerp(renderFps,1/elapsed,.045);
 const title=worldUI?.titleActive?.()??false;
 const orbit=skyline&&!skyline.finished&&openingStage!==1&&(title||skyline.visible)?skyline:undefined;
 const departing=!!orbit&&!title;
 if(!paused&&!departing){
   accumulator+=elapsed;
   const step=1/60;
   let iterations=0;
   // rAF can round a 60 Hz interval down to 16.6 ms. Carry the small
   // negative residual forward rather than alternating a hold and two ticks.
   const allowance=harbourView ? .00045 : 0;
   while(accumulator+allowance>=step&&iterations<5){
     queryRevision++;
     cityReaction?.step(step);pedestrians?.step(step,player.position,cityReaction?.alarm);traffic?.step(step,player.position,pedestrians?.trafficObstacles(),cityReaction?.alarm);if(cityDamageEnabled){for(const hit of pedestrians?.drainDamageEvents()??[])presentCityDamage(hit);for(const hit of traffic?.drainDamageEvents()??[])presentCityDamage(hit);}stance?.beforeStep();player.update(step);stance?.apply(step);
     const mobility=worldEnabled?player.mobility():null;
     cameraFeel?.motion({position:player.position,forward:player.forward,grounded:player.grounded(),flying:player.flying(),dt:step,dashActive:mobility?.dashActive,dashProgress:mobility?.dashProgress});
     if(air){if(air.setEncounter(career?.campaign.encounter(),player.position,player.forward))combat.clearPatrolShots();if(combat.patrolActive())air.step(step,player.position);}
     combat.update(step);
     care?.step(step,{player:player.position,grounded:player.grounded()&&!player.flying(),health:combat.patrolHealth(),busy:chargePointer!==null||quickCast!==null||!!mobility?.dashActive});
     destruction.update(step);worldState?.update(step);fx.update(step);impactFx.update(step,camera,destruction.residueBodies?.()??[]);
     queryRevision++;accumulator-=step;iterations++;
   }
   if(iterations===5)accumulator=Math.min(accumulator,step);
   simulated=iterations*step;
   if(!iterations&&player.harbourMotion)player.syncAim();
 }
 const lensMode=cameraFeel?.motionMode()??initialMotion;
 const aerial=orbit?.pose(camera,elapsed,lensMode);
 if(harbourView)flightView(scene).update(player.position,camera,simulated,
  !paused&&!orbit&&player.flying()&&lensMode==='full'&&params.get('effects')!=='0'&&!chargePointer&&!quickCast);
 daylight?.follow(orbit?.feet??player.position,player.forward,frame,paused,fastScene);
 if('harbour' in environment)environment.harbour?.update(player.position,frame,paused?0:elapsed,quality,traffic?.cars(),pedestrians?.people());
 cityNight?.update(player.position,frame,camera.quaternion);
 // Player displacement spans whole fixed steps, even on high refresh displays.
 const bootContacts=heroFinish?.(simulated,quality,lensMode==='full'&&params.get('effects')!=='0',orbit?.feet,elapsed);
 footContact?.update(player.position,player.forward,player.grounded()&&!player.flying()&&!bootContacts,elapsed);
 const sandbox=sandboxEnabled?combat.getSandboxState():null;
 const charge=sandbox??(feelEnabled?combat.getChargeState():null);
 if(charge)ui.updateCharge(charge.progress,charge.active);
 // The player/collision camera is always the simulation camera. The separate
 // render camera stays on the same optical axis throughout the cast. Aiming and
 // movement do not inherit recoil or presentation-only inertia.
 const lensCharge=charge?.active&&(!sandbox||(worldEnabled?[1,5,8].includes(sandbox.selected):[1,2,5].includes(sandbox.selected)))?charge.progress:0;
 let view=cameraFeel?.prepare(camera,elapsed,lensCharge,paused)??camera;
 // A small inward travel on the center ray keeps presentation, reticle
 // and simulation aligned. Collapse the effect near walls or in first
 // person. Reduced-motion mode and the regular follow camera stay intact.
 if(worldEnabled&&cameraFeel&&view!==camera){
   const canFocus=cameraFeel.stats().mode==='full'&&player.mobility().view!=='first';
   const focus=canFocus&&sandbox?.active?([1,4,9].includes(sandbox.selected)?1:[2,3,6,7,10].includes(sandbox.selected)?.58:.23):0;
   if(harbourView){
    camera.getWorldDirection(aimAxis);
    const room=THREE.MathUtils.smoothstep(boom.subVectors(player.position,camera.position).dot(aimAxis),3.35,5.2);
    if(!paused)focusZoom+=(focus*room-focusZoom)*-Math.expm1(-4.5*Math.min(elapsed,.05));
    if(canFocus&&focusZoom>.0001){view.zoom*=1+.055*focusZoom;view.updateProjectionMatrix()}
   }else{
    if(!paused)focusZoom+=(focus-focusZoom)*(1-Math.exp(-(focus>focusZoom?4.1:3.8)*elapsed));
    if(canFocus&&focusZoom>.001){
      camera.getWorldDirection(aimAxis);
      const depth=boom.subVectors(player.position,camera.position).dot(aimAxis);
      const room=THREE.MathUtils.smoothstep(depth,3.35,5.20);
      const w=focusZoom*room;
      view.position.addScaledVector(aimAxis,Math.min(.62,Math.max(0,depth-3.38))*w);
      view.zoom*=1+.082*w;view.updateProjectionMatrix();view.updateMatrixWorld();
    }
   }
 }
 if(aerial)view=aerial;
 else if(skyline?.finished)view=skyline.blend(view,elapsed);
 else if(title&&!skyline){
   const shot=arrivalPose(view,player.position,player.forward,0,(a,b,d)=>player.raycastWorld(a,b,d));
   view=shot.camera;if(!shot.blocked){const a=view.aspect;view.setViewOffset(1000*a,1000,-190*a,0,1000*a,1000);view.updateProjectionMatrix();}
 }else if(arrival&&!skyline)view=arrival.render(view,player.position,player.forward,elapsed,(a,b,d)=>player.raycastWorld(a,b,d));
 const axes=view.matrixWorld.elements,listenerPose={position:view.position,right:{x:axes[0],y:axes[1],z:axes[2]}};
 if(worldEnabled){
   if(career){
     const rolling=air?.units().find(u=>u.kind==='tank'&&u.art.root.visible&&u.hp>0&&!u.frozen&&u.grounded&&u.speed>.22);
     sound.streets(elapsed,listenerPose,!paused&&!document.hidden,cityReaction?.alarm,pedestrians?.people()??[],traffic?.cars()??[],rolling?.p);
   }
   sound.updateEnemyAmbience(paused?0:elapsed,air?.audioSources()??[],listenerPose,!paused&&!document.hidden);
   sound.updateDestruction(paused?0:elapsed,listenerPose,(origin,dir,len)=>player.raycastWorld?.(new THREE.Vector3(origin.x,origin.y,origin.z),new THREE.Vector3(dir.x,dir.y,dir.z),len),!paused&&!document.hidden);
   sound.updateSoundscape(paused?0:elapsed,()=>{const m=player.mobility(),city=harbourPolish&&'harbour' in environment?environment.harbour:undefined;
    return {bank:city?m.flightPose?.flightBank??0:undefined,wet:city?.finish.climate.value.y,flying:player.flying(),grounded:player.grounded(),speed:m.actualSpeed??0,vertical:m.flightPose?.flightVertical??0,dash:m.dashActive,casting:!!sandbox?.active}}, listenerPose,()=>traffic?.audioSources()??[],!paused&&!document.hidden);}
 if(worldPresentation){
   const arcane=combat.arcaneFrame(),sockets=player.castSockets();
   const manipulationBodies=destruction.fieldBodies?.()??[];
   for(const u of air?.units()??[])if(u.bound&&u.hp>0)manipulationBodies.push({id:u.id,position:u.p,half:u.half,rotation:u.art.root.quaternion,mode:'bind',velocity:u.v});
   if(traffic?.grip.displaced.size)manipulationBodies.push(...traffic.grip.visual());
   worldPresentation.update(paused?0:elapsed,view,sandbox?{...sandbox,stasisBodies:worldStasisBodies}:null,sockets,worldState?.hotspots,{...arcane,gesture:stance?.gesture(),bodies:manipulationBodies});
   worldPresentation.updateWarnings(elapsed,view,player.position,air?.units()??[],arcane.shots,paused,cameraFeel?.motionMode()??'full');
   sound.updateThreatWarning(worldPresentation.threatSound(),listenerPose,!paused&&!document.hidden);
   sound.updateBeam(paused?undefined:arcane.beam,listenerPose);
   sound.updateTechnical(!paused&&arcane.docking?arcane.armor:undefined,listenerPose);
   sound.updateResource(!paused&&sandbox?{selected:sandbox.selected,active:sandbox.active,progress:sandbox.progress,storedEnergy:'storedEnergy' in sandbox?Number(sandbox.storedEnergy):0,targetHit:sandbox.targetHit,target:sandbox.target,channel:arcane.channel,left:sockets.left,right:sockets.right}:undefined,listenerPose);
   const manipulationSlot=sandbox?.selected;
   sound.updateManipulation(!paused&&sandbox?.active&&(manipulationSlot===3||manipulationSlot===6)?{
      slot:manipulationSlot,target:sandbox.target,progress:sandbox.progress,load:'load' in sandbox?Number(sandbox.load??0):0,
      count:manipulationBodies.filter(b=>b.mode===(manipulationSlot===3?'bind':'stasis')).length+Number(manipulationSlot===3&&arcane.restraint?.kind==='bind')+Number(manipulationSlot===6&&!!arcane.frozenMachine)+Number(manipulationSlot===6)*arcane.shots.filter(q=>q.stasisHeld).length
   }:undefined,listenerPose);
 }
 if(mission&&missionHud&&sandbox&&'robotPosition' in sandbox&&Array.isArray(sandbox.robotPosition)){
   const combatState=combat.getState();
   mission.update(paused?0:elapsed,{player:missionPoint(player.position.toArray()),grounded:player.grounded()&&!player.flying(),health:combatState.health,enemyHealth:combatState.enemyHealth,
     enemyActive:sandbox.opponentEnabled,destroyedRobot:'destroyedRobot' in sandbox&&!!sandbox.destroyedRobot,robot:missionPoint(sandbox.robotPosition),
     allyEnabled:'allyEnabled' in sandbox&&!!sandbox.allyEnabled,allyAwaken:'awaken' in sandbox?Number(sandbox.awaken):0,...missionWorld});
   missionHud.render(mission.snapshot(),view,missionPoint(player.position.toArray()));
 }
 packets?.sync();
 if(signals&&air&&care)signals.update(paused?0:elapsed,view,air,care,player.castSockets().right);
 if('harbour' in environment)environment.harbour?.kit.selectView(view,quality);
 traffic?.render(view,player.position,harbourView?sun:undefined);pedestrians?.render(view,player.position,elapsed,paused);foliageVisibility?.sync();treeDetail?.update(view,quality);foliageVisibility?.noteView(view);
 // Keep off-axis materials available to the one-time Harbour shader queue.
 // Three still frustum-culls the actual draw. Resume the compact list next frame.
 const submitted=openingStage!==1&&townPass?.begin(view,orbit?.feet??player.position);
 if(submitted&&townPass&&'harbour' in environment)environment.harbour?.kit.screenBlocks(townPass.walls.hidden,townPass.walls.count);
 try{film?.setLook(cityTime,quality);const output=film?.bridge??renderer;if(worldPresentation)worldPresentation.renderView(output,scene,view,cameraFeel?.motionMode()??'full',paused);else output.render(scene,view)}catch(err){stopped=true;console.error(err);ui.error('Rendering stopped. Open console for details.');return;}finally{if(submitted)townPass!.end()}
 if(openingStage===1){
  openingStage=2;last=performance.now()
 }else if(openingStage===2){
  openingStage=0;ui.ready();last=performance.now()
 }else if(departing){
  orbit!.leave(lensMode);last=performance.now();accumulator=0
 }
 hudClock+=elapsed;worldClock+=elapsed;
 if(hudClock>.10){
   hudClock=0; const s=combat.getState(), p=destruction.getStats();
   if(mission){const w=worldState?.snapshot();missionWorld={releasedPieces:p.destroyed,burning:w?.burning??0,groundChanged:p.mutableGround?.changed??0};}
   let edgeNotice='';
   if(feelEnabled&&townDaylight){
     const b=environment.navigationBounds,x=player.position.x,z=player.position.z;
     if(Math.min(x-b.min.x,b.max.x-x,z-b.min.z,b.max.z-z)<4)edgeNotice='Edge of mapped city';
     else if(player.flying()&&b.max.y-player.position.y<5)edgeNotice='Flight ceiling reached';
   }
   ui.update({...s,flying:player.flying(),backend:renderBackend+' / '+p.backend,fps:renderFps,destroyed:p.destroyed,map:environment.label,loaded:player.loaded(),edgeNotice});
   if(sandbox){sandboxUI?.updateSandbox(sandbox);sandboxUI?.updateMobility(player.mobility().view);worldStasisBodies=p.stasisBodies??0;worldUI?.updateSandbox({...sandbox,stasisBodies:worldStasisBodies});worldUI?.updateMobility(player.mobility().view);}
   if(career&&care&&air){
     const ground=p.mutableGround;
     const patches=(ground?.patches??(ground?[ground]:[])).map(q=>({center:[q.center[0],q.center[1],q.center[2]] as [number,number,number],revision:q.revision,changed:q.changed,depth:q.depth})) as BattleGround[];
     const battle=battleLedger.frame(patches),airState=air.state();
     worldUI?.updatePatrol({player:player.position,grounded:player.grounded()&&!player.flying(),people:pedestrians?.people()??[],cars:traffic?.cars()??[],care:care.state(),air:airState,armor:combat.patrolHealth(),paused,camera:view,battle});
     const goal=career.state.campaign.onDuty?career.campaign.view().target:career.state.dispatch.onDuty?career.dispatch.view().target:undefined;
     battleMap?.update(now,player.position,player.forward,airState.units,battle,goal,paused,career.state.campaign.onDuty?career.campaign.view().worldGoal:undefined);
   }
   if(worldUI&&worldClock>.40){worldClock=0;const w=worldState?.snapshot();worldUI.updateWorld({burning:w?.burning,scorched:w?.scorchedGround,foliageLost:w?.hiddenVegetation,groundChanged:p.mutableGround?.changed});}
 }
 requestAnimationFrame(tick);
}
// Live switch retains all gameplay/world state. Do not reload the map on a time change.
let switchingTime=false;
const setTime=async(next:TimeOfDay)=>{
 if(!ready||!artFinish||switchingTime||!daylight)return false;
 if(next===cityTime)return true;
 switchingTime=true;
 try{
   await loadTownDaylight(scene,'world',next,cinemaRequested);
   cityTime=next;daylight.setTime(next);if('harbour' in environment)environment.harbour?.setTime(next);daylight.setQuality(quality);
   if('harbour' in environment&&environment.harbour)applyHarbourSky(scene,sun,hemi,rim,next,daylight.orientSky);
   await cityFinish?.setTime(next);cityNight?.setTime(next);traffic?.setTime(next);
   renderer.toneMappingExposure=cinemaRequested?cinemaExposure(next):next==='night'?1.05:next==='morning'?.96:next==='evening'?1.0:.99;
   const url=new URL(location.href);if(next==='day')url.searchParams.delete('time');else url.searchParams.set('time',next);history.replaceState(null,'',url);
   return true;
 }catch(err){console.warn('Time change unavailable',err);return false}
 finally{switchingTime=false}
};
function startPatrol(book:NonNullable<typeof career>){
 const people=()=>pedestrians?.people()??[],cars=()=>traffic?.cars()??[];
 const ray=new THREE.Vector3();
 const clip=(o:THREE.Vector3,d:THREE.Vector3,n:number)=>{
   let t=player.raycastWorld?.(o,d,n);
   const loose=destruction.raycastLoose?.(o,d,t??n);
   if(loose!==undefined)t=Math.min(t??n,loose);
   return t;
 };
 function visible(from:THREE.Vector3,to:THREE.Vector3,id:string){
   ray.copy(to).sub(from);
   const len=ray.length();if(len<.06)return true;
   ray.divideScalar(len);
   const wall=clip(from,ray,len)??len;
   const ped=pedestrians?.raycast(from,ray,Math.min(len,wall+.008),true);
   const car=traffic?.raycast(from,ray,Math.min(len,wall+.008));
   const first=car&&ped?(car.distance<ped.distance?car:ped):car??ped;
   return first?first.id===id:wall>=len-.042;
 }
 if(params.get('effects')!=='0')signals=createPatrolSignals(scene,clip);
 care=createCare({career:book,actors:k=>k==='rescue'?people():cars(),visible,inform:m=>inform(m),
   restore(kind,id){
     if(kind==='rescue')return !!pedestrians?.aid(id);
     if(!traffic?.repair(id))return false;
     disabledVehicleBlasts.delete(id);return true;
   },
   pose(action,kind,point){
     if(action==='reach')player.prepareCast('sentinel-command');
     if(action==='cancel')player.cancelCast();
     if(action==='release'){
       player.releaseCast('sentinel-command');
       signals?.flash('restore',point,ray);fx.emit('reconstruct',point);sound.emit('reconstruct');
     }
   }
 });
 addEventListener('keyup',e=>{if(e.code==='KeyE')care?.hold(false)});
 air=createAirspace(scene,{threat:(p,strength)=>cityReaction?.alarm.pulse('charge',p,strength),civilian:people,car:cars,visible,clip,
   pending:()=>care?.pending()??0,friendlyFire:combat.launchSquad,fire:combat.launchPatrol,stasis:combat.stasisAt,
   stomp(id,p,radius,strength,kind='mech'){ 
     combat.patrolStomp(p,radius,strength);const power=22+22*Math.min(1,strength);
     destruction.blast(p,radius,power);worldState?.impact({kind:'amplified',point:p,radius,energy:.52});
     const changed=destruction.deformGround?.(p,Math.min(4.5,radius),.35,'hostile');
     if(changed?.changed){battleLedger.siege(p,changed.changed);const cue={kind:'deform' as const,slot:8,point:p.clone(),radius,strength:power,affected:changed.changed};impactFx.terrainCommitted(cue);cameraFeel?.groundFracture(cue,player.position,player.forward);}
     cityReaction?.hostileContact(p,Math.min(1,strength),'contact');impactFx.enemyCue('crash',kind,id,p,undefined,strength);
     const e=camera.matrixWorld.elements;
     sound.enemyCue('crash',kind,id,p,{position:camera.position,right:{x:e[0],y:e[1],z:e[2]}},strength);
     worldPresentation?.contactSpill(p,'crash',strength);signals?.flash('crash',p,new THREE.Vector3(0,1,0));cameraFeel?.actorContact('crash',p,player.position,player.forward);
   },
   flash(kind,p,d,id,archetype,strength=1){
     if(archetype!=='soldier'||kind==='shot')signals?.flash(kind,p,d);if(kind==='shot')cityReaction?.hostileShot(p,d);if(kind==='crash')cityReaction?.hostileContact(p,Math.min(1,strength),'crash');
     const e=camera.matrixWorld.elements,listener={position:camera.position,right:{x:e[0],y:e[1],z:e[2]}};
     const cue=kind==='contact'?'hit':kind==='fall'?'defeat':kind==='shot'?'fire':'crash';
     if(id&&archetype){sound.enemyCue(cue,archetype,id,p,listener,strength);if(cue!=='fire')impactFx?.enemyCue(cue,archetype,id,p,d,strength);}
     if(kind==='contact'){
       if(!archetype)fx.emit('enemyHit',p,d);
       if(impactFx?.actorContact(p,d,'hostile')){worldPresentation?.contactSpill(p,'hostile',archetype==='soldier'?.22:.7);if(!archetype)sound.actorContact('hostile',p,listener);cameraFeel?.actorContact('hostile',p,player.position,player.forward);}
     }
     if(kind==='crash'){
       const weight=archetype==='gunship'?1.7:archetype==='tank'?1.43:archetype==='mech'?1.55:archetype==='heavyDrone'?1.25:archetype==='robot'?.67:archetype==='soldier'?.16:1;
       if(weight>.2){fx.emit('hit',p,d);impactFx?.actorContact(p,d,'crash');worldPresentation?.contactSpill(p,'crash',Math.min(1,.8*weight));if(!archetype)sound.actorContact('crash',p,listener);destruction.blast(p,3.4*weight,18*weight);cameraFeel?.actorContact('crash',p,player.position,player.forward);}
     }
   },
   deploy(id,kind,p,grounded){
     const e=camera.matrixWorld.elements,listener={position:camera.position,right:{x:e[0],y:e[1],z:e[2]}};
     sound.enemyArrival(kind,id,p,listener,kind==='mech'||kind==='gunship'?1:.68);
     impactFx.enemyArrival(kind,id,p,grounded,kind==='mech'||kind==='gunship'?1:.68);
   },
   footstep(id,kind,p,strength){
     const e=camera.matrixWorld.elements,listener={position:camera.position,right:{x:e[0],y:e[1],z:e[2]}};
     sound.enemyCue('step',kind,id,p,listener,strength);impactFx?.enemyCue('step',kind,id,p,undefined,strength);
     if(kind==='mech'&&p.distanceToSquared(player.position)<14**2)cameraFeel?.actorContact('crash',p,player.position,player.forward,.25);
   },
   down(_id,kind){book.add('interceptors');const label=kind==='soldier'?'Infantry':kind==='robot'?'Assault robot':kind==='mech'?'Siege mech':kind==='tank'?'Basilisk':kind==='heavyDrone'?'Heavy drone':kind==='gunship'?'The Regent':'Interceptor';inform(label+' down')}
 },params.get('pressure')!=='0');
}
async function main(){
 if(worldEnabled){
   worldUI=createWorldUI(app,{career,titleScreen:!!career&&params.get('skipTitle')!=='1',onMute:()=>sound.toggle(),onVolume:sound.setVolume,initialMuted:params.get('mute')==='1',onEnter:mode=>{paused=false;player.setEnabled(true);arrival?.stop();sound.init();if(mode==='battle'){player.syncAim?.();player.requestMouseLook?.();}},onRecover:()=>{if(!combat?.recoverPatrol())return false;combat.clearPatrolShots();air?.recover();career?.add('recoveries');feedbackHp=100;inform('Armor recovered');return true},onReset:reset,onQuality:setQuality,onMotion:m=>cameraFeel?.setMode(m),onSelect:selectPower,onToggleOpponent:toggleSandboxOpponent,initialQuality:quality,initialMotion,initialTime:cityTime,onTime:artFinish?setTime:undefined});
   ui=worldUI;inform=m=>worldUI?.patrolNotice(m);
 }else if(sandboxEnabled){
   sandboxUI=createSandboxUI(app,{onReset:reset,onQuality:setQuality,onMotion:m=>cameraFeel?.setMode(m),
     onSelect:selectPower,onToggleOpponent:toggleSandboxOpponent,initialQuality:quality,initialMotion});
   ui=sandboxUI;
 }else ui=createUI(app,reset,setQuality,quality,{feel:feelEnabled,initialMotion,onMotion:m=>cameraFeel?.setMode(m)});
 document.querySelector('#boot')?.remove();
 ui.loading('Starting graphics device');
 if(harbourView)void import('./harbour/finish.ts').then(m=>m.streamSurfaces());
 await initRenderer();
 if(worldEnabled&&params.get('film')==='1'&&renderer instanceof THREE.WebGLRenderer)film=createTownCinematicRenderer(renderer);
 try {
  if(daylight)await loadTownDaylight(scene,worldEnabled?'world':sandboxEnabled?'sandbox':'city',cityTime,cinemaRequested);
  else {
    const sky=await new HDRLoader().loadAsync('/assets/lighting/qwantani_sunset_puresky_2k.hdr');
    sky.mapping=THREE.EquirectangularReflectionMapping;scene.background=sky;scene.environment=sky;scene.backgroundIntensity=.54;scene.environmentIntensity=.36;scene.backgroundRotation.y=1.65;scene.environmentRotation.y=1.65;
  }
 }catch(e){console.warn('HDR sky unavailable',e);}
 ui.loading('Loading the city district');
 environment=await buildEnvironment(scene); 
  const harbourArt=harbourPolish&&'harbour' in environment&&!!environment.harbour;
  if('harbour' in environment&&environment.harbour&&renderer instanceof THREE.WebGLRenderer){
   const atlas=environment.harbour.kit.atlas.surface;
   // One upload per yield while the loading UI can still paint. Shared
   // packed channels are uploaded just once, before first visible use.
   const atlasMaps=new Set<THREE.Texture>();
   for(const map of [atlas.map,atlas.normalMap,atlas.roughnessMap,atlas.emissiveMap])if(map)atlasMaps.add(map);
   configureTextureSampling(atlasMaps,renderer,quality);
   for(const map of atlasMaps){
    renderer.initTexture(map);
    await new Promise<void>(done=>setTimeout(done,0))
   }
  }
 if(worldEnabled&&params.get('foliageCull')==='1'){
   const detail='harbour' in environment&&!!environment.harbour&&params.get('canopy')!=='0';
   foliageVisibility=createAporosaVisualBatches(scene,environment.root,detail);
   if(detail)treeDetail=await loadCanopyLevels(foliageVisibility);
  }
 if(worldEnabled){
   worldState='worldState' in environment?environment.worldState:undefined;
   if(params.get('effects')!=='0')worldPresentation=createWorldPresentation(scene,quality,(origin,dir,distance)=>player?.raycastWorld(origin,dir,distance),harbourArt);
 }
 if(sandboxEnabled&&townDaylight)sandboxGlass=correctSandboxShelterGlass(scene);
 ui.loading('Preparing structural simulation');
 destruction=await createImportedDestruction(scene,environment.destructionOptions);

 impactFx=createImpactFX(scene,{quality,groundY:environment.destructionOptions.groundY??0,
   harbour:harbourArt?{sun,gentle:()=>cameraFeel?.motionMode()==='reduced'||cameraFeel?.motionMode()==='off',
    spill:(at,cold,energy)=>worldPresentation?.shardLight(at,cold,energy)}:undefined});
 destruction.onImpact?.(impactFx.emit);
 if(career)destruction.onImpact?.(event=>{
   battleLedger.notice(event);
   if(!event.source?.structural||event.source.proxyMass<.74||event.energy<.095||event.contact?.phase==='settling')return;
   const ground=event.kind==='contact'&&event.contact?.grounded&&event.groundedContact;
   if(!ground&&!(event.kind==='release'&&event.source.cause==='lost-support'))return;
   const e=camera.matrixWorld.elements;
   sound.heavyContact({position:camera.position,right:{x:e[0],y:e[1],z:e[2]}},event.position,
     Math.min(1,.21+Math.sqrt(event.energy)*.74+Math.log1p(event.source.proxyMass)*.064),!!ground);
 });
 ui.loading('Loading armor and motion');
 if(fastScene)environment.collisionMesh.userData.queryRevision=()=>queryRevision;
 player=await createPlayer(scene,camera,canvas,environment.spawn,getColliders,{surface:environment.collisionMesh,bounds:environment.navigationBounds,heading:environment.spawnHeading,getAimTarget:(o,d,m)=>cityRaycast(o,d,m)?.distance,getMachineBounds:worldEnabled?()=>combat?.machineBounds():undefined,getDynamicColliders:()=>destruction.navigationColliders?.()??destruction.colliders(),getTrafficBodies:trafficEnabled||pedestriansEnabled?()=>[...(traffic?.navigationBodies(player?.position)??[]),...(pedestrians?.navigationBodies(player?.position)??[])]:undefined,getPatrolBodies:career?()=>air?.units().filter(b=>b.hp>0&&b.grounded&&b.art.root.visible&&b.p.distanceToSquared(player.position)<18**2).map(b=>({id:'patrol-body:'+b.id,position:b.p,rotation:b.art.root.quaternion,half:new THREE.Vector3(b.half.x*.70,b.half.y*.96,b.half.z*.72)}))??[]:undefined,raycastCameraWood:worldState?.raycastCameraWood,cameraWoodNear:worldState?.cameraWoodNear,cameraWoodProximity:worldState?.cameraWoodProximity,getCameraColliders:()=>[...environment.cameraPropColliders,...(combat?.getCameraColliders()??[]),...(traffic?.cameraBounds(player?.position)??[])]});
 if(artFinish)cityFinish=await finishTownMaterials(scene,quality,cityTime,cinemaRequested);
 if(!player.loaded())throw new Error('Supplied Victor von Doom model failed to load');
 if(feelEnabled)player.onContact((kind,detail)=>{
   if(kind!=='footstep')sound.emit(kind,detail);
   if(sandboxEnabled&&detail)fx?.emitContact(detail);
 });
 if(cameraFeel)destruction.onImpact?.(event=>cameraFeel.sourceImpact(event,player.position,player.forward));
 if(sandboxEnabled)destruction.onImpact?.(event=>{
   if(worldEnabled){const e=camera.matrixWorld.elements;sound.emitImpact(event,{position:camera.position,right:{x:e[0],y:e[1],z:e[2]}});}
   else if(event.position.distanceToSquared(player.position)<45*45)sound.emitImpact(event);
 });
 fx=createFX(scene);ui.loading(worldEnabled?'Preparing sorcery and the imported Sentinel':sandboxEnabled?'Preparing the optional duel':'Loading the imported opponent');
 if(fastScene)destruction.onImpact?.(()=>{queryRevision++});
 if(worldEnabled)stance=createCastStance(scene,player,()=>combat?.getSandboxState()?.selected??1);
 combat=createCombat(scene,stance?.actor??player,destruction.blast,(kind,pos,direction)=>{
   if(!worldEnabled||worldPresentation)fx.emit(kind,pos,direction);
   if(worldEnabled&&kind==='reconstruct')worldPresentation?.clearBoltContact(pos);
   const e=camera.matrixWorld.elements,listener={position:camera.position,right:{x:e[0],y:e[1],z:e[2]}};
   const state=combat?.getState(),playerDamage=state?Math.max(0,feedbackHp-state.health):0,enemyDamage=state?Math.max(0,feedbackEnemyHp-state.enemyHealth):0;
   if(state){feedbackHp=state.health;feedbackEnemyHp=state.enemyHealth;}
   if(worldEnabled&&kind==='hit'&&playerDamage>0){
     worldPresentation?.armorHit(pos,direction,playerDamage);worldPresentation?.contactSpill(pos,'armor',Math.min(1,.4+playerDamage/35));impactFx?.actorContact(pos,direction,'armor',playerDamage);sound.armorHit(playerDamage,pos,direction,listener);arrival?.stop();
   }else if(!worldEnabled||!sound.technical(kind,pos,listener))sound.emit(kind);
   if(cameraFeel&&combat){
     if(kind==='enemyHit'&&enemyDamage>0)cameraFeel.combatImpact('enemyHit',pos,player.position,player.forward,enemyDamage);
     if(kind==='hit')cameraFeel.combatImpact(playerDamage>0?'playerHit':'surfaceHit',pos,player.position,player.forward,playerDamage,direction);
   }
 },getColliders,environment.enemySpawn,true,{feel:feelEnabled,sandbox:sandboxEnabled,world:worldEnabled,mission:missionEnabled,freecast:freecastEnabled,raycastLoose:destruction.raycastLoose,applyField:destruction.applyField,restoreNearby:destruction.restoreNearby,getRestoreStatus:destruction.getRestoreStatus,
   applyWorldField:worldEnabled&&destruction.applyWorldField?(center,dir,mode,radius,strength,dt,goal)=>{
     const result=destruction.applyWorldField!(center,dir,mode,radius,strength,dt,goal);
     const grip=traffic?.grip;
     if(!grip||!cityDamageEnabled)return result;
     const count=mode==='bind'?grip.grab(center,dir):
       mode==='throw'||mode==='repel'?grip.launch(dir,goal,mode==='repel'):0;
     return {...result,affected:result.affected+count,load:(result.load??0)+count*6};
   }:undefined,releaseWorldField:worldEnabled?mode=>{
     if(mode==='bind')traffic?.grip.release();
     destruction.releaseWorldField?.(mode);
   }:undefined,deformGround:worldEnabled?destruction.deformGround:undefined,
   air:career?()=>air:undefined,fieldBodies:destruction.fieldBodies,
   hostileWorldImpact:career?(point,dir,id,heavy)=>{
     // The actual segment hit was already confirmed by the game solver. No
     // explosion on a miss, charge cue or purely decorative projectile.
     const radius=heavy?9.2:3.2,force=heavy?74:24;
     destruction.blast(point,radius,force,heavy?undefined:dir);
     cityReaction?.hostileContact(point,heavy?1:.72,'contact');
     if(heavy){
       worldPresentation?.contactSpill(point,'crash',.91);
       cameraFeel?.actorContact('crash',point,player.position,player.forward,.84);
     }
     worldState?.impact({kind:'amplified',point,radius,energy:heavy?.84:.38});
     const changed=destruction.deformGround?.(point,heavy?5.4:2.8,heavy?1.05:.34,'hostile');
     if(changed?.changed){battleLedger.siege(point,changed.changed);const cue={kind:'deform' as const,slot:8,point:point.clone(),radius,strength:force,affected:changed.changed};impactFx.terrainCommitted(cue);cameraFeel?.groundFracture(cue,player.position,player.forward);const e=camera.matrixWorld.elements;sound.resourceCue(cue,{position:camera.position,right:{x:e[0],y:e[1],z:e[2]}});}
   }:undefined,
   tossCars:(p,r)=>traffic?.grip.burst(p,r)??0,
   cityRaycast:cityDamageEnabled?cityRaycast:undefined,cityDamage:cityDamageEnabled?routeCityDamage:undefined,
   worldRaycast:worldState?.raycastReactive,worldImpact:worldState?event=>worldState?.impact(event):undefined,repairWorld:worldState?(point,radius)=>worldState?.repair(point,radius).restored??0:undefined,
   worldCue:worldPresentation?event=>{battleLedger.player(event);
     const weight=event.kind==='release'?
       (event.slot===11?.68+.32*Math.min(1,(event.radius??0)/20):event.slot===10?.58:event.slot===4?.52:0):
       event.kind==='impact'?
       (event.slot===8?.95:event.slot===4?.72:event.slot===2?.34:event.slot===1&&event.contact?.mode==='tap'?.36:0):
       event.kind==='field'&&event.slot===3&&event.radius===9?.48:0;
     if(weight)cameraFeel?.castPulse(weight,event.point,player.position,player.forward);
     if(event.kind==='impact'||event.kind==='deform')cityReaction?.alarm.pulse('cast',event.point,event.slot===8||event.slot===11?.98:.63);
     worldPresentation?.cue(event);if(event.kind==='deform'&&(event.affected??0)>0)impactFx.terrainCommitted(event);const e=camera.matrixWorld.elements;sound.resourceCue(event,{position:camera.position,right:{x:e[0],y:e[1],z:e[2]}});if(event.slot===8&&event.kind==='deform')cameraFeel?.groundFracture(event,player.position,player.forward);else if(event.slot===8&&event.kind==='impact'&&(event.affected??0)>0)cameraFeel?.combatImpact('surfaceHit',event.point,player.position,player.forward);}:undefined});
 if(!await combat.enemyReady)throw new Error('Imported enemy model failed to load');
 if(artFinish){cityNight=await createCityNight(scene,quality,environment.collisionMesh.userData.cityBreak,harbourView);cityNight.setTime(cityTime);renderer.toneMappingExposure=cinemaRequested?cinemaExposure(cityTime):cityTime==='night'?1.05:cityTime==='morning'?.96:cityTime==='evening'?1.0:.99;}
 if('harbour' in environment&&environment.harbour&&renderer instanceof THREE.WebGLRenderer){
   applyHarbourSky(scene,sun,hemi,rim,cityTime,daylight?.orientSky);
   const finish=environment.harbour.finish;
   await finish.install(environment.root,sun);
   if(harbourArt){
    worldPresentation?.bindReturns(finish.returns);
    heroFinish=harbourHero(scene,player,finish.returns,()=>cameraFeel?.motionMode()??initialMotion);
   }
   if(params.get('film')!=='0'){
    film?.dispose();
    film=createTownCinematicRenderer(renderer,{field:finish.field,climate:finish.climate,district:finish.district,sun,full:environment.harbour.kit.full});
   }
 }
 if(trafficEnabled){
   const getDebris=environment.collisionMesh.userData.dynamicSourceDebris as (()=>DynamicSourceDebris[])|undefined;
   const surface='mutableSurface' in environment.destructionOptions?environment.destructionOptions.mutableSurface:undefined;
   let vehicleStrike=0;
   traffic=createCityTraffic(scene,quality,cityTime,()=>getDebris?.()??[],surface,{
     wall:(p,d,n)=>player.raycastWorld(p,d,n,true),
     enemy:(p,d,n)=>air?.raycast(p,d,n),
     impact:(id,point,direction,speed,hit)=>{
       const sequence='bind-car-'+ ++vehicleStrike;
       const strength=THREE.MathUtils.clamp(speed/30,.25,1);
       if(hit)routeCityDamage({kind:'direct',targetId:hit.id,point:hit.point,direction,normal:hit.normal,
         sourceId:id,strength,material:hit.material,sequence});
       const origin=point.clone().addScaledVector(direction,-.16);
       routeCityDamage({kind:'area',point:origin,radius:4.5,strength,sourceId:id,direction,sequence},(target,targetId)=>{
         if(targetId===hit?.id||targetId===id)return false;
         const v=new THREE.Vector3().copy(target).sub(origin),len=v.length();
         return len<.1||(player.raycastWorld(origin,v.normalize(),len,true)??len)>=len-.1;
       });
       const body=traffic?.grip.loads.get(id);
       if(body)routeCityDamage({kind:'area',point:body.p,radius:4,targetId:id,strength,sequence:sequence+'-hull',direction});
       destruction.blast(point,2.2+2.1*strength,18+32*strength,direction);
     }
   },harbourArt,'harbour' in environment?environment.harbour?.finish.returns:undefined);traffic?.setDamageEnabled(cityDamageEnabled);
 }
 if(pedestriansEnabled){
   ui.loading('Opening the original city pedestrian routes');
   const getDebris=environment.collisionMesh.userData.dynamicSourceDebris as (()=>DynamicSourceDebris[])|undefined;
   pedestrians=await createCityPedestrians(scene,quality,()=>getDebris?.()??[],()=>traffic?.pedestrianCarStates()??[],
    undefined,'harbour' in environment?environment.harbour?.walks:undefined);pedestrians?.setDamageEnabled(cityDamageEnabled);
 }
 if(career){await preparePatrolEnemyArt(scene,pedestrians?.maleTemplate());startPatrol(career);battleMap=createBattleMap(app,environment.collisionMesh,environment.navigationBounds);}
 if(cityReaction)destruction.onImpact?.(cityReaction.impact);
 if(worldEnabled&&params.get('pack')==='1')packets=createCityDrawPackets(scene,environment.root);
 if(career&&fastScene&&renderBackend==='WebGL2'&&params.get('viewCull')!=='0')townPass=createTownRenderPass(scene,environment.root,harbourView?sun:undefined,params.get('shadowCache')!=='0'?renderer as THREE.WebGLRenderer:undefined);
 if(daylight){surfaceTextures=collectSurfaceTextures(scene);anisotropy=configureTextureSampling(surfaceTextures,renderer,quality);}
 addEventListener('resize',resize);addEventListener('keydown',input);addEventListener('keyup',e=>{if(quickCast?.code===e.code)finishQuick(e.code)});addEventListener('doom:menu',onMenu);
 if(worldEnabled)addEventListener('wheel',onWheel,{passive:false});
 canvas.addEventListener('pointerdown',onPointer);
 if(feelEnabled){
   addEventListener('pointerup',onPointerUp);addEventListener('pointercancel',onPointerCancel);addEventListener('blur',cancelCharge);
   if(worldEnabled){addEventListener('pointermove',onCastChord,true);let locked=false;document.addEventListener('pointerlockchange',()=>{
     if(locked&&document.pointerLockElement!==canvas)cancelCharge();locked=document.pointerLockElement===canvas;
   });}
   document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelCharge();sound.stopVehicleDamage();}});
 }
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();stopped=true;ui.error('Graphics context lost. Reload the local game to continue.')});
 if(harbourView&&worldUI?.titleActive?.()&&params.get('intro')!=='0'){
  skyline=skylineArrival(player,environment.navigationBounds.max.z);
  // Warm the actual airborne chase view before the narrower title orbit.
  openingStage=1;paused=true;player.setEnabled(false);ui.loading('Preparing Harbour skyline')
 }else ui.ready();
 ready=true;patrolBoot?.shorten();last=performance.now();
 if(career&&params.get('intro')!=='0')arrival=createCityArrival(app,()=>ready&&!paused&&!player.flying()&&player.grounded()&&chargePointer===null&&combat.patrolHealth()>=90,()=>cameraFeel?.motionMode()??'full',params.get('skipTitle')==='1');
 if(missionEnabled){
   const mount=chooseRelayMount(destruction.getTargets?.()??[]);
   mission=createBlackRelay({mount:()=>mount?destruction.getMissionTarget?.(mount.id):undefined,
     ground:p=>{const ground=combat.missionGround(new THREE.Vector3(...p));return ground?missionPoint(ground.toArray()):undefined;},
     deploy:(round,p)=>{const position=combat.missionDeploy(round,new THREE.Vector3(...p));return position?missionPoint(position.toArray()):undefined;},
     retire:hide=>combat.missionRetire(hide)});
   app.querySelector<HTMLElement>('[data-action="duel"]')?.setAttribute('hidden','');
   missionHud=createBlackRelayUI(app,{start:deployMission,retry:deployMission,exit:()=>{const url=new URL(location.href);url.searchParams.delete('mission');location.assign(url.toString())}});
 }
 // Loopback-only diagnostic interface for reproducible QA, not a public API.
 if(location.hostname==='localhost'||location.hostname==='127.0.0.1'){
   const targetCenters=environment.destructionOptions.objects.map(o=>({name:o.name,center:new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).toArray()}));
   Object.assign(window,{__doom:{snapshot:()=>{
     const info=renderer.info.render as {calls:number;triangles:number;drawCalls?:number;frameCalls?:number};
     return {ready,frame,renderBackend,film:film?.stats(),arrival:arrival?.stats(),battleMap:battleMap?.stats(),battleReleases:battleLedger.count(),patrol:career?{air:air?.state(),campaign:career.campaign.view(),care:care?.state(),book:career.state,mode:career.mode(),paused,art:{...patrolEnemySourceStats(),units:air?.units().map(b=>({id:b.id,kind:b.kind,root:b.art.root.name,source:"source" in b.art?b.art.source:undefined,hitVolumes:b.hitParts.length}))}}:undefined,quality,townRender:townPass?.stats(),packets:packets?.stats(),cityFinish:cityFinish?.stats()??null,cityNight:cityNight?.stats()??null,traffic:traffic?.stats()??null,pedestrians:pedestrians?.stats()??null,cityReaction:cityReaction?.stats()??null,cityWarningSound:sound.cityWarningStats(),cityDamage:{enabled:cityDamageEnabled,confirmed:cityConfirmedHits,disabledVehicleBlasts:disabledVehicleBlasts.size,last:cityLastHit,pedestrians:pedestrians?.damageStats()??null,traffic:traffic?.damageStats()??null},vehicleDamageSound:sound.vehicleDamageStats(),soundscapeAudio:sound.soundscapeStats(),map:environment.label,lighting:daylight?.stats()??{sky:'legacy'},
       skyline:skyline?.stats(),surfaces:'harbour' in environment?environment.harbour?.finish.stats():undefined,
       horizon:'harbour' in environment?environment.harbour?.kit.horizonStats():undefined,
       pixelRatio:renderer.getPixelRatio(),anisotropy,textures:surfaceTextures?.size??0,assetLoaded:player.loaded(),enemyLoaded:combat.enemyLoaded(),
       position:player.position.toArray(),forward:player.forward.toArray(),flying:player.flying(),grounded:player.grounded(),combat:combat.getState(),
       cameraPosition:camera.position.toArray(),castFocus:focusZoom,aimPoint:feelEnabled?player.aimPoint(90).toArray():null,
       mode:worldEnabled?'doom-world':sandboxEnabled?'sandbox':'duel',sandbox:sandboxEnabled?combat.getSandboxState():null,mobility:sandboxEnabled?player.mobility():null,sandboxGlass,mission:mission?.snapshot()??null,
       worldState:worldState?.snapshot()??null,stance:stance?.stats(),worldVFX:worldPresentation?.stats()??null,beamAudio:sound.beamStats(),destructionAudio:sound.destructionStats(),manipulationAudio:sound.manipulationStats(),resourceAudio:sound.resourceStats(),technicalAudio:sound.technicalStats(),terrain:destruction.getStats().mutableGround??null,
       feel:cameraFeel?.stats()??null,charge:feelEnabled&&!sandboxEnabled?combat.getChargeState():null,
       environmentStats:'stats' in environment?environment.stats:null,foliageVisibility:foliageVisibility?.stats()??null,treeDetail:treeDetail?.stats(),
       destruction:destruction.getStats(),impactFx:impactFx.getStats(),fx:sandboxEnabled?fx.stats():null,fps:renderFps,sceneObjects:scene.children.length,
       renderCalls:info.calls,drawCalls:info.drawCalls??info.calls,renderFrameCalls:info.frameCalls??null,
       renderTriangles:info.triangles,gpuInfoMemory:{...renderer.info.memory},origin:environment.spawn.toArray(),enemySpawn:environment.enemySpawn.toArray()};
   },targets:()=>destruction.getTargets?.()??targetCenters,worldSources:(x:number,y:number,z:number,r=3,limit=12)=>worldState?.sourcesNear(new THREE.Vector3(x,y,z),r,limit)??[],worldInspect:(id:string)=>{const e=worldState?.inspect(id);return e?{...e,point:e.point.toArray(),bounds:[e.bounds.min.toArray(),e.bounds.max.toArray()]}:null;},terrainSample:(x:number,z:number)=>{const mutable='mutableSurface' in environment.destructionOptions?environment.destructionOptions.mutableSurface:undefined;const local=mutable?.sampleHeight(x,z);if(!local||local.current===null)return null;const from=new THREE.Vector3(x,Math.max(local.current,local.original??local.current)+3,z),d=player.raycastWorld(from,new THREE.Vector3(0,-1,0),10);return {...local,sourceRevision:mutable?.revision(),firstCollisionHeight:d===undefined?null:from.y-d};},reset,trigger,blast: (x:number,y:number,z:number,r=8,i=120)=>destruction.blast(new THREE.Vector3(x,y,z),r,i)}});
 }
 requestAnimationFrame(tick);
}
main().catch(e=>{console.error(e);if(ui)ui.error('Could not start: '+(e instanceof Error?e.message:String(e)));else{const boot=document.querySelector('#boot');if(boot)boot.textContent='Could not start: '+String(e)}});









