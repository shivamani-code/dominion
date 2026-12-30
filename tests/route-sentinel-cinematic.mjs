// One real source mech, ordinary inputs only. No diagnostic attack/spawn
// or synthetic target mutation. Audio taps original game master.
import {writeFile} from 'node:fs/promises';
async function armAudio(page){
 await page.evaluate(()=>{
  const original=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(dst,...args){const out=original.call(this,dst,...args);
   if(dst===this.context.destination&&!window.__sentinelNativeAudio){try{
    const bus=this.context.createMediaStreamDestination();original.call(this,bus);
    const rec=new MediaRecorder(bus.stream,{mimeType:'audio/webm;codecs=opus'}),chunks=[];
    rec.ondataavailable=e=>{if(e.data.size>0)chunks.push(e.data)};
    window.__sentinelNativeAudio={start(){chunks.length=0;rec.start(250)},finish(){return new Promise(resolve=>{rec.onstop=async()=>resolve(Array.from(new Uint8Array(await new Blob(chunks,{type:rec.mimeType}).arrayBuffer())));rec.stop()})}};
   }catch{}}return out;
  };
 });
}
export default async function run({page,report,check,snap,stamp,reset,wait,until,tap,held,choose,aimAt,leftBegin,leftEnd,beginCapture,endCapture,gpu,d3,pts,out}){
 const visual=s=>s.sandbox.sentinelPresentation;
 const aim=s=>{const bot=s.sandbox.enemyPosition??s.sandbox.robotPosition;return [bot[0],bot[1]+1.14,bot[2]]};
 const cast=async(k,ms)=>{await choose(k);await leftBegin();await wait(ms);await leftEnd()};
 const budget=await gpu('sentinel-cinematic-headroom');
 if(!budget||budget.totalMiB-budget.usedMiB<360||budget.freeRamMb<1700||budget.tempC>82)throw Error('Unsafe sustained capture headroom');
 await armAudio(page);await tap('w');await wait(150);await reset();
 report.audioTap=await page.evaluate(()=>!!window.__sentinelNativeAudio);
 await beginCapture('actual-source-sentinel-cinematic');
 if(report.audioTap)await page.evaluate(()=>window.__sentinelNativeAudio.start());
 try{
  const dormant=await stamp('s01-dormant-source-mech');
  check('sourceMaterialsLive',visual(dormant).originalPBRMapsPreserved&&visual(dormant).neutralMaskCount===1&&visual(dormant).sourceLensTriangles.eyes===60&&visual(dormant).sourceLensTriangles.chest===6&&visual(dormant).sourceLensTriangles.cannonR===16);
  check('dormantNoFalsePower',visual(dormant).role==='dormant'&&visual(dormant).optic===0&&visual(dormant).chest===0);
  await aimAt(aim(dormant));await tap('x');await choose(2);
  const charged=await until(s=>visual(s).charging&&visual(s).irisSegments===9&&visual(s).aim?.alignment>.8,3000);
  await stamp('s02-actual-hostile-cannon-charge');
  check('realCannonAnticipation',visual(charged).role==='hostile'&&visual(charged).charging&&visual(charged).aim.alignment>.8&&visual(charged).shotCount===0);
  // The actual enemy is winding up a real shot, not a fake tested collision.
  // Activate real spell shield before it arrives; retain ordinary advance.
  await leftBegin();const shot=await until(s=>s.sandbox.enemyShotsFired>0,2300);
  await stamp('s03-actual-hostile-shot');
  const block=await until(s=>s.sandbox.barrierBlocks>0,3000);await stamp('s04-real-interception');await leftEnd();
  check('actualShotEvent',shot.sandbox.enemyShotsFired>=1&&visual(shot).shotCount>=1&&visual(shot).lastShot?.length===3&&block.sandbox.barrierBlocks>=1);
  await selectDrain();
  async function selectDrain(){
   const before=await snap(),old=visual(before);if(!before.sandbox.opponentEnabled)return;
   await aimAt(aim(before));await choose(9);await leftBegin();
   const drain=await until(s=>s.sandbox.drained>=6&&s.sandbox.channel,1400);
   await stamp('s05-reserve-lens-during-siphon');await leftEnd();
   check('actualReserveLensFollow',drain.sandbox.drained>=6&&drain.sandbox.rivalEnergy<before.sandbox.rivalEnergy&&visual(drain).chest<old.chest&&visual(drain).reserve<old.reserve);
  }
  const fresh=await reset(),bot=fresh.sandbox.robotPosition;await aimAt([bot[0],bot[1]+.47,bot[2]-1.12]);
  await cast(7,650);const rise=await until(s=>s.sandbox.awaken>.30&&s.sandbox.awaken<.75,1400);await stamp('s06-source-wake-storage-before-eyes');
  const alive=await until(s=>s.sandbox.riseCount===1,2400);await stamp('s07-original-ally-optic-online');
  check('sameMechWake',dormant.sandbox.robotId===alive.sandbox.robotId&&alive.sandbox.riseCount===1&&visual(alive).role==='ally'&&visual(rise).chest>0&&visual(rise).optic<visual(alive).optic);
  await aimAt([5,.03,-14]);await cast(7,560);const moved=await until(s=>d3(s.sandbox.robotPosition,bot)>1.2,3100);
  const post=(await pts()).find(p=>p.role&&p.center&&d3(p.center,[4.34,1.4,-19.03])<.22);
  if(!post)throw Error('authored post not found');await aimAt(post.center);await cast(7,650);
  const wind=await until(s=>visual(s).charging&&visual(s).irisSegments===9,1600);await stamp('s08-actual-commanded-cannon-charge');
  const hit=await until(s=>s.sandbox.botHits>0,2800);await stamp('s09-real-ally-source-impact');
  check('allySameSourceAttack',d3(moved.sandbox.robotPosition,bot)>1.2&&hit.sandbox.botHits>0&&hit.sandbox.botShots>0&&visual(hit).shotCount>=1&&visual(wind).role==='ally');
  const rest=await reset();check('noVisualLeakAfterReset',visual(rest).shotCount===0&&!visual(rest).activeFlash&&!visual(rest).sweepWarning&&visual(rest).role==='dormant');
 }finally{
  await leftEnd();if(report.audioTap){const bytes=await page.evaluate(()=>window.__sentinelNativeAudio.finish());await writeFile(out+'/actual-source-sentinel-cinematic-original-audio.webm',Buffer.from(bytes))}await endCapture();
 }
}
