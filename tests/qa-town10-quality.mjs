import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem,totalmem} from 'node:os';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
const exec=promisify(execFile);
const mode=process.argv[2]||'baseline';
const quality=process.env.QA_QUALITY||'low';
const width=Number(process.env.QA_WIDTH||1280),height=Number(process.env.QA_HEIGHT||720);
const base=mode==='baseline';
const url=process.env.DOOM_QUALITY_URL||(base?'http://127.0.0.1:5209/':'http://127.0.0.1:5197/')+'?map=town10&quality='+quality+'&physics=cpu&mute=1';
const out='docs/qa-town10-quality/'+mode+'-'+quality;
await mkdir(out,{recursive:true});
const mb=n=>Math.round(n/1048576);
const report={mode,quality,url,utc:new Date().toISOString(),viewport:{width,height,deviceScaleFactor:1},browser:'Microsoft Edge headless / physical WebGPU adapter',startFreeMb:mb(freemem()),totalRamMb:mb(totalmem()),checks:{},snapshots:{},timings:{},errors:[],warnings:[],gpu:[]};
const gpu=async(label)=>{
  try{
    const {stdout}=await exec('nvidia-smi',['--query-gpu=name,memory.total,memory.used,utilization.gpu,temperature.gpu','--format=csv,noheader,nounits'],{timeout:3000,windowsHide:true});
    const [name,total,used,util,temp]=stdout.trim().split(',').map(x=>x.trim());
    report.gpu.push({label,utc:new Date().toISOString(),name,totalMiB:Number(total),usedMiB:Number(used),utilizationPct:Number(util),tempC:Number(temp),freeRamMb:mb(freemem())});
  }catch(e){report.gpu.push({label,error:String(e)})}
};
let browser,page,guard,low=0;
try{
 await gpu('preflight');
 if(report.startFreeMb<2560)throw new Error('Memory safety: need >=2560MB free RAM before starting. Nothing launched.');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});
 page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 page.on('pageerror',e=>report.errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')report.warnings.push(m.type()+': '+m.text().slice(0,450))});
 report.assetResponses=[];page.on('response',r=>{if(/town10-v[0-9]+\.gltf/i.test(r.url()))report.assetResponses.push({url:r.url(),status:r.status()})});
 page.on('requestfailed',r=>report.warnings.push(r.url()+' '+r.failure()?.errorText));
 page.on('crash',()=>{report.failure='Renderer crashed'});
 guard=setInterval(()=>{
   const f=mb(freemem());report.minFreeMb=Math.min(report.minFreeMb??f,f);
   low=f<850?low+1:0;
   if(low>=3){report.failure='Memory safety: free RAM sustained <850 MB; closed QA browser only.';clearInterval(guard);browser?.close().catch(()=>{})}
 },2000);
 const wait=ms=>page.waitForTimeout(ms);
 const snap=()=>page.evaluate(()=>window.__doom.snapshot());
 const grab=async(name)=>{report.snapshots[name]=await snap();await page.screenshot({path:out+'/'+name+'.jpg',type:'jpeg',quality:93,timeout:30000})};
 const perf=async(name)=>{
   await wait(300);
   const values=await page.evaluate(()=>new Promise(resolve=>{
     const a=[];let last=0,done=false; const finish=()=>{if(done)return;done=true;resolve(a)};
     const cb=now=>{if(done)return;if(last)a.push(now-last);last=now;if(a.length>=150)finish();else requestAnimationFrame(cb)};
     requestAnimationFrame(cb);setTimeout(finish,10000);
   }));
   const sorted=[...values].sort((a,b)=>a-b);
   const quant=q=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*q))]??null;
   report.timings[name]={sampleCount:values.length,avgFps:values.length?1000/(values.reduce((s,v)=>s+v,0)/values.length):null,p50Ms:quant(.5),p95Ms:quant(.95),p99Ms:quant(.99),maxMs:quant(1),framesOver33Ms:values.filter(v=>v>33.34).length,framesOver50Ms:values.filter(v=>v>50).length};
   await gpu(name);
 };
 const t=performance.now();
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForFunction(()=>window.__doom?.snapshot().ready||document.querySelector('.doom-hud')?.dataset.phase==='error',null,{timeout:180000});
 if(!(await page.evaluate(()=>window.__doom?.snapshot()?.ready)))throw new Error('Game did not boot: '+await page.locator('body').innerText());
 report.wallLoadMs=Math.round(performance.now()-t);
 await wait(1600);
 let initial=await snap();
 report.adapter=await page.evaluate(async()=>{try{const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});return a?{vendor:a.info?.vendor,architecture:a.info?.architecture,device:a.info?.device,description:a.info?.description,isFallbackAdapter:a.info?.isFallbackAdapter}:null}catch(e){return {error:String(e)}}});
 await grab('01-spawn');
 report.checks.authoredMap=/Town10/i.test(initial.map);
 if(process.env.QA_EXPECT_V6==='1')report.checks.actualV6Asset=/town10-v6\.gltf/i.test(initial.environmentStats?.asset??'')&&report.assetResponses.some(r=>r.status===200&&/town10-v6\.gltf/i.test(r.url));
 report.checks.readyAssets=initial.assetLoaded&&initial.enemyLoaded;
 report.checks.quality=initial.quality===quality;
 report.checks.safeSpawn=Math.abs(initial.position[1])<.3&&Math.hypot(initial.position[0],initial.position[2])<1;
 report.checks.realWebGPU=/webgpu/i.test(initial.renderBackend)&&report.adapter?.vendor==='nvidia'&&!report.adapter?.isFallbackAdapter;
 await perf('spawn');
 await page.keyboard.down('w');await wait(2200);await page.keyboard.up('w');await wait(200);await grab('02-walk');
 const walked=report.snapshots['02-walk'];report.checks.walk=Math.hypot(walked.position[0]-initial.position[0],walked.position[2]-initial.position[2])>.35;
 await page.keyboard.press('f');await page.keyboard.down('Space');await wait(1800);await page.keyboard.up('Space');await wait(200);await grab('03-flight');
 report.checks.flight=report.snapshots['03-flight'].flying&&report.snapshots['03-flight'].position[1]>.5;
 await perf('flight');
 await page.keyboard.press('t');await wait(500);await grab('04-reset');
 report.checks.reset=Math.hypot(...report.snapshots['04-reset'].position.map((v,i)=>v-initial.position[i]))<1&&!report.snapshots['04-reset'].flying;
 if(!base&&process.env.QA_PERF_ONLY!=='1'){
   const metrics=()=>page.evaluate(()=>window.__doom.targets?.()??[]);
   const tap=async(key)=>{report.inputs??=[];report.inputs.push({key,timeMs:Math.round(performance.now()-qaStart)});await page.keyboard.press(key)};
   const qaStart=performance.now();
   const resetStage=async()=>{await tap('t');await wait(300);return snap()};
   const dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
   const dist3=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
   const targetKey=t=>t.id??(t.name+'@'+t.center.map(x=>x.toFixed(4)).join(','));
   const choose=(arr,origin,kind)=>arr.filter(t=>t.kind===kind||kind==='prop'&&!t.kind).filter(t=>!t.loose&&Array.isArray(t.center)&&Number.isFinite(t.center[0])&&(kind!=='structure'||t.fractured)).sort((a,b)=>dist3(a.center,origin)-dist3(b.center,origin))[0];
   const approach=async(t)=>{
     let state=await snap(),stuck=0;
     const boxDistance=(o)=>t.bounds?Math.hypot(...o.map((v,i)=>Math.max(t.bounds[0][i]-v,v-t.bounds[1][i],0))):dist3(o,t.center);
     if(t.kind==='structure'&&t.fractured&&t.center[1]>2.5){await tap('f');await page.keyboard.down('Space');try{for(let i=0;i<16;i++){await wait(130);state=await snap();if(state.position[1]>t.center[1]-1.6)break}}finally{await page.keyboard.up('Space')}await wait(250);state=await snap()}
     for(let i=0;i<22;i++){
       if(t.fractured?boxDistance([state.position[0],state.position[1]+1.38,state.position[2]])<1.4:dist(state.position,t.center)<2.05)break;
       const dx=t.center[0]-state.position[0],dz=t.center[2]-state.position[2],r=Math.hypot(state.forward[0],state.forward[2])||1,fx=state.forward[0]/r,fz=state.forward[2]/r;
       const f=dx*fx+dz*fz,side=-dx*fz+dz*fx,keys=[];
       if(Math.abs(f)>Math.max(.55,Math.abs(side)*.40))keys.push(f>0?'w':'s');
       if(Math.abs(side)>Math.max(.55,Math.abs(f)*.40))keys.push(side>0?'d':'a');
       if(!keys.length)break;
       const from=state.position;
       for(const k of keys)await page.keyboard.down(k);
       try{await wait(Math.max(150,Math.min(550,(dist(from,t.center)-1.5)/(state.flying?8:4.9)*1000)));}finally{for(const k of keys)await page.keyboard.up(k)}
       await wait(120);state=await snap();
       report.inputs.push({keys,from,to:state.position,timeMs:Math.round(performance.now()-qaStart)});
       stuck=dist(from,state.position)<.12?stuck+1:0;
       if(stuck>=3)break;
     }
     return state;
   };
   const face=async(t)=>{
     let state=await snap(),want=Math.atan2(t.center[0]-state.position[0],-(t.center[2]-state.position[2])),yaw=Math.atan2(state.forward[0],-state.forward[2]);
     let dx=Math.atan2(Math.sin(want-yaw),Math.cos(want-yaw))/.0023;
     let pitchGoal=Math.max(-.42,Math.min(.42,Math.atan2(t.center[1]-state.position[1]-1.7,Math.max(.5,dist(state.position,t.center)))));let dy=(Math.asin(state.forward[1])-pitchGoal)/.00215;
     while(Math.abs(dx)>3||Math.abs(dy)>3){
       const x=Math.max(-280,Math.min(280,dx)),y=Math.max(-170,Math.min(170,dy));
       await page.mouse.move(640,360);await page.mouse.down({button:'right'});await page.mouse.move(640+x,360+y,{steps:5});await page.mouse.up({button:'right'});dx-=x;dy-=y;
     }
     await wait(200);
   };
   // Actual DOM keyboard / mouse input via isolated headless browser; never
   // physical OS pointer or fake attack event injection.
   const beginScreencast=async(label)=>{
     if(process.env.QA_RECORD!=='1')return null;
     const client=await page.context().newCDPSession(page),frames=[];
     const onFrame=e=>{client.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{});frames.push({t:e.metadata.timestamp??Date.now()/1000,jpg:Buffer.from(e.data,'base64')})};
     client.on('Page.screencastFrame',onFrame);
     await client.send('Page.startScreencast',{format:'jpeg',quality:85,maxWidth:1280,maxHeight:720,everyNthFrame:1});
     return {client,frames,label,onFrame};
   };
   const endScreencast=async(capture)=>{
     if(!capture)return;
     await capture.client.send('Page.stopScreencast').catch(()=>{});capture.client.off('Page.screencastFrame',capture.onFrame);await capture.client.detach().catch(()=>{});
     const raw=out+'/'+capture.label+'-frames';await mkdir(raw,{recursive:true});
     const files=[];for(let i=0;i<capture.frames.length;i++){const name='frame-'+String(i).padStart(5,'0')+'.jpg';await writeFile(raw+'/'+name,capture.frames[i].jpg);files.push({file:name,t:capture.frames[i].t});}
     const lines=[];for(let i=0;i<files.length;i++){lines.push("file '"+files[i].file+"'");if(i+1<files.length)lines.push('duration '+Math.max(.001,files[i+1].t-files[i].t).toFixed(6));}if(files.length)lines.push("file '"+files.at(-1).file+"'");
     await writeFile(raw+'/timeline.txt',lines.join('\n')+'\n');await writeFile(raw+'/timestamps.json',JSON.stringify(files,null,2));
     report.recordings??={};report.recordings[capture.label]={frames:files.length,duration:files.length>1?files.at(-1).t-files[0].t:0,source:'real browser CDP composited frames; no fabricated frames'};
     if(files.length>1)report.recordings[capture.label].timeline=raw+'/timeline.txt';
   };
   await resetStage();await tap('Space');await wait(300);await grab('05-jump');
   report.checks.jump=report.snapshots['05-jump'].position[1]>.55;
   await wait(850);await grab('06-land');
   report.checks.land=Math.abs(report.snapshots['06-land'].position[1]-initial.position[1])<.3;
   await resetStage();await tap('q');await wait(160);await grab('07-shield');
   report.checks.shield=report.snapshots['07-shield'].combat.cooldowns[1]>0;
   const beforeEnemy=await resetStage();
   await tap('e');await wait(300);await grab('08-combat-pulse');
   report.checks.pulseInput=report.snapshots['08-combat-pulse'].combat.cooldowns[2]>0;
   report.checks.enemyDamage=report.snapshots['08-combat-pulse'].combat.enemyHealth<beforeEnemy.combat.enemyHealth;
   await resetStage();await page.mouse.click(640,360);await wait(120);await grab('09-bolt-input');
   report.checks.boltInput=report.snapshots['09-bolt-input'].combat.cooldowns[0]>0||report.snapshots['09-bolt-input'].combat.energy<100;
   await resetStage();await tap('r');await wait(300);await grab('10-ultimate-windup');
   report.checks.ultimateInput=report.snapshots['10-ultimate-windup'].combat.cooldowns[3]>0;
   await wait(1400);await grab('11-ultimate-hit');
   report.ultimateDamage=100-report.snapshots['11-ultimate-hit'].combat.enemyHealth;
   report.targetsAtReset=await (async()=>{await resetStage();return metrics()})();
   // Choose a real authored target reported by loopback-only read diagnostics.
   // Record actual browser-input attack plus object displacement, separately
   // from any diagnostic blast. A cooldown or dust alone is not release proof.
   const attackTarget=async(kind)=>{
     const pre=await resetStage(),ts=await metrics(),t=choose(ts,pre.position,kind);
     const detail={target:t??null};report.destructionInputs??={};report.destructionInputs[kind]=detail;
     if(!t){report.checks[kind+'TargetAvailable']=false;return}
     report.checks[kind+'TargetAvailable']=true;
     const approached=await approach(t);detail.distance=dist(approached.position,t.center);detail.castToBounds=t.bounds?Math.hypot(...[approached.position[0],approached.position[1]+1.38,approached.position[2]].map((v,i)=>Math.max(t.bounds[0][i]-v,v-t.bounds[1][i],0))):detail.distance;
     if(detail.castToBounds>4.5){detail.unverified='Could not reach within 4.5m of original target with keyboard movement';report.checks[kind+'KeyRelease']=false;return}
     const oldFwd=[...approached.forward];await face(t);
     const faced=await snap();detail.position=faced.position;detail.angleChange=Math.hypot(faced.forward[0]-oldFwd[0],faced.forward[2]-oldFwd[2]);
     if(kind==='structure'){const bs=await snap();await page.keyboard.down('w');try{await wait(500)}finally{await page.keyboard.up('w')}await wait(180);const cs=await snap();detail.intactCollisionProbe={before:bs.position,after:cs.position,displacement:dist(bs.position,cs.position),castToBounds:Math.hypot(...[cs.position[0],cs.position[1]+1.38,cs.position[2]].map((v,i)=>Math.max(t.bounds[0][i]-v,v-t.bounds[1][i],0))),sourceBounds:t.bounds};await face(t)}
     const beforeTargets=await metrics();const lookup=new Map(beforeTargets.map(t=>[targetKey(t),t]));
     const before=await snap();await grab(kind+'-01-before');
     const capture=await beginScreencast(kind+'-actual-pulse');
     try{
       await wait(150);
       await tap('e');await wait(120);
       const a=await metrics();await grab(kind+'-02-release');
       await wait(300);const b=await metrics();await grab(kind+'-03-motion');
       await wait(450);const c=await metrics();await grab(kind+'-04-contact');
       const aft=report.snapshots[kind+'-04-contact'];
       detail.before=before;detail.after=aft;
       const released=a.filter(o=>o.loose&&!lookup.get(targetKey(o))?.loose).filter(o=>(o.kind===kind||kind==='prop'&&!o.kind)&&(kind!=='structure'||o.fractured));
       const matches=(arr,k)=>arr.find(o=>targetKey(o)===k);
       detail.released=released.map(o=>{const k=targetKey(o),old=lookup.get(k),moving=matches(b,k),later=matches(c,k);return {name:o.name,id:o.id,identity:k,origin:old?.position??old?.center,after120ms:o.position??o.center,after420ms:moving?.position??moving?.center,after870ms:later?.position??later?.center,delta:old&&later?dist3(old.position??old.center,later.position??later.center):null,velocityLater:later?.velocity,fractured:o.fractured,exactBefore:old?.exactCollider,exactAfter:o.exactCollider,sourceIntactBefore:old?.sourceIntact,sourceIntactAfter:o.sourceIntact}})
       detail.releaseDelta=aft.destruction.destroyed-before.destruction.destroyed;
       detail.motionMax=Math.max(0,...detail.released.map(o=>o.delta??0));
       detail.fxReleaseDelta=(aft.impactFx?.releaseEvents??0)-(before.impactFx?.releaseEvents??0);
       report.checks[kind+'KeyRelease']=detail.releaseDelta>0&&detail.released.length>0&&report.snapshots[kind+'-02-release'].combat.cooldowns[2]>0;
       report.checks[kind+'ActualMotion']=detail.motionMax>.07;
       if(kind==='structure')report.checks.structureActualAuthoredChip=detail.released.some(o=>o.fractured&&o.sourceIntactBefore===true&&o.sourceIntactAfter===false);
       if(detail.released.some(o=>o.exactBefore))report.checks[kind+'ReleasedExactColliderRemoved']=detail.released.filter(o=>o.exactBefore).every(o=>o.exactAfter===false)&&aft.destruction.exactCollidersIntact<before.destruction.exactCollidersIntact;
       if(aft.impactFx)report.checks[kind+'EventDrivenFX']=detail.fxReleaseDelta>0;
       await wait(350);
     }finally{await endScreencast(capture)}
     const reset=await resetStage();const rTargets=await metrics();
     detail.reset={snapshot:reset,loose:rTargets.filter(o=>o.loose).length,maxOriginalDelta:Math.max(0,...detail.released.map(o=>{const now=rTargets.find(x=>targetKey(x)===o.identity);return now&&o.origin?dist3(o.origin,now.position??now.center):999}))};
     report.checks[kind+'ReleaseReset']=reset.destruction.destroyed===0&&reset.destruction.active===0&&detail.reset.loose===0&&rTargets.every(t=>t.sourceIntact!==false)&&detail.reset.maxOriginalDelta<.03&&(!before.destruction.exactColliders||reset.destruction.exactCollidersIntact===reset.destruction.exactColliders)&&(!reset.impactFx||reset.impactFx.releaseEvents===0);
   };
   await attackTarget('prop');
   if((await metrics()).some(t=>t.kind==='structure'))await attackTarget('structure');
   // Clean miss in open air, based on the read-only target list; don't treat a
   // pulse landing among high facade elements as a miss.
   const clean=await resetStage();await tap('f');
   await page.keyboard.down('Shift');await page.keyboard.down('Space');try{await wait(3100)}finally{await page.keyboard.up('Space');await page.keyboard.up('Shift')}
   await wait(180);
   const air=await snap(),origin=[air.position[0],air.position[1]+1.38,air.position[2]],near=(await metrics()).filter(t=>dist3(t.center,origin)<13);
   report.miss={origin,nearbyTargetCenters:near.length};if(near.length===0){
     await tap('e');await wait(300);await grab('12-airborne-clean-miss');
     const mis=report.snapshots['12-airborne-clean-miss'];report.checks.cleanMissNoSourceRelease=mis.destruction.destroyed===clean.destruction.destroyed&&(!mis.impactFx||mis.impactFx.releaseEvents===clean.impactFx?.releaseEvents);
   }else report.miss.unverified='No clean 13m target-free bubble at chosen altitude';
   // Real keyboard input across the OLD ±94m artificial clamp, along the
   // source-road route independently verified by CPU geometry replay.
   if(process.env.QA_LONG_ROUTE==='1'){
     const route0=await resetStage();let crossed=false;
     await page.keyboard.down('Shift');await page.keyboard.down('s');
     try{await page.waitForFunction(()=>window.__doom.snapshot().position[0]<-100,null,{timeout:23000});crossed=true}catch(e){report.routeTimeout=String(e)}finally{await page.keyboard.up('s');await page.keyboard.up('Shift')}
     await wait(200);await grab('14-real-keyboard-old-boundary-cross');
     const road=report.snapshots['14-real-keyboard-old-boundary-cross'];
     report.checks.actualKeyboardMultiBlockRoad=crossed&&road.position[0]<-99&&Math.abs(road.position[1]-route0.position[1])<.5;
     await tap('f');await page.keyboard.down('Space');try{await wait(1500)}finally{await page.keyboard.up('Space')}
     await page.keyboard.down('s');try{await wait(900)}finally{await page.keyboard.up('s')}
     await wait(150);await grab('15-real-keyboard-flight-beyond-boundary');
     const air=report.snapshots['15-real-keyboard-flight-beyond-boundary'];
     report.checks.actualKeyboardFlightBeyondOld=air.flying&&air.position[0]<-103&&air.position[1]>4;
     await tap('f');await wait(1800);await grab('16-real-keyboard-land-beyond-boundary');
     const land=report.snapshots['16-real-keyboard-land-beyond-boundary'];
     report.checks.actualKeyboardLandBeyondOld=!land.flying&&land.position[0]<-103&&Math.abs(land.position[1]-route0.position[1])<.5;
     await resetStage();
   }
   await resetStage();await grab('13-final-reset');
   report.checks.finalReset=report.snapshots['13-final-reset'].combat.health===100&&report.snapshots['13-final-reset'].combat.enemyHealth===100&&report.snapshots['13-final-reset'].destruction.destroyed===0;
 }
 report.checks.noPageErrors=report.errors.length===0;
} catch(e){report.failure??=String(e);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.jpg',type:'jpeg',timeout:5000}).catch(()=>{});}
finally{
 clearInterval(guard);await browser?.close().catch(()=>{});report.endFreeMb=mb(freemem());await gpu('closed');for(const [name,rec] of Object.entries(report.recordings??{})){if(!rec.timeline)continue;try{await exec('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i',rec.timeline,'-vf','fps=30','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p',out+'/'+name+'.mp4'],{timeout:45000,windowsHide:true});rec.mp4=out+'/'+name+'.mp4'}catch(e){rec.encodingError=String(e)}}await writeFile(out+'/report.json',JSON.stringify(report,null,2)); console.log(JSON.stringify({mode,quality,checks:report.checks,errors:report.errors,failure:report.failure,startFreeMb:report.startFreeMb,minFreeMb:report.minFreeMb,wallLoadMs:report.wallLoadMs,adapter:report.adapter,gpu:report.gpu,timings:report.timings,snapshots: Object.fromEntries(Object.entries(report.snapshots).map(([k,v])=>[k,{position:v.position,renderBackend:v.renderBackend,renderCalls:v.renderCalls,renderTriangles:v.renderTriangles,destruction:v.destruction}]))},null,2));}
if(report.failure||Object.values(report.checks).some(x=>!x))process.exitCode=1;









