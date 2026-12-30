import assert from 'node:assert/strict';
import {manipulationNoise,manipulationLevels} from '../src/manipulation-sound.ts';
const wave=manipulationNoise(48000),rms=Math.sqrt(wave.reduce((a,b)=>a+b*b,0)/wave.length);
assert(wave.every(Number.isFinite)&&wave[0]===wave.at(-1)&&rms>.2&&rms<.78);
const listener={position:{x:0,y:0,z:0},right:{x:1,y:0,z:0}};
const empty=manipulationLevels({slot:3,target:[2,0,-5],load:0,count:0,progress:.1},listener);
const heavy=manipulationLevels({slot:3,target:[2,0,-5],load:40,count:30,progress:.5},listener);
const still=manipulationLevels({slot:6,target:[2,0,-5],load:0,count:30,progress:.5},listener);
assert(heavy.gain>empty.gain*3&&heavy.low<empty.low&&heavy.gain>still.gain*2&&still.grain>heavy.grain&&heavy.pan>0);
console.log(JSON.stringify({scope:'original procedural non-musical loop; numeric CPU check, not listening/render capture',rms,empty,heavy,still},null,2));

