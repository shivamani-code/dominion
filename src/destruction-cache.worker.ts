import {destructionSamples} from './destruction-sound.ts';
import type {ImpactMaterial} from './impact-fx.ts';
import {enemyTypes,enemyAerial,enemyAirLoop,synthesizeEnemyCue} from './roster-samples.ts';
import {synthesizeVehicleDamage} from './vehicle-damage-sound.ts';

// The gameplay thread decides which events play, when and where. Only
// deterministic sample generation runs here. No audio context in the worker.
function send(key:string,samples:Float32Array<ArrayBuffer>){
 self.postMessage({cue:true,key,samples},{transfer:[samples.buffer]})
}

self.onmessage=({data}:MessageEvent<ImpactMaterial[]>)=>{
 for(const kind of ['disabled','impact'] as const)for(let v=0;v<3;v++)
  send(kind+':'+v,synthesizeVehicleDamage(kind,v));
 for(const kind of ['fracture','crash','settle','groan','rumble'] as const){
  for(const material of data)for(let variant=0;variant<3;variant++){
   const samples=destructionSamples(kind,material,variant);
   self.postMessage({key:kind+':'+material+':'+variant,samples},{transfer:[samples.buffer]})
  }
 }
 for(const type of ['drone','heavyDrone','gunship'] as const)send('air:'+type,enemyAirLoop(type));
 for(const kind of ['hit','defeat','crash','fire','step','arrival'] as const){
  for(const type of enemyTypes){
   if(kind==='step'&&enemyAerial(type))continue;
   for(let v=0;v<4;v++)send(type+':'+kind+':'+v,synthesizeEnemyCue(type,kind,v))
  }
 }
 self.postMessage(null)
};
