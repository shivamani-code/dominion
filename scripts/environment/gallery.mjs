import {chromium} from "playwright";import fs from "node:fs";
const local="http://localhost:5197";const p=await chromium.launch({channel:"msedge",headless:true});const page=await p.newPage({viewport:{width:1024,height:720}});
await page.route("**/env-audit",route=>route.fulfill({contentType:"text/html",body:'<meta charset="utf-8"><style>*{box-sizing:border-box}body{background:#222;color:#eee;margin:0;display:grid;grid-template-columns:repeat(5,1fr);font:12px Arial}figure{margin:0}img{width:100%}figcaption{text-align:center}</style><body><script type="module" src="/scripts/environment/gallery-view.js"></script></body>'}));
page.on('pageerror',e=>console.log('ERR',e.message));await page.goto(local+"/env-audit");await page.waitForFunction(()=>document.body.dataset.done,{}, {timeout:120000});
await page.screenshot({path:"scripts/environment/cache/gallery.jpg",fullPage:true});console.log(await page.locator("figcaption").allTextContents());await p.close();
