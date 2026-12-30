import {createThreatFeedback,createThreatOverlay,type ThreatUnit,type ThreatShot} from './threat-feedback.ts';
import type {MotionMode} from './camera-feel.ts';
import {createIncidentExposure} from './incident-exposure.ts';
import {createArcaneTrails,type ArcaneFrame} from './arcane-trails.ts';
import {sampleGuardGround,type BarrierContactPose,type GuardGroundRay} from './guard-contact-effects.ts';
import {localAir} from './harbour/air-reaction.ts';
import {harbourPresentation} from './harbour/presentation.ts';
import {powerReturn} from './harbour/power-return.ts';
import type {StreetReturn} from './harbour/cinema-surfaces.ts';
import * as T from 'three';
import {createBoltContactVisual,type BoltContactIdentity} from './bolt-contact.ts';
import type {Quality} from './lighting';
import type {WorldHUDState} from './world-ui';

export interface WorldCue {contact?:BoltContactIdentity;kind:'release'|'impact'|'field'|'absorb'|'stasis'|'command'|'deform';slot:number;point:T.Vector3;direction?:T.Vector3;radius?:number;strength?:number;affected?:number;apparitionVictim?:'restrained'|'defeated';barrierContact?:BarrierContactPose}
export interface HeatSpot {id:string;material:string;point:T.Vector3;heat:number;burning:boolean;char:number;frozen:boolean}
type Sockets={right:T.Vector3;left:T.Vector3};
const clamp=(v:number,a=0,b=1)=>T.MathUtils.clamp(Number.isFinite(v)?v:0,a,b);
const seed=(i:number)=>{const x=Math.sin(i*12.9898+78.233)*43758.5453;return x-Math.floor(x)};
const seedFor=(id:string)=>{let n=0;for(let i=0;i<id.length;i++)n=(Math.imul(n,31)+id.charCodeAt(i))|0;return seed(n)};
const decay=(dt:number,rate:number)=>1-Math.exp(-Math.max(0,dt)*rate);
function surfaceTexture(kind:'smoke'|'fire'){
 const size=72,array=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const u=(x+.5)/size*2-1,v=(y+.5)/size;const t=kind==='fire'?v:(v*2-1);
   let a=0,r=0,g=0,b=0;
   if(kind==='smoke'){
     const d=Math.sqrt((u*.91)**2+(t*1.02)**2),lobe=.82+.11*Math.sin(u*9+t*7)+.09*Math.cos(u*6-t*12);
     const boundary=clamp((1-d/lobe)*3.1),detail=.72+.16*Math.sin(u*15+t*17)+.12*Math.cos(u*27-t*19);
     a=boundary*boundary*clamp(detail,.25,1);r=75+36*(1-d);g=70+32*(1-d);b=62+30*(1-d);
   }else{
     const taper=Math.pow(1-v,.62)*(.63+.12*Math.sin(v*14)+.09*Math.cos(v*35));
     const center=.18*Math.sin(v*9)+.08*Math.sin(v*29),d=Math.abs(u-center)/Math.max(.035,taper),edge=clamp((1-d)*3.4);
     a=edge*clamp(v*17)*clamp((1-v)*7);const core=clamp((1-d)*1.5);
     r=255;g=60+core*(150-38*v);b=13+core*(72-28*v);
   }
   const idx=(y*size+x)*4;array[idx]=Math.round(clamp(r,0,255));array[idx+1]=Math.round(clamp(g,0,255));array[idx+2]=Math.round(clamp(b,0,255));array[idx+3]=Math.round(clamp(a)*255);
 }
 const texture=new T.DataTexture(array,size,size,T.RGBAFormat);texture.colorSpace=T.SRGBColorSpace;texture.minFilter=texture.magFilter=T.LinearFilter;texture.needsUpdate=true;return texture;
}

/** Presentation observes real gameplay events. It does not release bodies,
 * change materials or damage actors; no cosmetic effect counts as simulation.
 * No extra render passes, no fullscreen bloom. 3 non-shadowing lights (one beam-only), 2 batched
 * persistent effect pools and two dynamic strand batches. */
export function createWorldPresentation(scene:T.Scene,initialQuality:Quality,groundRay?:GuardGroundRay,harbour=false){
 const optics=createIncidentExposure(groundRay),threat=createThreatFeedback(groundRay),threatOverlay=createThreatOverlay();
 const group=new T.Group();group.name='World state and canonical power presentation';scene.add(group);const trails=createArcaneTrails(group),boltContact=createBoltContactVisual(group,initialQuality,groundRay??(()=>undefined));
 let quality=initialQuality,time=0,heatRefresh=0,spots:HeatSpot[]=[],actualBurning=0,cueCount=0,lastKind:string|null=null,lastSlot=0;
 const cueCounts:Record<string,number>={};
 let flashSlot=0,flashContact=false;
 // Lowest priority use of the existing spill lamp. A spell, enemy hit,
 // beam or player-damage warning always takes priority over a shard.
 const glintPoint=new T.Vector3();
 let glint=0,glintPower=0,glass=false;
 function shardLight(point:T.Vector3,cold:boolean,power:number){
  const energy=clamp(power,0,1)*(cold?3.6:9.8);
  if(quality==='low'||energy<glintPower*glint/.102)return;
  glintPoint.copy(point);glintPoint.y+=.21;
  glint=cold?.072:.102;glintPower=energy;glass=cold;
 }
 let actorContactAge=0,actorContactLife=0,actorContactPower=0,actorContactRadius=0,actorContactCount=0;const actorContactPoint=new T.Vector3(),actorContactTint=new T.Color();
 let flash=0,flashDuration=.3,flashPower=0,flashRadius=5,activeHandCount=0;
 const light=new T.PointLight(0x8fff74,0,8,2);light.name='Arcane contact light';group.add(light);
 const handLight=new T.PointLight(0x42ff80,0,4.6,2);handLight.name='Gauntlet spill';group.add(handLight);
 const beamLight=new T.PointLight(0x39ff58,0,8.2,2);beamLight.name='Sustained beam spill';group.add(beamLight);
 const cuePoint=new T.Vector3(),cueColor=new T.Color(),warmContact=new T.Color(0xc2a056),tmp=new T.Vector3(),scale=new T.Vector3(),rotation=new T.Quaternion(),matrix=new T.Matrix4(),up=new T.Vector3(0,1,0);
 let targetFieldVisible=false;
 const fireTex=surfaceTexture('fire'),smokeTex=surfaceTexture('smoke'),plane=new T.PlaneGeometry(1,1);
 const flames=new T.InstancedMesh(plane,new T.MeshBasicMaterial({map:fireTex,transparent:true,depthWrite:false,opacity:.80,side:T.DoubleSide}),32);
 const smoke=new T.InstancedMesh(plane,new T.MeshBasicMaterial({map:smokeTex,transparent:true,depthWrite:false,opacity:.36,side:T.DoubleSide}),48);
 for(const [obj,n] of [[flames,'Combustion from actual burning source slots'],[smoke,'Rising smoke from actual burning source slots']] as const){obj.name=n;obj.count=0;obj.frustumCulled=false;obj.visible=false;obj.instanceMatrix.setUsage(T.DynamicDrawUsage);obj.renderOrder=4;group.add(obj);}
 const setQuality=(q:Quality)=>{quality=q;boltContact.setQuality(q);if(q==='low')handLight.intensity=light.intensity=beamLight.intensity=0;};
 if(harbour){flames.material.forceSinglePass=true;smoke.material.forceSinglePass=true;}
 let receiver:ReturnType<typeof powerReturn>|undefined;
 function bindReturns(ref:StreetReturn){if(harbour&&harbourPresentation)receiver=powerReturn(ref)}
 const reset=()=>{receiver?.clear();glint=glintPower=0;actorContactAge=actorContactLife=actorContactPower=actorContactRadius=actorContactCount=0;threat.reset();threatOverlay.hide();optics.reset();time=heatRefresh=actualBurning=cueCount=flash=flashPower=activeHandCount=0;lastKind=null;lastSlot=flashSlot=0;flashContact=false;spots=[];boltContact.reset();flames.count=smoke.count=0;flames.visible=smoke.visible=targetFieldVisible=false;trails.reset();handLight.intensity=light.intensity=beamLight.intensity=0;for(const k of Object.keys(cueCounts))delete cueCounts[k];};
 function cue(e:WorldCue){
   if(!e.point||!Number.isFinite(e.point.x+e.point.y+e.point.z)||!Number.isInteger(e.slot)||e.slot<1||e.slot>11)return;
   if(harbour&&harbourPresentation)localAir(scene).cue(e);
   optics.cue(e);
   const guard=e.kind==='impact'&&e.slot===2?e.barrierContact:undefined;
   const ground=guard&&groundRay?sampleGuardGround(e.point,guard,groundRay):undefined;
   trails.cue(guard?{...e,barrierContact:{...guard,ground}}:e);if(e.slot===1&&e.kind==='impact'&&e.contact)boltContact.cue(e);cueCount++;cueCounts[e.kind]=(cueCounts[e.kind]??0)+1;lastKind=e.kind;lastSlot=e.slot;
   // Slot 8 delivers both actual terrain deformation and its subsequent
   // confirmed impact. Both reach trails/counts, but only the impact owns
   // the one local light; do not pre-flash the same site twice.
   if(e.slot===8&&e.kind==='deform')return;
   // Field updates are deliberately not impact flashes. Only real completed
   // contacts, absorption and ground change feed the localized light pool.
   const radial=e.slot===11&&e.kind==='release',bracerDock=e.slot===10&&e.kind==='impact',command=e.slot===7&&e.kind==='command';
   if(e.kind!=='impact'&&e.kind!=='absorb'&&e.kind!=='deform'&&e.kind!=='command'&&!radial)return;
   const strength=clamp(e.strength??.55,.15,1),major=e.slot===8||e.kind==='deform';
   const sourceCollapse=e.slot===8&&e.kind==='impact'&&Number.isFinite(e.affected)&&e.affected!>0;
   const power=(radial?31:bracerDock?13:command?9:e.slot===8?sourceCollapse?35:64:major?42:e.slot===2?27:e.kind==='absorb'?25:20)*strength;
   // Rate/strength arbitration applies only to overlapping contacts.
   // A real subsequent impact across the street must own the same one
   // light immediately, not be hidden beneath an older remote blast.
   const sameIncident=cuePoint.distanceToSquared(e.point)<Math.max(.55,Math.min(2,flashRadius*.22))**2;
   if(flash>0&&sameIncident&&flashPower*flash/flashDuration>power*.9)return;
   flashSlot=e.slot;flashContact=e.slot===1&&e.kind==='impact'&&e.contact?.kind==='world';
   cuePoint.copy(e.point);if(flashContact&&e.direction)cuePoint.addScaledVector(e.direction,-.14);else cuePoint.y+=e.kind==='deform'?.75:radial?.28:.15;cueColor.set(radial?0x65ff9b:bracerDock?0xb3ffd0:command?0x29c77a:sourceCollapse?0xa1d88f:major?0xb0f888:e.kind==='absorb'?0x74f0b9:0x84ef61);
   flashDuration=radial?.30:bracerDock?.16:command?.18:e.slot===2?.25:e.slot===8?sourceCollapse?.27:.75:major?.62:flashContact?.64:.33;flash=flashDuration;flashPower=power;
   flashRadius=radial?clamp((e.radius??3.3)*1.55,4.5,8):bracerDock?2.7:command?2.8:e.slot===2?3.9:sourceCollapse?clamp((e.radius??3)*.78,4.1,7.8):clamp((e.radius??3)*1.6,4.5,major?18:10);
 }
 function setHeat(provider:((limit?:number)=>HeatSpot[])|undefined,camera:T.Camera){
   if(!provider){spots=[];actualBurning=0;return;}
   const all=provider(32).filter(s=>s.burning&&!s.frozen&&s.heat>.03&&s.point.distanceToSquared(camera.position)<110*110);
   actualBurning=all.length;
   const cap=quality==='low'?7:quality==='medium'?12:16;
   const selected:HeatSpot[]=[];for(const s of all){if(selected.length>=cap)break;if(selected.some(q=>q.point.distanceToSquared(s.point)<.46*.46))continue;selected.push(s);}
   spots=selected;
 }
 function heatMesh(camera:T.Camera){
   let f=0,m=0;const perSmoke=quality==='low'?2:3;
   for(const s of spots){
     const h=clamp(s.heat,.15,1),phase=seedFor(s.id),grass=s.material==='grass',base=grass?.50:s.material==='foliage'?.92:1.14;
     const dx=camera.position.x-s.point.x,dz=camera.position.z-s.point.z;
     rotation.setFromAxisAngle(up,Math.atan2(dx,dz));
     for(let j=0;j<2;j++){
       const phase2=phase+j*.618;const sway=Math.sin(time*(4.6+j*.8)+phase2*20),height=base*(.72+.32*h+.11*Math.sin(time*11+phase2*14));
       tmp.copy(s.point);tmp.x+=(j-.5)*base*.3+sway*.09;tmp.z+=Math.cos(time*3+phase2*7)*.08;tmp.y+=height*.35;
       scale.set(base*(.70+.1*sway),height,1);matrix.compose(tmp,rotation,scale);if(f<flames.instanceMatrix.count)flames.setMatrixAt(f++,matrix);
     }
     for(let j=0;j<perSmoke;j++){
       const life=(time*.35+phase+j/perSmoke)%1,rise=base*(.65+2.8*life),w=base*(1.15+life*2.5);
       tmp.copy(s.point);tmp.y+=rise;tmp.x+=base*life*(.5+.35*Math.sin(phase*10+j));tmp.z+=base*life*.24;
       let spread=w;
       if(harbour){
         // A low steady drift and one rolling eddy. Taper at both ends of
         // each card's life and as the camera crosses the plume.
         const swirl=phase*12+life*5.3+time*.56;
         tmp.x+=base*life*(life*1.24+Math.cos(swirl)*.31);
         tmp.z+=base*life*(Math.sin(swirl)*.44-.64*life);
         spread*=T.MathUtils.smoothstep(life,0,.19)*(1-T.MathUtils.smoothstep(life,.70,1))
                *T.MathUtils.smoothstep(camera.position.distanceToSquared(tmp),.17,2.9);
         if(spread<.015)continue;
       }
       scale.set(spread,spread*1.12,1);matrix.compose(tmp,camera.quaternion,scale);if(m<smoke.instanceMatrix.count)smoke.setMatrixAt(m++,matrix);
     }
   }
   flames.count=f;smoke.count=m;flames.visible=f>0;smoke.visible=m>0;if(f)flames.instanceMatrix.needsUpdate=true;if(m)smoke.instanceMatrix.needsUpdate=true;
 }
 function update(dt:number,camera:T.Camera,s:WorldHUDState|null,sockets:Sockets|null,provider?:((limit?:number)=>HeatSpot[]),frame?:ArcaneFrame){
   const step=clamp(dt,0,.12);glint=Math.max(0,glint-step);actorContactAge=Math.max(0,actorContactAge-step);optics.update(step,camera,frame);time+=step;heatRefresh+=step;
   if(heatRefresh>=.24||(!spots.length&&heatRefresh>.12)){heatRefresh=0;setHeat(provider,camera)}
   heatMesh(camera);
   const guardEnded=s?.selected===4&&s.active&&s.absorptionOpen===false;
   const stored=(s?.storedEnergy??0)>0;
   const held=!!s?.active&&!!sockets&&(!guardEnded||stored),slot=s?.selected??1,p=clamp(s?.progress??0);
   const both=held&&!guardEnded&&[2,3,4,6,8].includes(slot);
   activeHandCount=Number(held)+Number(both);
   const bindMachine=!!(held&&slot===3&&frame?.restraint?.kind==='bind'),bindActive=!!(held&&slot===3&&(bindMachine||frame?.bodies.some(b=>b.mode==='bind')));
   const stasisActive=!!(held&&slot===6&&s?.target&&(frame?.bodies.some(b=>b.mode==='stasis')||frame?.frozenMachine||frame?.shots.some(q=>q.stasisHeld)));
   targetFieldVisible=!!(held&&s?.target&&((slot===3&&((s.affectedNow??0)>0||bindActive))||(slot===6&&((s.stasisBodies??s.affectedNow??0)>0||stasisActive))));
   // A newly active, confirmed held power owns its local illumination.
   // End only a stale *different* flash, so it cannot reappear on release.
   const localOwner=held&&(slot===2&&frame?.guard||slot===3&&bindActive||slot===6&&stasisActive||slot===9&&frame?.channel||slot===10&&frame?.docking)?slot:0;
   // Show a genuinely new separate contact for its brief onset even if a different held field is already active. Then give the field the one light without a stale returning tail.
   if(localOwner&&flash>0&&flashSlot!==localOwner&&flashDuration-flash>.075){flash=0;flashSlot=0;flashPower=0;flashContact=false;}
   const luminousShot=frame?.shots.find(q=>q.owner==='player'&&!q.stasisHeld)??frame?.shots.find(q=>!q.stasisHeld);
   // End only the catching animation. Stored power still lights the left
   // gauntlet and can be released after the resource window has closed.
   trails.update(step,guardEnded?{...s,active:false}:s,sockets,frame,camera);boltContact.update(step,camera);
   flash=Math.max(0,flash-step);
   if(quality==='low'){receiver?.clear();light.intensity=handLight.intensity=beamLight.intensity=0;return;}
   if(held&&sockets){
     handLight.position.copy([2,4,5,7,10].includes(slot)?sockets.left:sockets.right);
     if(slot===11&&frame)handLight.position.copy(frame.feet).addScaledVector(up,1.18);
     if(both&&slot!==2&&slot!==4)handLight.position.lerp(sockets.left,.5);
     if(frame)handLight.position.addScaledVector(frame.forward,.135);
     const reserve=clamp((s?.storedEnergy??0)/65),transferring=slot===9&&!!frame?.channel;
     if(slot===9)handLight.position.copy(sockets.left);
     handLight.color.setHex(slot===4?0x36ffc8:slot===9?0xa0ff48:slot===8?0x87ff50:0x42ff80);
     handLight.distance=frame?.beam?6.2:slot===5?2.1:slot===3?3.2:slot===6?2.6:slot===4?3.4:slot===9?3.8:slot===8?4.2:4.6;
     if(frame?.beam)handLight.position.copy(frame.beam.start);
     handLight.intensity=T.MathUtils.lerp(handLight.intensity,frame?.beam?23+2.4*Math.sin(time*39):slot===4?1.4+12*reserve:slot===9?transferring?12:0:slot===8?3+15*p:slot===2?8:slot===5?1.1+p*.7:slot===3?3.2+p*1.6:slot===6?1.2:slot===7?3+p*2:slot===10?2+p*2:slot===11?3+p*8:3+p*7,decay(step,24));
   }else handLight.intensity*=Math.exp(-step*14);
   if(frame?.beam){
     const b=frame.beam,span=b.start.distanceTo(b.point);
     beamLight.color.setHex(0x45ff78);
     // Light at the ray's mid-near segment, even in a miss. Its location and
     // luminance derive from the live beam; it never creates damage or contact.
     beamLight.position.copy(b.start).lerp(b.point,Math.min(.43,4.0/Math.max(.01,span)));
     beamLight.distance=Math.min(6.8,4.3+span*.19);
     beamLight.intensity=(15+2*Math.sin(time*27)+1.3*Math.sin(time*51))*Math.min(1,span/.6);
   }else if(held&&slot===8&&s?.targetHit&&s.target){
     beamLight.position.fromArray(s.target);beamLight.position.y+=.15;beamLight.color.setHex(0x80ff60);beamLight.distance=4.1;beamLight.intensity=1.5+7*p;
   }else beamLight.intensity=0;
   if(actorContactAge>0&&(!frame?.beam?.hit||actorContactPoint.distanceToSquared(frame.beam.point)<2.2**2&&actorContactAge/actorContactLife>.52)){
     const f=actorContactAge/actorContactLife;light.position.copy(actorContactPoint);light.color.copy(actorContactTint);light.distance=actorContactRadius;light.intensity=actorContactPower*f*(.55+.45*f);
   }else if(frame?.beam?.hit){
     const b=frame.beam;light.position.copy(b.point).addScaledVector(b.dir,-.32);
     // The incandescent contact core is owned by the beam mesh. This light
     // paints nearby materials without turning whole building faces white.
     const near=clamp(camera.position.distanceTo(b.point)/8.4,.44,1);
     light.color.set(0x51de65);light.distance=7.0;light.intensity=(35+4.1*Math.sin(time*28)+1.7*Math.sin(time*51))*near;
   }else if(flash>0){const u=flash/flashDuration;light.position.copy(cuePoint);light.color.copy(cueColor);if(flashContact&&flashSlot===1)light.color.lerp(warmContact,.64*(1-u));light.distance=flashRadius;light.intensity=flashPower*u*u;}
   else if(frame?.guard){
     light.position.copy(frame.feet).addScaledVector(frame.forward,1.25);light.position.y=frame.feet.y+.59;
     light.intensity=0;
   }else if(bindActive&&frame){
     const pieces=frame.bodies.filter(b=>b.mode==='bind');light.position.set(0,0,0);let weight=0;
     for(const body of pieces){const mass=clamp(Math.cbrt(Math.max(.002,8*body.half.x*body.half.y*body.half.z)),.14,3);light.position.addScaledVector(body.position,mass);weight+=mass;}
     if(bindMachine&&frame.restraint){light.position.addScaledVector(tmp.copy(frame.restraint.base).addScaledVector(up,1.18),6);weight+=6;}
     light.position.divideScalar(Math.max(.14,weight));light.color.set(0x39be64);light.distance=5.4+Math.min(3.0,Math.sqrt(pieces.length)*.5);
     light.intensity=8.5+Math.min(9,weight*.24);
   }else if(stasisActive&&s?.target){
     light.position.fromArray(s.target);light.color.set(0x83bab1);light.distance=6.6;light.intensity=4.5;
   }else if(frame?.channel){
     light.position.copy(frame.channel);light.color.setHex(0x9fff33);light.distance=4.2;light.intensity=13-5*clamp((s?.storedEnergy??0)/65)+2*Math.sin(time*15);
   }else if(frame?.machine&&frame.machineSockets){
     const t=frame.rise??0,s=frame.machineSockets;
     light.position.copy(t<.27?s.kneeL:t<.63?s.hips:t<.82?s.chest:s.optic);
     light.color.set(0x49ee88);light.distance=4.9;light.intensity=(7+6*t)*(1+.16*Math.sin(time*17));
   }else if(frame?.armor&&frame.detached&&(frame.docking||held&&slot===10)){
     // Keep source metal readable and the immediate wrist/ground contact
     // illuminated without painting the whole road neon.
     light.position.copy(frame.armor);light.position.y+=.15;
     light.color.set(0x87ffb6);light.distance=2.4;light.intensity=(frame.docking?5.8:2.8)*(1+.14*Math.sin(time*17));
   }else if(frame?.machine){
     light.position.copy(frame.machine);light.position.y+=.32;
     light.color.set(0x49ff6f);light.distance=5.4;light.intensity=12+4*Math.sin(time*19);
   }else if(luminousShot){
     light.position.copy(luminousShot.pos);const k=luminousShot.patrolKind,heavy=k==='mech'||k==='tank'||k==='gunship'||k==='heavyDrone';light.color.set(luminousShot.owner==='enemy'?(k&&k!=='drone'?0xff8b59:0x78d7ff):0x34ff79);
     light.distance=heavy?6.0:4.45;light.intensity=heavy?13:9;
   }else if(frame?.sentinelIncident){
     // Same existing contact-light pool, subordinate to player effects.
     // No added shadow caster, renderer pass or full-screen threat glow.
     const a=frame.sentinelIncident;light.position.copy(a.point);light.color.copy(a.color);light.distance=a.distance;light.intensity=a.intensity;
   }else if(glint>0){
     light.position.copy(glintPoint);light.color.setHex(glass?0xb4ecff:0xff9e47);
     light.distance=glass?2.31:3.58;light.intensity=glintPower*(glint/(glass?.072:.102))**2
   }else light.intensity*=Math.exp(-step*17);
   receiver?.capture(handLight,beamLight,light);
 }
 function updateWarnings(dt:number,camera:T.Camera,feet:T.Vector3,units:readonly ThreatUnit[],shots:readonly ThreatShot[],paused:boolean,mode:MotionMode){
   threat.update(dt,camera,feet,units,shots,paused,mode);threatOverlay.render({indicators:threat.indicators(),damage:threat.damage()},mode,paused);
 }
 function contactSpill(point:T.Vector3,kind:'hostile'|'crash'|'armor',strength=.7){
   if(!point||!Number.isFinite(point.x+point.y+point.z+strength)||strength<=0)return false;
   const near=point.distanceToSquared(actorContactPoint)<1.6**2,power=(kind==='crash'?43:kind==='armor'?21:17)*clamp(strength,.22,1);
   if(near&&actorContactAge>0&&actorContactAge/actorContactLife>.58&&power<=actorContactPower*1.16)return false;
   if(kind==='crash'||kind==='armor')optics.contact(point,strength);
   actorContactPoint.copy(point);actorContactPoint.y+=kind==='crash'?.45:.10;actorContactTint.setHex(kind==='armor'?0xff9961:kind==='crash'?0xffc17f:0xaaffb7);
   actorContactPower=power;actorContactRadius=kind==='crash'?7.1:kind==='armor'?3.8:4.5;actorContactAge=actorContactLife=kind==='crash'?.50:.26;actorContactCount++;return true;
 }
 const stats=()=>({actorSpill:{events:actorContactCount,remaining:actorContactAge},threatFeedback:threat.stats(),incidentExposure:optics.stats(),cueCount,cueCounts:{...cueCounts},lastCue:lastKind,lastSlot,activeHands:activeHandCount,targetFieldVisible,...trails.stats(),burningHotspots:actualBurning,renderedHotspots:spots.length,flameInstances:flames.count,smokeInstances:smoke.count,activeIncidentLight:light.intensity>.03,incidentIntensity:light.intensity,incidentPoint:light.intensity>.03?light.position.toArray():null,handLight:handLight.intensity,beamLight:beamLight.intensity,quality,boltContact:boltContact.stats(),drawCallBudget:18});
 const dispose=()=>{receiver?.clear();threatOverlay.dispose();group.removeFromParent();trails.dispose();boltContact.dispose();plane.dispose();fireTex.dispose();smokeTex.dispose();flames.material.dispose();smoke.material.dispose();};
 const clearBoltContact=(point:T.Vector3,radius=11)=>{boltContact.clearNear(point,radius);if(flashContact&&cuePoint.distanceToSquared(point)<=radius*radius){flash=0;flashSlot=0;flashPower=0;flashContact=false;}};
 return {cue,update,bindReturns,contactSpill,shardLight,updateWarnings,armorHit:threat.armorHit,threatSound:threat.sound,setQuality,reset,stats,clearBoltContact,renderView:optics.renderView,dispose};
}

