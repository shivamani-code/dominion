// The only inputs are keyboard and pointer events through the running app.
export default async function run({page,report,tap,held,choose,aimAt,dragLook,until,first,check,snap,stamp,wait,pts,state,beginCapture,endCapture,gpu,leftBegin,leftEnd,time,d2,d3}){
 const home=await pts();
 const debris=async()=> (await pts()).filter(p=>p.loose);
 const seed=home.filter(p=>p.connectedGroup&&Math.abs(p.center[2]+19.85)<2.3&&p.center[0]>0&&p.center[0]<15);
 const supports=seed.filter(p=>!p.supports?.length&&/post|column|leg/i.test(p.role)).sort((a,b)=>a.center[0]-b.center[0]);
 const distinct=[...new Set(seed.map(t=>t.connectedGroup))];
 report.seed=seed;report.groups=distinct;report.shots=[];
 await beginCapture('reuse');
 for (const group of distinct){
   const parts=seed.filter(p=>p.connectedGroup===group);
   for(let i=0;i<6;i++){
     const ps=await pts(),intact=parts.filter(p=>!ps.find(t=>t.id===p.id).loose);
     if(intact.length<=1)break;
     const standing=supports.filter(p=>intact.some(t=>t.id===p.id));
     const t=standing.at(i%2?-1:0)??intact[0];
     await choose(1);await aimAt(t.center);await leftBegin();await wait(411);await leftEnd();await wait(710);
     const after=await snap();report.shots.push({group,aim:t.id,at:t.center,cast:after.sandbox.lastCast,n:after.destruction.destroyed});
   }
 }
 await wait(600);
 const pre=await debris(),preIds=new Map(pre.map(p=>[p.id,p])),released=pre.filter(p=>p.connectedGroup&&p.role);
 const causal=released.filter(p=>p.cause==='lost-support'&&p.failedSupports?.length>0&&p.failedSupports.every(id=>released.some(q=>q.connectedGroup===p.connectedGroup&&q.islandId===id&&q.releaseOrder<p.releaseOrder)));
 const before=await stamp('fallen');report.originals=pre;
 report.totals={released:released.length,groups:new Set(released.map(p=>p.connectedGroup)).size,causal:causal.map(p=>p.id)};
 check('released30',released.length>=30&&report.totals.groups>=2);check('support10',causal.length>=10);
 const aim=[8.2,.22,-19.42];await aimAt(aim);await choose(3);await leftBegin();
 await wait(427);const grasp=await stamp('grasp');await wait(1730);
 const elevated=await stamp('elevated'),now=await debris();
 const caught=now.filter(p=>preIds.has(p.id)&&elevated.destruction.capturedIds.includes(p.id)&&p.worldFieldLastMode==='bind');
 const lifts=caught.map(t=>({id:t.id,height:t.position[1]-preIds.get(t.id).position[1],convergence:d3(preIds.get(t.id).position,elevated.sandbox.target)-d3(t.position,elevated.sandbox.target)}));
 report.lifts=lifts;report.lifted=caught;
 check('reuse25',caught.length>=25);check('lift',lifts.filter(l=>l.height>.6).length>=12&&Math.max(...lifts.map(l=>l.height))>2);
 check('converge',lifts.filter(l=>l.convergence>.45).length>=13);
 await dragLook(106,-48);await wait(775);const turned=await stamp('turned'),redirected=await debris();
 report.turned=redirected;report.deflection=turned.sandbox.target&&d3(elevated.sandbox.target,turned.sandbox.target);
 check('steer',report.deflection>1.2&&caught.filter(p=>d3(p.position,redirected.find(t=>t.id===p.id).position)>1).length>=13);
 await wait(98);await leftEnd();
 await wait(300);const sent=await debris();report.sent=sent;
 const launched=sent.filter(t=>lifts.some(p=>p.id===t.id)&&t.worldFieldLastMode==='repel'&&Math.hypot(...t.velocity)>1.5);
 check('repel',launched.length>=15);await choose(6);
 // Scatter across the silhouette first, then freeze one side of the
 // separating cloud. The other side remains under ordinary gravity.
 await leftBegin();await wait(318);const froze=await stamp('stopped'),still=await debris();
 await wait(620);
 const f=still.filter(t=>t.stasis);
 if(f.length>0)await aimAt([0,1,2].map(i=>f.reduce((n,p)=>n+p.position[i],0)/f.length));
 await wait(180);const hold=await debris();await leftEnd();await wait(164);const resume=await debris();
 const same=still.filter(t=>t.stasis&&launched.some(p=>p.id===t.id)&&hold.some(q=>q.id===t.id&&q.stasis&&d3(t.position,q.position)<.02));
 const moving=resume.filter(t=>same.some(q=>q.id===t.id&&!t.stasis&&d3(t.position,q.position)>.15));
 const outsider=still.filter(t=>!t.stasis&&t.active&&hold.some(q=>q.id===t.id&&!q.stasis&&d3(t.position,q.position)>.08));
 report.frozen={still,hold,resume,same:same.map(p=>p.id),moving:moving.map(p=>p.id),outside:outsider.map(p=>p.id)};
 check('freeze',same.length>=2);check('resume',moving.length>=2);check('outside',outsider.length>0);
 await choose(3);await leftBegin();await wait(352);
 const catch2=await stamp('recapture');await wait(820);await tap('r');await wait(100);
 const stopped=await debris(),suspended=await stamp('redirect');
 const opposition=catch2.destruction.gripContacts.filter(t=>t.opposed&&launched.some(q=>q.id===t.id));
 report.opposition=opposition;
 check('interceptMoving',opposition.length>0&&opposition.some(v=>stopped.some(q=>q.id===v.id&&d3(q.position,v.position)>.15)));
 await leftEnd();await wait(510);
 const displaced=await debris();report.displaced=displaced;
 check('throw',displaced.some(t=>opposition.some(q=>q.id===t.id)&&t.worldFieldLastMode==='throw'&&t.velocity.reduce((d,n,i)=>d+n*suspended.forward[i],0)>.9));
 await stamp('released');await wait(2120);await endCapture();await wait(4600);const land=await stamp('landed');const landed=await debris();
 report.settled=landed.filter(t=>lifts.some(p=>t.id===p.id)&&(!t.active||Math.hypot(...t.velocity)<.13)).map(p=>p.id);
 check('settled',report.settled.length>=Math.ceil(lifts.length*.75)&&lifts.length>0);
 check('budget',Object.values(report.snapshots).every(s=>s.destruction.active<=s.destruction.activeBudget));await gpu('landed');
}