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
const out='docs/qa-town10-world/iron-focus-'+label;
const width=Number(process.env.REBUILD_CONTINUOUS_WIDTH||1920),height=Number(process.env.REBUILD_CONTINUOUS_HEIGHT||1080);
const minRam=Number(process.env.REBUILD_CONTINUOUS_RAM_MIB||3800);
const explicitNative=process.env.REBUILD_CONTINUOUS_NATIVE==='1';
const measureOnly=process.env.IRON_TEST_BRANCH==='0'&&process.env.IRON_PROFILE==='0';
const laneCheck=measureOnly&&['lane-check','lane-check-control'].includes(process.env.REBUILD_CONTINUOUS_LABEL);
const gpuAtBoundary=()=>{try{return execFileSync('nvidia-smi',['--query-gpu=utilization.gpu,power.draw,temperature.gpu,clocks.sm,memory.free','--format=csv,noheader'],{windowsHide:true,encoding:'utf8',timeout:2500}).trim()}catch{return null}};
const wallDeadline=Date.now()+1800000;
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
 const originFolder='docs/qa-town10-world/iron-final-caba7b79b491';
 const checkpointFile=originFolder+'/district-2-checkpoint.json';
 const exact=await readFile(checkpointFile,'utf8');
 if(JSON.parse(exact).campaign.results.length!==2)throw Error('No real second-district checkpoint');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--mute-audio','--no-first-run','--disable-background-networking']});
 context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,storageState:{cookies:[],origins:[{origin:url.origin,localStorage:[{name:'dominion.patrol.v1',value:exact}]}]}});
 report.savedFrom=checkpointFile;page=await context.newPage();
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
   samples.traffic=[before.traffic.visibility,end.traffic.visibility];
   samples.casting=[before.sandbox.active,end.sandbox.active];
   samples.actorHits=[before.sandbox.bolt.actorHits,end.sandbox.bolt.actorHits];
   samples.hitId=[before.sandbox.bolt.beam?.cityId,end.sandbox.bolt.beam?.cityId];
   samples.strictLimit=p95<=33.4;
   if(laneCheck){samples.gpu=gpuAtBoundary();console.log(kind,'end of sample',samples.gpu)}
   if(measureOnly){
     if(kind==='idle')checkpoint('quiet-grounded',before.grounded&&end.grounded&&!before.flying&&!end.flying&&samples.hp[0]===samples.hp[1]&&samples.shots[0]===samples.shots[1]&&!samples.live.some(Boolean));
     if(process.env.REBUILD_CONTINUOUS_LABEL!=='lane-check-control')checkpoint(kind+'-geometry-trim',samples.traffic.every(t=>t?.active&&t.checked===35&&t.skippedTriangles>0));
     if(kind==='channel')checkpoint('channel-active',samples.casting[0]);
   }
   report.measurements[kind]=samples;const minimum=kind==='idle'?60:35;
   checkpoint(kind+'-fps-and-p95',samples.meanRate>=minimum&&p95<=33.4&&dt.length>=150);
   console.log(kind,'fps',samples.meanRate.toFixed(2),'p95',p95.toFixed(2),'frames',samples.renderFrames,'hp',samples.hp,'shots',samples.shots);
 };
 async function altitude(y){
   let s=await recover();if(!s.flying){await tap('f');await wait(220);s=await snap()}
   for(let j=0;j<9&&s.flying&&Math.abs(s.position[1]-y)>1.1;j++){
     const dy=y-s.position[1],prior=s.position[1];await held([dy>0?'Space':'c'],clamp(Math.abs(dy)*104,145,900));
     await wait(85);s=await snap();if(j>1&&Math.abs(s.position[1]-prior)<.06)break;
   }
   return s;
 }

 const reference=JSON.parse(await readFile(originFolder+'/report.json','utf8'));
 async function arrival(){
   await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:85000});
   await page.waitForFunction(()=>!!window.__doom?.snapshot?.().ready,null,{timeout:120000,polling:300});
   const entry=page.locator('.dominion-entry .de-start');
   await entry.waitFor({timeout:9000,state:'visible'});report.entryLabel=await entry.innerText();
   await entry.click();let s=await until(v=>v?.patrol?.book?.campaign?.act===2&&!v.patrol.paused);
   if(s.patrol.book.campaign.act!==2||!s.patrol.book.campaign.onDuty)throw Error('Continue did not preserve both genuine checkpoints');
   if(await page.evaluate(()=>!!document.pointerLockElement)){await tap('k');await wait(170)}
   console.log('Resume',report.entryLabel,'act',district(s).act+1,'quality',s.quality);
   return s;
 }
 function tell(name,s){console.log(name,'hp',s.combat.health,'fly',s.flying,'pos',s.position.map(x=>x.toFixed(1)).join(','),'live',s.patrol.air.encounter?.active.length??0)}
 async function reach(target,h){
   let s=await snap();
   if(w2(s.position,target)>23)s=await travelFlight(target,{land:false});
   for(let j=0;j<8;j++){
     const d=w2(s.position,target);if(d<.73)break;
     await turn(Math.atan2(target[0]-s.position[0],s.position[2]-target[2]),0);await held(['w'],clamp((d-1.45)*90,95,560));await wait(305);s=await recover();
     if(d-w2(s.position,target)<.05&&j>3)break;
   }
   s=await altitude(h);await wait(260);return recover();
 }
 async function profile(name){
   await camera.send('Profiler.enable');await camera.send('Profiler.setSamplingInterval',{interval:640});
   const before=await snap();await camera.send('Profiler.start');await wait(4050);
   const {profile}=await camera.send('Profiler.stop');await camera.send('Profiler.disable');const after=await snap();
   await writeFile(out+'/'+name+'.cpuprofile',JSON.stringify(profile));
   console.log('profile',name,after.frame-before.frame,'frames',before.combat.health,after.combat.health);
 }
 let s=await arrival();
 const east=reference.states['tank-approach'],west=reference.states['district-3-arrival'];
 if(process.env.IRON_TEST_BRANCH==='1'){
   s=await reach(east.position,east.position[1]);await turn(Math.atan2(east.forward[0],-east.forward[2]),Math.asin(east.forward[1]));
   await wait(600);s=await stamp('east-view');tell('branch',s);
   report.east={previous:east.position,reached:s.position,offset:euclid(s.position,east.position),camera:s.cameraPosition,forward:s.forward};
   report.culling=report.states['east-view'].townRender;report.batches=report.states['east-view'].packets;
   checkpoint('east-reached',report.east.offset<1.55&&s.flying);
   checkpoint('camera-cone-compiled',report.culling?.cover?.compiled>0);
   checkpoint('visible-city-loaded',s.assetLoaded&&report.culling?.supported&&report.culling?.rendered>0&&report.culling?.culled>0);
   console.log('visibility',JSON.stringify(report.culling),JSON.stringify(report.batches));
 }
 // The museum start still has an armed patrol. Use the completed East
 // district for an actual grounded idle sample. No recording or screenshots.
 if(measureOnly){
   // Step clear of the canopy on the road before descending.
   s=laneCheck?await reach([55,.6,-7.25],.6):await reach(east.position,east.position[1]);s=await ground();
   await turn(0,-.02);await wait(1350);s=await snap();
 }else{s=await recover();await turn(0,-.02);s=await reach([2.5,0,-8.5],.8);s=await ground();await turn(0,-.02);await wait(1000);}
 tell('at-rest',s);await perf('idle');if(process.env.IRON_PROFILE==='1')await profile('idle');
 s=await reach(west.position,west.position[1]);await turn(Math.atan2(west.forward[0],-west.forward[2]),Math.asin(west.forward[1]));s=await recover();tell('west',s);
 if(!s.patrol.air.encounter)throw Error('Did not trigger west siege');
 await page.keyboard.down('g');
 try{await perf('heavy');if(process.env.IRON_PROFILE==='1')await profile('heavy')}finally{await page.keyboard.up('g')}
 s=await recover();report.west={position:s.position,forward:s.forward,units:s.patrol.air.encounter.active,city:s.cityReaction,draws:s.renderCalls,triangles:s.renderTriangles,source:s.battleReleases,activeBuildings:s.terrain?.changed};
 checkpoint('8-real-contacts',s.patrol.air.encounter.active.length===8&&s.patrol.air.encounter.defeated.length===0);
 if(process.env.IRON_PROFILE!=='1'){
   const live=s.patrol.air.units.filter(u=>u.hp>0&&s.patrol.air.encounter?.active.includes(u.id));
   const first=(measureOnly&&live.find(u=>u.kind==='mech'))||s.patrol.air.units.filter(u=>u.hp>0).sort((a,b)=>euclid(a.p,s.position)-euclid(b.p,s.position))[0];
   if(first){await tap('1');await aim(center(first),measureOnly?4:2);await page.mouse.move(width/2,height/2);await page.mouse.down();
     try{if(measureOnly){await wait(220);const current=(await snap()).patrol.air.units.find(u=>u.id===first.id&&u.hp>0);if(current)await aim(center(current),2)}await perf('channel')}finally{await page.mouse.up()}
     s=await recover();report.after={position:s.position,actorHits:s.sandbox.bolt.actorHits,releases:s.battleReleases,queue:s.patrol.air.encounter.queued.length,retired:s.patrol.air.retired};
   }
 }
 if(process.env.REBUILD_CONTINUOUS_LABEL==='lane-check'&&report.measurements.heavy?.meanRate<30){
   await page.keyboard.down('g');try{await profile('heavy')}finally{await page.keyboard.up('g')}
 }
 checkpoint('no-shader-failures',!report.warnings.some(x=>x.startsWith('error:')||/shader error/i.test(x)));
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
