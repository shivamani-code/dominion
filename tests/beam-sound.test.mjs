import test from 'node:test';
import assert from 'node:assert/strict';
import {beamNoiseSamples,beamSpatial} from '../src/beam-sound.ts';
test('non-musical original noise loop has a closed seam, variation, finite samples; positional attenuation and panning are directional',()=>{
 const s=beamNoiseSamples(48000),rms=Math.sqrt(s.reduce((a,b)=>a+b*b,0)/s.length);
 assert.ok(s.every(Number.isFinite));assert.equal(s[0],s.at(-1));assert.ok(rms>.18&&rms<.8);
 const listener={position:{x:0,y:0,z:0},right:{x:1,y:0,z:0}},near=beamSpatial({x:2,y:0,z:-3},listener,13),far=beamSpatial({x:10,y:0,z:-60},listener,13),left=beamSpatial({x:-2,y:0,z:-3},listener,13);
 assert.ok(near.gain>.85&&far.gain<.06);assert.ok(near.pan>.3&&left.pan<-.3);
});
