import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem,totalmem} from 'node:os';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
const exec=promisify(execFile);
const q=process.env.QA_FEEL_QUALITY||'medium';
const width=Number(process.env.QA_WIDTH||1920),height=Number(process.env.QA_HEIGHT||1080);
const url=process.env.QA_FEEL_URL||'http://127.0.0.1:5197/?map=town10&feel=1&quality='+q+'&physics=cpu&mute=1';
const out='docs/qa-town10-feel/'+(process.env.QA_FEEL_LABEL||width+'x'+height+'-'+q);
await mkdir(out,{recursive:true});
const mb=v=>Math.round(v/1048576);
const report={url,kind:'isolated headless actual browser player input; no OS pointer, no diagnostic blast',utc:new Date().toISOString(),viewport:{width,height,dpr:1},startFreeMb:mb(freemem()),totalRamMb:mb(totalmem()),checks:{},errors:[],warnings:[],inputs:[],snapshots:{},timings:{},targetEvidence:{},gpu:[],assetResponses:[],recordings:{}};
const start=performance.now();
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const horizontal=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const pointBoundsDistance=(p,t)=>t?.bounds?Math.hypot(...p.map((v,i)=>Math.max(t.bounds[0][i]-v,v-t.bounds[1][i],0))):dist(p,t.center);
const id=t=>t.id??(t.name+'@'+t.center.map(n=>n.toFixed(4)).join(','));
const position=t=>t.position??t.center;
const asGroup=t=>t.connectedGroup!==undefined&&t.connectedGroup!==null&&t.connectedGroup!==false&&Boolean(t.role);
const pause=async ms=>page.waitForTimeout(ms);
let browser,page,guard,low=0,leftDown=false,capture;
const gpu=async label=>{
 try{const {stdout}=await exec('nvidia-smi',['--query-gpu=name,memory.total,memory.used,utilization.gpu,temperature.gpu','--format=csv,noheader,nounits'],{timeout:3000,windowsHide:true});
 const [name,total,used,pct,temp]=stdout.trim().split(',').map(v=>v.trim());const sample={label,name,totalMiB:+total,usedMiB:+used,utilPct:+pct,tempC:+temp,freeRamMb:mb(freemem())};report.gpu.push(sample);return sample;}catch(e){report.gpu.push({label,error:String(e)});return null}
};
const check=(k,v)=>{report.checks[k]=Boolean(v)};
const snap=()=>page.evaluate(()=>window.__doom.snapshot());
const targets=()=>page.evaluate(()=>window.__doom.targets?.()??[]);
const stamp=async name=>{report.snapshots[name]=await snap();await page.screenshot({path:out+'/'+name+'.jpg',type:'jpeg',quality:91,timeout:30000});return report.snapshots[name]};
const key=async k=>{report.inputs.push({key:k,tMs:Math.round(performance.now()-start)});await page.keyboard.press(k)};
const held=async(keys,ms)=>{for(const k of keys)await page.keyboard.down(k);try{await pause(ms)}finally{for(const k of keys)await page.keyboard.up(k)}report.inputs.push({keys,heldMs:ms,tMs:Math.round(performance.now()-start)})};
const reset=async()=>{await key('t');await pause(250);return snap()};
const mouseDown=async()=>{await page.mouse.move(width/2,height/2);await page.mouse.down({button:'left'});leftDown=true;report.inputs.push({pointer:'left-down',tMs:Math.round(performance.now()-start)})};
const mouseUp=async()=>{if(!leftDown)return;await page.mouse.up({button:'left'});leftDown=false;report.inputs.push({pointer:'left-up',tMs:Math.round(performance.now()-start)})};
const frameStats=a=>{const sorted=[...a].sort((x,y)=>x-y),at=q=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*q))]??null;return {count:a.length,avgFps:a.length?1000/(a.reduce((s,v)=>s+v,0)/a.length):null,p50Ms:at(.5),p95Ms:at(.95),p99Ms:at(.99),maxMs:at(1),framesOver33:a.filter(x=>x>33.34).length,framesOver50:a.filter(x=>x>50).length}};
const perf=async(name,n=150)=>{const a=await page.evaluate(n=>new Promise(resolve=>{let last=0,done=false;const a=[];const finish=()=>{if(!done){done=true;resolve(a)}};function cb(t){if(done)return;if(last)a.push(t-last);last=t;if(a.length>=n)finish();else requestAnimationFrame(cb)}requestAnimationFrame(cb);setTimeout(finish,10000)}),n);report.timings[name]=frameStats(a);await gpu(name)};
const noMotion=async label=>{const a=await targets(),s=await snap();await pause(2700);const b=await targets(),e=await snap(),map=new Map(a.map(t=>[id(t),t]));const maxMove=Math.max(0,...b.filter(asGroup).map(t=>dist(position(t),position(map.get(id(t))??t))));report.targetEvidence[label]={start:s.destruction,end:e.destruction,maxConnectedMove:maxMove,groupCount:b.filter(asGroup).length};return s.destruction.destroyed===0&&e.destruction.destroyed===0&&maxMove<.001&&b.every(t=>!t.loose&&t.sourceIntact!==false)};
const drag=async(dx,dy)=>{
 while(Math.abs(dx)>2||Math.abs(dy)>2){
  const x=Math.max(-280,Math.min(280,dx)),y=Math.max(-170,Math.min(170,dy));
  await page.mouse.move(width/2,height/2);await page.mouse.down({button:'right'});await page.mouse.move(width/2+x,height/2+y,{steps:5});await page.mouse.up({button:'right'});dx-=x;dy-=y;
 }await pause(180);
};
const aim=async(point)=>{
 let s;const attempts=[];
 for(let i=0;i<7;i++){
  s=await snap();const c=s.cameraPosition??[s.position[0],s.position[1]+1.7,s.position[2]];
  const v=point.map((p,i)=>p-c[i]),desiredYaw=Math.atan2(v[0],-v[2]),desiredPitch=Math.max(-.90,Math.min(.76,Math.atan2(v[1],Math.hypot(v[0],v[2]))));
  const currentYaw=Math.atan2(s.forward[0],-s.forward[2]),currentPitch=Math.asin(s.forward[1]);
  const dx=Math.atan2(Math.sin(desiredYaw-currentYaw),Math.cos(desiredYaw-currentYaw))/.0023,dy=(currentPitch-desiredPitch)/.00215;
  attempts.push({camera:c,aim:s.aimPoint,dx,dy});if(Math.abs(dx)<4&&Math.abs(dy)<4)break;await drag(dx,dy);
 }s=await snap();report.inputs.push({aimTarget:point,attempts,actualAim:s.aimPoint});return s;
};
const holdCharge=async(label)=>{
 const before=await snap();await mouseDown();await pause(250);const mid=await snap();
 await page.waitForFunction(()=>window.__doom.snapshot().charge?.progress>=.92,null,{timeout:5000});
 const full=await stamp(label+'-held');
 report.targetEvidence[label]={beforeCharge:before.charge,midCharge:mid.charge,heldCharge:full.charge,beforeEnergy:before.combat.energy,heldEnergy:full.combat.energy,beforeCooldown:before.combat.cooldowns[0],heldCooldown:full.combat.cooldowns[0],beforeDestroyed:before.destruction.destroyed,heldDestroyed:full.destruction.destroyed};
 check(label+'MeterAndNoAutocast',mid.charge.active&&full.charge.active&&full.charge.progress>=.9&&full.charge.casts===before.charge.casts&&full.destruction.destroyed===before.destruction.destroyed&&Math.abs(full.combat.energy-before.combat.energy)<1&&full.combat.cooldowns[0]===before.combat.cooldowns[0]);
 return {before,full};
};
const moveTo=async(dest,{sprint=false,maxSteps=48,tolerance=.8}={})=>{
 let s=await snap(),slow=0;
 for(let i=0;i<maxSteps;i++){
  const p=s.position,d=horizontal(p,dest);if(d<tolerance)break;
  const dx=dest[0]-p[0],dz=dest[2]-p[2],len=Math.hypot(s.forward[0],s.forward[2])||1,fx=s.forward[0]/len,fz=s.forward[2]/len;
  const f=dx*fx+dz*fz,r=-dx*fz+dz*fx,ks=[];
  if(Math.abs(f)>Math.max(.3,Math.abs(r)*.55))ks.push(f>0?'w':'s');
  if(Math.abs(r)>Math.max(.3,Math.abs(f)*.55))ks.push(r>0?'d':'a');
  if(!ks.length)break;const sp=s.flying?(sprint?13.6:8):(sprint?4.6:2.85);if(sprint)ks.push('Shift');
  await held(ks,Math.min(950,Math.max(130,(d-tolerance*.5)/sp*1000)));await pause(120);s=await snap();slow=horizontal(p,s.position)<.12?slow+1:0;if(slow>=3)break;
 }
 report.inputs.push({driveDestination:dest,actual:s.position,remaining:horizontal(s.position,dest)});
 return s;
};
const altitude=async y=>{
 let s=await snap();if(!s.flying){await key('f');await pause(120);s=await snap()}
 let stalled=0;
 for(let i=0;i<70;i++){
  const err=y-s.position[1];if(Math.abs(err)<.55)break;
  const old=s.position[1],ks=[err>0?'Space':'c'];const fast=Math.abs(err)>6;if(fast)ks.push('Shift');
  await held(ks,Math.min(1000,Math.max(140,Math.abs(err)/(fast?9:5.75)*1000)));await pause(150);s=await snap();stalled=Math.abs(s.position[1]-old)<.09?stalled+1:0;if(stalled>3)break;
 }
 report.inputs.push({desiredAltitude:y,actual:s.position});return s;
};
const startCapture=async()=>{
 if(process.env.QA_RECORD==='0')return;
 const client=await page.context().newCDPSession(page),frames=[];
 const onFrame=e=>{client.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{});frames.push({t:e.metadata.timestamp??Date.now()/1000,jpg:Buffer.from(e.data,'base64')})};
 client.on('Page.screencastFrame',onFrame);await client.send('Page.startScreencast',{format:'jpeg',quality:85,maxWidth:1280,maxHeight:720,everyNthFrame:1});capture={client,frames,onFrame};
};
const finishCapture=async()=>{
 if(!capture)return;
 const {client,frames,onFrame}=capture;capture=null;
 await client.send('Page.stopScreencast').catch(()=>{});client.off('Page.screencastFrame',onFrame);await client.detach().catch(()=>{});
 const raw=out+'/real-charge-cascade-frames';await mkdir(raw,{recursive:true});const files=[];
 for(let i=0;i<frames.length;i++){const file='frame-'+String(i).padStart(5,'0')+'.jpg';await writeFile(raw+'/'+file,frames[i].jpg);files.push({file,t:frames[i].t})}
 const lines=[];for(let i=0;i<files.length;i++){lines.push("file '"+files[i].file+"'");if(i+1<files.length)lines.push('duration '+Math.max(.001,files[i+1].t-files[i].t).toFixed(6))}if(files.length)lines.push("file '"+files.at(-1).file+"'");
 await writeFile(raw+'/timeline.txt',lines.join('\n')+'\n');await writeFile(raw+'/timestamps.json',JSON.stringify(files,null,2));
 report.recordings.realCascade={frameCount:files.length,duration:files.length>1?files.at(-1).t-files[0].t:0,timeline:raw+'/timeline.txt',description:'Real actual browser compositor capture, silent'};
};
try{
 const pre=await gpu('preflight');
 if(report.startFreeMb<3800||pre&&pre.totalMiB-pre.usedMiB<1800)throw new Error('Memory safety: wait for >=3800MiB available system RAM and >=1800MiB free dedicated GPU; no browser launched.');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});
 page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(['warning','error'].includes(m.type()))report.warnings.push(m.type()+': '+m.text().slice(0,400))});
 page.on('response',r=>{if(/town10-v[56]\.gltf|doom\.glb/i.test(r.url()))report.assetResponses.push({url:r.url(),status:r.status()})});
 page.on('requestfailed',r=>report.warnings.push(r.url()+' '+r.failure()?.errorText));page.on('crash',()=>report.failure='Renderer crashed');
 guard=setInterval(()=>{const f=mb(freemem());report.minFreeMb=Math.min(report.minFreeMb??f,f);low=f<850?low+1:0;if(low>=3){report.failure='Memory guard: free RAM sustained below 850MiB. Closed QA browser only.';clearInterval(guard);browser?.close().catch(()=>{})}},2000);
 const boot=performance.now();await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForFunction(()=>window.__doom?.snapshot().ready||document.querySelector('.doom-hud')?.dataset.phase==='error',null,{timeout:210000});
 if(!(await page.evaluate(()=>window.__doom?.snapshot()?.ready)))throw new Error('Game did not load: '+await page.locator('body').innerText());
 report.loadMs=Math.round(performance.now()-boot);await pause(1200);
 const first=await stamp('01-feel-spawn');
 report.adapter=await page.evaluate(async()=>{const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});return a?{vendor:a.info?.vendor,architecture:a.info?.architecture,isFallbackAdapter:a.info?.isFallbackAdapter}:null});
 check('actualV6Feel',/town10/i.test(first.map)&&first.charge?.enabled&&report.assetResponses.some(r=>/town10-v6\.gltf/.test(r.url)&&r.status===200));
 check('realWebGPU',/WebGPU/.test(first.renderBackend)&&report.adapter?.vendor==='nvidia'&&!report.adapter?.isFallbackAdapter);
 check('correctPreset',first.quality===q&&first.assetLoaded&&first.enemyLoaded);
 const initialTargets=await targets(),assembly=initialTargets.filter(asGroup),posts=assembly.filter(t=>/post/i.test(t.role));
 report.assembly={count:assembly.length,posts:posts.map(t=>({id:id(t),name:t.name,center:t.center,role:t.role,group:t.connectedGroup,bounds:t.bounds})),stats:first.destruction};
 check('authoredAssemblyAvailable',assembly.length===28&&posts.length===4&&first.destruction.connectedParts>=28&&first.destruction.supportLinks>0&&first.environmentStats?.connectedAssembly?.parts===28&&first.environmentStats?.connectedAssembly?.sourceInstance===2);
 if(!assembly.length)throw new Error('Expected original authored connected source parts unavailable.');
 await perf('idle-no-recording');
 check('spawnStableWithoutCast',await noMotion('spawnIdle'));
 // Tap preserves normal bolt rather than firing before mouseup or long hold.
 await reset();let before=await snap();await mouseDown();await pause(50);let tappedHold=await snap();await mouseUp();await pause(100);const tap=await snap();
 check('quickTapOneBolt',tap.charge.casts===before.charge.casts+1&&tap.charge.lastReleaseProgress<.15&&tappedHold.charge.casts===before.charge.casts);
 await reset();
 // Reset/cancel while held, then actual pointer-up may not fire ghost spell.
 await mouseDown();await pause(450);let heldBeforeReset=await snap();await key('t');await pause(180);await mouseUp();await pause(180);let cancel=await snap();
 check('cancelNoGhostCast',heldBeforeReset.charge.active&&!cancel.charge.active&&cancel.charge.casts===0&&cancel.destruction.destroyed===0);
 // Deliberate empty sky miss. Ascend above near destructible parts, aim up.
 await reset();await altitude(30);let sky=await snap(),skyAim=null;for(const yaw of [0,Math.PI/2,Math.PI,Math.PI*1.5,Math.PI*.25,Math.PI*.75,Math.PI*1.25,Math.PI*1.75]){const c=(await snap()).cameraPosition;skyAim=await aim([c[0]+Math.sin(yaw)*72,c[1]+100,c[2]-Math.cos(yaw)*72]);if(skyAim.aimPoint&&dist(skyAim.aimPoint,skyAim.cameraPosition)>85)break}report.targetEvidence.skyAim=skyAim;check('skyRayActuallyClear',!!skyAim.aimPoint&&dist(skyAim.aimPoint,skyAim.cameraPosition)>85);
 let missed=await holdCharge('02-sky-miss');await mouseUp();await pause(1500);let afterMiss=await stamp('03-after-sky-miss');
 check('missSingleReleaseNoDestruction',afterMiss.charge.casts===missed.before.charge.casts+1&&afterMiss.charge.lastReleaseProgress>=.9&&afterMiss.destruction.destroyed===0&&afterMiss.charge.released===0&&afterMiss.charge.misses>missed.before.charge.misses&&afterMiss.charge.worldHits===missed.before.charge.worldHits&&!afterMiss.charge.active);
 report.targetEvidence.skyMissCharge=afterMiss.charge;
 await reset();
 // Ground sprint along proven continuous x-negative avenue, then aerial
 // movement near actual pergola courtyard. If obstructed, climb through
 // open air and try a higher horizontal route, preserving real collisions.
 const target=posts.sort((a,b)=>dist(a.center,[-38.0148,1.5613,24.9376])-dist(b.center,[-38.0148,1.5613,24.9376]))[0];
 const group=target.connectedGroup,approach=[target.center[0]+3.1,1.0,target.center[2]+.2];
 report.selectedTarget={...target,approach};
 await moveTo([-32,0,0],{sprint:true,tolerance:.9,maxSteps:28});
 await altitude(13);
 let moved=await moveTo([approach[0],13,approach[2]],{sprint:true,tolerance:.85,maxSteps:25});
 if(horizontal(moved.position,approach)>2.0){for(const h of [30,58,105]){await altitude(h);moved=await moveTo([approach[0],h,approach[2]],{sprint:true,tolerance:.85,maxSteps:35});if(horizontal(moved.position,approach)<2.0)break}}
 await altitude(1.0);moved=await snap();
 if(horizontal(moved.position,approach)>3||moved.position[1]>4){report.routeBlocked={actual:moved.position,goal:approach};throw new Error('Cannot reach credible near-cast position with real inputs; no teleport or diagnostic blast used.')}
 await stamp('04-approach');
 check('nearSupportRealInput',horizontal(moved.position,approach)<3&&moved.position[1]<4);
 // Aim low on real source post, lower than roof, then verify crosshair from camera.
 const hitAim=[target.center[0],Math.min(target.center[1],(target.bounds?.[0]?.[1]??0)+.85),target.center[2]];
 const aimed=await aim(hitAim);report.selectedTarget.aimPoint=aimed.aimPoint;
 await stamp('05-intact-pergola-aim');
 check('stableAtStructureWithoutCast',await noMotion('beforeAttackIdle'));
 const bTargets=await targets(),home=new Map(bTargets.map(t=>[id(t),t]));
 const inside=bTargets.filter(t=>t.connectedGroup===group&&asGroup(t));report.selectedTarget.groupBefore=inside;
 // Capture actual full charge + direct attack + gravity support consequence.
 // Frame timing during the attack is labeled recording overhead; idle is
 // measured before capture with identical viewport/quality.
 await startCapture();let charge=await holdCharge('06-structure-charge');
 await page.evaluate(()=>{const a=[];let last=0;window.__feelQaFrameTimes=a;window.__feelQaPerfDone=false;function cb(t){if(window.__feelQaPerfDone)return;if(last)a.push(t-last);last=t;requestAnimationFrame(cb)}requestAnimationFrame(cb)});
 await mouseUp();const ordered=[],samples=[],t0=performance.now();let lastCount=0;
 for(let i=0;i<23;i++){
  await pause(i<4?100:170);
  const s=await snap(),ts=await targets(),released=ts.filter(t=>t.loose&&!home.get(id(t))?.loose);
  samples.push({elapsedMs:Math.round(performance.now()-t0),charge:s.charge,destruction:s.destruction,released:released.map(t=>({id:id(t),cause:t.cause??t.releaseCause,order:t.releaseOrder,time:t.releasedAt,failedSupports:t.failedSupports,position:position(t),velocity:t.velocity,exactCollider:t.exactCollider,sourceIntact:t.sourceIntact}))});
  if(released.length!==lastCount){ordered.push({elapsedMs:Math.round(performance.now()-t0),released:released.length,groupReleased:released.filter(t=>t.connectedGroup===group).length});lastCount=released.length;}
  if([0,3,8,15,22].includes(i))await stamp('07-cascade-stage-'+i);
 }
 report.timings.duringAttackIncludingCapture=frameStats(await page.evaluate(()=>{window.__feelQaPerfDone=true;return window.__feelQaFrameTimes||[]}));
 await finishCapture();await gpu('after-attack');
 const aft=await snap(),aftTargets=await targets();
 const released=aftTargets.filter(t=>t.loose&&!home.get(id(t))?.loose),groupR=released.filter(t=>t.connectedGroup===group&&asGroup(t));
 const direct=groupR.filter(t=>(t.cause??t.releaseCause)==='direct'),secondary=groupR.filter(t=>(t.cause??t.releaseCause)==='lost-support');
 const maxMotion=arr=>Math.max(0,...arr.map(t=>dist(position(home.get(id(t))??t),position(t))));
 // source home centers stay fixed for identity; position is actual live pose.
 report.cascade={before:charge.before.destruction,after:aft.destruction,charge:aft.charge,eventSamples:samples,releaseCountsByTime:ordered,allReleased:released.length,groupReleased:groupR.length,directCount:direct.length,secondaryCount:secondary.length,directMotionMax:maxMotion(direct),secondaryMotionMax:maxMotion(secondary),direct:direct.map(t=>({name:t.name,role:t.role,home:home.get(id(t)),after:t})),secondary:secondary.map(t=>({name:t.name,role:t.role,home:home.get(id(t)),after:t})),otherReleased:released.filter(t=>t.connectedGroup!==group).map(t=>t.name)};
 const firstDirect=Math.min(...direct.map(t=>t.releasedAt??999)),later=secondary.some(t=>(t.releasedAt??-1)>firstDirect&&Array.isArray(t.failedSupports)&&t.failedSupports.length>0);
 check('reticleAimInvariant', [first,charge.full,aft].every(s=>Number.isFinite(s.feel?.aimRayDot)&&s.feel.aimRayDot>.99999&&Math.abs(s.feel.aimOriginDelta)<.001));
 check('chargedCastHitsWorldOnce',aft.charge.casts===charge.before.charge.casts+1&&aft.charge.lastReleaseProgress>=.9&&aft.charge.worldHits>charge.before.charge.worldHits&&aft.charge.released>0);
 check('realDirectSupportRelease',direct.some(t=>/post/i.test(t.role))&&report.cascade.directMotionMax>.08);
 check('realSecondarySupportLoss',secondary.length>0&&later&&aft.destruction.secondaryReleases>charge.before.destruction.secondaryReleases);
 check('secondaryAuthoredMotion',report.cascade.secondaryMotionMax>.08&&secondary.every(t=>home.get(id(t))?.sourceIntact!==false&&t.sourceIntact===false));
 check('exactNavRemoved',groupR.some(t=>home.get(id(t))?.exactCollider&&!t.exactCollider)&&aft.destruction.exactCollidersIntact<charge.before.destruction.exactCollidersIntact);
 const oldExact=charge.before.destruction.exactCollidersIntact;
 const afterReset=await reset(),afterTargets=await targets(),afterGroup=afterTargets.filter(t=>t.connectedGroup===group&&asGroup(t));
 report.reset={snapshot:afterReset,maxSourcePoseDelta:Math.max(0,...afterGroup.map(t=>dist(position(home.get(id(t))??t),position(t)))),groupCount:afterGroup.length};
 check('resetSourceGraph',afterReset.destruction.destroyed===0&&afterReset.destruction.active===0&&afterReset.destruction.exactCollidersIntact===oldExact&&(afterReset.destruction.secondaryReleases??0)===0&&afterReset.charge.casts===0&&report.reset.maxSourcePoseDelta<.001&&afterTargets.every(t=>!t.loose&&t.sourceIntact!==false));
 await stamp('08-reset');
 check('postResetStable',await noMotion('postReset'));
 check('noPageErrors',report.errors.length===0);
 check('renderKeptAdvancing',aft.frame>charge.full.frame+30&&afterReset.frame>aft.frame&&!(await page.locator('.doom-hud').getAttribute('data-phase'))?.includes('error'));
}catch(e){report.failure??=String(e);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.jpg',type:'jpeg',timeout:5000}).catch(()=>{})}
finally{
 try{if(leftDown&&page&&!page.isClosed())await mouseUp();await finishCapture()}catch(e){report.recordingFailure=String(e)}
 clearInterval(guard);await browser?.close().catch(()=>{});report.endFreeMb=mb(freemem());await gpu('closed');
 const rec=report.recordings.realCascade;if(rec?.frameCount>1){try{await exec('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i',rec.timeline,'-vf','fps=30','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p',out+'/real-charge-cascade.mp4'],{timeout:45000,windowsHide:true});rec.mp4=out+'/real-charge-cascade.mp4'}catch(e){rec.encodingError=String(e)}}
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks,failure:report.failure,errors:report.errors,assembly:report.assembly,selected:report.selectedTarget?.name,routeBlocked:report.routeBlocked,loadMs:report.loadMs,timings:report.timings,cascade:report.cascade?{direct:report.cascade.directCount,secondary:report.cascade.secondaryCount,directMotion:report.cascade.directMotionMax,secondaryMotion:report.cascade.secondaryMotionMax,otherReleased:report.cascade.otherReleased,charge:report.cascade.charge,ordered:report.cascade.releaseCountsByTime}:null,recordings:report.recordings,gpu:report.gpu,minFreeMb:report.minFreeMb},null,2));
}
if(report.failure||Object.values(report.checks).some(v=>!v))process.exitCode=1;





