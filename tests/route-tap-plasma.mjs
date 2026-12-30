// Live click/hold regression, ordinary inputs only, actual compositor video.
export default async function run({report,check,snap,stamp,reset,wait,pts,until,tap,choose,aimAt,dragLook,held,leftBegin,leftEnd,beginCapture,endCapture,d3}){
 const visual=s=>s.worldVFX.boltVisual,beam=s=>s.sandbox.bolt.beam,post=[4.34,1.395,-19.026];
 const origin=await pts(),support=origin.find(p=>p.role&&p.center&&d3(p.center,post)<.18);
 if(!support)throw Error('Missing real city shelter post');
 await reset();await aimAt(post);await choose(1);await beginCapture('tap-contact');
 await leftBegin();await wait(35);await leftEnd();let live=await until(s=>visual(s).heads>0,1200);
 report.launch=live;
 check('tapIsProjectile',visual(live).heads===1&&!beam(live)&&live.sandbox.bolt.casts===1);
 check('tapOrigin',visual(live).origins.length===1&&d3(visual(live).origins[0],live.stance.right.wrist)<.20);
 await stamp('tap-travel');
 const hit=await until(s=>visual(s).contacts>0,1400);report.hit=hit;await stamp('tap-contact');
 check('realContact',visual(hit).contacts===1&&hit.sandbox.bolt.hits===1&&hit.sandbox.bolt.worldHits===1&&!beam(hit));
 check('realDamage',origin.some(p=>p.id===support.id)&&(await pts()).some(p=>p.id===support.id&&p.loose));
 check('impactSparks',visual(hit).sparks>15);
 await wait(660);const clean=await stamp('tap-cleared');check('clear',visual(clean).heads===0&&visual(clean).sprites===0);
 await endCapture();
 await reset();await aimAt([-45,1.40,-10]);await choose(1);await beginCapture('tap-wake');
 await leftBegin();await wait(36);await leftEnd();
 const start=await until(s=>visual(s).heads>0,900);await stamp('long-launch');
 const flight=await until(s=>visual(s).heads>0&&visual(s).wake>=24&&visual(s).emissions>=18,1000);report.flight=flight;await stamp('long-travel');
 check('actualWake',visual(flight).wake>=24&&visual(flight).emissions>=18&&visual(flight).heads>0);
 if(visual(flight).heads&&visual(start).heads)check('movingHead',d3(visual(flight).headPositions[0],visual(start).origins[0])>1.7);
 else check('movingHead',false);
 await wait(900);await endCapture();
 await reset();await aimAt([9,1.25,-14]);await tap('x');await choose(1);await beginCapture('tap-hostile');
 await leftBegin();await wait(35);await leftEnd();const target=await until(s=>s.sandbox.bolt.actorHits>0,1300);await stamp('tap-hostile');
 check('actorContact',target.sandbox.bolt.actorHits===1&&target.combat.enemyHealth<100&&visual(target).contacts===1);
 await wait(450);await endCapture();
 await reset();await aimAt(post);await choose(1);await leftBegin();await wait(780);const sustained=await stamp('held-beam-control');
 check('holdStillBeam',beam(sustained)&&sustained.worldVFX.beamDraws===3&&sustained.worldVFX.beamPlasmaParticles>50&&visual(sustained).heads===0&&visual(sustained).muzzles===0);
 check('holdDamage',sustained.sandbox.bolt.beamHits>=2);
 await leftEnd();await wait(700);const off=await stamp('hold-released');
 check('holdRelease',!beam(off)&&!off.sandbox.active&&off.worldVFX.beamDraws===0&&visual(off).heads===0&&visual(off).sprites===0);
}
