// Same playable Town10 route; only normal isolated browser inputs. Snapshot reads never mutate the simulation.
export default async function run({report,page,tap,held,choose,aimAt,dragLook,check,snap,stamp,reset,wait,beginCapture,endCapture,perf,gpu,leftBegin,leftEnd,pts,first,beginPerfSpan,endPerfSpan}){
 const untilY=async(y,up)=>{for(let i=0;i<130;i++){const s=await snap();if(up?s.position[1]>=y:s.position[1]<=y)return;await wait(95)}throw Error('QA flight height not reached: '+y)};
 const horizontal=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]); const town=t=>t.filter(v=>v.cityId&&v.loose);
 const guide=async target=>{for(let n=0;n<9;n++){const s=await snap(),d=horizontal(s.position,target),y=Math.atan2(s.forward[0],-s.forward[2]),want=Math.atan2(target[0]-s.position[0],s.position[2]-target[2]);if(d<1.9)break;await dragLook(Math.atan2(Math.sin(want-y),Math.cos(want-y))/.0023,Math.asin(s.forward[1])/.00215);await held(['w'],Math.max(150,Math.min(1350,(d-1)*120)));await wait(200)}return (await snap()).position};
 const tower=[-1.22,5.95,56.4],block=[16.86,5.95,56.4];
 check('liveCityIndex',first.environmentStats.cityBuildings?.eligibleModules>=3950&&first.destruction.cityBuildings?.solverBodies===0);
 await perf('uncaptured-idle',150);await tap('f');await wait(850);await page.keyboard.down('Space');try{await untilY(41,true)}finally{await page.keyboard.up('Space')}await wait(310);report.skyLane=await guide([6,41,44]);if(horizontal(report.skyLane,[6,41,44])>3.3)throw Error('QA could not clear actual intervening rooftop route: '+report.skyLane);await page.keyboard.down('c');try{await untilY(8.5,false)}finally{await page.keyboard.up('c')}await wait(300);report.vantage=(await snap()).position;await gpu('vantage');
 const castAt=async(point,slot,ms)=>{await choose(slot);const s=await aimAt(point);await leftBegin();await wait(ms);await leftEnd();return s.aimPoint};
 await aimAt(tower);await stamp('01-unbroken-street');
 await beginCapture('two-real-facades');report.shots=[];
 for(const [k,point] of [tower,block].entries()){
   const before=town(await pts()).map(x=>x.id);let newHits=[];for(const power of [1,8,1]){
     const at=await castAt(point,power,power===8?980:740);await wait(650);newHits=town(await pts()).filter(x=>!before.includes(x.id));report.shots.push({building:k,point,at,power,last:(await snap()).sandbox.lastCast,actual:newHits.map(t=>[t.id,t.cause])});if(newHits.length)break}
   await wait(580);await stamp(k?'03-second-facade':'02-first-facade');}
 await endCapture();let rubble=town(await pts());const groups=new Set(rubble.map(p=>p.connectedGroup));check('twoDistinctBuildings',groups.size>=2);check('directAndSupport',rubble.some(r=>r.cause==='direct')&&rubble.some(r=>r.cause==='lost-support'));
 const scores=rubble.slice().sort((a,b)=>horizontal(a.position,report.vantage)-horizontal(b.position,report.vantage));const pick=scores[0];if(pick){report.rubbleWitness={id:pick.id,home:pick.center,moved:pick.position};await choose(3);await aimAt(pick.position);await leftBegin();await wait(1450);const captured=(await snap()).destruction.capturedIds;await dragLook(62,-47);await wait(340);await leftEnd();await wait(450);const after=town(await pts());report.reused=after.filter(p=>captured.includes(p.id)).map(p=>[p.id,p.worldFieldLastMode,p.position]);check('realCityFragmentReused',report.reused.some(x=>['throw','repel'].includes(x[1])));await stamp('04-after-bind-and-throw')}
 await aimAt(tower);await beginPerfSpan();await choose(8);await leftBegin();await wait(880);await leftEnd();await wait(2400);await endPerfSpan('uncaptured-impact');await gpu('after-collapse');report.peak=(await snap()).destruction;
 await reset();const end=await snap();check('fullReset',town(await pts()).length===0&&end.destruction.cityBuildings.solverBodies===0);await stamp('05-restored');
}

