// Narrow acceptance recheck after cue separation; observer camera does not
// change simulation, shot direction, pose, physics or collision.
export default async function run({page,report,check,stamp,reset,wait,until,choose,aimAt,leftBegin,leftEnd,beginCapture,endCapture,d3}){
 const bolt=s=>s.worldVFX.boltVisual,beam=s=>s.sandbox.bolt.beam,post=[4.34,1.395,-19.026];
 await reset();await aimAt(post);await choose(1);
 await leftBegin();await wait(800);const held=await stamp('held-beam-clean');
 check('holdStillBeam',beam(held)&&held.worldVFX.beamDraws===3&&held.worldVFX.beamPlasmaParticles>50&&bolt(held).heads===0&&bolt(held).muzzles===0&&bolt(held).sprites===0);
 check('holdDamage',held.sandbox.bolt.beamHits>=2);
 await leftEnd();await wait(700);const off=await stamp('hold-cleared');
 check('holdRelease',!beam(off)&&!off.sandbox.active&&off.worldVFX.beamDraws===0&&bolt(off).sprites===0);
 await reset();await aimAt(post);await choose(1);await beginCapture('tap-player-view');
 await leftBegin();await wait(36);await leftEnd();const start=await until(s=>bolt(s).heads>0,1000);
 check('tapStillProjectile',bolt(start).heads===1&&bolt(start).muzzles===1&&!beam(start));
 const hit=await until(s=>bolt(s).contacts>0,1000);report.tapContact=hit;
 check('tapImpact',hit.sandbox.bolt.worldHits===1&&bolt(hit).contacts===1&&bolt(hit).sparks>15);
 await wait(580);const clean=await stamp('tap-player-cleared');check('tapCleared',bolt(clean).heads===0&&bolt(clean).sprites===0);
 await endCapture();
 await reset();const aimed=await aimAt(post);await choose(1);
 // Camera-only diagnostic side angle, constructed using actual wrist/target.
 const {mountObserver}=await import('./laser-observer.mjs');
 await mountObserver(page,{start:aimed.stance.right.wrist,point:post});
 await wait(120);await beginCapture('tap-lateral-observer');await leftBegin();await wait(35);await leftEnd();
 const live=await until(s=>bolt(s).heads>0&&bolt(s).wake>8,600);report.observerShot=live;
 await stamp('lateral-travel');
 const contact=await until(s=>bolt(s).contacts>0,1200);report.observerContact=contact;
 await stamp('lateral-contact');await wait(340);await endCapture();
 report.observer=await page.evaluate(()=>window.__laserObserverDone());
 check('observerCameraOnly',report.observer.frames>=2&&contact.sandbox.bolt.worldHits===1);
}
