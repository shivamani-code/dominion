import test from 'node:test';
import assert from 'node:assert/strict';
import {createBlackRelay,chooseRelayMount,atGroundPad} from '../src/mission-black-relay.ts';
const P=(x=0,y=0,z=0)=>[x,y,z];
function fixture(){
 const calls=[],mount={id:'source-42',point:P(4.34,1.395,-19.026),loose:false,sourceIntact:true};
 let blocked=false;
 const ports={mount:()=>({...mount}),ground:p=>P(p[0],.03,p[2]),deploy:(n,p)=>{calls.push(['deploy',n,p]);return blocked?undefined:P(p[0],.03,p[2])},retire:hide=>calls.push(['retire',hide])};
 const game=createBlackRelay(ports);
 let input={player:P(2.5,.03,-8.5),grounded:true,health:100,enemyHealth:100,enemyActive:true,destroyedRobot:false,robot:P(9,.03,-14),allyEnabled:false,allyAwaken:0,releasedPieces:0,burning:0,groundChanged:0};
 const update=(patch={},seconds=.12)=>{input={...input,...patch};for(let i=0;i<Math.ceil(seconds/.12);i++)game.update(Math.min(seconds,.12),input);return game.snapshot()};
 return {game,mount,calls,update,setBlocked:v=>blocked=v,input:()=>input};
}
test('objective resolution picks a stable actual matching source part, not arbitrary released pieces; pads require genuine grounded position',()=>{
 const chosen=chooseRelayMount([{id:'prop',center:P(4.34,1.395,-19.026),kind:'prop',role:'support'},{id:'wrong',center:P(4.34,1.395,-19.026),kind:'structure',role:'support'},{id:'source-273',center:P(4.36,1.41,-19.027),kind:'structure',role:'support'}]);
 assert.equal(chosen.id,'source-273');
 assert.equal(chooseRelayMount([{center:P(4.34,1.395,-19.026),kind:'structure',role:'support'}]),undefined);
 assert.equal(atGroundPad(P(1,2.5,1),P(1,0,1),true),false);assert.equal(atGroundPad(P(1,0,1),P(1,0,1),false),false);
 assert.equal(atGroundPad(P(1,.02,2),P(1,0,1),true),true);
});
test('recovery route needs actual patrol death, risen same machine, arrival of that machine and player grounded on the actual pad; response and extraction require genuine second defeat and movement',()=>{
 const f=fixture(),g=f.game;assert.equal(g.snapshot().phase,'briefing');assert.ok(g.start());
 // Stale downed model cannot auto-complete a patrol before real active opponent was observed.
 assert.equal(f.update({enemyActive:false,destroyedRobot:true,enemyHealth:0}).phase,'patrol');f.update({enemyActive:true,destroyedRobot:false,enemyHealth:100});
 assert.equal(f.update({enemyActive:true,destroyedRobot:false,enemyHealth:14,releasedPieces:3}).phase,'patrol');
 const fallen=P(8,.03,-13),relay=f.update({enemyActive:false,enemyHealth:0,destroyedRobot:true,robot:fallen,health:74});
 assert.equal(relay.phase,'relay');assert.equal(relay.defeats,1);
 const waking=f.update({allyEnabled:true,allyAwaken:.5,robot:fallen});
 const pad=waking.markers.find(m=>m.id==='uplink').point;assert.equal(waking.route,null);
 const groundPad=P(pad[0],pad[1]-.30,pad[2]);
 assert.equal(f.update({allyAwaken:1,robot:fallen,player:groundPad},.6).phase,'relay');
 assert.equal(f.update({robot:groundPad,player:groundPad,grounded:false},.7).route,'recovery');
 assert.equal(g.snapshot().phase,'relay');
 assert.equal(f.update({grounded:true},.6).phase,'response-warning');
 assert.equal(f.calls.filter(c=>c[0]==='retire').length,1);
 const response=f.update({},2.0);assert.equal(response.phase,'response');assert.equal(response.deployments,2);assert.equal(response.health,74);
 // Same fallen frame from previous encounter cannot count as the second.
 assert.equal(f.update({enemyActive:false,enemyHealth:0,destroyedRobot:true,allyEnabled:false,allyAwaken:0}).phase,'response');
 f.update({enemyActive:true,enemyHealth:100,destroyedRobot:false});const extract=f.update({enemyHealth:0,enemyActive:false,destroyedRobot:true,releasedPieces:11,groundChanged:25});
 assert.equal(extract.phase,'extract');assert.equal(extract.defeats,2);
 const exit=extract.markers.find(m=>m.id==='exit').point,exitGround=P(exit[0],exit[1]-.30,exit[2]);
 assert.equal(f.update({player:exitGround,grounded:false},1).phase,'extract');
 const completed=f.update({grounded:true},.7);assert.equal(completed.phase,'complete');assert.equal(completed.route,'recovery');assert.equal(completed.releasedPieces,11);assert.equal(completed.health,74);
 const frozen=f.update({releasedPieces:999,health:1},5);assert.equal(frozen.releasedPieces,11);assert.equal(frozen.health,74);assert.equal(frozen.elapsed,completed.elapsed);
 g.reset();assert.equal(g.snapshot().phase,'briefing');assert.equal(g.snapshot().defeats,0);
});
test('breach uses real mount detachment, repairs revoke unfinished breach; blocked response cannot be scored as deployed and mission death stays failed',()=>{
 const f=fixture();f.game.start();f.update();const falling=f.update({enemyActive:false,enemyHealth:0,destroyedRobot:true,robot:P(8,.03,-14)});
 assert.equal(falling.phase,'relay');
 const unrelated=f.update({releasedPieces:999},.4);assert.equal(unrelated.route,null);
 f.mount.loose=true;f.mount.sourceIntact=true;assert.equal(f.update({},.4).route,null); // not detached source
 f.mount.sourceIntact=false;const ready=f.update({},.4);assert.equal(ready.route,'breach');
 const pad=ready.markers.find(m=>m.id==='uplink').point;
 f.mount.loose=false;f.mount.sourceIntact=true;assert.equal(f.update({},.4).route,null);
 f.mount.loose=true;f.mount.sourceIntact=false;f.update({},.4);const padGround=P(pad[0],pad[1]-.3,pad[2]);
 const warning=f.update({player:padGround},.72);assert.equal(warning.phase,'response-warning');
 f.setBlocked(true);const blocked=f.update({},2.2);assert.equal(blocked.phase,'blocked');assert.equal(blocked.deployments,1);
 f.setBlocked(false);const deployed=f.update({},1.2);assert.equal(deployed.phase,'response');assert.equal(deployed.deployments,2);
 f.update({enemyActive:true,enemyHealth:100,destroyedRobot:false});const dead=f.update({health:0});
 assert.equal(dead.phase,'failed');assert.equal(dead.defeats,1);assert.equal(dead.health,0);assert.ok(dead.retryable);
 f.game.reset();assert.equal(f.game.snapshot().elapsed,0);assert.equal(f.game.snapshot().route,null);
});
