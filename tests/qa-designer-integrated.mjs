import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem,totalmem} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
const width=Number(process.env.QA_WIDTH||1280),height=Number(process.env.QA_HEIGHT||720),quality=process.env.QA_QUALITY||'medium';
const url=process.env.QA_SANDBOX_URL||'http://127.0.0.1:5214/?map=town10&quality='+quality+'&physics=cpu&feel=1&sandbox=1&world=1&time=evening&traffic=1&cityShells=1&mute=0';
const out='docs/qa-town10-world/'+(process.env.QA_LABEL||width+'x'+height+'-'+quality);
await mkdir(out,{recursive:true});
const mb=n=>Math.round(n/1048576),start=performance.now(),time=()=>Math.round(performance.now()-start);
const report={url,utc:new Date().toISOString(),viewport:{width,height,dpr:1},method:'isolated actual browser page inputs, physical WebGPU when available; no desktop/OS pointer; no diagnostic blast',startFreeMb:mb(freemem()),totalRamMb:mb(totalmem()),checks:{},errors:[],warnings:[],gpu:[],snapshots:{},routes:[],inputs:[],powerTests:[],timings:{},assetResponses:[],recordings:{},groups:[]};
const d3=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i])),d2=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const center=t=>t.position??t.center;
const keyOf=t=>t.id??(t.name+'@'+t.center.map(v=>v.toFixed(4)).join(','));
const isAssembly=t=>t.connectedGroup!=null&&t.connectedGroup!==false&&!!t.role;
const groupId=t=>String(t.connectedGroup);
const check=(name,val)=>report.checks[name]=!!val;
let browser,page,guard,low=0,down=false,capture;
async function gpu(label){try{const {stdout}=await exec('nvidia-smi',['--query-gpu=name,memory.total,memory.used,utilization.gpu,temperature.gpu','--format=csv,noheader,nounits'],{timeout:3000,windowsHide:true});const [name,total,used,pct,temp]=stdout.trim().split(',').map(v=>v.trim());const a={label,name,totalMiB:+total,usedMiB:+used,utilPct:+pct,tempC:+temp,freeRamMb:mb(freemem())};report.gpu.push(a);return a}catch(e){report.gpu.push({label,error:String(e)});return null}}
const snap=()=>page.evaluate(()=>window.__doom.snapshot());
const pts=()=>page.evaluate(()=>window.__doom.targets?.()??[]);
const wait=ms=>page.waitForTimeout(ms);
async function stamp(label){const s=await snap();report.snapshots[label]=s;await page.screenshot({path:out+'/'+label+'.jpg',type:'jpeg',quality:91,timeout:30000});return s}
async function tap(key){report.inputs.push({key,tMs:time()});await page.keyboard.press(key)}
async function held(keys,ms){for(const k of keys)await page.keyboard.down(k);try{await wait(ms)}finally{for(const k of keys)await page.keyboard.up(k)}report.inputs.push({keys,heldMs:ms,tMs:time()})}
async function reset(){await tap('t');await wait(350);return snap()}
async function leftBegin(){await page.mouse.move(width/2,height/2);await page.mouse.down({button:'left'});down=true;report.inputs.push({pointer:'left-down',tMs:time()})}
async function leftEnd(){if(!down)return;await page.mouse.up({button:'left'});down=false;report.inputs.push({pointer:'left-up',tMs:time()})}
function fstats(a){let sorted=[...a].sort((x,y)=>x-y),p=q=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*q))]??null;return {count:a.length,avgFps:a.length?1000/(a.reduce((s,v)=>s+v,0)/a.length):null,p50Ms:p(.5),p95Ms:p(.95),p99Ms:p(.99),maxMs:p(1),over33Ms:a.filter(x=>x>33.34).length,over50Ms:a.filter(x=>x>50).length}}
async function perf(label,n=150){const a=await page.evaluate(n=>new Promise(resolve=>{const a=[];let last=0,done=false;const stop=()=>{if(!done){done=true;resolve(a)}};function f(t){if(done)return;if(last)a.push(t-last);last=t;if(a.length>=n)stop();else requestAnimationFrame(f)}requestAnimationFrame(f);setTimeout(stop,10000)}),n);report.timings[label]=fstats(a);await gpu(label)}
async function beginPerfSpan(){await page.evaluate(()=>{const a=[];let last=0;window.__sandboxQaFrames=a;window.__sandboxQaDone=false;function f(t){if(window.__sandboxQaDone)return;if(last)a.push(t-last);last=t;requestAnimationFrame(f)}requestAnimationFrame(f)})}
async function endPerfSpan(label){report.timings[label]=fstats(await page.evaluate(()=>{window.__sandboxQaDone=true;return window.__sandboxQaFrames||[]}))}
async function beginCapture(label){
 if(process.env.QA_RECORD==='0')return;
 const dir=out+'/'+label+'-frames';await mkdir(dir,{recursive:true});
 const client=await page.context().newCDPSession(page),files=[],pending=new Set();let seq=0;
 // Stream each genuine frame to disk before ACK rather than retaining a
 // 90-second city's worth of JPEG buffers in RAM. No render modifications.
 const cb=e=>{
   const file='frame-'+String(seq++).padStart(5,'0')+'.jpg',t=e.metadata.timestamp??Date.now()/1000;
   let task;task=writeFile(dir+'/'+file,Buffer.from(e.data,'base64')).then(()=>files.push({file,t}))
    .catch(err=>report.warnings.push('capture frame '+String(err)))
    .finally(()=>{pending.delete(task);client.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{})});
   pending.add(task);
 };
 client.on('Page.screencastFrame',cb);await client.send('Page.startScreencast',{format:'jpeg',quality:86,maxWidth:1280,maxHeight:720,everyNthFrame:2});capture={label,client,files,dir,pending,cb};
}
async function endCapture(){
 if(!capture)return;const {label,client,files,dir,pending,cb}=capture;capture=null;
 await client.send('Page.stopScreencast').catch(()=>{});client.off('Page.screencastFrame',cb);
 await Promise.allSettled([...pending]);await client.detach().catch(()=>{});files.sort((a,b)=>a.file.localeCompare(b.file));
 const lines=[];for(let i=0;i<files.length;i++){lines.push("file '"+files[i].file+"'");if(i+1<files.length)lines.push('duration '+Math.max(.001,files[i+1].t-files[i].t).toFixed(6))}if(files.length)lines.push("file '"+files.at(-1).file+"'");
 await writeFile(dir+'/timeline.txt',lines.join('\n')+'\n');await writeFile(dir+'/timestamps.json',JSON.stringify(files,null,2));
 report.recordings[label]={frames:files.length,seconds:files.length>1?files.at(-1).t-files[0].t:0,timeline:dir+'/timeline.txt',source:'actual compositor frames; separate original WebAudio if available'};
}
async function dragLook(dx,dy){
 while(Math.abs(dx)>.08||Math.abs(dy)>.08){const x=Math.max(-280,Math.min(280,dx)),y=Math.max(-170,Math.min(170,dy));
 await page.mouse.move(width/2,height/2);await page.mouse.down({button:'right'});await page.mouse.move(width/2+x,height/2+y,{steps:5});await page.mouse.up({button:'right'});dx-=x;dy-=y}
 await wait(170);
}
async function aimAt(point){
 let s;const steps=[];
 for(let i=0;i<8;i++){
  s=await snap();const c=s.cameraPosition??[s.position[0],s.position[1]+1.7,s.position[2]];
  const v=point.map((x,j)=>x-c[j]),wantYaw=Math.atan2(v[0],-v[2]),wantPitch=Math.max(-.88,Math.min(.77,Math.atan2(v[1],Math.hypot(v[0],v[2]))));
  const yaw=Math.atan2(s.forward[0],-s.forward[2]),pitch=Math.asin(s.forward[1]),dx=Math.atan2(Math.sin(wantYaw-yaw),Math.cos(wantYaw-yaw))/.0023,dy=(pitch-wantPitch)/.00215;
  steps.push({c,aim:s.aimPoint,dx,dy});if(Math.abs(dx)<.22&&Math.abs(dy)<.22)break;await dragLook(dx,dy);
 }
 s=await snap();report.inputs.push({aimPointWanted:point,actualAim:s.aimPoint,steps});return s;
}
try{
 const pre=await gpu('preflight');if(report.startFreeMb<4500||pre&&pre.totalMiB-pre.usedMiB<1800||!pre||pre.utilPct>78||pre.tempC>79)throw new Error('Unsafe current resource headroom; no browser launched.');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 // No intercepted app code, camera override or diagnostic mutation.
 page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(['warning','error'].includes(m.type()))report.warnings.push(m.type()+': '+m.text().slice(0,400))});page.on('requestfailed',r=>report.warnings.push(r.url()+' '+r.failure()?.errorText));page.on('response',r=>{if(/town10-v[56]\.gltf|doom\.glb/i.test(r.url()))report.assetResponses.push({url:r.url(),status:r.status()})});page.on('crash',()=>report.failure='Renderer crash');
 guard=setInterval(()=>{const f=mb(freemem());report.minFreeMb=Math.min(report.minFreeMb??f,f);low=f<950?low+1:0;if(low>=3){report.failure='Memory safety: free RAM sustained below 950 MiB; closed own browser.';clearInterval(guard);browser?.close().catch(()=>{})}},2000);
 const t=performance.now();await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
 report.bootState=await page.evaluate(()=>({title:document.title,boot:document.querySelector('#boot')?.innerText??null,body:document.body.innerText.slice(0,750)}));
 await page.waitForFunction(()=>window.__doom?.snapshot().ready||document.querySelector('vite-error-overlay')||document.querySelector('.doom-hud')?.dataset.phase==='error',null,{timeout:210000});if(!(await page.evaluate(()=>window.__doom?.snapshot()?.ready)))throw new Error('World mode did not boot: '+await page.locator('body').innerText());report.loadMs=Math.round(performance.now()-t);
await wait(1200);
const first=await stamp('start');
check('world',first.mode==='doom-world'&&first.assetLoaded&&first.enemyLoaded);
const until=async (test,ms=5000)=>{let s=await snap();const end=performance.now()+ms;while(!test(s)&&performance.now()<end){await wait(90);s=await snap()}return s};
const state=async()=> (await snap()).sandbox;
async function choose(k){await tap(String(k));await wait(65);const s=await until(s=>s.sandbox.cooldown<.02,5500);if(!s.sandbox.active&&s.sandbox.selected !==({'0':10,'-':11}[k]??Number(k)))throw Error('slot '+k+' selected '+s.sandbox.selected);}
async function cast(k,ms,label,post=330){
 await choose(k);await leftBegin();await wait(ms);const held=await stamp(label+'-held');await leftEnd();await wait(post);const result=await stamp(label+'-after');
 return {held:held.sandbox,after:result.sandbox}
}
const rival=s=>{const a=s.sandbox.enemyPosition??s.sandbox.robotPosition??s.enemySpawn;return [a[0],a[1]+1.12,a[2]]};
const budget=await gpu('scene');
if(!budget||budget.totalMiB-budget.usedMiB<360||budget.tempC>82||mb(freemem())<1700)throw Error('Scene resource headroom not sufficient for deliberate 60-90s capture');
if(process.env.QA_ROUTE){
 const route=process.env.QA_ROUTE;
 if(!/^[a-z-]+$/.test(route))throw Error('Invalid QA route');
 const run=(await import('./route-'+route+'.mjs')).default;
 await run({page,report,tap,held,cast,choose,aimAt,dragLook,until,first,check,snap,stamp,reset,wait,pts,state,beginCapture,endCapture,beginPerfSpan,endPerfSpan,perf,gpu,rival,leftBegin,leftEnd,time,d2,d3,out});
 await gpu('end');check('clean',!report.errors.length);
}else throw Error('Choose explicit designer route with QA_ROUTE');
}catch(e){report.failure??=String(e);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.jpg',type:'jpeg',timeout:5000}).catch(()=>{})}
finally{
 try{if(page&&!page.isClosed())await leftEnd();await endCapture()}catch(e){report.warnings.push('capture closing:'+String(e))}
 clearInterval(guard);await browser?.close().catch(()=>{});report.endFreeMb=mb(freemem());await gpu('closed');
 for(const [label,r] of Object.entries(report.recordings)){if(r.frames>1){try{await exec('ffmpeg',['-y','-loglevel','error','-threads','1','-f','concat','-safe','0','-i',r.timeline,'-vf','fps=30','-c:v','libx264','-threads','1','-preset','veryfast','-pix_fmt','yuv420p',out+'/'+label+'.mp4'],{timeout:150000,windowsHide:true});r.mp4=out+'/'+label+'.mp4'}catch(e){r.encodingError=String(e)}}}
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({checks:report.checks,errors:report.errors,failure:report.failure,timings:report.timings,recordings:report.recordings,ram:report.minFreeMb}));
}
if(report.failure||report.errors.length||Object.values(report.checks).some(v=>!v))process.exitCode=1;
