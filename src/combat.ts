import type {PatrolAir} from './patrol-interceptors.ts';
import type {EncounterClass} from './patrol-campaign.ts';
import {createMachineRestraint} from './machine-restraint.ts';
import type {CityDamageEvent,CityDamageReachable,CityRayHit} from './city-damage.ts';
import {createSentinelGrounding} from './sentinel-grounding.ts';
import {evaluateSiphonLock} from './siphon-lock.ts';
import * as THREE from 'three';
import {guardContact} from './arcane-optics.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
// Explicit TS suffix keeps the existing native Node test runner and Vite on
// the same module when no JavaScript files are emitted by tsc.
import {createSandboxPowers} from './sandbox-powers.ts';
import type {PhysicalField,SandboxTarget} from './sandbox-powers';
import type {RestoreStatus} from './destruction';
import {createBracer} from './armor-module.ts';
import type {MachineCircuitSockets} from './technical-power-visual.ts';
import {createSentinelPresentation,type SentinelVisualFrame} from './sentinel-presentation.ts';
import {createDoomPowers} from './doom-powers.ts';
import type {WorldField,WorldImpact,WorldCue,GroundResult} from './doom-powers';

export type Ability = 'bolt' | 'shield' | 'pulse' | 'ultimate';
type Status = 'active' | 'victory' | 'defeat';
type EnemyPhase = 'pursue' | 'windup' | 'recover';
type Strike = 'sweep' | 'orb';
type Actor = {
  position: THREE.Vector3; forward: THREE.Vector3; grounded?:()=>boolean; flying?:()=>boolean;
  aimPoint: (distance: number) => THREE.Vector3; aimOrigin?:()=>THREE.Vector3; cast: (kind?:string) => void;
  /** Optional metre-scale exact query and actual rig anchor in feel mode. */
  raycastWorld?: (start:THREE.Vector3,dir:THREE.Vector3,distance:number,staticOnly?:boolean)=>number|undefined;
  leftForearm?:()=>{elbow:THREE.Vector3;outer:THREE.Vector3}|undefined;
  castSockets?:()=>{right:THREE.Vector3;left:THREE.Vector3};
  castOrigin?: (out?:THREE.Vector3)=>THREE.Vector3;
  prepareCast?:(kind?:string)=>void;releaseCast?:(kind?:string)=>void;cancelCast?:()=>void;
};
type Blast = (pos: THREE.Vector3, radius: number, impulse: number, direction?:THREE.Vector3) => number;
type Emit = (kind: string, pos: THREE.Vector3, direction?: THREE.Vector3) => void;
export interface CombatOptions {
  feel?:boolean;
  sandbox?:boolean;
  world?:boolean;
  mission?:boolean;
  /** Optional unlimited player casting, outside mission mode. */
  freecast?:boolean;
  /** Virtual city actors are queried only by ordinary world gameplay. */
  air?:()=>PatrolAir|undefined;
  fieldBodies?:()=>{position:THREE.Vector3;mode?:string;half:THREE.Vector3}[];
  hostileWorldImpact?:(point:THREE.Vector3,direction:THREE.Vector3,sourceId:string,heavy?:boolean)=>void;
  cityRaycast?:(origin:THREE.Vector3,direction:THREE.Vector3,max:number,skip?:string)=>CityRayHit|undefined;
  tossCars?:(p:THREE.Vector3,r:number)=>number;
  cityDamage?:(event:CityDamageEvent,reachable?:CityDamageReachable)=>number;
  applyWorldField?:WorldField;
  releaseWorldField?:(mode:'bind'|'stasis')=>void;
  deformGround?:(point:THREE.Vector3,radius:number,depth:number)=>{changed:number;depth:number};
  worldImpact?:(event:WorldImpact)=>void;
  worldRaycast?:(origin:THREE.Vector3,dir:THREE.Vector3,distance:number)=>{distance:number;point:THREE.Vector3;sourceId:string;material:string}|undefined;
  worldCue?:(event:WorldCue)=>void;
  repairWorld?:(center:THREE.Vector3,radius:number)=>number;
  applyField?:PhysicalField;
  restoreNearby?:(center:THREE.Vector3,radius:number,playerFeet:THREE.Vector3)=>number;
  getRestoreStatus?:()=>RestoreStatus;
  /** Grounded solver query for original detached rigid bodies only. */
  raycastLoose?:(start:THREE.Vector3,dir:THREE.Vector3,distance:number)=>number|undefined;
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const names: Ability[] = ['bolt', 'shield', 'pulse', 'ultimate'];
export const COMBAT = {
  cooldowns: [0.32, 6.5, 4.2, 19] as const,
  costs: [4, 16, 19, 45] as const,
  boltDamage: 10, pulseDamage: 22, ultimateDamage: 42,
  shieldSeconds: 2.3, pulseRadius: 10, ultimateRadius: 11, energyPerSecond: 10,
};

/** Optional deliberate charge, balancing a narrow aimed impulse against the
 * existing broad pulse. Time is fixed-step simulation time; no wall-clock or
 * repeated pointerdown charging. These are fictional game amounts only. */
export const CHARGE={tap:0.16,full:1.05,extraCost:15,maxRadius:5.4,maxImpulse:34,maxDamage:28,maxCooldown:1.03} as const;
export function chargeProfile(seconds:number,availableEnergy=100){
  const elapsed=THREE.MathUtils.clamp(Number.isFinite(seconds)?seconds:0,0,CHARGE.full);
  const intent=THREE.MathUtils.clamp((elapsed-CHARGE.tap)/(CHARGE.full-CHARGE.tap),0,1);
  const energy=Number.isFinite(availableEnergy)?availableEnergy:0;
  const progress=Math.min(intent,THREE.MathUtils.clamp((energy-COMBAT.costs[0])/CHARGE.extraCost,0,1));
  // Smooth low charge is forgiving; a full hold remains clearly stronger.
  const power=progress*progress*(3-2*progress);
  return {progress,cost:COMBAT.costs[0]+CHARGE.extraCost*progress,
    cooldown:THREE.MathUtils.lerp(COMBAT.cooldowns[0],CHARGE.maxCooldown,power),
    damage:THREE.MathUtils.lerp(COMBAT.boltDamage,CHARGE.maxDamage,power),
    radius:THREE.MathUtils.lerp(3.4,CHARGE.maxRadius,power),
    impulse:THREE.MathUtils.lerp(6.8,CHARGE.maxImpulse,power),
    knock:THREE.MathUtils.lerp(.35,4.5,power),power};
}

function plate(w: number, h: number, d: number, taper = .48): THREE.BufferGeometry {
  // Deliberate beveled crest profile: a proud central ridge catches the key light.
  const corners = [[-.5,.26],[-.29,.5],[.29,.5],[.5,.26],[taper*.5,-.36],[0,-.5],[-taper*.5,-.36]];
  const pts: number[] = [], ring=corners.length;
  const p=(i:number,z:number)=>[corners[i%ring][0]*w,corners[i%ring][1]*h,z];
  for(let i=0;i<ring;i++){
    const a=p(i,d*.34),b=p(i+1,d*.34),c=p(i,-d*.48),e=p(i+1,-d*.48);
    pts.push(0,0,d*.65,...b,...a,0,0,-d*.48,...c,...e,...a,...b,...e,...a,...e,...c);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));g.computeVertexNormals();return g;
}

function makeSentinel() {
  const group = new THREE.Group(); group.name='Sable Warden';
  const body = new THREE.Group(); group.add(body);
  const torso = new THREE.Group(); torso.position.y=1.37;body.add(torso);
  const helm = new THREE.Group(); helm.position.y=.76;torso.add(helm);
  const iron = new THREE.MeshStandardMaterial({color:0x384251,metalness:.79,roughness:.37});
  const pale = new THREE.MeshStandardMaterial({color:0xbbaf91,metalness:.68,roughness:.35});
  const black = new THREE.MeshStandardMaterial({color:0x161e2b,metalness:.35,roughness:.58});
  const vermilion = new THREE.MeshStandardMaterial({color:0x80402b,metalness:.65,roughness:.39});
  const core = new THREE.MeshStandardMaterial({color:0xffda74,emissive:0xff6825,emissiveIntensity:1.5,metalness:.25,roughness:.29});
  const geometries:THREE.BufferGeometry[]=[];
  const mesh=(parent:THREE.Object3D,g:THREE.BufferGeometry,m:THREE.Material,x=0,y=0,z=0)=>{
    const v=new THREE.Mesh(g,m);v.position.set(x,y,z);v.castShadow=true;v.receiveShadow=true;parent.add(v);geometries.push(g);return v;
  };
  const shell=(parent:THREE.Object3D,w:number,h:number,d:number,m:THREE.Material,x:number,y:number,z:number,taper=.48)=>mesh(parent,plate(w,h,d,taper),m,x,y,z);
  const joint=(parent:THREE.Object3D,r:number,x:number,y:number,z:number)=>mesh(parent,new THREE.IcosahedronGeometry(r,0),black,x,y,z);
  const rail=(parent:THREE.Object3D,a:THREE.Vector3,b:THREE.Vector3,r1:number,r2:number,mat:THREE.Material)=>{
    const dir=b.clone().sub(a);const v=mesh(parent,new THREE.CylinderGeometry(r2,r1,dir.length(),7),mat);
    v.position.copy(a).lerp(b,.5);v.quaternion.setFromUnitVectors(V(0,1,0),dir.normalize());return v;
  };
  shell(torso,.94,.82,.51,iron,0,.17,0,.80);
  shell(torso,.66,.62,.24,pale,0,.24,.23,.74);
  shell(torso,.34,.44,.08,vermilion,0,.27,.39,.86);
  const ember=mesh(torso,new THREE.OctahedronGeometry(.125),core,0,.29,.47);ember.scale.set(.85,1.3,.42);
  for(let i=0;i<3;i++) shell(torso,.56-i*.045,.18,.34,iron,0,-.17-i*.125,.012,.9);
  shell(torso,.54,.33,.37,black,0,-.44,-.015,.85);
  shell(torso,.3,.45,.13,vermilion,0,-.61,.18,.90);
  joint(torso,.14,0,.53,0);
  shell(helm,.42,.48,.44,pale,0,0,0,.7);
  shell(helm,.28,.32,.13,black,0,-.02,.195,.55);
  for(const s of [-1,1]) {
    const visor=shell(helm,.105,.038,.024,core,s*.069,.018,.278,1);visor.rotation.z=s*.19;
    rail(helm,V(s*.13,.14,0),V(s*.21,.42,-.10),.071,.013,vermilion);
    rail(helm,V(s*.21,.42,-.10),V(s*.235,.51,-.12),.015,.004,pale);
  }
  // Asymmetric shoulder-mounted oracle arcs and paired articulated armor.
  const arms:THREE.Group[]=[],legs:THREE.Group[]=[], elbows:THREE.Group[]=[],knees:THREE.Group[]=[];
  for(const s of [-1,1]){
    const a=new THREE.Group();a.position.set(s*.50,.35,-.005);torso.add(a);arms.push(a);
    joint(a,.17,0,0,0);shell(a,.42,.36,.43,s===-1?pale:iron,s*.045,.035,.035,.90);
    shell(a,.27,.37,.27,iron,s*.06,-.23,0,.8);
    const e=new THREE.Group();e.position.set(s*.06,-.42,.01);a.add(e);elbows.push(e);
    joint(e,.115,0,0,0);shell(e,.29,.42,.28,vermilion,0,-.20,.038,.72);
    shell(e,.22,.25,.22,black,0,-.46,.018,.86);
    const l=new THREE.Group(); l.position.set(s*.207,.99,-.015);body.add(l);legs.push(l);
    shell(l,.31,.42,.33,iron,0,-.16,0,.86);const k=new THREE.Group();k.position.y=-.40;l.add(k);knees.push(k);
    joint(k,.13,0,0,0);shell(k,.275,.42,.29,pale,0,-.22,.018,.64);
    shell(k,.30,.17,.44,black,0,-.49,.08,.88);
    for(let i=0;i<2;i++){
      const fin=shell(torso,.20,.62-i*.06,.095,iron,s*(.38+i*.1),.45+i*.095,-.285,.80);
      fin.rotation.z=-s*(.27+i*.12);fin.rotation.x=-.22;
    }
  }
  const sigil = mesh(body,new THREE.TorusGeometry(.30,.025,5,32),core,0,2.18,-.31);
  const rune = mesh(body,new THREE.TorusGeometry(.383,.012,4,36,Math.PI*1.55),pale,0,2.18,-.30);
  return {group,body,torso,helm,arms,legs,elbows,knees,core,sigil,rune,
    dispose:()=>{geometries.forEach(g=>g.dispose());[iron,pale,black,vermilion,core].forEach(m=>m.dispose());}};
}

type Shot = { owner:'player'|'enemy'|'ally'; pos:THREE.Vector3; start:THREE.Vector3;vel:THREE.Vector3; life:number; mesh:THREE.Mesh;
  charge?:ReturnType<typeof chargeProfile>; heldCast?:boolean;heldId?:number;redirect?:number;redirectId?:number;stasisHeld?:boolean;patrol?:string;patrolSiege?:boolean;patrolKind?:EncounterClass };

export function createCombat(
  scene:THREE.Scene, player:Actor, blast:Blast, emit:Emit,
  getSolids:()=>readonly THREE.Box3[] = ()=>[],
  enemySpawn: THREE.Vector3 = V(4,0,-5.5),
  useImportedEnemy: boolean = typeof window !== 'undefined',
  options:CombatOptions={},
) {
  const sentinel=makeSentinel(), root=new THREE.Group();root.name='Combat · Warden Encounter';scene.add(root);root.add(sentinel.group);
  const fx=new THREE.Group();fx.name='Combat · Casts';root.add(fx);
  const boltG=new THREE.OctahedronGeometry(1,1), orbG=new THREE.IcosahedronGeometry(.22,1);
  const boltM=new THREE.MeshBasicMaterial({color:0x9bffd0,toneMapped:false});
  const orbM=new THREE.MeshBasicMaterial({color:0xffab65,toneMapped:false});
  const shieldG=new THREE.IcosahedronGeometry(1.22,1);
  const shieldM=new THREE.MeshBasicMaterial({color:0x61fbb5,transparent:true,opacity:.095,depthWrite:false,side:THREE.DoubleSide});
  const shield=new THREE.Mesh(shieldG,shieldM);fx.add(shield);
  const shieldEdgeG=new THREE.EdgesGeometry(shieldG);
  const shieldEdgeM=new THREE.LineBasicMaterial({color:0x82ffd0,transparent:true,opacity:.35,depthWrite:false});
  shield.add(new THREE.LineSegments(shieldEdgeG,shieldEdgeM));
  const ringG=new THREE.RingGeometry(.92,1,60);
  const omenM=new THREE.MeshBasicMaterial({color:0xff8b46,side:THREE.DoubleSide,transparent:true,opacity:.49,depthWrite:false});
  const omen=new THREE.Mesh(ringG,omenM);omen.rotation.x=-Math.PI/2;fx.add(omen);
  const riftM=new THREE.MeshBasicMaterial({color:0x97ffd3,side:THREE.DoubleSide,transparent:true,opacity:.75,depthWrite:false});
  const rift=new THREE.Mesh(ringG,riftM);rift.rotation.x=-Math.PI/2;fx.add(rift);
  const eyeG=new THREE.OctahedronGeometry(.20), eyeM=new THREE.MeshBasicMaterial({color:0xffbb70,toneMapped:false});
  const eye=new THREE.Mesh(eyeG,eyeM);fx.add(eye);
  const feel=options.feel===true;
  const sandbox=feel&&options.sandbox===true;
  const world=sandbox&&options.world===true;
  // Scope to ordinary free-play hostile. Mission and allied / magical
  // restraint behavior keep their existing separately owned controllers.
  const hostileFloor=world&&!options.mission&&player.raycastWorld?createSentinelGrounding(sentinel.group.position,player.raycastWorld):undefined;
  const freecast=world&&!options.mission&&options.freecast===true;
  let opponentEnabled=!sandbox,restored=0,lastRestored=0,restoreAttempt=0,restoreMessage='',restoreCode='idle';
  let restoredWorld=0,lastRestoredWorld=0;
  const plate=world?createBracer(root,()=>player.castSockets?.().left.clone()??castAnchor(V()),player.position,player.forward,
      (from,d,len)=>player.raycastWorld?.(from,d,len),player.leftForearm,(kind,p,dir)=>{
        audible(kind,p,dir);
        if(kind==='armorDock')worldCue({kind:'impact',slot:10,point:p,direction:dir,radius:.26,strength:.62});
        else if(kind==='armorReturn')worldCue({kind:'release',slot:10,point:p,direction:dir});
      },scene.getObjectByName('DoomVisual')??root):undefined;
  let rivalEnergy=100,stagger=0,awaken=0,riseCount=0,commandReason='',destroyedRobot=false;
  let missionLevel:0|1|2=0;
  const restraint:ReturnType<typeof createMachineRestraint>=createMachineRestraint({
    base:sentinel.group.position,
    translate:(dx,dz)=>move(dx,dz,getSolids()),
    ground:p=>groundStep(p.clone().addScaledVector(up,-1.65-restraint.stats().height))?.point.y,
    clearance:p=>{
      let safe=.22;
      if(player.raycastWorld)for(const [x,z] of [[0,0],[.36,0],[-.36,0],[0,.34],[0,-.34]]){
        const ray=player.raycastWorld(V(p.x+x,p.y+2.3,p.z+z),up,.25);
        if(ray!==undefined)safe=Math.min(ray,safe);
      }
      return safe;
    },
    interrupt:()=>{phase='recover';phaseTime=.51;attackDelay=.65;speed=0;knock.set(0,0,0);omen.visible=false},
    impulse:(dir,strength)=>{knock.copy(dir);knock.y=0;if(knock.lengthSq()>1e-6)knock.setLength(strength)}
  });
  let sentinelPresentation:ReturnType<typeof createSentinelPresentation>|undefined;
  let squadMode=false,allyEnabled=false,allyStatus='dormant',allyTarget:SandboxTarget|null=null,allyWaypoint:THREE.Vector3|null=null,allyPending=false,sentinelFrozen=false;
  let enemyShotsFired=0,enemyShotContacts=0,enemyShotDamage=0,enemyShotWorld=0,enemyShotMisses=0,enemyShotInterceptions=0;
  let sandboxPowers:ReturnType<typeof createSandboxPowers>|undefined;
  let doomPowers:ReturnType<typeof createDoomPowers>|undefined;
  // A compact wrist-centred highlight, not a large glowing ring or false
  // destruction. The reticle/UI mirrors the same simulation-owned progress.
  const chargeCoreMat=feel?new THREE.MeshBasicMaterial({color:0xc8ffbe,toneMapped:false}):undefined;
  const chargeHaloMat=feel?new THREE.MeshBasicMaterial({color:0x77d8a1,transparent:true,opacity:.14,depthWrite:false}):undefined;
  const chargeCore=feel?new THREE.Mesh(boltG,chargeCoreMat):undefined;
  const chargeHalo=feel?new THREE.Mesh(orbG,chargeHaloMat):undefined;
  if(chargeCore&&chargeHalo){chargeCore.name='DOOM held charge core';chargeHalo.name='DOOM held charge envelope';chargeHalo.add(chargeCore);fx.add(chargeHalo);chargeHalo.visible=false;}
  const markerG=sandbox?new THREE.BufferGeometry():undefined;
  const markerM=sandbox?new THREE.LineBasicMaterial({color:0xc1f5c9,transparent:true,opacity:.48,depthWrite:false}):undefined;
  if(markerG)markerG.setAttribute('position',new THREE.Float32BufferAttribute([
    -1,0,0,-.42,0,0,.42,0,0,1,0,0,0,-1,0,0,-.42,0,0,.42,0,0,1,0,0,0,-1,0,0,-.42,0,0,.42,0,0,1
  ],3));
  const marker=markerG&&markerM?new THREE.LineSegments(markerG,markerM):undefined;
  if(marker){marker.name='Sandbox acquired world target';marker.visible=false;fx.add(marker);}
  let chargeActive=false,chargeSeconds=0,lastReleaseProgress=0,heldCasts=0,heldHits=0,heldWorldHits=0,heldActorHits=0,heldReleased=0,heldMisses=0;
  let lastRelease=chargeProfile(0);
  let disposed=false, health=100, enemyHealth=100, energy=100, status:Status='active';
  let shieldTime=0,shieldHit=0,time=0,phase:EnemyPhase='pursue',strike:Strike='sweep',phaseTime=0;
  let windLength=.8,attackDelay=1.1,hitTime=0,gait=0,speed=0,knock=V(),riftTime=0,deadTime=0,sequence=0;
  const cds=[0,0,0,0], shots:Shot[]=[], target=V(),riftTarget=V(),origin=V(),scratch=V(),scratch2=V(),enemyMid=V(),playerMid=V();
  const up=V(0,1,0), facing=V(0,0,1);
  const radius=.52,spawn=enemySpawn.clone();
  const minSpacing=1.85,preferredSpacing=world?6.3:2.7;
  const clamp=THREE.MathUtils.clamp;
  let imported: THREE.Group | undefined, mixer: THREE.AnimationMixer | undefined;
  let currentAction: THREE.AnimationAction | undefined, activeName='', importedReady=!useImportedEnemy;
  const circuitNames={footL:'foot.L',footR:'foot.R',kneeL:'knee.L',kneeR:'knee.R',hips:'hips',chest:'chest',
    armL:'forearm.L',armR:'forearm.R',optic:'eyes'} as const;
  const circuitBones=new Map<keyof MachineCircuitSockets,THREE.Object3D>();
  function machineSockets():MachineCircuitSockets|undefined{
    if(circuitBones.size!==Object.keys(circuitNames).length)return undefined;
    const entries=Object.keys(circuitNames).map(k=>[k,circuitBones.get(k as keyof MachineCircuitSockets)!.getWorldPosition(V())]);
    return Object.fromEntries(entries) as MachineCircuitSockets;
  }
  const actions=new Map<string,THREE.AnimationAction>();
  sentinel.body.visible=!useImportedEnemy;
  sentinel.group.visible=opponentEnabled;
  const dropImported=(obj:THREE.Group)=>{
    const materials=new Set<THREE.Material>(), textures=new Set<THREE.Texture>();
    obj.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();for(const mat of Array.isArray(o.material)?o.material:[o.material])materials.add(mat);}});
    for(const mat of materials){for(const value of Object.values(mat))if(value instanceof THREE.Texture)textures.add(value);mat.dispose();}
    textures.forEach(t=>t.dispose());obj.removeFromParent();
  };
  const enemyReady: Promise<boolean> = useImportedEnemy ? new GLTFLoader().loadAsync('/assets/enemy/sable-mech.glb').then(g=>{
    if(disposed){dropImported(g.scene);return false;}
    const skinned:THREE.SkinnedMesh[]=[];
    g.scene.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;}if(o instanceof THREE.SkinnedMesh)skinned.push(o);});
    if(!skinned.length||!g.animations.some(a=>a.name==='Idle-cycle')){dropImported(g.scene);throw new Error('Missing source skin or idle animation');}
    imported=new THREE.Group();imported.name='Sable Warden imported mech';imported.animations=g.animations;imported.add(g.scene);
    // The original armature is authored in meters. Measure the actual skinned model, normalize the world height to 2.4m.
    g.scene.updateMatrixWorld(true); skinned.forEach(m=>m.computeBoundingBox());
    const box=new THREE.Box3().setFromObject(g.scene,true);
    const h=box.max.y-box.min.y;if(!Number.isFinite(h)||h<.1||h>12){dropImported(imported);imported=undefined;throw new Error('Invalid imported mech bounds');}
    imported.scale.setScalar(2.4/h);g.scene.position.y-=box.min.y;sentinel.group.add(imported);
    mixer=new THREE.AnimationMixer(g.scene);
    for(const clip of g.animations){const a=mixer.clipAction(clip);actions.set(clip.name,a);}
    if(world){
      for(const [k,n] of Object.entries(circuitNames)){const b=g.scene.getObjectByName(n)??g.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n));if(b)circuitBones.set(k as keyof MachineCircuitSockets,b);}
      sentinelPresentation=createSentinelPresentation(g.scene,fx);
      robotPose(0);refreshSentinelPresentation(0);
    }
    importedReady=true;return true;
  }).catch(e=>{console.error('Imported enemy failed; legacy visual kept hidden',e);return false;}) : Promise.resolve(true);
  function robotPose(progress:number){
    if(!world)return;
    const t=clamp(progress,0,1),curve=t*t*(3-2*t);
    if(imported){
      // The mech lies on its back, then pivots over the rear contact edge.
      // Its skeleton mixer brings arms and legs online during the rise.
      const tilt=(1-curve)*1.50;
      imported.rotation.x=-tilt;imported.position.y=.43*Math.sin(tilt);
    }
    // Optical/storage state is rendered separately from the authored root rise.
  }
  function refreshSentinelPresentation(dt:number){
    if(!world||!sentinelPresentation)return;
    const role:SentinelVisualFrame['role']=destroyedRobot||enemyHealth<=0?'destroyed':sentinelFrozen?'frozen':opponentEnabled?'hostile':allyEnabled?'ally':'dormant';
    sentinelPresentation.update(dt,{role,ally:allyEnabled,awaken,energy:rivalEnergy,health:enemyHealth,phase,strike,phaseRemaining:phaseTime,windLength,hitTime,base:sentinel.group.position,target:opponentEnabled?target:allyTarget?.point});
  }
  function poseImported(dt:number){
    if(!imported||!mixer)return;
    // Undo the previous nonaccumulating native cannon swivel BEFORE the
    // authored mixer evaluates its real charge/flap animation.
    sentinelPresentation?.beforePose();
    const attacking=phase==='windup', ranged=attacking&&strike==='orb', recover=phase==='recover';
    // The source has an actual cannon charge but no authored melee clip.
    // Melee uses its real combat stance and a bounded native joint gesture.
    const key=enemyHealth<=0?'flinch_heavy':hitTime>0?'flinch_heavy':ranged?'Cannon_Charge':attacking||recover?'Idlecombat-cycle':speed>.56?'running_nogun-cycle':speed>.12?'walking_nogun-cycle':'Idlecombatrest-cycle';
    if(activeName!==key){
      const a=actions.get(key)||actions.get('Idle-cycle');
      if(a){if(currentAction&&currentAction!==a)currentAction.fadeOut(.12);a.reset().fadeIn(.12);a.clampWhenFinished=key==='flinch_heavy'||ranged;a.setLoop(a.clampWhenFinished?THREE.LoopOnce:THREE.LoopRepeat,a.clampWhenFinished?1:Infinity);a.setEffectiveTimeScale(ranged?a.getClip().duration/windLength:key.includes('walking')?1.1:key.includes('running')?.9:1);a.play();currentAction=a;activeName=key;}
    }
    mixer.update(dt);
    const collapse=enemyHealth<=0?clamp(deadTime/.72,0,1):0, scale=imported.scale.x;
    imported.rotation.x=-collapse*1.1 + (attacking&&strike==='sweep' ? -.17*clamp(1-phaseTime/windLength,0,1) : 0);
    imported.position.y=-collapse*.50;
    if(!Number.isFinite(scale))imported.visible=false;
  }
  const audible=(kind:string,p:THREE.Vector3,d?:THREE.Vector3)=>emit(kind,p.clone(),d?.clone());
  const worldCue=(event:WorldCue)=>{if(world)options.worldCue?.({...event,point:event.point.clone(),direction:event.direction?.clone()});};
  const worldImpact=(event:WorldImpact)=>{if(world)options.worldImpact?.({...event,point:event.point.clone()});};
  const chargeAnchor=V(),chargeDirection=V();
  const channelStart=.54,channelLimit=8;
  type BeamContact={start:THREE.Vector3;point:THREE.Vector3;dir:THREE.Vector3;hit:boolean;actor:boolean;sourceId?:string;material?:string;city?:CityRayHit;age:number};
  let beam:BeamContact|undefined,beamClock=0,beamCost=0,beamHits=0,beamActorHits=0,beamReleased=0,beamDone=false;
  // The reticle finds a desired surface. All damage and visual endpoints
  // use a second, finite sweep from the real wrist to that surface. A wall
  // between the shoulder camera and the hand therefore wins over the target.
  function traceBeam():BeamContact{
    const near=player.aimPoint(1),end=player.aimPoint(56),axis=end.clone().sub(near);
    const span=axis.length(),solids=getSolids();
    if(span>1e-5){
      axis.divideScalar(span);
      const t=Math.min(worldHit(near,axis,span,solids,true,true),actorHit(near,axis,span,sentinel.group.position,true));
      if(t<span)end.copy(near).addScaledVector(axis,t);
    }
    const start=castAnchor(V()),dir=end.clone().sub(start);
    const distance=dir.length();
    if(distance<.003)dir.copy(player.forward);else dir.divideScalar(distance);
    const max=distance+.042;
    const surface=worldHit(start,dir,max,solids,true,true);
    const victim=actorHit(start,dir,max,sentinel.group.position,true);
    const actor=victim<surface&&victim<=max;
    const hit=Math.min(surface,victim)<=max;
    const point=hit?start.clone().addScaledVector(dir,Math.min(surface,victim)):end;
    return {start,point,dir,actor,hit,sourceId:actor?undefined:reactiveHit?.sourceId,material:actor?undefined:reactiveHit?.material,city:actor?undefined:cityRayHit,age:chargeSeconds-channelStart};
  }
  function sustain(dt:number){
    const fee=(beam?0:4)+dt*9;
    if((!freecast&&chargeSeconds>channelLimit)||!spendEnergy(fee)){beamDone=true;return;}
    beamCost+=freecast?0:fee;
    const fresh=!beam;
    beam=traceBeam();
    if(fresh){audible('mysticBolt',beam.start,beam.dir);worldCue({kind:'release',slot:1,point:beam.start,direction:beam.dir})}
    beamClock-=dt;
    if(!beam.hit||beamClock>0)return;
    beamClock=.155;
    const {point,dir,sourceId,actor,material,city}=beam;
    beamHits++;heldHits++;
    let released=0;
    if(actor){
      heldActorHits++;
      if(opponentEnabled){damageEnemy(17,point,.45);beamActorHits++}
    }else if(city){
      heldActorHits++;cityDirect(city,dir,.65);
    }else{
      heldWorldHits++;
      released=blast(point,2.8,23,dir);heldReleased+=released;beamReleased+=released;
      worldImpact({kind:'bolt',point,radius:2.8,energy:.58,sourceId});
    }
    worldCue({kind:'impact',point,direction:dir,slot:1,radius:2.8,strength:.78,affected:released,contact:{kind:actor||city?'actor':'world',mode:'beam',sourceId,material}});
  }
  function canCast(a:Ability){const i=names.indexOf(a);return !disposed&&importedReady&&status==='active'&&i>=0&&(freecast||cds[i]<=1e-5&&energy>=COMBAT.costs[i]);}
  function cancelCharge(cancelPose=true){
    if(chargeActive&&cancelPose)player.cancelCast?.();
    if(beam&&!freecast)cds[0]=Math.max(cds[0],.48);
    beam=undefined;beamDone=false;chargeActive=false;chargeSeconds=0;if(chargeHalo)chargeHalo.visible=false;
  }
  function beginCharge(){
    if(!feel||chargeActive||!canCast('bolt'))return false;
    beam=undefined;beamCost=beamClock=beamHits=beamActorHits=beamReleased=0;beamDone=false;
    chargeActive=true;chargeSeconds=0;player.prepareCast?.(world?'mystic-bolt':undefined);return true;
  }
  function getChargeState(){
    return {enabled:feel,active:chargeActive,progress:chargeActive?(world?clamp(chargeSeconds/channelStart,0,1):chargeProfile(chargeSeconds,energy).progress):0,
      beamDone,beamHits,beamActorHits,beamCost,beamReleased,beam:beam?{start:beam.start.toArray(),point:beam.point.toArray(),hit:beam.hit,actor:beam.actor,sourceId:beam.sourceId,material:beam.material,cityId:beam.city?.id,age:beam.age}:null,
      seconds:chargeSeconds,lastReleaseProgress,casts:heldCasts,hits:heldHits,worldHits:heldWorldHits,actorHits:heldActorHits,
      released:heldReleased,misses:heldMisses,lastRadius:lastRelease.radius,lastImpulse:lastRelease.impulse,lastCost:lastRelease.cost};
  }
  function castAnchor(out:THREE.Vector3){
    if(player.castOrigin){const p=player.castOrigin(out);if(p&&Number.isFinite(p.x+p.y+p.z))return out.copy(p);}
    return out.copy(player.position).addScaledVector(up,1.38);
  }
  function animateCharge(dt:number){
    if(!chargeActive||!chargeHalo||!chargeCore||!chargeHaloMat)return;
    chargeSeconds=freecast?chargeSeconds+dt:Math.min(world?channelLimit+.05:CHARGE.full,chargeSeconds+dt);
    if(world&&chargeSeconds>=channelStart){sustain(dt);return}
    const p=chargeProfile(chargeSeconds,energy).progress;
    castAnchor(chargeAnchor);
    chargeDirection.copy(player.forward);
    if(chargeDirection.lengthSq()>1e-6)chargeAnchor.addScaledVector(chargeDirection.normalize(),player.castOrigin ? .08 : .34);
    chargeHalo.position.copy(chargeAnchor);chargeHalo.visible=!world;
    chargeHalo.scale.setScalar(.32+.57*p);
    chargeCore.scale.setScalar(.10+.045*p);
    chargeCore.rotation.y+=dt*(1.5+3*p);chargeHaloMat.opacity=.09+.15*p;
  }
  function removeShot(i:number){fx.remove(shots[i].mesh);shots.splice(i,1);}
  function reset(){
    launched.length=0;
    hostileFloor?.reset();sentinelPresentation?.reset();
    missionLevel=0;siphonLockMemo=undefined;siphonLockAt=-Infinity;
    while(shots.length)removeShot(shots.length-1);
    health=enemyHealth=energy=100;cds.fill(0);status='active';phase='pursue';strike='sweep';
    shieldTime=shieldHit=hitTime=time=gait=phaseTime=riftTime=deadTime=speed=sequence=0;attackDelay=1.1;knock.set(0,0,0);
    sentinel.group.position.copy(spawn);sentinel.group.rotation.set(0,0,0);sentinel.body.rotation.set(0,0,0);
    shield.visible=omen.visible=eye.visible=rift.visible=false;
    cancelCharge();cds[0]=0;
    beamCost=beamClock=beamHits=beamActorHits=beamReleased=0;lastReleaseProgress=heldCasts=heldHits=heldWorldHits=heldActorHits=heldReleased=heldMisses=0;lastRelease=chargeProfile(0);
    sandboxPowers?.reset();doomPowers?.reset();restored=lastRestored=restoreAttempt=restoredWorld=lastRestoredWorld=0;restoreMessage='';restoreCode='idle';opponentEnabled=!sandbox;
    allyEnabled=allyPending=sentinelFrozen=false;allyStatus='dormant';allyTarget=allyWaypoint=null;sentinel.group.visible=world||opponentEnabled;
    restraint.clear();rivalEnergy=100;stagger=awaken=riseCount=0;destroyedRobot=false;commandReason='';robotPose(0);plate?.reset();
    enemyShotsFired=enemyShotContacts=enemyShotDamage=enemyShotWorld=enemyShotMisses=enemyShotInterceptions=0;
    if(marker)marker.visible=false;
    mixer?.stopAllAction();currentAction=undefined;activeName='';
  }
  function canStand(x:number,z:number,solids:readonly THREE.Box3[],feetY?:number){
    if(Math.abs(x)>(world?85:52)||Math.abs(z)>(world?85:52))return false;
    const base=sentinel.group.position,dy=player.position.y-base.y;
    if(dy<2.2&&dy>-.95){const next=Math.hypot(x-player.position.x,z-player.position.z),now=Math.hypot(base.x-player.position.x,base.z-player.position.z);if(next<minSpacing&&next<now-1e-6)return false;}
    for(const b of solids){
      const y=feetY??(world&&allyEnabled?base.y:0);
      if(b.max.y<y+.35||b.min.y>y+2.25)continue;
      if(x>b.min.x-radius&&x<b.max.x+radius&&z>b.min.z-radius&&z<b.max.z+radius)return false;
    }
    if(world&&(allyEnabled||opponentEnabled)&&player.raycastWorld){
      const d=V(x-base.x,0,z-base.z),span=d.length();
      if(span>1e-5){d.normalize();const h=player.raycastWorld(base.clone().add(V(0,.8,0)),d,span+.34);if(h!==undefined&&h<span+.26)return false;}
    }
    return true;
  }
  function move(dx:number,dz:number,solids:readonly THREE.Box3[]){
    const p=sentinel.group.position;
    if(canStand(p.x+dx,p.z+dz,solids)){p.x+=dx;p.z+=dz;}
    else if(canStand(p.x+dx,p.z,solids))p.x+=dx;
    else if(canStand(p.x,p.z+dz,solids))p.z+=dz;
  }
  function moveHostile(dx:number,dz:number,solids:readonly THREE.Box3[]){
    if(!hostileFloor){move(dx,dz,solids);return;}
    const p=sentinel.group.position;
    // Check existing authored obstacles and walkable support before any
    // position commit. Keep diagonal/axis fallback and actor spacing.
    const attempt=(x:number,z:number)=>{
      if(Math.hypot(x-p.x,z-p.z)<1e-6)return false;
      const y=hostileFloor.candidate(x,z);
      if(y===null||!canStand(x,z,solids,y))return false;
      hostileFloor.commit(x,y,z);return true;
    };
    if(!attempt(p.x+dx,p.z+dz)&&!attempt(p.x+dx,p.z))attempt(p.x,p.z+dz);
  }
  function damageEnemy(n:number,p:THREE.Vector3,kick=0){
    if(!opponentEnabled||status!=='active'||enemyHealth<=0)return;
    enemyHealth=Math.max(0,enemyHealth-n);hitTime=.23;audible('enemyHit',p);
    if(kick){scratch.copy(sentinel.group.position).sub(player.position);scratch.y=0;if(scratch.lengthSq()>.001)knock.addScaledVector(scratch.normalize(),kick);}
    if(enemyHealth===0){
      if(world){
        restraint.clear(true);opponentEnabled=allyEnabled=false;destroyedRobot=true;allyStatus='destroyed';awaken=0;
        sentinel.group.visible=true;robotPose(0);eye.visible=omen.visible=false;return;
      }
      if(sandbox){setOpponent(false);return;}
      status='victory';phase='recover';cancelCharge();eye.visible=omen.visible=false;while(shots.length)removeShot(shots.length-1);
    }
  }
  function damagePlayer(n:number,patrol=false,incoming?:THREE.Vector3,impact?:THREE.Vector3){
    if((!opponentEnabled&&!patrol)||status!=='active')return;
    if(!world&&shieldTime>0){shieldHit=.3;audible('shield',playerMid);return;}
    if(world&&doomPowers?.channel())doomPowers.cancel(false);
    health=Math.max(0,health-n);audible('hit',impact??playerMid,incoming);
    if(health===0){
      // Recover in the same district without undoing any damage.
      if(world&&(options.air||options.mission&&missionLevel)){status='defeat';opponentEnabled=false;cancelSandboxCast();eye.visible=omen.visible=false;while(shots.length)removeShot(shots.length-1);return;}
      if(sandbox){setOpponent(false);return;}status='defeat';cancelCharge();eye.visible=omen.visible=false;
    }
  }
  function makeShot(owner:Shot['owner'],p:THREE.Vector3,dir:THREE.Vector3,charge?:Shot['charge'],heldCast=false,redirect?:number,patrol?:string,patrolSiege=false,patrolKind?:EncounterClass,redirectId?:number){
    const friendly=owner!=='enemy',mesh=new THREE.Mesh(friendly?boltG:orbG,friendly?boltM:orbM);
    const power=redirect?THREE.MathUtils.clamp(redirect/65,0,1):charge?.power??0;
    if(friendly){mesh.scale.set(.078+.066*power,.078+.066*power,.64+.33*power);mesh.quaternion.setFromUnitVectors(facing,dir);}
    mesh.position.copy(p);mesh.visible=!world;fx.add(mesh);
    if(world&&owner==='enemy'){enemyShotsFired++;sentinelPresentation?.shot('enemy',p,dir);audible('sentinelHostileFire',p,dir)}
    else if(world&&owner==='ally')sentinelPresentation?.shot('ally',p,dir);
    shots.push({owner,pos:p.clone(),start:p.clone(),vel:dir.clone().multiplyScalar(owner==='ally'?36:friendly?(world?30+power*8:64+power*10):patrolKind?({soldier:15,robot:12.5,mech:10,tank:12,drone:13,heavyDrone:10.5,gunship:14}[patrolKind]):11),life:friendly?(world?2.4:1.15):patrolSiege?6.1:4.5,mesh,charge,heldCast,heldId:heldCast?heldCasts+1:undefined,redirect,redirectId,patrol,patrolSiege,patrolKind});
  }
  // Segment tests return distance from the start, allowing the nearest impact to win.
  function boxHit(p:THREE.Vector3,dir:THREE.Vector3,length:number,solids:readonly THREE.Box3[]){
    const ray=new THREE.Ray(p,dir);let nearest=length+1;
    for(const b of solids){
      if(b.containsPoint(p))continue;
      if(ray.intersectBox(b,scratch)){const dist=p.distanceTo(scratch);if(dist<=length&&dist<nearest)nearest=dist;}
    }
    if(dir.y<-.00001){const t=-p.y/dir.y;if(t>=0&&t<=length)nearest=Math.min(nearest,t);}
    return nearest;
  }
  let reactiveHit:ReturnType<NonNullable<CombatOptions['worldRaycast']>>=undefined;
  let cityRayHit:CityRayHit|undefined,cityDamageSequence=0;
  function worldHit(p:THREE.Vector3,dir:THREE.Vector3,length:number,solids:readonly THREE.Box3[],useExact=false,includeReactive=false,skip?:string){
    reactiveHit=undefined;cityRayHit=undefined;
    if(!useExact)return boxHit(p,dir,length,solids);
    let nearest=player.raycastWorld?length+1:boxHit(p,dir,length,solids);
    const exact=player.raycastWorld?.(p,dir,length),loose=options.raycastLoose?.(p,dir,length);
    if(exact!==undefined&&Number.isFinite(exact)&&exact>=0&&exact<=length)nearest=Math.min(nearest,exact);
    if(loose!==undefined&&Number.isFinite(loose)&&loose>=0&&loose<=length)nearest=Math.min(nearest,loose);
    if(world&&includeReactive){const r=options.worldRaycast?.(p,dir,Math.min(length,nearest));
      if(r&&Number.isFinite(r.distance)&&r.distance>=0&&r.distance<=length&&r.distance<nearest){nearest=r.distance;reactiveHit=r;}
      if(!options.mission&&options.cityRaycast){const q=options.cityRaycast(p,dir,Math.min(length,nearest+.001),skip);
        if(q&&Number.isFinite(q.distance)&&q.distance>=0&&q.distance<=length&&q.distance<=nearest+.001){nearest=Math.min(nearest,q.distance);cityRayHit=q;reactiveHit=undefined;}}
    }
    return nearest;
  }
  function nextCitySequence(){return 'city-cast:'+ ++cityDamageSequence;}
  const cityPoint=(v:{x:number;y:number;z:number})=>({x:v.x,y:v.y,z:v.z});
  function cityDirect(hit:CityRayHit,dir:THREE.Vector3,strength:number,sequence=nextCitySequence()){
    if(!world||options.mission||!options.cityDamage)return 0;
    return options.cityDamage({kind:'direct',targetId:hit.id,point:hit.point,strength:clamp(strength,0,1),sequence,direction:cityPoint(dir),normal:hit.normal,material:hit.material});
  }
  function cityArea(center:THREE.Vector3,r:number,strength:number,sequence=nextCitySequence(),seen?:Set<string>){
    if(!world||options.mission||!options.cityDamage||r<=0)return 0;
    const from=center.clone().addScaledVector(up,.25);
    const reachable:CityDamageReachable=(target,id)=>{
      if(seen?.has(id))return false;
      const aim=V(target.x,target.y,target.z),dir=aim.sub(from),len=dir.length();if(len<.06){seen?.add(id);return true}
      dir.divideScalar(len);const start=from.clone().addScaledVector(dir,.04),span=Math.max(.01,len-.04);
      const wall=worldHit(start,dir,span,getSolids(),true,true),got=cityRayHit;
      const clear=got?.id===id||(!got&&wall>=span-.008);
      if(clear)seen?.add(id);
      return clear;
    };
    return options.cityDamage({kind:'area',point:cityPoint(center),radius:r,strength:clamp(strength,0,1),sequence},reachable);
  }
  function actorHit(p:THREE.Vector3,d:THREE.Vector3,len:number,base:THREE.Vector3,isEnemy:boolean){
    if(isEnemy&&!opponentEnabled){
      if(!world||allyEnabled||!sentinel.group.visible)return len+1;
      const hit=new THREE.Ray(p,d).intersectBox(machineBounds(),V());
      return hit&&hit.distanceTo(p)<=len?hit.distanceTo(p):len+1;
    }
    // Union of overlapping chest, head and pelvis volumes; no mesh raycasts needed.
    const ray=new THREE.Ray(p,d);let best=len+1;
    const rs=isEnemy?[.59,.64,.41]:[.45,.46,.35], hs=isEnemy?[.66,1.5,2.18]:[.50,1.12,1.64];
    for(let j=0;j<3;j++){const sph=new THREE.Sphere(scratch2.copy(base).addScaledVector(up,hs[j]),rs[j]);if(sph.containsPoint(p))return 0;if(ray.intersectSphere(sph,scratch)){const t=p.distanceTo(scratch);if(t<=len&&t<best)best=t;}}
    return best;
  }
  function castAbility(a:Ability,charge?:Shot['charge'],heldCast=false){
    const i=names.indexOf(a);if(!canCast(a))return false;
    cds[i]=freecast?0:charge?.cooldown??COMBAT.cooldowns[i];if(!freecast)energy=Math.max(0,energy-(charge?.cost??COMBAT.costs[i]));
    if(heldCast&&charge&&charge.progress>0&&player.releaseCast)player.releaseCast(world?'mystic-bolt':undefined);
    else{if(heldCast)player.cancelCast?.();player.cast(world?'mystic-bolt':undefined);}
    if(world&&a==='bolt'&&player.castSockets)origin.copy(player.castSockets().right);
    else if(heldCast&&charge&&charge.progress>0)castAnchor(origin);else origin.copy(player.position).addScaledVector(up,1.38);
    // Resolve the reticle on the *camera* ray, then aim from the hand at that point.
    // Without convergence, an over-the-shoulder camera consistently misses near targets.
    const far=player.aimPoint(72).clone(), near=player.aimPoint(1).clone();
    const sight=far.clone().sub(near), span=sight.length();
    if(span>1e-4){
      sight.multiplyScalar(1/span);
      const wall=worldHit(near,sight,span,getSolids(),heldCast||world,world),body=actorHit(near,sight,span,sentinel.group.position,true);
      const d=Math.min(wall,body);if(d<=span)far.copy(near).addScaledVector(sight,d);
    }
    const dir=far.sub(origin);
    if(dir.lengthSq()<.00001)dir.copy(player.forward);dir.normalize();
    if(a==='bolt'){
      const advance=world?0:heldCast?Math.max(0,Math.min(.2,worldHit(origin,dir,.2,getSolids(),true,world)-.008)):.40;
      origin.addScaledVector(dir,advance);makeShot('player',origin,dir,charge,heldCast);audible(world?'mysticBolt':'bolt',origin,dir);
      if(world)worldCue({kind:'release',slot:1,point:origin,direction:dir,radius:charge?.radius??3.4,strength:charge?.impulse??6.8});
    }else if(a==='shield'){
      shieldTime=COMBAT.shieldSeconds;shieldHit=.12;audible('shield',origin);
    }else if(a==='pulse'){
      const p=origin.clone();blast(p,COMBAT.pulseRadius,13);audible('pulse',p);
      enemyMid.copy(sentinel.group.position).addScaledVector(up,1.12);
      if(p.distanceTo(enemyMid)<COMBAT.pulseRadius+radius)damageEnemy(COMBAT.pulseDamage,enemyMid,5.2);
    }else{
      const span=35,solids=getSolids(),wall=boxHit(origin,dir,span,solids);
      const targetDist=actorHit(origin,dir,span,sentinel.group.position,true);
      let t=Math.min(wall,targetDist,span+1);
      if(t>span){t=18;if(dir.y<-.03)t=clamp(-origin.y/dir.y,2,span);}
      riftTarget.copy(origin).addScaledVector(dir,t);riftTarget.y=clamp(riftTarget.y,.06,14);
      rift.position.copy(riftTarget);rift.position.y=.065;riftTime=.72;rift.visible=true;
    }
    return true;
  }
  function trigger(a:Ability){if(!canCast(a))return;sandboxPowers?.cancel();doomPowers?.cancel();cancelCharge();castAbility(a);}
  function releaseCharge(){
    if(!feel||!chargeActive)return false;
    if(world&&beam){
      cancelCharge(false);player.releaseCast?.('mystic-bolt');heldCasts++;lastReleaseProgress=1;
      lastRelease={...chargeProfile(1,100),cost:beamCost,radius:2.8,impulse:23};
      cds[0]=freecast?0:.56;return true;
    }
    const t=world?Math.max(0,(chargeSeconds-.10)/(.54-.10))*CHARGE.full:chargeSeconds;
    const profile=chargeProfile(t,energy);
    if(world){
      profile.damage*=2.5;profile.radius*=1.35;profile.impulse*=2.4;profile.knock*=1.7;
    }
    if(freecast)profile.cost=0;cancelCharge(false);
    if(!castAbility('bolt',profile,true)){player.cancelCast?.();return false;}
    heldCasts++;lastReleaseProgress=profile.progress;lastRelease=profile;
    return true;
  }
  /** Resolve authored world collision/loose bodies with the real reticle,
   * then clamp line-of-sight from the caster. An empty ray has a modest fixed
   * field distance; Raze and local restoration require an actual hit. */
  function acquireSandboxTarget(range:number,fallback:number):SandboxTarget|null{
    const near=player.aimPoint(1).clone(),far=player.aimPoint(range).clone(),beyond=player.aimPoint(range+1).clone();
    if(!Number.isFinite(near.x+near.y+near.z+far.x+far.y+far.z+beyond.x+beyond.y+beyond.z))return null;
    const direction=far.clone().sub(near),span=direction.length();
    if(span<1e-5)direction.copy(player.forward);if(direction.lengthSq()<1e-8)return null;direction.normalize();
    const solids=getSolids();let hit=far.distanceToSquared(beyond)<1e-5;
    const d=span>1e-5?Math.min(worldHit(near,direction,span,solids,true,world),actorHit(near,direction,span,sentinel.group.position,true)):span+1;
    const point=far.clone();
    if(d<=span){point.copy(near).addScaledVector(direction,d);hit=true;}
    else if(!hit)point.copy(near).addScaledVector(direction,Math.max(1,fallback-1));
    const from=castAnchor(V()),towards=point.clone().sub(from),travel=towards.length();
    if(travel>1e-5){
      towards.divideScalar(travel);const obstruction=Math.min(worldHit(from,towards,travel,solids,true,world),actorHit(from,towards,travel,sentinel.group.position,true));
      if(obstruction<travel-.006){point.copy(from).addScaledVector(towards,obstruction);hit=true;}
      direction.copy(towards);
    }
    return {point,direction,hit};
  }
  /** Near-surface ray samples for the ground-traversing apparition and robot.
   * No arbitrary height plane when the authored navigation query is present. */
  function groundStep(requested:THREE.Vector3,previous?:THREE.Vector3):GroundResult|null{
    let x=requested.x,z=requested.z,blocked=false;
    const y=previous?.y??requested.y;
    if(previous){
      const dir=V(x-previous.x,0,z-previous.z),span=dir.length();
      if(span>1e-5){dir.normalize();const h=worldHit(previous.clone().add(V(0,.78,0)),dir,span,getSolids(),true);
        if(h<=span){x=previous.x+dir.x*Math.max(.015,h-.06);z=previous.z+dir.z*Math.max(.015,h-.06);blocked=true;}}
    }
    const from=V(x,y+2.6,z),down=V(0,-1,0),range=5.8;
    const d=player.raycastWorld?player.raycastWorld(from,down,range):boxHit(from,down,range,getSolids());
    if(d===undefined||!Number.isFinite(d)||d<0||d>range)return null;
    const at=from.addScaledVector(down,d);at.y+=.035;
    if(previous&&Math.abs(at.y-previous.y)>1.5)blocked=true;
    return {point:at,blocked};
  }
  function redirectEnergy(reserve:number,id:number){
    if(!world||status!=='active'||!Number.isFinite(reserve)||reserve<=0)return false;
    // Resolve sight first, without clipping it from the right-hand field
    // anchor. Then launch at the exact left socket. The normal swept shot
    // query covers the first 14 cm too, including actors and thin railings.
    const range=55,point=player.aimPoint(range).clone();
    const eye=player.aimOrigin?.().clone()??player.aimPoint(1).clone();
    const start=player.castSockets?.().left.clone()??castAnchor(V());
    const ray=point.clone().sub(eye),span=ray.length();
    if(!Number.isFinite(span+start.x+start.y+start.z))return false;
    if(span>1e-5){
      ray.divideScalar(span);
      const nearest=Math.min(worldHit(eye,ray,span,getSolids(),true,true),
        actorHit(eye,ray,span,sentinel.group.position,true));
      if(nearest<=span)point.copy(eye).addScaledVector(ray,nearest);
    }
    const dir=point.sub(start);
    if(!Number.isFinite(dir.lengthSq())||dir.lengthSq()<.0001||dir.dot(player.forward)<=0)return false;
    dir.normalize();
    makeShot('player',start,dir,undefined,false,Math.min(65,reserve),undefined,false,undefined,id);
    return {origin:start,direction:dir};
  }
  const surgeHits=new WeakMap<object,Set<string>>();
  function worldWaveActors(point:THREE.Vector3,rad:number,strength:number,wave:object){
    let seen=surgeHits.get(wave);
    if(!seen){seen=new Set();surgeHits.set(wave,seen)}
    const city=cityArea(point,rad,clamp(strength/42,0,1),nextCitySequence(),seen);
    if(!opponentEnabled||seen.has('sentinel'))return city;
    const mid=sentinel.group.position.clone().addScaledVector(up,1.1);
    if(mid.distanceTo(point)>rad+.4)return city;
    const from=point.clone().addScaledVector(up,.61),dir=mid.clone().sub(from),d=dir.length();
    if(d>.01&&worldHit(from,dir.normalize(),d,getSolids(),true)<d-.42)return city;
    seen.add('sentinel');damageEnemy(25+strength,mid);
    if(enemyHealth>0)restraint.snare(1.16+strength*.019);
    // True line-of-sight-confirmed hostile contact, never a terrain impact.
    worldCue({kind:'impact',slot:5,point:sentinel.group.position.clone(),direction:dir.clone(),radius:rad,strength,affected:1,apparitionVictim:enemyHealth>0?'restrained':'defeated'});
    return 1+city;
  }
  function bindMachine(at:THREE.Vector3,hit:boolean){
    if(options.air?.()?.grip(at,hit,castAnchor(V())))return true;
    if(!opponentEnabled||enemyHealth<=0)return false;
    const base=sentinel.group.position,start=castAnchor(V()),to=base.clone().addScaledVector(up,1.18).sub(start),d=to.length();
    if(d<.06||d>32||worldHit(start,to.normalize(),d,getSolids(),true)<d-.57)return false;
    const original=at.clone().addScaledVector(up,-2.65);
    return restraint.grip(at,hit&&machineBounds().distanceToPoint(original)<1.15);
  }
  let throwPoint:THREE.Vector3|undefined;
  function assistThrow(center:THREE.Vector3,look:THREE.Vector3){
    const origin=player.aimOrigin?.()??castAnchor(V()),ray=look.clone().normalize();
    const distance=player.raycastWorld?.(origin,ray,43,true)??43;
    throwPoint=origin.clone().addScaledVector(ray,distance);
    if(throwPoint.clone().sub(center).dot(ray)<.8)throwPoint=center.clone().addScaledVector(ray,24);
    let best=.14,answer:THREE.Vector3|undefined;
    const consider=(point:THREE.Vector3)=>{
      const offset=point.clone().sub(origin),depth=offset.dot(ray);
      if(depth<2||depth>Math.min(distance+.2,40))return;
      const score=offset.addScaledVector(ray,-depth).length()/depth;
      if(score>=best)return;
      const path=point.clone().sub(center),len=path.length();
      if(len<1||path.dot(ray)<.35*len)return;
      path.divideScalar(len);
      const wall=player.raycastWorld?.(center,path,len,true);
      if(wall!==undefined&&wall<len-.16)return;
      best=score;answer=path;throwPoint=point.clone();
    };
    for(const unit of options.air?.()?.units()??[]){
      if(!unit.allied&&unit.hp>0&&!unit.bound&&unit.art.root.visible)consider(unit.p);
    }
    if(opponentEnabled&&enemyHealth>0&&restraint.frame()?.kind!=='bind')
      consider(sentinel.group.position.clone().addScaledVector(up,1.12));
    return answer??throwPoint.clone().sub(center).normalize();
  }
  function sandboxBlast(p:THREE.Vector3,r:number,i:number,direction?:THREE.Vector3){
    const amplified=world&&!direction&&i>=76;
    const cars=amplified?options.tossCars?.(p,r)??0:0;
    const n=blast(p,r,i,direction)+cars;
    if(!direction)cityArea(p,r,clamp(i/95,0,1),amplified?'burst:'+nextCitySequence():nextCitySequence());
    if(opponentEnabled){enemyMid.copy(sentinel.group.position).addScaledVector(up,1.12);
      if(p.distanceTo(enemyMid)<r+radius)damageEnemy(amplified?i:Math.min(42,10+i*.6),enemyMid,Math.min(8,i*.19));}
    return n;
  }
  function setWard(seconds:number,announce=false){
    if(seconds<=0){shieldTime=0;shieldHit=0;return;}
    shieldTime=Math.max(shieldTime,seconds);
    if(announce){shieldHit=.12;if(!world)audible('shield',origin.copy(player.position).addScaledVector(up,1.02));}
  }
  function setOpponent(enabled:boolean){
    if(!sandbox)return false;hostileFloor?.reset();sentinelPresentation?.reset();opponentEnabled=enabled;allyEnabled=allyPending=sentinelFrozen=false;allyStatus='dormant';allyTarget=allyWaypoint=null;sentinel.group.visible=world||enabled;
    // Only the optional duel is restarted, never the district or destruction.
    for(let i=shots.length-1;i>=0;i--)if(shots[i].owner!=='player')removeShot(i);
    health=enemyHealth=100;status='active';phase='pursue';strike='sweep';phaseTime=0;attackDelay=1.1;hitTime=deadTime=speed=gait=sequence=0;knock.set(0,0,0);
    sentinel.group.position.copy(spawn);sentinel.group.rotation.set(0,0,0);sentinel.body.rotation.set(0,0,0);eye.visible=omen.visible=false;
    mixer?.stopAllAction();currentAction=undefined;activeName='';
    restraint.clear();rivalEnergy=100;stagger=0;awaken=enabled?1:0;destroyedRobot=false;commandReason='';robotPose(awaken);
    return opponentEnabled;
  }
  // The mission employs the existing single authored Sentinel rig in two
  // successive encounters. Never duplicate a fake combatant or reset the
  // player's energy, reserve, health or district between encounters.
  function missionGround(requested:THREE.Vector3){
    if(!world||!options.mission||disposed||!Number.isFinite(requested.x+requested.y+requested.z))return null;
    if(Math.abs(requested.x)>78||Math.abs(requested.z)>78)return null;
    const ground=groundStep(requested);if(!ground||ground.blocked||Math.abs(ground.point.y-requested.y)>1.05)return null;
    const at=ground.point.clone(),body=new THREE.Box3().setFromCenterAndSize(at.clone().add(V(0,1.30,0)),V(1.25,2.05,1.25));
    if(getSolids().some(b=>b.max.y>at.y+.30&&b.intersectsBox(body)))return null;
    if(player.raycastWorld)for(let i=0;i<8;i++){
      const dir=V(Math.cos(Math.PI*i/4),0,Math.sin(Math.PI*i/4));
      if([.85,1.60].some(y=>{const d=player.raycastWorld!(at.clone().add(V(0,y,0)),dir,.70);return d!==undefined&&d<.67}))return null;
    }
    return at;
  }
  function missionDeploy(round:1|2,requested:THREE.Vector3){
    if(!options.mission||!world||disposed||!importedReady||health<=0)return null;
    const candidates=[requested,requested.clone().add(V(-3,0,0)),requested.clone().add(V(3,0,0)),requested.clone().add(V(0,0,-3)),requested.clone().add(V(0,0,3)),requested.clone().add(V(-6,0,0)),spawn.clone()];
    let at:THREE.Vector3|null=null;
    for(const candidate of candidates){
      const ground=missionGround(candidate);
      if(ground&&Math.hypot(ground.x-player.position.x,ground.z-player.position.z)>=5.7){at=ground;break;}
    }
    if(!at)return null; // do not put a response unit through changed geometry.
    cancelSandboxCast();while(shots.length)removeShot(shots.length-1);sentinelPresentation?.reset();
    missionLevel=round;opponentEnabled=true;allyEnabled=allyPending=sentinelFrozen=false;allyStatus='dormant';allyTarget=allyWaypoint=null;
    enemyHealth=100;status='active';phase='pursue';strike='sweep';phaseTime=0;attackDelay=round===1?1.35:1.10;hitTime=deadTime=speed=gait=sequence=0;knock.set(0,0,0);
    sentinel.group.visible=true;sentinel.group.position.copy(at);
    sentinel.group.rotation.set(0,Math.atan2(player.position.x-at.x,player.position.z-at.z),0);
    sentinel.body.rotation.set(0,0,0);eye.visible=omen.visible=false;
    mixer?.stopAllAction();currentAction=undefined;activeName='';
    restraint.clear();rivalEnergy=100;stagger=0;awaken=1;destroyedRobot=false;commandReason='';robotPose(1);
    return at.clone();
  }
  function missionRetire(hide:boolean){
    if(!options.mission||!world)return;
    cancelSandboxCast();while(shots.length)removeShot(shots.length-1);sentinelPresentation?.reset();
    opponentEnabled=allyEnabled=allyPending=sentinelFrozen=false;allyTarget=allyWaypoint=null;
    restraint.clear();eye.visible=omen.visible=false;sentinel.group.visible=!hide;
  }
  function machineBounds(){
    const p=sentinel.group.position,k=1-awaken,tail=V(0,0,-1.12*k).applyQuaternion(sentinel.group.quaternion);
    const height=2.38-1.42*k;
    return new THREE.Box3().setFromCenterAndSize(p.clone().add(tail).add(V(0,height*.5,0)),
      V(1.06+Math.abs(tail.x),height,1.02+Math.abs(tail.z)*1.24));
  }
  // Distinct actual-current hostile lock; no generic right-hand acquisition.
  let siphonLockMemo:{ready:boolean;reason:string;assisted:boolean;aimError:number|null}|undefined,siphonLockAt=-Infinity;
  function readSiphonLock(latched:boolean){
    const reject=(reason:string)=>({ready:false,reason,assisted:false,aimError:null});
    const sight=player.forward.clone().normalize(),eye=player.aimOrigin?.().clone()??player.aimPoint(1).clone().addScaledVector(sight,-1);
    const hand=player.castSockets?.().left.clone()??castAnchor(V()),solids=getSolids();
    const airLock=options.air?.()?.siphonLock(eye,hand,sight,latched);
    if(airLock)return airLock;
    if(!opponentEnabled||enemyHealth<=0)return reject('Target a hostile machine');
    if(rivalEnergy<=0)return reject('Target depleted');
    return evaluateSiphonLock({eye,hand,sight,base:sentinel.group.position,latched,
      clip:(from,dir,len)=>worldHit(from,dir,len,solids,true,true)});
  }
  function previewSiphonLock(){
    if(!siphonLockMemo||time-siphonLockAt>=.12||(!opponentEnabled&&!options.air)){
      const {ready,reason,assisted,aimError}=readSiphonLock(!!doomPowers?.channel());
      siphonLockMemo={ready,reason,assisted,aimError};siphonLockAt=time;
    }
    return siphonLockMemo;
  }
  function siphon(amount:number){
    const miss=(reason:string)=>({drained:0,reason});
    if(amount<=0)return miss('Channel ended');
    const lock=readSiphonLock(!!doomPowers?.channel());
    const {ready,reason,assisted,aimError}=lock;
    siphonLockMemo={ready,reason,assisted,aimError};siphonLockAt=time;
    if(!lock.ready||!('point' in lock)||!lock.point)return miss(lock.reason);
    if('machine' in lock){
      const drained=options.air?.()?.drain(lock.machine,amount)??0;
      return drained>0?{drained,reason:'Connected',point:lock.point}:miss('Target depleted');
    }
    const drained=Math.min(amount,rivalEnergy);
    if(drained<=0)return miss('Target depleted');
    rivalEnergy-=drained;
    return {drained,reason:'Connected',point:lock.point};
  }
  function burst(center:THREE.Vector3,r:number,force:number){
    const cars=options.tossCars?.(center,r)??0;
    const released=blast(center,r,force)+cars;
    cityArea(center,r,1,'burst:'+nextCitySequence());
    const dir=enemyMid.clone().sub(center),len=dir.length();
    const staggered=opponentEnabled&&len<r&&len>.05&&worldHit(center,dir.normalize(),len,getSolids(),true)>=len-.35;
    if(staggered){
      phase='recover';phaseTime=.79;stagger=.7;
      damageEnemy(Math.round(force*(1-.5*len/r)),enemyMid,Math.max(8,force*(1-len/r)));
    }
    let deflected=0;
    for(let i=shots.length-1;i>=0;i--)if(shots[i].owner==='enemy'&&shots[i].pos.distanceTo(center)<=r){
      removeShot(i);deflected++;
    }
    return {released,staggered,deflected};
  }
  function canRise(){
    const base=sentinel.group.position;
    if(player.position.distanceTo(base)<1.68)return false;
    for(const x of [-.38,0,.38]){
      const hit=player.raycastWorld?.(base.clone().add(V(x,.17,0)),up,2.33);
      if(hit!==undefined&&hit<2.32)return false;
    }
    return true;
  }
  /** Same imported robot, no duplicate spawn. Choose a real ground waypoint
   * and one physical source-contact strike when a selected surface is reachable. */
  function banish(t:SandboxTarget){
    if(!t.hit)return false;
    const from=castAnchor(V()),limit=from.distanceTo(t.point)+.08;
    const hit=options.air?.()?.banish(from,t.direction,limit);
    if(hit){t.point.copy(hit);return true}
    if(!opponentEnabled||enemyHealth<=0||machineBounds().distanceToPoint(t.point)>.1)return false;
    damageEnemy(enemyHealth,t.point);sentinel.group.visible=false;
    return true;
  }
  function commandSentinel(t:SandboxTarget,lock:boolean){
    if(!world)return false;
    commandReason='';
    const hand=castAnchor(V());
    const point=options.air?.()?.commandUnit(hand,t.direction,t.hit?hand.distanceTo(t.point)+.08:42,lock,allyEnabled);
    if(point){t.point.copy(point);t.hit=true;return true}
    if(opponentEnabled){commandReason='Disable hostile mode first';return false}
    const base=sentinel.group.position;
    if(base.distanceTo(player.position)>32){commandReason='Move within 32 m';return false}
    if(!allyEnabled){
      if(!sentinel.group.visible||!t.hit||machineBounds().distanceToPoint(t.point)>.7){commandReason='Aim at the fallen machine';return false}
      if(!canRise()){commandReason='Clear space around the machine';return false}
      allyStatus='energizing';allyEnabled=true;sentinel.group.visible=true;allyPending=false;
      awaken=.001;destroyedRobot=false;enemyHealth=100;phase='pursue';phaseTime=0;speed=0;
      squadMode=true;allyTarget=null;allyWaypoint=null;return true;
    }
    if(awaken<1||!t.hit||t.point.distanceTo(base)>32){commandReason=awaken<1?'Reactivating':'Choose a surface within 32 m';return false}
    const delta=t.direction.clone();delta.y=0;if(delta.lengthSq()<.001)delta.set(1,0,0);else delta.normalize();
    const requested=V(t.point.x,Math.min(t.point.y,player.position.y),t.point.z).addScaledVector(delta,t.hit?-1.8:0);
    // A street shelter has a roof over the sidewalk. Probe from under it
    // for a waypoint and classify an aimed support using its base height.
    const floorProbe=requested.clone().addScaledVector(up,-1.35);
    const ground=groundStep(floorProbe);if(!ground||Math.abs(ground.point.x)>85||Math.abs(ground.point.z)>85){commandReason='No walkable approach';return false;}
    const targetIsRobot=t.point.distanceTo(sentinel.group.position.clone().addScaledVector(up,1.0))<1.8;
    
    allyEnabled=true;opponentEnabled=false;sentinel.group.visible=true;allyTarget={point:t.point.clone(),direction:t.direction.clone(),hit:t.hit};
    squadMode=false;allyWaypoint=ground.point.clone();allyPending=t.hit&&!targetIsRobot&&t.point.y>ground.point.y+.22;allyStatus='moving';phase='pursue';phaseTime=0;sentinelFrozen=false;
    return true;
  }
  function updateAlly(dt:number,solids:readonly THREE.Box3[]){
    if(allyEnabled&&awaken<1){
      if(!canRise()){allyStatus='obstructed';return}
      const before=awaken;awaken=Math.min(1,awaken+dt/1.62);allyStatus=awaken<.25?'energizing':'rising';
      const base=sentinel.group.position;
      if(before<.12&&awaken>=.12)audible('sentinelGround',base);
      if(before<.42&&awaken>=.42)audible('sentinelServo',machineSockets()?.chest??base);
      if(awaken===1){riseCount++;allyStatus='guarding';audible('sentinelWake',machineSockets()?.optic??base);}
      return;
    }
    const focus=options.air?.()?.locked();
    if(allyEnabled&&focus){
      squadMode=true;allyTarget={point:focus.clone(),direction:player.forward,hit:true};
      allyWaypoint=focus.clone();allyPending=true;
    }else if(allyEnabled&&squadMode){
      if(phase==='windup'){phase='pursue';phaseTime=0}
      allyWaypoint=player.position.clone().addScaledVector(player.forward,-4);
      allyTarget={point:allyWaypoint,direction:player.forward,hit:false};allyPending=false;
    }
    if(!allyEnabled||!allyTarget||!allyWaypoint)return;
    const p=sentinel.group.position,to=allyWaypoint.clone().sub(p);to.y=0;const dist=to.length(),strikeDist=p.distanceTo(allyTarget.point);
    let moveSpeed=0;
    const look=phase==='windup'||phase==='recover'?allyTarget.point.clone().sub(p):to;
    if(look.x*look.x+look.z*look.z>.001){const y=Math.atan2(look.x,look.z),delta=Math.atan2(Math.sin(y-sentinel.group.rotation.y),Math.cos(y-sentinel.group.rotation.y));sentinel.group.rotation.y+=delta*(1-Math.exp(-8*dt));}
    if(phase==='windup'){
      phaseTime-=dt;allyStatus='charging';
      if(phaseTime<=0){const source=p.clone().addScaledVector(up,1.62),hand=imported?.getObjectByName('handR');if(hand)hand.getWorldPosition(source);
        const dir=allyTarget.point.clone().sub(source);if(dir.lengthSq()>.001){dir.normalize();makeShot('ally',source,dir);doomPowers?.recordBotShot();audible('sentinelShot',source,dir);worldCue({kind:'release',slot:7,point:source,direction:dir});}
        allyPending=false;phase='recover';phaseTime=.50;allyStatus='striking';
      }
    }else if(phase==='recover'){
      phaseTime-=dt;if(phaseTime<=0){phase='pursue';allyStatus='guarding';}
    }else if(allyPending&&strikeDist<16){
      // Do not ask the source robot to fire through an opaque static surface.
      const src=p.clone().addScaledVector(up,1.55),v=allyTarget.point.clone().sub(src),len=v.length();
      const h=len>.05?worldHit(src,v.normalize(),len,solids,true,true):len;
      if(h>=len-.14){phase='windup';strike='orb';windLength=.64;phaseTime=windLength;allyStatus='charging';audible('sentinelAllyWind',imported?.getObjectByName('handR')?.getWorldPosition(V())??src);}
      else allyStatus='seeking';
    }
    if(phase==='pursue'&&dist>.72){
      const before=p.clone(),d=Math.min(3.3*dt,dist-.5);to.normalize();move(to.x*d,to.z*d,solids);
      const ground=groundStep(p.clone().addScaledVector(up,-1.35));if(ground&&!ground.blocked&&Math.abs(ground.point.y-before.y)<1.0)p.y=ground.point.y;else p.copy(before);
      moveSpeed=Math.min(1,Math.hypot(p.x-before.x,p.z-before.z)/Math.max(.001,3.3*dt));
      allyStatus=moveSpeed>.08?'moving':'blocked';
    }else if(phase==='pursue'&&!allyPending)allyStatus='guarding';
    if(!squadMode&&phase==='pursue'&&!allyPending&&dist<=.72)squadMode=true;
    speed+=(moveSpeed-speed)*(1-Math.exp(-9*dt));gait+=dt*(2+speed*7);
  }
  function animateSandboxMarker(){
    if(!marker||!markerM)return;
    const v=doomPowers?.targetVisual()??sandboxPowers?.targetVisual();marker.visible=!world&&!!v;
    if(!v)return;marker.position.copy(v.target.point);marker.scale.setScalar(.48+.52*v.progress);
    markerM.color.setHex(world?(v.slot===8?0x96cf9b:v.slot===6?0xb0e7b7:0x8cdda1):v.slot===5?0xd8bd89:v.slot===3?0x99e9cc:0xb4e6a2);
    markerM.opacity=v.target.hit ? .60 : .35;
  }
  function getSandboxState(){
    const d=doomPowers?.state(),s=sandboxPowers?.state(),state=d??(s?{...s,mode:'legacy-sandbox' as const,powerCount:5}:null);
    return state?{...state,restored,lastRestored,restoredWorld,lastRestoredWorld,restoreAttempt,restoreMessage,restoreCode,restoreAvailable:!!options.restoreNearby||!!options.repairWorld,
      ...(world?{bolt:getChargeState(),siphonLock:d?.selected===9?(d.storedEnergy>=65-1e-6?{ready:false,reason:'Reserve full',assisted:false,aimError:null}:previewSiphonLock()):undefined,rivalEnergy,stagger,restraint:restraint.stats(),armor:plate?.state(),robotPosition:sentinel.group.position.toArray(),robotId:'sable-01',sentinelGrounding:hostileFloor?.stats(),sentinelPresentation:sentinelPresentation?.stats(),awaken,riseCount,commandReason,destroyedRobot,enemyPosition:opponentEnabled?sentinel.group.position.toArray():null,enemyPhase:opponentEnabled?phase:'dormant',enemyStasis:sentinelFrozen,
        enemyShotsFired,enemyShotContacts,enemyShotDamage,enemyShotWorld,enemyShotMisses,enemyShotInterceptions,activeEnemyShots:shots.filter(s=>s.owner==='enemy').length}:{}),
    }:null;
  }
  function cancelSandboxCast(){sandboxPowers?.cancel();doomPowers?.cancel();plate?.cancelRecall();if(marker)marker.visible=false;}
  function restoreSandboxNearby(){
    if(!sandbox||(!options.restoreNearby&&!options.repairWorld)||disposed)return 0;
    const t=acquireSandboxTarget(34,12);lastRestored=lastRestoredWorld=0;restoreAttempt++;
    if(!t?.hit){restoreCode='aim';restoreMessage='Aim at a damaged structure or loose debris.';return 0}
    cancelSandboxCast();const n=options.restoreNearby?.(t.point,11,player.position)??0;
    lastRestored=Number.isFinite(n)?Math.max(0,Math.floor(n)):0;restored+=lastRestored;
    const result=options.getRestoreStatus?.();
    restoreCode=result?.code??(lastRestored?'restored':'no-target');
    restoreMessage=result?.message??(lastRestored?lastRestored+' source pieces restored.':'No nearby damaged source could be restored.');
    if(world&&options.repairWorld&&(lastRestored>0||restoreCode==='no-target')){
      const m=options.repairWorld(t.point,11);lastRestoredWorld=Number.isFinite(m)?Math.max(0,Math.floor(m)):0;restoredWorld+=lastRestoredWorld;
      if(lastRestoredWorld){restoreCode='restored';restoreMessage=lastRestored+' source pieces, '+lastRestoredWorld+' environmental states restored.';}
    }
    if(lastRestored>0||lastRestoredWorld>0)audible('reconstruct',t.point,t.direction);
    return lastRestored;
  }
  function advanceShots(dt:number,solids:readonly THREE.Box3[]){
    for(let i=shots.length-1;i>=0;i--){
      const s=shots[i];if(!s)continue;
      if(doomPowers?.isStasisAt(s.pos)){if(!s.stasisHeld){s.stasisHeld=true;doomPowers.recordStasisProjectile(s.pos);}continue;}
      s.stasisHeld=false;s.life-=dt;const len=s.vel.length()*dt;const dir=s.vel.clone().normalize(),mine=s.owner==='player',friendly=s.owner!=='enemy';
      const actor=mine?sentinel.group.position:player.position;
      const wall=worldHit(s.pos,dir,len,solids,world||!!s.heldCast,world&&(friendly||!!s.patrol),s.patrol),hit=s.owner==='ally'?len+1:actorHit(s.pos,dir,len,actor,mine);
      const reactiveSource=reactiveHit&&wall<hit?reactiveHit.sourceId:undefined,reactiveMaterial=reactiveHit&&wall<hit?reactiveHit.material:undefined,city=(friendly||s.patrol)&&wall<hit?cityRayHit:undefined;
      // Actual incoming orb segment crosses active barrier before the body.
      // Absorption gains reserve only from this confirmed contact, never aim/hold.
      const guard=s.owner==='enemy'?doomPowers?.shieldMode():null;
      if(guard&&doomPowers){
        const block=guardContact(player.position,player.forward,s.pos,dir,len,guard==='absorption');const distance=block?s.pos.distanceTo(block):len+1;
        if(block&&distance<=len+1e-6&&distance<=wall&&distance<=hit&&doomPowers.intercept(guard,block,dir)){
          shieldHit=.30;enemyShotInterceptions++;removeShot(i);continue;
        }
      }
      const distance=Math.min(wall,hit);
      if(distance<=len){
        const p=s.pos.clone().addScaledVector(dir,distance);removeShot(i);
        if(s.heldCast){heldHits++;if(hit<=wall||city)heldActorHits++;else heldWorldHits++;}
        const profile=s.charge;
        let released=0,redirectAffected=0;
        const amp=s.redirect?THREE.MathUtils.clamp(s.redirect/65,0,1):0;
        const rad=s.redirect?THREE.MathUtils.lerp(6,11,amp):s.owner==='ally'?3.3:profile?.radius??3.4;
        const force=s.redirect?THREE.MathUtils.lerp(45,105,amp):s.owner==='ally'?11:profile?.impulse??6.8;
        if(hit<=wall){if(mine){
          if(s.redirect||s.heldCast&&profile&&profile.progress>.3){released=blast(p,rad,force,dir);if(s.heldCast)heldReleased+=released;}
          damageEnemy(s.redirect?THREE.MathUtils.lerp(48,125,amp):profile?.damage??COMBAT.boltDamage,p,s.redirect?3.7:profile?.knock??.35);
        }else if(s.owner==='enemy'){if(world)enemyShotContacts++;const before=health;damagePlayer(s.patrolKind?({soldier:6,robot:9,mech:16,tank:16,drone:11,heavyDrone:15,gunship:19}[s.patrolKind]):11,!!s.patrol,dir,p);if(world&&health<before)enemyShotDamage++;}}
        else if(s.patrol&&city){
          enemyShotWorld++;
          options.cityDamage?.({kind:'direct',targetId:city.id,point:city.point,sourceId:s.patrol,strength:1,
             direction:cityPoint(dir),normal:city.normal,material:city.material,sequence:nextCitySequence()});
          audible('sentinelWorldImpact',p,dir);
        }else if(city){
          const sequence=nextCitySequence(),energy=s.redirect ? .65+.35*amp : s.owner==='ally' ? .55 : .5+.5*(profile?.power??0);
          redirectAffected=cityDirect(city,dir,energy,sequence);
          // A real charged/redirect contact retains its existing localized area strike.
          if(s.redirect||(profile&&profile.progress>.3)){released=blast(p,rad,force,dir);redirectAffected+=cityArea(p,rad,energy,sequence);if(s.heldCast)heldReleased+=released;}
          audible('hit',p,dir);
        }else if(friendly){
          released=s.redirect||s.owner==='ally'||profile&&profile.progress>0?blast(p,rad,force,dir):blast(p,rad,force,world?dir:undefined);
          if(s.heldCast)heldReleased+=released;
          audible('hit',p,dir);
        }else if(world){enemyShotWorld++;if(s.patrol)options.hostileWorldImpact?.(p.clone(),dir.clone(),s.patrol,s.patrolSiege);audible('sentinelWorldImpact',p,dir);}
        if(world&&friendly){
          const slot=s.redirect?4:s.owner==='ally'?7:1,e=s.redirect ? .65+.35*amp : s.owner==='ally' ? .55 : .5+.5*(profile?.power??0);
          // The same redirect has the same local radius on a wall or road.
          // The existing area query filters occluded actors. A direct city
          // hit has already shared its sequence with its area above.
          if(s.redirect&&!city){
            if(hit<=wall&&opponentEnabled)redirectAffected++;
            redirectAffected+=cityArea(p,rad,e,nextCitySequence());
          }
          if(!city||released>0)worldImpact({kind:'bolt',point:p,radius:rad,energy:e,sourceId:reactiveSource});worldCue({kind:'impact',slot,point:p,direction:dir,radius:rad,strength:force,affected:released+(s.redirect?redirectAffected:0),...(slot===1?{contact:{kind:hit<=wall||city?'actor':'world',mode:'tap',sourceId:reactiveSource,material:reactiveMaterial}}:{})});
          if(s.redirect)doomPowers?.resolveRedirect(p,released,s.redirectId,redirectAffected);if(s.owner==='ally')doomPowers?.resolveBot(p,released);
        }
        if(s.heldId!==undefined){sandboxPowers?.resolveBolt(s.heldId,p,released);doomPowers?.resolveBolt(s.heldId,p,released);}
        if(status!=='active')break;
      }else if(s.life<=0){if(s.heldCast)heldMisses++;if(s.heldId!==undefined){sandboxPowers?.resolveBolt(s.heldId,null,0);doomPowers?.resolveBolt(s.heldId,null,0);}
        if(s.redirect)doomPowers?.resolveRedirect(null,0,s.redirectId);if(s.owner==='ally')doomPowers?.resolveBot(null,0);if(world&&s.owner==='enemy')enemyShotMisses++;removeShot(i);}
      else {s.pos.addScaledVector(s.vel,dt);s.mesh.position.copy(s.pos);if(!friendly){s.mesh.rotation.x+=dt*5;s.mesh.rotation.y+=dt*4;}}
    }
  }
  function animate(dt:number){
    const t=time,p=sentinel.group.position;const step=Math.sin(gait);
    sentinel.body.position.y=Math.sin(t*2.18)*.018+Math.abs(step)*.035*speed;
    const w=phase==='windup'?clamp(1-phaseTime/windLength,0,1):0;
    const reco=phase==='recover'?clamp(phaseTime/.42,0,1):0;
    const hit=hitTime/.23;
    sentinel.body.rotation.x=-hit*.13 + (strike==='sweep'?w*.10-reco*.16:0);
    sentinel.torso.rotation.y=Math.sin(gait)*.075*speed + (strike==='sweep'?-.66*w+.54*reco:0);
    sentinel.helm.rotation.y=Math.sin(t*.91)*.07;sentinel.helm.rotation.x=-.06+w*.11;
    for(let j=0;j<2;j++){
      const side=j===0?-1:1,x=side*step*speed;
      sentinel.legs[j].rotation.x=-x*.49-.06;sentinel.knees[j].rotation.x=Math.max(0,x)*.63+.08;
      sentinel.arms[j].rotation.x=x*.29-.13-(j===1?w*(strike==='sweep'?1.95:1.37):w*.68)+reco*.42;
      sentinel.arms[j].rotation.z=side*(.12+.04*Math.sin(t*1.8)+(j===1?w*.55:0));
      sentinel.elbows[j].rotation.x=-.25-Math.max(0,-x)*.11-w*.38;
    }
    sentinel.rune.rotation.z=t*.30;sentinel.sigil.rotation.y=Math.sin(t*.73)*.18;
    sentinel.core.emissiveIntensity=1.14+Math.sin(t*3.1)*.23+hit*3+w*2;
    if(status==='victory'){
      deadTime+=dt;const v=clamp(deadTime/.72,0,1);
      sentinel.body.position.y-=v*.64;sentinel.body.rotation.x=-v*.72;sentinel.helm.rotation.x=v*.56;
      sentinel.arms[0].rotation.z=-.1-v*.53;sentinel.arms[1].rotation.z=.1+v*.58;
      sentinel.knees.forEach(k=>k.rotation.x=.15+v*.9);sentinel.core.emissiveIntensity=.12+(1-v)*2;
    }
    poseImported(dt);
    animateWard();
    // Authored mech-local port / true sweep-radius cues replace generic
    // ranged target omen only when the world presentation is available.
    omen.visible=(!world||!sentinelPresentation)&&phase==='windup'&&status==='active';
    eye.visible=omen.visible;
    if(omen.visible){
      if(strike==='sweep'){omen.position.set(p.x,.055,p.z);omen.scale.setScalar(1.3+w*1.52);}
      else{omen.position.set(target.x,.055,target.z);omen.scale.setScalar(1.27-w*.79);}
      omenM.opacity=.29+.42*w+.08*Math.cos(t*19);
      eye.position.set(p.x+Math.sin(sentinel.group.rotation.y)*.57,p.y+1.85+w*.33,p.z+Math.cos(sentinel.group.rotation.y)*.57);
      const hand=imported?.getObjectByName('handR');
      if(hand){hand.getWorldPosition(eye.position);eye.position.addScaledVector(up,.12);eye.position.addScaledVector(V(Math.sin(sentinel.group.rotation.y),0,Math.cos(sentinel.group.rotation.y)),.28);}
      eye.scale.setScalar((imported?.visible ? .38 : 1)*(.3+w*.85));eye.rotation.y=t*6;eye.rotation.z=t*2;
    }
  }
  function animateWard(){
    const absorb=doomPowers?.shieldMode()==='absorption';shield.visible=!world&&(shieldTime>0||absorb)&&health>0;
    shield.position.copy(player.position).addScaledVector(up,1.02);
    shield.scale.set(1,world?1:1.12,1).multiplyScalar((world?(absorb?1.45:1.18):1)*(1+Math.sin(time*11)*.022));
    shield.rotation.y=time*.6;shieldM.opacity=(absorb ? .13 : .065)+shieldHit*.83;shieldEdgeM.opacity=(absorb ? .23 : .32)+shieldHit*1.2;
    if(world){shieldM.color.setHex(absorb?0x184333:0x61fbb5);shieldEdgeM.color.setHex(absorb?0x38976a:0x82ffd0);}
  }
  function sim(dt:number){
    plate?.update(dt);stagger=Math.max(0,stagger-dt);
    if(world&&opponentEnabled&&!doomPowers?.channel())rivalEnergy=Math.min(100,rivalEnergy+dt*1.4);
    time+=dt;for(let i=0;i<cds.length;i++)cds[i]=Math.max(0,cds[i]-dt);
    shieldTime=Math.max(0,shieldTime-dt);shieldHit=Math.max(0,shieldHit-dt);hitTime=Math.max(0,hitTime-dt);
    playerMid.copy(player.position).addScaledVector(up,1.15);enemyMid.copy(sentinel.group.position).addScaledVector(up,1.12);
    if(status!=='active'){rift.visible=false;speed*=Math.exp(-7*dt);animate(dt);return;}
    energy=Math.min(100,energy+(sandbox?(doomPowers?.draining()||sandboxPowers?.draining()?0:world?34:20):COMBAT.energyPerSecond)*dt);animateCharge(dt);
    sandboxPowers?.update(dt);doomPowers?.update(dt);animateSandboxMarker();
    const solids=getSolids();
    if(riftTime>0){
      riftTime=Math.max(0,riftTime-dt);rift.scale.setScalar(1.8+7.5*(riftTime/.72));rift.rotation.z+=dt;
      if(riftTime<=0){
        rift.visible=false;const p=riftTarget.clone();blast(p,COMBAT.ultimateRadius,22);audible('ultimate',p);
        if(enemyMid.distanceTo(p)<COMBAT.ultimateRadius+radius)damageEnemy(COMBAT.ultimateDamage,enemyMid,8.5);
      }
    }
    if(status!=='active'){animate(dt);return;}
    if(world&&(opponentEnabled||allyEnabled)&&doomPowers?.isStasisAt(enemyMid)){
      if(!sentinelFrozen){sentinelFrozen=true;doomPowers.recordStasisActor(enemyMid);}
      // Do not advance enemy/ally AI, skeletal mixer, attack phase or body
      // position while stasis holds it. In-flight affected orbs also retain life.
      advanceShots(dt,solids);animateWard();return;
    }
    sentinelFrozen=false;
    if(world&&opponentEnabled&&restraint.advance(dt)){
      // Restraint alone owns vertical lift/fall; resume floor probing only
      // after it releases the real machine. Stasis already freezes time above.
      hostileFloor?.suspend();
      advanceShots(dt,solids);if(opponentEnabled)animate(dt);else animateWard();return;
    }
    if(sandbox&&!opponentEnabled){
      if(allyEnabled){updateAlly(dt,solids);advanceShots(dt,solids);animate(dt);if(awaken<1)robotPose(awaken);else if(allyStatus==='guarding')robotPose(1);}else{advanceShots(dt,solids);animateWard();}
      return;
    }
    const p=sentinel.group.position;
    hostileFloor?.settle(dt);
    // A player who walks directly into the actor must not be followed through.
    // Retreat during windup/recovery too, but keep promised attack timing intact.
    const oy=player.position.y-p.y,ox=p.x-player.position.x,oz=p.z-player.position.z;
    const overlap=Math.hypot(ox,oz);
    if(overlap<minSpacing&&oy<2.2&&oy>-.95){
      const dir=overlap>.001?V(ox,0,oz).multiplyScalar(1/overlap):V(-Math.sin(sentinel.group.rotation.y),0,-Math.cos(sentinel.group.rotation.y));
      const amount=Math.min(minSpacing-overlap+.025,dt*6.5);moveHostile(dir.x*amount,dir.z*amount,solids);
    }
    const dx=player.position.x-p.x,dz=player.position.z-p.z;
    const dist=Math.max(.0001,Math.hypot(dx,dz));const dy=player.position.y-p.y;
    const desiredYaw=Math.atan2(dx,dz),delta=Math.atan2(Math.sin(desiredYaw-sentinel.group.rotation.y),Math.cos(desiredYaw-sentinel.group.rotation.y));
    sentinel.group.rotation.y+=delta*(1-Math.exp(-(phase==='windup'?2.4:7)*dt));
    if(knock.lengthSq()>.0005){moveHostile(knock.x*dt,knock.z*dt,solids);knock.multiplyScalar(Math.exp(-5.5*dt));}
    attackDelay=Math.max(0,attackDelay-dt);
    let moving=0;
    if(phase==='pursue'){
      const ranged=dist>3.4||dy>1.8||dy<-.8||(world&&sequence%2===0);
      if(attackDelay<=0&&(!ranged||dist<25)&&(!world||!ranged||rivalEnergy>=10)){
        phase='windup';strike=ranged?'orb':'sweep';windLength=ranged?.91:.69;phaseTime=windLength;
        target.copy(playerMid);
        if(world)audible(ranged?'sentinelHostileWind':'sentinelSweepWind',imported?.getObjectByName('handR')?.getWorldPosition(V())??p.clone().addScaledVector(up,1.4));
      }else{
        const side=sequence%2===0?1:-1;
        const forward=dist>preferredSpacing+.12?1:dist<preferredSpacing-.16?-.65:0;
        const lateral=dist<8&&dist>minSpacing?(world?.11:.20)*side:0,v=(dist>12?3.65:2.62)*(missionLevel===2?1.10:1);
        const mx=(forward*dx-lateral*dz)/dist*v*dt,mz=(forward*dz+lateral*dx)/dist*v*dt;
        const prevX=p.x,prevZ=p.z;moveHostile(mx,mz,solids);
        // If stopped by a corner, slide across it; avoid circular steering while in range.
        if(forward>0&&Math.hypot(p.x-prevX,p.z-prevZ)<dt*.20){moveHostile(-dz/dist*side*v*dt,dx/dist*side*v*dt,solids);}
        moving=Math.min(1,Math.hypot(p.x-prevX,p.z-prevZ)/Math.max(.001,3.4*dt));
      }
    }else if(phase==='windup'){
      phaseTime-=dt;
      if(phaseTime<=0){
        if(strike==='sweep'){
          if(world)audible('sentinelSweepRelease',enemyMid);
          if(dist<3.1&&dy<1.92&&dy>-.95){
            const toP=playerMid.clone().sub(enemyMid),l=toP.length();
            if(boxHit(enemyMid,toP.normalize(),l,solids)>l-.05){
              const contact=world&&doomPowers?.shieldMode()==='barrier'?guardContact(player.position,player.forward,enemyMid,toP,l):null;
              if(!contact||!doomPowers?.intercept('barrier',contact,toP))damagePlayer(14,false,toP,playerMid);
            }
          }
        }else{
          if(world)rivalEnergy=Math.max(0,rivalEnergy-10);
          const source=p.clone().addScaledVector(up,1.76);
          const hand=imported?.getObjectByName('handR');if(hand)hand.getWorldPosition(source);
          const v=target.clone().sub(source).normalize();const reach=world?Math.max(0,Math.min(.46,worldHit(source,v,.46,solids,true)-.01)):.66;
          source.addScaledVector(v,reach);makeShot('enemy',source,v);
        }
        phase='recover';phaseTime=.49;
      }
    }else{
      phaseTime-=dt;
      if(phaseTime<=0){phase='pursue';sequence++;attackDelay=(strike==='sweep'?.94:1.55)*(missionLevel===2?.80:1);}
    }
    speed+=(moving-speed)*(1-Math.exp(-9*dt));gait+=dt*(2+speed*7);
    if(status==='active')advanceShots(dt,solids);
    animate(dt);
  }
  // Track the solver's actual moving centres. Never raycast the held body
  // against itself or damage a target just because it was under the reticle.
  const launched:{position:THREE.Vector3;last:THREE.Vector3;life:number;power:number}[]=[];
  function thrownHits(dt:number){
    for(let i=launched.length-1;i>=0;i--){
      const shot=launched[i],from=shot.last,d=shot.position.clone().sub(from),len=d.length();
      shot.life-=dt;
      if(shot.life<=0||len>6){launched.splice(i,1);continue}
      if(len<.0001)continue;
      if(len<dt*3){launched.splice(i,1);continue}
      d.divideScalar(len);
      const wall=player.raycastWorld?.(from,d,len,true)??len+1;
      const enemy=actorHit(from,d,len,sentinel.group.position,true);
      const city=options.mission?undefined:options.cityRaycast?.(from,d,len);
      const distance=Math.min(wall,enemy,city?.distance??Infinity);
      if(distance<=len){
        launched.splice(i,1);
        const point=from.clone().addScaledVector(d,distance);
        if(city&&city.distance<=distance+.001)cityDirect(city,d,shot.power);
        else if(enemy<=distance)damageEnemy(shot.power*48,point,shot.power*5);
        else cityArea(point.clone().addScaledVector(d,-.12),1.75,shot.power*.58);
        audible('hit',point,d);
        worldCue({kind:'impact',slot:3,point,direction:d,radius:1.1,strength:18,affected:1});
      }else from.copy(shot.position);
    }
  }
  function update(dt:number){
    if(disposed||!importedReady||!Number.isFinite(dt)||dt<=0)return;
    if(launched.length&&status==='active')thrownHits(Math.min(dt,.12));
    let remaining=Math.min(dt,.12);
    while(remaining>1e-7){const h=Math.min(remaining,1/60);sim(h);remaining-=h;}
    refreshSentinelPresentation(Math.min(dt,.12));
  }
  function dispose(){
    if(disposed)return;disposed=true;cancelSandboxCast();cancelCharge();
    while(shots.length)removeShot(shots.length-1);
    sentinelPresentation?.dispose();plate?.dispose();root.removeFromParent();sentinel.dispose();
    mixer?.stopAllAction();if(imported)dropImported(imported);
    [boltG,orbG,shieldG,shieldEdgeG,ringG,eyeG,boltM,orbM,shieldM,shieldEdgeM,omenM,riftM,eyeM].forEach(x=>x.dispose());
    chargeCoreMat?.dispose();chargeHaloMat?.dispose();
    markerG?.dispose();markerM?.dispose();
  }
  // Camera-only conservative yaw-aware body box. No expensive skin traversal on each frame.
  const cameraBox = new THREE.Box3();
  function getCameraColliders(): THREE.Box3[] {
    if(disposed||(!opponentEnabled&&!allyEnabled)||enemyHealth<=0||!importedReady||(useImportedEnemy&&!imported?.visible))return [];
    const p=sentinel.group.position,yaw=sentinel.group.rotation.y;
    const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw)),x=.95*c+.66*s,z=.95*s+.66*c;
    cameraBox.min.set(p.x-x,p.y+.02,p.z-z);
    cameraBox.max.set(p.x+x,p.y+2.5,p.z+z);
    return [cameraBox];
  }
  const spendEnergy=(cost:number)=>{
    if(!Number.isFinite(cost)||cost<0)return false;if(freecast)return true;if(energy+1e-6<cost)return false;energy=Math.max(0,energy-cost);return true;
  };
  const boltControl={begin:beginCharge,release:releaseCharge,cancel:()=>cancelCharge(),state:getChargeState,cooldown:()=>cds[0]};
  if(world)doomPowers=createDoomPowers({freecast,siphon,burst,banish,armorReady:()=>plate!.ready(),detach:()=>plate!.detach(),recall:()=>plate!.recall(),look:()=>player.forward,energy:()=>energy,spend:spendEnergy,gain:n=>{energy=Math.min(100,energy+Math.max(0,n));},bolt:boltControl,
    acquire:acquireSandboxTarget,ground:groundStep,clipGrip:(p,d,n)=>player.raycastWorld?.(p,d,n,true),prepare:id=>player.prepareCast?.(id),
    releasePose:id=>{
      // Chain different existing safe upper-body profiles for reach/draw,
      // brace/dock and cross/open. Never replace the authored gait layer.
      const key=id;
      if(player.releaseCast)player.releaseCast(key);else player.cast(key);
    },cancelPose:()=>player.cancelCast?.(),
    bindMachine,assistThrow,releaseMachine:(d,directed)=>{restraint.release(d,directed);options.air?.()?.release(d,directed)}, 
    blast:sandboxBlast,applyWorldField:options.applyWorldField?(point,dir,mode,radius,power,dt)=>{
      const result=options.applyWorldField!(point,dir,mode,radius,power,dt,mode==='throw'?throwPoint:undefined);
      if(mode==='throw'){
        launched.length=0;
        for(const b of options.fieldBodies?.()??[])if(b.mode==='outgoing'){
          launched.push({position:b.position,last:b.position.clone(),life:1.35,power:clamp(.42+b.half.length()*.30,.45,1)});
        }
      }
      return result;
    }:undefined,releaseWorldField:options.releaseWorldField,deformGround:options.deformGround,worldImpact,cue:worldCue,
    ward:setWard,emit:audible,self:out=>castAnchor(out),feet:out=>out.copy(player.position),redirect:redirectEnergy,waveActors:worldWaveActors,command:commandSentinel,
    opponentEnabled:()=>opponentEnabled,ally:()=>{
      const air=options.air?.(),count=(air?.squadSize()??0)+Number(allyEnabled);
      return {enabled:count>0,status:count?'Squad '+count+(air?.locked()?' � Target locked':' � '+(allyEnabled?allyStatus:'Following')):allyStatus,position:allyEnabled?sentinel.group.position.toArray():null};
    }});
  else if(sandbox)sandboxPowers=createSandboxPowers({energy:()=>energy,spend:spendEnergy,bolt:boltControl,
    acquire:acquireSandboxTarget,prepare:()=>player.prepareCast?.(),releasePose:()=>{if(player.releaseCast)player.releaseCast();else player.cast();},cancelPose:()=>player.cancelCast?.(),
    blast:sandboxBlast,applyField:options.applyField,ward:setWard,emit:audible,self:out=>castAnchor(out),opponentEnabled:()=>opponentEnabled});
  reset();
  return {update,trigger,beginCharge,releaseCharge,cancelCharge,getChargeState,reset,getCameraColliders,enemyReady,enemyLoaded:()=>importedReady,getState:()=>({health,enemyHealth,energy,cooldowns:[...cds],status}),dispose,
    launchSquad:(p:THREE.Vector3,d:THREE.Vector3)=>{
      if(status==='active'&&shots.length<80){makeShot('ally',p,d);doomPowers?.recordBotShot();}
    },
    launchPatrol:(id:string,p:THREE.Vector3,d:THREE.Vector3,heavy=false,kind?:EncounterClass)=>{
      if(options.air&&status==='active'&&shots.length<80)makeShot('enemy',p,d,undefined,false,undefined,id,heavy,kind);
    },
    // A fictional ground pulse only reaches an occupied, connected ground
    // position. Airborne players evade it; physical barriers may intercept.
    patrolStomp:(point:THREE.Vector3,radius:number,strength:number)=>{
      if(!options.air||status!=='active'||player.grounded?.()!==true||player.flying?.()===true||!Number.isFinite(radius+strength)||radius<=0||strength<=0)return false;
      const feet=player.position,dist=Math.hypot(feet.x-point.x,feet.z-point.z);
      if(dist>radius||Math.abs(feet.y-point.y)>1.8)return false;
      const from=point.clone().addScaledVector(up,.45),to=feet.clone().addScaledVector(up,.65),dir=to.clone().sub(from),len=dir.length();
      if(len<.1)dir.copy(player.forward).negate();else dir.divideScalar(len);
      const obstruction=player.raycastWorld?.(from,dir,Math.max(0,len-.18));
      if(obstruction!==undefined&&obstruction<len-.22)return false;
      const guard=doomPowers?.shieldMode(),block=guard?guardContact(feet,player.forward,from,dir,len,guard==='absorption'):null;
      if(guard&&block&&doomPowers?.intercept(guard,block,dir)){shieldHit=.30;enemyShotInterceptions++;return true}
      const before=health;damagePlayer(Math.round((8+12*Math.min(1,strength))*(1-.48*dist/radius)),true,dir,to);
      if(health<before){enemyShotContacts++;enemyShotDamage++;return true}return false
    },
    stasisAt:(p:THREE.Vector3)=>!!doomPowers?.isStasisAt(p),
    patrolHealth:()=>health,patrolActive:()=>status==='active',
    clearPatrolShots:()=>{for(let i=shots.length-1;i>=0;i--)if(shots[i].patrol)removeShot(i)},
    recoverPatrol:()=>{
      if(!options.air||status!=='defeat')return false;
      if(!allyEnabled)setOpponent(false);
      health=energy=100;status='active';return true;
    },
    toggleThrow:()=>doomPowers?.toggleThrow(),adjustGrip:(delta:number)=>doomPowers?.adjustGrip(delta),
    machineBounds:()=>world&&importedReady&&sentinel.group.visible?machineBounds():undefined,
    arcaneFrame:()=>({beam,sentinelIncident:sentinelPresentation?.incident(),restraint:restraint.frame(),frozenMachine:sentinelFrozen?sentinel.group.position:undefined,guard:doomPowers?.shieldMode()==='barrier',armor:plate?.position,armorRecallStatus:plate?.recallStatus(),detached:!plate?.ready(),docking:plate?.returning(),channel:doomPowers?.channel(),machine:allyEnabled&&awaken<1?sentinel.group.position:undefined,machineSockets:allyEnabled&&awaken<1?machineSockets():undefined,rise:awaken,feet:player.position,forward:player.forward,shots,swarm:doomPowers?.swarm()??[]}),
    selectSandboxPower:(slot:number)=>(doomPowers??sandboxPowers)?.select(slot)??false,
    beginSandboxCast:()=>!disposed&&importedReady&&status==='active'&&((doomPowers??sandboxPowers)?.begin()??false),
    releaseSandboxCast:()=>!disposed&&((doomPowers??sandboxPowers)?.release()??false),cancelSandboxCast,getSandboxState,restoreSandboxNearby,
    toggleSandboxOpponent:()=>sandbox&&!options.mission?setOpponent(!opponentEnabled):false,
    missionGround,missionDeploy,missionRetire
  };
}






