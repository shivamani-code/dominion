// Isolated Vite transform ONLY. No live source files, game state, actor IDs,
// rendering options, or input are altered. Exact anchor guards reject drift.
import fs from 'node:fs';
import path from 'node:path';
const srcRoot=path.resolve('src').replaceAll('\\','/');
const probeCode=`
const __doomFrameProbe=(()=>{
 let active=false,rows:any[]=[],current:any=null,lastRaf:number|null=null,label='',want=151,queueEvery=25,queuePending=false,run=0;
 const start=(name:string,n=151,queue=25)=>{if(active)throw Error('Probe already active');label=name;want=Math.max(2,Math.min(301,n));queueEvery=Math.max(15,queue);rows=[];current=null;lastRaf=null;active=true;run++;};
 const open=(raf:number,frame:number)=>{
  if(!active)return;const now=performance.now();
  current={label,frame,raf,interval:lastRaf===null?null:raf-lastRaf,tickStart:now,mark:now,phase:{},sub:{},calls:{},steps:0};
  lastRaf=raf;
 };
 const phase=(name:string)=>{if(!current)return;const now=performance.now();current.phase[name]=(current.phase[name]??0)+now-current.mark;current.mark=now;};
 const subStart=()=>current?performance.now():-1;
 const subEnd=(name:string,t:number)=>{if(current&&t>=0){current.sub[name]=(current.sub[name]??0)+performance.now()-t;current.calls[name]=(current.calls[name]??0)+1;}};
 const step=()=>{if(current)current.steps++;};
 const submitted=(renderer:any,view:any)=>{
  if(!current)return;
  const info=renderer.info.render;current.drawCalls=info.drawCalls??info.calls;current.triangles=info.triangles;current.renderFrameCalls=info.frameCalls??null;
  current.view={position:view.position.toArray(),quaternion:view.quaternion.toArray(),fov:view.fov,zoom:view.zoom};
  if(rows.length%queueEvery!==0||queuePending)return;
  // No await or forced GPU sync in the frame loop. A sparse async queue
  // drain latency includes queued work + callback scheduling, NOT GPU task duration.
  const queue=renderer.backend?.device?.queue;if(!queue||typeof queue.onSubmittedWorkDone!=='function')return;
  const row=current,issued=performance.now(),token=run;queuePending=true;
  try{queue.onSubmittedWorkDone().then(()=>{row.queueDrainWallMs=performance.now()-issued;},()=>{row.queueDrainRejected=true;}).finally(()=>{queuePending=false;});}
  catch{queuePending=false;row.queueDrainRejected=true;}
 };
 const close=()=>{if(!current)return;phase('hudAndEnd');const r=current;r.tickWallMs=performance.now()-r.tickStart;delete r.mark;delete r.tickStart;rows.push(r);current=null;if(rows.length>=want)active=false;};
 const status=()=>({active,rows:rows.length,queuePending,label});
 const read=()=>({label,active,queuePending,rows:rows.slice(),meaning:'performance.now CPU wall slices + real RAF interval; queue drain sparse asynchronous wall latency, not GPU timestamp'});
 return {start,open,phase,subStart,subEnd,step,submitted,close,status,read};
})();
Object.assign(globalThis,{__doomFrameProbe});
`;
function once(code,from,to,label){
 const at=code.indexOf(from);if(at<0||code.indexOf(from,at+from.length)>=0)throw Error('Exact phase anchor not unique: '+label);
 return code.slice(0,at)+to+code.slice(at+from.length);
}
export function instrumentMain(code){
 code=code.replaceAll(String.fromCharCode(13,10),String.fromCharCode(10));
 code=once(code,'function tick(now:number){',probeCode+'\nfunction tick(now:number){','tick');
 code=once(code,' frame++;\n if(elapsed>0)',' frame++;\n __doomFrameProbe.open(now,frame);\n if(elapsed>0)','frame open');
 code=once(code,'while(accumulator>=step&&iterations<5){','while(accumulator>=step&&iterations<5){\n     __doomFrameProbe.phase("fixedOverhead");__doomFrameProbe.step();','fixed head');
 code=once(code,'stance?.beforeStep();player.update(step);stance?.apply(step);','__doomFrameProbe.phase("cityActors");stance?.beforeStep();player.update(step);stance?.apply(step);','city actor step');
 code=once(code,'combat.update(step);destruction.update(step);worldState?.update(step);fx.update(step);impactFx.update(step,camera);','__doomFrameProbe.phase("playerPoseAndCamera");combat.update(step);__doomFrameProbe.phase("combat");destruction.update(step);__doomFrameProbe.phase("destructionPhysics");worldState?.update(step);fx.update(step);impactFx.update(step,camera);__doomFrameProbe.phase("worldStateAndEffects");','combat/destruction');
 code=once(code,' daylight?.follow(player.position',' __doomFrameProbe.phase("fixedOverhead");\n daylight?.follow(player.position','end fixed');
 code=once(code,' if(worldEnabled){const e=view.matrixWorld.elements;',' __doomFrameProbe.phase("lightAndCamera");\n if(worldEnabled){const e=view.matrixWorld.elements;','light camera');
 code=once(code,' traffic?.render(view,player.position);',' __doomFrameProbe.phase("presentationAndAudio");\n traffic?.render(view,player.position);','presentation');
 code=once(code,'foliageVisibility?.noteView(view);try{renderer.render(scene,view)}catch(err)','foliageVisibility?.noteView(view);__doomFrameProbe.phase("sceneActorPrep");try{renderer.render(scene,view);__doomFrameProbe.phase("rendererCpuSubmit");__doomFrameProbe.submitted(renderer,view)}catch(err)','renderer');
 code=once(code,' requestAnimationFrame(tick);\n}\n// Live switch retains',' __doomFrameProbe.close();\n requestAnimationFrame(tick);\n}\n// Live switch retains','end frame');
 return code;
}
export function instrumentCombat(code){
 code=code.replaceAll(String.fromCharCode(13,10),String.fromCharCode(10));
 code=once(code,'const exact=player.raycastWorld?.(p,dir,length),loose=options.raycastLoose?.(p,dir,length);',
 'const __probe=(globalThis as any).__doomFrameProbe;const __rayStart=__probe?.subStart()??-1;const exact=player.raycastWorld?.(p,dir,length);__probe?.subEnd("solidNavigationRay",__rayStart);const __looseStart=__probe?.subStart()??-1;const loose=options.raycastLoose?.(p,dir,length);__probe?.subEnd("looseSourceRay",__looseStart);','exact and loose ray');
 code=once(code,'if(world&&includeReactive){const r=options.worldRaycast?.(p,dir,Math.min(length,nearest));',
 'if(world&&includeReactive){const __reactiveStart=__probe?.subStart()??-1;const r=options.worldRaycast?.(p,dir,Math.min(length,nearest));__probe?.subEnd("reactiveSourceRay",__reactiveStart);','reactive ray');
 code=once(code,'if(!options.mission&&options.cityRaycast){const q=options.cityRaycast(p,dir,Math.min(length,nearest+.001));',
 'if(!options.mission&&options.cityRaycast){const __cityStart=__probe?.subStart()??-1;const q=options.cityRaycast(p,dir,Math.min(length,nearest+.001));__probe?.subEnd("cityActorRay",__cityStart);','city ray');
 return code;
}
export function tracePlugin(){
 return {name:'isolated-native-frame-phase-probe',enforce:'pre',transform(code,id){
  const p=id.split('?')[0].replaceAll('\\','/');
  if(p===srcRoot+'/main.ts')return {code:instrumentDrawAndActors(instrumentMain(code)),map:null};
  if(p===srcRoot+'/combat.ts')return {code:instrumentCombat(code),map:null};
 }};
}
const drawProbeCode=`
const __doomDrawCensus=(()=>{
 let requested:string|null=null,complete:any=null,active:any=null;
 const request=(label:string)=>{if(requested||active)throw Error('Draw census busy');requested=label;complete=null;};
 const family=(o:any)=>{
  const ancestry:string[]=[];let p=o;while(p){if(p.name)ancestry.push(String(p.name));p=p.parent;}
  const names=ancestry.join(' / '),root=ancestry.at(-1)??'unnamed';
  let cls='other:'+root;
  if(names.includes('Town10 source material render batches'))cls=o.userData?.mutableGround||/original perimeter|mutable authored|original asphalt/i.test(o.name)?'authored mutable/perimeter':'authored static merged batches';
  else if(names.includes('CARLA Town10HD / original authored layout'))cls=o.isInstancedMesh?'authored original instanced':'authored original noninstanced';
  else if(names.includes('AUTHORED ASSETS')||names.includes('Town10 removable source tile'))cls='source destruction representation';
  else if(names.includes('Town10 active authored-car traffic'))cls='traffic original models/effects';
  else if(names.includes('Real imported CARLA ambient pedestrians'))cls='pedestrian original models';
  return {family:cls,root,ancestry:ancestry.slice(0,6)};
 };
 const begin=(renderer:any,view:any)=>{
  if(!requested||active)return;const info=renderer.info,backend=renderer.backend,update=info?.update,draw=backend?.draw;
  if(typeof update!=='function'||typeof draw!=='function'){complete={label:requested,error:'Actual WebGPU info.update/backend.draw unavailable'};requested=null;return;}
  const table=new Map<string,any>(),objects=new Map<number,any>(),camIds=new Map<any,number>();let ro:any=null;
  const counts={draws:0,triangles:0,points:0,lines:0,noContext:0};
  active={label:requested,renderer,info,backend,update,draw,table,objects,counts,view:{position:view.position.toArray(),q:view.quaternion.toArray(),fov:view.fov,zoom:view.zoom}};
  requested=null;
  backend.draw=function(r:any,...args:any[]){const prev=ro;ro=r;try{return draw.call(this,r,...args)}finally{ro=prev;}};
  info.update=function(object:any,count:number,instanceCount:number){
   const prev={draws:info.render.drawCalls,triangles:info.render.triangles,points:info.render.points,lines:info.render.lines};
   const result=update.call(this,object,count,instanceCount);
   const delta={draws:info.render.drawCalls-prev.draws,triangles:info.render.triangles-prev.triangles,points:info.render.points-prev.points,lines:info.render.lines-prev.lines};
   if(delta.draws<=0)return result;
   counts.draws+=delta.draws;counts.triangles+=delta.triangles;counts.points+=delta.points;counts.lines+=delta.lines;if(!ro)counts.noContext+=delta.draws;
   let desc=objects.get(object.id);if(!desc){const f=family(object);desc={id:object.id,name:object.name,root:f.root,ancestry:f.ancestry,family:f.family,instanced:!!object.isInstancedMesh,skinned:!!object.isSkinnedMesh,castShadow:!!object.castShadow,geometry:object.geometry?.name,draws:0,triangles:0,passes:{}};objects.set(object.id,desc);}
   const camera=ro?.camera;let index=camIds.get(camera);if(index===undefined){index=camIds.size;camIds.set(camera,index);}
   const pass=camera===view?'actual main view':camera?'other camera '+index+' '+(camera.type??'')+' '+(camera.name??''):'unattributed camera';
   const mat=ro?.material??object.material,materialName=Array.isArray(mat)?'multi material':(mat?.name??''),materialType=Array.isArray(mat)?'multi':(mat?.type??'');
   const key=[desc.family,pass,desc.instanced?'instanced':desc.skinned?'skinned':'plain',materialType].join('|');
   let row=table.get(key);if(!row){row={family:desc.family,pass,materialType,draws:0,triangles:0,points:0,lines:0,ids:new Set<number>(),materials:new Set<string>()};table.set(key,row)}
   row.draws+=delta.draws;row.triangles+=delta.triangles;row.points+=delta.points;row.lines+=delta.lines;row.ids.add(object.id);row.materials.add(materialName);desc.draws+=delta.draws;desc.triangles+=delta.triangles;desc.passes[pass]=(desc.passes[pass]??0)+delta.draws;
   return result;
  };
 };
 const end=()=>{
  if(!active)return;const a=active;active=null;a.info.update=a.update;a.backend.draw=a.draw;
  const final={draws:a.info.render.drawCalls,triangles:a.info.render.triangles,points:a.info.render.points,lines:a.info.render.lines,frameCalls:a.info.render.frameCalls};
  const groups=Array.from(a.table.values()).map((x:any)=>({...x,ids:x.ids.size,materials:Array.from(x.materials)})).sort((x:any,y:any)=>y.draws-x.draws);
  complete={label:a.label,view:a.view,counts:a.counts,rendererInfo:final,exactCountCoverage:a.counts.draws===final.draws&&a.counts.triangles===final.triangles,groups,objects:Array.from(a.objects.values()).sort((x:any,y:any)=>y.triangles-x.triangles),note:'One actual rendered frame; same native renderer.info.update counters. Camera names/pass groups observed, non-main NOT automatically labelled shadow. Census overhead not included in performance windows.'};
 };
 const status=()=>({pending:!!requested||!!active,done:!!complete});
 const read=()=>complete;
 return {request,begin,end,status,read};
})();
Object.assign(globalThis,{__doomDrawCensus});
`;
export function instrumentDrawAndActors(code){
 code=once(code,'function tick(now:number){',drawProbeCode+'\nfunction tick(now:number){','draw census declarations');
 code=once(code,'cityReaction?.step(step);pedestrians?.step(step,player.position);traffic?.step(step,player.position,pedestrians?.trafficObstacles());','cityReaction?.step(step);__doomFrameProbe.phase("cityReaction");pedestrians?.step(step,player.position);__doomFrameProbe.phase("pedestrianStep");traffic?.step(step,player.position,pedestrians?.trafficObstacles());__doomFrameProbe.phase("trafficStep");','city actor split');
 code=once(code,'__doomFrameProbe.phase("cityActors");stance?.beforeStep();','__doomFrameProbe.phase("cityDamageDrain");stance?.beforeStep();','city damage drain split');
 code=once(code,'try{renderer.render(scene,view);__doomFrameProbe.phase("rendererCpuSubmit");__doomFrameProbe.submitted(renderer,view)}catch(err)','try{__doomDrawCensus.begin(renderer,view);try{renderer.render(scene,view)}finally{__doomDrawCensus.end()}__doomFrameProbe.phase("rendererCpuSubmit");__doomFrameProbe.submitted(renderer,view)}catch(err)','actual draw counter census');
 return code;
}