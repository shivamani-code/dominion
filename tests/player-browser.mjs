import {createServer} from 'vite';
import {chromium} from '@playwright/test';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const s=await createServer({configFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0,strictPort:false}});
let browser;
try{
  await s.listen();const port=s.httpServer.address().port;
  const edgePaths=[process.env['PROGRAMFILES(X86)']+'/Microsoft/Edge/Application/msedge.exe',process.env.PROGRAMFILES+'/Google/Chrome/Application/chrome.exe'];
  const executablePath=existsSync(chromium.executablePath())?undefined:edgePaths.find(existsSync);
  browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
  const page=await browser.newPage({viewport:{width:960,height:540}});
  await page.goto('http://127.0.0.1:'+port+'/tests/player-lab.html');await page.waitForFunction(()=>!!window.lab);
  const state=()=>page.evaluate(()=>window.lab.snapshot());
  const step=(n)=>page.evaluate(n=>window.lab.step(n),n);
  const press=(code)=>page.keyboard.press(code);
  const reset=()=>page.evaluate(()=>window.lab.p.reset());
  const near=(a,b,d=.04)=>assert.ok(Math.abs(a-b)<d,`${a} != ${b}`);
  const start=await state();
  const aim=await page.evaluate(()=>window.lab.p.aimPoint(72).toArray());near(aim[2],0);assert(aim[1]>0&&aim[1]<3);
  await page.keyboard.down('w');await step(240);await page.keyboard.up('w');const blocked=await state();near(blocked.p[2],.34);
  await reset();await page.keyboard.down('d');await step(60);await page.keyboard.up('d');assert((await state()).p[0]>4);
  await reset();await press('Space');await step(14);assert((await state()).p[1]>.8);await step(120);near((await state()).p[1],0);
  await press('f');await page.keyboard.down('Space');await step(60);await page.keyboard.up('Space');const hover=await state();assert(hover.air&&hover.p[1]>4);
  await page.keyboard.down('c');await step(20);await page.keyboard.up('c');assert((await state()).p[1]<hover.p[1]);
  await press('f');await step(150);const landed=await state();assert(!landed.air);near(landed.p[1],0);
  await reset();await page.mouse.move(420,260);await page.mouse.down({button:'right'});await page.mouse.move(530,240,{steps:3});await page.mouse.up({button:'right'});await step(30);
  const rotated=await state();assert(rotated.f[0]>.20);assert(rotated.f[1]>start.f[1]);
  await reset();await page.keyboard.down('w');await page.evaluate(()=>window.dispatchEvent(new CustomEvent('doom:menu',{detail:{open:true}})));await step(90);
  near((await state()).p[2],8);await page.keyboard.up('w');await page.evaluate(()=>window.dispatchEvent(new CustomEvent('doom:menu',{detail:{open:false}})));
  await page.keyboard.down('w');await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await step(45);await page.keyboard.up('w');near((await state()).p[2],8);
  console.log(JSON.stringify({passed:['crosshair ray intersects building','W against standing blocker','D strafe','jump + landing','flight lift/descent/landing','RMB drag-look','modal and blur release'],actualAssetLoaded:start.loaded,assetError:start.assetError,blocked,hover,rotated},null,2));
}finally{await browser?.close();await s.close();}

