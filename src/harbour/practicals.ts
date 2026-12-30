import * as T from 'three';
import {harbourPolish,harbourCinema} from './polish.ts';
import {crosslight,type SkyAim} from './cinema-light.ts';
import type {Member,Point,Side} from './kit.ts';
import type {TimeOfDay,Quality} from '../lighting.ts';

type Emitter={owner:Member,at:T.Vector3,color:T.Color,distance:number,power:number,rank:number};
type Slot={lamp:T.PointLight,source?:Emitter,gain:number};

// Fixed light count on each quality preset. The screen itself and its
// spill socket have the same owner. No scans over the city graph per frame.
export class Practicals{
 private sources=new Map<Member,Emitter>();
 private slots:Slot[]=[];
 private nearby:Emitter[]=[];
 private mode:TimeOfDay='day';
 private daylight=0;
 private phase=0;
 private dirty=true;
 constructor(root:T.Group){
  for(let i=0;i<3;i++){
   const lamp=new T.PointLight(0xffffff,0,10,2);
   lamp.name='Harbour / shop spill '+i;lamp.visible=false;lamp.castShadow=false;
   root.add(lamp);this.slots.push({lamp,gain:0})
  }
 }
 add(owner:Member,c:Point,s:Side,width:number,height:number,color:T.Color,flat:boolean){
  if(!/^(?:Street display|Terrace screen|Backlit fascia|Corner marquee|Projecting neon blade|Tide board|Lantern|Service kiosk|Ferry departures|Bay Line diagram|Street canopy|Night market eave|Market counter|Lobby luminaire|Pendant lamp|Garden nameplate|Platform departures|Central station fascia|Museum entablature|Garden reception|Market lantern|Orbital hub)$/.test(owner.role))return;
  if(flat&&this.sources.has(owner))return;
  const big=owner.role.includes('display')||owner.role.includes('screen');
  const reach=big?1.32:.46;
  const point=new T.Vector3(...c);
  if(flat){
   point.y=owner.box.min.y-.18;
   if(owner.role==='Market counter')point.y=owner.box.max.y+.46;
  }else{
   point.x+=[0,reach,0,-reach][s];point.z+=[reach,0,-reach,0][s];
   if(big)point.y=Math.min(point.y,owner.box.min.y+1.32)
  }
  const power=big?18:owner.role==='Lantern'?1.9:Math.min(9,1.3+width*height*.21);
  const distance=big?12.5:Math.min(8.3,4.1+width*.46);
  this.sources.set(owner,{owner,at:point,color:color.clone().lerp(new T.Color(1,.83,.69),.095),distance,power,rank:0})
 }
 setTime(time:TimeOfDay){
  this.mode=time;this.daylight=({day:.07,morning:.12,evening:.78,night:1})[time];
  this.dirty=true
 }
 update(p:T.Vector3,dt:number,quality:Quality,full=false){
  const limit=quality==='low'?0:quality==='high'?3:2;
  const dark=this.mode==='night'||this.mode==='evening';
  // A single faint lamp makes every Standard material evaluate another
  // light on a sunny afternoon. Keep the local irradiance grid instead.
  const n=dark?limit:quality==='medium'&&!full?0:Math.min(limit,1);
  this.phase-=dt;
  if(this.dirty||this.phase<=0){
   this.dirty=false;this.phase=.102;
   this.nearby.length=0;
   if(n)for(const e of this.sources.values()){
    if(e.owner.part?.loose)continue;
    const d=e.at.distanceToSquared(p);
    if(d>38*38)continue;
    const held=this.slots.some(slot=>slot.source===e);
    e.rank=(d+8)*(held?.79:1)/Math.sqrt(e.power);
    this.nearby.push(e)
   }
   this.nearby.sort((a,b)=>a.rank-b.rank);this.nearby.length=Math.min(n,this.nearby.length)
  }
  for(const [i,slot] of this.slots.entries()){
   // Three specializes every lit shader by light count. Keep the same
   // slots across sky switches and zero their output when inactive.
   const lamp=slot.lamp;lamp.visible=i<limit;
   if(i>=n){slot.gain=lamp.intensity=0;slot.source=undefined;continue}
   if(slot.source?.owner.part?.loose){
    slot.source=undefined;slot.gain=lamp.intensity=0;this.dirty=true;
   }
   if(slot.source&&!this.nearby.includes(slot.source)){
    slot.gain=Math.max(0,slot.gain-dt*6.2);
    if(!slot.gain)slot.source=undefined
   }
   if(!slot.source){
    const next=this.nearby.find(e=>!e.owner.part?.loose&&!this.slots.some(other=>other.source===e));
    if(!next){lamp.intensity=0;continue}
    slot.source=next;lamp.position.copy(next.at);lamp.color.copy(next.color);lamp.distance=next.distance
   }
   const e=slot.source;
   if(this.nearby.includes(e))slot.gain=Math.min(1,slot.gain+dt*5.1);
   const fade=1-T.MathUtils.smoothstep(e.at.distanceTo(p),19,38);
   // Light the pavement and the nearest edge of the canopy. Reduce
   // saturated spill as the viewer approaches a backlit sign.
   const power=harbourPolish&&dark?(e.distance>10?.79:1.15):1;
   lamp.intensity=e.power*power*this.daylight*slot.gain*fade
  }
 }
}

// Keep the measured solar direction and existing HDR probe in agreement.
// Allow the sunlit walls and the cooler sheltered pavement to read separately.
export function applyHarbourSky(scene:T.Scene,sun:T.DirectionalLight,hemi:T.HemisphereLight,
 rim:T.DirectionalLight,time:TimeOfDay,orientSky?:(azimuthOffset:number,aim?:SkyAim)=>void){
 if(harbourCinema)return crosslight(scene,sun,hemi,rim,time,orientSky);
 if(harbourPolish){
  // Spawn looks toward -Z. Trace across the arcade from the east at
  // breakfast and above the western cornice in daylight. Keep the real
  // disk altitude and turn the visible sky, reflection and key together.
  orientSky?.(time==='day'?-1.37:time==='morning'?1.95:0);
  if(time==='day'||time==='morning'){
   const early=time==='morning';
   hemi.color.set(early?0xc2dbf3:0xc8def4);hemi.groundColor.set(early?0x997b6d:0xa08c78);
   hemi.intensity=early?.43:.39;
   sun.color.set(early?0xffe3be:0xfff1dd);sun.intensity=early?2.47:3.65;
   sun.shadow.intensity=early?.9:1;
   sun.shadow.radius=early?1.66:1.12;
   rim.color.set(0xbdddf4);rim.intensity=early?.11:.085;
   scene.backgroundIntensity=early?.904:.942;scene.environmentIntensity=early?.716:.776;
  }else if(time==='night'){
   hemi.color.set(0x91b8e8);hemi.groundColor.set(0x815568);hemi.intensity=.292;
   sun.color.set(0xb0ceff);sun.intensity=.415;sun.shadow.intensity=.83;
   rim.color.set(0x83cfea);rim.intensity=.116;scene.environmentIntensity=.361
  }else{
   hemi.groundColor.set(0xb38573);rim.color.set(0x99cef3);rim.intensity=.107;
  }
  return
 }
 if(time==='day'||time==='morning'){
  const early=time==='morning';
  hemi.color.set(early?0xbfd8ee:0xc6def4);hemi.groundColor.set(0x8f796a);
  hemi.intensity=early?.418:.448;
  sun.color.set(early?0xffe7c5:0xffefd9);sun.intensity=early?2.86:3.42;
  sun.shadow.intensity=early?.955:1;
  rim.color.set(0xb7dcff);rim.intensity=.16;
  scene.backgroundIntensity=early?.98:1.02;scene.environmentIntensity=early?.758:.851;
 }else if(time==='night'){
  hemi.color.set(0x87b3e2);hemi.groundColor.set(0x765670);hemi.intensity=.29;
  sun.color.set(0xadcaff);sun.intensity=.52;rim.color.set(0x8bdbfa);rim.intensity=.145;
  scene.environmentIntensity=.39;
 }else{
  rim.color.set(0x95c9f3);rim.intensity=.15;
 }
}
