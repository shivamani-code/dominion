import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCareer,decodeCareer} from '../src/patrol-career.ts';
import {dispatchSite,screenPoint,headingTo} from '../src/patrol-story.ts';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
const walker=(id='walker:0:0',x=dispatchSite.x)=>({x,y:.15,z:dispatchSite.z-1,speed:1.2,hp:100,id});
const unit={id:'interceptor:0',p:[3,5,-17],hp:100,shooting:'walker:0:0',charge:.36};
const frame=(more={})=>({player:{...dispatchSite},grounded:true,armor:100,paused:false,people:[walker()],cars:[],care:{working:false,progress:0,incidents:[]},air:{pressure:true,units:[unit]},...more});
function sim(){const disk=memory(),book=createCareer(disk);let t=0;return {disk,book,run(f=frame(),n=1){for(let i=0;i<n;i++)book.dispatch.step(f,t+=120)},go(){book.dispatch.action();this.run()},get r(){return book.state.dispatch}}}
test('optional: no story starts, saves or locks powers during ordinary free patrol',()=>{
 const a=sim();a.run(frame(),100);assert.equal(a.r.chapter,0);assert.equal(a.r.onDuty,false);assert.equal(a.disk.getItem('dominion.patrol.v1'),null);
});
test('old v1 career survives optional dossier upgrade; malicious stage, tag and actor ID rejected',()=>{
 const old=createCareer().state;delete old.dispatch;old.stats.rescues=4;assert.equal(decodeCareer(JSON.stringify(old)).dispatch.chapter,0);assert.equal(decodeCareer(JSON.stringify(old)).stats.rescues,4);
 old.dispatch={chapter:22,onDuty:1};assert.equal(decodeCareer(JSON.stringify(old)).dispatch.onDuty,false);
 old.dispatch={chapter:2,onDuty:true,resolution:'<script>',subject:'<b>'};const d=decodeCareer(JSON.stringify(old)).dispatch;assert.equal(d.subject,'');assert.equal(d.resolution,'none');
});
test('the first marker is on the actual imported museum sidewalk; flying past never counts',()=>{
 const a=sim();a.book.dispatch.action();const route=JSON.parse(readFileSync(new URL('../src/assets/town10-pedestrian-routes.json',import.meta.url),'utf8'));
 assert.ok(route[0].points.some(([x,z,y])=>x===dispatchSite.x&&z===dispatchSite.z&&y===dispatchSite.y));
 a.run(frame({grounded:false}),12);a.run(frame({player:{...dispatchSite,y:20}}),12);assert.equal(a.r.chapter,1);a.run();assert.equal(a.r.chapter,2);
});
test('uncredited self-damage, stationary duplicates, a through-wall fake aid prompt and manual hold do not advance a call',()=>{
 const a=sim();a.go();const f=frame({care:{working:false,progress:0,incidents:[{id:'walker:2:2',kind:'rescue',caused:true,point:[1,0,2]}],last:{id:'walker:2:2',credited:false,kind:'rescue'}}});
 a.run(f,30);assert.equal(a.r.chapter,2);assert.equal(a.book.dispatch.view().target.kind,'air');
 a.book.dispatch.action();a.book.add('interceptors');a.run();a.book.dispatch.action();a.run();assert.equal(a.r.chapter,2);
 a.book.add('repairs');a.run(frame({care:{...f.care,last:{id:'car:2',credited:true,kind:'repair'}}}));assert.equal(a.r.chapter,3);assert.equal(a.r.subject,'car:2');
 a.run(frame(),100);assert.equal(a.r.chapter,3);
});
test('actual district rescue -> same original traffic/walker motion -> a persistent conclusion; no score for ticking or a teleport while unfocused',()=>{
 const a=sim();a.book.add('rescues',2);a.go();a.run();assert.equal(a.r.chapter,2);a.book.add('rescues');const f=frame();f.care.last={id:'walker:0:0',credited:true,kind:'rescue'};
 a.run(f);assert.equal(a.r.chapter,3);assert.equal(a.r.resolution,'aid');a.run(f,15);assert.equal(a.r.chapter,3);
 a.run(frame({grounded:false,people:[walker('walker:0:0',10)]}),10);assert.equal(a.r.chapter,3);
 for(let i=0;i<32;i++)a.run(frame({people:[walker('walker:0:0',dispatchSite.x+i*.22)]}));
 assert.equal(a.r.chapter,4);assert.equal(a.r.onDuty,false);assert.equal(createCareer(a.disk).state.dispatch.chapter,4);assert.equal(a.book.dispatch.action(),false);
});
test('a genuine interception is a distinct outcome; a future patrol need not harm a civilian to finish',()=>{
 const a=sim();a.go();a.book.add('interceptors');a.run();assert.equal(a.r.chapter,3);assert.equal(a.r.resolution,'intercept');
});
test('a truly empty airspace offers a valid alternate without inventing threats or rescuing phantom actors',()=>{
 const a=sim();a.go();const f=frame({air:{pressure:false,units:[]}});a.run({...f,paused:true},50);assert.equal(a.r.chapter,2);
 a.run(f,24);assert.equal(a.r.resolution,'clear');assert.equal(a.r.chapter,3);a.run({...f,people:[],cars:[]},80);assert.equal(a.r.chapter,3);
});
test('world marker projects a front-facing visible point; behind, outside and corner-safe cases are omitted',()=>{
 const id={elements:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]},projection={elements:[1,0,0,0,0,1,0,0,0,0,-1,-1,0,0,-1,0]};
 const cam={projectionMatrix:projection,matrixWorldInverse:id};assert.deepEqual(screenPoint({x:0,y:0,z:-5},cam),{u:.5,v:.5});
 assert.equal(screenPoint({x:0,y:0,z:5},cam),undefined);assert.equal(screenPoint({x:9,y:0,z:-2},cam),undefined);assert.equal(headingTo({x:0,y:0,z:0},{x:5,y:0,z:-6}),'NE');
});


test('a credited civilian remains the witness during stand-up even next to a moving bystander',()=>{
 const a=sim();a.go();a.book.add('rescues');let f=frame({people:[{...walker(),speed:0},walker('walker:2:1',5)]});f.care.last={id:'walker:0:0',credited:true,kind:'rescue'};a.run(f);a.run(f,45);assert.equal(a.r.chapter,3);assert.equal(a.book.dispatch.view().target.id,'walker:0:0');
});
