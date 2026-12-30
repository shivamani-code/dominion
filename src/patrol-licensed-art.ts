import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import type {PatrolEnemyFrame} from './patrol-enemy-art';
/** Genuine authorized local source rigs. CARLA walker: CC BY 4.0 (see
 * public/assets/pedestrians/NOTICE.md). Sable Warden: CC BY 3.0 (see
 * public/assets/enemy/LICENSE.md). Retain original source rig, skinning,
 * textures and clips; all added fictional kit is independently authored.
 * Shared meshes/textures are not disposed by an individual patrol instance. */
export type PatrolRigTemplate={scene:T.Group;animations:T.AnimationClip[]};
export type PatrolHitVolume={node:T.Object3D;box:T.Box3};
type GroundKind='soldier'|'robot'|'mech';
let sourceSable:PatrolRigTemplate|undefined,sourceMale:PatrolRigTemplate|undefined,loading:Promise<unknown>|undefined;
let usedExistingSable=false,usedExistingMale=false,failures:string[]=[];
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),clamp=T.MathUtils.clamp;
function bone(root:T.Object3D,name:string){return root.getObjectByName(name)||root.getObjectByName(T.PropertyBinding.sanitizeNodeName(name));}
function valid(t:PatrolRigTemplate|undefined,clip:string){
 if(!t?.animations.some(a=>a.name===clip))return false;
 let hasSkin=false;t.scene.traverse(o=>{if((o as T.SkinnedMesh).isSkinnedMesh)hasSkin=true;});return hasSkin;
}
export async function prepareLicensedPatrolArt(scene:T.Object3D,maleTemplate?:PatrolRigTemplate,loader=new GLTFLoader()){
 if(loading)return loading;
 const existing=scene.getObjectByName('Sable Warden imported mech') as T.Group|undefined;
 const rig=existing?.children.find(c=>c.isObject3D) as T.Group|undefined;
 if(rig&&existing?.animations){const fromScene={scene:rig,animations:existing.animations};if(valid(fromScene,'Idle-cycle')){sourceSable=fromScene;usedExistingSable=true;}}
 if(valid(maleTemplate,'Walk')){sourceMale=maleTemplate;usedExistingMale=true;}
 const track=async()=>{
   if(!sourceSable){try{const g=await loader.loadAsync('/assets/enemy/sable-mech.glb');if(valid(g,'Idle-cycle'))sourceSable=g;else failures.push('Sable source lacks rig or clips');}catch{failures.push('Sable source could not load');}}
   if(!sourceMale){try{const g=await loader.loadAsync('/assets/pedestrians/walker-male.glb');if(valid(g,'Walk'))sourceMale=g;else failures.push('Male walker lacks source rig or clips');}catch{failures.push('Male walker could not load');}}
   return {sable:!!sourceSable,male:!!sourceMale,usedExistingSable,usedExistingMale,failures:[...failures]};
 };
 loading=track();return loading;
}
export function licensedPatrolStats(){return {sable:!!sourceSable,male:!!sourceMale,usedExistingSable,usedExistingMale,failures:[...failures]};}
function colorKit(root:T.Object3D,kind:GroundKind,index:number,matSet:Set<T.Material>){
 const owned=new Map<T.Material,T.Material>(),body:{m:T.MeshStandardMaterial;original:T.Color;emission:T.Color;emissionStrength:number;optic:boolean}[]=[];
 root.traverse(o=>{const mesh=o as T.SkinnedMesh;if(!mesh.isSkinnedMesh)return;mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
   function material(m:T.Material){let n=owned.get(m);if(n)return n;n=m.clone();owned.set(m,n);matSet.add(n);
     const a=n as T.MeshStandardMaterial;if(!a.isMeshStandardMaterial)return n;const optic=/robotemitter|Original source lens/i.test(m.name);
     if(kind==='soldier'&&/Cloth/i.test(m.name)){a.color.multiply(new T.Color(index%2?0x556466:0x434e55));a.roughness=Math.max(.66,a.roughness);}
     if(kind==='mech'&&/playerobot/i.test(m.name)){a.color.multiply(new T.Color(0xcbbcac));a.roughness=Math.min(.74,Math.max(.43,a.roughness));}
     if(kind==='robot'&&/playerobot/i.test(m.name)){a.color.multiply(new T.Color(0xb1c4c8));}
     if(optic){a.color.setHex(0x563c24);a.emissive.setHex(0xff7430);a.emissiveIntensity=1.2;}
     body.push({m:a,original:a.color.clone(),emission:a.emissive.clone(),emissionStrength:a.emissiveIntensity,optic});return n;
   }
   mesh.material=Array.isArray(mesh.material)?mesh.material.map(material):material(mesh.material);
 });return body;
}
function evalSkins(root:T.Object3D){root.parent?.updateWorldMatrix(true,false);root.updateMatrixWorld(true);root.traverse(o=>{const m=o as T.SkinnedMesh;if(m.isSkinnedMesh)m.skeleton.update();});}
const humanMajors=['crl_hips__C','crl_spine__C','crl_spine01__C','crl_Head__C','crl_arm__L','crl_foreArm__L','crl_hand__L','crl_arm__R','crl_foreArm__R','crl_hand__R','crl_thigh__L','crl_leg__L','crl_foot__L','crl_thigh__R','crl_leg__R','crl_foot__R'];
const robotMajors=['hips','chest','head.001','upper_arm.L','forearm.L','hand.L','upper_arm.R','forearm.R','hand.R','thigh.L','shin.L','foot.L','thigh.R','shin.R','foot.R'];
/** Exact source weighted vertices are apportioned into articulated local
 * boxes after an actual source clip pose. Boxes follow each relevant native
 * bone and its transform (not a whole bounding "soldier-shaped" point). */
function sourceVolumes(root:T.Object3D,kind:GroundKind){
 const names=kind==='soldier'?humanMajors:robotMajors,nodes=names.map(n=>bone(root,n)).filter((o):o is T.Object3D=>!!o),byNode=new Map<T.Object3D,T.Box3>(),inverses=new Map<T.Object3D,T.Matrix4>(),centers=new Map<T.Object3D,T.Vector3>();
 for(const n of nodes){byNode.set(n,new T.Box3());inverses.set(n,n.matrixWorld.clone().invert());centers.set(n,n.getWorldPosition(v()));}
 const world=v(),point=v(),alias=new Map<T.Bone,T.Object3D|undefined>(),skinMeshes:T.SkinnedMesh[]=[];
 root.traverse(o=>{if((o as T.SkinnedMesh).isSkinnedMesh)skinMeshes.push(o as T.SkinnedMesh)});
 for(const m of skinMeshes){const g=m.geometry,pos=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;if(!pos||!si||!sw)continue;
   for(let i=0;i<pos.count;i++){
     let slot=0,best=sw.getComponent(i,0);for(let j=1;j<4;j++)if(sw.getComponent(i,j)>best){slot=j;best=sw.getComponent(i,j);}
     const owner=m.skeleton.bones[si.getComponent(i,slot)];let n=alias.get(owner);
     if(!alias.has(owner)){let p:T.Object3D|null=owner;while(p&&!byNode.has(p))p=p.parent;n=p??undefined;alias.set(owner,n);}
     m.getVertexPosition(i,world).applyMatrix4(m.matrixWorld);
     if(!n){let distance=Infinity;for(const p of nodes){const d=centers.get(p)!.distanceToSquared(world);if(d<distance){distance=d;n=p;}}}
     if(n)byNode.get(n)!.expandByPoint(point.copy(world).applyMatrix4(inverses.get(n)!));
   }
 }
 const boxes:PatrolHitVolume[]=[];for(const [node,box]of byNode){if(!box.isEmpty()){const radius=box.getSize(v());if(radius.lengthSq()>1e-8){box.expandByScalar(.018);boxes.push({node,box});}}}
 return boxes;
}
function armorKit(root:T.Object3D,model:T.Object3D,kind:GroundKind,matSet:Set<T.Material>,geometrySet:Set<T.BufferGeometry>,boxes:PatrolHitVolume[]){
 const paint=new T.MeshStandardMaterial({color:kind==='soldier'?0x34454b:0x5b4f3e,roughness:.47,metalness:.52}),dark=new T.MeshStandardMaterial({color:0x162024,roughness:.74,metalness:.09}),edge=new T.MeshStandardMaterial({color:kind==='soldier'?0x65757a:0x9a907c,roughness:.41,metalness:.66}),light=new T.MeshStandardMaterial({color:kind==='soldier'?0x527c90:0x9c4c21,emissive:kind==='soldier'?0x8adef3:0xff9b46,emissiveIntensity:.75,metalness:.1,roughness:.28});
 for(const m of [paint,dark,edge,light])matSet.add(m);
 const rtInverse=()=>root.matrixWorld.clone().invert(),center=(b:T.Object3D)=>b.getWorldPosition(v()).applyMatrix4(rtInverse()),group=(name:string,p:T.Vector3)=>{const q=new T.Group();q.name=name;q.position.copy(p);root.add(q);return q;};
 function mesh(g:T.BufferGeometry,owner:T.Group,mat:T.Material,name:string,x=0,y=0,z=0){geometrySet.add(g);const m=new T.Mesh(g,mat);m.name=name;m.position.set(x,y,z);m.castShadow=mat!==light;m.receiveShadow=mat!==light;owner.add(m);return m;}
 function panel(owner:T.Group,name:string,w:number,h:number,d:number,mat:T.Material,x=0,y=0,z=0){return mesh(new RoundedBoxGeometry(w,h,d,3,Math.min(w,h,d)*.24),owner,mat,name,x,y,z);}
 function facePanel(owner:T.Group,name:string,w:number,h:number,d:number,mat:T.Material,x=0,y=0,z=0,taper=.76){
    const sh=new T.Shape();sh.moveTo(-w*.5,-h*.36);sh.lineTo(-w*taper*.5,-h*.5);sh.lineTo(w*taper*.5,-h*.5);sh.lineTo(w*.5,-h*.36);sh.lineTo(w*.5,h*.28);sh.lineTo(w*.31,h*.5);sh.lineTo(-w*.31,h*.5);sh.lineTo(-w*.5,h*.28);sh.closePath();
    const bevel=Math.min(w,h,d)*.15,g=new T.ExtrudeGeometry(sh,{depth:d,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,steps:1});g.translate(0,0,-d*.5);
    return mesh(g,owner,mat,name,x,y,z);
 }
 function attach(b:T.Object3D,q:T.Group){
    root.updateWorldMatrix(true,true);b.attach(q);root.updateWorldMatrix(true,true);
    const box=new T.Box3();q.traverse(o=>{const m=o as T.Mesh;if(!m.isMesh)return;if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();box.union(m.geometry.boundingBox!.clone().applyMatrix4(b.matrixWorld.clone().invert().multiply(m.matrixWorld)));});
    const found=boxes.find(p=>p.node===b);if(found)found.box.union(box);else if(!box.isEmpty())boxes.push({node:b,box});
 }
 const foot=(side:string)=>bone(model,kind==='soldier'?'crl_foot__'+side:'foot.'+side);
 if(kind==='soldier'){
   const h=bone(model,'crl_Head__C'),c=bone(model,'crl_spine01__C'),hips=bone(model,'crl_hips__C');
   if(h){
     const p=center(h),hat=group('Soldier helmet / original human head preserved beneath',p.add(v(0,.087,0)));
     const sphere=new T.SphereGeometry(1,28,20,0,Math.PI*2,0,Math.PI*.74);sphere.scale(.126,.147,.142);mesh(sphere,hat,paint,'Curved composite helmet shell');
     facePanel(hat,'Low profile sealed optical visor',.214,.096,.046,dark,0,-.023,.121,.91);
     facePanel(hat,'Face guard',.165,.102,.052,paint,0,-.085,.116,.69);
     facePanel(hat,'Tinted optical strip',.174,.028,.016,light,0,-.012,.154,.96);
     for(const side of [-1,1]){const e=mesh(new T.CylinderGeometry(.050,.054,.047,24),hat,edge,'Curved communications cheek',side*.121,-.018,0);e.rotation.z=Math.PI/2;panel(hat,'Cheek seal',.044,.078,.10,dark,side*.102,-.064,.051);}
     attach(h,hat);
   }
   if(c){
     const p=center(c).add(v(0,.045,0)),vest=group('Fitted human chest kit',p);
     panel(vest,'Woven torso carrier',.354,.309,.247,dark,0,.014,.015);
     for(const s of [-1,1]){
       facePanel(vest,'Curved front plate',.178,.204,.045,paint,s*.092,.038,.153,.76);
       panel(vest,'Side fastening strap',.05,.217,.20,edge,s*.174,.015,.015);
       for(let k=0;k<3;k++)panel(vest,'Fabric seam and pocket closure',.072,.014,.009,dark,s*.094,-.018+k*.027,.184);
     }
     facePanel(vest,'Lower flexible rib plate',.287,.072,.041,edge,0,-.115,.153,.89);
     panel(vest,'Rear utility rucksack',.25,.26,.133,paint,0,.02,-.166);panel(vest,'Backpack woven flank',.245,.035,.14,dark,0,-.09,-.167);
     panel(vest,'Identity light',.082,.020,.014,light,0,.100,.182);
     attach(c,vest);
   }
   if(hips){const belt=group('Fitted belt and utility pouches',center(hips));panel(belt,'Waist wrap',.302,.078,.249,dark);for(const s of [-1,1]){panel(belt,'Raised side utility pouch',.088,.111,.127,paint,s*.151,-.02,.065);panel(belt,'Pouch flap',.088,.034,.016,edge,s*.151,.02,.136);}attach(hips,belt);}
   for(const side of ['L','R']){
     const upper=bone(model,'crl_arm__'+side),lower=bone(model,'crl_foreArm__'+side),hand=bone(model,'crl_hand__'+side),shin=bone(model,'crl_leg__'+side),ankle=foot(side);
     if(upper&&lower){
       const aa=center(upper),bb=center(lower),q=group('Fitted shoulder pad '+side,aa.clone().lerp(bb,.2));q.quaternion.setFromUnitVectors(v(0,-1,0),bb.clone().sub(aa).normalize());
       facePanel(q,'Human shoulder pad',.132,.153,.082,paint,0,-.03,.04);panel(q,'Shoulder seam',.126,.024,.065,edge,0,.014,.05);attach(upper,q);
     }
     if(lower&&hand){const aa=center(lower),bb=center(hand),q=group('Human forearm wrap '+side,aa.clone().lerp(bb,.54));q.quaternion.setFromUnitVectors(v(0,-1,0),bb.clone().sub(aa).normalize());
       panel(q,'Forearm padded sleeve',.105,.173,.098,dark);facePanel(q,'Forearm panel',.114,.163,.039,paint,0,0,.044);if(side==='R')panel(q,'Arcane wrist source',.073,.025,.015,light,0,-.058,.074);attach(lower,q);}
     if(shin&&ankle){const aa=center(shin),bb=center(ankle),q=group('Human shin guards '+side,aa.clone().lerp(bb,.37));q.quaternion.setFromUnitVectors(v(0,-1,0),bb.clone().sub(aa).normalize());
       facePanel(q,'Rounded knee protector',.126,.137,.043,paint,0,.13,.033);facePanel(q,'Source leg armor reinforcement',.107,.235,.040,dark,0,-.02,.035);attach(shin,q);}
   }
 }else if(kind==='mech'){
   // Genuine Sable armor/body underneath a different broad industrial siege
   // kit. Extra profile is authored at real chest and native shoulder bones.
   const c=bone(model,'chest'),h=bone(model,'head.001');
   if(c){const q=group('Siege dorsal shell',center(c).add(v(0,.16,-.23)));
     facePanel(q,'Wide faceted industrial breastplate',1.29,.73,.15,paint,0,.25,.72,.74);
     facePanel(q,'Chest vertical protective ridge',.34,.64,.20,edge,0,.24,.85,.60);
     for(const s of [-1,1]){
       facePanel(q,'Tall back-mounted armor rail',.50,1.24,.40,paint,s*.57,.39,-.40,.69);
       facePanel(q,'Layered rail face',.42,.85,.12,edge,s*.57,.48,-.67,.72);
       for(let k=0;k<5;k++)panel(q,'Recessed rail seam',.26,.048,.039,dark,s*.57,.2+k*.14,-.748);
       panel(q,'Rear status stripe',.18,.055,.030,light,s*.57,.80,-.77);
     }
     attach(c,q);}
   for(const side of ['L','R']){
      const upper=bone(model,'upper_arm.'+side),lower=bone(model,'forearm.'+side),shin=bone(model,'shin.'+side),ankle=foot(side),sgn=side==='L'?1:-1;
      if(upper&&lower){const p=center(upper),q=group('Siege shoulder plate '+side,p.add(v(sgn*.13,.14,0)));
        facePanel(q,'Large segmented shoulder armor',.74,.57,.31,paint,0,.10,.12,.70);facePanel(q,'Raised shoulder rail',.60,.25,.10,edge,0,.35,.17);facePanel(q,'Side marker ledge',.42,.064,.03,light,0,.11,.31);attach(upper,q);}
      if(shin&&ankle){const aa=center(shin),bb=center(ankle),q=group('Siege lower-leg armor '+side,aa.clone().lerp(bb,.57));q.quaternion.setFromUnitVectors(v(0,-1,0),bb.clone().sub(aa).normalize());
        facePanel(q,'Extended leg plating',.52,.71,.135,paint,0,-.04,.20,.75);for(let k=0;k<3;k++)panel(q,'Layered seam',.35,.041,.043,dark,0,.17-k*.15,.286);attach(shin,q);}
   }
   if(h){const q=group('Siege optical brow crest',center(h).add(v(0,.20,0)));facePanel(q,'Armored crest crown',.66,.29,.25,paint,0,0,.06,.73);panel(q,'Crest registration marker',.30,.065,.024,light,0,.01,.205);attach(h,q);}
 }
 return light;
}
export function createLicensedGroundArt(parent:T.Object3D,index:number,kind:GroundKind){
 const template=kind==='soldier'?sourceMale:sourceSable;if(!template)return undefined;
 const root=new T.Group();root.name='DOMINION / '+kind+' original licensed rig '+index;parent.add(root);
 const model=cloneSkeleton(template.scene);root.add(model);model.visible=true;const parts:T.SkinnedMesh[]=[];
 model.traverse(o=>{if((o as T.SkinnedMesh).isSkinnedMesh){const m=o as T.SkinnedMesh;parts.push(m);m.skeleton.pose();}});
 const matSet=new Set<T.Material>(),geometrySet=new Set<T.BufferGeometry>(),materialState=colorKit(model,kind,index,matSet);
 const mixer=new T.AnimationMixer(model),actions=new Map<string,T.AnimationAction>();
 for(const clip of template.animations)actions.set(clip.name,mixer.clipAction(clip));
 const idleName=kind==='soldier'?'Idle':'Idlecombatrest-cycle',idle=actions.get(idleName)??actions.get(kind==='soldier'?'Idle':'Idle-cycle')!;
 if(!idle||!parts.length){root.removeFromParent();matSet.forEach(m=>m.dispose());return undefined;}
 idle.play();idle.setEffectiveWeight(1);mixer.update(.001);evalSkins(root);
 const bounds=new T.Box3().setFromObject(model,true),height=kind==='soldier'?1.9:kind==='robot'?2.36:4.9,rawHeight=bounds.max.y-bounds.min.y;
 if(!Number.isFinite(rawHeight)||rawHeight<.05){root.removeFromParent();matSet.forEach(m=>m.dispose());return undefined;}
 const scale=height/rawHeight,initial=model.position.clone();model.scale.multiplyScalar(scale);
 // Determine normalized center from actual source pose after scaling, not
 // a guessed source rest offset. Ground origin remains measured feet.
 evalSkins(root);
 const scaled=new T.Box3().setFromObject(model,true),mid=scaled.getCenter(v());model.position.add(v(-mid.x,-scaled.min.y,-mid.z));evalSkins(root);
 const home=model.position.clone();
 const hitVolumes=sourceVolumes(model,kind);
 const addedLight=armorKit(root,model,kind,matSet,geometrySet,hitVolumes);
 evalSkins(root);
 const hips=bone(model,kind==='soldier'?'crl_hips__C':'hips'),rightHand=bone(model,kind==='soldier'?'crl_hand__R':'hand.R'),leftFoot=bone(model,kind==='soldier'?'crl_foot__L':'foot.L'),rightFoot=bone(model,kind==='soldier'?'crl_foot__R':'foot.R');
 const feet=[leftFoot,rightFoot].filter((x):x is T.Object3D=>!!x),pivot=root.worldToLocal(hips?.getWorldPosition(v())??root.getWorldPosition(v())),motion=v(),inv=new T.Matrix4(),point=v();
 // Exact original skinned sole witnesses. Never seat a character by a loose
 // hit box: a wide bone-local box can rotate below the visible shoe/foot.
 type Witness={mesh:T.SkinnedMesh;index:number;y:number};
 const soles=new Map<T.Object3D,Witness[]>();for(const f of feet)soles.set(f,[]);
 inv.copy(root.matrixWorld).invert();const footCenters=feet.map(b=>({b,p:b.getWorldPosition(v()).applyMatrix4(inv)}));
 for(const mesh of parts){const count=mesh.geometry.attributes.position.count;
   for(let i=0;i<count;i++){mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv);if(point.y>.18*height)continue;
     let best:T.Object3D|undefined,d=Infinity;for(const {b,p}of footCenters){const distance=(point.x-p.x)**2+(point.z-p.z)**2;if(distance<d){d=distance;best=b;}}
     if(best)soles.get(best)!.push({mesh,index:i,y:point.y});
   }
 }for(const [b,list]of soles){list.sort((a,b)=>a.y-b.y);soles.set(b,list.slice(0,80));}
 function solePoint(b:T.Object3D,out:T.Vector3){let y=Infinity;inv.copy(root.matrixWorld).invert();for(const w of soles.get(b)??[]){w.mesh.getVertexPosition(w.index,point).applyMatrix4(w.mesh.matrixWorld).applyMatrix4(inv);
    if(point.y<y){y=point.y;out.copy(point);}}return y;}
 const footV=v(),baseFootFloor=()=>{let y=Infinity;for(const b of feet)y=Math.min(y,solePoint(b,footV));return Number.isFinite(y)?y:0;};
 let current: T.AnimationAction=idle,active=idleName,fall=0,aim=0,steps:T.Vector3[]=[],disposed=false,footHeight=new Map<T.Object3D,number>(),footLanding=new Map<T.Object3D,boolean>();
 function play(name:string,timeScale=1){
   const next=actions.get(name)??idle;if(next!==current){current.fadeOut(.12);current=next;active=name;next.reset().fadeIn(.13).play();}next.setEffectiveTimeScale(timeScale);return next;
 }
 const socket=new T.Group();socket.name='Arcane VFX attachment on source hand';
 if(rightHand){rightHand.add(socket);socket.position.set(0,0,0);}else root.add(socket);
 function update(dt:number,f:PatrolEnemyFrame){
   if(disposed)return;if(f.stasis&&!f.dead){steps.length=0;return;}
   const step=clamp(dt,0,.1),speed=f.speed??(f.moving?2:0),charging=!f.dead&&f.charge>.07,walking=!f.dead&&!charging&&speed>.15;
   if(dt===0&&!f.dead){fall=aim=0;steps.length=0;footHeight.clear();footLanding.clear();mixer.stopAllAction();current=idle;active=idleName;idle.reset().setEffectiveWeight(1).play();model.rotation.set(0,0,0);model.position.copy(home);}
   fall=f.dead?Math.min(1,fall+step*1.5):0;aim+=((charging?1:0)-aim)*(1-Math.exp(-step*10));
   const gaitName=kind==='soldier'?'Walk':speed>2.2?'running_nogun-cycle':'walking_nogun-cycle';
   const name=f.dead?(kind==='soldier'?'Idle':'flinch_heavy'):charging&&kind!=='soldier'?'Cannon_Charge':walking?gaitName:idleName;
   const action=play(name,walking?clamp(.65+speed*.24,.65,1.6):1);
   const oneShot=name==='Cannon_Charge'||name==='flinch_heavy';action.setLoop(oneShot?T.LoopOnce:T.LoopRepeat,oneShot?1:Infinity);action.clampWhenFinished=oneShot;
   mixer.update(step);
   // Original CARLA only owns idle/walk. Blend a physical right-arm gesture
   // over the real animated hand instead of inventing a full combat clip.
   if(kind==='soldier'&&rightHand&&aim>.001){const upper=bone(model,'crl_arm__R'),fore=bone(model,'crl_foreArm__R');
     if(upper&&fore){evalSkins(root);const from=upper.getWorldPosition(v()),to=rightHand.getWorldPosition(v()),cur=to.sub(from).normalize(),desired=v(.12,.08+f.pitch,.95).transformDirection(root.matrixWorld).normalize(),worldDelta=new T.Quaternion().setFromUnitVectors(cur,desired),turn=new T.Quaternion().identity().slerp(worldDelta,aim*.66),q=upper.getWorldQuaternion(new T.Quaternion()),invQ=upper.parent!.getWorldQuaternion(new T.Quaternion()).invert();upper.quaternion.copy(invQ.multiply(turn.multiply(q)));}
   }
   // Bound root-motion offset; living rendered rig continues walking in
   // place while the authoritative movement controller owns world travel.
   evalSkins(root);if(hips&&!f.dead){motion.copy(hips.getWorldPosition(v()));root.worldToLocal(motion);model.position.x-=motion.x-pivot.x;model.position.z-=motion.z-pivot.z;evalSkins(root);const floor=baseFootFloor();model.position.y-=clamp(floor,-.25,.25);model.rotation.x=0;model.rotation.z=0;}
   if(f.dead){model.rotation.x=-fall*1.30;model.position.y=home.y+(kind==='mech'?.92:.36)*fall;}
   evalSkins(root);
   if(walking&&feet.length){for(const b of feet){const h=solePoint(b,footV),prior=footHeight.get(b),down=h<.045;if(prior!==undefined&&h<prior&&down&&!footLanding.get(b)){steps.push(footV.clone().applyMatrix4(root.matrixWorld));if(steps.length>2)steps.shift();}footHeight.set(b,h);footLanding.set(b,down);}}
   else steps.length=0;
   const health=clamp(f.health,0,1),hit=clamp(f.hit,0,1);for(const {m,original,emission,emissionStrength,optic}of materialState){m.color.copy(original).multiplyScalar(f.dead?.38:.72+.28*health);if(optic){m.emissiveIntensity=f.dead?0:(f.stasis?.25:1.1+f.charge*2.3+Number(!!f.exposed)*.45);m.emissive.copy(emission);}else{m.emissive.copy(emission);m.emissiveIntensity=emissionStrength;if(hit>.01){m.emissive.r+=hit*.21;m.emissive.g+=hit*.043;m.emissiveIntensity=Math.max(.19,m.emissiveIntensity);}}}
   addedLight.emissiveIntensity=f.dead?0:f.stasis?.16:.65+f.charge*2.1+Number(!!f.exposed)*.65;
 }
 const sourceTriangles=parts.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0),sourceBones=parts[0].skeleton.bones.length;
 return {root,update,muzzle(out:T.Vector3){socket.updateWorldMatrix(true,false);return socket.getWorldPosition(out);},stepContact(out:T.Vector3){const p=steps.shift();if(!p)return false;out.copy(p);return true;},hitVolumes,source:{kind:kind==='soldier'?'CARLA-bp_walker_male1_v1':'Godot-TPS-Sable',sourceTriangles,sourceBones,clips:template.animations.map(a=>a.name)},dispose(){if(disposed)return;disposed=true;mixer.stopAllAction();mixer.uncacheRoot(model);root.removeFromParent();matSet.forEach(m=>m.dispose());geometrySet.forEach(g=>g.dispose());}};
}