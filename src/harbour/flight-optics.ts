import {MathUtils,Vector3,Vector4,type Scene,type Camera} from 'three';

const scenes=new WeakMap<Scene,ReturnType<typeof flightOptics>>();
export function flightView(scene:Scene){
 let state=scenes.get(scene);
 if(!state){state=flightOptics();scenes.set(scene,state)}
 return state
}
export function flightOptics(){
 const slip=new Vector3(.5,.5,0),track=new Vector4(),last=new Vector3(),v=new Vector3();
 let ready=false,foam=0;
 function update(p:Vector3,view:Camera,dt:number,enabled:boolean){
  if(!enabled||!ready){
   last.copy(p);ready=enabled;slip.z=foam=0;return
  }
  if(dt<=0)return;
  v.subVectors(p,last).multiplyScalar(1/dt);last.copy(p);
  const speed=v.length(),flat=Math.hypot(v.x,v.z);
  if(speed>65||dt>.12){foam*=.85;slip.z*=.9;return}
  const ramp=MathUtils.smoothstep;
  // The existing play bounds end on the quay. Direct air wash out over
  // the adjacent water during a skim parallel to the edge. The only
  // shader receiving foam is the actual tide surface.
  const x=p.x+11.5,z=p.z+5.5,dx=Math.abs(x)-164,dz=Math.abs(z)-171.5;
  const east=dx>dz,edge=Math.max(dx,dz),height=p.y+2.5;
  const along=Math.abs(east?v.z:v.x)/Math.max(.01,flat);
  const wash=ramp(edge,-5.4,-1.35)*(1-ramp(height,3.1,7.6))*ramp(height,-.25,.35)*
   ramp(flat,6,20)*ramp(along,.36,.87);
  foam+=(wash-foam)*-Math.expm1(-dt*(wash>foam?9:5));
  if(wash>.002){
   const outward=Math.max(0,3.95-edge);
   track.set(p.x+(east?Math.sign(x)*outward:0),p.z+(east?0:Math.sign(z)*outward),
    v.x/flat,v.z/flat)
  }
  v.transformDirection(view.matrixWorldInverse);
  const gain=(.28*ramp(speed,14,27)+.72*ramp(speed,25,47))*ramp(-v.z,.42,.91);
  if(gain>.001){
   v.applyMatrix4(view.projectionMatrix);
   const k=slip.z<.01?1:-Math.expm1(-dt*9);
   slip.x+=(MathUtils.clamp(.5+.5*v.x,.19,.81)-slip.x)*k;
   slip.y+=(MathUtils.clamp(.5+.5*v.y,.16,.84)-slip.y)*k
  }
  slip.z+=(gain-slip.z)*-Math.expm1(-dt*8);
 }
 return {slip,track,update,get foam(){return foam}}
}

// Three extra scene-linear taps near the perimeter during fast forward
// motion. Depth excludes the nearby hero. The HUD is composited separately.
export function flightResolve(source:string){
 return 'uniform vec3 ihSlip;\n'+source.replace('vec3 c=ihResolve(vUv);',`
 vec3 c=ihResolve(vUv);
 if(ihSlip.z>.007){
  vec2 delta=vUv-ihSlip.xy;
  float rim=smoothstep(.18,.50,max(abs(vUv.x-.5),abs(vUv.y-.5)));
  float amount=rim*ihSlip.z*smoothstep(6.,14.,ihZ(vUv));
  if(amount>.008){
   vec2 r=delta*.024*amount;
   vec3 sweep=textureLod(sceneColor,vUv+r,0.).rgb+
    textureLod(sceneColor,vUv-r,0.).rgb+textureLod(sceneColor,vUv-2.1*r,0.).rgb;
   c=mix(c,sweep/3.,.72*amount);
  }
 }`)
}
export const washShader=`
 if(uWash>.002){
  vec2 from=wp.xz-uPath.xy;
  float aft=-dot(from,uPath.zw);
  float side=abs(dot(from,vec2(-uPath.w,uPath.z)));
  float crest=abs(side-(.46+.178*aft)+.14*sin(aft*2.8+uT*4.)+.16*(a-b));
  float tail=smoothstep(.15,2.2,aft)*(1.-smoothstep(9.,19.,aft));
  float foamLine=(1.-smoothstep(.084,.36+.028*max(0.,aft),crest))*tail;
  water=mix(water,vec3(.71,.88,.91),uWash*foamLine*(.32+.42*a+.16*b)*(1.-.48*uDark));
 }
`;
