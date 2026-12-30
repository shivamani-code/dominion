import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem,totalmem} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
const width=Number(process.env.QA_WIDTH||1920),height=Number(process.env.QA_HEIGHT||1080),quality=process.env.QA_QUALITY||'medium';
const url=process.env.QA_SANDBOX_URL||'http://127.0.0.1:5197/?map=town10&quality='+quality+'&physics=cpu&feel=1&sandbox=1&world=1&mute=1';
const out='docs/qa-town10-world/'+(process.env.QA_LABEL||width+'x'+height+'-'+quality);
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
const state=s=>s.sandbox??{}; const world=s=>s.worldState??{}; const terrain=s=>s.destruction?.mutableGround??s.terrain??s.environmentStats?.mutableGround??null;
function casts(s){const x=state(s);return typeof x.casts==='number'?x.casts:Object.values(x.castsByPower??{}).reduce((n,v)=>n+(+v||0),0)}
async function select(slot){
 const s0=await snap();await tap(String(slot));await wait(100);const s=await snap();report.inputs.push({selectionSlot:slot,before:state(s0).selected,selected:state(s).selected,name:state(s).name});return s;
}
const expected=['Mystic Bolt','Sorcerous Barrier','Mystic Bind','Energy Absorption','Dark Apparition Surge','Stasis Field','Sentinel Command','Amplified Sorcery'];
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
  for(let i=0;i<Math.max(6,Math.ceil(afterMs/170));i++){await wait(170);const s=await snap(),ts=await pts();samples.push({ms:Math.round(performance.now()-t0),sandbox:state(s),destruction:s.destruction,worldState:world(s),terrain:terrain(s),parts:ts.filter(t=>t.loose).map(t=>({id:keyOf(t),name:t.name,group:isAssembly(t)?groupId(t):null,role:t.role,cause:t.cause,releasedAt:t.releasedAt,releaseOrder:t.releaseOrder,failedSupports:t.failedSupports,position:center(t),velocity:t.velocity,active:t.active,exactCollider:t.exactCollider,sourceIntact:t.sourceIntact}))});if([0,3,7,11,20].includes(i))await stamp(label+'-after-'+i)}
  await endPerfSpan(label+'-after-cast-including-capture');
  const a=await snap(),afterTargets=await pts();
  const released=afterTargets.filter(t=>t.loose&&!lookup.get(keyOf(t))?.loose),existingMoved=afterTargets.filter(t=>t.loose&&lookup.get(keyOf(t))?.loose).map(t=>({id:keyOf(t),motion:d3(center(lookup.get(keyOf(t))),center(t)),now:center(t),old:center(lookup.get(keyOf(t))),velocity:t.velocity}));
  const groups={};for(const t of released.filter(isAssembly)){const g=groupId(t);if(!groups[g])groups[g]={direct:0,secondary:0,count:0,maxMove:0,parts:[]};const r=groups[g];r.count++;if(t.cause==='direct')r.direct++;if(t.cause==='lost-support')r.secondary++;r.maxMove=Math.max(r.maxMove,d3(center(t),center(lookup.get(keyOf(t))??t)));r.parts.push({id:keyOf(t),name:t.name,role:t.role,cause:t.cause,releasedAt:t.releasedAt,islandId:t.islandId,failedSupports:t.failedSupports,sourceIntact:t.sourceIntact,exactCollider:t.exactCollider,position:center(t),origin:center(lookup.get(keyOf(t))??t)})}
  const result={label,slot,name:state(b).name,before:state(b),mid:state(mid),held:state(full),after:state(a),beforeStats:b.destruction,afterStats:a.destruction,beforeWorld:world(b),afterWorld:world(a),beforeTerrain:terrain(b),afterTerrain:terrain(a),beforeAim:b.aimPoint,chargeTarget:state(full).target,groups,released:released.length,existingMoved,samples,castDelta:casts(a)-casts(b),noPremature:casts(full)===casts(b)&&full.destruction.destroyed===b.destruction.destroyed,exactDropped:a.destruction.exactCollidersIntact<b.destruction.exactCollidersIntact};
  report.powerTests.push(result);return result;
 }finally{await leftEnd();if(captureIt)await endCapture()}
}
async function tryReadOnly(name,args=[]){try{return await page.evaluate(({name,args})=>typeof window.__doom?.[name]==='function'?window.__doom[name](...args):null,{name,args})}catch(e){report.warnings.push('Read-only '+name+': '+String(e));return null}}
async function worldSources(point,r=8,limit=100){
 for(const n of ['worldSources','reactiveSources','worldSourcesNear']){
   const result=await tryReadOnly(n,[...point,r,limit]);if(Array.isArray(result))return result;
 }
 return[];
}
async function inspectWorld(id){
 for(const n of ['worldInspect','inspectWorldSource','reactiveInspect']){
  const result=await tryReadOnly(n,[id]);if(result)return result;
 }return null;
}
async function terrainAt(x,z){
 for(const n of ['terrainSample','sampleTerrain','groundSample','terrainAt']){
  const result=await tryReadOnly(n,[x,z]);if(result!=null)return result;
 }return null;
}
const pointOf=s=>s.point??s.center??null;
const diff=(a,b)=>a-b;
const plus=(obj,key)=>Number(obj?.[key]??0);
const need=condition=>!!condition;
async function waitSlot(slot,timeout=9000){await select(slot);try{await page.waitForFunction(slot=>{const s=window.__doom.snapshot().sandbox;const min=[0,17,15,35,28,19,27,10,43][slot]??4;return !(s?.cooldown>0.025)&&(s?.energy??0)>=min},slot,{timeout})}catch(e){report.warnings.push('Cooldown waiting slot '+slot+': '+String(e))}return snap()}
function countCheck(k,val,why){check(k,val);if(!val&&why)report.warnings.push(k+': '+why)}
function distToBounds(p,b){if(!Array.isArray(b)||b.length<2)return Infinity;return Math.hypot(...p.map((x,i)=>Math.max(b[0][i]-x,x-b[1][i],0)))}
function normState(s){
 return Object.fromEntries(Object.entries(s??{}).filter(([k])=>['id','material','point','bounds','heat','fuel','char','burning','frozen','visible','matrix','color','charred','leafHidden'].includes(k)));
}
function partState(t){return {id:keyOf(t),name:t.name,role:t.role,group:groupId(t),position:center(t),center:t.center,velocity:t.velocity,loose:t.loose,fieldHits:t.fieldHits,fieldImpulse:t.fieldImpulse,fieldLastMode:t.fieldLastMode,worldFieldHits:t.worldFieldHits,worldFieldLastMode:t.worldFieldLastMode,stasis:t.stasis??t.frozen??t.stasisActive,exactCollider:t.exactCollider,sourceIntact:t.sourceIntact}}
function countGroups(ts){return getGroups(ts).map(g=>({id:g.id,count:g.count,loose:g.parts.filter(t=>t.loose).length,lostSupport:g.parts.filter(t=>t.loose&&t.cause==='lost-support').length}))}
async function ensureGround(goal){
 let s=await snap();if(s.flying){await altitude(Math.max(-.5,goal[1]+1));await tap('f');await wait(550)}
 return moveTo(goal,{maxSteps:35,tolerance:.65});
}
async function moveActualTo(goal,{tol=1.0,fly=true}={}){
 let s=await moveTo(goal,{maxSteps:38,tolerance:tol});if(d2(s.position,goal)<=tol+1)return s;
 if(!fly)return s;
 if(!s.flying)await altitude(9);else await altitude(9);
 s=await moveTo(goal,{sprint:true,maxSteps:36,tolerance:tol});if(d2(s.position,goal)>tol+1){await altitude(25);s=await moveTo(goal,{sprint:true,maxSteps:36,tolerance:tol});}
 if(d2(s.position,goal)<=tol+1){await altitude(goal[1]+.9);await tap('f');await wait(700);s=await snap()}
 return s;
}
async function scopedActualRestore(point){
 await aimAt(point);const a=await snap(),prev=await pts();await page.keyboard.down('Shift');try{await tap('t')}finally{await page.keyboard.up('Shift')}
 await wait(700);const b=await snap(),after=await pts();return{positionBefore:a.position,positionAfter:b.position,stationaryDrift:d2(a.position,b.position),aim:a.aimPoint,before:state(a),after:state(b),beforeWorld:world(a),afterWorld:world(b),beforeTerrain:terrain(a),afterTerrain:terrain(b),groupsBefore:countGroups(prev),groupsAfter:countGroups(after)};
}
async function trajectoryHold(slot,label,aim,hold=2.8){
 await waitSlot(slot);if(aim)await aimAt(aim);
 const pre=await snap(),orig=await pts(),loose=new Map(orig.filter(t=>t.loose).map(t=>[keyOf(t),t]));
 const heldFrames=[],afterFrames=[];await beginCapture(label);await beginPerfSpan();
 try{
  await leftBegin();for(let i=0;i<Math.ceil(hold*1000/150);i++){await wait(150);const s=await snap();heldFrames.push({t:time(),state:state(s),world:world(s),destruction:s.destruction,parts:(await pts()).filter(t=>loose.has(keyOf(t))).map(partState)});if(i===5||i===15)await stamp(label+'-held-'+i)}
  const h=await snap();await leftEnd();
  for(let i=0;i<14;i++){await wait(150);const s=await snap();afterFrames.push({t:time(),state:state(s),world:world(s),destruction:s.destruction,parts:(await pts()).filter(t=>loose.has(keyOf(t))).map(partState)});if(i===1||i===7||i===13)await stamp(label+'-after-'+i)}
  const post=await snap(),fieldCenter=state(h).target??aim;
  const traj=[];for(const[id,t]of loose){const series=heldFrames.map(f=>f.parts.find(p=>p.id===id)).filter(Boolean),after=afterFrames.map(f=>f.parts.find(p=>p.id===id)).filter(Boolean);if(!series.length||!after.length)continue;const old=center(t),c=Array.isArray(fieldCenter)?fieldCenter:aim,initial=d3(old,c),min=Math.min(...series.map(p=>d3(p.position,c))),end=d3(series.at(-1).position,c),max=Math.max(...after.map(p=>d3(p.position,c))),lift=Math.max(...series.map(p=>p.position[1]-old[1])),holdMotion=d3(series[0].position,series.at(-1).position),resumeMotion=d3(after[0].position,after.at(-1).position);traj.push({id,name:t.name,initial,min,approach:initial-min,approachRatio:initial>.001?(initial-min)/initial:0,end,max,repulsion:max-end,lift,holdMotion,resumeMotion,pullHit:series.some(p=>(p.fieldHits??0)>(t.fieldHits??0)&&/bind|pull/i.test(p.fieldLastMode??'')),repelHit:after.some(p=>(p.fieldHits??0)>(series.at(-1).fieldHits??0)&&/repel/i.test(p.fieldLastMode??'')),frozenSample:series.some(p=>p.stasis===true),maxStasisMotion:Math.max(0,...series.filter(p=>p.stasis===true).map(p=>{const pos=series.find(q=>q.stasis===true)?.position;return pos?d3(p.position,pos):0})),resumedFlag:after.some(p=>p.stasis===false),startPosition:old,lastHold:series.at(-1).position,lastAfter:after.at(-1).position})}
  const result={slot,label,pre:state(pre),hold:state(h),after:state(post),beforeStats:pre.destruction,afterStats:post.destruction,fieldCenter,trajectories:traj,heldFrames,afterFrames};
  report.fieldTests??=[];report.fieldTests.push(result);return result;
 }finally{await leftEnd();await endPerfSpan(label+'-including-capture');await endCapture()}
}
async function waitEvent(predicate,ms=6500,poll=160){
 const start=performance.now(),samples=[];while(performance.now()-start<ms){const s=await snap();samples.push(s);if(predicate(s,samples))return{ok:true,s,samples};await wait(poll)}
 return{ok:false,s:samples.at(-1),samples};
}
async function guardInputTest(){
 // UI-only genuine inputs; hide/show, pause/resume, book and wheel. No click injection.
 const initial=await snap();const domHud=()=>page.evaluate(()=>{
  const root=document.querySelector('.doom-hud');
  const panels=[...document.querySelectorAll('dialog,[role=dialog],.ds-codex,.ds-book,.ds-menu,.ds-panel')].filter(x=>!!x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden'&&!x.hidden);
  return{classes:root?.className,hudHidden:root?.dataset?.hudHidden,text:root?.innerText?.slice(0,1800),visible:!!root&&getComputedStyle(root).display!=='none'&&getComputedStyle(root).visibility!=='hidden',visiblePanels:panels.map(x=>({class:x.className,text:x.innerText?.slice(0,500)}))};
 });
 const before=await domHud();await tap('Tab');await wait(200);const book=await domHud();await tap('p');await wait(200);
 const s0=await snap();await page.mouse.move(width/2,height/2);await page.mouse.wheel(0,120);await wait(160);const s1=await snap();await tap(String(state(initial).selected||1));
 await tap('h');await wait(180);const hidden=await domHud();await tap('h');await wait(180);const restored=await domHud();
 await tap('p');await wait(220);const p0=await snap();await wait(700);const p1=await snap();const pauseHud=await domHud();await tap('p');await wait(260);const p2=await snap();
 report.ui={initial:before,book,hidden,restored,pauseHud,p0:{frame:p0.frame,simulation:p0.destruction?.simulationTime},p1:{frame:p1.frame,simulation:p1.destruction?.simulationTime},p2:{frame:p2.frame,simulation:p2.destruction?.simulationTime},wheel:[state(s0).selected,state(s1).selected]};
 countCheck('codexBookVisible',book.visiblePanels.some(x=>/power|codex|sorcery|abilities|barrier|bolt/i.test(x.text??''))||book.classes!==before.classes||/Mystic Bolt.*Sorcerous Barrier/s.test(book.text||'')&&book.text.length>(before.text||'').length+100,'No visible world book verified');
 countCheck('wheelSwitchesPower',state(s0).selected!==state(s1).selected);
 countCheck('hideAndShowHud',hidden.hudHidden==='yes'&&restored.hudHidden==='no'||!hidden.visible&&restored.visible);
 const sim0=p0.destruction?.simulationTime,sim1=p1.destruction?.simulationTime,sim2=p2.destruction?.simulationTime;
 countCheck('pauseFreezesAndResumesSimulation',Number.isFinite(sim0)&&Math.abs(sim1-sim0)<.06&&sim2>sim1+.05,'Render frame may continue while actual simulation pauses');
}
try{
 const pre=await gpu('preflight');if(report.startFreeMb<4000||pre&&pre.totalMiB-pre.usedMiB<1800||pre&&pre.utilPct>90&&pre.usedMiB>1100)throw new Error('Unsafe current resource headroom; no browser launched.');
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(['warning','error'].includes(m.type()))report.warnings.push(m.type()+': '+m.text().slice(0,400))});page.on('requestfailed',r=>report.warnings.push(r.url()+' '+r.failure()?.errorText));page.on('response',r=>{if(/town10-v[56]\.gltf|doom\.glb/i.test(r.url()))report.assetResponses.push({url:r.url(),status:r.status()})});page.on('crash',()=>report.failure='Renderer crash');
 guard=setInterval(()=>{const f=mb(freemem());report.minFreeMb=Math.min(report.minFreeMb??f,f);low=f<950?low+1:0;if(low>=3){report.failure='Memory safety: free RAM sustained below 950 MiB; closed own browser.';clearInterval(guard);browser?.close().catch(()=>{})}},2000);
 const t=performance.now();await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForFunction(()=>window.__doom?.snapshot().ready||document.querySelector('.doom-hud')?.dataset.phase==='error',null,{timeout:210000});if(!(await page.evaluate(()=>window.__doom?.snapshot()?.ready)))throw new Error('World mode did not boot: '+await page.locator('body').innerText());report.loadMs=Math.round(performance.now()-t);
 await wait(1000);let initial=await stamp('01-actual-world-start'),ts=await pts(),groups=getGroups(ts),original=new Map(ts.map(t=>[keyOf(t),t]));
 report.groups=groups.map(g=>({id:g.id,count:g.count,center:g.center,posts:g.posts.map(partState)}));report.initial={state:state(initial),world:world(initial),terrain:terrain(initial),destruction:initial.destruction,mobility:initial.mobility,position:initial.position};
 report.adapter=await page.evaluate(async()=>{const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});return a?{vendor:a.info?.vendor,architecture:a.info?.architecture,isFallbackAdapter:a.info?.isFallbackAdapter}:null});
 check('nativeTown10World',initial.mode==='doom-world'||state(initial).mode==='doom-world');check('nativeRTXWebGPU',/WebGPU/.test(initial.renderBackend)&&report.adapter?.vendor==='nvidia'&&!report.adapter?.isFallbackAdapter);check('actualV6',initial.assetLoaded&&report.assetResponses.some(r=>/town10-v6\.gltf/.test(r.url)&&r.status===200));
 countCheck('realWorldRegistered',plus(world(initial),'sources')>0,'World state source registration must be real');
 countCheck('authoredMutableTerrain',!!terrain(initial)&&plus(terrain(initial),'triangles')>0,'No actual mutable terrain diagnostic');
 check('noForcedEnemy',state(initial).opponentEnabled===false&&initial.combat?.health===100);
 if(!report.checks.nativeTown10World)throw new Error('World mode not active');
 // User-selectable power families: exact observed names; report omitted/unavailable slot.
 report.slots=[];for(let i=1;i<=8;i++){let q=await select(i);report.slots.push({slot:i,selected:state(q).selected,name:state(q).name})}
 countCheck('eightDistinctDoomSlots',new Set(report.slots.map(s=>s.name)).size===8&&report.slots.every((s,i)=>s.selected===i+1&&/mystic|sorcer|absorp|apparition|stasis|sentinel|amplified|barrier|command/i.test(s.name||'')));
 await perf('idle',150);await guardInputTest();
 const d0=await snap();await page.keyboard.down('s');try{await tap('Shift');await wait(350)}finally{await page.keyboard.up('s')}
 const d1=await stamp('01b-actual-armor-dash');report.motion={dashStart:d0.position,dashEnd:d1.position,mobilityStart:d0.mobility,mobilityEnd:d1.mobility};
 countCheck('actualWorldDash',d2(d0.position,d1.position)>.8&&(d1.mobility?.dashCount??0)>(d0.mobility?.dashCount??0));
 await tap('v');await wait(200);const firstPerson=await stamp('01c-actual-first-person');await tap('v');await wait(250);const thirdPerson=await snap();
 countCheck('cameraActualViewSwitch',firstPerson.mobility?.view!==d1.mobility?.view&&thirdPerson.mobility?.view===d1.mobility?.view);
 await tap('f');await wait(150);await held(['Space'],500);const f1=await stamp('01d-actual-flight');await tap('f');await wait(1000);const f2=await snap();
 countCheck('armorFlightAndLanding',f1.flying&&f1.position[1]>d1.position[1]+.5&&!f2.flying);
 // All tests below run in the same world. No global restore between stages.
 // Find an actual authored reactive source, not procedural test scenery.
 const candidatePoints=[initial.position,[8.205,9.119,-6.704],[3,.2,-12.5],[6,.2,-16.75],[0,.2,0],[10,.2,-8],[-10,.2,4],[20,.2,-20],[-40,.2,26.98]];
 if(process.env.QA_HEAT_TARGET)candidatePoints.unshift(JSON.parse(process.env.QA_HEAT_TARGET));
 let thermalCandidates=[];for(const p of candidatePoints)thermalCandidates.push(...await worldSources(p,18,100));
 thermalCandidates=[...new Map(thermalCandidates.filter(x=>x.id&&pointOf(x)).map(x=>[x.id,x])).values()];
 const heatTypes=['grass','foliage','wood'];
 const heatScore=v=>Math.abs((pointOf(v)[1]??0)-1)*1.2+d2(pointOf(v),initial.position)+(v.material==='grass'?0:v.material==='foliage'?1:2);
 let thermalSource=thermalCandidates.find(x=>x.id==='source:SOURCE_FOLIAGE_SM_Aporosa_(0,_-1)#1@0')??thermalCandidates.filter(x=>heatTypes.includes(x.material)).sort((a,b)=>heatScore(a)-heatScore(b))[0];
 if(process.env.QA_HEAT_TARGET){const p=JSON.parse(process.env.QA_HEAT_TARGET);thermalSource=thermalCandidates.filter(x=>heatTypes.includes(x.material)).sort((a,b)=>d3(pointOf(a),p)-d3(pointOf(b),p))[0]??thermalSource}
 report.thermalCandidates={count:thermalCandidates.length,chosen:thermalSource,nearbyMaterials:Object.fromEntries([...new Set(thermalCandidates.map(x=>x.material))].map(m=>[m,thermalCandidates.filter(x=>x.material===m).length]))};
 // If source read-only diagnostic unavailable use genuine world-source aggregate,
 // mark the exact identity gate failed rather than inventing IDs.
 const heatAim=process.env.QA_HEAT_TARGET?JSON.parse(process.env.QA_HEAT_TARGET):/Aporosa_\(0,_-1\)#1@0/.test(thermalSource?.id??'')?[7.276,2.0,-6.299]:thermalSource?pointOf(thermalSource):[3,.1,-12.5];
 let s=await snap();if(d2(s.position,heatAim)>24){const away=[heatAim[0]+4,.2,heatAim[2]+4];await moveActualTo(away,{tol:1.2})}
 const heatBefore=await worldSources(heatAim,10,100),distantControl=thermalCandidates.find(x=>d2(pointOf(x),heatAim)>20&&heatTypes.includes(x.material))??thermalCandidates.find(x=>d2(pointOf(x),heatAim)>20),distantBefore=distantControl?await inspectWorld(distantControl.id):null;
 const heatOriginal=await snap();await waitSlot(1);await aimAt(heatAim);
 await stamp('02-bolt-source-before');await beginCapture('01-bolt-move-jump');await beginPerfSpan();
 let moveBefore,whileMove,whileJump,afterRelease;
 try{
  moveBefore=await snap();await leftBegin();await wait(220);await held(['s'],420);whileMove=await snap();await tap('Space');await wait(210);whileJump=await stamp('03-held-bolt-airborne');
  await aimAt(heatAim);await wait(120);const hold=await snap();await leftEnd();await wait(1200);afterRelease=await stamp('04-bolt-impact');report.concurrent={before:moveBefore,walking:whileMove,airborne:whileJump,fullHold:hold,after:afterRelease};
 }finally{await leftEnd();await endPerfSpan('bolt-move-jump-including-capture');await endCapture()}
 countCheck('castAndLocomotionConcurrent',state(whileMove).active&&d2(moveBefore.position,whileMove.position)>.35&&state(whileJump).active&&whileJump.position[1]-whileMove.position[1]>.25);
 countCheck('upperBodyCastWhileGroundGait',state(whileMove).active&&['anticipate','hold','release'].includes(whileMove.mobility?.castState)&&((whileMove.mobility?.actualSpeed??0)>0)&&whileMove.mobility?.gaitPhase!==moveBefore.mobility?.gaitPhase);
 countCheck('boltReleasedOnce',casts(afterRelease)>casts(moveBefore)&&state(afterRelease).active===false);
 // Retry a stationary genuine cast if concurrent test was a miss; account all impacts.
 if(plus(world(afterRelease),'impacts')<=plus(world(heatOriginal),'impacts')){
   await waitSlot(1);const b=await chargedCast({slot:1,label:'bolt-thermal-retry',point:heatAim,afterMs:1500});report.thermalRetry=b.label;
 }
 const heatEarly=await snap(),heatEarlySrc=await worldSources(heatAim,10,100);
 // If targeted Bolt warmed only the trunk/road (canopy collision is porous),
 // use an actual broad amplified contact at the source tree oak curb, not a diagnostic mutation.
 if(!heatEarlySrc.some(x=>heatTypes.includes(x.material)&&(x.burning||x.fuel<.985||x.char>.08))){await waitSlot(1);const actualCanopy=/Aporosa_\(0,_-1\)#1@0/.test(thermalSource?.id??'')?[9.975,9.645,-1.372]:heatAim;await chargedCast({slot:1,label:'01b-bolt-original-canopy',point:actualCanopy,afterMs:1500});const follow=await worldSources(heatAim,10,100);if(!follow.some(x=>heatTypes.includes(x.material)&&(x.burning||x.fuel<.985||x.char>.08))){await waitSlot(8);await chargedCast({slot:8,label:'01c-amplified-thermal-source',point:[heatAim[0],.12,heatAim[2]],afterMs:1500});}}
 const timeSeries=[];for(let i=0;i<5;i++){await wait(900);const a=await snap();timeSeries.push({t:time(),state:world(a),sources:(await worldSources(heatAim,10,100)).filter(x=>x.char>0||x.burning).map(normState)});}
 const heatLate=await stamp('05-persistent-world-material');const heatLateSrc=await worldSources(heatAim,10,100);
 const distantAfter=distantControl?await inspectWorld(distantControl.id):null;
 const origHeat=new Map(heatBefore.map(x=>[x.id,x]));
 const changed=heatLateSrc.filter(x=>origHeat.has(x.id)&&(x.char>(origHeat.get(x.id).char??0)+.015||x.fuel<(origHeat.get(x.id).fuel??0)-.015||x.heat>(origHeat.get(x.id).heat??0)+.015));
 report.thermal={chosen:thermalSource,aim:heatAim,before:world(heatOriginal),early:world(heatEarly),late:world(heatLate),beforeSources:heatBefore.map(normState),earlySources:heatEarlySrc.map(normState),lateSources:heatLateSrc.map(normState),changed:changed.map(normState),distinctMaterials:[...new Set(changed.map(x=>x.material))],distantBefore,distantAfter,timeSeries};
 check('actualWorldImpact',plus(world(heatLate),'impacts')>plus(world(heatOriginal),'impacts'));
 countCheck('persistentRealMaterialResponse',plus(world(heatLate),'charred')>plus(world(heatOriginal),'charred')&&changed.length>0,'Need same source ID material/char proof');
 countCheck('combustibleExistingFuelResponse',changed.some(x=>heatTypes.includes(x.material)&&((x.fuel??1)<(origHeat.get(x.id).fuel??1)-.015||x.burning))||plus(world(heatLate),'hiddenVegetation')>plus(world(heatOriginal),'hiddenVegetation'),'No actual combustible fuel/leaf state change verified');
 check('thermalSpreadObserved',plus(world(heatLate),'spreadEvents')>plus(world(heatEarly),'spreadEvents'));
 countCheck('multipleActualMaterialResponses',report.thermal.distinctMaterials.length>=2);
 if(distantBefore&&distantAfter)check('unaffectedRemoteThermalSource',Math.abs((distantAfter.char??0)-(distantBefore.char??0))<.001&&Math.abs((distantAfter.fuel??0)-(distantBefore.fuel??0))<.001);
 // Genuine world-oriented directional surge (not renamed radial-only pulse).
 await waitSlot(5);const surAim=thermalSource?[heatAim[0],Math.max(.12,Math.min(heatAim[1],1.05)),heatAim[2]]:[3,.1,-12.5];
 const surge=await chargedCast({slot:5,label:'02-dark-apparition-surge',point:surAim,afterMs:2200});
 countCheck('actualSurgeWorldContact',surge.castDelta>0&&plus(surge.after,'surgeContacts')>plus(surge.before,'surgeContacts')&&plus(surge.afterWorld,'impacts')>plus(surge.beforeWorld,'impacts'),'Require actual contact/impact, not particles or cast counter alone');
 // Ground patch is a bounded original asphalt slab. Damage from actual aimed
 // Amplified Sorcery then walk into changed collision without diagnostic teleport.
 let groundBefore=terrain(await snap());
 if(groundBefore){
   const c=groundBefore.center??[3,.02,-12.5],point=process.env.QA_TERRAIN_TARGET?JSON.parse(process.env.QA_TERRAIN_TARGET):[c[0],.025,c[2]],approach=[point[0],.03,groundBefore.bounds?.[1]?.[2]+2.2||point[2]+6.5];
   let route=await moveActualTo(approach,{tol:1});report.terrainApproach=route.position;
   const beforeProbe=await terrainAt(point[0],point[2]),originalGround=terrain(await snap());
   await waitSlot(8);const a=await chargedCast({slot:8,label:'03-amplified-authored-ground',point,holdMs:1850,afterMs:2500});
   let actualGround=terrain(await snap()),groundPoint=Array.isArray(a.held.target)?a.held.target:point;
   if(plus(actualGround,'changed')<=plus(originalGround,'changed')){
     const pnt=[c[0],.025,c[2]];await waitSlot(8);const b=await chargedCast({slot:8,label:'03b-amplified-ground-retry',point:pnt,holdMs:1850,afterMs:2500});actualGround=terrain(await snap());groundPoint=Array.isArray(b.held.target)?b.held.target:pnt;
   }
   report.terrainBefore={point,originalGround,beforeProbe,aimed:groundPoint};
   const sampleAfter=await terrainAt(groundPoint[0],groundPoint[2]);await stamp('06-original-asphalt-deformed');
   let walkStart=await snap();if(walkStart.flying){await tap('f');await wait(650);walkStart=await snap()}
   const walkPath=[walkStart.position];let cur=walkStart;
   for(let i=0;i<3;i++){
     cur=await moveTo([groundPoint[0],0,groundPoint[2]],{maxSteps:14,tolerance:.38});walkPath.push(cur.position);
     await wait(450);cur=await snap();walkPath.push(cur.position);
     if(d2(cur.position,groundPoint)<.8&&cur.position[1]<-.25)break;
     if(d2(cur.position,groundPoint)>.8){await tap('Space');await wait(180)}
   }
   await wait(600);const groundedObservation=await waitEvent(q=>q.grounded===true&&d2(q.position,groundPoint)<1.7,1500,80);const floor=groundedObservation.ok?groundedObservation.s:await snap();await stamp('07-walk-on-new-ground');const floorSample=await terrainAt(floor.position[0],floor.position[2]);
   report.ground={point,groundPoint,originalGround,actualGround,sampleBefore:beforeProbe,sampleAfter,floor:floor.position,floorGrounded:floor.grounded,floorSample,groundedObservation:groundedObservation.ok,walkStart:walkStart.position,walkPath};
   countCheck('terrainActualRevisionAndDepth',plus(actualGround,'revision')>plus(originalGround,'revision')&&plus(actualGround,'changed')>0&&plus(actualGround,'depth')>.25,'No actual source geometry height change');
   check('terrainDepthTargetAtLeastPoint6',plus(actualGround,'depth')>=.6);
   const sampleMatches=q=>Number.isFinite(q?.current)&&Number.isFinite(q?.firstCollisionHeight)&&Math.abs(q.firstCollisionHeight-q.current)<=.12; countCheck('terrainRenderAndCollisionSameHeight',sampleMatches(beforeProbe)&&sampleMatches(sampleAfter)&&sampleAfter.original-sampleAfter.current>.25,'Independent nav ray must match actual source render height, with genuine deformation');
   countCheck('playerTraversedNewCollisionHeight',!floor.flying&&floor.grounded===true&&d2(floor.position,groundPoint)<1.7&&floor.position[1]<walkStart.position[1]-.25&&sampleMatches(floorSample)&&Math.abs(floor.position[1]-floorSample.firstCollisionHeight)<=.22,'Grounded feet must match independent nav ray AND rendered geometry.');
   const unsafe=await scopedActualRestore([groundPoint[0],floorSample?.current??(groundPoint[1]-.4),groundPoint[2]]);report.ground.unsafeLocalRestore=unsafe; countCheck('occupiedGroundRepairSafelyRefused',unsafe.after.restoreCode==='player-overlap'&&plus(unsafe.after,'lastRestored')===0&&plus(unsafe.afterTerrain,'revision')===plus(unsafe.beforeTerrain,'revision')&&unsafe.stationaryDrift<.03,'Expected explicit safety refusal while real player occupies changed pavement');await stamp('07b-ground-repair-refused');
   await tap('Space');await wait(240);const jump=await snap();countCheck('jumpOutOfDeformation',jump.position[1]>floor.position[1]+.3); await wait(750);const exit=await moveTo(approach,{maxSteps:30,tolerance:.75});report.ground.exitFeet=exit.position; countCheck('walkBackOutOfDeformedSurface',d2(exit.position,approach)<2&&exit.position[1]>floor.position[1]+.25);
 }else{check('terrainActualRevisionAndDepth',false);check('terrainDepthTargetAtLeastPoint6',false);check('playerTraversedNewCollisionHeight',false)}
 // Multi-structure physical cascade at real original source architecture.
 let targets=await pts(),currentGroups=getGroups(targets),g1=nearGroup(currentGroups.filter(g=>g.parts.every(p=>!p.loose)),[5.63,0,-19.8]);
 if(!g1)g1=nearGroup(currentGroups,[5.63,0,-19.8]);
 if(g1){
   const site=await nearSite(g1);if(site.ok){
    const p=support(g1,site.state.position),goal=[p.center[0],Math.min(p.center[1],(p.bounds?.[0]?.[1]??.15)+.85),p.center[2]];
    await waitSlot(5);const s1=await chargedCast({slot:5,label:'04-source-structure-directional',point:goal,afterMs:2400});
    if(!s1.groups[g1.id]?.count){
      await waitSlot(8);await chargedCast({slot:8,label:'04b-source-shelter-amplified',point:goal,afterMs:2500});
    }
    report.firstStructure={id:g1.id,target:p,goaled:goal};
   }
 }
 // Prefer actual authored 24m parking bay. Document direct source group count
 // and upper part fall; no claims about full static skyscraper.
 targets=await pts();currentGroups=getGroups(targets);let g2=currentGroups.find(g=>/parking/i.test(g.id)&&g.id!==g1?.id&&g.parts.every(p=>!p.loose));
 if(!g2)g2=currentGroups.find(g=>g.id!==g1?.id&&g.parts.every(p=>!p.loose));
 if(g2){
   const site=await nearSite(g2);if(site.ok){
    const target=/parking/i.test(g2.id)?[...g2.parts].sort((a,b)=>d3(a.center,[35.73,1.87,-29.32])-d3(b.center,[35.73,1.87,-29.32]))[0]:support(g2,site.state.position);
    const wp=[target.center[0],Math.min(target.center[1],(target.bounds?.[0]?.[1]??.12)+.9),target.center[2]];
    await stamp('08-source-landmark-before');await waitSlot(8);
    let major=await chargedCast({slot:8,label:'05-amplified-landmark-collapse',point:wp,holdMs:2000,afterMs:2800});
    if(!major.groups[g2.id]?.count){await waitSlot(5);major=await chargedCast({slot:5,label:'05b-landmark-surge',point:wp,afterMs:2500})}
    report.landmark={id:g2.id,goal:wp,target,major:major.label,groups:major.groups,released:major.released,actualUpperDrop:Math.max(0,...Object.values(major.groups).flatMap(g=>g.parts.map(p=>p.origin[1]-p.position[1])))};
   }
 }
 let afterStructures=await pts(),destroyedGroups=countGroups(afterStructures).filter(g=>g.loose>0);report.structureConsequences={groups:destroyedGroups,stats:(await snap()).destruction};
 countCheck('twoOriginalStructuresDamaged',destroyedGroups.filter(g=>g.loose>=2).length>=2);
 countCheck('actualConnectedSecondaryCascade',destroyedGroups.some(g=>g.lostSupport>=2));
 countCheck('largePhysicalTarget30Parts',destroyedGroups.reduce((n,g)=>n+g.loose,0)>=30&&destroyedGroups.reduce((n,g)=>n+g.lostSupport,0)>=10);
 countCheck('largeUpperSourceDisplacement',plus(report.landmark,'actualUpperDrop')>=5);
 // Re-use the OLD actual source pieces. Choose reachable moving original body
 // by current position, not original detached mesh home. Real field stats.
 let preBind=await snap(),beforeBodies=(await pts()).filter(p=>p.loose),nearestBodies=[...beforeBodies].sort((a,b)=>d3(center(a),preBind.position)-d3(center(b),preBind.position));
 let bindTarget=nearestBodies.find(p=>d3(center(p),preBind.position)<15&&p.active!==false)??nearestBodies[0];
 if(bindTarget){
   const point=center(bindTarget);if(d3(point,preBind.position)>24)await moveActualTo([point[0]+5,0,point[2]+5],{tol:1.2});
   const bind=await trajectoryHold(3,'06-bind-existing-authored-debris',center(bindTarget),3.2);
   const affected=bind.trajectories.filter(t=>t.pullHit),repelled=affected.filter(t=>t.repelHit&&t.repulsion>.10),median=a=>{let v=a.sort((a,b)=>a-b);return v.length?v[Math.floor(v.length/2)]:null};
   report.bindMetrics={actualOldBodyCount:beforeBodies.length,affectedOld:affected.length,repelledOld:repelled.length,medianApproachRatio:median(affected.map(t=>t.approachRatio)),lifted2m:affected.filter(t=>t.lift>=2).length};
   check('actualBindExistingSourceIdentity',affected.some(t=>t.approach>.15&&t.repulsion>.10&&t.repelHit)&&plus(bind.after,'fieldAffected')>plus(bind.pre,'fieldAffected'));
   check('bindWorldScale25ExistingBodies',affected.length>=25&&report.bindMetrics.medianApproachRatio>=.4&&report.bindMetrics.lifted2m>=1);
   // Actual distinct suspension of moved bodies, then physical continuation.
   const prevS=await snap(),looseNow=(await pts()).filter(p=>p.loose&&d3(center(p),prevS.position)<28);
   const moving=looseNow.filter(p=>Math.hypot(...(p.velocity??[0,0,0]))>.12).sort((a,b)=>d3(center(a),prevS.position)-d3(center(b),prevS.position));
   const freezeTarget=moving[0]??looseNow.sort((a,b)=>d3(center(a),prevS.position)-d3(center(b),prevS.position))[0];
   if(freezeTarget){
     const freeze=await trajectoryHold(6,'07-stasis-actual-existing-debris',center(freezeTarget),2.2);
     const paused=freeze.trajectories.filter(t=>t.frozenSample&&t.maxStasisMotion<.07);
     report.stasisMetrics={actualStasisCounter:plus(freeze.hold,'stasisAffected')-plus(freeze.pre,'stasisAffected'),frozenOldIds:paused.map(t=>t.id),resumedOldIds:paused.filter(t=>t.resumedFlag&&t.resumeMotion>.08).map(t=>t.id),maxActualStasisBodies:Math.max(0,...freeze.heldFrames.map(x=>plus(x.destruction,'stasisBodies'))),releasedStasisBodies:plus(freeze.afterStats,'stasisBodies')};
     countCheck('realStasisAndResumption',report.stasisMetrics.actualStasisCounter>0&&report.stasisMetrics.maxActualStasisBodies>0&&report.stasisMetrics.releasedStasisBodies===0&&report.stasisMetrics.frozenOldIds.length>0&&report.stasisMetrics.resumedOldIds.length>0,'Need actual body IDs held/suspended and then physically move');
   }else check('realStasisAndResumption',false);
 }else{check('actualBindExistingSourceIdentity',false);check('bindWorldScale25ExistingBodies',false);check('realStasisAndResumption',false)}
 // Optional combat must be opt-in and test actual incoming hostile projectile.
 // First prove empty absorption does not fabricate stored power/redirects.
 await waitSlot(4);const emptyBefore=await snap();await leftBegin();await wait(650);await leftEnd();await wait(450);const emptyAfter=await snap();
 report.emptyAbsorption={before:state(emptyBefore),after:state(emptyAfter)};check('emptyAbsorptionNoFakeRedirect',plus(state(emptyAfter),'absorbed')===plus(state(emptyBefore),'absorbed')&&plus(state(emptyAfter),'redirected')===plus(state(emptyBefore),'redirected'));
 // Return to the open original road near the actual optional enemy spawn.
 const enemyOrigin=initial.enemySpawn??[9,0,-14],combatFoot=[enemyOrigin[0]+5.5,.03,enemyOrigin[2]+3.8];
 let combatPos=await moveActualTo(combatFoot,{tol:1.1});if(combatPos.flying){await altitude(.9);await tap('f');await wait(600);combatPos=await snap()}
 report.combatApproach={enemyOrigin,requested:combatFoot,actual:combatPos.position};
 await tap('x');await wait(200);let opt=await snap();check('enemyOnlyOptIn',state(opt).opponentEnabled===true&&state(initial).opponentEnabled===false);
 const enemyPoint=s=>{const p=state(s).enemyPosition??s.enemyPosition??s.combat?.enemyPosition??state(s).allyPosition??enemyOrigin;return [p[0],p[1]+1.25,p[2]]};
 async function incomingTest(slot,label,key){
   let attempts=[];for(let i=0;i<4;i++){
     await waitSlot(slot,8500);let pre=await snap();if(pre.combat?.health<=0){report.warnings.push('Real encounter ended before '+label);break}
     let enemy=enemyPoint(pre);const distance=d2(pre.position,enemy);
     if(distance<3.8){await aimAt(enemy);await held(['s'],500);pre=await snap();enemy=enemyPoint(pre)}
     await aimAt(enemy);await beginCapture(label+'-try-'+(i+1));let hold,post,ev;
     try{
       const baseline=plus(state(pre),key);await leftBegin();
       ev=await waitEvent(s=>plus(state(s),key)>baseline||s.combat?.health<=0||!state(s).active,6800,125);hold=await stamp(label+'-held-'+(i+1));
       await leftEnd();await wait(1450);post=await stamp(label+'-after-'+(i+1));
       const result={pre:state(pre),hold:state(hold),after:state(post),hpBefore:pre.combat?.health,hpHeld:hold.combat?.health,hpAfter:post.combat?.health,samples:ev.samples.map(s=>({ms:s.frame,state:state(s),hp:s.combat?.health,enemyHealth:s.combat?.enemyHealth})),actualDelta:plus(state(hold),key)-baseline};
       attempts.push(result);
       if(result.actualDelta>0)break;
     }finally{await leftEnd();await endCapture()}
   }
   return attempts;
 }
 report.barrier=await incomingTest(2,'08-barrier-interception','intercepted');
 countCheck('barrierInterceptedRealHostileProjectile',report.barrier.some(a=>a.actualDelta>0));
 report.absorption=await incomingTest(4,'09-absorption-redirect','absorbed');
 const abs=report.absorption.find(a=>a.actualDelta>0);
 countCheck('realAbsorptionStoresIncomingEnergy',!!abs&&plus(abs.hold,'storedEnergy')>plus(abs.pre,'storedEnergy'));
 countCheck('realAbsorbedEnergyRedirect',!!abs&&plus(abs.after,'redirected')>plus(abs.pre,'redirected'));
 countCheck('redirectActualCollision',!!abs&&plus(abs.after,'redirectHits')>plus(abs.pre,'redirectHits'),'Aim into actual moving enemy/body/solid; no claim redirected projectile hit if it missed');
 // Disable hostile before testing existing Sentinel as actual commanded ally.
 const en=await snap();if(state(en).opponentEnabled)await tap('x');await wait(150);
 const commandBefore=await snap(),actorPos=state(commandBefore).allyPosition??state(commandBefore).enemyPosition??enemyOrigin;
 let rally=[actorPos[0]+4,.05,actorPos[2]+3.5];if(process.env.QA_COMMAND_TARGET)rally=JSON.parse(process.env.QA_COMMAND_TARGET);
 await waitSlot(7);const cmd=await chargedCast({slot:7,label:'10-sentinel-command',point:rally,holdMs:700,maxHold:false,afterMs:2800});
 const commandAfter=await snap(),actualAlly=state(commandAfter).allyPosition,move=Array.isArray(actualAlly)?d2(actualAlly,actorPos):0;
 report.command={before:state(commandBefore),after:state(commandAfter),requested:rally,initialActor:actorPos,actualMove:move,realBodyShotDelta:plus(state(commandAfter),'botShots')-plus(state(commandBefore),'botShots'),realBodyHitDelta:plus(state(commandAfter),'botHits')-plus(state(commandBefore),'botHits')};
 countCheck('sentinelCommandRealActorMovement',plus(report.command.after,'commands')>plus(report.command.before,'commands')&&report.command.after.allyEnabled===true&&move>.25);
 check('sentinelCommandActualAttackContact',report.command.realBodyHitDelta>0);
 // Original material state survives other powers and movement until explicit restore.
 const beforeReset=await stamp('11-persistent-changed-district'),beforeResetTargets=await pts();
 let preResetSourceStates=[];for(const x of (report.thermal?.changed??[]).slice(0,18)){const v=await inspectWorld(x.id);if(v)preResetSourceStates.push(normState(v))}
 report.finalPersistent={world:world(beforeReset),terrain:terrain(beforeReset),destruction:beforeReset.destruction,power:state(beforeReset),groups:countGroups(beforeResetTargets),sameThermalSources:preResetSourceStates};
 countCheck('worldPersistsAcrossMultiplePowers',plus(world(beforeReset),'charred')>plus(world(initial),'charred')&&plus(terrain(beforeReset),'depth')>0&&beforeReset.destruction.destroyed>0);
 // Verify safe restoration from an actual position outside the modified patch,
 // after showing the prior crater persisted across other powers.
 if(report.ground?.actualGround&&plus(terrain(beforeReset),'depth')>0){const gp=report.ground.groundPoint,b=terrain(beforeReset).bounds;const repairFoot=[gp[0],.04,b?.[1]?.[2]+2.8||gp[2]+6];let rs=await moveActualTo(repairFoot,{tol:.85});if(rs.flying){await tap('f');await wait(550);rs=await snap()}const beforeRepairProbe=await terrainAt(gp[0],gp[2]);const local=await scopedActualRestore([gp[0],beforeRepairProbe?.current??gp[1]-.35,gp[2]]);const afterRepairProbe=await terrainAt(gp[0],gp[2]);report.safeGroundRepair={actualFeet:rs.position,local,beforeRepairProbe,afterRepairProbe};countCheck('safeTerrainRepairRestoresActualGeometry',local.after.restoreCode==='restored'&&plus(local.afterTerrain,'depth')===0&&Number.isFinite(afterRepairProbe?.current)&&Math.abs(afterRepairProbe.current-afterRepairProbe.original)<.001&&Math.abs(afterRepairProbe.firstCollisionHeight-afterRepairProbe.original)<.12);await stamp('11b-safe-local-ground-repair');}
 // Global T is a utility, not an alleged MCU rewind.
 await tap('t');await wait(650);const resetState=await stamp('12-exact-world-reset'),resetTargets=await pts();
 let resetMaterials=[];for(const x of (report.thermal?.beforeSources??[]).slice(0,30)){const v=await inspectWorld(x.id);if(v)resetMaterials.push({old:x,actual:normState(v)})}
 const maxDelta=Math.max(0,...resetTargets.map(t=>d3(center(t),center(original.get(keyOf(t))??t))));
 const resetProbe=report.ground?await terrainAt(report.ground.groundPoint[0],report.ground.groundPoint[2]):null;
 report.reset={world:world(resetState),terrain:terrain(resetState),destruction:resetState.destruction,sandbox:state(resetState),maxDelta,allOriginal:resetTargets.every(t=>!t.loose&&t.sourceIntact!==false),resetMaterials,resetProbe};
 check('resetAllOriginalSources',resetState.destruction.destroyed===0&&resetState.destruction.exactCollidersIntact===initial.destruction.exactCollidersIntact&&maxDelta<.001&&report.reset.allOriginal);
 countCheck('resetThermalStateExact',plus(world(resetState),'burning')===0&&plus(world(resetState),'charred')===0&&plus(world(resetState),'scorchedGround')===0&&resetMaterials.length>0&&resetMaterials.every(x=>Math.abs((x.old.fuel??0)-(x.actual.fuel??0))<.001&&Math.abs((x.old.char??0)-(x.actual.char??0))<.001&&(x.actual.heat??0)<.001));
 countCheck('resetTerrainExactDepthAndGeometry',plus(terrain(resetState),'depth')===0&&plus(terrain(resetState),'changed')===0&&plus(terrain(resetState),'triangles')===plus(terrain(initial),'triangles'));
 countCheck('resetPowerActorAndFieldState',state(resetState).opponentEnabled===false&&!state(resetState).allyEnabled&&['commands','storedEnergy','absorbed','redirected','intercepted','fieldAffected','stasisAffected','surgeContacts','groundChanged'].every(k=>plus(state(resetState),k)===0));
 const aimSamples=Object.values(report.snapshots).filter(q=>Number.isFinite(q.feel?.aimRayDot)&&Number.isFinite(q.feel?.aimOriginDelta));report.aimInvariants={samples:aimSamples.length,minDot:Math.min(...aimSamples.map(q=>q.feel.aimRayDot)),maxOriginDelta:Math.max(...aimSamples.map(q=>q.feel.aimOriginDelta))};countCheck('centralAimRayInvariant',aimSamples.length>0&&report.aimInvariants.minDot>.998&&report.aimInvariants.maxOriginDelta<.004);check('nativeNoPageErrors',report.errors.length===0);
 const postPerf=await snap();check('actualRendererAdvancing',postPerf.frame>initial.frame+150);
 check('nativeIdlePerformanceTarget',report.timings.idle?.avgFps>=60&&report.timings.idle?.p95Ms<=33.4);
 const intense=Object.entries(report.timings).filter(([k,v])=>k.includes('collapse')&&v.count>=150);
 if(intense.length)check('nativeIntensePerformanceTarget',intense.every(([,v])=>v.avgFps>=35&&v.p95Ms<=33.4));
}catch(e){report.failure??=String(e);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.jpg',type:'jpeg',timeout:5000}).catch(()=>{})}
finally{
 try{if(page&&!page.isClosed())await leftEnd();await endCapture()}catch(e){report.warnings.push('capture closing:'+String(e))}
 clearInterval(guard);await browser?.close().catch(()=>{});report.endFreeMb=mb(freemem());await gpu('closed');
 for(const [label,r] of Object.entries(report.recordings)){if(r.frames>1){try{await exec('ffmpeg',['-y','-loglevel','error','-threads','1','-f','concat','-safe','0','-i',r.timeline,'-vf','fps=30','-c:v','libx264','-threads','1','-preset','veryfast','-pix_fmt','yuv420p',out+'/'+label+'.mp4'],{timeout:45000,windowsHide:true});r.mp4=out+'/'+label+'.mp4'}catch(e){r.encodingError=String(e)}}}
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({checks:report.checks,failure:report.failure,errors:report.errors,warnings:report.warnings.slice(-12),slots:report.slots,thermal:{chosen:report.thermal?.chosen,initial:report.thermal?.before,changedCount:report.thermal?.changed?.length,materials:report.thermal?.distinctMaterials,final:report.thermal?.late},structures:report.structureConsequences,landmark:report.landmark?{id:report.landmark.id,released:report.landmark.released,actualUpperDrop:report.landmark.actualUpperDrop}:null,ground:report.ground,bindMetrics:report.bindMetrics,stasisMetrics:report.stasisMetrics,barrier:report.barrier?.map(a=>({actualDelta:a.actualDelta,hpBefore:a.hpBefore,hpAfter:a.hpAfter})),absorption:report.absorption?.map(a=>({actualDelta:a.actualDelta,stored:plus(a.hold,'storedEnergy'),redirected:plus(a.after,'redirected')-plus(a.pre,'redirected'),redirectHit:plus(a.after,'redirectHits')-plus(a.pre,'redirectHits')})),command:report.command,finalPersistent:report.finalPersistent?{world:report.finalPersistent.world,terrain:report.finalPersistent.terrain,destruction:report.finalPersistent.destruction}:null,reset:report.reset?{world:report.reset.world,terrain:report.reset.terrain,maxDelta:report.reset.maxDelta,allOriginal:report.reset.allOriginal}:null,timings:report.timings,gpu:report.gpu,minFreeMb:report.minFreeMb,recordings:report.recordings},null,2));
}
if(report.failure||Object.values(report.checks).some(v=>!v))process.exitCode=1;
