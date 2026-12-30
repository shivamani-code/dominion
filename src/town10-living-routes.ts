import expansion from './assets/town10-pedestrian-expansion.json' with {type:'json'};
import type {WalkRouteInput} from './pedestrian-sim.ts';

/** Additional phases stay on the original audited sidewalks, not invented
 * sidewalks or a copied model parade. Appending, never reindexing, preserves
 * original stable walker IDs, positions and the rescue save/state contract.
 * This Town10-only layout is validated against the authored route and moving
 * traffic in the 180-second density regression. */
const phases:ReadonlyArray<readonly number[]>=[
 [.065,.102,.16,.35,.955],         // west museum frontage
 [.025,.16,.25,.475,.78],      // east museum frontage
 [.075,.125,.25,.4,.47,.93],  // south shopping promenade
 [.04,.13,.42,.57,.915],      // eastern pedestrian circuit
];
const names=['North museum west sidewalk walk','North museum east sidewalk walk','South shopping sidewalk / actual north zebra crossing','Eastern avenue divided zebra pedestrian journey'];
export function town10LivingRoutes(input:WalkRouteInput[]):WalkRouteInput[]{
 return input.map((r,i)=>{
   // Unknown route manifests retain their original density until re-audited.
   if(r.name!==names[i]||r.count!==[3,3,5,1][i]||r.spawnPhases.length!==r.count)return r;
   const spawnPhases=[...r.spawnPhases,...phases[i]];
   return {...r,count:spawnPhases.length,spawnPhases};
 });
}

/** All additional loops were accepted with real source corridor triangle
 * capsule support/sweeps; the original 4-route roster remains untouched. */
export function town10CityWalkNetwork(input:WalkRouteInput[]):WalkRouteInput[]{
 const original=town10LivingRoutes(input);
 if(input.length!==names.length||!input.every((r,i)=>r.name===names[i]))return original;
 return [...original,...expansion as WalkRouteInput[]];
}