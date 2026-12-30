import {chromium} from '@playwright/test';
import {createServer} from 'vite';
import {mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {strict as assert} from 'node:assert';
const dir='tests/evidence/destruction';await mkdir(dir,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:5217,strictPort:true},logLevel:'error'});await server.listen();const port=server.config.server.port;
const browser=await chromium.launch({headless:!process.env.DEBRIS_HEADED,executablePath:process.env.DEBRIS_BROWSER||(process.platform==='win32'&&existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined),args:['--enable-unsafe-webgpu','--use-angle=d3d11','--force_high_performance_gpu']});
try{
 for(const mode of process.argv.slice(2).length?process.argv.slice(2):['auto','cpu']){
 const page=await browser.newPage({viewport:{width:900,height:600}});const messages=[];page.on('console',s=>{if(s.type()!=='debug')messages.push(s.type()+': '+s.text().slice(0,600))});page.on('pageerror',s=>{messages.push('PAGEERROR: '+s.message);console.error(s.message)});await page.goto('http://127.0.0.1:'+port+'/tests/destruction-smoke.html'+(mode==='cpu'?'?physics=cpu':''));try{await page.waitForFunction(()=>Boolean(window.qa),{},{timeout:120000})}catch(e){console.error(messages);throw e}
 const baseline=await page.evaluate(()=>({stats:qa.x.getStats(),colliders:qa.x.colliders().length,miss:qa.miss()}));await page.screenshot({path:dir+'/'+mode+'-before.png'});
 const hit=await page.evaluate(()=>qa.hit());await page.evaluate(()=>qa.step(180));const after=await page.evaluate(()=>({stats:qa.x.getStats(),colliders:qa.x.colliders().length,changed:qa.snap().reduce((n,v,i)=>n+(Math.abs(v-qa.initial[i])>.025?1:0),0),finite:qa.snap().every(Number.isFinite)}));await page.screenshot({path:dir+'/'+mode+'-after.png'});
 const reset=await page.evaluate(()=>{qa.x.reset();qa.draw();return {stats:qa.x.getStats(),identical:qa.snap().every((v,i)=>v===qa.initial[i]),colliders:qa.x.colliders().length,repeat:qa.hit()}});const total=await page.evaluate(async()=>{qa.total();await qa.step(20);return {stats:qa.x.getStats(),colliders:qa.x.colliders().length,finite:qa.snap().every(Number.isFinite)}});const adapter=await page.evaluate(async()=>{let a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});return a?{name:a.info.description,vendor:a.info.vendor,arch:a.info.architecture,fallback:a.info.isFallbackAdapter}:null});
 const report={mode,chrome:browser.version(),adapter,baseline,hit,after,reset,total,messages};await writeFile(dir+'/'+mode+'.json',JSON.stringify(report,null,2));console.log(JSON.stringify({...report,messages:messages.slice(-5)}));await page.evaluate(()=>qa.x.dispose());await page.close();
 assert.equal(baseline.stats.pieces,73);assert.equal(baseline.miss,0);assert.ok(hit>0&&hit<73);assert.equal(after.colliders,73-hit);assert.ok(after.changed>16&&after.finite);assert.ok(reset.identical);assert.equal(reset.repeat,hit);assert.equal(total.colliders,0);assert.equal(total.stats.destroyed,73);assert.ok(total.finite);
 }
}finally{await browser.close();await server.close()}
