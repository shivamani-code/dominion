// Compact native retest for the flight camera and banking iteration.
// Uses normal keyboard/mouse inputs and read-only live snapshot diagnostics.
export default async function run({page,report,tap,held,aimAt,choose,leftBegin,leftEnd,check,snap,stamp,reset,wait,beginCapture,endCapture,perf,until,first,d2,d3}){
 const p=s=>s.mobility.flightPose,c=s=>s.mobility.flightCamera;
 check('canopySourceRegistered',c(first)?.tracked>0);
 await tap('f');await wait(850);const hover=await stamp('01-launch-hover');
 await held(['Space'],1010);await wait(200);const raised=await snap();
 check('takeoffAndAscent',hover.flying&&hover.position[1]>first.position[1]+2.4&&raised.position[1]>hover.position[1]+4);
 await beginCapture('actual-flight-clear-camera');
 await page.keyboard.down('a');
 let crown;
 try{
  await wait(620);await stamp('02-side-cruise');
  await page.keyboard.down('Shift');
  try{await wait(630);crown=await stamp('03-real-tree-camera-escape')}
  finally{await page.keyboard.up('Shift')}
 }finally{await page.keyboard.up('a')}
 check('boostAndCameraEscape',crown.flying&&crown.mobility.actualSpeed>10.5&&p(crown).flightPitch>.93&&c(crown).eyeInside&&c(crown).escaped&&!c(crown).lensInside);
 const banks=[];
 await page.keyboard.down('s');
 try{for(let i=0;i<5;i++){await wait(60);const s=await snap();banks.push({bank:p(s).flightBank,position:s.position});if(i===2)await stamp('04-real-banked-turn');}}
 finally{await page.keyboard.up('s')}
 await wait(450);const stop=await snap();
 report.bankSamples=banks;
 check('actualBankAndBrake',Math.max(...banks.map(s=>Math.abs(s.bank)))>.11&&d2(stop.position,crown.position)>.8&&stop.mobility.actualSpeed<.15);
 // Intentionally rise above the real tree crowns for a full-silhouette
 // flight proof. Prior lower route tests honest occlusion, not hidden trees.
 await page.keyboard.down('Space');
 try{await until(s=>s.position[1]>18.8,3800)}finally{await page.keyboard.up('Space')}
 await wait(170);const above=await stamp('05-clear-sky-hover');
 check('clearSky',above.flying&&above.position[1]>18&& !c(above).eyeInside&&!c(above).lensInside);
 await page.keyboard.down('d');await page.keyboard.down('Shift');
 let highBoost;try{await wait(690);highBoost=await stamp('06-cinematic-boost-clear')}finally{await page.keyboard.up('Shift');await page.keyboard.up('d')}
 check('highSpeedSilhouette',highBoost.mobility.actualSpeed>10&&p(highBoost).flightPitch>.9&&!c(highBoost).lensInside);
 await wait(490);await stamp('07-clear-hover');await endCapture();
 await perf('clear-hover-uncaptured',75);
 // Actual C descent from measured initial levitation. The C key stays
 // pressed until simulation confirms real support, not a fixed wall clock
 // that can run out while Windows pages memory in.
 await reset();await tap('f');await wait(850);const before=await snap();
 await page.keyboard.down('c');
 let contact;
 try{contact=await until(s=>s.grounded&&!s.flying,3800)}finally{await page.keyboard.up('c')}
 const landed=await stamp('08-real-supported-landing');
 report.landing={from:before.position,to:landed.position,grounded:contact?.grounded,flying:contact?.flying};
 check('commandedLanding',before.position[1]>first.position[1]+2&&landed.grounded&&!landed.flying&&Math.abs(landed.position[1]-first.position[1])<.14&&Math.abs(p(landed).flightPitch)<.03);
 const rays=Object.values(report.snapshots).map(s=>s.feel?.aimRayDot).filter(Number.isFinite);check('reticle',rays.length>=6&&Math.min(...rays)>.998);
 const ratios=Object.values(report.snapshots).flatMap(s=>['left','right'].flatMap(k=>['upper','lower'].map(b=>s.stance?.[k]?.[b]/first.stance?.[k]?.[b])));check('sourceRig',ratios.every(v=>Math.abs(v-1)<.001));
 await reset();
}