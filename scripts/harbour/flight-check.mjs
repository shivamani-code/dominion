// A short fixed-input flight from the real airborne title. Run against
// local Harbour on 5220, in an empty browser profile, outside the game.
import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
const out=process.argv[2]
mkdirSync(out)
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--enable-webgl','--force_high_performance_gpu','--ignore-gpu-blocklist']})
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1})
const errors=[]
page.on('pageerror',e=>errors.push(String(e)))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600))})
page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
const save=(n,o)=>writeFileSync(out+'/'+n+'.json',JSON.stringify(o,null,1))
try{
 await page.route(/\/src\/main\.ts(\?.*)?$/,async route=>{
  const response=await route.fetch(),body=await response.text()
  if(!body.includes('function tick(now)')||!body.includes('requestAnimationFrame(tick);'))throw Error('tick anchor')
  await route.fulfill({response,body:body.replace('requestAnimationFrame(tick);','window.flightSample?.(now,simulated,view,player,scene,environment,renderer);requestAnimationFrame(tick);')})
 })
 await page.goto('http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance',{waitUntil:'domcontentloaded'})
 await page.locator('.de-roam:enabled').waitFor({timeout:145000})
 await page.locator('.de-roam').click({timeout:25000})
 await page.waitForFunction(()=>!window.__doom.snapshot().patrol.paused)
 await page.waitForTimeout(1850)
 await page.evaluate(()=>{
  const info=window.__doom.snapshot()
  if(!info.flying||info.film.failed)throw Error('Expected aerial Harbour spawn with cinema')
  let refs,prev,job
  window.recordFlight=(steps,events)=>new Promise(done=>{
   job={t:0,steps,events,rows:[],done};prev=0
  })
  window.flightSample=(now,dt,lens,actor,scene,env,gpu)=>{
   if(!refs){
    refs={}
    const gl=gpu.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info')
    window.flightDetails={game:info.film,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'',bounds:[env.navigationBounds.min.toArray(),env.navigationBounds.max.toArray()]}
    const hero=scene.getObjectByName('DoomVisual')??scene
    hero.traverse(o=>{const m=o.name.match(/^mixamorig:?(Hips|Head|LeftFoot|RightFoot|Neck|LeftHand|RightHand)_/);if(m&&!refs[m[1]])refs[m[1]]=o})
   }
   if(!job)return
   const e=lens.matrixWorld.elements,p=actor.position,u=actor.forward
   const values={}
   for(const [k,bone] of Object.entries(refs))values[k]=bone.matrixWorld.elements.slice(12,15)
   const v=actor.mobility()
   if(prev)job.rows.push({t:job.t,ms:now-prev,p:p.toArray(),eye:lens.position.toArray(),fov:lens.fov*lens.zoom,roll:Math.atan2(e[1],e[5]),aim:-u.x*e[8]-u.y*e[9]-u.z*e[10],bones:values,air:v.flightPose,arm:v.flightCamera.boom,cloth:v.cloak})
   prev=now
   while(job.events.length&&job.t>=job.events[0][0]){
    const [,code,down]=job.events.shift()
    window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true,cancelable:true}))
   }
   job.t+=Math.round(dt*60)
   if(job.t>=job.steps){job.done(job.rows);job=null}
  }
 })
 const snap=async k=>page.screenshot({path:out+'/'+k+'.jpg',type:'jpeg',quality:89,timeout:15000})
 await snap('hover')
 const result={}
 for(const [name,n,events] of [
  ['boost',124,[[0,'KeyW',true],[1,'ShiftLeft',true]]],
  ['dive',75,[[0,'KeyC',true]]],
  ['recovery',190,[[0,'KeyC',false],[16,'KeyD',true],[52,'KeyD',false],[65,'Space',true],[93,'Space',false],[101,'KeyW',false],[102,'ShiftLeft',false]]]
 ]){
  const rows=await page.evaluate(([n,e])=>window.recordFlight(n,e),[n,events])
  save(name,rows);await snap(name)
  const d=rows.map(r=>r.ms).sort((a,b)=>a-b),mean=d.reduce((a,b)=>a+b,0)/d.length
  result[name]={n:d.length,fps:Math.round(1000/mean),p95:d[Math.floor(d.length*.95)],worst:d.at(-1),aim:Math.min(...rows.map(r=>r.aim)),last:rows.at(-1).p}
 }
 const info=await page.evaluate(()=>window.flightDetails)
 save('summary',{info,result,errors})
 console.log(info.gpu,info.bounds,result,errors.slice(0,2))
 if(errors.length)process.exitCode=1
}finally{save('errors',errors);await browser.close()}
