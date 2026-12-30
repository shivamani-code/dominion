import {harbourPolish} from './polish.ts';
import type {HarbourKit,Point,Member,Side} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {bronze,nickel,coal,soot,steel,blueblack,pair,rolled} from './sections.ts';

type Car=Readonly<{x:number,z:number,dx:number,dz:number,speed:number,halfLength:number}>;
type Walker=Readonly<{x:number,z:number,crossing:boolean}>;
const id=313,center=64.8;
const lane=[[-18.35,-7.67],[-4.49,6.13]];
// Observe the two halves of the retained zebra separately. This indication
// is read-only. The patrol's right of way, AI, steering and route clocks
// remain the source of truth. A disabled car parked on the stripes counts.
export class Crossing{
 readonly state={value:[1,1,0,0]};
 private delay=0;
 private release=[.35,.35];
 update(dt:number,cars:readonly Car[],people:readonly Walker[]){
  if(dt<=0)return;
  this.delay-=dt;
  if(this.delay>0)return;
  const elapsed=.092-this.delay;this.delay=.092;
  for(let n=0;n<2;n++){
   const [start,end]=lane[n];
   let wait=false;
   for(const car of cars){
    if(Math.abs(car.x-center)>54||car.z>end+10||car.z<start-10)continue;
    const speed=car.dx*car.speed;
    const nearest=Math.max(0,Math.min(2.87,Math.abs(speed)>.12?(center-car.x)/speed:0));
    const z=car.z+nearest*car.dz*car.speed;
    if(z>=start-1.195&&z<=end+1.195&&Math.abs(center-car.x-nearest*speed)<car.halfLength+2.38){
     wait=true;break
    }
   }
   if(wait)this.release[n]=.592;
   else this.release[n]=Math.max(0,this.release[n]-elapsed);
   this.state.value[n]=this.release[n]>.001?1:0;
   this.state.value[n+2]=people.some(p=>p.crossing&&Math.abs(p.x-center)<2&&p.z>start-.76&&p.z<end+.76)?1:0
  }
 }
}
export const signShader=`
 uniform vec4 uCross;
 float neonStroke(vec2 p,vec2 a,vec2 b,float w,float aa){
  vec2 ab=b-a;
  float t=clamp(dot(p-a,ab)/max(.00001,dot(ab,ab)),0.,1.);
  return 1.-smoothstep(w-aa,w+aa,length(p-a-ab*t));
 }
 float raisedHand(vec2 q,float aa){
  float result=neonStroke(q,vec2(-.179,-.165),vec2(.244,-.165),.289,aa);
  result=max(result,neonStroke(q,vec2(-.236,-.209),vec2(-.58,.087),.112,aa));
  for(int j=0;j<4;j++){
   float x=float(j)*.229-.318;
   float finger=neonStroke(q,vec2(x,-.07),vec2(x,.622-.167*abs(float(j)-1.35)),.083,aa);
   result=max(result,finger);
  }
  return max(result,neonStroke(q,vec2(-.128,-.476),vec2(.177,-.476),.132,aa));
 }
 float walkSign(vec2 p,float aa){
  float a=neonStroke(p,vec2(.136,.562),vec2(.139,.565),.134,aa);
  a=max(a,neonStroke(p,vec2(.064,.29),vec2(-.066,-.124),.124,aa));
  a=max(a,neonStroke(p,vec2(.093,.239),vec2(.316,.041),.073,aa));
  a=max(a,neonStroke(p,vec2(.318,.041),vec2(.481,.062),.073,aa));
  a=max(a,neonStroke(p,vec2(.05,.283),vec2(-.261,.186),.078,aa));
  a=max(a,neonStroke(p,vec2(-.261,.186),vec2(-.39,-.015),.068,aa));
  a=max(a,neonStroke(p,vec2(-.063,-.109),vec2(.229,-.301),.092,aa));
  a=max(a,neonStroke(p,vec2(.229,-.301),vec2(.319,-.636),.091,aa));
  a=max(a,neonStroke(p,vec2(-.066,-.116),vec2(-.186,-.443),.096,aa));
  return max(a,neonStroke(p,vec2(-.186,-.443),vec2(-.415,-.605),.089,aa));
 }
 vec3 crossingInk(vec4 run,float time){
  float waitFlag=run.w< -1.5?uCross.y:uCross.x;
  float pedestrian=run.w< -1.5?uCross.w:uCross.z;
  vec3 led=mix(vec3(.075,1.,.614),vec3(1.,.103,.034),waitFlag);
  float node=1.-smoothstep(.29,.467,abs(fract(run.x*7.)-.5));
  float pulse=1.-smoothstep(.05,.34,fract(run.x*.53-time*.89));
  float energy=.17+.557*node+.38*pulse;
  vec3 result=mix(led,vec3(1.,.514,.059),pedestrian*.91)*energy;
  if(run.z>.5){
   float aa=clamp(length(fwidth(run.xy)),.019,.14);
   float pictogram=waitFlag>.5?raisedHand(run.xy,aa):walkSign(run.xy,aa);
   result=led*(1.87*pictogram+.015);
  }
  return result;
 }
`;
function indicator(kit:HarbourKit,m:Member,at:Point,side:Side,n:number,width:number){
 const [x,y,z]=at;
 const point=(u:number,v:number):Point=>[x+(side===2?-u:u)*width/2,y+v*width/2,z];
 kit.signals.quad(m,point(-1,-1),point(1,-1),point(1,1),point(-1,1),-1,1,0xffffff,1,-1-n)
}
function signal(kit:HarbourKit,x:number,z:number,side:Side,n:number,base:number){
 const d=side===2?-1:1;
 const pole=kit.member(id,'Crossing post',[x,base+1.687,z],[.254,3.374,.25],side,'metal',p=>{
  p.cylinder(0,-1.438,0,.171,.506,A.satin,blueblack,10,.137);
  p.cylinder(0,.167,0,.101,3.04,A.satin,nickel,10,.079);
  for(const h of [-1.211,-1.112,.449,1.642])p.cylinder(0,h,0,.117,.074,A.satin,coal,10);
  p.cylinder(0,1.707,0,.088,.05,A.gold,0xffffff,10);
  // Tactile request plate and a cast aluminium return around the button.
  p.box(0,-.506,-.137,.22,.424,.112,A.satin,bronze);
  p.face(2,0,-.507,-.198,.187,.378,A.slat,soot);
  p.box(0,-.537,-.215,.129,.126,.036,A.satin,nickel);
  p.box(0,-.422,-.217,.081,.017,.019,A.gold);
  p.face(0,0,-.233,.108,.069,.391,A.satin,coal);
  for(const s of pair)p.box(s*.092,-.721,-.107,.047,.073,.049,A.satin,steel)
 });
 const y=base+2.735;
 const head=kit.member(id,'Crossing indicator',[x,y,z+.194*d],[.701,.803,.355],side,'metal',p=>{
  rolled(p,0,0,0,.701,.796,.355,.102,A.satin,coal,3);
  p.face(0,0,0,.182,.598,.704,A.perforated,soot);
  p.box(0,.389,.128,.741,.067,.505,A.satin,steel);
  for(const k of pair)p.box(k*.327,0,.179,.043,.771,.138,A.satin,blueblack);
  p.face(2,0,0,-.183,.459,.603,A.seam,steel);
  if(harbourPolish)p.detail(2,()=>{
   // Shade the lens without crossing the live light or its stencil.
   p.face(5,0,.352,.186,.596,.327,A.satin,soot);
   p.box(0,.371,.379,.722,.037,.028,A.satin,nickel);
   for(const k of pair){
    p.face(k>0?1:3,k*.355,-.038,-.021,.182,.414,A.grille,steel);
    p.box(k*.188,-.114,-.207,.033,.369,.052,A.satin,coal)
   }
   p.face(2,0,.219,-.189,.238,.087,A.slat,nickel)
  });
 },[pole],1,true);
 indicator(kit,head,[x,y,z+d*.384],side,n,.606);
 kit.radiance.grid.put(head,[x,y,z+d*.391],side,.49,3.47,.232,'#fbd4ab')
}
function landing(kit:HarbourKit,z:number,base:number,side:Side,n:number){
 const sign=side===2?-1:1;
 const pavement=kit.member(id,'Crossing threshold',[center,base+.014,z],[2.962,.028,.541],side,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.grate,coal);
  for(const s of pair)p.box(0,.016,s*.188,w,.011,.066,A.satin,bronze);
  for(let k=-13;k<=13;k++)for(const s of pair){
   p.box(.106*k,.023,s*.089,.034,.016,.045,A.satin,nickel)
  }
 });
 const at=(x:number,v:number):Point=>[center+x,base+.039,z+sign*(.191+v)];
 kit.signals.quad(pavement,at(-1.421,-.034),at(1.421,-.034),at(1.421,.034),at(-1.421,.034),0,2.842,0xffffff,0,-1-n);
}
export function crossings(kit:HarbourKit){
 kit.lots.set(id,'Eastern avenue / pedestrian crossing');
 // Both faces look down their own carriageway, clear of the centreline,
 // original traffic signal on the island and the pedestrian capsule.
 signal(kit,66.362,-19.508,0,0,.152);
 signal(kit,63.313,-6.734,2,0,.144);
 signal(kit,66.178,-5.526,0,1,.144);
 signal(kit,63.194,7.017,2,1,.152);
 landing(kit,-19.41,.152,0,0);landing(kit,-6.79,.144,2,0);
 landing(kit,-5.409,.144,0,1);landing(kit,7.051,.152,2,1)
}

