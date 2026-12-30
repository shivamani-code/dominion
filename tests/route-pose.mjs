export default async function run({report,tap,choose,first,check,aimAt,stamp,reset,snap,wait,held,dragLook,leftBegin,leftEnd,d3}){
 report.poses=[];
 check('effectsOff',!first.worldVFX);
 const ratios=[];
 const sample=async key=>{
   await choose(key);await leftBegin();await wait(key===1?870:415);
   const s=await stamp('pose-'+key),p=s.stance;
   for(const arm of ['left','right'])for(const part of ['upper','lower'])ratios.push(p[arm][part]/first.stance[arm][part]);
   report.poses.push({key,slot:p.slot,weight:p.power,profile:s.mobility.castProfile,wrist:[p.left.wrist,p.right.wrist]});
   check('pose-'+key,p.slot===({'-':11,0:10}[key]??key)&&p.power>.88);
   await tap('Escape');await leftEnd();await wait(175);
 };
 await aimAt([4.34,1.4,-19]);
 for(const k of [1,2,3,4,5,6,7,8,9,0,'-']){
   if(k===9){await reset();await aimAt([9,1,-14]);await tap('x')}
   if(k===0)await reset();
   await sample(k);
 }
 check('lengths',ratios.every(x=>Math.abs(x-1)<.0001));
 const pair=(p,q)=>Math.max(...p.wrist.map((a,i)=>d3(a,q.wrist[i])));
 report.similar=[];for(const p of report.poses)for(const q of report.poses)if(p.slot<q.slot&&pair(p,q)<.12)report.similar.push([p.slot,q.slot,pair(p,q)]);
 await reset();await tap('f');await held(['Space'],740);await stamp('hover');await aimAt([4.34,1.4,-19]);
 await choose(1);await leftBegin();await wait(720);const flying=await stamp('cast-flying');
 await dragLook(-108,-167);const tilt=await stamp('tracking-flying');
 await leftEnd();await wait(580);const done=await stamp('recovered-flying');
 check('aerial',flying.flying&&flying.stance.right.alignment>.72&&tilt.stance.right.alignment>.72&&done.stance.slot===0);
 report.range=[Math.min(...ratios),Math.max(...ratios)];
}