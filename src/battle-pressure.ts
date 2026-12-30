/** Local street alarm sustained by actual attacks or physical impacts.
 * It is deliberately incapable of changing health, score, or world state. */
type Point={x:number;y:number;z:number};
type Source='charge'|'shot'|'contact'|'collapse'|'cast'|'wreck';
type Cell=Point&{kind:Source;radius:number;level:number;life:number;age:number};
export type Hazard={x:number;z:number;amount:number;distance:number};
export type Alarm=ReturnType<typeof createBattlePressure>;
const clamp=(v:number)=>Math.min(1,Math.max(0,v));
export function createBattlePressure(){
 const zones:Cell[]=[];
 let peak=0,pulses=0,merges=0,clock=0;
 const weight=(q:Cell)=>q.level*Math.min(1,Math.max(0,(q.life-q.age)/(.68*q.life)));
 function pulse(kind:Source,p:Point,raw:number){
   if(!Number.isFinite(p.x+p.y+p.z+raw)||p.y>26||raw<.12)return;
   const height=Math.max(0,p.y-2),level=clamp(raw)*(1-height*.019);
   const radius=(kind==='charge'?11:kind==='cast'?13:kind==='collapse'?22:kind==='wreck'?15:18)*(.58+.66*level);
   const life=kind==='charge'?1.35:kind==='shot'?4.5:kind==='collapse'?8.2:kind==='cast'?3.2:5.8;
   let weakest=0,low=Infinity;
   pulses++;
   for(let i=0;i<zones.length;i++){
     const q=zones[i],w=weight(q);
     if((p.x-q.x)**2+(p.z-q.z)**2<20&&q.kind===kind){
       q.x+=(p.x-q.x)*.48;q.z+=(p.z-q.z)*.48;q.y=p.y;
       q.level=Math.max(level,w*.95);q.age=0;q.radius=Math.max(q.radius*.96,radius);
       merges++;return;
     }
     if(w<low){low=w;weakest=i}
   }
   const entry:Cell={kind,x:p.x,y:p.y,z:p.z,level,radius,life,age:0};
   if(zones.length<18)zones.push(entry);else if(level>low)zones[weakest]=entry;
   peak=Math.max(peak,zones.length);
 }
 function sample(x:number,z:number):Hazard|undefined{
   let amount=.14,strongest:Cell|undefined,d=0;
   for(const q of zones){
     const ds=(q.x-x)**2+(q.z-z)**2;
     if(ds>q.radius*q.radius)continue;
     const influence=weight(q)*(1-ds/(q.radius*q.radius));
     if(influence>amount){amount=influence;strongest=q;d=ds}
   }
   if(strongest)return {x:strongest.x,z:strongest.z,distance:Math.sqrt(d),amount};
 }
 function step(dt:number){
   if(dt<=0||!Number.isFinite(dt))return;
   clock+=dt;
   for(let i=zones.length-1;i>=0;i--){const q=zones[i];q.age+=dt;if(q.age>=q.life)zones.splice(i,1)}
 }
 function reset(){zones.length=peak=pulses=merges=clock=0}
 return {pulse,sample,step,reset,active:()=>zones.length>0,stats:()=>({active:zones.length,peak,pulses,merges,clock})};
}
