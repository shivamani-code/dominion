import './style.css';
import type { Quality } from './lighting';
import type { MotionMode } from './camera-feel';

export type HUDState = {
  health: number; enemyHealth: number; energy: number; cooldowns: number[];
  status: string; flying: boolean; backend: string; fps: number;
  destroyed: number; map: string; loaded: boolean; edgeNotice?:string;
};
const pathIcons = [
  'M14 2 5 13h6l-1 9 9-13h-6z',
  'M12 2 20 6v6c-.4 5-4 8-8 10-4-2-7.6-5-8-10V6z M8 8l4-2 4 2',
  'M2 13h5l2-7 4 13 2-8 2 2h5 M4 19l2-1m12-13 2-1',
  'M12 2 15 8l6 4-6 4-3 6-3-6-6-4 6-4z M12 7l3 5-3 5-3-5z',
];
const abilities = ['Bolt','Shield','Pulse','Ultimate'];
const keys = ['LMB','Q','E','R'];
const svg = (d:string) => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="'+d+'"/></svg>';
const sigil = '<svg class="dh-sigil" aria-hidden="true" viewBox="0 0 48 52" fill="none"><path d="m24 2 19 11v22L24 49 5 35V13z" stroke="currentColor"/><path d="m24 7 14 8v17l-14 11-14-11V15z" stroke="currentColor" opacity=".42"/><path d="m11 16 10 7 3-10 3 10 10-7-6 12-7 10-7-10z" fill="currentColor"/><path d="m17 24 5 2m9-2-5 2m-2 3v5" stroke="#11221c" stroke-width="2"/></svg>';
const gauge = (key:string,label:string) => '<div class="dh-meter dh-'+key+'" role="meter" aria-label="'+label+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><i></i></div>';
const controls = [
  ['W A S D','Move'],['RMB drag','Look around'],['Double-click','Lock mouse look'],['Shift','Sprint'],['Space','Jump / ascend'],['F','Toggle flight'],['C','Descend'],
  ['LMB','Cast bolt'],['Q','Raise shield'],['E','Release pulse'],['R','Unleash ultimate'],['Esc','Release cursor'],['H','Field manual'],['T','Restart encounter'],['M','Mute / unmute effects']
];

export function createUI(root:HTMLElement,onReset:()=>void,onQuality:(q:Quality)=>void,initialQuality:Quality='high',
 feelOptions:{feel?:boolean;initialMotion?:MotionMode;onMotion?:(m:MotionMode)=>void}={}) {
 const el=document.createElement('div');
 el.className='doom-hud'; el.dataset.phase='loading';
 el.innerHTML=[
   '<div class="dh-obj"><span class="dh-branch"></span><div><div class="dh-kicker"><i></i> OP 01 <b>/</b> DEFEAT SENTINEL</div><div class="dh-map">Sovereign District</div><div class="dh-target"><span>Sentinel</span>'+gauge('enemy','Sentinel integrity')+'</div></div></div>',
   '<button type="button" class="dh-manual-toggle" data-act="manual" aria-label="Open field manual and settings"><span class="dh-key">H</span> <span>Field manual</span></button>',
   '<div class="dh-reticle" aria-hidden="true"><i></i></div>',
   '<div class="dh-charge" role="progressbar" aria-label="Bolt charge" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden><div class="dh-charge-line"><i></i></div><span>CHARGING</span></div>',
   '<div class="dh-edge" role="status" hidden></div>',
   '<div class="dh-console"><div class="dh-identity">'+sigil+'<div class="dh-vitals"><div class="dh-nameline"><b>DOOM</b><span class="dh-flight">GROUNDED</span></div><div class="dh-vitalrow"><span>HP</span>'+gauge('hp','Health')+'<b class="dh-hp-number">100</b></div><div class="dh-vitalrow"><span>EN</span>'+gauge('energy','Energy')+'<b class="dh-energy-number">100</b></div></div></div>',
   '<div class="dh-abilities" aria-label="Abilities">'+abilities.map((a,i)=>'<div class="dh-ability" aria-label="'+a+'"><span class="dh-ability-icon">'+svg(pathIcons[i])+'</span><div><span class="dh-ability-key">'+keys[i]+'</span><span class="dh-ability-name">'+a+'</span></div><span class="dh-cool"></span></div>').join('')+'</div></div>',
   '<div class="dh-hint" hidden>RMB drag to look <i>·</i> WASD to move <i>·</i> H for controls</div>',
   '<div class="dh-result" hidden><div class="dh-kicker">FIELD REPORT</div><h2></h2><button type="button" data-act="restart">Restart encounter <span>T</span></button></div>',
   '<div class="dh-curtain" role="status">'+sigil+'<div class="dh-kicker">SOVEREIGN PROTOCOL</div><h1>Iron Dominion</h1><p class="dh-message">Preparing the district…</p><div class="dh-load-bar"></div></div>',
   '<dialog class="dh-manual" aria-label="Field manual"><div class="dh-manual-head"><div><div class="dh-kicker">SOVEREIGN PROTOCOL / 01</div><h2>Field manual</h2></div><button type="button" data-act="close" aria-label="Close field manual">×</button></div><p class="dh-brief">Defeat the sentinel. Aim your powers at a destructible structure to break it apart.</p><dl class="dh-controls">'+controls.map(([k,v])=>'<div><dt>'+v+'</dt><dd><kbd>'+k+'</kbd></dd></div>').join('')+'</dl><div class="dh-diagnostics"><span>Character</span><b class="dh-model">Checking</b><span>Simulation</span><b class="dh-backend">—</b><span>Frame rate</span><b class="dh-fps">—</b><span>Released pieces</span><b class="dh-pieces">0</b></div><div class="dh-buttons"><button type="button" data-act="quality">Quality: high</button><button type="button" data-act="restart">Restart encounter</button></div><p class="dh-credits"><a href="/assets/CREDITS.txt" target="_blank" rel="noopener">Asset credits / licenses</a> · Private reference study</p></dialog>'
 ].join('');
 root.appendChild(el);
 const find=<T extends Element=HTMLElement>(s:string)=>el.querySelector<T>(s)!;
 const dialog=find<HTMLDialogElement>('.dh-manual'),result=find('.dh-result'),hint=find('.dh-hint');
 const charge=find('.dh-charge'),chargeFill=find('.dh-charge-line i'),chargeText=find('.dh-charge span'),edge=find('.dh-edge');
 const model=find('.dh-model'),name=find('.dh-nameline>b'),map=find('.dh-map'),flight=find('.dh-flight'),backend=find('.dh-backend'),fps=find('.dh-fps'),pieces=find('.dh-pieces'),msg=find('.dh-message'),header=find('.dh-curtain h1'),report=find('.dh-result h2'),qualityButton=find<HTMLButtonElement>('[data-act="quality"]');
 const meter=(id:string)=>{const outer=find('.dh-'+id), fill=outer.firstElementChild as HTMLElement; let last=-1;return (n:number)=>{n=Math.max(0,Math.min(100,Math.round(Number.isFinite(n)?n:0)));if(n!==last){last=n;fill.style.transform='scaleX('+n/100+')';outer.setAttribute('aria-valuenow',String(n));}};};
 const hp=meter('hp'),en=meter('energy'),target=meter('enemy'),hpNum=find('.dh-hp-number'),enNum=find('.dh-energy-number');
 const slots=Array.from(el.querySelectorAll<HTMLElement>('.dh-ability')).map(node=>({node,cool:node.querySelector<HTMLElement>('.dh-cool')!}));
 let quality:Quality=initialQuality; qualityButton.textContent='Quality: '+quality; let hintTimer=0;
 let motion:MotionMode=feelOptions.initialMotion??'full';
 if(feelOptions.feel){
    const brief=find('.dh-brief');brief.textContent+=' Tap bolt or hold to charge; release toward a visible target.';
    for(const row of el.querySelectorAll('.dh-controls>div'))if(row.querySelector('kbd')?.textContent==='LMB')row.querySelector('dt')!.textContent='Tap / charge bolt';
    const button=document.createElement('button');button.type='button';button.dataset.act='motion';button.textContent='Camera motion: '+motion;find('.dh-buttons').appendChild(button);
 }
 let lastCharge=-1;
 const setText=(node:Element,s:string)=>{if(node.textContent!==s) node.textContent=s;};
 const notifyMenu=(open:boolean)=>{window.dispatchEvent(new CustomEvent('doom:menu',{detail:{open}}));};
 const release=()=>{if(document.pointerLockElement)document.exitPointerLock();};
 const open=()=>{if(dialog.open||el.dataset.phase!=='play')return;release();dialog.showModal();notifyMenu(true);};
 const close=()=>{if(dialog.open)dialog.close();};
 const handleClose=()=>{notifyMenu(false);(document.activeElement as HTMLElement|null)?.blur?.();};
 dialog.addEventListener('close',handleClose);
 const click=(e:MouseEvent)=>{const button=(e.target as Element)?.closest<HTMLButtonElement>('[data-act]');if(!button)return;e.stopPropagation();switch(button.dataset.act){case'manual':open();break;case'close':close();break;case'restart':close();onReset();button.blur();break;case'quality':quality=quality==='high'?'low':quality==='low'?'medium':'high';setText(qualityButton,'Quality: '+quality);onQuality(quality);break;case'motion':motion=motion==='full'?'reduced':motion==='reduced'?'off':'full';setText(button,'Camera motion: '+motion);feelOptions.onMotion?.(motion);break;}};
 el.addEventListener('click',click);
 const key=(e:KeyboardEvent)=>{if(e.code==='KeyH'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey){if((e.target as HTMLElement)?.matches?.('input,textarea,select,[contenteditable=true]'))return;e.preventDefault();e.stopImmediatePropagation();if(dialog.open)close();else open();}else if(dialog.open){e.stopImmediatePropagation();}};
 const pointer=(e:Event)=>{if((e.target as Element)?.closest?.('button,dialog'))e.stopPropagation();};
 window.addEventListener('keydown',key,true);el.addEventListener('pointerdown',pointer);el.addEventListener('mousedown',pointer);
 const lastState={terminal:false};
 return {
   update(s:HUDState){setText(name,s.loaded?'DOOM':'PROXY');setText(model,s.loaded?'Imported GLB':'Development fallback');hp(s.health);en(s.energy);target(s.enemyHealth);setText(hpNum,String(Math.round(s.health)));setText(enNum,String(Math.round(s.energy)));setText(flight,s.flying?'AIRBORNE':'GROUNDED');setText(map,s.map||'Sovereign District');setText(backend,s.backend||'Checking');setText(fps,Number.isFinite(s.fps)?Math.round(s.fps)+' FPS':'—');setText(pieces,String(s.destroyed));el.dataset.lowHealth=s.health<=25?'yes':'no';
    edge.hidden=!s.edgeNotice||s.status!=='active';if(s.edgeNotice)setText(edge,s.edgeNotice);
    slots.forEach(({node,cool},i)=>{const remaining=Math.max(0,s.cooldowns[i]||0);if(remaining>0){node.classList.add('dh-recharging');setText(cool,remaining>=1?Math.ceil(remaining)+'s':'·');}else{node.classList.remove('dh-recharging');setText(cool,'');}});
    const won=s.status==='victory',lost=s.status==='defeat',terminal=won||lost;
    if(terminal!==lastState.terminal){lastState.terminal=terminal;result.hidden=!terminal;el.classList.toggle('dh-terminal',terminal);if(terminal)release();}
    if(terminal)setText(report,won?'Sentinel defeated':'Armor breached');
   },
   updateCharge(progress:number,active:boolean){
    const show=Boolean(feelOptions.feel&&active&&el.dataset.phase==='play'&&!dialog.open&&!lastState.terminal);
    charge.hidden=!show;if(!show){lastCharge=-1;return;}
    const n=Math.round(Math.max(0,Math.min(1,Number.isFinite(progress)?progress:0))*100);
    if(n!==lastCharge){lastCharge=n;chargeFill.style.transform='scaleX('+n/100+')';charge.setAttribute('aria-valuenow',String(n));setText(chargeText,n>=99?'RELEASE':'CHARGING');charge.dataset.full=n>=99?'yes':'no';}
   },
   loading(message:string){el.dataset.phase='loading';setText(msg,message);setText(header,'Iron Dominion');},
   ready(){el.dataset.phase='play';hint.hidden=false;clearTimeout(hintTimer);hintTimer=window.setTimeout(()=>hint.hidden=true,6500);},
   error(message:string){el.dataset.phase='error';setText(header,'Scene unavailable');setText(msg,message);},
   dispose(){clearTimeout(hintTimer);if(dialog.open){dialog.close();notifyMenu(false);}window.removeEventListener('keydown',key,true);el.removeEventListener('click',click);el.removeEventListener('pointerdown',pointer);el.removeEventListener('mousedown',pointer);dialog.removeEventListener('close',handleClose);el.remove();}
 };
}



