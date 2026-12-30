// Focused follow-up for aim-dependent actions. No timed route or game hooks.
// Read the public loopback diagnostics, steer via normal pointer/keyboard input.
import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
const out=process.argv[2]+'/targeted'
mkdirSync(out)
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--force_high_performance_gpu','--enable-webgl','--ignore-gpu-blocklist','--mute-audio']})
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1})
const report={errors:[],events:[]}
const save=()=>writeFileSync(out+'/checks.json',JSON.stringify(report,null,2))
page.on('pageerror',e=>report.errors.push(String(e)))
page.on('console',e=>{if(e.type()==='error')report.errors.push(e.text().slice(0,600))})
const wait=ms=>page.waitForTimeout(ms),key=k=>page.keyboard.press(k),m=page.mouse
const read=()=>page.evaluate(()=>{
 const s=window.__doom.snapshot(),a=s.sandbox
 return {frame:s.frame,hp:s.combat.health,eye:s.cameraPosition,view:s.mobility.view,forward:s.forward,position:s.position,
  targets:s.patrol.air.units.map(t=>({id:t.id,hp:t.hp,allied:t.allied,p:t.aimCenter,v:t.v,shots:t.shots,aim:t.aim})),
  selected:a.selected,active:a.active,ready:a.siphonLock?.ready,reason:a.channelReason,freecast:a.freecast,energy:a.storedEnergy,absorbed:a.absorbed,redirected:a.redirected,hits:a.redirectHits,status:a.redirectStatus,drained:a.drained,casts:a.castsByPower,last:a.lastCast}
})
async function note(name,pic=false){
 const s=await read();report.events.push({name,...s});save()
 console.log(name,s.frame,s.view,s.selected,s.casts[s.selected-1],s.energy,s.absorbed,s.redirected,s.hits,s.status,s.targets[0]?.hp,s.targets[0]?.allied,s.reason)
 if(pic)await page.screenshot({path:out+'/'+name+'.jpg',type:'jpeg',quality:88})
 return s
}
async function aim(s,lead=.07){
 const t=s.targets.find(t=>t.hp>0&&!t.allied)
 if(!t)return
 const [x,y,z]=t.p.map((v,i)=>v+t.v[i]*lead-s.eye[i]),f=s.forward
 const dy=Math.atan2(y,Math.hypot(x,z))-Math.asin(f[1]),dx=Math.atan2(x,-z)-Math.atan2(f[0],-f[2])
 const px=Math.round(Math.max(-325,Math.min(325,Math.atan2(Math.sin(dx),Math.cos(dx))/.0023)))
 const py=Math.round(Math.max(-290,Math.min(290,-dy/.00215)))
 if(!px&&!py)return
 await m.move(640,360);await m.down({button:'right'});await m.move(640+px,360+py);await m.up({button:'right'});await m.move(640,360)
}
async function setup(slot){
 await key('t');await wait(250)
 if((await read()).view!=='first')await key('b')
 await wait(225);await key(slot===10?'0':String(slot))
 for(let i=0;i<5;i++){await aim(await read());await wait(55)}
}
async function hold(ms,intercept=false){
 await m.down()
 const start=Date.now()
 do{
  const s=await read()
  if(intercept&&s.energy>0)break
  await aim(s);await wait(intercept?170:65)
 }while(Date.now()-start<ms)
}
async function send(label){
 await aim(await read());await wait(60);await aim(await read(),.19)
 await m.up();await wait(460)
 const s=await note(label,true)
 if(!s.hits){await wait(650);await note(label+'-resolved')}
}
try{
 await page.goto('http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance',{waitUntil:'domcontentloaded'})
 await page.locator('.de-roam:enabled').click({timeout:90000});await wait(1450)
 await setup(4)
 // The first drone salvo can target street actors. Keep following the
 // attacker until it fires at the player or the bounded window ends.
 await hold(16600,true)
 const shield=await note('caught',true)
 await send('returned')
 await setup(9)
 await hold(1140)
 await note('siphoning')
 await m.up();await wait(270)
 const reserve=await note('siphoned')
 if(reserve.energy>0){
  await key('4');await wait(80);await hold(100)
  await note('transferred');await send('siphon-redirect')
 }
 for(const slot of [7,10]){
  await setup(slot);await hold(420);await aim(await read(),.055);await m.up();await wait(300)
  const s=await note('action-'+slot)
  if(!s.casts[slot-1]){
   await wait(1100);await hold(230);await aim(await read(),.06);await m.up();await wait(280)
   await note('reacquire-'+slot)
  }
 }
 if(!shield.absorbed){
  await setup(4);await key('f');await page.keyboard.down('Space');await wait(410);await page.keyboard.up('Space')
  await hold(14300,true);await note('air-intercept',true);await send('air-return')
 }
 await key('t');await wait(400);await note('reset')
}catch(e){report.failure=String(e.stack);console.log(report.failure);process.exitCode=1}
finally{save();await browser.close()}
