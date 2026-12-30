// Isolated local Vite measurement. No production hooks, local profile or save imports.
import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {freemem} from 'node:os'
const [dir,version]=process.argv.slice(2)
const stress=process.argv.includes('--stress')
const tracking=process.argv.includes('--tracking')
const corridors=process.argv.includes('--corridors')
if (!dir || !['baseline','after'].includes(version)) throw Error('Provide a fresh evidence directory and baseline or after')
const out=dir+'/'+version
mkdirSync(out)
const url='http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance'
const r={url,version,time:new Date(),errors:[],warnings:[],memory:{},states:{},results:{},profiles:{}}
const save=(f,v)=>writeFileSync(out+'/'+f+'.json',JSON.stringify(v,null,2))
const flush=()=>save('run',r)
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--mute-audio','--force_high_performance_gpu','--no-first-run','--disable-background-networking','--enable-precise-memory-info']})
const page=await browser.newPage({viewport:stress?{width:1920,height:1080}:{width:1280,height:720},deviceScaleFactor:1})
const cdp=await page.context().newCDPSession(page)
const sleep=n=>page.waitForTimeout(n)
const snap=()=>page.evaluate(()=>window.__doom.snapshot())
const key=s=>page.keyboard.press(s)
const pic=async name=>page.screenshot({path:out+'/'+name+'.jpg',quality:90,type:'jpeg',timeout:30000})
page.on('pageerror',e=>{r.errors.push(e.stack?.slice(0,900)); console.log(String(e).slice(0,280))})
page.on('console',m=>{const t=m.text();if(m.type()==='error'){if(r.errors.length<40)r.errors.push(t.slice(0,3500));console.log(t.slice(0,160))}else if(m.type()==='warning'&&r.warnings.length<28)r.warnings.push(t.slice(0,320))})
page.on('requestfailed',q=>{if(!q.url().startsWith('blob:'))r.errors.push([q.url().slice(0,170),q.failure()])})
page.on('response',q=>{if(q.status()>=400)r.errors.push([q.url().slice(0,170),q.status()])})
async function mem(name){
 const m=await page.evaluate(()=>({jsMiB:Math.round(performance.memory.usedJSHeapSize/1048576),totalMiB:Math.round(performance.memory.totalJSHeapSize/1048576)}))
 try{m.adapter=execFileSync('nvidia-smi',['--query-gpu=memory.used,utilization.gpu,clocks.gr,temperature.gpu,power.draw','--format=csv,noheader,nounits'],{encoding:'utf8',windowsHide:true}).trim()}catch{}
 r.memory[name]={...m,freeMiB:Math.round(freemem()/1048576)}
}
async function start(){await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:1200});await cdp.send('Profiler.start')}
async function stop(name){
 const {profile:p}=await cdp.send('Profiler.stop')
 await cdp.send('Profiler.disable')
 const src={},cost={}
 for(const n of p.nodes){
  const f=n.callFrame,u=f.url.split('?')[0].split('/').pop()||'-'
  const key=(f.functionName||'anon')+' '+u+':'+(f.lineNumber+1)
  if(n.hitCount){src[u]=(src[u]||0)+n.hitCount;cost[key]=(cost[key]||0)+n.hitCount}
 }
 const top=o=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,45)
 r.profiles[name]={total:p.samples.length,top:top(cost),files:top(src)}
 save(name+'-profile',p)
}
// Timestamp the actual game tick. Queries are read after availability, without GPU fences.
function install(){
 let sample,cur,last,stamp,gl,ext,query,queue=[],draws=0,tris=0
 function input(c,down){window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code:c,bubbles:true,cancelable:true}))}
 window.measure=(codes,steps,events=[])=>new Promise(resolve=>{if(sample)throw Error('overlapping samples')
   sample={codes,steps,resolve,frames:[],done:0,events};last=0
 })
 window.frameStart=(now,renderer)=>{
  if(!gl){
   gl=renderer.getContext();ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
   const dbg=gl.getExtension('WEBGL_debug_renderer_info')
   window.profileGPU=[gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL),!!ext]
   const render=renderer.render.bind(renderer)
   renderer.render=(...args)=>{render(...args);draws+=renderer.info.render.calls;tris+=renderer.info.render.triangles}
   window.profileRenderer=renderer
   window.linkStalls=[]
   const get=gl.getProgramParameter.bind(gl)
   gl.getProgramParameter=(p,k)=>{
    const t=performance.now(),value=get(p,k),dt=performance.now()-t
    if(dt>1)window.linkStalls.push({t,dt,k,frame:sample?.done})
    return value
   }
   window.firstTick=performance.now()
  }
  if(ext&&queue.length){
   const bad=gl.getParameter(ext.GPU_DISJOINT_EXT)
   while(queue.length&&(bad||gl.getQueryParameter(queue[0].q,gl.QUERY_RESULT_AVAILABLE))){
     const {q,row}=queue.shift()
     if(!bad)row.gpu=gl.getQueryParameter(q,gl.QUERY_RESULT)*1e-6
     gl.deleteQuery(q)
   }
  }
  if(!sample)return
  if(!last)for(const code of sample.codes)input(code,true)
  cur={delta:last?now-last:0};last=now;draws=tris=0
  if(ext&&queue.length<24){query=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,query)}
  stamp=cur.start=performance.now()
  while(sample.events.length&&sample.events[0][0]<=sample.done){
   const [,code,down]=sample.events.shift()
   if(code==='mouse')renderer.domElement.dispatchEvent(new PointerEvent(down?'pointerdown':'pointerup',{bubbles:true,cancelable:true,pointerId:1,pointerType:'mouse',button:0,buttons:down?1:0,clientX:innerWidth/2,clientY:innerHeight/2}))
   else if(down===undefined){input(code,true);input(code,false)}
   else input(code,down)
  }
 }
 window.phase=k=>{if(cur){const t=performance.now();cur[k]=(cur[k]||0)+t-stamp;stamp=t}}
 window.frameEnd=(dt,position,view,forward)=>{
  if(!cur)return
  cur.cpu=performance.now()-cur.start
  if(query){gl.endQuery(ext.TIME_ELAPSED_EXT);queue.push({q:query,row:cur});query=null}
  cur.calls=draws;cur.triangles=tris;cur.steps=Math.round(dt*60)
  if(view){
   cur.eye=view.position.toArray();cur.feet=position.toArray();cur.forward=forward.toArray()
   const e=view.matrixWorld.elements
   cur.aim=-(e[8]*forward.x+e[9]*forward.y+e[10]*forward.z)
   cur.fov=view.fov;cur.zoom=view.zoom;cur.roll=Math.atan2(e[1],e[5])*180/Math.PI
  }
  sample.frames.push(cur);sample.done+=cur.steps;cur=null
  if(sample.done>=sample.steps||sample.frames.length>1200){
   const {codes,resolve,frames}=sample;sample=null
   for(const code of codes)input(code,false)
   const end=position.toArray()
   requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve({frames,end}))))
  }
 }
}
const anchors=[
 ['cityReaction?.step(step);','overhead'],['stance?.beforeStep();','city'],['if (air) {','player'],['destruction.update(step);','combat'],['worldState?.update(step);','physics'],['accumulator -= step;','effects'],
 ['daylight?.follow(','other'],['const bootContacts =','harbour'],['packets?.sync();','viewSound'],['traffic?.render(view','visibility'],['const submitted = townPass','crowds'],['film?.setLook(','pass'],['hudClock += elapsed;','render'],['requestAnimationFrame(tick);','hud']
]
await page.addInitScript(install)
await page.route(/\/src\/main\.ts(\?.*)?$/,async route=>{
 const response=await route.fetch(),s=await response.text(),i=s.indexOf('function tick(now)'),j=s.indexOf('requestAnimationFrame(tick);',i)
 let body=s.slice(i,j+28)
 for(const [needle,name] of anchors){
  if(!body.includes(needle))throw Error('Missing measurement anchor '+needle)
  body=body.replace(needle,'window.phase("'+name+'");'+needle)
 }
 body=body.replace('frame++;','frame++;window.frameStart(now,renderer);'+(tracking?'window.profileScene=scene;':'')).replace('requestAnimationFrame(tick);','window.frameEnd(simulated,player.position'+(tracking?',view,player.forward':'')+');requestAnimationFrame(tick);')
 await route.fulfill({response,body:s.slice(0,i)+body+s.slice(j+28)})
})
const avg=a=>a.reduce((s,v)=>s+v,0)/a.length
const round=v=>+v.toFixed(3)
const pct=(a,f)=>a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*f)-1]
async function stamp(name,photo=true){
 const s=await snap()
 save(name==='run'?'run-state':name,s)
 const {position,cameraPosition,forward,grounded,flying,quality,pixelRatio,gpuInfoMemory,frame}=s
 const a=s.sandbox
 r.states[name]={frame,position,cameraPosition,forward,grounded,flying,quality,pixelRatio,gpuInfoMemory,selected:a?.selected,energy:a?.storedEnergy,absorbed:a?.absorbed,redirected:a?.redirected,hits:a?.redirectHits,health:s.combat.health,destroyed:s.destruction.destroyed}
 if(photo)await pic(name)
 flush()
 return s
}
async function measure(name,codes,steps,photo=true,events=[]){
 const {frames,end}=await page.evaluate(([c,n,e])=>window.measure(c,n,e),[codes,steps,events])
 save(name+'-frames',frames)
 const rows=frames.slice(1),values=k=>rows.map(q=>q[k]).filter(Number.isFinite)
 const ds=values('delta'),gs=values('gpu')
 const a={n:ds.length,avg:round(avg(ds)),p50:round(pct(ds,.5)),p95:round(pct(ds,.95)),fps:round(1000/avg(ds)),gpu:gs.length?round(avg(gs)):null,timed:gs.length,end}
 for(const k of ['cpu','calls','triangles',...anchors.map(a=>a[1])])a[k]=round(avg(rows.map(q=>q[k]||0)))
 r.results[name]=a
 console.log(name,JSON.stringify([a.n,a.avg,a.fps,a.p95,a.cpu,a.gpu,a.calls,a.triangles,end.map(round)]))
 await mem(name)
 await stamp(name,photo)
}
try{
 r.edge=browser.version()
 await mem('initial')
 if(!stress)await start()
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:120000})
 await page.waitForFunction(()=>window.firstTick&&window.__doom&&document.querySelector('.de-roam:enabled'),null,{timeout:150000,polling:100})
 r.startup=await page.evaluate(()=>({ready:performance.now(),firstTick:window.firstTick,gpu:window.profileGPU,requests:performance.getEntriesByType('resource').length,mb:performance.getEntriesByType('resource').reduce((a,b)=>a+b.transferSize,0)/1048576}))
 console.log('startup',r.startup)
 if(!stress)await stop('startup')
 await stamp('title',tracking)
 if(tracking&&!corridors){
  await sleep(680)
  save('orbit',(await snap()).skyline)
 }
 if(!r.startup.gpu[0].includes('NVIDIA'))throw Error('Unexpected adapter')
 await page.locator('.de-roam').click({timeout:20000})
 await page.mouse.move(640,360)
 await sleep(3000)
 const spawn=await stamp('spawn')
 console.log('roam',spawn.quality,spawn.map,spawn.patrol?.paused,spawn.feel?.mode)
 if(spawn.patrol?.paused)throw Error('Paused during measurement')
 if(tracking&&!corridors){
  const {materialReport}=await import('./skyline-check.mjs')
  save('materials',await page.evaluate(materialReport))
 }
 if(stress){
   const {sustained}=await import('./sustained.mjs')
   if(!corridors)await sustained({page,measure,stamp,key,sleep,save,start,stop,flush,r})
   else {
    // Same two input traces, without repeating the full stress pass.
    await key('t');await sleep(900)
    const m=page.mouse
    for(let i=0;i<3;i++){
     await m.move(960,540);await m.down({button:'right'});await m.move(1188,540);await m.up({button:'right'})
    }
    await m.move(960,540);await sleep(450);await key('f')
    await measure('flight',['KeyW','ShiftLeft'],330,false,[[0,'Space',true],[128,'Space',false]])
    await key('t');await sleep(900)
   }
   if(tracking){
    await measure('tracking',['KeyW'],225,false,[[42,'ShiftLeft',true],[74,'KeyD',true],[95,'KeyD',false],[101,'KeyF'],[105,'Space',true],[135,'Space',false],[156,'ShiftLeft',false],[161,'KeyF'],[172,'KeyW',false]])
    await key('t');await sleep(510)
    await stamp('return',false)
   }
 }else{
 await measure('street',[],240,false)
 await measure('run',['ShiftLeft','KeyW'],150)
 await measure('cross',['KeyD'],96)
 await key('f')
 await measure('rise',['Space'],136)
 await measure('flight',['KeyW'],180)
 await measure('hover',[],180)
 await start()
 await sleep(2400)
 await stop('sky')
 await key('t')
 await sleep(2200)
 await start()
 await sleep(2600)
 await stop('ground')
 await stamp('reset')
 if(version==='after'){
   const {check}=await import('./profile-actions.mjs')
   await check({page,snap,stamp,key,pic,r,save,flush,sleep,measure,mem})
 }
 }
}catch(e){
 r.failure=String(e.stack).slice(0,1200)
 console.log(r.failure)
 await pic('failure').catch(()=>{})
 process.exitCode=1
}finally{
 flush()
 console.log('done',r.errors.length,'errors',r.warnings.length,'warnings')
 await browser.close()
}
