import {chromium} from 'playwright';
import fs from 'node:fs';
const p=await chromium.launch({channel:'msedge',headless:true,args:['--disable-webgpu','--allow-file-access-from-files']});const page=await p.newPage({viewport:{width:1152,height:720}});const logs=[];page.on('console',m=>{if(['error','warning'].includes(m.type()))logs.push(m.text())});
await page.goto('http://localhost:5197');await page.waitForFunction(()=>window.__doom?.snapshot()?.map.includes("Takeshiba")||document.body.innerText.toLowerCase().includes('takeshiba'),{},{timeout:75000}).catch(()=>{});
await page.screenshot({path:'scripts/environment/cache/game-test.png'});console.log((await page.locator('body').innerText()).slice(0,800),logs.slice(0,10));await p.close();

