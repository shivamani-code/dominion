import * as T from 'three';

// Read the supplied skin's existing bone indices as masks. The lookup
// is a render texture only. No bind matrices or vertex buffers are changed.
function zones(skin:T.SkinnedMesh){
 const bones=skin.skeleton.bones,pixels=new Uint8Array(4*bones.length);
 const cloak=/^Cloak(?:[._]|\d{3}_|$)/i;
 for(let i=0;i<bones.length;i++){
  const b=bones[i],name=b.name;
  if(cloak.test(name)){
   let depth=0;
   for(let q=b.parent;q&&cloak.test(q.name);q=q.parent)depth++;
   pixels[i*4]=Math.round(255*Math.min(1,depth/7))
  }else if(/Neck/i.test(name))pixels[i*4+1]=255;
  else if(/Head/i.test(name))pixels[i*4+1]=82;
  else if(/Shoulder|Clavicle/i.test(name))pixels[i*4+2]=255;
  else if(/Spine/i.test(name))pixels[i*4+3]=/Spine2/.test(name)?255:/Spine1/.test(name)?164:57
 }
 const map=new T.DataTexture(pixels,bones.length,1);
 map.name='Harbour / garment zones';map.needsUpdate=true;
 return map
}

const clothHead=`
#ifdef USE_SKINNING
 uniform highp sampler2D ihGarmentZone;
 uniform vec4 ihClothTime,ihClothMotion;
 uniform vec3 ihClothPush;
 vec4 ihClothRoles(float i){
  int joint=clamp(int(i),0,textureSize(ihGarmentZone,0).x-1);
  return texelFetch(ihGarmentZone,ivec2(joint,0),0);
 }
#endif
`;
const clothPosition=`
 #include <project_vertex>
 #ifdef USE_SKINNING
 {
  vec4 roles=ihClothRoles(skinIndex.x)*skinWeight.x+ihClothRoles(skinIndex.y)*skinWeight.y+
             ihClothRoles(skinIndex.z)*skinWeight.z+ihClothRoles(skinIndex.w)*skinWeight.w;
  float time=ihClothTime.x,breath=ihClothTime.y,rest=ihClothTime.z,flow=ihClothTime.w;
  vec3 ahead=vec3(ihClothMotion.x,0.,ihClothMotion.y);
  vec3 across=vec3(ahead.z,0.,-ahead.x);
  // The upper two links share torso weights. Keep their attachment
  // stationary and let the existing four springs lead the hem.
  float hem=smoothstep(.28,.995,roles.r),neck=roles.g,shoulder=roles.b;
  float trunk=roles.a;
  // Breathing expands the clothing, leaving the hard plates and gauntlets
  // where the source clip placed them. The collar stays pinned to the neck.
  float ease=sin(.864*time+.35*sin(.516*time))*rest;
  vec3 delta=across*(.0037*ease*(trunk+shoulder));
  delta+=ahead*(.0024*breath*trunk-.0012*neck);
  delta.y+=(.0021*breath-.0026)*shoulder-(.0021-.0012*breath)*neck;
  // Keep the ripple attached to the exported rest sheet as the body
  // turns. The model has a substantial bind translation on the Z axis.
  float span=(position.x+1.07)*.345;
  float phase=span*7.8-5.7*hem+time*(2.11+2.83*flow);
  float ripple=sin(phase)+.37*sin(phase*1.63+span*3.8);
  delta+=hem*across*(ihClothMotion.z+.009*ripple+.006*sin(time*1.39-hem*4.7));
  delta-=hem*ahead*(ihClothMotion.w+(.004+.01*flow)*ripple);
  delta.y+=hem*hem*(-.012+.013*flow+.007*flow*ripple);
  delta+=ihClothPush*hem*hem;
  // A pressure wave from behind must not drive the sheet into the legs.
  delta-=ahead*max(0.,dot(delta,ahead)-mix(.007,.012,hem));
  delta.y=max(delta.y,-.013);
  delta*=min(1.,length(ihClothMotion.xy));
  mvPosition.xyz+=mat3(viewMatrix)*delta;
  gl_Position=projectionMatrix*mvPosition;
 }
 #endif
`;

export function drape(){
 const time={value:new T.Vector4()},motion={value:new T.Vector4(0,1,0,0)},push={value:new T.Vector3()};
 const previous=new T.Vector3(),velocity=new T.Vector3(),gust=new T.Vector3();
 let clock=0,first=true,side=0,sideRate=0,trail=0,trailRate=0,lift=0;
 function attach(mesh:T.Mesh,m:T.MeshStandardMaterial){
  const skin=mesh as T.SkinnedMesh;
  if(!skin.isSkinnedMesh||!skin.skeleton?.bones.length)return;
  const lookup=zones(skin),base=m.onBeforeCompile,key=m.customProgramCacheKey();
  m.customProgramCacheKey=()=>key+'-drape-2';
  m.addEventListener('dispose',()=>lookup.dispose());
  m.onBeforeCompile=function(s,r){
   base.call(this,s,r);
   Object.assign(s.uniforms,{ihGarmentZone:{value:lookup},ihClothTime:time,ihClothMotion:motion,ihClothPush:push});
   s.vertexShader=clothHead+s.vertexShader.replace('#include <project_vertex>',clothPosition);
  }
 }
 function update(dt:number,at:T.Vector3,forward:T.Vector3,air:boolean,flow:number,gentle:boolean){
  const reset=first||dt>.18||previous.distanceToSquared(at)>25;
  const h=Math.min(.10,Math.max(0,dt));
  if(reset){
   previous.copy(at);velocity.set(0,0,0);push.value.set(0,0,0);
   time.value.set(clock,0,0,0);motion.value.set(0,0,0,0);
   side=trail=sideRate=trailRate=lift=0;first=false
  }
  if(gentle){
   time.value.set(0,0,0,0);motion.value.set(0,0,0,0);
   previous.copy(at);push.value.set(0,0,0);first=true;return
  }
  if(!h||reset)return;
  clock+=h;
  const len=Math.hypot(forward.x,forward.z)||1,fx=forward.x/len,fz=forward.z/len;
  gust.subVectors(at,previous).multiplyScalar(1/Math.max(.001,dt));previous.copy(at);
  const speed=gust.length(),rest=air?0:1-T.MathUtils.smoothstep(speed,.15,3.8);
  const force=T.MathUtils.clamp((gust.x-velocity.x)*fz-(gust.z-velocity.z)*fx,-6,6);
  const change=T.MathUtils.clamp((gust.x-velocity.x)*fx+(gust.z-velocity.z)*fz,-8,8);
  velocity.lerp(gust,1-Math.exp(-h*6.3));
  // Bounded lag on top of the existing large-scale cloak springs.
  const cross=.008*Math.sin(.94*clock+.083*at.z)+.004*Math.sin(.134*at.x+2.78*clock)-force*.0051;
  // Match the fixed player clock when several simulation steps share a
  // frame. Keep the same spring damping as one ordinary 60 Hz step.
  const ticks=Math.max(1,Math.ceil(h*60-1e-6)),step=h/ticks;
  const dampSide=Math.exp(-step*11),dampTrail=Math.exp(-step*12);
  for(let i=0;i<ticks;i++){
   sideRate=(sideRate+(cross-side)*94*step)*dampSide;
   side=T.MathUtils.clamp(side+step*sideRate,-.038,.038);
   trailRate=(trailRate+(.017*flow+.005*change-trail)*115*step)*dampTrail;
   trail=T.MathUtils.clamp(trail+step*trailRate,-.03,.047);
  }
  lift+=(rest-lift)*(1-Math.exp(-h*4.7));
  const breath=Math.sin(1.692*clock+.117*Math.sin(.61*clock))*(.41+.59*lift);
  time.value.set(clock,breath,lift,flow);
  motion.value.set(fx,fz,side,trail);
  push.value.multiplyScalar(Math.exp(-h*10))
 }
 return {attach,update,push:push.value}
}

