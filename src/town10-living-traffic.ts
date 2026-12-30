import type {TrafficRouteInput} from './traffic-sim.ts';
/** Add physically spaced cars between the original stable spawn arcs. Original
 * 26 identities, initial arcs, speed, source mesh/collision remain exact. */
const roster=[['North boulevard circuit',9,[.108,.663,.89]],['Central waterfront circuit',9,[.135,.255,.58]],['Outer arterial return circuit',8,[.135,.386,.51]]] as const;
export function town10CityTrafficRoutes(input:TrafficRouteInput[]):TrafficRouteInput[]{
 return input.map((r,i)=>roster[i]?.[0]===r.name&&roster[i][1]===r.count?{...r,extraPhases:roster[i][2]}:r);
}
