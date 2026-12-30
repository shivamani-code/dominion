import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import * as T from 'three';
import {createCameraFeel} from '../src/camera-feel.ts';
import {createDestructionSoundPlanner} from '../src/destruction-sound.ts';
import {synthesizeTerrainContact,createTerrainContactSound} from '../src/terrain-contact-sound.ts';
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),snap=JSON.parse(fs.readFileSync('docs/qa-town10-world/rebuild-candidate-20261226-2005/report.json','utf8')).states['13-ground-fresh-crack'],cast=snap.sandbox.lastCast;
const pos=v(...snap.position),dir=v(...snap.forward),point=v(...cast.target),event={kind:'deform',slot:8,point,strength:cast.strength,affected:cast.affected};
function make(mode='full',p=pos,flying=false){const c=new T.PerspectiveCamera(66,16/9,.07,320),f=createCameraFeel(mode,true);c.position.copy(p).add(v(.9,2.2,4.7));c.lookAt(point);c.updateMatrixWorld(true);const step={position:p,grounded:!flying,flying,forward:dir,dt:1/60};
 f.motion(step);f.prepare(c,1/60);return {c,f,p,step}}
function sample(o,dt=1/60,paused=false){const base=o.c.position.clone(),aim=o.c.getWorldDirection(v()),view=o.f.prepare(o.c,dt,0,paused);assert.ok(view.position.equals(base));assert.ok(view.getWorldDirection(v()).dot(aim)>1-1e-12);const s=o.f.stats();return {lens:view.fov,roll:s.rollDeg,...s.terrainFeedback}}
function play(mode='full',p=pos,flying=false,e=event){const o=make(mode,p,flying);o.f.groundFracture(e,p,dir);return Array.from({length:95},()=>sample(o))}
test('actual native cast (1471 changed samples) yields a coherent lens/roll pressure, weaker in the air and reduced mode, silent outside range',()=>{
 const normal=play(),reduced=play('reduced'),off=play('off'),fly=play('full',pos,true),far=play('full',pos.clone().add(v(0,0,36)));
 const peak=rows=>Math.max(...rows.map(r=>Math.abs(r.renderFovDeg))),p=peak(normal);
 assert.ok(p>2.6&&p<=4.2);assert.ok(peak(reduced)<p*.22);assert.equal(peak(off),0);assert.ok(peak(fly)<p*.40);assert.equal(peak(far),0);
 assert.ok(normal.slice(0,24).some(r=>r.renderFovDeg<-.03),'settle past neutral');
 assert.ok(normal[8].phase>0.13&&normal[8].level>0);assert.ok(normal.every(r=>Math.abs(r.roll)<=2.2));assert.equal(normal.at(-1).renderFovDeg,0);
});
test('duplicate deformation events coalesce; invalid empty impact, far deformation and pre-cast do not generate pressure; pause/mode/reset clears',()=>{
 const o=make();for(const e of [{...event,kind:'impact'},{...event,affected:0},{...event,kind:'release'},{...event,slot:1}])assert.equal(o.f.groundFracture(e,pos,dir),false);
 assert.ok(o.f.groundFracture(event,pos,dir));for(let i=0;i<20;i++)assert.equal(o.f.groundFracture(event,pos,dir),false);
 let s=sample(o);assert.equal(s.triggers,1);assert.equal(s.changedSamples,cast.affected);assert.ok(s.renderFovDeg>2.6);
 s=sample(o,1/60,true);assert.equal(s.renderFovDeg,0);assert.equal(s.renderRollDeg,0);
 assert.ok(o.f.groundFracture(event,pos,dir));o.f.setMode('off');assert.equal(sample(o).renderFovDeg,0);o.f.reset();assert.equal(sample(o).triggers,0);
});
test('single actual heavy structural grounded contact owns low pressure and crash; weak/small/air/settling never fabricate rumble',()=>{
 const l={position:v(0,1,0),right:v(1,0,0)},base={position:v(3,0,-2),kind:'contact',material:'concrete',size:3,energy:.85,source:{id:'real-structure',actor:77,structural:true,proxyMass:16},contact:{force:650,speed:4.6,grounded:true,phase:'impact'}};
 function run(e){const planner=createDestructionSoundPlanner();planner.cue(e,l);const all=planner.step(.05,l);return all}
 const near=run(base);assert.ok(near.some(r=>r.kind==='crash')&&near.some(r=>r.kind==='rumble'&&r.count===1));
 for(const e of [{...base,contact:{...base.contact,force:8}},{...base,contact:{...base.contact,grounded:false}},{...base,contact:{...base.contact,phase:'settling'}},{...base,source:{...base.source,structural:false}}])assert.ok(!run(e).some(r=>r.kind==='rumble'));
});
test('terrain acoustic impulse is bounded, deterministic, original pressure-plus-rubble tail, and deforms+impact represent one event',()=>{
 const a=synthesizeTerrainContact(0,1),b=synthesizeTerrainContact(1,1);assert.ok(a.every(Number.isFinite));assert.equal(a[0],0);assert.equal(a.at(-1),0);assert.ok(a.length>=32000);assert.ok(Math.max(...a.map(Math.abs))<=.901);assert.notDeepEqual(a,b);
 const rms=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);assert.ok(rms(a.slice(200,5000))>rms(a.slice(22000,28000))*2);assert.ok(rms(a.slice(22000,28000))>.002);
 const param=()=>({value:0}),node=()=>({gain:param(),frequency:param(),Q:param(),pan:param(),playbackRate:param(),connect(to){return to},disconnect(){},start(){},stop(){this.onended?.()}}),c={currentTime:1,state:'running',createBuffer(){return{copyToChannel(){}}},createBufferSource:node,createGain:node,createStereoPanner:node,createBiquadFilter:node},master=node(),l={position:v(...snap.cameraPosition),right:v(1,0,0)},s=createTerrainContactSound();
 assert.equal(s.play(c,master,{...event,affected:0},l,true),0);assert.ok(s.play(c,master,event,l,true)>.1);assert.equal(s.play(c,master,event,l,true),0);assert.ok(s.matches({...event,kind:'impact',affected:0},c));assert.equal(s.stats().played,1);assert.equal(s.stats().duplicates,1);s.stop();assert.equal(s.stats().active,0);assert.ok(!s.matches({...event,kind:'impact'},c));
});
