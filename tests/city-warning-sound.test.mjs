import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCityWarningSound} from '../src/city-warning-sound.ts';
function context(){
 const nodes=[],param=()=>({value:0,ramps:[],setValueAtTime(v,t){this.value=v},linearRampToValueAtTime(v,t){this.ramps.push([v,t])},exponentialRampToValueAtTime(v,t){this.ramps.push([v,t])}});
 const ctx={state:'running',currentTime:5,
 make(type){const n={type,gain:param(),pan:param(),frequency:param(),connect(to){this.to=to},disconnect(){this.disconnected=true},start(t){this.started=t},stop(t){this.stopped=t}};nodes.push(n);return n},
 createGain(){return this.make('gain')},createStereoPanner(){return this.make('pan')},createOscillator(){return this.make('osc')}};
 return {ctx,nodes};
}
test('Original road warning is bounded positional nonmusical cue with real envelope and teardown',()=>{
 const {ctx,nodes}=context(),master=ctx.createGain(),audio=createCityWarningSound(),listener={position:{x:0,y:0,z:0},right:{x:1,y:0,z:0}},
 event={point:{x:5,y:0,z:3},strength:.8,actor:'traffic:0:4'};
 assert.equal(audio.play(ctx,master,event,listener,false),false);
 assert.equal(audio.play(ctx,master,{...event,point:{x:80,y:0,z:36}},listener,true),false);
 assert.equal(audio.play(ctx,master,event,listener,true),true);assert.equal(audio.stats().active,1);
 assert.ok(audio.stats().lastPan>.4&&audio.stats().lastDuration>.18&&audio.stats().lastDuration<.28&&audio.stats().lastGain>.04);
 assert.equal(audio.play(ctx,master,event,listener,true),false);
 const o=nodes.filter(n=>n.started!==undefined);assert.equal(o.length,2);assert.ok(o.every(n=>n.stopped>=5.18&&n.stopped<5.29));
 o[1].onended();assert.equal(audio.stats().active,0);assert.ok(o.every(n=>n.disconnected));
 assert.equal(audio.play(ctx,master,event,listener,true),true);audio.stop();assert.equal(audio.stats().active,0);
 assert.ok(nodes.slice(-2).every(n=>n.disconnected));
});


