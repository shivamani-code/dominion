import {chromium} from '@playwright/test';
import {createServer} from 'vite';
import {mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {strict as assert} from 'node:assert';
const dir='tests/evidence/imported-destruction/'+(process.env.DEBRIS_ASSET?'bistro':'fixture');await mkdir(dir,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:5218,strictPort:true},logLevel:'error'});await server.listen();
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.DEBRIS_BROWSER||(existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined),args:['--enable-unsafe-webgpu','--use-angle=d3d11','--force_high_performance_gpu']});
 for(const mode of (process.argv.slice(2).length?process.argv.slice(2):['auto','cpu'])){
 const page=await browser.newPage({viewport:{width:900,height:600}});const msgs=[];page.on('console',s=>{if(s.type()!=='debug')msgs.push(s.type()+': '+s.text().slice(0,500))});page.on('pageerror',e=>{console.error(e);msgs.push(e.message)});
 const qs=new URLSearchParams();if(mode==='cpu')qs.set('physics','cpu');if(process.env.DEBRIS_ASSET)qs.set('asset',process.env.DEBRIS_ASSET);if(process.env.DEBRIS_NEAR)qs.set('near',process.env.DEBRIS_NEAR);
 await page.goto('http://127.0.0.1:5218/tests/imported-destruction-smoke.html?'+qs);await page.waitForFunction(()=>!!window.qa,{},{timeout:120000});
 const pre=await page.evaluate(()=>({state:qa.state(),names:qa.names,awning:qa.awning,miss:qa.miss(),panel:qa.panelAttrs()}));await page.screenshot({path:dir+'/'+mode+'-before.png'});
 const hit=await page.evaluate(()=>qa.hit());await page.evaluate(()=>qa.step(135));const after=await page.evaluate(()=>qa.state());await page.screenshot({path:dir+'/'+mode+'-after.png'});
 const reset=await page.evaluate(()=>{qa.D.reset();return qa.state()});const repeat=await page.evaluate(()=>qa.hit());const total=await page.evaluate(()=>{qa.total();return qa.state()}); await page.evaluate(()=>{qa.D.reset();qa.panelCamera()}); await page.screenshot({path:dir+'/'+mode+'-panel-before.png'}); const panelHit=await page.evaluate(()=>qa.panelHit()); await page.evaluate(()=>qa.step(21));await page.screenshot({path:dir+'/'+mode+'-panel-in-motion.png'});await page.evaluate(()=>qa.step(114));const panelAfter=await page.evaluate(()=>qa.state());await page.screenshot({path:dir+'/'+mode+'-panel-after.png'});const panelReset=await page.evaluate(()=>{qa.D.reset();return qa.state()});
 const report={source:process.env.DEBRIS_ASSET??'synthetic test fixture',mode,browser:browser.version(),pre,hit,after,reset,repeat,total,panelHit,panelAfter,panelReset,msgs};
 await writeFile(dir+'/'+mode+'.json',JSON.stringify(report,null,2));console.log(JSON.stringify({...report,msgs:msgs.slice(-4)}));
 await page.evaluate(()=>qa.D.dispose());await page.close();
 assert.ok(pre.state.stats.pieces>=1&&pre.state.restored&&pre.state.mat);assert.equal(pre.miss,0);assert.ok(hit>0);assert.equal(after.stats.destroyed,hit);assert.equal(after.colliderCount,pre.state.stats.pieces-hit);assert.ok(after.moved>0);assert.ok(after.mat);assert.ok(reset.restored&&reset.mat);assert.equal(reset.stats.destroyed,0);assert.equal(repeat,hit);assert.equal(total.stats.destroyed,pre.state.stats.pieces);assert.ok(pre.panel.chips>1&&pre.panel.materialMatch&&pre.panel.uv); assert.ok(panelHit>0); assert.equal(panelAfter.originalPanelVisible,false); assert.equal(panelReset.originalPanelVisible,true);assert.ok(panelReset.restored);
 }
}finally{await browser?.close();await server.close()}



