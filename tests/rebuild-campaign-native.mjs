import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem} from 'node:os';
import {execFileSync} from 'node:child_process';
// Real native integrated browser route. Only ordinary keyboard/mouse/game menu input.
// __doom.snapshot() and DOM reads are observation; no input/power/state diagnostics called.
const url=new URL(process.env.REBUILD_CAMPAIGN_URL??process.env.REBUILD_URL??'http://127.0.0.1:5197/?patrol=1&mute=1');
if(!['127.0.0.1','localhost'].includes(url.hostname))throw Error('Local DOMINION game URL required');
url.searchParams.set('patrol','1');url.searchParams.set('pressure','1');url.searchParams.delete('mission');
const label=process.env.REBUILD_CAMPAIGN_LABEL||'native-'+Date.now();
if(!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Invalid evidence label');
const out='docs/qa-town10-world/rebuild-campaign-'+label;
const width=Number(process.env.REBUILD_CAMPAIGN_WIDTH||1280),height=Number(process.env.REBUILD_CAMPAIGN_HEIGHT||720);
const minRam=Number(process.env.REBUILD_CAMPAIGN_RAM_MIB||3600);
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
 const witnessSamples=[],observedDefeats=new Set();
 const wait=ms=>page.waitForTimeout(ms),snap=async()=>{const s=await page.evaluate(()=>window.__doom?.snapshot());for(const id of s?.patrol?.air?.encounter?.defeated??[])observedDefeats.add(id);if(s&&dispatch(s)?.chapter>=3&&s.grounded&&!s.flying){for(const q of [...(s.pedestrians?.agents??[]),...(s.traffic?.agents??[])]){const dist=w2(s.position,q.position);if(dist<=14&&q.hp>0&&witnessSamples.length<1000)witnessSamples.push({id:q.id,player:s.position,actor:q.position,speed:q.speed,hp:q.hp,travel:q.travel,grounded:true,dist,frame:s.frame})}}return s};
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

 // Real browser story acceptance. By default exercise one complete district;
 // set REBUILD_CAMPAIGN_ACTS=4 for the full three-siege + finale route.
 const sites=[[2.4,.1524,-21.6],[64.8,0,-3.49],[-24,.1524,8.611],[3,0,40]],ranges=[38,51,52,50];
 const limit=Math.max(1,Math.min(4,Number(process.env.REBUILD_CAMPAIGN_ACTS||1)));
 const living=s=>[...(s.pedestrians?.agents??[]),...(s.traffic?.agents??[])];
 const district=s=>s.patrol.book.campaign;const threatened=s=>s.patrol.air.encounter;
 const actualDistress=(s,act)=>care(s).incidents.filter(x=>w2(x.point,sites[act])<=ranges[act]).sort((a,b)=>w2(s.position,a.point)-w2(s.position,b.point))[0];
 const recover=async()=>{let s=await snap();if(s.combat.health<=0){await tap('y');s=await until(q=>q.combat.health>0,4000);checkpoint('explicit-armor-recovery',s.combat.health>0)}return s};
 async function travelFlight(goal,{land=true}={}){
  let s=await recover();if(!s.flying){await tap('f');await wait(350);s=await snap()}
  if(!s.flying)return s;
  // Ascend in open air before long city traversal. If the actual capsule
  // stops beneath a canopy, move away from the incoming direction and retry.
  const clearance=w2(s.position,goal)>25?60:26;let blocked=0;
  for(let j=0;j<18&&s.position[1]<clearance-2;j++){
   const h=s.position[1];await held(['Space','Shift'],650);s=await snap();
   if(s.position[1]-h<.4){blocked++;let heading=Math.atan2(goal[0]-s.position[0],s.position[2]-goal[2]);await turn(heading,0);await held(blocked%3===1?['s']:blocked%3===2?['a']:['d'],580);await wait(180);s=await snap();}
   else blocked=0;
   report.navigation.push({phase:'climb-clearance',goal,position:s.position,blocked});
  }
  let stalls=0,previous=w2(s.position,goal);
  for(let j=0;j<36&&w2(s.position,goal)>(land?3.8:9.5);j++){
   s=await recover();if(!s.flying){await tap('f');await wait(250)}
   await turn(Math.atan2(goal[0]-s.position[0],s.position[2]-goal[2])+(stalls>1?(stalls%2?1:-1)*.48:0),0);
   if(stalls>=2)await held(['Space','Shift'],950);
   const distance=w2(s.position,goal);
   await held(distance>26?['w','Shift']:['w'],clamp((distance-(land?2.8:7))*75,240,1000));await wait(140);s=await snap();
   const now=w2(s.position,goal);stalls=now>=previous-.35?stalls+1:0;previous=now;
   report.navigation.push({phase:'flight',goal,position:s.position,distance:now});
   if(stalls>=10)break;
  }
  s=await snap();let descendTo=land?2.1:33;
  for(let j=0;j<18&&s.flying&&s.position[1]>descendTo+1;j++){await held(['c'],clamp((s.position[1]-descendTo)*100,280,1350));s=await snap()}
  if(!land)return s;
  if(s.flying)await tap('f');return until(q=>q.grounded&&!q.flying,9000);
 }
 async function flyClose(unit){
  let s=await recover();if(!s.flying){await tap('f');await wait(200);s=await snap()}
  if(!s.flying)return;
  for(let j=0;j<6;j++){
   s=await snap();const b=air(s).units.find(x=>x.id===unit.id);if(!b||b.hp<=0)return;
   const dy=b.p[1]-s.position[1]-1.4;
   if(dy>1.7)await held(['Space'],clamp(dy*160,220,850));
   else if(dy< -2.6)await held(['c'],clamp(-dy*140,220,700));
   const d=w2(s.position,b.p);if(d<7.6&&Math.abs(dy)<2.6)return;
   if(d>6.7){await turn(Math.atan2(b.p[0]-s.position[0],s.position[2]-b.p[2]),0);await held(['w'],clamp((d-6.4)*130,180,700))}
  }
 }
 async function ground(){
  let s=await snap();if(s.flying){for(let j=0;j<10&&s.position[1]>1.8;j++){await held(['c'],clamp((s.position[1]-1)*95,280,1200));s=await snap()}await tap('f')}
  return until(q=>q.grounded&&!q.flying,8500);
 }
 async function retireContact(id,label){
  let s=await snap(),unit=air(s).units.find(b=>b.id===id);if(!unit)return;
  const initial=unit.hp;const deadline=Date.now()+48000;let attempt=0;
  while(Date.now()<deadline){
   s=await recover();unit=air(s).units.find(b=>b.id===id);
   if(!unit||unit.hp<=0||threatened(s)?.defeated.includes(id))break;
   // Reposition in the genuine flight controller. The camera/wrist line must
   // remain unobstructed, not merely cursor-aligned in diagnostic space.
   if(attempt%2===0||w2(s.position,unit.p)>12)await flyClose(unit);
   s=await snap();if(s.mobility?.view!=='first'){await tap('b');await wait(160)}
   unit=air(s).units.find(b=>b.id===id);if(!unit||unit.hp<=0)break;
   await tap('1');await wait(60);
   await aim(unit.p);await page.mouse.move(width/2,height/2);await page.mouse.down();
   try{
    for(let j=0;j<15;j++){
      s=await snap();const b=air(s).units.find(x=>x.id===id);if(!b||b.hp<=0||s.combat.health<=0)break;
      await aim(b.p,1);await wait(150);
      if(report.combatTrace.length<250)report.combatTrace.push({id,hp:b.hp,position:b.p,player:s.position,beam:s.sandbox?.bolt?.beam});
    }
   }finally{await page.mouse.up()}
   // If beam contact was weak, pulse the legitimate other existing ability
   // at close range; no debug blast or direct enemy mutation exists here.
   s=await recover();unit=air(s).units.find(x=>x.id===id);
   if(unit&&unit.hp>0&&unit.hp>=initial&&Math.hypot(...unit.p.map((a,i)=>a-s.position[i]))<4.1){
     await tap('-');await page.mouse.move(width/2,height/2);await page.mouse.down();await wait(400);await page.mouse.up();await wait(350);
   }
   if(attempt===0){if((await snap()).mobility?.view==='first')await tap('b');await stamp(label+'-contact');}
   attempt++;if(attempt>=5)break;
  }
  s=await snap();if(s.mobility?.view==='first')await tap('b');
  checkpoint(label+'-actual-downed-id',observedDefeats.has(id));
  if(!observedDefeats.has(id))throw Error('Could not bring down live contact '+id+' with ordinary powers');
 }
 await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:90000});await page.waitForFunction(()=>window.__doom?.snapshot()?.ready||document.querySelector('.doom-hud')?.dataset.phase==='error',null,{timeout:210000});
 if(!(await snap())?.ready)throw Error('Game failed to start');
 await page.locator('.dp-campaign-choice').waitFor({state:'attached',timeout:10000});const menu=page.locator('.dominion-entry');
 if(await menu.isVisible()){const entry=await stamp('00-actual-scene-title');checkpoint('actual-blocking-title',district(entry).stage==='idle'&&entry.patrol.paused&&entry.assetLoaded);await page.locator('.de-start').click();const launch=await until(q=>district(q).onDuty&&threatened(q)?.ids.length===6,5500);checkpoint('title-starts-live-six-unit-wave',district(launch).onDuty&&threatened(launch)?.ids.length===6);await stamp('01-title-deploy');if(await page.evaluate(()=>!!document.pointerLockElement)){await tap('k');await wait(160)}checkpoint('ordinary-mouse-look-unlock',!(await page.evaluate(()=>!!document.pointerLockElement)));}else{const entry=await stamp('00-skip-title-free-roam');checkpoint('explicit-title-bypass',district(entry).stage==='idle'&&!entry.patrol.paused&&entry.assetLoaded);await tap('j');await page.getByRole('button',{name:'Begin The Iron Covenant'}).waitFor({timeout:6000});await stamp('01-iron-covenant-dossier');await page.getByRole('button',{name:'Begin The Iron Covenant'}).click();}

 report.combatTrace=[];report.actResults=[];
 const expectedCounts=[6,8,10,6],waveSizes=[[6],[4,4],[5,5],[6]];
 const goals=[
  [{kind:'structure',p:[1.121972,10.706929,-33.754734],approach:[2.4,8,-21.6],label:'Museum siege shell'},{kind:'road',p:[3,0,-12.6],label:'Blockade landing strip'}],
  [{kind:'structure',p:[64.9046246,4.35827584,21.166398],approach:[58.9046246,3.0,21.166398],label:'East stronghold / lower support'},{kind:'road',p:[44,0,-13],label:'Eastern reinforcement strip'}],
  [{kind:'structure',p:[-22.2539,1.5923,11.015],approach:[-10.6539,0,9.915],label:'Western command shell'},{kind:'road',p:[-44,0,-13],label:'Western reinforcement strip'}],
  [{kind:'road',p:[3,0,40],label:'Final command landing zone'}]];
 async function isGoalDone(goal,act){
  const s=await snap();if(district(s).results.length>act)return true;
  return page.locator('.dp-battle-objectives [data-objective-label]').evaluateAll((nodes,label)=>nodes.some(n=>n.dataset.objectiveLabel===label&&n.dataset.objectivePassed==='true'),goal.label).catch(()=>false);
 }
 async function worldStrike(goal,act,prefix){
   if(await isGoalDone(goal,act))return;
   const p=goal.p;let s=await snap();
   const approach=goal.approach??[p[0],0,p[2]+9.1];
   if(w2(s.position,approach)>26)await travelFlight(approach);
   s=await ground();await walkNear(approach,()=>false,{radius:2.0,budget:18000,sprint:true});
   if(goal.kind==='structure'&&approach[1]>1.8){
     if(!(await snap()).flying)await tap('f');await wait(280);for(let j=0;j<8;j++){const current=await snap();if(current.position[1]>=approach[1]-.35)break;await held(['Space'],clamp((approach[1]-current.position[1])*125,300,1000));}
   }
   s=await snap();if(s.mobility?.view==='first')await tap('b');
   await aim(p);await stamp(prefix+'-before');
   for(let attempt=0;attempt<5&&!(await isGoalDone(goal,act));attempt++){
     // Continuous beam can release actual support pieces. Amplified Sorcery
     // gives an area strike from the real bracer and surface contact point.
     const slot=goal.kind==='structure'&&attempt%2===1?'1':'8';await tap(slot);await wait(100);
     const aimPoint=goal.kind==='structure'&&attempt>0?[p[0]+(attempt%2===0?1:-1)*Math.ceil(attempt/2)*1.7,p[1]+(attempt%3)*.8,p[2]]:p;await aim(aimPoint);await page.mouse.move(width/2,height/2);await page.mouse.down();
     try{await wait(slot==='1'?1700:1320)}finally{await page.mouse.up()}
     await wait(750);await stamp(prefix+'-impact-'+attempt);await wait(900);
     s=await recover();
   }
   await ground();checkpoint(prefix+'-fresh-physical-objective',await isGoalDone(goal,act));
   if(!report.checks[prefix+'-fresh-physical-objective'])throw Error('Actual physical objective not satisfied: '+goal.label);
 }
 for(let act=0;act<limit;act++){
  const prefix='act-'+(act+1),site=sites[act];let s=await snap();
  if(district(s).act!==act||!['transit','secure'].includes(district(s).stage))throw Error('Unexpected campaign checkpoint '+JSON.stringify(district(s)));
  if(district(s).stage==='transit'&&w2(s.position,site)>27){
   await travelFlight(site,{land:false});
  }
  if(district(await snap()).stage==='transit'){
    s=await walkNear(site,q=>district(q).stage!=='transit',{radius:11.8,budget:24000,sprint:true});
    if(district(s).stage==='transit')await travelFlight(site,{land:false});
  }
  for(let wave=0;wave<waveSizes[act].length;wave++){
   s=await until(q=>district(q).stage==='secure'&&district(q).wave===wave&&threatened(q)?.ids.length===waveSizes[act][wave],13000);
   checkpoint(prefix+'-wing-'+(wave+1)+'-live',district(s).stage==='secure'&&district(s).wave===wave&&threatened(s)?.ids.length===waveSizes[act][wave]);
   if(!report.checks[prefix+'-wing-'+(wave+1)+'-live'])throw Error('Expected real wing has not activated');
   await stamp(prefix+'-wing-'+(wave+1)+'-incoming');
   const expected=[...threatened(s).ids];
   for(let i=0;i<expected.length;i++){
    if(!observedDefeats.has(expected[i]))await retireContact(expected[i],prefix+'-wing-'+(wave+1)+'-enemy-'+(i+1));
   }
   checkpoint(prefix+'-wing-'+(wave+1)+'-all-downed',expected.every(id=>observedDefeats.has(id)));
   if(!report.checks[prefix+'-wing-'+(wave+1)+'-all-downed'])throw Error('Missing witnessed defeat ID');
   s=await until(q=>district(q).results.length>act||district(q).wave>wave||district(q).stage==='break',22000);
   await stamp(prefix+'-wing-'+(wave+1)+'-impact-cleared');
   if(wave<waveSizes[act].length-1&&district(s).wave<=wave)throw Error('Reinforcement did not advance after actual crashes');
  }
  s=await until(q=>district(q).results.length>act||district(q).stage==='break',18000);await stamp(prefix+'-physical-objectives');
  if(district(s).results.length===act)for(let i=0;i<goals[act].length;i++)await worldStrike(goals[act][i],act,prefix+'-objective-'+(i+1));
  s=await until(q=>district(q).results.length>act,12000);s=await stamp(prefix+'-district-result');
  const result=district(s).results[act];
  checkpoint(prefix+'-genuine-battle-complete',!!result&&result.neutralized===expectedCounts[act]&&result.score>0&&goals[act].every(g=>g.kind==='road'?result.roadDepth>=.55&&result.roadChanged>=38:result.structure>=8&&result.causal>=2));
  report.actResults.push({act,result});
  if(!report.checks[prefix+'-genuine-battle-complete'])throw Error('Act missing actual fracture / collapse / defeat evidence');
 }
 let s=await snap();
 if(limit===4){checkpoint('story-completed',district(s).stage==='complete'&&district(s).results.length===4&&!district(s).onDuty);await stamp('99-cinematic-victory');const btn=page.getByRole('button',{name:'Return to city',exact:true});if(await btn.isVisible())await btn.click()}
 else {checkpoint('requested-act-slice-complete',district(s).results.length===limit&&district(s).stage==='transit');await tap('j');await page.getByRole('button',{name:'Stand down (save completed districts)',exact:true}).click()}
 s=await snap();checkpoint('free-patrol-returned',!district(s).onDuty&&!s.patrol.paused);
 const store=await page.evaluate(()=>{try{return JSON.parse(localStorage.getItem('dominion.patrol.v1')).campaign}catch{return null}});checkpoint('durable-district-checkpoints',store?.results.length===limit);
 report.nativeDefeats=[...observedDefeats];report.gpuEnd=gpu();checkpoint('zero-page-errors',report.errors.length===0);
 }catch(e){report.failure=String(e);console.error(e);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.jpg',type:'jpeg',timeout:6000}).catch(()=>{})}
 finally{clearInterval(guard);await browser?.close().catch(()=>{});await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({output:out,checks:report.checks,actResults:report.actResults,errors:report.errors,failure:report.failure},null,2))}
if(report.failure||report.errors.length||Object.values(report.checks).some(x=>!x))process.exitCode=1;
