import './world-ui.css';
import {createDominionEntry} from './dominion-entry.ts';
import type {PatrolCareer} from './patrol-career.ts';
import type {PatrolStoryFrame} from './patrol-story.ts';
import type {Quality,TimeOfDay} from './lighting';
import type {MotionMode} from './camera-feel';
import type {HUDState} from './ui';
import type {SandboxHUDState} from './sandbox-ui';
import type {StasisAimPreview} from './doom-powers.ts';

// Original glyphs; action names are game labels for the fictional character's
// documented science/sorcery family, not identifiers of named MCU movie spells.
export const WORLD_POWERS=[
 {name:'Mystic Bolt',short:'Bolt',kind:'Arcane energy',glyph:'M3 14 13 3l-1 8h9L10 21l2-8H3Zm11-4 3-1',hint:'Tap for a bolt · hold to channel · release to stop'},
 {name:'Sorcerous Barrier',short:'Barrier',kind:'Protection',glyph:'M4 6 12 2l8 4v7c-1 4-4 7-8 9-4-2-7-5-8-9V6Zm4 1v6l4 4 4-4V7',hint:'Hold to block repeated frontal attacks while energy lasts.'},
 {name:'Mystic Bind',short:'Bind',kind:'Controlled force',glyph:'M7 4H3v6m14-6h4v6M3 14v6h4m14-6v6h-4M7 12l5-5 5 5-5 5-5-5Zm5-5v10',hint:'Hold to grab cars and debris. Scroll to move them closer or farther. Aim and release to throw. R toggles scatter.'},
 {name:'Energy Absorption',short:'Absorb',kind:'Energy conversion',glyph:'M12 3v4m0 10v4M3 12h4m10 0h4M5 5l4 4m10-4-4 4M5 19l4-4m10 4-4-4M8 12l4-4 4 4-4 4-4-4Z',hint:'Face incoming fire and hold LMB to absorb it. Aim and release to redirect. Power 9 can also fill your reserve.'},
 {name:'Dark Apparition Surge',short:'Surge',kind:'Dark sorcery',glyph:'M2 18h5l3-9 3 7 4-13 5 15M5 18v3m14-3v3',hint:'Target a surface or structure; release a directed ground-reaching surge.'},
 {name:'Stasis Field',short:'Stasis',kind:'Bounded suspension',glyph:'M4 4h16v16H4zM8 8v8m8-8v8M12 2v2m0 16v2M2 12h2m16 0h2',hint:'Place a 10 m field around loose debris or an incoming threat. Hold to fix the center; release restores motion.'},
 {name:'Sentinel Command',short:'Command',kind:'Robotic control',glyph:'M5 7 12 3l7 4v10l-7 4-7-4V7Zm3 2 4-3 4 3m-7 3h6m-7 4h2m4 0h2M12 1v2',hint:'Tap to recruit or revive a robot. Hold on an enemy to focus fire.'},
 {name:'Amplified Sorcery',short:'Amplify',kind:'Heightened sorcery',glyph:'M12 2 16 8l6 4-6 4-4 6-4-6-6-4 6-4 4-6Zm0 6 4 4-4 4-4-4 4-4Z',hint:'Charge a local strike on structures or the starting road. Stored reserve increases its force.'}
,{name:'Power Siphon',short:'Siphon',kind:'Resource drain',glyph:'M4 5h16l-6 7v6l-4 2v-8ZM8 2h8M7 15l-3 4m13-4 3 4',hint:'Hold on a hostile machine within 18 m. Keep it in sight to drain its energy.'},
 {name:'Banish',short:'Banish',kind:'Enemy removal',glyph:'M12 2l8 5v10l-8 5-8-5V7ZM2 22L22 2',hint:'Aim at a hostile within 42 m and release to make it disappear.'},
 {name:'Radial Burst',short:'Burst',kind:'Close defense',glyph:'M12 1v5m0 12v5M1 12h5m12 0h5M4 4l4 4m8 8 4 4M4 20l4-4m8-8 4-4M9 12l3-3 3 3-3 3Z',hint:'Charge a shockwave from 10 to 20 m to launch cars, blast debris and deflect shots.'}
] as const;
const shortcut=(n:number)=>n===11?'−':n===10?'0':String(n);
const svg=(path:string)=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg>`;
const key=(label:string)=>`<kbd>${label}</kbd>`;
const entries=[['W A S D','Move'],['RMB drag','Look / locked RMB quick bolt'],['K / double-click','Lock mouse look'],['Shift','Tap dash / hold sprint'],['Space','Jump / ascend'],['Double Space','Aerial boost'],['Shift + Space','Upward dash'],['F','Armor flight'],['C','Descend'],['V','Dash'],['B','Change camera'],['1–9, 0, − / wheel','Select ability'],['LMB','Hold / release selected ability'],['G','Hold Barrier'],['Q','Hold Amplify'],['E','Hold Bind (battle) / optional aid (free roam)'],['R','Redirect held Bind'],['Tab','Power codex'],['P','Pause / resume'],['H','Hide / show HUD'],['N','Change time of day'],['X','Toggle hostile Sentinel'],['T','Restore district'],['Shift + T','Local repair'],['M','Mute / unmute'],['Esc','Release locked cursor / pause'],['J','Optional story dispatch'],['Y','Recover breached armor']];

export interface WorldHUDState extends SandboxHUDState{
 freecast?:boolean;
 absorptionOpen?:boolean;
 redirectStatus?:'idle'|'empty'|'blocked'|'launched'|'hit'|'miss';
 stasisPreview?:StasisAimPreview|null;
 bolt?:{beam?:{hit:boolean;actor:boolean}|null};armor?:{phase:string;recallStatus?:string};armorReady?:boolean;siphonLock?:{ready:boolean;reason:string;assisted:boolean;aimError:number|null};channelReason?:string;commandReason?:string;allyStatus?:string;directed?:boolean;mode?:string;powerCount?:number;cooldowns?:readonly number[];absorbed?:number;storedEnergy?:number;redirected?:number;intercepted?:number;stasisAffected?:number;stasisBodies?:number;restoredWorld?:number;lastRestoredWorld?:number;commands?:number;allyEnabled?:boolean;groundChanged?:number;
}
export interface WorldUITelemetry {burning?:number;scorched?:number;foliageLost?:number;groundChanged?:number}
type Options={career?:PatrolCareer;titleScreen?:boolean;onMute?:()=>boolean;onVolume?:(amount:number)=>void;initialMuted?:boolean;onEnter?:(mode:'battle'|'roam')=>void;onRecover?:()=>boolean;onSelect:(slot:number)=>boolean;onReset:()=>void;onQuality:(q:Quality)=>void;onMotion:(m:MotionMode)=>void;onToggleOpponent:()=>void;initialQuality:Quality;initialMotion:MotionMode;initialTime?:TimeOfDay;onTime?:(v:TimeOfDay)=>Promise<boolean>};
export function createWorldUI(root:HTMLElement,o:Options){
 const el=document.createElement('div');el.className='doom-hud ds-sandbox ds-world';el.dataset.phase='loading';el.dataset.sandbox='yes';el.dataset.world='yes';const minimal=!!o.career;if(minimal)el.dataset.minimal='yes';
 el.innerHTML=[
 `<div class="dw-belt"><div class="dw-brand"><span>DOMINION</span><small>WORLD SANDBOX</small><small class="dw-reserve"></small></div><div class="ds-powers dw-powers" role="group" aria-label="Doom powers">${WORLD_POWERS.map((p,i)=>`<button type="button" class="ds-power" data-slot="${i+1}" aria-label="${i+1} ${p.name}" aria-pressed="false" title="${p.name}"><span class="ds-power-key">${shortcut(i+1)}</span>${svg(p.glyph)}<span class="dw-cool" hidden></span></button>`).join('')}</div><div class="ds-selection"><b class="ds-selected-name">Mystic Bolt</b><span class="ds-selected-help">Aim. Tap or charge.</span></div></div>`,
 '<div class="ds-top-actions dw-actions"><button type="button" data-action="book" aria-label="Open power codex"><span>Tab</span> Codex</button><button type="button" data-action="pause" aria-label="Pause game"><span>P</span> Pause</button><button type="button" data-action="time" title="Change daylight (N)" aria-label="Change time of day"><span>N</span> <b>Day</b></button></div>',
 '<div class="dh-reticle ds-aim" aria-hidden="true"><i></i><span></span></div>',
 '<div class="ds-charge" role="progressbar" aria-label="Power charge" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden><div><i></i></div><span></span></div>',
 '<div class="dw-actor ds-duel-vitals" hidden><div><span>DOOM</span><i><b class="ds-player-hp"></b></i></div><div><span>SENTINEL</span><i><b class="ds-enemy-hp"></b></i></div><small class="ds-duel-result" hidden></small></div>',
 '<div class="ds-status dw-status"><div class="ds-state"><span class="ds-flight">ON FOOT</span><span class="ds-energy-value">100 ENERGY</span></div><div class="ds-energy-track" role="meter" aria-label="Energy" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><i></i></div><div class="ds-pieces">DISTRICT INTACT</div><div class="dw-world-state" hidden></div></div>',
 '<div class="ds-onboard" hidden><span>WASD move</span><span>RMB look</span><span>1–9, 0, − / wheel select</span><span>Hold LMB cast</span><span>Tab codex</span></div>',
 '<div class="ds-feedback" role="status" hidden></div><div class="ds-edge" role="status" hidden></div>',
 '<div class="dw-bottom"><small class="dw-district">Town10 / City District</small><small><span>H</span> HUD · <span class="ds-camera-mode">B view</span> · <span>T</span> restore</small></div>',
 '<div class="dh-curtain ds-curtain" role="status"><div class="ds-kicker">SOVEREIGN FIELD TEST</div><h1>Dominion</h1><p class="dh-message">Preparing the city.</p><div class="dh-load-bar"></div></div>',
 `<dialog class="dh-manual ds-manual dw-manual" aria-label="World sandbox menu"><div class="dh-manual-head"><div><div class="dh-kicker">DOMINION / WORLD SANDBOX</div><h2 class="dw-menu-title">Paused</h2></div><button type="button" data-action="close" aria-label="Resume game">×</button></div><nav class="dw-tabs" aria-label="Menu sections"><button type="button" data-action="resume">Resume</button><button type="button" data-action="bookTab">Codex</button><button type="button" data-action="controlsTab">Controls</button><button type="button" data-action="settingsTab">Settings</button></nav><section data-panel="pause"><p class="dh-brief">Explore the authored district. Cast at real surfaces, reuse the resulting debris, and repair the district whenever you like.</p><div class="dw-pause-actions"><button type="button" data-action="reset">Restore district</button><button type="button" data-action="duel">Hostile Sentinel <b class="ds-duel-state">off</b></button><button type="button" data-action="controlsTab">View controls</button></div></section><section data-panel="book" hidden><p class="dh-brief">Eleven original game adaptations of Victor von Doom's science and sorcery. Select an ability to resume.</p><div class="dw-book">${WORLD_POWERS.map((p,i)=>`<button type="button" data-slot="${i+1}" class="dw-book-power" aria-label="Select ${i+1} ${p.name}">${svg(p.glyph)}<span><small>${p.kind}</small><b>${p.name}</b><span>${p.hint}</span></span>${key(shortcut(i+1))}</button>`).join('')}</div></section><section data-panel="controls" hidden><dl class="dh-controls">${entries.map(([k,v])=>`<div><dt>${v}</dt><dd>${key(k)}</dd></div>`).join('')}</dl><p class="dh-brief">Global and local repair are sandbox utilities, not asserted movie powers.</p></section><section data-panel="settings" hidden><div class="dh-diagnostics"><span>Rendering / simulation</span><b class="ds-backend">Checking</b><span>Frame rate</span><b class="ds-fps">-</b><span>Released source pieces</span><b class="ds-destroyed">0</b></div><div class="dh-buttons"><button type="button" data-action="quality">Quality: high</button><button type="button" data-action="motion">Camera FX: full</button><button type="button" data-action="mute" hidden>Sound FX: on</button></div><label class="dp-level" hidden>Effects volume <input type="range" min="0" max="100" value="83" aria-label="Effects volume"/><output>83%</output></label><p class="dh-credits"><a href="/assets/CREDITS.txt" target="_blank" rel="noopener">Asset licences</a> · Private character reference study</p></section></dialog>`
 ].join(''); root.appendChild(el);
 const withTitle=!!o.titleScreen&&!!o.career;let entryOpen=withTitle;
 if(withTitle){el.dataset.entry='yes';root.dataset.entryOpen='yes'}
 // Panel nodes persist for the lifetime of this HUD. Cache simple classes only.
 const nodes=new Map<string,Element>();
 const find=<T extends Element=HTMLElement>(s:string):T=>{
   if(!/^\.[\w-]+$/.test(s))return el.querySelector<T>(s)!;
   const cached=nodes.get(s);
   if(cached&&el.contains(cached))return cached as T;
   const node=el.querySelector<T>(s)!;
   if(node)nodes.set(s,node);
   return node;
 };
 const dialog=find<HTMLDialogElement>('dialog'), title=find('.dw-menu-title'),msg=find('.dh-message'),onboard=find('.ds-onboard');
 const slots=Array.from(el.querySelectorAll<HTMLButtonElement>('.ds-power'));
 if(minimal){const pause=find<HTMLButtonElement>('.dw-actions [data-action=pause]');pause.innerHTML='<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 4v12M13 4v12"/></svg>';pause.title='Pause (P)';const diag=find<HTMLElement>('[data-panel=settings] .dh-diagnostics');diag.insertAdjacentHTML('beforeend','<span>Energy / reserve</span><b class="dw-detail-energy"></b><span>World state</span><b class="dw-detail-world"></b><span>Power status</span><b class="dw-detail-power"></b>');}
 const books=Array.from(el.querySelectorAll<HTMLButtonElement>('.dw-book-power'));
 const powerName=find('.ds-selected-name'),powerHelp=find('.ds-selected-help'),charge=find('.ds-charge'),chargeFill=find('.ds-charge i'),chargeLabel=find('.ds-charge>span');
 const energyFill=find('.ds-energy-track i'),energyGauge=find('.ds-energy-track'),energyText=find('.ds-energy-value'),worldText=find('.dw-world-state');
 const duel=find('.ds-duel-vitals'),duelState=find('.ds-duel-state'),duelResult=find('.ds-duel-result'),playerHp=find('.ds-player-hp'),enemyHp=find('.ds-enemy-hp');
 const pieces=find('.ds-pieces'),feedback=find('.ds-feedback'),edge=find('.ds-edge');
 let quality=o.initialQuality,motion=o.initialMotion,selected=1,lastCharge=-1,lastPieces=0,lastRestored=0,lastRestoreAttempt=0,feedbackUntil=0,hintTimer=0,loaded=false,hidden=false;
 let lastAbsorbed=0,lastCommands=0,lastGround=0,lastIntercepted=0,lastRedirected=0,lastRestoredWorld=0,panel='pause';
 const setText=(n:Element,t:string)=>{if(n.textContent!==t)n.textContent=t;};
 const value=(v:number)=>Math.max(0,Math.min(100,Math.round(Number.isFinite(v)?v:0)));
 const setScale=(n:HTMLElement,v:number)=>{n.style.transform='scaleX('+value(v)/100+')';};
 let reserve=0,catching=false;
 const reserveCount=()=>reserve>0&&reserve<1?'<1':String(Math.floor(reserve+1e-6));
 function absorptionHint(s:WorldHUDState){
   const count=reserveCount()+'/65';
   if(s.active){
     if(!catching)return reserve>0?count+' · Guard ended · release to redirect':'Guard ended · release LMB';
     if(reserve>0)return count+' · Aim and release to redirect';
     return '0/65 · Face incoming fire to absorb';
   }
   switch(s.redirectStatus){
    case 'blocked':return count+' · Aim clear of cover and retry';
    case 'empty':return 'Reserve empty · Catch a shot or use 9';
    case 'launched':return 'Redirect fired';
    case 'hit':return 'Redirect made contact';
    case 'miss':return 'Redirect missed';
   }
   if(!s.freecast&&s.cooldown>.08)return count+' · Ready in '+s.cooldown.toFixed(1)+'s';
   if(!s.freecast&&s.energy<5)return count+' · Requires 5 energy';
   return reserve>0?count+' · Aim and tap LMB to redirect':'0/65 · Hold LMB facing fire or use 9';
 }
 const setFeedback=(s:string,duration=1900)=>{setText(feedback,s);feedbackUntil=performance.now()+duration;feedback.hidden=false;};
 const powerButtons=slots.concat(books);
 const cooldownNodes=slots.map(b=>b.querySelector<HTMLElement>('.dw-cool')!);
 const selection=(slot:number)=>{
   if(!Number.isInteger(slot)||slot<1||slot>WORLD_POWERS.length)return;
   const change=selected!==slot;selected=slot;
   if(change||!el.dataset.page)for(const b of powerButtons)if(b.getAttribute('aria-pressed')!==String(Number(b.dataset.slot)===slot))b.setAttribute('aria-pressed',String(Number(b.dataset.slot)===slot));
   if(change||!powerHelp.textContent||!el.dataset.page){
     el.dataset.page=slot>8?'aux':'main';
     for(const b of slots)b.hidden=(Number(b.dataset.slot)>8)!==(slot>8);
   }
   setText(powerName,WORLD_POWERS[slot-1].name);
   if(change||!powerHelp.textContent)setText(powerHelp,WORLD_POWERS[slot-1].hint);
 };
 const timeButton=find<HTMLButtonElement>('[data-action="time"]');let time:TimeOfDay=o.initialTime??'day',timeBusy=false;
 const labels:Record<TimeOfDay,string>={day:'Day',morning:'Morning',evening:'Evening',night:'Night'};
 const cycle=['morning','day','evening','night'] as TimeOfDay[];
 const timeLabel=()=>setText(timeButton.querySelector('b')!,timeBusy?'Loading…':labels[time]);
 timeButton.hidden=!o.onTime;timeLabel();if(minimal)find('[data-panel=settings] .dh-buttons').append(timeButton);
 async function cycleTime(){if(!loaded||!o.onTime||timeBusy)return;const next=cycle[(cycle.indexOf(time)+1)%cycle.length];timeBusy=true;timeButton.disabled=true;timeLabel();
   try{if(await o.onTime(next)){time=next;o.career?.settings({time:next})};}finally{timeBusy=false;timeButton.disabled=false;timeLabel()}}
 selection(1);setText(find('[data-action="quality"]'),'Quality: '+quality);setText(find('[data-action="motion"]'),'Camera FX: '+motion);
 if(o.onVolume){
   const level=find('.dp-level'),slider=find<HTMLInputElement>('.dp-level input'),out=find('.dp-level output');
   level.hidden=false;slider.value=String(Math.round(100*(o.career?.state.settings.volume??.83)));setText(out,slider.value+'%');
   slider.addEventListener('input',()=>{o.onVolume?.(Number(slider.value)/100);setText(out,slider.value+'%')});
   slider.addEventListener('change',()=>o.career?.settings({volume:Number(slider.value)/100}));
 }
 const muteButton=find<HTMLButtonElement>('[data-action="mute"]');let muted=o.initialMuted??o.career?.state.settings.muted??false;muteButton.hidden=!o.onMute;setText(muteButton,'Sound FX: '+(muted?'off':'on'));
 let menuOpen=false; const notify=(open:boolean)=>{open=open||entryOpen;if(menuOpen===open)return;menuOpen=open;window.dispatchEvent(new CustomEvent('doom:menu',{detail:{open}}));};
 const switchPanel=(next:string)=>{panel=next;setText(title,next==='book'?'Power codex':next==='controls'?'Controls':next==='settings'?'Settings':next==='dispatch'?'District dispatch':'Paused');for(const section of dialog.querySelectorAll<HTMLElement>('[data-panel]'))section.hidden=section.dataset.panel!==next;dialog.dataset.panel=next;};
 const open=(next='pause')=>{if(!loaded)return;switchPanel(next);if(dialog.open)return;if(document.pointerLockElement)document.exitPointerLock();dialog.showModal();notify(true);};
 const close=()=>{if(dialog.open){dialog.close();notify(false);}};
 let entry:ReturnType<typeof createDominionEntry>|undefined;
 function showPlay(){el.dataset.phase='play';if(!withTitle)desk?.ready();if(minimal)onboard.innerHTML='<span>Tab: powers</span>';onboard.hidden=minimal&&withTitle;clearTimeout(hintTimer);if(!onboard.hidden)hintTimer=window.setTimeout(()=>onboard.hidden=true,minimal?3200:10500)}
 function enter(mode:'battle'|'roam'){if(!loaded||!entryOpen||dialog.open)return;const book=o.career;if(book){if(book.state.dispatch.onDuty)book.dispatch.action();if(mode==='battle'){if(book.state.campaign.stage==='complete'){o.onReset();book.campaign.restart()}else if(!book.state.campaign.onDuty)book.campaign.action()}else if(book.state.campaign.onDuty)book.campaign.action()}entryOpen=false;delete root.dataset.entryOpen;entry?.hide();showPlay();notify(false);(document.activeElement as HTMLElement|null)?.blur?.();o.onEnter?.(mode)}
 if(withTitle&&o.career)entry=createDominionEntry(el,o.career,{start:enter,settings:()=>open('settings')});
 let desk:ReturnType<typeof import('./patrol-desk.ts').createPatrolDesk>|undefined,deskDisposed=false,lastPatrol:PatrolStoryFrame|undefined;
 if(o.career){const book=o.career;void import('./patrol-desk.ts').then(m=>{if(deskDisposed)return;desk=m.createPatrolDesk(el,book,close,()=>open('dispatch'),o.onRecover,o.onReset);el.dataset.motion=motion;if(loaded&&!withTitle)desk.ready();if(lastPatrol)desk.render(lastPatrol)}).catch(e=>console.warn('Dispatch panel unavailable',e))}
 const handleClose=()=>{notify(false);(document.activeElement as HTMLElement|null)?.blur?.();if(entryOpen)entry?.label()};
 dialog.addEventListener('close',handleClose);
 const hideHud=()=>{hidden=!hidden;el.dataset.hudHidden=hidden?'yes':'no';};
 const click=(e:MouseEvent)=>{
   const btn=(e.target as Element)?.closest<HTMLButtonElement>('button[data-action],button[data-slot]');if(!btn)return;e.stopPropagation();
   if(btn.dataset.slot){const slot=Number(btn.dataset.slot);if(dialog.open)close();if(o.onSelect(slot))selection(slot);btn.blur();return;}
   switch(btn.dataset.action){
     case'dispatch':desk?.report();open('dispatch');break;case'book':open('book');break;case'pause':open();break;case'resume':case'close':close();break;
     case'bookTab':switchPanel('book');break;case'controlsTab':switchPanel('controls');break;case'settingsTab':switchPanel('settings');break;
     case'reset':close();o.onReset();lastPieces=lastRestored=lastRestoreAttempt=lastAbsorbed=lastCommands=lastGround=lastIntercepted=lastRedirected=lastRestoredWorld=0;feedbackUntil=0;feedback.hidden=true;break;
     case'duel':close();o.onToggleOpponent();break;
     case'time':void cycleTime();break;case'quality':quality=quality==='high'?'low':quality==='low'?'medium':'high';setText(btn,'Quality: '+quality);o.onQuality(quality);o.career?.settings({quality});break;
     case'motion':motion=motion==='full'?'reduced':motion==='reduced'?'off':'full';el.dataset.motion=motion;setText(btn,'Camera FX: '+motion);o.onMotion(motion);o.career?.settings({motion});break;
     case'mute':if(o.onMute){muted=!o.onMute();setText(btn,'Sound FX: '+(muted?'off':'on'));o.career?.settings({muted})}break;
   }if(!dialog.open)btn.blur();
 };
 const keydown=(e:KeyboardEvent)=>{
   if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||(e.target as HTMLElement)?.matches?.('input,textarea,select,[contenteditable=true]'))return;
   if(entryOpen&&!dialog.open){if(e.code==='Enter'&&loaded&&!(e.target as HTMLElement)?.closest('button')){e.preventDefault();e.stopImmediatePropagation();entry?.enter();return}if(e.code!=='Tab')e.stopImmediatePropagation();return}
   if(e.code==='KeyJ'&&loaded&&desk){e.preventDefault();e.stopImmediatePropagation();desk.report();if(dialog.open&&panel==='dispatch')close();else open('dispatch');return;}
   // A locked cursor is released by the browser itself. A free cursor opens
   // the pause panel; doom:menu cancels active casts and aid.
   if(e.code==='Escape'&&loaded){if(document.pointerLockElement)return;e.preventDefault();e.stopImmediatePropagation();if(dialog.open)close();else open();return;}
   if(e.code==='KeyM'&&loaded&&o.onMute){e.preventDefault();e.stopImmediatePropagation();muteButton.click();return;}
   if(e.code==='KeyP'&&loaded){e.preventDefault();e.stopImmediatePropagation();if(dialog.open)close();else open();return;}
   if(e.code==='Tab'&&loaded&&!dialog.open){e.preventDefault();e.stopImmediatePropagation();open('book');return;}
   if(e.code==='KeyN'&&loaded&&!dialog.open&&o.onTime){e.preventDefault();e.stopImmediatePropagation();void cycleTime();return;}
   if(e.code==='KeyH'&&loaded&&!dialog.open){e.preventDefault();e.stopImmediatePropagation();hideHud();return;}
   if(dialog.open)e.stopImmediatePropagation();
 };
 const pointer=(e:Event)=>{if((e.target as Element)?.closest?.('button,dialog,.dominion-entry'))e.stopPropagation();};
 el.addEventListener('click',click);el.addEventListener('pointerdown',pointer);el.addEventListener('mousedown',pointer);window.addEventListener('keydown',keydown,true);
 return {
   updatePatrol(f:PatrolStoryFrame){lastPatrol=f;if(o.career?.state.campaign.onDuty&&(feedback.textContent==='Civilian needs aid'||feedback.textContent==='Vehicle disabled')){feedbackUntil=0;feedback.hidden=true;}desk?.render(f)},
   patrolNotice(text:string){if(o.career?.state.campaign.onDuty&&(text==='Civilian needs aid'||text==='Vehicle disabled'))return;desk?.notice(text);if(!minimal||/recovered|restored|safe/i.test(text))setFeedback(text,minimal?950:2100)},
   update(s:HUDState){
      setText(find('.dw-district'),s.map==='CARLA Town10HD'?'Town10 / City district':s.map);
      setText(find('.ds-flight'),s.flying?'AIRBORNE':'ON FOOT');setText(energyText,el.dataset.freecast==='yes'?'UNLIMITED ENERGY':value(s.energy)+' ENERGY');setScale(energyFill,s.energy);energyGauge.setAttribute('aria-valuenow',String(value(s.energy)));
      const n=Math.max(0,Math.round(s.destroyed));setText(pieces,n===0?'DISTRICT INTACT':n+' SOURCE PIECE'+(n===1?'':'S')+' RELEASED');
      if(!minimal&&n>lastPieces)setFeedback('+'+(n-lastPieces)+' SOURCE PIECES RELEASED');lastPieces=n;
      feedback.hidden=performance.now()>=feedbackUntil;edge.hidden=!s.edgeNotice;if(s.edgeNotice)setText(edge,s.edgeNotice);
      setScale(playerHp,s.health);setScale(enemyHp,s.enemyHealth);duelResult.hidden=s.status!=='victory'&&s.status!=='defeat';if(!duelResult.hidden)setText(duelResult,s.status==='victory'?'Sentinel defeated · T restore':'Armor breached · T restore');
      if(minimal)setText(find('.dw-detail-energy'),energyText.textContent+' / '+find('.dw-reserve').textContent);
      setText(find('.ds-backend'),s.backend);setText(find('.ds-fps'),Math.round(s.fps)+' FPS');setText(find('.ds-destroyed'),String(n));
   },
   updateSandbox(s:WorldHUDState){
      selection(s.selected);{const next=s.freecast?'yes':'no';if(el.dataset.freecast!==next)el.dataset.freecast=next;}
      reserve=Math.min(65,Math.max(0,s.storedEnergy??0));catching=s.absorptionOpen??s.active;
      {const next=s.selected===4||s.selected===9?'yes':'no';if(el.dataset.reserveWatch!==next)el.dataset.reserveWatch=next;}
      setText(find('.dw-reserve'),'Reserve '+reserveCount()+'/65');duel.hidden=!s.opponentEnabled;setText(duelState,s.opponentEnabled?'on':s.allyEnabled?'ally':'off');
      for(let i=0;i<slots.length;i++){const cooldown=Math.max(0,s.cooldowns?.[i]??0),c=cooldownNodes[i],status=cooldown>.08?'yes':'no';if(slots[i].dataset.recovering!==status){slots[i].dataset.recovering=status;c.hidden=cooldown<=.08;}if(!c.hidden)setText(c,cooldown<1?'·':Math.ceil(cooldown)+'');}
      let hint:string=WORLD_POWERS[selected-1].hint;
      if(s.selected===1&&s.bolt?.beam)hint=s.bolt.beam.hit?'Channeling · release to stop':'Channeling · no contact';
      else if(s.selected===2&&s.armorReady===false)hint='Use Barrier to recall your bracer. Keep its return path clear.';
      else if(s.selected===2&&s.freecast)hint='Hold to block frontal attacks.';
      else if(s.selected===9)hint=reserve>=65-1e-6?'65/65 · Use 4 to redirect or 8 to amplify':
        reserveCount()+'/65 · '+(s.active&&s.channelReason==='Connected'?'Draining · 4 redirects stored power':
        !s.freecast&&s.cooldown>.08?'Ready in '+s.cooldown.toFixed(1)+'s':
        !s.freecast&&!s.active&&s.energy<3?'Requires 3 energy':
        s.siphonLock?.ready?'Hold LMB to siphon':s.siphonLock?.reason??s.channelReason??'Aim at a hostile machine');
      else if(s.selected===7&&s.commandReason)hint=s.commandReason;
      else if(s.active&&s.selected===3&&s.affectedNow>0)hint=s.directed?`Holding ${s.affectedNow} · Scroll distance · Release to throw · R scatter`:'Release to scatter · R aimed throw';
      else if(s.selected===4)hint=absorptionHint(s);
      else if(s.selected===3&&!s.fieldAvailable)hint='Bind unavailable on this physics backend.';
      else if(s.active&&s.selected===6)hint=(s.stasisBodies??s.affectedNow??0)>0?`${s.stasisBodies??s.affectedNow??0} physics bodies suspended`:'Field fixed • release to resume motion';
      else if(s.selected===6&&!s.active&&s.cooldown<=.08){
        hint=!s.fieldAvailable?'Stasis unavailable on this physics backend.':s.energy<7?'Insufficient energy for Stasis':s.stasisPreview?`${s.stasisPreview.hit?'Surface':'Air'} anchor • ${s.stasisPreview.radius.toFixed(1)} m radius • hold to fix center`:'Aim to position the field.';
      }
      else if(s.selected===7&&s.allyEnabled)hint=s.allyStatus+' | Tap to recruit or revive | Hold to lock';
      else if(s.active&&[5,8].includes(s.selected)&&!s.targetHit)hint='Aim at a solid world surface.';
      else if(s.cooldown>.08)hint=`Recovering · ${s.cooldown.toFixed(1)}s`;
      setText(powerHelp,hint);if(minimal){setText(find('.dw-detail-power'),hint);const active=slots[selected-1];active.title=WORLD_POWERS[selected-1].name+' / '+hint;}{const next=s.active?'yes':'no';if(el.dataset.casting!==next)el.dataset.casting=next;}{const next=s.active&&s.targetHit?'yes':'no';if(el.dataset.targetHit!==next)el.dataset.targetHit=next;}{const next=s.selected===9?(s.siphonLock?.ready?'ready':'search'):'none';if(el.dataset.siphonLock!==next)el.dataset.siphonLock=next;}
      if((s.restoredWorld??0)>lastRestoredWorld&&s.restoreMessage)setFeedback(s.restoreMessage,2600);
      else if(!minimal&&(s.restored??0)>lastRestored)setFeedback((s.restored-lastRestored)+' SOURCE PIECES RESTORED');
      else if((s.restoreAttempt??0)>lastRestoreAttempt&&s.restoreMessage)setFeedback(s.restoreMessage,4000);
      else if((s.absorbed??0)>lastAbsorbed&&s.selected===4&&s.active)setFeedback('Energy absorbed · '+reserveCount()+'/65',850);
      else if(!minimal&&(s.intercepted??0)>lastIntercepted)setFeedback('HOSTILE ENERGY INTERCEPTED');
      else if(!minimal&&(s.redirected??0)>lastRedirected)setFeedback('STORED ENERGY REDIRECTED');
      else if(!minimal&&(s.commands??0)>lastCommands)setFeedback('SENTINEL COMMAND ACCEPTED');
      else if(!minimal&&(s.groundChanged??0)>lastGround)setFeedback('GROUND SURFACE CHANGED');
      lastRestoreAttempt=s.restoreAttempt??0;lastRestored=s.restored??0;lastRestoredWorld=s.restoredWorld??0;lastAbsorbed=s.absorbed??0;lastIntercepted=s.intercepted??0;lastRedirected=s.redirected??0;lastCommands=s.commands??0;lastGround=s.groundChanged??0;
   },
   updateWorld(t:WorldUITelemetry|undefined){const items:string[]=[];if(t?.burning)items.push(`${t.burning} burning sources`);if(t?.scorched)items.push(`${t.scorched} scorched ground cells`);if(t?.groundChanged)items.push(`${t.groundChanged} deformed road vertices`);worldText.hidden=!items.length;setText(worldText,items.join(' · '));if(minimal)setText(find('.dw-detail-world'),items.join(' · ')||'Intact');},
   updateMobility(view:string){setText(find('.ds-camera-mode'),'B '+(view==='first'?'first person':'third person'));},
   updateCharge(progress:number,active:boolean){const show=loaded&&!dialog.open&&active;charge.hidden=!show;if(!show){lastCharge=-1;return;}const usesReserve=selected===4||selected===9;
     const n=value(usesReserve?reserve/65*100:progress*100),persistent=el.dataset.freecast==='yes'&&[2,3,4,6,9].includes(selected);if(n!==lastCharge){lastCharge=n;setScale(chargeFill,n);charge.setAttribute('aria-valuenow',String(n));}charge.setAttribute('aria-label',usesReserve?'Stored energy':'Power charge');
     setText(chargeLabel,usesReserve?(selected===4&&reserve>0?'REDIRECT':selected===4&&!catching?'GUARD ENDED':'RESERVE')+' '+reserveCount()+'/65':persistent?({2:'GUARD HELD',3:'BIND HELD',4:'ABSORBING',6:'STASIS HELD',9:'SIPHON HELD'} as Record<number,string>)[selected]:selected===1?n>=99?'CHANNEL':'BOLT':n>=99?'RELEASE':WORLD_POWERS[selected-1].short.toUpperCase());const full=n>=99&&(!persistent||usesReserve)?'yes':'no';if(charge.dataset.full!==full)charge.dataset.full=full;},
   titleActive(){return entryOpen},
   loading(t:string){loaded=false;el.dataset.phase='loading';setText(msg,t);entry?.loading(t)},
   ready(){loaded=true;if(entryOpen){el.dataset.phase='title';entry?.ready();notify(true)}else showPlay()},
   error(t:string){loaded=false;el.dataset.phase='error';setText(find('.ds-curtain h1'),'Scene unavailable');setText(msg,t);entry?.error(t)},
   dispose(){delete root.dataset.entryOpen;entry?.dispose();deskDisposed=true;desk?.dispose();clearTimeout(hintTimer);if(dialog.open)close();window.removeEventListener('keydown',keydown,true);el.removeEventListener('click',click);el.removeEventListener('pointerdown',pointer);el.removeEventListener('mousedown',pointer);dialog.removeEventListener('close',handleClose);el.remove();}
 };
}

