// Real Web Audio rendering of the game's public sound API; no OS audio or GPU.
// Distinct from a recording of a played Town10 run. No music or external samples.
import {chromium} from '@playwright/test';
import {rolldown} from 'rolldown';
import {mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const artifact='docs/qa-town10-world/rebuild-optics-foley-20261226';
const build=await rolldown({input:'src/sound.ts',platform:'browser'});let browser;
try{
 const {output}=await build.generate({format:'iife',name:'DominionAudio'});const code=output.find(x=>x.type==='chunk').code;
 const exe=[chromium.executablePath(),process.env.PROGRAMFILES+'/Google/Chrome/Application/chrome.exe',process.env['PROGRAMFILES(X86)']+'/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
 browser=await chromium.launch({headless:true,executablePath:exe,args:['--disable-gpu','--mute-audio']});
 const page=await browser.newPage();await page.goto('about:blank');await page.addScriptTag({content:code});
 const profiles=[];
 for(const [kind,surf,x,vol,grounded] of [['footstep','asphalt',4,1,true],['footstep','asphalt',-4,1,true],['footstep','grass',4,1,true],['footstep','wood',4,1,true],['landing','asphalt',4,1,true],['footstep','asphalt',4,0,true],['footstep','asphalt',4,1,false]]){
  const result=await page.evaluate(async([kind,surface,x,volume,grounded])=>{
    const hz=24000,n=hz,at=.069;
    const o=new OfflineAudioContext(2,n,hz);
    // Only the context clock and "running" state are bound before offline rendering;
    // all nodes, filters, buffer samples, stereo panning and mixing are native Web Audio.
    let when=0;const adapter=new Proxy(o,{get(obj,k){if(k==='state')return 'running';if(k==='currentTime')return when;const val=Reflect.get(obj,k,obj);return typeof val==='function'?val.bind(obj):val}});
    const previous=window.AudioContext;window.AudioContext=class{constructor(){return adapter}};
    let s;try{s=window.DominionAudio.createSound();s.init();s.updateSoundscape(1/60,()=>({flying:false,grounded:true,speed:0,vertical:0,dash:false,casting:false}),{position:{x:0,y:1.5,z:0},right:{x:1,y:0,z:0}},()=>[],true);if(!volume)s.toggle();
    when=at;s.emit(kind,{kind,surface,position:{x,y:0,z:-2},normal:{x:0,y:1,z:0},grounded,strength:kind==='landing'?.92:.55});
    const a=await o.startRendering(),channels=[a.getChannelData(0),a.getChannelData(1)];
    const rms=v=>Math.sqrt(v.reduce((sum,x)=>sum+x*x,0)/v.length);
    const energy=channels.map(v=>rms(v));let peak=0;for(const v of channels)for(const sample of v)peak=Math.max(peak,Math.abs(sample));
    return {kind,surface,x,volume,grounded,rms:energy,peak,boots:s.soundscapeStats().boots,tailRms:Math.max(...channels.map(x=>rms(x.slice(hz*.7)))),digitalDuration:1};
    }finally{window.AudioContext=previous}
  },[kind,surf,x,vol,grounded]);profiles.push(result);
 }
 const [right,left,grass,wood,land,mute,air]=profiles;
 assert.ok(right.rms[1]>right.rms[0]*2);assert.ok(left.rms[0]>left.rms[1]*2);assert.ok(Math.abs(left.rms[0]-right.rms[1])<1e-5);
 assert.notEqual(grass.rms[1],wood.rms[1]);assert.ok(land.rms[1]>right.rms[1]*1.35);
 assert.equal(mute.peak,0);assert.equal(air.peak,0);
 assert.ok(profiles.every(p=>p.peak<.3&&p.tailRms<1e-6));
 await mkdir(artifact,{recursive:true});await writeFile(artifact+'/audio-report.json',JSON.stringify({method:'Chromium real Web Audio offline using DOMINION createSound().emit, native stereo panner and actual master gain; not a gameplay recording or listening test',profiles},null,2));
 console.log(JSON.stringify(profiles.map(p=>({k:p.kind,s:p.surface,x:p.x,volume:p.volume,grounded:p.grounded,rms:p.rms,peak:p.peak})),null,2));
}finally{await browser?.close();await build.close()}
