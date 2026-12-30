import {writeFile} from 'node:fs/promises';
async function armAudio(page){
 await page.evaluate(()=>{
   const old=AudioNode.prototype.connect;
   AudioNode.prototype.connect=function(dest,...args){const result=old.call(this,dest,...args);
      if(dest===this.context.destination&&!window.__energyAudioCapture){
        try{const bus=this.context.createMediaStreamDestination();old.call(this,bus);const rec=new MediaRecorder(bus.stream,{mimeType:'audio/webm;codecs=opus'}),chunks=[];
          rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
          window.__energyAudioCapture={start(){chunks.length=0;rec.start(100)},finish(){return new Promise(resolve=>{
            rec.onstop=async()=>{const bytes=await new Blob(chunks,{type:rec.mimeType}).arrayBuffer();resolve(Array.from(new Uint8Array(bytes)))};
            rec.stop();
          })}};
        }catch{}
      }return result;
   };
 });
}
export default async function run({page,report,check,snap,stamp,reset,wait,until,tap,choose,aimAt,dragLook,leftBegin,leftEnd,beginCapture,endCapture,rival,d3,out}){
 const visual=s=>s.worldVFX.energyChain,audio=s=>s.resourceAudio;
 await armAudio(page);await tap('w');await wait(100);await reset();report.audioTap=await page.evaluate(()=>!!window.__energyAudioCapture);
 const begin=async label=>{await beginCapture(label);if(report.audioTap)await page.evaluate(()=>window.__energyAudioCapture.start());};
 const end=async label=>{if(report.audioTap){const bytes=await page.evaluate(()=>window.__energyAudioCapture.finish());await writeFile(out+'/'+label+'-original-audio.webm',Buffer.from(bytes));}await endCapture()};
 await choose(4);await leftBegin();await wait(300);const empty=await snap();await leftEnd();await wait(250);
 check('emptyNoReserve',empty.sandbox.storedEnergy===0&&empty.sandbox.absorbed===0&&visual(empty).absorbContacts===0&&audio(empty)?.mode===null);
 await reset();await aimAt([9,1.25,-14]);await tap('x');await choose(4);await begin('absorption-and-redirect');
 await leftBegin();const catchHit=await until(s=>s.sandbox.absorbed>0,6000);const converted=await stamp('absorption-contact');
 check('actualConversion',catchHit.sandbox.absorbed>0&&catchHit.sandbox.storedEnergy>=13&&catchHit.combat.health===100&&visual(converted).absorbContacts>=1&&visual(converted).absorbParticles>20&&audio(converted).catches>=1);
 await wait(180);await aimAt(rival(await snap()));await leftEnd();const release=await until(s=>s.sandbox.redirected>=1,1100);await stamp('absorption-redirect');
 check('reserveSpentByRedirect',release.sandbox.storedEnergy===0&&release.sandbox.redirected===1&&visual(release).redirects===1&&audio(release).redirects>=1);
 const redirect=await until(s=>s.sandbox.redirectHits>=1,2500);await stamp('redirect-contact');
 check('redirectRealHit',redirect.sandbox.redirectHits===1&&visual(redirect).redirectHits===1);
 await wait(600);await end('absorption-and-redirect');
 // Known hostile spawn for a deterministic drain, then spend that exact
 // earned reserve on the real mutable street patch without resetting.
 await reset();await aimAt([9,1.25,-14]);await tap('x');await choose(9);await begin('siphon-and-loss');
 await leftBegin();const connected=await until(s=>s.sandbox.drained>0&&s.sandbox.channel,1400);await wait(820);const drain=await stamp('siphon-connected');
 // The actual hostile can fire during a drain (ten reserve units per
 // hostile shot). Compare only the connected interval and account for
 // independently observed hostile shots, not an assumed initial 100.
 const drainDelta=drain.sandbox.drained-connected.sandbox.drained,shotSpend=10*(drain.sandbox.enemyShotsFired-connected.sandbox.enemyShotsFired);
 report.drainBalance={initial:connected.sandbox.rivalEnergy,final:drain.sandbox.rivalEnergy,drainDelta,shotSpend};
 check('resourceConservation',drain.sandbox.drained>5&&Math.abs(drain.sandbox.storedEnergy-drain.sandbox.drained)<1e-5&&Math.abs(connected.sandbox.rivalEnergy-drain.sandbox.rivalEnergy-drainDelta-shotSpend)<.05);
 check('inboundAndPose',visual(drain).siphonActive&&visual(drain).siphonParticles>50&&d3(visual(drain).inboundSource,drain.sandbox.channel)<.05&&d3(visual(drain).inboundReceiver,drain.stance.left.wrist)<.025&&drain.mobility.castProfile==='power-siphon'&&audio(drain).mode==='siphon');
 await dragLook(-215,-70);await wait(190);const lost=await stamp('siphon-lost');await wait(340);const later=await snap();await leftEnd();
 check('immediateAimBreak',!lost.sandbox.active&&!lost.sandbox.channel&&!visual(lost).siphonActive&&audio(lost).mode===null&&later.sandbox.storedEnergy===lost.sandbox.storedEnergy&&later.sandbox.drained===lost.sandbox.drained);
 await end('siphon-and-loss');
 await tap('x');await aimAt([3,.05,-12.6]);await choose(8);await begin('reserve-amplification');
 await leftBegin();await wait(1640);const charging=await stamp('amplified-charge');
 check('actualChargeTelegraph',charging.sandbox.targetHit&&visual(charging).pressureVisible&&visual(charging).chargeParticles>25&&audio(charging).mode==='amplify');
 await leftEnd();await wait(100);const blast=await stamp('amplified-actual-pressure');await wait(300);const after=await stamp('amplified-real-deformation');
 check('spentReserveArea',after.sandbox.boosted>0&&after.sandbox.storedEnergy<lost.sandbox.storedEnergy&&after.sandbox.groundDepth>=.6&&after.sandbox.groundChanged>0&&after.sandbox.lastCast.slot===8);
 check('singleCausalFront',visual(blast).amplifiedHits===1&&visual(blast).amplifiedRadius===after.sandbox.lastCast.radius&&visual(blast).blastParticles>60&&visual(blast).dustCount>12&&audio(blast).amplified>=1);
 await wait(1100);const clean=await stamp('amplified-cleared');await end('reserve-amplification');
 check('cleanRelease',visual(clean).activeSprites===0&&visual(clean).dustCount===0&&!visual(clean).pressureVisible&&audio(clean).mode===null);
 // Short direct controls prove the existing separate precision and guard
 // presentation paths were not accidentally taken over by resource effects.
 await reset();await aimAt([4.34,1.395,-19.026]);await choose(1);
 await leftBegin();await wait(35);await leftEnd();const tapShot=await until(s=>s.worldVFX.boltVisual.heads>0,1000);
 check('tapRegression',tapShot.worldVFX.boltVisual.heads===1&&!tapShot.sandbox.bolt.beam&&visual(tapShot).activeSprites===0);
 await wait(750);await choose(1);await leftBegin();await wait(820);const beam=await snap();
 check('beamRegression',!!beam.sandbox.bolt.beam&&beam.worldVFX.beamFilaments===5&&beam.worldVFX.beamDraws===3&&visual(beam).activeSprites===0);
 await leftEnd();await wait(500);await choose(2);await leftBegin();await wait(360);const guard=await snap();
 check('barrierRegression',guard.worldVFX.barrier&&visual(guard).activeSprites===0&&audio(guard).mode===null);
 await leftEnd();
}
