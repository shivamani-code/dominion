import {chromium} from 'playwright';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
// Isolated static DOM test. No game, WebGL, WebGPU, scene assets, network,
// desktop pointer, or accelerated compositing. This is not a gameplay render.
const css=['style.css','sandbox.css','world-ui.css'].map(n=>readFileSync('src/'+n,'utf8')).join('\n');
const source=readFileSync('src/world-ui.ts','utf8').replace(/^\uFEFF/,'').replace("import './world-ui.css';",'');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/\bexport (?=const|function)/g,'');
const check={};let browser;
try{
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-gpu','--disable-software-rasterizer','--disable-webgl','--disable-webgpu','--disable-gpu-compositing','--no-first-run']});
 const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
 const errs=[];page.on('pageerror',e=>errs.push(String(e)));
 await page.setContent(`<html><head><style>${css} body{margin:0;background:#57716a;}</style></head><body><main id="app"></main></body></html>`);
 await page.evaluate(code=>{
  const script=document.createElement('script');script.textContent=code+`\nwindow.calls={selection:[],menu:[],reset:0,duel:0,quality:[],motion:[]};addEventListener('doom:menu',e=>calls.menu.push(e.detail.open));window.worldUI=createWorldUI(document.querySelector('#app'),{onSelect:n=>(calls.selection.push(n),true),onReset:()=>calls.reset++,onQuality:q=>calls.quality.push(q),onMotion:m=>calls.motion.push(m),onToggleOpponent:()=>calls.duel++,initialQuality:'medium',initialMotion:'full'});worldUI.ready();`;document.body.appendChild(script);
 },compiled);
 await page.waitForFunction(()=>!!window.worldUI);
 check.eightSlots=(await page.locator('.ds-world .ds-power').count())===8;
 check.default=(await page.locator('.ds-power[aria-pressed=true]').getAttribute('data-slot'))==='1';
 await page.locator('.ds-power[data-slot="8"]').click();check.select8=(await page.locator('.ds-selected-name').innerText())==='Amplified Sorcery';
 await page.keyboard.press('Tab');check.codex=(await page.locator('dialog').getAttribute('data-panel'))==='book'&&await page.locator('dialog').isVisible();
 check.bookChoices=(await page.locator('.dw-book-power').count())===8;
 await page.locator('.dw-book-power[data-slot="3"]').click();await page.waitForTimeout(100);
 check.bookSelectResume=(await page.locator('.ds-selected-name').innerText())==='Mystic Bind'&&!await page.locator('dialog').isVisible();
 check.menuEvents=JSON.stringify(await page.evaluate(()=>calls.menu))===JSON.stringify([true,false]);
 await page.keyboard.press('p');check.pause=await page.locator('dialog').isVisible();await page.keyboard.press('p');check.resume=!await page.locator('dialog').isVisible();
 await page.keyboard.press('h');check.hidden=!await page.locator('.dw-belt').isVisible();await page.keyboard.press('h');check.shown=await page.locator('.dw-belt').isVisible();
 await page.evaluate(()=>{
  worldUI.update({health:100,enemyHealth:100,energy:72,cooldowns:[],status:'active',flying:false,backend:'CPU UI harness',fps:60,destroyed:27,map:'CARLA Town10HD',loaded:true});
  const s={enabled:true,selected:6,active:true,progress:.75,seconds:1.5,energy:72,opponentEnabled:false,cooldown:0,name:'Stasis Field',lastCast:null,casts:2,fieldAffected:555,fieldReleased:3,fieldBursts:0,affectedNow:3,fieldAvailable:true,target:[0,0,0],targetHit:true,restored:0,lastRestored:0,stasisBodies:3,stasisAffected:999};
  worldUI.updateSandbox(s);worldUI.updateCharge(.75,true);worldUI.updateWorld({burning:8,scorched:12,groundChanged:1000});
 });
 check.liveStasis=(await page.locator('.ds-selected-help').innerText())==='3 physics bodies suspended';
 check.charge=(await page.locator('.ds-charge').getAttribute('aria-valuenow'))==='75';check.noForcedDuel=!await page.locator('.ds-duel-vitals').isVisible();
 check.truthfulCounts=(await page.locator('.dw-world-state').innerText()).includes('12 scorched ground cells')&&(await page.locator('.dw-world-state').innerText()).includes('1000 deformed road vertices');
 const geometry=async()=>page.evaluate(()=>{const q=s=>document.querySelector(s).getBoundingClientRect();const b=q('.dw-belt'),a=q('.dw-actions'),c=q('.ds-aim'),status=q('.dw-status');return {w:innerWidth,h:innerHeight,belt:[b.x,b.y,b.right,b.bottom],actions:[a.x,a.y,a.right,a.bottom],status:[status.x,status.y,status.right,status.bottom],center:[c.x+c.width/2,c.y+c.height/2],scroll:document.documentElement.scrollWidth}});
 for(const [width,height] of [[1920,1080],[1280,720],[700,500],[375,812]]){await page.setViewportSize({width,height});const g=await geometry();check['fits'+width]=g.belt[0]>=0&&g.belt[2]<=width+1&&g.actions[2]<=width+1&&g.status[3]<=height+1&&g.scroll<=width+1&&Math.abs(g.center[0]-width/2)<1&&Math.abs(g.center[1]-height/2)<1;}
 await page.keyboard.press('p');await page.locator('[data-action="settingsTab"]').click();await page.locator('[data-action="quality"]').click();check.quality=(await page.evaluate(()=>calls.quality.at(-1)))==='high';await page.locator('[data-action="motion"]').click();check.motion=(await page.evaluate(()=>calls.motion.at(-1)))==='reduced';await page.keyboard.press('p');
 check.noErrors=errs.length===0;const failures=Object.entries(check).filter(([,v])=>!v);console.log(JSON.stringify({checks:check,pass:Object.keys(check).length-failures.length,total:Object.keys(check).length,errors:errs,method:'DOM-only isolated Edge headless disabled GPU; no game'},null,2));assert.equal(failures.length,0,JSON.stringify(failures));
}finally{await browser?.close();}
