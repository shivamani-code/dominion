import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
const views={
 plan:{eye:[0,300,0],target:[0,0,0],span:420},
 south:{eye:[35,64,86],target:[57,12,161]},
 rail:{eye:[-60,48,62],target:[50,7,105]},
 west:{eye:[-81,63,29],target:[-165,12,-11]},
 north:{eye:[36,90,9],target:[-15,35,-130]},
 east:{eye:[62,70,28],target:[154,16,-16]},
 park:{eye:[50,60,-1],target:[13,10,-61]},
 coast:{eye:[-81,97,-49],target:[-131,14,127]},
 summit:{eye:[-4,182,-175],target:[-5,2,70]},
 arrival:{eye:[2.5,2.7,-5],target:[2.5,8,-41],tod:'evening'},
 promenade:{eye:[78,3,35],target:[78,9,95],tod:'evening'},
 southDusk:{eye:[35,64,86],target:[57,12,161],tod:'evening'},
 city:{eye:[106,49,94],target:[-6,18,-34],tod:'evening'},
 night:{eye:[-80,38,30],target:[31,16,60],tod:'night'}
};
const label=process.argv[2]||'audit',dir='docs/harbour/'+label;
if(!/^[\w-]+$/.test(label))throw Error('Invalid label');
await mkdir(dir,{recursive:true});
const chosen=process.argv.slice(3);const shots=process.env.VIEWS?JSON.parse(process.env.VIEWS):chosen.length?Object.fromEntries(chosen.map(k=>[k,views[k]])):views;
const server=await createServer({server:{port:5234,host:'127.0.0.1',strictPort:true},logLevel:'error'});
await server.listen();let browser;
try{
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--mute-audio','--no-first-run','--disable-background-networking']});
 const page=await browser.newPage({viewport:{width:Number(process.env.W||1280),height:Number(process.env.H||720)}});
 const errors=[];page.on('pageerror',e=>{console.error(e);errors.push(String(e))});page.on('console',msg=>{if(msg.type()==='error'){console.error(msg.text().slice(0,800));errors.push(msg.text())}});
 await page.goto('http://127.0.0.1:5234/tests/harbour-lab.html?map=town10&patrol=1&render=webgl&world=1&feel=1&sandbox=1&cityShells=2&physics=cpu&cityDamage=1&time=day&harbour='+(process.env.HARBOUR||'1'));
 await page.waitForFunction(()=>!!window.captureView,null,{timeout:100000});
 const stats=await page.evaluate(()=>window.stats);
 await writeFile(dir+'/stats.json',JSON.stringify(stats,null,2));
 for(const [name,spec] of Object.entries(shots)){
  if(!/^[\w-]+$/.test(name))throw Error('Invalid capture id');
  const result=await page.evaluate(s=>window.captureView(s),spec);
  await page.screenshot({type:'jpeg',quality:94,path:dir+'/'+name+'.jpg'});console.log(name,result);
 }
 await writeFile(dir+'/measurements.json',JSON.stringify({shots,errors},null,2));
 if(errors.length)process.exitCode=1;
}finally{await browser?.close();await server.close()}
