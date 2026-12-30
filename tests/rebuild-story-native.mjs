import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem} from 'node:os';
import {execFileSync} from 'node:child_process';
// Real native integrated browser route. Only ordinary keyboard/mouse/game menu input.
// __doom.snapshot() and DOM reads are observation; no input/power/state diagnostics called.
const url=new URL(process.env.REBUILD_STORY_URL??process.env.REBUILD_URL??'http://127.0.0.1:5197/?patrol=1&mute=1');
if(!['127.0.0.1','localhost'].includes(url.hostname))throw Error('Local DOMINION game URL required');
url.searchParams.set('patrol','1');url.searchParams.set('skipTitle','1');url.searchParams.set('pressure','1');url.searchParams.delete('mission');
const label=process.env.REBUILD_STORY_LABEL||'native-'+Date.now();
if(!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Invalid evidence label');
const out='docs/qa-town10-world/rebuild-story-'+label;
const width=Number(process.env.REBUILD_STORY_WIDTH||1280),height=Number(process.env.REBUILD_STORY_HEIGHT||720);
const minRam=Number(process.env.REBUILD_STORY_RAM_MIB||3600);
await mkdir(out,{recursive:true});
const report={url:url.href,viewport:{width,height},utc:new Date().toISOString(),method:'actual headless Edge, isolated profile, ordinary DOM mouse and keyboard actions, read-only snapshots',checks:{},states:{},navigation:[],aim:[],observations:[],warnings:[],errors:[]};
let browser,page,guard;const w2=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const stat=(s)=>s.patrol?.book?.stats??{};
const dispatch=(s)=>s.patrol?.book?.dispatch;
const care=s=>s.patrol?.care;const air=s=>s.patrol?.air;
const person=(s,id)=>[...(s.pedestrians?.agents??[]),...(s.traffic?.agents??[])].find(a=>a.id===id);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
const gpu=()=>{try{return execFileSync('nvidia-smi',['--query-gpu=name,memory.total,memory.used,utilization.gpu,temperature.gpu','--format=csv,noheader,nounits'],{timeout:3500,windowsHide:true}).toString().trim()}catch{return null}};
try{
 report.preflight={freeMiB:Math.round(freemem()/1048576),gpu:gpu()};
 if(report.preflight.freeMiB<minRam)throw Error('Insufficient free RAM for actual city browser: '+report.preflight.freeMiB+' MiB');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--mute-audio','--no-first-run']});
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1});page=await context.newPage();
 page.on('pageerror',e=>report.errors.push(String(e)));
 page.on('console',m=>{if(['error','warning'].includes(m.type()))report.warnings.push(m.type()+': '+m.text().slice(0,500))});
 page.on('crash',()=>report.errors.push('Renderer crashed'));
 let low=0;guard=setInterval(()=>{const f=Math.round(freemem()/1048576);report.minFreeMiB=Math.min(report.minFreeMiB??f,f);low=f<850?low+1:0;if(low>=3){report.errors.push('Memory safety stop');browser.close().catch(()=>{})}},2000);
 const witnessSamples=[];
 const wait=ms=>page.waitForTimeout(ms),snap=async()=>{const s=await page.evaluate(()=>window.__doom?.snapshot());if(s&&dispatch(s)?.chapter>=3&&s.grounded&&!s.flying){for(const q of [...(s.pedestrians?.agents??[]),...(s.traffic?.agents??[])]){const dist=w2(s.position,q.position);if(dist<=14&&q.hp>0&&witnessSamples.length<1000)witnessSamples.push({id:q.id,player:s.position,actor:q.position,speed:q.speed,hp:q.hp,travel:q.travel,grounded:true,dist,frame:s.frame})}}return s};
 const tap=k=>page.keyboard.press(k);
 async function held(keys,ms){for(const k of keys)await page.keyboard.down(k);try{await wait(ms)}finally{for(const k of keys.reverse())await page.keyboard.up(k)}}
 async function until(f,ms=5000){const end=Date.now()+ms;let s=await snap();while(!f(s)&&Date.now()<end){await wait(140);s=await snap()}return s}
 async function stamp(name){const s=await snap();report.states[name]=s;await page.screenshot({path:out+'/'+name+'.jpg',type:'jpeg',quality:91,timeout:25000});return s}
 const checkpoint=(key,pass)=>{report.checks[key]=!!pass;if(!pass)report.observations.push('Unmet: '+key)};
 async function turn(yaw,pitch=-.025,max=6){
   for(let i=0;i<max;i++){
     const s=await snap(),a=s.forward,dy=wrap(yaw-Math.atan2(a[0],-a[2])),dp=Math.asin(clamp(a[1],-1,1))-pitch;
     const dx=clamp(dy/.0023,-260,260),py=clamp(dp/.00215,-155,155);
     if(Math.abs(dx)<3&&Math.abs(py)<3)break;
     await page.mouse.move(width/2,height/2);await page.mouse.down({button:'right'});
     try{await page.mouse.move(width/2+dx,height/2+py,{steps:4})}finally{await page.mouse.up({button:'right'})}
     await wait(70);
   }
 }
 async function aim(target,max=4){
   for(let i=0;i<max;i++){
     const s=await snap(),v=target.map((x,j)=>x-s.cameraPosition[j]);
     await turn(Math.atan2(v[0],-v[2]),clamp(Math.atan2(v[1],Math.hypot(v[0],v[2])),-.92,.77),2);
     const q=await snap();const d=q.forward;
     const want=target.map((x,j)=>x-q.cameraPosition[j]),n=Math.hypot(...want);
     const dot=want.reduce((sum,x,j)=>sum+x*d[j],0)/Math.max(.001,n);
     if(dot>.9995)break;
   }
   const s=await snap();if(report.aim.length<70)report.aim.push({target,origin:s.cameraPosition,forward:s.forward,worldAim:s.aimPoint});
   return s;
 }
 // Steering derives only from the externally readable position; the movement
 // itself is normal WASD. If a straight street is obstructed, sidestep & retry.
 async function walkNear(goal,stop=()=>false,{radius=2.8,budget=23000,sprint=false}={}){
   const start=Date.now();let s=await snap(),lastGoal=w2(s.position,goal),stalls=0;
   while(!stop(s)&&w2(s.position,goal)>radius&&Date.now()-start<budget){
     const p=s.position,heading=Math.atan2(goal[0]-p[0],p[2]-goal[2]);
     const offset=stalls>=2?(stalls%2?1:-1)*.78:0;
     await turn(heading+offset);
     const distance=w2(p,goal),ms=clamp((distance-radius)*280,240,sprint?1000:720);
     await held(sprint&&distance>10?['Shift','w']:['w'],ms);await wait(155);s=await snap();
     const remaining=w2(s.position,goal);stalls=remaining>=lastGoal-.16?stalls+1:0;lastGoal=remaining;
     if(report.navigation.length<180)report.navigation.push({goal,from:p,to:s.position,distance:remaining,stalls,grounded:s.grounded});
     if(s.combat?.health<=0)break;
   }
   return s;
 }
 async function flyNear(goal,stop=()=>false){
   let s=await snap();if(!s.flying){await tap('f');await wait(220);s=await snap()}
   if(!s.flying)return s;
   await held(['Space'],clamp((Math.max(5,goal[1]+4)-s.position[1])*380,550,2400));
   for(let i=0;i<15;i++){
     s=await snap();if(stop(s)||w2(s.position,goal)<3.2)break;
     await turn(Math.atan2(goal[0]-s.position[0],s.position[2]-goal[2]),0);
     await held(['w'],clamp((w2(s.position,goal)-2.5)*215,240,1100));
   }
   if((await snap()).flying){await held(['c'],1000);await tap('f')}
   return until(s=>s.grounded&&!s.flying,8500);
 }
 await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForFunction(()=>window.__doom?.snapshot()?.ready||document.querySelector('.doom-hud')?.dataset.phase==='error',null,{timeout:210000});
 if(!(await snap())?.ready)throw Error('Game failed to start');
 await page.locator('.dp-answer').waitFor({state:'attached',timeout:10000});
 const entry=await stamp('01-open-free-roam');
 checkpoint('loaded-original-city-doom-and-live-population',entry.mode==='doom-world'&&entry.assetLoaded&&entry.pedestrians?.people>0&&entry.traffic?.vehicles>0);
 checkpoint('free-roam-default-not-forced',dispatch(entry)?.chapter===0&&!entry.patrol.paused&&air(entry)?.pressure===true&&!(await page.locator('dialog[open]').count()));
 if(!report.checks['free-roam-default-not-forced'])throw Error('Expected clean default patrol in isolated browser');
 await tap('j');await page.getByRole('button',{name:'Answer the call',exact:true}).waitFor({timeout:6000});await stamp('02-dispatch-dossier');
 await page.getByRole('button',{name:'Answer the call',exact:true}).click();
 let s=await until(s=>dispatch(s)?.chapter===1&&!s.patrol.paused,4000);
 checkpoint('optional-dispatch-answered',dispatch(s)?.chapter===1&&dispatch(s).onDuty);
 // Real opening site on the North museum west sidewalk route.
 const site=[2.4,.1524,-21.6];
 s=await walkNear(site,s=>dispatch(s).chapter>=2,{radius:4.5,budget:21000,sprint:true});
 if(dispatch(s).chapter<2&&w2(s.position,site)>5.3)s=await flyNear(site,s=>dispatch(s).chapter>=2);
 s=await until(q=>dispatch(q).chapter>=2,4500);
 checkpoint('museum-visited-on-foot',dispatch(s).chapter>=2&&s.grounded&&!s.flying);
 await stamp('03-museum-watch');
 if(dispatch(s).chapter<2)throw Error('Failed to reach authentic sidewalk using ordinary controls');
 // Let an actual hostile incident occur; never wound an actor to manufacture a rescue.
 const genuine=q=>care(q)?.incidents?.filter(x=>!x.caused).sort((a,b)=>((a.kind==='rescue'?0:7)+w2(q.position,a.point))-((b.kind==='rescue'?0:7)+w2(q.position,b.point)))[0];
 const initial=s;let aid=await until(q=>!!genuine(q)||dispatch(q).chapter>=3,14000),inc=genuine(aid);
 let rescuedId='',actionBefore=initial.patrol.book.stats,workingSeen=false;
 if(inc){
   checkpoint('actual-hostile-distress-observed',!inc.caused);
   await stamp('04-hostile-distress');
   for(let attempt=0;attempt<4&&dispatch(await snap()).chapter===2;attempt++){
     s=await snap();inc=genuine(s);if(!inc)break;
     const validNear=q=>{const near=care(q)?.near;return !!near&&!!care(q).incidents.find(k=>k.id===near&&!k.caused)};
     if(!validNear(s))s=await walkNear(inc.point,validNear,{radius:2.65,budget:17000,sprint:true});
     // A closer visible point near the actor may be needed to engage the actual aid range.
     if(!validNear(s)){
       const angle=Math.atan2(s.position[0]-inc.point[0],s.position[2]-inc.point[2])+(attempt%2?1:-1)*.7;
       s=await walkNear([inc.point[0]+Math.sin(angle)*1.9,inc.point[1],inc.point[2]+Math.cos(angle)*1.9],validNear,{radius:.8,budget:8500});
     }
     if(!validNear(s))continue;
     const chosen=care(s).near,before=care(s).done,beforeHp=person(s,chosen)?.hp;
     await stamp('05-aid-in-range-'+attempt);
     await page.keyboard.down('e');
     try{
       const mid=await until(q=>care(q).working||care(q).done>before,2200);
       workingSeen||=care(mid).working;
       if(care(mid).working)await stamp('06-aid-hold-'+attempt);
       s=await until(q=>care(q).done>before||dispatch(q).chapter>=3,5200);
     }finally{await page.keyboard.up('e')}
     if(care(s).last?.credited&&care(s).last.id===chosen){rescuedId=chosen;report.aid={id:chosen,beforeHp,afterHp:person(s,chosen)?.hp,kind:care(s).last.kind};break}
   }
   const rescued=await snap();
   if(rescuedId){checkpoint('same-actor-restored-and-credited',care(rescued).last?.id===rescuedId&&care(rescued).last.credited&&person(rescued,rescuedId)?.hp>0);await stamp('07-civilian-restored')}
 }else report.observations.push('No reachable genuine distress in initial watch window; trying actual live aerial interception.');
 // Alternate legitimate response if an incident could not be reached safely.
 if(dispatch(await snap()).chapter===2){
   report.observations.push('Fallback to clearing a hostile interceptor with normal spell controls.');
   for(let attempt=0;attempt<4&&dispatch(await snap()).chapter===2;attempt++){
     s=await snap();const unit=air(s)?.units?.filter(b=>b.hp>0).sort((a,b)=>w2(s.position,a.p)-w2(s.position,b.p))[0];if(!unit)break;
     if(w2(s.position,unit.p)>12)await walkNear(unit.p,q=>dispatch(q).chapter>=3,{radius:7.5,budget:9000});
     await tap('1');await wait(170);s=await snap();const b=air(s).units.find(x=>x.id===unit.id);if(!b||b.hp<=0)continue;
     await aim(b.p);await page.mouse.move(width/2,height/2);await page.mouse.down();
     try{
       for(let i=0;i<10;i++){
         s=await snap();const x=air(s).units.find(x=>x.id===unit.id);
         if(!x||x.hp<=0||dispatch(s).chapter>=3)break;
         if(i===0||i===4)await stamp('08-intercept-'+attempt+'-'+i);
         await aim(x.p,1);await wait(210);
       }
     }finally{await page.mouse.up()}
     await wait(350);
   }
 }
 s=await until(q=>dispatch(q).chapter>=3,4500);await stamp('09-street-response');
 const credited=(stat(s).rescues+stat(s).repairs)>(actionBefore.rescues+actionBefore.repairs)||stat(s).interceptors>actionBefore.interceptors;
 checkpoint('real-response-not-scripted',dispatch(s).chapter>=3&&credited&&['aid','intercept'].includes(dispatch(s).resolution));
 if(!report.checks['real-response-not-scripted'])throw Error('Story response was not achieved by real rescue or downed interceptor');
 report.response={resolution:dispatch(s).resolution,subject:dispatch(s).subject,credited:stat(s),aidInProgressObserved:workingSeen};
 const rescueTarget=dispatch(s).resolution==='aid'?dispatch(s).subject:'';
 let traces=[],attempts=0;
 const marker=()=>page.locator('.dp-field').getAttribute('data-story-actor').catch(()=>null);
 // Follow the actual guide. Stay on the ground nearby, leave safe clearance;
 // actor travel is measured independently through the underlying population snapshot.
 const followDeadline=Date.now()+37000;
 while(dispatch(s).chapter===3&&Date.now()<followDeadline){
   let id=(await marker())||rescueTarget,q=person(s,id);
   if(!q||q.hp<=0){await wait(350);s=await snap();continue}
   const distance=w2(s.position,q.position);
   traces.push({id,player:s.position,actor:q.position,speed:q.speed,hp:q.hp,travel:q.travel,grounded:s.grounded,dist:distance});
   if(s.flying){await tap('f');await until(t=>t.grounded&&!t.flying,8500)}
   else if(distance>10.5){s=await walkNear(q.position,t=>dispatch(t).chapter>=4,{radius:5.8,budget:6500});attempts++}
   else if(distance<1.8){const yaw=Math.atan2(q.position[0]-s.position[0],s.position[2]-q.position[2]);await turn(yaw);await held(['s'],550);attempts++}
   else {if((traces.length%6)===1)await aim([q.position[0],q.position[1]+1.25,q.position[2]],1);await wait(270)}
   s=await snap();
 }
 report.followTrace=traces;report.followMoves=attempts;report.witnessSamples=witnessSamples;
 s=await stamp('10-crossing-conclusion');
 const ended=dispatch(s).chapter===4&&!dispatch(s).onDuty;
 const same=dispatch(s).subject;
 const witness=witnessSamples.filter(t=>t.id===same&&t.grounded&&t.hp>0&&t.dist<=14);
 const travelSpan=witness.length>1?Math.max(...witness.map(x=>x.travel))-Math.min(...witness.map(x=>x.travel)):0;
 report.witness={id:same,samples:witness.length,travelSpan,finalActor:person(s,same),sameAsRescued:rescueTarget?same===rescueTarget:undefined};
 checkpoint('story-concluded-no-forced-mission',ended);
 checkpoint('actual-living-actor-travel',ended&&witness.length>=2&&travelSpan>=1.7);
 if(rescueTarget)checkpoint('conclusion-same-rescued-id',ended&&same===rescueTarget);
 if(!ended)throw Error('Did not reach story conclusion by real civilian movement');
 await tap('j');await page.getByRole('button',{name:'Return to free roam',exact:true}).waitFor({timeout:6000});
 await stamp('11-closed-dispatch-record');await page.getByRole('button',{name:'Return to free roam',exact:true}).click();
 s=await until(q=>!q.patrol.paused,3000);checkpoint('free-roam-restored',!s.patrol.paused&&dispatch(s).chapter===4);
 const stored=await page.evaluate(()=>{try{const x=JSON.parse(localStorage.getItem('dominion.patrol.v1')||'null');return x?.dispatch}catch{return null}});
 checkpoint('checkpoint-saved-to-isolated-profile',stored?.chapter===4&&!stored.onDuty&&stored.subject===same);
 checkpoint('zero-page-errors',report.errors.length===0);report.gpuEnd=gpu();
 }catch(e){report.failure=String(e);console.error(e);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.jpg',type:'jpeg',timeout:6000}).catch(()=>{})}
 finally{clearInterval(guard);await browser?.close().catch(()=>{});await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({output:out,checks:report.checks,response:report.response,witness:report.witness,errors:report.errors,failure:report.failure},null,2))}
if(report.failure||report.errors.length||Object.values(report.checks).some(x=>!x))process.exitCode=1;

