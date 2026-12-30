import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createThreatFeedback,warningAngle,paintThreatOverlay} from '../src/threat-feedback.ts';
import {createThreatAudio,threatTexture} from '../src/threat-audio.ts';
import {createFlightAccent} from '../src/flight-accent.ts';
import {createCameraFeel} from '../src/camera-feel.ts';
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),feet=v(),dt=1/60,c=new T.PerspectiveCamera(66,16/9,.07,320);
c.position.set(0,1.12,5);c.lookAt(0,1.12,0);c.updateMatrixWorld();
const lock=(other={})=>({id:'actual-one',p:v(7,1.12,-6),muzzle:v(6,1.12,-6),subject:'player',hp:57,charge:.55,...other}),shot=(other={})=>({owner:'enemy',pos:v(-5,1.12,0),vel:v(11,0,0),...other});
test('only actual live targeting and geometrically approaching hostile shots produce directional warnings; side/behind math',()=>{
 const a=createThreatFeedback();const update=(units=[],shots=[],p=false,m='full')=>a.update(dt,c,feet,units,shots,p,m);
 update([lock()],[]);let s=a.stats();assert.equal(s.indicators.length,1);assert.equal(s.primary.kind,'charge');assert.ok(Math.abs(s.indicators[0].angle)<.4);
 update([lock({subject:'walker:0:1'}),lock({bound:true}),lock({frozen:true}),lock({charge:.01}),lock({stun:.3}),lock({hp:0})]);assert.equal(a.stats().indicators.length,0);
 update([], [shot({owner:'player'}),shot({owner:'ally'}),shot({vel:v(-11,0,0)}),shot({pos:v(-5,8,0)}),shot({stasisHeld:true})]);assert.equal(a.stats().indicators.length,0);
 const moving=shot();update([], [moving]);s=a.stats();assert.equal(s.primary.kind,'shot');assert.ok(Math.abs(Math.abs(s.indicators[0].angle)-Math.PI)<.2);
 const first=s.primary.id;moving.pos.x+=.2;update([], [moving]);assert.equal(a.stats().primary.id,first);
 assert.ok(warningAngle(c,v(0,0,-1))<0&&warningAngle(c,v(0,0,1))>0);
 update([],[],true);assert.equal(a.stats().indicators.length,0);assert.equal(a.sound(),undefined);
});
test('actual occlusion checks rate bounded and blocked sources suppressed; charge canceled immediately',()=>{
 let calls=0,blocked=true;const a=createThreatFeedback(()=>{calls++;return blocked?1:undefined});
 for(let i=0;i<14;i++)a.update(dt,c,feet,[lock()],[],false,'full');assert.ok(calls<=3&&calls>0);assert.equal(a.stats().indicators.length,0);
 blocked=false;for(let i=0;i<12;i++)a.update(dt,c,feet,[lock()],[],false,'full');assert.equal(a.stats().indicators.length,1);
 a.update(dt,c,feet,[],[],false,'full');assert.equal(a.stats().indicators.length,0);
});
test('armor damage response uses incoming direction, no fake hit source, short fade, and no full-screen vignette off/reduced',()=>{
 const a=createThreatFeedback();assert.equal(a.armorHit(v(),v(-1,0,0),0),false);
 a.armorHit(v(),v(-1,0,0),11);a.update(dt,c,feet,[],[],false,'full');let s=a.stats();assert.equal(s.damageCount,1);assert.ok(s.damageStrength>.4);assert.ok(Math.abs(s.indicators[0].angle)<.1&&s.indicators[0].kind==='damage');
 a.update(dt,c,feet,[],[],false,'off');assert.equal(a.stats().damageStrength,0);assert.ok(a.stats().indicators.length>0);
 a.armorHit(v(),undefined,5);a.update(dt,c,feet,[],[],false,'reduced');s=a.stats();const angles=s.indicators.slice(-2).map(x=>x.angle);assert.deepEqual(angles,[0,Math.PI]);assert.equal(s.directionalDamage,false);
 for(let i=0;i<110;i++)a.update(dt,c,feet,[],[],false,'full');assert.equal(a.stats().indicators.length,0);assert.ok(a.stats().damageStrength<.001);
 a.armorHit(v(),v(1,0,0),20);a.update(dt,c,feet,[],[],true,'full');assert.equal(a.stats().damageStrength,0);assert.equal(a.stats().indicators.length,0);
});
test('actual armor motion preserves aim, recoil compressed & recovers; reduced/off and side/historical damage bounded',()=>{
 function run(mode,damage=11,dir=v(-1,0,0)){const camera=new T.PerspectiveCamera(66,16/9,.07,320),f=createCameraFeel(mode,true);camera.position.set(0,2.5,6);camera.lookAt(0,1.12,0);camera.updateMatrixWorld();f.motion({position:feet,forward:v(0,0,-1),grounded:true,flying:false,dt});f.prepare(camera,dt);f.combatImpact('playerHit',v(0,1.12,0),feet,v(0,0,-1),damage,dir);const rows=[];for(let i=0;i<75;i++){const view=f.prepare(camera,dt),s=f.stats();assert.ok(view.position.equals(camera.position));assert.ok(s.aimRayDot>1-1e-10);rows.push(s.armorFeedback)}return rows}
 const full=run('full'),left=run('full',11,v(1,0,0)),reduced=run('reduced'),off=run('off');
 const peak=r=>Math.max(...r.map(a=>Math.abs(a.fov)));
 assert.ok(peak(full)>1.6&&peak(full)<3.2);assert.ok(full[0].fov<0);assert.ok(full.some(a=>a.fov>.15));assert.equal(full.at(-1).fov,0);
 assert.ok(full[0].roll*left[0].roll<0);assert.ok(peak(reduced)<peak(full)*.35);assert.equal(peak(off),0);assert.ok(peak(run('full',2))<peak(run('full',26)));assert.equal(peak(run('full',0)),0);
});
function audioMock(){const param=()=>({value:0}),n=()=>({gain:param(),pan:param(),Q:param(),frequency:param(),playbackRate:param(),connect(to){return to},disconnect(){},start(){},stop(){this.onended?.()}}),c={currentTime:0,state:'running',createBuffer(){return{copyToChannel(){}}},createBufferSource:n,createGain:n,createBiquadFilter:n,createStereoPanner:n};return{c,m:n()}}
test('spatial original armor sound and threat cues are nonmusical textures; warnings rate-limited, no false damage',()=>{
 for(const k of ['lock','urgent','armor']){const a=threatTexture(k,1);assert.ok(a.every(Number.isFinite));assert.ok(Math.max(...a.map(Math.abs))<=.871);assert.equal(a[0],0);assert.equal(a.at(-1),0);assert.ok(Math.sqrt(a.reduce((s,n)=>s+n*n,0)/a.length)>.04)}
 const {c,m}=audioMock(),a=createThreatAudio(),l={position:v(),right:v(1,0,0)},w={id:'real-lock',kind:'charge',point:v(5,0,-5),urgency:.2};
 a.update(c,m,w,l,true);assert.equal(a.stats().playedWarnings,0);w.urgency=.45;a.update(c,m,w,l,true);assert.equal(a.stats().playedWarnings,1);assert.ok(a.stats().lastPan>.5);
 for(let i=0;i<40;i++){c.currentTime+=.016;a.update(c,m,w,l,true)}assert.equal(a.stats().playedWarnings,1);
 w.urgency=.85;a.update(c,m,w,l,true);assert.equal(a.stats().playedWarnings,2);assert.equal(a.stats().lastKind,'urgent');
 assert.equal(a.armorHit(c,m,0,v(),v(1,0,0),l,true),false);assert.ok(a.armorHit(c,m,11,v(),v(1,0,0),l,true));assert.equal(a.stats().lastKind,'armor');assert.ok(a.stats().lastPan<-.75);
 assert.equal(a.armorHit(c,m,11,v(),v(1,0,0),l,true),false);c.currentTime+=.13;assert.ok(a.armorHit(c,m,14,v(),v(-1,0,0),l,true));assert.ok(a.stats().lastPan>.75);
 a.update(c,m,undefined,l,false);assert.equal(a.stats().playing,0);
});
test('flight accent follows measured acceleration only; normal move/blocked/dash off, natural braking after cruise',()=>{
 const a=createFlightAccent(),f=(speed,opts={})=>({speed,vertical:0,flying:true,grounded:false,dash:false,casting:false,...opts});
 assert.equal(a.step(.1,f(0)),undefined);assert.equal(a.step(.1,f(0)),undefined);assert.equal(a.step(.1,f(3)),undefined);
 const b=a.step(.1,f(7.5));assert.equal(b.kind,'boost');
 for(let i=0;i<6;i++)a.step(.1,f(12));assert.equal(a.step(.1,f(5)).kind,'brake');a.clear();
 a.step(.1,f(4));assert.equal(a.step(.1,f(13,{dash:true})),undefined);assert.equal(a.step(.1,f(21)),undefined);
 assert.equal(a.step(.1,f(0,{flying:false,grounded:true})),undefined);assert.equal(a.stats().boosts,1);assert.equal(a.stats().brakes,1);
});
