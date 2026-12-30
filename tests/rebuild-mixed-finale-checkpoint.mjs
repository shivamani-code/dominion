import {chromium} from 'playwright';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {freemem} from 'node:os';
import {execFileSync} from 'node:child_process';
// Real native integrated browser route. Only ordinary keyboard/mouse/game menu input.
// __doom.snapshot() and DOM reads are observation; no input/power/state diagnostics called.
const url=new URL(process.env.REBUILD_MIXED_URL??process.env.REBUILD_URL??'http://127.0.0.1:5197/?patrol=1&mute=1');
if(!['127.0.0.1','localhost'].includes(url.hostname))throw Error('Local DOMINION game URL required');
url.searchParams.set('patrol','1');url.searchParams.delete('mission');url.searchParams.delete('pressure');
const label=process.env.REBUILD_MIXED_LABEL||'native-'+Date.now();
if(!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Invalid evidence label');
const out='docs/qa-town10-world/rebuild-mixed-finale-checkpoint-'+label;
const width=Number(process.env.REBUILD_MIXED_WIDTH||1280),height=Number(process.env.REBUILD_MIXED_HEIGHT||720);
const minRam=Number(process.env.REBUILD_MIXED_RAM_MIB||3800);
const explicitNative=process.env.REBUILD_MIXED_NATIVE==='1';
const wallDeadline=Date.now()+Math.max(300,Math.min(2700,Number(process.env.REBUILD_MIXED_TIMEOUT_SEC||1800)))*1000;
function assertTime(){if(Date.now()>wallDeadline)throw Error('Mixed-roster native wall time budget reached; preserve partial evidence')}
await mkdir(out,{recursive:true});
const report={url:url.href,viewport:{width,height},utc:new Date().toISOString(),method:'actual headless Edge, isolated profile, third-person only, ordinary DOM mouse/keyboard, read-only snapshots; no engine mutation or diagnostic controls',checks:{},states:{},navigation:[],aim:[],observations:[],warnings:[],errors:[],rosterEvidence:{},phaseTrace:[],cityEvidence:{},recoveries:0};
let browser,page,guard;const globalEvidence=new Map(),globalDefeats=new Set();const kinds=['soldier','robot','mech','drone','heavyDrone','gunship'],groundKinds=new Set(['soldier','robot','mech']);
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
 if(!explicitNative)throw Error('Native launch intentionally requires REBUILD_MIXED_NATIVE=1 after confirming the user is not playing.');
 report.preflight={freeMiB:Math.round(freemem()/1048576),gpu:gpu(),gpuFree:gpuFree(),existingPreview:activeLocalPreview()};
 if(report.preflight.existingPreview)throw Error('Existing local preview connection detected; do not compete with the user.');
 if(!report.preflight.gpuFree||report.preflight.gpuFree.freeMiB<1800||report.preflight.gpuFree.util>55)throw Error('Native GPU preflight refused: '+JSON.stringify(report.preflight.gpuFree));
 if(report.preflight.freeMiB<minRam)throw Error('Insufficient free RAM for actual city browser: '+report.preflight.freeMiB+' MiB');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--mute-audio','--no-first-run']});
  const original=JSON.parse(await readFile('docs/qa-town10-world/rebuild-mixed-roster-licensed-full-flight-route-20261226/report.json','utf8'));
 const captured=original.states['act-3-district-result'].patrol.book;
 if(captured.campaign.results.length!==3||original.nativeDefeats.length!==30)throw Error('Missing actual three-district captured save');
 report.resumeProof={from:'actual native record at end of district III',results:captured.campaign.results,revision:captured.revision};
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,storageState:{cookies:[],origins:[{origin:url.origin,localStorage:[{name:'dominion.patrol.v1',value:JSON.stringify(captured)}]}]}});page=await context.newPage();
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
 // set REBUILD_MIXED_ACTS=4 for the full three-siege + finale route.
 const sites=[[2.4,.1524,-21.6],[64.8,0,-3.49],[-24,.1524,8.611],[3,0,40]],ranges=[38,51,52,50];
 const limit=Math.max(1,Math.min(4,Number(process.env.REBUILD_MIXED_ACTS||4)));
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
 await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:90000});await page.waitForFunction(()=>window.__doom?.snapshot()?.ready||document.querySelector('.doom-hud')?.dataset.phase==='error',null,{timeout:210000});
 if(!(await snap())?.ready)throw Error('Game failed to start');
 await page.locator('.dp-campaign-choice').waitFor({state:'attached',timeout:10000});const menu=page.locator('.dominion-entry');
 if(await menu.isVisible()){const titleButtons=await menu.getByRole('button').allTextContents();report.titleButtons=titleButtons;checkpoint('title-no-difficulty-picker',titleButtons.every(t=>!(/difficulty/i.test(t)||/^\s*(easy|medium|hard|extreme)\s*$/i.test(t)))&&await menu.locator('select, [role=combobox], [role=radio]').count()===0);const entry=await stamp('00-actual-scene-title');checkpoint('actual-blocking-title',district(entry).stage==='transit'&&district(entry).results.length===3&&entry.patrol.paused&&entry.assetLoaded);await page.locator('.de-start').click();const launch=await until(q=>district(q).onDuty&&!q.patrol.paused,5500);checkpoint('title-continues-real-record',district(launch).onDuty&&district(launch).results.length===3&&!launch.patrol.paused);await stamp('01-title-deploy');if(await page.evaluate(()=>!!document.pointerLockElement)){await tap('k');await wait(160)}checkpoint('ordinary-mouse-look-unlock',!(await page.evaluate(()=>!!document.pointerLockElement)));}else{const entry=await stamp('00-skip-title-free-roam');checkpoint('explicit-title-bypass',district(entry).stage==='idle'&&!entry.patrol.paused&&entry.assetLoaded);await tap('j');await page.getByRole('button',{name:'Begin The Iron Covenant'}).waitFor({timeout:6000});await stamp('01-iron-covenant-dossier');await page.getByRole('button',{name:'Begin The Iron Covenant'}).click();}

 report.combatTrace=[];report.actResults=[];
 const expectedCounts=[6,8,10,6],waveSizes=[[6],[4,4],[5,5],[6]];
 const goals=[
  [{kind:'structure',p:[1.121972,10.706929,-33.754734],approach:[2.4,8,-21.6],label:'Museum siege shell',pieces:12,causal:4},{kind:'road',p:[3,0,-12.6],label:'Blockade landing strip'}],
  [{kind:'structure',p:[64.9046246,4.35827584,21.166398],approach:[58.9046246,3.0,21.166398],label:'East stronghold / lower support',pieces:8,causal:2},{kind:'road',p:[44,0,-13],label:'Eastern reinforcement strip'}],
  [{kind:'structure',p:[-22.2539,1.5923,11.015],approach:[-10.6539,0,9.915],label:'Western command shell',pieces:10,causal:3},{kind:'road',p:[-44,0,-13],label:'Western reinforcement strip'}],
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
   if(goal.kind==='road'){
     // A real traffic wreck may stand between the bracer and exact patch center.
     // Take ordinary flight to inspect the actual road, then target an exposed
     // original surface within the same authored footprint, never debug-cast.
     if(!(await snap()).flying)await tap('f');await wait(280);
     for(let j=0;j<6;j++){const current=await snap();if(current.position[1]>=5.3)break;await held(['Space'],clamp((5.8-current.position[1])*130,300,1000));}
   }
   s=await snap();if(s.mobility?.view==='first')throw Error('Unexpected first-person view');
   await aim(p);await stamp(prefix+'-before');
   for(let attempt=0;attempt<5&&!(await isGoalDone(goal,act));attempt++){
     // Continuous beam can release actual support pieces. Amplified Sorcery
     // gives an area strike from the real bracer and surface contact point.
     const slot=goal.kind==='structure'&&attempt%2===1?'1':'8';await tap(slot);await wait(100);
     const roadOffsets=[[0,0],[-3,0],[3,0],[-2,-2],[2,-2]];const o=roadOffsets[attempt];const aimPoint=goal.kind==='road'?[p[0]+o[0],p[1],p[2]+o[1]]:attempt>0?[p[0]+(attempt%2===0?1:-1)*Math.ceil(attempt/2)*1.7,p[1]+(attempt%3)*.8,p[2]]:p;await aim(aimPoint);await page.mouse.move(width/2,height/2);await page.mouse.down();
     try{await wait(slot==='1'?1700:1320)}finally{await page.mouse.up()}
     await wait(750);await stamp(prefix+'-impact-'+attempt);await wait(900);
     s=await recover();
   }
   await ground();checkpoint(prefix+'-fresh-physical-objective',await isGoalDone(goal,act));
   if(!report.checks[prefix+'-fresh-physical-objective'])throw Error('Actual physical objective not satisfied: '+goal.label);
 }
 for(let act=3;act<limit;act++){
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
   const active=air(s).units.filter(q=>threatened(s).ids.includes(q.id));const expected=[...threatened(s).ids];
   checkpoint(prefix+'-wing-'+(wave+1)+'-typed-roster',expected.every(id=>active.some(q=>q.id===id&&kinds.includes(q.kind)&&Number.isFinite(q.maxHp)&&center(q)?.length===3)));
   const order=active.slice().sort((a,b)=>Number(groundKinds.has(b.kind))-Number(groundKinds.has(a.kind))||w2(s.position,center(a))-w2(s.position,center(b))).map(a=>a.id);
   report.actRoster??=[];const difficulty=await page.locator('.dp-field').first().getAttribute('data-difficulty',{timeout:2500}).catch(()=>null);report.actRoster.push({act,wave,difficulty,units:active.map(q=>({id:q.id,kind:q.kind,maxHp:q.maxHp,airborne:q.airborne,grounded:q.grounded}))});
   for(let i=0;i<order.length;i++){
    if(!observedDefeats.has(order[i]))await retireContact(order[i],prefix+'-wing-'+(wave+1)+'-enemy-'+(i+1));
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
  checkpoint(prefix+'-genuine-battle-complete',!!result&&result.neutralized===expectedCounts[act]&&result.score>0&&goals[act].every(g=>g.kind==='road'?result.roadDepth>=.55&&result.roadChanged>=38:result.structure>=g.pieces&&result.causal>=g.causal));
  const roadGoal=goals[act].find(g=>g.kind==='road');
  const terrain=roadGoal?await page.evaluate(({x,z})=>{
    // Read-only collision measurement at multiple points of that authored road.
    return [0,-1,1,-2,2].flatMap(dx=>[0,-1,1].map(dz=>{const h=window.__doom?.terrainSample?.(x+dx,z+dz);return h?{x:x+dx,z:z+dz,...h}:null})).filter(Boolean);
  },{x:roadGoal.p[0],z:roadGoal.p[2]}):[];
  const nativeTerrain=terrain.filter(t=>Number.isFinite(t.original)&&Number.isFinite(t.current)&&Number.isFinite(t.firstCollisionHeight)&&t.original-t.current>.10);
  checkpoint(prefix+'-deformed-road-query-agreement',nativeTerrain.some(t=>Math.abs(t.current-t.firstCollisionHeight)<.03));
  report.actResults.push({act,result,terrain});
  if(!report.checks[prefix+'-genuine-battle-complete'])throw Error('Act missing actual fracture / collapse / defeat evidence');
 }
 let s=await snap();
 if(limit===4){checkpoint('story-completed',district(s).stage==='complete'&&district(s).results.length===4&&!district(s).onDuty);await stamp('99-cinematic-victory');const btn=page.getByRole('button',{name:'Return to city',exact:true});if(await btn.isVisible())await btn.click()}
 else {checkpoint('requested-act-slice-complete',district(s).results.length===limit&&district(s).stage==='transit');await tap('j');await page.getByRole('button',{name:'Stand down (save completed districts)',exact:true}).click()}
 s=await snap();checkpoint('free-patrol-returned',!district(s).onDuty&&!s.patrol.paused);
 const store=await page.evaluate(()=>{try{return JSON.parse(localStorage.getItem('dominion.patrol.v1')).campaign}catch{return null}});checkpoint('durable-district-checkpoints',store?.results.length===limit);
  report.nativeDefeats=[...observedDefeats];
 for(const k of kinds){const matching=[...evidence.values()].filter(r=>r.kind===k),proof=matching.filter(r=>r.defeated&&(r.hits.some(h=>h.before>h.after)||r.beamContacts>0||r.defeatBeam===r.id));report.rosterEvidence[k]={appeared:matching.length,provenDefeated:proof.length,ids:proof.map(r=>r.id),hits:proof.map(r=>({id:r.id,firstHp:r.firstHp,minHp:r.minHp,beamContacts:r.beamContacts,changes:r.hits,defeatFrame:r.defeatFrame,defeatDuringCast:r.defeatDuringCast,lastObservedHp:r.lastHp,defeatBeam:r.defeatBeam}))};
   if(limit===4||matching.length>0)checkpoint('roster-'+k+'-hit-and-defeat',proof.length>0);
 }
 checkpoint('third-person-only-entire-run',report.ordinaryThirdPerson===true);
 checkpoint('actual-ground-fighting',Array.from(evidence.values()).some(r=>groundKinds.has(r.kind)&&r.groundFight&&r.defeated));
 checkpoint('actual-aerial-fighting',Array.from(evidence.values()).some(r=>!groundKinds.has(r.kind)&&r.airFight&&r.defeated));
 checkpoint('hostile-attack-pressure',Array.from(evidence.values()).some(r=>r.maxShots>0)&&report.lowestArmor<99.8);
 checkpoint('finale-roster-after-actual-three-act-checkpoint',report.actResults.length===1&&report.actRoster.length===1);
 const expectedDifficulty=['easy','medium','hard','extreme'];
 checkpoint('automatic-difficulty-labels',report.actRoster.every(r=>r.difficulty===expectedDifficulty[r.act]));
 const stageMax=report.actRoster.map(r=>Math.max(...r.units.map(u=>u.maxHp)));
 report.stageMaxHp=stageMax;checkpoint('actual-roster-escalation',stageMax.every((v,i)=>!i||v>stageMax[i-1]));
 checkpoint('actual-city-reaction',report.cityEvidence.hostileShots>0&&report.cityEvidence.pedestrianAlerts>0&&report.cityEvidence.trafficAlerts>0&&report.cityEvidence.panicActors>0&&report.cityEvidence.brakingTraffic>0);
 checkpoint('destructible-city-consequence',report.cityEvidence.maxSourceReleases>0&&report.cityEvidence.maxRoadChanged>0);
 report.witnessSamples=witnessSamples.slice(0,160);
 report.gpuEnd=gpu();checkpoint('zero-page-errors',report.errors.length===0);
 }catch(e){report.failure=String(e);console.error(e);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.jpg',type:'jpeg',timeout:6000}).catch(()=>{})}
 finally{report.actualUnits=[...globalEvidence.values()];report.nativeDefeats=[...globalDefeats];for(const k of kinds){if(report.rosterEvidence[k])continue;const all=report.actualUnits.filter(u=>u.kind===k);report.rosterEvidence[k]={appeared:all.length,provenDefeated:all.filter(r=>r.defeated&&(r.hits.some(h=>h.before>h.after)||r.beamContacts>0||r.defeatBeam===r.id)).length,observedDefeats:all.filter(r=>r.defeated).map(r=>r.id),observedHpChanges:all.flatMap(r=>r.hits.map(h=>({id:r.id,...h})))};}clearInterval(guard);await browser?.close().catch(()=>{});await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({output:out,checks:report.checks,actResults:report.actResults,roster:report.rosterEvidence,cityEvidence:report.cityEvidence,resourceStop:report.resourceStop,errors:report.errors,failure:report.failure},null,2))}
if(report.failure||report.errors.length||Object.values(report.checks).some(x=>!x))process.exitCode=1;
