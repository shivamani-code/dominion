import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem} from 'node:os';
import {execFileSync} from 'node:child_process';
const base=process.env.REBUILD_URL||'http://127.0.0.1:5197/?patrol=1&mute=1';
const output='docs/qa-town10-world/rebuild-'+(process.env.REBUILD_LABEL||'candidate');
const resolution={width:+(process.env.REBUILD_WIDTH||1280),height:+(process.env.REBUILD_HEIGHT||720)};
await mkdir(output,{recursive:true});
const report={url:base,resolution,utc:new Date().toISOString(),checks:{},states:{},timings:{},errors:[],warnings:[],notes:[]};
function gpu(){try{return execFileSync('nvidia-smi',['--query-gpu=name,memory.total,memory.used,utilization.gpu','--format=csv,noheader,nounits'],{timeout:4000,windowsHide:true}).toString().trim()}catch{return null}}
const human=d=>Math.round(d*100)/100;
let browser,page,guard;
try{
 report.preflight={freeMiB:Math.round(freemem()/1048576),gpu:gpu()};if(freemem()<3.5*1024**3)throw Error('Not enough free RAM for native browser playtest');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--mute-audio']});page=await browser.newPage({viewport:resolution,deviceScaleFactor:1});
 page.on('pageerror',e=>report.errors.push(String(e))); page.on('console',m=>{if(['error','warning'].includes(m.type()))report.warnings.push(m.text().slice(0,350))});
 let lastFree=freemem();guard=setInterval(()=>{lastFree=freemem();if(lastFree<800*1024**2){report.errors.push('Safety stop: memory headroom exhausted');browser.close().catch(()=>{})}},2000);
 const wait=ms=>page.waitForTimeout(ms),snap=()=>page.evaluate(()=>window.__doom?.snapshot());
 const shot=async name=>{const s=await snap();report.states[name]=s;await page.screenshot({path:output+'/'+name+'.jpg',type:'jpeg',quality:92,timeout:30000});return s};
 const key=async(k)=>page.keyboard.press(k),held=async(keys,ms)=>{for(const k of keys)await page.keyboard.down(k);try{await wait(ms)}finally{for(const k of keys)await page.keyboard.up(k)}};
 const perf=async(name)=>{const a=await page.evaluate(()=>new Promise(resolve=>{let a=[],prev=0,done=false;const end=()=>{if(!done){done=true;resolve(a)}};function f(t){if(done)return;if(prev)a.push(t-prev);prev=t;if(a.length>=120)end();else requestAnimationFrame(f)}requestAnimationFrame(f);setTimeout(end,12000)}));const mean=a.reduce((x,y)=>x+y,0)/a.length;const sorted=[...a].sort((x,y)=>x-y);report.timings[name]={n:a.length,avgFps:human(1000/mean),p95Ms:human(sorted[Math.floor(sorted.length*.95)]),gpu:gpu()}};
 await page.goto(base,{waitUntil:'domcontentloaded',timeout:90000});await page.waitForFunction(()=>window.__doom?.snapshot()?.ready||document.querySelector('.doom-hud')?.dataset.phase==='error',null,{timeout:180000});
 if(!(await snap())?.ready)throw Error('Game failed to start: '+(await page.locator('body').innerText()).slice(0,1000));
 await wait(900);await shot('01-entry');
 await key('Enter');await wait(600);const idle=await shot('02-ground-idle');report.checks.boot=!!(idle?.assetLoaded&&idle?.map&&idle?.pedestrians&&idle?.traffic);await perf('ground-idle');
 await held(['w'],1000);const walk=await shot('03-walk');report.checks.walk=Math.hypot(walk.position[0]-idle.position[0],walk.position[2]-idle.position[2])>.6;
 await key('f');await held(['Space'],1100);const up=await shot('04-fly-rise');report.checks.rise=up.flying&&up.position[1]>walk.position[1]+.8;
 await page.mouse.move(resolution.width/2,resolution.height/2);await page.mouse.down({button:'right'});await page.mouse.move(resolution.width/2+15,resolution.height/2-100,{steps:5});await page.mouse.up({button:'right'});await held(['w','Shift'],1250);const flight=await shot('05-flight-pitch');report.checks.travel=Math.hypot(...flight.position.map((x,i)=>x-up.position[i]))>1.5;await perf('flight-hover');
 await key('1');await page.mouse.move(resolution.width/2,resolution.height/2);await page.mouse.down();await wait(700);const cast=await shot('06-beam-hold');await perf('casting');await page.mouse.up();await wait(750);const release=await shot('07-beam-release');report.checks.casting=cast.sandbox?.active===true&&release.sandbox?.active===false;
 await key('2');await page.mouse.down();await wait(650);await shot('08-barrier-hold');await page.mouse.up();await wait(350);await key('f');await wait(1800);await shot('09-descent');
 await key('p');await wait(250);const paused=await shot('10-menu');await key('p');await wait(450);await shot('11-resumed');report.checks.pause=paused.patrol?.paused===true;
 // Confirm one real deformation on the authored road by aiming and casting, not a diagnostic blast.
 await key('t');await wait(650);await key('8');
 const ground=[3,0,-12.6];
 for(let i=0;i<10;i++){
   const s=await snap(),c=s.cameraPosition,v=ground.map((x,j)=>x-c[j]);
   const yaw=Math.atan2(s.forward[0],-s.forward[2]),wantYaw=Math.atan2(v[0],-v[2]);
   const pitch=Math.asin(s.forward[1]),wantPitch=Math.max(-.88,Math.min(.77,Math.atan2(v[1],Math.hypot(v[0],v[2]))));
   const x=Math.max(-280,Math.min(280,Math.atan2(Math.sin(wantYaw-yaw),Math.cos(wantYaw-yaw))/.0023)),y=Math.max(-170,Math.min(170,(pitch-wantPitch)/.00215));
   if(Math.abs(x)<4&&Math.abs(y)<4)break;
   await page.mouse.move(resolution.width/2,resolution.height/2);await page.mouse.down({button:'right'});await page.mouse.move(resolution.width/2+x,resolution.height/2+y,{steps:5});await page.mouse.up({button:'right'});await wait(170);
 }
 const beforeGround=await shot('12-ground-before');await page.mouse.move(resolution.width/2,resolution.height/2);await page.mouse.down();await wait(1200);await page.mouse.up();await wait(180);const crack=await shot('13-ground-fresh-crack');await wait(4500);const cold=await shot('14-ground-cooled');report.checks.authoredGroundChanged=(crack.terrain?.changed??0)>(beforeGround.terrain?.changed??0)&&cold.terrain?.changed>0;report.checks.groundCollision=await page.evaluate(()=>{const x=window.__doom.terrainSample(3,-12.6);return !!x&&Math.abs(x.current-x.firstCollisionHeight)<.02});await key('t');await wait(500);const restored=await shot('15-ground-restored');report.checks.terrainReset=(restored.terrain?.changed??-1)===0;
 await key('f');await held(['Space','Shift'],4600);await wait(400);await shot('16-high-city');
 const orbit=async (dx,dy)=>{while(Math.abs(dx)>1||Math.abs(dy)>1){let x=Math.max(-260,Math.min(260,dx)),y=Math.max(-150,Math.min(150,dy));await page.mouse.move(resolution.width/2,resolution.height/2);await page.mouse.down({button:'right'});await page.mouse.move(resolution.width/2+x,resolution.height/2+y,{steps:5});await page.mouse.up({button:'right'});dx-=x;dy-=y;}await wait(250);};
 await orbit(-690,190);await shot('16b-skyline-overview');await key('n');await wait(1000);await page.waitForFunction(()=>/Night/i.test(document.querySelector('[data-action=time]')?.textContent||''),null,{timeout:30000});await wait(550);await shot('16c-night-city');await key('n');await page.waitForFunction(()=>/Morning/i.test(document.querySelector('[data-action=time]')?.textContent||''),null,{timeout:30000});await wait(650);await shot('16d-morning-city');await key('n');await page.waitForFunction(()=>/Day/i.test(document.querySelector('[data-action=time]')?.textContent||''),null,{timeout:30000});await wait(450);await shot('16e-day-city');report.checks.timeModes=true;
 if(await page.locator('.dp-answer').count()){
   await key('j');await wait(300);await shot('17-dispatch-dossier');
   const button=page.getByRole('button',{name:'Answer the call',exact:true});
   if(await button.isVisible()){
     await button.click();await wait(550);const d=await shot('18-dispatch-active');report.checks.optionalStory=d.patrol?.book?.dispatch?.chapter===1;
   }else report.notes.push('Dispatch button was not visible after J');
 }else report.notes.push('No dispatch panel in this build');
 report.checks.clean=report.errors.length===0;report.notes.push('All gameplay interactions performed through ordinary browser input; diagnostics read-only. No audio validation in muted automated run.');
 }catch(e){report.failure=String(e);console.error(e)}finally{clearInterval(guard);await browser?.close().catch(()=>{});await writeFile(output+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({output,checks:report.checks,timings:report.timings,failure:report.failure,errorCount:report.errors.length,preflight:report.preflight},null,2));}
 if(report.failure)process.exitCode=1;
