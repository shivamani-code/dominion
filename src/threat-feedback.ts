import {Camera,Vector3} from 'three';
import type {MotionMode} from './camera-feel.ts';
import type {GuardGroundRay} from './guard-contact-effects.ts';

export type ThreatUnit={id:string;p:Vector3;muzzle:Vector3;subject:string;hp:number;charge:number;frozen?:boolean;bound?:boolean;stun?:number};
export type ThreatShot={owner:string;pos:Vector3;vel:Vector3;stasisHeld?:boolean};
export type ThreatSoundFrame={id:string;kind:'charge'|'shot';point:Vector3;urgency:number};
type Indicator={id:string;kind:'charge'|'shot'|'damage';angle:number;strength:number;progress:number;amount?:number};
const clamp=(n:number,a=0,b=1)=>Math.min(b,Math.max(a,n)),finite=(v:Vector3|undefined)=>!!v&&Number.isFinite(v.x+v.y+v.z);
const front=-Math.PI/2;
/** Convert a read-only source bearing to screen-space annulus.
 * Camera-local up/right follow the actual rendered camera, rear maps to
 * lower hemisphere even when its world elevation is equal to the camera. */
export function warningAngle(camera:Camera,sourceDir:Vector3){
 const m=camera.matrixWorldInverse.elements;
 const x=m[0]*sourceDir.x+m[4]*sourceDir.y+m[8]*sourceDir.z;
 const y=m[1]*sourceDir.x+m[5]*sourceDir.y+m[9]*sourceDir.z;
 const rear=m[2]*sourceDir.x+m[6]*sourceDir.y+m[10]*sourceDir.z>0;
 const vertical=rear?Math.abs(y)+.74:-(Math.abs(y)<.12&&Math.abs(x)<.18?.36:y);
 return Math.hypot(x,vertical)<.014?front:Math.atan2(vertical,x);
}
export function createThreatFeedback(ray?:GuardGroundRay){
 const chest=new Vector3(),diff=new Vector3(),temp=new Vector3(),shotDir=new Vector3();
 const warnings:Indicator[]=[];let clock=0,shotSerial=0,lastDamage=0,lastDamageTime=-10,damage=0,hasDirection=false;
 let primary:ThreatSoundFrame|undefined,damageCount=0,candidateCount=0,pathChecks=0,damageStrength=0,peakDamage=0;
 const shotIds=new WeakMap<ThreatShot,string>(),pathCache=new Map<string,{clear:boolean;t:number;a:Vector3;b:Vector3}>();
 const recentHits:{time:number;strength:number;direction:Vector3|null;amount:number}[]=[];
 function clear(){warnings.length=0;primary=undefined;damageStrength=0;recentHits.length=0;lastDamage=damage=0;lastDamageTime=-10;pathCache.clear();candidateCount=0;hasDirection=false}
 function reset(){clear();clock=damageCount=pathChecks=peakDamage=0}
 function armorHit(_point:Vector3,incoming:Vector3|undefined,hpLoss:number){
   if(!Number.isFinite(hpLoss)||hpLoss<=0)return false;
   const bearing=finite(incoming)&&incoming!.lengthSq()>1e-5?incoming!.clone().normalize().negate():null;
   const amount=Math.min(100,hpLoss),strength=clamp(.26+amount/45,.26,.94);
   recentHits.push({time:clock,strength,direction:bearing,amount});if(recentHits.length>3)recentHits.shift();
   damageCount++;lastDamageTime=clock;lastDamage=amount;hasDirection=!!bearing;
   damage=Math.max(damage*.7,strength);peakDamage=Math.max(peakDamage,damage);return true;
 }
 function clearPath(id:string,a:Vector3,b:Vector3){
   if(!ray)return true;
   const prior=pathCache.get(id);
   if(prior&&clock-prior.t<.14&&prior.a.distanceToSquared(a)<1.64&&prior.b.distanceToSquared(b)<1.21)return prior.clear;
   const len=diff.subVectors(b,a).length();let clear=true;
   if(len>.45){
     diff.divideScalar(len);
     // A read-only world occlusion probe, never an actor collider/damage ray.
     const reach=ray(a,diff,Math.max(.01,len-.48));pathChecks++;
     clear=!(reach!==undefined&&Number.isFinite(reach)&&reach<len-.52);
   }
   if(pathCache.size>=32)pathCache.delete(pathCache.keys().next().value!);
   pathCache.set(id,{clear,t:clock,a:a.clone(),b:b.clone()});return clear;
 }
 function update(dt:number,camera:Camera,feet:Vector3,units:readonly ThreatUnit[],shots:readonly ThreatShot[],paused:boolean,mode:MotionMode){
   if(paused){clear();return}
   if(!finite(feet)){clear();return}
   const step=clamp(Number.isFinite(dt)?dt:0,0,.10);clock+=step;warnings.length=0;
   while(recentHits.length&&clock-recentHits[0].time>=.82)recentHits.shift();
   damage*=Math.exp(-step*5.6);damageStrength=mode==='full'?damage:0;
   for(const h of recentHits){
     const t=clock-h.time,opacity=h.strength*Math.pow(clamp(1-t/.82),1.6);
     if(h.direction){warnings.push({id:'armor-'+h.time,kind:'damage',angle:warningAngle(camera,h.direction),strength:opacity,progress:1,amount:h.amount});}
     else {
       // Physical damage is known but direction isn't. Use two symmetric
       // markers, never pretend an attacker approached from the front.
       for(const angle of [0,Math.PI])warnings.push({id:'armor-'+h.time+':'+angle,kind:'damage',angle,strength:opacity*.60,progress:1,amount:h.amount});
     }
   }
   chest.copy(feet);chest.y+=1.12;
   const candidates:ThreatSoundFrame[]=[];
   for(const u of units){
     if(!u.id||u.subject!=='player'||u.hp<=0||u.charge<.12||u.frozen||u.bound||(u.stun??0)>0||!finite(u.p)||!finite(u.muzzle))continue;
     const d=chest.distanceTo(u.p);if(d<.35||d>37)continue;
     const urgency=clamp(.17+.83*u.charge);
     candidates.push({id:'lock:'+u.id,kind:'charge',point:u.muzzle,urgency});
   }
   // Show a warning only for a real enemy shot approaching the current
   // player's chest, not a cosmetic particle, ally projectile or frozen bolt.
   for(const s of shots){
     if(s.owner!=='enemy'||s.stasisHeld||!finite(s.pos)||!finite(s.vel))continue;
     const len2=s.vel.lengthSq(),d2=diff.subVectors(chest,s.pos).lengthSq();
     if(len2<.04||d2>22**2)continue;
     const remaining=diff.dot(s.vel)/len2;if(remaining<0||remaining>.98)continue;
     temp.copy(s.pos).addScaledVector(s.vel,remaining);
     if(temp.distanceToSquared(chest)>1.40**2)continue;
     let id=shotIds.get(s);if(!id){id='incoming:'+ ++shotSerial;shotIds.set(s,id)}
     candidates.push({id,kind:'shot',point:s.pos,urgency:clamp(.58+.42*(1-remaining/.98))});
   }
   candidateCount=candidates.length;
   candidates.sort((a,b)=>b.urgency-a.urgency);
   const current:ThreatSoundFrame[]=[];
   // Occlusion work is bounded by candidate count and short time cache. No
   // re-probe all city actors or every shot in the array at render frequency.
   for(const c of candidates.slice(0,3)){
     if(!clearPath(c.id,c.point,chest))continue;
     const source=shotDir.subVectors(c.point,chest);if(source.lengthSq()<.005)continue;
     const angle=warningAngle(camera,source.normalize());
     if(warnings.some(w=>w.kind!=='damage'&&Math.abs(Math.atan2(Math.sin(w.angle-angle),Math.cos(w.angle-angle)))<.19))continue;
     current.push(c);warnings.push({id:c.id,kind:c.kind,angle,strength:c.kind==='shot'?.9:clamp(.32+.62*c.urgency),progress:c.urgency});
   }
   // Snapshot a point so later mutation by the NPC/shot cannot displace the
   // sound cue between this view pass and the audio update.
   primary=current[0]?{...current[0],point:current[0].point.clone()}:undefined;
 }
 function stats(){return {damageCount,peakDamage,lastDamage,lastDamageTime,directionalDamage:hasDirection,damageStrength,threatCandidates:candidateCount,pathChecks,indicators:warnings.map(w=>({...w})),primary:primary?{id:primary.id,kind:primary.kind,urgency:primary.urgency,point:primary.point.toArray()}:null}}
 return {update,armorHit,reset,stats,sound:()=>primary,indicators:()=>warnings,damage:()=>damageStrength};
}
type PaintState={indicators:readonly Indicator[];damage:number};
/** Annulus deliberately avoids the center ray, upper HUD and lower status
 * widgets. Rich but restrained: warning arc and readable committed strike
 * shape, only recent real damage darkens the very outer image. */
export function paintThreatOverlay(g:CanvasRenderingContext2D,w:number,h:number,s:PaintState,mode:MotionMode){
 g.clearRect(0,0,w,h);
 if(s.damage>.008&&mode==='full'){
   const fade=clamp(s.damage*.39,0,.33),r=Math.hypot(w,h)*.52,grad=g.createRadialGradient(w*.5,h*.5,h*.31,w*.5,h*.5,r);
   grad.addColorStop(0,'rgba(34,3,5,0)');grad.addColorStop(.66,'rgba(47,7,7,.0)');grad.addColorStop(1,'rgba(100,12,8,'+fade.toFixed(3)+')');g.fillStyle=grad;g.fillRect(0,0,w,h);
 }
 const radius=Math.min(w,h)*.162,cx=w*.5,cy=h*.5;
 function arc(a:number,b:number,r:number,thickness:number,clr:string){g.strokeStyle=clr;g.lineWidth=thickness;g.beginPath();g.arc(cx,cy,r,a,b);g.stroke()}
 for(const t of s.indicators){
   const hit=t.kind==='damage',shot=t.kind==='shot',a=t.angle,thick=hit?4.3:shot?2.9:2.2;
   const alpha=clamp(t.strength*(mode==='reduced'?.85:1),0,1);
   if(alpha<.035)continue;
   g.globalAlpha=alpha;g.lineCap='butt';
   const span=hit?.53:shot?.38:.33,r=radius+(hit?5:0),tint=hit?'#ff674c':shot?'#ff9460':'#f6c888';
   arc(a-span,a+span,r,thick+4,'rgba(14,10,8,.75)');
   arc(a-span,a+span,r,thick,tint);
   if(!hit&&!shot){
     // Charging warning has proportionally growing outer edge; at reduced
     // or off this is a static positional marker, no alternating flashes.
     arc(a-span,a-span+span*2*t.progress,r+5,1.6,tint);
   }
   for(const d of [-1,1]){
     const t0=a+d*span;
     g.strokeStyle=tint;g.lineWidth=1.65;g.beginPath();g.moveTo(cx+Math.cos(t0)*(r+1),cy+Math.sin(t0)*(r+1));
     g.lineTo(cx+Math.cos(t0+d*.035)*(r+(hit?9:6)),cy+Math.sin(t0+d*.035)*(r+(hit?9:6)));g.stroke();
   }
   if(hit){const t0=a,rr=r+14;g.fillStyle=tint;g.beginPath();g.moveTo(cx+Math.cos(t0)*rr,cy+Math.sin(t0)*rr);g.lineTo(cx+Math.cos(t0-.028)*(rr+6),cy+Math.sin(t0-.028)*(rr+6));g.lineTo(cx+Math.cos(t0+.028)*(rr+6),cy+Math.sin(t0+.028)*(rr+6));g.closePath();g.fill()}
 }
 g.globalAlpha=1;
}
export function createThreatOverlay(){
 let canvas:HTMLCanvasElement|undefined,context:CanvasRenderingContext2D|null=null,visible=false;
 function hide(){if(visible&&canvas)canvas.hidden=true;visible=false}
 function render(state:PaintState,mode:MotionMode,paused:boolean){
   if(paused||(!state.indicators.length&&state.damage<.008)){hide();return}
   if(typeof document==='undefined')return;
   if(document.querySelector('.doom-hud[data-hud-hidden="yes"]')){hide();return}
   const root=document.getElementById('app');if(!root)return;
   if(!canvas){
     canvas=document.createElement('canvas');canvas.id='dominion-threat-optics';canvas.setAttribute('aria-hidden','true');
     canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:4;pointer-events:none;touch-action:none;';root.appendChild(canvas);context=canvas.getContext('2d');
   }
   if(!context)return;
   const width=Math.max(200,Math.min(1600,root.clientWidth)),height=Math.max(120,Math.round(width*Math.max(.06,root.clientHeight)/Math.max(1,root.clientWidth)));
   if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
   if(!visible){canvas.hidden=false;visible=true}
   paintThreatOverlay(context,width,height,state,mode);
 }
 return {render,hide,dispose:()=>{canvas?.remove();canvas=undefined;context=null;visible=false}};
}
