import {createServer} from 'vite';
import {chromium} from '@playwright/test';
import {existsSync,writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {freemem,totalmem} from 'node:os';

const output='docs/character/qa-locomotion';
mkdirSync(output,{recursive:true});
const report={utc:new Date().toISOString(),sourceModelHash:createHash('sha256').update(readFileSync('public/assets/character/doom.glb')).digest('hex'),
 renderer:false,headless:true,gpuDisabled:true,actualStockGLB:true,actualPlayer:true,actualRapierNavigation:true,fixture:'synthetic controlled collision shapes; not source Town10 or full game. Real key inputs and deterministic fixed-step simulation. World-only mode.',checks:{},cases:{},errors:[],warnings:[],minFreeMiB:Math.round(freemem()/1048576),totalMiB:Math.round(totalmem()/1048576)};
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i])),horiz=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),finite=Number.isFinite;
const avg=a=>a.length?a.reduce((n,v)=>n+v,0)/a.length:null,percent=(a,p)=>{const q=[...a].sort((x,y)=>x-y);return q.length?q[Math.min(q.length-1,Math.floor(p*q.length))]:null;};
const check=(id,value,detail)=>{report.checks[id]=!!value;if(!value&&detail)report.warnings.push(id+': '+detail)};
const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v));
const qangle=(a,b)=>2*Math.acos(clamp(Math.abs(a.reduce((n,x,i)=>n+x*b[i],0)),0,1));
const speed=f=>f.mobility.actualSpeed??0;
const mode=f=>f.mobility.gaitMode??(f.mobility.locomotion==='ground'?'walk':f.mobility.locomotion);
const stance=(f,side)=>{
 const k=side==='Left'?0:1,st=f.mobility.stance;
 if(Array.isArray(st)&&typeof st[k]==='boolean')return st[k];
 if(st&&typeof st[side.toLowerCase()]==='boolean')return st[side.toLowerCase()];
 return ((f.mobility.gaitPhase+k*.5)%1)<(f.mobility.gaitDuty??.5);
};
const localDiff=(frames,locals)=>{
 let pos=0,scale=0,finiteQ=true,maxNorm=0;
 for(const f of frames)for(const [k,v]of Object.entries(f.pose)){
  if(locals[k]){pos=Math.max(pos,dist(v.pos,locals[k].pos));scale=Math.max(scale,dist(v.scale,locals[k].scale));}
  finiteQ&&=v.q.every(finite);maxNorm=Math.max(maxNorm,Math.abs(Math.hypot(...v.q)-1));
 }
 return {position:pos,scale,finiteQ,maxQuaternionNormError:maxNorm};
};
function poseContinuity(frames){
 const d=[],angles=[];
 let max={value:0,bone:'',frame:0};
 for(let i=1;i<frames.length;i++){
  const p=frames[i-1],q=frames[i];if(q.frame!==p.frame+1)continue;
  for(const k of ['Hips','Spine','LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase','RightUpLeg','RightLeg','RightFoot','RightToeBase']){
    if(!p.pose[k]||!q.pose[k])continue;const a=qangle(p.pose[k].q,q.pose[k].q);
    angles.push(a);if(a>max.value)max={value:a,bone:k,frame:q.frame};
  }
  d.push(Math.abs(wrap(q.yaw-p.yaw)));
 }
 return {samples:angles.length,p95Radians:percent(angles,.95),maxRadians:max.value,maxBone:max.bone,maxFrame:max.frame,rootYawP95Radians:percent(d,.95),rootYawMaxRadians:Math.max(0,...d)};
}
function floorMetric(frames,baseline,walkOnly=false){
 const clear=[],penetration=[],footRays=[];
 for(const f of frames)if(f.grounded&&!f.flying&&(!walkOnly||speed(f)>.35)){
  for(const k of ['Left','Right']){
   const p=f.soles[k];if(!finite(p.clearance))continue;
   const e=p.clearance-(baseline.soles[k].clearance??0),planted=stance(f,k);
   if(planted){clear.push(e);penetration.push(Math.min(0,e));footRays.push({frame:f.frame,side:k,clearance:p.clearance,relative:e,sourceHeight:p.ground,rootHeight:f.ground});}
  }
 }
 return {plantedSamples:clear.length,p05RelativeClearance:percent(clear,.05),medianRelativeClearance:percent(clear,.5),p95RelativeClearance:percent(clear,.95),worstPenetration:Math.min(0,...penetration),worstHover:Math.max(0,...clear),raySamples:footRays.filter((_,i)=>i%20===0)};
}
/** Measure actual original outsole vertices, not animation time or generic bone
 * proxies. A foot may pivot/roll; minimum fixed vertex planar drift in each
 * contiguous declared stance is reported with centroid & ankle drift. */
function plantedDrift(frames,filter=()=>true){
 const segments=[];
 for(const side of ['Left','Right']){
  let run=[];
  const close=()=>{
    if(run.length>=6){
      const a=run[0],b=run.at(-1),sp=a.soles[side],ep=b.soles[side];const n=sp.points.length;
      if(n&&n===ep.points.length){
        const perVertex=sp.points.map((v,i)=>Math.max(...run.map(f=>horiz(v,f.soles[side].points[i]))));
        const minFixed=Math.min(...perVertex),meanFixed=avg(perVertex),centroid=Math.max(...run.map(f=>horiz(sp.mean,f.soles[side].mean)));
        const ankle=Math.max(...run.map(f=>horiz(sp.ankle,f.soles[side].ankle))),travel=horiz(a.position,b.position),pathTravel=run.slice(1).reduce((n,f,i)=>n+horiz(f.position,run[i].position),0),yawTravel=run.slice(1).reduce((n,f,i)=>n+Math.abs(wrap(f.yaw-run[i].yaw)),0);
        const g0=sp.ground,g1=ep.ground;
        const anchorFirst=a.mobility.footAnchors?.[side==='Left'?0:1],anchorLast=b.mobility.footAnchors?.[side==='Left'?0:1];
        segments.push({side,start:a.frame,end:b.frame,frames:run.length,mode:mode(a),endMode:mode(b),rootTravel:travel,pathTravel,yawTravel,
         minFixedVertexDrift:minFixed,meanFixedVertexDrift:meanFixed,centroidDrift:centroid,ankleDrift:ankle,anchorDrift:Array.isArray(anchorFirst)&&Array.isArray(anchorLast)?horiz(anchorFirst,anchorLast):null,groundDelta:finite(g0)&&finite(g1)?g1-g0:null});
      }
    }run=[];
  };
  for(const f of frames){
    const valid=f.grounded&&!f.flying&&stance(f,side)&&filter(f);
    if(!valid||run.length&&f.frame!==run.at(-1).frame+1){close();}
    if(valid)run.push(f);
  }close();
 }
 const moving=segments.filter(s=>s.pathTravel>.045||s.yawTravel>.12),raw=moving.map(s=>s.minFixedVertexDrift);
 return {segments,movingSegments:moving.length,p50MinFixedDrift:percent(raw,.5),p95MinFixedDrift:percent(raw,.95),maxMinFixedDrift:Math.max(0,...raw),p95CentroidDrift:percent(moving.map(x=>x.centroidDrift),.95),p95AnkleDrift:percent(moving.map(x=>x.ankleDrift),.95),maxAnchorDrift:Math.max(0,...moving.filter(x=>finite(x.anchorDrift)).map(x=>x.anchorDrift))};
}
function cameraMetric(frames){
 let minDot=1,inside=0,corridor=0,maxStep=0;
 for(let i=0;i<frames.length;i++){
  const f=frames[i];minDot=Math.min(minDot,f.aimDot);if(f.cameraInsideSolid)inside++;
  if(f.cameraHit!=null&&f.cameraHit<f.cameraDistance-.035)corridor++;
  if(i&&f.frame===frames[i-1].frame+1)maxStep=Math.max(maxStep,dist(f.camera,frames[i-1].camera));
 }
 return {minAimDot:minDot,insideSolidFrames:inside,blockedCorridorFrames:corridor,maxWorldCameraStep:maxStep,distanceMin:Math.min(...frames.map(x=>x.cameraDistance)),distanceMax:Math.max(...frames.map(x=>x.cameraDistance))};
}
function legLift(frames,baseline){
 const out={};for(const s of ['Left','Right']){
   out[s]={maxSwingLift:Math.max(0,...frames.filter(f=>f.grounded&&!stance(f,s)&&finite(f.soles[s].clearance)).map(f=>f.soles[s].clearance-(baseline.soles[s].clearance??0)))};
 }return out;
}
function metrics(frames,base,locals,contacts,label){
 const motion=frames.filter(f=>f.grounded&&speed(f)>.35),tail=frames.slice(-45);
 const d=plantedDrift(frames,f=>speed(f)>.35),floor=floorMetric(frames,base,true);
 const duty=Object.fromEntries(['Left','Right'].map(k=>[k,avg(motion.map(f=>stance(f,k)?1:0))]));
 return {label,samples:frames.length,rootDisplacement:horiz(base.position,frames.at(-1).position),maxFootHeight:Math.max(...frames.map(f=>f.position[1])),
  tailSpeed:avg(tail.map(speed)),peakSpeed:Math.max(...frames.map(speed)),groundedFraction:avg(frames.map(x=>x.grounded?1:0)),localInvariance:localDiff(frames,locals),continuity:poseContinuity(frames),planted:d,floor,duty,legLift:legLift(frames,base),camera:cameraMetric(frames),
  footstepCount:contacts.filter(e=>e.kind==='footstep').length,groundedFootsteps:contacts.filter(e=>e.kind==='footstep'&&e.grounded).length,contacts:contacts.filter(e=>['footstep','landing','dash','takeoff','doubleJump'].includes(e.kind))};
}

let browser,server,page,currentFixture,baseline,locals,calibration;
async function init(){
 if(report.minFreeMiB<2700)throw Error('Insufficient available memory for isolated browser rig; did not launch.');
 server=await createServer({configFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0,strictPort:false}});await server.listen();
 const exes=[process.env['PROGRAMFILES(X86)']+'/Microsoft/Edge/Application/msedge.exe',process.env.PROGRAMFILES+'/Google/Chrome/Application/chrome.exe'];
 const executablePath=existsSync(chromium.executablePath())?undefined:exes.find(existsSync);
 browser=await chromium.launch({headless:true,args:['--disable-gpu','--disable-software-rasterizer'],...(executablePath?{executablePath}:{})});
 page=await browser.newPage({viewport:{width:960,height:540}});page.on('pageerror',e=>report.errors.push(e.message));
}
async function load(fixture){
 if(currentFixture){await page.evaluate(()=>window.loco?.dispose()).catch(()=>{});}
 const port=server.httpServer.address().port;await page.goto('http://127.0.0.1:'+port+'/tests/qa-locomotion-lab.html?world=1&sandbox=1&feel=1&fixture='+fixture);
 await page.waitForFunction(()=>!!window.loco,{timeout:40000});
 currentFixture=fixture;
 calibration=await page.evaluate(()=>window.loco.calibration);locals=await page.evaluate(()=>window.loco.initialLocals);baseline=await page.evaluate(()=>window.loco.snapshot());
 if(!baseline.loaded)throw Error('Actual stock Doom GLB unavailable: '+baseline.assetError);
 report.calibration??={};report.calibration[fixture]={Left:{...calibration.Left},Right:{...calibration.Right},baselineSole:{Left:baseline.soles.Left.clearance,Right:baseline.soles.Right.clearance},localBounds:baseline.position};
}
async function reset(){
 await page.evaluate(()=>window.loco.reset());baseline=await page.evaluate(()=>window.loco.snapshot());return baseline;
}
async function step(n){
 const free=Math.round(freemem()/1048576);report.minFreeMiB=Math.min(report.minFreeMiB,free);
 if(free<1100)throw Error('Memory safety guard stopped own isolated browser: '+free+' MiB free');
 return page.evaluate(n=>window.loco.step(n),n);
}
async function contacts(){return page.evaluate(()=>window.loco.contacts)}
const kd=k=>page.keyboard.down(k),ku=k=>page.keyboard.up(k),press=k=>page.keyboard.press(k);
async function keys(keys,n){
 for(const k of keys)await kd(k);try{return await step(n)}finally{for(const k of [...keys].reverse())await ku(k)}
}
function saveCase(id,frames,base,events,more={}){
 const m=metrics(frames,base,locals,events,id);report.cases[id]={...m,...more};
 // Keep actual fixed vertex positions and key bones in timestamped raw frame
 // traces so independent reviewers can recompute every stance metric.
 writeFileSync(output+'/'+id+'-frames.json',JSON.stringify({baseline:base,frames,contacts:events,calibration},null,0));
 return m;
}
function stableMotion(frames){return frames.slice(-65).filter(f=>f.grounded&&speed(f)>.35)}
function directionMetrics(base,frames,expected){
 const last=frames.at(-1),delta=last.position.map((v,i)=>v-base.position[i]);
 const norm=Math.hypot(delta[0],delta[2]),dot=(delta[0]*expected[0]+delta[2]*expected[1])/Math.max(.001,norm);
 const tail=stableMotion(frames),yawDot=avg(tail.map(f=>Math.sin(f.yaw)*expected[0]+Math.cos(f.yaw)*expected[1]));
 return {delta,actualMotionDot:dot,avatarHeadingDot:yawDot,stableSpeed:avg(tail.map(speed))};
}
async function keyDirection(id,key,expected){
 const b=await reset(),frames=await keys([key],126),e=await contacts(),m=saveCase(id,frames,b,e,{direction:directionMetrics(b,frames,expected)});
 const d=report.cases[id].direction;
 check(id+'ActualMotion',d.actualMotionDot>.99&&m.rootDisplacement>2,d);
 check(id+'HumanWalkSpeed',d.stableSpeed>=1.50&&d.stableSpeed<=2.25,'measured stable speed '+d.stableSpeed);
 check(id+'Heading',d.avatarHeadingDot>.94,'actual avatar movement heading dot '+d.avatarHeadingDot);
 check(id+'StanceSlide',m.planted.movingSegments>=2&&m.planted.p95MinFixedDrift<=.095&&m.planted.p95CentroidDrift<=.14,'actual sole stance p95 '+m.planted.p95MinFixedDrift);
 check(id+'GroundClearance',m.floor.plantedSamples>=25&&m.floor.p95RelativeClearance<.11&&m.floor.p05RelativeClearance>-.085,'relative outsole height '+JSON.stringify(m.floor));
 check(id+'AlternateFootfalls',m.footstepCount>=2&&m.footstepCount===m.groundedFootsteps&&m.legLift.Left.maxSwingLift>.055&&m.legLift.Right.maxSwingLift>.055);
}
try{
 await init();await load('flat');
 check('ActualFootGeometrySamples',calibration.Left.count>100&&calibration.Right.count>100&&calibration.Left.chosen.length>=8&&calibration.Right.chosen.length>=8);
 check('WorldGaitDiagnostics',Array.isArray(baseline.mobility.stance)&&baseline.mobility.gaitMode!==undefined);
 for(const [id,key,vec]of [['walkForward','w',[0,-1]],['walkBackward','s',[0,1]],['strafeRight','d',[1,0]],['strafeLeft','a',[-1,0]]])await keyDirection(id,key,vec);
 // Diagonal normalization and speed should agree with axial walking.
 let b=await reset(),diag=await keys(['w','d'],130),e=await contacts();let m=saveCase('diagonalWalk',diag,b,e,{direction:directionMetrics(b,diag,[Math.SQRT1_2,-Math.SQRT1_2])});
 check('DiagonalNormalized',Math.abs(report.cases.diagonalWalk.direction.stableSpeed-report.cases.walkForward.direction.stableSpeed)<.12&&report.cases.diagonalWalk.direction.actualMotionDot>.99);
 // Deliberate start, steady walk, release; compare actual key release marker.
 b=await reset();let before=await step(12);await kd('w');let start=await step(110);await ku('w');let stop=await step(60);e=await contacts();
 let stopDistance=horiz(start.at(-1).position,stop.at(-1).position),settle=stop.slice(-18);
 m=saveCase('startStop',[...before,...start,...stop],b,e,{firstFrameSpeed:speed(start[0]),speedAt200ms:speed(start[11]),speedAt500ms:speed(start[29]),stopDistance,finalSpeed:avg(settle.map(speed)),settledFeetDrift:Math.max(horiz(settle[0].soles.Left.mean,settle.at(-1).soles.Left.mean),horiz(settle[0].soles.Right.mean,settle.at(-1).soles.Right.mean)),postReleaseFootsteps:e.filter(x=>x.kind==='footstep'&&x.frame>start.at(-1).frame).length});
 check('SmoothAcceleration',speed(start[0])<.9&&speed(start[29])>1.5,'start speed '+speed(start[0])+' at500ms '+speed(start[29]));
 check('ControlledStop',stopDistance<.5&&report.cases.startStop.finalSpeed<.08&&report.cases.startStop.settledFeetDrift<.06,'stop drift '+stopDistance);
 check('StopNoPhantomFootsteps',e.filter(x=>x.kind==='footstep'&&x.frame>start.at(-1).frame+25).length===0);
 // Continuous walk → held Shift run → walk, no dash on modifier release.
 b=await reset();await kd('w');let walking=await step(90);await kd('Shift');let sprint=await step(100);await ku('Shift');let returnWalk=await step(85);await ku('w');let sprintStop=await step(40);e=await contacts();
 m=saveCase('walkRunTransition',[...walking,...sprint,...returnWalk,...sprintStop],b,e,{walkSpeed:avg(walking.slice(-40).map(speed)),runSpeed:avg(sprint.slice(-40).map(speed)),runInitialSpeed:speed(sprint[0]),returnWalkSpeed:avg(returnWalk.slice(-40).map(speed)),dashCount:sprintStop.at(-1).mobility.dashCount,modes:[...new Set([...walking,...sprint,...returnWalk].map(mode))]});
 let t=report.cases.walkRunTransition;
 check('DistinctHumanWalkAndRun',t.walkSpeed>1.5&&t.walkSpeed<2.25&&t.runSpeed>3.05&&t.runSpeed<3.85&&t.returnWalkSpeed>1.5&&t.returnWalkSpeed<2.25);
 check('NoInstantRunSnap',t.runInitialSpeed<t.runSpeed-.35&&t.runInitialSpeed>=t.walkSpeed-.45);
 check('HeldSprintIsNotDash',t.dashCount===0);
 check('WalkRunFootPlant',m.planted.movingSegments>=5&&m.planted.p95MinFixedDrift<.13&&m.planted.p95CentroidDrift<.20);
 check('WalkRunPoseContinuity',m.continuity.p95Radians<.24&&m.continuity.maxRadians<1.05);
 // Stop and reverse with real input, not diagnostic yaw assignment.
 for(const [id,key,vec]of [['turn90','d',[1,0]],['reverse180','s',[0,1]]]){
   b=await reset();await kd('w');let lead=await step(94);await ku('w');await kd(key);let turn=await step(100);await ku(key);let settled=await step(36);e=await contacts();
   const frames=[...lead,...turn,...settled],boundary=lead.at(-1).frame;
   const tdrift=plantedDrift(frames,f=>Math.abs(f.frame-boundary)<36&&speed(f)>.32);
   m=saveCase(id,frames,b,e,{transitionFrame:boundary,actualTurnDirection:directionMetrics(lead.at(-1),turn,vec),transitionStance:tdrift});
   const q=report.cases[id];check(id+'Direction',q.actualTurnDirection.actualMotionDot>.96&&q.actualTurnDirection.avatarHeadingDot>.94);
   check(id+'PlantedTurnDrift',tdrift.movingSegments>=1&&tdrift.p95MinFixedDrift<.18&&tdrift.p95CentroidDrift<.26,'turn planted sole fixed vertex drift '+tdrift.p95MinFixedDrift);
   check(id+'NoBoneSnap',m.continuity.p95Radians<.28&&m.continuity.maxRadians<1.35&&m.continuity.rootYawMaxRadians<.62);
 }
 // Character casting pose only: no combat simulation or ability effects.
 b=await reset();await page.evaluate(()=>window.loco.prepareCast('mystic-bind'));let hold=await step(26);
 await kd('w');let castWalk=await step(94);await press('Space');let castJump=await step(57);
 await page.evaluate(()=>window.loco.releaseCast('mystic-bind'));let castRecover=await step(48);await ku('w');let castStop=await step(45);e=await contacts();
 m=saveCase('castWalkingAndJump',[...hold,...castWalk,...castJump,...castRecover,...castStop],b,e,{
  stableHeldWalk:castWalk.filter(f=>f.mobility.castState==='hold'&&speed(f)>.8).length,
  airborneStates:[...new Set(castJump.map(f=>f.mobility.locomotion))],heldJumpFrames:castJump.filter(f=>!f.grounded&&f.mobility.castState==='hold').length,
  recovery:castRecover.at(-1).mobility.castState,castSocketSeparation:dist(b.socket,hold.at(-1).socket),aim:cameraMetric([...castWalk,...castJump])});
 let c=report.cases.castWalkingAndJump;
 check('CastDoesNotOverrideWalkOrAim',c.stableHeldWalk>50&&c.castSocketSeparation>.1&&c.aim.minAimDot>.998&&c.planted.movingSegments>=2);
 check('CastJumpAndLandDistinct',c.heldJumpFrames>10&&c.airborneStates.some(v=>v==='takeoff')&&c.airborneStates.some(v=>v==='fall')&&e.some(x=>x.kind==='landing'&&x.grounded)&&c.recovery==='idle');
 // Real free camera drag while moving. Only isolated browser pointer; OS
 // pointer / focus not changed. Report central aim and camera follow motion.
 b=await reset();await kd('w');let prior=await step(50);await page.mouse.move(480,270);await page.mouse.down({button:'right'});await page.mouse.move(680,270,{steps:8});await page.mouse.up({button:'right'});let rotated=await step(95);await ku('w');e=await contacts();
 m=saveCase('moveWhileLooking',[...prior,...rotated],b,e,{viewDirectionBefore:prior.at(-1).forward,viewDirectionAfter:rotated.at(-1).forward,actualRootYaw:rotated.at(-1).yaw});
 check('ActuallyLookWhileMoving',dist(prior.at(-1).forward,rotated.at(-1).forward)>.18&&m.rootDisplacement>2&&m.camera.minAimDot>.998);
 // Genuine dash independent of walk/run and with physically grounded recovery.
 b=await reset();await press('Shift');let dash=await step(45);e=await contacts();m=saveCase('dashRecovery',dash,b,e,{actualDashDistance:horiz(b.position,dash.at(-1).position),dashCount:dash.at(-1).mobility.dashCount,traceCount:e.filter(x=>x.kind==='dashTrail').length,recovered:dash.at(-1).mobility.locomotion});
 check('ActualCoordinateDash',report.cases.dashRecovery.actualDashDistance>5.8&&report.cases.dashRecovery.actualDashDistance<7.4&&report.cases.dashRecovery.dashCount===1);
 check('DashRecoveryAndAim',!dash.at(-1).mobility.dashActive&&dash.at(-1).grounded&&m.camera.minAimDot>.998);
 // Shift+T key chord must not cause latent dash or source-foot placement drift.
 b=await reset();await kd('Shift');let chord=await step(4);await press('t');chord.push(...await step(4));await ku('Shift');chord.push(...await step(35));e=await contacts();m=saveCase('restoreChordNoDash',chord,b,e,{actualDrift:horiz(b.position,chord.at(-1).position),dashCount:chord.at(-1).mobility.dashCount});
 check('ModifierChordStationary',report.cases.restoreChordNoDash.actualDrift<.03&&report.cases.restoreChordNoDash.dashCount===0&&!e.some(x=>x.kind==='dash'||x.kind==='dashTrail'));
 // Independent exact support tests, original source physics interface. The
 // fixture is not Town10; real city geometry CPU report is a separate agent.
 for(const [fixture,key,frames,endY] of [['curb','d',162,.15],['stepLow','w',195,.20],['step','w',180,.28],['ramp','w',250,1.0]]){
   await load(fixture);b=await reset();let route=await keys([key],frames);let rest=await step(25);e=await contacts();
   m=saveCase(fixture,[...route,...rest],b,e,{expectedFinalSurfaceY:endY,actualFinalFootY:rest.at(-1).position[1],actualRaySurface:rest.at(-1).ground,actualGrounded:rest.at(-1).grounded,routeMinY:Math.min(...route.map(x=>x.position[1])),
    rise:rest.at(-1).position[1]-b.position[1],supportErrorP95:percent(route.filter(x=>x.grounded&&finite(x.ground)).map(x=>Math.abs(x.position[1]-x.ground)),.95)});
   const v=report.cases[fixture];
   check(fixture+'ActualSupportHeight',v.actualGrounded&&Math.abs(v.actualRaySurface-endY)<.02&&Math.abs(v.actualFinalFootY-v.actualRaySurface)<.08&&v.rise>endY-.09,'actual nav and root height '+JSON.stringify({ground:v.actualRaySurface,feet:v.actualFinalFootY,rise:v.rise}));
   check(fixture+'OriginalSoleContact',m.floor.plantedSamples>=25&&m.floor.p95RelativeClearance<.15&&m.floor.p05RelativeClearance>-.12,'per-foot outsole contact vs actual downward ray '+JSON.stringify({p05:m.floor.p05RelativeClearance,p95:m.floor.p95RelativeClearance}));
   check(fixture+'NoStanceSlide',m.planted.movingSegments>=2&&m.planted.p95MinFixedDrift<.14,'sole fixed drift '+m.planted.p95MinFixedDrift);
   check(fixture+'NoFalseLandingCue',!e.some(x=>x.kind==='landing'&&x.strength>.60),'curb/step/ramp should not fake fall impact');
   // Preserve the higher abrupt-step limitation as a failed climb gate if
   // nav refuses. Independently prove visually clean handling of obstruction.
   if(fixture==='step'&&!report.checks.stepActualSupportHeight){
     const blocked=route.filter(f=>f.position[2]<.72&&f.position[2]>.24),last=blocked.slice(15);
     const blockedContinuity=poseContinuity(blocked),modeTransitions=last.slice(1).filter((f,i)=>mode(f)!==mode(last[i])).length;
     const falseSteps=e.filter(x=>x.kind==='footstep'&&last.length&&x.frame>last[0].frame).length;
     report.cases.step.blockedHandling={frames:blocked.length,maxPoseDelta:blockedContinuity.maxRadians,maxBone:blockedContinuity.maxBone,rootYawMax:blockedContinuity.rootYawMaxRadians,modeTransitions,falseSteps,finalMode:mode(route.at(-1)),finalHorizontalSpeed:speed(route.at(-1))};
     check('HighStepBlockedPoseStable',blocked.length>10&&blockedContinuity.maxRadians<.95&&modeTransitions<=2&&falseSteps===0,'blocked step must not produce repeated gait restart/large ankle snap');
   }
 }
 await load('wall');b=await reset();await kd('w');let wall=await step(245);let blocked=await step(50);await ku('w');let stopWall=await step(25);e=await contacts();
 let p=stopWall.at(-1);m=saveCase('wallStop',[...wall,...blocked,...stopWall],b,e,{endZ:p.position[2],blockedSpeed:avg(blocked.slice(-30).map(speed)),blockedGaitDelta:Math.abs(blocked.at(-1).mobility.gaitPhase-blocked[10].mobility.gaitPhase),blockedFootsteps:e.filter(x=>x.kind==='footstep'&&x.frame>blocked[0].frame+10).length});
 let w=report.cases.wallStop;check('SolidWallCollisionNoPhantomRun',w.endZ>=5.02&&w.endZ<5.25&&w.blockedSpeed<.08&&w.blockedGaitDelta<.02&&w.blockedFootsteps===0);
 const dashCount=p.mobility.dashCount;await press('Shift');let noDash=await step(30);e=await contacts();m=saveCase('blockedDash',noDash,p,e,{dashCountBefore:dashCount,dashCountAfter:noDash.at(-1).mobility.dashCount,actualDisplacement:horiz(p.position,noDash.at(-1).position),dashTraceAfter:e.filter(x=>x.kind==='dashTrail'&&x.frame>p.frame).length});
 check('BlockedDashNoFalseEffect',report.cases.blockedDash.actualDisplacement<.12&&report.cases.blockedDash.dashCountBefore===report.cases.blockedDash.dashCountAfter&&report.cases.blockedDash.dashTraceAfter===0);
 await load('camera');b=await reset();let cameraWalk=await keys(['w'],130);let back=await keys(['s'],85);e=await contacts();m=saveCase('cameraObstruction',[...cameraWalk,...back],b,e,{initialDistance:b.cameraDistance,clearDistance:Math.max(...cameraWalk.map(x=>x.cameraDistance))});
 check('CameraRealGeometryClearance',m.camera.insideSolidFrames===0&&m.camera.blockedCorridorFrames===0&&m.camera.minAimDot>.998&&report.cases.cameraObstruction.clearDistance-report.cases.cameraObstruction.initialDistance>.5);
 const all=Object.values(report.cases);
 check('ExactStockJointTranslationsAndScale',all.every(x=>x.localInvariance.position<1e-6&&x.localInvariance.scale<1e-6&&x.localInvariance.finiteQ&&x.localInvariance.maxQuaternionNormError<1e-5));
 check('NoPageErrors',report.errors.length===0);
}catch(e){report.failure=String(e.stack||e);}
finally{
 try{await page?.evaluate(()=>window.loco?.dispose())}catch{}
 try{await browser?.close()}catch{}try{await server?.close()}catch{}
 report.endFreeMiB=Math.round(freemem()/1048576);report.passed=Object.values(report.checks).every(Boolean)&&!report.failure;
 writeFileSync(output+'/report.json',JSON.stringify(report,null,2));
 const compact=Object.fromEntries(Object.entries(report.cases).map(([id,c])=>[id,{distance:c.rootDisplacement,speed:c.tailSpeed,peak:c.peakSpeed,plantedP95:c.planted.p95MinFixedDrift,soleP05:c.floor.p05RelativeClearance,soleP95:c.floor.p95RelativeClearance,poseP95:c.continuity.p95Radians,poseMax:c.continuity.maxRadians,groundedFraction:c.groundedFraction,footsteps:c.footstepCount,actualFinalFootY:c.actualFinalFootY,ray:c.actualRaySurface,turnDrift:c.transitionStance?.p95MinFixedDrift,camera:c.camera}]));
 console.log(JSON.stringify({checks:report.checks,passed:report.passed,failure:report.failure,errors:report.errors,warnings:report.warnings,cases:compact,minFreeMiB:report.minFreeMiB},null,2));
}
if(!report.passed)process.exitCode=1;
