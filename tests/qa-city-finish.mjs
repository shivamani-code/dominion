// Isolated Edge QA. Camera hooks are injected in this browser's response, never into the shipped game.
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem} from 'node:os';
const mode=process.argv[2]||'before',base=process.env.ART_URL||'http://127.0.0.1:5197/', out='docs/qa-city-finish/'+mode;
await mkdir(out,{recursive:true});const errors=[],warn=[]; const url=base+'?map=town10&quality=medium&physics=cpu&feel=1&sandbox=1&world=1&mute=1'+(mode==='before'?'&cityFinish=0':mode==='golden'?'&time=golden':'');
if(freemem()<2.5*1024**3)throw Error('Insufficient free RAM for safe GPU QA');
let browser,guard; const start=Date.now();try {
browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});
let lows=0; guard=setInterval(()=>{if(freemem()<820*1024**2)lows++; else lows=0; if(lows>=3)browser.close().catch(()=>{})},1500);
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')warn.push(m.text().slice(0,250))});
await page.route('**/src/main.ts*',async route=>{const res=await route.fetch(),text=await res.text();if(!text.includes('renderer.render(scene, view)'))throw new Error('Vite main hook anchor absent');
let body=text.replace('renderer.render(scene, view)','renderer.render(scene, globalThis.__cityView || view)').replace('ready = true;',`Object.assign(globalThis,{__artQA:{scene,renderer,T:THREE,camera,player,sun,daylight,finish:()=>typeof cityFinish==='undefined'?null:(cityFinish?.stats?.()??cityFinish)}});ready = true;`);await route.fulfill({response:res,body})});
await page.goto(url);await page.waitForFunction(()=>window.__doom?.snapshot().ready&&window.__artQA,null,{timeout:150000}); console.log('Ready',mode,Date.now()-start);
await page.waitForTimeout(1500);
const report={mode,url,viewport:'1280x720 Medium DPR1',utc:new Date().toISOString(),errors,warn};
report.state=await page.evaluate(()=>{const s=__doom.snapshot(),a=__artQA;return {backend:s.renderBackend,map:s.map,quality:s.quality,character:s.assetLoaded,enemy:s.enemyLoaded,position:s.position,forward:s.forward,sceneChildren:a.scene.children.map(n=>n.name).filter(Boolean),lights:s.lighting,actor:s.mobility?.view,finish:a.finish(),footprint:s.destruction?.exactColliders}});console.log(JSON.stringify(report.state).slice(0,850));report.adapter=await page.evaluate(async()=>{const ad=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});return {vendor:ad?.info?.vendor,architecture:ad?.info?.architecture,fallback:ad?.info?.isFallbackAdapter}});
const perf=async()=>page.evaluate(()=>new Promise(resolve=>{const t=[];let last;function sample(n){if(last!==undefined)t.push(n-last);last=n;if(t.length<160){requestAnimationFrame(sample);return;}const sort=t.slice().sort((a,b)=>a-b);resolve({frames:t.length,fps:1000*t.length/t.reduce((a,b)=>a+b,0),p95:sort[Math.ceil(.95*t.length)-1],over33:t.filter(x=>x>33.4).length})}requestAnimationFrame(sample)}));report.normal=await perf();
await page.screenshot({path:out+'/game.jpg',quality:93,type:'jpeg'});
await page.addStyleTag({content:'#app > :not(canvas){visibility:hidden!important}'});
for(const shot of ['street','portrait']){report[shot]=await page.evaluate((shot)=>{const {T,scene,player}=__artQA,p=player.position;const cam=new T.PerspectiveCamera(shot==='portrait'?32:57,16/9,.045,365);const face=new T.Vector3(0,0,1).applyQuaternion(scene.getObjectByName('DoomVisual').getWorldQuaternion(new T.Quaternion()));face.y=0;face.normalize();const side=new T.Vector3(face.z,0,-face.x);
if(shot==='portrait'){cam.position.copy(p).addScaledVector(face,2.35).addScaledVector(side,.66);cam.position.y+=1.62;cam.lookAt(p.x,p.y+1.42,p.z);}else{cam.position.set(p.x+1.3,p.y+2.25,p.z+2.6);cam.lookAt(p.x-17,p.y+5,p.z-24);}cam.updateMatrixWorld();globalThis.__cityView=cam;return {pos:cam.position.toArray(),quat:cam.quaternion.toArray(),face:face.toArray()};},shot);await page.waitForTimeout(550);await page.screenshot({path:out+'/'+shot+'.jpg',quality:95,type:'jpeg'})}
await page.evaluate(()=>{delete globalThis.__cityView});
if(mode==='before'){ console.log('Baking compact HDR city probe');const axes=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
for(let k=0;k<6;k++){const buff=await page.evaluate(async({axis,k})=>{const {T,scene,renderer,player}=__artQA;const n=192,rt=new T.RenderTarget(n,n,{type:T.HalfFloatType,format:T.RGBAFormat,colorSpace:T.LinearSRGBColorSpace});const c=new T.PerspectiveCamera(90,1,.15,390),p=player.position;c.position.set(p.x,p.y+2.4,p.z);c.up.set(0,k===2||k===3?0:1,k===2?-1:k===3?1:0);c.lookAt(c.position.clone().add(new T.Vector3(...axis)));c.updateMatrixWorld();const hidden=scene.children.filter(o=>o.name==='Player'||/sentinel|robot|opponent|foot contact|contact-only/i.test(o.name)).map(o=>[o,o.visible]);for(const [o]of hidden)o.visible=false;
const old=renderer.getRenderTarget();renderer.setRenderTarget(rt);try{renderer.render(scene,c)}finally{renderer.setRenderTarget(old);for(const [o,vis]of hidden)o.visible=vis}
const u=await renderer.readRenderTargetPixelsAsync(rt,0,0,n,n);rt.dispose();const b=new Uint8Array(u.buffer,u.byteOffset,u.byteLength);let s=''; for(let i=0;i<b.length;i+=16384)s+=String.fromCharCode(...b.subarray(i,i+16384));return btoa(s)},{axis:axes[k],k});await writeFile(out+'/probe-'+k+'.rgba16f',Buffer.from(buff,'base64'));} }
await page.keyboard.down('w');await page.waitForTimeout(600);await page.keyboard.up('w'); await page.waitForTimeout(180); report.walk=await page.evaluate(()=>__doom.snapshot().position);if(mode==='after'){
  await page.evaluate(()=>{const b=document.querySelector('[data-action="quality"]');b.click();b.click();}); await page.waitForTimeout(600);
  report.low=await page.evaluate(()=>{const s=__doom.snapshot();return {quality:s.quality,bytes:s.cityFinish?.probeBytes}});
  await page.evaluate(()=>document.querySelector('[data-action="quality"]').click());await page.waitForFunction(()=>__doom.snapshot().cityFinish?.probeBytes>0,null,{timeout:12000});
  report.restored=await page.evaluate(()=>{const s=__doom.snapshot();return {quality:s.quality,bytes:s.cityFinish?.probeBytes}});
}
report.ok=errors.length===0&&report.state.character&&report.adapter.vendor==='nvidia'&&Math.hypot(report.walk[0]-report.state.position[0],report.walk[2]-report.state.position[2])>.2;console.log(JSON.stringify({perf:report.normal,ok:report.ok,errors,warn}));await writeFile(out+'/report.json',JSON.stringify(report,null,2));
} finally {clearInterval(guard);await browser?.close();}