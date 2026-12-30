// Focused real-browser beam visual comparison, with normal input only.
// QA_BEAM_BASELINE=1 records the exact first exercise before any FX change.
export default async function run({page,report,tap,held,choose,aimAt,dragLook,until,first,check,snap,stamp,reset,wait,pts,beginCapture,endCapture,beginPerfSpan,endPerfSpan,perf,gpu,rival,leftBegin,leftEnd,d2,d3}){
 const beam=s=>s.sandbox.bolt?.beam;
 const post=[4.34,1.395,-19.026];
 const origin=await pts();const support=origin.find(p=>p.role&&p.center&&d3(p.center,post)<.18);
 if(!support)throw Error('Missing real city shelter post');
 report.target=support.id;
 await aimAt(post);await choose(1);
 await perf('idle',90);
 await leftBegin();const active=await until(s=>beam(s)?.hit,2200);
 await wait(300);const frame=await stamp('ground-beam');
 check('palmLocked',beam(frame)&&d3(beam(frame).start,frame.stance.right.wrist)<.022&&frame.stance.right.alignment>.65);
 check('surfaceHit',beam(active)?.hit&&d3(beam(active).point,post)<.35&&frame.sandbox.bolt.beamHits>=2);
 check('originalPiece',origin.some(p=>p.id===support.id)&& (await pts()).some(p=>p.id===support.id&&p.loose));
 await beginPerfSpan();await wait(1500);await endPerfSpan('beam-uncaptured');
 const hot=await stamp('beam-held');
 check('energyAndHits',hot.combat.energy<frame.combat.energy&&hot.sandbox.bolt.beamHits>frame.sandbox.bolt.beamHits);
 await leftEnd();await wait(650);const after=await stamp('released');
 check('release',!beam(after)&&!after.sandbox.active&&after.stance.slot===0&&after.sandbox.casts===1);
 if(process.env.QA_BEAM_BASELINE==='1')return;
 check('visualPhase',frame.worldVFX.beamSections>0&&frame.worldVFX.beamDraws===3&&frame.worldVFX.beamLight>0&&after.worldVFX.beamDraws===0&&after.worldVFX.beamLight===0);
 await reset();await aimAt([9,1.25,-14]);await tap('x');await choose(1);
 await beginCapture('actual-laser');await leftBegin();
 const target=await until(s=>s.sandbox.bolt.beamActorHits>=3,2200);await stamp('hostile-beam');
 check('actorHit',target.combat.enemyHealth<95&&target.sandbox.bolt.beamActorHits>=3);
 await dragLook(-252,-160);await wait(180);const moved=await snap();await wait(350);const miss=await stamp('swept-beam');
 check('steering',beam(miss)&&d3(beam(target).point,beam(miss).point)>2&&d3(target.forward,miss.forward)>.25);
 check('missNoDamage',beam(miss)&&!beam(miss).actor&&miss.combat.enemyHealth===moved.combat.enemyHealth&&miss.sandbox.bolt.beamActorHits===moved.sandbox.bolt.beamActorHits);
 await leftEnd();await wait(500);await endCapture();
 await reset();await held(['a'],1150);await tap('f');await held(['Space'],1130);await wait(220);await aimAt([7,1.2,-20]);await choose(1);
 await beginCapture('actual-airborne-laser');await leftBegin();await wait(760);const high=await stamp('air');
 await held(['a'],580);const strafed=await stamp('air-moving');await leftEnd();await wait(550);const airOff=await stamp('air-off');await endCapture();
 check('airborne',high.flying&&strafed.flying&&beam(high)&&beam(strafed)&&d3(high.position,strafed.position)>.5);
 check('airPalmLocked',beam(strafed)&&d3(beam(strafed).start,strafed.stance.right.wrist)<.022);
 check('airRelease',!beam(airOff)&&!airOff.sandbox.active);
 check('actualRTX',/WebGPU/.test(first.renderBackend));
 if(process.env.QA_BEAM_OBSERVER==='1'){
   await reset();await aimAt(post);await choose(1);await leftBegin();
   try{
     const live=await until(s=>beam(s)?.hit,1800);
     const {mountObserver}=await import('./laser-observer.mjs');
     await mountObserver(page,beam(live));
     await wait(200);await beginCapture('lateral-observer-laser');await wait(350);
     await stamp('lateral-observer');await wait(290);await endCapture();
     report.observer=await page.evaluate(()=>window.__laserObserverDone());
     check('lateralCameraOnly',report.observer.frames>=2);
   }finally{await leftEnd();}
 }
}
