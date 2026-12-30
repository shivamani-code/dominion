import {Vector3 as V,Quaternion} from 'three';
import {launchVelocity} from './bind-launch.ts';
import type {TrafficState} from './traffic-sim.ts';
import {raycastCityBounds,type CityRayHit} from './city-damage.ts';

type Body={id:string;position:V;rotation:Quaternion;half:V};
export type CarPorts={
 wall:(p:V,d:V,n:number)=>number|undefined;
 enemy:(p:V,d:V,n:number)=>CityRayHit|undefined;
 impact:(id:string,p:V,d:V,speed:number,hit?:CityRayHit)=>void;
};
type Load={i:number;p:V;v:V;goal:V;phase:'hold'|'pending'|'fly'|'fall'|'rest';age:number;slot:number};
const down=new V(0,-1,0);
export function bindTraffic(cars:TrafficState[],bodies:Body[],ports?:CarPorts){
 const loads=new Map<string,Load>(),displaced=new Set<string>();
 function grab(at:V,dir:V){
   if(!ports)return 0;
   const held=[...loads.values()].filter(l=>l.phase==='hold');
   // Lock to actual vehicles close to the acquisition point. Leave room
   // between chassis and keep the middle lane clear for smaller rubble.
   const focus=at.clone();focus.y-=2.65;
   if(held.length<2){
     const nearby=bodies.map((b,i)=>({i,d:b.position.distanceTo(focus)}))
       .filter(q=>q.d<5.6).sort((a,b)=>a.d-b.d);
     for(const {i} of nearby){
       const b=bodies[i],old=loads.get(b.id);
       if(old&&old.phase!=='rest')continue;
       const ray=b.position.clone().sub(at),len=ray.length();
       if(len>.3&&(ports.wall(at,ray.normalize(),len)??len)<len-.3)continue;
       const l:Load={i,p:b.position.clone(),v:new V(),goal:at.clone(),phase:'hold',age:0,slot:held.length};
       loads.set(b.id,l);displaced.add(b.id);held.push(l);
       if(held.length===2)break;
     }
   }
   const side=new V(-dir.z,0,dir.x).normalize();
   for(const l of held){
     l.goal.copy(at).addScaledVector(side,(l.slot?1:-1)*(held.length>1?2.45:1.65));
     l.goal.y+=.52;
   }
   return held.length;
 }
 function release(){for(const l of loads.values())if(l.phase==='hold')l.phase='pending'}
 function launch(dir:V,goal:V|undefined,scatter:boolean){
   let count=0;
   const pair=[...loads.values()].filter(l=>l.phase==='pending').length>1;
   const side=new V(-dir.z,0,dir.x).normalize();
   for(const l of loads.values())if(l.phase==='pending'){
     l.phase='fly';l.age=0;count++;
     const aim=goal?.clone();
     if(aim){
       const floor=ports?.wall(aim.clone().addScaledVector(down,-1),down,2);
       if(floor!==undefined)aim.y+=Math.max(0,1+specBottom(l.i)-floor);
       if(pair)aim.addScaledVector(side,(l.slot?1:-1)*1.14);
     }
     l.v.copy(launchVelocity(l.p,dir,aim,43));
     if(scatter)l.v.multiplyScalar(.45).addScaledVector(new V(-dir.z,.45,dir.x),l.slot?12:-12);
   }
   return count;
 }
 function step(dt:number){
   if(!ports||dt<=0)return;
   for(const [id,l] of loads){
     if(l.phase==='rest')continue;
     const c=cars[l.i],b=bodies[l.i],p=l.p;
     if(l.phase==='pending'){l.phase='fall';l.v.multiplyScalar(.18)}
     const holding=l.phase==='hold',flying=l.phase==='fly';
     l.age+=dt;
     if(holding){
       const wanted=l.goal.clone().sub(p).multiplyScalar(8).clampLength(0,22);
       l.v.lerp(wanted,1-Math.exp(-13*dt));
     }else l.v.y-=9.81*dt;
     const speed=l.v.length(),dir=l.v.clone().normalize();
     const heading=Math.atan2(c.dz,c.dx);
     if(holding||flying){
       const d=holding?l.goal.clone().sub(p):dir;
       if(Math.hypot(d.x,d.z)>.35){
         const turn=Math.atan2(d.z,d.x)-heading;
         const yaw=heading+Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-6*dt));
         c.dx=Math.cos(yaw);c.dz=Math.sin(yaw);
       }
     }
     const extent=Math.abs(c.dx*dir.x+c.dz*dir.z)*b.half.x+
       Math.abs(c.dz*dir.x-c.dx*dir.z)*b.half.y+Math.abs(dir.y)*b.half.z;
     const travel=speed*dt,span=travel+extent;
     // Project the front face onto the motion axis. A separate vertical
     // probe handles landing without catching the road on shallow dives.
     const wall=speed>.001?(ports.wall(p,dir,span)??Infinity):Infinity;
     let hit:CityRayHit|undefined;
     if(flying){
       const lateral=new V(-dir.z,0,dir.x).normalize();
       for(const offset of [0,-.82,.82]){
         const probe=p.clone().addScaledVector(lateral,offset*b.half.y);
         const n=Math.min(span,wall,hit?.distance??Infinity,ports.wall(probe,dir,span)??Infinity);
         const candidate=ports.enemy(probe,dir,n);
         if(candidate)hit=candidate;
         for(const other of bodies){
           if(other.id===id||other.position.distanceToSquared(probe)>36)continue;
           const state=loads.get(other.id);
           if(state&&state.phase!=='rest')continue;
           const car=raycastCityBounds(other.id,'metal',probe,dir,Math.min(n,hit?.distance??Infinity),
             {center:other.position,half:other.half,rotation:other.rotation});
           if(car)hit=car;
         }
       }
     }
     const limit=Math.min(wall,hit?.distance??Infinity);
     const step=Math.max(0,Math.min(travel,limit-extent));
     p.addScaledVector(dir,step);
     const bottom=specBottom(l.i),height=ports.wall(p,down,bottom+.08);
     const grounded=height!==undefined&&height<=bottom+.025&&l.v.y<=0;
     if(grounded)p.y+=bottom-height!;
     if(limit<=span||grounded){
       if(flying&&speed>5){
         const contact=hit?new V().copy(hit.point):grounded?p.clone().addScaledVector(down,bottom):p.clone().addScaledVector(dir,limit-step);
         l.phase='fall';ports.impact(id,contact,dir,speed,hit);
       }
       if(!holding)l.phase=grounded||dir.y<-.92?'rest':'fall';
       if(grounded)l.v.y=0;
       if(limit<=span)l.v.setScalar(0);
     }
     c.x=p.x;c.z=p.z;c.speed=0;
   }
 }
 function specBottom(i:number){return bodies[i].half.z+.02}
 function visual(){
   return [...loads.values()].filter(l=>l.phase==='hold'||l.phase==='fly'&&l.age<.32)
     .map(l=>({...bodies[l.i],velocity:l.v,mode:l.phase==='hold'?'bind' as const:'outgoing' as const}));
 }
 function burst(center:V,radius:number){
   if(!ports)return 0;
   let count=0;
   for(const [i,b] of bodies.entries()){
     const d=b.position.clone().sub(center),len=d.length();
     if(len>=radius||len<.01||(ports.wall(center,d.normalize(),len)??len)<len-.35)continue;
     const power=1-len/radius;
     d.y=0;d.normalize().multiplyScalar(9+19*power);d.y=4+8*power;
     loads.set(b.id,{i,p:b.position.clone(),v:d,goal:b.position.clone(),phase:'fly',age:0,slot:0});
     displaced.add(b.id);count++;
   }
   return count;
 }
 return {burst,loads,displaced,grab,release,launch,step,visual,reset(){loads.clear();displaced.clear()}};
}
