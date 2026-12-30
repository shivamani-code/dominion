// Optional 1080p pass for profile-harbour.mjs --stress. Collect a small GPU
// breakdown outside measured frames. Keep each segment on the same fixed
// simulation clock as movement rather than dispatching from a Node timer.
async function inspect(){
 const r=window.profileRenderer,gl=r.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
 if(!ext)return null
 const orig=r.render,shadow=r.shadowMap.render,direct=r.renderBufferDirect
 let pass='',now=0,count=0,q=null
 const pending=[],draws=[],timings={}
 function split(label){
  if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push([pass,q]);q=null}
  pass=label
  if(label){q=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,q)}
 }
 const next=()=>new Promise(res=>requestAnimationFrame(res))
 try{
  r.shadowMap.render=function(...args){
   if(now===1)split('shadow')
   shadow.apply(this,args)
   if(now===1)split('scene')
  }
  r.render=function(...args){
   const i=now++
   if(i>0)split(['','contact','optics','finish'][i]||'other')
   orig.apply(this,args);split('')
  }
  r.renderBufferDirect=function(c,s,g,m,o,group){
   const before=r.info.render.triangles
   direct.call(this,c,s,g,m,o,group)
   if(count===0)draws.push([pass,o.name,o.parent?.name,m.name,m.type,m.id,r.info.render.triangles-before,o.isInstancedMesh?o.count:0,g.id,m.transparent,o.isSkinnedMesh||false])
  }
  for(;count<12;count++){now=0;await next()}
 }finally{r.render=orig;r.shadowMap.render=shadow;r.renderBufferDirect=direct}
 for(let k=0;k<8&&pending.length&&!gl.getQueryParameter(pending.at(-1)[1],gl.QUERY_RESULT_AVAILABLE);k++)await next()
 for(const [k,timer] of pending){
  if(gl.getQueryParameter(timer,gl.QUERY_RESULT_AVAILABLE))(timings[k]??=[]).push(gl.getQueryParameter(timer,gl.QUERY_RESULT)*1e-6)
  gl.deleteQuery(timer)
 }
 return {timings,draws}
}
export async function sustained({page,measure,stamp,key,sleep,save,start,stop,flush,r}){
 const record=async(name,keys,duration,events=[])=>{
  await start()
  await measure(name,keys,duration,true,events)
  await stop(name)
  save(name+'-gpu',await page.evaluate(inspect))
  r.links=await page.evaluate(()=>window.linkStalls)
  flush()
 }
 const cast=(slot,at,hold)=>[[at,slot===11?'Minus':'Digit'+(slot%10)],[at+2,'mouse',true],[at+2+hold,'mouse',false]]
 const reset=async()=>{await key('t');await sleep(900)}
 await record('street',[],180)
 await reset()
 const m=page.mouse
 for(let i=0;i<3;i++){
  await m.move(960,540);await m.down({button:'right'});await m.move(1188,540);await m.up({button:'right'})
 }
 await m.move(960,540);await sleep(450);await key('f')
 await record('flight',['KeyW','ShiftLeft'],330,[[0,'Space',true],[128,'Space',false]])
 await reset()
 await record('combat',[],355,[...cast(2,5,42),...cast(3,72,53),...cast(6,156,50),...cast(4,226,108)])
 await reset()
 await record('breakage',[],360,[...cast(1,6,67),...cast(5,100,64),...cast(8,195,100),...cast(11,316,35)])
 await record('debris',[],200)
 await reset();await stamp('reset')
}
