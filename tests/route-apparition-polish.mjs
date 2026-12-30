// Actual normal-control apparition route; no diagnostic world mutation.
export default async function run({report,tap,choose,aimAt,until,check,snap,stamp,reset,wait,beginCapture,endCapture,perf,rival,leftBegin,leftEnd,d2}){
 const vis=s=>s.worldVFX;
 const target=[9,1.25,-14];
 await reset();await aimAt(target);await perf('idle-uncaptured',90);
 await choose(5);await leftBegin();await wait(660);await perf('emergence-uncaptured',90);await leftEnd();await reset();await aimAt(target);
 await tap('x');await choose(5);await beginCapture('apparition-actual');
 await leftBegin();await wait(790);const draw=await stamp('summon-at-feet');
 check('summonAtFeet',draw.sandbox.active&&draw.sandbox.selected===5&&vis(draw).apparitionCharging>=2&&vis(draw).apparitionFigures>=2);
 await leftEnd();await wait(140);const lane=await stamp('spectral-surge');
 check('realTravel',lane.sandbox.shades.length>=2&&vis(lane).apparitionTraveling>=2&&lane.sandbox.surgeContacts>=3);
 const impact=await until(s=>s.sandbox.shadeHits>0&&vis(s).apparitionContacts>0,2200);
 await wait(250);const grasp=await stamp('grasp-hostile');
 check('realActorHit',impact.combat.enemyHealth<100&&impact.sandbox.shadeHits===1&&vis(impact).apparitionContacts===1);
 check('realGrasp',grasp.sandbox.restraint.mode==='surge'&&grasp.sandbox.restraint.height>.14&&vis(grasp).apparitionGrasping>=2);
 await wait(390);const highGrip=await stamp('grasp-high');
 check('highGraspVisible',highGrip.sandbox.restraint.height>.85&&vis(highGrip).apparitionGrasping>=2);
 await wait(700);await stamp('pull-recovery');
 const land=await until(s=>s.sandbox.restraint.mode==='free'&&vis(s).apparitionFigures===0,2500);
 await stamp('landed');await endCapture();
 check('settlesAndFades',land.sandbox.restraint.mode==='free'&&vis(land).apparitionFigures===0&&vis(land).apparitionFog===0&&land.sandbox.robotId==='sable-01');
 // Defeat via legitimate casts, not health injection. Enemy can move and the
 // reticle is re-aimed each time using its actual read-only position.
 const defeats=[];let status=land;
 const short=process.env.QA_APPARITION_SHORT==='1';
 for(let i=0;!short&&i<6&&status.combat.enemyHealth>0;i++){
   await choose(5);
   await aimAt(rival(status));
   const lethalAttempt=status.combat.enemyHealth<=25;if(lethalAttempt)await beginCapture('apparition-defeat-'+i);
   await leftBegin();await wait(940);await leftEnd();
   status=await until(s=>s.sandbox.shadeHits>impact.sandbox.shadeHits+defeats.filter(x=>x.hit).length||s.sandbox.destroyedRobot,2000);
   const hit=status.sandbox.shadeHits>impact.sandbox.shadeHits+defeats.filter(x=>x.hit).length;
   defeats.push({hp:status.combat.enemyHealth,hit,destroyed:status.sandbox.destroyedRobot,figures:vis(status).apparitionFigures});
   if(status.sandbox.destroyedRobot){await stamp('real-defeat');await wait(1400);if(lethalAttempt)await endCapture();break}
   if(lethalAttempt)await endCapture();
   await wait(1100);status=await snap();
 }
 const defeated=await snap();
 if(!short)check('defeatLifecycle',defeated.combat.enemyHealth===0&&defeated.sandbox.destroyedRobot===true&&!defeated.sandbox.opponentEnabled&&vis(defeated).apparitionDefeats===1&&defeated.sandbox.robotId==='sable-01');
 await reset();await aimAt([-8,.55,-16]);await tap('x');await choose(5);await leftBegin();await wait(590);await leftEnd();await wait(1500);
 const miss=await stamp('miss-control');
 check('negativeAim',miss.sandbox.shadeHits===0&&vis(miss).apparitionContacts===0&&miss.combat.enemyHealth===100&&miss.sandbox.restraint.acquired===0);
 const cleaned=await reset();
 check('resetClearsAll',cleaned.combat.enemyHealth===100&&!cleaned.sandbox.destroyedRobot&&vis(cleaned).apparitionFigures===0&&vis(cleaned).apparitionFog===0&&vis(cleaned).apparitionContacts===0&&vis(cleaned).apparitionDefeats===0);
 // Accepted shield baseline is not re-tuned; other slot never displays ghosts.
 await choose(2);await leftBegin();await wait(400);const shield=await snap();await leftEnd();
 check('slotIsolation',shield.worldVFX.barrier&&vis(shield).apparitionFigures===0);
 report.apparitionEvidence={initialHit:impact.combat.enemyHealth,contacts:vis(impact).apparitionContacts,ghosts:vis(lane).apparitionTraveling,grasping:vis(grasp).apparitionGrasping,restrainedHeight:grasp.sandbox.restraint.height,defeats,shortVisualRetest:short,missHealth:miss.combat.enemyHealth,defeatedHealth:short?null:defeated.combat.enemyHealth,triangles:vis(grasp).apparitionTriangles,fog:vis(grasp).apparitionFog};
}
