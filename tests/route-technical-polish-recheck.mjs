import {writeFile} from 'node:fs/promises';
async function tapMaster(page){
 await page.evaluate(()=>{
  const original=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(dest,...args){
   const result=original.call(this,dest,...args);
   if(dest===this.context.destination&&!window.__techPolishCapture){
    try{
      const context=this.context,stream=context.createMediaStreamDestination(),analyser=context.createAnalyser(),data=new Float32Array(2048);
      analyser.fftSize=2048;original.call(this,stream);original.call(this,analyser);
      const recorder=new MediaRecorder(stream.stream,{mimeType:'audio/webm;codecs=opus'}),chunks=[],trace=[],marks={};let start=0,timer=0;
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      window.__techPolishCapture={
        begin(){start=performance.now();chunks.length=trace.length=0;recorder.start(100);timer=setInterval(()=>{analyser.getFloatTimeDomainData(data);let sum=0,peak=0;for(const x of data){sum+=x*x;peak=Math.max(peak,Math.abs(x))}trace.push({ms:performance.now()-start,rms:Math.sqrt(sum/data.length),peak})},25)},
        mark(name){marks[name]=performance.now()-start},
        finish(){clearInterval(timer);return new Promise(resolve=>{recorder.onstop=async()=>{const bytes=await new Blob(chunks,{type:recorder.mimeType}).arrayBuffer();resolve({bytes:Array.from(new Uint8Array(bytes)),trace,marks})};recorder.stop()})}
      };
    }catch{}
   }return result;
  };
 });
}
export default async function run({page,report,check,snap,stamp,reset,wait,until,tap,choose,aimAt,held,leftBegin,leftEnd,beginCapture,endCapture,gpu,d3,d2,out}){
 const visual=s=>s.worldVFX.technical;
 const budget=await gpu('technical-polish-headroom');
 if(!budget||budget.totalMiB-budget.usedMiB<360||budget.freeRamMb<1700||budget.tempC>82)throw Error('Insufficient capture headroom');
 await tapMaster(page);await tap('w');await wait(140);await reset();
 report.audioTap=await page.evaluate(()=>!!window.__techPolishCapture);
 const mark=name=>page.evaluate(n=>window.__techPolishCapture?.mark(n),name);
 await beginCapture('source-material-pressure-recheck');
 if(report.audioTap)await page.evaluate(()=>window.__techPolishCapture.begin());
 try{
  const start=await snap();
  check('actualSourceBound',start.sandbox.armor.visual.sourceMaterialMatched&&start.sandbox.armor.visual.sharedTexture);
  await aimAt([9,1.25,-14]);await tap('x');await choose(2);await leftBegin();
  const contact=await until(s=>s.sandbox.barrierBlocks>0,5500);await leftEnd();await wait(780);await tap('x');
  const lost=await snap();await tap('v');await aimAt(lost.sandbox.armor.position);
  await held(['w'],450);await aimAt(lost.sandbox.armor.position);await stamp('source-plate-first-person-close');
  await tap('v');await aimAt(lost.sandbox.armor.position);await stamp('source-plate-before-return');
  check('sourcePhysicalLoss',contact.sandbox.barrierBlocks>0&&!lost.sandbox.armorReady&&lost.sandbox.armor.phase!=='attached');
  await choose(0);await leftBegin();await wait(780);await mark('recall-release');await leftEnd();
  await until(s=>s.sandbox.armor.phase==='returning',950);await wait(220);const flight=await stamp('source-plate-homing');
  const dock=await until(s=>s.sandbox.armorReady,3500);await mark('docked');await stamp('source-plate-docked');
  check('sameSourcePlateReturned',lost.sandbox.armor.id===dock.sandbox.armor.id&&dock.sandbox.armor.visual.sharedTexture&&dock.sandbox.armor.docks===1&&dock.sandbox.armor.dockError<.035&&flight.technicalAudio.recallLoop);
  await wait(400);
  // Distant cast in a calm, restored road is a clean actual release-tail audio
  // witness (no movement, no hostile shot, no rendered rubble sound).
  await reset();await aimAt([9,1.25,-14]);await choose('-');await wait(600);await mark('quiet-baseline');
  await wait(300);await leftBegin();await wait(510);await mark('radial-release');await leftEnd();
  const wave=await until(s=>visual(s).radialActive,1000);await stamp('broken-pressure-crest');
  await wait(105);await stamp('turbulent-pressure-decay');
  const after=await until(s=>!visual(s).radialActive,1300);await wait(300);await stamp('pressure-clean');
  check('pressureSameRadiusAndNoDamage',wave.sandbox.lastCast.slot===11&&wave.sandbox.lastCast.radius===visual(wave).radialRadius&&visual(after).radialPeakFront===wave.sandbox.lastCast.radius&&after.sandbox.burstHits===0&&after.destruction.destroyed===0);
  check('noRecallLeak',!after.technicalAudio.recallLoop&&after.technicalAudio.voices===0);
  // Safely retain a few real source socket frames for the servo/wake cue.
  await reset();let s=await snap(),bot=s.sandbox.robotPosition;await aimAt([bot[0],bot[1]+.48,bot[2]-1.12]);await choose(7);await leftBegin();await wait(620);await mark('sentinel-command-release');await leftEnd();
  await until(q=>q.sandbox.awaken>.43,1800);await stamp('sentinel-actual-socket-current');
  const ready=await until(q=>q.sandbox.riseCount===1,2500);await wait(350);
  check('sameReanimatedMachine',ready.sandbox.robotId===s.sandbox.robotId&&ready.sandbox.riseCount===1);
  await reset();
 }finally{
  await leftEnd();
  if(report.audioTap){
   const captured=await page.evaluate(()=>window.__techPolishCapture.finish());
   await writeFile(out+'/source-material-pressure-recheck-original-audio.webm',Buffer.from(captured.bytes));
   delete captured.bytes;await writeFile(out+'/original-audio-meter.json',JSON.stringify(captured,null,2));
   const p=captured.marks['radial-release'],baseline=captured.marks['quiet-baseline'];
   const windows={quiet:captured.trace.filter(q=>q.ms>=baseline&&q.ms<baseline+200),tail:captured.trace.filter(q=>q.ms>=p+110&&q.ms<p+350)};
   const median=a=>{const x=a.map(q=>q.rms).sort((x,y)=>x-y);return x[Math.floor(x.length*.5)]??0};
   report.actualAudio={marks:captured.marks,quietSamples:windows.quiet.length,tailSamples:windows.tail.length,quietRms:median(windows.quiet),tailRms:median(windows.tail)};
   check('realSustainedRadialTail',windows.tail.length>=4&&report.actualAudio.tailRms>Math.max(.00015,report.actualAudio.quietRms*3));
  }
  await endCapture();
 }
}
