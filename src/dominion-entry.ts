import type {PatrolCareer} from './patrol-career.ts';
import './dominion-entry.css';
type Mode='battle'|'roam';
const stages=[
 {match:/graphics|renderer/i},
 {match:/city district/i},
 {match:/structural|simulation/i},
 {match:/armor|motion/i},
 {match:/sorcery|sentinel|opponent/i},
 {match:/pedestrian|routes|traffic/i}
];
/** A minimal title over the actual scene. Progress is observed initialization
 * milestones, not a simulated timer or network-percentage claim. */
export function createDominionEntry(root:HTMLElement,book:PatrolCareer,actions:{start:(mode:Mode)=>void;settings:()=>void}){
 const el=document.createElement('section');el.setAttribute('aria-label','DOMINION title screen');el.className='dominion-entry';el.dataset.status='loading';
 el.innerHTML='<div class="de-scrim"></div><div class="de-frame"><div class="de-body"><h1>DOMINION</h1><div class="de-status" aria-live="polite"><p class="de-stage">Loading game...</p><div class="de-steps" role="progressbar" aria-label="Completed loading milestones" aria-valuemin="0" aria-valuemax="6" aria-valuenow="0"><i></i></div></div><div class="de-actions" hidden><button type="button" class="de-start" disabled><b>Start Battle</b></button><button type="button" class="de-roam" disabled>Free roam</button><button type="button" class="de-settings" disabled>Settings</button></div></div></div>';
 root.append(el);
 const q=<T extends HTMLElement=HTMLElement>(selector:string)=>el.querySelector<T>(selector)!;
 const start=q<HTMLButtonElement>('.de-start'),roam=q<HTMLButtonElement>('.de-roam'),settings=q<HTMLButtonElement>('.de-settings'),stage=q('.de-stage'),bar=q('.de-steps'),menu=q('.de-actions'),status=q('.de-status');
 let index=-1,ready=false;
 function label(){
  const c=book.state.campaign;q('.de-start b').textContent=c.stage==='complete'?'Replay Battle':c.stage==='idle'?'Start Battle':'Continue Battle';
 }
 function paint(complete:number){bar.setAttribute('aria-valuenow',String(complete));(bar.firstElementChild as HTMLElement).style.transform='scaleX('+complete/stages.length+')'}
 function loading(t:string){
  ready=false;el.dataset.status='loading';el.hidden=false;start.disabled=roam.disabled=settings.disabled=true;menu.hidden=true;status.hidden=false;
  const i=stages.findIndex(s=>s.match.test(t));if(i>=0)index=Math.max(index,i);stage.textContent=index<0?'Loading game...':['Loading game…','Loading city…','Loading city…','Loading character…','Loading game…','Loading city…'][index];paint(Math.max(0,index));
 }
 function finish(){
  ready=true;el.hidden=false;el.dataset.status='ready';paint(stages.length);status.hidden=true;menu.hidden=false;label();
  start.disabled=roam.disabled=settings.disabled=false;start.focus({preventScroll:true});
 }
 function error(t:string){ready=false;el.dataset.status='error';el.hidden=false;status.hidden=false;menu.hidden=true;stage.textContent=t||'Could not load game';start.disabled=roam.disabled=settings.disabled=true}
 const enter=(mode:Mode,e?:Event)=>{e?.preventDefault();e?.stopPropagation();if(!ready||el.hidden)return;actions.start(mode)};
 start.addEventListener('click',e=>enter('battle',e));roam.addEventListener('click',e=>enter('roam',e));settings.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(ready)actions.settings()});
 return {loading,ready:finish,error,label,hide(){el.hidden=true},show(){finish()},enter:()=>enter('battle'),active:()=>!el.hidden,dispose(){el.remove()}};
}
