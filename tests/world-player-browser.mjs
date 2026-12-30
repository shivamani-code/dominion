import {createServer} from 'vite';
import {chromium} from '@playwright/test';
import {existsSync,writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const server=await createServer({configFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0,strictPort:false}});
let browser;
const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const modelHash=createHash('sha256').update(readFileSync('public/assets/character/doom.glb')).digest('hex');
try {
 await server.listen();const port=server.httpServer.address().port;
 const exes=[process.env['PROGRAMFILES(X86)']+'/Microsoft/Edge/Application/msedge.exe',process.env.PROGRAMFILES+'/Google/Chrome/Application/chrome.exe'];
 const executablePath=existsSync(chromium.executablePath())?undefined:exes.find(existsSync);
 browser=await chromium.launch({headless:true,args:['--disable-gpu'],...(executablePath?{executablePath}:{})});
 const page=await browser.newPage({viewport:{width:960,height:540}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+port+'/tests/world-player-lab.html?world=1&sandbox=1&feel=1');
 await page.waitForFunction(()=>!!window.lab,{timeout:40000});
 const state=()=>page.evaluate(()=>window.lab.snapshot());
 const step=n=>page.evaluate(n=>window.lab.step(n),n);
 const reset=()=>page.evaluate(()=>{window.lab.p.reset();window.lab.contacts.length=0;});
 const call=(name,args=[])=>page.evaluate(([n,a])=>window.lab.p[n](...a),[name,args]);
 await step(10);const initial=await state();assert(initial.loaded,initial.assetError);
 assert(initial.mobility.upperMask>=8,'real loaded rig upper mask failed: '+JSON.stringify(initial.mobility));
 const report={sourceModelHash:modelHash,renderer:false,actualModel:true,actualNavigation:true,fixture:'authored controller and source GLB; deterministic road, sidewalk, wall colliders; not Town10'};
 const local=await page.evaluate(()=>window.lab.local);
 const verifyPose=q=>{
   for(const [name,b] of Object.entries(q.pose)){
     assert(b.q.every(Number.isFinite),'nonfinite joint '+name);
     assert(dist(b.pos,local[name].pos)<1e-8,'translation mutated '+name);
     assert(dist(b.scale,local[name].scale)<1e-8,'scale mutated '+name);
   }
   assert(dist(q.hand,q.sockets.right)<1e-8);
 };
 const sample=(q)=>({p:q.p,hand:q.hand,left:q.sockets.left,feet:[q.pose.LeftFoot.p,q.pose.RightFoot.p],knee:[q.pose.LeftLeg.p,q.pose.RightLeg.p],yaw:q.yaw,mobility:q.mobility});
 // Repair chord must not start or queue a dash, even if simulation
 // advances between its two physical key-down events.
 await page.keyboard.down('Shift');await step(4);await page.keyboard.press('t');await step(3);await page.keyboard.up('Shift');await step(22);
 const afterRepair=await state();assert(dist(afterRepair.p,initial.p)<.005,'Shift+T moved player '+JSON.stringify({before:initial.p,after:afterRepair.p,mobility:afterRepair.mobility}));
 assert(afterRepair.mobility.dashCount===0&&!afterRepair.contacts.some(e=>e.kind==='dash'||e.kind==='dashTrail'));
 report.repairChord={initial:initial.p,after:afterRepair.p,dashCount:afterRepair.mobility.dashCount};
 await reset();await page.keyboard.down('d');await page.keyboard.down('Shift');await step(48);const sprint=await state();
 await page.keyboard.up('Shift');await page.keyboard.up('d');await step(20);
 assert(sprint.mobility.actualSpeed>3.10&&sprint.mobility.dashCount===0&&(await state()).mobility.dashCount===0,'hold Shift sprint triggered dash');
 report.holdSprint=sample(sprint);
 await reset();await call('prepareCast',['mystic-bind']);await step(24);const hold=await state();
 assert(hold.mobility.castState==='hold'&&hold.mobility.castProfile==='mystic-bind');
 assert(dist(hold.hand,initial.hand)>.20);verifyPose(hold);
 // Move sideways while cast held: root must follow actual travel, feet
 // continue alternating, and cast remains up at the real elbow/hand.
 await page.keyboard.down('d');await step(18);
 let movement=await state(),lastPhase=movement.mobility.gaitPhase;
 let maxToeTravel=0,prev=movement,phaseChanges=0;
 for(let i=0;i<18;i++){await step(3);const q=await state();verifyPose(q);assert(q.mobility.castState==='hold');assert(q.mobility.locomotion==='ground');
   if(q.mobility.gaitPhase!==lastPhase)phaseChanges++;lastPhase=q.mobility.gaitPhase;
   maxToeTravel=Math.max(maxToeTravel,dist(q.pose.LeftToeBase.p,prev.pose.LeftToeBase.p),dist(q.pose.RightToeBase.p,prev.pose.RightToeBase.p));prev=q;
 }
 assert(prev.p[0]-hold.p[0]>1.75&&phaseChanges>15&&maxToeTravel>.07);
 assert(Math.abs(prev.yaw-Math.PI/2)<.14,'cast overrode actual movement heading');
 assert(prev.contacts.some(e=>e.kind==='footstep'&&e.grounded),'held cast stopped gait cue');
 report.concurrentWalk={start:sample(hold),end:sample(prev),phaseChanges,maxToeTravel};
 // Normal jump while holding an ability; independent legs rise/fall and
 // recover, not the stationary idle pose. Move continues until release.
 await page.keyboard.press('Space');await step(9);const launch=await state();verifyPose(launch);
 assert(launch.mobility.locomotion==='takeoff'&&launch.mobility.castState==='hold'&&launch.p[1]>.5);
 await step(11);const apex=await state();verifyPose(apex);
 await step(12);const fall=await state();verifyPose(fall);
 assert(apex.mobility.locomotion==='apex'&&fall.mobility.locomotion==='fall');
 assert(dist(launch.pose.LeftFoot.q,hold.pose.LeftFoot.q)>.1||dist(launch.pose.LeftUpLeg.q,hold.pose.LeftUpLeg.q)>.1);
 await page.keyboard.up('d');await step(18);let land=await state();verifyPose(land);
 assert(land.grounded&&land.mobility.castState==='hold');
 assert(land.contacts.some(e=>e.kind==='landing'&&e.grounded));
 report.concurrentJump={takeoff:sample(launch),apex:sample(apex),fall:sample(fall),land:sample(land)};
 await reset();await call('prepareCast',['amplified-sorcery']);await step(24);
 const castBeforeDash=await state();await page.keyboard.press('Shift');await step(8);
 const dashMid=await state();verifyPose(dashMid);
 assert(dashMid.mobility.locomotion==='dash'&&dashMid.mobility.castState==='hold'&&dashMid.mobility.dashProgress>0);
 await step(12);const dashEnd=await state();
 const dashDist=castBeforeDash.p[2]-dashEnd.p[2];
 assert(dashDist>5.9&&dashDist<6.8,'actual world dash '+dashDist);
 const trace=dashEnd.contacts.filter(e=>e.kind==='dashTrail');
 assert(trace.length>6&&trace.every(e=>e.from&&e.to&&dist(e.from,e.to)>.02&&dist(e.from,e.to)<1.3),'missing/invalid trace');
 report.concurrentDash={start:sample(castBeforeDash),mid:sample(dashMid),end:sample(dashEnd),dashDist,trace};
 await page.keyboard.down('w');await step(90);await page.keyboard.up('w');await step(30);
 let blocked=await state();assert(blocked.p[2]>2.52&&blocked.p[2]<2.70,JSON.stringify(blocked.p));
 const priorCount=blocked.mobility.dashCount;
 await page.evaluate(()=>{window.lab.contacts.length=0});await page.keyboard.press('Shift');await step(22);
 let stopped=await state();assert(stopped.mobility.dashCount===priorCount,'blocked dash falsely counted');
 assert(!stopped.contacts.some(e=>e.kind==='dashTrail'),'blocked dash spawned trace');
 report.blockedDash=sample(stopped);
 // Actual eight distinct held and released poses, both real sockets.
 report.profilePoses={};
 for(const name of ['mystic-bolt','sorcerous-barrier','mystic-bind','energy-absorption','apparition-surge','stasis-field','sentinel-command','amplified-sorcery']){
   await reset();await call('prepareCast',[name]);await step(26);
   const h=await state();verifyPose(h);assert(h.mobility.castProfile===name);
   await call('releaseCast',[name]);const rel=await state();verifyPose(rel);assert(rel.mobility.castState==='release');
   await step(55);const recovered=await state();verifyPose(recovered);assert(recovered.mobility.castState==='idle');
   report.profilePoses[name]={hold:sample(h),release:sample(rel),recovery:sample(recovered)};
 }
 const p=Object.values(report.profilePoses);
 const dists=[];for(let i=0;i<p.length;i++)for(let k=i+1;k<p.length;k++){
   dists.push(dist(p[i].hold.hand,p[k].hold.hand)+dist(p[i].hold.left,p[k].hold.left));
 }
 report.minPoseSeparation=Math.min(...dists);assert(report.minPoseSeparation>.025,'profiles visually identical');
 await reset();await page.keyboard.press('f');await page.keyboard.down('Space');await step(60);await page.keyboard.up('Space');let flying=await state();
 assert(flying.air&&flying.p[1]>4&&flying.mobility.locomotion==='flight');report.flight=sample(flying);
 await page.keyboard.press('f');await step(180);assert((await state()).grounded);
 await reset();await page.keyboard.down('Shift');await step(2);await page.keyboard.down('Space');await step(12);await page.keyboard.up('Space');await page.keyboard.up('Shift');const boost=await state();
 assert(boost.p[1]>2.5&&boost.mobility.dashCount===1);report.shiftFirstUpDash=sample(boost);
 // The original source geometry and actual Rapier patch both deform.
 // A player landing in the resulting depression must sample its current
 // asphalt material, not an obsolete flat surface or an unknown cue.
 await page.goto('http://127.0.0.1:'+port+'/tests/world-player-lab.html?world=1&sandbox=1&feel=1&mutable=1');
 await page.waitForFunction(()=>!!window.lab?.mutable,{timeout:40000});await step(10);
 const before=await state();const change=await page.evaluate(()=>window.lab.mutable.deform(window.lab.p.position,2.8,.80));
 assert(change.changed>0&&change.depth>.65);
 await step(90);const deformed=await state();
 const h=await page.evaluate(()=>window.lab.mutable.sampleHeight(window.lab.p.position.x,window.lab.p.position.z));
 assert(deformed.grounded&&deformed.p[1]<before.p[1]-.65&&Math.abs(deformed.p[1]-h.current)<.07,'mutable floor mismatch');
 const asphaltLanding=deformed.contacts.find(e=>e.kind==='landing'&&e.surface==='asphalt'&&e.grounded);
 assert(asphaltLanding&&Math.abs(asphaltLanding.point[1]-h.current)<.07,'deformed asphalt contact stale '+JSON.stringify(deformed.contacts));
 report.deformedContact={before:before.p,after:deformed.p,change,height:h,contact:asphaltLanding};
 assert.deepEqual(errors,[]);report.errors=errors;report.passed=true;
 writeFileSync('docs/character/world-player-test.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({passed:true,dashDist,traceCount:trace.length,profileSeparation:report.minPoseSeparation,phaseChanges,sourceModelHash:modelHash,errors},null,2));
}finally{await browser?.close();await server.close();}


