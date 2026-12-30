// Real Chromium OfflineAudioContext only: no game render/device playback.
import {chromium} from '@playwright/test';
import {rolldown} from 'rolldown';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const out='docs/qa-town10-world/rebuild-wave-arrival/';let browser;const bundle=await rolldown({input:'src/sound.ts',platform:'browser'});
try{
 const code=(await bundle.generate({format:'iife',name:'AudioGame'})).output.find(x=>x.type==='chunk').code;
 const exe=[chromium.executablePath(),process.env.PROGRAMFILES+'/Google/Chrome/Application/chrome.exe',process.env['PROGRAMFILES(X86)']+'/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
 browser=await chromium.launch({headless:true,executablePath:exe,args:['--disable-gpu','--mute-audio']});const page=await browser.newPage();await page.goto('about:blank');await page.addScriptTag({content:code});
 const cases=[];
 for(const mode of ['eight','single','soldier','muted','paused','far']){
   const p=await page.evaluate(async mode=>{
     const hz=24000,c=new OfflineAudioContext(2,hz*2,hz),old=window.AudioContext;let now=0;
     const adapter=new Proxy(c,{get(o,k){if(k==='state')return 'running';if(k==='currentTime')return now;const value=Reflect.get(o,k,o);return typeof value==='function'?value.bind(o):value}});window.AudioContext=class{constructor(){return adapter}};
     try{const s=window.AudioGame.createSound();s.init();if(mode==='muted')s.toggle();
       const listener={position:{x:0,y:1,z:0},right:{x:1,y:0,z:0}},point={x:4,y:1,z:mode==='far'?-150:-3};now=.03;
       if(mode==='eight')for(let i=0;i<8;i++)s.enemyArrival(i===7?'gunship':'soldier','real'+i,point,listener,1);
       else s.enemyArrival(mode==='soldier'?'soldier':'gunship','one',point,listener,1);
       now=.12;s.updateEnemyAmbience(.12,[],listener,mode!=='paused');const a=await c.startRendering(),ch=[a.getChannelData(0),a.getChannelData(1)],rms=x=>Math.sqrt(x.reduce((s,n)=>s+n*n,0)/x.length);let peak=0;
       for(const v of ch)for(const x of v)peak=Math.max(peak,Math.abs(x));
       const env=Array.from({length:20},(_,i)=>ch.map(v=>rms(v.slice(i*2400,(i+1)*2400))));
       return{mode,peak,rms:ch.map(rms),env,stats:s.soundscapeStats().enemyRoster};
     }finally{window.AudioContext=old}
   },mode);cases.push(p)
 }
 const [eight,one,soldier,muted,paused,far]=cases;
 assert.ok(eight.peak>.012&&eight.peak<.09);assert.deepEqual(eight.env,one.env);assert.equal(eight.stats.arrivalsQueued,8);assert.equal(eight.stats.arrivalsPlayed,1);assert.equal(eight.stats.arrivalsCombined,7);
 assert.ok(eight.rms[1]>soldier.rms[1]);assert.equal(muted.peak,0);assert.equal(paused.peak,0);assert.equal(far.peak,0);
 await mkdir(out,{recursive:true});await writeFile(out+'native-audio-report.json',JSON.stringify({method:'Actual Chromium native OfflineAudioContext game API, deterministic 8-unit actual-deployment callback fixture; no renderer, music or speaker listening',cases},null,2));console.log(cases.map(p=>({mode:p.mode,peak:p.peak,rms:p.rms,queued:p.stats.arrivalsQueued,played:p.stats.arrivalsPlayed,combined:p.stats.arrivalsCombined})));
}finally{await browser?.close();await bundle.close()}
