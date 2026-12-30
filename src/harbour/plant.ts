import * as T from 'three';
import {Batch,Pen,type HarbourKit,type Member,type Point,type Side} from './kit.ts';
import {offset,type Built} from './buildings.ts';
import {face,steel,coal,blueblack,nickel,bronze,pair} from './sections.ts';
import {Tile as A} from './atlas.ts';

// One local mesh, viewed along +Z. The permanent fan plate behind the
// blades is the long-range image. The instanced insert only supplies
// close-range relief and the rolled reflection around the bellmouth.
function impeller(p:Pen){
 const pt=(a:number,r:number,z:number):Point=>[r*Math.cos(a),r*Math.sin(a),z];
 const ring=(r:number,z:number,s:number,h:number,tint:number,n=24)=>{
  for(let i=0;i<n;i++){
   const a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n;
   face(p,pt(a,r,z),pt(a,s,h),pt(b,s,h),pt(b,r,z),A.satin,tint)
  }
 };
 ring(.928,.024,.953,.124,coal);
 ring(.953,.124,.978,.139,nickel);
 ring(.978,.139,1.027,.111,steel);
 ring(1.027,.111,1.027,-.009,blueblack);
 for(let j=0;j<11;j++){
  const a=j*2*Math.PI/11;
  const u=pt(a,.208,.104),v=pt(a+.294,.894,.087);
  const s=pt(a+.712,.836,.023),t=pt(a+.353,.188,.064);
  face(p,u,v,s,t,A.satin,j%3?steel:0x727d7e);
  face(p,pt(a-.015,.199,.11),pt(a+.267,.904,.091),v,u,A.satin,nickel)
 }
 ring(.203,.129,.229,.019,blueblack,12);
 ring(.159,.161,.203,.129,bronze,12);
 ring(0,.17,.159,.161,steel,12);
 for(const k of pair){
  p.beam([k*.473,-.819,.144],[k*.119,-.205,.177],.052,.05,A.satin,coal);
  p.beam([k*.473,.819,.144],[k*.119,.205,.177],.052,.05,A.satin,coal)
 }
}

type Unit={owner:Member,transform:T.Matrix4,sphere:T.Sphere,normal:T.Vector3,limit:number};
const bank=322;
function housing(kit:HarbourKit,b:Built,owner:Member,side:Side){
 const {min,max}=owner.box,span=side%2?max.z-min.z:max.x-min.x;
 const width=Math.min(4.64,span-.411),height=2.346;
 const base=owner.box.getCenter(new T.Vector3());
 const deep=.482,at=(side%2?max.x-min.x:max.z-min.z)*.5+deep*.5-.023;
 const position=offset(base.toArray(),side,0,.008,at);
 const bounds=new T.Box3().setFromCenterAndSize(new T.Vector3(...position),new T.Vector3(...(side%2?[deep,height,width]:[width,height,deep])));
 // Keep clearance from existing external galleries, walkways, blade signs
 // and transit supports. Never substitute a cabinet for a real window.
 if(kit.members.some(m=>m!==owner&&bounds.intersectsBox(m.box)))return;
 const warm=b.lot.style==='loft'||b.lot.style==='hotel';
 return kit.member(bank,'Service intake',position,[width,height,deep],side,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.satin,blueblack);
  p.face(0,0,0,d*.5+.006,w-.217,h-.24,A.perforated,coal);
  p.face(0,-w/2+1.164,0,d*.5+.015,1.951,1.951,A.fan,steel);
  const x=1.033,l=w-2.47;
  p.face(0,x,.069,d*.5+.026,l,1.743,A.slat,coal);
  for(const s of pair){
   p.box(0,s*(h*.5-.067),.094,w-.009,.122,d-.012,A.satin,warm?bronze:steel);
   p.box(s*(w*.5-.098),0,.113,.116,h-.076,d-.106,A.satin,steel)
  }
  p.detail(2,()=>{
   for(let i=0;i<6;i++){
    const y=.753-.251*i;
    face(p,[x-l*.5,y-.046,.368],[x+l*.5,y-.046,.368],
     [x+l*.5,y+.078,.26],[x-l*.5,y+.078,.26],A.satin,steel);
    p.face(0,x,y-.059,.369,l,.026,A.satin,nickel)
   }
   p.face(0,x,-.899,.254,l*.644,.124,A.hazard);
   p.face(0,w*.5-.267,.967,.259,.114,.058,A.ice)
  })
 },[owner],1,true)
}

export function servicePlant(kit:HarbourKit,blocks:Built[]){
 const mounts:Unit[]=[],lookup=new Map<Member,Unit[]>();
 const mount=(owner:Member,at:Point,r:number,side?:Side)=>{
  const matrix=side===undefined?new T.Matrix4().makeRotationX(-Math.PI/2):new T.Matrix4().makeRotationY(side*Math.PI/2);
  const normal=new T.Vector3(0,0,1).transformDirection(matrix);
  matrix.scale(new T.Vector3(r,r,r)).setPosition(...at);
  const unit={transform:matrix,owner,normal,sphere:new T.Sphere(new T.Vector3(...at),r*1.13),limit:99*r};
  mounts.push(unit);
  const a=lookup.get(owner)??[];a.push(unit);lookup.set(owner,a)
 };
 const rear=new Map<number,Member[]>();
 for(const m of kit.members){
  if(m.role==='Cooling unit'||m.role==='Extractor fan'){
   const c=m.box.getCenter(new T.Vector3());
   if(m.role==='Cooling unit'){
    for(const s of pair)mount(m,[c.x+s*.78,c.y+.664,c.z],.674)
   }else mount(m,[c.x,c.y+.519,c.z],.777)
  }
  if((m.role==='Window bay'||m.role==='Glazed bay')&&!m.glazing&&m.box.min.y>3.39&&m.box.min.y<11.17){
   const group=rear.get(m.actor)??[];group.push(m);rear.set(m.actor,group)
  }
 }
 // Keep existing actor ordering and every through-opening. Older houses
 // with working doors and the bespoke hero galleries retain their fronts.
 for(const b of blocks){
  const {id,front,style}=b.lot;
  if(id===201||id===202||id===230||id===231||style==='civic'||style==='glass')continue;
  const side=((front+2)%4) as Side;
  if(b.lot.entrances?.includes(side))continue;
  const candidates=(rear.get(id)??[]).filter(m=>m.side===side&&(side%2?m.box.max.z-m.box.min.z:m.box.max.x-m.box.min.x)>3.65);
  if(id%2)candidates.reverse();
  for(const m of candidates){
   const box=housing(kit,b,m,side);if(!box)continue;
   const c=box.box.getCenter(new T.Vector3()).toArray() as Point;
   const w=side%2?box.box.max.z-box.box.min.z:box.box.max.x-box.box.min.x;
   mount(box,offset(c,side,-w/2+1.164,0,.273),.912,side);
   kit.lots.set(bank,'District service plant');
   break
  }
 }
 if(!mounts.length)return;
 const batch=new Batch('Harbour / air handlers',true);
 impeller(new Pen(batch,[0,0,0],0));
 batch.finish(new T.Group(),kit.atlas.surface);
 const mesh=new T.InstancedMesh(batch.geometry,kit.atlas.surface,mounts.length);
 mesh.name=batch.name;mesh.frustumCulled=false;mesh.count=0;mesh.receiveShadow=true;
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
 kit.root.add(mesh);
 const dir=new T.Vector3();
 const active=new Int32Array(mounts.length).fill(-1);
 // The extra geometry on a detached unit shares the same buffer as the
 // static instances. Its world transform is local to the rubble replica.
 return {
  count:mounts.length,
  attach(owner:Member,node:T.Object3D){
   const group=lookup.get(owner);if(!group)return;
   for(const u of group){
    const insert=new T.Mesh(batch.geometry,kit.atlas.off);
    insert.matrixAutoUpdate=false;insert.matrix.copy(u.transform);
    node.add(insert)
   }
  },
  select(view:T.Frustum,eye:T.Vector3,scale:number){
   let count=0,dirty=false;
   for(let i=0;i<mounts.length;i++){
    const u=mounts[i];
    if(u.owner.part?.loose||!view.intersectsSphere(u.sphere))continue;
    dir.subVectors(eye,u.sphere.center);
    if(dir.dot(u.normal)<-.16||(!kit.full&&dir.lengthSq()>(u.limit*scale)**2))continue;
    if(active[count]!==i){
     mesh.setMatrixAt(count,u.transform);active[count]=i;dirty=true
    }
    count++
   }
   mesh.count=count;mesh.visible=count>0;
   if(dirty)mesh.instanceMatrix.needsUpdate=true
  }
 }
}

