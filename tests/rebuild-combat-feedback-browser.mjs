// Native Chromium Canvas2D and real WebAudio offline verification of game
// feedback. This is a deterministic fixture, not actual Town10 gameplay.
import {chromium} from '@playwright/test';
import {rolldown} from 'rolldown';
import {mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
let browser;const out='docs/qa-town10-world/rebuild-combat-feedback';
const build=await rolldown({input:{audio:'src/sound.ts',view:'src/threat-feedback.ts'},platform:'browser'});
try{
 const au=await rolldown({input:'src/sound.ts',platform:'browser'}),ui=await rolldown({input:'src/threat-feedback.ts',platform:'browser'});
 const ac=(await au.generate({format:'iife',name:'DominionAudio'})).output.find(x=>x.type==='chunk').code;
 const uc=(await ui.generate({format:'iife',name:'DominionThreat'})).output.find(x=>x.type==='chunk').code;
 await au.close();await ui.close();
 const exe=[chromium.executablePath(),process.env.PROGRAMFILES+'/Google/Chrome/Application/chrome.exe',process.env['PROGRAMFILES(X86)']+'/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
 browser=await chromium.launch({headless:true,executablePath:exe,args:['--disable-gpu','--mute-audio']});
 const p=await browser.newPage({viewport:{width:1280,height:720}});await p.goto('about:blank');await p.addScriptTag({content:ac});await p.addScriptTag({content:uc});
 await mkdir(out,{recursive:true});
 const visual=await p.evaluate(()=>{
   document.body.style.margin='0';document.body.style.background='#293230';document.body.innerHTML='<main id="app" style="position:absolute;inset:0"><canvas id="game"></canvas><section class="doom-hud" style="position:absolute;z-index:10;top:20px;left:20px;color:white">HUD remains above overlay</section></main>';
   const t=window.DominionThreat.createThreatOverlay(),state={damage:.8,indicators:[{id:'warning',kind:'charge',angle:-Math.PI/2,strength:.8,progress:.83},{id:'damage',kind:'damage',angle:Math.PI,strength:.75,progress:1,amount:11}]};
   t.render(state,'full',false);const el=document.querySelector('#dominion-threat-optics'),cx=el.getContext('2d'),alphaAt=(x,y)=>cx.getImageData(x,y,1,1).data[3];
   const probe=()=>{let n=0;const a=cx.getImageData(0,0,el.width,el.height).data;for(let i=3;i<a.length;i+=4)if(a[i]>0)n++;return {alpha:n,pointer:getComputedStyle(el).pointerEvents,z:getComputedStyle(el).zIndex,center:alphaAt(640,360),edge:alphaAt(0,0),top:alphaAt(640,243),left:alphaAt(518,360)}};
   const full=probe();const img=el.toDataURL('image/png');t.render(state,'reduced',false);const reduced=probe();
   t.render(state,'off',false);const off=probe();document.querySelector('.doom-hud').dataset.hudHidden='yes';t.render(state,'full',false);const hudHidden=el.hidden;
   document.querySelector('.doom-hud').dataset.hudHidden='no';t.render(state,'full',true);const pauseHidden=el.hidden;t.dispose();
   return {full,reduced,off,hudHidden,pauseHidden,disposed:document.querySelector('#dominion-threat-optics')===null,img};
 });
 assert.equal(visual.full.pointer,'none');assert.equal(visual.full.center,0);assert.ok(visual.full.edge>0&&visual.full.top>0&&visual.full.left>0);
 assert.equal(visual.reduced.edge,0);assert.equal(visual.off.edge,0);assert.ok(visual.off.top>0);assert.ok(visual.pauseHidden&&visual.hudHidden&&visual.disposed);
 await writeFile(out+'/native-overlay-transparent.png',Buffer.from(visual.img.split(',')[1],'base64'));delete visual.img;
 const cases=[];
 for(const mode of ['lock','urgent','shot','armor-right','armor-left','armor-muted','no-damage','paused','measured-boost']){
   const a=await p.evaluate(async mode=>{
     const rate=24000,o=new OfflineAudioContext(2,rate*2,rate),previous=window.AudioContext;let when=0;
     const adapter=new Proxy(o,{get(obj,k){if(k==='state')return 'running';if(k==='currentTime')return when;const val=Reflect.get(obj,k,obj);return typeof val==='function'?val.bind(obj):val}});
     window.AudioContext=class{constructor(){return adapter}};
     try{
       const s=window.DominionAudio.createSound();s.init();
       const l={position:{x:0,y:1,z:0},right:{x:1,y:0,z:0}},w={id:'lock-live',kind:mode==='shot'?'shot':'charge',point:{x:5,y:1,z:-3},urgency:mode==='lock'?.5:.87};
       if(mode==='armor-muted')s.toggle();
       when=.09;
       if(mode==='measured-boost'){
         for(const speed of [2,3,7.5,8,8]){when+=.1;s.updateSoundscape(.1,()=>({flying:true,grounded:false,speed,vertical:0,casting:false,dash:false}),l,()=>[],true)}
         when+=.32;s.updateSoundscape(.1,()=>({flying:false,grounded:true,speed:0,vertical:0,casting:false,dash:false}),l,()=>[],false);
       }else if(mode.startsWith('armor')||mode==='no-damage'){
         s.armorHit(mode==='no-damage'?0:11,{x:0,y:1,z:0},{x:mode==='armor-left'?1:-1,y:0,z:0},l);
       }else s.updateThreatWarning(w,l,mode!=='paused');
       const buffer=await o.startRendering(),ch=[buffer.getChannelData(0),buffer.getChannelData(1)];
       let peak=0;for(const v of ch)for(const x of v)peak=Math.max(peak,Math.abs(x));const rms=ch.map(v=>Math.sqrt(v.reduce((s,n)=>s+n*n,0)/v.length));
       return {mode,peak,rms,stats:s.soundscapeStats()};
     }finally{window.AudioContext=previous}
   },mode);cases.push(a)
 }
 const [lock,urgent,shot,right,left,muted,noDamage,paused,boost]=cases;
 assert.ok(lock.peak>.005&&urgent.peak>lock.peak&&shot.peak>.005);
 assert.ok(right.rms[1]>right.rms[0]*4&&left.rms[0]>left.rms[1]*4);assert.ok(right.peak>urgent.peak&&left.peak<.3);
 assert.equal(muted.peak,0);assert.equal(noDamage.peak,0);assert.equal(paused.peak,0);assert.ok(boost.stats.flightAccent.boosts>=1&&boost.peak>.01);
 await writeFile(out+'/native-fixture-report.json',JSON.stringify({method:'Real Chromium Canvas2D overlay and OfflineAudioContext; deterministic virtual game-event fixtures, not full game or speaker listening',visual,cases},null,2));
 console.log(JSON.stringify({visual,cases:cases.map(({mode,peak,rms})=>({mode,peak,rms}))},null,2));
}finally{await browser?.close();await build.close()}
