import {Vector3} from 'three';
/** Read-only immediate recoil from a real heightfield edit. A broad blast
 * that hits the sky or an unreleased wall cannot create this effect.
 * Radius, amount of changed terrain and distance drive a bounded impulse. */
export type TerrainCommit={kind:string;slot:number;point:{x:number;y:number;z:number};radius?:number;affected?:number;strength?:number};
const clamp=(x:number,a=0,b=1)=>Math.min(b,Math.max(a,x)),tau=2*Math.PI;
export function terrainCommitStrength(e:TerrainCommit){
 if(e.kind!=='deform'||e.slot!==8||!e.point||!Number.isFinite(e.point.x+e.point.y+e.point.z)||!Number.isFinite(e.affected)||e.affected!<=0)return 0;
 // Sample count isn't mass or physical energy. Saturate early so tessellation
 // density never determines a larger camera kick for the same street.
 const cover=clamp(Math.log2(1+e.affected!)/8);
 const power=Number.isFinite(e.strength)?clamp(e.strength!>1?e.strength!/90:e.strength!,.12):.8;
 return (.36+.64*cover)*(.45+.55*power);
}
export function createTerrainContactFeel(){
 const chest=new Vector3(),offset=new Vector3(),right=new Vector3(),lastPosition=new Vector3(),up=new Vector3(0,1,0);
 let peak=0,peakFov=0,peakRoll=0,since=1,phase=1,direction=1,level=0,roll=0,fov=0,triggers=0,sample=0,distance=0;const duration=.95;
 function clear(){since=phase=1;level=roll=fov=0;distance=sample=0}
 function reset(){clear();peak=peakFov=peakRoll=triggers=0}
 function add(e:TerrainCommit&{point:Vector3},player:Vector3,forward:Vector3,flying:boolean){
   const strength=terrainCommitStrength(e);if(!strength||![player.x,player.y,player.z,forward.x,forward.y,forward.z].every(Number.isFinite))return false;
   const d=e.point.distanceTo(chest.copy(player).addScaledVector(up,1.025)),range=22,att=clamp(1-d/range)**1.08;
   const weight=strength*att*(flying?.37:1);if(weight<.06||since<.1&&lastPosition.distanceToSquared(e.point)<2.25&&weight<level*1.35)return false;
   right.crossVectors(forward,up).normalize();offset.copy(e.point).sub(player);offset.y=0;
   const lateral=offset.lengthSq()>.01?offset.normalize().dot(right):0;
   direction=Math.abs(lateral)>.11?Math.sign(lateral):-direction;triggers++;sample=e.affected!;distance=d;lastPosition.copy(e.point);phase=since=0;level=Math.max(level*.65,weight);peak=Math.max(peak,level);return true;
 }
 function update(dt:number,mode:'full'|'reduced'|'off',paused:boolean,close:boolean){
   if(paused||mode==='off'){clear();return {roll:0,fov:0}}
   if(phase>=duration){roll=fov=0;return {roll,fov}}
   const t=phase;
   // A coherent single pressure rebound, not arbitrary multi-axis camera
   // jitter. Very fast widening gives mass; a slower negative rebound returns
   // the eye to normal optics. Ground location and line of aim stay unchanged.
   const onset=Math.exp(-t*8.8)*(3.75*Math.cos(t*tau*1.65)+.64*Math.sin(t*tau*2.4));
   const follow=1.48*Math.exp(-t*3.8)*Math.sin(t*tau*2.1+.25);
   const scale=close?.64:1,access=mode==='reduced'?.56:1;
   fov=clamp(level*(onset+follow)*scale*access,-1.2,4.2);
   roll=direction*level*(.88*Math.exp(-t*10)*Math.cos(t*tau*6.1)+1.43*Math.exp(-t*4.8)*Math.sin(t*tau*2.9+.3))*scale*access;
   peakFov=Math.max(peakFov,Math.abs(fov));peakRoll=Math.max(peakRoll,Math.abs(roll));
   phase+=clamp(dt,0,.10);since+=clamp(dt,0,.10);
   if(phase>=duration)level=0;
   return {fov,roll};
 }
 return {add,update,reset,clear,stats:()=>({triggers,peak,peakFov,peakRoll,level,phase,fov,roll,changedSamples:sample,distance})};
}
