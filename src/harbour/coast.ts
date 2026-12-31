import {closeDetail} from './closeup.ts';
import {seawall} from './public-realm.ts';
import * as T from 'three';
import {nickel,steel} from './sections.ts';
import {inlet,terminal} from './inlet.ts';
import {Tile as A} from './atlas.ts';
import {HarbourKit,type Side,type Point} from './kit.ts';
import {offset} from './buildings.ts';
import type {Quality,TimeOfDay} from '../lighting.ts';
import {harbourPolish,harbourCinema} from './polish.ts';
import {tideMesh,tideVertex,chopNormal,shoreBreak} from './tides.ts';

// The playable island ends at the railing. Distant ferries, ridges and
// buildings are scenery and never registered as damage or aim targets.
const iron=0x36414a,concrete=0x939b9f;
import {flightView,washShader} from './flight-optics.ts';
function water(scene:T.Scene,root:T.Group){
 const wake=flightView(scene);
 const uniforms={
  uWash:{value:0},uPath:{value:wake.track},uT:{value:0},uWaves:{value:0},uDeep:{value:new T.Color()},uSky:{value:new T.Color()},uLight:{value:new T.Color()},
  uDark:{value:0},uFog:{value:.002},uSun:{value:new T.Vector3()}
 };
 const material=new T.ShaderMaterial({uniforms,
 vertexShader:harbourPolish?tideVertex:`varying vec3 wp;
 void main(){wp=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
 fragmentShader:`varying vec3 wp;
 ${harbourPolish?'varying vec3 ihSwell;':''}
 uniform float uT,uDark,uFog,uWash; uniform vec4 uPath;
 uniform vec3 uDeep,uSky,uLight,uSun;
 float h(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
 }
 float noise(vec2 p){
  vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
  return mix(mix(h(a),h(a+vec2(1,0)),b.x),mix(h(a+vec2(0,1)),h(a+vec2(1)),b.x),b.y);
 }
 void main(){
  vec3 eye=cameraPosition-wp;
  float d=length(eye);eye/=max(d,.01);
  vec2 p=wp.xz;
  mat2 m=mat2(.86,.51,-.51,.86);
  float a=noise(p*vec2(.25,.92)+vec2(uT*.39,-uT*.48))-.5;
  float b=noise(m*p*vec2(.41,1.72)+vec2(-uT*.63,uT*.32))-.5;
  float chop=noise(p*vec2(1.8,5.2)+a+uT*.78)-.5;
  ${harbourPolish?chopNormal:'vec3 normal=normalize(vec3(b*.19+.05*chop,1.,a*.22+.09*chop));'}
  float f=pow(1.-max(0.,dot(eye,normal)),3.);
  vec3 water=mix(uDeep*(.84+a*.47+b*.55),uSky*.88,clamp(f+.07,0.,1.));
  vec3 l=normalize(uSun);
  float sun=dot(reflect(-eye,normal),l);
  water+=uLight*(pow(max(sun,0.),225.)*.86+pow(max(sun,0.),26.)*.17);
  // Broken vertical ribbons from the opposite shore, scattered by wave slopes.
  float bearing=atan(eye.z,eye.x)*35.+(a+b)*.95+chop*.46;
  float v=h(vec2(floor(bearing),5.));
  float glow=smoothstep(.79,1.,v)*smoothstep(.03,.46,b+.46*chop)*uDark;
  water+=mix(vec3(.13,.53,.63),vec3(.97,.43,.14),h(vec2(floor(bearing),7.)))*glow*pow(1.-max(eye.y,0.),2.);
  ${harbourPolish?shoreBreak:`float foam=1.-smoothstep(0.,1.35,max(abs(p.x+11.)-166.,abs(p.y+5.)-175.)+b*.8);
  water+=vec3(.16,.24,.23)*foam*(.5+a);`}
  ${washShader}
  float fog=1.-exp(-d*d*uFog*uFog*.84);
  gl_FragColor=vec4(mix(water,uSky,fog),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`
 });
 const plane=new T.PlaneGeometry(1970,1970);
 const sea=new T.Mesh<T.BufferGeometry,T.Material>(plane,material);
 // During an HDR draw the final pass integrates the sea air for the
 // whole scene. Direct rendering keeps the original water fog instead.
 if(harbourCinema)sea.onBeforeRender=()=>{
  if(scene.fog instanceof T.FogExp2)uniforms.uFog.value=scene.fog.density;
 };
 const source=scene.children.find(n=>n instanceof T.DirectionalLight&&n.castShadow) as T.DirectionalLight|undefined;
 let grid:T.BufferGeometry|undefined;
 sea.name='Tidewater / wind chop';sea.rotation.x=-Math.PI/2;sea.position.y=-2.5;
 root.add(sea);
 const times={day:[0x0d515e,0xaac5da,0xffedcf,.04],morning:[0x305260,0xb6c4ce,0xffdc9f,.12],
  evening:[0x132e40,0x746964,0xff8749,1],night:[0x091728,0x494348,0x557080,.84]};
 const fallback=new T.MeshStandardMaterial({color:0x13465a,roughness:.24,metalness:.39});
 if(typeof location!=='undefined'&&new URLSearchParams(location.search).get('render')!=='webgl'&&typeof document!=='undefined')
  (sea as T.Mesh).material=fallback;
 function setTime(time:TimeOfDay){
  const [deep,sky,sun,dark]=times[time];
  uniforms.uDeep.value.setHex(deep);uniforms.uSky.value.setHex(sky);uniforms.uLight.value.setHex(sun);uniforms.uDark.value=dark;
  const direction=({day:[-.605,.742,.289],morning:[.473,.476,.741],evening:[-.74,.106,.668],night:[.287,.872,.397]})[time];
  uniforms.uSun.value.fromArray(direction).normalize();
  fallback.color.setHex(deep)
 }
 function update(dt:number,quality:Quality){
  uniforms.uWash.value=wake.foam;
  if(harbourPolish){
   const waves=quality==='high'&&sea.material===material;
   uniforms.uT.value+=dt;
   uniforms.uWaves.value=waves?1:0;
   sea.geometry=waves?(grid??=tideMesh()):plane;
   if(source)uniforms.uSun.value.subVectors(source.position,source.target.position).normalize()
  }else uniforms.uT.value=performance.now()*.001;
  if(scene.fog instanceof T.FogExp2){uniforms.uFog.value=scene.fog.density;uniforms.uSky.value.copy(scene.fog.color)}
 }
 return {setTime,update};
}
export function coast(kit:HarbourKit,scene:T.Scene){
 const ocean=water(scene,kit.root);
 // A concrete edge and lamp line at the actual flight envelope, with an
 // undercut quay extending below the animated water. Leave road craters free.
 for(const [side,c,length] of [
  [0,[-11.4,0,166],326],[2,[-11.4,0,-177],326],[1,[150,0,-5.5],345],[3,[-173,0,-5.5],345]
 ] as [Side,Point,number][]){
  const n=Math.ceil(length/9.9),bay=length/n;
  for(let j=0;j<n;j++){
   const loc=(x:number,y:number,z:number)=>offset(c,side,(j+.5-n/2)*bay+x,y,z);
   kit.ground(loc(0,-1.92,-.7),side%2?[6,3.94,bay]:[bay,3.94,6],(p,w,h,d)=>p.box(0,0,0,w,h,d,A.stone,concrete));
   const outer=kit.pen(loc(0,0,0),side);
   outer.box(0,-1.61,2.36,bay-.05,2.16,.18,A.grille,iron);
   outer.box(0,-.14,2.32,bay,.32,.39,A.metal,iron);
   const rail=kit.member(400+side,'Quay railing',loc(0,.59,0),[bay-.02,1.08,.18],side,'metal',(p,w)=>{
    if(closeDetail)seawall(p,w,j);
    for(const a of [-.488,-.25,0,.25,.488])p.box(w*a,0,0,.108,1.08,.18,A.metal,iron);
    for(const h of [-.12,.17,.49])p.box(0,h,0,w,.062,.12,A.metal,iron);
    p.box(0,-.42,0,w,.24,.22,A.stone,concrete);p.face(2,0,-.39,-.113,w*.62,.05,(j%5?A.ice:A.gold))
   },[],1,true);
   if(!(j%3))kit.member(400+side,'Quay lamp',loc(0,1.47,0),[.31,.74,.31],side,'metal',p=>{
    p.box(0,0,0,.26,.74,.26,A.metal,iron);p.box(0,.13,0,.31,.33,.31,A.gold)
   },[rail],1,true);
  }
 }
 // A subgrade below the maximum authored crater depth seals the old
 // terrain seams. Deformable roads remain the uppermost walkable surface.
 for(let i=0;i<8;i++)for(let j=0;j<8;j++){
  kit.ground([-152.625+40.75*i,-1.84,-155.5625+42.875*j],[40.75,.38,42.875],(p,w,h,d)=>p.face(4,0,h/2,0,w,d,A.stone,0x625547))
 }
 // Infill the original land edge where the source builder used scenery
 // instead of walkable ground. Only outside the road / terrain tool area.
 for(const [x,z,w,d] of [[6,63,122,17],[-12,-151,325,52],[131,-4,43,296],[-160,-40,26,278],[-13,148,323,36]]){
  const n=Math.ceil(w/15),m=Math.ceil(d/15);
  for(let i=0;i<n;i++)for(let j=0;j<m;j++){
   kit.ground([x-w/2+(i+.5)*w/n,-.53,z-d/2+(j+.5)*d/m],[w/n,1,d/m],(p,w,h,d)=>p.box(0,0,0,w,h,d,A.floor,0x949fa5,16))
  }
 }
 inlet(kit);
 terminal(kit);
 // Just two service piers and the northern passenger berth. Keep the
 // waterways clear and give each landing a ramp, cap, bollards and fenders.
 for(const [side,c,len,w] of [
  [3,[-175,0,107],58,17],[1,[152,0,93],54,18],[2,[26,0,-179],39,11]
 ] as [Side,Point,number,number][]){
  const p=kit.pen(c,side,true);
  const bays=Math.ceil(len/7.8),l=len/bays;
  for(let j=0;j<bays;j++){
   const u=l*(j+.5);
   p.box(0,-.491,u,w,1.01,l,A.precast,0x8b9193);
   p.face(4,0,.019,u,w-1.4,l-.06,A.decking,0x9d968b);
   for(const k of [-1,1]){
    p.cylinder(k*(w*.5-1),-1.67,u-l*.343,.58,3.43,A.precast,concrete,8);
    p.box(k*(w*.5-.286),.104,u,.58,.218,l,A.precast,nickel);
    p.box(k*(w*.5+.064),-.865,u,.325,2.13,.851,A.slat,iron);
    if(j%2){
     p.cylinder(k*(w*.5-.906),.336,u,.184,.649,A.satin,iron,7);
     p.cylinder(k*(w*.5-.906),.638,u,.311,.131,A.satin,0xb4905a,7)
    }
    p.face(4,k*(w/2-1.677),.021,u,.104,l,A.satin,0xb69964)
   }
  }
  p.box(0,-.379,len,w+.47,1.108,.48,A.precast,steel);
  for(const k of [-1,1]){
   p.box(k*w*.394,.961,len,.146,1.936,.198,A.satin,iron);
   p.box(k*w*.394,1.988,len,.252,.219,.241,A.gold)
  }
 }
 // Dock complex adjoins the railway head. The trusses, counterweight,
 // machinery and hoist are identifiable from the playable waterfront.
 for(const [x,z] of [[-104,235],[-61,235],[56,234]]){
  const p=kit.pen([x,0,z],0,true),vermillion=0x9b5139;
  p.box(0,-1,5,36,4.43,32,A.precast,concrete);
  p.face(4,0,1.223,4,35.62,31.67,A.paving,steel);
  for(const u of [-6.5,6.5])for(const v of [-6.71,6.71]){
   p.box(u,2.009,v,2.22,1.68,4.13,A.slat,iron);
   p.beam([u,2,v],[u*.65,22,v*.81],1.131,1.442,A.satin,vermillion);
   p.beam([u,7.7,v*.936],[-u*.72,21.52,v*.81],.348,.281,A.satin,steel);
   p.beam([u,8,v*.936],[u*.67,21.52,-v*.81],.319,.236,A.satin,steel)
  }
  p.box(0,22,0,12.13,1.776,13,A.seam,vermillion);
  p.box(0,24.67,4,8.4,3.761,8.74,A.slat,steel);
  p.box(0,25.4,12.22,5.721,3.6,6.19,A.precast,concrete);
  for(const k of [-1,1]){
   for(const y of [23.67,25.9])p.box(1.59*k,y,-9,.48,.51,49,A.satin,vermillion);
   p.beam([k*3.76,22.62,3],[k,36.43,3],.727,.879,A.satin,vermillion);
   for(const j of [-32,-17,14])p.beam([k,36.43,3],[k*1.59,26,j],.098,.098,A.satin,iron);
   for(let j=0;j<19;j++)p.beam([k*1.59,j%2?25.9:23.67,15.5-j*2.58],
    [k*1.59,j%2?23.67:25.9,15.5-(j+1)*2.58],.17,.184,A.satin,vermillion);
   for(const j of [-1,1])p.box(k*1.02,17.53,-16+j*1.41,.072,11.93,.088,A.satin,iron);
   p.box(3*k,4.16,1,.308,5.9,.55,A.slat,iron)
  }
  p.box(0,22.74,-16,4,1.05,4.56,A.seam,nickel);
  p.box(0,11.61,-16,2.96,.747,5.8,A.satin,0xb39356);
  p.box(0,36.33,3,3.22,1.3,2.56,A.seam,steel);p.box(0,37.27,3,.31,.49,.31,A.crimson)
 }
 return ocean;
}

