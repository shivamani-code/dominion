// Isolated, real browser proof. Per-browser QA camera interception only;
// no shipped debug camera, desktop mouse control or protected dist writes.
import {chromium} from 'playwright';
import {freemem} from 'node:os';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const base=process.env.ART_URL??'http://127.0.0.1:5197/';
const out='docs/qa-town10-buildings';
if(freemem()<2.5*1024**3)throw Error('Insufficient free RAM, refusing GPU launch');
await mkdir(out,{recursive:true});
const report={frames:[],before:{},after:{},errors:[]};
const views=[
  {name:'crossed-apartment-towers',eye:[34,56,-3],at:[-16,18,-47],fov:53},
  {name:'restored-three-roofs',eye:[63,43,52],at:[29,15,81],fov:50},
  {name:'west-apartment-roof',eye:[-129,52,-24],at:[-161,25,-51],fov:51},
];
let browser,guard;
try{
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});
  let lows=0;
  guard=setInterval(()=>{if(freemem()<820*1024**2)lows++;else lows=0;if(lows>=3)browser?.close().catch(()=>{});},1500);
  for(const mode of ['before','after']){
    const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
    page.on('pageerror',e=>report.errors.push(mode+': '+e.message));
    await page.route('**/src/main.ts*',async route=>{
      const res=await route.fetch(),text=await res.text();
      if(!/renderer\.render\(scene,\s*view\)/.test(text)||!/\bready\s*=\s*true;/.test(text))throw Error('Main QA insertion point no longer exists');
      const body=text.replace(/renderer\.render\(scene,\s*view\)/,'renderer.render(scene, globalThis.__buildingView || view)')
        .replace(/\bready\s*=\s*true;/,'Object.assign(globalThis,{__buildingQA:{scene,T:THREE,player,camera,environment,renderer}});ready=true;');
      await route.fulfill({response:res,body});
    });
    try{
      const url=base+'?map=town10&quality=medium&physics=cpu&feel=1&sandbox=1&world=1&mute=1'+(mode==='before'?'&townRepair=0':'');
      await page.goto(url);
      await page.waitForFunction(()=>globalThis.__buildingQA&&globalThis.__doom?.snapshot?.().assetLoaded,null,{timeout:120000});
      report[mode].state=await page.evaluate(()=>{
        const {scene,environment,player,renderer}=globalThis.__buildingQA;
        return {repair:environment.root.userData.town10Stats.buildingRepair,backend:renderer.isWebGPURenderer,player:player.position.toArray(),state:globalThis.__doom.snapshot()};
      });
      await page.screenshot({path:out+'/'+mode+'-game.jpg',quality:93,type:'jpeg'});
      await page.addStyleTag({content:'#app > :not(canvas){visibility:hidden!important}'});
      for(const v of views){
        const c=await page.evaluate(v=>{
          const {T}=globalThis.__buildingQA;
          const cam=new T.PerspectiveCamera(v.fov,16/9,.05,365);
          cam.position.fromArray(v.eye);cam.lookAt(new T.Vector3(...v.at));cam.updateMatrixWorld(true);
          globalThis.__buildingView=cam;return {eye:cam.position.toArray(),quaternion:cam.quaternion.toArray(),fov:cam.fov};
        },v);
        await page.waitForTimeout(800);
        await page.screenshot({path:out+'/'+mode+'-'+v.name+'.jpg',quality:94,type:'jpeg'});
        report.frames.push({mode,camera:v.name,...c});
      }
      await page.evaluate(()=>{delete globalThis.__buildingView});
      const metrics=await page.evaluate(()=>new Promise(resolve=>{
        const t=[];let last;const frame=now=>{
          if(last!==undefined)t.push(now-last);last=now;
          if(t.length<120){requestAnimationFrame(frame);return}
          const sort=t.slice().sort((a,b)=>a-b);
          resolve({fps:1000*t.length/t.reduce((a,b)=>a+b,0),p95:sort[Math.ceil(.95*t.length)-1]});
        };requestAnimationFrame(frame);
      }));
      report[mode].metrics=metrics;
      await page.keyboard.down('w');await page.waitForTimeout(620);await page.keyboard.up('w');
      report[mode].walk=await page.evaluate(()=>globalThis.__buildingQA.player.position.toArray());
    }finally{await page.close();}
  }
  report.checks={noPageErrors:report.errors.length===0,
    baselineDisabled:report.before.state.repair.enabled===false,
    applied:report.after.state.repair.duplicatePrimitives===1481&&report.after.state.repair.restoredRoofTiles===39&&report.after.state.repair.skipped.length===0,
    exactCameras:views.every(v=>{const [a,b]=report.frames.filter(f=>f.camera===v.name);return a.eye.join()===b.eye.join()&&a.quaternion.join()===b.quaternion.join()}),
    moveAfter:Math.hypot(report.after.walk[0]-report.after.state.player[0],report.after.walk[2]-report.after.state.player[2])>.25};
}finally{clearInterval(guard);await browser?.close();await writeFile(out+'/browser-report.json',JSON.stringify(report,null,2));}
console.log(JSON.stringify({checks:report.checks,metrics:[report.before.metrics,report.after.metrics],errors:report.errors}));
assert.ok(Object.values(report.checks).every(Boolean));
