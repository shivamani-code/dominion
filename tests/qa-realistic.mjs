import {chromium} from 'playwright';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const out=process.env.DOOM_REAL_QA_OUT||'docs/qa-realistic';
await mkdir(out,{recursive:true});
const url=process.env.DOOM_TEST_URL||'http://127.0.0.1:5197/?mute=1';
const files=['public/assets/character/doom.glb','public/assets/environment-bistro/bistro-exterior.glb'];
async function inspect(file){
 const b=await readFile(file);if(b.readUInt32LE(0)!==0x46546c67)throw Error('Not GLB: '+file);
 const g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString('utf8'));
 const list=g.meshes?.flatMap(m=>m.primitives)||[];
 return {file,bytes:b.length,sha256:createHash('sha256').update(b).digest('hex'),nodes:g.nodes?.length||0,meshes:g.meshes?.length||0,materials:g.materials?.length||0,images:g.images?.length||0,textures:g.textures?.length||0,externalImageURIs:g.images?.filter(i=>i.uri).map(i=>i.uri)||[],skins:g.skins?.map(s=>s.joints.length)||[],clips:g.animations?.map(a=>({name:a.name,channels:a.channels.length}))||[],primitiveCount:list.length,triangleCount:list.filter(p=>p.mode===undefined||p.mode===4).reduce((sum,p)=>sum+Math.floor((g.accessors[p.indices??p.attributes.POSITION]?.count||0)/3),0),extensions:g.extensionsUsed||[],nodesSample:g.nodes?.slice(0,40).map(n=>n.name||'(unnamed)')||[]};
}
const r={url,viewport:{width:1280,height:720},time:new Date().toISOString(),files:await Promise.all(files.filter(existsSync).map(inspect)),responses:[],errors:[],warnings:[],checks:{},snapshots:{},measurements:{}};
await writeFile(out+'/source-assets.json',JSON.stringify(r.files,null,2));
if(process.argv.includes('--source-only')){console.log(JSON.stringify(r.files,null,2));process.exit(0);}
const exe=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const browser=await chromium.launch({headless:!process.argv.includes('--headed'), ...(exe?{executablePath:exe}:{}),args:['--enable-webgl','--ignore-gpu-blocklist']});
const capture=process.env.DOOM_RECORD==='1';
 const context=await browser.newContext({viewport:r.viewport,deviceScaleFactor:1,...(capture?{recordVideo:{dir:out+'/video-raw',size:r.viewport}}:{})});
 const recordingStart=Date.now();const page=await context.newPage(); if(capture)r.video={recordingStart,stamps:{}};
page.on('pageerror',e=>r.errors.push(String(e)));page.on('console',m=>{if(['warning','error'].includes(m.type()))r.warnings.push(m.type()+': '+m.text().slice(0,1000));});
page.on('response',res=>{if(/\.(glb|gltf|hdr|ktx2|wasm)(\?|$)/i.test(res.url()))r.responses.push({url:res.url(),status:res.status()});});
page.on('requestfailed',req=>r.warnings.push('Request failed: '+req.url()+' '+req.failure()?.errorText));
const snap=()=>page.evaluate(()=>window.__doom.snapshot());
const wait=ms=>page.waitForTimeout(ms);
const pic=async(name)=>{await page.screenshot({path:out+'/'+name+'.png',timeout:45000});r.snapshots[name]=await snap();if(capture)r.video.stamps[name]=Date.now()-recordingStart;return r.snapshots[name];};
const press=key=>page.keyboard.press(key);
const held=async(key,ms)=>{await page.keyboard.down(key);try{await wait(ms);}finally{await page.keyboard.up(key);}};
const fps=async(label,sampleMs=4200)=>{
 r.measurements[label]=await page.evaluate(async ms=>{
   const deltas=[];let t=performance.now(),start=t;
   await new Promise(resolve=>{function frame(now){deltas.push(now-t);t=now;if(now-start<ms)requestAnimationFrame(frame);else resolve()}requestAnimationFrame(frame)});
   deltas.sort((a,b)=>a-b);const p=q=>deltas[Math.min(deltas.length-1,Math.floor(deltas.length*q))];
   return {frames:deltas.length,elapsedMs:t-start,avgFps:deltas.length*1000/(t-start),medianFrameMs:p(.5),p95FrameMs:p(.95),p99FrameMs:p(.99),reportedFps:window.__doom.snapshot().fps};
 },sampleMs);
};
try{
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:120000});
 await page.waitForFunction(()=>!!window.__doom?.snapshot().ready,null,{timeout:210000});
 await wait(1200);
 r.gpu=await page.evaluate(async()=>{try{const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});return a?{vendor:a.info?.vendor,architecture:a.info?.architecture,device:a.info?.device,description:a.info?.description,fallback:a.info?.isFallbackAdapter}:null}catch{return null}});
 if(capture)r.video.readyMs=Date.now()-recordingStart;
 const first=await pic('01-spawn');
 r.targets=await page.evaluate(()=>window.__doom.targets?.()||[]);
 r.checks.namedImportedTargets=r.targets.some(t=>/Paris|Bistro|Vespa/i.test(t.name));
 r.checks.characterLoaded=first.assetLoaded===true;
 r.checks.enemyLoaded=first.enemyLoaded===true&&r.responses.some(a=>/\/enemy\/.*\.glb/.test(a.url)&&a.status<400);
 r.checks.realMap=/bistro/i.test(first.map)&&r.responses.some(a=>/bistro-exterior\.glb/.test(a.url)&&a.status<400);
 r.checks.characterResponse=r.responses.some(a=>/\/character\/doom\.glb/.test(a.url)&&a.status<400);
 r.checks.hasDestructibleParts=first.destruction.pieces>0;
 await fps('highIdle');
 // Movement by player-facing input, independent of internal teleport or direct damage hooks.
 await held('w',1000);await wait(200);
 const moved=await pic('02-movement');r.checks.move=Math.hypot(moved.position[0]-first.position[0],moved.position[2]-first.position[2])>.25;
 await press('f');await held('Space',1100);await wait(130);
 const flew=await pic('03-flight');r.checks.flight=flew.flying&&flew.position[1]>moved.position[1]+.2;
 await page.mouse.move(640,360);await page.mouse.down({button:'right'});await page.mouse.move(795,350,{steps:6});await page.mouse.up({button:'right'});await wait(300);
 const look=await pic('04-rmb-looking');r.checks.look=Math.hypot(look.forward[0]-flew.forward[0],look.forward[2]-flew.forward[2])>.05;
 await press('t');await wait(350);await page.mouse.click(640,350);await wait(300);const bolt=await pic('05-bolt');r.checks.bolt=bolt.combat.energy<100||bolt.combat.cooldowns[0]>0||bolt.combat.enemyHealth<100;
 await press('q');await wait(150);const shield=await pic('06-shield');r.checks.shield=shield.combat.cooldowns[1]>0;
 await press('t');await wait(300);await held('w',1700);await press('e');await wait(180);const pulse=await pic('07-pulse');r.checks.pulse=pulse.combat.cooldowns[2]>0;
 await press('r');await wait(600);const ultimate=await pic('08-ultimate');r.checks.ultimate=ultimate.combat.cooldowns[3]>0;
 await wait(800);const damage=await pic('09-after-combat');r.checks.playerTriggeredRelease=Math.max(pulse.destruction.destroyed,ultimate.destruction.destroyed,damage.destruction.destroyed,bolt.destruction.destroyed)>0;
 r.checks.enemyDamage=damage.combat.enemyHealth<100;
 await fps('afterCombat');
 // If input-driven destruction misses, test the nearest known source node via explicitly labelled diagnostic hook.
 if(!r.checks.playerTriggeredRelease&&r.targets.length){
  const near=[...r.targets].sort((a,b)=>Math.hypot(a.center[0]-first.position[0],a.center[2]-first.position[2])-Math.hypot(b.center[0]-first.position[0],b.center[2]-first.position[2]))[0];
  r.diagnosticTarget=near;await press('t');await wait(350);
  r.diagnosticRelease=await page.evaluate(t=>window.__doom.blast(...t.center,4,100),near);await wait(700);
  const diagnostic=await pic('09b-diagnostic-only');r.checks.diagnosticSourceRelease=r.diagnosticRelease>0&&diagnostic.destruction.destroyed>0;
 }
 await press('h');await page.waitForSelector('.dh-manual[open]');await page.screenshot({path:out+'/10-field-manual.png'});r.checks.manual=(await page.locator('.dh-manual').innerText()).includes('RMB drag');
 const qualityButton=page.locator('[data-act=quality]');await qualityButton.click();await press('h');await wait(350);r.checks.lowQuality=(await snap()).quality==='low';await fps('lowQuality');
 await press('t');await wait(350);const reset=await pic('11-reset');r.checks.reset=reset.destruction.destroyed===0;
 // Additional input-derived views for reviewing obstruction and front-facing art.
 await held('a',360);await wait(220);await pic('12-left-clear');
 await held('s',300);await wait(250);await pic('13-front-facing');
 await press('t');await wait(250);await press('f');await held('Space',650);await held('w',800);await wait(170);await pic('14-airborne-near-props');
 await press('e');await wait(140);await pic('15-airborne-pulse');await wait(450);await pic('16-airborne-debris');
 r.checks.noPageErrors=r.errors.length===0;
}catch(e){r.failure=String(e);await page.screenshot({path:out+'/failure.png',timeout:10000}).catch(()=>{});}
finally{try{await context.close();if(capture)r.video.rawPath=await page.video().path();}catch(e){r.videoError=String(e)}await writeFile(out+'/realistic-playtest.json',JSON.stringify(r,null,2));console.log(JSON.stringify(r,null,2));await browser.close();}
if(r.failure||Object.values(r.checks).some(x=>!x))process.exitCode=1;
