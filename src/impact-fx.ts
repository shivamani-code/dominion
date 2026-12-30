import {localAir} from './harbour/air-reaction.ts';
import {harbourPresentation} from './harbour/presentation.ts';
import {closeDetail} from './harbour/closeup.ts';
import {impactDetail} from './harbour/impact-detail.ts';
import * as T from 'three';
import {createCinematicResidue,type HarbourResidue} from './cinematic-residue.ts';
import type {DynamicSourceDebris} from './source-collision.ts';
import type {EnemyAudioClass} from './sound.ts';

export type ImpactMaterial = 'concrete' | 'glass' | 'metal' | 'wood' | 'soil' | 'unknown';
export type ImpactQuality = 'low' | 'medium' | 'high';
type CityDamagePoint={x:number;y:number;z:number};
/** Presentation-only view of the actual accepted game actor damage transition.
 * The combat/city state owner validates the hit, LOS, amount and change. Never
 * call this from a power cue, nearby panic alert, or an unconfirmed aim ray. */
export type CityDamageVisualCue={
  id:string;actor:'pedestrian'|'vehicle';state:'hit'|'stagger'|'knockdown'|'defeated'|'damaged'|'disabled';
  previousState:string;hp:number;damage:number;point:CityDamagePoint;strength:number;
  kind:'direct'|'area'|'debris';sequence:string;sourceId?:string;direction?:CityDamagePoint;
  normal?:CityDamagePoint;material?:string;
};

/** The destruction solver is the sole source of these events. Passing an
 * ability cast or speculative hit to this interface would misrepresent damage. */
export interface DestructionImpact {
  position:T.Vector3;
  normal:T.Vector3;
  material:ImpactMaterial;
  /** Solver-normalized strength in [0,1], not a force in newtons. */
  energy:number;
  kind:'release'|'contact';
  /** Approximate source body's characteristic size in game-world metres. */
  size:number;
  /** True only for clipped/split source mesh pieces, not a whole moving prop. */
  fractured?:boolean;
  /** Confirmed/credible ground-plane contact, not just a radial attack. */
  groundedContact?:boolean;
  /** Actual stable source identity and gameplay cuboid mass proxy (not kg). Surface mix is measured original non-decorative triangle area. */
  source?:{id:string;actor?:number;cause?:'direct'|'lost-support'|'field'|'impact';proxyMass:number;structural:boolean;releaseSpeed?:number;materialMix?:Readonly<Partial<Record<ImpactMaterial,number>>>};
  /** Actual solver contact strength, not physical newtons; speed is post-solve. */
  contact?:{force:number;speed:number;grounded:boolean;phase?:'impact'|'settling';againstSourceId?:string;groundSource?:'authored'|'fallback'};
}

type Capacity={dust:number;fragments:number;marks:number;mult:number};
type DustPhase='release'|'ground'|'contact';
const PHASES=['release','ground','contact'] as const;
// The source producer owns these optional additions. Older adapters and
// legacy fixtures remain compatible. Visuals never create source/contact data.
type PhysicalImpact=DestructionImpact&{source?:{id:string;actor?:number;cause?:'direct'|'lost-support'|'field'|'impact';proxyMass:number;structural?:boolean;releaseSpeed?:number;materialMix?:Readonly<Partial<Record<ImpactMaterial,number>>>};contact?:{force:number;speed:number;grounded:boolean;phase?:'impact'|'settling';againstSourceId?:string;groundSource?:'authored'|'fallback'}};
const MODES:Record<ImpactQuality,Capacity>={
  low:{dust:48,fragments:42,marks:4,mult:.58},
  medium:{dust:78,fragments:68,marks:7,mult:.8},
  high:{dust:112,fragments:104,marks:10,mult:1}
};
const REDUCED:Capacity={dust:24,fragments:18,marks:3,mult:.34};
const KEYS=['concrete','glass','metal','wood','soil','unknown'] as const;
const palette:Record<ImpactMaterial,{dust:readonly number[];chips:readonly number[];density:number;grit:number;shine:boolean}>={
  concrete:{dust:[0xa59b8e,0x8c8176,0xbfb5a6,0xa69d90],chips:[0xa9a49b,0x6a6862,0x918c81],density:1.08,grit:1,shine:false},
  soil:{dust:[0x9e8061,0x705c48,0xb0997c],chips:[0x78604a,0x9f886c,0x675443],density:1.08,grit:.65,shine:false},
  wood:{dust:[0xa38b70,0x89745e,0xb0a08b],chips:[0x976a3e,0x9d7c59,0x6c4930],density:.63,grit:.7,shine:false},
  metal:{dust:[0x898782,0xa3a4a1,0x747777],chips:[0x8b9293,0x505955,0xb1b3ac],density:.26,grit:.26,shine:true},
  glass:{dust:[0xb1b9b6,0x9caaa8,0xbec7c2],chips:[0xabc9c8,0x89b4b6,0xd4e0da],density:.25,grit:.9,shine:true},
  unknown:{dust:[0xa69d90,0x8e8880,0xb9afa0],chips:[0x89857a],density:.64,grit:0,shine:false}
};
const finiteVector=(v:T.Vector3|undefined)=>!!v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const clamp=T.MathUtils.clamp;
const roadDust=[0x8d857b,0xa49a88,0xaca39a,0x77736a] as const;
// Reserve separate release/ground/contact capacity so settling chatter or a
// cascade cannot starve a genuine ground impact. The total existing budget
// is unchanged, including reduced-motion presets.
const poolSizes=new WeakMap<Capacity,{dust:number[],grit:number[]}>();
function sizes(c:Capacity){
 let item=poolSizes.get(c);
 if(!item){
  const dust=Math.floor(c.dust*.43),mineral=Math.floor(c.fragments*.76);
  item={dust:[dust,dust,c.dust-2*dust],grit:[mineral,c.fragments-mineral]};
  poolSizes.set(c,item)
 }
 return item
}
const partition=(c:Capacity)=>sizes(c).dust;
const gritPartition=(c:Capacity)=>sizes(c).grit;

/** Small original irregular soft opacity texture. No external image, hard
 * white disk or glowing sprite. Four-opacity buckets avoid custom shaders
 * and run identically under Three's WebGPU and conventional WebGL renderers. */
function dustTexture(){
  const n=96,rgba=new Uint8Array(n*n*4);
  function hash(x:number,y:number){
    let z=(Math.imul(x,0x85ebca6b)^Math.imul(y,0xc2b2ae35)^0x1ecf8247)>>>0;
    z=Math.imul(z^(z>>>16),0x7feb352d)>>>0;
    return ((z^(z>>>15))>>>0)/4294967295;
  }
  function noise(x:number,y:number){
    const i=Math.floor(x),j=Math.floor(y);
    let a=x-i,b=y-j;a=a*a*(3-2*a);b=b*b*(3-2*b);
    return T.MathUtils.lerp(T.MathUtils.lerp(hash(i,j),hash(i+1,j),a),T.MathUtils.lerp(hash(i,j+1),hash(i+1,j+1),a),b);
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=(x+.5)*2/n-1,v=(y+.5)*2/n-1,
      wx=u+.16*(noise(x*.065,y*.065)-.5),wy=v+.18*(noise(x*.065+13,y*.065+7)-.5),
      r=Math.hypot(wx,wy),rag=.072*(noise(x*.19,y*.19)-.5);
    const fade=clamp((.98+rag-r)/.42,0,1);
    const clouds=.50*Math.exp(-((u+.20)**2+(v-.10)**2)*3.6)
      +.38*Math.exp(-((u-.28)**2+(v+.26)**2)*6)
      +.36*Math.exp(-((u-.24)**2+(v-.23)**2)*5.2)
      +.18*Math.exp(-((u+.38)**2+(v+.28)**2)*9.1);
    const detail=.37+.56*noise(x*.073,y*.073)+.21*noise(x*.25,y*.25)+.08*noise(x*.51,y*.51);
    const i=(x+y*n)*4;
    const fiber=.80+.20*noise(x*.08+21,y*.08+9),tone=Math.round(220+35*fiber);
    rgba[i]=rgba[i+1]=rgba[i+2]=tone;
    rgba[i+3]=Math.round(clamp(clouds*fade*fade*detail,0,1)*242);
  }
  const texture=new T.DataTexture(rgba,n,n,T.RGBAFormat);
  texture.name='Original 96px irregular mineral dust and pressure cloud atlas';texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}
type MovingParticle={
  age:number;life:number;x:number;y:number;z:number;vx:number;vy:number;vz:number;
  size:number;shape:number;spin:number;angle:number;color:number;energy:number;
  phase:DustPhase;material:ImpactMaterial;sourceSize:number;ox:number;oy:number;oz:number;floorY:number|null;opacity:number;falling:boolean;cityActor:string|null;
};
type Fragment=MovingParticle&{rx:number;ry:number;rz:number;shiny:boolean;bounces:number;depth:number;citySpark:boolean};
type Mark={tile?:number;age:number;life:number;x:number;y:number;z:number;radius:number;angle:number;color:number};
const particle=():MovingParticle=>({age:0,life:0,x:0,y:0,z:0,vx:0,vy:0,vz:0,size:0,shape:1,spin:0,angle:0,color:0,energy:0,phase:'contact',material:'unknown',sourceSize:1,ox:0,oy:0,oz:0,floorY:null,opacity:1,falling:false,cityActor:null});

/** Bounded cosmetic residue. Actual source pieces remain exclusively under
 * imported-destruction.ts. No authored geometry/physics is changed here. */
export function createImpactFX(scene:T.Scene,options:{quality?:ImpactQuality;groundY?:number;reducedMotion?:boolean;harbour?:HarbourResidue}={}){
  let quality=options.quality??'high';
  const reduced=options.reducedMotion??(typeof window!=='undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const capacity=()=>reduced?REDUCED:MODES[quality];
  const ground=Number.isFinite(options.groundY)?options.groundY!:0;
  const root=new T.Group();root.name='Physical impact residue / cosmetic';scene.add(root);
  const texture=dustTexture(),card=new T.PlaneGeometry(1,1),chipGeo=new T.IcosahedronGeometry(.5,0);
  const air=options.harbour&&harbourPresentation?localAir(scene):undefined;
  const cinema=createCinematicResidue(root,texture,quality,reduced,options.harbour,air);
  const floorCard=card.clone();floorCard.rotateX(-Math.PI/2);
  const opacity=[.065,.135,.225,.35];
  const dustMats=opacity.map(opacity=>new T.MeshBasicMaterial({
    map:texture,color:0xffffff,opacity,transparent:true,depthWrite:false,depthTest:true,side:T.FrontSide
  }));
  const fragmentMats=[
    new T.MeshStandardMaterial({color:0xffffff,roughness:.88,metalness:.04}),
    new T.MeshStandardMaterial({color:0xffffff,roughness:.31,metalness:.32})
  ];
  const markMat=new T.MeshBasicMaterial({
    map:texture,color:0xffffff,transparent:true,opacity:.18,depthWrite:false,depthTest:true,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
  });
  const scratch=new T.Object3D(),color=new T.Color(),normal=new T.Vector3(),worldUp=new T.Vector3(0,1,0);
  const cameraPose=new T.Quaternion(),roll=new T.Quaternion(),localZ=new T.Vector3(0,0,1);
  const cameraPosition=new T.Vector3(),distanceScratch=new T.Vector3(),cityVelocity=new T.Vector3(),cityPoint=new T.Vector3(),cityNormal=new T.Vector3();
  root.position.set(0,0,0);
  function instanced(geometry:T.BufferGeometry,material:T.Material,max:number,name:string,order=0){
    const mesh=new T.InstancedMesh(geometry,material,max);
    mesh.name=name;mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=order;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // Initialize instanceColor before either renderer builds a pipeline.
    mesh.setColorAt(0,new T.Color(0xffffff));
    mesh.instanceColor!.setUsage(T.DynamicDrawUsage);root.add(mesh);return mesh;
  }
  const dustMeshes=dustMats.map((m,i)=>instanced(card,m,MODES.high.dust,'Soft non-emissive dust / opacity '+i,20+i));
  const fragmentMeshes=fragmentMats.map((m,i)=>instanced(chipGeo,m,MODES.high.fragments,i?'Reflective micro residue':'Mineral/wood micro residue'));
  const markMesh=instanced(floorCard,markMat,MODES.high.marks,'Transient confirmed ground dust scuff',8);
  const detail=closeDetail&&options.harbour?impactDetail(root,floorCard,markMat,MODES.high.marks):null;
  const glassLimit=()=>detail?.cap(quality,reduced||!!options.harbour?.gentle())??0;
  const allMeshes=[...dustMeshes,...fragmentMeshes,markMesh];
  const dust=Array.from({length:MODES.high.dust},particle);
  const fragments:Fragment[]=Array.from({length:MODES.high.fragments},()=>({...particle(),rx:0,ry:0,rz:0,shiny:false,bounces:0,depth:.61,citySpark:false}));
  const marks:Mark[]=Array.from({length:MODES.high.marks},()=>({age:0,life:0,x:0,y:0,z:0,radius:0,angle:0,color:0}));
  const dustCursors=[0,0,0],fragmentCursors=[0,0];let markCursor=0,seenCamera=false,disposed=false;
  let clock=0,coalesced=0,quietContacts=0,groundPressureEvents=0,authoredGroundPressureEvents=0,fallbackGroundPressureEvents=0,fractureCloudEvents=0,mixedMineralCloudEvents=0,groundRadiusPeak=0,fractureWidthPeak=0,groundLiftPeak=0;
  const emittedDustByPhase:Record<DustPhase,number>={release:0,ground:0,contact:0};
  const emittedGrit:Record<ImpactMaterial,number>={concrete:0,glass:0,metal:0,wood:0,soil:0,unknown:0};
  const recent=new Map<string,{t:number;x:number;y:number;z:number;e:number}>();
  let events=0,releaseEvents=0,contactEvents=0,skipped=0;
  const materialCounts:Record<ImpactMaterial,number>={concrete:0,glass:0,metal:0,wood:0,soil:0,unknown:0};
  // The actor pool shares the existing contact-dust/reflective-residue budget
  // and the same three.js instanced meshes. No persistent light, render pass,
  // gameplay impulse, source-break event, or invented damage is sent back.
  const cityRecent=new Map<string,number>(),cityLastByActor=new Map<string,number>(),cityDisabled=new Set<string>();
  const enemyRecent=new Map<string,number>(),enemyDefeated=new Set<string>(),enemyArrivals=new Set<string>();let lastArrivalDust=-10;
  const enemyCounts=()=>({accepted:0,duplicates:0,dropped:0,dust:0,sparks:0,steps:0,hits:0,defeats:0,crashes:0,arrivals:0,groundArrivals:0,airArrivals:0,arrivalDust:0,arrivalCoalesced:0,archetypes:{soldier:0,robot:0,mech:0,tank:0,drone:0,heavyDrone:0,gunship:0}});
  let enemy=enemyCounts();
  const cityCounts=()=>({accepted:0,invalid:0,duplicates:0,coalesced:0,rangeSkipped:0,capacitySkipped:0,vehicleContact:0,vehicleDisabled:0,pedestrianContact:0,createdDust:0,createdSparks:0});
  let city=cityCounts(),cityLast:{id:string;actor:CityDamageVisualCue['actor'];state:CityDamageVisualCue['state'];sequence:string;sourceId?:string;point:CityDamagePoint;dust:number;sparks:number}|null=null;
  let citySeed=0x71cf3a21;
  const cityRandom=()=>{citySeed=(Math.imul(1664525,citySeed)+1013904223)>>>0;return citySeed/4294967296;};
  const cityFinite=(p:CityDamagePoint|undefined)=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
  function cityRemember(m:Map<string,number>,key:string,max:number){
    m.delete(key);m.set(key,clock);if(m.size>max){const k=m.keys().next().value;if(k!==undefined)m.delete(k);}
  }
  let rng=0x413a19d7;
  const random=()=>{rng=(Math.imul(1664525,rng)+1013904223)>>>0;return rng/4294967296;};
  let dustCredits=partition(capacity()).map(n=>n*.88),fragmentCredits=gritPartition(capacity()).map(n=>n*.8);
  function pick<TParticle extends {age:number;life:number}>(arr:TParticle[],max:number,cursor:number):number{
    for(let k=0;k<max;k++){const next=(cursor+k)%max;if(arr[next].age>=arr[next].life)return next;}
    return -1; // Never recycle visible particles mid-motion under a mass release.
  }
  function pickDust(caps:number[],pool:number){
    const max=caps[pool],base=pool===0?0:pool===1?caps[0]:caps[0]+caps[1];
    for(let k=0;k<max;k++){const local=(dustCursors[pool]+k)%max,i=base+local;if(dust[i].age>=dust[i].life){dustCursors[pool]=local+1;return i;}}
    return -1;
  }
  function pickGrit(caps:number[],pool:number){
    const max=caps[pool],base=pool===0?0:caps[0];
    for(let k=0;k<max;k++){const local=(fragmentCursors[pool]+k)%max,i=base+local;if(fragments[i].age>=fragments[i].life){fragmentCursors[pool]=local+1;return i;}}
    return -1;
  }
  function tint(choices:readonly number[]){return choices[Math.floor(random()*choices.length)]}
  function countFor(whole:number,multiply:number){return Math.max(0,Math.round(whole*multiply))}
  function setQuality(q:ImpactQuality){
    quality=q;cinema.setQuality(q);
    const c=capacity(),caps=partition(c);for(let i=0;i<3;i++)dustCredits[i]=Math.min(dustCredits[i],caps[i]*.88);const grit=gritPartition(c);for(let i=0;i<2;i++)fragmentCredits[i]=Math.min(fragmentCredits[i],grit[i]*.8);
    // The next update only touches the selected budget. Expire higher slots
    // immediately so raising quality cannot resurrect old damage particles.
    for(let i=c.dust;i<dust.length;i++)dust[i].age=dust[i].life;
    for(let i=c.fragments;i<fragments.length;i++)fragments[i].age=fragments[i].life;
    for(let i=c.marks;i<marks.length;i++)marks[i].age=marks[i].life;
  }
  function emit(event:DestructionImpact){
    if(disposed||!event||!finiteVector(event.position)||!Number.isFinite(event.energy)||
      (event.kind!=='release'&&event.kind!=='contact'))return;
    const e=clamp(event.energy,0,1),meta=event as PhysicalImpact;
    const material=KEYS.includes(event.material)?event.material:'unknown',isContact=event.kind==='contact';
    events++;materialCounts[material]++;
    if(isContact)contactEvents++;else releaseEvents++;
    const distance=seenCamera?cameraPosition.distanceTo(event.position):0;
    cinema.emit(event);
    if(e<.02||distance>75){skipped++;return;}
    const c=capacity(),caps=partition(c),gritCaps=gritPartition(c),paint=palette[material],p=event.position;
    const physical=clamp(Number.isFinite(event.size)?event.size:.5,.12,10),
      mass=Number.isFinite(meta.source?.proxyMass)?clamp(Math.log1p(Math.max(0,meta.source!.proxyMass))/Math.log(22),0,1):0,
      scale=clamp(Math.sqrt(physical)*(.99+.12*mass),.42,2.20);
    const motion=Number.isFinite(meta.contact?.speed)?Math.max(0,meta.contact!.speed):null;
    const normalValid=finiteVector(event.normal)&&event.normal.lengthSq()>.00001;
    if(normalValid)normal.copy(event.normal).normalize();else normal.copy(worldUp);
    // Ground pressure only at the solver-confirmed contact, never on a
    // release, an aimed beam endpoint, or an unsupported airborne particle.
    const grounded=isContact&&event.groundedContact===true&&normalValid&&normal.y>.78&&meta.contact?.grounded!==false;
    const phase:DustPhase=isContact?(grounded?'ground':'contact'):'release',pool=phase==='release'?0:phase==='ground'?1:2;
    const fracture=event.fractured===true,mineral=material==='concrete'||material==='soil',
      mix=meta.source?.materialMix,measure=(n:number|undefined)=>Number.isFinite(n)?clamp(n!,0,1):0,
      // Measured original non-decorative triangle area, never material names
      // guessed by visuals. A substantial actual mortar/concrete fraction
      // may form a neutral plume on an otherwise glass/metal-dominant cell.
      mineralMix=clamp(measure(mix?.concrete)+measure(mix?.soil),0,1),mixedMineral=fracture&&!!meta.source?.structural&&!mineral&&mineralMix>=.34,
      dustyMineral=mineral||mixedMineral,dustPaint=mixedMineral?palette.concrete:paint,
      dustDensity=mixedMineral?(.52+.48*mineralMix)*dustPaint.density:paint.density,
      falling=!isContact&&meta.source?.cause==='lost-support';
    // Actual reported phase/speed when available. Quiet continuing contacts
    // are not new fracture events. All solver event counts remain recorded.
    if(isContact&&(meta.contact?.phase==='settling'&&(motion??0)<.65&&e<.28||motion!==null&&motion<.15&&e<.18||grounded&&e<.065&&(motion??0)<.65)){
      quietContacts++;skipped++;return;
    }
    if(isContact){
      const cell=Math.floor(p.x*1.6)+','+Math.floor(p.y*1.6)+','+Math.floor(p.z*1.6);
      const id=meta.source?.id,tag=(grounded?'g:':'c:')+(id?'source:'+id:'cell:'+material+':'+cell);
      const prev=recent.get(tag),window=grounded?.24:.20;
      if(prev&&(clock-prev.t<window||meta.contact?.phase==='settling')&&Math.hypot(p.x-prev.x,p.y-prev.y,p.z-prev.z)<.86&&e<prev.e+.23){
        coalesced++;skipped++;return;
      }
      recent.delete(tag);recent.set(tag,{t:clock,x:p.x,y:p.y,z:p.z,e});
      if(recent.size>192){const key=recent.keys().next().value;if(key!==undefined)recent.delete(key);}
    }
    const rangeDetail=distance<=24?1:distance<=46?.70:.44,mult=c.mult*rangeDetail,
      sourceSpeed=Number.isFinite(meta.source?.releaseSpeed)?clamp(meta.source!.releaseSpeed!/9,0,1):e,
      largeMineral=!isContact&&dustyMineral&&(fracture||physical>2),
      dustCount=grounded?countFor(clamp((3.8+3.1*scale+4.1*e)*(dustyMineral?1.10:.84),3,16),mult):
        !isContact?countFor(clamp((3.1+3.4*scale+3.2*e)*dustDensity*(largeMineral?1.10:1),1,16),mult):
        countFor(clamp((2.3+2.2*scale+3.4*e)*dustDensity,1,9),mult);
    // Fewer, larger source-local lobes per event make a support cascade
    // geographically readable instead of spending the pool on one chip.
    const perEventLimit=grounded||dustyMineral?6:4;
    const count=Math.min(perEventLimit,Math.max(dustCount,grounded&&e>.18?1:!isContact&&dustyMineral?2:0));
    let created=0,dustCreated=0;
    if(detail&&distance<53&&material==='glass'&&normalValid&&meta.source?.cause!=='field'&&e>.14&&
       (isContact?meta.contact?.phase!=='settling'&&(motion??0)>.45&&(meta.contact?.force??0)>40:fracture)){
      created+=detail.burst(p,normal,scale,e,grounded&&meta.contact?.groundSource==='authored'?p.y:null,glassLimit());
    }
    for(let i=0;i<count&&dustCredits[pool]>=1;i++){
      const slot=pickDust(caps,pool);if(slot<0)break;
      dustCredits[pool]--;created++;dustCreated++;emittedDustByPhase[phase]++;
      const d=dust[slot],a=random()*Math.PI*2,r=(.04+random()*(grounded?.24:.19))*scale,
        drift=grounded?(1.08+2.05*e+.34*scale)*(.54+random()*.46):
          (.29+random()*.93)*(e*.48+.52)*Math.min(scale,1.6);
      d.age=0;d.phase=phase;d.material=material;d.sourceSize=scale;d.falling=falling;d.cityActor=null;
      d.ox=p.x;d.oy=p.y;d.oz=p.z;d.floorY=grounded?p.y:null;
      const releaseLife=dustyMineral?1.36+random()*.79+.11*scale:material==='wood'?.88+random()*.63:.60+random()*.49;
      d.life=grounded?1.77+random()*.88+.13*scale:isContact?.58+random()*.57:releaseLife;
      if(reduced)d.life*=.77;
      d.x=p.x+Math.cos(a)*r+(grounded?0:normal.x*.075*scale);
      d.z=p.z+Math.sin(a)*r+(grounded?0:normal.z*.075*scale);
      d.y=p.y+(grounded?.055+random()*.095:falling?.025+random()*.070*scale:.025+normal.y*.075*scale+random()*.095*scale);
      d.vx=Math.cos(a)*drift+(grounded?0:normal.x*(.17+sourceSpeed*.94));
      d.vz=Math.sin(a)*drift+(grounded?0:normal.z*(.17+sourceSpeed*.94));
      d.vy=grounded?.11+random()*.22+e*.19:falling?-.26-random()*.52*scale:.15+random()*.29+Math.max(0,normal.y)*.16+e*.24;
      d.size=grounded?(.39+random()*.48)*scale:largeMineral?(.42+random()*.50)*scale:
        dustyMineral?(.26+random()*.31)*scale:material==='wood'?(.22+random()*.30)*scale:(.12+random()*.19)*scale;
      if(isContact&&!grounded)d.size*=.74;
      d.shape=grounded?.31+random()*.23:largeMineral?.68+random()*.36:.60+random()*.28;
      d.angle=random()*Math.PI*2;d.spin=(random()-.5)*(grounded?.38:.76);
      d.color=tint(grounded&&!dustyMineral?roadDust:dustPaint.dust);d.energy=e;
      d.opacity=grounded?.94:largeMineral?.98:isContact?.72:material==='glass'||material==='metal'?.52:.84;
    }
    if(dustCreated&&grounded){groundPressureEvents++;if(meta.contact?.groundSource==='authored')authoredGroundPressureEvents++;else if(meta.contact?.groundSource==='fallback')fallbackGroundPressureEvents++;}
    if(dustCreated&&largeMineral){fractureCloudEvents++;if(mixedMineral)mixedMineralCloudEvents++;}
    // Micro residue only. Whole glass, wood and metal models never spawn
    // invented chips; clipped glass and metal get tiny slivers rather than
    // extra opaque blocks. Actual solids stay with the physics owner.
    const permitted=fracture||mineral;
    const gritCount=permitted?countFor((fracture?8.5:4.0)*paint.grit*Math.sqrt(e)*mult*(grounded?.82:1),1):0;
    const gritPool=paint.shine?1:0;
    for(let i=0;i<gritCount&&fragmentCredits[gritPool]>=1;i++){
      const slot=pickGrit(gritCaps,gritPool);if(slot<0)break;
      fragmentCredits[gritPool]--;created++;emittedGrit[material]++;
      const f=fragments[slot],a=random()*Math.PI*2,k=(.47+random()*.53)*(e*.7+.3)*(fracture?4.10:2.15);
      f.age=0;f.life=(.54+random()*.73)*(material==='glass'||material==='metal'?.80:1);f.cityActor=null;f.citySpark=false;
      f.phase=phase;f.material=material;f.floorY=grounded?p.y:null;f.ox=p.x;f.oy=p.y;f.oz=p.z;
      f.x=p.x+normal.x*.045+Math.cos(a)*.045;f.y=p.y+(grounded?.048:normal.y*.04+random()*.055);
      f.z=p.z+normal.z*.045+Math.sin(a)*.045;
      f.vx=Math.cos(a)*k*.48+(grounded?0:normal.x*k*.64);
      f.vz=Math.sin(a)*k*.48+(grounded?0:normal.z*k*.64);
      f.vy=falling?-.15-random()*.44:.36+Math.max(.05,normal.y)*k*.38+random()*k*.37;
      const s=Math.min(scale,1.48);
      f.size=material==='glass'?(.019+random()*.039)*s:material==='metal'?(.014+random()*.027)*s:
        (.024+random()*(fracture?.074:.032))*s;
      f.shape=material==='glass'?1.45+random()*.90:material==='metal'?1.0+random()*.66:material==='wood'?1.4+random()*.65:.55+random()*.45;
      f.depth=material==='glass'?.14:material==='metal'?.22:material==='wood'?.36:.61+random()*.18;
      f.spin=(random()-.5)*11;f.rx=random()*6.28;f.ry=random()*6.28;f.rz=random()*6.28;
      f.color=tint(paint.chips);f.shiny=paint.shine;f.bounces=0;f.energy=e;
    }
    // Temporary dust scuff only on the known flat ground; a real elevated or
    // deformed contact can make pressure dust but never a floating decal.
    const scrape=detail&&meta.contact?.groundSource==='authored'&&meta.contact.phase!=='settling'&&
      (material==='glass'||material==='metal')&&(motion??0)>.55&&e>.36;
    if(grounded&&meta.contact?.groundSource!=='fallback'&&normal.y>.94&&Math.abs(p.y-ground)<.075&&e>.28&&(paint.density>.6||scrape)){
      const slot=pick(marks,c.marks,markCursor);
      if(slot>=0){
        markCursor=slot+1;created++;
        const m=marks[slot];m.age=0;m.life=8+e*7;m.x=p.x;m.y=p.y+.016;m.z=p.z;m.angle=random()*6.28;
        m.radius=(.32+.24*e)*scale;m.color=material==='soil'?0x756653:0x77746e;
        if(detail){
          m.tile=material==='glass'?3:material==='metal'?2:material==='soil'?1:0;
          m.color=[0x918778,0x665541,0x423e39,0xc2e5e8][m.tile];
          if(m.tile>=2){m.radius*=.79;m.life*=.57}
        }
      }
    }
    if(!created)skipped++;
  }
  /** A one-shot cosmetic acknowledgement of an already accepted actor hit.
   * Vehicle damage is a stylized virtual surface response: tiny streak sparks
   * and non-emissive pressure/smoke only, never extra broken solids, simulated
   * fuel, real explosive behavior or persistent fire. Pedestrians get a small
   * neutral contact puff; their real animation/health owns all other feedback. */
  function emitCityDamage(e:CityDamageVisualCue){
    if(disposed)return false;
    const valid=e&&typeof e.id==='string'&&e.id.length>0&&e.id.length<=160&&
      typeof e.sequence==='string'&&e.sequence.length>0&&e.sequence.length<=160&&
      cityFinite(e.point)&&Number.isFinite(e.damage)&&e.damage>0&&Number.isFinite(e.hp)&&e.hp>=0&&
      Number.isFinite(e.strength)&&e.strength>0&&e.strength<=1.00001&&typeof e.previousState==='string'&&
      (e.kind==='direct'||e.kind==='area'||e.kind==='debris')&&
      (e.actor==='vehicle'&&((e.state==='hit'||e.state==='damaged')&&e.hp>0||e.state==='disabled'&&e.hp===0)||
       e.actor==='pedestrian'&&(e.state==='hit'||e.state==='stagger'||e.state==='knockdown'||e.state==='defeated'));
    if(!valid){city.invalid++;return false;}
    const car=e.actor==='vehicle',disabled=car&&e.state==='disabled',
      key=e.id+'\0'+e.sequence;
    if(cityRecent.has(key)||car&&(e.previousState==='disabled'||cityDisabled.has(e.id))){
      city.duplicates++;return false;
    }
    cityRemember(cityRecent,key,192);city.accepted++;
    if(car){if(disabled){city.vehicleDisabled++;cityDisabled.add(e.id);
      // City source actor count is much smaller; keep even malformed/debug
      // traffic streams bounded and reset immediately on actual world reset.
      if(cityDisabled.size>128){const k=cityDisabled.values().next().value;if(k!==undefined)cityDisabled.delete(k);}
    }else city.vehicleContact++;}else city.pedestrianContact++;
    cityLast={id:e.id,actor:e.actor,state:e.state,sequence:e.sequence,sourceId:e.sourceId,point:{x:e.point.x,y:e.point.y,z:e.point.z},dust:0,sparks:0};
    const prev=cityLastByActor.get(e.id);
    if(!disabled&&prev!==undefined&&clock-prev<(car?.14:.19)){city.coalesced++;return false;}
    cityRemember(cityLastByActor,e.id,96);const p=cityPoint.set(e.point.x,e.point.y,e.point.z);
    const distance=seenCamera?cameraPosition.distanceTo(p):0,
      range=car?disabled?62:48:23;
    if(distance>range){city.rangeSkipped++;return false;}
    const strength=clamp(e.strength,0,1),power=clamp(Math.sqrt(strength)*.72+Math.min(e.damage/75,.28),.12,1),
      c=capacity(),caps=partition(c),grit=gritPartition(c),
      qualityScale=c.mult*(distance>24?.63:1),r=cityRandom;
    // A confirmed normal controls streak spray. Otherwise only reverse a
    // real supplied impulse direction, or use a small nondirectional puff.
    cityNormal.set(0,1,0);
    if(cityFinite(e.normal)){cityNormal.set(e.normal!.x,e.normal!.y,e.normal!.z);
      if(cityNormal.lengthSq()>.00001)cityNormal.normalize();else cityNormal.set(0,1,0);
    }else if(cityFinite(e.direction)){cityNormal.set(-e.direction!.x,-e.direction!.y,-e.direction!.z);
      if(cityNormal.lengthSq()>.00001)cityNormal.normalize();else cityNormal.set(0,1,0);
    }
    const n=cityNormal,glass=car&&e.material==='glass';
    const smokeCount=disabled?Math.max(2,Math.round(5*qualityScale)):car?Math.max(1,Math.round(2*qualityScale)):1;
    const smokeColors=disabled?[0x45474a,0x626160,0x89847c,0x54585a]:
      car?[0x777774,0x99948d,0x858b8b]:[0xa19a8c,0x92918a];
    let smoke=0,sparks=0;
    for(let i=0;i<smokeCount&&dustCredits[2]>=1;i++){
      const slot=pickDust(caps,2);if(slot<0)break;
      const d=dust[slot],a=r()*Math.PI*2,rad=(disabled?.10+r()*.32:car?.035+r()*.10:.018+r()*.04),
        drift=disabled?(.75+r()*1.05)*(.68+.32*power):car?.25+r()*.50:.12+r()*.14;
      dustCredits[2]--;smoke++;
      d.cityActor=e.id;d.age=0;d.phase='contact';d.material='unknown';d.sourceSize=1;d.falling=false;
      d.ox=p.x;d.oy=p.y;d.oz=p.z;d.floorY=null;
      // No guessed pavement contact or smoke tied to a moving or broken body.
      // The visible cloud begins only at the actual accepted event point.
      d.x=p.x+n.x*(car?.09:.025)+Math.cos(a)*rad;
      d.z=p.z+n.z*(car?.09:.025)+Math.sin(a)*rad;
      d.y=p.y+n.y*.045+(disabled?.11+r()*.30:car?.025+r()*.09:.035+r()*.04);
      d.vx=Math.cos(a)*drift+n.x*(disabled?.58:car?.44:.12);
      d.vz=Math.sin(a)*drift+n.z*(disabled?.58:car?.44:.12);
      d.vy=disabled?.40+r()*.66:car?.12+r()*.24:.08+r()*.13;
      d.life=disabled?1.02+r()*.43:car?.31+r()*.23:.20+r()*.13;
      if(reduced)d.life*=.72;
      d.size=disabled?.44+r()*.51:car?.14+r()*.18:.105+r()*.075;
      d.shape=disabled?.68+r()*.43:car?.68+r()*.28:.80+r()*.16;
      d.energy=power;d.opacity=disabled?.84:car?.55:.31;
      d.angle=r()*Math.PI*2;d.spin=(r()-.5)*.65;d.color=smokeColors[Math.floor(r()*smokeColors.length)];
    }
    // Reflective existing pool, not a second system or simulated shards.
    // These are sub-decimetre ephemeral streaks only on virtual vehicles.
    const sparkCount=car?Math.max(1,Math.round((disabled?11:5)*qualityScale)):0;
    for(let i=0;i<sparkCount&&fragmentCredits[1]>=1;i++){
      const slot=pickGrit(grit,1);if(slot<0)break;
      const f=fragments[slot],a=r()*Math.PI*2,k=(disabled?3.1+r()*3.8:1.2+r()*2.6)*(.68+.32*power),s=.017+r()*.022;
      fragmentCredits[1]--;sparks++;
      f.cityActor=e.id;f.citySpark=true;f.age=0;f.life=(disabled?.22+r()*.19:.13+r()*.20)*(reduced?.73:1);
      f.phase='contact';f.material=glass?'glass':'metal';f.floorY=null;f.ox=p.x;f.oy=p.y;f.oz=p.z;
      f.x=p.x+n.x*.065+Math.cos(a)*.045;f.y=p.y+n.y*.055+.025+r()*.065;f.z=p.z+n.z*.065+Math.sin(a)*.045;
      f.vx=n.x*k*.54+Math.cos(a)*k*.61;f.vz=n.z*k*.54+Math.sin(a)*k*.61;
      f.vy=Math.max(0,n.y)*k*.50+.25+r()*k*.47;
      f.size=s;f.shape=2.1+r()*1.45;f.depth=.48;f.spin=(r()-.5)*3;f.rx=f.ry=f.rz=0;
      f.color=glass?([0xbdc9d5,0xe4f0ed,0xc8d6d5][Math.floor(r()*3)]):([0xffd9ac,0xfff3d3,0xe9b78b,0xffe6c1][Math.floor(r()*4)]);
      f.shiny=true;f.bounces=0;f.energy=power;
    }
    city.createdDust+=smoke;city.createdSparks+=sparks;cityLast.dust=smoke;cityLast.sparks=sparks;
    if(!smoke&&!sparks)city.capacitySkipped++;
    return smoke+sparks>0;
  }
  /** Only an actual unit event calls this. Role controls cosmetic scale,
   * material and duration; no physics props, health, blast, rank, or actual
   * gameplay damage are manufactured. Soldier impacts remain non-graphic;
   * only real machine contacts emit hot metallic residue. */
  function enemyCue(kind:'hit'|'defeat'|'crash'|'step',archetype:EnemyAudioClass,id:string,point:T.Vector3,incoming?:T.Vector3,strength=1){
    if(disposed||!id||id.length>180||!finiteVector(point)||!Number.isFinite(strength)||strength<=0||!['hit','defeat','crash','step'].includes(kind)||!Object.hasOwn(enemy.archetypes,archetype))return false;
    if(kind==='step'&&archetype!=='robot'&&archetype!=='mech')return false;
    const now=clock,key=kind+':'+id,last=enemyRecent.get(key),g=kind==='step'?.23:kind==='hit'?.12:kind==='crash'?.5:1.4;
    if(last!==undefined&&now-last<g||kind==='defeat'&&enemyDefeated.has(id)){enemy.duplicates++;return false;}
    if(enemyRecent.size>=160)enemyRecent.delete(enemyRecent.keys().next().value!);enemyRecent.set(key,now);
    if(kind==='defeat'){if(enemyDefeated.size>=100)enemyDefeated.delete(enemyDefeated.values().next().value!);enemyDefeated.add(id)}
    const human=archetype==='soldier',step=kind==='step',crash=kind==='crash',down=kind==='defeat',hit=kind==='hit',
      size=({soldier:.80,robot:1.03,mech:2.24,tank:2.35,drone:.66,heavyDrone:1.46,gunship:2.63} as Record<EnemyAudioClass,number>)[archetype],
      heavy=archetype==='mech'||archetype==='tank'||archetype==='gunship'||archetype==='heavyDrone',
      distance=seenCamera?cameraPosition.distanceTo(point):0;
    if(distance>(heavy?94:human?40:70)){enemy.dropped++;return false;}
    const c=capacity(),caps=partition(c),grit=gritPartition(c),power=clamp(strength,.15,1),multi=c.mult*(distance>38?.65:1),n=cityNormal;
    if(finiteVector(incoming)&&incoming!.lengthSq()>.00001)n.copy(incoming!).normalize().negate();else n.set(0,1,0);
    const totalDust=Math.max(1,Math.round((step?2+size:human?down?4:2:crash?6+size*3.1:down?3+size*2.4:hit?2+size*.7:2)*multi));
    let made=0,sparks=0;
    // Flight defeat is an airborne hull sputter, separate from the later
    // collision-confirmed crash. Neither paints invented ground fracture.
    for(let i=0;i<totalDust&&dustCredits[2]>=1;i++){
      const slot=pickDust(caps,2);if(slot<0)break;dustCredits[2]--;made++;
      const d=dust[slot],a=random()*Math.PI*2,rad=(.07+random()*.23)*size,spread=(crash?.78+size*.3:step?.66:.36+size*.18)*(.65+.35*power);
      d.age=0;d.life=(human?(down?.60:.30):crash?2.7+random()*1.05:down?1.19+random()*.67:step?.58:.42+random()*.28)*(reduced?.74:1);d.phase='contact';d.material=step||human?'soil':'unknown';d.cityActor=null;d.falling=false;d.sourceSize=size;d.floorY=null;
      d.ox=point.x;d.oy=point.y;d.oz=point.z;
      d.x=point.x+Math.cos(a)*rad;d.y=point.y+(step?.04:crash?.15:.03)+random()*.12*size;d.z=point.z+Math.sin(a)*rad;
      d.vx=Math.cos(a)*spread+(step?0:n.x*.21);d.vz=Math.sin(a)*spread+(step?0:n.z*.21);d.vy=step?.12+random()*.13:crash?.46+random()*.63:.12+random()*.32;
      d.size=(step?.26:human?.22:crash?.54:down?.45:.25)*size*(.77+.46*random());
      d.shape=step?.36+random()*.16:.69+random()*.40;d.spin=(random()-.5)*.50;d.angle=random()*Math.PI*2;
      d.energy=power;d.opacity=human?.51:step?.55:crash?.94:down?.86:.67;
      d.color=tint(human||step?[0x988e82,0xaba195,0x807568]:[0x696b6a,0x77716b,0x8d8a85,0x55575b]);
    }
    if(!human&&!step){
      const total=Math.max(2,Math.round((hit?6+size*3:down?10+size*4:14+size*6)*multi));
      for(let i=0;i<total&&fragmentCredits[1]>=1;i++){
        const slot=pickGrit(grit,1);if(slot<0)break;const p=fragments[slot],a=random()*Math.PI*2,k=(crash?3.8+random()*8:2.2+random()*6)*Math.min(size,1.75)*(.70+power*.30);
        fragmentCredits[1]--;sparks++;p.age=0;p.life=(crash?.31+random()*.34:down?.24+random()*.26:.16+random()*.23)*(reduced?.72:1);p.phase='contact';p.material='metal';p.cityActor=null;p.citySpark=true;p.floorY=null;
        p.ox=point.x;p.oy=point.y;p.oz=point.z;p.x=point.x+Math.cos(a)*.04*size;p.y=point.y+.03*size;p.z=point.z+Math.sin(a)*.04*size;
        p.vx=(n.x*.48+Math.cos(a)*.72)*k;p.vz=(n.z*.48+Math.sin(a)*.72)*k;p.vy=.32+Math.max(0,n.y)*k*.49+random()*k*.42;
        p.size=(.018+random()*.035)*Math.min(size,2.1);p.shape=3.0+random()*2.2;p.depth=.42;p.spin=0;p.rx=p.ry=p.rz=0;p.color=tint(archetype==='robot'||archetype==='mech'?[0xffb073,0xffe2a6,0xe3c0a7]:[0xa9e8e4,0xe5fcf3,0xffe3bc,0xffa56b]);p.shiny=true;p.bounces=0;p.energy=power;
      }
      if(crash||heavy&&(down||hit))cinema.actorContact(point,incoming,crash?'crash':'hostile');
    }
    enemy.accepted++;enemy.archetypes[archetype]++;enemy.dust+=made;enemy.sparks+=sparks;
    if(step)enemy.steps++;else if(crash)enemy.crashes++;else if(down)enemy.defeats++;else enemy.hits++;
    return true;
  }
  /** New virtual units may be placed in a real encounter, but placement
   * isn't a shot, injury or physical crash. Grounded valid feet only get a
   * faint dust lift; aerial placement gets no debris or impact flash. */
  function enemyArrival(archetype:EnemyAudioClass,id:string,point:T.Vector3,grounded=false,strength=1){
    if(disposed||!id||id.length>180||!Object.hasOwn(enemy.archetypes,archetype)||!finiteVector(point)||!Number.isFinite(strength)||strength<=0)return false;
    if(enemyArrivals.has(id)){enemy.duplicates++;return false;}
    const aerial=archetype==='drone'||archetype==='heavyDrone'||archetype==='gunship';
    if(enemyArrivals.size>=256)enemyArrivals.delete(enemyArrivals.values().next().value!);enemyArrivals.add(id);enemy.arrivals++;
    if(aerial){enemy.airArrivals++;return true;}if(!grounded)return true;
    enemy.groundArrivals++;
    // Co-located arrival groups share a modest atmospheric accent. An
    // arrival cannot exhaust pool credits needed by real battle impacts.
    if(clock-lastArrivalDust<.14||seenCamera&&cameraPosition.distanceToSquared(point)>45*45){enemy.arrivalCoalesced++;return true;}
    const c=capacity(),caps=partition(c),scale=archetype==='mech'?1.5:archetype==='robot'?.85:.65,
      count=Math.max(1,Math.round((archetype==='mech'?4:2)*c.mult)),maxBudget=Math.max(0,Math.floor(caps[2]*.25));
    let made=0;for(let i=0;i<count&&i<maxBudget&&dustCredits[2]>=Math.max(1,caps[2]*.40);i++){
      const slot=pickDust(caps,2);if(slot<0)break;
      const d=dust[slot],a=random()*Math.PI*2,rad=.11*scale*(.4+random());
      d.age=0;d.life=(.37+random()*.22)*(reduced?.70:1);d.phase='contact';d.material='soil';d.cityActor=null;d.falling=false;d.sourceSize=scale;d.floorY=null;
      d.ox=point.x;d.oy=point.y;d.oz=point.z;d.x=point.x+Math.cos(a)*rad;d.y=point.y+.035;d.z=point.z+Math.sin(a)*rad;
      d.vx=Math.cos(a)*.33*scale;d.vz=Math.sin(a)*.33*scale;d.vy=.09+random()*.08;d.size=scale*(.20+.12*random());d.shape=.42+random()*.12;d.spin=(random()-.5)*.23;d.angle=random()*Math.PI*2;
      d.energy=clamp(strength,.15,1);d.opacity=.36;d.color=tint([0x8c8173,0xa49b90,0x9b9288]);dustCredits[2]--;made++;
    }
    if(made)lastArrivalDust=clock;enemy.arrivalDust+=made;return true;
  }
  const dustTotals=[0,0,0,0],fragmentTotals=[0,0];
  function sync(mesh:T.InstancedMesh,n:number){
    mesh.count=n;mesh.visible=n>0;
    if(n){
     const transforms=mesh.instanceMatrix,colors=mesh.instanceColor!;
     transforms.clearUpdateRanges();transforms.addUpdateRange(0,n*16);
     colors.clearUpdateRanges();colors.addUpdateRange(0,n*3);
     transforms.needsUpdate=true;colors.needsUpdate=true
    }
  }
  function update(dt:number,camera?:T.Camera,bodies:readonly DynamicSourceDebris[]=[]){
    if(disposed)return;
    const d=clamp(Number.isFinite(dt)?dt:0,0,.08),c=capacity(),caps=partition(c);clock+=d;
    cinema.update(d,camera,bodies);detail?.update(d,glassLimit(),quality==='low'?undefined:air);
    if(camera){
      camera.getWorldQuaternion(cameraPose);camera.getWorldPosition(cameraPosition);seenCamera=true;
    }
    for(let i=0;i<3;i++)dustCredits[i]=Math.min(caps[i]*.88,dustCredits[i]+d*caps[i]*(i===1?.87:.63));
    const grit=gritPartition(c);for(let i=0;i<2;i++)fragmentCredits[i]=Math.min(grit[i]*.8,fragmentCredits[i]+d*grit[i]*.85);
    dustTotals.fill(0);fragmentTotals.fill(0);
    for(let i=0;i<c.dust;i++){
      const p=dust[i];if(p.age>=p.life)continue;
      p.age+=d;if(p.age>=p.life)continue;
      const t=p.age/p.life,grounded=p.phase==='ground',drag=1/(1+d*(grounded?2.45:p.phase==='contact'?2.15:1.26));
      p.vx*=drag;p.vz*=drag;p.vy*=1/(1+d*(grounded?1.72:.90));
      p.vy-=d*(grounded?(t>.32?.27:.045):p.falling?.28:t>.45?.24:.065);
      p.x+=p.vx*d;p.z+=p.vz*d;p.y+=p.vy*d;
      const swell=p.size*((grounded?.59:.57)+(grounded?2.02:1.84)*Math.pow(t,.64));
      if(p.floorY!==null){
        // This plane is the actual confirmed contact height, not a global
        // invented bounce plane. Keep the low lobe close as it rolls out.
        const maxLift=.33+.31*p.sourceSize,min=p.floorY+Math.min(.14,swell*.10);
        p.y=clamp(p.y,min,p.floorY+maxLift);if(p.y===min||p.y===p.floorY+maxLift)p.vy=0;
        groundRadiusPeak=Math.max(groundRadiusPeak,Math.hypot(p.x-p.ox,p.z-p.oz)+swell*.5);
        groundLiftPeak=Math.max(groundLiftPeak,p.y-p.floorY);
      }else if(p.phase==='release')fractureWidthPeak=Math.max(fractureWidthPeak,swell);
      p.angle+=p.spin*d;
      if(seenCamera&&distanceScratch.set(p.x,p.y,p.z).distanceToSquared(cameraPosition)>80*80)continue;
      const inFade=clamp(t/(grounded?.075:.095),0,1),endFade=1-T.MathUtils.smoothstep(t,grounded?.31:.40,1);
      const alpha=inFade*endFade*(.70+.30*p.energy)*p.opacity;
      if(alpha<.065)continue;
      const b=alpha>.74?3:alpha>.46?2:alpha>.23?1:0;
      scratch.position.set(p.x,p.y,p.z);roll.setFromAxisAngle(localZ,p.angle);scratch.quaternion.copy(cameraPose).multiply(roll);
      scratch.scale.set(swell,swell*p.shape,1);scratch.updateMatrix();
      const n=dustTotals[b]++;dustMeshes[b].setMatrixAt(n,scratch.matrix);
      color.setHex(p.color).multiplyScalar(.86+p.energy*.12);dustMeshes[b].setColorAt(n,color);
    }
    for(let i=0;i<dustMeshes.length;i++)sync(dustMeshes[i],dustTotals[i]);
    for(let i=0;i<c.fragments;i++){
      const f=fragments[i];if(f.age>=f.life)continue;
      f.age+=d;if(f.age>=f.life)continue;
      f.vy-=9.81*d;f.x+=f.vx*d;f.y+=f.vy*d;f.z+=f.vz*d;
      if(f.floorY!==null&&f.y<f.floorY+f.size*.3){
        f.y=f.floorY+f.size*.3;
        if(f.bounces<1&&f.vy<-1.1){f.vy*=-.23;f.vx*=.56;f.vz*=.56;f.bounces++;}
        else{if(harbourPresentation&&detail)f.spin*=Math.exp(-17*d);f.vy=0;f.vx*=1/(1+d*14);f.vz*=1/(1+d*14);}
      }
      f.rx+=d*f.spin;f.ry+=d*f.spin*.64;f.rz+=d*f.spin*.30;
      if(seenCamera&&distanceScratch.set(f.x,f.y,f.z).distanceToSquared(cameraPosition)>80*80)continue;
      const t=f.age/f.life,vanish=1-T.MathUtils.smoothstep(t,.73,1);
      if(vanish<.025)continue;
      scratch.position.set(f.x,f.y,f.z);
      if(f.citySpark){
        cityVelocity.set(f.vx,f.vy,f.vz);
        if(cityVelocity.lengthSq()>.00001)scratch.quaternion.setFromUnitVectors(worldUp,cityVelocity.normalize());
        else scratch.rotation.set(0,0,0);
      }else scratch.rotation.set(f.rx,f.ry,f.rz);
      const s=f.size*vanish;scratch.scale.set(s,s*f.shape,s*f.depth);scratch.updateMatrix();
      const b=f.shiny?1:0,n=fragmentTotals[b]++;
      fragmentMeshes[b].setMatrixAt(n,scratch.matrix);color.setHex(f.color);fragmentMeshes[b].setColorAt(n,color);
    }
    for(let i=0;i<fragmentMeshes.length;i++)sync(fragmentMeshes[i],fragmentTotals[i]);
    let count=0;
    for(let i=0;i<c.marks;i++){
      const m=marks[i];if(m.age>=m.life)continue;
      m.age+=d;if(m.age>=m.life)continue;
      const t=m.age/m.life,fade=1-T.MathUtils.smoothstep(t,.50,1),r=m.radius*(detail?1:fade);
      if(detail){const tile=m.tile??0;detail.tile.setXYZ(count,tile%2,Math.floor(tile/2),fade)}
      if(r<.025)continue;
      scratch.position.set(m.x,m.y,m.z);scratch.rotation.set(0,m.angle,0);scratch.scale.set(r*2,1,r*1.64);scratch.updateMatrix();
      markMesh.setMatrixAt(count,scratch.matrix);color.setHex(m.color);markMesh.setColorAt(count++,color);
    }
    if(detail&&count)detail.tile.needsUpdate=true;
    sync(markMesh,count);
  }
  function reset(){
    cinema.reset();detail?.reset();for(const p of dust)p.age=p.life;
    for(const p of fragments)p.age=p.life;
    for(const p of marks)p.age=p.life;
    dustCursors.fill(0);fragmentCursors.fill(0);markCursor=0;events=releaseEvents=contactEvents=skipped=clock=coalesced=quietContacts=groundPressureEvents=authoredGroundPressureEvents=fallbackGroundPressureEvents=fractureCloudEvents=mixedMineralCloudEvents=groundRadiusPeak=fractureWidthPeak=groundLiftPeak=0;recent.clear();
    for(const k of PHASES)emittedDustByPhase[k]=0;for(const k of KEYS)emittedGrit[k]=0;
    for(const k of KEYS)materialCounts[k]=0;
    dustCredits=partition(capacity()).map(n=>n*.88);fragmentCredits=gritPartition(capacity()).map(n=>n*.8);
    rng=0x413a19d7;seenCamera=false;enemy=enemyCounts();enemyRecent.clear();enemyDefeated.clear();enemyArrivals.clear();lastArrivalDust=-10;city=cityCounts();cityLast=null;cityRecent.clear();cityLastByActor.clear();cityDisabled.clear();citySeed=0x71cf3a21;
    for(const m of allMeshes)sync(m,0);
  }
  function getStats(){
    const c=capacity(),dustByPhase:Record<DustPhase,number>={release:0,ground:0,contact:0};
    let actorDust=0,actorSparks=0;
    for(const p of dust)if(p.age<p.life){dustByPhase[p.phase]++;if(p.cityActor)actorDust++;}
    for(const f of fragments)if(f.age<f.life&&f.citySpark&&f.cityActor)actorSparks++;
    return {enemyRoster:{...enemy,archetypes:{...enemy.archetypes}},cinematic:cinema.stats(),events,releaseEvents,contactEvents,skipped,quality,reducedMotion:reduced,
      cityDamage:{...city,activeDust:actorDust,activeSparks:actorSparks,seen:cityRecent.size,disabledSeen:cityDisabled.size,
        last:cityLast?{...cityLast,point:{...cityLast.point}}:null,mode:'accepted actor damage only / shared existing residue budget'},
      dustByPhase,emittedDustByPhase:{...emittedDustByPhase},emittedGrit:{...emittedGrit},groundPressureEvents,authoredGroundPressureEvents,fallbackGroundPressureEvents,fractureCloudEvents,mixedMineralCloudEvents,coalesced,quietContacts,contactCache:recent.size,
      groundRadiusPeak,groundLiftPeak,fractureWidthPeak,dustPartitions:partition(c),gritPartitions:gritPartition(c),
      dust:dust.reduce((n,p)=>n+(p.age<p.life?1:0),0),fragments:fragments.reduce((n,p)=>n+(p.age<p.life?1:0),0),
      marks:marks.reduce((n,p)=>n+(p.age<p.life?1:0),0),materials:{...materialCounts},
      drawCalls:allMeshes.reduce((n,m)=>n+(m.visible?1:0),0)+cinema.stats().drawCalls+Number(!!detail?.batch.visible),glassFlakes:detail?.batch.count??0,
      budget:{dust:c.dust,fragments:c.fragments,marks:c.marks}};
  }
  return {emit,emitCityDamage,enemyCue,enemyArrival,terrainCommitted:cinema.terrainCommitted,actorContact:cinema.actorContact,update,setQuality,getStats,reset,dispose(){
    if(disposed)return;reset();cinema.dispose();detail?.dispose();disposed=true;root.removeFromParent();
    allMeshes.forEach(m=>m.dispose());[...dustMats,...fragmentMats,markMat].forEach(m=>m.dispose());
    texture.dispose();card.dispose();floorCard.dispose();chipGeo.dispose();
  }};
}

