import {chromium} from '@playwright/test';
import {rolldown} from 'rolldown';
import {existsSync} from 'node:fs';
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const out='docs/qa-town10-world/rebuild-cinematic-residue/contact-audio-native.json';let browser;const b=await rolldown({input:'src/sound.ts',platform:'browser'});
try{
 const code=(await b.generate({format:'iife',name:'DominionAudio'})).output.find(x=>x.type==='chunk').code;
 const exe=[chromium.executablePath(),process.env.PROGRAMFILES+'/Google/Chrome/Application/chrome.exe',process.env['PROGRAMFILES(X86)']+'/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
 browser=await chromium.launch({headless:true,executablePath:exe,args:['--disable-gpu','--mute-audio']});const page=await browser.newPage();await page.goto('about:blank');await page.addScriptTag({content:code});
 const cases=[];
 for(const mode of ['contact','crash','contact-left','once','muted','far','quiet']){
 const r=await page.evaluate(async mode=>{
  const hz=24000,o=new OfflineAudioContext(2,Math.ceil(hz*1.65),hz),previous=window.AudioContext;let when=0;
  const adapter=new Proxy(o,{get(obj,k){if(k==='state')return 'running';if(k==='currentTime')return when;const val=Reflect.get(obj,k,obj);return typeof val==='function'?val.bind(obj):val}});
  window.AudioContext=class{constructor(){return adapter}};
  try{
   const s=window.DominionAudio.createSound();s.init();if(mode==='muted')s.toggle();when=.05;
   const l={position:{x:0,y:1,z:0},right:{x:1,y:0,z:0}},p={x:mode==='contact-left'?-4:4,y:1.4,z:mode==='far'?-75:-3};
   if(mode!=='quiet'){s.actorContact(mode==='crash'?'crash':'hostile',p,l);if(mode==='once')for(let i=0;i<8;i++)s.actorContact('hostile',p,l)}
   const a=await o.startRendering(),ch=[a.getChannelData(0),a.getChannelData(1)],rms=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);let peak=0;for(const c of ch)for(const n of c)peak=Math.max(peak,Math.abs(n));
   const envelope=Array.from({length:16},(_,i)=>ch.map(x=>rms(x.slice(i*2400,(i+1)*2400))));
   return {mode,peak,rms:ch.map(rms),envelope,stats:s.soundscapeStats().battleContact}
  }finally{window.AudioContext=previous}
 },mode);cases.push(r)}
 const [hit,crash,left,once,muted,far,quiet]=cases;
 assert.ok(hit.peak>.045&&crash.peak>.05&&crash.peak<.35);assert.ok(crash.envelope[5][1]>hit.envelope[5][1]+.004);
 assert.ok(hit.rms[1]>hit.rms[0]*3&&left.rms[0]>left.rms[1]*3);assert.deepEqual(once.envelope,hit.envelope);assert.equal(once.stats.contacts,1);assert.equal(once.stats.dropped,8);
 assert.equal(muted.peak,0);assert.equal(quiet.peak,0);assert.ok(far.peak<hit.peak*.12);
 await mkdir(out.slice(0,out.lastIndexOf('/')),{recursive:true});await writeFile(out,JSON.stringify({method:'Actual Chromium OfflineAudioContext with source game sound API, virtual verified-type event fixtures; no game speaker playback',cases},null,2));console.log(cases.map(({mode,peak,rms})=>({mode,peak,rms})));
}finally{await browser?.close();await b.close()}
