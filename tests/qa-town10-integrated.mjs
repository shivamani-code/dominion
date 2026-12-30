import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem,totalmem} from 'node:os';

const out='docs/qa-town10-integrated';
await mkdir(out,{recursive:true});
const mb=n=>Math.round(n/1024/1024);
const minStartMb=2560;
const url=process.env.DOOM_TOWN10_URL||'http://127.0.0.1:5197/?map=town10&quality=low&physics=cpu&mute=1';
const report={url,viewport:'1280x720, deviceScaleFactor 1',startFreeMb:mb(freemem()),totalRamMb:mb(totalmem()),browser:'Microsoft Edge headless',checks:{},snapshots:{},errors:[],warnings:[]};
if(report.startFreeMb<minStartMb){
 report.failure='Memory safety: insufficient physical RAM for concurrent textured browser test ('+report.startFreeMb+'MB; need '+minStartMb+'MB). Nothing launched.';
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));process.exit(2);
}
let browser,page,guard,low=0;
try {
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});
 page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
 page.on('pageerror',e=>report.errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')report.warnings.push(m.type()+': '+m.text().slice(0,350))});
 page.on('requestfailed',r=>report.warnings.push(r.url()+' '+r.failure()?.errorText));
 page.on('crash',()=>{report.failure='Integrated browser renderer process crashed.'});
 guard=setInterval(async()=>{
  const f=mb(freemem());report.minFreeMb=Math.min(report.minFreeMb??f,f);
  low=f<850?low+1:0;
  if(low>=3){
   report.failure='Memory safety: free RAM stayed below 850MB during test. Closed own browser only.';
   clearInterval(guard);
   await browser?.close().catch(()=>{});
  }
 },2200);
 const wait=ms=>page.waitForTimeout(ms);
 const snap=()=>page.evaluate(()=>window.__doom.snapshot());
 const grab=async(name)=>{report.snapshots[name]=await snap();await page.screenshot({path:out+'/'+name+'.jpg',type:'jpeg',quality:88,timeout:30000});};
 const t=Date.now();
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForFunction(()=>window.__doom?.snapshot().ready||document.querySelector('.doom-hud')?.dataset.phase==='error',null,{timeout:240000});
 const loadState=await page.evaluate(()=>({ready:!!window.__doom?.snapshot().ready,message:document.querySelector('.dh-message')?.textContent}));
 if(!loadState.ready)throw new Error('Game load failed: '+loadState.message);
 report.wallLoadMs=Date.now()-t;
 let initial=await snap();
 if(initial.quality!=='low'){await page.keyboard.press('h');await page.locator('[data-act="quality"]').click();await page.keyboard.press('h');await wait(500);}
 await wait(800);await grab('01-spawn');
 initial=report.snapshots['01-spawn'];
 report.checks.authoredMap=initial.map==='CARLA Town10HD';
 report.checks.character=initial.assetLoaded&&initial.enemyLoaded;
 report.checks.lowQuality=initial.quality==='low';
 report.checks.safeSpawn=Math.abs(initial.position[1])<.25&&Math.abs(initial.position[0])<.7&&Math.abs(initial.position[2])<.7;
 report.adapter=await page.evaluate(async()=>{try{const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});return a?{vendor:a.info?.vendor,architecture:a.info?.architecture,device:a.info?.device,description:a.info?.description,isFallbackAdapter:a.info?.isFallbackAdapter}:null}catch(e){return {error:String(e)}}});
 // Genuine rendered animation-frame intervals, not the game's clamped simulation dt.
 const frames=await page.evaluate(()=>new Promise(resolve=>{
   const a=[];let last=performance.now();let done=false;
   const finish=()=>{if(!done){done=true;resolve(a)}};
   const callback=now=>{if(done)return;a.push(now-last);last=now;if(a.length>=90)finish();else requestAnimationFrame(callback)};
   requestAnimationFrame(callback);setTimeout(finish,8000);
 }));
 frames.sort((a,b)=>a-b);
 const percentile=(q)=>frames[Math.min(frames.length-1,Math.floor(frames.length*q))];
 report.renderTiming={sampleCount:frames.length,p50Ms:percentile(.5),p95Ms:percentile(.95),avgFps:frames.length?1000/(frames.reduce((a,b)=>a+b,0)/frames.length):null,description:'wall-clock rAF sample at 720p/Low; desktop background load is not controlled'};
 await page.keyboard.down('w');await wait(2200);await page.keyboard.up('w');await wait(200);await grab('02-walk');
 const m=report.snapshots['02-walk'];report.checks.walk=Math.hypot(m.position[0]-initial.position[0],m.position[2]-initial.position[2])>.35;
 await page.keyboard.press('f');await page.keyboard.down('Space');await wait(1800);await page.keyboard.up('Space');await wait(200);await grab('03-flight');
 report.checks.flight=report.snapshots['03-flight'].flying&&report.snapshots['03-flight'].position[1]>.5;
 await page.keyboard.press('t');await wait(600);
 await page.mouse.move(640,360);await page.mouse.down({button:'right'});await page.mouse.move(710,340,{steps:5});await page.mouse.up({button:'right'});await wait(300);await grab('04-look');
 report.checks.look=Math.abs(report.snapshots['04-look'].forward[2]-initial.forward[2])>.04;
 await page.keyboard.press('q');await wait(500);await grab('05-shield');
 report.checks.shield=report.snapshots['05-shield'].combat.cooldowns[1]>0;
 await page.keyboard.press('e');await wait(500);await grab('06-pulse');report.checks.pulse=report.snapshots['06-pulse'].combat.cooldowns[2]>0;
 await page.mouse.click(640,360);await wait(500);await grab('07-bolt');report.checks.bolt=report.snapshots['07-bolt'].combat.cooldowns[0]>0||report.snapshots['07-bolt'].combat.energy<100;
 await page.keyboard.press('t');await wait(400);
 const targets=await page.evaluate(()=>window.__doom.targets());report.sourceTargets=targets;
 const target=targets.sort((a,b)=>Math.hypot(...a.center)-Math.hypot(...b.center))[0];
 if(target){const count=await page.evaluate(p=>window.__doom.blast(...p,5,120),target.center);report.diagnosticReleased=count;await wait(900);await grab('08-authored-debris');report.checks.sourceDestruction=count>0&&report.snapshots['08-authored-debris'].destruction.destroyed>0;}
 else report.checks.sourceDestruction=false;
 report.checks.noPageErrors=report.errors.length===0;
} catch(error){report.failure??=String(error);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.jpg',type:'jpeg',timeout:5000}).catch(()=>{});}
finally{
 clearInterval(guard);report.endFreeMb=mb(freemem());await browser?.close().catch(()=>{});
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
if(report.failure||Object.values(report.checks).some(x=>!x))process.exitCode=1;
