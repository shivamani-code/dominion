import './sandbox.css';
import type { Quality } from './lighting';
import type { MotionMode } from './camera-feel';
import type { HUDState } from './ui';

export interface SandboxHUDState{
 enabled:boolean;selected:number;active:boolean;progress:number;seconds:number;energy:number;
 opponentEnabled:boolean;cooldown:number;name:string;lastCast:unknown;
 casts:number;fieldAffected:number;fieldReleased:number;fieldBursts:number;
 affectedNow:number;fieldAvailable:boolean;target:readonly number[]|null;targetHit:boolean;
 restored:number;lastRestored:number;restoreAttempt?:number;restoreMessage?:string;restoreCode?:string;
}
type Options={
 onReset:()=>void;onQuality:(q:Quality)=>void;onMotion:(m:MotionMode)=>void;
 onSelect:(slot:number)=>boolean;onToggleOpponent:()=>void;
 initialQuality:Quality;initialMotion:MotionMode;
};
const powers=[
 {name:'Bolt',glyph:'M13.5 2 4.5 13h6l-1 9L20 10h-7l.5-8Z',hint:'Tap to fire; hold to charge the projectile.'},
 {name:'Rupture',glyph:'M12 3 12 8M21 12h-5M12 21v-5M3 12h5M7 7l2 2m8-2-2 2m2 8-2-2m-8 2 2-2M9 12l3-3 3 3-3 3Z',hint:'Aim at a real object or structure; hold, then release outward.'},
 {name:'Grasp',glyph:'M4 5c0 5 2 7 5 9l3 3 3-3c3-2 5-4 5-9M7 8l1 4 4 3 4-3 1-4M12 2v8M5 20l7-3 7 3',hint:'Hold to draw nearby objects or debris in; release to push them away.'},
 {name:'Ward',glyph:'M12 2 20 5.5v6.5c0 5-5 9-8 10-3-1-8-5-8-10V5.5L12 2ZM8 9l4-2 4 2v5l-4 2-4-2Z',hint:'Hold to raise a ward; protection lingers briefly on release.'},
 {name:'Raze',glyph:'M12 2 14.5 7.8 21 9 16 13l1.5 7L12 16 6.5 20 8 13 3 9l6.5-1.2L12 2ZM12 9l3 3-3 3-3-3Z',hint:'Hold to build a heavier targeted impact; release against a support.'}
];
const svg=(d:string)=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';
const key=(s:string)=>'<kbd>'+s+'</kbd>';
const entries=[
 ['W A S D','Move'],['RMB drag','Look'],['Double-click','Lock mouse look'],['Shift','Tap dash / hold sprint'],
 ['Space','Jump / ascend'],['Double Space','Aerial boost'],['Shift + Space','Upward dash'],['F','Toggle flight'],
 ['C','Descend'],['V','Change camera'],['1–5','Select power'],['LMB','Hold / release power'],['X','Toggle duel'],
 ['T','Restore city'],['Shift + T','Restore near aim'],['H','Controls'],['M','Mute / unmute'],['Esc','Release cursor / cancel cast']
];

/** Independent low-chrome HUD only for sandbox mode. The existing encounter
 * HUD remains unchanged when the sandbox query flag is absent. */
export function createSandboxUI(root:HTMLElement,o:Options){
 const el=document.createElement('div');
 el.className='doom-hud ds-sandbox';el.dataset.phase='loading';el.dataset.sandbox='yes';
 el.innerHTML=[
   '<div class="ds-brand"><div class="ds-kicker"><span></span> FREE ROAM</div><strong>DOMINION</strong><small class="ds-map">Town10</small></div>',
   '<div class="ds-top-actions"><button type="button" data-action="duel" aria-label="Toggle optional duel"><span>X</span> Duel <b class="ds-duel-state">off</b></button><button type="button" data-action="manual" aria-label="Open controls"><span>H</span> Controls</button></div>',
   '<div class="ds-powers" aria-label="Select a power">'+powers.map((p,i)=>'<button type="button" class="ds-power" data-slot="'+(i+1)+'" aria-label="'+(i+1)+' '+p.name+'" aria-pressed="false"><span class="ds-power-key">'+(i+1)+'</span>'+svg(p.glyph)+'<span class="ds-power-name">'+p.name+'</span></button>').join('')+'</div>',
   '<div class="ds-selection"><b class="ds-selected-name">Rupture</b><span class="ds-selected-help">Aim at a structure. Hold then release.</span></div>',
   '<div class="dh-reticle ds-aim" aria-hidden="true"><i></i><span></span></div>',
   '<div class="ds-charge" role="progressbar" aria-label="Power charge" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden><div><i></i></div><span></span></div>',
   '<div class="ds-duel-vitals" hidden><div><span>DOOM</span><i><b class="ds-player-hp"></b></i></div><div><span>SENTINEL</span><i><b class="ds-enemy-hp"></b></i></div><small class="ds-duel-result" hidden></small></div>',
   '<div class="ds-status"><div class="ds-state"><span class="ds-flight">ON FOOT</span><span class="ds-energy-value">100 ENERGY</span></div><div class="ds-energy-track" role="meter" aria-label="Energy" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><i></i></div><div class="ds-pieces">CITY INTACT</div></div>',
   '<div class="ds-onboard" hidden><span>WASD move</span><span>RMB look</span><span>1–5 select</span><span>Hold LMB cast</span><span>T restore</span></div>',
   '<div class="ds-feedback" role="status" hidden></div>',
   '<div class="ds-edge" role="status" hidden></div>',
   '<div class="ds-bottom-actions"><button type="button" data-action="reset" aria-label="Restore original city"><span>T</span> Restore city</button><small>Shift+T local · <span class="ds-camera-mode">V view</span></small></div>',
   '<div class="dh-curtain ds-curtain" role="status"><div class="ds-kicker">OPEN SANDBOX</div><h1>Dominion</h1><p class="dh-message">Preparing the city.</p><div class="dh-load-bar"></div></div>',
   '<dialog class="dh-manual ds-manual" aria-label="Sandbox controls"><div class="dh-manual-head"><div><div class="dh-kicker">FREE ROAM / FIELD MANUAL</div><h2>Controls</h2></div><button type="button" data-action="close" aria-label="Close">x</button></div><p class="dh-brief">The city is yours to explore. Aim at supported structures and movable objects to see the original geometry respond. Restore the district any time.</p><div class="ds-manual-powers">'+powers.map((p,i)=>'<div>'+key(String(i+1))+' <b>'+p.name+'</b><small>'+p.hint+'</small></div>').join('')+'</div><dl class="dh-controls">'+entries.map(([k,v])=>'<div><dt>'+v+'</dt><dd>'+key(k)+'</dd></div>').join('')+'</dl><div class="dh-diagnostics"><span>Rendering / simulation</span><b class="ds-backend">Checking</b><span>Frame rate</span><b class="ds-fps">-</b><span>Released parts</span><b class="ds-destroyed">0</b></div><div class="dh-buttons"><button type="button" data-action="quality">Quality: high</button><button type="button" data-action="motion">Camera FX: full</button><button type="button" data-action="reset">Restore city</button></div><p class="dh-credits"><a href="/assets/CREDITS.txt" target="_blank" rel="noopener">Assets / licences</a> · Private reference study</p></dialog>'
 ].join('');
 root.appendChild(el);
 const find=<T extends Element=HTMLElement>(s:string)=>el.querySelector<T>(s)!;
 const dialog=find<HTMLDialogElement>('.ds-manual'),msg=find('.dh-message'),title=find('.ds-curtain h1'),onboard=find('.ds-onboard');
 const slots=Array.from(el.querySelectorAll<HTMLButtonElement>('.ds-power')),powerName=find('.ds-selected-name'),powerHelp=find('.ds-selected-help');
 const charge=find('.ds-charge'),chargeFill=find('.ds-charge i'),chargeLabel=find('.ds-charge>span');
 const energyFill=find('.ds-energy-track i'),energyGauge=find('.ds-energy-track'),energyText=find('.ds-energy-value');
 const duel=find('.ds-duel-vitals'),duelState=find('.ds-duel-state'),duelResult=find('.ds-duel-result');
 const playerHp=find('.ds-player-hp'),enemyHp=find('.ds-enemy-hp');
 const pieces=find('.ds-pieces'),feedback=find('.ds-feedback'),edge=find('.ds-edge');
 let quality=o.initialQuality,motion=o.initialMotion,selected=2,lastCharge=-1,lastPieces=0,lastRestored=0,lastRestoreAttempt=0,feedbackUntil=0,hintTimer=0;
 let loaded=false;
 const setText=(n:Element,t:string)=>{if(n.textContent!==t)n.textContent=t;};
 const value=(v:number)=>Math.max(0,Math.min(100,Math.round(Number.isFinite(v)?v:0)));
 const setScale=(n:HTMLElement,v:number)=>{n.style.transform='scaleX('+value(v)/100+')';};
 const selection=(slot:number)=>{
   if(!Number.isInteger(slot)||slot<1||slot>powers.length)return;
   selected=slot;slots.forEach((btn,i)=>{if(btn.getAttribute('aria-pressed')!==String(i===slot-1))btn.setAttribute('aria-pressed',String(i===slot-1))});
   setText(powerName,powers[slot-1].name);setText(powerHelp,powers[slot-1].hint);
 };
 selection(selected);
 setText(find('[data-action="quality"]'),'Quality: '+quality);
 setText(find('[data-action="motion"]'),'Camera FX: '+motion);
 const notify=(open:boolean)=>window.dispatchEvent(new CustomEvent('doom:menu',{detail:{open}}));
 const open=()=>{
   if(dialog.open||!loaded)return;
   if(document.pointerLockElement)document.exitPointerLock();
   dialog.showModal();notify(true);
 };
 const close=()=>{if(dialog.open)dialog.close()};
 const handleClose=()=>{notify(false);(document.activeElement as HTMLElement|null)?.blur?.()};
 dialog.addEventListener('close',handleClose);
 const click=(e:MouseEvent)=>{
   const btn=(e.target as Element)?.closest<HTMLButtonElement>('button[data-action],button[data-slot]');if(!btn)return;
   e.stopPropagation();
   if(btn.dataset.slot){const slot=Number(btn.dataset.slot);if(o.onSelect(slot))selection(slot);btn.blur();return;}
   switch(btn.dataset.action){
     case 'manual':open();break;
     case 'close':close();break;
     case 'reset':close();o.onReset();lastPieces=lastRestored=lastRestoreAttempt=0;feedbackUntil=0;feedback.hidden=true;break;
     case 'duel':o.onToggleOpponent();break;
     case 'quality':quality=quality==='high'?'low':quality==='low'?'medium':'high';setText(btn,'Quality: '+quality);o.onQuality(quality);break;
     case 'motion':motion=motion==='full'?'reduced':motion==='reduced'?'off':'full';setText(btn,'Camera FX: '+motion);o.onMotion(motion);break;
   }
   if(!dialog.open)btn.blur();
 };
 const keydown=(e:KeyboardEvent)=>{
   if(e.code==='KeyH'&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey){
     if((e.target as HTMLElement)?.matches?.('input,textarea,select,[contenteditable=true]'))return;
     e.preventDefault();e.stopImmediatePropagation();if(dialog.open)close();else open();
   }else if(dialog.open)e.stopImmediatePropagation();
 };
 const pointer=(e:Event)=>{if((e.target as Element)?.closest?.('button,dialog'))e.stopPropagation()};
 el.addEventListener('click',click);el.addEventListener('pointerdown',pointer);el.addEventListener('mousedown',pointer);
 window.addEventListener('keydown',keydown,true);

 return {
   update(s:HUDState){
     setText(find('.ds-map'),s.map==='CARLA Town10HD'?'TOWN10 / CITY DISTRICT':s.map.toUpperCase());
     setText(find('.ds-flight'),s.flying?'AIRBORNE':'ON FOOT');
     setText(energyText,value(s.energy)+' ENERGY');setScale(energyFill,s.energy);energyGauge.setAttribute('aria-valuenow',String(value(s.energy)));
     const n=Math.max(0,Math.round(s.destroyed));setText(pieces,n===0?'CITY INTACT':n+' SOURCE PIECE'+(n===1?'':'S')+' RELEASED');
     if(n>lastPieces){const delta=n-lastPieces;setText(feedback,'+'+delta+' SOURCE PIECE'+(delta===1?'':'S')+' RELEASED');feedbackUntil=performance.now()+1550;}
     lastPieces=n;feedback.hidden=performance.now()>=feedbackUntil;
     edge.hidden=!s.edgeNotice;if(s.edgeNotice)setText(edge,s.edgeNotice);
     setScale(playerHp,s.health);setScale(enemyHp,s.enemyHealth);
     duelResult.hidden=s.status!=='victory'&&s.status!=='defeat';
     if(!duelResult.hidden)setText(duelResult,s.status==='victory'?'Sentinel defeated · T restore':'Armor breached · T restore');
     setText(find('.ds-backend'),s.backend);setText(find('.ds-fps'),Math.round(s.fps)+' FPS');setText(find('.ds-destroyed'),String(n));
   },
   updateSandbox(s:SandboxHUDState){
     selection(s.selected);
     duel.hidden=!s.opponentEnabled;
     setText(duelState,s.opponentEnabled?'on':'off');
     if(s.active&&s.selected===3&&s.affectedNow>0)setText(powerHelp,'Field affecting '+s.affectedNow+' actual bod'+(s.affectedNow===1?'y':'ies')+'.');
     else if(s.selected===3&&!s.fieldAvailable)setText(powerHelp,'Grasp not available on this physics backend.');
     else if(s.active&&s.selected===5&&!s.targetHit)setText(powerHelp,'Raze needs a solid target. Aim at a support.');
     else if(s.cooldown>.08)setText(powerHelp,'Recovering · '+s.cooldown.toFixed(1)+'s');
     else setText(powerHelp,powers[selected-1].hint);
     el.dataset.casting=s.active?'yes':'no';
     el.dataset.targetHit=s.active&&s.targetHit?'yes':'no';
     const restored=Math.max(0,s.restored??0);
     if(restored>lastRestored){const n=restored-lastRestored;setText(feedback,n+' SOURCE PIECE'+(n===1?'':'S')+' RESTORED');feedbackUntil=performance.now()+1550;feedback.hidden=false;}
     else if((s.restoreAttempt??0)>lastRestoreAttempt&&s.restoreMessage){setText(feedback,s.restoreMessage);feedbackUntil=performance.now()+4000;feedback.hidden=false;}
     lastRestoreAttempt=s.restoreAttempt??0;lastRestored=restored;
   },
   updateMobility(view:string){setText(find('.ds-camera-mode'),'V '+(view==='first'?'first person':'third person'));},
   updateCharge(progress:number,active:boolean){
     const show=active&&loaded&&!dialog.open;charge.hidden=!show;
     if(!show){lastCharge=-1;return;}
     const n=value(progress*100);
     if(n!==lastCharge){
       lastCharge=n;setScale(chargeFill,n);charge.setAttribute('aria-valuenow',String(n));
       setText(chargeLabel,selected===3?'GRASP':selected===4?'WARD':n>=99?'RELEASE':powers[selected-1].name.toUpperCase());
       charge.dataset.full=n>=99?'yes':'no';
     }
   },
   loading(text:string){loaded=false;el.dataset.phase='loading';setText(title,'Dominion');setText(msg,text)},
   ready(){loaded=true;el.dataset.phase='play';onboard.hidden=false;clearTimeout(hintTimer);hintTimer=window.setTimeout(()=>onboard.hidden=true,11000)},
   error(text:string){loaded=false;el.dataset.phase='error';setText(title,'Scene unavailable');setText(msg,text)},
   dispose(){clearTimeout(hintTimer);if(dialog.open){dialog.close();notify(false)}window.removeEventListener('keydown',keydown,true);el.removeEventListener('click',click);el.removeEventListener('pointerdown',pointer);el.removeEventListener('mousedown',pointer);dialog.removeEventListener('close',handleClose);el.remove();}
 };
}
