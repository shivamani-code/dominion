import {PerspectiveCamera,Vector3} from 'three';
import type {PlayerController} from '../player.ts';

/** Start the simulation and the title orbit at the same airborne location. */
export function skylineArrival(player:PlayerController,southEdge:number){
 // Reserve room for the chase camera and immediate backwards flight.
 const approach=Math.min(145,southEdge-20);
 const lens=new PerspectiveCamera(),feet=new Vector3(-22,154,approach),focus=new Vector3();
 player.startSkyHover?.(feet);
 const transition=new PerspectiveCamera(),tracking=new Vector3();
 const ease=(x:number)=>x*x*x*(10+x*(-15+6*x));
 let time=0,visible=false,finished=false,progress=0;
 function pose(base:PerspectiveCamera,elapsed:number,mode:string){
  const dt=mode==='off'?0:Math.min(elapsed,.045)*(mode==='reduced'?.23:1);
  time+=dt;visible=true;
  // Start on the cape in three-quarter profile, then crane up to reveal the harbour.
  const reveal=mode==='full'?ease(Math.min(1,time/5.2)):1;
  const angle=.09+.16*Math.sin(.15*time)-.42*(1-reveal);
  const radius=3.12+1.48*reveal+.08*Math.sin(.31*time);
  const altitude=154+.075*Math.sin(1.56*time)+.023*Math.sin(2.28*time);
  feet.y=altitude;
  player.titleHover?.(feet,time,dt);
  focus.copy(feet);focus.y=155.12+.032*Math.sin(time*1.56);
  lens.copy(base,false);
  lens.position.set(feet.x+radius*Math.sin(angle),focus.y+.86+.46*reveal+.09*Math.sin(time*.29),feet.z+radius*Math.cos(angle));
  lens.lookAt(focus);
  lens.fov=46+10*reveal;lens.zoom=1;
  const shift=(base.aspect<1.15?.105:.174)*(.7+.3*reveal);
  lens.setViewOffset(1000*base.aspect,1000,-shift*1000*base.aspect,0,1000*base.aspect,1000);
  lens.updateProjectionMatrix();lens.updateMatrixWorld(true);
  return lens
 }
 function leave(mode:string){
  player.titleHover?.(null,0,0);visible=false;finished=true;
  progress=mode==='off'?1:0;
 }
 // Blend live cameras without copying WebGL pixels into a canvas.
 function blend(target:PerspectiveCamera,elapsed:number){
  if(progress>=1)return target;
  progress=Math.min(1,progress+Math.min(elapsed,.05)/.82);
  const t=ease(progress);
  transition.copy(target,false);
  // Follow movement immediately even if the player boosts during the blend.
  tracking.subVectors(player.position,feet).add(lens.position);
  transition.position.lerpVectors(tracking,target.position,t);
  transition.quaternion.slerpQuaternions(lens.quaternion,target.quaternion,t);
  const a=lens.projectionMatrix.elements,b=transition.projectionMatrix.elements;
  for(let i=0;i<16;i++)b[i]=a[i]+(b[i]-a[i])*t;
  transition.projectionMatrixInverse.copy(transition.projectionMatrix).invert();
  transition.updateMatrixWorld(true);
  return transition
 }
 return {pose,leave,blend,feet,get visible(){return visible},get finished(){return finished},stats:()=>({visible,finished,time,feet:feet.toArray(),lens:lens.position.toArray()})}
}
