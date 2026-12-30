import {writeFile} from 'node:fs/promises';
// Headless QA only: connect the actual game's master output in parallel to
// a MediaStreamDestination. No recorded reference audio, no system volume
// modification and no synthetic audio inserted after the fact.
async function installAudioTap(page){
 return page.evaluate(()=>{
   const original=AudioNode.prototype.connect;
   AudioNode.prototype.connect=function(destination,...args){
     const result=original.call(this,destination,...args);
     if(destination===this.context.destination&&!window.__beamAudioCapture){
       try{
         const tap=this.context.createMediaStreamDestination();
         original.call(this,tap);
         const mimeType=MediaRecorder.isTypeSupported('audio/webm;codecs=opus')?'audio/webm;codecs=opus':'audio/webm';
         const recorder=new MediaRecorder(tap.stream,{mimeType});const chunks=[];
         recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
         window.__beamAudioCapture={
           recorder,begin:()=>{chunks.length=0;recorder.start(100)},
           finish:()=>new Promise((resolve,reject)=>{
             recorder.onstop=async()=>{try{resolve(Array.from(new Uint8Array(await new Blob(chunks,{type:mimeType}).arrayBuffer())))}catch(e){reject(String(e))}};
             recorder.stop();
           })
         };
       }catch(e){window.__beamCaptureError=String(e);}
     }
     return result;
   };
   return true;
 });
}
export default async function run({page,report,check,snap,stamp,reset,wait,until,tap,choose,aimAt,held,leftBegin,leftEnd,beginCapture,endCapture,out,d3}){
 const baseline=process.env.QA_BEAM_BASELINE==='1',beam=s=>s.sandbox.bolt.beam,post=[4.34,1.395,-19.026];
 if(!baseline){
   await installAudioTap(page);await tap('w');await wait(140);await reset();
   report.audioTap=await page.evaluate(()=>!!window.__beamAudioCapture);
   await aimAt(post);await choose(1);await leftBegin();await wait(35);await leftEnd();
   const tapShot=await until(s=>s.worldVFX.boltVisual.heads>0,1000);
   check('tapStillDiscrete',tapShot.worldVFX.boltVisual.heads===1&&!beam(tapShot)&&tapShot.worldVFX.beamDraws===0&&!tapShot.beamAudio?.active);
   const tapHit=await until(s=>s.worldVFX.boltVisual.contacts>0,1000);
   check('tapActualImpact',tapHit.worldVFX.boltVisual.contacts===1&&tapHit.sandbox.bolt.worldHits===1);
   await wait(550);
 }
 await reset();await aimAt([9,1.25,-14]);await tap('x');await choose(1);
 if(!baseline){
   await beginCapture('hostile-beam-actual');if(report.audioTap)await page.evaluate(()=>window.__beamAudioCapture.begin());
 }
 await leftBegin();const hit=await until(s=>s.sandbox.bolt.beamActorHits>=3,2400);await wait(350);const h=await stamp('hostile-held');
 check('actualActor',hit.sandbox.bolt.beamActorHits>=3&&h.combat.enemyHealth<95&&beam(h));
 await leftEnd();await wait(650);const off=await stamp('hostile-released');
 check('beamRelease',!beam(off)&&off.worldVFX.beamDraws===0);
 if(!baseline){
   if(report.audioTap){
     const bytes=await page.evaluate(()=>window.__beamAudioCapture.finish());await writeFile(out+'/hostile-beam-original-audio.webm',Buffer.from(bytes));report.audioBytes=bytes.length;
   }
   await endCapture();
   check('audioSustainContactRelease',h.beamAudio?.active&&h.beamAudio.contacts>=2&&h.beamAudio.gain>0&&h.beamAudio.hitGain>0&&!off.beamAudio?.active&&off.beamAudio?.gain===0);
   check('filamentsAndSparks',h.worldVFX.beamFilaments===5&&h.worldVFX.beamSparkParticles>=120&&h.worldVFX.beamImpactEmitted>40&&h.worldVFX.beamDraws===3);
 }
 await reset();await aimAt(post);await choose(1);if(!baseline)await beginCapture('ground-beam-actual');
 await leftBegin();await wait(1100);const g=await stamp('world-held');
 check('actualWorld',beam(g)?.hit&&g.sandbox.bolt.worldHits>=2&&g.destruction.destroyed>0);
 check('focusedLight',g.worldVFX.beamLight>0&&g.worldVFX.incidentIntensity>0&&g.worldVFX.handLight>0);
 await leftEnd();await wait(500);if(!baseline)await endCapture();
 await reset();await held(['a'],1120);await tap('f');await held(['Space'],1130);await wait(250);await aimAt([7,1.2,-20]);await choose(1);
 if(!baseline){
   await beginCapture('airborne-beam-actual');if(report.audioTap)await page.evaluate(()=>window.__beamAudioCapture.begin());
 }
 await leftBegin();await wait(1070);const a=await stamp('airborne-held');await held(['a'],550);const moving=await stamp('airborne-moving');
 check('airborne',a.flying&&moving.flying&&beam(moving)&&d3(a.position,moving.position)>.50);
 check('palm',d3(beam(moving).start,moving.stance.right.wrist)<.022);
 await leftEnd();await wait(600);const airOff=await stamp('airborne-released');
 check('releaseNoStuck',!beam(airOff)&&airOff.worldVFX.beamDraws===0);
 if(!baseline){
   if(report.audioTap){const bytes=await page.evaluate(()=>window.__beamAudioCapture.finish());await writeFile(out+'/airborne-beam-original-audio.webm',Buffer.from(bytes));report.airAudioBytes=bytes.length;}
   await endCapture();
 }
}
