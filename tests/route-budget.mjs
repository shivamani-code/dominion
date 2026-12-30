// Real uncaptured frame intervals at the gameplay entry. No frame extraction or capture in these windows.
export default async function run({page,report,first,held,choose,aimAt,check,snap,stamp,wait,perf,gpu,leftBegin,leftEnd,tap,beginPerfSpan,endPerfSpan}) {
 const take=async(label,threshold)=>{
   await perf(label,183);const a=report.timings[label];check(label+'Measured',a.count>=150);check(label+'Rate',a.avgFps>=threshold);check(label+'Tail',a.p95Ms<=33.4);
   const s=await stamp(label);check(label+'Renderer',s.frame>first.frame&&s.quality==='medium'&&s.pixelRatio===1);
 };
 await wait(2750);await take('idle',60);
 await aimAt([24,3,-28]);await choose(1);await leftBegin();await wait(875);
 await take('intense',35);await leftEnd();await wait(500);
 await tap('f');await held(['Space'],1360);await wait(430);await aimAt([-35,1,-12]);await take('flight',35);
 await gpu('last');
}