// Actual Town10 game input only; read-only diagnostics, no injected motion.
export default async function run({page,report,tap,held,choose,aimAt,check,snap,stamp,reset,wait,beginCapture,endCapture,perf,gpu,leftBegin,leftEnd,d2,d3,until,first}){
 const fp=s=>s.mobility.flightPose, A=s=>s.stance?.right;
 const baseline=first.position;
 check('initial',first.grounded&&!first.flying&&fp(first)?.flightPitch===0);
 await held(['d'],650);const walk=await snap();await wait(400);const stop=await snap();
 check('groundWalk',walk.grounded&&!walk.flying&&d2(walk.position,baseline)>.6&&walk.mobility.actualSpeed<2.5&&stop.mobility.actualSpeed<.15);
 await tap('Space');await wait(180);const jump=await snap();await until(s=>s.grounded,2400);
 check('groundJump',jump.position[1]>walk.position[1]+.3&&!jump.flying&&(await snap()).grounded);
 await reset();
 await beginCapture('actual-flight-movement');
 await tap('f');await wait(130);const launch=await stamp('01-controlled-takeoff');
 await wait(700);const hov1=await snap();await wait(350);const hover=await stamp('02-upright-hover');
 check('controlledTakeoff',launch.flying&&launch.position[1]>baseline[1]+.05&&hover.position[1]>baseline[1]+2.4&&hover.position[1]<baseline[1]+3.8);
 check('noHoverDrift',hover.flying&&!hover.grounded&&d3(hover.position,hov1.position)<.08&&Math.abs(fp(hover).flightPitch)<.035&&Math.abs(fp(hover).flightVertical)<.05);
 await held(['Space'],1020);await wait(220);const high=await snap();check('ascend',high.position[1]>hover.position[1]+4.2);
 await page.keyboard.down('a');
 try{await wait(650);const cruise=await stamp('03-cruise-side');
 check('cruise',cruise.flying&&cruise.mobility.actualSpeed>6&&cruise.mobility.actualSpeed<8.6&&fp(cruise).flightPitch>.62&&d2(high.position,cruise.position)>2);
 await page.keyboard.down('Shift');try{await wait(650);const boost=await stamp('04-flight-boost');
 check('boost',boost.mobility.actualSpeed>10.5&&boost.mobility.actualSpeed<14.3&&fp(boost).flightPitch>.93&&fp(boost).flightBoom>.8);
 report.boostMetrics={speed:boost.mobility.actualSpeed,lean:fp(boost).flightPitch,boom:fp(boost).flightBoom,position:boost.position};
 }finally{await page.keyboard.up('Shift')}
 }finally{await page.keyboard.up('a')}
 // Turn while still carrying deliberate lateral momentum; sample actual
 // transient bank and new motion vector rather than only settled orientation.
 await page.keyboard.down('s');
 const banks=[];let turn;
 try{for(let i=0;i<5;i++){await wait(70);turn=await snap();banks.push(fp(turn).flightBank);if(i===1)await stamp('05-banked-turn');}}
 finally{await page.keyboard.up('s')}
 await wait(650);const still=await snap();await wait(220);const stable=await stamp('06-brake-to-hover');
 report.bankSamples=banks;
 check('steerBank',Math.max(...banks.map(Math.abs))>.11&&turn.position[2]>high.position[2]+.5&&turn.flying);
 check('brake',stable.mobility.actualSpeed<.15&&Math.abs(fp(stable).flightPitch)<.08&&d3(stable.position,still.position)<.1);
 const dashStart=await snap();await page.keyboard.down('d');await tap('Shift');const dashing=await until(s=>s.mobility.dashActive,700);
 if(dashing.mobility.dashActive)await stamp('07-air-dash');
 await page.keyboard.up('d');await wait(700);const dashEnd=await stamp('08-dash-recovered');
 check('airDash',dashEnd.flying&&dashEnd.mobility.dashCount>dashStart.mobility.dashCount&&d2(dashStart.position,dashEnd.position)>3&&dashEnd.mobility.actualSpeed<.5);
 await endCapture();
 // Compare uncaptured flight performance separately from compositor footage.
 await perf('hover-uncaptured',105);
 // Fresh airborne casting route at known accessible original bus shelter.
 await reset();await tap('f');await held(['Space'],980);await wait(380);
 await aimAt([7,1.2,-20]);await choose(1);
 await beginCapture('actual-flight-casting');
 await leftBegin();await wait(700);const caster=await stamp('09-airborne-beam-hover');
 await page.keyboard.down('a');let strafe;try{await wait(460);strafe=await stamp('10-airborne-beam-strafe')}finally{await page.keyboard.up('a')}
 await leftEnd();await wait(550);const recovered=await snap();
 check('movingCast',caster.flying&&strafe.flying&&d2(caster.position,strafe.position)>.5&&Math.abs(fp(strafe).flightPitch)<.18&&A(strafe)?.alignment>.62&&!!strafe.sandbox.bolt?.beam);
 const beam=strafe.sandbox.bolt?.beam;check('wristLock',beam&&d3(beam.start,A(strafe).wrist)<.022);
 check('releaseCast',!recovered.sandbox.active&&!recovered.sandbox.bolt?.beam&&recovered.flying);
 await choose(1);const tapBase=await snap();await leftBegin();await wait(75);await leftEnd();await wait(420);const tapEnd=await stamp('11-airborne-tap');
 check('airborneTap',tapEnd.flying&&tapEnd.sandbox.casts>tapBase.sandbox.casts&&!tapEnd.sandbox.active&&!tapEnd.sandbox.bolt?.beam);
 await endCapture();
 // Both C-directed landing and F gravity release use actual collision.
 await reset();await tap('f');await wait(850);const beforeDescent=await snap();
 await page.keyboard.down('c');let contact;try{contact=await until(s=>s.grounded&&!s.flying,3800)}finally{await page.keyboard.up('c')}
 await wait(120);const landed=await stamp('12-real-floor-landing');
 check('descendLand',beforeDescent.position[1]>first.position[1]+2&&landed.grounded&&!landed.flying&&Math.abs(landed.position[1]-first.position[1])<.14&&Math.abs(fp(landed).flightPitch)<.03&&contact.position[1]>-.08);
 await tap('f');await wait(800);const releaseAt=await snap();await tap('f');const fall=await until(s=>!s.flying&&s.grounded,2500);
 check('toggleGravity',releaseAt.flying&&!fall.flying&&fall.grounded&&fall.position[1]<releaseAt.position[1]-2);
 const ratios=Object.values(report.snapshots).flatMap(s=>['left','right'].flatMap(k=>['upper','lower'].map(b=>s.stance?.[k]?.[b]/first.stance?.[k]?.[b])));
 check('originalRig',ratios.every(v=>Math.abs(v-1)<.001));
 const rays=Object.values(report.snapshots).map(s=>s.feel?.aimRayDot).filter(Number.isFinite);
 check('reticleInvariant',rays.length>=10&&Math.min(...rays)>.998);
 report.rigLengthRange=[Math.min(...ratios),Math.max(...ratios)];report.rayMin=Math.min(...rays);
 await reset();const final=await snap();check('reset',!final.flying&&final.grounded&&d3(final.position,first.position)<.08&&fp(final).flightPitch===0&&fp(final).flightBank===0);
}