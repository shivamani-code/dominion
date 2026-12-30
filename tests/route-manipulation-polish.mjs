// Focused actual browser Bind + Stasis route. Legitimate keys/reticle only;
// source IDs and solver state are read, never mutated by automation.
export default async function run({page,report,tap,held,choose,aimAt,dragLook,until,first,check,snap,stamp,reset,wait,pts,beginCapture,endCapture,perf,leftBegin,leftEnd,d2,d3}){
 const short=process.env.QA_MANIPULATION_SHORT==='1';
 const loose=async()=> (await pts()).filter(p=>p.loose);
 const speed=p=>Math.hypot(...(p.velocity??[0,0,0]));
 const original=await pts(),seed=original.filter(p=>p.connectedGroup&&Math.abs(p.center[2]+19.85)<2.3&&p.center[0]>0&&p.center[0]<15&&!p.cityId);
 const groups=[...new Set(seed.map(t=>t.connectedGroup))];
 const supports=seed.filter(p=>!p.supports?.length&&/post|column|leg/i.test(p.role)).sort((a,b)=>a.center[0]-b.center[0]);
 report.seedGroups=groups;report.preparation=[];
 if(groups.length!==2)throw Error('Expected two real authored shelters, found '+groups.length);
 if(!short)await perf('idle-uncaptured',90);
 // Known actual source-support targeting; stop as soon as 30 original
 // structural IDs release rather than creating new procedural rubble.
 for(const group of groups){
   const parts=seed.filter(t=>t.connectedGroup===group);
   for(let i=0;i<6;i++){
     const current=await pts(),intact=parts.filter(p=>!current.find(q=>q.id===p.id)?.loose);
     if(intact.length<=1)break;
     const standing=supports.filter(p=>intact.some(q=>q.id===p.id));
     const target=standing.at(i%2?-1:0)??intact[0];
     await choose(1);await aimAt(target.center);await leftBegin();await wait(411);await leftEnd();await wait(620);
     report.preparation.push({group,source:target.id,n:(await snap()).destruction.destroyed});
   }
 }
 await wait(440);const fallen=await loose(),prior=new Map(fallen.map(p=>[p.id,p]));
 const structural=fallen.filter(p=>p.connectedGroup&&seed.some(q=>q.id===p.id));report.originalReleased=structural.map(p=>p.id);
 check('released30',structural.length>=30&&new Set(structural.map(p=>p.connectedGroup)).size===2);await stamp('real-source-rubble');
 await choose(3);await aimAt([8.2,.22,-19.42]);await leftBegin();await wait(650);
 const grip0=await stamp('gather');if(short)await wait(1670);else await perf('bind-active-uncaptured',90);const elevated=await stamp('elevated');const now=await loose();
 const caught=now.filter(p=>prior.has(p.id)&&elevated.destruction.capturedIds.includes(p.id)&&p.worldFieldLastMode==='bind');
 const ids=new Set(caught.map(p=>p.id)),lifts=caught.map(p=>({id:p.id,height:p.position[1]-prior.get(p.id).position[1],convergence:d3(prior.get(p.id).position,elevated.sandbox.target)-d3(p.position,elevated.sandbox.target)}));
 report.lifts=lifts;
 check('reuse25',caught.length>=25);check('liftConverge',lifts.filter(p=>p.height>.6).length>=12&&lifts.filter(p=>p.convergence>.45).length>=13);
 check('bindActualVisual',elevated.worldVFX.bindBodies>=caught.length&&elevated.worldVFX.bindTethers>=3&&elevated.worldVFX.stasisBoundarySegments===0);
 if(elevated.manipulationAudio?.starts>0)check('bindAudioHeld',elevated.manipulationAudio.active&&elevated.manipulationAudio.slot===3);
 await beginCapture('bind-stasis-continuous');await dragLook(105,-48);await wait(550);const turned=await stamp('steer');const steered=await loose();
 const moved=caught.filter(p=>steered.some(q=>q.id===p.id&&d3(p.position,q.position)>.55));check('steer',d3(elevated.sandbox.target,turned.sandbox.target)>1.0&&moved.length>=10);
 await leftEnd();await wait(190);const expelled=await stamp('repelled'),started=await loose();
 // Keep one continuous capture; don't delay physical stasis by flushing frames.
 const released=started.filter(p=>ids.has(p.id)&&p.worldFieldLastMode==='repel'&&speed(p)>1.2);
 check('realRepel',released.length>=8);
 if(elevated.manipulationAudio?.starts>0)check('bindAudioRelease',!expelled.manipulationAudio.active);
 // Deliberately target the SIDE of a separating cloud, not the center (all
 // caught) or arbitrary distant point (none). Predict using read-only real
 // velocity; aim at an actual open street surface via ordinary reticle.
 await choose(6);const moving=(await loose()).filter(p=>prior.has(p.id)&&p.active&&speed(p)>.35);
 const movingIDs=new Map(moving.map(p=>[p.id,speed(p)]));
 const predict=p=>p.position.map((a,i)=>i===1?Math.max(.15,a+(p.velocity?.[i]??0)*.64-1.1):a+(p.velocity?.[i]??0)*.64);
 const values=moving.map(p=>({p,pred:predict(p)})),mean=[0,1,2].map(i=>values.reduce((a,b)=>a+b.pred[i],0)/Math.max(1,values.length));
 let options=[];
 function evaluate(c,surface){
   const distances=values.map(p=>Math.max(0,d3(p.pred,c)-Math.hypot(...p.p.half)));
   const inside=distances.filter(d=>d<5.5).length,outside=distances.filter(d=>d>6.9).length;
   const score=Math.min(inside,outside)*8+Math.min(inside,4)+Math.min(outside,4)-Math.abs(inside-values.length*.5)*.17-(surface==='facade'?.50:0);
   options.push({c,inside,outside,score,surface});
 }
 for(let j=0;j<24;j++)for(let k=0;k<9;k++){
   const ang=j*2*Math.PI/24,rad=3.0+.45*k,c=[mean[0]+rad*Math.cos(ang),.04,mean[2]+rad*Math.sin(ang)];
   if(c[2]>-8.3||c[2]<-19.2||c[0]<-10||c[0]>23)continue;
   evaluate(c,'street');
 }
 // Two real candidate surfaces: the open street and the opposing authored
 // facade plane seen by the same reticle in the previous browser captures.
 // Tall flying rubble cannot initially enter a ground-centered sphere;
 // a facade-facing aim lets the fixed field center be physically elevated.
 for(let x=3;x<=23;x+=.85)for(const y of [1.1,2.2,3.3,4.4,5.5])
   evaluate([x,y,-21.45],'facade');
 options.sort((a,b)=>b.score-a.score);const candidate=options.find(o=>o.inside>=2&&o.outside>=1)??options[0];
 if(!candidate)throw Error('No reachable side-of-cloud aiming candidate');
 report.stasisAim={candidate,mean,count:values.length,sample:values.slice(0,6).map(p=>({id:p.p.id,pred:p.pred}))};
 await aimAt(candidate.c);await leftBegin();await wait(315);
 // A separating fragment can enter the fixed field late. Wait for actual
 // live count >=2 before measuring stationary time on the same IDs.
 const deadline=performance.now()+1550;
 while(performance.now()<deadline){const locked=(await loose()).filter(p=>movingIDs.has(p.id)&&p.stasis);if(locked.length>=2)break;await wait(75);}
 const frozen=await stamp('stasis-held'),before=await loose();await wait(780);const subsequent=await loose();const stillShot=await stamp('stasis-still');
 const same=before.filter(p=>movingIDs.has(p.id)&&p.stasis&&subsequent.some(q=>q.id===p.id&&q.stasis&&d3(q.position,p.position)<.03));
 const outside=before.filter(p=>!p.stasis&&p.active&&speed(p)>.14&&subsequent.some(q=>q.id===p.id&&!q.stasis&&d3(p.position,q.position)>.10));
 await leftEnd();await wait(245);const resumed=await loose(),resume=await stamp('stasis-release');await endCapture();
 const resumeIDs=same.filter(p=>resumed.some(q=>q.id===p.id&&!q.stasis&&d3(p.position,q.position)>.10));
 report.stasisEvidence={aim:frozen.sandbox.target,preMoving:moving.map(p=>p.id),holdSeconds:stillShot.sandbox.seconds-frozen.sandbox.seconds,same:same.map(p=>({id:p.id,preVelocityMps:movingIDs.get(p.id),drift:d3(p.position,subsequent.find(q=>q.id===p.id).position)})),outside:outside.map(p=>({id:p.id,travel:d3(p.position,subsequent.find(q=>q.id===p.id).position)})),resume:resumeIDs.map(p=>({id:p.id,travel:d3(p.position,resumed.find(q=>q.id===p.id).position)})),hud:frozen.sandbox.stasisBodiesNow,physical:frozen.destruction.stasisBodies,visual:frozen.worldVFX.stasisBodiesVisual};
 check('freezeSameIDs',same.length>=2&&stillShot.sandbox.seconds-frozen.sandbox.seconds>=.70);check('outsideControl',outside.length>=1);check('resumeSameIDs',resumeIDs.length>=2);
 check('stasisDistinctVisual',frozen.worldVFX.stasisBodiesVisual===frozen.destruction.stasisBodies&&frozen.worldVFX.stasisBoundarySegments>20&&frozen.worldVFX.bindTethers===0&&resume.worldVFX.stasisBoundarySegments===0);
 if(frozen.manipulationAudio?.starts>0)check('stasisAudio',frozen.manipulationAudio.slot===6&&frozen.manipulationAudio.active&&!resume.manipulationAudio.active);
 // Retain valid same source IDs; aim and throw existing rubble with R using
 // actual source control. Not a fresh cylinder or invented mesh.
 if(!short){
 await choose(3);const latest=(await loose()).filter(p=>ids.has(p.id)).sort((a,b)=>Number(b.active)-Number(a.active)||d3(a.position,resume.position)-d3(b.position,resume.position));
 if(!latest.length)throw Error('No actual original rubble for directed throw');
 const tgt=latest[0].position;await aimAt([tgt[0],Math.max(.08,tgt[1]-.45),tgt[2]]);await leftBegin();await wait(1200);
 const again=await stamp('recaptured');const againIDs=again.destruction.capturedIds.filter(id=>ids.has(id));
 await tap('r');await wait(100);const throwing=await snap();await beginCapture('directed-throw');await leftEnd();await wait(360);const flight=await stamp('directed-release');const sent=await loose();
 check('aimedThrow',againIDs.length>=1&&flight.sandbox.throws===1&&sent.some(p=>againIDs.includes(p.id)&&p.worldFieldLastMode==='throw'&&p.velocity.reduce((sum,x,i)=>sum+x*throwing.forward[i],0)>.9));
 await until(q=>q.destruction.contactEvents>again.destruction.contactEvents,3200);await wait(1200);const land=await stamp('solver-settling');await endCapture();
 check('realContacts',land.destruction.contactEvents>again.destruction.contactEvents);
 }
 const r=await reset();check('resetClear',r.destruction.destroyed===0&&r.destruction.stasisBodies===0&&r.worldVFX.manipulationTriangles===0&&!r.manipulationAudio?.active);
 // Actual hostile lock is a separate scenario: no movement or firing while
 // inside, ordinary motion resumes after the player releases.
 await aimAt([9,1.25,-14]);await tap('x');await choose(6);await leftBegin();await wait(400);
 const a=await stamp('stasis-hostile');await wait(800);const b=await snap();await leftEnd();
 const c=await until(q=>!q.sandbox.enemyStasis&&q.sandbox.enemyShotsFired>a.sandbox.enemyShotsFired,3100);
 check('hostileStasis',a.sandbox.enemyStasis&&b.sandbox.enemyStasis&&d3(a.sandbox.robotPosition,b.sandbox.robotPosition)<.03&&a.worldVFX.stasisActorLocks===1);
 check('hostileResumes',!c.sandbox.enemyStasis&&c.sandbox.enemyShotsFired>a.sandbox.enemyShotsFired);
 // A separate real hostile-shot control: aim slightly behind Doom so the
 // actor stays outside the sphere, but an incoming orb enters its near edge.
 // Read live projectile lock count from actual combat and resume the packet,
 // never trigger a diagnostic shot or spawn a visual-only substitute.
 const startShot=await reset(),feet=startShot.position,enemy=startShot.sandbox.robotPosition;
 const dx=enemy[0]-feet[0],dz=enemy[2]-feet[2],len=Math.hypot(dx,dz);
 const behind=[feet[0]-2.65*dx/len,feet[1]+.05,feet[2]-2.65*dz/len];
 await aimAt(behind);await tap('x');await choose(6);await beginCapture('stasis-hostile-packet');await leftBegin();
 const packet=await until(q=>q.sandbox.stasisProjectiles>0&&q.worldVFX.stasisProjectileLocks>0,3700);
 await stamp('stasis-packet-locked');await wait(450);const stationaryPacket=await snap();await stamp('stasis-packet-held');await leftEnd();
 const resumedPacket=await until(q=>q.worldVFX.stasisProjectileLocks===0&&(q.sandbox.enemyShotContacts>packet.sandbox.enemyShotContacts||q.sandbox.enemyShotDamage>packet.sandbox.enemyShotDamage||q.sandbox.activeEnemyShots<packet.sandbox.activeEnemyShots),2200);
 await stamp('stasis-packet-released');await endCapture();
 check('projectileRealLock',packet.sandbox.enemyShotsFired>0&&packet.sandbox.stasisProjectiles>0&&packet.worldVFX.stasisProjectileLocks>0&&!packet.sandbox.enemyStasis&&stationaryPacket.worldVFX.stasisProjectileLocks>0&&stationaryPacket.sandbox.enemyShotContacts===packet.sandbox.enemyShotContacts);
 check('projectileResume',packet.worldVFX.stasisProjectileLocks>0&&resumedPacket.worldVFX.stasisProjectileLocks===0&&(resumedPacket.sandbox.enemyShotContacts>packet.sandbox.enemyShotContacts||resumedPacket.sandbox.enemyShotDamage>packet.sandbox.enemyShotDamage||resumedPacket.sandbox.activeEnemyShots<packet.sandbox.activeEnemyShots));
 report.projectileEvidence={field:packet.sandbox.target,actorOutside:!packet.sandbox.enemyStasis,shotFired:packet.sandbox.enemyShotsFired,actualLock:packet.worldVFX.stasisProjectileLocks,heldLock:stationaryPacket.worldVFX.stasisProjectileLocks,releasedLock:resumedPacket.worldVFX.stasisProjectileLocks,preDamage:packet.sandbox.enemyShotDamage,postDamage:resumedPacket.sandbox.enemyShotDamage,preContacts:packet.sandbox.enemyShotContacts,postContacts:resumedPacket.sandbox.enemyShotContacts};
 await reset();
}
