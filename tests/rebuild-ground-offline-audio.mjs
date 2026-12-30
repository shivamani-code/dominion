// Native Web Audio rendering of the actual game's sound API. No WebGL,
// physical device audio, music, or third-party samples are accessed.
import {chromium} from '@playwright/test';
import {rolldown} from 'rolldown';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const output='docs/qa-town10-world/rebuild-optics-foley-20261226/ground-audio-report.json';
const snap=JSON.parse(await readFile('docs/qa-town10-world/rebuild-candidate-20261226-2005/report.json','utf8')).states['13-ground-fresh-crack'],cast=snap.sandbox.lastCast;
const at={x:cast.target[0],y:cast.target[1],z:cast.target[2]};
const event={kind:'deform',slot:8,point:at,affected:cast.affected,strength:cast.strength,radius:cast.radius};
const build=await rolldown({input:'src/sound.ts',platform:'browser'});let browser;
try{
 const {output:bundle}=await build.generate({format:'iife',name:'DominionAudio'});const code=bundle.find(x=>x.type==='chunk').code;
 const exe=[chromium.executablePath(),process.env.PROGRAMFILES+'/Google/Chrome/Application/chrome.exe',process.env['PROGRAMFILES(X86)']+'/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
 browser=await chromium.launch({headless:true,executablePath:exe,args:['--disable-gpu','--mute-audio']});const page=await browser.newPage();await page.goto('about:blank');await page.addScriptTag({content:code});
 const profiles=[];
 for(const mode of ['actual','same-impact','far','muted','empty','single-heavy-ground','same-contact-air','same-contact-settle']){
   const result=await page.evaluate(async({mode,event})=>{
     const hz=24000,seconds=1.9,o=new OfflineAudioContext(2,Math.ceil(hz*seconds),hz);
     let when=0;const adapter=new Proxy(o,{get(obj,k){if(k==='state')return 'running';if(k==='currentTime')return when;const val=Reflect.get(obj,k,obj);return typeof val==='function'?val.bind(obj):val}});
     const previous=window.AudioContext;window.AudioContext=class{constructor(){return adapter}};
     try{const s=window.DominionAudio.createSound();s.init();const {point:p}=event;
     const l={position:{x:p.x-4,y:p.y+1.7,z:p.z+3+(mode==='far'?70:0)},right:{x:1,y:0,z:0}};
     if(mode==='muted')s.toggle();when=.08;
     if(mode.startsWith('same-contact')||mode==='single-heavy-ground'){
       const isGround=mode!=='same-contact-air',e={kind:'contact',position:p,material:'concrete',size:3.4,energy:.85,
       source:{id:'solver-fixture',actor:88,structural:true,cause:'direct',proxyMass:14.6},contact:{force:650,speed:5,grounded:isGround,phase:mode==='same-contact-settle'?'settling':'impact'}};
       s.emitImpact(e,l);s.updateDestruction(.05,l,undefined,true);
     }else{
       s.resourceCue(mode==='empty'?{...event,affected:0}:event,l);
       if(mode==='same-impact'){s.resourceCue(event,l);s.resourceCue({...event,kind:'impact',affected:0},l)}
     }
     const a=await o.startRendering(),ch=[a.getChannelData(0),a.getChannelData(1)];
     const rms=v=>Math.sqrt(v.reduce((s,x)=>s+x*x,0)/v.length);
     const envelopes=Array.from({length:18},(_,i)=>ch.map(v=>rms(v.slice(i*2400,(i+1)*2400))));
     let peak=0;for(const v of ch)for(const x of v)peak=Math.max(peak,Math.abs(x));
     return {mode,peak,rms:ch.map(rms),envelopes,terrain:s.resourceStats(),destruction:s.destructionStats()};
     }finally{window.AudioContext=previous}
   },{mode,event});profiles.push(result);
 }
 const [real,same,far,muted,empty,ground,air,settle]=profiles;
 assert.equal(real.terrain.groundFracture.played,1);assert.ok(real.peak>.045&&real.peak<.25);
 assert.deepEqual(real.envelopes,same.envelopes);assert.equal(same.terrain.amplified,0);assert.equal(same.terrain.groundFracture.duplicates,1);
 assert.ok(real.rms[1]>real.rms[0]&&far.peak<real.peak*.2);assert.equal(muted.peak,0);assert.equal(empty.peak,0);
 assert.ok(ground.destruction.planned.rumble>0&&ground.destruction.planned.crash>0);assert.equal(air.destruction.planned.rumble,0);assert.equal(settle.destruction.planned.rumble,0);
 assert.ok(ground.peak>0&&ground.peak<.28);
 await mkdir(output.slice(0,output.lastIndexOf('/')),{recursive:true});
 await writeFile(output,JSON.stringify({method:'Chromium Web Audio offline, exact native ground cast metadata plus labelled hypothetical solver contact cases; not full gameplay listening',event,profiles},null,2));
 console.log(JSON.stringify(profiles.map(x=>({mode:x.mode,peak:x.peak,rms:x.rms,terrain:x.terrain.groundFracture,planned:x.destruction.planned})),null,2));
}finally{await browser?.close();await build.close()}
