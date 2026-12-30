import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {freemem} from 'node:os';
const out='tests/evidence/impact-fx';await mkdir(out,{recursive:true});
const report={description:'Isolated FX fixture, not actual gameplay and not an authored destruction test',checks:{},runs:[]};
if(freemem()<1900*1048576){console.error('Not enough free RAM for isolated renderer test');process.exit(2)}
for(const mode of ['webgl','webgpu']){
 let browser;
 const run={mode,errors:[],warnings:[]};report.runs.push(run);
 try{
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});
  const page=await browser.newPage({viewport:{width:960,height:540},deviceScaleFactor:1});
  page.on('pageerror',e=>run.errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')run.errors.push(m.text());else if(m.type()==='warning')run.warnings.push(m.text())});
  await page.goto('http://127.0.0.1:5197/tests/impact-fx-lab.html?renderer='+mode);
  await page.waitForFunction(()=>Boolean(window.impactLab),null,{timeout:45000});
  run.backend=await page.evaluate(()=>window.impactLab.backend);
  await page.waitForTimeout(300);await page.screenshot({path:out+'/'+mode+'-before.png'});
  await page.evaluate(()=>window.impactLab.burst());run.impact=await page.evaluate(()=>window.impactLab.step(13));
  await page.waitForTimeout(300);await page.screenshot({path:out+'/'+mode+'-impact.png'});
  run.after=await page.evaluate(()=>window.impactLab.step(43));
  await page.waitForTimeout(150);await page.screenshot({path:out+'/'+mode+'-after.png'});
  run.reset=await page.evaluate(()=>window.impactLab.reset());
  report.checks[mode]=run.backend===(mode==='webgl'?'WebGL2':'WebGPU')&&run.errors.length===0&&run.impact.dust>0&&run.impact.fragments>0&&run.impact.drawCalls<=7&&run.reset.events===0&&run.reset.drawCalls===0;
 }catch(e){run.failure=String(e);report.checks[mode]=false}
 finally{await browser?.close().catch(()=>{})}
}
await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
if(Object.values(report.checks).some(v=>!v))process.exitCode=1;
