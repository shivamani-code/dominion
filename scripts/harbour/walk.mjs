import {simulate} from './inspect.mjs';
import {Vector3} from 'three';
import fs from 'node:fs';
import {outward} from '../../src/harbour/buildings.ts';
import {parcels} from '../../src/harbour/plan.ts';
const {nav,D,env}=await simulate(),result=[];
function test(name,start,dx,dz,length,minY=0,maxY=Infinity,fly=false){
 let p=new Vector3(...start),seen=[];
 try{
  if(!fly)p=nav.support(p);
  let frames=0;
  while((p.x-start[0])*dx+(p.z-start[2])*dz<length-.025&&frames<Math.ceil(length/.063)+60){
   nav.move(p,dx*.093,fly?0:-.022,dz*.093,fly);
   if(frames++%15===0)seen.push(+p.y.toFixed(2));
  }
  const delta=(p.x-start[0])*dx+(p.z-start[2])*dz;
  const ok=delta>=length-.025&&p.y>=minY&&p.y<=maxY;
  result.push({name,start,ok,end:p.toArray(),seen});
  console.log(name,ok?'ok':'FAIL',p.toArray().map(v=>+v.toFixed(2)),ok?'':seen.join('/'))
 }catch(e){console.log(name,e.message);result.push({name,ok:false,error:e.message})}
}
test('east stairs',[2.58,.15,75.39],0,1,17.4,9.53,9.77);
test('west stairs',[-22.58,.15,141.72],0,-1,18.83,9.53,9.77);
test('boarding',[-1.63,9.6,92.75],-1,0,5.91,9.58,9.81);
test('car aisle',[-7.54,9.6,92.75],0,1,24,9.55,9.86);
test('exit',[-7.54,9.6,115.25],1,0,5.88,9.5,9.81);
test('underpass',[-29,1.52,108],1,0,40,.9,2,true);
test('museum entrance',[102,.13,-4],1,0,23,.11,.27);
test('museum fire exit',[138,.15,8],1,0,8,-.1,.35);
test('gallery north',[131,.16,-32],0,1,12,.1,.26);
test('gallery south',[131,.16,21],0,-1,11,.1,.26);
test('skywalk',[89.28,74.325,-139],1,0,24.21,74.3,74.46);
let street=0,terrace=0;
for(const m of env.harbour.kit.members){
 if(m.role!=='Entrance lintel')continue;
 const p=parcels.find(p=>p.id===m.actor),[dx,,dz]=outward[m.side],c=m.box.getCenter(new Vector3());
 const h=p.height??(p.style==='works'?5:p.style==='loft'?3.65:4.12);
 const sy=m.box.max.y+.3-h;
 if(sy<1)street++;else terrace++;
 test(p.name+' side '+m.side+' floor '+Math.round((sy-.165)/h),
  [c.x+dx*1.84,sy+.21,c.z+dz*1.84],-dx,-dz,4.49,sy-.06,sy+.12);
}
console.log({street,terrace,tests:result.length,failures:result.filter(r=>!r.ok).length});
if(street!==parcels.reduce((n,p)=>n+(p.entrances?.length??1),0)||!terrace)throw Error('Missing entrance');
fs.writeFileSync('docs/harbour/walk.json',JSON.stringify(result,null,2));
nav.dispose();D.dispose();if(result.some(r=>!r.ok))process.exitCode=1;

