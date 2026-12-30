import * as T from 'three';
import type {MissionView,MissionPoint} from './mission-black-relay';
import './mission-black-relay.css';
const time=(s:number)=>Math.floor(s/60).toString().padStart(2,'0')+':'+Math.floor(s%60).toString().padStart(2,'0');
export function createBlackRelayUI(root:HTMLElement,actions:{start:()=>void;retry:()=>void;exit:()=>void}){
 const el=document.createElement('div');el.className='mr-ui';el.dataset.phase='briefing';
 el.innerHTML='<aside class="mr-card" role="region" aria-label="Black Relay mission"><header><span>DOMINION / BLACK RELAY</span><time>00:00</time></header><div class="mr-progress" aria-label="Mission progress"><i></i><i></i><i></i><i></i></div><h2></h2><p class="mr-description"></p><p class="mr-hint"></p><p class="mr-telemetry"></p><div class="mr-actions"><button data-action="start">Deploy</button><button data-action="retry">Retry mission</button><button data-action="exit">Free sandbox</button></div></aside><div class="mr-markers" aria-hidden="true"></div>';
 root.appendChild(el);
 const card=el.querySelector<HTMLElement>('.mr-card')!,markers=el.querySelector<HTMLElement>('.mr-markers')!,
 heading=el.querySelector<HTMLElement>('h2')!,description=el.querySelector<HTMLElement>('.mr-description')!,hint=el.querySelector<HTMLElement>('.mr-hint')!,telemetry=el.querySelector<HTMLElement>('.mr-telemetry')!,timer=el.querySelector<HTMLElement>('time')!,
 start=el.querySelector<HTMLButtonElement>('[data-action=start]')!,retry=el.querySelector<HTMLButtonElement>('[data-action=retry]')!,exit=el.querySelector<HTMLButtonElement>('[data-action=exit]')!,steps=Array.from(el.querySelectorAll<HTMLElement>('.mr-progress i'));
 const nodes=new Map<string,HTMLElement>(),scratch=new T.Vector3(),world=new T.Vector3(),front=new T.Vector3(),delta=new T.Vector3();
 let lastPhase='',lastTitle='',lastDescription='',lastHint='',lastTelemetry='',lastTime='';
 function click(e:MouseEvent){const button=(e.target as HTMLElement)?.closest<HTMLElement>('button[data-action]');if(!button)return;e.preventDefault();e.stopPropagation();button.blur();const kind=button.dataset.action as keyof typeof actions;actions[kind]?.()}
 function stop(e:Event){if((e.target as HTMLElement)?.closest?.('.mr-card'))e.stopPropagation();}
 el.addEventListener('click',click);el.addEventListener('pointerdown',stop);el.addEventListener('mousedown',stop);
 function render(view:MissionView,camera:T.Camera,player:MissionPoint){
   if(view.phase!==lastPhase){el.dataset.phase=view.phase;lastPhase=view.phase;start.hidden=!view.startable;retry.hidden=!view.retryable;exit.hidden=!(view.startable||view.retryable);}
   if(view.title!==lastTitle){heading.textContent=view.title;lastTitle=view.title}
   if(view.description!==lastDescription){description.textContent=view.description;lastDescription=view.description}
   if(view.hint!==lastHint){hint.textContent=view.hint;lastHint=view.hint}
   const t=time(view.elapsed);if(t!==lastTime){timer.textContent=t;lastTime=t}
   const info=view.phase==='briefing'?'Physical objectives • Two real encounters • Single active Sentinel':view.phase==='complete'||view.phase==='failed'?
     (view.route?'Route: '+(view.route==='recovery'?'Recovered core':'Physical breach')+' · ':'')+'Armor '+Math.round(view.health)+'% · '+view.releasedPieces+' source pieces released':
     'Hostiles '+view.defeats+'/2 · '+(view.route?view.route.toUpperCase():'Choose approach');
   if(info!==lastTelemetry){telemetry.textContent=info;lastTelemetry=info}
   for(let i=0;i<steps.length;i++)steps[i].dataset.state=view.phase==='complete'||i+1<view.step?'done':i+1===view.step?'current':'next';
   camera.getWorldDirection(front);const ids=new Set(view.markers.map(m=>m.id));
   for(const [id,node] of nodes)if(!ids.has(id)){node.remove();nodes.delete(id)}
   for(const marker of view.markers){
     let node=nodes.get(marker.id);
     if(!node){node=document.createElement('div');node.className='mr-objective';node.dataset.kind=marker.kind;node.innerHTML='<i></i><b></b><small></small>';markers.appendChild(node);nodes.set(marker.id,node)}
     const distance=Math.hypot(marker.point[0]-player[0],marker.point[1]-player[1],marker.point[2]-player[2]);
     world.fromArray(marker.point);delta.copy(world).sub(camera.position);const behind=delta.dot(front)<0;
     scratch.copy(world).project(camera);let x=scratch.x,y=scratch.y;
     if(behind){x*=-1;y*=-1}
     const off=behind||Math.abs(x)>.96||Math.abs(y)>.89;if(!Number.isFinite(x+y)){node.hidden=true;continue}
     node.hidden=false;node.dataset.offscreen=off?'yes':'no';const left=Math.max(7,Math.min(93,50+47*x)),top=Math.max(15,Math.min(80,50-45*y));
     node.style.left=left.toFixed(2)+'%';node.style.top=top.toFixed(2)+'%';
     node.querySelector('b')!.textContent=(off?(Math.abs(x)>Math.abs(y)?x<0?'◀ ':'▶ ':y>0?'▲ ':'▼ '):'')+marker.label;
     node.querySelector('small')!.textContent=Math.round(distance)+' m';
   }
 }
 function dispose(){el.removeEventListener('click',click);el.removeEventListener('pointerdown',stop);el.removeEventListener('mousedown',stop);el.remove()}
 return {render,dispose};
}
