// Opt-in native traffic QA. Actual browser controls only; screenshot camera/read
// queries are isolated in this test response. No injected movement or damage.
import{chromium}from'playwright';import{mkdir,writeFile}from'node:fs/promises';import{freemem}from'node:os';import{execFileSync}from'node:child_process';
const out='docs/qa-living-city/'+(process.env.TRAFFIC_LABEL||'native-confirmation'),base=process.env.TRAFFIC_URL||'http://127.0.0.1:5216/';
await mkdir(out,{recursive:true});const url=base+'?map=town10&quality=medium&physics=cpu&feel=1&sandbox=1&world=1&time=evening&traffic=1&cityShells=1&mute=1';
const r={url,utc:new Date().toISOString(),viewport:'1280x720 Medium DPR1',checks:{},errors:[],warnings:[],views:{},gpu:[]};
const gpu=label=>{try{const a=execFileSync('nvidia-smi',['--query-gpu=memory.used,memory.free,utilization.gpu','--format=csv,noheader,nounits'],{encoding:'utf8',windowsHide:true,timeout:2500}).trim().split(',').map(Number);r.gpu.push({label,usedMiB:a[0],freeMiB:a[1],util:a[2],freeRamMB:freemem()/1024**2});return a;}catch{return null}};
let browser,guard;if(freemem()<3.8*1024**3)throw Error('Native traffic memory safety gate');const pre=gpu('start');if(!pre||pre[1]<1700)throw Error('GPU safety gate');
try{
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});let low=0;
 guard=setInterval(()=>{const f=freemem()/1024**2;r.minFreeRamMB=Math.min(r.minFreeRamMB??f,f);if(f<1200)low++;else low=0;if(low>=3)browser.close().catch(()=>{})},1800);
 const p=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
 p.on('pageerror',e=>r.errors.push(String(e)));p.on('console',m=>{if(m.type()==='error')r.errors.push(m.text().slice(0,450));else if(m.type()==='warning')r.warnings.push(m.text().slice(0,350))});
 await p.route('**/src/main.ts*',async route=>{const res=await route.fetch();let str=await res.text();str=str.replace('renderer.render(scene, view)','renderer.render(scene,globalThis.__trafficView||view)').replace('traffic?.render(view, player.position)','traffic?.render(globalThis.__trafficView||view,player.position)').replace('ready = true;',`Object.assign(globalThis,{__trafficQA:{scene,T:THREE,camera,player,environment}});ready = true;`);await route.fulfill({response:res,body:str})});
 await p.goto(url);await p.waitForFunction(()=>window.__doom?.snapshot().ready&&window.__trafficQA,null,{timeout:180000});await p.waitForTimeout(120);
 const snap=()=>p.evaluate(()=>__doom.snapshot());const init=await snap();r.initial={city:init.cityNight?.whiteWindows,traffic:init.traffic,backend:init.renderBackend,position:init.position};if(!init.traffic)throw Error('Traffic source models absent from active stage');
 r.checks.authoredCars=init.traffic.vehicles===26&&init.traffic.rotatingWheelBatches===16&&init.traffic.sourceTriangleCounts[0]>28000;
 r.checks.realHeadlights=init.traffic.visibleHeadLamps===52;
 r.checks.correctedPaint=await p.evaluate(()=>{const {scene}=__trafficQA;return ['Traffic SM_SeatLeon_MI_BodyWStaticMesh4','Traffic SM_MiniCooperS_MI_BodyWStaticMesh7'].every(name=>{const m=scene.getObjectByName(name)?.material;return m?.isMeshPhysicalMaterial&&m.map===null&&m.normalMap===null&&Math.abs(m.clearcoat-.58)<.001})});
 r.adapter=await p.evaluate(async()=>{const a=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});return {vendor:a.info.vendor,architecture:a.info.architecture,fallback:a.info.isFallbackAdapter}});
 console.log('Ready',JSON.stringify({traffic: init.traffic.vehicles,batches:init.traffic.batches,wheels:init.traffic.rotatingWheelBatches,light:init.traffic.activeHeadlight}));
 const perf=()=>p.evaluate(()=>new Promise(resolve=>{const a=[];let last,done=false;function stop(){if(done)return;done=true;const s=a.slice().sort((x,y)=>x-y);resolve({frames:a.length,fps:a.length?1000*a.length/a.reduce((x,y)=>x+y,0):0,p95:s[Math.ceil(a.length*.95)-1],over33:a.filter(x=>x>33.4).length})}function loop(t){if(done)return;if(last!==undefined)a.push(t-last);last=t;if(a.length>=160)stop();else requestAnimationFrame(loop)}requestAnimationFrame(loop);setTimeout(stop,11000)}));
 const photo=async(kind,name)=>{
  const result=await p.evaluate(kind=>{const {T,player}=__trafficQA,pos=player.position,c=new T.PerspectiveCamera(59,16/9,.05,365);
   if(kind==='air'){c.position.set(pos.x+5.2,pos.y+2.3,pos.z+2.15);c.lookAt(pos.x-43,pos.y-18.5,pos.z-5.6)}
   else if(kind==='street'){c.position.set(pos.x-5.0,2.9,-14.25);c.lookAt(pos.x+45,1.7,-9.4)}
   else{c.position.set(pos.x+2,pos.y+1.9,pos.z+3);c.lookAt(pos.x,pos.y+1,pos.z-12)}
   c.updateMatrixWorld();globalThis.__trafficView=c;document.querySelector('.doom-hud').style.visibility='hidden';return{camera:c.position.toArray(),avatar:pos.toArray()};},kind);
  await p.waitForTimeout(240);await p.screenshot({path:out+'/'+name+'.jpg',type:'jpeg',quality:94});
  await p.evaluate(()=>{delete globalThis.__trafficView;document.querySelector('.doom-hud').style.visibility=''});return result;
 };
 // Normal WALK from spawn median into the actual westbound lane. No position mutation.
 await p.mouse.click(640,360,{button:'right'});r.walkTrace=[];await p.keyboard.down('w');try{for(let i=0;i<20;i++){await p.waitForTimeout(180);const s=await snap(),near=s.traffic.agents.filter(a=>Math.hypot(a.position[0]-s.position[0],a.position[2]-s.position[2])<7);r.walkTrace.push({position:s.position,forward:s.forward,time:s.traffic.time,near});if(s.position[2]<-11||s.position[2]<-9.9&&near.some(a=>a.speed<.8&&a.reason==='player'))break}}finally{await p.keyboard.up('w')}
 await p.waitForTimeout(200);r.playerInLane=(await snap()).position;r.checks.actualEntry=r.playerInLane[2]<-9.9;if(!r.checks.actualEntry)throw Error('Normal W did not approach exact lane; see walkTrace');
 await p.waitForFunction(()=>{const s=__doom.snapshot();return s.traffic.agents.some(a=>a.reason==='player'&&a.speed<.8&&Math.hypot(a.position[0]-s.position[0],a.position[2]-s.position[2])<8)},null,{timeout:22000,polling:70});
 const stopped=await snap();const car=stopped.traffic.agents.filter(a=>a.reason==='player'&&a.speed<.8).sort((a,b)=>Math.hypot(a.position[0]-stopped.position[0],a.position[2]-stopped.position[2])-Math.hypot(b.position[0]-stopped.position[0],b.position[2]-stopped.position[2]))[0];
 r.yieldWitness={car,player:stopped.position};r.checks.actualPlayerYield=!!car&&car.speed<.8&&car.braking;
 // Read the actual game world query at the car's visible oriented front face;
 // compare it to OBB entry, not a distant invisible block.
 r.yieldWitness.query=await p.evaluate(a=>{const {T,player}=__trafficQA,o=player.position.clone();o.y=.95;const target=new T.Vector3(a.position[0],.95,a.position[2]),dir=target.clone().sub(o).normalize(),distance=o.distanceTo(target);const axis=new T.Vector3(a.heading[0],0,a.heading[2]);const side=new T.Vector3(-axis.z,0,axis.x);const dx=o.clone().sub(target),half=[a.model===0?1.86:2.03,a.model===0?.89:.87];let lo=0,hi=distance;for(const [i,b] of [axis,side].entries()){const d=dir.dot(b),x=dx.dot(b);if(Math.abs(d)<1e-7)continue;const v1=(-half[i]-x)/d,v2=(half[i]-x)/d;lo=Math.max(lo,Math.min(v1,v2));hi=Math.min(hi,Math.max(v1,v2))}return{distanceToCenter:distance,actual:player.raycastWorld(o,dir,distance+1),expected:lo,valid:hi>=lo};},car);
 const qr=r.yieldWitness.query;r.checks.actualColliderAtVisibleCar=qr.valid&&Number.isFinite(qr.actual)&&Math.abs(qr.actual-qr.expected)<.18;
 // Look toward the stopped visible car via ordinary RMB mouse input.
 async function drag(dx,dy){while(Math.abs(dx)>.6||Math.abs(dy)>.6){const x=Math.max(-260,Math.min(260,dx)),y=Math.max(-150,Math.min(150,dy));await p.mouse.move(640,360);await p.mouse.down({button:'right'});await p.mouse.move(640+x,360+y,{steps:5});await p.mouse.up({button:'right'});dx-=x;dy-=y}await p.waitForTimeout(180)}
 const aim=Math.atan2(car.position[0]-stopped.position[0],-(car.position[2]-stopped.position[2])),curr=Math.atan2(stopped.forward[0],-stopped.forward[2]);await drag(Math.atan2(Math.sin(aim-curr),Math.cos(aim-curr))/.0023,Math.asin(stopped.forward[1])/.00215);
 await p.screenshot({path:out+'/actual-car-yields-player.jpg',type:'jpeg',quality:95});r.views.yielding=await photo('street','evening-car-and-doom-stop');
 const stoppedCurrent=(await snap()).traffic.agents.find(a=>a.id===car.id);r.views.paint=await p.evaluate(a=>{const{T,player}=__trafficQA,dx=a.heading[0],dz=a.heading[2],o=new T.Vector3(...a.position),c=new T.PerspectiveCamera(49,16/9,.05,300);c.position.set(o.x+dx*4.5+dz*2.85,2.05,o.z+dz*4.5-dx*2.85);c.lookAt(o.x,.82,o.z);c.updateMatrixWorld();globalThis.__trafficView=c;document.querySelector('.doom-hud').style.visibility='hidden';return{camera:c.position.toArray(),car:a.id,avatar:player.position.toArray()};},stoppedCurrent);await p.waitForTimeout(300);await p.screenshot({path:out+'/corrected-car-paint.jpg',type:'jpeg',quality:95});await p.evaluate(()=>{delete globalThis.__trafficView;document.querySelector('.doom-hud').style.visibility=''});
 // Return from the lane onto original median. Moving collision follows same car.
 const st=await snap(),yaw=Math.atan2(st.forward[0],-st.forward[2]);const want=Math.PI;await drag(Math.atan2(Math.sin(want-yaw),Math.cos(want-yaw))/.0023,Math.asin(st.forward[1])/.00215);
 r.retreatTrace=[];await p.keyboard.down('w');try{for(let i=0;i<26;i++){await p.waitForTimeout(180);const x=await snap();r.retreatTrace.push({position:x.position,forward:x.forward});if(x.position[2]>-8.9)break}}finally{await p.keyboard.up('w')}
 await p.waitForFunction(({id,travel})=>__doom.snapshot().traffic.agents.some(a=>a.id===id&&a.travel>travel+3&&a.speed>1),{id:car.id,travel:car.travel},{timeout:12000,polling:80});
 r.yieldWitness.resume=(await snap()).traffic.agents.find(a=>a.id===car.id);r.checks.resumesAfterPlayer=r.yieldWitness.resume.travel>car.travel+3;

 r.views.evening={street:await photo('street','evening-driving-avenue'),perf:await perf()};gpu('street-performance');
 const moved=await snap();r.checks.actualMovement=moved.traffic.totalDistance>init.traffic.totalDistance+40&&moved.traffic.agents.some((a,i)=>a.travel>init.traffic.agents[i].travel+6);
 await p.screenshot({path:out+'/evening-real-game.jpg',type:'jpeg',quality:94});
 // A separate actual 3.4s compositor capture proves movement (not counted in FPS).
 if(process.env.TRAFFIC_RECORD!=='0'){
  await p.evaluate(()=>{const {T,player}=__trafficQA,pos=player.position,c=new T.PerspectiveCamera(59,16/9,.05,365);c.position.set(pos.x-5.0,2.9,-14.25);c.lookAt(pos.x+45,1.7,-9.4);c.updateMatrixWorld();globalThis.__trafficView=c;document.querySelector('.doom-hud').style.visibility='hidden';});
  const client=await p.context().newCDPSession(p),frames=[];const cb=e=>{client.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{});frames.push({time:e.metadata.timestamp??Date.now()/1000,bytes:Buffer.from(e.data,'base64')})};
  client.on('Page.screencastFrame',cb);await client.send('Page.startScreencast',{format:'jpeg',quality:85,maxWidth:1280,maxHeight:720,everyNthFrame:2});await p.waitForTimeout(3400);await client.send('Page.stopScreencast');client.off('Page.screencastFrame',cb);await client.detach();
  await mkdir(out+'/clip-frames',{recursive:true});const lines=[];for(let i=0;i<frames.length;i++){const file='f'+String(i).padStart(4,'0')+'.jpg';await writeFile(out+'/clip-frames/'+file,frames[i].bytes);lines.push("file '"+file+"'");if(i+1<frames.length)lines.push('duration '+Math.max(.002,frames[i+1].time-frames[i].time).toFixed(6));}if(frames.length)lines.push("file 'f"+String(frames.length-1).padStart(4,'0')+".jpg'");await writeFile(out+'/clip-frames/timeline.txt',lines.join('\n'));r.clip={frames:frames.length,duration:frames.length>1?frames.at(-1).time-frames[0].time:0,method:'actual CDP composited game frames'};
  await p.evaluate(()=>{delete globalThis.__trafficView;document.querySelector('.doom-hud').style.visibility=''});
 }
 await p.keyboard.press('n');await p.waitForFunction(()=>__doom.snapshot().lighting.time==='night'&&__doom.snapshot().traffic?.mode==='night',null,{timeout:20000});
 const night=await snap();r.checks.liveNight=night.traffic.mode==='night'&&night.traffic.visibleHeadLamps===52;
 await p.waitForTimeout(500);await p.waitForFunction(()=>__doom.snapshot().traffic.agents.some(a=>a.position[0]>3&&a.position[0]<14&&Math.abs(a.position[2]+11.5)<2),null,{timeout:10000,polling:100}).catch(()=>{});r.views.night={street:await photo('street','night-driving-avenue')};gpu('night-street');
 await p.keyboard.press('f');await p.waitForTimeout(400);await p.keyboard.down('Space');try{await p.waitForFunction(()=>__doom.snapshot().position[1]>=43,null,{timeout:18000,polling:60})}finally{await p.keyboard.up('Space')}
 await p.waitForTimeout(350);r.views.night.aerial=await photo('air','night-aerial-moving-traffic');r.views.night.perf=await perf();gpu('night-aerial');r.checks.flightStillWorks=(await snap()).flying;
 await p.keyboard.press('t');await p.waitForTimeout(500);const end=await snap();r.reset={position:end.position,agents:end.traffic.agents.slice(0,3),distance:end.traffic.totalDistance};
 r.checks.resetPreservesActors=end.traffic.vehicles===26&&end.traffic.agents.every((a,i)=>a.id===init.traffic.agents[i].id)&&end.traffic.totalDistance<200;r.checks.nvidia=r.adapter.vendor==='nvidia'&&!r.adapter.fallback;r.checks.noErrors=r.errors.length===0;
}catch(e){r.failure=String(e);process.exitCode=1}finally{clearInterval(guard);await browser?.close();await writeFile(out+'/report.json',JSON.stringify(r,null,2));console.log(JSON.stringify({checks:r.checks,views:r.views,yield:r.yieldWitness,errors:r.errors,warnings:r.warnings.slice(0,6),failure:r.failure}).slice(0,4800))}
if(!Object.values(r.checks).every(Boolean))process.exitCode=1;


