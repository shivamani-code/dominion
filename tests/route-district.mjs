// Paired controls are measured in the same Town10 instance as the action.
export default async function run({page,report,tap,held,cast,choose,aimAt,dragLook,until,first,check,snap,stamp,reset,wait,pts,state,beginCapture,endCapture,gpu,leftBegin,leftEnd,time,d2,d3}){
 const getSource=id=>page.evaluate(id=>window.__doom.worldInspect(id),id);
 const inspect=ids=>page.evaluate(ids=>ids.map(id=>window.__doom.worldInspect(id)).filter(Boolean),ids);
 const sample=pos=>page.evaluate(a=>window.__doom.terrainSample(a[0],a[2]),pos);
 const wanted=[3,.001,-12.6];
 const home=await pts();
 const part=(x,y,z)=>home.slice().sort((a,b)=>d3(a.center,[x,y,z])-d3(b.center,[x,y,z]))[0];
 const roof=part(25.57,3.24,-29);
 const fuel=[0,1,2].map(n=>'source:SOURCE_FOLIAGE_SM_Aporosa_(0,_-1)#'+n+'@0');
 const vegetation=await page.evaluate(()=>window.__doom.worldSources(-37.6,1,27.13,9,80));
 const control=vegetation.find(p=>/grass|wood|foliage/.test(p.material));
 report.controls={roof,control,original:await inspect(fuel)};
 const aimHeading=async (dir,pitch=-.1)=>{
   const s=await snap(),f=s.forward,y=Math.atan2(f[0],-f[2]),t=Math.atan2(dir[0],-dir[2]);
   await dragLook(Math.atan2(Math.sin(t-y),Math.cos(t-y))/.0023,(Math.asin(f[1])-pitch)/.00215);
 };
 async function walk(goal,tol=.34){
   const steps=[];
   for(let i=0;i<6;i++){
     const s=await snap(),rem=d2(s.position,goal);steps.push(s.position);if(rem<tol)break;
     await aimHeading(goal.map((v,i)=>v-s.position[i]),-.16);
     await held(rem>3?['Shift','w']:['w'],Math.max(72,Math.min(2700,1000*(rem-.1)/(rem>3?3.25:1.85))));
     await wait(325);
   }
   report.routes.push({goal,steps});
   return snap();
 }
 const prior=await sample(wanted);
 await aimAt([8.23,6.1,-6.74]);await choose(1);
 await leftBegin();await wait(441);await leftEnd();
 const ignition=await until(s=>s.worldState.impacts>0,1500);
 const heatEarly=await inspect(fuel);await stamp('impact-tree');await wait(2920);
 const heatLate=await inspect(fuel),spread=await stamp('combustion');
 report.heat={heatEarly,heatLate,contact:ignition.worldState.lastImpact,spread:spread.worldState.spreadEvents};
 check('ignition',heatEarly.some(p=>p.burning));
 check('spread',spread.worldState.spreadEvents>0&&heatLate.some(p=>p.burning&&!heatEarly.find(q=>q.id===p.id)?.burning));
 check('materials',new Set(heatLate.filter(p=>p.char>.01).map(p=>p.material)).size>=2);
 // From this side of the block a direct sight line reaches the original parking
 // facade. Its broken parts must remain damaged through a local street repair.
 await aimAt([25.57,3.24,-29]);await choose(1);await leftBegin();await wait(455);await leftEnd();
 await wait(2050);const firstHit=await stamp('remote-contact');
 const groupBefore=(await pts()).filter(p=>/Parking/i.test(p.connectedGroup)&&p.loose);
 report.remote={aim:firstHit.sandbox.lastCast,affected:groupBefore.map(p=>p.id)};
 await walk([3,.15,-5.35],.5);
 const pre=await stamp('before');await aimAt(wanted);
 await choose(8);await leftBegin();await wait(980);
 const charge=await snap();await leftEnd();await wait(1300);const cut=await stamp('crater');
 const contact=cut.sandbox.lastCast?.target??wanted,at=await sample(wanted);
 const after=await pts();
 report.street={prior,contact,at,released:after.filter(p=>p.loose&&!groupBefore.some(b=>b.id===p.id)).map(t=>t.id),charge:charge.sandbox.progress};
 check('depth',prior.current-at.current>=.60&&at.sourceRevision>prior.sourceRevision);
 check('coincident',Math.abs(at.current-at.firstCollisionHeight)<.018&&Math.abs(wanted[0]-contact[0])<.25&&Math.abs(wanted[2]-contact[2])<.25);
 await walk(wanted);await wait(330);
 const inside=await stamp('feet-in'),here=await sample(inside.position);
 check('walkIn',inside.grounded&&!inside.flying&&d2(inside.position,wanted)<.75&&inside.position[1]<-.52&&Math.abs(inside.position[1]-here.current)<.065&&Math.abs(here.firstCollisionHeight-here.current)<.03);
 await aimAt([3,at.current,-13.6]);await tap('Shift+t');await wait(295);
 const refused=await stamp('unsafe');
 check('occupied',refused.sandbox.restoreCode==='player-overlap'&&refused.terrain.changed>0&&d3(inside.position,refused.position)<.25);
 await tap('Space');await wait(250);const jump=await stamp('jump');await wait(745);
 check('jump',jump.position[1]>inside.position[1]+.32&&!jump.grounded);
 await walk([3,.14,-5.25],.55);const left=await stamp('outside');
 check('exit',left.grounded&&left.position[2]>-7.6&&left.position[1]>.01);
 await aimAt([3,at.current,-12.6]);await tap('Shift+t');await wait(450);
 const repaired=await stamp('rebuilt'),final=await sample(wanted);
 const groupAfter=(await pts()).filter(p=>p.loose&&groupBefore.some(p0=>p0.id===p.id));
 Object.assign(report.street,{here,refused:refused.sandbox.restoreCode,repair:repaired.sandbox.restoreMessage,final,remotePreserved:groupAfter.length,inside:inside.position,left:left.position});
 check('repair',repaired.sandbox.restoreCode==='restored'&&Math.abs(final.current-prior.current)<.005&&Math.abs(final.firstCollisionHeight-prior.firstCollisionHeight)<.015&&final.sourceRevision>at.sourceRevision);
 check('remote',groupBefore.length>0&&groupAfter.length===groupBefore.length);
 const unaffected=control&&await getSource(control.id);check('control',!!unaffected&&Math.abs(unaffected.char-control.char)<1e-5&&!unaffected.burning);
 await reset();const original=await inspect(fuel);
 check('reset',(await pts()).every(p=>!p.loose)&&original.every(p=>p.char===0&&!p.burning));
}
