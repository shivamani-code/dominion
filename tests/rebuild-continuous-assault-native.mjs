import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem} from 'node:os';
import {execFileSync} from 'node:child_process';
// Real native integrated browser route. Only ordinary keyboard/mouse/game menu input.
// __doom.snapshot() and DOM reads are observation; no input/power/state diagnostics called.
const url=new URL(process.env.REBUILD_CONTINUOUS_URL??process.env.REBUILD_URL??'http://127.0.0.1:5197/?patrol=1&mute=1');
if(!['127.0.0.1','localhost'].includes(url.hostname))throw Error('Local DOMINION game URL required');
url.searchParams.set('patrol','1');url.searchParams.delete('mission');url.searchParams.delete('pressure');
const label=process.env.REBUILD_CONTINUOUS_LABEL||'native-'+Date.now();
if(!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Invalid evidence label');
const out='docs/qa-town10-world/rebuild-continuous-assault-'+label;
const width=Number(process.env.REBUILD_CONTINUOUS_WIDTH||1280),height=Number(process.env.REBUILD_CONTINUOUS_HEIGHT||720);
const minRam=Number(process.env.REBUILD_CONTINUOUS_RAM_MIB||3800);
const explicitNative=process.env.REBUILD_CONTINUOUS_NATIVE==='1';
const wallDeadline=Date.now()+Math.max(180,Math.min(1200,Number(process.env.REBUILD_CONTINUOUS_TIMEOUT_SEC||660)))*1000;
function assertTime(){if(Date.now()>wallDeadline)throw Error('Continuous assault native wall time budget reached; preserve partial evidence')}
await mkdir(out,{recursive:true});
const report={url:url.href,viewport:{width,height},utc:new Date().toISOString(),method:'actual headless Edge, isolated profile, third-person only, ordinary DOM mouse/keyboard, read-only snapshots; no engine mutation or diagnostic controls',checks:{},states:{},navigation:[],aim:[],observations:[],warnings:[],errors:[],rosterEvidence:{},phaseTrace:[],cityEvidence:{},recoveries:0,loadingTrace:[],rollingSamples:[],reserveAppearances:[],ui:{}};
let browser,context,page,guard,observer;let observing=false;const globalEvidence=new Map(),globalDefeats=new Set();const kinds=['soldier','robot','mech','drone','heavyDrone','gunship'],groundKinds=new Set(['soldier','robot','mech']);
const euclid=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const center=u=>u?.aimCenter??u?.p??u?.position;
const w2=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const stat=(s)=>s.patrol?.book?.stats??{};
const dispatch=(s)=>s.patrol?.book?.dispatch;
const care=s=>s.patrol?.care;const air=s=>s.patrol?.air;
const person=(s,id)=>[...(s.pedestrians?.agents??[]),...(s.traffic?.agents??[])].find(a=>a.id===id);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
const gpuFree=()=>{try{const raw=execFileSync('nvidia-smi',['--query-gpu=memory.free,utilization.gpu','--format=csv,noheader,nounits'],{timeout:3500,windowsHide:true}).toString().trim().split(/\r?\n/)[0];const [freeMiB,util]=raw.split(',').map(Number);return Number.isFinite(freeMiB)?{freeMiB,util}:null}catch{return null}};
function activeLocalPreview(){try{const port=url.port||'80';const rows=execFileSync('netstat.exe',['-an','-p','tcp'],{timeout:2500,windowsHide:true}).toString();return rows.split(/\r?\n/).some(line=>line.includes('ESTABLISHED')&&new RegExp('(?:127\\.0\\.0\\.1|\\[::1\\]):'+port+'\\s').test(line))}catch{return false}}
const gpu=()=>{try{return execFileSync('nvidia-smi',['--query-gpu=name,memory.total,memory.used,utilization.gpu,temperature.gpu','--format=csv,noheader,nounits'],{timeout:3500,windowsHide:true}).toString().trim()}catch{return null}};
try{
 if(!explicitNative)throw Error('Native launch intentionally requires REBUILD_CONTINUOUS_NATIVE=1 after confirming the user is not playing.');
 report.preflight={freeMiB:Math.round(freemem()/1048576),gpu:gpu(),gpuFree:gpuFree(),existingPreview:activeLocalPreview()};
 if(report.preflight.existingPreview)throw Error('Existing local preview connection detected; do not compete with the user.');
 if(!report.preflight.gpuFree||report.preflight.gpuFree.freeMiB<1800||report.preflight.gpuFree.util>55)throw Error('Native GPU preflight refused: '+JSON.stringify(report.preflight.gpuFree));
 if(report.preflight.freeMiB<minRam)throw Error('Insufficient free RAM for actual city browser: '+report.preflight.freeMiB+' MiB');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--mute-audio','--no-first-run']});
 context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,...(process.env.REBUILD_CONTINUOUS_RECORD==='1'?{recordVideo:{dir:out+'/video',size:{width:960,height:540}}}:{})});page=await context.newPage();
 page.on('pageerror',e=>report.errors.push(String(e)));
 page.on('console',m=>{if(['error','warning'].includes(m.type()))report.warnings.push(m.type()+': '+m.text().slice(0,500))});
 page.on('crash',()=>report.errors.push('Renderer crashed'));
  let low=0,lowGpu=0,polls=0;guard=setInterval(()=>{
   const f=Math.round(freemem()/1048576);report.minFreeMiB=Math.min(report.minFreeMiB??f,f);low=f<1250?low+1:0;
   if(++polls%3===0){const g=gpuFree();if(g){report.minGpuFreeMiB=Math.min(report.minGpuFreeMiB??g.freeMiB,g.freeMiB);lowGpu=g.freeMiB<145?lowGpu+1:0}}
   if(low>=3||lowGpu>=2||Date.now()>wallDeadline){report.resourceStop=low>=3?'RAM':lowGpu>=2?'VRAM':'time';browser.close().catch(()=>{})}
 },2200);
 const witnessSamples=[],observedDefeats=globalDefeats,evidence=globalEvidence,phaseKeys=new Set();
 const wait=ms=>{assertTime();return page.waitForTimeout(ms)};
 const snap=async()=>{
   assertTime();
   const s=await page.evaluate(()=>window.__doom?.snapshot());if(!s)return s;
   const camp=s.patrol?.book?.campaign,key=camp&&[camp.act,camp.wave,camp.stage,camp.attempt].join(':');
   if(key&&!phaseKeys.has(key)){phaseKeys.add(key);report.phaseTrace.push({act:camp.act,wave:camp.wave,stage:camp.stage,attempt:camp.attempt,frame:s.frame,position:s.position});}
   const wave=s.patrol?.air?.encounter,liveIds=new Set(wave?.ids??[]),beam=s.sandbox?.bolt?.beam;
   for(const q of s.patrol?.air?.units??[]){
     if(!liveIds.has(q.id))continue;
     let r=evidence.get(q.id);
     if(!r){r={id:q.id,kind:q.kind??'unknown',act:camp?.act,wave:camp?.wave,maxHp:q.maxHp??q.hp,firstHp:q.hp,minHp:q.hp,lastHp:q.hp,firstPosition:center(q),lastPosition:center(q),distance:0,maxSpeed:0,maxShots:0,hits:[],beamContacts:0,defeated:false,groundFight:false,airFight:false};evidence.set(q.id,r)}
     r.kind=q.kind??r.kind;r.maxSpeed=Math.max(r.maxSpeed,q.speed??0);r.maxShots=Math.max(r.maxShots,q.shots??0);
     if(center(q)&&r.lastPosition)r.distance+=euclid(center(q),r.lastPosition);r.lastPosition=center(q);
     if(beam?.cityId===q.id)r.beamContacts++;
     if(q.hp<r.lastHp&&r.hits.length<18){r.hits.push({before:r.lastHp,after:q.hp,beamCityId:beam?.cityId,active:!!s.sandbox?.active,slot:s.sandbox?.selected,frame:s.frame,player:s.position,target:center(q),grounded:s.grounded,flying:s.flying,view:s.mobility?.view});if(s.grounded&&!s.flying)r.groundFight=true;if(s.flying)r.airFight=true}
     r.minHp=Math.min(r.minHp,q.hp);r.lastHp=q.hp;
   }
   for(const id of wave?.defeated??[]){observedDefeats.add(id);const r=evidence.get(id);if(r){if(!r.defeated){r.defeatFrame=s.frame;r.defeatDuringCast=!!s.sandbox?.active;r.defeatBeam=beam?.cityId;r.defeatFromLastObservedHp=r.lastHp;r.defeatPlayer=s.position;}r.defeated=true;}}
   report.lowestArmor=Math.min(report.lowestArmor??100,s.combat?.health??100);
   report.ordinaryThirdPerson=(report.ordinaryThirdPerson??true)&&s.mobility?.view!=='first';
   const d=report.cityEvidence;
   d.nearbyLiving=Math.max(d.nearbyLiving??0,[...(s.pedestrians?.agents??[]),...(s.traffic?.agents??[])].filter(a=>a.hp>0&&w2(a.position,s.position)<18).length);
   d.panicActors=Math.max(d.panicActors??0,s.pedestrians?.agents?.filter(a=>a.urgent||a.reason==='flee'||a.reason==='shelter').length??0);
   d.brakingTraffic=Math.max(d.brakingTraffic??0,s.traffic?.agents?.filter(a=>a.braking&&(a.alerted||a.reason==='impact'||a.reason==='debris')).length??0);
   d.hostileShots=Math.max(d.hostileShots??0,s.cityReaction?.hostileShots??0);d.pedestrianAlerts=Math.max(d.pedestrianAlerts??0,s.cityReaction?.pedestrians??0);d.trafficAlerts=Math.max(d.trafficAlerts??0,s.cityReaction?.traffic??0);
   d.confirmedCityDamage=Math.max(d.confirmedCityDamage??0,s.cityDamage?.confirmed??0);d.disabledVehicles=Math.max(d.disabledVehicles??0,s.cityDamage?.disabledVehicleBlasts??0);
   d.maxSourceReleases=Math.max(d.maxSourceReleases??0,s.battleReleases??0);d.maxRoadChanged=Math.max(d.maxRoadChanged??0,s.terrain?.changed??0);
   if(camp?.onDuty&&s.grounded&&!s.flying){for(const q of [...(s.pedestrians?.agents??[]),...(s.traffic?.agents??[])]){const dist=w2(s.position,q.position);if(dist<=14&&q.hp>0&&witnessSamples.length<1000)witnessSamples.push({id:q.id,player:s.position,actor:q.position,speed:q.speed,hp:q.hp,travel:q.travel,grounded:true,dist,frame:s.frame});}}
   return s;
 };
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
 // set REBUILD_CONTINUOUS_ACTS=4 for the full three-siege + finale route.
 const sites=[[2.4,.1524,-21.6],[64.8,0,-3.49],[-24,.1524,8.611],[3,0,40]],ranges=[38,51,52,50];
 const limit=1;
 const living=s=>[...(s.pedestrians?.agents??[]),...(s.traffic?.agents??[])];
 const district=s=>s.patrol.book.campaign;const threatened=s=>s.patrol.air.encounter;
 const actualDistress=(s,act)=>care(s).incidents.filter(x=>w2(x.point,sites[act])<=ranges[act]).sort((a,b)=>w2(s.position,a.point)-w2(s.position,b.point))[0];
 const recover=async()=>{let s=await snap();if(s.combat.health<=0){report.recoveries++;await tap('y');s=await until(q=>q.combat.health>0,4000);checkpoint('explicit-armor-recovery',s.combat.health>0)}return s};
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
 async function flyClose(unit,attempt=0){
  let s=await recover();
  if(!s.flying){await tap('f');await wait(230);s=await snap()}
  if(!s.flying)return s;
  for(let j=0;j<8;j++){
   s=await snap();const b=air(s).units.find(x=>x.id===unit.id);if(!b||b.hp<=0)return s;
   const goal=center(b),desiredY=groundKinds.has(b.kind)?Math.max(3,goal[1]+1.4):goal[1]-1.4,dy=desiredY-s.position[1];
   if(dy>1.4)await held(['Space'],clamp(dy*145,190,700));else if(dy< -2.2)await held(['c'],clamp(-dy*145,190,720));
   const distance=w2(s.position,goal),desired=attempt%3===2?10.0:7.5;
   if(distance<desired+1.2&&Math.abs(dy)<2.6)break;
   if(distance>desired){await turn(Math.atan2(goal[0]-s.position[0],s.position[2]-goal[2]),0);await held(['w'],clamp((distance-desired)*115,170,650))}
   if(j===4&&attempt%2===1){await aim(goal,1);await held([attempt%4===1?'a':'d'],430)}
  }
  return snap();
 }
 async function closeOnGround(unit){
  let s=await snap();const goal=center(unit);
  if(s.flying){if(w2(s.position,goal)>14)await flyClose(unit);s=await ground();}
  if(!s.grounded||s.flying)return s;
  return walkNear(unit.rootPosition??goal,()=>false,{radius:7.4,budget:8500,sprint:false});
 }
 async function ground(){
  let s=await snap();if(s.flying){for(let j=0;j<10&&s.position[1]>1.8;j++){await held(['c'],clamp((s.position[1]-1)*95,280,1200));s=await snap()}await tap('f')}
  return until(q=>q.grounded&&!q.flying,8500);
 }
 async function retireContact(id,label){
   let s=await snap(),unit=air(s).units.find(u=>u.id===id);if(!unit)return;
   const initial=unit.hp,deadline=Math.min(wallDeadline,Date.now()+85000);let attempt=0;
   while(Date.now()<deadline){
    s=await recover();unit=air(s).units.find(u=>u.id===id);
    if(!unit||unit.hp<=0||observedDefeats.has(id))break;
    if(s.mobility?.view==='first')throw Error('Unexpected first-person view: test never changes to first person');
    const isGround=unit.grounded===true||groundKinds.has(unit.kind);
    // First give ground hostiles a genuine grounded third-person fight.
    // If obstacles/rooftops block that view, use the game's flight controller
    // to take a third-person elevated sightline, never teleport.
    if(isGround&&attempt<2)await closeOnGround(unit);
    else if(attempt%2===0||w2(s.position,center(unit))>12||!s.flying)await flyClose(unit,attempt);
    s=await snap();unit=air(s).units.find(u=>u.id===id);if(!unit||unit.hp<=0)break;
    await tap('1');await wait(80);await aim(center(unit));
    const before=unit.hp;let samples=0;await page.mouse.move(width/2,height/2);await page.mouse.down();
    try{
      for(let j=0;j<17;j++){
        s=await snap();const b=air(s).units.find(x=>x.id===id);if(!b||b.hp<=0||s.combat.health<=0)break;
        await aim(center(b),1);await wait(150);samples++;
        if(report.combatTrace.length<500)report.combatTrace.push({id,kind:b.kind,hp:b.hp,position:center(b),player:s.position,view:s.mobility?.view,grounded:s.grounded,flying:s.flying,beam:s.sandbox?.bolt?.beam});
      }
    }finally{await page.mouse.up()}
    s=await recover();unit=air(s).units.find(u=>u.id===id);
    if(attempt===0)await stamp(label+'-'+(unit?.kind??evidence.get(id)?.kind??'unknown')+'-contact');
    if(!unit||unit.hp<=0||observedDefeats.has(id))break;
    if(unit.hp>=before){
      // Real third-person shoulder obstruction: offset or take actual altitude.
      // Legitimate ordinary area power is available for nearby blocked targets.
      await aim(center(unit),1);await held([attempt%2===0?'a':'d'],520);await wait(160);
      const pos=(await snap()).position;
      if(euclid(center(unit),pos)<13&&attempt>=2){
        await tap('8');await aim(center(unit));await page.mouse.move(width/2,height/2);await page.mouse.down();try{await wait(1650)}finally{await page.mouse.up()}await wait(500);
      }
    }
    attempt++;if(attempt>=7)break;
   }
   s=await snap();const r=evidence.get(id);
   checkpoint(label+'-actual-downed-id',observedDefeats.has(id)&&r?.defeated===true&&r?.kind!=='unknown');
   if(!report.checks[label+'-actual-downed-id'])throw Error('Could not defeat actual third-person hostile '+id+' '+(r?.kind??'unidentified')+'; initial HP '+initial+' observed min '+r?.minHp);
 }
 // Startup is an observed loading flow, not a simulated percentage.
 await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:90000});
 let ready=await page.evaluate(()=>!!window.__doom?.snapshot()?.ready);
 const loadingDeadline=Math.min(wallDeadline,Date.now()+210000);
 while(!ready&&Date.now()<loadingDeadline){
   const item=await page.evaluate(()=>{
     const entry=document.querySelector('.dominion-entry'),bar=entry?.querySelector('.de-steps'),actions=entry?.querySelector('.de-actions'),start=entry?.querySelector('.de-start');
     return {ready:!!window.__doom?.snapshot()?.ready,status:entry?.dataset.status,progress:bar?Number(bar.getAttribute('aria-valuenow')):null,stage:entry?.querySelector('.de-stage')?.textContent?.trim(),actionsVisible:!!actions&&!actions.hidden&&!!actions.getClientRects().length,startDisabled:!!start?.disabled};
   });
   if(item.status&&JSON.stringify(item)!==JSON.stringify(report.loadingTrace.at(-1)))report.loadingTrace.push(item);
   ready=item.ready;if(!ready)await wait(180);
 }
 if(!ready)throw Error('Actual city failed to become ready within preflight budget');
 const menu=page.locator('.dominion-entry');
 await menu.waitFor({state:'visible',timeout:8000});
 const titleButtons=await menu.getByRole('button').allTextContents();
 report.ui.title={buttons:titleButtons.map(x=>x.trim()),text:(await menu.innerText()).trim(),progress:await menu.locator('.de-steps').getAttribute('aria-valuenow')};
 checkpoint('minimal-start-screen',report.ui.title.buttons.length===3&&report.ui.title.buttons.some(t=>/Start Battle/i.test(t))&&report.ui.title.buttons.some(t=>/Free roam/i.test(t))&&report.ui.title.buttons.some(t=>/Settings/i.test(t)));
 checkpoint('no-difficulty-selection-control',titleButtons.every(t=>!(/difficulty/i.test(t)||/^(easy|medium|hard|extreme)$/i.test(t.trim())))&&await menu.locator('select,[role=combobox],[role=radio]').count()===0);
 const loading=report.loadingTrace.filter(t=>t.status==='loading');
 checkpoint('ready-gate-complete',report.ui.title.progress==='6'&&await menu.locator('.de-start').isEnabled()&&loading.every(t=>!t.actionsVisible&&t.startDisabled));
 if(loading.length)checkpoint('observed-loading-monotonic',loading.every((s,i)=>i===0||s.progress>=loading[i-1].progress));else report.observations.push('No intermediate loading state sampled; only actual ready gate verified.');report.ui.loadingIntermediateSamples=loading.length;
 await stamp('00-minimal-title');
 const start=Date.now();await menu.locator('.de-start').click();
 const deployed=await until(s=>s?.patrol?.air?.encounter?.ids?.length>=10&&s.patrol.air.units.filter(u=>u.hp>0).length>=6&&!s.patrol.paused,18000);
 if(!deployed?.patrol?.air?.encounter)throw Error('Start Battle never activated the assigned encounter');
 const first=deployed.patrol.air.encounter,firstKey=first.key,initialIds=new Set(deployed.patrol.air.units.filter(u=>u.hp>0).map(u=>u.id)),assigned=new Set(first.ids),expectedCap=first.activeCap??first.cap??first.liveCap??first.activeLimit??6;
 report.initialWave={key:firstKey,assigned:[...assigned],live:[...initialIds],queued:first.queued??first.reserveIds??[],expectedCap,corpseCap:first.corpseCap??2,reserveRemaining:first.reserveRemaining,reinforcements:first.reinforcements,launchMs:Date.now()-start,units:deployed.patrol.air.units.map(u=>({id:u.id,kind:u.kind,p:u.p,hp:u.hp,maxHp:u.maxHp}))};
 checkpoint('direct-playing-no-extra-confirmation',deployed.patrol.book.campaign.act===0&&deployed.patrol.book.campaign.stage==='secure'&&!deployed.patrol.paused&&!(await menu.isVisible())&&!(await page.locator('dialog[open]').count()));
 checkpoint('ten-assigned-six-genuine-opening-enemies',assigned.size>=10&&initialIds.size===expectedCap&&expectedCap>=6&&expectedCap<=8&&(first.reserveRemaining??first.queued?.length??0)===assigned.size-initialIds.size&&[...initialIds].every(id=>assigned.has(id))&&deployed.patrol.air.units.some(u=>groundKinds.has(u.kind))&&deployed.patrol.air.units.some(u=>kinds.includes(u.kind)&&!groundKinds.has(u.kind)));
 if(!report.checks['ten-assigned-six-genuine-opening-enemies'])throw Error('Rolling wave did not provide the expected first-group roster: '+JSON.stringify(report.initialWave));
 if(await page.evaluate(()=>!!document.pointerLockElement)){await tap('k');await wait(160)}
 checkpoint('ordinary-third-person-mouse-look',deployed.mobility?.view!=='first'&&!(await page.evaluate(()=>!!document.pointerLockElement)));
 const hud=await page.evaluate(()=>{
   const visible=selector=>Array.from(document.querySelectorAll(selector)).filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none'&&!e.hidden);
   return {equipped:visible('.ds-power').map(e=>e.getAttribute('data-slot')),telemetry:visible('.ds-pieces,.dw-world-state,.ds-state,.ds-energy-track').map(e=>e.className),navButtons:visible('.dw-actions button').map(e=>e.textContent.trim()),panel:document.querySelector('.dp-field')?.innerText?.slice(0,300),viewport:{w:innerWidth,h:innerHeight}};
 });
 report.ui.gameplay=hud;
 checkpoint('minimal-gameplay-overlay',hud.equipped.length===1&&hud.telemetry.length===0&&hud.navButtons.length<=3);
 await stamp('01-opening-live-assault');
 report.combatTrace=[];
 const seen=new Set(initialIds),observedNew=new Set(),firstDefeats=new Set();
 let minimum=initialIds.size,maximum=initialIds.size,maxVisible=deployed.patrol.air.units.length,maxGapMs=0,priorTime=Date.now(),blockedSamples=0,titleReloadSamples=0,blankSamples=0,unexpectedKey=0,lastReserveCount=(first.queued??first.reserveIds??[]).length,lastObservedFrame=-1;
 function recordRolling(s){
   if(Number.isFinite(s.frame)&&s.frame<lastObservedFrame)return;lastObservedFrame=s.frame??lastObservedFrame;
   const e=s.patrol?.air?.encounter,live=s.patrol?.air?.units?.filter(u=>u.hp>0&&e?.ids?.includes(u.id))??[];
   if(!e||e.key!==firstKey){unexpectedKey++;return;}
   const now=Date.now();maxGapMs=Math.max(maxGapMs,now-priorTime);priorTime=now;
   const liveIds=live.map(u=>u.id),survivors=liveIds.filter(id=>initialIds.has(id));
   minimum=Math.min(minimum,live.length);maximum=Math.max(maximum,live.length);maxVisible=Math.max(maxVisible,s.patrol.air.units.length);
   if(!live.length)blankSamples++;
   if(s.patrol.paused||s.uiBlocked)blockedSamples++;if(s.uiTitle)titleReloadSamples++;
   for(const id of e.defeated??[])if(assigned.has(id))firstDefeats.add(id);
   const queue=e.queued??e.reserveIds??[];lastReserveCount=queue.length;
   for(const u of live){if(seen.has(u.id))continue;seen.add(u.id);
     const authentic=assigned.has(u.id)&&!initialIds.has(u.id)&&u.reinforcement===true&&firstDefeats.size>0&&survivors.length>0;
     if(authentic)observedNew.add(u.id);
     report.reserveAppearances.push({id:u.id,kind:u.kind,frame:s.frame,time:now-start,authentic,whileAlive:survivors,priorDefeats:[...firstDefeats],queued:queue.length,reserveRemaining:e.reserveRemaining,reinforcements:e.reinforcements,spawnedAt:u.spawnedAt,lastDeployment:e.lastDeployment,hp:u.hp});
   }
   if(report.rollingSamples.length<1800)report.rollingSamples.push({frame:s.frame,elapsed:now-start,live:liveIds,visible:s.patrol.air.units.length,queued:queue,defeated:[...firstDefeats],stage:s.patrol.book?.campaign?.stage,blocked:!!(s.patrol.paused||s.uiBlocked),armor:s.combat?.health});
 }
 recordRolling(deployed);observing=true;
 // Independent read-only observer samples native simulation while Playwright
 // delivers ordinary controls, so reserve transitions aren't missed during
 // a long cast or navigation. No injected game timers or state writes.
 observer=(async()=>{while(observing){
   try{
     const q=await page.evaluate(()=>{
       const s=window.__doom?.snapshot();if(!s)return null;
       return {frame:s.frame,patrol:{air:{encounter:s.patrol?.air?.encounter,units:s.patrol?.air?.units?.map(u=>({id:u.id,kind:u.kind,hp:u.hp,reinforcement:u.reinforcement,spawnedAt:u.spawnedAt}))??[]},book:{campaign:s.patrol?.book?.campaign},paused:s.patrol?.paused},combat:{health:s.combat?.health},uiBlocked:!!document.querySelector('dialog[open]'),uiTitle:!!document.querySelector('.dominion-entry:not([hidden])')};
     });if(q&&observing)recordRolling(q);
   }catch(e){if(observing)report.observations.push('Observer: '+String(e).slice(0,180))}
   await new Promise(resolve=>setTimeout(resolve,120));
 }})();
 // Defeat at least three specific real opening foes. Keep earlier enemies
 // alive so new reserve IDs are observed joining an active fight.
 const order=deployed.patrol.air.units.filter(u=>initialIds.has(u.id)).sort((a,b)=>Number(groundKinds.has(b.kind))-Number(groundKinds.has(a.kind))||w2(deployed.position,center(a))-w2(deployed.position,center(b))).map(u=>u.id);
 for(let i=0;i<order.length&&firstDefeats.size<3;i++){
   const id=order[i];if(firstDefeats.has(id))continue;
   await retireContact(id,'02-opening-target-'+(i+1));
   let next=await until(s=>s.patrol.air.encounter?.key===firstKey&&(s.patrol.air.encounter.defeated??[]).includes(id)&&s.patrol.air.units.some(u=>u.hp>0&&!initialIds.has(u.id)),9500);
   recordRolling(next);await stamp('03-reserve-after-'+firstDefeats.size+'-defeats');
 }
 // Wait for the third retired slot to be refilled by the runtime, not by any
 // test-only timer, reset or menu click.
 let s=await until(q=>(q.patrol.air.encounter?.defeated??[]).filter(id=>assigned.has(id)).length>=3&&(observedNew.size>=3||(q.patrol.air.encounter?.reinforcements??0)>=3&&q.patrol.air.units.filter(u=>u.hp>0&&!initialIds.has(u.id)).length>=3),14000);
 recordRolling(s);await stamp('04-continuous-live-after-three');
 observing=false;await observer;
 report.rolling={minimum,maximum,maxVisible,blankSamples,blockedSamples,titleReloadSamples,unexpectedKey,maxGapMs,samples:report.rollingSamples.length,firstDefeats:[...firstDefeats],actualReserveIds:[...observedNew],reserveRemaining:lastReserveCount};
 const actualDefeats=[...firstDefeats].filter(id=>{const r=globalEvidence.get(id);return r?.defeated&&(r.hits.some(h=>h.before>h.after)||r.beamContacts>0||r.defeatBeam===id)});
 checkpoint('three-distinct-actual-player-contact-defeats',actualDefeats.length>=3);
 checkpoint('new-reserves-enter-same-wave-with-previous-foes-alive',observedNew.size>=3&&report.reserveAppearances.filter(a=>a.authentic).every(a=>a.whileAlive.length>0&&a.priorDefeats.length>0));
 checkpoint('concurrent-live-budget-and-falling-body-budget',maximum<=expectedCap&&maxVisible<=expectedCap+(first.corpseCap??2));
 checkpoint('no-sampled-blank-fight-gap-or-menu-restart',minimum>0&&blankSamples===0&&titleReloadSamples===0&&unexpectedKey===0&&report.rollingSamples.length>=15);
 checkpoint('observer-samples-frequent-enough',maxGapMs<1500);
 checkpoint('actual-hostile-attack-pressure',report.lowestArmor<99.8&&Array.from(globalEvidence.values()).some(r=>r.maxShots>0));
 checkpoint('ordinary-third-person-only',report.ordinaryThirdPerson===true);
 // Optional but required destructive-world witness in the SAME ongoing battle.
 // Navigate by normal flight/ground and cast at actual pre-existing road/shell.
 const baseline={releases:s.battleReleases??0,terrain:s.terrain?.changed??0};report.strikes=[];
 async function strike(point,approach,key,ms,maxTries=3){
   let q=await snap();if(w2(q.position,approach)>25)await travelFlight(approach,{land:false});
   q=await snap();if(!q.flying){await tap('f');await wait(300);q=await snap();}
   for(let k=0;k<8&&q.flying&&q.position[1]>approach[1]+1.2;k++){await held(['c'],clamp((q.position[1]-approach[1])*115,250,1300));q=await snap();}
   for(let k=0;k<7&&q.position[1]<approach[1]-.30;k++){await held(['Space'],clamp((approach[1]-q.position[1])*130,250,930));q=await snap();}
   for(let k=0;k<9&&w2(q.position,approach)>3;k++){await turn(Math.atan2(approach[0]-q.position[0],q.position[2]-approach[2]),0);await held(['w'],clamp((w2(q.position,approach)-2)*100,220,700));q=await snap();}
   const prior=await snap();for(let j=0;j<maxTries;j++){
     const beforeCast=await recover();await tap(key);await aim(j===0?point:[point[0]+(j%2?1:-1)*(1.2+.8*j),point[1],point[2]]);await page.mouse.move(width/2,height/2);await page.mouse.down();try{await wait(ms)}finally{await page.mouse.up()}await wait(850);q=await snap();report.strikes.push({slot:key,target:point,frame:q.frame,lastCast:q.sandbox?.lastCast,sourceBefore:beforeCast.battleReleases,sourceAfter:q.battleReleases,roadBefore:beforeCast.terrain?.changed,roadAfter:q.terrain?.changed});
     if(key==='8'&&(q.terrain?.changed??0)>(prior.terrain?.changed??0)||key==='1'&&(q.battleReleases??0)>(prior.battleReleases??0))break;
   }return q;
 }
 const terrainBefore=await page.evaluate(()=>window.__doom.terrainSample(3,-12.6));
 s=await strike([3,0,-12.6],[3,5.8,-4.5],'8',1670,4);await stamp('05-real-ground-impact-during-assault');
 const samples=await page.evaluate(()=>[0,-1.5,1.5,-3,3].flatMap(dx=>[0,-1.5,1.5,-3,3].map(dz=>{const a=window.__doom.terrainSample(3+dx,-12.6+dz);return a?{x:3+dx,z:-12.6+dz,...a}:null})).filter(Boolean));
 const realCut=samples.some(t=>Number.isFinite(t.current)&&Number.isFinite(t.original)&&Number.isFinite(t.firstCollisionHeight)&&t.original-t.current>.10&&Math.abs(t.firstCollisionHeight-t.current)<.035);
 if((s.battleReleases??0)<=baseline.releases&&baseline.releases<=0)s=await strike([1.121972,10.706929,-33.754734],[2.4,8,-21.6],'1',1900,3);
 await stamp('06-actual-city-battle-consequence');
 report.destruction={before:baseline,terrainBefore,samples,after:{sameAct:s.patrol.book.campaign.act,releases:s.battleReleases,terrain:s.terrain?.changed,cityReaction:s.cityReaction}};
 checkpoint('physical-road-deformation-matches-live-collision',realCut);
 checkpoint('fresh-player-power-world-contact',report.strikes.some(c=>c.slot==='8'&&c.lastCast?.targetHit&&(c.roadAfter??0)>(c.roadBefore??0)||c.slot==='1'&&(c.sourceAfter??0)>(c.sourceBefore??0)));
 checkpoint('actual-structural-source-releases',Number(s.battleReleases)>0);
 checkpoint('nearby-living-city-reacts',report.cityEvidence.hostileShots>0&&report.cityEvidence.pedestrianAlerts>0&&report.cityEvidence.trafficAlerts>0&&report.cityEvidence.panicActors>0&&report.cityEvidence.brakingTraffic>0);
 checkpoint('no-page-errors',report.errors.length===0);
 }catch(e){report.failure=String(e);console.error(e);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.jpg',type:'jpeg',timeout:6000}).catch(()=>{})}
 finally{
   observing=false;await observer?.catch(()=>{});clearInterval(guard);
   report.actualUnits=[...globalEvidence.values()];report.nativeDefeats=[...globalDefeats];report.gpuEnd=gpu();
   if(context){const video=page?.video();await context.close().catch(()=>{});if(video)report.video=await video.path().catch(()=>null)}
   await browser?.close().catch(()=>{});
   await writeFile(out+'/report.json',JSON.stringify(report,null,2));
   console.log(JSON.stringify({output:out,checks:report.checks,rolling:report.rolling,cityEvidence:report.cityEvidence,resourceStop:report.resourceStop,video:report.video,failure:report.failure,errorCount:report.errors.length},null,2));
 }
 if(report.failure||report.errors.length||Object.values(report.checks).some(x=>!x))process.exitCode=1;