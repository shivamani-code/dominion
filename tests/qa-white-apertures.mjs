// Actual game in isolated White-shell opt-in staging. All mutations use normal game inputs.
import {chromium} from 'playwright';import{mkdir,writeFile}from'node:fs/promises';import{freemem}from'node:os';import{execFileSync}from'node:child_process';
const base='http://127.0.0.1:5216/',folder='docs/qa-skyline/white-apertures/'+(process.env.APERTURE_LABEL||'run');await mkdir(folder,{recursive:true});
const url=base+'?map=town10&quality=medium&physics=cpu&feel=1&sandbox=1&world=1&time=evening&cityShells=1&mute=1';const r={url,utc:new Date().toISOString(),viewport:'1280x720 Medium',checks:{},errors:[],views:{},warnings:[]};let browser,guard;
const gpu=()=>{try{return execFileSync('nvidia-smi',['--query-gpu=memory.used,memory.free,utilization.gpu','--format=csv,noheader,nounits'],{encoding:'utf8',windowsHide:true,timeout:2500}).trim().split(',').map(Number)}catch{return null}};
if(freemem()<3.8*1024**3)throw Error('Memory safety gate: insufficient free RAM');
try{browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});let low=0;guard=setInterval(()=>{const mem=freemem()/1024**2;r.minFreeMB=Math.min(r.minFreeMB??mem,mem);if(mem<925)low++;else low=0;if(low>=3)browser.close().catch(()=>{})},1700);
 const p=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});p.on('pageerror',e=>r.errors.push(String(e)));p.on('console',m=>{if(m.type()==='error')r.errors.push(m.text().slice(0,350));else if(m.type()==='warning')r.warnings.push(m.text().slice(0,200))});
 await p.route('**/src/main.ts*',async route=>{const res=await route.fetch(),s=await res.text();const body=s.replace('renderer.render(scene, view)','renderer.render(scene, globalThis.__whiteView || view)').replace('cityNight?.update(player.position, frame, camera.quaternion)', 'cityNight?.update(player.position, frame, (globalThis.__whiteView || camera).quaternion)').replace('ready = true;',`Object.assign(globalThis,{__whiteQA:{scene,T:THREE,camera,player,environment}});ready = true;`);await route.fulfill({response:res,body})});
 await p.goto(url);await p.waitForFunction(()=>window.__doom?.snapshot().ready&&window.__whiteQA,null,{timeout:150000});await p.waitForTimeout(850);
 const snap=()=>p.evaluate(()=>__doom.snapshot()),night=()=>p.evaluate(()=>__doom.snapshot().cityNight.whiteWindows);
 const first=await snap();r.initial=first.cityNight;r.geometry=first.environmentStats.cityBuildings;r.gpuStart=gpu();r.checks.sourceCards=first.cityNight.whiteWindows.sourceSlots>0&&first.cityNight.whiteWindows.occupiedApertures>0&&first.cityNight.whiteWindows.activeCards>350;r.checks.realCellLinks=first.cityNight.whiteWindows.linkedCellCards>0;
 r.adapter=await p.evaluate(async()=>{const a=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});return{vendor:a.info.vendor,device:a.info.device,fallback:a.info.isFallbackAdapter}});
 console.log(JSON.stringify({city:first.cityNight.whiteWindows,buildings:first.environmentStats.cityBuildings?.architectureModules}));
 const perf=()=>p.evaluate(()=>new Promise(resolve=>{const a=[];let last,done=false;function stop(){if(done)return;done=true;const s=a.slice().sort((x,y)=>x-y);resolve({frames:a.length,fps:a.length?1000*a.length/a.reduce((x,y)=>x+y,0):0,p95:s[Math.ceil(a.length*.95)-1],over33:a.filter(x=>x>33.4).length})}function loop(t){if(done)return;if(last!==undefined)a.push(t-last);last=t;if(a.length>=160)stop();else requestAnimationFrame(loop)}requestAnimationFrame(loop);setTimeout(stop,11000)}));
 const view=async(shot,time)=>{const coords=await p.evaluate(shot=>{const {T,player,scene}=__whiteQA,pos=player.position,c=new T.PerspectiveCamera(shot==='air'?58:57,16/9,.05,365);
   if(shot==='air'){c.position.set(pos.x+17,pos.y+9,pos.z+5.8);c.lookAt(pos.x-58,pos.y-27,pos.z-2.7)}
   else if(shot==='character-air'){c.position.set(pos.x+4.8,pos.y+1.95,pos.z+2.2);c.lookAt(pos.x-42,pos.y-19,pos.z-7.7)}
   else {c.position.set(pos.x+1.3,pos.y+2.25,pos.z+2.6);c.lookAt(pos.x-17,pos.y+5,pos.z-24)}
   c.updateMatrixWorld();globalThis.__whiteView=c;document.querySelector('.doom-hud').style.visibility='hidden';return{camera:c.position.toArray(),quaternion:c.quaternion.toArray(),avatar:pos.toArray()};},shot);
  await p.waitForTimeout(300);await p.screenshot({path:folder+'/'+time+'-'+shot+'.jpg',type:'jpeg',quality:95});return coords;
 };
 const clear=()=>p.evaluate(()=>{delete globalThis.__whiteView;document.querySelector('.doom-hud').style.visibility=''});
 r.views.evening={street:await view('street','evening')};await clear();await p.keyboard.press('f');await p.waitForTimeout(150);await p.keyboard.down('Space');try{await p.waitForFunction(()=>__doom.snapshot().position[1]>=43,null,{timeout:17000,polling:40})}finally{await p.keyboard.up('Space')}
 await p.waitForTimeout(350);r.views.evening.air=await view('air','evening');r.views.evening.perf=await perf();r.views.evening.characterAir=await view('character-air','evening');await clear();
 await p.keyboard.press('n');await p.waitForFunction(()=>__doom.snapshot().lighting.time==='night'&&document.querySelector('[data-action=time] b').textContent==='Night',null,{timeout:18000});await p.waitForTimeout(500);
 r.views.night={air:await view('air','night'),cards:await night()};r.views.night.perf=await perf();r.views.night.characterAir=await view('character-air','night');await clear();
 r.checks.liveNight=(await snap()).lighting.time==='night';
 // Optional normal cast witness: exact CPU-verified White cell. No diagnostic mutation.
 const target=[-22.4001,1.6328,11.8650];
 async function drag(dx,dy){while(Math.abs(dx)>.5||Math.abs(dy)>.5){const x=Math.max(-270,Math.min(270,dx)),y=Math.max(-155,Math.min(155,dy));await p.mouse.move(640,360);await p.mouse.down({button:'right'});await p.mouse.move(640+x,360+y,{steps:5});await p.mouse.up({button:'right'});dx-=x;dy-=y}await p.waitForTimeout(140)}
 async function aim(point){for(let i=0;i<6;i++){const s=await snap(),v=point.map((x,j)=>x-s.cameraPosition[j]),yaw=Math.atan2(v[0],-v[2]),pitch=Math.max(-.88,Math.min(.77,Math.atan2(v[1],Math.hypot(v[0],v[2]))));const curr=Math.atan2(s.forward[0],-s.forward[2]),dx=Math.atan2(Math.sin(yaw-curr),Math.cos(yaw-curr))/.0023,dy=(Math.asin(s.forward[1])-pitch)/.00215;if(Math.abs(dx)<1&&Math.abs(dy)<1)break;await drag(dx,dy)}return (await snap()).aimPoint}
 // Guide to the verified open column at the actor-25 street face while still airborne.
 const goal=[-16.4,11.865];for(let attempt=0;attempt<16;attempt++){
   const s=await snap(),dx=goal[0]-s.position[0],dz=goal[1]-s.position[2],distance=Math.hypot(dx,dz);if(distance<1.0)break;
   const want=Math.atan2(dx,-dz),yaw=Math.atan2(s.forward[0],-s.forward[2]);await drag(Math.atan2(Math.sin(want-yaw),Math.cos(want-yaw))/.0023,Math.asin(s.forward[1])/.00215);
   await p.keyboard.down('w');try{await p.waitForTimeout(Math.max(120,Math.min(1200,(distance-.45)*84)))}finally{await p.keyboard.up('w')}await p.waitForTimeout(140);
 }
 await p.keyboard.down('c');try{await p.waitForFunction(()=>__doom.snapshot().position[1]<.55,null,{timeout:15000,polling:50})}catch(e){r.descentNote=String(e)}finally{await p.keyboard.up('c')}await p.waitForTimeout(400);
 r.castVantage=(await snap()).position;
 const before=await night();r.castWitness={target,aim:await aim(target),before};
 for(const slot of ['1','8']){if((await night()).hiddenBySourceDamage>before.hiddenBySourceDamage)break;await p.keyboard.press(slot);await p.mouse.move(640,360);await p.mouse.down();await p.waitForTimeout(slot==='1'?1000:1350);await p.mouse.up();await p.waitForTimeout(850);}
 r.castWitness.after=await night();r.castWitness.destructibility=(await snap()).destruction.cityBuildings;
 if(r.castWitness.after.hiddenBySourceDamage>0){await p.screenshot({path:folder+'/night-after-real-source-damage.jpg',type:'jpeg',quality:93});r.checks.damageHidesCards=true;await p.keyboard.press('t');await p.waitForTimeout(750);r.castWitness.repaired=await night();r.checks.repairRestoresCards=r.castWitness.repaired.hiddenBySourceDamage===0;}
 else r.castWitness.note='No verified linked white window cell was released from this starting vantage; linked state mapping measured, damage/repair visual behavior not independently verified.';
 await p.keyboard.press('t');await p.waitForTimeout(700);r.views.night.street=await view('street','night');await clear();
 r.checks.nvidia=r.adapter.vendor==='nvidia'&&!r.adapter.fallback;r.checks.noPageErrors=r.errors.length===0;r.gpuEnd=gpu();
}catch(e){r.failure=String(e);process.exitCode=1}finally{clearInterval(guard);await browser?.close();await writeFile(folder+'/report.json',JSON.stringify(r,null,2));console.log(JSON.stringify({checks:r.checks,views:r.views,castWitness:r.castWitness,errors:r.errors,warnings:r.warnings.slice(0,5),failure:r.failure}).slice(0,4300))}
if(!Object.values(r.checks).every(Boolean))process.exitCode=1;