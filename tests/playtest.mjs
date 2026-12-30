import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
const out=process.env.DOOM_TEST_OUT||'docs/qa';
await mkdir(out,{recursive:true});
const possibilities=[
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  process.env.LOCALAPPDATA+'/Google/Chrome/Application/chrome.exe'
];
const exe=possibilities.find(existsSync);
const browser=await chromium.launch({headless:true, ...(exe?{executablePath:exe}:{}),args:['--enable-webgl','--ignore-gpu-blocklist']});
const context=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1});
const page=await context.newPage();
const errors=[], warnings=[];
page.on('pageerror',e=>errors.push(String(e)));
page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')warnings.push(m.type()+': '+m.text().slice(0,400))});
page.on('requestfailed',r=>warnings.push(r.url()+' '+r.failure()?.errorText));
const url=process.env.DOOM_TEST_URL||'http://127.0.0.1:5197/?mute=1';
const stats=()=>page.evaluate(()=>window.__doom.snapshot());
const wait=ms=>page.waitForTimeout(ms);
const result={url,viewport:'1280x720',browser:exe||'bundled chromium',checks:{},errors,warnings,snapshots:{}};
try{
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__doom?.snapshot().ready,null,{timeout:150000});
 await wait(1800);
 const first=await stats();result.snapshots.initial=first;
 result.checks.loaded=first.assetLoaded===true;result.checks.map=first.map.includes('Takeshiba');
 result.gpu=await page.evaluate(async()=>{try{const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});return a?{vendor:a.info?.vendor,architecture:a.info?.architecture,device:a.info?.device,description:a.info?.description,fallback:a.info?.isFallbackAdapter}:null}catch{return null}});
 await page.screenshot({path:out+'/01-initial.png'});
 await page.keyboard.down('w');await wait(800);await page.keyboard.up('w');await wait(250);
 const moving=await stats();result.snapshots.moving=moving;result.checks.move=Math.hypot(moving.position[0]-first.position[0],moving.position[2]-first.position[2])>.4;
 await page.keyboard.press('f');await page.keyboard.down('Space');await wait(700);await page.keyboard.up('Space');await wait(150);
 const flying=await stats();result.snapshots.flight=flying;result.checks.flight=flying.flying&&flying.position[1]>0.3;
 await page.screenshot({path:out+'/02-flight.png'});
 await page.keyboard.press('t');await wait(300);
 await page.keyboard.press('q');await wait(150);const shield=await stats();result.snapshots.shield=shield;result.checks.shield=shield.combat.cooldowns[1]>0;
 await page.screenshot({path:out+'/03-shield.png'});
 await page.keyboard.press('t');await wait(250);
 await page.mouse.click(640,350);await wait(250);result.snapshots.bolt=await stats();result.checks.bolt=result.snapshots.bolt.combat.cooldowns[0]>0 || result.snapshots.bolt.combat.energy<100;
 await page.keyboard.press('e');await wait(300);result.snapshots.pulse=await stats();result.checks.pulse=result.snapshots.pulse.combat.cooldowns[2]>0;
 await page.keyboard.press('t');await wait(220);
 await page.keyboard.press('r');await wait(900);result.snapshots.ultimate=await stats();result.checks.ultimate=result.snapshots.ultimate.combat.cooldowns[3]>0;result.checks.abilityDestruction=result.snapshots.ultimate.destruction.destroyed>0||result.snapshots.pulse.destruction.destroyed>0;
 await page.screenshot({path:out+'/04-ultimate.png'});
 await page.keyboard.press('t');await wait(150);await page.keyboard.down('w');await wait(1800);await page.keyboard.up('w');await page.keyboard.press('e');await wait(350);result.snapshots.enemyDamage=await stats();result.checks.enemyDamage=result.snapshots.enemyDamage.combat.enemyHealth<100;await page.screenshot({path:out+'/04b-enemy-damage.png'});
 // Deterministic structural test independently of player aim.
 await page.keyboard.press('t');await wait(200);
 const released=await page.evaluate(()=>window.__doom.blast(0,3,-14,12,120));
 await wait(1100);const debris=await stats();result.snapshots.blast=debris;result.checks.destruction=released>0&&debris.destruction.destroyed>0;
 await page.screenshot({path:out+'/05-destruction.png'});
 await page.keyboard.press('t');await wait(300);const reset=await stats();result.snapshots.reset=reset;result.checks.reset=reset.destruction.destroyed===0;
 await page.keyboard.press('h');await wait(200);await page.screenshot({path:out+'/06-controls.png'});await page.keyboard.press('h');
 await page.setViewportSize({width:390,height:844});await wait(500);await page.screenshot({path:out+'/07-phone-layout-sanity.png'});
 result.checks.noPageErrors=errors.length===0;
}catch(e){result.failure=String(e);await page.screenshot({path:out+'/failure.png'}).catch(()=>{});}
finally{await writeFile(out+'/playtest.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));await browser.close();}
if(result.failure||Object.values(result.checks).some(x=>!x))process.exitCode=1;




