import type {Alarm} from './battle-pressure.ts';
/** Ambient pedestrians follow verified original sidewalk/zebra paths.
 * Confirmed fictional gameplay contact drives bounded actor reactions.
 * Alerted actors use the authentic CARLA walk cycle, defeated ones don't walk. */
import {cityDamageStrength,closestCityBoundPoint,createCityDamageLedger,noCityDamage,raycastCityBounds,validCityDamage} from './city-damage.ts';
import type {CityDamagePoint,CityDamageEvent,CityDamageResult,CityDamageReachable,CityRayHit} from './city-damage.ts';
import {pedestrianPose,pedestrianAngle,pedestrianObstacles,PED_HOLD,PED_HIT,PED_STAGGER,PED_RECOVER} from './pedestrian-pose.ts';
import type {PedDamageState} from './pedestrian-pose.ts';
export type WalkPoint=[number,number,number,boolean]; // x,z,source height,on zebra
export type WalkRouteInput={name:string;count:number;points:WalkPoint[];spawnPhases:number[]};
export type PedObstacle={id:string;x:number;z:number;radius:number;minY:number;maxY:number;kind:'player'|'debris'|'pedestrian'};
export type PedCar={id:string;position:number[];heading:number[];speed:number;model:number};
export type PedReason='walk'|'idle'|'player'|'debris'|'pedestrian'|'crossing'|'flee'|'hit'|'stagger'|'knockdown'|'defeated'|'shelter';
const mod=(v:number,l:number)=>(v%l+l)%l;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const rng=(n:number)=>{const f=Math.sin(n*51.997+14.13)*17461.258;return f-Math.floor(f)};
type Route=ReturnType<typeof prepareWalkRoute>;
export function prepareWalkRoute(input:WalkRouteInput){
 const pts=input.points,lengths=new Float64Array(pts.length+1);
 for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];lengths[i+1]=lengths[i]+Math.hypot(b[0]-a[0],b[1]-a[1])}
 const length=lengths[pts.length];
 function sampleInto(arc:number,out:WalkPoint):WalkPoint{
  const s=mod(arc,length);let lo=0,hi=pts.length;
  while(lo+1<hi){const m=(lo+hi)>>1;if(lengths[m]<=s)lo=m;else hi=m}
  const a=pts[lo],b=pts[hi%pts.length],t=(s-lengths[lo])/Math.max(.00001,lengths[hi]-lengths[lo]);
  out[0]=a[0]+(b[0]-a[0])*t;out[1]=a[1]+(b[1]-a[1])*t;
  out[2]=a[2]+(b[2]-a[2])*t;out[3]=a[3]||b[3];return out;
 }
 const sample=(arc:number)=>sampleInto(arc,[0,0,0,false]);
 const back:WalkPoint=[0,0,0,false],front:WalkPoint=[0,0,0,false];
 const direction=(arc:number,sign:number)=>{const a=sampleInto(arc-.33*sign,back),b=sampleInto(arc+.33*sign,front),d=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return[(b[0]-a[0])/d,(b[1]-a[1])/d] as [number,number]};
 return {...input,length,sample,sampleInto,direction};
}
export type PedAttention={kind:'brace'|'signal'|'thanks'; x:number; z:number; start:number; end:number; citizen?:string};
export type Pedestrian={stride:number;reroute:number;runDistance:number;attention:PedAttention|null;urgentUntil:number;flinchUntil:number;dangerX:number;dangerZ:number;id:string;route:number;model:0|1;seed:number;arc:number;sign:number;x:number;y:number;z:number;dx:number;dz:number;crossing:boolean;speed:number;pace:number;travel:number;alertUntil:number;alertSince:number;alertLevel:number;recoverAfter:number;pauseUntil:number;nextPauseTravel:number;blockedFor:number;turnUntil:number;reason:PedReason;hp:number;bodyYaw:number;damageAt:number;damageState:PedDamageState;poseFrom:number;fallSide:number;lastHit:CityDamagePoint|null};
export function createPedestrianSimulation(input:WalkRouteInput[]){
 const routes=input.map(prepareWalkRoute),people:Pedestrian[]=[];let time=0,lastObstacles:readonly PedObstacle[]=[];
 let nextAlarm=0;const counts={idle:0,player:0,debris:0,pedestrian:0,crossing:0,flee:0,hit:0,stagger:0,knockdown:0,defeated:0,shelter:0};
 const ledger=createCityDamageLedger();let applied=0,knockdowns=0,defeats=0,lastDamage:CityDamageResult['hits'][number]|undefined;
 function pose(a:Pedestrian){const r=routes[a.route],p=r.sample(a.arc);[a.x,a.z,a.y,a.crossing]=p;[a.dx,a.dz]=r.direction(a.arc,a.sign)}
 function reset(){nextAlarm=0;
  people.length=0;time=0;lastObstacles=[];ledger.reset();applied=knockdowns=defeats=0;lastDamage=undefined;for(const k of Object.keys(counts) as (keyof typeof counts)[])counts[k]=0;
  for(let i=0;i<routes.length;i++){const r=routes[i];for(let j=0;j<r.count;j++){const seed=i*41+j+6,pace=.82+rng(seed)*.31,arc=r.spawnPhases[j]*r.length,sign=i===1?-1:1;
   const a:Pedestrian={stride:0,reroute:-1,runDistance:0,id:'walker:'+i+':'+j,route:i,model:((i+j)%2) as 0|1,seed,arc,sign,x:0,y:0,z:0,dx:0,dz:1,crossing:false,speed:pace*.72,pace,travel:0,alertUntil:-1,alertSince:-1,alertLevel:0,recoverAfter:-1,pauseUntil:0,nextPauseTravel:9+rng(seed+1)*21,blockedFor:0,turnUntil:0,reason:'walk',hp:100,bodyYaw:0,damageAt:0,damageState:'normal',poseFrom:0,fallSide:-1,lastHit:null,attention:null,urgentUntil:-1,flinchUntil:-1,dangerX:0,dangerZ:0};pose(a);a.bodyYaw=Math.atan2(a.dx,a.dz);people.push(a)
  }}
 }
 reset();
 function steerAway(a:Pedestrian,x:number,z:number,local:number){
   const dd=Math.hypot(a.x-x,a.z-z);
   const r=routes[a.route];
   // Sample BOTH directions on the authored sidewalk, rather than fleeing
   // along a tangent which curves straight toward the actual hazard.
   const score=(sign:number)=>{
     let value=0;for(const [i,s] of [.8,1.8,3.2,4.5].entries()){
       const p=r.sample(a.arc+sign*s);value+=(Math.hypot(p[0]-x,p[1]-z)-dd)*(i<2?1:.75);
       if(p[3]&&!a.crossing)value-=3.1;
       for(const b of lastObstacles)if(b.id!==a.id&&b.minY<p[2]+1.72&&b.maxY>p[2]+.05&&Math.hypot(p[0]-b.x,p[1]-b.z)<b.radius+.42)value-=4.0;
     }return value;
   };
   if(!a.crossing&&score(-a.sign)>score(a.sign)+.30&&time>=a.turnUntil){
     a.sign*=-1;a.speed=0;a.turnUntil=time+.32+.15*(1-local);pose(a);
   }
 }
 function advanceDamage(a:Pedestrian){
  if(a.damageState==='normal'||a.damageState==='defeated')return;
  const age=time-a.damageAt;
  if(a.damageState==='hit'&&age>=PED_HIT){a.poseFrom=pedestrianAngle(a,time);a.damageState='stagger';a.damageAt=time;return;}
  if(a.damageState==='stagger'&&age>=PED_STAGGER||a.damageState==='knockdown'&&age>=PED_RECOVER){
    a.damageState='normal';a.poseFrom=0;a.damageAt=time;a.speed=0;
    a.alertSince=time;a.alertLevel=.88;a.alertUntil=time+4.1;a.recoverAfter=time+4.8;a.pauseUntil=0;
    if(a.lastHit)steerAway(a,a.lastHit.x,a.lastHit.z,.86);
  }
 }
 function damage(event:CityDamageEvent,reachable?:CityDamageReachable):CityDamageResult{
  const result=noCityDamage();if(!validCityDamage(event))return result;
  for(const a of people){
   if(a.hp<=0)continue;
   const bounds=pedestrianPose(a,time).bounds,local=cityDamageStrength(event,a.id,bounds);
   if(local<=0)continue;
   const point=closestCityBoundPoint(event.point,bounds);
   if(event.kind==='area'&&reachable&&!reachable(point,a.id))continue;
   if(!ledger.accept(a.id,event,time))continue;
   // A direct interceptor discharge incapacitates this exact walker.
   // Other area contacts keep their existing distance and cover falloff.
   const shock=event.kind==='direct'&&event.sourceId?.startsWith('interceptor:');
   const previousState=a.damageState,damage=Math.min(a.hp,Math.max(1,Math.round(local*(shock?100:42))));
   const priorAngle=pedestrianAngle(a,time),p=a.hp-damage;
   a.attention=null;a.hp=p;a.speed=0;a.pauseUntil=0;a.lastHit={...event.point};
   // A whole-source rig lean/fall; no limb elongation, no gore or wound assets.
   if(previousState!=='knockdown'){
    const d=event.direction??{x:a.x-event.point.x,y:0,z:a.z-event.point.z};
    a.fallSide=d.x*Math.sin(a.bodyYaw)+d.z*Math.cos(a.bodyYaw)>0?1:-1;
   }
   a.poseFrom=priorAngle;a.damageAt=time;
   a.damageState=p<=0?'defeated':local>=.72||previousState==='knockdown'?'knockdown':'hit';
   a.reason=a.damageState;
   if(a.damageState==='defeated')defeats++;
   else if(a.damageState==='knockdown'&&previousState!=='knockdown')knockdowns++;
   applied++;
   const hit:CityDamageResult['hits'][number]={id:a.id,actor:'pedestrian',state:a.damageState,previousState,hp:a.hp,damage,point,strength:local,kind:event.kind,sequence:event.sequence,sourceId:event.sourceId,direction:event.direction,normal:event.normal,material:event.material??'pedestrian'};
   result.hitIds.push(a.id);result.hits.push(hit);lastDamage=hit;
  }
  for(const hit of result.hits)if(hit.state==='defeated')signalWitness(hit.id);
  return result;
 }
 function signalWitness(id:string){
  const fallen=people.find(a=>a.id===id);if(!fallen)return;
  const route=routes[fallen.route];let best:Pedestrian|undefined,nearest=12;
  for(const a of people){if(a.id===id||a.damageState!=='normal'||a.route!==fallen.route||a.crossing||a.attention?.kind==='signal'&&a.attention.end>time)continue;
   const d=Math.hypot(a.x-fallen.x,a.z-fallen.z);if(d>nearest||d<1.05)continue;
   // Only a neighbour on a continuous, near-straight stretch of the same authored sidewalk.
   // Geometrically close people around a corner/across a carriageway are not witnesses.
   const ahead=mod(fallen.arc-a.arc,route.length),behind=route.length-ahead,walk=Math.min(ahead,behind),sign=ahead<=behind?1:-1;
   let safe=true;
   if(walk<=d+1.5){for(let n=1;n<=Math.ceil(walk/.7);n++){const p=route.sample(a.arc+Math.min(n*.7,walk)*sign);if(p[3]){safe=false;break}}}
   else{
    // A route may double back in a second lane of the *same* sidewalk. The two
    // people can be 4m apart in world space but half a circuit apart on its spline.
    // Accept only if every point between them stays on surveyed sidewalk samples.
    const count=Math.ceil(d/.60); for(let n=0;n<=count;n++){const u=n/count,x=a.x+(fallen.x-a.x)*u,z=a.z+(fallen.z-a.z)*u;
     if(!route.points.some(p=>!p[3]&&Math.abs(p[2]-a.y)<.30&&(p[0]-x)**2+(p[1]-z)**2<.88**2)){safe=false;break}}
   }
   if(!safe)continue;nearest=d;best=a;
  }
  if(best){const start=time+.16+rng(best.seed)*.24;best.attention={kind:'signal',x:fallen.x,z:fallen.z,start,end:start+3.25,citizen:id};}
 }
 function raycast(origin:CityDamagePoint,direction:CityDamagePoint,max:number,includeDowned=false):CityRayHit|undefined{
  let nearest:CityRayHit|undefined;
  for(const a of people){
   // The defeated body remains a visible low physical obstacle, but cannot
   // be damaged or selected repeatedly as a live target.
   if(a.hp<=0&&!includeDowned)continue;
   const hit=raycastCityBounds(a.id,'pedestrian',origin,direction,nearest?.distance??max,pedestrianPose(a,time).bounds);
   if(hit&&(!nearest||hit.distance<nearest.distance))nearest=hit;
  }
  return nearest;
 }
 function damageStats(){return {applied,knockdowns,defeats,...ledger.stats(),lastDamage,people:people.map(a=>({id:a.id,hp:a.hp,state:a.damageState,angle:pedestrianAngle(a,time),position:[a.x,a.y,a.z],travel:a.travel}))};}
 function impact(x:number,z:number,radius=10,strength=1,urgency?:'hostile'){
  let count=0;const hostile=urgency==='hostile';
  for(const a of people){
   if(a.damageState!=='normal'||a.hp<=0)continue;
   const dd=Math.hypot(a.x-x,a.z-z);if(dd>radius)continue;
   const local=clamp(strength*(1-.55*dd/Math.max(.1,radius)),0,1),active=time<a.alertUntil;
   if(local<.17)continue;
   // Genuine repeated hostile discharges renew escape only at a bounded cadence.
   // Equal nearby hits don't flip a walker back and forth or continuously restart
   // the startle animation; distant activity has no effect.
   if(hostile){
     const fresh=time>=a.urgentUntil,shift=Math.hypot(x-a.dangerX,z-a.dangerZ)>3.4;
     if(!fresh&&!shift&&local<a.alertLevel+.22){a.alertUntil=Math.max(a.alertUntil,time+2.3+local*1.5);a.urgentUntil=time+1.7;continue;}
     a.dangerX=x;a.dangerZ=z;a.urgentUntil=time+2.2;
     if(!a.crossing&&fresh&&local>.47)a.flinchUntil=time+.16+.13*rng(a.seed);
     if(fresh||time>a.reroute){steerAway(a,x,z,local);a.reroute=time+1.55}
     if(fresh||!active)a.attention={kind:'brace',x,z,start:time,end:time+.76+.28*local};
     if(!active)a.alertSince=time;
     a.alertLevel=Math.max(local,a.alertLevel*(active?.7:0));a.alertUntil=Math.max(a.alertUntil,time+3.6+2.35*local);
     a.recoverAfter=a.alertUntil+.45;a.pauseUntil=0;count++;continue;
   }
   if((!active&&time<a.recoverAfter)||(active&&local<a.alertLevel+.26))continue;
   steerAway(a,x,z,local);
   if(!active||local>a.alertLevel+.26)a.attention={kind:'brace',x,z,start:time,end:time+1.25+.55*local};
   if(!active){a.alertSince=time;a.alertLevel=local;}
   else a.alertLevel=Math.max(a.alertLevel,local);
   a.alertUntil=Math.min(a.alertSince+6.0,Math.max(a.alertUntil,time+2.6+local*2.65+rng(a.seed)*.5));
   a.recoverAfter=a.alertSince+6.8;a.pauseUntil=0;count++;
  }return count;
 }
 // Each walker follows the same arc for every obstacle in this step.
 // Populate samples lazily, then reuse them until the next walker.
 const probes=Array.from({length:16},():WalkPoint=>[0,0,0,false]);
 const ahead:WalkPoint=[0,0,0,false];
 let filled=0;
 const obstacleClearance=(a:Pedestrian,route:Route,ob:PedObstacle,look:number)=>{
  if(ob.minY>a.y+1.72||ob.maxY<a.y+.05)return Infinity;
  const ox=ob.x-a.x,oz=ob.z-a.z,bound=look+ob.radius+1;
  if(ox*ox+oz*oz>bound*bound)return Infinity;
  const d0=Math.sqrt(ox*ox+oz*oz);let free=Infinity;
  for(let s=.12,i=0;s<=look+.01;s+=.18,i++){
   if(i>=filled){route.sampleInto(a.arc+a.sign*s,probes[i]);filled=i+1}
   const p=probes[i],dx=p[0]-ob.x,dz=p[1]-ob.z;
   if(Math.abs(dx)>=ob.radius+.32||Math.abs(dz)>=ob.radius+.32)continue;
   const d=Math.hypot(dx,dz);if(d<ob.radius+.32&&d<=d0+.025){free=s;break}
  }
  return free;
 };
 function step(dt:number,context:{obstacles?:readonly PedObstacle[];cars?:readonly PedCar[];alarm?:Alarm}={}){
  dt=clamp(dt,0,.05);if(dt<=0)return;time+=dt;
  for(const a of people)advanceDamage(a);
  const ob:PedObstacle[]=[...(context.obstacles??[]),...people.flatMap(a=>pedestrianObstacles(a,time))];lastObstacles=ob;
  // React to spreading street noise between individual impact events.
  // Preserve the chosen exit until it becomes unsafe. Continuous fire
  // must not repeatedly lock the startle pose.
  if(context.alarm?.active()&&time>=nextAlarm){
    nextAlarm=time+.21;
    for(const a of people){
      if(a.hp<=0||a.damageState!=='normal')continue;
      const hazard=context.alarm.sample(a.x,a.z);if(!hazard)continue;
      const {x,z,amount}=hazard,initial=time>=a.alertUntil;
      if(initial){a.alertSince=time;a.attention={kind:'brace',x,z,start:time,end:time+.72}}
      const closing=(x-a.x)*a.dx+(z-a.z)*a.dz>1.2;
      if(time>=a.reroute&&(initial||closing)&&!a.crossing){
        steerAway(a,x,z,amount);a.reroute=time+1.65;
      }
      a.dangerX=x;a.dangerZ=z;
      a.alertLevel=Math.max(amount,initial?0:a.alertLevel*.94);
      a.urgentUntil=Math.max(a.urgentUntil,time+.78+amount*1.6);
      a.alertUntil=Math.max(a.alertUntil,time+2+amount*1.35);
      a.recoverAfter=a.alertUntil+.4;a.pauseUntil=0;
    }
  }
  for(const a of people){const cue=a.attention;if(!cue)continue;
   if(time>=cue.end)a.attention=null;
   else if(cue.kind==='signal'&&cue.citizen&&people.some(p=>p.id===cue.citizen&&p.hp>0)){cue.end=Math.min(cue.end,time+.38);cue.citizen=undefined;}
  }
  const intent=people.map(a=>{
   if(a.damageState!=='normal')return {target:0,reason:a.damageState as PedReason,limit:0};
   const r=routes[a.route],alert=time<a.alertUntil,urgent=time<a.urgentUntil;let target=alert?(urgent?Math.min(3.52,2.21+.98*a.alertLevel+.34*rng(a.seed+12)):Math.min(1.85,a.pace*(1.30+.58*a.alertLevel))):a.pace,reason:PedReason=alert?'flee':'walk',limit=Infinity;
   if(!alert&&!a.crossing&&a.travel>=a.nextPauseTravel&&time>=a.pauseUntil){
    a.pauseUntil=time+.8+rng(a.seed+Math.floor(time))*1.7;a.nextPauseTravel=a.travel+14+rng(a.seed+Math.floor(a.travel))*22;
   }
   if(time<a.pauseUntil||time<a.turnUntil||time<a.flinchUntil){target=0;reason=alert?'flee':'idle';if(time<a.flinchUntil)limit=0}
   // A witness calls for help from their own sidewalk, never freezes in the crossing,
   // and abandons the signal for a real incoming threat. Foot phase follows actual distance.
   if(!alert&&!a.crossing&&a.attention?.kind==='signal'&&time>=a.attention.start){target=0;reason='idle'}
   if(!a.crossing){
    // Approaching a source zebra: stop at curb for an actual moving vehicle
    // projected through the next 2m of the marked crossing. Cars independently
    // yield to the live pedestrian once they enter the road.
    for(let s=.35;s<=2.1;s+=.22){
      const p=r.sampleInto(a.arc+a.sign*s,ahead);if(!p[3])continue;
      const unsafe=(context.cars??[]).some(c=>{
       const dx=p[0]-c.position[0],dz=p[1]-c.position[2],forward=dx*c.heading[0]+dz*c.heading[2],side=Math.abs(dx*c.heading[2]-dz*c.heading[0]);
       return side<2.2&&forward>-(c.model===0?2:2.2)&&forward<Math.max(3.4,c.speed*2.0+3.3);
      });
      if(unsafe){target=0;reason='crossing';limit=Math.max(0,s-.45)}break;
    }
   }
   const lookAhead=Math.min(2.5,Math.max(1.0,a.speed*1.25+1));
   filled=0;
   for(const b of ob){if(b.id===a.id||Math.abs(b.x-a.x)>lookAhead+b.radius+1)continue;const free=obstacleClearance(a,r,b,lookAhead);
    if(!Number.isFinite(free))continue;const t=Math.sqrt(2*2.7*Math.max(0,free-.25));if(t<target){target=t;reason=b.kind;}
    if(free<.45){target=0;reason=b.kind;limit=0}else limit=Math.min(limit,Math.max(0,free-.25));
   }
   // A pedestrian stuck beside Doom or source rubble turns and calmly
   // withdraws along the same safe sidewalk, rather than pinning movement.
   if((reason==='player'||reason==='debris'||reason==='pedestrian')&&target<.18){
    a.blockedFor+=dt;
    if(a.blockedFor>(urgent?.72:1.1)&&!a.crossing&&time>=a.turnUntil){
     const behind=r.sample(a.arc-a.sign*.9),clear=!ob.some(b=>b.id!==a.id&&Math.hypot(behind[0]-b.x,behind[1]-b.z)<b.radius+.38);
     if(clear){a.sign*=-1;a.turnUntil=time+.45;a.blockedFor=0;target=0;limit=0;pose(a)}
    }
   }else a.blockedFor=0;
   // Direct approach at a car in the crossing triggers a short pause, not
   // teleportation. The car's independently braked path leaves actual clearance.
   if(a.crossing){const p=r.sampleInto(a.arc+a.sign*.5,ahead);for(const c of context.cars??[]){
    const dx=c.position[0]-a.x,dz=c.position[2]-a.z,along=Math.abs(dx*c.heading[0]+dz*c.heading[2]),lat=Math.abs(dx*c.heading[2]-dz*c.heading[0]);
    if(along>=2.7||lat>=1.85)continue;
    const nx=c.position[0]-p[0],nz=c.position[2]-p[1],nextAlong=Math.abs(nx*c.heading[0]+nz*c.heading[2]),nextLat=Math.abs(nx*c.heading[2]-nz*c.heading[0]);
    if(along<2.7&&lat<1.85&&nextAlong<2.55&&nextLat<1.23){target=0;limit=0;reason='crossing';break}
   }}
   // Sheltering is a real stationary result of a blocked escape route; never
   // claim shelter or stop an occupied zebra just to play an animation.
   if(urgent&&!a.crossing&&target<.18&&(reason==='player'||reason==='debris'||reason==='pedestrian')&&a.blockedFor>.22){
     reason='shelter';if(!a.attention||a.attention.end-time<.4)a.attention={kind:'brace',x:a.dangerX,z:a.dangerZ,start:time-.18,end:time+.9};
   }
   return {target,reason,limit};
  });
  for(let i=0;i<people.length;i++){
   const a=people[i],o=intent[i],prior=a.speed;a.speed=clamp(a.speed+(o.target-a.speed)*(1-Math.exp(-dt*(o.target<a.speed?7.2:a.urgentUntil>time?5.75:2.8))),0,3.52);
   const ds=Math.min((prior+a.speed)*dt*.5,o.limit);if(ds<dt*a.speed*.9)a.speed=Math.min(a.speed,ds/dt);
   if(o.reason!==a.reason&&o.reason!=='walk')counts[o.reason]++;
   a.reason=o.reason;a.arc=mod(a.arc+ds*a.sign,routes[a.route].length);a.travel+=ds;
   // Integrate gait distance instead of multiplying the absolute phase on
   // a speed change. Running has a longer stride, not a jump in clip time.
   a.stride+=ds/(1+.49*clamp((a.speed-1.42)/1.52,0,1));
   if(a.speed>2.1)a.runDistance+=ds;
   pose(a);
   if(a.damageState==='normal'){const target=Math.atan2(a.dx,a.dz),delta=Math.atan2(Math.sin(target-a.bodyYaw),Math.cos(target-a.bodyYaw));a.bodyYaw+=delta*(1-Math.exp(-dt*(a.speed<.15?9:13)));}
  }
 }
 function aid(id:string){
   const a=people.find(p=>p.id===id);
   if(!a||a.damageState!=='defeated'||a.hp>0||time-a.damageAt<.48)return false;
   // Begin the rising portion of the existing grounded recovery on this
   // precise skeleton. Leave its route, phase, location and avoidance intact.
   a.hp=100;a.poseFrom=pedestrianAngle(a,time);a.damageAt=time-PED_HOLD;
   a.damageState='knockdown';a.reason='knockdown';a.speed=0;
   const helper=lastObstacles.find(o=>o.kind==='player');if(helper){const start=time+PED_RECOVER-PED_HOLD;a.attention={kind:'thanks',x:helper.x,z:helper.z,start,end:start+1.5};}
   return true;
 }
 return {people,routes,step,impact,damage,raycast,damageStats,reset,aid,clock:()=>time,stats:()=>({time,running:people.filter(a=>a.speed>2.1).length,sheltered:people.filter(a=>a.reason==='shelter').length,runDistance:people.reduce((m,a)=>m+a.runDistance,0),people:people.length,moving:people.filter(a=>a.speed>.18).length,crossing:people.filter(a=>a.crossing).length,alerted:people.filter(a=>a.alertUntil>time).length,totalDistance:people.reduce((s,a)=>s+a.travel,0),reasons:{...counts},agents:people.map(a=>({id:a.id,model:a.model,route:a.route,runDistance:a.runDistance,position:[a.x,a.y,a.z],heading:[a.dx,0,a.dz],crossing:a.crossing,speed:a.speed,reason:a.reason,travel:a.travel,urgent:a.urgentUntil>time,alerted:a.alertUntil>time,alertLevel:a.alertUntil>time?a.alertLevel:0,alertRemaining:Math.max(0,a.alertUntil-time),hp:a.hp,damageState:a.damageState,bodyYaw:a.bodyYaw,attention:a.attention&&time>=a.attention.start?{...a.attention}:null,poseAngle:pedestrianAngle(a,time)}))})};
}
