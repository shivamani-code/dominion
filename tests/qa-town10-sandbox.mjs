import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem,totalmem} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
const width=Number(process.env.QA_WIDTH||1920),height=Number(process.env.QA_HEIGHT||1080),quality=process.env.QA_QUALITY||'medium';
const url=process.env.QA_SANDBOX_URL||'http://127.0.0.1:5197/?map=town10&quality='+quality+'&physics=cpu&feel=1&sandbox=1&mute=1';
const out='docs/qa-town10-sandbox/'+(process.env.QA_LABEL||width+'x'+height+'-'+quality);
await mkdir(out,{recursive:true});
const mb=n=>Math.round(n/1048576),start=performance.now(),time=()=>Math.round(performance.now()-start);
const report={url,utc:new Date().toISOString(),viewport:{width,height,dpr:1},method:'isolated actual browser page inputs, physical WebGPU when available; no desktop/OS pointer; no diagnostic blast',startFreeMb:mb(freemem()),totalRamMb:mb(totalmem()),checks:{},errors:[],warnings:[],gpu:[],snapshots:{},routes:[],inputs:[],powerTests:[],timings:{},assetResponses:[],recordings:{},groups:[]};
const d3=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i])),d2=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const center=t=>t.position??t.center;
const keyOf=t=>t.id??(t.name+'@'+t.center.map(v=>v.toFixed(4)).join(','));
const isAssembly=t=>t.connectedGroup!=null&&t.connectedGroup!==false&&!!t.role;
const groupId=t=>String(t.connectedGroup);
const check=(name,val)=>report.checks[name]=!!val;
let browser,page,guard,low=0,down=false,capture;
async function gpu(label){try{const {stdout}=await exec('nvidia-smi',['--query-gpu=name,memory.total,memory.used,utilization.gpu,temperature.gpu','--format=csv,noheader,nounits'],{timeout:3000,windowsHide:true});const [name,total,used,pct,temp]=stdout.trim().split(',').map(v=>v.trim());const a={label,name,totalMiB:+total,usedMiB:+used,utilPct:+pct,tempC:+temp,freeRamMb:mb(freemem())};report.gpu.push(a);return a}catch(e){report.gpu.push({label,error:String(e)});return null}}
const snap=()=>page.evaluate(()=>window.__doom.snapshot());
const pts=()=>page.evaluate(()=>window.__doom.targets?.()??[]);
const wait=ms=>page.waitForTimeout(ms);
async function stamp(label){const s=await snap();report.snapshots[label]=s;await page.screenshot({path:out+'/'+label+'.jpg',type:'jpeg',quality:91,timeout:30000});return s}
async function tap(key){report.inputs.push({key,tMs:time()});await page.keyboard.press(key)}
async function held(keys,ms){for(const k of keys)await page.keyboard.down(k);try{await wait(ms)}finally{for(const k of keys)await page.keyboard.up(k)}report.inputs.push({keys,heldMs:ms,tMs:time()})}
async function reset(){await tap('t');await wait(350);return snap()}
async function leftBegin(){await page.mouse.move(width/2,height/2);await page.mouse.down({button:'left'});down=true;report.inputs.push({pointer:'left-down',tMs:time()})}
async function leftEnd(){if(!down)return;await page.mouse.up({button:'left'});down=false;report.inputs.push({pointer:'left-up',tMs:time()})}
function fstats(a){let sorted=[...a].sort((x,y)=>x-y),p=q=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*q))]??null;return {count:a.length,avgFps:a.length?1000/(a.reduce((s,v)=>s+v,0)/a.length):null,p50Ms:p(.5),p95Ms:p(.95),p99Ms:p(.99),maxMs:p(1),over33Ms:a.filter(x=>x>33.34).length,over50Ms:a.filter(x=>x>50).length}}
async function perf(label,n=150){const a=await page.evaluate(n=>new Promise(resolve=>{const a=[];let last=0,done=false;const stop=()=>{if(!done){done=true;resolve(a)}};function f(t){if(done)return;if(last)a.push(t-last);last=t;if(a.length>=n)stop();else requestAnimationFrame(f)}requestAnimationFrame(f);setTimeout(stop,10000)}),n);report.timings[label]=fstats(a);await gpu(label)}
async function beginPerfSpan(){await page.evaluate(()=>{const a=[];let last=0;window.__sandboxQaFrames=a;window.__sandboxQaDone=false;function f(t){if(window.__sandboxQaDone)return;if(last)a.push(t-last);last=t;requestAnimationFrame(f)}requestAnimationFrame(f)})}
async function endPerfSpan(label){report.timings[label]=fstats(await page.evaluate(()=>{window.__sandboxQaDone=true;return window.__sandboxQaFrames||[]}))}
async function beginCapture(label){
 if(process.env.QA_RECORD==='0')return;
 const client=await page.context().newCDPSession(page),frames=[];
 const cb=e=>{client.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{});frames.push({t:e.metadata.timestamp??Date.now()/1000,jpg:Buffer.from(e.data,'base64')})};
 client.on('Page.screencastFrame',cb);await client.send('Page.startScreencast',{format:'jpeg',quality:83,maxWidth:1280,maxHeight:720,everyNthFrame:1});capture={label,client,frames,cb};
}
async function endCapture(){
 if(!capture)return;const {label,client,frames,cb}=capture;capture=null;
 await client.send('Page.stopScreencast').catch(()=>{});client.off('Page.screencastFrame',cb);await client.detach().catch(()=>{});
 const dir=out+'/'+label+'-frames';await mkdir(dir,{recursive:true});const files=[];
 for(let i=0;i<frames.length;i++){const file='frame-'+String(i).padStart(5,'0')+'.jpg';await writeFile(dir+'/'+file,frames[i].jpg);files.push({file,t:frames[i].t})}
 const lines=[];for(let i=0;i<files.length;i++){lines.push("file '"+files[i].file+"'");if(i+1<files.length)lines.push('duration '+Math.max(.001,files[i+1].t-files[i].t).toFixed(6))}if(files.length)lines.push("file '"+files.at(-1).file+"'");
 await writeFile(dir+'/timeline.txt',lines.join('\n')+'\n');await writeFile(dir+'/timestamps.json',JSON.stringify(files,null,2));
 report.recordings[label]={frames:files.length,seconds:files.length>1?files.at(-1).t-files[0].t:0,timeline:dir+'/timeline.txt',source:'actual compositor frames; silent'};
}
async function dragLook(dx,dy){
 while(Math.abs(dx)>2||Math.abs(dy)>2){const x=Math.max(-280,Math.min(280,dx)),y=Math.max(-170,Math.min(170,dy));
 await page.mouse.move(width/2,height/2);await page.mouse.down({button:'right'});await page.mouse.move(width/2+x,height/2+y,{steps:5});await page.mouse.up({button:'right'});dx-=x;dy-=y}
 await wait(170);
}
async function aimAt(point){
 let s;const steps=[];
 for(let i=0;i<8;i++){
  s=await snap();const c=s.cameraPosition??[s.position[0],s.position[1]+1.7,s.position[2]];
  const v=point.map((x,j)=>x-c[j]),wantYaw=Math.atan2(v[0],-v[2]),wantPitch=Math.max(-.88,Math.min(.77,Math.atan2(v[1],Math.hypot(v[0],v[2]))));
  const yaw=Math.atan2(s.forward[0],-s.forward[2]),pitch=Math.asin(s.forward[1]),dx=Math.atan2(Math.sin(wantYaw-yaw),Math.cos(wantYaw-yaw))/.0023,dy=(pitch-wantPitch)/.00215;
  steps.push({c,aim:s.aimPoint,dx,dy});if(Math.abs(dx)<4&&Math.abs(dy)<4)break;await dragLook(dx,dy);
 }
 s=await snap();report.inputs.push({aimPointWanted:point,actualAim:s.aimPoint,steps});return s;
}
async function moveTo(goal,{sprint=false,tolerance=.8,maxSteps=70}={}){
 let s=await snap(),stuck=0;const path=[s.position];
 for(let i=0;i<maxSteps;i++){
  const p=s.position,rem=d2(p,goal);if(rem<tolerance)break;
  const dx=goal[0]-p[0],dz=goal[2]-p[2],len=Math.hypot(s.forward[0],s.forward[2])||1,fx=s.forward[0]/len,fz=s.forward[2]/len,f=dx*fx+dz*fz,r=-dx*fz+dz*fx,ks=[];
  if(Math.abs(f)>Math.max(.27,Math.abs(r)*.55))ks.push(f>0?'w':'s');
  if(Math.abs(r)>Math.max(.27,Math.abs(f)*.55))ks.push(r>0?'d':'a');
  if(!ks.length)break;
  const sp=s.flying?(sprint?13.6:8):(sprint?4.6:2.85);if(sprint)ks.push('Shift');
  await held(ks,Math.max(120,Math.min(1100,(rem-tolerance*.45)/sp*1000)));await wait(150);s=await snap();path.push(s.position);
  stuck=d2(p,s.position)<.10?stuck+1:0;if(stuck>=3)break;
 }
 report.routes.push({goal,actual:s.position,remaining:d2(s.position,goal),path});return s;
}
async function altitude(y){
 let s=await snap();if(!s.flying){await tap('f');await wait(120);s=await snap()}
 let stuck=0;
 for(let i=0;i<65;i++){const err=y-s.position[1];if(Math.abs(err)<.55)break;const prev=s.position[1],k=[err>0?'Space':'c'];const fast=Math.abs(err)>6;if(fast)k.push('Shift');await held(k,Math.min(1000,Math.max(130,Math.abs(err)/(fast?9:5.75)*1000)));await wait(150);s=await snap();stuck=Math.abs(s.position[1]-prev)<.08?stuck+1:0;if(stuck>=3)break}
 report.routes.push({altitudeGoal:y,actual:s.position});return s;
}
function getGroups(ts){
 const m=new Map();
 for(const t of ts.filter(isAssembly)){const g=groupId(t);if(!m.has(g))m.set(g,[]);m.get(g).push(t)}
 return [...m.entries()].map(([id,parts])=>({id,parts,center:[0,1,2].map(i=>parts.reduce((n,t)=>n+t.center[i],0)/parts.length),count:parts.length,posts:parts.filter(t=>/post|pillar|column|leg|support/i.test(t.role)&&!(t.supports?.length))}));
}
const nearGroup=(gs,want)=>[...gs].sort((a,b)=>d2(a.center,want)-d2(b.center,want))[0];
async function nearSite(g){
 const here=await snap(),p=g.center;
 // Authored north bus shelters / nearby west shelter approach from current
 // street side. Prefer exact route projection for first north shelter.
 const goal=/parking/i.test(g.id)&&p[0]>20?[42,1,-24]:Math.abs(p[2]+19.8)<3?[p[0],.15,p[2]+3.05]:Math.abs(p[0]+9.5)<4?[p[0]+2.8,.15,p[2]]:[p[0]+4.0,1.0,p[2]];
 let s=await snap();if(/parking/i.test(g.id)&&p[0]>20){s=await moveTo([37.5,0,-18.5],{maxSteps:55,tolerance:1.1})}s=await moveTo(goal,{maxSteps:45,tolerance:.8});
 if(d2(s.position,goal)>2.3||Math.abs(s.position[1]-goal[1])>4){
  await altitude(9);s=await moveTo([goal[0],9,goal[2]],{sprint:true,maxSteps:35});
  if(d2(s.position,goal)>2.3){for(const y of [22,45,90]){await altitude(y);s=await moveTo([goal[0],y,goal[2]],{sprint:true,maxSteps:45});if(d2(s.position,goal)<2.3)break}}
  s=await altitude(.7);
 }else if(s.flying)s=await altitude(.7);
 const remaining=d2(s.position,goal);report.routes.push({site:g.id,approach:goal,actual:s.position,remaining});
 return {state:s,goal,ok:remaining<3.2&&Math.abs(s.position[1])<4};
}
function support(g,origin){return [...(g.posts.length?g.posts:g.parts)].sort((a,b)=>d3(a.center,origin)-d3(b.center,origin))[0]}
const state=s=>s.sandbox??{};
function casts(s){const x=state(s);return typeof x.casts==='number'?x.casts:Object.values(x.castsByPower??{}).reduce((n,v)=>n+(+v||0),0)}
async function select(slot){
 const s0=await snap();await tap(String(slot));await wait(100);const s=await snap();report.inputs.push({selectionSlot:slot,before:state(s0).selected,selected:state(s).selected,name:state(s).name});return s;
}
const expected=['Bolt','Rupture','Grasp','Ward','Raze'];
async function chargedCast({slot,label,point,holdMs,maxHold=true,afterMs=2000,captureIt=true}){
 await select(slot);if(point)await aimAt(point);const b=await snap(),beforeTargets=await pts(),lookup=new Map(beforeTargets.map(t=>[keyOf(t),t]));
 await stamp(label+'-ready');
 if(captureIt)await beginCapture(label);
 let mid,full;
 try{
  await leftBegin();await wait(230);mid=await snap();
  if(maxHold){try{await page.waitForFunction(()=>{const s=window.__doom.snapshot().sandbox;return s?.active&&s.progress>=.9},null,{timeout:5000})}catch(e){report.warnings.push(label+' charge full wait: '+String(e))}}
  else if(holdMs&&holdMs>230)await wait(holdMs-230);
  full=await stamp(label+'-held');await beginPerfSpan();
  await leftEnd();
  const samples=[],t0=performance.now();
  for(let i=0;i<Math.max(6,Math.ceil(afterMs/170));i++){await wait(170);const s=await snap(),ts=await pts();samples.push({ms:Math.round(performance.now()-t0),sandbox:state(s),destruction:s.destruction,parts:ts.filter(t=>t.loose).map(t=>({id:keyOf(t),name:t.name,group:isAssembly(t)?groupId(t):null,role:t.role,cause:t.cause,releasedAt:t.releasedAt,releaseOrder:t.releaseOrder,failedSupports:t.failedSupports,position:center(t),velocity:t.velocity,active:t.active,exactCollider:t.exactCollider,sourceIntact:t.sourceIntact}))});if([0,3,7,11,20].includes(i))await stamp(label+'-after-'+i)}
  await endPerfSpan(label+'-after-cast-including-capture');
  const a=await snap(),afterTargets=await pts();
  const released=afterTargets.filter(t=>t.loose&&!lookup.get(keyOf(t))?.loose),existingMoved=afterTargets.filter(t=>t.loose&&lookup.get(keyOf(t))?.loose).map(t=>({id:keyOf(t),motion:d3(center(lookup.get(keyOf(t))),center(t)),now:center(t),old:center(lookup.get(keyOf(t))),velocity:t.velocity}));
  const groups={};for(const t of released.filter(isAssembly)){const g=groupId(t);if(!groups[g])groups[g]={direct:0,secondary:0,count:0,maxMove:0,parts:[]};const r=groups[g];r.count++;if(t.cause==='direct')r.direct++;if(t.cause==='lost-support')r.secondary++;r.maxMove=Math.max(r.maxMove,d3(center(t),center(lookup.get(keyOf(t))??t)));r.parts.push({id:keyOf(t),name:t.name,role:t.role,cause:t.cause,releasedAt:t.releasedAt,islandId:t.islandId,failedSupports:t.failedSupports,sourceIntact:t.sourceIntact,exactCollider:t.exactCollider,position:center(t),origin:center(lookup.get(keyOf(t))??t)})}
  const result={label,slot,name:state(b).name,before:state(b),mid:state(mid),held:state(full),after:state(a),beforeStats:b.destruction,afterStats:a.destruction,beforeAim:b.aimPoint,chargeTarget:state(full).target,groups,released:released.length,existingMoved,samples,castDelta:casts(a)-casts(b),noPremature:casts(full)===casts(b)&&full.destruction.destroyed===b.destruction.destroyed,exactDropped:a.destruction.exactCollidersIntact<b.destruction.exactCollidersIntact};
  report.powerTests.push(result);return result;
 }finally{await leftEnd();if(captureIt)await endCapture()}
}
try{
 const pre=await gpu('preflight');
 if(report.startFreeMb<3800||pre&&pre.totalMiB-pre.usedMiB<1800)throw new Error('Unsafe concurrent resource headroom; no browser launched. Need >=3800 MiB free system RAM and >=1800 MiB free dedicated GPU.');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(['warning','error'].includes(m.type()))report.warnings.push(m.type()+': '+m.text().slice(0,400))});page.on('requestfailed',r=>report.warnings.push(r.url()+' '+r.failure()?.errorText));page.on('response',r=>{if(/town10-v[56]\.gltf|doom\.glb/i.test(r.url()))report.assetResponses.push({url:r.url(),status:r.status()})});page.on('crash',()=>report.failure='Renderer crash');
 guard=setInterval(()=>{const f=mb(freemem());report.minFreeMb=Math.min(report.minFreeMb??f,f);low=f<850?low+1:0;if(low>=3){report.failure='Memory safety: free RAM sustained below 850 MiB; closed own headless browser.';clearInterval(guard);browser?.close().catch(()=>{})}},2000);
 const t=performance.now();await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});await page.waitForFunction(()=>window.__doom?.snapshot().ready||document.querySelector('.doom-hud')?.dataset.phase==='error',null,{timeout:210000});if(!(await page.evaluate(()=>window.__doom?.snapshot()?.ready)))throw new Error('Game did not boot: '+await page.locator('body').innerText());report.loadMs=Math.round(performance.now()-t);
 await wait(1200);const initial=await stamp('01-sandbox-start');
 let ts=await pts(),orig=new Map(ts.map(t=>[keyOf(t),t])),groups=getGroups(ts);report.groups=groups.map(g=>({id:g.id,count:g.count,center:g.center,posts:g.posts.map(t=>({name:t.name,role:t.role,id:keyOf(t),center:t.center}))}));
 report.adapter=await page.evaluate(async()=>{const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});return a?{vendor:a.info?.vendor,architecture:a.info?.architecture,isFallbackAdapter:a.info?.isFallbackAdapter}:null});
 check('actualTown10V6Sandbox',state(initial).enabled&&state(initial).opponentEnabled===false&&initial.assetLoaded&&initial.quality===quality&&report.assetResponses.some(r=>/town10-v6\.gltf/.test(r.url)&&r.status===200));
 check('actualNvidiaWebGPU',/WebGPU/.test(initial.renderBackend)&&report.adapter?.vendor==='nvidia'&&!report.adapter?.isFallbackAdapter);
 check('multipleAuthoredStructures',groups.length>=2&&groups.every(g=>g.parts.length>=6)&&initial.destruction.connectedAssemblies>=2);
 if(!state(initial).enabled||groups.length<2)throw new Error('Sandbox mode or >=2 assemblies not available; no rendered claim');
 const hudText=await page.locator('.doom-hud').innerText();report.hudText=hudText;
 check('sandboxMinimalHudNoEnemyObjective',!/defeat sentinel|op 01\s*\/\s*defeat/i.test(hudText)&&state(initial).opponentEnabled===false);
 await perf('idle');
 await wait(3600);const idle=await snap(),idleTs=await pts();report.idle={healthBefore:initial.combat.health,healthAfter:idle.combat.health,groupMaxMove:Math.max(0,...idleTs.filter(isAssembly).map(t=>d3(center(t),center(orig.get(keyOf(t))??t)))),destroyed:idle.destruction.destroyed};
 check('noForcedEnemyOrIdleCollapse',initial.combat.health===idle.combat.health&&idle.combat.health===100&&idle.destruction.destroyed===0&&report.idle.groupMaxMove<.001&&state(idle).casts===state(initial).casts);
 // All slots immediately selectable, plus optional duel switch off.
 const slots=[];for(let i=1;i<=5;i++){const s=await select(i);slots.push({slot:i,name:state(s).name,selected:state(s).selected})}report.slots=slots;
 check('fiveDistinctUsableSlots',new Set(slots.map(x=>String(x.name??x.selected))).size===5);
 const m0=await snap();await tap('x');await wait(150);const m1=await snap();await tap('x');await wait(150);const m2=await snap();
 check('optInOpponentToggle',!state(m0).opponentEnabled&&state(m1).opponentEnabled&&!state(m2).opponentEnabled);
 await reset();
 // Real mobility and camera controls, not camera cuts or teleport.
 let a=await snap();await held(['w'],1150);let walk=await snap();if(d2(a.position,walk.position)<1){await reset();a=await snap();await held(['s'],1150);walk=await snap()}walk=await stamp('02-actual-walk');check('groundWalkReal',d2(a.position,walk.position)>1&&Math.abs(walk.position[1]-a.position[1])<.5);
 let dashStart=await reset();await page.keyboard.down('s');try{await tap('Shift');await wait(240)}finally{await page.keyboard.up('s')}let dash=await stamp('03-actual-dash');check('dashReal',d2(dashStart.position,dash.position)>.8&&(!dash.mobility||dash.mobility.dashCount>(dashStart.mobility?.dashCount??0)));
 await tap('Space');await wait(200);let j1=await snap();await tap('Space');await wait(200);let j2=await stamp('04-air-mobility');check('jumpOrAirDash',j1.position[1]>.5&&j2.position[1]>j1.position[1]-.1);
 await tap('v');await wait(250);const v1=await snap();await tap('v');await wait(250);const v2=await snap();report.views={before:j2.mobility?.view,after:v1.mobility?.view,restored:v2.mobility?.view,cameras:[j2.cameraPosition,v1.cameraPosition,v2.cameraPosition]};check('alternateCameraActual',v1.mobility?v1.mobility.view!==j2.mobility?.view&&v2.mobility.view===j2.mobility?.view:d3(v1.cameraPosition,j2.cameraPosition)>.6);
 await reset();
 // Compass-free source approach using actual navigation controls; prefer
 // the north bus shelter on conservative original road [0,0]→[5,-16.75].
 groups=getGroups(await pts());let g1=nearGroup(groups,[5.63,0,-19.8]);let route=await nearSite(g1);
 if(!route.ok){report.warnings.push('First north shelter route obstructed; trying closer source group via actual movement only');g1=nearGroup(groups,route.state.position);route=await nearSite(g1)}
 if(!route.ok)throw new Error('Could not approach any genuine structure without bypassing collision.');
 const post=support(g1,route.state.position),aim=[post.center[0],Math.min(post.center[1],(post.bounds?.[0]?.[1]??0)+.85),post.center[2]];
 report.firstSource={id:g1.id,post,approach:route.goal};
 // Deep Raze deliberately targets a structural support. For comparison,
 // Bolt will be applied to loose debris after a distinct Grasp field.
 await stamp('05-first-source-intact');
 const firstCast=await chargedCast({slot:5,label:'raze-first-support',point:aim,afterMs:2400});
 let g1Result=firstCast.groups[g1.id];
 if(!g1Result?.count){const alt=await chargedCast({slot:1,label:'bolt-first-support',point:aim,afterMs:2600});g1Result=alt.groups[g1.id];report.firstSource.fallback=true}
 // A supported canopy can legitimately still rest on remaining posts after
 // the first hit. Remove a second actual support if roof remains standing;
 // do not lower the graph threshold or fake a collapse to make the test pass.
 let firstNow=await pts(),firstGroupNow=firstNow.filter(t=>isAssembly(t)&&groupId(t)===g1.id);
 let elevatedMoved=firstGroupNow.some(t=>t.loose&&/roof|rafter|slab|canopy|level/i.test(t.role)&&t.center[1]-center(t)[1]>.4);
 if(!elevatedMoved){
   const intactPosts=firstGroupNow.filter(t=>!t.loose&&/post|jamb|column|leg/i.test(t.role)&&!(t.supports?.length));
   const oppositeId=post.islandId===0?5:0;
   const secondPost=intactPosts.find(t=>t.islandId===oppositeId)??intactPosts.sort((a,b)=>d3(b.center,post.center)-d3(a.center,post.center))[0];
   if(secondPost){
      await select(5);await page.waitForFunction(()=>window.__doom.snapshot().sandbox.cooldown<.001,null,{timeout:6500}).catch(()=>{});
      const aim2=[secondPost.center[0],Math.min(secondPost.center[1],(secondPost.bounds?.[0]?.[1]??0)+.85),secondPost.center[2]];
      report.firstSource.secondSupport=secondPost;
      const follow=await chargedCast({slot:5,label:'raze-first-second-support',point:aim2,afterMs:3000});
      firstNow=await pts();firstGroupNow=firstNow.filter(t=>isAssembly(t)&&groupId(t)===g1.id);
      elevatedMoved=firstGroupNow.some(t=>t.loose&&/roof|rafter|slab|canopy|level/i.test(t.role)&&t.center[1]-center(t)[1]>.4);
   }
 }
 const allFirst=firstGroupNow.filter(t=>t.loose);
 report.firstSource.result={released:allFirst.length,direct:allFirst.filter(t=>t.cause==='direct').length,secondary:allFirst.filter(t=>t.cause==='lost-support').length,maxMotion:Math.max(0,...allFirst.map(t=>d3(t.center,center(t)))),maxElevatedDrop:Math.max(0,...allFirst.filter(t=>/roof|rafter|slab|canopy|level/i.test(t.role)).map(t=>t.center[1]-center(t)[1]))};
 check('actualFirstSourceSupportConsequence',report.firstSource.result.released>=2&&report.firstSource.result.direct>=1&&report.firstSource.result.secondary>=1&&report.firstSource.result.maxMotion>.08);
 check('firstSourceActualElevatedDrop',elevatedMoved);

 const after1=await pts(),looseBefore=after1.filter(t=>t.loose),looseMap=new Map(looseBefore.map(t=>[keyOf(t),t]));
 if(!looseBefore.length)throw new Error('No original dynamic debris to test Grasp/re-hit. Not substituting particles.');
 // Use real prior bodies, choose a visible near fragment to create the field.
 const curr=await snap(),nearLoose=looseBefore.filter(t=>d3(center(t),curr.position)<18).sort((a,b)=>d3(center(a),curr.position)-d3(center(b),curr.position));
 const pick=nearLoose[0]??looseBefore[0];await select(3);await aimAt(center(pick));const beforeField=await snap(),heldSamples=[];
 await beginCapture('grasp-existing-debris');await beginPerfSpan();try{
  await leftBegin();
  for(let i=0;i<13;i++){await wait(160);const s=await snap(),p=await pts();heldSamples.push({ms:time(),state:state(s),destruction:s.destruction,parts:p.filter(t=>looseMap.has(keyOf(t))).map(t=>({id:keyOf(t),position:center(t),velocity:t.velocity,loose:t.loose,fieldHits:t.fieldHits,fieldImpulse:t.fieldImpulse,fieldLastMode:t.fieldLastMode}))});if([2,7,12].includes(i))await stamp('grasp-hold-'+i)}
  let holdState=await snap();await leftEnd();const releasedSamples=[];
  for(let i=0;i<10;i++){await wait(170);const s=await snap(),p=await pts();releasedSamples.push({ms:time(),state:state(s),destruction:s.destruction,parts:p.filter(t=>looseMap.has(keyOf(t))).map(t=>({id:keyOf(t),position:center(t),velocity:t.velocity,loose:t.loose,fieldHits:t.fieldHits,fieldImpulse:t.fieldImpulse,fieldLastMode:t.fieldLastMode}))});if([1,5,9].includes(i))await stamp('grasp-repel-'+i)}
  const afterField=await snap(),fieldCenter=state(holdState).fieldCenter??(Array.isArray(state(holdState).target)?state(holdState).target:state(holdState).target?.center??center(pick));
  const traj=[];for(const [id,old] of looseMap){const series=heldSamples.map(x=>x.parts.find(t=>t.id===id)).filter(Boolean),after=releasedSamples.map(x=>x.parts.find(t=>t.id===id)).filter(Boolean);if(!series.length||!after.length)continue;const initialDistance=d3(center(old),fieldCenter),minHold=Math.min(...series.map(t=>d3(t.position,fieldCenter))),lastHold=d3(series.at(-1).position,fieldCenter),maxAfter=Math.max(...after.map(t=>d3(t.position,fieldCenter))),outwardVelocity=Math.max(...after.map(t=>{const p=t.position.map((x,i)=>x-fieldCenter[i]),l=Math.hypot(...p)||1;return t.velocity?t.velocity.reduce((n,v,i)=>n+v*p[i]/l,0):0}));traj.push({id,name:old.name,initialDistance,minHold,lastHold,maxAfter,approach:initialDistance-minHold,repulsion:maxAfter-lastHold,outwardVelocity,pullHit:series.some(t=>t.fieldLastMode==='pull'&&t.fieldHits>(old.fieldHits??0)),repelHit:after.some(t=>t.fieldLastMode==='repel'&&t.fieldHits>(series.at(-1).fieldHits??0)),impulseIncrease:(after.at(-1).fieldImpulse??0)-(old.fieldImpulse??0)})}
  report.grasp={before:state(beforeField),held:state(holdState),after:state(afterField),beforeStats:beforeField.destruction,afterStats:afterField.destruction,fieldCenter,trajectories:traj,heldSamples,releasedSamples};
  check('graspPhysicalField',state(holdState).fieldAffected>state(beforeField).fieldAffected&&state(holdState).fieldSteps>state(beforeField).fieldSteps&&traj.some(t=>t.pullHit&&t.approach>.10));
  check('actualRepelSameExistingBodies',state(afterField).fieldBursts>state(beforeField).fieldBursts&&traj.some(t=>t.pullHit&&t.repelHit&&t.impulseIncrease>0&&t.approach>.10&&t.repulsion>.12&&t.outwardVelocity>.10));
 }finally{await leftEnd();await endPerfSpan('grasp-hold-release-including-capture');await endCapture()}
 // Existing body re-hit with real charge, aim current physics position rather
 // than original source center. Count a reimpulse independently from new break.
 const gAfter=await pts(),available=gAfter.filter(t=>t.loose&&looseMap.has(keyOf(t)));
 const now=await snap();
 const order=available.sort((a,b)=>d3(center(a),now.position)-d3(center(b),now.position));
 let rehit=null;
 for(const body of order.slice(0,3)){
   await select(1);const aimState=await aimAt(center(body));
   if(aimState.aimPoint&&d3(aimState.aimPoint,center(body))>2.5)continue;
   rehit=await chargedCast({slot:1,label:'bolt-rehit-existing-'+(order.indexOf(body)+1),point:center(body),afterMs:1100,captureIt:true});
   if((rehit.afterStats.reimpulsed??0)>(rehit.beforeStats.reimpulsed??0)){report.rehit={targetId:keyOf(body),testedAim:aimState.aimPoint,result:rehit};break}
 }
 check('boltRehitExistingPhysicalBody',!!report.rehit&&report.rehit.result.existingMoved.some(x=>looseMap.has(x.id)&&x.motion>.10));
 // Second actual source structure must still be independent/available. Prefer
 // adjacent authored north shelter; if already broken, another intact group.
 let current=await pts(),liveGroups=getGroups(current),unbroken=liveGroups.filter(g=>g.id!==g1.id&&g.parts.every(t=>!t.loose));
 let g2=unbroken.find(g=>/parking/i.test(g.id)&&g.parts.length>=10&&g.center[0]>20)??nearGroup(unbroken,[9.84,0,-19.8]);
 if(!g2){report.warnings.push('No independent unbroken assembly after first-stage powers');check('secondSourceStillIndependent',false)}
 else{
  let route2=await nearSite(g2);
  if(!route2.ok){g2=nearGroup(unbroken,route2.state.position);route2=await nearSite(g2)}
  if(!route2.ok){report.warnings.push('Second authentic group inaccessible with real controls');check('secondSourceStillIndependent',false)}
  else{
   const p2=/parking/i.test(g2.id)?[...g2.parts].sort((a,b)=>d3(a.center,[35.73,1.87,-29.32])-d3(b.center,[35.73,1.87,-29.32]))[0]:support(g2,route2.state.position),goal2=[p2.center[0],(p2.bounds?.[0]?.[1]??.1)+.6,p2.center[2]];
   report.secondSource={id:g2.id,target:p2};
   await stamp('06-second-source-intact');
   const rupture=await chargedCast({slot:2,label:'rupture-second-source',point:goal2,afterMs:2600});
   let res=rupture.groups[g2.id];
   if(!res?.count){const fallback=await chargedCast({slot:5,label:'raze-second-source',point:goal2,afterMs:2600});res=fallback.groups[g2.id]}
   check('secondSourceStillIndependent',g2.id!==g1.id);
   check('meaningfulSecondSourceDestruction',!!res&&res.count>=2&&res.maxMove>.08);
  }
 }
 // A defensive ward is a mechanically distinct active hold with no new break.
 const bw=await select(4);await leftBegin();await wait(500);const ww=await stamp('07-ward');await leftEnd();await wait(250);const aw=await snap();
 check('wardDistinctNoDestruction',state(ww).active&&/ward/i.test(state(ww).name??String(state(ww).selected))&&aw.destruction.destroyed===bw.destruction.destroyed);
 const afterAll=await snap(),allPts=await pts(),allGroups=getGroups(allPts),destroyedGroups=allGroups.map(g=>({id:g.id,count:g.parts.filter(t=>t.loose).length,secondary:g.parts.filter(t=>t.loose&&t.cause==='lost-support').length})).filter(g=>g.count>0);
 report.finalWorld={state:afterAll.sandbox,destruction:afterAll.destruction,groups:destroyedGroups};
 check('twoRealIndependentStructureConsequences',destroyedGroups.filter(g=>g.count>=2).length>=2&&destroyedGroups.some(g=>g.secondary>=1));
 check('threeDistinctPowersWithActualPhysics',report.grasp&&state({sandbox:report.grasp.after}).fieldBursts>state({sandbox:report.grasp.before}).fieldBursts&&report.powerTests.filter(t=>t.castDelta>=1&&((t.released>0)||((t.afterStats.reimpulsed??0)>(t.beforeStats.reimpulsed??0)))).map(t=>t.slot).filter((v,i,a)=>a.indexOf(v)===i).length>=2);
 check('noEnemyDuringSandbox',afterAll.combat.health===100&&state(afterAll).opponentEnabled===false);
 // Optional authored localized restoration: if available, restore around
 // the second site's original ground ray, and ensure a genuinely distant
 // damaged structure remains loose. This is NOT a time-rewind simulation.
 if(state(afterAll).restoreAvailable&&g2&&destroyedGroups.some(g=>g.id===g2.id)){
   const localBefore=await pts(),far=allGroups.filter(g=>g.id!==g2.id&&destroyedGroups.some(x=>x.id===g.id)&&d2(g.center,g2.center)>23);
   const targetGround=[g2.center[0],.25,g2.center[2]];
   await aimAt(targetGround);
   await page.keyboard.down('Shift');try{await tap('t')}finally{await page.keyboard.up('Shift')}
   await wait(350);const restoredLocal=await stamp('07b-local-restore');
   const localAfter=await pts(),allLocal=getGroups(localAfter);
   const groupNow=allLocal.find(g=>g.id===g2.id),farBefore=localBefore.filter(t=>t.loose&&far.some(g=>g.id===groupId(t))).length,farAfter=localAfter.filter(t=>t.loose&&far.some(g=>g.id===groupId(t))).length;
   report.localRestore={aim:restoredLocal.aimPoint,lastRestored:state(restoredLocal).lastRestored,restoredGroup:g2.id,groupIntact:groupNow?.parts.every(t=>!t.loose&&t.sourceIntact!==false),farDamagedGroups:far.map(g=>g.id),farBefore,farAfter};
   check('actualLocalRestoreAtomic',report.localRestore.lastRestored>0&&report.localRestore.groupIntact&&(!farBefore||farBefore===farAfter));
 }

 // Complete world reset, no counters/source slots retained. Then actual free
 // flight across old boundary (optional skip only explicit env) and landing.
 const restored=await reset(),resetPts=await pts(),maxDelta=Math.max(0,...resetPts.map(t=>d3(center(t),center(orig.get(keyOf(t))??t))));
 report.reset={destroyed:restored.destruction.destroyed,active:restored.destruction.active,colliders:restored.destruction.exactCollidersIntact,maxDelta,allIntact:resetPts.every(t=>!t.loose&&t.sourceIntact!==false),sandbox:restored.sandbox};
 check('completeWorldReset',restored.destruction.destroyed===0&&restored.destruction.active===0&&restored.destruction.exactCollidersIntact===initial.destruction.exactCollidersIntact&&maxDelta<.001&&report.reset.allIntact&&casts(restored)===0&&state(restored).fieldBursts===0&&['fieldApplications','fieldAffected','fieldUniqueBodies','reimpulsed','secondaryReleases','reconstructed'].every(k=>(restored.destruction[k]??0)===0));
 await stamp('08-world-reset');
 if(process.env.QA_SKIP_LONG_ROUTE!=='1'){await altitude(10);let f=await moveTo([-10,10,0],{sprint:true,maxSteps:35});if(d2(f.position,[-10,10,0])>3){await altitude(35);f=await moveTo([-10,35,0],{sprint:true,maxSteps:35})}await altitude(10);f=await moveTo([-105,10,0],{sprint:true,maxSteps:24,tolerance:1.2});if(f.position[0]>-99){await altitude(45);f=await moveTo([-105,45,0],{sprint:true,maxSteps:24,tolerance:1.2})}await stamp('09-free-flight-beyond-old-limit');check('actualFreeFlightBeyondOldBoundary',f.flying&&f.position[0]<-99);await altitude(1.0);await tap('f');await wait(2100);let land=await stamp('10-free-land-beyond-old-limit');check('actualLandingOnSourceRoad',!land.flying&&land.position[0]<-98&&Math.abs(land.position[1])<.5);await reset()}
 check('noPageErrors',report.errors.length===0);check('rendererKeptAdvancing',(await snap()).frame>initial.frame+150);
}catch(e){report.failure??=String(e);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.jpg',type:'jpeg',timeout:5000}).catch(()=>{})}
finally{
 try{if(page&&!page.isClosed())await leftEnd();await endCapture()}catch(e){report.warnings.push('capture closing:'+String(e))}
 clearInterval(guard);await browser?.close().catch(()=>{});report.endFreeMb=mb(freemem());await gpu('closed');
 for(const [label,r] of Object.entries(report.recordings)){if(r.frames>1){try{await exec('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i',r.timeline,'-vf','fps=30','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p',out+'/'+label+'.mp4'],{timeout:45000,windowsHide:true});r.mp4=out+'/'+label+'.mp4'}catch(e){r.encodingError=String(e)}}}
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks,failure:report.failure,errors:report.errors,groups:report.groups.map(g=>({id:g.id,count:g.count,center:g.center})),spells:report.powerTests.map(p=>({label:p.label,name:p.name,castDelta:p.castDelta,released:p.released,groupCounts:Object.fromEntries(Object.entries(p.groups).map(([k,g])=>[k,{count:g.count,direct:g.direct,secondary:g.secondary,maxMove:g.maxMove}])),reimpulseDelta:(p.afterStats.reimpulsed??0)-(p.beforeStats.reimpulsed??0)})),grasp:report.grasp?{fieldCenter:report.grasp.fieldCenter,trajectories:report.grasp.trajectories.filter(x=>x.approach>.1).slice(0,12),beforeStats:report.grasp.beforeStats,afterStats:report.grasp.afterStats}:null,finalWorld:report.finalWorld,reset:report.reset,timings:report.timings,gpu:report.gpu,minFreeMb:report.minFreeMb,recordings:report.recordings},null,2));
}
if(report.failure||Object.values(report.checks).some(v=>!v))process.exitCode=1;








