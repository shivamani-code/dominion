import {chromium} from 'playwright';
import {mkdir,writeFile,readFile,appendFile} from 'node:fs/promises';
import {freemem} from 'node:os';
import {execFileSync} from 'node:child_process';
// Real native integrated browser route. Only ordinary keyboard/mouse/game menu input.
// __doom.snapshot() and DOM reads are observation; no input/power/state diagnostics called.
const url=new URL(process.env.REBUILD_CONTINUOUS_URL??process.env.REBUILD_URL??'http://127.0.0.1:5209/?patrol=1');
if(!['127.0.0.1','localhost'].includes(url.hostname))throw Error('Local DOMINION game URL required');
url.searchParams.set('patrol','1');url.searchParams.delete('mission');url.searchParams.delete('pressure');
const label=process.env.REBUILD_CONTINUOUS_LABEL||'native-'+Date.now();
if(!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Invalid evidence label');
const out='docs/qa-town10-world/iron-final-'+label;
const width=Number(process.env.REBUILD_CONTINUOUS_WIDTH||1920),height=Number(process.env.REBUILD_CONTINUOUS_HEIGHT||1080);
const minRam=Number(process.env.REBUILD_CONTINUOUS_RAM_MIB||3800);
const explicitNative=process.env.REBUILD_CONTINUOUS_NATIVE==='1';
const wallDeadline=Date.now()+Math.max(180,Math.min(3600,Number(process.env.REBUILD_CONTINUOUS_TIMEOUT_SEC||2700)))*1000;
function assertTime(){if(Date.now()>wallDeadline)throw Error('Continuous assault native wall time budget reached; preserve partial evidence')}
await mkdir(out,{recursive:true});
const report={url:url.href,viewport:{width,height},utc:new Date().toISOString(),method:'actual headless Edge, isolated profile, third-person only, ordinary DOM mouse/keyboard, read-only snapshots; no engine mutation or diagnostic controls',checks:{},states:{},navigation:[],aim:[],observations:[],warnings:[],errors:[],rosterEvidence:{},phaseTrace:[],cityEvidence:{},recoveries:0,loadingTrace:[],rollingSamples:[],reserveAppearances:[],ui:{}};
let browser,context,page,guard,observer,finishRecording,stream;let observing=false;const globalEvidence=new Map(),globalDefeats=new Set();const kinds=['soldier','robot','mech','tank','drone','heavyDrone','gunship'],groundKinds=new Set(['soldier','robot','mech','tank']);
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
 if(Number(report.preflight.gpu?.split(',')?.at(-1))>=80||!report.preflight.gpuFree||report.preflight.gpuFree.freeMiB<1800||report.preflight.gpuFree.util>55)throw Error('Native GPU preflight refused: '+JSON.stringify(report.preflight.gpuFree));
 if(report.preflight.freeMiB<minRam)throw Error('Insufficient free RAM for actual city browser: '+report.preflight.freeMiB+' MiB');
 context=await chromium.launchPersistentContext(out+'/play-profile',{channel:'msedge',headless:true,viewport:{width,height},deviceScaleFactor:1,args:['--enable-webgl','--ignore-gpu-blocklist','--mute-audio','--no-first-run','--disable-background-networking']});
 browser=context.browser();page=context.pages()[0]??await context.newPage();
 page.setDefaultTimeout(6500);page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url())});
 const system=await browser.newBrowserCDPSession();const details=(await system.send('SystemInfo.getInfo')).gpu;
 report.hardware={devices:details.devices,renderer:details.auxAttributes.glRenderer,webgl:details.featureStatus.webgl2};
 await system.detach();if(/swiftshader|llvmpipe|Microsoft Basic Render/i.test(report.hardware.renderer??''))throw Error('Headless fallback renderer, cannot count as native: '+report.hardware.renderer);
 console.log('GPU',report.hardware.renderer,'Disk',out);
  page.on('pageerror',e=>report.errors.push(String(e)));
 page.on('console',m=>{if(['error','warning'].includes(m.type()))report.warnings.push(m.type()+': '+m.text().slice(0,500))});
 page.on('crash',()=>report.errors.push('Renderer crashed'));
  let low=0,lowGpu=0,polls=0;guard=setInterval(()=>{
   const f=Math.round(freemem()/1048576);report.minFreeMiB=Math.min(report.minFreeMiB??f,f);low=f<1250?low+1:0;
   if(++polls%3===0){const g=gpuFree();if(g){report.minGpuFreeMiB=Math.min(report.minGpuFreeMiB??g.freeMiB,g.freeMiB);lowGpu=g.freeMiB<145?lowGpu+1:0}}
   if(low>=3||lowGpu>=2||Date.now()>wallDeadline){report.resourceStop=low>=3?'RAM':lowGpu>=2?'VRAM':'time';browser.close().catch(()=>{})}
 },2200);
 report.waves={};report.measurements={};report.strikes=[];report.contacts=[];report.boss={phases:[],patterns:[],shots:0};report.lastSample={};report.clips=[];report.peak={};
 const witnessSamples=[],observedDefeats=globalDefeats,evidence=globalEvidence,phaseKeys=new Set();
 const wait=ms=>{assertTime();return page.waitForTimeout(ms)};
 const snap=async()=>{
   assertTime();
   const s=await page.evaluate(()=>{
    const v=window.__doom?.snapshot();if(!v)return;
    const {frame,position,forward,aimPoint,cameraPosition,patrol,combat,sandbox,flying,grounded,quality,pixelRatio,renderBackend,renderCalls,renderTriangles,destruction,gpuInfoMemory,fps,terrain,battleReleases,cityReaction,soundscapeAudio,traffic,pedestrians,cityDamage,mobility,assetLoaded,ready}=v;
    return {frame,position,forward,aimPoint,cameraPosition,patrol,combat,sandbox,flying,grounded,quality,pixelRatio,renderBackend,renderCalls,renderTriangles,gpuInfoMemory,fps,terrain,battleReleases,cityReaction,assetLoaded,ready,soundscapeAudio:{volume:soundscapeAudio.volume,enabled:soundscapeAudio.enabled,street:soundscapeAudio.street},traffic:{...traffic,damage:undefined},pedestrians,cityDamage:{confirmed:cityDamage.confirmed,disabledVehicleBlasts:cityDamage.disabledVehicleBlasts},mobility:{view:mobility?.view,actualSpeed:mobility?.actualSpeed}};
   });if(!s)return s;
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
   for(const id of s.patrol?.air?.retired??wave?.defeated??[]){observedDefeats.add(id);const r=evidence.get(id);if(r){if(!r.defeated){r.defeatFrame=s.frame;r.defeatDuringCast=!!s.sandbox?.active;r.defeatBeam=beam?.cityId;r.defeatFromLastObservedHp=r.lastHp;r.defeatPlayer=s.position;}r.defeated=true;}}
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
   if(wave){
     const w=report.waves[wave.key]??={ids:wave.ids,cap:wave.activeCap,live:0,reinforcements:0,peakQueue:0,seen:new Date().toISOString(),peakUnplaced:0,teardown:false};
     w.live=Math.max(w.live,wave.active.length);w.peakUnplaced=Math.max(w.peakUnplaced,wave.unplaced.length);
     w.reinforcements=Math.max(w.reinforcements,wave.reinforcements);w.peakQueue=Math.max(w.peakQueue,wave.queued.length);
     const boss=s.patrol.air.units.find(x=>x.kind==='gunship'&&x.hp>0);
     if(boss){
        const b=report.boss;if(!b.phases.includes(boss.phaseIndex))b.phases.push(boss.phaseIndex);
        if(boss.charge>0&&!b.patterns.includes(boss.pattern))b.patterns.push(boss.pattern);
        b.shots=Math.max(b.shots,boss.shots);b.minHp=Math.min(b.minHp??Infinity,boss.hp);
     }
   }
   for(const [k,n] of Object.entries({actors:s.pedestrians.people,cars:s.traffic.vehicles,running:s.pedestrians.running,runMeters:s.pedestrians.runDistance,shelter:s.pedestrians.sheltered,braking:s.traffic.panicStops,evading:s.traffic.evaded,jamSeconds:s.traffic.jamSeconds,alarm:s.cityReaction?.alarm?.peak,hostileShots:s.sandbox?.enemyShotsFired,intercepted:s.sandbox?.enemyShotInterceptions,draws:s.renderCalls,triangles:s.renderTriangles,altitude:s.position?.[1],voiceCount:s.soundscapeAudio?.street?.maxVoices}))if(Number.isFinite(n))report.peak[k]=Math.max(report.peak[k]??0,n);
   report.sound=s.soundscapeAudio;report.finalCampaign=camp;report.lastSample={hp:s.combat?.health,position:s.position,flying:s.flying,frame:s.frame,objective:s.patrol?.campaign?.objectives,wave:s.patrol?.air?.encounter};
   return s;
 };
 const tap=k=>page.keyboard.press(k);
 async function held(keys,ms){for(const k of keys)await page.keyboard.down(k);try{await wait(ms)}finally{for(const k of keys.reverse())await page.keyboard.up(k)}}
 async function until(f,ms=5000){const end=Date.now()+ms;let s=await snap();while(!f(s)&&Date.now()<end){await wait(140);s=await snap()}return s}
 async function stamp(name){const s=await snap();report.states[name]=await page.evaluate(()=>window.__doom.snapshot());await page.screenshot({path:out+'/'+name+'.jpg',type:'jpeg',quality:91,timeout:25000});return s}
 const checkpoint=(key,pass)=>{report.checks[key]=!!pass;if(!pass)report.observations.push('Unmet: '+key)};
 async function turn(yaw,pitch=-.025,max=6){
   for(let i=0;i<max;i++){
     const s=await snap(),a=s.forward,dy=wrap(yaw-Math.atan2(a[0],-a[2])),dp=Math.asin(clamp(a[1],-1,1))-pitch;
     const dx=clamp(dy/.0023,-626,626),py=clamp(dp/.00215,-405,405);
     if(Math.abs(dx)<3&&Math.abs(py)<3)break;
     await page.mouse.move(width/2,height/2);await page.mouse.down({button:'right'});
     try{await page.mouse.move(width/2+dx,height/2+py,{steps:3})}finally{await page.mouse.up({button:'right'})}
     await wait(38);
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
 const limit=4;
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
  s=await snap();let descendTo=land?2.1:13;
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
 const camera=await context.newCDPSession(page);
 const writes=new Set();
 camera.on('Page.screencastFrame',e=>{
   void camera.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{});
   if(!stream||writes.size>12)return;
   const key='f'+String(stream.frames.length).padStart(5,'0')+'.jpg';
   stream.frames.push({key,at:e.metadata.timestamp??Date.now()/1000});
   const w=writeFile(out+'/'+stream.name+'/'+key,Buffer.from(e.data,'base64')).catch(e=>report.errors.push(e.message)).finally(()=>writes.delete(w));writes.add(w);
 });
 finishRecording=async()=>{
   if(!stream)return;
   const take=stream;stream=null;
   await camera.send('Page.stopScreencast').catch(()=>{});await Promise.all([...writes]);
   const duration=take.frames.length?take.frames.at(-1).at-take.frames[0].at:0;
   report.clips.push({name:take.name,frames:take.frames.length,duration});
   let list='ffconcat version 1.0\n';for(let i=0;i<take.frames.length;i++){const f=take.frames[i];list+='file '+f.key+'\nduration '+Math.max(.001,(take.frames[i+1]?.at??f.at+.042)-f.at).toFixed(6)+'\n'}
   await writeFile(out+'/'+take.name+'/timeline.txt',list);await writeFile(out+'/'+take.name+'/frames.json',JSON.stringify(take));
   console.log('Capture complete',take.name,take.frames.length,duration.toFixed(2));
 };
 async function capture(name,duration){
   await finishRecording();await mkdir(out+'/'+name,{recursive:true});
   stream={name,frames:[],until:Date.now()+duration};await camera.send('Page.startScreencast',{format:'jpeg',quality:86,maxWidth:1280,maxHeight:720,everyNthFrame:2});
 }
 const expire=async()=>{if(stream&&Date.now()>=stream.until)await finishRecording()};
 const perf=async kind=>{
   await finishRecording();await wait(420);
   const before=await snap();
   const dt=await page.evaluate(()=>new Promise(resolve=>{
     const a=[];let prev;function next(t){if(prev!==undefined)a.push(t-prev);prev=t;if(a.length===180)resolve(a);else requestAnimationFrame(next)}requestAnimationFrame(next)
   }));
   const end=await snap(),totalMs=dt.reduce((a,x)=>a+x,0),p95=[...dt].sort((a,b)=>a-b)[Math.ceil(dt.length*.95)-1];
   const samples={kind,intervals:dt.length,meanRate:1000*dt.length/totalMs,p95,peakMs:Math.max(...dt),totalMs,renderFrames:end.frame-before.frame,player:before.position,live:[before.patrol.air.encounter?.active?.length,end.patrol.air.encounter?.active?.length],hp:[before.combat.health,end.combat.health],shots:[before.sandbox.enemyShotsFired,end.sandbox.enemyShotsFired],triangles:[before.renderTriangles,end.renderTriangles],draws:[before.renderCalls,end.renderCalls],dt};
   report.measurements[kind]=samples;const minimum=kind==='idle'?60:35;
   checkpoint(kind+'-fps-and-p95',samples.meanRate>=minimum&&p95<=33.4&&dt.length>=150);
   console.log(kind,'fps',samples.meanRate.toFixed(2),'p95',p95.toFixed(2),'frames',samples.renderFrames,'hp',samples.hp,'shots',samples.shots);
 };
 async function trace(event,s,extra={}){
   const point={utc:new Date().toISOString(),event,frame:s.frame,stage:district(s).stage,act:district(s).act+1,wing:district(s).wave+1,down:observedDefeats.size,active:threatened(s)?.active?.length,queued:threatened(s)?.queued?.length,health:s.combat.health,position:s.position.map(n=>+n.toFixed(2)),...extra};
   await appendFile(out+'/route.jsonl',JSON.stringify(point)+'\n');
   await writeFile(out+'/progress.json',JSON.stringify({event,retired:[...observedDefeats],campaign:district(s),last:report.lastSample,peak:report.peak,checks:report.checks,sound:report.sound,gpuFree:report.minGpuFreeMiB,ramFree:report.minFreeMiB}));
   console.log(event,'act',point.act,point.wing,'retired',point.down,'active',point.active,'health',Math.round(point.health),'at',point.position.join(','),extra.label??'');
 }
 async function steering(tag){
   await finishRecording();await page.mouse.up().catch(()=>{});
   let q=await snap();
   if(!q.patrol.paused)await tap('p');await wait(260);
   q=await stamp('obstacle-'+tag);
   await writeFile(out+'/obstacle.json',JSON.stringify({tag,state:q}));await trace('route-obstacle',q,{label:tag});
   const end=Date.now()+210000;
   while(Date.now()<end){
     let request;
     try{request=JSON.parse(await readFile(out+'/input-'+tag+'.json','utf8'))}catch{}
     if(request&&Array.isArray(request)){
       if((await snap()).patrol.paused)await tap('p');await wait(200);
       for(const x of request.slice(0,20)){
         if(x.look)await aim(x.look);
         if(x.turn)await turn(...x.turn);
         if(x.key)await tap(x.key);
         if(x.hold)await held(x.hold,clamp(x.ms,10,4500));
         if(x.mouse){await page.mouse.move(width/2,height/2);await page.mouse.down();await wait(clamp(x.mouse,10,4500));await page.mouse.up()}
         if(x.wait)await wait(clamp(x.wait,10,4500));
       }
       return await recover();
     }
     await wait(800)
   }
   throw Error('Could not resume ordinary input route at '+tag);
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

 await menu.getByRole('button',{name:/Settings/i}).click();
 const level=page.locator('dialog .dp-level input');
 if(await level.isVisible()){
   await level.press('ArrowLeft');await wait(100);const lower=await snap();await level.press('ArrowRight');await wait(100);
   const restored=await snap();checkpoint('volume-control-saved',Math.abs(lower.soundscapeAudio.volume-.82)<.001&&Math.abs(restored.soundscapeAudio.volume-.83)<.001&&restored.patrol.book.settings.volume===.83);
 }else checkpoint('volume-control-saved',false);
 if(await page.locator('dialog[open]').count())await tap('Escape');await wait(180);
 await trace('title',await snap());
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

 report.surface=await page.evaluate(()=>{const c=document.querySelector('canvas');return [c?.width,c?.height]});
 checkpoint('1080p-medium-native',deployed.quality==='medium'&&deployed.pixelRatio===1&&width===1920&&height===1080&&deployed.assetLoaded&&/RTX 3050/i.test(report.hardware.renderer));
 let s=await snap();
 await trace('deployed',s);
 await page.keyboard.down('g');try{
   await held(['w'],520);await wait(300);await stamp('02-street-guard');
   await perf('intense');
 }finally{await page.keyboard.up('g')}
 s=await recover();await trace('guard',s);
 await tap('m');await wait(140);let silent=await snap();await tap('m');await wait(180);s=await snap();
 checkpoint('mute-restores-web-audio',!silent.soundscapeAudio.enabled&&s.soundscapeAudio.enabled);
 await tap('p');await wait(300);const stopped=await snap();await wait(370);const stopped2=await snap();
 checkpoint('pause-stops-city-and-audio',stopped.patrol.paused&&stopped2.patrol.paused&&stopped.pedestrians.time===stopped2.pedestrians.time&&stopped.traffic.time===stopped2.traffic.time&&stopped2.soundscapeAudio.street.voices===0);
 if(stopped2.patrol.paused)await tap('p');await wait(110);
 await tap('Tab');await wait(220);report.ui.codex=await page.locator('dialog[open]').innerText().catch(()=>'');
 if(await page.locator('dialog[open]').count())await tap('Escape');await wait(130);
 checkpoint('eleven-power-controls',s.sandbox.powerCount===11&&report.ui.codex.length>70);
 const powers=new Set(),framed=new Set(),boosted=new Set();
 const live=s=>s.patrol.air.units.filter(x=>x.hp>0&&threatened(s)?.active?.includes(x.id));
 const byId=(s,id)=>s.patrol.air.units.find(x=>x.id===id&&x.hp>0);
 const nearest=(s,select=()=>true)=>live(s).filter(select).sort((a,b)=>euclid(s.position,center(a))-euclid(s.position,center(b)))[0];
 const hostile=s=>live(s).sort((a,b)=>threatCost(a,s)-threatCost(b,s))[0];
 function threatCost(x,s){
    const dx=x.p[0]-s.position[0],dz=s.position[2]-x.p[2],angle=Math.abs(wrap(Math.atan2(dx,dz)-Math.atan2(s.forward[0],-s.forward[2])));
    return (x.kind==='gunship'?300:0)+euclid(s.position,x.p)*.75+angle*3+x.hp*.018+(observedDefeats.size<3&&!x.grounded?20:0);
 }
 async function engage(s,unit,aimAt){
   const p=aimAt??center(unit);
   const v=p.map((x,i)=>x-s.cameraPosition[i]+(unit.v?.[i]??0)*.09);
   const yaw=Math.atan2(v[0],-v[2]),pitch=clamp(Math.atan2(v[1],Math.hypot(v[0],v[2])),-.97,.79);
   const dx=clamp(wrap(yaw-Math.atan2(s.forward[0],-s.forward[2]))/.0023,-610,610),dy=clamp((Math.asin(clamp(s.forward[1],-1,1))-pitch)/.00215,-425,425);
   if(Math.max(Math.abs(dx),Math.abs(dy))<1.8)return;
   await page.mouse.move(width/2,height/2);await page.mouse.down({button:'right'});
   try{await page.mouse.move(width/2+dx,height/2+dy,{steps:Math.max(1,Math.ceil(Math.abs(dx)/230))})}finally{await page.mouse.up({button:'right'})}
 }
 async function altitude(y){
   let s=await recover();if(!s.flying){await tap('f');await wait(220);s=await snap()}
   for(let j=0;j<9&&s.flying&&Math.abs(s.position[1]-y)>1.1;j++){
     const dy=y-s.position[1],prior=s.position[1];await held([dy>0?'Space':'c'],clamp(Math.abs(dy)*104,145,900));
     await wait(85);s=await snap();if(j>1&&Math.abs(s.position[1]-prior)<.06)break;
   }
   return s;
 }
 async function spell(key,point,ms,pic){
   await recover();await tap(key);await aim(point,3);await page.mouse.move(width/2,height/2);
   const a=await snap();await page.mouse.down();
   let b;
   try{await wait(ms);b=pic?await stamp(pic):await snap()}finally{await page.mouse.up()}
   powers.add(b.sandbox.selected);await wait(460);const t=await snap();
   report.strikes.push({slot:key,point,frame:t.frame,lastCast:t.sandbox.lastCast,position:a.position,aim:b.aimPoint,active:b.sandbox.active,hold:b.sandbox.progress,source:[a.battleReleases,t.battleReleases],road:[a.terrain?.changed,t.terrain?.changed],hp:[a.combat.health,t.combat.health],wave:threatened(a)?.key,held:b.patrol.air.held,stasis:live(b).filter(u=>u.stasis).map(u=>u.id)});
   return t;
 }
 let serial=0;
 async function fight(unit){
    const id=unit.id,kind=unit.kind;let s=await recover(),lost=0,tries=0;
    while(byId(s,id)){
      unit=byId(s,id);
      if(lost>=2||euclid(center(unit),s.position)>36){await flyClose(unit,lost);s=await recover();unit=byId(s,id);if(!unit)break;}
      if(lost>=3){
        await spell('8',center(unit),1450);s=await recover();unit=byId(s,id);if(!unit)break;
      }
      if(lost>=5||tries++>11){
        s=await steering('contact-'+(++serial));lost=tries=0;continue;
      }
      await tap('1');await aim(center(unit),2);s=await snap();unit=byId(s,id);if(!unit)break;
      const startHP=unit.hp;let last=Date.now(),hp=unit.hp;const since=last;
      await page.mouse.move(width/2,height/2);await page.mouse.down();powers.add(1);
      try{
        while(Date.now()-last<1950&&Date.now()-since<15000){
          s=await snap();unit=byId(s,id);
          if(!unit||s.combat.health<=0||district(s).stage==='complete'||s.patrol.paused)break;
          const progress=unit.hp<hp;if(progress){hp=unit.hp;last=Date.now()}
          const beam=s.sandbox?.bolt?.beam;
          if(beam?.cityId===id&&s.sandbox.active){
            const phase=kind==='gunship'?'-'+unit.phaseIndex:'';
            const witness=kind+phase;
            if(!framed.has(witness)){
              framed.add(witness);await stamp('contact-'+witness);last=Date.now();
            }
          }
          const focus=(kind==='gunship'||kind==='tank')&&unit.exposed>.15&&Date.now()-last<680?unit.core:undefined;
          await engage(s,unit,focus);await wait(63);await expire();
        }
      }finally{await page.mouse.up()}
      s=await recover();unit=byId(s,id);
      report.contacts.push({id,kind,wing:threatened(s)?.key,hp:[startHP,unit?.hp??0],pos:s.position,frame:s.frame,tries});
      if(!unit||observedDefeats.has(id))break;
      if(unit.hp>=startHP){
        lost++;if(lost===1){await held([tries%2?'d':'a'],485);s=await snap();if(!s.flying||s.position[1]<2.0)s=await altitude(6.4)}
        else if(lost>=2){await held([lost%2?'a':'d'],670);s=await altitude(lost%2?11:5.2)}
      }else lost=0;
    }
    await trace('combat',s,{label:kind+' '+id});await expire();
    return s;
 }
 const goals=[
  [{kind:'structure',p:[1.121972,10.706929,-33.754734],approach:[2.4,8,-21.6],label:'Museum siege shell'},{kind:'road',p:[3,0,-12.6],label:'Blockade landing strip'}],
  [{kind:'structure',p:[64.9046246,4.35827584,21.166398],approach:[58.9046246,3.0,21.166398],label:'East stronghold / lower support'},{kind:'road',p:[44,0,-13],label:'Eastern reinforcement strip'}],
  [{kind:'structure',p:[-22.2539,1.5923,11.015],approach:[-10.6539,0,9.915],label:'Western command shell'},{kind:'road',p:[-44,0,-13],label:'Western reinforcement strip'}],
  [{kind:'road',p:[3,0,40],label:'Final command landing zone'}]];

 const done=(s,i,g)=>district(s).results.length>i||s.patrol.campaign.objectives.some(x=>x.goal.kind===g.kind&&x.passed);
 async function objective(i,g,attempt){
   let s=await recover();if(done(s,i,g))return s;
   const p=g.p,road=g.kind==='road',a=g.approach??[p[0]+(attempt%2===0?0:7),5.1,p[2]+(attempt%2===0?9.1:3)];
   if(w2(s.position,a)>27)s=await travelFlight(a,{land:false});
   if(s.position[1]<2||w2(s.position,a)>12)s=await altitude(w2(s.position,a)>11?12:a[1]||4);
   for(let j=0;j<9&&w2(s.position,a)>2.6;j++){
      const before=w2(s.position,a);await turn(Math.atan2(a[0]-s.position[0],s.position[2]-a[2]),0);
      await held(['w'],clamp((before-1.8)*100,184,820));await wait(110);s=await recover();
      if(w2(s.position,a)>before-.27&&j>=1)s=await altitude(14+j);
   }
   if(done(s,i,g))return s;
   s=await altitude(Math.max(a[1],3.55));
   const left=i===1?0:1,target=road?p:[p[0]+left*([0,-1.5,2.1,0,2.7,-3.4][attempt%6]),p[1]+([0,.45,1.6,-1,2.2,-.8][attempt%6]),p[2]+(1-left)*[0,-1.6,1.7,0,2.5,-3.2][attempt%6]];
   const slot=road||attempt%2===0?'8':'1';
   s=await spell(slot,target,slot==='8'?1660:2100);
   if(!framed.has(g.kind)){framed.add(g.kind);await stamp('impact-'+g.kind)}
   await wait(720);s=await recover();await trace('objective',s,{label:g.label+' '+attempt,objectives:s.patrol.campaign.objectives,cast:report.strikes.at(-1)});
   return s;
 }
 async function readRoad(goal){
   return page.evaluate(([x,y,z])=>[0,-1.5,1.5,-3,3].flatMap(dx=>[0,-1.5,1.5,-3,3].map(dz=>{const a=window.__doom.terrainSample(x+dx,z+dz);return a?{x:x+dx,z:z+dz,...a}:null})).filter(Boolean),goal.p);
 }
 async function guardAim(unit,ms){
    if(!unit)return;
    await aim(center(unit),2);await page.keyboard.down('g');powers.add(2);
    try{let s=await snap();const before=s.sandbox.enemyShotInterceptions,until=Date.now()+ms;while(Date.now()<until){
      await wait(180);s=await snap();const u=byId(s,unit.id);if(!u||s.combat.health<=0)break;await engage(s,u);
      if(s.sandbox.enemyShotInterceptions>before){if(!framed.has('guard')){framed.add('guard');await stamp('guard-contact')}break}
    }}finally{await page.keyboard.up('g')}
 }
 async function visit(i){
   let s=await recover();const prefix='district-'+(i+1);
   if(district(s).stage==='transit'){
     await trace('transit',s,{label:prefix});await travelFlight(sites[i],{land:false});s=await until(v=>district(v).stage!=='transit'&&live(v).length>0,4000);
     if(district(s).stage==='transit'){
        await travelFlight(sites[i]);s=await until(v=>district(v).stage!=='transit',3000);
        if(district(s).stage==='transit')s=await steering('arrival-'+i);
     }
     await stamp(prefix+'-arrival');
   }
   const attempts={road:0,structure:0};let empty=Date.now(),witnessedWing=-1;
   const prior=observedDefeats.size;
   for(let tick=0;district(s).results.length<=i;tick++){
     await expire();s=await recover();const campaign=district(s);
     if(campaign.results.length>i)break;
     if(campaign.wave!==witnessedWing&&threatened(s)){
       await trace('wing',s,{label:threatened(s).key,units:live(s).map(x=>[x.id,x.kind,x.hp])});witnessedWing=campaign.wave;
       if(i===2&&campaign.wave===0){await page.keyboard.down('g');try{await perf('heavy')}finally{await page.keyboard.up('g')}s=await recover()}
     }
     if(campaign.stage==='break'){
       const g=goals[i].find(g=>!done(s,i,g));
       if(g){
         if(attempts[g.kind]>=6){s=await steering('target-'+i+'-'+g.kind+'-'+(++serial));attempts[g.kind]=0}
         if(!done(s,i,g))s=await objective(i,g,attempts[g.kind]++);
         empty=Date.now();continue;
       }
     }
     const wave=threatened(s);if(!wave||!live(s).length){
       if(Date.now()-empty>18000){s=await steering('arrival-'+i+'-'+(++serial));empty=Date.now()}
       await wait(250);continue;
     }
     empty=Date.now();
     const n=observedDefeats.size-prior;
     if(i===0&&n>=2&&!boosted.has('ascent')){
        boosted.add('ascent');s=await altitude(6.8);await held(['a'],360);await wait(130);s=await recover();
     }
     if(i===0&&n>=3&&!boosted.has('opening')){
        boosted.add('opening');const g=goals[0][1];
        if(!done(s,0,g))s=await objective(i,g,attempts.road++);
        else if(!done(s,0,goals[0][0]))s=await objective(i,goals[0][0],attempts.structure++);
        else {
          const actor=nearest(s,x=>x.grounded);
          if(actor)s=await spell('8',center(actor),1540);
        }
        continue;
     }
     if(i===0&&n>=6&&!boosted.has('bind')){
        boosted.add('bind');
        const machine=nearest(s,x=>x.airborne&&x.kind==='drone');
        if(machine){await aim(center(machine),2);await page.keyboard.down('e');
          try{await wait(1200);const b=await stamp('bind-flight');powers.add(b.sandbox.selected);
              report.bind={held:b.patrol.air.held,active:b.sandbox.active,target:machine.id,live:live(b).filter(u=>u.bound).map(u=>u.id)}
          }finally{await page.keyboard.up('e')}
          await wait(380);s=await recover();
        }
     }
     if(i===1&&!framed.has('tank-approach')&&live(s).some(x=>x.kind==='tank')){
        framed.add('tank-approach');await capture('basilisk',15400);
        const vehicle=nearest(s,x=>x.kind==='tank');await flyClose(vehicle,2);await aim(center(vehicle),3);
        await stamp('tank-approach');await guardAim(nearby(s,vehicle),3200);s=await recover();
        const t=byId(s,vehicle.id);if(t)s=await fight(t);
        continue;
     }
     if(i===1&&n>=4&&!boosted.has('stasis')){
        boosted.add('stasis');const target=nearest(s,x=>x.grounded);if(target){s=await spell('6',center(target),1180,'stasis-street');continue}
     }
     if(i>0&&campaign.wave===1&&n>=12&&n<=15&&!boosted.has('strike'+i)){
        boosted.add('strike'+i);
        const g=goals[i].find(x=>!done(s,i,x));
        if(g){s=await objective(i,g,attempts[g.kind]++);continue}
     }
     const boss=live(s).find(x=>x.kind==='gunship');
     if(boss&&!boosted.has('regent')){
       boosted.add('regent');await aim(center(boss),2);await stamp('regent-arrival');await trace('regent',s);s=await recover();
     }
     if(boss&&live(s).length===1&&!boosted.has('last')){
        boosted.add('last');await capture('regent',29000);await flyClose(boss,2);s=await recover();
        if(byId(s,boss.id))await guardAim(byId(s,boss.id),5170);
        s=await recover();
     }
     if(!report.peak.intercepted&&n===7&&!boosted.has('guard'+i)){
       boosted.add('guard'+i);await guardAim(live(s).find(a=>a.shooting==='player')??nearest(s),4250);s=await recover();
     }
     const next=hostile(s);if(next)s=await fight(next);
   }
   await wait(500);s=await snap();
   const result=district(s).results[i],expected=[20,20,22,22][i];
   const road=await readRoad(goals[i].find(g=>g.kind==='road'));
   const matches=road.filter(t=>Number.isFinite(t.current)&&Number.isFinite(t.original)&&Number.isFinite(t.firstCollisionHeight)&&t.original-t.current>.10&&Math.abs(t.firstCollisionHeight-t.current)<.035);
   report[prefix]={result,road,realGroundMatches:matches.length};
   checkpoint(prefix+'-physical-campaign-result',result?.neutralized===expected&&result.score>0&&result.roadDepth>=.55&&result.roadChanged>=38&&(i===3||result.structure>=8&&result.causal>=2));
   const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('dominion.patrol.v1')||'null'));
   await writeFile(out+'/'+prefix+'-checkpoint.json',JSON.stringify(saved,null,2));
   checkpoint(prefix+'-durable-checkpoint',saved?.campaign?.results?.length===i+1);
   await trace('district-cleared',s,{result,matchingRoad:matches.length});
   if(i<3)await stamp(prefix+'-secure');
   return s;
 }
 const nearby=(s,x)=>byId(s,x.id)??x;
 await capture('continuous-assault',67500);await held(['w'],330);
 for(let i=0;i<4;i++)s=await visit(i);
 s=await stamp('99-campaign-victory');await wait(1600);await finishRecording();
 const results=district(s).results;
 checkpoint('four-district-ending',district(s).stage==='complete'&&results.length===4&&!district(s).onDuty);
 report.endingText=await page.locator('.dp-covenant-result').innerText().catch(()=>'');
 checkpoint('ending-with-rank-and-restart',report.endingText.includes('84')&&await page.locator('.dp-campaign-restart').isVisible());
 const waves=Object.values(report.waves),ids=waves.flatMap(w=>w.ids);const expected=new Set(ids);
 checkpoint('bounded-rolling-waves',waves.length===8&&waves.every(w=>w.ids.length>=10&&w.live<=w.cap&&w.live>=6&&w.reinforcements>=w.ids.length-w.cap));
 checkpoint('all-84-unique-assigned-contacts-downed',expected.size===84&&observedDefeats.size===84&&[...expected].every(id=>observedDefeats.has(id)));
 checkpoint('seven-live-enemy-types',kinds.every(kind=>[...evidence.values()].some(e=>e.kind===kind&&e.defeated)));
 checkpoint('distinct-regent-phases',report.boss.phases.length===3&&report.boss.shots>0);
 checkpoint('authentic-guard-interception',report.peak.intercepted>0);
 checkpoint('walking-and-airborne-casts',[...evidence.values()].some(x=>x.groundFight)&&[...evidence.values()].some(x=>x.airFight)&&report.peak.altitude>12);
 checkpoint('fortification-loss-and-road-collision',results.reduce((n,r)=>n+r.causal,0)>=9&&[1,2,3,4].every(i=>report['district-'+i].realGroundMatches>0));
 checkpoint('evacuation-and-traffic',report.peak.running>=1&&report.peak.runMeters>8&&report.peak.braking>0&&report.peak.evading>0);
 checkpoint('bounded-street-voices',report.peak.voiceCount<=7&&report.sound?.street?.played.crowd>0&&report.sound?.street?.played.steps>0);
 report.sampledPowers=[...powers];
 const btn=page.getByRole('button',{name:'Return to city',exact:true});
 if(await btn.isVisible())await btn.click();else if((await snap()).patrol.paused)await tap('Escape');
 await wait(420);await ground();s=await recover();await turn(0,-.02);await held(['w','Shift'],1150);await wait(1800);
 s=await stamp('100-free-roam');checkpoint('return-to-city',!s.patrol.paused&&district(s).stage==='complete'&&!district(s).onDuty&&s.ready);
 await perf('idle');await trace('return-to-city',await snap());
 checkpoint('third-person-input-only',report.ordinaryThirdPerson);
  checkpoint('nearby-living-city-reacts',report.cityEvidence.hostileShots>0&&report.cityEvidence.pedestrianAlerts>0&&report.cityEvidence.trafficAlerts>0&&report.cityEvidence.panicActors>0&&report.cityEvidence.brakingTraffic>0);
 checkpoint('no-page-errors',report.errors.length===0);
 }catch(e){report.failure=String(e);console.error(e);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.jpg',type:'jpeg',timeout:6000}).catch(()=>{})}
 finally{
   clearInterval(guard);if(stream)await finishRecording().catch(()=>{});
   report.actualUnits=[...globalEvidence.values()];report.nativeDefeats=[...globalDefeats];report.gpuEnd=gpu();
   if(context){const video=page?.video();await context.close().catch(()=>{});if(video)report.video=await video.path().catch(()=>null)}
   await browser?.close().catch(()=>{});
   await writeFile(out+'/report.json',JSON.stringify(report,null,2));
   console.log(JSON.stringify({output:out,checks:report.checks,rolling:report.rolling,cityEvidence:report.cityEvidence,resourceStop:report.resourceStop,video:report.video,failure:report.failure,errorCount:report.errors.length},null,2));
 }
 if(report.failure||report.errors.length||Object.values(report.checks).some(x=>!x))process.exitCode=1;
