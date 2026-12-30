// Check spatial restraint using the actor reached by ordinary pointer input.
export default async function run({page,report,first,tap,held,choose,aimAt,dragLook,until,check,snap,stamp,reset,wait,pts,beginCapture,endCapture,gpu,rival,leftBegin,leftEnd,d2,d3}){
 const target=rival(first);
 await aimAt(target);await tap('x');await choose(5);await beginCapture('shadows');
 await leftBegin();await wait(620);await stamp('draw');await leftEnd();
 await wait(146);const lane=await stamp('lane');
 const contact=await until(s=>s.sandbox.shadeHits>0,2000);
 await wait(350);const raised=await stamp('snare');
 await wait(485);const heldTarget=await stamp('held');
 await wait(1840);const land=await stamp('landed');await endCapture();
 check('contact',contact.sandbox.shadeHits===1&&contact.combat.enemyHealth<first.combat.enemyHealth);
 check('lanes',lane.sandbox.shades.length>=2&&lane.sandbox.surgeContacts>=3);
 check('restraint',raised.sandbox.restraint.mode==='surge'&&raised.sandbox.restraint.height>.28&&heldTarget.sandbox.restraint.height>1);
 check('stopped',heldTarget.sandbox.enemyShotsFired===contact.sandbox.enemyShotsFired&&d2(raised.sandbox.robotPosition,heldTarget.sandbox.robotPosition)<.02);
 check('land',land.sandbox.restraint.mode==='free'&&land.sandbox.restraint.height===0&&land.sandbox.robotId===first.sandbox.robotId);
 await reset();await aimAt([-8,.55,-16]);await tap('x');await choose(5);await leftBegin();await wait(500);await leftEnd();await wait(1290);
 const away=await stamp('away');
 check('miss',away.sandbox.shadeHits===0&&away.sandbox.restraint.acquired===0&&away.combat.enemyHealth===first.combat.enemyHealth);
 await reset();await aimAt(target);await tap('x');await choose(3);
 await beginCapture('machine');await leftBegin();await wait(730);const grabbed=await stamp('grasp');await wait(345);
 await dragLook(-63,-34);await wait(540);const moved=await stamp('steer');await tap('r');await leftEnd();
 await wait(530);const sent=await stamp('sent');await wait(970);const dropped=await stamp('drop');await endCapture();
 report.actorTravel={during:d2(grabbed.sandbox.robotPosition,moved.sandbox.robotPosition),after:d2(moved.sandbox.robotPosition,dropped.sandbox.robotPosition)};
 check('machine',grabbed.sandbox.restraint.mode==='bind'&&grabbed.sandbox.restraint.height>.32);
 check('steer',moved.sandbox.restraint.mode==='bind'&&report.actorTravel.during>.32);
 check('toss',sent.sandbox.throws===1&&dropped.sandbox.restraint.mode==='free'&&report.actorTravel.after>.6);
 await reset();await aimAt(target);await tap('x');await choose(6);
 await leftBegin();await wait(395);const frozen=await stamp('frozen');await wait(1600);const second=await stamp('paused');await leftEnd();
 const resumed=await until(s=>s.sandbox.enemyShotsFired>0,4400);await stamp('moving');
 check('stasis',frozen.sandbox.enemyStasis&&second.sandbox.enemyStasis&&d3(second.sandbox.robotPosition,frozen.sandbox.robotPosition)<.001&&second.sandbox.enemyShotsFired===0);
 check('unfreeze',!resumed.sandbox.enemyStasis&&resumed.sandbox.enemyShotsFired>0);
 await reset();await aimAt(target);await tap('x');await choose(4);await beginCapture('intercept');await leftBegin();
 await wait(880);const empty=await stamp('reserve-empty');
 const stored=await until(s=>s.sandbox.absorbed===1,4100);const incoming=await stamp('reserve-earned');
 await aimAt(rival(stored));await leftEnd();await wait(148);await stamp('directed');await wait(710);const hit=await stamp('counter');await endCapture();
 check('earn',empty.sandbox.storedEnergy===0&&stored.sandbox.storedEnergy===13&&stored.combat.health===100&&stored.sandbox.enemyShotInterceptions===1);
 check('counter',hit.sandbox.storedEnergy===0&&hit.sandbox.redirected===1&&hit.sandbox.redirectHits===1&&hit.combat.enemyHealth<empty.combat.enemyHealth);
 await gpu('combat');
}
