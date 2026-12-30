// Native validation of real CARLA walkers in original Town10, ordinary user
// inputs for approach/walker reaction. Read-only scene/camera instrumentation
// only in this isolated test, never shipped into the game.
import{chromium}from'playwright';import{mkdir,writeFile}from'node:fs/promises';import{freemem}from'node:os';import{execFileSync,execFile}from'node:child_process';
const out='docs/qa-pedestrians/native',base=process.env.PEDESTRIAN_URL||'http://127.0.0.1:5217/';await mkdir(out,{recursive:true});
const url=base+'?map=town10&quality=medium&physics=cpu&feel=1&sandbox=1&world=1&time=evening&traffic=1&pedestrians=1&cityShells=1&mute=1';
const r={url,viewport:'1280x720 Medium DPR1',checks:{},errors:[],warnings:[],views:{},gpu:[],approach:[]};let browser,guard;
const gpu=label=>{try{const a=execFileSync('nvidia-smi',['--query-gpu=memory.used,memory.free,utilization.gpu','--format=csv,noheader,nounits'],{encoding:'utf8',windowsHide:true,timeout:2500}).trim().split(',').map(Number);r.gpu.push({label,usedMiB:a[0],freeMiB:a[1],util:a[2],freeRamMB:freemem()/1048576});return a}catch{return null}};
try{
 const pre=gpu('start');if(freemem()<4.0*1024**3||!pre||pre[1]<1800)throw Error('Native pedestrian resource safety gate');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});let low=0,polls=0,lowGpu=0,checking=false;guard=setInterval(()=>{
   const free=freemem()/1048576;r.minFreeRamMB=Math.min(r.minFreeRamMB??free,free);if(free<1400)low++;else low=0;
   if(low>=3){r.resourceAbort='RAM safety limit';browser.close().catch(()=>{});return}
   if(!checking){checking=true;execFile('netstat.exe',['-an','-p','tcp'],{windowsHide:true,timeout:2500},(err,stdout)=>{checking=false;if(!err&&stdout.split(/\r?\n/).some(line=>/:5197\s/i.test(line)&&/ESTABLISHED/i.test(line))){r.resourceAbort='Live user preview 5197 became active; released GPU';browser.close().catch(()=>{})}})}
   if(++polls%4===0)execFile('nvidia-smi',['--query-gpu=memory.free','--format=csv,noheader,nounits'],{windowsHide:true,timeout:2000},(err,out)=>{if(err)return;const m=Number(out.trim());r.minFreeVramMiB=Math.min(r.minFreeVramMiB??m,m);if(m<125)lowGpu++;else lowGpu=0;if(lowGpu>=2){r.resourceAbort='VRAM safety limit';browser.close().catch(()=>{})}})
 },1600);
 const p=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
 p.on('pageerror',e=>r.errors.push(String(e)));p.on('console',m=>{if(m.type()==='error')r.errors.push(m.text().slice(0,500));else if(m.type()==='warning')r.warnings.push(m.text().slice(0,300))});
 await p.route('**/src/main.ts*',async route=>{const res=await route.fetch();let s=await res.text();
   s=s.replace(/renderer\.render\(scene,\s*view\)/,'renderer.render(scene,globalThis.__pedView||view)').replace(/traffic\?\.render\(view,\s*player\.position\)/,'traffic?.render(globalThis.__pedView||view,player.position)').replace(/pedestrians\?\.render\(view,\s*player\.position,\s*elapsed,\s*paused\)/,'pedestrians?.render(globalThis.__pedView||view,player.position,elapsed,paused)').replace(/ready\s*=\s*true;/,'Object.assign(globalThis,{__pedQA:{scene,T:THREE,player,camera}});ready=true;');
   await route.fulfill({response:res,body:s});
 });
 await p.goto(url);await p.waitForFunction(()=>window.__doom?.snapshot().ready&&window.__pedQA&&window.__doom.snapshot().pedestrians?.people===12,null,{timeout:180000});
 const snap=()=>p.evaluate(()=>__doom.snapshot()),init=await snap(),agent=id=>snap().then(s=>s.pedestrians.agents.find(a=>a.id===id));
 r.initial={people:init.pedestrians,traffic:init.traffic.vehicles,renderBackend:init.renderBackend,position:init.position};
 r.adapter=await p.evaluate(async()=>{const a=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});return{vendor:a.info.vendor,architecture:a.info.architecture,fallback:a.info.isFallbackAdapter}});
 r.checks.nvidia=r.adapter.vendor==='nvidia'&&!r.adapter.fallback;
 r.checks.actualAuthoredPeople=init.pedestrians.sourceJoints===66&&init.pedestrians.people===12&&init.pedestrians.sourceTriangles[0]===15917&&init.pedestrians.sourceTriangles[1]===23500&&init.traffic.vehicles===26;
 console.log('Ready '+JSON.stringify({people:init.pedestrians.people,sourceJoints:init.pedestrians.sourceJoints,vehicles:init.traffic.vehicles}));
 // Observe actual running scene state over time; no mutation of game state.
 await p.evaluate(()=>{globalThis.__pedObserved=[];globalThis.__pedWatcher=setInterval(()=>{const s=__doom.snapshot(),a=s.pedestrians.agents;for(const car of s.traffic.agents)if(car.reason==='pedestrian'&&car.speed<.9){const nearby=a.filter(x=>x.crossing&&Math.hypot(x.position[0]-car.position[0],x.position[2]-car.position[2])<7);if(nearby.length&&!__pedObserved.some(x=>x.car.id===car.id&&Math.abs(x.time-s.traffic.time)<1.5))__pedObserved.push({time:s.traffic.time,car,nearby});}},90)});
 const photo=async(kind,name,id='walker:0:0')=>{
  const v=await p.evaluate(({kind,id})=>{const{T,player}=__pedQA,s=__doom.snapshot(),a=s.pedestrians.agents.find(c=>c.id===id),pos=a.position,c=new T.PerspectiveCamera(kind==='portrait'?46:58,16/9,.05,365);
   if(kind==='portrait'){const side=pos[2]<0?1:-1;c.position.set(pos[0]+a.heading[0]*2.65,pos[1]+1.48,pos[2]+side*3.0);c.lookAt(pos[0],pos[1]+.91,pos[2]);}
   else if(kind==='cross'){const w=__pedObserved.at(-1),car=w.car,b=w.nearby[0];c.position.set(b.position[0]-5.4,3.8,b.position[2]-4.6);c.lookAt((car.position[0]+b.position[0])*.5,.8,(car.position[2]+b.position[2])*.5);}
   else if(kind==='player'){c.position.set(player.position.x+3.4,player.position.y+2.7,player.position.z+3.2);c.lookAt((player.position.x+pos[0])*.5,pos[1]+.85,(player.position.z+pos[2])*.5);}
   else{c.position.set(pos[0]+3.0,2.7,pos[2]+(pos[2]<0?4.1:-4.1));c.lookAt(pos[0]-38,1.8,pos[2]+1);}
   c.updateMatrixWorld();globalThis.__pedView=c;document.querySelector('.doom-hud').style.visibility='hidden';return{camera:c.position.toArray(),person:a,avatar:player.position.toArray()};},{kind,id});
  await p.waitForTimeout(200);await p.screenshot({path:out+'/'+name+'.jpg',type:'jpeg',quality:94});await clear();return v;
 };
 const clear=()=>p.evaluate(()=>{delete globalThis.__pedView;document.querySelector('.doom-hud').style.visibility=''});
 const joint=()=>p.evaluate(()=>{const a=__pedQA.scene.getObjectByName('walker:0:0');let m;a.traverse(o=>{if(o.isSkinnedMesh&&!m)m=o});const b=m.skeleton.bones.find(x=>/foreArm__L$/.test(x.name));return{rotation:b.quaternion.toArray(),joints:m.skeleton.bones.length}});
 const j0=await joint(),who0=await agent('walker:0:0');
 r.views.male=await photo('portrait','actual-male-walker','walker:0:0');await p.waitForTimeout(340);const j1=await joint(),who1=await agent('walker:0:0');
 const rot=2*Math.acos(Math.min(1,Math.abs(j0.rotation.reduce((s,v,i)=>s+v*j1.rotation[i],0))));r.walkEvidence={before:who0,after:who1,jointMotion:rot};
 r.checks.genuineWalking=who1.travel>who0.travel+.15&&rot>.02&&j1.joints===66;
 r.views.female=await photo('portrait','actual-female-walker','walker:2:1');
 // Actual street-level compositor capture, silent; only genuine gameplay.
 await p.evaluate(()=>{const{T}=__pedQA,a=__doom.snapshot().pedestrians.agents.find(q=>q.id==='walker:0:0'),q=a.position,c=new T.PerspectiveCamera(60,16/9,.05,365);c.position.set(q[0]-3.8,2.0,q[2]+3);c.lookAt(q[0]+10,1.16,q[2]+.8);c.updateMatrixWorld();globalThis.__pedView=c;document.querySelector('.doom-hud').style.visibility='hidden';});
 const client=await p.context().newCDPSession(p),frames=[];const cb=e=>{client.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{});frames.push({time:e.metadata.timestamp??Date.now()/1000,bytes:Buffer.from(e.data,'base64')})};
 client.on('Page.screencastFrame',cb);await client.send('Page.startScreencast',{format:'jpeg',quality:85,maxWidth:1280,maxHeight:720,everyNthFrame:2});await p.waitForTimeout(3300);await client.send('Page.stopScreencast');client.off('Page.screencastFrame',cb);await client.detach();await clear();
 await mkdir(out+'/clip-frames',{recursive:true});const concat=[];for(let i=0;i<frames.length;i++){const f='f'+String(i).padStart(4,'0')+'.jpg';await writeFile(out+'/clip-frames/'+f,frames[i].bytes);concat.push("file '"+f+"'");if(i+1<frames.length)concat.push('duration '+Math.max(.002,frames[i+1].time-frames[i].time).toFixed(6));}if(frames.length)concat.push("file 'f"+String(frames.length-1).padStart(4,'0')+".jpg'");await writeFile(out+'/clip-frames/timeline.txt',concat.join('\n'));r.clip={frames:frames.length,duration:frames.length>1?frames.at(-1).time-frames[0].time:0};
 await p.waitForFunction(()=>__pedObserved.length>0,null,{timeout:18000,polling:75}).catch(()=>{});
 r.crossing=await p.evaluate(()=>__pedObserved);r.checks.actualCarYieldsPedestrian=r.crossing.length>0;
 if(r.crossing.length){r.views.crossing=await photo('cross','source-zebra-car-walker');}
 const perf=()=>p.evaluate(()=>new Promise(resolve=>{const a=[];let prev,done=false;const finish=()=>{if(done)return;done=true;const b=a.slice().sort((x,y)=>x-y);resolve({frames:a.length,fps:a.length?1000*a.length/a.reduce((x,y)=>x+y,0):0,p95:b[Math.ceil(b.length*.95)-1]})};function f(t){if(done)return;if(prev!==undefined)a.push(t-prev);prev=t;if(a.length>=160)finish();else requestAnimationFrame(f)}requestAnimationFrame(f);setTimeout(finish,11000)}));
 r.eveningPerf=await perf();gpu('evening');r.views.street=await photo('street','evening-pedestrians-and-traffic');
 // Standard RMB camera aiming and F/W/C movement. No test teleport.
 async function drag(dx,dy){while(Math.abs(dx)>.6||Math.abs(dy)>.6){const x=Math.max(-260,Math.min(260,dx)),y=Math.max(-150,Math.min(150,dy));await p.mouse.move(640,360);await p.mouse.down({button:'right'});await p.mouse.move(640+x,360+y,{steps:5});await p.mouse.up({button:'right'});dx-=x;dy-=y}await p.waitForTimeout(120)}
 async function faceXZ(goal){const s=await snap(),dx=goal[0]-s.position[0],dz=goal[1]-s.position[2],want=Math.atan2(dx,-dz),yaw=Math.atan2(s.forward[0],-s.forward[2]);await drag(Math.atan2(Math.sin(want-yaw),Math.cos(want-yaw))/.0023,Math.asin(s.forward[1])/.00215);}
 async function aim(point){for(let i=0;i<4;i++){const s=await snap(),dx=point[0]-s.cameraPosition[0],dy=point[1]-s.cameraPosition[1],dz=point[2]-s.cameraPosition[2],want=Math.atan2(dx,-dz),yaw=Math.atan2(s.forward[0],-s.forward[2]),pitch=Math.max(-.92,Math.min(.75,Math.atan2(dy,Math.hypot(dx,dz))));await drag(Math.atan2(Math.sin(want-yaw),Math.cos(want-yaw))/.0023,(Math.asin(s.forward[1])-pitch)/.00215)}return (await snap()).aimPoint;}
 async function moveTo(goal,speed,limit){
   for(let i=0;i<limit;i++){const s=await snap(),d=Math.hypot(s.position[0]-goal[0],s.position[2]-goal[1]);r.approach.push({pos:s.position,goal,d,flying:s.flying});if(d<.55)break;await faceXZ(goal);await p.keyboard.down('w');try{await p.waitForTimeout(Math.max(90,Math.min(900,(d-.35)/speed*1000)))}finally{await p.keyboard.up('w')}await p.waitForTimeout(95);}
 }
 const getTarget=async()=>{const s=await snap();return s.pedestrians.agents.filter(a=>!a.crossing&&a.position[2]<-20&&a.position[2]>-24).sort((a,b)=>Math.hypot(a.position[0]-s.position[0],a.position[2]-s.position[2])-Math.hypot(b.position[0]-s.position[0],b.position[2]-s.position[2]))[0]};
 const who=await getTarget();const targetId=who.id;let goal=[who.position[0]+who.heading[0]*5.8,who.position[2]+who.heading[2]*5.8];
 await p.mouse.click(640,360,{button:'right'});await p.keyboard.press('f');await p.waitForTimeout(200);await p.keyboard.down('Space');try{await p.waitForFunction(()=>__doom.snapshot().position[1]>3.2,null,{timeout:8000,polling:50})}finally{await p.keyboard.up('Space')}
 await moveTo(goal,10.5,10);
 // Align to actual source sidewalk and land using the original flight system.
 await p.keyboard.down('c');try{await p.waitForFunction(()=>__doom.snapshot().position[1]<.38&&!__doom.snapshot().flying,null,{timeout:8500,polling:50})}catch(e){r.landNote=String(e)}finally{await p.keyboard.up('c')}
 let attempt=0;
 for(;attempt<3;attempt++){
   const s=await snap(),a=s.pedestrians.agents.find(x=>x.id===targetId);
   if(a.reason==='player'&&Math.hypot(s.position[0]-a.position[0],s.position[2]-a.position[2])<3)break;
   if(s.flying)break;
   goal=[a.position[0]+a.heading[0]*1.05,a.position[2]+a.heading[2]*1.05];await moveTo(goal,1.7,4);
   try{await p.waitForFunction(id=>{const x=__doom.snapshot(),a=x.pedestrians.agents.find(q=>q.id===id);return a.reason==='player'&&Math.hypot(x.position[0]-a.position[0],x.position[2]-a.position[2])<3},targetId,{timeout:3500,polling:80});break}catch{}
 }
 const near=await snap(),walker=near.pedestrians.agents.find(x=>x.id===targetId);r.playerWitness={position:near.position,walker};
 r.checks.ordinaryPlayerApproaches=!near.flying&&Math.hypot(walker.position[0]-near.position[0],walker.position[2]-near.position[2])<3.4;
 r.checks.actualPlayerYield=walker.reason==='player'&&walker.speed<.65;
 if(r.checks.ordinaryPlayerApproaches){
   const qry=await p.evaluate(a=>{const{T,player}=__pedQA,o=player.position.clone().add(new T.Vector3(0,.92,0)),center=new T.Vector3(a.position[0],o.y,a.position[2]),d=center.clone().sub(o).normalize(),distance=o.distanceTo(center);const hit=player.raycastWorld(o,d,distance+.3);return{distance,hit}},walker);
   r.playerWitness.query=qry;r.checks.realCollider=typeof qry.hit==='number'&&qry.hit>=Math.max(0,qry.distance-.40)&&qry.hit<=qry.distance-.10;
   await faceXZ([walker.position[0],walker.position[2]]);await p.screenshot({path:out+'/actual-player-pedestrian-gameplay.jpg',type:'jpeg',quality:95});r.views.player=await photo('player','player-and-authorized-human',targetId);
   // Move aside along the actual sidewalk to free the same NPC.
   const side=[near.position[0],near.position[2]+(near.position[2]<-21.6?1.25:-1.25)];await moveTo(side,1.6,4);
   await p.waitForTimeout(2400);const next=await agent(targetId);r.playerWitness.resume=next;r.checks.playerYieldResume=next.travel>walker.travel+.7;
 }
 // Real nearby spell on pavement, not a fake simulation or actor harm.
 const pose=await snap(),target=pose.pedestrians.agents.filter(a=>Math.hypot(a.position[0]-pose.position[0],a.position[2]-pose.position[2])<12).sort((a,b)=>Math.hypot(a.position[0]-pose.position[0],a.position[2]-pose.position[2])-Math.hypot(b.position[0]-pose.position[0],b.position[2]-pose.position[2]))[0];
 r.panic={before:target};
 if(target){
  const point=[target.position[0]+1.6,.035,target.position[2]+(target.position[2]<0?4.8:-4.8)];
  for(let i=0;i<3;i++){if((await snap()).pedestrians.alerted>0)break;
   r.panic.aim=await aim(point);await p.keyboard.press('1');await p.mouse.click(640,360,{delay:65});await p.waitForTimeout(550);
  }
  const po=await snap();r.panic.after=po.pedestrians.agents.find(q=>q.id===target.id);r.panic.alertCount=po.pedestrians.alerted;r.checks.realPowerReaction=po.pedestrians.alerted>0&&po.pedestrians.agents.some(a=>a.alerted&&a.reason==='flee');
  if(r.checks.realPowerReaction){await p.screenshot({path:out+'/actual-nearby-effect-and-people.jpg',type:'jpeg',quality:94});await p.waitForTimeout(1100);}
 }
 await p.keyboard.press('n');await p.waitForFunction(()=>__doom.snapshot().lighting.time==='night',null,{timeout:20000});await p.waitForTimeout(550);
 const night=await snap();r.checks.liveNightPeople=night.pedestrians.people===12&&night.traffic.visibleHeadLamps===52;
 const nearNight=night.pedestrians.agents.filter(a=>a.position[2]<-20&&a.position[2]>-24).sort((a,b)=>Math.hypot(a.position[0]-night.position[0],a.position[2]-night.position[2])-Math.hypot(b.position[0]-night.position[0],b.position[2]-night.position[2]))[0];r.views.night=await photo('street','night-people-and-headlights',nearNight.id);r.nightPerf=await perf();gpu('night');
 await p.keyboard.press('t');await p.waitForTimeout(500);const end=await snap();r.checks.resetActors=end.pedestrians.people===12&&end.pedestrians.agents.every((a,i)=>a.id===init.pedestrians.agents[i].id)&&end.traffic.vehicles===26;r.checks.noErrors=r.errors.length===0;
 await p.evaluate(()=>clearInterval(__pedWatcher));
}catch(e){r.failure=String(e);process.exitCode=1}finally{clearInterval(guard);await browser?.close();await writeFile(out+'/report.json',JSON.stringify(r,null,2));console.log(JSON.stringify({checks:r.checks,evening:r.eveningPerf,night:r.nightPerf,walk:r.walkEvidence,carWitness:r.crossing?.[0],player:r.playerWitness,panic:r.panic,errors:r.errors,warnings:r.warnings.slice(0,6),failure:r.failure}).slice(0,6000))}
if(!Object.values(r.checks).every(Boolean))process.exitCode=1;

