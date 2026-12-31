import test from 'node:test';
import assert from 'node:assert/strict';
import {createCareer,decodeCareer,newCareer,rankFor} from '../src/patrol-career.ts';
import {patrolDefaults} from '../src/patrol-config.ts';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
const key='dominion.patrol.v1';
test('first boot preserves OS motion preference and open world preset',()=>{
 const a=createCareer(memory(),true);const q=patrolDefaults(a.state.settings);
 assert.equal(a.state.settings.motion,'reduced');
 for(const k of ['traffic','world','cityDamage','freecast','pedestrians','pressure','patrol'])assert.equal(q[k],'1');
 assert.equal(q.map,'town10');assert.equal(q.physics,'cpu');assert.ok(!q.mission);
 assert.equal(q.harbour,'1','Default patrol must enable Harbour flight, camera and cloak');
});
test('only valid recorded places are counted once and settings reload',()=>{
 const disk=memory(),a=createCareer(disk);
 a.add('rescues',2);a.settings({quality:'low',pressure:false});assert.ok(a.find('station'));assert.ok(!a.find('station'));a.find('X<>');
 const b=createCareer(disk);assert.equal(b.state.stats.sites,1);assert.equal(b.state.settings.quality,'low');
 assert.equal(b.state.settings.pressure,false);assert.equal(rankFor(b.state.stats).title,'Protector');
});
test('damage to the primary save restores last good revision, a future version is never overwritten',()=>{
 const disk=memory(),a=createCareer(disk);a.add('rescues',2);a.add('repairs',1);disk.setItem(key,'{h');
 const b=createCareer(disk);assert.equal(b.mode(),'restored');assert.equal(b.state.stats.rescues,2);b.add('repairs');
 assert.equal(createCareer(disk).state.stats.repairs,1);
 disk.setItem(key,'{"version":2}');const c=createCareer(disk);c.add('rescues',9);assert.equal(c.mode(),'conflict');
 assert.equal(disk.getItem(key),'{"version":2}');
});
test('parallel tab, full disk, and no storage preserve play and avoid rolling progress back',()=>{
 const disk=memory(),a=createCareer(disk),b=createCareer(disk);a.add('rescues',6);b.add('rescues',1);
 assert.equal(b.mode(),'conflict');assert.equal(createCareer(disk).state.stats.rescues,6);
 const c=createCareer({...disk,setItem(){throw Error('full')}});c.add('rescues');assert.equal(c.mode(),'session');assert.equal(c.state.stats.rescues,7);
 assert.equal(createCareer().mode(),'session');
});
test('decoder rejects unsafe fields and impossible counter data',()=>{
 assert.equal(decodeCareer('{x'),null);assert.equal(decodeCareer('x'.repeat(40000)),null);
 const a=newCareer();a.stats.repairs=-88;a.stats.wards=1.5;a.settings.quality='ultra';a.found=['x','x',{bad:1},'<x>'];
 const b=decodeCareer(JSON.stringify(a));assert.equal(b.stats.repairs,0);assert.equal(b.stats.wards,0);
 assert.equal(b.settings.quality,'medium');assert.deepEqual(b.found,['x']);
});
