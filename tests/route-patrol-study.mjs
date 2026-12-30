export default async function run({page,first,stamp,wait,check,snap,aimAt,choose,leftBegin,leftEnd,until,tap,held,d2,report}){
 if(first.patrol?.title){await tap('Enter');await wait(950)}
 const one=s=>s.patrol?.air?.units[0];
 const focus=s=>s.patrol.care.incidents.find(a=>a.kind==='rescue');
 const threat=await until(s=>one(s)?.charge>.5,7500);
 await stamp('charge');check('charge',one(threat)?.charge>.3);
 const result=await until(s=>s.patrol.care.incidents.length,5500);
 await stamp('impact');check('hit',!!focus(result));
 if(focus(result)){
   const dest=focus(result).point;
   await aimAt(dest.map((v,i)=>i===1?1.35:v));
   await held(['Shift','w'],Math.min(4400,Math.max(200,(d2(result.position,dest)-2.2)/3.25*1000)));
   for(let i=0;i<2;i++){
     const now=await snap();
     if(now.patrol.care.near)break;
     await aimAt([dest[0]+.65,1.35,dest[2]]);
     await page.keyboard.down('w');
     try{await until(s=>s.patrol.care.near||d2(s.position,dest)<2.05,2150)}finally{await page.keyboard.up('w')}
     await wait(130);
   }
   await stamp('approach');
   const a=await snap();
   if(a.patrol.care.near){
     await held(['e'],330);await wait(90);const interrupt=await snap();
     check('interrupt',interrupt.patrol.care.done===0&&interrupt.patrol.care.interrupted===1);
     await page.keyboard.down('e');await wait(550);await stamp('treating');await wait(820);await page.keyboard.up('e');
   }
   await wait(900);const b=await stamp('care');check('helped',b.patrol.care.done>0);
 }
 const before=await snap(),enemy=one(before);
 if(enemy){
   await choose(1);await aimAt(enemy.p);await leftBegin();await wait(720);
   let s=await stamp('attack');if(one(s)?.hp)await aimAt(one(s).p);
   await wait(900);await leftEnd();await wait(800);
   const down=await stamp('retaliate');check('damaged',one(down)?.hp<enemy.hp||down.patrol.air.deaths>0);
 }
 await stamp('end');
}
