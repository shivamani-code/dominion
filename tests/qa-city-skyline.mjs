// Same-source A/B lighting comparison: only isolated stage main response is swapped.
import{chromium}from'playwright';import{mkdir,writeFile}from'node:fs/promises';import{freemem}from'node:os';
const BASE='http://127.0.0.1:5216/',out='docs/qa-skyline/run';await mkdir(out,{recursive:true});
const url=BASE+'?map=town10&quality=medium&physics=cpu&feel=1&sandbox=1&world=1&time=evening&mute=1',r={url,utc:new Date().toISOString(),resolution:'1280x720 Medium actual game',views:{},checks:{},errors:[],warnings:[]};
if(freemem()<3.4*1024**3)throw Error('Insufficient free system memory for isolated native GPU QA');
let browser,guard;try{
browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});let lows=0;guard=setInterval(()=>{if(freemem()<800*1024**2)lows++;else lows=0;if(lows>=3)browser.close().catch(()=>{})},1300);
for(const mode of ['before','after']){
 const ctx=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1}),p=await ctx.newPage();
 p.on('pageerror',e=>r.errors.push(mode+': '+String(e)));p.on('console',m=>{if(m.type()==='error')r.errors.push(mode+': '+m.text().slice(0,360));else if(m.type()==='warning')r.warnings.push(m.text().slice(0,200))});
 await p.route('**/src/main.ts*',async route=>{const res=await route.fetch(mode==='before'?{url:BASE+'src/main-before-skyline.ts'}:{});let str=await res.text();
 str=str.replace('cityNight?.update(player.position, frame, camera.quaternion)', 'cityNight?.update(player.position, frame, (globalThis.__skyQAView || camera).quaternion)').replace('renderer.render(scene, view)','renderer.render(scene, globalThis.__skyQAView || view)').replace('ready = true;',`Object.assign(globalThis,{__skyQA:{scene,renderer,T:THREE,camera,player}});ready = true;`);await route.fulfill({response:res,body:str})});
 await p.goto(url);await p.waitForFunction(()=>window.__doom?.snapshot().ready&&window.__skyQA,null,{timeout:150000});await p.waitForTimeout(900);
 const snap=()=>p.evaluate(()=>__doom.snapshot());const init=await snap();if(!r.adapter)r.adapter=await p.evaluate(async()=>{const a=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});return{vendor:a.info.vendor,architecture:a.info.architecture,fallback:a.info.isFallbackAdapter}});
 const view=async(shot,time)=>{const coords=await p.evaluate(shot=>{const {T,player,scene}=__skyQA,pos=player.position,c=new T.PerspectiveCamera(shot==='air'?58:57,16/9,.05,365);if(shot==='air'){
   // Reproducible player-relative unaltered scene; the real avatar flew here using input.
   c.position.set(pos.x+17,pos.y+9,pos.z+5.8);c.lookAt(pos.x-58,pos.y-27,pos.z-2.7);
 }else{c.position.set(pos.x+1.3,pos.y+2.25,pos.z+2.6);c.lookAt(pos.x-17,pos.y+5,pos.z-24)}
 c.updateMatrixWorld();globalThis.__skyQAView=c;const hud=document.querySelector('.doom-hud');hud.style.visibility='hidden';return{camera:c.position.toArray(),quaternion:c.quaternion.toArray(),avatar:pos.toArray()};},shot);await p.waitForTimeout(300);await p.screenshot({path:out+'/'+mode+'-'+time+'-'+shot+'.jpg',quality:95,type:'jpeg'});return coords;};
 const clear=()=>p.evaluate(()=>{delete globalThis.__skyQAView;document.querySelector('.doom-hud').style.visibility=''});
 const perf=()=>p.evaluate(()=>new Promise(resolve=>{const a=[];let last,done=false;function stop(){if(done)return;done=true;const s=a.slice().sort((x,y)=>x-y);resolve({frames:a.length,fps:a.length?1000*a.length/a.reduce((x,y)=>x+y,0):0,p95:s[Math.ceil(a.length*.95)-1],over33:a.filter(x=>x>33.4).length})}function loop(t){if(done)return;if(last!==undefined)a.push(t-last);last=t;if(a.length>=160)stop();else requestAnimationFrame(loop)}requestAnimationFrame(loop);setTimeout(stop,11000)}));
 let m=r.views[mode]={initial:{map:init.map,lighting:init.lighting,cityNight:init.cityNight,quality:init.quality,renderBackend:init.renderBackend,position:init.position,colliders:init.destruction.exactColliders,environment:init.environmentStats?.asset},evening:{}};
 m.evening.street=await view('street','evening');await clear();
 // Input-based real flight, not a fake inserted avatar into a still.
 await p.keyboard.press('f');await p.waitForTimeout(140);await p.keyboard.down('Space');try{await p.waitForFunction(()=>__doom.snapshot().position[1]>=43,null,{timeout:15000,polling:40})}finally{await p.keyboard.up('Space')}
 // settle and keep actual flying pose
 await p.waitForTimeout(350);let fly=await snap();m.evening.flight=fly.position;m.evening.air=await view('air','evening');m.evening.perf=await perf();
 r.checks[mode+'Flight']=fly.flying&&fly.position[1]>30;
 if(mode==='after'){
  await clear();await p.keyboard.press('n');await p.waitForFunction(()=>__doom.snapshot().lighting.time==='night'&&document.querySelector('[data-action=time] b').textContent==='Night',null,{timeout:18000});await p.waitForTimeout(500);
  const n=await snap();m.night={state:n.cityNight,lighting:n.lighting,air:await view('air','night')};m.night.perf=await perf();
  await clear();await p.keyboard.press('t');await p.waitForTimeout(300);m.night.street=await view('street','night');
  r.checks.liveTimeSwitch=n.cityNight.time==='night'&&n.flying;r.checks.roomCards=n.cityNight.litRoomMaterials>m.initial.cityNight.litRoomMaterials-1&&n.cityNight.farHaloCount>0;
 }
 console.log(mode,JSON.stringify({city:m.initial.cityNight,evening:m.evening.perf,flight:m.evening.flight,night:m.night?.perf}).slice(0,900));await ctx.close();
}
r.checks.expandedRooms=r.views.after.initial.cityNight.litRoomMaterials>r.views.before.initial.cityNight.litRoomMaterials;
r.checks.sameColliders=r.views.before.initial.colliders===r.views.after.initial.colliders;
r.checks.nvidia=r.adapter.vendor==='nvidia'&&!r.adapter.fallback;r.checks.noErrors=!r.errors.length;
}catch(e){r.failure=String(e);console.log(r.failure);process.exitCode=1}finally{clearInterval(guard);await browser?.close();await writeFile(out+'/report.json',JSON.stringify(r,null,2));console.log(JSON.stringify({checks:r.checks,errors:r.errors,warnings:r.warnings.slice(0,5),failure:r.failure}))}
if(!Object.values(r.checks).every(Boolean))process.exitCode=1;