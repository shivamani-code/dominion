
import type {PatrolStoryFrame,Guide} from './patrol-story.ts';
/** Original interactive destruction campaign. Every completion comes from
 * current encounter IDs AND real solver release/road deformation evidence. */
export type EncounterRole='scout'|'blockader'|'guardian';

export type EncounterClass='soldier'|'robot'|'mech'|'tank'|'drone'|'heavyDrone'|'gunship';
export type EncounterDifficulty='easy'|'medium'|'hard'|'extreme';
export const ENCOUNTER_NAMES:Readonly<Record<EncounterClass,string>>={
 soldier:'Infantry soldier',robot:'Ground assault robot',mech:'Siege mech',tank:'Basilisk siege tank',drone:'Interceptor drone',heavyDrone:'Heavy assault drone',gunship:'The Regent · Command aircraft'
};
export const encounterName=(kind:EncounterClass|undefined)=>ENCOUNTER_NAMES[kind??'drone'];
export const ENCOUNTER_SHORT:Readonly<Record<EncounterClass,string>>={soldier:'Infantry',robot:'Robot',mech:'Mech',tank:'Basilisk',drone:'Drone',heavyDrone:'Heavy drone',gunship:'Gunship'};

type Vec=[number,number,number];
export type EncounterUnit={home:Vec;hp:number;delay:number;role:EncounterRole;agility:number;charge:number;kind?:EncounterClass};
export type EncounterSpec={key:string;units:readonly EncounterUnit[];bombard?:Vec;road?:Vec;capacity?:number};
export type EncounterReport={key:string;ids:readonly string[];defeated:readonly string[];queued?:readonly string[];active?:readonly string[];unplaced?:readonly string[];falling?:readonly string[];crashing?:readonly string[]};
export const assignedEnemy=(spec:EncounterSpec|undefined,id:string)=>spec?.units.find((_,i)=>id==='interceptor:'+spec.key+':'+i);
export type BattleEvidence={releases:readonly {id:string;actor?:number;point:Vec;structural:boolean;cause?:string}[];ground:readonly {center:Vec;revision:number;changed:number;depth:number}[];siegeImpacts?:readonly {id:string;point:Vec;slot:number;kind:'impact'|'deform';affected:number}[];playerImpacts?:readonly {id:string;point:Vec;slot:number;kind:'impact'|'deform';affected:number}[]};
type Point={x:number;y:number;z:number};
type Stage='idle'|'transit'|'secure'|'break'|'complete';
type Objective={kind:'road';point:Vec;depth:number;changed:number;label:string}|{kind:'structure';point:Vec;actor:number;pieces:number;support:number;label:string};
type Service={collateral:number;recoveries:number};
type ActResult=Service&{district:string;neutralized:number;structure:number;causal:number;roadDepth:number;roadChanged:number;score:number};
export type CampaignRecord={stage:Stage;onDuty:boolean;act:number;wave:number;attempt:number;results:ActResult[];previous?:readonly {district:string;neutralized:number;score:number}[]};
const pos=(p:readonly number[]):Point=>({x:p[0],y:p[1],z:p[2]});
const dist=(a:Pick<Point,'x'|'z'>,b:Pick<Point,'x'|'z'>)=>Math.hypot(a.x-b.x,a.z-b.z);
const finite=(p:Point)=>[p.x,p.y,p.z].every(Number.isFinite);
export const CAMPAIGN_TITLE='The Iron Covenant';
const combatant=(kind:EncounterClass,home:Vec,hp:number,delay:number,role:EncounterRole,agility=1,charge=1):EncounterUnit=>({kind,home,hp,delay,role,agility,charge});
const road=(point:Vec,label:string):Objective=>({kind:'road',point,label,depth:.55,changed:38});
const shell=(point:Vec,actor:number,label:string,pieces=8,support=2):Objective=>({kind:'structure',point,actor,label,pieces,support});
// Real imported world coordinates. Road targets were solver-audited patch
// centers, shell targets were source-mesh raycast/causal-collapse witnesses.

export const CAMPAIGN_ACTS=[
 {id:'museum',number:'I',difficulty:'easy' as const,name:'The Iron Barricade',district:'Museum district',site:[2.4,.1524,-21.6] as Vec,range:38,
  signal:'The Regent’s forces have sealed the avenue. Protect the crowds. Hold G toward incoming fire, then strike as the machines recover.',
  secure:'Break both mixed assault groups. Reinforcements enter as enemy positions open. Deny the museum blockade and landing strip.',
  resolved:'The infantry blockade has fallen. Heavy assault drones and armored reinforcements are moving east.',
  objectives:[shell([1.121972,10.706929,-33.754734],65,'Museum siege shell',12,4),road([3,0,-12.6],'Blockade landing strip')],
  bombard:[1.121972,10.706929,-33.754734] as Vec,
  waves:[[
   combatant('soldier',[-.6,.2,-12.6],54,.28,'scout',1.1,.98),
   combatant('robot',[5.4,.2,-14],96,.40,'guardian',1.14,.95),
   combatant('drone',[2.4,8,-21.6],105,.35,'blockader',1.2,.90),
   combatant('drone',[-1.8,5.5,-16.3],95,.52,'scout',1.13,.92),
   combatant('soldier',[8.1,.2,-11.5],60,.74,'scout',1.1,.95),
   combatant('drone',[10.373,7.8,-11.5],115,1.0,'guardian',1.2,.9),
   combatant('soldier',[-8.597,.2,-1.7],57,.65,'scout',1.12,.94),
   combatant('robot',[4.394,.2,-1.7],104,.85,'guardian',1.12,.94),
   combatant('drone',[13.575,9,-1.7],108,.9,'blockader',1.18,.93),
   combatant('soldier',[18.77,.2,-1.7],63,.8,'scout',1.15,.92)
  ],[
   combatant('soldier',[-4.981,.2,-11.5],61,.32,'scout',1.16,.94),
   combatant('robot',[9.186,.2,-1.7],109,.45,'guardian',1.17,.91),
   combatant('drone',[2.4,8,-21.6],110,.4,'blockader',1.2,.90),
   combatant('soldier',[13.978,.2,-1.7],65,.55,'scout',1.15,.92),
   combatant('drone',[-8.597,9,-1.7],116,.6,'guardian',1.20,.9),
   combatant('robot',[-9.981,.2,-1.7],112,.75,'guardian',1.16,.92),
   combatant('soldier',[23.562,.2,-1.7],65,.8,'scout',1.18,.9),
   combatant('drone',[18.77,11,-1.7],120,.8,'guardian',1.2,.9),
   combatant('robot',[16.71,.2,-11.5],118,.9,'guardian',1.17,.89),
   combatant('drone',[-13.575,8,-1.7],122,1,'scout',1.22,.91)
  ]]},
 {id:'east',number:'II',difficulty:'medium' as const,name:'Siege of the East',district:'East avenue stronghold',site:[64.8,0,-3.49] as Vec,range:51,
  signal:'A Basilisk is advancing on the eastern crossing. Clear its strike zone and hit the hot vents behind its armor.',
  secure:'Defeat the armored ground squads and both aerial wings, verify the fall of the fortified shell, and fracture the eastern reinforcement strip.',
  resolved:'Eastern machines fall. A massive siege mech and fresh assault drones are assembling at the western boulevard.',
  objectives:[shell([64.9046246,4.35827584,21.166398],53,'East stronghold / lower support'),road([44,0,-13],'Eastern reinforcement strip')],
  bombard:[64.9046246,4.35827584,21.166398] as Vec,
  waves:[
   [combatant('soldier',[61.897,.2,-1.7],66,.4,'scout',1.2,.9),
    combatant('robot',[66.689,.2,-1.7],118,.55,'guardian',1.16,.88),
    combatant('drone',[61.915,6.3,-11.5],115,.5,'blockader',1.15,.94),
    combatant('heavyDrone',[74.624,11,0.274],172,.8,'guardian',1.16,.82),
    combatant('soldier',[52.313,.2,-1.7],72,.6,'scout',1.16,.9),
    combatant('drone',[54.5,8,-11.5],124,.7,'scout',1.23,.9),
    combatant('tank',[56.1,.2,-12.25],196,.95,'blockader',1,.93),
    combatant('heavyDrone',[78,13,10.02],180,.9,'guardian',1.17,.82),
    combatant('soldier',[71.449,.2,-1.359],76,.85,'scout',1.2,.88),
    combatant('drone',[47.521,9,-1.7],131,1,'blockader',1.2,.85)],
   [combatant('soldier',[71.449,.2,-1.359],78,.35,'scout',1.2,.88),
    combatant('robot',[54.5,.2,-11.5],142,.55,'guardian',1.2,.84),
    combatant('drone',[66.71,10,-11.5],133,.5,'blockader',1.25,.83),
    combatant('heavyDrone',[78,14.5,14.812],198,.9,'guardian',1.22,.76),
    combatant('soldier',[61.897,.2,-1.7],81,.65,'scout',1.23,.87),
    combatant('drone',[74.624,10,.274],138,.7,'scout',1.26,.84),
    combatant('robot',[47.521,.2,-1.7],150,.85,'guardian',1.22,.82),
    combatant('heavyDrone',[78,12,19.604],205,.88,'guardian',1.22,.77),
    combatant('soldier',[66.689,.2,-1.7],82,.8,'scout',1.24,.85),
    combatant('drone',[52.313,11,-1.7],142,1,'blockader',1.25,.82)]
  ]},
 {id:'boulevard',number:'III',difficulty:'hard' as const,name:'The Western Collapse',district:'West shopping boulevard',site:[-24,.1524,8.611] as Vec,range:52,
  signal:'Siege mechs are advancing into the shopping district. Take flight above their shockwaves. Watch the rooftops for drones.',
  secure:'Bring down the giant siege mechs and their mixed escort, collapse the hostile foothold and scar the escape route.',
  resolved:'The western siege mechs have fallen. The last command aircraft and its armored escort are making a final stand at the waterfront.',
  objectives:[shell([-22.2539,1.5923,11.015],25,'Western command shell',10,3),road([-44,0,-13],'Western reinforcement strip')],
  bombard:[-22.2539,1.5923,11.015] as Vec,
  waves:[
   [combatant('soldier',[-18.18,.2,-1.7],78,.38,'scout',1.25,.85),
    combatant('robot',[-24.338,.2,-11.5],148,.52,'guardian',1.22,.82),
    combatant('mech',[-32,.2,-1.7],242,.72,'guardian',.85,.76),
    combatant('drone',[-13.575,7.2,-1.7],138,.65,'blockader',1.25,.85),
    combatant('heavyDrone',[-35,10,-11.5],204,.90,'guardian',1.25,.76),
    combatant('soldier',[-41.17,.2,-11.5],80,.64,'scout',1.27,.83),
    combatant('robot',[-43.524,.2,-1.7],158,.75,'guardian',1.23,.81),
    combatant('drone',[-8.597,11,-1.7],144,.8,'scout',1.27,.82),
    combatant('heavyDrone',[-47.521,14,-1.7],216,.95,'guardian',1.26,.76),
    combatant('soldier',[-29.132,.2,-11.5],85,.8,'scout',1.29,.82),
    combatant('tank',[-38.732,.2,-11.5],234,.95,'blockader',.94,.85)],
   [combatant('robot',[-29.132,.2,-11.5],165,.38,'guardian',1.25,.78),
    combatant('soldier',[-13.575,.2,-1.7],82,.58,'scout',1.3,.82),
    combatant('mech',[-38,.2,-1.7],285,.7,'guardian',.9,.70),
    combatant('heavyDrone',[-41.17,10,-11.5],225,.9,'blockader',1.28,.76),
    combatant('drone',[-5,12,-1.7],155,1.05,'guardian',1.4,.78),
    combatant('soldier',[-47.521,.2,-1.7],87,.66,'scout',1.3,.8),
    combatant('robot',[-34.0,.2,-1.7],171,.74,'guardian',1.26,.79),
    combatant('drone',[-18.18,10,-1.7],162,.75,'blockader',1.38,.8),
    combatant('heavyDrone',[-52.313,13,-1.7],231,.9,'guardian',1.29,.75),
    combatant('soldier',[-24.356,.2,-1.7],91,.88,'scout',1.3,.80),
    combatant('tank',[-48.316,.2,-11.5],262,1,'blockader',1.02,.81)]
  ]},
 {id:'waterfront',number:'IV',difficulty:'extreme' as const,name:'The Last Command',district:'Waterfront finale',site:[3,0,40] as Vec,range:50,
  signal:'The Regent commands the waterfront from the air. Break through the column and strike when the carrier opens its core.',
  secure:'Dodge the Regent’s marked strike. Assault its exposed core and shatter the landing zone.',
  resolved:'The Regent has fallen. The city is yours to protect.',
  objectives:[road([3,0,40],'Final command landing zone')],
  bombard:[3,0,40] as Vec,
  waves:[[
   combatant('soldier',[-18.18,.2,37.5],88,.4,'scout',1.32,.80),
   combatant('robot',[15.362,.2,37.5],175,.52,'guardian',1.29,.79),
   combatant('mech',[-8.597,.2,37.5],318,.66,'guardian',.93,.69),
   combatant('drone',[5.779,13,37.5],148,.61,'scout',1.42,.8),
   combatant('heavyDrone',[20.154,15.4,37.5],236,.8,'blockader',1.29,.72),
   combatant('soldier',[24.947,.2,37.5],92,.85,'scout',1.35,.78),
   combatant('robot',[-13.388,.2,37.5],185,.8,'guardian',1.32,.76),
   combatant('drone',[-22.972,14,37.5],163,.85,'blockader',1.44,.78),
   combatant('heavyDrone',[29.738,14,37.5],252,.95,'guardian',1.32,.69),
   combatant('soldier',[20.155,.2,37.5],94,.75,'scout',1.35,.77),
   combatant('tank',[34.53,.2,37.5],278,.96,'blockader',1.04,.75)
  ],[
   combatant('soldier',[-3.805,.2,37.5],90,.4,'scout',1.35,.78),
   combatant('robot',[10.57,.2,37.5],184,.55,'guardian',1.3,.75),
   combatant('mech',[.987,.2,37.5],340,.72,'guardian',.95,.67),
   combatant('drone',[-8.597,13.5,37.5],150,.85,'scout',1.45,.78),
   combatant('heavyDrone',[14.166,15.4,37.5],245,.8,'blockader',1.30,.70),
   combatant('tank',[31.26,.2,37.5],285,.91,'blockader',1.07,.79),
   combatant('robot',[-18.18,.2,37.5],205,.85,'guardian',1.34,.72),
   combatant('drone',[20.155,12.5,37.5],170,.96,'scout',1.45,.75),
   combatant('heavyDrone',[-22.972,15,37.5],260,.95,'blockader',1.35,.68),
   combatant('mech',[24.947,.2,37.5],360,.95,'guardian',.97,.65),
   combatant('gunship',[3,18.5,40],680,1.15,'guardian',1.16,.74)
  ]]}
] as const;
export const contactCount=(act:typeof CAMPAIGN_ACTS[number])=>act.waves.reduce((a,w)=>a+w.length,0);
const integer=(v:unknown,limit=1e9)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<limit?v:0;
const num=(x:unknown,max:number)=>typeof x==='number'&&Number.isFinite(x)&&x>=0?Math.min(max,x):0;
const stages=['idle','transit','secure','break','complete','relief','escort'];
export function serviceRank(rows:readonly Service[]){
 const losses=rows.reduce((n,r)=>n+r.collateral,0),breaches=rows.reduce((n,r)=>n+r.recoveries,0);
 return {losses,breaches,rank:!losses&&breaches<3?'CITY PROTECTOR':losses<=4&&breaches<9?'IRON SOVEREIGN':'SIEGEBREAKER'};
}
function scoreOf(result:Omit<ActResult,'score'>){return Math.round(result.neutralized*300+result.structure*28+result.causal*64+Math.min(800,result.roadChanged)+result.roadDepth*175)}
export function newCampaign():CampaignRecord{return {stage:'idle',onDuty:false,act:0,wave:0,attempt:0,results:[]}}
export function decodeCampaign(value:unknown):CampaignRecord{
 const r=newCampaign();if(!value||typeof value!=='object')return r;
 const raw=value as Partial<CampaignRecord>;if(!stages.includes(raw.stage??''))return r;
 if(Array.isArray(raw.previous))r.previous=raw.previous.slice(0,12).filter(x=>x&&typeof x.district==='string'&&Number.isFinite(x.neutralized)&&Number.isFinite(x.score));
 if(Array.isArray(raw.results)){
   for(let i=0;i<Math.min(CAMPAIGN_ACTS.length,raw.results.length);i++){
    const x=raw.results[i],a=CAMPAIGN_ACTS[i];if(!x||x.district!==a.id||x.neutralized!==contactCount(a)||!Number.isFinite(x.structure)||!Number.isFinite(x.roadDepth)){r.previous=[...(r.previous??[]),...raw.results.slice(i).filter(v=>v&&typeof v.district==='string'&&Number.isFinite(v.neutralized)&&Number.isFinite(v.score)).map(v=>({district:v.district,neutralized:v.neutralized,score:v.score}))].slice(0,12);break}
    const row={collateral:integer(x.collateral),recoveries:integer(x.recoveries),district:a.id,neutralized:contactCount(a),structure:integer(x.structure),causal:integer(x.causal),roadDepth:num(x.roadDepth,6),roadChanged:integer(x.roadChanged)};
    // Entire completed act persisted; live combat never resumes from stale ids.
    if(a.objectives.some(o=>o.kind==='road'?(row.roadDepth<o.depth||row.roadChanged<o.changed):(row.structure<o.pieces||row.causal<o.support)))break;
    r.results.push({...row,score:scoreOf(row)});
   }
 }
 r.act=Math.min(CAMPAIGN_ACTS.length-1,r.results.length);r.attempt=integer(raw.attempt);
 r.stage=r.results.length===CAMPAIGN_ACTS.length?'complete':raw.stage==='idle'&&!r.results.length?'idle':'transit';
 r.onDuty=r.stage!=='idle'&&r.stage!=='complete'&&raw.onDuty===true;return r;
}
export function encounterFor(r:CampaignRecord):EncounterSpec|undefined{
 if(!r.onDuty||!['secure','break'].includes(r.stage))return;
 const act=CAMPAIGN_ACTS[r.act];return {key:'c'+(r.act+1)+'-a'+r.attempt+'-w'+(r.wave+1),units:act.waves[Math.min(r.wave,act.waves.length-1)],bombard:act.bombard,road:act.objectives.find(o=>o.kind==='road')?.point,capacity:[6,7,8,8][r.act]};
}
export type CampaignFrame=Omit<PatrolStoryFrame,'air'>&{air:Omit<PatrolStoryFrame['air'],'units'>&{encounter?:EncounterReport|null;units:ReadonlyArray<PatrolStoryFrame['air']['units'][number]&{kind?:EncounterClass;aimCenter?:readonly number[]}>};battle?:BattleEvidence};
type ObjectiveState={goal:Objective;passed:boolean;structure:number;causal:number;roadDepth:number;roadChanged:number};
export function createCampaign(record:()=>CampaignRecord,persist:()=>void,service:()=>Service=()=>({collateral:0,recoveries:0})){
 let initialCollateral=0,initialBreaches=0;
 let target:Guide|undefined,instruction='',progress=0,received=false;
 const baselineReleases=new Set<string>(),newReleases=new Map<string,BattleEvidence['releases'][number]>();
 const baselinePlayer=new Set<string>(),playerHits=new Map<string,NonNullable<BattleEvidence['playerImpacts']>[number]>();
 const baselineGround=new Map<string,BattleEvidence['ground'][number]>(),key=(p:Vec)=>p.map(v=>v.toFixed(2)).join(':');
 const defeated=new Set<string>();
 let observedDefeated=0,queued=0,activeCount=0,objectives:ObjectiveState[]=[],currentWave=0,roster:{kind:EncounterClass;total:number;remaining:number}[]=[];
 function clearLive(){received=false;baselineReleases.clear();baselineGround.clear();baselinePlayer.clear();playerHits.clear();newReleases.clear();defeated.clear();observedDefeated=queued=activeCount=0;objectives=[];roster=[];target=undefined;instruction='';progress=0;currentWave=0}
 function resetLive(){const r=record();if(['secure','break'].includes(r.stage)){r.stage='transit';r.wave=0;persist()}clearLive()}
 function action(){
  const r=record();if(r.stage==='complete')return false;if(r.stage==='idle')r.stage='transit';
  else if(r.onDuty&&['secure','break'].includes(r.stage)){r.stage='transit';r.wave=0}
  r.onDuty=!r.onDuty;clearLive();persist();return true;
 }
 const encounter=()=>encounterFor(record());
 function step(f:CampaignFrame,_stamp:number){
  const r=record();if(f.paused)return;
  if(!r.onDuty||['idle','complete'].includes(r.stage)||f.armor<=0){target=undefined;return}
  const act=CAMPAIGN_ACTS[r.act],site=pos(act.site);
  if(r.stage==='transit'){
   target={position:site,label:act.district,kind:'site'};instruction='Fly or move into the marked district. The siege begins on arrival.';progress=0;
   if(dist(f.player,site)<=(r.act===0?18:15)&&Math.abs(f.player.y-site.y)<=46&&f.battle){
     clearLive();initialCollateral=service().collateral;initialBreaches=service().recoveries;for(const e of f.battle.releases)baselineReleases.add(e.id);for(const g of f.battle.ground)baselineGround.set(key(g.center),g);for(const h of [...(f.battle.playerImpacts??[]),...(f.battle.siegeImpacts??[])])baselinePlayer.add(h.id);
     r.stage='secure';r.wave=0;r.attempt=Math.min(999999998,r.attempt+1);persist();
   }return;
  }
  const spec=encounter(),wave=f.air.encounter,correct=!!spec&&!!wave&&wave.key===spec.key&&wave.ids.length===spec.units.length&&spec.units.every((_,i)=>wave.ids.includes('interceptor:'+spec.key+':'+i));
  if(f.battle){
   for(const h of [...(f.battle.playerImpacts??[]),...(f.battle.siegeImpacts??[])])if(h.id&&!baselinePlayer.has(h.id)&&h.affected>0&&finite(pos(h.point)))playerHits.set(h.id,h);
   for(const e of f.battle.releases){
    if(!e.id||baselineReleases.has(e.id)||!e.structural||!finite(pos(e.point)))continue;
    if(act.objectives.some(o=>o.kind==='structure'&&e.actor===o.actor))newReleases.set(e.id,e);
   }
   objectives=act.objectives.map(o=>{
    if(o.kind==='structure'){
      // A fortification is already down when fresh authenticated source
      // release IDs and real support failures satisfy the objective. Do not
      // ask Doom to strike an empty hole after the siege volley destroyed it.
      // Every exact hostile contact must still be defeated.
      const hits=[...newReleases.values()].filter(e=>e.actor===o.actor),causal=hits.filter(e=>typeof e.cause==='string'&&/support/i.test(e.cause)).length;
      return {goal:o,passed:hits.length>=o.pieces&&causal>=o.support,structure:hits.length,causal,roadDepth:0,roadChanged:0}
    }
    const g=f.battle!.ground.find(g=>dist(pos(g.center),pos(o.point))<.10),prior=g&&baselineGround.get(key(g.center));
    if(g&&prior&&g.revision>prior.revision&&g.changed<prior.changed)baselineGround.set(key(g.center),g);const repaired=g&&baselineGround.get(key(g.center));
    const fresh=!!g&&g.revision>(repaired?.revision??-1),depth=fresh?Math.max(0,g.depth):0;
    const player=[...playerHits.values()].filter(h=>h.kind==='deform'&&h.slot===8&&dist(pos(h.point),pos(o.point))<=8).reduce((m,h)=>Math.max(m,h.affected),0);
    // Deepening a real crater changes vertices even if their count stays the same.
    // Credit only actual new modified vertices backed by current source geometry.
    // The battle starts with a snapshot of every authored patch. Count
    // only a new, measurable surface change on this particular road.
    // A genuine siege crater also denies the zone during an active fight.
    const siege=[...playerHits.values()].filter(h=>h.kind==='deform'&&h.slot===0&&dist(pos(h.point),pos(o.point))<=8).reduce((m,h)=>Math.max(m,h.affected),0);
    const landing=act.id==='waterfront'&&r.wave===act.waves.length-1&&wave?.ids.every(id=>wave.defeated.includes(id));
    const denied=correct&&fresh&&g&&repaired?Math.max(siege,landing?Math.max(0,g.changed-repaired.changed):0):0;
    const changed=fresh&&g?Math.min(Math.max(0,g.changed),Math.max(player,denied)):0;
    return {goal:o,passed:fresh&&changed>=o.changed&&depth>=o.depth,structure:0,causal:0,roadDepth:depth,roadChanged:changed}
   });
  }
  const firstUnmet=objectives.find(x=>!x.passed);
  if(!correct){target={position:site,label:'Next assault approach',kind:'site'};instruction='Contacts are arriving. Stay ready.';return}
  received=true;currentWave=r.wave;queued=(wave.queued??[]).filter(id=>wave.ids.includes(id)&&!wave.defeated.includes(id)).length;activeCount=(wave.active??f.air.units.filter(b=>b.hp>0).map(b=>b.id)).filter(id=>wave.ids.includes(id)&&!wave.defeated.includes(id)).length;
  const mixed=new Map<EncounterClass,{kind:EncounterClass;total:number;remaining:number}>();
  for(const id of wave.ids){const actor=f.air.units.find(u=>u.id===id),kind=actor?.kind??assignedEnemy(spec,id)?.kind??'drone';const e=mixed.get(kind)??{kind,total:0,remaining:0};e.total++;if(!wave.defeated.includes(id))e.remaining++;mixed.set(kind,e)}roster=[...mixed.values()];
  for(const id of wave.defeated)if(wave.ids.includes(id))defeated.add(id);
  observedDefeated=defeated.size;
  const live=wave.ids.filter(id=>!wave.defeated.includes(id)).length;
  // Wait for actual gravity/contact presentation before sending the next wing.
  const finalGroup=r.wave===act.waves.length-1;
  const settling=(wave.falling??[]).some(id=>wave.ids.includes(id))||(finalGroup&&(wave.crashing??[]).some(id=>wave.ids.includes(id)))||f.air.units.some(a=>wave.ids.includes(a.id)&&(a.fall===true||(finalGroup&&a.crash===true)));
  const total=contactCount(act),destruction=objectives.filter(o=>o.passed).length;
  progress=(observedDefeated+destruction)/(total+act.objectives.length);
  if(live){
   const active=f.air.units.filter(b=>wave.ids.includes(b.id)&&b.hp>0&&finite(pos(b.p))).sort((a,b)=>dist(f.player,pos(a.p))-dist(f.player,pos(b.p)))[0];
   const focusKind=active?.kind??(active&&assignedEnemy(spec,active.id)?.kind);
   target=active?{position:pos(active.aimCenter??active.p),label:encounterName(focusKind),id:active.id,kind:'air'}:{position:site,label:'Combined assault approach',kind:'site'};
   instruction=act.secure;return;
  }
  if(settling){target={position:site,label:'Impact area',kind:'site'};instruction='Incoming debris. The downed machines are still striking the city.';return}
  if(r.wave<act.waves.length-1){
   r.wave++;r.stage='secure';roster=[];queued=activeCount=0;target={position:site,label:'Reinforcement wing',kind:'site'};instruction='Another wing is entering the district.';received=false;persist();return
  }
  if(firstUnmet||objectives.length!==act.objectives.length){
   r.stage='break';const o=firstUnmet?.goal??act.objectives[0];target={position:pos(o.point),label:o.label,kind:'site'};
   instruction=o.kind==='road'?'Charge Amplified Sorcery (8) over the marked roadway.':'Target the low supporting wall with Amplified Sorcery (8).';
   return
  }
  if(!received||observedDefeated!==total)return;
  const row={collateral:Math.max(0,service().collateral-initialCollateral),recoveries:Math.max(0,service().recoveries-initialBreaches),district:act.id,neutralized:observedDefeated,structure:objectives.reduce((n,x)=>n+x.structure,0),causal:objectives.reduce((n,x)=>n+x.causal,0),roadDepth:Math.round(objectives.reduce((n,x)=>n+x.roadDepth,0)*100)/100,roadChanged:objectives.reduce((n,x)=>n+x.roadChanged,0)};
  r.results.push({...row,score:scoreOf(row)});if(r.act===CAMPAIGN_ACTS.length-1){r.stage='complete';r.onDuty=false}else{r.act++;r.stage='transit'}r.wave=0;clearLive();persist();
 }
 function worldGoal():Guide|undefined{const r=record();if(!r.onDuty||r.stage==='transit')return;const objective=objectives.find(o=>!o.passed)?.goal;return objective?{position:pos(objective.point),label:objective.label,kind:'site'}:undefined}
 function restart(){const r=record(),attempt=r.attempt;Object.assign(r,newCampaign(),{stage:'transit',onDuty:true,attempt});clearLive();persist()}
 return {action,restart,resetLive,encounter,step,view:()=>({record:record(),target,worldGoal:worldGoal(),instruction,progress,neutralized:observedDefeated,contacts:contactCount(CAMPAIGN_ACTS[record().act]),wave:currentWave,waves:CAMPAIGN_ACTS[record().act].waves.length,queued,activeCount,difficulty:CAMPAIGN_ACTS[record().act].difficulty,roster,objectives,score:record().results.reduce((a,b)=>a+b.score,0)+observedDefeated*300+objectives.reduce((a,x)=>a+x.structure*28+x.causal*64+Math.min(800,x.roadChanged)+Math.round(x.roadDepth*175),0)})};
}

/** Road and sidewalk route polylines sampled from shipped simulation data. */
export const RADIO_ROUTES={"roads":[[[-57.9,-85],[-53.105,-85],[-48.311,-85],[-43.516,-85],[-38.721,-85],[-33.927,-85],[-29.132,-85],[-24.338,-85],[-19.543,-85],[-14.748,-85],[-9.954,-85],[-5.159,-85],[-0.364,-85],[4.43,-85],[9.225,-85],[14.02,-85],[18.814,-85],[23.609,-85],[28.404,-85],[33.198,-85],[37.993,-85],[42.787,-84.991],[47.56,-84.568],[52.234,-83.515],[56.726,-81.85],[60.958,-79.604],[64.854,-76.815],[68.345,-73.534],[71.37,-69.818],[73.874,-65.734],[75.814,-61.353],[77.155,-56.753],[77.873,-52.016],[78,-47.225],[78,-42.431],[78,-37.636],[78,-32.841],[78,-28.047],[78,-23.252],[77.768,-18.475],[75.524,-14.302],[71.472,-11.847],[66.71,-11.5],[61.915,-11.5],[57.121,-11.5],[52.326,-11.5],[47.531,-11.5],[42.737,-11.5],[37.942,-11.5],[33.147,-11.5],[28.353,-11.5],[23.558,-11.5],[18.764,-11.5],[13.969,-11.5],[9.174,-11.5],[4.38,-11.5],[-0.415,-11.5],[-5.21,-11.5],[-10.004,-11.5],[-14.799,-11.5],[-19.594,-11.5],[-24.388,-11.5],[-29.183,-11.5],[-33.978,-11.5],[-38.772,-11.5],[-43.567,-11.5],[-48.361,-11.5],[-53.156,-11.5],[-57.948,-11.574],[-62.331,-13.375],[-65.215,-17.136],[-65.9,-21.841],[-65.9,-26.636],[-65.9,-31.43],[-65.9,-36.225],[-65.9,-41.02],[-65.9,-45.814],[-65.9,-50.609],[-65.9,-55.404],[-65.9,-60.198],[-65.9,-64.993],[-65.9,-69.788],[-65.9,-74.582],[-65.548,-79.342],[-62.894,-83.248],[-58.499,-84.977]],[[-57.9,-1.7],[-53.108,-1.7],[-48.316,-1.7],[-43.524,-1.7],[-38.732,-1.7],[-33.941,-1.7],[-29.149,-1.7],[-24.357,-1.7],[-19.565,-1.7],[-14.773,-1.7],[-9.981,-1.7],[-5.189,-1.7],[-0.397,-1.7],[4.394,-1.7],[9.186,-1.7],[13.978,-1.7],[18.77,-1.7],[23.562,-1.7],[28.354,-1.7],[33.146,-1.7],[37.938,-1.7],[42.729,-1.7],[47.521,-1.7],[52.313,-1.7],[57.105,-1.7],[61.897,-1.7],[66.689,-1.7],[71.449,-1.359],[75.506,1.083],[77.761,5.246],[78,10.02],[78,14.812],[78,19.604],[78,24.395],[77.973,29.187],[76.383,33.647],[72.748,36.682],[68.073,37.5],[63.282,37.5],[58.49,37.5],[53.698,37.5],[48.906,37.5],[44.114,37.5],[39.322,37.5],[34.53,37.5],[29.738,37.5],[24.947,37.5],[20.155,37.5],[15.363,37.5],[10.571,37.5],[5.779,37.5],[0.987,37.5],[-3.805,37.5],[-8.597,37.5],[-13.388,37.5],[-18.18,37.5],[-22.972,37.5],[-27.764,37.5],[-32.556,37.5],[-37.348,37.5],[-42.14,37.5],[-46.932,37.5],[-51.723,37.5],[-56.515,37.5],[-61.205,36.784],[-64.736,33.652],[-65.9,29.075],[-65.9,24.283],[-65.9,19.491],[-65.9,14.699],[-65.9,9.907],[-65.811,5.12],[-63.768,0.865],[-59.682,-1.497]]],"walks":[[[2.4,-21.6],[-2.623,-21.6],[-7.647,-21.6],[-12.67,-21.6],[-17.6,-21.6],[-22.605,-21.6],[-27.628,-21.6],[-32.651,-21.6],[-37.6,-21.6],[-42.4,-21.68],[-47.2,-22.64],[-47.905,-23.105],[-42.876,-22.876],[-37.848,-22.648],[-32.819,-22.419],[-28.229,-22.629],[-23.2,-22.4],[-18.171,-22.171],[-13.371,-22.343],[-8.716,-22.8],[-3.789,-22.8],[1.137,-22.8]],[[18,-21.6],[23.023,-21.6],[28.047,-21.6],[33.07,-21.6],[38,-21.6],[42.93,-21.6],[47.953,-21.6],[52.977,-21.6],[58,-21.6],[62.585,-22.892],[62.341,-23.824],[57.424,-23.473],[52.507,-23.122],[47.591,-22.772],[42.679,-22.437],[37.767,-22.102],[32.856,-21.767],[28,-22.114],[23.2,-22.518],[18.4,-21.671]],[[-45.2,8.4],[-40.171,8.514],[-35.143,8.629],[-30.114,8.743],[-25.2,8.674],[-20.4,8.421],[-15.498,8.707],[-10.586,9.042],[-5.674,9.377],[-0.8,9.28],[4.019,8.4],[9.042,8.4],[14.065,8.4],[19.088,8.4],[24,8.4],[28.933,8.533],[33.962,8.762],[38.99,8.99],[44,9.15],[48.8,8.55],[53.75,8.4],[58.75,8.4],[56.25,8.25],[51.25,8.05],[46.316,8.335],[41.405,8.781],[36.493,9.228],[31.6,9.45],[26.8,8.55],[21.81,8.59],[16.781,8.819],[11.752,9.048],[6.8,8.933],[1.924,8.476],[-3.105,8.705],[-8.133,8.933],[-13.162,9.162],[-18,8.133],[-22.865,7.795],[-27.777,8.13],[-32.688,8.465],[-37.6,8.8],[-42.4,8.547]],[[34.8,-21.6],[39.823,-21.6],[44.847,-21.6],[49.87,-21.6],[54.8,-21.6],[59.6,-21.6],[64.073,-20.291],[64.8,-15.875],[64.8,-10.925],[64.8,-5.972],[64.8,-1.007],[64.8,3.959],[62.8,8],[58,8.32],[53.1,8.4],[48.167,8.4],[43.233,8.4],[45.7,8.4],[50.633,8.4],[55.567,8.4],[60.4,7.6],[64.48,5.84],[64.8,1.062],[64.8,-3.903],[64.8,-8.863],[64.8,-13.813],[64.8,-18.763],[61.527,-21.309],[56.614,-21.6],[51.591,-21.6],[46.567,-21.6],[41.6,-21.6],[36.8,-21.6]]]};
