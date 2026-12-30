import {MathUtils,Vector3} from 'three';
import type {DestructionImpact} from './impact-fx.ts';

// Additive solver metadata agreed with the destruction owner. The optional
// fields are never treated as SI force/mass values: the sandbox solver uses
// a gameplay proxy and approximate raw one-step contact impulse.
type SourceEvent=DestructionImpact & {
 source?:{id:string;actor?:number;cause?:'direct'|'lost-support'|'field'|'impact';proxyMass:number;structural:boolean;releaseSpeed?:number};
 contact?:{force:number;speed:number;grounded:boolean;phase?:'impact'|'settling';againstSourceId?:string};
};
type Mode='full'|'reduced'|'off';
type Candidate={hit:number;collapse:number;direction:number;kind:'release'|'contact';id:string|null;distance:number;impulse:number;proxyMass:number;cause:string|null;grounded:boolean;structural:boolean;phase:string|null};
const clamp=(v:number,a=0,b=1)=>MathUtils.clamp(v,a,b);
const num=(v:number|undefined,d=0)=>typeof v==='number'&&Number.isFinite(v)?v:d;
const TAU=Math.PI*2;
const UP=new Vector3(0,1,0);
const relative=new Vector3(),right=new Vector3(),chest=new Vector3();

/**
 * Read-only optical response to actual source body wake/support loss and
 * solver contacts. Two damped bands: immediate short pressure/wrist-level
 * vibration, then slower collapse weight. No random cast shake, camera
 * translation, input change, simulation slow-motion or artificial impact.
 */
export function createSourceCollapseFeel(){
 const pending=new Map<string,Candidate>(),LIMIT=32;
 let hit=0,collapse=0,hitPhase=0,collapsePhase=0,hitSign=1,collapseSign=1,sinceHit=10,sinceCollapse=10;
 let impulseBursts=0,sourceEvents=0,releaseEvents=0,contactEvents=0,supportLossEvents=0,groundContacts=0;
 let last:Candidate|null=null,lastRealContact:Candidate|null=null,distinct=0,hitRoll=0,collapseRoll=0,vibration=0,fov=0,roll=0,peakRoll=0,peakCollapse=0,peakHit=0;
 function clear(){
  pending.clear();hit=collapse=hitPhase=collapsePhase=hitRoll=collapseRoll=vibration=fov=roll=0;
  hitSign=collapseSign=1;sinceHit=10,sinceCollapse=10;distinct=0;
 }
 function reset(){clear();impulseBursts=sourceEvents=releaseEvents=contactEvents=supportLossEvents=groundContacts=0;last=lastRealContact=null;peakRoll=peakCollapse=peakHit=0;}
 function add(event:SourceEvent,player:Vector3,forward:Vector3){
  if(!event.position||!Number.isFinite(event.position.x+event.position.y+event.position.z+event.energy+event.size)||event.energy<0)return false;
  if(event.kind!=='release'&&event.kind!=='contact')return false;
  const source=event.source,cause=source?.cause??null,isContact=event.kind==='contact',structural=source?.structural??!!event.fractured;
  const grounded=event.contact?.grounded??!!event.groundedContact,scale=clamp(event.size,.04,10);
  const mass=clamp(num(source?.proxyMass,.075*scale**3),.015,60),heft=clamp(Math.log1p(mass)/Math.log1p(6));
  const dist=event.position.distanceTo(chest.copy(player).addScaledVector(UP,1.15));
  // Larger actual bodies transmit over longer distances; still fade hard to
  // zero outside a finite local radius. Three-dimensional distance includes
  // height, so airborne observers far above the ground aren't vibrated.
  const range=(structural?17:9.5)+heft*(structural?17:8.5);
  const att=Math.pow(clamp(1-dist/range),1.50)/(1+.068*dist);
  if(att<=0)return false;
  const energy=clamp(event.energy);
  const rawForce=event.contact?.force,measured=typeof rawForce==='number'&&Number.isFinite(rawForce);
  const solverImpulse=isContact?Math.max(0,measured?rawForce/60:energy*3):0;
  const releaseSpeed=clamp(num(source?.releaseSpeed,energy*8),0,30);
  let h=0,c=0;
  if(isContact){
   // Force reports are exact events from Rapier/GPU, not guessed damage.
   // Small resting-support force and incidental contacts should stay quiet.
   if(solverImpulse<.085)return false;
   const contactWeight=1-Math.exp(-Math.sqrt(solverImpulse/2.2)*1.35);
   const material=event.material==='glass'?.50:event.material==='wood'?.75:event.material==='metal'?.92:1;
   h=contactWeight*att*(.52+.48*heft)*material;
   if(structural||heft>.64)c=contactWeight*att*(.34+.66*heft)*(grounded?.98:.52)*material;
   if(event.contact?.phase==='settling'){h*=.36;c*=.62;} // actual low-speed post-contact, not a second impact
  }else if(cause==='lost-support'){
   // This body becomes dynamic because its real supports failed. Gravity
   // creates the later shock; the zero-kick wake is only a soft creak/roll.
   if(structural)c=att*(.10+.19*heft);
  }else{
   const momentum=mass*releaseSpeed,weight=clamp(Math.log1p(momentum)/Math.log1p(15));
   const direct=clamp(.24*energy+.76*weight);
   h=direct*att*(.62+.38*heft)*(cause==='field'?.25:cause==='impact'?.74:1);
   if(structural&&cause!=='field')c=direct*att*(.18+.46*heft);
  }
  if(h<.033&&c<.037)return false;
  const direction=(()=>{
   relative.copy(event.position).sub(player);relative.y=0;
   right.crossVectors(forward,UP);if(right.lengthSq()<1e-8)right.set(1,0,0);else right.normalize();
   return relative.lengthSq()>1e-8?right.dot(relative.normalize()):0;
  })();
  // Distinct real source IDs may reinforce the same pressure wave, but
  // repeated collider callbacks for the same source are coalesced, never
  // added. With no source ID the fallback remains strongest-only.
  const id=source?.id??null,key=(id??'unidentified')+':'+event.kind;
  const q:Candidate={hit:clamp(h),collapse:clamp(c),direction,kind:event.kind,id,distance:dist,impulse:solverImpulse,proxyMass:mass,cause,grounded,structural,phase:event.contact?.phase??null};
  const strength=(o:Candidate)=>Math.max(o.hit,o.collapse);
  const prior=pending.get(key);
  if(prior){
   if(strength(q)>strength(prior))pending.set(key,{...q,hit:Math.max(q.hit,prior.hit),collapse:Math.max(q.collapse,prior.collapse)});
   else {prior.hit=Math.max(prior.hit,q.hit);prior.collapse=Math.max(prior.collapse,q.collapse)}
  }else if(pending.size<LIMIT)pending.set(key,q);
  else{
   let weakKey='',weak=Infinity;for(const [k,p]of pending){if(strength(p)<weak){weak=strength(p);weakKey=k}}
   if(strength(q)>weak){pending.delete(weakKey);pending.set(key,q)}
  }
  sourceEvents++;if(isContact){lastRealContact=q;contactEvents++;if(grounded)groundContacts++;}else{releaseEvents++;if(cause==='lost-support')supportLossEvents++;}
  return true;
 }
 function update(dt:number,mode:Mode='full',paused=false,close=false){
  dt=clamp(num(dt),0,.10);
  if(paused||mode==='off'){clear();return {roll:0,fov:0,burst:false,kind:null as Candidate['kind']|null};}
  sinceHit+=dt;sinceCollapse+=dt;
  let burst=false,kind:Candidate['kind']|null=null;
  if(pending.size){
   let dominantHit:Candidate|null=null,dominantCollapse:Candidate|null=null,hitSq=0,collapseSq=0;distinct=pending.size;
   for(const p of pending.values()){hitSq+=p.hit*p.hit;collapseSq+=p.collapse*p.collapse;if(!dominantHit||p.hit>dominantHit.hit)dominantHit=p;if(!dominantCollapse||p.collapse>dominantCollapse.collapse)dominantCollapse=p;}
   const h=dominantHit?.hit??0,c=dominantCollapse?.collapse??0;
   // Physically separate impulses reinforce, but do not grow linearly with
   // fragment number. The bounded strongest + RMS residual is frame-safe.
   const addHit=clamp(h+.19*Math.sqrt(Math.max(0,hitSq-h*h)));
   const addCollapse=clamp(c+.25*Math.sqrt(Math.max(0,collapseSq-c*c)));
   if(addHit>.035){
    if(sinceHit>=.105||addHit>hit*1.45){
     hitPhase=0;sinceHit=0;hitSign=Math.abs(dominantHit!.direction)>.08?Math.sign(dominantHit!.direction):-hitSign;
     burst=true;kind=dominantHit!.kind;impulseBursts++;last=dominantHit;
    }
    hit=clamp(Math.max(hit,addHit)+.13*addHit*(1-hit));
   }
   if(addCollapse>.037){
    const physicalSlam=dominantCollapse!.kind==='contact'&&dominantCollapse!.grounded&&dominantCollapse!.phase!=='settling'&&addHit>.35&&addCollapse>collapse*1.3&&sinceCollapse>=.18;
    // Re-phase only an independently strong real floor collision, so its
    // first pressure wave cannot be cancelled by the prior falling creak.
    if(collapse<.055||physicalSlam){collapsePhase=.028;collapseSign=Math.abs(dominantCollapse!.direction)>.08?Math.sign(dominantCollapse!.direction):hitSign;if(physicalSlam)sinceCollapse=0;}
    collapse=clamp(Math.max(collapse,addCollapse)+.16*addCollapse*(1-collapse));
    if(!burst&&addHit<=.035&&addCollapse>.055&&sinceCollapse>=.18){sinceCollapse=0;last=dominantCollapse;kind=dominantCollapse!.kind;burst=true;impulseBursts++;}
   }
   pending.clear();
  }
  // Short tactile pressure pulse, then two lower-frequency damped bands.
  // Frequencies stay readable at the real ~35–50 FPS target; no per-frame
  // random shake, no alias-heavy 30 Hz sine, no unbounded rotation.
  const high=hit*(.93*Math.cos(TAU*8.8*hitPhase)+.29*Math.sin(TAU*5.7*hitPhase));
  const weight=collapse*(1.19*Math.sin(TAU*2.7*collapsePhase+.38)+.32*Math.sin(TAU*4.2*collapsePhase+.97));
  const closeScale=close?.60:1,reduced=mode==='reduced';
  vibration=high*closeScale*(reduced?.20:1);
  hitRoll=hitSign*1.33*vibration;
  collapseRoll=collapseSign*weight*closeScale*(reduced?.56:1);
  roll=clamp(hitRoll+collapseRoll,-2.18,2.18);
  fov=clamp((hit*(1.40+.45*Math.cos(TAU*8.8*hitPhase))*(reduced?.46:1)+collapse*(.40+.41*Math.sin(TAU*2.7*collapsePhase+.25))*(reduced?.58:1))*closeScale,-.24,2.65);
  peakRoll=Math.max(peakRoll,Math.abs(roll));peakHit=Math.max(peakHit,hit);peakCollapse=Math.max(peakCollapse,collapse);
  hitPhase+=dt;collapsePhase+=dt;hit*=Math.exp(-dt*12.5);collapse*=Math.exp(-dt*3.9);
  if(hit<.00025)hit=0;if(collapse<.00025)collapse=0;
  return {roll,fov,burst,kind};
 }
 const stats=()=>({sourceEvents,releaseEvents,contactEvents,supportLossEvents,groundContacts,impulseBursts,distinctSourcesLastFrame:distinct,
  transient:hit,collapse,sourceVibration:vibration,transientRollDeg:hitRoll,collapseRollDeg:collapseRoll,sourceRollDeg:roll,sourceFovDeg:fov,peakRollDeg:peakRoll,peakTransient:peakHit,peakCollapse,
  lastSource:last&&{id:last.id,kind:last.kind,cause:last.cause,distance:last.distance,approxSolverImpulse:last.impulse,proxyMass:last.proxyMass,grounded:last.grounded,structural:last.structural,phase:last.phase},lastContact:lastRealContact&&{id:lastRealContact.id,approxSolverImpulse:lastRealContact.impulse,proxyMass:lastRealContact.proxyMass,grounded:lastRealContact.grounded,phase:lastRealContact.phase,distance:lastRealContact.distance}});
 return {add,update,clear,reset,stats};
}
