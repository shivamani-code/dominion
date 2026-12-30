import {writeFile} from 'node:fs/promises';
// Real ordinary-input design review. Never patch game code, call __doom
// trigger/reset/blast, inject transforms/cameras, accelerate simulation, or
// manufacture damage. Diagnostics below merely observe actual user inputs.
async function armAudio(page){
 await page.evaluate(()=>{
  const original=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(dest,...args){const result=original.call(this,dest,...args);
   if(dest===this.context.destination&&!window.__designerAudio){
    try{const bus=this.context.createMediaStreamDestination();original.call(this,bus);const analyser=this.context.createAnalyser();analyser.fftSize=2048;original.call(this,analyser);
      const samples=new Float32Array(2048),rec=new MediaRecorder(bus.stream,{mimeType:'audio/webm;codecs=opus'}),chunks=[],trace=[],marks={};let t0,timer;
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      window.__designerAudio={start(){t0=performance.now();chunks.length=0;rec.start(250);timer=setInterval(()=>{analyser.getFloatTimeDomainData(samples);let sum=0;for(const x of samples)sum+=x*x;trace.push({t:performance.now()-t0,rms:Math.sqrt(sum/samples.length)})},40)},mark(k){marks[k]=performance.now()-t0},finish(){clearInterval(timer);return new Promise(resolve=>{rec.onstop=async()=>{const bytes=await new Blob(chunks,{type:rec.mimeType}).arrayBuffer();resolve({bytes:Array.from(new Uint8Array(bytes)),trace,marks})};rec.stop()})}};
    }catch{}
   }return result;
  };
 });
}
export default async function run({page,report,tap,held,choose,aimAt,dragLook,until,first,check,snap,stamp,reset,wait,beginCapture,endCapture,perf,gpu,leftBegin,leftEnd,beginPerfSpan,endPerfSpan,time,d2,d3,pts,out}){
 const stages=[],checkpoints=[],observed=new Set(),verified=new Set();
 const ui=()=>page.evaluate(()=>({title:document.title,hud:document.querySelector('.doom-hud')?.innerText?.slice(0,1500),
  dialog:[...document.querySelectorAll('dialog')].filter(d=>d.open).map(d=>d.innerText.slice(0,1700))}));
 let t0=0,lastTraffic,peak=0,recording=false;
 const elapsed=()=>time()-t0;
 const relevant=s=>({position:s.position,flying:s.flying,grounded:s.grounded,aimPoint:s.aimPoint,
    forward:s.forward,combat:s.combat,sandbox:s.sandbox,world:s.worldState,mobility:s.mobility,
    destruction:{destroyed:s.destruction.destroyed,active:s.destruction.active,city:s.destruction.cityBuildings,capturedIds:s.destruction.capturedIds,
      contactEvents:s.destruction.contactEvents},worldVFX:s.worldVFX,beamAudio:s.beamAudio,
    technicalAudio:s.technicalAudio,manipulationAudio:s.manipulationAudio,resourceAudio:s.resourceAudio,
    traffic:s.traffic,cityNight:s.cityNight,cityFinish:s.cityFinish,renderBackend:s.renderBackend,renderTriangles:s.renderTriangles,renderCalls:s.renderCalls});
 const mark=async(label)=>{
   const s=await stamp(label);peak=Math.max(peak,s.destruction.active??0,s.destruction.cityBuildings?.solverBodies??0);
   if(s.traffic)lastTraffic=s.traffic;checkpoints.push({label,tMs:elapsed(),observed:relevant(s)});return s;
 };
 const stage=async(name,fn,deadline=84000)=>{
   if(elapsed()>deadline){stages.push({name,skipped:true,reason:'continuous time budget'});return}
   const begin=elapsed();
   try{await fn();stages.push({name,ms:elapsed()-begin})}
   catch(e){stages.push({name,ms:elapsed()-begin,error:String(e)});try{await leftEnd()}catch{}}
 };
 const audioMark=label=>page.evaluate(k=>window.__designerAudio?.mark(k),label);
 const select=async k=>{await choose(k);observed.add(k==='-'?11:k===0?10:Number(k));};
 const loose=async()=>page.evaluate(()=>(window.__doom.targets()??[]).filter(t=>t.loose).map(t=>({id:t.id,cityId:t.cityId,connectedGroup:t.connectedGroup,cause:t.cause,position:t.position??t.center,center:t.center,mode:t.worldFieldLastMode,velocity:t.velocity})));
 const perform=async(k,point,ms,post=350)=>{
   await select(k);const aim=point?await aimAt(point):await snap();
   const before=(await snap()).sandbox.casts;
   await leftBegin();await wait(ms);const held=await snap();
   await audioMark('release-'+k+'-'+Math.round(elapsed()));await leftEnd();await wait(post);
   const after=await snap();report.powerTests.push({slot:k,aimWanted:point,actualAim:aim.aimPoint,hold:ms,before,after:after.sandbox.lastCast});
   return {held,after};
 };
 const moveToward=async(target)=>{
   for(let i=0;i<7&&elapsed()<72000;i++){
     const s=await snap(),distance=d2(s.position,target);
     if(distance<2.8)return s;
     const yaw=Math.atan2(s.forward[0],-s.forward[2]),want=Math.atan2(target[0]-s.position[0],s.position[2]-target[2]);
     await dragLook(Math.atan2(Math.sin(want-yaw),Math.cos(want-yaw))/.0023,Math.asin(s.forward[1])/.00215);
     // Ordinary cruise follows the previous tested open high corridor.
     await held(['w'],Math.max(170,Math.min(1750,(distance-1.4)*102)));await wait(150);
   }
   return snap();
 };
 const robotAim=s=>{const p=s.sandbox.enemyPosition??s.sandbox.robotPosition;return [p[0],p[1]+1.14,p[2]]};
 report.reference={cinderglass:'User recording: G01 00:19 bank; G05 01:13 wrist; G06 02:24 real surface/world light; G09 03:37 facade light; G12 04:56 collapse; G13 05:48 barrier; G15 06:50/G14 07:10 street population',smallMagic:'User 259.03s gameplay: walk/dash/camera, continuous real materials and shared rubble, persistent field damage and world restoration'};
 report.firstView=await ui();
 check('allElevenSlotsExposed',first.sandbox.powerCount===11);
 check('shellsAndRepairsLoaded',(first.destruction.cityBuildings?.eligible??0)>=5461&&(first.environmentStats?.buildingRepair?.restoredFacadePanels??0)===157&&(first.environmentStats?.buildingRepair?.restoredRoofTiles??0)===110);
 check('actualEveningCityAndTraffic',first.cityNight?.time==='evening'&&first.traffic?.vehicles>0&&first.traffic.visibleHeadLamps>0);
 await armAudio(page);await tap('w');await wait(140);await reset();
 report.audioTap=await page.evaluate(()=>!!window.__designerAudio);
 await perf('designer-uncaptured-idle',150);
 const headroom=await gpu('designer-capture-headroom');
 if(!headroom||headroom.totalMiB-headroom.usedMiB<360||headroom.freeRamMb<1700||headroom.tempC>82)throw Error('Unsafe sustained recording headroom');
 const streetPost=[4.34,1.395,-19.026],facade=[-1.22,5.95,56.4];
 let trafficStart,realStreetLoose=[],cityBefore,cityAfter;
 await beginCapture('designer-continuous-play');recording=true;t0=time();
 if(report.audioTap)await page.evaluate(()=>window.__designerAudio.start());
 try{
  const start=await mark('d01-evening-first-view');trafficStart=start.traffic;
  await stage('codex + identity',async()=>{
    await tap('Tab');await wait(520);report.book=await ui();await mark('d02-power-codex');
    check('codexAccessible',report.book.dialog.some(d=>/Mystic Bind|Power Siphon|Sentinel Command/i.test(d)));
    await tap('Tab');await wait(200);if((await ui()).dialog.length)await tap('p');
  });
  await stage('walk, dash & traffic',async()=>{
    const a=await snap();await held(['w'],700);await held(['d'],500);
    const walk=await mark('d03-ordinary-street-movement');await tap('Space');await wait(150);const jump=await snap();
    await until(s=>s.grounded,1300);await page.keyboard.down('a');try{await tap('Shift');await wait(330)}finally{await page.keyboard.up('a')}
    await wait(340);const rest=await mark('d04-dash-and-traffic');
    check('streetMovement',d2(a.position,walk.position)>.7&&walk.grounded);
    check('jumpAndDash',jump.position[1]>walk.position[1]+.18&&rest.mobility.dashCount>a.mobility.dashCount);
    const witnesses=(rest.traffic?.agents??[]).filter(x=>trafficStart?.agents?.some(y=>x.id===y.id&&d2(x.position,y.position)>1&&x.travel>y.travel));
    report.trafficWitness=witnesses.map(x=>({id:x.id,position:x.position,speed:x.speed,travel:x.travel,reason:x.reason}));
    check('realMovingCityCars',witnesses.length>=2&&rest.traffic.totalDistance>trafficStart.totalDistance);
  });
  // Real optional opponent, from the authored spawn. Brake in place before
  // actual hostile interception; no fabricated attack or controller mutation.
  await stage('shield actual hostile shot',async()=>{
    await aimAt(robotAim(await snap()));await tap('x');await select(2);await leftBegin();await wait(320);
    await mark('d05-barrier-shell');const guarded=await until(s=>s.sandbox.barrierBlocks>0,4300);
    await mark('d06-barrier-impact');await leftEnd();await wait(240);
    const good=guarded.sandbox.barrierBlocks>0&&guarded.combat.health>=98;check('guardContact',good);if(good)verified.add(2);
  });
  await stage('same physical bracer recall',async()=>{
    const lost=await snap();if(lost.sandbox.armorReady){stages.push({name:'armor recall',skipped:true,reason:'guard did not detach'});return}
    await perform(0,null,760,140);await mark('d07-source-armor-homing');
    const dock=await until(s=>s.sandbox.armorReady,2100);
    const ok=dock.sandbox.armorReady&&dock.sandbox.armor.id===lost.sandbox.armor.id&&dock.sandbox.armor.dockError<.035&&dock.sandbox.armor.visual.sharedTexture;
    check('actualSourceBracerReturn',ok);if(ok)verified.add(10);
  },28000);
  await stage('actual resource siphon',async()=>{
    const a=await snap();if(!a.sandbox.opponentEnabled||a.combat.enemyHealth<=0)return;
    await select(9);await aimAt(robotAim(a));await leftBegin();await wait(760);const dr=await mark('d08-live-siphon');
    await dragLook(-190,-40);await wait(150);const broke=await snap();await leftEnd();await wait(130);
    const ok=dr.sandbox.drained>a.sandbox.drained&&dr.sandbox.storedEnergy>a.sandbox.storedEnergy&&!broke.sandbox.channel;
    check('actualSiphonAndCut',ok);if(ok)verified.add(9);
  },33000);
  await stage('ghost / actual hostile path',async()=>{
    const a=await snap();
    if(!a.sandbox.opponentEnabled)await tap('x');
    await perform(5,robotAim(await snap()),650,180);
    await mark('d09-apparition-cast');await wait(1040);const hit=await mark('d10-apparition-travel-impact');
    const ok=hit.sandbox.shadeHits>a.sandbox.shadeHits||(hit.sandbox.restraint?.acquired??0)>0||hit.combat.enemyHealth<a.combat.enemyHealth;
    check('realApparitionContact',ok);if(ok)verified.add(5);
    if(hit.sandbox.opponentEnabled)await tap('x');
  },42000);
  await stage('distinct tap and sustained active beam, original source impact',async()=>{
    const before=await snap(),beforeLoose=new Set((await loose()).map(t=>t.id));
    // Distinct quick tap then same power held past charge threshold at visible
    // original shelter. Actual game physics creates any source rubble.
    await select(1);await aimAt(streetPost);await leftBegin();await wait(67);await audioMark('tap-bolt-up');await leftEnd();
    const shot=await until(s=>s.sandbox.bolt?.released>before.sandbox.bolt?.released||s.worldVFX.boltVisual?.heads>0,850);
    await wait(300);await select(1);await aimAt(streetPost);await leftBegin();await wait(820);
    const beam=await mark('d11-held-beam-street');await audioMark('beam-up');await leftEnd();await wait(570);
    let post=await mark('d12-beam-source-contact');realStreetLoose=(await loose()).filter(t=>!beforeLoose.has(t.id));
    if(!realStreetLoose.length&&elapsed()<56000){await perform(1,[6.7,1.4,-19.35],510,530);post=await snap();realStreetLoose=(await loose()).filter(t=>!beforeLoose.has(t.id))}
    const ok=post.sandbox.casts>before.sandbox.casts&&!!beam.sandbox.bolt?.beam&&!post.sandbox.bolt?.beam&&beam.beamAudio?.active;
    check('tapAndBeamDistinctAudio',ok);if(ok)verified.add(1);
    check('realStreetSourceDebris',realStreetLoose.length>0);report.streetBolt={tap:shot.worldVFX.boltVisual,beamVisual:beam.worldVFX.beamFilaments,beamAudio:beam.beamAudio,released:realStreetLoose.map(t=>({id:t.id,cause:t.cause}))};
  },49000);
  await stage('reuse actual released objects',async()=>{
    const available=await loose(),ids=new Set(realStreetLoose.map(t=>t.id)),s=await snap();
    const pick=available.filter(t=>ids.has(t.id)).sort((a,b)=>d3(a.position,s.position)-d3(b.position,s.position))[0];
    if(!pick){check('samePhysicalRubbleReused',false);return}
    await select(3);await aimAt(pick.position);await leftBegin();await wait(1320);
    const a=await mark('d13-bind-existing-rubble');const caught=a.destruction.capturedIds.filter(id=>ids.has(id));
    await dragLook(48,-22);await wait(220);await leftEnd();await wait(400);
    const post=await mark('d14-real-rubble-throw');const after=(await loose()).filter(t=>caught.includes(t.id));
    report.bindWitness={original:realStreetLoose.map(p=>p.id),caught,after};
    const ok=caught.length>0&&after.some(t=>['throw','repel'].includes(t.mode));check('samePhysicalRubbleReused',ok);if(ok)verified.add(3);
  },56000);
  await stage('city skyline, actual flight controller/cloak',async()=>{
    await tap('f');await wait(650);await page.keyboard.down('Space');
    try{await until(s=>s.position[1]>=41,5200)}finally{await page.keyboard.up('Space')}
    await wait(280);const high=await mark('d15-evening-skyline-from-player');
    const p=await moveToward([6,41,44]);await wait(380);
    const cruise=await mark('d16-flight-cruise');report.flightWitness={height:high.position[1],route:p.position,arrivalError:d2(p.position,[6,41,44]),cloak:p.mobility.cloak};
    check('flightSkylineAndCloak',high.flying&&high.position[1]>20&&p.flying&&d2(high.position,p.position)>8&&cruise.mobility.cloak?.controlledLinks===16&&!cruise.mobility.flightCamera?.lensInside);
    await page.keyboard.down('c');try{await until(s=>s.position[1]<9.2,3600)}finally{await page.keyboard.up('c')}
    await wait(260);const near=await mark('d17-flight-down-street');report.routes.push({target:[6,9,44],actual:near.position});
  },62000);
  await stage('actual city facade impact',async()=>{
    cityBefore=await snap();
    if(!cityBefore.flying||d2(cityBefore.position,[6,0,44])>8||cityBefore.position[1]>14){stages.push({name:'facade reach',skipped:true,reason:'flight route not at verified clear corridor'});return}
    await select(1);await aimAt(facade);await leftBegin();await wait(990);await mark('d18-building-beam');await leftEnd();await wait(580);
    let a=await snap();
    if((a.destruction.cityBuildings?.direct??0)<=(cityBefore.destruction.cityBuildings?.direct??0)&&elapsed()<77500){await perform(8,facade,1180,590);a=await snap();if(a.sandbox.lastCast?.slot===8&&a.sandbox.lastCast?.released>0)verified.add(8)}
    cityAfter=await mark('d19-city-material-aftermath');
    const fresh=(await loose()).filter(t=>!!t.cityId);
    check('realCityFacadeRelease',cityAfter.destruction.cityBuildings.direct>cityBefore.destruction.cityBuildings.direct&&fresh.length>0);
    report.cityImpact={before:cityBefore.destruction.cityBuildings,after:cityAfter.destruction.cityBuildings,released:fresh.map(t=>({id:t.id,group:t.connectedGroup,cause:t.cause,position:t.position}))};
  },73000);
  await stage('actual landing and restoration',async()=>{
    if((await snap()).flying){
      await page.keyboard.down('c');try{await until(s=>s.grounded&&!s.flying,2000)}finally{await page.keyboard.up('c')}
      if((await snap()).flying){await tap('f');await until(s=>s.grounded&&!s.flying,1600)}
      const a=await mark('d20-player-landing');check('realLanding',a.grounded&&!a.flying);
    }
    // Preserve the final aftermath in the clip before T returns the real city.
    await wait(300);const clean=await reset();await mark('d21-real-restored-city');
    check('globalReset',clean.destruction.destroyed===0&&clean.destruction.cityBuildings.solverBodies===0&&!clean.sandbox.active&&clean.traffic?.vehicles===trafficStart?.vehicles);
  },88000);
  // If route was short, demonstrate actual world traversal and observation,
  // not time stretch/fake edits. Add optional one real machine wake if time.
  await stage('optional independent Sentinel wake',async()=>{
    if(elapsed()>52000)return;
    const s=await snap(),bot=s.sandbox.robotPosition;await perform(7,[bot[0],bot[1]+.48,bot[2]-1.12],640,220);
    await mark('d22-sentinel-current');const rise=await until(q=>q.sandbox.riseCount===1,1900);
    const ok=rise.sandbox.robotId===s.sandbox.robotId&&rise.sandbox.riseCount===1;check('sentinelActualWake',ok);if(ok)verified.add(7);
    await reset();
  },52000);
  // Maintain ordinary continuous gameplay until >=60s if enough safe
  // headroom. Walk, stop, orbit/observe newly restored living world.
  while(elapsed()<60000){
    await dragLook(40,4);await held(['w'],Math.min(1350,Math.max(160,60000-elapsed())));
    if(elapsed()<60000)await wait(Math.min(850,60000-elapsed()));
  }
  await mark('d23-living-city-final');
 }finally{
  await leftEnd();report.continuousActionMs=elapsed();
  if(report.audioTap){try{
    const captured=await page.evaluate(()=>window.__designerAudio.finish());await writeFile(out+'/designer-continuous-play-original-audio.webm',Buffer.from(captured.bytes));
    delete captured.bytes;writeFile(out+'/original-audio-meter.json',JSON.stringify(captured,null,2)).catch(()=>{});
    report.audioWitness={samples:captured.trace.length,positiveSamples:captured.trace.filter(t=>t.rms>.00015).length,marks:captured.marks};
  }catch(e){report.audioCaptureFailure=String(e)}}
  if(recording){await endCapture();recording=false}
 }
 report.designerCheckpoints=checkpoints;report.designerStages=stages;report.observedSlots=[...observed].sort((a,b)=>a-b);
 report.verifiedMechanicSlots=[...verified].sort((a,b)=>a-b);report.unobservedSlots=[1,2,3,4,5,6,7,8,9,10,11].filter(n=>!observed.has(n));
 report.peakActiveDiagnosed=peak;report.lastTraffic=lastTraffic;
 check('continuous60to90s',report.continuousActionMs>=60000&&report.continuousActionMs<=92000);
 // No compositor screencast or screenshots during this separate timing span.
 try{
   await reset();await select(1);await aimAt(streetPost);await beginPerfSpan();
   await leftBegin();await wait(1450);await leftEnd();await wait(1550);
   await endPerfSpan('designer-uncaptured-actual-attack');await gpu('designer-uncaptured-actual-attack');
 }finally{await leftEnd();await reset()}
}
