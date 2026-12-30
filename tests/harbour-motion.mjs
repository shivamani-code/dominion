// Narrow, renderer-free checks for the Harbour runtime. Run with Node 24.
// Read the actual skin hierarchy, bind transforms and Cast channels. No scene,
// saved game, simulation, preview, build pipeline or GLB rewrite is involved.
import fs from 'node:fs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import * as T from 'three';
const file=path=>new URL('../'+path,import.meta.url);
registerHooks({load(url,context,next){
  if(/\/harbour-(motion|gait)\.json$/.test(url)){
    return {shortCircuit:true,format:'module',source:'export default '+fs.readFileSync(new URL(url),'utf8')};
  }
  return next(url,context)
}});
const {createWorldMotionLayer,createDistanceGait,createArmoredContactGait,sampleArmoredGait,
  ARMORED_GROUND,DOOM_CAST_PROFILES,castEnvelope,landingWeight}=await import('../src/player.ts');
const {createCastStance}=await import('../src/cast-stance.ts');
const {createDoomCloakMotion}=await import('../src/doom-cloak-motion.ts');
const {createDoomMotion}=await import('../src/doom-pose-polish.ts');
const {createFlightFeel,CITY_FLIGHT}=await import('../src/flight-feel.ts');
const {harbourPerformance}=await import('../src/harbour-performance.ts');
const {strideProfile,impactSample}=await import('../src/harbour-kinetics.ts');
const library=JSON.parse(fs.readFileSync(file('src/harbour-motion.json'),'utf8'));
const deg=180/Math.PI,round=x=>Math.round(x*10000)/10000;
const limits={loopDegrees:.05,heightMm:.1,seamExtraDegreesPer60Hz:4,slideMm:15,anchorMm:24,
  minFlatContact:.90,legDegreesPer60Hz:26,upperDegreesPer60Hz:19,clothDegreesPer60Hz:10};
const failures=[];
const requirePass=(ok,message)=>{if(!ok)failures.push(message)};
const seams=[];
for(const [key,clip] of Object.entries(library.clips)){
  if(!clip.loop)continue;
  const data=Buffer.from(clip.quaternions,'base64'),last=clip.samples-1;
  const sample=(i,j)=>{
    const p=(i*library.joints.length+j)*8;
    return new T.Quaternion(...[0,2,4,6].map(k=>data.readInt16LE(p+k))).normalize()
  };
  let angle=0,extra=0;
  for(let j=0;j<library.joints.length;j++){
    const a=sample(0,j),b=sample(last,j),before=sample(last-1,j),after=sample(1,j);
    angle=Math.max(angle,a.angleTo(b)*deg);
    const vin=b.clone().multiply(before.invert()),vout=after.multiply(a.invert());
    extra=Math.max(extra,vin.angleTo(vout)*deg*last/(clip.duration*60));
  }
  const height=clip.height?.length?1000*Math.abs(clip.height[last]-clip.height[0]):0;
  requirePass(angle<limits.loopDegrees&&height<limits.heightMm&&extra<limits.seamExtraDegreesPer60Hz,key+' loop');
  seams.push({key,angle:round(angle),heightMm:round(height),velocityGap:round(extra)})
}
const glb=fs.readFileSync(file('public/assets/character/doom.glb'));
const len=glb.readUInt32LE(12),doc=JSON.parse(glb.subarray(20,20+len)),bin=glb.subarray(28+len);
const accessor=id=>{
  const a=doc.accessors[id],v=doc.bufferViews[a.bufferView],n={SCALAR:1,VEC4:4}[a.type];
  assert.equal(a.componentType,5126);
  return Float32Array.from({length:n*a.count},(_,k)=>bin.readFloatLE((v.byteOffset??0)+(a.byteOffset??0)+
    Math.floor(k/n)*(v.byteStride??n*4)+(k%n)*4))
};
function fixture(floor){
  const actor=new T.Group(),art=new T.Group(),model=new T.Group();
  const nodes=doc.nodes.map(x=>{
    const node=new T.Object3D();node.name=T.PropertyBinding.sanitizeNodeName(x.name??'');
    if(x.matrix)new T.Matrix4().fromArray(x.matrix).decompose(node.position,node.quaternion,node.scale);
    else{
      node.position.fromArray(x.translation??[0,0,0]);node.quaternion.fromArray(x.rotation??[0,0,0,1]).normalize();
      node.scale.fromArray(x.scale??[1,1,1])
    }
    return node
  });
  doc.nodes.forEach((n,i)=>n.children?.forEach(k=>nodes[i].add(nodes[k])));
  actor.add(art);art.add(model);for(const k of doc.scenes[doc.scene??0].nodes)model.add(nodes[k]);
  const source=doc.animations.find(a=>/^cast$/i.test(a.name));
  const tracks=source.channels.filter(c=>c.target.path==='rotation').map(c=>{
    const s=source.samplers[c.sampler];
    return new T.QuaternionKeyframeTrack(nodes[c.target.node].name+'.quaternion',accessor(s.input),accessor(s.output))
  });
  const cast=new T.AnimationClip('Cast',-1,tracks);
  const arms=['Left','Right'].map(side=>{
    const bone=s=>nodes.find(n=>n.name.startsWith('mixamorig'+side+s+'_'));
    const fore=bone('ForeArm'),hand=bone('Hand');
    return {fore,hand,rest:hand.quaternion.clone()}
  });
  const ik=createDistanceGait(art,model),layer=createWorldMotionLayer(art,model,cast);
  const cloak=createDoomCloakMotion(art,model,true),mixer=new T.AnimationMixer(model);
  const motion=harbourPerformance(model,mixer),secondary=createDoomMotion(),flight=createFlightFeel(CITY_FLIGHT);
  assert(ik&&layer&&motion&&cloak);
  const gait=createArmoredContactGait(art,ik,(x,z,y)=>{
    const h=floor(x,z);return h<=y+.33&&h>=y-.62?h:undefined
  },true,true);
  motion.reset();mixer.update(0);layer.capture();cloak.capture();
  const joints=nodes.filter(n=>library.joints.some(k=>n.name.startsWith('mixamorig'+k+'_'))||/^Cloak/.test(n.name));
  assert(joints.length>=library.joints.length+16);
  return {actor,art,joints,arms,ik,layer,cloak,mixer,motion,secondary,flight,gait}
}
const flat=()=>0;
const step=(t,a,b)=>T.MathUtils.smoothstep(t,a,b);
const walk=ARMORED_GROUND.walkSpeed,run=ARMORED_GROUND.runSpeed;
const cases=[
  ['walk',6,t=>({speed:walk*step(t,.2,.65)})],
  ['run',6,t=>({speed:run*step(t,.2,.9)})],
  ['turn-stop',7,t=>({speed:run*step(t,.2,.96)*(1-step(t,3.3,3.8))+walk*step(t,4.6,5.2)*(1-step(t,6,6.55)),
    turn:t>1&&t<3?2.36*Math.sin((t-1)*Math.PI):t>4&&t<5?-1.65:0})],
  ['steps',7,t=>({speed:walk*step(t,.2,.7)}),(x,z)=>.14*Math.max(0,Math.min(4,Math.floor((z-1)/.9),Math.floor((12-z)/.9)))],
  ['incline',5,t=>({speed:walk*step(t,.2,.75)}),(x,z)=>.095*z+.028*Math.sin(3*x+z)],
  ['air',9,t=>{
    const active=t>=.65&&t<7.9;
    return {active,speed:active?(16*step(t,1.2,2.5)+12*step(t,2.9,3.5))*(1-step(t,5.5,6.6)):0,
      turn:t>2&&t<5?1.72*Math.sin((t-2)*2.09):0,strafe:t>2&&t<5?.33*Math.sin((t-2)*2.09):0,
      vy:active?(t<2.5?7:t<5?.35:t<6.45?-6:t>7?-5.7:0):0}
  }],
  ['wall',4,t=>({speed:t<1.85?run*step(t,.2,.82):0,wall:t>=1.85&&t<2})],
  ['guard',5,t=>({speed:walk*step(t,.2,.7)*(1-step(t,2.5,3)),castAt:t-.94,spell:'mystic-bolt'})],
];


for(const spell of Object.keys(DOOM_CAST_PROFILES)){
  if(spell!=='mystic-bolt')cases.push(['cast-'+spell,2.65,t=>({spell,castAt:t-.39,speed:0})])
}
cases.push(['air-cast',4.8,t=>({active:t>=.5&&t<4.2,vy:t<1.4?5:t>3.4?-5:0,
  speed:14*step(t,1,1.5)*(1-step(t,3.25,4)),strafe:.11*Math.sin(t*3),castAt:t-1.8,spell:'mystic-bind'})]);
cases.push(['jump-dash',5,t=>{
  const a=t-1.1,b=t-3.31,jump=a>=0&&a<.86,dash=b>=0&&b<.255;
  return {jump,dash,dashPhase:dash?b/.255:0,speed:dash?24.5:walk*step(t,.18,.6)*(1-step(t,2.6,3.2)),
    vy:jump?7.6-17.67*a:0}
}]);
function runCase([name,duration,trajectory,floor=flat],fps=60){
  const {actor,art,joints,arms,ik,layer,cloak,mixer,motion,secondary,flight,gait}=fixture(floor);
  art.name='DoomVisual';
  let selected=1,flying=false,priorCast='idle';
  const view=new T.Vector3(0,0,1);
  const stance=createCastStance(actor,{harbourMotion:true,flying:()=>flying,forward:view,prepareCast(){},releaseCast(){},cast(){},cancelCast(){}},()=>selected);
  const dt=1/fps,pos=actor.position,velocity=new T.Vector3(),dir=new T.Vector3(0,0,1);
  const prev=joints.map(b=>b.quaternion.clone()),anchors=[null,null],startFoot=[null,null];
  const worst={leg:{angle:0},upper:{angle:0},cloth:{angle:0}};
  const matches=new Set(),states=new Set(),side=Math.sign(ik.chains[0].base.x);
  let cycle=0,blend=0,weight=0,yaw=0,moving=false,wasAir=false,age=1,airTime=0,lastVy=0;
  let count=0,expected=0,slide=0,anchor=0,shock=0,pressure=0,toeSlide=0;
  let elbowMin=180,elbowMax=0,wristMax=0;const smooth=(a,b,k)=>T.MathUtils.lerp(a,b,1-Math.exp(-dt*k));
  for(let i=0;i<duration*fps;i++){
    const t=i*dt,{speed=0,turn=0,strafe=0,vy=0,active=false,jump=false,dash=false,dashPhase=0,wall=false,spell='mystic-bolt',castAt=-1}=trajectory(t);
    stance.beforeStep();flying=active;
    selected=Object.keys(DOOM_CAST_PROFILES).indexOf(spell)+1;
    const profile=DOOM_CAST_PROFILES[spell];
    const cast=castAt<0?'idle':castAt<.2?'anticipate':castAt<.73?'hold':castAt<.83?'release':
      castAt<.83+profile.recovery?'recover':'idle';
    const castAge=cast==='recover'?castAt-.83:cast==='release'?castAt-.73:Math.max(0,castAt);
    if(cast==='anticipate'&&priorCast==='idle')stance.actor.prepareCast(spell);
    const envelope=castEnvelope(cast,spell,castAge,true);
    const unsupported=active||jump||dash;
    const landing=wasAir&&!unsupported,launch=active&&!wasAir;
    if(launch)flight.begin(true);
    if(landing)age=0;else age+=dt;
    const land=landingWeight(.34-age,.76);
    const y=pos.y;
    yaw+=turn*dt;actor.rotation.y=yaw;
    dir.set(Math.sin(yaw+strafe),0,Math.cos(yaw+strafe));
    velocity.copy(dir).multiplyScalar(speed);pos.addScaledVector(velocity,dt);
    pos.y=active||jump?Math.max(0,pos.y+vy*dt):floor(pos.x,pos.z);
    const vertical=active||jump?vy:landing?0:(pos.y-y)/dt;
    const hit=impactSample(wall?dir.clone().multiplyScalar(run):velocity,velocity.clone().multiplyScalar(dt),dt,yaw,landing?-lastVy:0);
    lastVy=vertical;
    moving=!unsupported&&speed>(moving?.23:.36);
    const mode=dash?'dash':jump?(vy>1.4?'takeoff':vy< -1.5?'fall':'apex'):active?'flight':age<.34?'land':moving?'ground':'idle';
    airTime=unsupported?airTime+dt:0;
    blend=smooth(blend,unsupported?0:step(speed,walk+.08,run),7);
    const {stride,duty}=strideProfile(blend),lift=T.MathUtils.lerp(ARMORED_GROUND.walkLift,ARMORED_GROUND.runLift,blend);
    weight=smooth(weight,Number(moving),moving?12:15);
    if(moving)cycle+=dt*speed/stride;
    flight.updatePose({active,supported:!unsupported,speed,vertical,turn:turn*.12,strafe:Math.sin(strafe),
      lateralAcceleration:speed*turn,viewPitch:0,casting:cast!=='idle',clearance:pos.y,dt});
    const p=flight.stats();
    cloak.restore();layer.restore();
    const phrasing=motion.update({dt,mode,moving,cycle,run:blend,speed,vertical,turn,land,
      forward:speed*Math.cos(strafe),lateral:speed*Math.sin(strafe),...hit,cast,castAge,castWeight:envelope.weight,
      bank:p.flightBank,pitch:p.flightPitch,boost:p.flightBoostPose,brake:p.flightBrakePose,launch:p.flightLaunchPose});
    mixer.update(dt);
    const flow=motion.afterMix();layer.capture();
    shock=Math.max(shock,flow.shock);pressure=Math.max(pressure,flow.pressure);
    secondary.step(dt,mode,speed,vertical,turn,cycle,weight,blend,duty,side,land,p.flightBank);
    art.rotation.x=art.rotation.z=0;art.position.set(0,0,0);
    if(unsupported){if(!dash)flight.pose(art);gait.reset();gait.absorb(dt,dash?1-(1-dashPhase)/.56:0)}
    else{
      art.position.x=side*weight*(.024-.009*blend)*Math.cos(2*Math.PI*(cycle-duty*.5))+phrasing.shift;
      art.position.y=-(weight*(.102+.038*blend+phrasing.bob)+land*.10+phrasing.load+.042*flow.shock);
      gait.update({root:pos,yaw,direction:dir,speed,cycle,stride,lift,duty,dt,moving,mode:moving?(blend>.52?'run':'walk'):'stop'})
    }
    layer.apply({locomotion:mode,airTime,vertical,landWeight:land,bakedMotion:true,capturedGround:!unsupported,dashPhase,dashSpeed:dash?speed:0,
      castState:cast,castProfile:spell,castWeight:envelope.weight,castPhase:envelope.phase,
      aimTwist:.34*Math.sin(t*1.4),aimPitch:.18*Math.cos(t*1.7),moving,
      secondary:{...p,harbour:true,time:t,castAge,motion:secondary.state}});
    const sockets=arms.map(a=>a.hand.getWorldPosition(new T.Vector3()));
    motion.finishHands();
    arms.forEach((a,i)=>assert(a.hand.getWorldPosition(new T.Vector3()).distanceTo(sockets[i])<1e-7,'wrist limit displaced socket'));
    cloak.capture();velocity.y=vertical;
    cloak.apply({velocity,flying:active,grounded:!active,casting:cast!=='idle',topSpeed:CITY_FLIGHT.boostSpeed,
      bank:art.rotation.z,turnRate:turn,dt,airLoad:flow.pressure,impact:flow.shock,crossFlow:flow.sweep,
      strideSway:secondary.state.cloak-.014*phrasing.bank,hemPulse:secondary.state.hem+phrasing.hem});
    actor.updateWorldMatrix(true,true);
    view.set(Math.sin(yaw+.34*Math.sin(t*1.4)),.18*Math.cos(t*1.7),Math.cos(yaw+.34*Math.sin(t*1.4))).normalize();
    if(cast==='release'&&priorCast!=='release')stance.actor.releaseCast(spell);
    else stance.apply(dt);
    priorCast=cast;
    const g=gait.stats(),m=motion.stats();if(m.match)matches.add(m.match);states.add(m.dominant);
    for(let j=0;j<joints.length;j++){
      const b=joints[j],angle=b.quaternion.angleTo(prev[j])*deg*fps/60;
      assert(Number.isFinite(angle),name+' '+b.name);
      if(process.argv.includes('--trace')&&angle>16&&/Arm/.test(b.name))console.log('arm',round(t),b.name,round(angle),cast);
      const group=/^Cloak/.test(b.name)?'cloth':/Leg|Foot/.test(b.name)?'leg':'upper';
      if(i&&angle>worst[group].angle)worst[group]={angle:round(angle),joint:b.name,time:round(t)};
      prev[j].copy(b.quaternion)
    }
    for(let j=0;j<2;j++){
      const bone=ik.chains[j].ankle,point=bone.getWorldPosition(new T.Vector3());
      const toe=bone.children.find(c=>/ToeBase/.test(c.name));
      assert(toe);const tip=toe.getWorldPosition(new T.Vector3());
      const wanted=moving&&t>1.2&&sampleArmoredGait(cycle+j*.5,stride,lift,duty).stance;
      if(wanted)expected++;
      if(g.stance[j]){
        if(wanted)count++;
        const offset=point.distanceTo(new T.Vector3().fromArray(g.footAnchors[j]))*1000;
        anchor=Math.max(anchor,offset);
        if(!anchors[j]){anchors[j]=point;startFoot[j]=tip}
        const drift=(a,b)=>1000*Math.hypot(a.x-b.x,a.z-b.z);
        if(process.argv.includes('--trace')&&drift(startFoot[j],tip)>Math.max(toeSlide,8))console.log(name,'t',round(t),'foot',j,'phase',round((cycle+j*.5)%1),'ankle error',round(offset),'drift',round(drift(anchors[j],point)),round(drift(startFoot[j],tip)),'mode',mode);
        slide=Math.max(slide,drift(anchors[j],point));toeSlide=Math.max(toeSlide,drift(startFoot[j],tip));
      }else{anchors[j]=startFoot[j]=null}
    }
    for(const {fore,hand,rest} of arms){
      const elbow=fore.position.angleTo(hand.position.clone().applyQuaternion(fore.quaternion))*deg;
      const w=rest.clone().invert().multiply(hand.quaternion).normalize();
      const n=Math.hypot(w.x,w.y,w.z);
      wristMax=Math.max(wristMax,deg*2*Math.atan2(n,Math.abs(w.w))*Math.abs(w.z)/Math.max(n,1e-9));
      elbowMin=Math.min(elbowMin,elbow);elbowMax=Math.max(elbowMax,elbow)
    }
    wasAir=unsupported
  }
  const m=motion.stats(),g=gait.stats(),coverage=expected?count/expected:null;
  if(expected)requirePass(coverage>.75,name+' support acquisition');
  if(['walk','run'].includes(name))requirePass(coverage>=limits.minFlatContact&&g.stepCount>=9,name+' contact coverage');
  requirePass(slide<=limits.slideMm&&toeSlide<=limits.slideMm&&anchor<=limits.anchorMm,name+' foot sliding');
  for(const [k,v] of Object.entries(worst))requirePass(v.angle<=limits[k+'DegreesPer60Hz'],name+' '+k+' snap');
  requirePass(m.elbowMin>=.05599&&m.elbowMax<=2.4101&&m.wristMax<=.3561,name+' base limits');
  requirePass(elbowMin>=.05599*deg&&elbowMax<=2.4101*deg&&wristMax<=.3561*deg,name+' final limits');
  if(name==='steps')requirePass(g.previews>0&&g.clearance>.03,'step anticipation');
  if(name==='wall')requirePass(shock>.3,'wall impulse');
  if(name==='air')requirePass(pressure>.7&&matches.has('Boost'),'air response');
  return {name,fps,frames:duration*fps,planted:count,planned:expected,coverage:expected?round(coverage):null,
    strikes:g.stepCount,slideMm:round(slide),toeSlideMm:round(toeSlide),anchorMm:round(anchor),worst,
    matched:[...matches],dominant:[...states],extraClearanceMm:round(1000*g.clearance),
    finalElbowDegrees:[round(elbowMin),round(elbowMax)],finalWristDeviationDegrees:round(wristMax),
    pressure:round(pressure),impact:round(shock),baseElbowDegrees:[round(m.elbowMin*deg),round(m.elbowMax*deg)],
    baseWristDeviationDegrees:round(m.wristMax*deg)}
}
const results=cases.map(c=>runCase(c));
for(const fps of [30,120])for(const c of [...cases.slice(0,8),...cases.slice(-2)])results.push(runCase(c,fps));
const report={scope:'Isolated animation only. Recorded rig, synthetic trajectories and support heights.',limits,seams,results,failures};
if(process.argv.includes('--save'))fs.writeFileSync(file('docs/character/harbour-motion-checks.json'),JSON.stringify(report,null,2)+'\n');
console.log('loops',seams.length,'max seam velocity gap',Math.max(...seams.map(x=>x.velocityGap)));
console.log('final limits deg',Math.min(...results.map(r=>r.finalElbowDegrees[0])),Math.max(...results.map(r=>r.finalElbowDegrees[1])),Math.max(...results.map(r=>r.finalWristDeviationDegrees)));
for(const r of results)if(failures.some(f=>f.startsWith(r.name+' '))||process.argv.includes('--details'))console.log(r.name,r.fps,r.coverage,r.strikes,r.slideMm,r.toeSlideMm,
  ...Object.values(r.worst).map(v=>[v.angle,v.joint?.replace('mixamorig',''),v.time].join('/')));
if(failures.length){console.error(failures);process.exitCode=1}
else console.log('Animation checks passed');
