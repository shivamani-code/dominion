// Native actual mission route; no diagnostic blasts, teleports, state writes or
// synthetic victories. Initial default path is physical breach; recovery path
// is independently exercised by the CPU controller and can be chosen in play.
export default async function run({page,report,check,snap,stamp,wait,until,tap,choose,aimAt,held,leftBegin,leftEnd,beginCapture,endCapture,rival,pts,d3}){
 const isMission=s=>s.mission,position=s=>s.position;
 const initial=await snap();check('missionOptIn',initial.mission?.phase==='briefing'&&initial.mission.mountId==='source-273'&&!initial.sandbox.opponentEnabled);
 await tap('j');const start=await until(s=>s.mission?.phase==='patrol'&&s.sandbox.opponentEnabled,2200);
 check('patrolActualDeployment',start.mission?.deployments===1&&start.combat.enemyHealth===100&&start.sandbox.opponentEnabled);await stamp('mission-patrol-start');
 async function fight(label){
   await beginCapture(label);
   let state=await snap(),deadline=Date.now()+28000;
   while(state.sandbox.opponentEnabled&&Date.now()<deadline&&state.combat.health>0){
      const target=rival(state);await aimAt(target);await choose(1);await leftBegin();
      try{const end=Date.now()+2100;while(Date.now()<end){await wait(180);state=await snap();if(!state.sandbox.opponentEnabled||state.combat.health<=0)break;
        if(!state.sandbox.bolt?.beam?.actor&&state.sandbox.bolt?.beam){await aimAt(rival(state));}
      }}finally{await leftEnd()}
      await wait(430);state=await snap();
   }
   await stamp(label+'-result');await endCapture();return state;
 }
 const patrol=await fight('mission-patrol-fight');
 check('realPatrolDefeat',patrol.mission?.phase==='relay'&&patrol.mission.defeats===1&&patrol.combat.enemyHealth===0&&patrol.sandbox.destroyedRobot);
 if(patrol.mission?.phase!=='relay')throw Error('Patrol was not defeated; stop without inventing progress');
 await beginCapture('mission-physical-breach');
 const mount=(await pts()).find(p=>p.id==='source-273');if(!mount)throw Error('Actual relay mount missing');
 if(!mount.loose){await aimAt(mount.center);await choose(1);await leftBegin();await wait(870);await leftEnd();await wait(420)}
 const broken=await until(s=>s.mission?.route==='breach',1800);await stamp('mission-relay-breached');
 check('realMountSource',broken.mission?.mountId==='source-273'&&broken.mission.route==='breach'&&(await pts()).some(p=>p.id==='source-273'&&p.loose&&!p.sourceIntact));
 async function travel(target,radius=2.45,max=22000){
   const untilTime=Date.now()+max;let now=await snap();
   while(Math.hypot(now.position[0]-target[0],now.position[2]-target[2])>radius&&Date.now()<untilTime){
     // Keep actual yaw aimed along the walking route; no scripted movement.
     await aimAt([target[0],now.position[1]+1.65,target[2]]);
     const left=Math.hypot(now.position[0]-target[0],now.position[2]-target[2]);
     await held(['w'],Math.min(900,Math.max(220,(left-radius)*460)));
     now=await snap();
   }return now;
 }
 const pad=broken.mission?.markers?.find(q=>q.id==='uplink');if(!pad)throw Error('Verified uplink marker missing');
 await travel(pad.point);await wait(700);const before=await stamp('mission-uplink-secured');
 check('uplinkGroundArrival',['response-warning','response'].includes(before.mission.phase)&&before.mission.route==='breach');
 await wait(1300);await endCapture();
 const wave=await until(s=>s.mission?.phase==='response'&&s.sandbox.opponentEnabled,3500);
 check('responseActualDeployment',wave.mission?.deployments===2&&wave.mission.defeats===1&&wave.combat.enemyHealth===100&&wave.destruction.destroyed>=broken.destruction.destroyed&&wave.combat.health<=patrol.combat.health+.001);
 await stamp('mission-response-start');
 if(wave.mission?.phase!=='response')throw Error('Response could not safely deploy; retain actual failure');
 const response=await fight('mission-response-fight');
 check('realResponseDefeat',response.mission?.phase==='extract'&&response.mission.defeats===2&&response.combat.enemyHealth===0);
 if(response.mission?.phase!=='extract')throw Error('Response not defeated');
 const exit=response.mission.markers.find(m=>m.id==='exit');if(!exit)throw Error('Extraction marker missing');
 await beginCapture('mission-extraction');await travel(exit.point,2.5,30000);const result=await until(s=>s.mission?.phase==='complete',1800);await stamp('mission-result');await endCapture();
 check('realExtraction',result.mission?.phase==='complete'&&result.mission.defeats===2&&result.grounded&&d3(result.position,exit.point)<3.5);
 check('persistentConsequence',result.mission.releasedPieces>0&&(await pts()).some(p=>p.id==='source-273'&&p.loose));
 report.missionResult=result.mission;
 await tap('j');const retry=await until(s=>s.mission?.phase==='patrol',2200);await stamp('mission-retry');
 check('retryResetsRealDistrict',retry.mission.defeats===0&&retry.destruction.destroyed===0&&retry.combat.health===100&&retry.mission.route===null);
}
