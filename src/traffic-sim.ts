import type {Alarm} from './battle-pressure.ts';
/** Deterministic source-lane traffic plus fictional game durability. Actual geometry/contact checks live in traffic-damage; ambient alert alone never changes HP. */
export type Point2=[number,number];
export type TrafficRouteInput={extraPhases?:readonly number[];name:string;count:number;speed:number;points:number[][];yieldStops:{s:number;phase:number;point:number[]}[]};
export type TrafficObstacle={x:number;z:number;radius:number;kind:'player'|'debris'|'static'|'pedestrian';minY?:number;maxY?:number};
export type TrafficContext={alarm?:Alarm;obstacles?:readonly TrafficObstacle[];roadBlocked?:(x:number,z:number)=>boolean;displaced?:ReadonlySet<string>};
export type TrafficReason='cruise'|'crossing'|'vehicle'|'player'|'debris'|'static'|'pedestrian'|'road'|'impact'|'disabled';
export type TrafficDamageKind="direct"|"area"|"debris";
export type TrafficDamageState="intact"|"damaged"|"disabled";
export type TrafficState={slip:number;bias:number;escapeUntil:number;panicUntil:number;steering:number;signal:-1|0|1;signalUntil:number;lampPhase:number;id:string;route:number;model:0|1;arc:number;x:number;z:number;dx:number;dz:number;speed:number;cruise:number;halfLength:number;halfWidth:number;travel:number;alertUntil:number;alertSince:number;alertLevel:number;recoverAfter:number;braking:boolean;reason:TrafficReason;hp:number;damageState:TrafficDamageState;damageCount:number;damageAt:number;disabledAt:number;damageRevision:number;lamps:number;lastDamageKind:TrafficDamageKind|null};
const mod=(v:number,n:number)=>(v%n+n)%n;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const rng=(n:number)=>{const f=Math.sin(n*92.174+13.713)*43758.5453;return f-Math.floor(f);};
export function prepareTrafficRoute(input:TrafficRouteInput){
 const points=input.points as Point2[],lengths=new Float64Array(points.length+1);
 for(let i=0;i<points.length;i++){const b=points[(i+1)%points.length],a=points[i];lengths[i+1]=lengths[i]+Math.hypot(b[0]-a[0],b[1]-a[1]);}
 const length=lengths[lengths.length-1];
 const sampleInto=(arc:number,out:Point2):Point2=>{
   const s=mod(arc,length);let lo=0,hi=points.length;while(lo+1<hi){const m=(lo+hi)>>1;if(lengths[m]<=s)lo=m;else hi=m;}
   const a=points[lo],b=points[hi%points.length],t=(s-lengths[lo])/Math.max(.0001,lengths[hi]-lengths[lo]);
   out[0]=lerp(a[0],b[0],t);out[1]=lerp(a[1],b[1],t);return out;
 };
 const sample=(arc:number)=>sampleInto(arc,[0,0]);
 const back:Point2=[0,0],front:Point2=[0,0];
 const direction=(arc:number):Point2=>{const a=sampleInto(arc-.72,back),b=sampleInto(arc+.72,front),d=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return[(b[0]-a[0])/d,(b[1]-a[1])/d]};
 return {...input,length,points,sample,sampleInto,direction,stops:input.yieldStops??[]};
}
type Route=ReturnType<typeof prepareTrafficRoute>;
const reasonCounts=()=>({crossing:0,vehicle:0,player:0,debris:0,static:0,pedestrian:0,road:0,impact:0,disabled:0});
export function createTrafficSimulation(input:TrafficRouteInput[]){
 const routes=input.map(prepareTrafficRoute),cars:TrafficState[]=[],counts=reasonCounts();
 let time=0,impactEvents=0,damageEvents=0,disabledEvents=0;
 function pose(c:TrafficState){const r=routes[c.route];[c.x,c.z]=r.sample(c.arc);[c.dx,c.dz]=r.direction(c.arc);
   c.x+=c.dz*c.slip;c.z-=c.dx*c.slip;
 }
 let nextAlarm=0,evaded=0,jamSeconds=0,panicStops=0;
 function reset(){nextAlarm=evaded=jamSeconds=panicStops=0;
   time=impactEvents=damageEvents=disabledEvents=0;Object.assign(counts,reasonCounts());cars.length=0;
   for(let r=0;r<routes.length;r++){const path=routes[r];for(let i=0;i<path.count+(path.extraPhases?.length??0);i++){
     const seed=r*37+i+1,model=(seed%3===0?0:1) as 0|1;
     // Small jitter on generous original lane spacing; no spawn/despawn or teleports during normal driving.
     const arc=mod(i<path.count?(i+.33)*path.length/path.count+(rng(seed)-.5)*5+(r+1)*8.2:path.extraPhases![i-path.count]*path.length,path.length);
     const c:TrafficState={slip:0,bias:0,escapeUntil:-1,panicUntil:-1,steering:0,signal:0,signalUntil:-1,lampPhase:rng(seed+11)*.83,id:'traffic:'+r+':'+i,route:r,model,arc,x:0,z:0,dx:0,dz:-1,
       speed:path.speed*.58,cruise:path.speed*(.83+.27*rng(seed+30)),halfLength:model===0?1.93:2.10,halfWidth:model===0?.93:.91,travel:0,alertUntil:-1,alertSince:-1,alertLevel:0,recoverAfter:-1,braking:false,reason:'cruise',hp:100,damageState:'intact',damageCount:0,damageAt:-1,disabledAt:-1,damageRevision:0,lamps:15,lastDamageKind:null};pose(c);cars.push(c);
   }}
 }
 reset();
 function alert(x:number,z:number,radius=7,strength=1,urgency?:'hostile'){
   let n=0,warning:import('./city-reaction').CityWarning|undefined;const hostile=urgency==='hostile';
   for(const c of cars){
     if(c.damageState==='disabled')continue;
     const d=Math.hypot(c.x-x,c.z-z);if(d>radius)continue;
     const local=clamp(strength*(1-.50*d/Math.max(.1,radius)),0,1),active=time<c.alertUntil;
     if(local<.19)continue;
     if(hostile&&active&&local<c.alertLevel+.27){c.alertUntil=Math.max(c.alertUntil,time+1.4+local*1.4);c.recoverAfter=c.alertUntil+.6;continue;}
     if(!hostile&&((!active&&time<c.recoverAfter)||(active&&local<c.alertLevel+.27)))continue;
     if(!active){
       c.alertSince=time;c.alertLevel=local;
       if(c.speed>1.05&&local>.60&&(!warning||local>warning.strength))warning={point:{x:c.x,y:.80,z:c.z},strength:local,actor:c.id};
     }else c.alertLevel=Math.max(c.alertLevel,local);
     c.alertUntil=hostile?Math.max(c.alertUntil,time+1.9+local*2.6):Math.min(c.alertSince+4.8,Math.max(c.alertUntil,time+1.4+local*2.1+rng(c.arc)*.35));
     c.recoverAfter=hostile?c.alertUntil+.65:c.alertSince+5.85;
     if(hostile&&local>.55)c.braking=true;n++;
   }
   impactEvents+=n;return {count:n,warning};
 }
 const impact=(x:number,z:number,radius=7,strength=1)=>alert(x,z,radius,strength).count;
 // HP and speed are gameplay values, not a real vehicle/mechanical model.
 const cruiseCap=(c:TrafficState)=>c.damageState==="disabled"?0:c.cruise*(c.damageState==="damaged"?.36+.52*c.hp/70:1);
 function damageById(id:string,points:number,kind:TrafficDamageKind,brokenLamps=0){
   const c=cars.find(a=>a.id===id);if(!c||c.damageState==="disabled"||!Number.isFinite(points)||points<=0)return null;
   const before=c.damageState,oldHP=c.hp;c.hp=clamp(c.hp-points,0,100);c.damageCount++;c.damageRevision++;damageEvents++;c.damageAt=time;c.lastDamageKind=kind;
   c.damageState=c.hp<=0?"disabled":c.hp<70?"damaged":"intact";c.lamps&=~(brokenLamps&15);
   if(c.damageState==="disabled"){c.speed=0;c.braking=true;c.alertUntil=c.alertSince=c.recoverAfter=-1;c.alertLevel=0;c.disabledAt=time;c.lamps=0;
     disabledEvents++;counts.disabled++;c.reason="disabled";
   }else if(c.damageState==="damaged"){c.speed=Math.min(c.speed,cruiseCap(c));c.braking=true;}
   return {id:c.id,previousState:before,state:c.damageState,hp:c.hp,damage:oldHP-c.hp,revision:c.damageRevision,disabled:c.damageState==="disabled"};
 }
 const damageStats=()=>({damageEvents,disabledEvents,damaged:cars.filter(c=>c.damageState==="damaged").length,disabled:cars.filter(c=>c.damageState==="disabled").length,damagedBodies:cars.filter(c=>c.hp<100).map(c=>({id:c.id,hp:c.hp,state:c.damageState,damageCount:c.damageCount,damageAt:c.damageAt,disabledAt:c.disabledAt,lamps:c.lamps,lastKind:c.lastDamageKind,position:[c.x,0,c.z],speed:c.speed,travel:c.travel}))});
 type Intent={target:number;limit:number;reason:TrafficReason};
 const intents:Intent[]=[];
 // All route projections are consumed before advancing the next vehicle.
 // Reuse the 0..22 m samples and each segment's projection coefficients.
 const samples=Array.from({length:12},():Point2=>[0,0]);
 const vx=new Float64Array(12),vz=new Float64Array(12),len2=new Float64Array(12);
 function step(dt:number,ctx:TrafficContext={}){
   dt=clamp(dt,0,.05);if(dt<=0)return;time+=dt;
   intents.length=cars.length;
   if(time>=nextAlarm&&ctx.alarm?.active()){
     nextAlarm=time+.23;
     for(const c of cars){
       if(c.hp<=0)continue;
       const q=ctx.alarm.sample(c.x,c.z);if(!q)continue;
       const x=q.x-c.x,z=q.z-c.z,ahead=x*c.dx+z*c.dz;
       if(time>=c.alertUntil)c.alertSince=time;
       c.panicUntil=time+1.18;c.alertUntil=Math.max(c.alertUntil,time+1.6);
       c.alertLevel=Math.max(c.alertLevel*.9,q.amount);
       if(ahead< -1.1&&q.amount>.23){
         // On a clear exit, roll forward within the certified lane. All
         // independent following, corner, crossing and rubble limits still win.
         if(c.escapeUntil<time)evaded++;
         c.escapeUntil=time+1.08;
         c.bias=clamp((z*c.dx-x*c.dz)*.065,-.215,.215);
       }else if(ahead>1.6&&q.amount>.30){c.escapeUntil=-1;c.bias=0}
     }
   }
   // Two-phase decisions use the same pre-step poses. Physical gap cap prevents
   // following cars from interpenetrating when a lead stops suddenly.
   for(let ci=0;ci<cars.length;ci++){
     const c=cars[ci],r=routes[c.route],cap=cruiseCap(c);
     if(c.damageState==='disabled'||ctx.displaced?.has(c.id)){c.signal=0;intents[ci]={target:0,limit:0,reason:'disabled'};continue;}
     const d0=r.direction(c.arc-2),d1=r.direction(c.arc+3.5);
     // Original CARLA source basis: +X forward, +Y left, +Z up. Measure signed
     // curvature on *this car's* authored lane; wheels and lamp cues never invent a turn.
     const signed=(a:Point2,b:Point2)=>Math.atan2(a[1]*b[0]-a[0]*b[1],a[0]*b[0]+a[1]*b[1]);
     const axleYaw=signed(d0,d1),axleSpan=c.model===0?2.47:2.62;
     const desiredSteering=clamp(Math.atan(axleSpan*axleYaw/5.5)+(time<c.escapeUntil?c.bias-c.slip:-c.slip)*.49,-.55,.55);
     c.steering+=clamp(desiredSteering-c.steering,-1.65*dt,1.65*dt);
     const lead=r.direction(c.arc+clamp(3.5+c.speed*1.45,5,13));
     const anticipate=signed(d0,lead);
     if(Math.abs(anticipate)>.43){c.signal=anticipate>0?1:-1;c.signalUntil=time+.74;}
     else if(time>=c.signalUntil)c.signal=0;
     const turn=Math.acos(clamp(d0[0]*d1[0]+d0[1]*d1[1],-1,1));
     let target=cap*(1-.49*clamp(turn/.6,0,1)),limit=Infinity,reason:TrafficReason='cruise';
     const restrict=(free:number,why:TrafficReason,lead=0)=>{
       if(free<limit)limit=free;
       const allowable=Math.max(0,Math.min(cap,lead+Math.sqrt(2*3.4*Math.max(0,free-.7))));
       if(allowable<target){target=allowable;reason=why;}
     };
     for(const other of cars){if(other===c||other.route!==c.route||ctx.displaced?.has(other.id))continue;
       const d=mod(other.arc-c.arc,r.length);if(d>27)continue;
       const gap=d-c.halfLength-other.halfLength-1.1;
       restrict(gap,'vehicle',other.speed);
       if(gap<4&&other.speed<target){target=Math.max(0,other.speed+gap*.52);reason='vehicle';}
     }
     // Painted crossing yield gates, not physical invisible walls. A car already
     // inside a crossing keeps rolling rather than stopping in the intersection.
     for(const s of r.stops){
       const dist=mod(s.s-c.arc,r.length);if(dist>24||dist<c.halfLength+.12)continue;
       const red=mod(time+s.phase,19)<7.2;
       if(red&&(dist>c.halfLength+1.3||c.speed<1.8))restrict(dist-c.halfLength-.35,'crossing');
     }
     // Local obstacle search is against actual curved route segments.
     const frontProbe=c.halfLength+2;
     const lookLen=Math.min(23,Math.max(9,frontProbe+c.speed*1.7)),sampleCount=1+Math.floor(lookLen/2);
     r.sampleInto(c.arc,samples[0]);
     for(let i=1;i<sampleCount;i++){
       const a=samples[i-1],b=r.sampleInto(c.arc+2*i,samples[i]);
       vx[i]=b[0]-a[0];vz[i]=b[1]-a[1];len2[i]=vx[i]*vx[i]+vz[i]*vz[i]||1;
     }
     const projection=(x:number,z:number)=>{
       let best=Infinity,along=-1;
       for(let i=1;i<sampleCount;i++){const a=samples[i-1],dx=vx[i],dz=vz[i];
         const t=clamp(((x-a[0])*dx+(z-a[1])*dz)/len2[i],0,1);
         const px=x-a[0]-dx*t,pz=z-a[1]-dz*t;
         if(Math.abs(px)>=best||Math.abs(pz)>=best)continue;
         const d=Math.hypot(px,pz);
         if(d<best){best=d;along=lerp((i-1)*2,i*2,t);}
       }return {lateral:best,along};
     };
     for(const o of ctx.obstacles??[]){
       if((o.maxY??1.2)<.05||(o.minY??0)>1.68||(o.x-c.x)**2+(o.z-c.z)**2>(lookLen+o.radius+3)**2)continue;
       const pr=projection(o.x,o.z),front=(o.x-c.x)*c.dx+(o.z-c.z)*c.dz;
       if(pr.lateral<c.halfWidth+o.radius+.28+(time<c.panicUntil?.22:Math.abs(c.slip))&&front>-.5&&pr.along>=0){
         const gap=pr.along-c.halfLength-o.radius-.64;restrict(gap,o.kind);
       }
     }
     // At crossings or shared roads another-route vehicle has a real projected
     // path collision test, not a route-ID shortcut.
     for(const other of cars){
       if(other===c||other.route===c.route||ctx.displaced?.has(other.id)||(other.x-c.x)**2+(other.z-c.z)**2>(lookLen+5)**2)continue;
       const front=(other.x-c.x)*c.dx+(other.z-c.z)*c.dz;
       if(front<=.5)continue;
       const pr=projection(other.x,other.z),parallel=Math.abs(other.dx*c.dx+other.dz*c.dz);
       const otherRadius=lerp(other.halfLength,other.halfWidth,parallel);
       if(pr.lateral<c.halfWidth+otherRadius+.22&&pr.along>0)restrict(pr.along-c.halfLength-otherRadius-1.2,'vehicle',parallel>.8?other.speed*.72:0);
     }
     if(ctx.roadBlocked)for(let i=0;i<sampleCount;i++){
       const q=samples[i];if(!ctx.roadBlocked(q[0],q[1]))continue;
       restrict(2*i-c.halfLength-1,'road');break;
     }
     if(time<c.alertUntil){
       // Grade urgency. Clear a zebra already occupied when there is no
       // physical obstruction; respect the independent lower obstacle limit.
       const clearing=r.stops.some(s=>{const d=mod(s.s-c.arc,r.length);return d<c.halfLength+.12||r.length-d<c.halfLength+2.0;});
       const caution=c.alertLevel>.70?0:cap*(.59-.49*c.alertLevel);
       const escaping=time<c.escapeUntil;
       const desired=clearing?Math.max(1.5,caution):escaping?cap*.97:time<c.panicUntil&&c.alertLevel>.46?0:caution;
       if(desired<target){target=desired;reason='impact';}
     }
     intents[ci]={target,limit,reason};
   }
   for(let ci=0;ci<cars.length;ci++){
     const c=cars[ci],o=intents[ci],old=c.speed;
     if(ctx.displaced?.has(c.id)){c.speed=0;continue;}
     if(c.damageState==='disabled'){c.speed=0;c.reason='disabled';c.braking=true;continue;}
     // Comfortable acceleration; rapid brakes only for nearby actual obstacles.
     c.speed=clamp(lerp(c.speed,o.target,1-Math.exp(-dt*(o.target<c.speed?5.6:1.4))),0,cruiseCap(c));
     const free=Math.max(0,o.limit);
     const move=Math.min(dt*(old+c.speed)*.5,free);
     if(move<dt*c.speed*.75)c.speed=Math.min(c.speed,move/dt);
     if(o.reason!==c.reason&&o.reason!=='cruise')counts[o.reason]++;
     if(o.reason==='impact'&&c.reason!=='impact')panicStops++;
     if(o.reason==='vehicle'&&c.speed<.6)jamSeconds+=dt;
     // The car mesh, probes and physical hull share the same slight offset.
     // No instant changes of lane when stopped, on a bend or at a crater.
     const bias=time<c.escapeUntil&&Math.abs(c.steering)<.12&&o.reason==='cruise'?c.bias:0;
     if(move>0)c.slip=lerp(c.slip,bias,1-Math.exp(-move*.59));
     c.reason=o.reason;c.braking=o.target<old-.15||c.speed<.55&&o.reason!=='cruise';
     c.arc=mod(c.arc+move,routes[c.route].length);c.travel+=move;pose(c);
   }
 }
 function restore(id:string){
   const c=cars.find(v=>v.id===id);
   if(!c||c.damageState!=='disabled')return false;
   c.hp=100;c.speed=0;c.damageRevision++;c.damageState='intact';c.disabledAt=-1;
   c.damageAt=-1;c.lamps=15;c.lastDamageKind=null;c.reason='cruise';c.braking=true;
   // Rejoin the lane from rest on the next normal traffic step. The regular
   // car-following and pedestrian safety rules still own acceleration.
   return true;
 }
 return {cars,routes,step,reset,restore,impact,alert,damageById,damageStats,clock:()=>time,stats:()=>({time,evaded,jamSeconds,panicStops,damage:damageStats(),vehicles:cars.length,moving:cars.filter(c=>c.speed>1).length,stopped:cars.filter(c=>c.speed<.6).length,yields:{...counts},impactEvents,totalDistance:cars.reduce((s,c)=>s+c.travel,0),slowest:Math.min(...cars.map(c=>c.travel)),maxSpeed:Math.max(...cars.map(c=>c.speed)),agents:cars.map(c=>({id:c.id,route:c.route,model:c.model,position:[c.x,0,c.z],heading:[c.dx,0,c.dz],speed:c.speed,travel:c.travel,slip:c.slip,escaping:time<c.escapeUntil,reason:c.reason,braking:c.braking,steeringRad:c.steering,turnSignal:c.signal,alerted:c.alertUntil>time,alertLevel:c.alertUntil>time?c.alertLevel:0,alertRemaining:Math.max(0,c.alertUntil-time),hp:c.hp,damageState:c.damageState,damageCount:c.damageCount,disabledAt:c.disabledAt,lamps:c.lamps,lastDamageKind:c.lastDamageKind}))})};
}
