import type {BattleEvidence} from './patrol-campaign.ts';
/** An optional rescue story derived from the living Town10 simulations.
 * Never spawns an incident, changes HP, or grants rewards. Route locations
 * are on the authored north museum sidewalk, in the CARLA world frame. */
export type DispatchChapter=0|1|2|3|4;
export type DispatchRecord={
  chapter:DispatchChapter;onDuty:boolean;
  startAid:number;startStops:number;
  resolution:'none'|'aid'|'intercept'|'clear';subject:string;
};
export type DispatchStats={rescues:number;repairs:number;interceptors:number};
type Point={x:number;y:number;z:number};
type Actor=Pick<Point,'x'|'z'>&{id:string;y?:number;speed:number;hp:number};
type CareReport={kind?:string;near?:string;working:boolean;progress:number;last?:{id:string;credited:boolean;kind:string};incidents:ReadonlyArray<{id:string;kind:string;point:readonly number[];caused:boolean}>};
type AirReport={pressure:boolean;units:ReadonlyArray<{id:string;p:readonly number[];hp:number;maxHp?:number;role?:string;shooting:string;charge:number;fall?:boolean;crash?:boolean}>};
type Matrix={elements:ArrayLike<number>};
export type PatrolStoryFrame={player:Point;grounded:boolean;armor:number;paused:boolean;people:readonly Actor[];cars:readonly Actor[];care:CareReport;air:AirReport;battle?:BattleEvidence;camera?:{projectionMatrix:Matrix;matrixWorldInverse:Matrix}};
export const dispatchSite={x:2.4,y:0.1524,z:-21.6};
export const dispatchChapters=[
 {title:'A city on the line',tag:'DISTRICT DISPATCH',description:'The late shift is still on the street. Pick up the museum district call, or keep the radio silent and roam.'},
 {title:'Take the watch',tag:'01 / THE CALL',description:'“If you can hear us, meet us outside the museum.” Land on the marked north sidewalk.'},
 {title:'Hold the line',tag:'02 / STREET RESPONSE',description:'Help a stranded civilian or vehicle, or take an interceptor out of the air before it can strike again.'},
 {title:'Walk them home',tag:'03 / THE ALL-CLEAR',description:'“Don’t tell us it’s safe. Walk with us.” Stay on foot near the marked civilian or vehicle until you see them move clear.'},
 {title:'The Last Crossing',tag:'FIELD REPORT / CLOSED',description:'The city did not need a conqueror. It needed someone who stayed. The watch is yours. Free roam continues.'}
] as const;
export function newDispatch():DispatchRecord{return {chapter:0,onDuty:false,startAid:0,startStops:0,resolution:'none',subject:''}}
function integer(n:unknown){return typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<1e9?n:0}
export function decodeDispatch(raw:unknown):DispatchRecord{
 const fallback=newDispatch();if(!raw||typeof raw!=='object')return fallback;
 const r=raw as Partial<DispatchRecord>,chapter=r.chapter;
 if(typeof chapter!=='number'||![0,1,2,3,4].includes(chapter))return fallback;
 if(chapter===0)return fallback;
 return {chapter,onDuty:chapter<4&&r.onDuty===true,startAid:integer(r.startAid),startStops:integer(r.startStops),
  resolution:r.resolution==='aid'||r.resolution==='intercept'||r.resolution==='clear'?r.resolution:'none',
  subject:typeof r.subject==='string'&&/^[a-zA-Z0-9:_-]{1,64}$/.test(r.subject)?r.subject:''};
}
export type Guide={position:Point;label:string;id?:string;kind:'site'|'person'|'vehicle'|'air'};
const groundDistance=(a:Pick<Point,'x'|'z'>,b:Pick<Point,'x'|'z'>)=>Math.hypot(a.x-b.x,a.z-b.z);
const position=(p:readonly number[]):Point=>({x:p[0],y:p[1],z:p[2]});
const ok=(p:Point)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
const totalAid=(s:DispatchStats)=>s.rescues+s.repairs;
export function headingTo(p:Point,t:Point){
 const dx=t.x-p.x,dz=t.z-p.z;return ['N','NE','E','SE','S','SW','W','NW'][(Math.round(Math.atan2(dx,-dz)/(Math.PI/4))+8)%8];
}
export function screenPoint(p:Point,c:NonNullable<PatrolStoryFrame['camera']>){
 const m=c.matrixWorldInverse.elements,q=c.projectionMatrix.elements;
 const x=m[0]*p.x+m[4]*p.y+m[8]*p.z+m[12],y=m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13],z=m[2]*p.x+m[6]*p.y+m[10]*p.z+m[14];
 const w=q[3]*x+q[7]*y+q[11]*z+q[15];
 if(w<=.05)return;
 const u=(q[0]*x+q[4]*y+q[8]*z+q[12])/w*.5+.5,v=.5-(q[1]*x+q[5]*y+q[9]*z+q[13])/w*.5;
 if(!Number.isFinite(u)||!Number.isFinite(v)||u<.035||u>.965||v<.08||v>.87)return;return {u,v};
}
export function createDispatch(record:()=>DispatchRecord,stats:()=>DispatchStats,persist:()=>void){
 let target:Guide|undefined,follow='',from:Point|undefined,clearTime=0,moveTime=0,stationary=0,progress=0,timestamp:number|undefined;
 let instruction='',phase=record().chapter;
 function clearTracking(){target=undefined;follow='';from=undefined;clearTime=moveTime=stationary=progress=0;timestamp=undefined;instruction=''}
 function action(){
   const r=record();if(r.chapter===4)return false;
   if(r.chapter===0){r.chapter=1;r.startAid=totalAid(stats());r.startStops=stats().interceptors}
   r.onDuty=!r.onDuty;
   // Actions performed during a deliberately paused dispatch don't count on return.
   if(r.onDuty&&r.chapter<3){r.startAid=totalAid(stats());r.startStops=stats().interceptors}
   clearTracking();phase=r.chapter;persist();return true;
 }
 function step(f:PatrolStoryFrame,now:number){
   const r=record(),s=stats();
   if(f.paused){timestamp=undefined;return}
   const dt=timestamp===undefined?0:Math.max(0,Math.min(.35,(now-timestamp)/1000));timestamp=now;
   if(!r.onDuty||r.chapter===0||r.chapter===4||f.armor<=0){clearTracking();return}
   const advance=(n:DispatchChapter)=>{r.chapter=n;if(n===4)r.onDuty=false;clearTracking();phase=n;persist()};
   if(phase!==r.chapter){clearTracking();phase=r.chapter}
   if(r.chapter===1){
     target={position:dispatchSite,label:'Museum sidewalk',kind:'site'};instruction='Land on the north museum sidewalk.';
     if(f.grounded&&Math.abs(f.player.y-dispatchSite.y)<2.2&&groundDistance(f.player,dispatchSite)<=5.5)advance(2);
     return;
   }
   if(r.chapter===2){
     const distress=f.care.incidents.filter(i=>!i.caused&&ok(position(i.point))).sort((a,b)=>groundDistance(f.player,position(a.point))-groundDistance(f.player,position(b.point)))[0];
     const active=f.air.units.filter(i=>i.hp>0&&ok(position(i.p))).sort((a,b)=>groundDistance(f.player,position(a.p))-groundDistance(f.player,position(b.p)))[0];
     const aided=totalAid(s)>r.startAid,stopped=s.interceptors>r.startStops;
     if(aided||stopped){
       r.resolution=aided?'aid':'intercept';r.subject=aided&&f.care.last?.credited?f.care.last.id:'';advance(3);return;
     }
     if(distress){
       target={position:position(distress.point),label:distress.kind==='rescue'?'Civilian needs aid':'Disabled vehicle',id:distress.id,kind:distress.kind==='rescue'?'person':'vehicle'};
       instruction=f.care.near===distress.id?'Hold E to assist. Stay on foot until the ring fills.':'Reach the distress signal. Land and hold E nearby.';clearTime=0;
     }else if(active&&f.air.pressure){
       target={position:position(active.p),label:'Hostile interceptor',kind:'air',id:active.id};
       instruction='Intercept the aerial threat, or respond to a distress call.';clearTime=0;
     }else{
       // Already-cleared airspace is an actual alternate outcome; don't respawn a threat for drama.
       target={position:dispatchSite,kind:'site',label:'Check the street'};instruction='No active distress. Check the museum sidewalk on foot.';
       clearTime=f.grounded&&Math.abs(f.player.y-dispatchSite.y)<2.2&&groundDistance(f.player,dispatchSite)<7?clearTime+dt:0;
       if(clearTime>=2.2){r.resolution='clear';advance(3)}
     }
     return;
   }
   // Evidence of an all-clear: the SAME living actor advances along its route
   // while Doom remains nearby on the ground. No passive timed completion.
   const byId=(id:string)=>f.people.find(a=>a.id===id)??f.cars.find(a=>a.id===id);
   let actor=byId(follow);
   const maxWait=follow&&follow===r.subject?12:3.2;
   if(!actor||actor.hp<=0||stationary>maxWait){
     const survivors=[...f.people,...f.cars].filter(a=>a.hp>0&&Number.isFinite(a.x)&&Number.isFinite(a.z));
     const preferred=byId(r.subject);
     if(preferred&&preferred.hp>0&&(preferred.id!==follow||stationary<=maxWait||preferred.speed>.15)&&groundDistance(f.player,preferred)<40)actor=preferred;
     else{
       const pool=f.people.some(a=>a.speed>.18&&a.hp>0)?f.people.filter(a=>a.hp>0&&a.speed>.18):survivors;
       actor=pool.reduce<Actor|undefined>((best,a)=>!best||groundDistance(a,f.player)<groundDistance(best,f.player)?a:best,undefined);
     }
     if((actor?.id??'')!==follow||stationary>maxWait){from=undefined;moveTime=progress=stationary=0}
     follow=actor?.id??'';
   }
   if(!actor){target=undefined;instruction='Look for a living civilian or a moving vehicle.';return}
   const pt={x:actor.x,y:actor.y??0,z:actor.z},isPerson=f.people.some(a=>a.id===actor!.id);
   target={position:pt,id:actor.id,label:isPerson?'Witness / civilian':'Witness / vehicle',kind:isPerson?'person':'vehicle'};
   instruction='Stay on foot within 14 m. Leave space for them to move.';
   if(!f.grounded||Math.abs(f.player.y-pt.y)>3||groundDistance(f.player,pt)>14){from=undefined;moveTime=progress=stationary=0;return}
   if(actor.speed<=.12)stationary+=dt;else stationary=0;
   if(!from)from={...pt};
   moveTime+=dt;progress=Math.min(1,groundDistance(from,pt)/2.4);
   if(progress>=1&&moveTime>=1.1&&actor.speed>.12){r.subject=actor.id;advance(4)}
 }
 return {action,step,view:()=>({record:record(),target,instruction,progress}),resetLive:clearTracking};
}

