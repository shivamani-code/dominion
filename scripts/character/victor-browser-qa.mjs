import {chromium} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const base=process.argv[2]||'http://127.0.0.1:5197';const out=resolve('docs/character');
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-webgl','--use-gl=angle','--enable-unsafe-swiftshader']});try{
const page=await browser.newPage({viewport:{width:860,height:670},deviceScaleFactor:1});const errors=[];page.on('pageerror',e=>errors.push(String(e)));await page.goto(base+'/docs/character/preview.html',{waitUntil:'networkidle'});await page.waitForFunction(()=>window.__rigQA?.ready,{},{timeout:30000});
const results=[];for(const [move,phase] of [['Idle',.1],['Run',.2],['Fly',.45],['Cast',.44]]){await page.getByRole('button',{name:move,exact:true}).click();await page.waitForTimeout(400);await page.evaluate(v=>window.__rigQA.scrub(v),phase);const s=await page.evaluate(()=>window.__rigQA.snapshot());if(!s.finite||!s.skinned||s.bones!==131||s.current!==move)throw Error(JSON.stringify(s));results.push(s);
await page.evaluate(()=>window.__rigQA.front());await page.waitForTimeout(100);await page.screenshot({path:out+'/victor-'+move.toLowerCase()+'-front.png'});if(move==='Idle'){await page.evaluate(()=>window.__rigQA.side());await page.waitForTimeout(100);await page.screenshot({path:out+'/victor-idle-side.png'})}
}
const result={url:page.url(),browser:await browser.version(),gpu:await page.evaluate(()=>{let gl=document.querySelector('canvas').getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)}),errors,results};await writeFile(out+'/browser-check.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(errors.length)process.exitCode=1;
}finally{await browser.close()}

