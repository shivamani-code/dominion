// Native, unobstructed side-flight motion with world presentation disabled.
// No diagnostic teleports or fake cape changes; normal inputs, source GLB.
export default async function run({page,report,tap,held,aimAt,choose,leftBegin,leftEnd,check,snap,stamp,reset,wait,beginCapture,endCapture,perf,until,first,d2,d3}){
 const cloak=s=>s.mobility?.cloak;
 const vals=[];
 check('effectsDisabled',first.worldVFX==null);
 check('originalCloakLayer',cloak(first)?.chains===4&&cloak(first)?.controlledLinks===16);
 check('idlePreserved',first.grounded&&cloak(first)?.maxBoneBend<.003);
 await held(['d'],650);const walk=await stamp('01-grounded-travel');
 check('groundSafe',walk.grounded&&!walk.flying&&cloak(walk).maxBoneBend<.055&&d2(walk.position,first.position)>.6);
 await reset();await tap('f');await wait(750);await page.keyboard.down('Space');
 try{await until(s=>s.position[1]>19.8,5000)}finally{await page.keyboard.up('Space')}
 await wait(370);const hover=await stamp('02-clear-hover');
 check('clearHover',hover.flying&&hover.position[1]>19&&!hover.mobility.flightCamera.lensInside&&cloak(hover).maxBoneBend<.05);
 await perf('unrecorded-hover',65);
 await beginCapture('actual-cloak-flight');
 await page.keyboard.down('a');await page.keyboard.down('Shift');
 let boost;try{
  await wait(750);for(let i=0;i<4;i++){await wait(90);vals.push(cloak(await snap()));}
  boost=await stamp('03-trailing-cape-boost');
 }finally{await page.keyboard.up('Shift');await page.keyboard.up('a')}
 check('cloakRespondsToRealAirflow',boost.mobility.actualSpeed>11&&boost.mobility.flightPose.flightPitch>.9&&!boost.mobility.flightCamera.lensInside&&cloak(boost).windSpeed>9&&cloak(boost).maxBoneBend>.08&&cloak(boost).maxBoneBend<.25&&cloak(boost).wave>.012);
 report.boostSamples=vals;
 await page.keyboard.down('s');let turn;try{await wait(210);turn=await stamp('04-cape-bank-turn');}finally{await page.keyboard.up('s')}
 await wait(740);const stop=await stamp('05-relaxed-after-brake');
 check('turnAndDamping',turn.flying&&d2(turn.position,boost.position)>.3&&stop.mobility.actualSpeed<.15&&cloak(stop).maxBoneBend<cloak(boost).maxBoneBend*.55);
 await endCapture();
 await aimAt([4.34,1.40,-19.03]);await choose(1);await leftBegin();await wait(630);const cast=await stamp('06-airborne-cast-pose-effects-off');await leftEnd();await wait(400);
 check('castPoseSafe',cast.flying&&cast.stance?.slot===1&&cast.stance?.right?.alignment>.55&&cloak(cast).maxBoneBend<.055);
 const ratios=Object.values(report.snapshots).flatMap(s=>['left','right'].flatMap(side=>['upper','lower'].map(b=>s.stance?.[side]?.[b]/first.stance?.[side]?.[b])));report.rigLengthRatio=[Math.min(...ratios),Math.max(...ratios)];
 check('originalArmLengths',ratios.every(v=>Math.abs(v-1)<.001));
 await reset();await tap('f');await wait(820);await page.keyboard.down('c');try{await until(s=>s.grounded&&!s.flying,3800)}finally{await page.keyboard.up('c')}
 await wait(330);const land=await stamp('07-landed-cloak-settled');
 check('settledLanding',land.grounded&&!land.flying&&Math.abs(land.position[1]-first.position[1])<.14&&cloak(land)?.maxBoneBend<.025);
 await reset();const rest=await snap();check('resetRestored',rest.grounded&&!rest.flying&&cloak(rest)?.maxBoneBend<.003);
}