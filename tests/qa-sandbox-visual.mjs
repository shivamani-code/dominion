import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem,totalmem} from 'node:os';
import {execFileSync} from 'node:child_process';
const native=process.env.VISUAL_QA_NATIVE==='1',width=native?1920:1280,height=native?1080:720;
const out='docs/qa-town10-sandbox/visual-refine-'+height;
await mkdir(out,{recursive:true});
const url='http://127.0.0.1:5197/?map=town10&quality=medium&physics=cpu&feel=1&sandbox=1&mute=1';
const mb=n=>Math.round(n/1048576);
const report={url,utc:new Date().toISOString(),viewport:{width,height,deviceScaleFactor:1},startFreeMb:mb(freemem()),totalRamMb:mb(totalmem()),checks:{},snapshots:{},errors:[],warnings:[],gpu:[]};
function gpu(){
 try{const [used,util,temp]=execFileSync('nvidia-smi',['--query-gpu=memory.used,utilization.gpu,temperature.gpu','--format=csv,noheader,nounits'],{encoding:'utf8',windowsHide:true,timeout:1800}).trim().split(',').map(Number);const row={utc:new Date().toISOString(),usedMiB:used,utilizationPct:util,temperatureC:temp};report.gpu.push(row);return row;}
 catch{return null;}
}
let browser,page,guard,low=0,hot=0;
try{
 if(report.startFreeMb<2560)throw Error('Memory safety: need >=2560 MB free RAM for the native visual smoke.');
 const pre=gpu();if(pre&&(pre.temperatureC>=85||(pre.utilizationPct>=95&&pre.temperatureC>=79)))throw Error('GPU safety: another workload is already saturating/heating the GPU; not launching a competing renderer.');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});
 page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 page.on('pageerror',e=>report.errors.push(String(e)));page.on('crash',()=>{report.failure='Renderer crashed'});
 page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')report.warnings.push(m.type()+': '+m.text().slice(0,400))});
 guard=setInterval(()=>{const free=mb(freemem());report.minFreeMb=Math.min(report.minFreeMb??free,free);low=free<850?low+1:0;const g=gpu();hot=g?.temperatureC>=85?hot+1:0;if(low>=3||hot>=2){report.failure=low>=3?'Memory safety: sustained <850 MB free RAM.':'GPU safety: sustained >=85C; closed only the headless QA browser.';browser?.close().catch(()=>{})}},3000);
 const wait=ms=>page.waitForTimeout(ms);
 const snap=()=>page.evaluate(()=>window.__doom.snapshot());
 const grab=async name=>{report.snapshots[name]=await snap();await page.screenshot({path:out+'/'+name+'.jpg',type:'jpeg',quality:93,timeout:30000})};
 const start=performance.now();
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForFunction(()=>window.__doom?.snapshot().ready||document.querySelector('.doom-hud')?.dataset.phase==='error',null,{timeout:180000});
 if(!(await page.evaluate(()=>window.__doom?.snapshot().ready)))throw Error('Game did not boot: '+await page.locator('body').innerText());
 report.wallLoadMs=Math.round(performance.now()-start);await wait(1000);
 report.adapter=await page.evaluate(async()=>{const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});return a?{vendor:a.info?.vendor,architecture:a.info?.architecture,isFallbackAdapter:a.info?.isFallbackAdapter}:null});
 report.hud=await page.evaluate(()=>({status:getComputedStyle(document.querySelector('.ds-pieces')).fontSize,power:getComputedStyle(document.querySelector('.ds-power-name')).fontSize,hint:getComputedStyle(document.querySelector('.ds-selected-help')).fontSize,duelHidden:document.querySelector('.ds-duel-vitals').hidden,selected:document.querySelector('.ds-power[aria-pressed=true]')?.dataset.slot}));
 await grab('01-refined-spawn');
 const first=report.snapshots['01-refined-spawn'];report.checks.realWebGPU=first.renderBackend==='WebGPU'&&report.adapter?.vendor==='nvidia'&&!report.adapter?.isFallbackAdapter;
 report.checks.exactShelterGlass=first.sandboxGlass?.material==='MI_BusStopWindows'&&first.sandboxGlass.materials>0&&first.sandboxGlass.meshReferences>0&&first.sandboxGlass.opacity<.2&&first.sandboxGlass.metalness===0;
 report.checks.sandbox=first.mode==='sandbox'&&first.sandbox?.selected===2&&!first.sandbox.opponentEnabled&&report.hud.duelHidden;
 report.checks.readableStatus=parseFloat(report.hud.status)>=11&&parseFloat(report.hud.power)>=12;
 const frames=await page.evaluate(()=>new Promise(resolve=>{const a=[];let prior=0,done=false;function finish(){if(done)return;done=true;resolve(a)}function cb(now){if(done)return;if(prior)a.push(now-prior);prior=now;if(a.length>=36)finish();else requestAnimationFrame(cb)}requestAnimationFrame(cb);setTimeout(finish,2500)}));
 const sorted=[...frames].sort((a,b)=>a-b);report.perf={samples:frames.length,avgFps:1000/(frames.reduce((a,b)=>a+b,0)/frames.length),p95Ms:sorted[Math.floor(sorted.length*.95)]};
 await page.keyboard.press('v');await wait(300);
 await page.mouse.move(width/2,height/2);
 await page.mouse.down({button:'left'});await wait(1020);await grab('02-genuine-first-person-held');
 const held=report.snapshots['02-genuine-first-person-held'];
 report.checks.firstPersonCharge=held.mobility.view==='first'&&held.sandbox.active&&held.sandbox.progress>.5&&held.sandbox.selected===2;
 report.checks.aimInvariant=held.feel.aimOriginDelta<1e-6&&held.feel.aimRayDot>.99999;
 await page.mouse.up({button:'left'});await wait(900);await grab('03-genuine-first-person-release');
 const after=report.snapshots['03-genuine-first-person-release'];
 report.checks.physicalRelease=after.destruction.destroyed>first.destruction.destroyed&&after.sandbox.casts>first.sandbox.casts;
 await page.keyboard.press('t');await wait(450);await grab('04-refined-restored');
 const restore=report.snapshots['04-refined-restored'];
 report.checks.originalRestored=restore.destruction.destroyed===0&&restore.destruction.active===0&&restore.mobility.view==='third'&&restore.destruction.exactColliders===restore.destruction.exactCollidersIntact;
 report.checks.noPageErrors=report.errors.length===0;
}catch(e){report.failure??=String(e);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.jpg',type:'jpeg',timeout:5000}).catch(()=>{})}
finally{clearInterval(guard);await browser?.close().catch(()=>{});report.endFreeMb=mb(freemem());gpu();await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks,errors:report.errors,failure:report.failure,adapter:report.adapter,hud:report.hud,perf:report.perf,glass:report.snapshots['01-refined-spawn']?.sandboxGlass,held:report.snapshots['02-genuine-first-person-held']?.sandbox,after:report.snapshots['03-genuine-first-person-release']?.destruction,startFreeMb:report.startFreeMb,minFreeMb:report.minFreeMb,gpu:report.gpu},null,2))}
if(report.failure||Object.values(report.checks).some(x=>!x))process.exitCode=1;
