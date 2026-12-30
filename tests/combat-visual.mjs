import {createServer} from 'vite';import{chromium}from '@playwright/test';import{existsSync,mkdirSync}from'node:fs';import assert from'node:assert/strict';
const s=await createServer({configFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0,strictPort:false}});
let browser;
try{
 await s.listen();const port=s.httpServer.address().port;
 const paths=[process.env['PROGRAMFILES(X86)']+'/Microsoft/Edge/Application/msedge.exe',process.env.PROGRAMFILES+'/Google/Chrome/Application/chrome.exe'];
 const executablePath=existsSync(chromium.executablePath())?undefined:paths.find(existsSync);
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});const p=await browser.newPage({viewport:{width:720,height:720}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://127.0.0.1:'+port+'/tests/combat-visual.html');await p.waitForFunction(()=>window.lab?.name==='Sable Warden'&&window.lab.loaded);
 mkdirSync('docs/evidence/combat',{recursive:true});
 await p.evaluate(()=>window.lab.tick(1));await p.screenshot({path:'docs/evidence/combat/mech-neutral.png'});
 await p.evaluate(()=>window.lab.tick(100));await p.screenshot({path:'docs/evidence/combat/mech-sweep-windup.png'});
 await p.evaluate(()=>window.lab.trigger('shield'));const after=await p.evaluate(()=>window.lab.tick(17));
 assert.equal(after.state.health,100);assert.ok(after.events.filter(x=>x==='shield').length>1);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({stats:await p.evaluate(()=>window.lab.stats()),lab:'Sable Warden isolated browser combat review (not full gameplay)',after,errors}));
}finally{await browser?.close();await s.close();}

