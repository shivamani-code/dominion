import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const out='docs/qa';
await mkdir(out,{recursive:true});
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const c=await b.newContext({viewport:{width:1280,height:720},recordVideo:{dir:out+'/video-raw',size:{width:1280,height:720}}});
const page=await c.newPage(); const log=[];
const url=process.env.DOOM_TEST_URL||'http://127.0.0.1:5198/?mute=1';
const stamp=async label=>{log.push({label,t:Date.now(),snapshot:await page.evaluate(()=>window.__doom.snapshot())})};
try{
 await page.goto(url);await page.waitForFunction(()=>window.__doom?.snapshot().ready,null,{timeout:90000});
 await page.waitForFunction(()=>window.__doom?.snapshot().frame>100,null,{timeout:90000});await page.keyboard.press('t');await page.waitForTimeout(400);await stamp('start');
 for(let i=0;i<2;i++){await page.mouse.move(250,360);await page.mouse.down({button:'right'});await page.mouse.move(960,360,{steps:20});await page.mouse.up({button:'right'});}
 await page.waitForTimeout(1200);await stamp('front-orbit');await page.screenshot({path:out+'/08-character-front-live.png'});
 await page.keyboard.press('t');await page.waitForTimeout(400);
 await page.keyboard.down('w');await page.waitForTimeout(1400);await page.keyboard.up('w');await stamp('walk');
 await page.keyboard.press('e');await page.waitForTimeout(800);await stamp('pulse');
 await page.keyboard.press('q');await page.waitForTimeout(900);await stamp('shield');
 await page.keyboard.press('t');await page.waitForTimeout(300);
 await page.keyboard.press('r');await page.waitForTimeout(2200);await stamp('ultimate');
 await page.keyboard.press('f');await page.keyboard.down('Space');await page.waitForTimeout(900);await page.keyboard.up('Space');await page.waitForTimeout(700);await stamp('flight');
 await page.mouse.move(640,360);await page.mouse.down({button:'right'});await page.mouse.move(1080,380,{steps:20});await page.mouse.up({button:'right'});await page.waitForTimeout(900);await stamp('camera');
 await page.keyboard.press('t');await page.waitForTimeout(500);await stamp('reset');
}catch(e){log.push({error:String(e)});process.exitCode=1}
finally{await c.close();const path=await page.video().path();await writeFile(out+'/video-capture.json',JSON.stringify({path,log},null,2));console.log(path);await b.close()}

