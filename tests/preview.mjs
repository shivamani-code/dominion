import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await b.newPage({viewport:{width:1280,height:720}});
page.on('pageerror',e=>console.log('PAGE_ERROR '+e.message));
page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.type(),m.text().slice(0,250))});
try{await page.goto('http://127.0.0.1:5197/');await page.waitForFunction(()=>window.__doom?.snapshot().ready,null,{timeout:90000});await page.waitForTimeout(1500);console.log(JSON.stringify(await page.evaluate(()=>window.__doom.snapshot())));await mkdir('docs/qa',{recursive:true});await page.screenshot({path:'docs/qa/city-preview.png'});}finally{await b.close();}
