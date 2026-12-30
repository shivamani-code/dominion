// Playwright keyboard and pointer events only. QA follows the matched timing route.
export async function check({page,snap,stamp,key,r,save,flush,sleep,measure,mem}){
 const q=r.checks={powers:[]}
 const mouse=page.mouse
 const center=()=>mouse.move(640,360)
 const select=async slot=>{await key(slot===11?'-':String(slot%10));await sleep(75)}
 async function drag(dx,dy){
  await center();await mouse.down({button:'right'})
  await mouse.move(640+Math.round(Math.max(-335,Math.min(335,dx))),360+Math.round(Math.max(-305,Math.min(305,dy))),{steps:3})
  await mouse.up({button:'right'});await center()
 }
 async function aim(){
  const s=await snap(),p=s.cameraPosition,f=s.forward
  const target=s.patrol.air.units.filter(t=>t.hp>0).sort((a,b)=>dist(a.p,p)-dist(b.p,p))[0]
  if(!target)return
  const [x,y,z]=target.p.map((v,i)=>v-p[i])
  const yaw=Math.atan2(x,-z)-Math.atan2(f[0],-f[2]),pitch=Math.atan2(y,Math.hypot(x,z))-Math.asin(f[1])
  await drag(Math.atan2(Math.sin(yaw),Math.cos(yaw))/.0023,-pitch/.00215)
  await sleep(80)
 }
 function dist(a,b){return Math.hypot(...a.map((x,i)=>x-b[i]))}
 const unitHP=s=>s.patrol.air.units.map(t=>t.hp)
 const power=s=>({slot:s.sandbox.selected,casting:s.sandbox.active,energy:s.sandbox.storedEnergy,absorbed:s.sandbox.absorbed,redirected:s.sandbox.redirected,hits:s.sandbox.redirectHits,feedback:s.sandbox.redirectStatus,damage:s.destruction.destroyed,hp:unitHP(s),health:s.combat.health,opened:s.sandbox.absorptionOpen,casts:s.sandbox.castsByPower})
 await center()
 await key('t');await sleep(350)
 await select(4)
 await mouse.down()
 await sleep(140)
 q.open=power(await snap())
 await measure('intercept',[],145)
 let s=await snap()
 for(let i=0;i<11&&!s.sandbox.storedEnergy;i++){await sleep(320);s=await snap()}
 if(s.sandbox.storedEnergy)await aim()
 q.held=power(await stamp('charged'))
 await mouse.up()
 await sleep(440)
 q.release=power(await stamp('redirect'))
 await sleep(680)
 q.resolve=power(await snap())
 console.log('absorb',JSON.stringify([q.held,q.resolve]));flush()
 // Repeat once only if the first attempt was empty or no trajectory connected.
 if(!q.resolve.hits){
  await key('t');await sleep(350);await select(4);await mouse.down()
  for(let i=0;i<18;i++){await sleep(220);if((await snap()).sandbox.storedEnergy>0)break}
  await aim();await aim()
  q.retryHeld=power(await snap());await mouse.up();await sleep(800)
  q.retry=power(await stamp('redirect-retry'));flush()
 }
 // Empty reserve, codex and pause are independent of the live fight.
 await key('t');await sleep(200);await select(4);await mouse.down();await sleep(120);await mouse.up();await sleep(65)
 q.empty=power(await stamp('empty'))
 await key('Tab');await sleep(200)
 q.book=await page.evaluate(()=>[document.querySelector('dialog[open]')?.dataset.panel,window.__doom.snapshot().patrol.paused])
 await key('p');await sleep(180)
 q.resume=!(await snap()).patrol.paused
 await key('p');await sleep(200)
 q.pause=await page.evaluate(()=>[document.querySelector('dialog[open]')?.dataset.panel,window.__doom.snapshot().patrol.paused])
 await key('p');await sleep(170)
 const before=await snap()
 await drag(175,-69);await sleep(230)
 const changed=await stamp('turn',false)
 q.turn={degrees:Math.acos(Math.min(1,before.forward.reduce((a,f,i)=>a+f*changed.forward[i],0)))*180/Math.PI,boom:dist(changed.cameraPosition,changed.position)}
 await key('b');await sleep(220);q.view=(await snap()).mobility.view
 await key('b');await sleep(210);q.back=(await snap()).mobility.view
 await key('t');await sleep(300);flush()
 async function cast(slot,ms,photo=false){
  await select(slot)
  await center();await mouse.down();await sleep(ms)
  const held=await snap()
  await mouse.up();await sleep(460)
  const released=await stamp('power-'+slot,photo)
  q.powers.push({slot,selected:held.sandbox.selected,held:held.sandbox.active,casts:released.sandbox.castsByPower[slot-1],last:released.sandbox.lastCast?.slot,drained:released.sandbox.drained,energy:released.sandbox.storedEnergy,destroyed:released.destruction.destroyed})
  flush();return released
 }
 await aim()
 const siphon=await cast(9,1200)
 if(siphon.sandbox.storedEnergy>0){
  await select(4);await mouse.down();await sleep(120);await aim();q.siphonHeld=power(await snap());await mouse.up();await sleep(750)
  q.siphonRelease=power(await stamp('siphon-release',false))
 }
 await key('t');await sleep(320)
 await cast(2,720)
 await aim();await cast(3,630)
 await cast(6,780)
 await cast(7,470)
 await cast(10,620)
 await key('t');await sleep(340)
 await cast(1,1130,true)
 await cast(5,1030)
 await cast(8,1630)
 await cast(11,590,true)
 await measure('aftermath',[],85)
 q.damage=power(await snap())
 await key('t');await sleep(570)
 const restored=await stamp('restored')
 q.reset={health:restored.combat.health,damage:restored.destruction.destroyed,position:restored.position,flight:restored.flying,energy:restored.sandbox.storedEnergy,actors:unitHP(restored)}
 await mem('restored')
 console.log('checks',q.book,q.pause,q.turn,q.view,q.back,q.powers.map(x=>x.slot+'='+x.casts),q.damage.damage,q.reset)
 flush()
}
