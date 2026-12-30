import {createServer} from 'vite';
import {chromium} from '@playwright/test';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const s=await createServer({configFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0,strictPort:false}});
let browser;
try{
 await s.listen();const port=s.httpServer.address().port;
 const edgePaths=[process.env['PROGRAMFILES(X86)']+'/Microsoft/Edge/Application/msedge.exe',process.env.PROGRAMFILES+'/Google/Chrome/Application/chrome.exe'];
 const executablePath=existsSync(chromium.executablePath())?undefined:edgePaths.find(existsSync);
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
 const page=await browser.newPage({viewport:{width:960,height:540}});
 page.on('pageerror',err=>console.error(err.message));
 page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text())});
 await page.goto('http://127.0.0.1:'+port+'/tests/player-bistro-lab.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>!!(window.lab||window.labError),{},{timeout:240000});
 const error=await page.evaluate(()=>window.labError);assert(!error,error);
 const state=()=>page.evaluate(()=>window.lab.snapshot());
 const step=(n)=>page.evaluate(n=>window.lab.step(n),n);
 const travel=async(key,n)=>{await page.keyboard.down(key);await step(n);await page.keyboard.up(key);await step(12);return state()};
 const reset=()=>page.evaluate(()=>window.lab.p.reset());
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
 await step(60);const start=await state();assert(start.loaded,start.assetError);
 assert(Number.isFinite(start.position[1]));
 const candidateCameras=[];
 for(const [x,z] of [[1.6,4.8],[1.8,4.5],[2.4,3.6]]){
   await reset();await page.evaluate(([x,z])=>window.lab.p.position.set(x,.24,z),[x,z]);await step(90);
   const sample=await state();const eye=[sample.position[0],sample.position[1]+1.7,sample.position[2]];
   candidateCameras.push({sample,cameraClearance:Math.hypot(...sample.camera.map((v,i)=>v-eye[i]))});
 }
 await reset();await step(30);
 const walk=await travel('w',120);assert(dist(start.position,walk.position)>3,`Forward route blocked: ${JSON.stringify(walk)}`);
 await reset();const strafe=await travel('d',75);assert(dist(start.position,strafe.position)>1,`Strafe route blocked: ${JSON.stringify(strafe)}`);
 await reset();await page.keyboard.press('Space');await step(15);const jump=await state();assert(jump.position[1]>start.position[1]+.7);
 await step(150);const landed=await state();assert(Math.abs(landed.position[1]-start.position[1])<.12);
 await page.keyboard.press('f');const airborne=await travel('Space',120);assert(airborne.flying&&airborne.position[1]>start.position[1]+5);
 const cruise=await travel('w',120);assert(dist(cruise.position,airborne.position)>5);
 await page.keyboard.press('f');await step(240);const touchdown=await state();assert(!touchdown.flying&&touchdown.position[1]<cruise.position[1]);
 await reset();const resetState=await state();assert(dist(start.position,resetState.position)<.05);
 console.log(JSON.stringify({passed:['real authored map collision mesh + real character GLB loaded','spawn grounded','walk and strafe route','jump and landing','flight lift/travel/touchdown','reset'],start,walk,strafe,jump,landed,airborne,cruise,touchdown,resetState,candidateCameras},null,2));
}finally{await browser?.close();await s.close()}

