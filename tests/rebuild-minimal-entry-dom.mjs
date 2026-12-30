import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {freemem} from 'node:os';
import {chromium} from 'playwright';
import ts from 'typescript';
// Isolated real title component + actual CSS. Fixture milestones are UI
// behavior tests, not a game/graphics or campaign proof. No WebGL context.
if(process.env.REBUILD_MINIMAL_DOM!=='1')throw Error('UI fixture launch requires REBUILD_MINIMAL_DOM=1 (avoid competing with a live game)');
if(freemem()<1500*1048576)throw Error('UI fixture RAM safety stop');
const source=(await readFile('src/dominion-entry.ts','utf8')).replace(/import\s+['"]\.\/dominion-entry\.css['"];?/g,'');
const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const styles=await readFile('src/dominion-entry.css','utf8');
let browser;
const results={scope:'real title-only DOM/CSS with fixture milestone signals, no GPU proof',checks:[],progress:[]};
try{
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-gpu','--disable-webgl','--mute-audio']});
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>[hidden]{display:none!important}'+styles+'</style></head><body><main class="doom-hud" id="app"></main></body></html>');
 await page.evaluate(async source=>{
   const blob=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
   const {createDominionEntry}=await import(blob);
   URL.revokeObjectURL(blob);
   const record={stage:'idle'},log=[];
   const entry=createDominionEntry(document.querySelector('#app'),{state:{campaign:record}},{start(mode){log.push(mode);entry.hide()},settings(){log.push('settings')}});
   window.qa={entry,record,log};
 },code);
 const menu=page.locator('.dominion-entry'),actions=menu.locator('.de-actions'),start=menu.locator('.de-start'),bar=menu.locator('.de-steps');
 assert.ok(await actions.isHidden());assert.ok(await start.isDisabled());
 await page.evaluate(()=>qa.entry.enter());assert.deepEqual(await page.evaluate(()=>qa.log),[]);results.checks.push('loading cannot start gameplay');
 const labels=['Starting graphics device','Loading the city district','Preparing structural simulation','Loading armor and motion','Preparing sorcery and the imported Sentinel','Opening the original city pedestrian routes'];
 for(let i=0;i<labels.length;i++){
   await page.evaluate(label=>qa.entry.loading(label),labels[i]);const value=Number(await bar.getAttribute('aria-valuenow'));results.progress.push(value);
   assert.equal(value,i);assert.ok(await actions.isHidden());assert.ok(await start.isDisabled());
 }
 results.checks.push('six observed loader milestones, no invented elapsed percentage');
 await page.evaluate(()=>qa.entry.ready());assert.equal(await bar.getAttribute('aria-valuenow'),'6');assert.ok(await menu.locator('.de-status').isHidden());assert.ok(await start.isEnabled());
 const buttons=(await actions.getByRole('button').allTextContents()).map(s=>s.trim());assert.deepEqual(buttons,['Start Battle','Free roam','Settings']);
 assert.equal(await menu.locator('select,[role=radio],[role=combobox]').count(),0);
 assert.equal((await menu.innerText()).replace(/\s+/g,' ').trim(),'DOMINION Start Battle Free roam Settings');
 results.checks.push('minimal ready title exactly three actions; no picker or marketing');
 for(const [width,height] of [[1280,720],[390,844],[800,420]]){
   await page.setViewportSize({width,height});
   const safe=await actions.getByRole('button').evaluateAll(btns=>btns.every(b=>{const n=b.getBoundingClientRect();return n.left>=0&&n.right<=innerWidth+.5&&n.top>=0&&n.bottom<=innerHeight+.5}));assert.ok(safe,width+'x'+height);results.checks.push('title action edges safe '+width+'x'+height);
 }
 await actions.getByRole('button',{name:'Settings'}).click();assert.ok(await menu.isVisible());assert.deepEqual(await page.evaluate(()=>qa.log),['settings']);
 await start.click();assert.ok(await menu.isHidden());assert.deepEqual(await page.evaluate(()=>qa.log),['settings','battle']);results.checks.push('ordinary Start click directly invokes battle once');
 await page.evaluate(()=>{qa.record.stage='transit';qa.entry.show()});assert.equal((await start.innerText()).trim(),'Continue Battle');
 await actions.getByRole('button',{name:'Free roam'}).click();assert.deepEqual(await page.evaluate(()=>qa.log),['settings','battle','roam']);
 await page.evaluate(()=>{qa.record.stage='complete';qa.entry.show()});assert.equal((await start.innerText()).trim(),'Replay Battle');
 results.checks.push('ordinary free roam, continue and replay use the same minimal component');
 await page.evaluate(()=>qa.entry.error('Renderer initialization failed'));assert.ok(await start.isDisabled());assert.ok(await actions.isHidden());assert.equal(await menu.locator('.de-stage').innerText(),'Renderer initialization failed');
 results.checks.push('real initialization failure stays blocked instead of fake ready');
}finally{await browser?.close();console.log(JSON.stringify(results,null,2))}
