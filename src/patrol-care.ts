import {Vector3} from 'three';
import type {CityDamageTransition} from './city-damage.ts';
import type {PatrolCareer} from './patrol-career.ts';

export type Citizen=Readonly<{id:string;x:number;y?:number;z:number;dx:number;dz:number;speed:number;hp:number}>;
export type Assistance='rescue'|'repair';
export type Distress={id:string;kind:Assistance;point:Vector3;caused:boolean;age:number};
export type CarePorts={
 career:PatrolCareer;
 actors:(kind:Assistance)=>readonly Citizen[];
 visible:(origin:Vector3,to:Vector3,id:string)=>boolean;
 restore:(kind:Assistance,id:string)=>boolean;
 pose:(event:'reach'|'release'|'cancel',kind:Assistance,p:Vector3)=>void;
 inform:(label:string)=>void;
};
export type CareFrame={player:Vector3;grounded:boolean;busy:boolean;health:number};
const range=(k:Assistance)=>k==='rescue'?3.35:4.1;
const duration=(k:Assistance)=>k==='rescue'?1.12:1.56;

/** Associates a response with the actual downed actor. Incidents end only
 * when the simulation accepts aid or that actor ceases to be incapacitated. */
export function createCare(port:CarePorts){
 const pending=new Map<string,Distress>();
 let nearest:Distress|undefined,active:Distress|undefined,held=false,age=0,previousHealth=100;
 let done=0,interrupted=0,last:{id:string;kind:Assistance;credited:boolean}|undefined;
 const eye=new Vector3();
 function notice(hit:CityDamageTransition){
   if(hit.damage<=0||hit.hp>0||pending.has(hit.id)||!(hit.state==='defeated'||hit.state==='disabled'))return;
   const kind:Assistance=hit.actor==='pedestrian'?'rescue':'repair';
   const caused=!hit.sourceId?.startsWith('interceptor:');
   pending.set(hit.id,{id:hit.id,kind,point:new Vector3().copy(hit.point),caused,age:0});
   if(caused)port.career.add('collateral');
   port.inform(kind==='rescue'?'Civilian needs aid':'Vehicle disabled');
 }
 function cancel(){
   held=false;age=0;
   if(active){port.pose('cancel',active.kind,active.point);interrupted++;active=undefined}
 }
 function hold(on:boolean){
   if(!on){cancel();return}
   if(!nearest||active)return;
   held=true;age=0;active=nearest;port.pose('reach',active.kind,active.point);
 }
 function step(dt:number,f:CareFrame){
   const hurt=f.health<previousHealth;
   previousHealth=f.health;nearest=undefined;
   let min=Infinity;
   const able=!hurt&&f.grounded&&!f.busy&&f.health>0;
   eye.copy(f.player);eye.y+=1.27;
   for(const [id,event] of pending){
     const actor=port.actors(event.kind).find(a=>a.id===id);
     if(!actor||actor.hp>0){pending.delete(id);continue}
     event.age+=dt;
     event.point.set(actor.x,(actor.y??0)+(event.kind==='rescue'?.31:.86),actor.z);
     if(!able||active&&active!==event||event.age<.48)continue;
     const dist=f.player.distanceTo(event.point);
     if(dist>range(event.kind)||dist>=min||!port.visible(eye,event.point,id))continue;
     min=dist;nearest=event;
   }
   if(!active)return;
   if(nearest!==active||!held){cancel();return}
   age+=dt;
   if(age<duration(active.kind))return;
   const {kind,id,point,caused}=active;
   if(!port.restore(kind,id)){cancel();return}
   if(!caused)port.career.add(kind==='rescue'?'rescues':'repairs');
   pending.delete(id);done++;last={id,kind,credited:!caused};
   active=nearest=undefined;held=false;age=0;
   port.pose('release',kind,point);
   port.inform(kind==='rescue'?'Civilian safe':'Vehicle restored');
 }
 function reset(){
   cancel();pending.clear();nearest=last=undefined;age=done=interrupted=0;previousHealth=100;
 }
 function state(){return {near:nearest?.id,kind:nearest?.kind,progress:active?age/duration(active.kind):0,working:!!active,
   done,interrupted,last,incidents:[...pending.values()].map(({id,kind,point,caused,age})=>({id,kind,point:point.toArray(),caused,age}))}}
 return {notice,cancel,hold,step,reset,state,working:()=>!!active,active:()=>active,incidents:()=>pending.values(),pending:()=>pending.size};
}
export type PatrolCare=ReturnType<typeof createCare>;
