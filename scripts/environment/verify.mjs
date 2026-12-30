import {chromium} from 'playwright';import fs from 'node:fs';
const browser=await chromium.launch({channel:'msedge',headless:true});const page=await browser.newPage({viewport:{width:960,height:640}});page.on('pageerror',console.error);
await page.route('**/env-check',r=>r.fulfill({contentType:'text/html',body:'<style>body{margin:0;background:#9eb3c2}canvas{display:block}</style><script type="module" src="/scripts/environment/verify-view.js"></script>'}));
await page.goto('http://localhost:5197/env-check');await page.waitForFunction(()=>!!window.environmentTest,{},{timeout:60000});const m=await page.evaluate(()=>window.environmentTest);console.log(m);fs.writeFileSync('scripts/environment/cache/environment-test.json',JSON.stringify(m,null,2));
await page.screenshot({path:'scripts/environment/cache/district-overview.jpg'});await browser.close();if(!m.label.includes('Takeshiba') || m.spawnOverlaps || m.reservedOverlaps || m.structures<25)process.exitCode=1;
