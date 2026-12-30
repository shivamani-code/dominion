import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem,totalmem} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile),width=1920,height=1080;
const url='http://127.0.0.1:5197/?map=town10&quality=medium&physics=cpu&feel=1&sandbox=1&world=1&mute=1';
const out='docs/character/qa-locomotion-native';
await mkdir(out,{recursive:true});
const mb=n=>Math.round(n/1048576),now=()=>performance.now(),start=now();
const report={url,utc:new Date().toISOString(),viewport:{width,height,dpr:1},scope:'locomotion-only actual town10 headless browser. No powers/test blast, no combat, no visible OS pointer; real keyboard inputs and read-only diagnostics.',startFreeMiB:mb(freemem()),totalMiB:mb(totalmem()),checks:{},gpu:[],errors:[],warnings:[],assets:[],samples:[],stages:[],capture:null};
let browser,page,guard,low=0,cdp,frames=[],onFrame;
const horizontal=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
async function gpu(label){try{const {stdout}=await exec('nvidia-smi',['--query-gpu=name,memory.used,memory.total,utilization.gpu,temperature.gpu','--format=csv,noheader,nounits'],{timeout:3000,windowsHide:true});const[n,u,t,p,c]=stdout.trim().split(',').map(v=>v.trim());const q={label,name:n,usedMiB:+u,totalMiB:+t,utilization:+p,tempC:+c,freeMiB:mb(freemem())};report.gpu.push(q);return q}catch(e){report.warnings.push(String(e));return null}}
const snap=()=>page.evaluate(()=>window.__doom.snapshot());
const wait=ms=>page.waitForTimeout(ms);
function check(k,v){report.checks[k]=!!v}
async function screenshot(label){const s=await snap();await page.screenshot({path:out+'/'+label+'.jpg',type:'jpeg',quality:90,timeout:25000});report.stages.push({label,t:Math.round(now()-start),position:s.position,mobility:s.mobility,camera:s.cameraPosition,grounded:s.grounded});return s}
async function sample(label){const s=await snap();report.samples.push({label,t:Math.round(now()-start),position:s.position,forward:s.forward,grounded:s.grounded,mobility:s.mobility,feel:s.feel,camera:s.cameraPosition,frame:s.frame});return s}
async function keyMove(keys,ms,label,shot=true){
 const initial=await sample(label+'-start');for(const k of keys)await page.keyboard.down(k);
 try{
  const t=now();let mid=false;
  while(now()-t<ms){await wait(Math.min(140,Math.max(15,ms-(now()-t))));await sample(label);
   if(shot&&!mid&&now()-t>ms*.55){mid=true;await screenshot(label+'-during');}}
 }finally{for(const k of [...keys].reverse())await page.keyboard.up(k)}
 const final=await sample(label+'-end');report.stages.push({label,from:initial.position,to:final.position,displacement:horizontal(initial.position,final.position),keyList:keys,ms});return{initial,final};
}
async function settle(label,ms=500){const a=await sample(label+'-start');await wait(ms);const b=await sample(label+'-end');return {initial:a,final:b,drift:horizontal(a.position,b.position)}}
async function beginCapture(){cdp=await page.context().newCDPSession(page);onFrame=e=>{cdp.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{});frames.push({time:e.metadata.timestamp??Date.now()/1000,bytes:Buffer.from(e.data,'base64')})};cdp.on('Page.screencastFrame',onFrame);await cdp.send('Page.startScreencast',{format:'jpeg',quality:84,maxWidth:1280,maxHeight:720,everyNthFrame:2})}
async function collectTiming(n=100){return page.evaluate(n=>new Promise(r=>{let last=0,a=[],done=false;function end(){if(!done){done=true;r(a)}}function f(t){if(done)return;if(last)a.push(t-last);last=t;if(a.length>=n)end();else requestAnimationFrame(f)}requestAnimationFrame(f);setTimeout(end,5000)}),n)}
function frameStats(a){let sorted=[...a].sort((a,b)=>a-b);return{count:a.length,avgFps:a.length?1000/(a.reduce((n,v)=>n+v,0)/a.length):null,p95Ms:sorted[Math.floor(sorted.length*.95)]??null}}
try{
 const g=await gpu('preflight');if(report.startFreeMiB<4500||g&&g.totalMiB-g.usedMiB<1800||g&&g.utilization>65&&g.usedMiB>1200)throw Error('Unsafe resource headroom; native renderer not launched');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});
 page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(['warning','error'].includes(m.type()))report.warnings.push(m.type()+': '+m.text().slice(0,250))});page.on('response',r=>{if(/town10-v6\.gltf|doom\.glb/i.test(r.url()))report.assets.push({url:r.url(),status:r.status()})});
 guard=setInterval(()=>{const f=mb(freemem());report.minFreeMiB=Math.min(report.minFreeMiB??f,f);low=f<1150?low+1:0;if(low>=2){report.failure='Memory guard stopped own browser';clearInterval(guard);browser.close().catch(()=>{})}},1600);
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});await page.waitForFunction(()=>window.__doom?.snapshot().ready||document.querySelector('.doom-hud')?.dataset.phase==='error',null,{timeout:180000});let initial=await snap();
 if(!initial.ready||initial.mode!=='doom-world')throw Error('Expected native world player not active');
 await wait(650);initial=await screenshot('01-original-doom-idle');
 const adapter=await page.evaluate(async()=>{const a=await navigator.gpu?.requestAdapter();return a?{vendor:a.info?.vendor,architecture:a.info?.architecture,isFallbackAdapter:a.info?.isFallbackAdapter}:null});report.adapter=adapter;
 check('NativeRTXAndAuthoredModel',adapter?.vendor==='nvidia'&&!adapter?.isFallbackAdapter&&/WebGPU/.test(initial.renderBackend)&&initial.assetLoaded&&report.assets.some(x=>/town10-v6/.test(x.url)&&x.status===200));
 check('WorldLocomotionDiagnostics',initial.mobility?.gaitMode!=null&&Array.isArray(initial.mobility?.stance)&&initial.sandbox?.opponentEnabled===false);
 report.idle=frameStats(await collectTiming(120));await gpu('idle');
 await beginCapture();
 // Side-on actual walking, then true ninety and reversal turns. Keep camera
 // logical forward fixed for clear leg/armor silhouette and actual input.
 const walking=await keyMove(['d'],1400,'02-walk-side-actual');
 const turn=await keyMove(['w'],1250,'03-turn-ninety');
 const reverse=await keyMove(['s'],1250,'04-reverse-180');
 const stop=await settle('05-stop',650);await screenshot('05-stop-still');
 const run=await keyMove(['a','Shift'],1450,'06-held-shift-run');
 const runStop=await settle('07-run-stop',650);await screenshot('07-run-stop-still');
 report.motions={walking,turn,reverse,stop,run,runStop};
 check('VisibleActualWalkTurnReverse',horizontal(walking.initial.position,walking.final.position)>.8&&horizontal(turn.initial.position,turn.final.position)>.8&&horizontal(reverse.initial.position,reverse.final.position)>.8);
 check('RootStopsAndRunDistinct',stop.drift<.4&&runStop.drift<.4&&horizontal(run.initial.position,run.final.position)>1.9&&run.final.mobility.dashCount===initial.mobility.dashCount);
 const speeds=report.samples.filter(s=>s.label==='02-walk-side-actual').map(s=>s.mobility?.actualSpeed??0),runs=report.samples.filter(s=>s.label==='06-held-shift-run').map(s=>s.mobility?.actualSpeed??0);
 report.measuredSpeeds={walkPeak:Math.max(...speeds),runPeak:Math.max(...runs)};check('NativeHumanWalkRunSpeed',report.measuredSpeeds.walkPeak>=1.45&&report.measuredSpeeds.walkPeak<=2.3&&report.measuredSpeeds.runPeak>=3.0&&report.measuredSpeeds.runPeak<=3.85);
 // Optional exact real route supplied by authored-source geometry QA. Reset is
 // actual T keyboard in this private preview, not diagnostic teleport or power.
 if(process.env.QA_CURB_ROUTE){
   const route=JSON.parse(process.env.QA_CURB_ROUTE);await page.keyboard.press('t');await wait(330);let c0=await sample('curb-start');
   const heights=[];for(const move of route){let x=await keyMove(move.keys,move.ms,move.label??'curb-actual');heights.push(x.final.position[1]);}
   let c1=await screenshot('08-authored-curb-actual');report.curb={start:c0.position,end:c1.position,heights,surface:c1.mobility.lastSurface,grounded:c1.grounded};
   check('ActualCurbNavigation',c1.grounded&&Math.max(...heights)-c0.position[1]>.07);
 }
 const end=await snap();report.end=end;
 check('NoPowersOrEnemy',end.sandbox?.casts===0&&end.sandbox?.opponentEnabled===false&&end.destruction?.destroyed===0);
 check('NoPageErrors',report.errors.length===0);
 const aims=report.samples.filter(s=>Number.isFinite(s.feel?.aimRayDot));report.aim={samples:aims.length,min:Math.min(...aims.map(s=>s.feel.aimRayDot)),maxOriginDelta:Math.max(...aims.map(s=>s.feel.aimOriginDelta??0))};check('NativeAimInvariant',aims.length>0&&report.aim.min>.998&&report.aim.maxOriginDelta<.004);
}catch(e){report.failure??=String(e.stack||e)}
finally{
 if(cdp){await cdp.send('Page.stopScreencast').catch(()=>{});cdp.off('Page.screencastFrame',onFrame);await cdp.detach().catch(()=>{})}
 clearInterval(guard);await browser?.close().catch(()=>{});await gpu('closed');report.endFreeMiB=mb(freemem());
 if(frames.length>1){const dir=out+'/frames';await mkdir(dir,{recursive:true});const lines=[];for(let i=0;i<frames.length;i++){let name='frame-'+String(i).padStart(5,'0')+'.jpg';await writeFile(dir+'/'+name,frames[i].bytes);lines.push("file '"+name+"'");if(i+1<frames.length)lines.push('duration '+Math.max(.001,frames[i+1].time-frames[i].time).toFixed(6))}lines.push("file 'frame-"+String(frames.length-1).padStart(5,'0')+".jpg'");await writeFile(dir+'/timeline.txt',lines.join('\n')+'\n');
  try{await exec('ffmpeg',['-y','-loglevel','error','-threads','1','-f','concat','-safe','0','-i',dir+'/timeline.txt','-vf','fps=30','-c:v','libx264','-threads','1','-preset','veryfast','-pix_fmt','yuv420p','-an',out+'/actual-doom-locomotion-silent.mp4'],{timeout:50000,windowsHide:true});report.capture={source:'actual compositor frames, no audio',frames:frames.length,sourceSeconds:frames.at(-1).time-frames[0].time,path:out+'/actual-doom-locomotion-silent.mp4'}}catch(e){report.warnings.push('encode '+String(e))}
 }
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks,failure:report.failure,errors:report.errors,measuredSpeeds:report.measuredSpeeds,curb:report.curb,aim:report.aim,idle:report.idle,capture:report.capture,gpu:report.gpu,minFreeMiB:report.minFreeMiB},null,2));
}
if(report.failure||Object.values(report.checks).some(x=>!x))process.exitCode=1;
