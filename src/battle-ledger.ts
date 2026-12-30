import type {DestructionImpact} from './impact-fx.ts';
export type BattleRelease={id:string;actor?:number;point:[number,number,number];structural:boolean;cause?:string};
export type BattleGround={center:[number,number,number];revision:number;changed:number;depth:number};
export type BattlePlayerImpact={id:string;point:[number,number,number];slot:number;kind:'impact'|'deform';affected:number};
export type BattleFrame={releases:readonly BattleRelease[];ground:readonly BattleGround[];siegeImpacts?:readonly BattlePlayerImpact[];playerImpacts?:readonly BattlePlayerImpact[]};
/** A source-release ledger, never called by a speculative effect or score. */
export function createBattleLedger(){const releases:BattleRelease[]=[];const seen=new Set<string>();const playerImpacts:BattlePlayerImpact[]=[],siegeImpacts:BattlePlayerImpact[]=[];let sequence=0;
 function notice(e:DestructionImpact){const s=e.source;if(e.kind!=='release'||!s?.id||!s.structural||![e.position.x,e.position.y,e.position.z].every(Number.isFinite)||seen.has(s.id))return false;seen.add(s.id);releases.push({id:s.id,actor:s.actor,point:[e.position.x,e.position.y,e.position.z],structural:s.structural,cause:s.cause});return true}
 function player(event:{kind:string;slot:number;point:{x:number;y:number;z:number};affected?:number}){if((event.kind!=='impact'&&event.kind!=='deform')||!(event.affected&&event.affected>0)||!Number.isFinite(event.point.x+event.point.y+event.point.z))return;playerImpacts.push({id:'player:'+(++sequence),point:[event.point.x,event.point.y,event.point.z],slot:event.slot,kind:event.kind,affected:event.affected});if(playerImpacts.length>2048)playerImpacts.shift()} 
 function siege(point:{x:number;y:number;z:number},changed:number){
   if(changed<=0||!Number.isFinite(point.x+point.y+point.z+changed))return;
   siegeImpacts.push({id:'siege:'+(++sequence),point:[point.x,point.y,point.z],slot:0,kind:'deform',affected:changed});
   if(siegeImpacts.length>128)siegeImpacts.shift();
 }
 return {notice,player,siege,reset(){seen.clear();releases.length=0;playerImpacts.length=siegeImpacts.length=0;sequence=0},frame(ground:readonly BattleGround[]):BattleFrame{return {releases,ground,playerImpacts,siegeImpacts}},count:()=>releases.length};}
