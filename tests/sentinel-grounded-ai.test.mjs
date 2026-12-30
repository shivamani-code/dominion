import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {fixture,runFixture} from './grounded-sentinel-fixture.mjs';
import {createSentinelGrounding} from '../src/sentinel-grounding.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);

test('actual hostile traverses the exact mutable Rapier crater rather than hovering; stationary floor collapses through gravity to contact',async()=>{
 const baseline=JSON.parse(fs.readFileSync('archive/sentinel-grounded-ai-stage-20261226/evidence/before-cpu.json')),r=await runFixture();
 fs.writeFileSync('archive/sentinel-grounded-ai-stage-20261226/evidence/after-cpu.json',JSON.stringify(r,null,2));
 assert.ok(baseline.approach.maxGap>1&&baseline.drop.final.gap>1);
 assert.ok(r.approach.patch.depth>1.3&&r.approach.final.p[0]>1&&r.approach.maxGap<.055&&r.approach.minGap>=-.001);
 assert.ok(r.approach.rows.some(q=>q.p[1]<-1.2&&q.ground.state==='grounded'));
 assert.equal(r.approach.final.active,true);assert.equal(r.approach.final.health,baseline.approach.final.health);
 assert.ok(r.drop.patch.depth>1.3&&r.drop.rows[0].ground.state==='falling'&&r.drop.rows[0].p[1]>-.025);
 assert.ok(r.drop.rows.some(q=>q.ground.state==='falling'&&q.p[1]<-.4&&q.p[1]>-1.1));
 assert.ok(r.drop.rows.every(q=>q.gap===null||q.gap>=-.001));
 assert.ok(r.drop.final.gap<.055&&r.drop.final.ground.state==='grounded'&&r.drop.final.ground.fallCount===1&&r.drop.final.ground.maxDrop>1.2);
 // Actual walking sample count is bounded and does not add a separate
 // stationary ray each fixed tick while the accepted step already samples.
 assert.ok(r.approach.final.ground.samples<720);
});

test('real authored analog obstruction remains solid; unsupported ledge and overheight step are not teleport permissions',async()=>{
 const wall=new T.Box3(V(-3.3,0,-7),V(-2.9,3,7)),f=await fixture({walls:[wall]});
 try{const rows=f.advance(420),last=f.sample();assert.ok(rows.every(q=>q.p[0]<-3.24));assert.ok(last.p[0]>-7&&last.p[0]<-3.24&&Math.abs(last.gap-.025)<.04)}finally{f.dispose()}
 // Explicit helper probes show that no support or an overheight step is
 // rejected before commit; successful plane support still walks correctly.
 const p=V(0,0,0),g=createSentinelGrounding(p,(o,d,n)=>{const y=o.x<.9?0:o.x<1.4?.65:null;if(y===null)return undefined;const t=o.y-y;return t>=0&&t<=n?t:undefined});
 g.settle(1/60);assert.ok(Math.abs(p.y-.025)<1e-7);assert.equal(g.candidate(1,0),null);assert.equal(g.candidate(1.8,0),null);assert.equal(p.x,0);
 const y=g.candidate(.5,0);assert.ok(y!==null);g.commit(.5,y,0);assert.equal(p.x,.5);
});

test('real Stasis freezes an actual falling hostile, resumes same gravity motion after release; actual T-path restores world',async()=>{
 const f=await fixture({spawn:V(0,0,0),player:V(6.3,0,0)});
 try{
  f.patch.deform(V(0,0,0),3.5,1.4);f.advance(9,1);
  assert.equal(f.sample().ground.state,'falling');
  f.aimMachine();f.c.selectSandboxPower(6);assert.equal(f.c.beginSandboxCast(),true);
  f.advance(12,1);const frozen=f.sample(),s0=f.c.getSandboxState();assert.equal(s0.enemyStasis,true);
  const rows=f.advance(26,1);assert.ok(rows.every(q=>Math.abs(q.p[1]-frozen.p[1])<1e-8&&Math.abs(q.ground.fallSpeed-frozen.ground.fallSpeed)<1e-8));
  assert.equal(f.c.releaseSandboxCast(),true);const resumed=f.advance(70,1),land=f.sample();
  assert.ok(resumed.some(q=>q.p[1]<frozen.p[1]-.2));assert.equal(land.ground.state,'grounded');assert.ok(land.gap<.055);assert.equal(land.ground.fallCount,1);
  assert.ok(resumed.every(q=>q.gap===null||q.gap>=-.001));
  // Real app T reset restores source terrain before combat reset. Dormant
  // machine identity remains; first ordinary hostile tick reacquires floor.
  f.patch.reset();f.c.reset();assert.equal(f.c.getSandboxState().robotId,'sable-01');assert.equal(f.c.getSandboxState().opponentEnabled,false);
  assert.equal(f.patch.stats().changed,0);assert.equal(f.c.toggleSandboxOpponent(),true);f.advance(4,1);
  const restored=f.sample();assert.ok(restored.ground.state==='grounded'&&Math.abs(restored.p[1]-.025)<.005&&restored.ground.fallCount===0);
  fs.writeFileSync('archive/sentinel-grounded-ai-stage-20261226/evidence/stasis-fall-reset-cpu.json',JSON.stringify({frozen,same:rows,resumed,land,restored},null,2));
 }finally{f.dispose()}
});

test('real ghost restraint owns its lift/fall; free-play ground helper does not snap or erase the effect',async()=>{
 const f=await fixture({spawn:V(0,0,0),player:V(5.5,0,0)});
 try{
  f.advance(2,1);f.aimMachine();f.c.selectSandboxPower(5);assert.equal(f.c.beginSandboxCast(),true);
  f.advance(43,1);assert.equal(f.c.releaseSandboxCast(),true);
  const rows=[];for(let i=0;i<270;i++){f.c.update(1/60);const a=f.sample(),s=f.c.getSandboxState();if(i%3===0)rows.push({...a,restraint:s.restraint,shadeHits:s.shadeHits})}
  const lifted=rows.filter(q=>q.restraint.mode==='surge'&&q.restraint.height>.5);
  assert.ok(lifted.length>0&&lifted.every(q=>q.ground.state==='suspended'&&q.p[1]>.5));
  const settled=rows.find(q=>q.shadeHits>0&&q.restraint.mode==='free'&&q.ground.state==='grounded');
  assert.ok(settled&&Math.abs(settled.gap-.025)<.05);assert.ok(rows.every(q=>q.gap===null||q.gap>=-.001));
  fs.writeFileSync('archive/sentinel-grounded-ai-stage-20261226/evidence/ghost-restraint-cpu.json',JSON.stringify({lifted,settled},null,2));
 }finally{f.dispose()}
});

test('real Mystic Bind lifts the same hostile over two metres; release returns to ordinary support without helper interference',async()=>{
 const f=await fixture({spawn:V(0,0,0),player:V(5.5,0,0)});
 try{
  f.advance(2,1);const id=f.c.getSandboxState().robotId;f.aimMachine();f.c.selectSandboxPower(3);assert.equal(f.c.beginSandboxCast(),true);
  const held=[];for(let i=0;i<85;i++){f.c.update(1/60);if(i%4===0){const s=f.c.getSandboxState();held.push({...f.sample(),mode:s.restraint.mode,id:s.robotId})}}
  const lifted=held.filter(q=>q.mode==='bind'&&q.p[1]>.8);
  assert.ok(lifted.length>0&&lifted.every(q=>q.id===id&&q.ground.state==='suspended'));assert.ok(Math.max(...lifted.map(q=>q.p[1]))>2);
  assert.equal(f.c.releaseSandboxCast(),true);
  const release=[];for(let i=0;i<150;i++){f.c.update(1/60);if(i%3===0){const s=f.c.getSandboxState();release.push({...f.sample(),mode:s.restraint.mode,id:s.robotId})}}
  assert.ok(release.some(q=>q.mode==='fall'&&q.p[1]>1));assert.ok(release.every(q=>q.id===id&&(q.gap===null||q.gap>=-.001)));
  const end=f.sample();assert.equal(end.ground.state,'grounded');assert.ok(end.gap<.055);
  fs.writeFileSync('archive/sentinel-grounded-ai-stage-20261226/evidence/bind-restraint-cpu.json',JSON.stringify({held,lifted,release,end},null,2));
 }finally{f.dispose()}
});
