import {createServer} from 'vite';import {chromium} from '@playwright/test';import {existsSync} from 'node:fs';import assert from 'node:assert/strict';
const s=await createServer({configFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0,strictPort:false}});let browser;
try{
 await s.listen();const port=s.httpServer.address().port;
 const paths=[process.env['PROGRAMFILES(X86)']+'/Microsoft/Edge/Application/msedge.exe',process.env.PROGRAMFILES+'/Google/Chrome/Application/chrome.exe'];
 const executablePath=existsSync(chromium.executablePath())?undefined:paths.find(existsSync);
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
 const page=await browser.newPage();await page.goto('http://127.0.0.1:'+port+'/tests/player-camera-lab.html');await page.waitForFunction(()=>!!window.lab);
 const check=(min,max)=>page.evaluate(([min,max])=>{window.lab.setActor(min,max);let states=[];for(let i=0;i<90;i++){window.lab.step(1);states.push(window.lab.snapshot())}return {first:states[0],last:states.at(-1),blocked:states.some(s=>s.inside)}},[min,max]);
 const normal=await check(null,null);assert(normal.last.loaded);
 const rear=await check([-1,0,2],[1,2.6,4.8]);assert(!rear.blocked,JSON.stringify(rear));assert(rear.last.camera[2]<2);
 const close=await check([-.2,0,-.2],[1.1,2.8,1.2]);assert(!close.blocked,JSON.stringify(close));
 const side=await check([-1.1,0,-.2],[.2,2.8,1.2]);assert(!side.blocked,JSON.stringify(side));
 const recover=await check(null,null);assert(recover.last.camera[2]>4);
 console.log(JSON.stringify({normal,rear,close,side,recover},null,2));
}finally{await browser?.close();await s.close()}
