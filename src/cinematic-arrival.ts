import * as T from 'three';
import './cinematic-arrival.css';
import {arrivalPose,smooth,type ArrivalRay} from './arrival-camera.ts';
export function createCityArrival(root:HTMLElement,allowed:()=>boolean,baseMode:()=>string,initial=true){
 const el=document.createElement('div');el.className='city-arrival';el.hidden=true;el.setAttribute('aria-hidden','true');el.innerHTML='<div class="ca-vignette"></div><div class="ca-top">A DOMINION STORY <i></i> CITY WATCH</div><div class="ca-title"><span>THE CITY REMEMBERS</span><strong>DOMINION</strong><small>PROTECT THE CITY. HOLD THE LINE.</small></div><div class="ca-bottom"><span>Town10 / City Watch</span><b>Any input to begin · I to replay</b></div>';root.appendChild(el);
 const title=el.querySelector<HTMLElement>('.ca-title')!;let active=false,elapsed=0,side:1|-1=1,autoPlayed=false,autoPending=false,generation=0,blockedFrames=0,lastDistance=0,lens=new T.PerspectiveCamera();
 function stop(){active=false;el.hidden=true;elapsed=0}
 function start(){if(!allowed())return false;active=true;elapsed=0;generation++;blockedFrames=0;el.hidden=false;el.dataset.stage='title';title.style.opacity='1';return true}
 function onKey(e:KeyboardEvent){autoPending=false;if(e.code==='KeyI'&&!e.repeat&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!(e.target as HTMLElement)?.matches?.('input,textarea,select,[contenteditable=true]')){if(active){e.preventDefault();e.stopImmediatePropagation();stop()}else if(start()){e.preventDefault();e.stopImmediatePropagation()}return}if(active&&!e.repeat){stop();if(e.code==='Escape'||e.code==='Enter'){e.preventDefault();e.stopImmediatePropagation()}}}
 function onPointer(e:PointerEvent){autoPending=false;if(active){stop();e.preventDefault();e.stopImmediatePropagation()}}
 const blur=()=>stop();window.addEventListener('keydown',onKey,true);window.addEventListener('pointerdown',onPointer,true);window.addEventListener('blur',blur);window.addEventListener('doom:menu',blur);document.addEventListener('visibilitychange',blur);
 if(initial){try{autoPending=!sessionStorage.getItem('dominion.arrival.v2')}catch{autoPending=true}} 
 function render(base:T.PerspectiveCamera,feet:T.Vector3,look:T.Vector3,dt:number,ray:ArrivalRay){
  if(autoPending&&allowed()){autoPending=false;try{sessionStorage.setItem('dominion.arrival.v2','1')}catch{}autoPlayed=start()}if(!active)return base;if(!allowed()){stop();return base}elapsed+=Math.min(.10,Math.max(0,dt));const mode=baseMode(),duration=mode==='full'?4.8:2.1,t=elapsed/duration;if(t>=1){stop();return base}
  el.dataset.stage=t>.66?'departure':'title';title.style.opacity=String(1-smooth((t-.52)/.25));if(mode!=='full')return base;
  let shot=arrivalPose(base,feet,look,t,ray,side);if(shot.blocked){const other=arrivalPose(base,feet,look,t,ray,side===1?-1:1);if(!other.blocked){shot=other;side=side===1?-1:1}else blockedFrames++}
  lens.copy(shot.camera);lastDistance=lens.position.distanceTo(feet);return lens;
 }
 return {render,start,stop,stats:()=>({active,elapsed,autoPlayed,generation,blockedFrames,lastDistance}),dispose(){stop();window.removeEventListener('keydown',onKey,true);window.removeEventListener('pointerdown',onPointer,true);window.removeEventListener('blur',blur);window.removeEventListener('doom:menu',blur);document.removeEventListener('visibilitychange',blur);el.remove()}};
}
