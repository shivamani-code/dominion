// Native Chromium Web Audio offline: gameplay sound API only, no browser
// game renderer/physical speakers/recorded or externally supplied audio.
import {chromium} from '@playwright/test';
import {rolldown} from 'rolldown';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const roles=['soldier','robot','mech','drone','heavyDrone','gunship'];
const out='docs/qa-town10-world/rebuild-enemy-roster-feedback/';let browser;
const bundle=await rolldown({input:'src/sound.ts',platform:'browser'});
try{
 const code=(await bundle.generate({format:'iife',name:'AudioGame'})).output.find(x=>x.type==='chunk').code;
 const exe=[chromium.executablePath(),process.env.PROGRAMFILES+'/Google/Chrome/Application/chrome.exe',process.env['PROGRAMFILES(X86)']+'/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
 browser=await chromium.launch({headless:true,executablePath:exe,args:['--disable-gpu','--mute-audio']});const page=await browser.newPage();await page.goto('about:blank');await page.addScriptTag({content:code});
 const profiles=[];
 const cases=[...roles.map(k=>({role:k,kind:'fire'})),...['soldier','robot','mech'].map(k=>({role:k,kind:'step'})),...['drone','heavyDrone','gunship'].map(k=>({role:k,kind:'air'})),{role:'gunship',kind:'crash'},{role:'soldier',kind:'hit',left:true},{role:'soldier',kind:'hit',mute:true},{role:'mech',kind:'defeat',zero:true},{role:'drone',kind:'air',disabled:true}];
 for(const test of cases){
   const q=await page.evaluate(async spec=>{
     const hz=24000,seconds=1.8,ac=new OfflineAudioContext(2,Math.ceil(hz*seconds),hz),old=window.AudioContext;let now=0;
     const adapter=new Proxy(ac,{get(obj,k){if(k==='state')return 'running';if(k==='currentTime')return now;const value=Reflect.get(obj,k,obj);return typeof value==='function'?value.bind(obj):value}});window.AudioContext=class{constructor(){return adapter}};
     try{const s=window.AudioGame.createSound();s.init();if(spec.mute)s.toggle();now=.07;
       const p={x:spec.left?-4:4,y:1,z:-3},l={position:{x:0,y:1,z:0},right:{x:1,y:0,z:0}};
       if(spec.kind==='air'){s.updateEnemyAmbience(.12,[{id:'a',archetype:spec.role,position:p,hp:100,speed:4,airborne:true,frozen:!!spec.disabled}],l,true)}
       else{s.enemyCue(spec.kind,spec.role,'unit-real-event',p,l,spec.zero?0:1)}
       const a=await ac.startRendering(),ch=[a.getChannelData(0),a.getChannelData(1)],rms=v=>Math.sqrt(v.reduce((sum,n)=>sum+n*n,0)/v.length);let peak=0;
       for(const c of ch)for(const x of c)peak=Math.max(peak,Math.abs(x));const envelope=Array.from({length:18},(_,i)=>ch.map(v=>rms(v.slice(i*2400,(i+1)*2400))));
       return {spec,peak,rms:ch.map(rms),envelope,stats:s.soundscapeStats().enemyRoster};
     }finally{window.AudioContext=old}
   },test);profiles.push(q)
 }
 assert.ok(profiles.slice(0,13).every(p=>p.peak>.003&&p.peak<.34&&p.rms[1]>p.rms[0]));assert.ok(profiles.slice(0,6).every(p=>p.stats.counts[p.spec.role]===1));
 const [soldierStep,robotStep,mechStep]=profiles.slice(6,9);assert.ok(mechStep.rms[1]>soldierStep.rms[1]*1.2);assert.notDeepEqual(robotStep.envelope,soldierStep.envelope);
 assert.ok(profiles.slice(9,12).every(p=>p.stats.aerial===1));assert.notDeepEqual(profiles[10].envelope,profiles[11].envelope);
 assert.ok(profiles[13].rms[0]>profiles[13].rms[1]);assert.equal(profiles[14].peak,0);assert.equal(profiles[15].peak,0);assert.equal(profiles[16].peak,0);
 await mkdir(out,{recursive:true});await writeFile(out+'native-audio-report.json',JSON.stringify({method:'Real Chromium native WebAudio OfflineAudioContext on game public sound APIs; event fixtures not full game or physical speaker listening',profiles},null,2));
 console.log(profiles.map(p=>({role:p.spec.role,kind:p.spec.kind,peak:p.peak,rms:p.rms})));
 }finally{await browser?.close();await bundle.close()}
