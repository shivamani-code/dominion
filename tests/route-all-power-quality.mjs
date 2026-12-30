// Complete all-power review route for AFTER the staged art/physics passes.
// Run in one guarded qa-arcane browser. Inputs are keyboard, pointer and
// actual T reset; every diagnostic is read only. No debug blasts or injected
// character transforms. The output is one genuine uninterrupted scene
// recording, including the visibly ordinary reset transitions.
export default async function run({page,report,tap,held,choose,aimAt,dragLook,until,first,check,snap,stamp,reset,wait,beginCapture,endCapture,perf,gpu,leftBegin,leftEnd,time,d2,d3}){
  const marks=[],failures=[],observedSlots=new Set();
  let start=0;
  const mark=async label=>{const s=await stamp(label);marks.push({label,time:time()-start,slot:s.sandbox.selected,
    casts:s.sandbox.casts,position:s.position,destruction:s.destruction});
    return s;};
  const loose=async()=>page.evaluate(()=>(window.__doom.targets()??[]).filter(p=>p.loose).map(p=>({
    id:p.id,position:p.position??p.center,velocity:p.velocity,stasis:p.stasis,mode:p.worldFieldLastMode,
  })));
  const trial=async(slot,label,aim,hold,after=550)=>{
    await choose(slot);if(aim)await aimAt(aim);
    await leftBegin();await wait(hold);
    // Do not insert a screenshot pause during the short tap; a real
    // compositor frame captures its flight, and held attacks have stills.
    const charge=hold<=110?await snap():await mark(label+'-held');
    await leftEnd();await wait(after);
    const release=await mark(label+'-release');observedSlots.add(Number(slot==='-'?11:slot===0?10:slot));
    return {charge,release};
  };
  const stage=async(label,fn)=>{
    try{await fn()}catch(e){failures.push({label,error:String(e)});try{await leftEnd()}catch{}}
    await wait(170);
  };
  const machine=[9,1.25,-14],post=[4.34,1.39,-19.03];
  await perf('all-power-idle-uncaptured',150);
  const budget=await gpu('all-power-capture-start');
  if(!budget||budget.totalMiB-budget.usedMiB<360||budget.freeRamMb<1700||budget.tempC>82)throw Error('Insufficient sustained recording headroom');
  await beginCapture('all-eleven-continuous');
  start=time();
  try{
    await stage('1 precision/beam; 3 existing rubble; 6 freeze/release',async()=>{
      await aimAt(post);
      const tapCast=await trial(1,'p01-tap',null,85,480);
      const beam=await trial(1,'p01-held-beam',post,840,680);
      check('p01Distinct',!!beam.charge.sandbox.bolt?.beam&&!beam.release.sandbox.bolt?.beam&&beam.release.sandbox.casts>tapCast.charge.sandbox.casts);
      const debris=await loose();
      if(!debris.length)throw Error('Actual original debris did not release');
      const ids=new Set(debris.map(x=>x.id));
      await choose(3);await aimAt(debris[0].position);await leftBegin();await wait(1550);
      const grasp=await mark('p03-gather');await tap('r');await dragLook(40,-18);await wait(250);await leftEnd();
      await wait(200);const thrown=await mark('p03-release');observedSlots.add(3);
      const caught=grasp.destruction.capturedIds?.filter(id=>ids.has(id))??[];
      check('p03RealReuse',caught.length>0&&thrown.sandbox.throws>0);
      const moving=(await loose()).filter(p=>caught.includes(p.id)&&Math.hypot(...(p.velocity??[0,0,0]))>.1);
      if(!moving.length)throw Error('No moving released debris available for stasis');
      await choose(6);await aimAt(moving[0].position);await leftBegin();await wait(320);
      const frozen0=await mark('p06-still');const stopped=await loose();await wait(720);const stopped1=await loose();
      await mark('p06-held');await leftEnd();await wait(420);const resumed=await loose();await mark('p06-unclamp');observedSlots.add(6);
      const heldIds=stopped.filter(x=>x.stasis&&ids.has(x.id));
      const still=heldIds.filter(x=>{const y=stopped1.find(q=>q.id===x.id);return y&&d3(x.position,y.position)<.03});
      const resume=heldIds.filter(x=>{const y=resumed.find(q=>q.id===x.id);return y&&d3(x.position,y.position)>.08});
      check('p06FreezeAndResume',frozen0.sandbox.stasisBodiesNow>0&&still.length>0&&resume.length>0);
      report.stasisWitness={sameIds:heldIds.map(x=>x.id),still:still.map(x=>x.id),resumed:resume.map(x=>x.id)};
    });
    await stage('2 barrier actual hit; 0 detached plate recall',async()=>{
      await reset();await aimAt(machine);await tap('x');await choose(2);await leftBegin();
      await wait(300);await mark('p02-shell');const guarded=await until(s=>s.sandbox.barrierBlocks>0,4800);
      await mark('p02-intercept');await leftEnd();await wait(700);await tap('x');observedSlots.add(2);
      check('p02Intercept',guarded.sandbox.barrierBlocks>0&&guarded.combat.health===100);
      const lost=await mark('p00-detached');
      await trial(0,'p00-recall',null,820,250);
      const dock=await until(s=>s.sandbox.armorReady,3400);await mark('p00-docked');observedSlots.add(10);
      check('p00SameBracer',!lost.sandbox.armorReady&&dock.sandbox.armorReady&&lost.sandbox.armor.id===dock.sandbox.armor.id&&dock.sandbox.armor.dockError<.035&&dock.sandbox.armor.travel>1);
    });
    await stage('4 absorption and actual redirect',async()=>{
      await reset();await aimAt(machine);await tap('x');await choose(4);await leftBegin();
      const got=await until(s=>s.sandbox.absorbed>0,6800);await mark('p04-convert');
      await aimAt(machine);await leftEnd();await wait(700);const hit=await mark('p04-redirect');observedSlots.add(4);
      check('p04RealReserveAndRedirect',got.sandbox.storedEnergy>0&&hit.sandbox.redirected>0&&hit.sandbox.redirectHits>0);
    });
    await stage('9 aim-bound drain; 8 reserve-funded actual terrain',async()=>{
      await reset();await aimAt(machine);await tap('x');await choose(9);await leftBegin();await wait(1050);
      const flow=await mark('p09-drain');await dragLook(-215,-70);await wait(260);
      const cut=await mark('p09-break');await wait(380);const later=await snap();await leftEnd();observedSlots.add(9);
      check('p09Transfer',flow.sandbox.drained>5&&flow.sandbox.rivalEnergy<95&&flow.sandbox.absorbed===0);
      check('p09AimCut',!later.sandbox.active&&!later.sandbox.channel&&later.sandbox.storedEnergy===cut.sandbox.storedEnergy);
      if(later.sandbox.opponentEnabled)await tap('x');
      const amplified=await trial(8,'p08-amplified',[3,.05,-12.6],1750,900);observedSlots.add(8);
      check('p08ReserveAndDeform',amplified.release.sandbox.boosted>0&&amplified.release.sandbox.storedEnergy<cut.sandbox.storedEnergy&&amplified.release.sandbox.groundDepth>=.6);
    });
    await stage('5 apparition real travel/contact',async()=>{
      await reset();await aimAt(machine);await tap('x');
      const a=await trial(5,'p05-apparition',machine,660,1250);
      check('p05Contact',a.release.sandbox.shadeHits>0||a.release.sandbox.restraint?.acquired>0||a.release.combat.enemyHealth<100);
    });
    await stage('7 machine identity, rise, motion and attack',async()=>{
      const s=await reset(),bot=s.sandbox.robotPosition;await aimAt([bot[0],bot[1]+.48,bot[2]-1.12]);
      const command=await trial(7,'p07-revive',null,670,320);await wait(500);await mark('p07-rising');
      const ready=await until(s=>s.sandbox.riseCount===1,3200);await mark('p07-stand');
      const move=await trial(7,'p07-move',[5,.03,-14],560,1800);
      const hit=await trial(7,'p07-attack',post,650,2400);
      check('p07SameMachine',command.release.sandbox.allyEnabled&&ready.sandbox.riseCount===1&&s.sandbox.robotId===ready.sandbox.robotId);
      check('p07MoveAndFire',d3(move.release.sandbox.robotPosition,bot)>1.2&&hit.release.sandbox.botHits>0&&hit.release.sandbox.botReleased>0);
    });
    await stage('11 self-centered radial, actual off-axis and remote negative',async()=>{
      await reset();await aimAt(machine);await tap('x');await choose('-');
      await page.keyboard.down('Shift');await page.keyboard.down('w');
      try{await until(s=>d2(s.position,s.sandbox.robotPosition)<4.3,3500)}finally{await page.keyboard.up('w');await page.keyboard.up('Shift')}
      await dragLook(270,-25);const before=await snap();
      const near=await trial('-','p11-close-offset',null,470,650);observedSlots.add(11);
      const range=d2(before.position,before.sandbox.robotPosition);
      check('p11NearbyOffset',range<near.release.sandbox.lastCast?.radius&&near.release.sandbox.burstHits>0&&d2(near.release.position,near.release.sandbox.robotPosition)>range+.15);
      await reset();await aimAt(machine);await tap('x');
      const distant=await trial('-','p11-distant-negative',null,420,420);
      check('p11RemoteUnaffected',d2(distant.release.position,distant.release.sandbox.robotPosition)>4.65&&distant.release.sandbox.burstHits===0);
    });
    await stage('all restore',async()=>{
      const end=await reset();await mark('p12-restored');check('restore',end.destruction.destroyed===0&&!end.sandbox.active);
    });
  }finally{
    await leftEnd();report.allPowerRouteMs=time()-start;await endCapture();
  }
  report.allPowerChecks={observedSlots:[...observedSlots].sort((a,b)=>a-b),failures,marks};
  check('allElevenActuallySelected',observedSlots.size===11);
  check('noStageException',failures.length===0);
}
