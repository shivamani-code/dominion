import {writeFile} from 'node:fs/promises';
async function armAudio(page){
 await page.evaluate(()=>{
  const old=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(dest,...args){const result=old.call(this,dest,...args);
   if(dest===this.context.destination&&!window.__technicalAudioCapture){
    try{const bus=this.context.createMediaStreamDestination();old.call(this,bus);const rec=new MediaRecorder(bus.stream,{mimeType:'audio/webm;codecs=opus'}),chunks=[];
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      window.__technicalAudioCapture={start(){chunks.length=0;rec.start(100)},finish(){return new Promise(resolve=>{rec.onstop=async()=>{const bytes=await new Blob(chunks,{type:rec.mimeType}).arrayBuffer();resolve(Array.from(new Uint8Array(bytes)))};rec.stop()})}};
    }catch{}
   }return result;
  }
 });
}
export default async function run({page,report,check,snap,stamp,reset,wait,until,tap,choose,aimAt,dragLook,held,leftBegin,leftEnd,beginCapture,endCapture,perf,gpu,d2,d3,pts,out}){
 const visual=s=>s.worldVFX.technical;
 const details=s=>({sandbox:s.sandbox,technical:visual(s),audio:s.technicalAudio,position:s.position,aimPoint:s.aimPoint,forward:s.forward,stance:s.stance});
 const health=await gpu('technical-capture-headroom');
 if(!health||health.totalMiB-health.usedMiB<360||health.freeRamMb<1700||health.tempC>82)throw Error('Insufficient sustained headroom');
 await armAudio(page);await tap('w');await wait(130);await reset();
 report.audioTap=await page.evaluate(()=>!!window.__technicalAudioCapture);
 const begin=async label=>{await beginCapture(label);if(report.audioTap)await page.evaluate(()=>window.__technicalAudioCapture.start())};
 const end=async label=>{if(report.audioTap){const bytes=await page.evaluate(()=>window.__technicalAudioCapture.finish());await writeFile(out+'/'+label+'-original-audio.webm',Buffer.from(bytes))}await endCapture()};
 const cast=async(k,ms)=>{await choose(k);await leftBegin();await wait(ms);await leftEnd()};
 const run=async(label,fn)=>{await begin(label);try{await fn()}catch(e){(report.technicalExceptions??=[]).push({label,error:String(e)})}finally{await leftEnd();await end(label)}};

 await reset();
 await run('sentinel-revival',async()=>{
   let s=await snap(),bot=s.sandbox.robotPosition;
   // Nearer ordinary approach for readable artwork and source skeleton.
   await aimAt([bot[0],bot[1]+.45,bot[2]-1.12]);
   await held(['w'],880);
   s=await stamp('p07-original-fallen');
   await aimAt([bot[0],bot[1]+.45,bot[2]-1.12]);
   await cast(7,630);
   const ground=await until(s=>s.sandbox.awaken>.055,1000);await stamp('p07-ground-circuit');
   await until(s=>s.sandbox.awaken>.41,1300);const rise=await stamp('p07-socket-rise');
   const ready=await until(s=>s.sandbox.riseCount===1,2500);await stamp('p07-optic-online');
   report.sentinelWitness={ground:details(ground),rise:details(rise),ready:details(ready)};
   check('sameReanimatedMachine',s.sandbox.robotId===ready.sandbox.robotId&&ready.sandbox.allyEnabled&&ready.sandbox.riseCount===1);
   check('actualCircuitSocket',visual(ground).bars>0&&visual(rise).machineSockets>0&&visual(rise).machineSockets<11);
   await aimAt([5,.03,-14]);await cast(7,560);const moved=await until(q=>d3(q.sandbox.robotPosition,bot)>1.2,3200);await stamp('p07-commanded-move');
   const post=(await pts()).find(p=>p.role&&p.center&&d3(p.center,[4.34,1.4,-19.03])<.22);
   if(!post)throw Error('Original shelter post missing');
   await aimAt(post.center);await cast(7,650);
   const hit=await until(s=>s.sandbox.botHits>0,5000);await stamp('p07-command-impact');
   const changed=(await pts()).filter(p=>p.loose);
   report.commandedTarget={id:post.id,center:post.center,hit:details(hit),changed:changed.map(p=>({id:p.id,group:p.connectedGroup})),machinePos:moved.sandbox.robotPosition};
   check('independentMachineMoveAndAttack',d3(moved.sandbox.robotPosition,bot)>1.2&&hit.sandbox.botShots>0&&hit.sandbox.botHits>0&&hit.sandbox.botReleased>0&&changed.some(p=>p.connectedGroup===post.connectedGroup));
 });
 await reset();
 await run('physical-source-armor',async()=>{
   await aimAt([9,1.25,-14]);await tap('x');await choose(2);await leftBegin();
   const intercept=await until(s=>s.sandbox.barrierBlocks>0,5500);await stamp('p00-real-barrier-contact');await leftEnd();await wait(740);await tap('x');
   const lost=await snap();await aimAt(lost.sandbox.armor.position);const ground=await stamp('p00-source-armor-ground');
   check('physicalLossAndSourceMap',intercept.sandbox.barrierBlocks>0&&!ground.sandbox.armorReady&&ground.sandbox.armor.detaches===1&&ground.sandbox.armor.visual.sourceMaterialMatched&&ground.sandbox.armor.visual.sharedTexture);
   await choose(0);await leftBegin();await wait(810);await stamp('p00-recall-signal');await leftEnd();
   const homing=await until(s=>s.sandbox.armor.phase==='returning',1000);await stamp('p00-physical-homing');
   await wait(180);const current=await stamp('p00-moving-trail');
   const docked=await until(s=>s.sandbox.armorReady,3500);await stamp('p00-source-docked');
   report.armorWitness={contact:details(intercept),lost:details(ground),homing:details(homing),current:details(current),docked:details(docked)};
   check('sameFragmentOnlyRestoredAfterDock',homing.sandbox.armor.phase==='returning'&&!homing.sandbox.armorReady&&ground.sandbox.armor.id===docked.sandbox.armor.id&&docked.sandbox.armorReady&&docked.sandbox.armor.docks===1&&docked.sandbox.armor.dockError<.035&&docked.sandbox.armor.travel>1);
   check('movingPhysicalTrail',visual(current).recallTrail>0&&d3(current.sandbox.armor.position,ground.sandbox.armor.position)>.05);
 });
 await reset();
 await run('body-centered-pressure',async()=>{
  const trial=async(label,offset,approach)=>{
   await reset();await aimAt([9,1.25,-14]);await tap('x');await choose('-');
   if(approach){
     // Follow the known authored street rather than injecting position.
     await page.keyboard.down('Shift');await page.keyboard.down('w');
     try{await until(s=>d2(s.position,s.sandbox.robotPosition)<4.05,3400)}
     finally{await page.keyboard.up('w');await page.keyboard.up('Shift')}
   }
   if(offset)await dragLook(220,-18);
   await leftBegin();await wait(475);
   const pre=await snap();await leftEnd();
   const front=await until(s=>visual(s).radialActive,1000);await stamp(label+'-front');
   await wait(110);await stamp(label+'-pressure');
   const post=await until(s=>!visual(s).radialActive,1300);await stamp(label+'-settled');
   const delta=pre.sandbox.robotPosition.map((x,i)=>x-pre.position[i]),angle=Math.abs(Math.acos(Math.max(-1,Math.min(1,(delta[0]*pre.forward[0]+delta[2]*pre.forward[2])/(Math.hypot(delta[0],delta[2])*Math.hypot(pre.forward[0],pre.forward[2]))))));
   const center=front.sandbox.lastCast?.target,radius=front.sandbox.lastCast?.radius,distance=d2(pre.sandbox.robotPosition,pre.position),originError=center?d3(center,[front.position[0],front.position[1]+.88,front.position[2]]):99;
   const final=d2(post.sandbox.robotPosition,post.position),moved=d3(post.sandbox.robotPosition,pre.sandbox.robotPosition);
   report[label]={pre:details(pre),front:details(front),post:details(post),distance,angle,originError,final,radius,moved};
   check(label+'Origin',originError<.18&&visual(front).radialActive&&Math.abs(visual(front).radialRadius-radius)<1e-6&&visual(post).radialPeakFront>=radius-.01);
   if(approach)check(label+'Hit',distance<radius&&front.sandbox.burstHits>0&&moved>.18&&(!offset||angle>.35));
   else check(label+'Negative',distance>4.65&&post.sandbox.burstHits===0&&post.destruction.destroyed===0);
  };
  await trial('p11-near',false,true);
  await trial('p11-offset',true,true);
  await trial('p11-distant',false,false);
 });
 await reset();const restored=await stamp('all-three-reset');check('restore',restored.destruction.destroyed===0&&restored.sandbox.armorReady&&restored.sandbox.allyStatus==='dormant'&&!visual(restored).radialActive);
 check('noExceptions',!(report.technicalExceptions?.length));
}
