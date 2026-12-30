import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene,Vector3} from 'three';
import {createCareer,decodeCareer} from '../src/patrol-career.ts';
import {CAMPAIGN_ACTS,contactCount,encounterFor,newCampaign,ENCOUNTER_NAMES} from '../src/patrol-campaign.ts';
import {createAirspace} from '../src/patrol-interceptors.ts';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
const point=i=>{const s=CAMPAIGN_ACTS[i].site;return {x:s[0],y:s[1],z:s[2]}};
const pointOf=p=>({x:p[0],y:p[1],z:p[2]});
const waveFor=(spec,defeated=[])=>({key:spec.key,ids:spec.units.map((_,i)=>'interceptor:'+spec.key+':'+i),defeated});
const cleanBattle=()=>({releases:[],ground:CAMPAIGN_ACTS.flatMap(a=>a.objectives.filter(o=>o.kind==='road').map(o=>({center:o.point,revision:0,changed:0,depth:0})))});
const actualBattle=(act,baseline=cleanBattle(),suffix='new')=>{const a=CAMPAIGN_ACTS[act];return {playerImpacts:[...(baseline.playerImpacts??[]),...a.objectives.map((o,i)=>({id:'cast-'+act+'-'+suffix+'-'+i,point:o.point,slot:8,kind:o.kind==='road'?'deform':'impact',affected:122}))],releases:[...baseline.releases,...a.objectives.filter(o=>o.kind==='structure').flatMap(o=>Array.from({length:o.pieces+3},(_,i)=>({id:'town10:'+o.actor+':'+suffix+':'+i,actor:o.actor,point:o.point,structural:true,cause:i<o.support+1?'lost-support':'direct'})))],ground:baseline.ground.map(g=>a.objectives.some(o=>o.kind==='road'&&o.point.every((v,i)=>v===g.center[i]))?{...g,revision:g.revision+1,changed:g.changed+122,depth:.84}:g)}};
const blank=(act,extra={})=>({player:point(act),grounded:false,armor:100,paused:false,people:[],cars:[],care:{working:false,progress:0,incidents:[]},air:{pressure:true,units:[]},battle:cleanBattle(),...extra});
function fixture(){let time=0;const disk=memory(),book=createCareer(disk);return {book,disk,step(frame,n=1){for(let i=0;i<n;i++)book.campaign.step(frame,time+=120)},get r(){return book.state.campaign},take(){book.campaign.action()},arrive(battle=cleanBattle()){this.step(blank(this.r.act,{battle}));return book.campaign.encounter()},contact(wave,battle=cleanBattle(),units=[]){this.step(blank(this.r.act,{battle,air:{pressure:true,units,encounter:wave}}))}}}
test('separate opt-in campaign with authentic source landmarks, 84-contact rolling wings and independent command finale',()=>{
 const a=fixture();a.step(blank(0),30);assert.equal(a.r.stage,'idle');assert.equal(a.book.state.dispatch.chapter,0);
 const roads=JSON.parse(readFileSync('docs/qa-town10-world/rebuild-multi-district/actual-source-cpu.json','utf8')).roads;
 for(const o of CAMPAIGN_ACTS.flatMap(a=>a.objectives).filter(o=>o.kind==='road'))assert.ok(roads.some(r=>Math.hypot(r.center[0]-o.point[0],r.center[2]-o.point[2])<.05));
 assert.deepEqual(CAMPAIGN_ACTS.map(contactCount),[20,20,22,22]);
 a.take();a.step(blank(0,{player:{...point(0),y:60}}),10);assert.equal(a.r.stage,'transit');assert.ok(a.arrive());assert.equal(a.r.stage,'secure');
});
test('only exact active wave defeat IDs and REAL fresh physical changes count; old crater, cosmetic effects and global score do not',()=>{
 const a=fixture();a.take();
 const old=actualBattle(0,cleanBattle(),'old'),s=a.arrive(old),w=waveFor(s);a.book.add('interceptors',99);
 a.contact({...w,key:'ambient',defeated:w.ids},old);a.contact({...w,ids:['fake1','fake2'],defeated:['fake1','fake2']},old);assert.equal(a.r.stage,'secure');
 a.contact({...w,defeated:w.ids},old);assert.equal(a.r.stage,'secure');assert.equal(a.r.wave,1);const second=waveFor(a.book.campaign.encounter());a.contact({...second,defeated:second.ids},old);assert.equal(a.r.stage,'break');assert.equal(a.r.results.length,0);
 a.contact({...second,defeated:second.ids},{releases:[],ground:old.ground.map(g=>({...g,revision:g.revision+1,changed:g.changed,depth:.84}))});assert.equal(a.r.stage,'break');
 const enemyOnly=actualBattle(0,old,'hostile');enemyOnly.playerImpacts=old.playerImpacts;a.contact({...second,defeated:second.ids},enemyOnly);assert.equal(a.r.stage,'break');const fresh=actualBattle(0,enemyOnly,'player');a.contact({...second,defeated:second.ids},fresh);assert.equal(a.r.results.length,1);
});
test('real 3 siege + finale progression: wait actual crash, deploy next wave, count unique source/support losses and severe road crack, no civilian objective',()=>{
 const a=fixture();a.take();let prior=cleanBattle();
 for(let i=0;i<CAMPAIGN_ACTS.length;i++){
   let s=a.arrive(prior),w=waveFor(s);
   for(let j=0;j<CAMPAIGN_ACTS[i].waves.length;j++){
      s=a.book.campaign.encounter();w=waveFor(s);const d={...w,defeated:w.ids};
      a.contact(d,prior,[{id:w.ids[0],p:[0,6,0],hp:0,shooting:'',charge:0,fall:true}]);assert.equal(a.r.wave,j);assert.equal(a.r.stage,'secure');
      a.contact({...d,falling:[w.ids[0]]},prior,[]);assert.equal(a.r.wave,j);assert.equal(a.r.stage,'secure');
      a.contact(d,prior,[{id:w.ids[0],p:[0,0,0],hp:0,shooting:'',charge:0,fall:false,crash:true}]);
      if(j<CAMPAIGN_ACTS[i].waves.length-1){assert.equal(a.r.wave,j+1);assert.notEqual(s.key,a.book.campaign.encounter().key)}else{assert.equal(a.r.wave,j);assert.equal(a.r.stage,'secure');a.contact(d,prior,[])}
   }
   assert.equal(a.r.stage,'break');const fresh=actualBattle(i,prior);
   a.contact({...w,defeated:w.ids},fresh);assert.equal(a.r.results.length,i+1);const row=a.r.results[i];
   assert.equal(row.neutralized,contactCount(CAMPAIGN_ACTS[i]));assert.ok(row.score>=row.neutralized*300);
   assert.ok(row.structure>0||row.roadDepth>=.55);prior=fresh;
 }
 assert.equal(a.r.stage,'complete');assert.equal(a.r.onDuty,false);assert.equal(a.book.campaign.encounter(),undefined);assert.equal(a.r.results.reduce((n,x)=>n+x.neutralized,0),84);
 const b=createCareer(a.disk);assert.equal(b.state.campaign.stage,'complete');assert.equal(b.state.campaign.results.length,4);b.campaign.restart();assert.equal(b.state.campaign.stage,'transit');assert.equal(b.state.campaign.results.length,0);
});
test('partial wave reset/stand-down and reload restart unresolved district, preserve actual completed districts',()=>{
 const a=fixture();a.take();const s=a.arrive(),w=waveFor(s);const battle=actualBattle(0);a.contact({...w,defeated:w.ids},battle);const second=waveFor(a.book.campaign.encounter());a.contact({...second,defeated:second.ids},battle);assert.equal(a.r.results.length,1);
 const next=a.arrive(actualBattle(0));assert.equal(a.r.stage,'secure');const b=createCareer(a.disk);assert.equal(b.state.campaign.stage,'transit');assert.equal(b.state.campaign.act,1);assert.equal(b.state.campaign.results.length,1);
 a.book.campaign.action();assert.equal(a.r.onDuty,false);a.book.campaign.action();const newer=a.arrive();assert.notEqual(newer.key,next.key);a.book.campaign.resetLive();assert.equal(a.r.stage,'transit');assert.equal(a.r.results.length,1);
 const legacy=createCareer().state;delete legacy.campaign;assert.equal(decodeCareer(JSON.stringify(legacy)).campaign.stage,'idle');
});
test('real airspace exact unique contacts, armored variants and actual hit/impact pipeline; cannot respawn a cleared wave',()=>{
 const calls={down:[],fire:[],flash:[]},user=point(1);
 const c=createAirspace(new Scene(),{civilian:()=>[{id:'walker:0:1',...user,speed:1,hp:100,dx:1,dz:0}],car:()=>[{id:'traffic:1:3',...user,speed:2,hp:100,dx:0,dz:1}],visible:()=>true,clip:(p,d,n)=>{const aim=new Vector3(...CAMPAIGN_ACTS[1].bombard),v=aim.sub(p),q=v.dot(d);if(q>0&&q<=n&&v.clone().addScaledVector(d,-q).length()<.15)return q;return d.y<-.9&&p.y>=0&&p.y<=n?p.y:undefined},fire:(id,p,d,heavy)=>calls.fire.push({id,heavy,point:p.toArray(),direction:d.toArray()}),stasis:()=>false,flash:(kind)=>calls.flash.push(kind),down:id=>calls.down.push(id),pending:()=>0},true);
 try{
  const ambient=c.state().units.map(b=>b.id),r={...newCampaign(),onDuty:true,stage:'secure',act:1,attempt:2},spec=encounterFor(r);
  const expected=waveFor(spec),max=spec.capacity;assert.equal(max,7);assert.ok(c.setEncounter(spec));assert.equal(c.setEncounter(spec),false);let state=c.state();assert.deepEqual(state.encounter.ids,expected.ids);assert.ok(state.units.length<=max);assert.ok(state.units.length>0);
  const verifyActive=()=>{const st=c.state();assert.equal(st.encounter.ids.length,spec.units.length);assert.ok(st.units.filter(x=>x.hp>0).length<=max);for(const b of st.units){const i=expected.ids.indexOf(b.id);assert.ok(i>=0);assert.equal(b.maxHp,spec.units[i].hp);assert.equal(b.role,spec.units[i].role);assert.equal(b.kind,spec.units[i].kind)}return st};
  for(let j=0;j<340;j++)c.step(1/60,new Vector3(...CAMPAIGN_ACTS[1].site));assert.ok(calls.fire.length>0);assert.ok(calls.fire.some(x=>x.heavy));assert.ok(calls.fire.some(x=>!x.heavy));
  const seen=new Set();for(let round=0;round<8&&c.state().encounter.defeated.length<spec.units.length;round++){const st=verifyActive();for(const b of st.units.filter(u=>u.hp>0)){seen.add(b.id);const unit=c.units().find(u=>u.id===b.id);let hit;for(const part of unit.parts){const box=part.geometry.boundingBox;if(!box)continue;const center=box.getCenter(new Vector3()).applyMatrix4(part.matrixWorld);for(const axis of [[0,0,1],[0,0,-1],[1,0,0],[-1,0,0],[0,1,0]]){const d=new Vector3(...axis),o=center.clone().addScaledVector(d,5),q=c.raycast(o,d.clone().negate(),10);if(q?.id===b.id){hit=q;break}}if(hit)break}assert.ok(hit,b.id+' real part ray');for(let i=0;i<14;i++)c.damage({kind:'direct',strength:1,point:hit.point,targetId:b.id,sequence:'game-fixture-'+b.id+i})}for(let j=0;j<240;j++){c.step(1/60,new Vector3(170,0,160));verifyActive()}}
  state=verifyActive();assert.equal(seen.size,spec.units.length);assert.deepEqual([...state.encounter.defeated].sort(),[...expected.ids].sort());assert.equal(calls.down.length,spec.units.length);for(let i=0;i<420;i++)c.step(1/60,new Vector3(170,0,160));assert.equal(c.state().units.filter(b=>b.hp>0).length,0);assert.ok(calls.flash.includes('crash'));
  r.wave=1;const next=encounterFor(r),nextIds=waveFor(next).ids;assert.ok(c.setEncounter(next));assert.deepEqual(c.state().encounter.ids,nextIds);assert.ok(c.state().units.filter(b=>b.hp>0).length<=next.capacity);assert.ok(c.state().units.every(b=>!expected.ids.includes(b.id)));assert.equal(c.state().encounter.defeated.length,0);
  assert.ok(c.setEncounter(undefined));assert.deepEqual(c.state().units.map(b=>b.id),ambient);c.setPressure(false);c.setEncounter(next);assert.equal(c.state().pressure,true);c.setEncounter(undefined);assert.equal(c.state().pressure,false);
 }finally{c.dispose()}
});


test('recorded Museum collapse is credited after the expanded exact Museum contact groups; only player road deformation finishes siege',()=>{
 const a=fixture();a.take();const spec=a.arrive(),entry=waveFor(spec),completed={...entry,defeated:entry.ids};
 const record=JSON.parse(readFileSync('docs/qa-town10-world/rebuild-campaign-iron-siege-compiled-first-act-20261226/report.json','utf8'));
 const prior=record.states['act-1-wing-1-impact-cleared'].destruction.cityBuildings.landmark.priorRegions.find(r=>r.actor===65);
 // The previous native report establishes the actual solver counts. This
 // isolated controller fixture exercises the exact failure at those counts;
 // fixture IDs are not represented as native source IDs.
 assert.equal(prior.released,20);assert.equal(prior.causal,10);assert.equal(entry.ids.length,10);
 assert.ok(Object.entries(record.checks).filter(([k,v])=>k.includes('actual-downed-id')&&v).length>=6);
 const road=cleanBattle(),shell=CAMPAIGN_ACTS[0].objectives[0],idList=Array.from({length:prior.released},(_,i)=>({id:'fixture-native65-'+i,actor:65,point:shell.point,structural:true,cause:i<prior.causal?'lost-support':'direct'}));
 const opened={...road,releases:idList,playerImpacts:[]};
 a.contact({...entry,defeated:entry.ids.slice(0,-1)},opened);assert.equal(a.r.stage,'secure');
 a.contact(completed,opened);assert.equal(a.r.stage,'secure');assert.equal(a.r.wave,1);const second=waveFor(a.book.campaign.encounter()),finish={...second,defeated:second.ids};a.contact(finish,opened);assert.equal(a.r.stage,'break');assert.equal(a.r.results.length,0);
 const v=a.book.campaign.view();assert.equal(v.neutralized,20);assert.equal(v.objectives[0].passed,true);assert.equal(v.objectives[1].passed,false);assert.equal(v.target.label,'Blockade landing strip');
 const hostileGround={...opened,ground:opened.ground.map(g=>g.center[0]===3&&g.center[2]===-12.6?{...g,revision:1,changed:500,depth:1.03}:g)};
 a.contact(finish,hostileGround);assert.equal(a.r.stage,'break');assert.equal(a.book.campaign.view().objectives[1].passed,false);
 const playerGround={...hostileGround,playerImpacts:[{id:'ordinary-player-slot8-road',point:[3,0,-12.6],slot:8,kind:'deform',affected:86}],ground:hostileGround.ground.map(g=>g.center[0]===3&&g.center[2]===-12.6?{...g,revision:2,changed:586,depth:1.13}:g)};
 a.contact(finish,playerGround);assert.equal(a.r.results.length,1);const result=a.r.results[0];assert.equal(result.neutralized,20);assert.equal(result.structure,prior.released);assert.equal(result.causal,prior.causal);assert.ok(result.roadDepth>=.55&&result.roadChanged>=38);assert.equal(a.r.act,1);assert.equal(a.r.stage,'transit');
});



test('automatic difficulty escalation and mixed roster: six authentic classes, bounded simultaneous actors, real easy ground contacts',()=>{
 const types=CAMPAIGN_ACTS.map(a=>a.waves.flat().map(u=>u.kind)),all=new Set(types.flat());
 assert.deepEqual(CAMPAIGN_ACTS.map(a=>a.difficulty),['easy','medium','hard','extreme']);
 assert.deepEqual([...all].sort(),Object.keys(ENCOUNTER_NAMES).sort());assert.deepEqual(CAMPAIGN_ACTS.map(contactCount),[20,20,22,22]);
 assert.deepEqual(CAMPAIGN_ACTS.map((_,act)=>encounterFor({...newCampaign(),onDuty:true,stage:'secure',act})?.capacity),[6,7,8,8]);
 assert.ok(CAMPAIGN_ACTS.every(a=>a.waves.length>=2&&a.waves.every(w=>w.length>=10&&w.length<=12)));
 assert.deepEqual([...new Set(types[0])].sort(),['drone','robot','soldier']);
 assert.ok(types[1].includes('heavyDrone'));assert.ok(types[2].includes('mech'));assert.ok(types[3].includes('gunship'));
 const first=CAMPAIGN_ACTS[0].waves[0];for(const kind of ['soldier','robot'])assert.ok(first.some(u=>u.kind===kind&&u.home[1]<=.2&&Math.hypot(u.home[0]-2.5,u.home[2]+8.5)<9));
 const maxHp=CAMPAIGN_ACTS.map(a=>Math.max(...a.waves.flat().map(u=>u.hp)));assert.ok(maxHp.every((n,i)=>i===0||n>maxHp[i-1]));
});
test('mixed target labels and actual roster counts; separate real world goal stays visible while enemies live',()=>{
 const a=fixture();a.take();const spec=a.arrive(),w=waveFor(spec),b=actualBattle(0);
 const units=w.ids.slice(0,6).map((id,i)=>({id,p:i===0?[2.4,.2,-21.6]:[10+i,6,-17],aimCenter:i===0?[2.4,1.3,-21.6]:undefined,hp:spec.units[i].hp,maxHp:spec.units[i].hp,kind:spec.units[i].kind,shooting:'',charge:.4}));
 a.contact({...w,queued:w.ids.slice(6),active:w.ids.slice(0,6)},cleanBattle(),units);let view=a.book.campaign.view();assert.equal(view.difficulty,'easy');assert.equal(view.target.label,'Infantry soldier');assert.equal(view.target.position.y,1.3);assert.equal(view.worldGoal.label,'Museum siege shell');assert.deepEqual(view.roster.map(x=>[x.kind,x.remaining]),[['soldier',4],['robot',2],['drone',4]]);assert.equal(view.queued,4);assert.equal(view.activeCount,6);
 a.contact({...w,defeated:[w.ids[0]]},b,units.slice(1));view=a.book.campaign.view();assert.equal(view.roster.find(x=>x.kind==='soldier').remaining,3);assert.ok(view.objectives.every(o=>o.passed));assert.equal(a.r.stage,'secure');assert.equal(view.worldGoal,undefined);
 a.contact({...w,defeated:w.ids},b,[]);assert.equal(a.r.wave,1);const second=waveFor(a.book.campaign.encounter());a.contact({...second,defeated:second.ids},b,[]);assert.equal(a.r.act,1);assert.equal(a.book.campaign.view().difficulty,'medium');assert.equal(a.r.stage,'transit');
});
test('legitimate player deepening of an existing crater cannot softlock when changed vertex count stays the same',()=>{
 const a=fixture();a.take();const initial=cleanBattle();initial.ground=initial.ground.map(g=>g.center[0]===3&&g.center[2]===-12.6?{...g,revision:5,changed:500,depth:.78}:g);const spec=a.arrive(initial),w=waveFor(spec),physical=actualBattle(0,initial);
 physical.ground=physical.ground.map(g=>g.center[0]===3&&g.center[2]===-12.6?{...g,revision:6,changed:500,depth:1.1}:g);physical.playerImpacts=[{id:'direct-amp-deepen',point:[3,0,-12.6],slot:8,kind:'deform',affected:86}];
 a.contact({...w,defeated:w.ids},physical);const second=waveFor(a.book.campaign.encounter());a.contact({...second,defeated:second.ids},physical);assert.equal(a.r.results.length,1);assert.equal(a.r.results[0].roadChanged,86);assert.ok(a.r.results[0].roadDepth>=.55);
});
test('recorded real 30-contact run: finale accepts fresh command-wing landing-zone damage without a redundant player cast',()=>{
 const native=JSON.parse(readFileSync('docs/qa-town10-world/rebuild-mixed-roster-licensed-full-flight-route-20261226/report.json','utf8'));
 const incoming=native.states['act-4-wing-1-incoming'],cleared=native.states['act-4-wing-1-impact-cleared'],exact=cleared.patrol.air.encounter;
 assert.equal(new Set(native.nativeDefeats).size,30);
 assert.ok(exact.ids.every(id=>native.nativeDefeats.includes(id)&&exact.defeated.includes(id)));
 assert.equal(exact.ids.length,6);assert.equal(cleared.patrol.air.deaths,30);
 assert.equal(native.checks['act-4-wing-1-all-downed'],true);
 const physical=s=>({releases:[],ground:s.destruction.mutableGround.patches.map(({center,revision,changed,depth})=>({center,revision,changed,depth})),playerImpacts:[]});
 const original=physical(incoming),damaged=physical(cleared),isFinal=g=>g.center[0]===3&&g.center[2]===40;
 const before=original.ground.find(isFinal),after=damaged.ground.find(isFinal);
 assert.equal(before.revision,0);assert.equal(before.changed,0);assert.equal(after.revision,2);assert.equal(after.changed,1698);assert.ok(after.depth>=1.24);
 // The native telemetry establishes the real patch and previous 30 unique kills.
 // Exercise its exact before/after geometry in the new 84-contact controller,
 // with fixture encounter IDs for the expanded groups, not a new native run.
 const old=createCareer().state;old.campaign=structuredClone(incoming.patrol.book.campaign);const archive=decodeCareer(JSON.stringify(old));assert.equal(archive.campaign.results.length,0);assert.equal(archive.campaign.previous.length,3);assert.equal(archive.campaign.stage,'transit');
 function start(base){const a=fixture();a.take();let prior=cleanBattle();for(let i=0;i<3;i++){a.arrive(prior);const next=actualBattle(i,prior);for(let j=0;j<CAMPAIGN_ACTS[i].waves.length;j++){const w=waveFor(a.book.campaign.encounter());a.contact({...w,defeated:w.ids},next)}prior=next}assert.equal(a.r.act,3);const spec=a.arrive(base),first=waveFor(spec);a.contact({...first,defeated:first.ids},base);assert.equal(a.r.wave,1);const w=waveFor(a.book.campaign.encounter());return {a,w,done:{...w,defeated:w.ids}}}
 function advance(o,battle,w=o.done){o.a.contact(w,battle)}
 const live=start(original);advance(live,damaged,{...live.done,key:'unrelated'});assert.equal(live.a.r.results.length,3);
 advance(live,damaged,{...live.done,defeated:live.w.ids.slice(0,-1)});assert.equal(live.a.r.stage,'secure');assert.equal(live.a.book.campaign.view().objectives[0].passed,false);
 advance(live,damaged);assert.equal(live.a.r.stage,'complete');assert.equal(live.a.r.results.reduce((n,x)=>n+x.neutralized,0),84);const row=live.a.r.results[3];assert.equal(row.roadChanged,1698);assert.equal(row.roadDepth,1.24);
 const stale=start(damaged);advance(stale,damaged);assert.equal(stale.a.r.stage,'break');
 const newRevisionOnly={...damaged,ground:damaged.ground.map(g=>isFinal(g)?{...g,revision:g.revision+1}:g)};advance(stale,newRevisionOnly);assert.equal(stale.a.r.stage,'break');
 const insufficient={...damaged,ground:damaged.ground.map(g=>isFinal(g)?{...g,revision:4,depth:1.4,changed:g.changed+20}:g)};advance(stale,insufficient);assert.equal(stale.a.r.stage,'break');
 const actuallyNew={...damaged,ground:damaged.ground.map(g=>isFinal(g)?{...g,revision:5,depth:1.4,changed:g.changed+48}:g)};advance(stale,actuallyNew);assert.equal(stale.a.r.stage,'complete');assert.equal(stale.a.r.results[3].roadChanged,48);
});
