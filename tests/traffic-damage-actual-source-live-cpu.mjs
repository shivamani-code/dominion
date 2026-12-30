// Actual authored CARLA geometry, isolated CPU scene and Rapier source body.
// No browser, no new map, no generated replacement car geometry.
import * as T from 'three';import {createServer}from'vite';import fs from'node:fs';import path from'node:path';
const stage=path.resolve('.'),src='public/assets/environment-town10/town10-v6.gltf',g=JSON.parse(fs.readFileSync(src,'utf8')),fd=fs.openSync(path.join(path.dirname(src),g.buffers[0].uri),'r');
const types={5121:[Uint8Array,1],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]},n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function arr(i){const a=g.accessors[i],b=g.bufferViews[a.bufferView],[C,sz]=types[a.componentType],k=n[a.type],stride=b.byteStride??k*sz,range=Buffer.alloc((a.count-1)*stride+k*sz);fs.readSync(fd,range,0,range.length,(b.byteOffset??0)+(a.byteOffset??0));const out=new C(a.count*k);for(let r=0;r<a.count;r++)for(let q=0;q<k;q++){const at=r*stride+q*sz;out[r*k+q]=a.componentType===5126?range.readFloatLE(at):a.componentType===5125?range.readUInt32LE(at):a.componentType===5123?range.readUInt16LE(at):range.readUInt8(at)}return out}
const scene=new T.Scene(),root=new T.Group(),stageRoot=new T.Group();root.name='CARLA Town10HD / original authored layout';scene.add(root);root.add(stageRoot);
const mats=new Map(),sourceCounts=[],sourceMaterialRefs=[];
function geometry(p){const x=new T.BufferGeometry();x.setAttribute('position',new T.BufferAttribute(arr(p.attributes.POSITION),3));if(p.attributes.NORMAL!==undefined)x.setAttribute('normal',new T.BufferAttribute(arr(p.attributes.NORMAL),3));if(p.attributes.TEXCOORD_0!==undefined)x.setAttribute('uv',new T.BufferAttribute(arr(p.attributes.TEXCOORD_0),2));x.setIndex(new T.BufferAttribute(arr(p.indices),1));return x}
for(const modelName of ['SM_MiniCooperS','SM_SeatLeon']){
 const m=g.meshes.find(x=>x.name===modelName),parent=new T.Group();parent.name=modelName+'_(-2, -5)';stageRoot.add(parent);let count=0;
 for(const p of m.primitives){const geo=geometry(p);count+=geo.index.count/3;let mat=mats.get(p.material);if(!mat){mat=new T.MeshStandardMaterial({name:g.materials[p.material].name});const c=g.materials[p.material].pbrMetallicRoughness?.baseColorFactor;if(c)mat.color.setRGB(...c.slice(0,3));if(/^MI_BodyWStaticMesh[47]$/.test(mat.name)){mat.map=new T.Texture();mat.normalMap=new T.Texture();sourceMaterialRefs.push({mat,map:mat.map,normalMap:mat.normalMap,color:mat.color.clone()});}mats.set(p.material,mat)}parent.add(new T.Mesh(geo,mat))}
 sourceCounts.push(count);
}
const trashSource=g.meshes.find(x=>x.name==='SM_TrashCan01'),trash=geometry(trashSource.primitives[0]);trash.rotateX(-Math.PI/2);trash.computeBoundingBox();trash.translate(...trash.boundingBox.getCenter(new T.Vector3()).negate().toArray());trash.computeBoundingBox();fs.closeSync(fd);
scene.updateMatrixWorld(true,true);globalThis.location=new URL('http://127.0.0.1:5197/?physics=cpu&feel=1&sandbox=1&world=1');
const vite=await createServer({root:stage,configFile:false,cacheDir:path.join(stage,'evaluation/traffic-damage-review/.vite-traffic-damage-live-source-cpu'),server:{middlewareMode:true,hmr:false,watch:null}});let report={checks:{},sourceCounts};let solver,nav;
const check=(name,value)=>{report.checks[name]=!!value;if(!value)console.error('FAIL '+name)};
const v=(...a)=>new T.Vector3(...a),point=a=>({x:a.x,y:a.y,z:a.z}),dt=1/60;
try{
 const {createCityTraffic}=await vite.ssrLoadModule('/src/city-traffic.ts');
 const {createImportedDestruction}=await vite.ssrLoadModule('/src/imported-destruction.ts');
 const {createMapNavigation}=await vite.ssrLoadModule('/src/player-navigation.ts');
 let debris=[];const traffic=createCityTraffic(scene,'medium','night',()=>debris,undefined);if(!traffic)throw Error('Actual source model reconstruction failed');
 const camera=new T.PerspectiveCamera(60,16/9,.07,350);let player=v(1000,0,1000);
 const stat=()=>traffic.stats(),agent=id=>stat().agents.find(c=>c.id===id),body=id=>traffic.navigationBodies().find(c=>c.id===id);
 const render=()=>{traffic.render(camera,player);scene.updateMatrixWorld(true,true)};
 function witness(){for(const b of traffic.navigationBodies()){
  const o=b.position.clone().add(v(b.half.x+.55,0,0).applyQuaternion(b.rotation)),d=b.position.clone().sub(o).normalize(),h=traffic.raycast(point(o),point(d),8);
  if(h?.id===b.id)return {b,o,d,h};
 }throw Error('No exact traffic ray witness')}
 render();const initial=stat();report.initial={sources:sourceCounts,cars:initial.vehicles,lamps:initial.visibleHeadLamps,batches:initial.batches,wheels:initial.rotatingWheelBatches};
 const first=traffic.navigationBodies()[0],fake={kind:'direct',targetId:first.id,point:point(first.position),strength:1,sequence:'flag-off'};
 check('legacyFlagOffNoDamageNoExtraVFX',traffic.damage(fake).hits.length===0&&!traffic.raycast(point(first.position),{x:1,y:0,z:0},4)&&traffic.damageStats().enabled===false&&traffic.damageStats().visual===null);
 check('realSourceVehiclesAndLamps',initial.vehicles===35&&initial.visibleHeadLamps===70&&sourceCounts[0]===28668&&sourceCounts[1]===25261&&initial.rotatingWheelBatches>=16);
 traffic.setDamageEnabled(true);traffic.reset();render();
 const w=witness(),id=w.b.id,a0=agent(id),meshName=(a0.model===1?'Traffic SM_SeatLeon_MI_BodyWStaticMesh4':'Traffic SM_MiniCooperS_MI_BodyWStaticMesh7'),mesh=scene.getObjectByName(meshName),slot=stat().agents.filter(a=>a.model===a0.model).findIndex(a=>a.id===id),otherSlot=slot===0?1:0;
 const paint0=new T.Color(),control0=new T.Color();mesh.getColorAt(slot,paint0);mesh.getColorAt(otherSlot,control0);
 const event={kind:'direct',targetId:id,point:w.h.point,strength:.60,sequence:'actual-ray-one',normal:w.h.normal,direction:point(w.d)};
 const miss=traffic.damage({...event,point:{x:w.h.point.x,y:w.h.point.y+8,z:w.h.point.z},sequence:'miss'}),misId=traffic.damage({...event,targetId:'traffic:999:0',sequence:'wrong-id'});
 const hit1=traffic.damage(event),dupe=traffic.damage(event),a1=agent(id);render();
 const damagedColor=new T.Color(),control1=new T.Color();mesh.getColorAt(slot,damagedColor);mesh.getColorAt(otherSlot,control1);
 check('directExactHullAndWrongPointRejected',w.h.id===id&&w.h.distance>.52&&w.h.distance<.60&&miss.hits.length===0&&misId.hits.length===0&&hit1.hits.length===1&&a1.hp<70&&a1.hp>0);
 check('duplicateSequenceNoSecondDamage',dupe.hits.length===0&&a1.damageCount===1);
 check('actualPaintWearOnlyTarget',damagedColor.getHex()!==paint0.getHex()&&control0.getHex()===control1.getHex()&&sourceMaterialRefs.every(x=>x.mat.map===x.map&&x.mat.normalMap===x.normalMap&&x.mat.color.equals(x.color)));
 check('changedActualLampSocket',stat().visibleHeadLamps<initial.visibleHeadLamps&&a1.lamps!==15);
 const hit2=traffic.damage({...event,strength:.95,sequence:'actual-ray-two'}),disabled=agent(id);const frozenBody=body(id).position.clone(),frozenRot=body(id).rotation.clone(),frozenTravel=disabled.travel;
 // Disabled actor remains exact original model/OBB and traffic holds behind it.
 player.copy(body(id).position);player.y=0;player.add(v(0,0,5));camera.position.copy(player).add(v(4,4,5));camera.lookAt(body(id).position);
 for(let i=0;i<35;i++)traffic.step(dt,player);render();
 const hot=traffic.damageStats().visual;check('confirmed disable owns short lived source fire',hot.burningWrecks===1&&hot.renderedFlames===2&&hot.flameDrawBudget===1);
 for(let i=35;i<2400;i++){traffic.step(dt,player);if(i%24===0)render()}
 render();const end=agent(id),h2=traffic.raycast(point(w.o),point(w.d),8),sameBody=body(id),wm=new T.Matrix4();mesh.getMatrixAt(slot,wm);const visiblePos=v(0,0,a0.model===1?.74:.72).applyMatrix4(wm),visualRot=new T.Quaternion().setFromRotationMatrix(wm);
 const nearestSameRoute=stat().agents.filter(c=>c.route===end.route&&c.id!==id).map(c=>({id:c.id,d:Math.hypot(c.position[0]-end.position[0],c.position[2]-end.position[2]),speed:c.speed,reason:c.reason})).sort((a,b)=>a.d-b.d)[0];
 const repeated=traffic.damage({...event,strength:1,sequence:'disabled-rehit'});
 report.disabled={id,before:a0,damaged:a1,disabled,end,hit1,hit2,visibleHeadLamps:stat().visibleHeadLamps,disabledVisual:traffic.damageStats().visual,nearestSameRoute,ray:h2,visibleError:visiblePos.distanceTo(frozenBody),visualRotationError:visualRot.angleTo(frozenRot),wreckTilt:stat().wrecks.find(w=>w.id===id)};
 check('confirmedDisablePersistentNoReactivation',hit2.hits[0]?.state==='disabled'&&disabled.hp===0&&end.hp===0&&end.speed===0&&end.travel===frozenTravel&&end.reason==='disabled'&&repeated.hits.length===0);
 check('disabledOriginalBodyAndColliderStay',sameBody.position.distanceTo(frozenBody)<1e-7&&sameBody.rotation.angleTo(frozenRot)<1e-6&&report.disabled.visibleError<1e-4&&report.disabled.visualRotationError<1e-3&&Math.abs(report.disabled.wreckTilt?.roll??0)>.04&&h2?.id===id&&body(id).half.length()>1.4);
 check('ambientsDoNotDriveThroughDisabledCar',nearestSameRoute.d>3.1&&stat().agents.some(a=>a.id!==id&&a.travel>40));
 check('disabledNoHeadlampsAndBoundedPersistentSmoke',stat().visibleHeadLamps===initial.visibleHeadLamps-2&&end.lamps===0&&traffic.damageStats().visual.burningWrecks===0&&traffic.damageStats().visual.activeSmoke>0&&traffic.damageStats().visual.activeSmoke<=45&&traffic.damageStats().visual.drawBudget===3);
 check('directResultsNeverDuplicatedInDrain',traffic.drainDamageEvents().length===0);
 // Actual player capsule query against persistent source OBB in a small CPU
 // fixture. No substitute geometry for the vehicle and no full-city load.
 const walkFloor=new T.Mesh(new T.PlaneGeometry(25,25),new T.MeshBasicMaterial());walkFloor.rotation.x=-Math.PI/2;walkFloor.position.set(frozenBody.x,0,frozenBody.z);const collision=new T.Group();collision.add(walkFloor);collision.updateMatrixWorld(true);
 nav=await createMapNavigation({surface:collision,bounds:new T.Box3(v(frozenBody.x-12,-2,frozenBody.z-12),v(frozenBody.x+12,20,frozenBody.z+12)),getTrafficBodies:()=>[sameBody]});
 const o=frozenBody.clone().add(v(4,0,0).applyQuaternion(frozenRot));o.y=.03;let feet=nav.support(o), toward=frozenBody.clone().sub(feet);toward.y=0;toward.normalize();const navRay=nav.ray(feet.clone().add(v(0,.85,0)),toward,5);
 for(let i=0;i<90;i++)nav.move(feet,toward.x*.08,-.025,toward.z*.08,false);
 const local=feet.clone().sub(frozenBody).applyQuaternion(frozenRot),playerGap=local.x-sameBody.half.x;report.nav={navRay,playerGap,feet:feet.toArray()};
 check('actualPlayerQueryStopsAgainstDisabledHull',typeof navRay==='number'&&navRay>1&&navRay<3&&playerGap>.20&&playerGap<.6);nav.dispose();nav=null;
 const repaired=traffic.repair(id);render();check('sameWreckRepairClearsTilt',repaired&&agent(id).hp===100&&stat().wrecks.every(w=>w.id!==id)&&Math.abs(v(0,0,1).applyQuaternion(body(id).rotation).y-1)<1e-6);
 traffic.reset();render();
 const restored=stat();
 check('exactTResetVisualAndTrafficIdentity',restored.agents.every((c,i)=>c.id===initial.agents[i].id&&c.hp===100&&c.lamps===15&&c.damageState==='intact'&&c.position.every((v,j)=>v===initial.agents[i].position[j]))&&restored.visibleHeadLamps===initial.visibleHeadLamps&&traffic.damageStats().visual.activeSmoke===0&&traffic.damageStats().ledger.accepted===0);
 // Area requires a real hull overlap and gameplay supplied reach/occlusion.
 const a=witness(),area={kind:'area',targetId:a.b.id,point:point(a.b.position.clone().add(v(a.b.half.x+.4,0,0).applyQuaternion(a.b.rotation))),radius:1.2,strength:1,sequence:'real-area-test'};
 const blocked=traffic.damage(area,()=>false),allowed=traffic.damage(area,()=>true),far=traffic.damage({...area,point:{x:2000,y:10,z:2000},sequence:'area-far'},()=>true);
 check('areaActualHullAndReachGate',blocked.hits.length===0&&allowed.hits.length===1&&allowed.hits[0].damage>60&&far.hits.length===0&&traffic.damage({...area,sequence:'area-duplicate-new-shape',targetId:'missing'},()=>true).hits.length===0);
 traffic.reset();render();
 // Real moving CARLA trashcan body in an isolated Rapier solver. It is
 // released beside a genuine source car; car damage follows actual sampled
 // OBB sweep/overlap, never a fabricated proximity cue.
 const b=witness().b,carId=b.id,side=v(0,1,0).applyQuaternion(b.rotation),start=b.position.clone().addScaledVector(side,b.half.y+1.3);start.y=.82;
 const fixtureScene=new T.Scene(),srcMesh=new T.Mesh(trash,new T.MeshStandardMaterial({name:'MI_TrashCan01'}));srcMesh.name='SM_TrashCan01 actual source fixture';srcMesh.position.copy(start);fixtureScene.add(srcMesh);
 const sourceSurface=new T.Group();fixtureScene.add(sourceSurface);fixtureScene.updateMatrixWorld(true);
 solver=await createImportedDestruction(fixtureScene,{objects:[srcMesh],collisionSurface:sourceSurface,worldMode:true,sandbox:true,feel:true,groundHalfExtent:300,maxDynamic:4,maxLiveBodies:4});
 const realSource=solver.getTargets()[0],emitAt=v(...realSource.center),direction=side.clone().negate(),release=solver.blast(emitAt,2.2,36,direction);const frames=[],damageContacts=[];
 // The same live debris-source metadata API is consumed by traffic wrapper.
 player=v(1000,0,1000);let firstHit=null;
 for(let i=0;i<120;i++){solver.update(dt);debris=sourceSurface.userData.dynamicSourceDebris();traffic.step(dt,player);const hits=traffic.drainDamageEvents();if(hits.length){damageContacts.push(...hits);firstHit??=i;}if(i%8===0)frames.push({i,source:solver.getTargets()[0].position,car:agent(carId),contact:traffic.damageStats().verifiedDebrisContacts});}
 report.debris={source:realSource,release,carId,firstHit,damageContacts,frames,final:solver.getTargets()[0]};
 check('actualRapierSourceMotionCausesMeasuredVehicleContact',release>0&&firstHit!==null&&damageContacts.some(h=>h.actor==='vehicle'&&h.id===carId&&h.kind==='debris'&&h.sourceId===realSource.id&&h.damage>0)&&traffic.damageStats().verifiedDebrisContacts===damageContacts.length);
 check('externalFakeDebrisAndNoiseAreNotHP',traffic.damage({kind:'debris',targetId:carId,sourceId:'fictional-nearby',point:point(body(carId).position),radius:.04,strength:1,sequence:'unverified-contact'}).hits.length===0);
 traffic.reset();render();check('contactLedgerAndSmokeReset',traffic.damageStats().verifiedDebrisContacts===0&&traffic.damageStats().visual.activeSmoke===0&&traffic.drainDamageEvents().length===0);
}finally{nav?.dispose();solver?.dispose();await vite.close();fs.writeFileSync('docs/qa-living-city/traffic-damage-actual-source-live-cpu.json',JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks,initial:report.initial,disabled:report.disabled&&{id:report.disabled.id,hp:report.disabled.end.hp,travel:report.disabled.end.travel,nearest:report.disabled.nearestSameRoute,visual:report.disabled.disabledVisual,visibleError:report.disabled.visibleError},nav:report.nav,debris:report.debris&&{sourceId:report.debris.source.id,release:report.debris.release,firstHit:report.debris.firstHit,hits:report.debris.damageContacts}},null,2))}
if(Object.values(report.checks).some(v=>!v))process.exitCode=1;
