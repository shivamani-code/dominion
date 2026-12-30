/** BLACK RELAY is an opt-in encounter, not a new physics system.
 * All progress is derived from real actor/part state. The existing sandbox
 * world and power state are preserved between encounters. */
export type MissionPoint=readonly [number,number,number];
export type MissionPhase='briefing'|'patrol'|'relay'|'response-warning'|'response'|'extract'|'complete'|'failed'|'blocked';
export type MissionRoute='recovery'|'breach';
export type RelayMount={id:string;point:MissionPoint;loose:boolean;sourceIntact:boolean};
type TargetCandidate={id?:string;center:readonly number[];kind?:string;role?:string;loose?:boolean;sourceIntact?:boolean};
export type MissionInput={
 player:MissionPoint;grounded:boolean;health:number;enemyHealth:number;enemyActive:boolean;destroyedRobot:boolean;
 robot:MissionPoint;allyEnabled:boolean;allyAwaken:number;releasedPieces:number;burning:number;groundChanged:number;
};
export type MissionPorts={
 mount:()=>RelayMount|undefined;
 ground:(at:MissionPoint)=>MissionPoint|undefined;
 deploy:(encounter:1|2,at:MissionPoint)=>MissionPoint|undefined;
 retire:(hide:boolean)=>void;
};
type Marker={id:string;label:string;point:MissionPoint;kind:'hostile'|'recovery'|'breach'|'waypoint'};
type MissionStats={elapsed:number;defeats:number;route:MissionRoute|null;releasedPieces:number;burning:number;groundChanged:number;health:number};
export type MissionView=MissionStats&{phase:MissionPhase;step:number;title:string;description:string;hint:string;markers:Marker[];startable:boolean;retryable:boolean;routeReady:boolean;deployments:number;mountId:string|null;failure:string|null};
const MOUNT:MissionPoint=[4.34,1.395,-19.026],PATROL:MissionPoint=[9,0,-14],RESPONSE:MissionPoint=[-13,0,-13];
const pads:MissionPoint[]=[[5,0,-14],[1,0,-14],[11,0,-14],[-2,0,-14]];
const exits:MissionPoint[]=[[-27,0,-13],[-24,0,-16],[-20,0,-12]];
const horizontal=(a:readonly number[],b:readonly number[])=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const distance=(a:readonly number[],b:readonly number[])=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const point=(a:readonly number[]):MissionPoint=>[a[0],a[1],a[2]];
const raised=(p:MissionPoint,y:number):MissionPoint=>[p[0],p[1]+y,p[2]];
const finite=(p:readonly number[])=>p.length===3&&p.every(Number.isFinite);
export function chooseRelayMount(candidates:readonly TargetCandidate[]):RelayMount|undefined{
 // Same actual original Town10 support used by the precision/area QA; do
 // not substitute a similar nearby object or a fake "hits" counter.
 const target=candidates.find(p=>p.id==='source-273'&&p.kind==='structure'&&!!p.role&&finite(p.center)&&distance(p.center,MOUNT)<.22);
 return target?{id:target.id!,point:point(target.center),loose:!!target.loose,sourceIntact:target.sourceIntact!==false}:undefined;
}
export function atGroundPad(p:MissionPoint,pad:MissionPoint,grounded:boolean,radius=2.7){
 return grounded&&horizontal(p,pad)<=radius&&Math.abs(p[1]-pad[1])<=1.15;
}
export function createBlackRelay(ports:MissionPorts){
 let phase:MissionPhase='briefing',elapsed=0,defeats=0,deployments=0,phaseTime=0,route:MissionRoute|null=null,routeReady=false;
 let exit:MissionPoint|undefined,pad:MissionPoint|undefined,fallen:MissionPoint|undefined;
 let last:MissionInput|undefined,mount:RelayMount|undefined,mountClock=0,arrival=0,failure:string|null=null,blockedStart=false,encounterObserved=false;
 function reset(){
   phase='briefing';elapsed=defeats=deployments=phaseTime=0;route=null;routeReady=false;exit=pad=fallen=undefined;last=undefined;mount=ports.mount();mountClock=arrival=0;failure=null;blockedStart=false;encounterObserved=false;
 }
 function start(){
   if(phase!=='briefing'&&phase!=='failed'&&phase!=='complete'&&!(phase==='blocked'&&blockedStart))return false;
   reset();exit=exits.map(p=>ports.ground(p)).find((p):p is MissionPoint=>!!p);
   const spawn=exit?ports.deploy(1,PATROL):undefined;
   if(!exit||!spawn){phase='blocked';blockedStart=true;failure=!exit?'No safe extraction surface was found.':'No safe patrol deployment point was found.';ports.retire(true);return false}
   phase='patrol';deployments=1;return true;
 }
 function enterRelay(){
   if(!last)return;
   fallen=point(last.robot);mount=ports.mount();mountClock=.3;
   // Do not award recovery just because a fallen unit happened to lie on
   // the pad. Select an actual safe waypoint away from its defeat position.
   const sorted=[...pads].sort((a,b)=>horizontal(a,fallen!)-horizontal(b,fallen!));
   pad=sorted.filter(p=>horizontal(p,fallen!)>=3.1).map(p=>ports.ground(p)).find((p):p is MissionPoint=>!!p);
   if(!pad)pad=sorted.map(p=>ports.ground(p)).find((p):p is MissionPoint=>!!p);
   if(!pad){phase='failed';failure='No accessible uplink pad remains. Reset the district to retry.';ports.retire(false);return}
   phase='relay';phaseTime=arrival=0;
 }
 function defeatObserved(s:MissionInput){return !s.enemyActive&&s.destroyedRobot&&s.enemyHealth<=.001}
 function fail(reason:string){phase='failed';failure=reason;ports.retire(false)}
 function update(dt:number,s:MissionInput){
   if(phase==='complete'||phase==='failed')return;
   last=s;const d=Math.max(0,Math.min(.12,Number.isFinite(dt)?dt:0));
   if(phase==='briefing'||(phase==='blocked'&&blockedStart)||d===0)return;
   elapsed+=d;phaseTime+=d;
   if(s.health<=.001){fail('Armor integrity failed. Retry the encounter to restore the district.');return}
   if(phase==='patrol'){
     if(s.enemyActive&&s.enemyHealth>0)encounterObserved=true;
     if(encounterObserved&&defeatObserved(s)){defeats=1;enterRelay()}
     return;
   }
   if(phase==='relay'){
     mountClock+=d;
     if(mountClock>=.22){mountClock=0;mount=ports.mount();}
     const released=!!mount?.loose&&!mount.sourceIntact;
     const recovered=!!pad&&!!fallen&&s.allyEnabled&&s.allyAwaken>=.999&&horizontal(s.robot,fallen)>1.05&&horizontal(s.robot,pad)<3.1&&Math.abs(s.robot[1]-pad[1])<1.5;
     // A player may change approach before reaching the uplink. Local
     // restoration of an unclaimed mount revokes unfinished sabotage.
     route=recovered?'recovery':released?'breach':null;routeReady=!!route;
     if(routeReady&&pad&&atGroundPad(s.player,pad,s.grounded))arrival+=d;else arrival=0;
     if(arrival>=.45){phase='response-warning';phaseTime=0;arrival=0;ports.retire(true);}
     return;
   }
   if(phase==='response-warning'||phase==='blocked'){
     if(phaseTime<1.8)return;
     const spawn=ports.deploy(2,RESPONSE);
     if(!spawn){phase='blocked';phaseTime=1.0;failure='Response unit is awaiting a clear street approach.';return}
     deployments=2;phase='response';phaseTime=0;failure=null;encounterObserved=false;return;
   }
   if(phase==='response'){
     if(s.enemyActive&&s.enemyHealth>0)encounterObserved=true;
     if(encounterObserved&&defeatObserved(s)){
       defeats=2;phase='extract';phaseTime=arrival=0;ports.retire(false);
       const e=exit&&ports.ground(exit);exit=e??exits.map(p=>ports.ground(p)).find((p):p is MissionPoint=>!!p);
       if(!exit)fail('Extraction is blocked by the changed terrain. Retry the district.');
     }
     return;
   }
   if(phase==='extract'){
     if(exit&&atGroundPad(s.player,exit,s.grounded,3.1))arrival+=d;else arrival=0;
     if(arrival>=.55){phase='complete';routeReady=true;ports.retire(false)}
   }
 }
 function snapshot():MissionView{
   const markers:Marker[]=[];let title='',description='',hint='',step=1;
   if(phase==='briefing'){title='BLACK RELAY';description='A hostile Sentinel has locked the district relay. Take control, contain the arriving response unit and return to the extraction zone.';hint='Two real encounters. Choose recovery or a physical breach. Your health, reserve and city damage persist.'}
   else if(phase==='patrol'){title='01 / Neutralise patrol';description='Defeat the hostile Sentinel using any of the eleven powers.';hint='Use cover, barrier, absorption and movement. The machine telegraphs each attack.';if(last)markers.push({id:'patrol',label:'PATROL',kind:'hostile',point:raised(last.robot,2.4)})}
   else if(phase==='relay'){
     step=2;title='02 / Take the relay';description=routeReady?route==='recovery'?'Recovered Sentinel has reached the uplink.':'The original relay mount is physically detached.':last?.allyEnabled?'Guide the recovered Sentinel onto the uplink pad, or breach the relay mount.':'Choose: reactivate the fallen Sentinel or physically break the marked mount.';
     hint=routeReady?'Reach the uplink pad on foot and hold position.':last?.allyEnabled?'Aim at the marked ground pad, hold 7 then release; the recovered machine must actually move there.':'RECOVERY: aim at the fallen unit and hold 7. BREACH: detach the marked original support using any power.';
     if(!routeReady&&!last?.allyEnabled&&last)markers.push({id:'recover',label:'7 / RECOVER',kind:'recovery',point:raised(last.robot,1.35)});
     if(!routeReady&&mount)markers.push({id:'mount',label:'BREACH MOUNT',kind:'breach',point:raised(mount.point,.40)});
     if(pad&&(routeReady||last?.allyEnabled))markers.push({id:'uplink',label:routeReady?'TAKE UPLINK':'7 / GUIDE HERE',kind:'waypoint',point:raised(pad,.30)});
   }else if(phase==='response-warning'||(phase==='blocked'&&!blockedStart)){
     step=3;title='03 / Incoming response';description=phase==='blocked'?(failure??'Response approach obstructed.'):'Relay secured. A second hostile Sentinel is approaching from the west avenue.';hint='Retained energy, health and world damage carry over. Watch for the new signal.';markers.push({id:'approach',label:'WEST APPROACH',kind:'hostile',point:raised(RESPONSE,1.4)});
   }else if(phase==='response'){step=3;title='03 / Contain response';description='Disable the faster response unit. Its real windup and attack cooldown still govern damage.';hint='Reuse the damaged district and earned reserve.';if(last)markers.push({id:'response',label:'RESPONSE UNIT',kind:'hostile',point:raised(last.robot,2.4)})}
   else if(phase==='extract'){step=4;title='04 / Extraction';description='Both hostiles are neutralised. Reach the marked street extraction point.';hint='Land inside the marker and remain there briefly. You may repair local damage before leaving.';if(exit)markers.push({id:'exit',label:'EXTRACTION',kind:'waypoint',point:raised(exit,.30)})}
   else if(phase==='complete'){step=4;title='RELAY SECURED';description=route==='recovery'?'Controlled recovery. Both hostiles contained and extraction completed.':'Physical breach. Both hostiles contained and extraction completed.';hint='Retry to try the other approach, or return to the free sandbox.'}
   else if(phase==='failed'){title='MISSION FAILED';description=failure??'The encounter failed.';hint='Retry resets actors, terrain and the district.'}
   else{title='DEPLOYMENT BLOCKED';description=failure??'No safe approach.';hint='Reset and try again, or return to the free sandbox.'}
   return {phase,step,title,description,hint,markers,startable:phase==='briefing',retryable:phase==='complete'||phase==='failed'||phase==='blocked'&&blockedStart,elapsed,defeats,deployments,route,routeReady,mountId:mount?.id??null,failure,
     releasedPieces:last?.releasedPieces??0,burning:last?.burning??0,groundChanged:last?.groundChanged??0,health:last?.health??100};
 }
 reset();
 return {start,update,reset,snapshot,active:()=>phase!=='briefing'&&phase!=='complete'&&phase!=='failed'&&!(phase==='blocked'&&blockedStart)};
}
