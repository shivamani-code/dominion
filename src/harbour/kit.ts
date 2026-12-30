import * as T from 'three';
import {closeDetail} from './closeup.ts';
import {harbourPolish} from './polish.ts';
import {DetailBands,fitting,viewScale} from './distance.ts';
import {registerFractureVariant} from './opening-programs.ts';
import {registerWalls} from './occlusion.ts';
import {horizonView} from './horizon-view.ts';
import type {Quality} from '../lighting.ts';
import type {servicePlant} from './plant.ts';
import {Tile as A,createAtlas,tileSpan,tileU,tileV} from './atlas.ts';
import {connectOriginal} from './bearings.ts';
import {Practicals} from './practicals.ts';
import {Signals} from './signals.ts';
import {Radiance} from './radiance.ts';
import {fracturePanel} from './fracture.ts';
import type {CityDestructionIndex,CityPart} from '../town10-city-destruction.ts';

export type Point=[number,number,number];
export type Side=0|1|2|3;
export type Surface='concrete'|'metal'|'glass'|'wood';
export type Draw=(pen:Pen,w:number,h:number,d:number)=>void;
type Slice={batch:Batch,start:number,end:number};
export type Member={
 actor:number,role:string,side:Side,box:T.Box3,material:Surface,art:Slice,
 bearings:Member[],minimum:number,part?:CityPart,
 anchor?:{actor:number,point:T.Vector3},fixture:boolean,glazing?:Slice,
 hull?:T.BufferGeometry,finishLayer?:{range:Slice,material:T.Material}
};
const colourCache=new Map<number,T.Color>();
const tint=(hex:number)=>{let c=colourCache.get(hex);if(!c)colourCache.set(hex,c=new T.Color(hex));return c};
const shade=new T.Color();
// Batch.quad copies the coordinate values into typed pages immediately.
// A single reusable frame is sufficient for the synchronous beam writer.
// Keep the same four side faces, two caps and fracture offsets.
const beamAxis=new T.Vector3(),beamRight=new T.Vector3(),beamUp=new T.Vector3();
const beamStart=Array.from({length:4},():Point=>[0,0,0]);
const beamEnd=Array.from({length:4},():Point=>[0,0,0]);
const beamNormal:Point=[0,0,0];
const plate=new T.BoxGeometry(1,1,1);
plate.computeBoundingBox();
const proxyMaterials=new Map<Surface,T.MeshBasicMaterial>();
const proxy=(surface:Surface)=>{
 let mat=proxyMaterials.get(surface);
 if(!mat){mat=new T.MeshBasicMaterial();mat.name='Harbour '+surface;proxyMaterials.set(surface,mat)}
 return mat;
};
const faces=[
 // right, up, normal. Front faces point toward +Z. Side numbers turn clockwise from above.
 [1,0,0, 0,1,0, 0,0,1], [0,0,-1, 0,1,0, 1,0,0],
 [-1,0,0, 0,1,0, 0,0,-1], [0,0,1, 0,1,0, -1,0,0],
 [1,0,0, 0,0,-1, 0,1,0], [1,0,0, 0,0,1, 0,-1,0]
];
const rx=[1,0,-1,0],rz=[0,-1,0,1],fx=[0,1,0,-1],fz=[1,0,-1,0];
// First write into small typed pages. The detailed shopfronts and curved
// spans can otherwise require several large copies of four JS number arrays
// while the original city is still loading. Release pages as each tile packs.
class Sheets {
 private pages:Float32Array[]=[];
 length=0;
 append(...values:number[]){
  const pageSize=24576;
  let offset=this.length%pageSize;
  let page=this.pages[this.pages.length-1];
  if(!offset)this.pages.push(page=new Float32Array(pageSize));
  for(let i=0;i<values.length;i++)page[offset++]=values[i];
  this.length+=values.length;
 }
 compact(signed:boolean){
  // Keep normal precision and the dark metal palette. Normalised 16-bit
  // attributes save 12 bytes per vertex. Positions and atlas UVs stay floats.
  const array=signed?new Int16Array(this.length):new Uint16Array(this.length);
  const mul=signed?32767:65535;
  let start=0;
  for(const page of this.pages){
   const n=Math.min(page.length,this.length-start);
   for(let i=0;i<n;i++)array[start+i]=Math.round(mul*Math.max(signed?-1:0,Math.min(1,page[i])));
   start+=n
  }
  this.pages.length=this.length=0;
  return new T.BufferAttribute(array,3,true)
 }
 attribute(size:number){
  const data=new Float32Array(this.length);
  let start=0;
  for(const page of this.pages){
   const n=Math.min(page.length,this.length-start);
   data.set(page.subarray(0,n),start);start+=n
  }
  this.pages.length=this.length=0;
  return new T.BufferAttribute(data,size)
 }
}
// Each tile is drawn in one indexed call. A part owns a contiguous series
// of quads; damage zeros only those indices and repair restores the same
// vertices. No material forks, full city rebatching or per-frame matrix scans.
export class Batch {
 private positions=new Sheets();private normals=new Sheets();private uv=new Sheets();private colors=new Sheets();
 geometry!:T.BufferGeometry;index!:T.BufferAttribute;
 name:string;far:boolean;
 bands?:DetailBands;
 readonly towerStarts:number[]=[];
 horizon?:ReturnType<typeof horizonView>;
 band:number|undefined;
 constructor(name:string,far:boolean,detail=false){
  this.name=name;this.far=far;
  if(detail)this.bands=new DetailBands()
 }
 count(){return this.positions.length/12}
 quad(a:Point,b:Point,c:Point,d:Point,n:Point,tile:number,color:number,
  uvRect?:[number,number,number,number],smooth?:[Point,Point,Point,Point]){
  this.bands?.add(this.band??0);
  const trunk=tile===A.bark,blade=tile===A.blade;
  const cell=trunk?A.cedar:blade?(closeDetail?A.foliage:A.stone):tile;
  const split=closeDetail&&(cell===A.cedar||cell===A.foliage);
  const u=cell<0?0:tileU(cell)+(split&&(trunk||blade)?.526*tileSpan:0);
  const v=cell<0?0:tileV(cell),s=cell<0?1:tileSpan,width=split?s*.474:s;
  this.positions.append(...a,...b,...c,...d);
  if(smooth)this.normals.append(...smooth[0],...smooth[1],...smooth[2],...smooth[3]);
  else this.normals.append(...n,...n,...n,...n);
  const swap=!uvRect&&tile>=8&&tile<32&&(tile<24||tile>27)&&Math.sin(a[0]*13.383+a[1]*4.31+a[2]*18.291)>0;
  const l=uvRect?u+uvRect[0]*width:swap?u+width:u,r=uvRect?u+uvRect[2]*width:swap?u:u+width;
  const low=uvRect?v+uvRect[1]*s:v,high=uvRect?v+uvRect[3]*s:v+s;
  this.uv.append(l,low,r,low,r,high,l,high);
  const rgb=shade.copy(tint(color));
  const {r:cr,g:cg,b:cb}=rgb;
  this.colors.append(cr,cg,cb,cr,cg,cb,cr,cg,cb,cr,cg,cb);
 }
 finish(root:T.Object3D,mat:T.Material,glass=false){
  const len=this.count(),g=this.geometry=new T.BufferGeometry();
  g.setAttribute('position',this.positions.attribute(3));
  g.setAttribute('normal',this.normals.compact(true));
  g.setAttribute('uv',this.uv.attribute(2));
  g.setAttribute('color',this.colors.compact(false));
  this.index=new T.BufferAttribute(len*4>65535?new Uint32Array(len*6):new Uint16Array(len*6),1);
  if(!this.far)this.index.setUsage(T.DynamicDrawUsage);
  if(this.bands)this.bands.pack(g,this.index);else this.write(0,len,false);
  g.setIndex(this.index);
  g.computeBoundingBox();g.computeBoundingSphere();
  if(this.far&&this.towerStarts.length&&mat.side===T.FrontSide){
   this.index.setUsage(T.DynamicDrawUsage);
   this.horizon=horizonView(g,this.towerStarts)
  }
  const mesh=new T.Mesh(g,mat);mesh.castShadow=mesh.receiveShadow=!this.far&&!glass;
  this.bands?.shadows(mesh);
  mesh.name=this.name;mesh.matrixAutoUpdate=false;root.add(mesh);
  if(this.bands&&root.parent instanceof T.Scene)registerWalls(root.parent,g);
  return len*2;
 }
 write(start:number,end:number,hidden:boolean){
  const a=this.index.array;
  if(hidden){a.fill(start*4,start*6,end*6);return}
  for(let i=start;i<end;i++){
   const v=i*4,j=i*6;
   a[j]=a[j+3]=v;a[j+1]=v+1;a[j+2]=a[j+4]=v+2;a[j+5]=v+3;
  }
 }
 hide(s:Slice,hidden:boolean){
  if(this.bands){this.bands.hide(this.index,s.start,s.end,hidden);return}
  this.write(s.start,s.end,hidden);
  this.index.addUpdateRange(s.start*6,6*(s.end-s.start));this.index.needsUpdate=true;
 }
 replica(s:Slice,mat:T.Material,id:string){
  const g=new T.BufferGeometry();
  for(const [key,a] of Object.entries(this.geometry.attributes)){
   const data=(a as T.BufferAttribute).array;
   g.setAttribute(key,new T.BufferAttribute(data.subarray(4*s.start*a.itemSize,4*s.end*a.itemSize),a.itemSize,a.normalized));
  }
  const ids:number[]=[];
  for(let i=0;i<4*(s.end-s.start);i+=4)ids.push(i,i+1,i+2,i,i+2,i+3);
  g.setIndex(ids);g.computeBoundingBox();g.computeBoundingSphere();
  const mesh=new T.Mesh(g,mat);mesh.name=id;mesh.visible=false;
  mesh.castShadow=mesh.receiveShadow=true;mesh.userData.ownedMacroGeometry=true;
  mesh.userData.cityReplicaId=id;return mesh;
 }
}
// Local coordinates keep the artwork, wall thickness and glazing aligned
// when the same storefront is used on four different sides of a block.
export class Pen {
 batch:Batch;x:number;y:number;z:number;side:Side;
 constructor(batch:Batch,center:Point,side:Side){
  this.batch=batch;[this.x,this.y,this.z]=center;this.side=side;
 }
 point(x:number,y:number,z:number):Point{
  const k=this.side;
  return [this.x+rx[k]*x+fx[k]*z,this.y+y,this.z+rz[k]*x+fz[k]*z];
 }
 // Group small connected details so a whole fixture disappears together.
 detail(band:number,draw:()=>void){
  const prev=this.batch.band;this.batch.band=band;
  draw();
  this.batch.band=prev
 }
 face(side:number,x:number,y:number,z:number,w:number,h:number,tile=A.metal as number,col=0xffffff){
  const f=faces[side],r=w*.5,t=h*.5;
  const point=(a:number,b:number)=>this.point(x+a*f[0]+b*f[3],y+a*f[1]+b*f[4],z+a*f[2]+b*f[5]);
  const k=this.side;
  const prev=this.batch.band;
  this.batch.band=prev??fitting(w,h);
  this.batch.quad(point(-r,-t),point(r,-t),point(r,t),point(-r,t),[rx[k]*f[6]+fx[k]*f[8],f[7],rz[k]*f[6]+fz[k]*f[8]],tile,col);
  this.batch.band=prev;
 }
 box(x:number,y:number,z:number,w:number,h:number,d:number,tile=A.metal as number,col=0xffffff,mask=63){
  const prev=this.batch.band;this.batch.band=prev??fitting(w,h,d);
  if(mask&1)this.face(0,x,y,z+d/2,w,h,tile,col);
  if(mask&2)this.face(1,x+w/2,y,z,d,h,tile,col);
  if(mask&4)this.face(2,x,y,z-d/2,w,h,tile,col);
  if(mask&8)this.face(3,x-w/2,y,z,d,h,tile,col);
  if(mask&16)this.face(4,x,y+h/2,z,w,d,tile,col);
  if(mask&32)this.face(5,x,y-h/2,z,w,d,tile,col);
  this.batch.band=prev;
 }
 // A tapered shell in the local horizontal plane, e.g. the rounded train cab.
 taper(a:Point[],b:Point[],tile:number,color=0xffffff){
  const point=(q:Point)=>this.point(q[0],q[1],q[2]);
  for(let j=0;j<a.length;j++){
   const k=(j+1)%a.length;
   const u=point(a[j]),v=point(a[k]),w=point(b[k]),t=point(b[j]);
   const normal=new T.Triangle(new T.Vector3(...u),new T.Vector3(...v),new T.Vector3(...w)).getNormal(new T.Vector3());
   this.batch.quad(u,v,w,t,normal.toArray(),tile,color);
  }
 }
 // Sloped structural steel and canopy ribs. Texture axes follow the span.
 beam(a:Point,b:Point,width:number,depth:number,tile:number,col=0xffffff){
  const u=this.point(...a),v=this.point(...b);
  const axis=beamAxis.set(v[0]-u[0],v[1]-u[1],v[2]-u[2]);
  const prev=this.batch.band;this.batch.band=prev??fitting(width,depth,axis.length());
  axis.normalize();
  const t=beamUp;
  if(Math.abs(axis.y)>.97)t.set(1,0,0);else t.set(0,1,0);
  const r=beamRight.crossVectors(axis,t).normalize();
  t.crossVectors(r,axis).normalize();
  const p=beamStart,q=beamEnd,n=beamNormal;
  for(let j=0;j<4;j++){
   const rise=(j===0||j===3?.5:-.5)*width,run=(j<2?.5:-.5)*depth;
   const x=t.x*rise+r.x*run,y=t.y*rise+r.y*run,z=t.z*rise+r.z*run;
   p[j][0]=u[0]+x;p[j][1]=u[1]+y;p[j][2]=u[2]+z;
   q[j][0]=v[0]+x;q[j][1]=v[1]+y;q[j][2]=v[2]+z
  }
  for(let j=0;j<4;j++){
   const i=(j+1)%4,dir=j%2?t:r,sign=j===0||j===3?1:-1;
   n[0]=dir.x*sign;n[1]=dir.y*sign;n[2]=dir.z*sign;
   this.batch.quad(p[j],p[i],q[i],q[j],n,tile,col)
  }
  n[0]=axis.x;n[1]=axis.y;n[2]=axis.z;
  this.batch.quad(q[0],q[1],q[2],q[3],n,tile,col);
  n[0]=-axis.x;n[1]=-axis.y;n[2]=-axis.z;
  this.batch.quad(p[3],p[2],p[1],p[0],n,tile,col);
  this.batch.band=prev;
 }
 cylinder(x:number,y:number,z:number,r:number,h:number,tile:number,col:number,count=12,rTop=r){
  const prev=this.batch.band;this.batch.band=prev??fitting(2*Math.max(r,rTop),h,2*Math.max(r,rTop));
  const point=(a:number,top:boolean)=>this.point(x+Math.sin(a)*(top?rTop:r),y+(top?1:-1)*h/2,z+Math.cos(a)*(top?rTop:r));
  const up=this.point(x,y+h/2,z),down=this.point(x,y-h/2,z);
  for(let j=0;j<count;j++){
   const a=j*2*Math.PI/count,b=(j+1)*2*Math.PI/count,m=(a+b)*.5+this.side*Math.PI/2;
   const normal=new T.Vector3(Math.sin(m),(r-rTop)/h,Math.cos(m)).normalize();
   this.batch.quad(point(a,false),point(b,false),point(b,true),point(a,true),normal.toArray(),tile,col);
   this.batch.quad(point(a,true),point(b,true),up,up,[0,1,0],tile,col);
   this.batch.quad(point(b,false),point(a,false),down,down,[0,-1,0],tile,col);
  }
  this.batch.band=prev;
 }
}
export class HarbourKit {
 // Add &harbourDetail=full to restore full-distance trim and optical effects.
 readonly full=typeof location!=='undefined'&&new URLSearchParams(location.search).get('harbourDetail')==='full';
 root=new T.Group();
 batches=new Map<string,Batch>();
 plant?:ReturnType<typeof servicePlant>;
 private viewPlanes=new T.Frustum();
 private vp=new T.Matrix4();
 private eye=new T.Vector3();
 private windows=new Map<string,Batch>();
 private layers=new Map<string,{batch:Batch,material:T.Material}>();
 atlas=createAtlas();
 readonly breeze={value:new T.Vector2()};
 practicals=new Practicals(this.root);
 radiance=new Radiance(this.practicals);
 signals=new Signals();
 members:Member[]=[];
 lots=new Map<number,string>();
 permanent=new T.Group();
 triangleCount=0;
 constructor(scene:T.Scene){
  this.root.name='Iron Covenant / Harbour works';this.permanent.name='Quays and public foundations';
  scene.add(this.root);
 }
 pen(center:Point,side:Side=0,far=false){
  // Split opposite sides of the avenue at the origin. A coarser upper
  // grid keeps the sparse crowns from creating many small draws in flight.
  const upper=!far&&center[1]>=55;
  const step=far?210:upper?108:60;
  const key=(far?'Outer harbour ':upper?'Crown ':'Ward ')+Math.floor((center[0]+(far?16:0))/step)+'/'+Math.floor((center[2]+(far?8:0))/step);
  let batch=this.batches.get(key);if(!batch)this.batches.set(key,batch=new Batch(key,far,!far&&!this.full));
  if(far&&!this.full)batch.towerStarts.push(batch.count());
  return new Pen(batch,center,side);
 }
 member(actor:number,role:string,center:Point,size:Point,side:Side,material:Surface,draw:Draw,bearings:Member[]=[],minimum=1,fixture=false){
  const pen=this.pen(center,side),batch=pen.batch,start=batch.count();
  const [w,h,d]=size;
  if(!(Math.min(w,h,d)>0))throw Error('Invalid section '+role);
  draw(pen,w,h,d);
  const box=new T.Box3().setFromCenterAndSize(new T.Vector3(...center),new T.Vector3(...(side%2?[d,h,w]:size)));
  const member:Member={actor,role,side,box,material,art:{batch,start,end:batch.count()},bearings,minimum,fixture};
  this.members.push(member);
  return member;
 }
 // A single transparent leaf per opening, grouped spatially. The opaque
 // mullions and their collision remain part of the same breakable panel.
 glaze(m:Member){
  const c=m.box.getCenter(new T.Vector3()),s=m.box.getSize(new T.Vector3());
  const w=m.side%2?s.z:s.x,d=m.side%2?s.x:s.z;
  const key='Glazing '+Math.floor(c.x/56)+'/'+Math.floor(c.z/56);
  let batch=this.windows.get(key);
  if(!batch)this.windows.set(key,batch=new Batch(key,false));
  const start=batch.count(),p=new Pen(batch,c.toArray() as Point,m.side);
  p.face(0,0,-.04,d*.18,w-.16,s.y-.84,A.skylight,0xb7d5df);
  m.glazing={batch,start,end:batch.count()};
 }
 // Alpha-cut fronds and fine leaves follow the same ownership as their
 // trunk, with one tiled draw per species and no solid canopy collider.
 foliage(m:Member,material:T.Material,draw:(p:Pen)=>void){
  const c=m.box.getCenter(new T.Vector3());
  const key=material.name+' '+Math.floor((c.x+42)/86)+'/'+Math.floor((c.z+42)/86);
  let item=this.layers.get(key);
  if(!item)this.layers.set(key,item={batch:new Batch(key,false),material});
  const {batch}=item,start=batch.count();draw(new Pen(batch,c.toArray(),m.side));
  m.finishLayer={range:{batch,start,end:batch.count()},material}
 }
 // Permanent geometry is restricted to land and foundations. Facade, roof,
 // room, equipment and bridge pieces always go through member() instead.
 ground(center:Point,size:Point,draw:Draw){
  const pen=this.pen(center);draw(pen,...size);
  const slab=new T.Mesh(plate,proxy('concrete'));slab.name=slab.userData.sourceName='Harbour ground';
  slab.position.set(...center);slab.scale.set(...size);this.permanent.add(slab);
 }
 selectView(view:T.Camera,quality:Quality){
  const scale=viewScale(view,quality);
  view.updateWorldMatrix(true,false);
  const eye=this.eye.setFromMatrixPosition(view.matrixWorld);
  const planes=this.viewPlanes.setFromProjectionMatrix(this.vp.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
  this.plant?.select(planes,eye,scale);
  if(this.full)return;
  // The engine tests a sphere, which is loose on tall, narrow blocks.
  // Cull only the colour range. Shadow passes have their own visibility.
  for(const b of this.batches.values()){
   const g=b.geometry,visible=planes.intersectsBox(g.boundingBox!);
   if(b.bands)b.bands.select(g,eye,scale,quality==='high',visible,planes);
   else if(b.horizon)b.horizon.select(eye,planes,visible,!!(view as T.PerspectiveCamera).isPerspectiveCamera);
   else if(b.far)g.setDrawRange(0,visible?b.index.count:0)
  }
  for(const b of this.windows.values()){
   const g=b.geometry;
   g.setDrawRange(0,planes.intersectsBox(g.boundingBox!)?b.index.count:0)
  }
 }
 private screened=0;
 screenBlocks(hidden:(box:T.Box3)=>boolean,blockers:number){
  this.screened=0;
  if(!blockers||this.full)return;
  for(const b of this.batches.values())if(b.bands&&b.geometry.drawRange.count)
   this.screened+=b.bands.trim(b.geometry,hidden)
 }
 horizonStats(){
  let towers=0,quads=0,shown=0;
  for(const {horizon:h} of this.batches.values())if(h){towers+=h.clusters;quads+=h.quads;shown+=h.shown}
  return {towers,quads,shown,screened:this.screened}
 }
 get collisionTriangles(){
  let total=12*this.permanent.children.length;
  for(const m of this.members)total+=m.hull?.index?m.hull.index.count/3:12;
  return total
 }
 finish(city:CityDestructionIndex,collision:T.Group){
  registerFractureVariant(this.atlas.surface,this.atlas.off);
  for(const {batch,material} of this.layers.values())this.triangleCount+=batch.finish(this.root,material);
  for(const batch of this.batches.values())this.triangleCount+=batch.finish(this.root,this.atlas.surface);
  if(this.windows.size){
   const glass=new T.MeshStandardMaterial({
    name:'Harbour / laminated storefront glazing',map:this.atlas.surface.map,
    color:0xe0f5ff,roughness:.16,metalness:.23,opacity:.32,transparent:true,
    vertexColors:true,side:T.DoubleSide,depthWrite:false
   });
   glass.forceSinglePass=true;
   if(harbourPolish){
    // Keep the sightline through the real store and show reflections at
    // grazing angles. No second transparent surface or scene capture.
    glass.metalness=.055;glass.roughness=.118;
    glass.customProgramCacheKey=()=> 'Harbour / low iron glass 1';
    glass.onBeforeCompile=shader=>{
     shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float ihEdge=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
      float ihGrazing=ihEdge*ihEdge*ihEdge;
      diffuseColor.a*=.54+1.26*ihGrazing;
      outgoingLight=mix(outgoingLight,vec3(.114,.193,.241),.091+.126*ihGrazing);
      #include <opaque_fragment>
     `)
    }
   }
   for(const batch of this.windows.values())this.triangleCount+=batch.finish(this.root,glass,true);
  }
  this.radiance.finish(this.root);
  this.signals.finish(this.root);
  if(this.permanent.children.length)collision.add(this.permanent);
  let external=0,unmatched=0;
  const taken=new Map<number,number>();
  for(const m of this.members){
   const i=taken.get(m.actor)??0;taken.set(m.actor,i+1);
   const id='harbour:'+m.actor+':'+i;
   const mesh=new T.Mesh(m.hull??plate,proxy(m.material));mesh.name=mesh.userData.sourceName=m.role;
   mesh.userData.sourceMaterial=m.material;
   if(!m.hull)m.box.getSize(mesh.scale);
   m.box.getCenter(mesh.position);mesh.updateMatrix();mesh.matrixAutoUpdate=false;
   const fracture=/^(?:Glazed bay|Window bay|Shop window|Gallery window)$/.test(m.role);
   m.part=city.extend({actor:m.actor,id,box:m.box,name:m.role,mesh,fixture:m.fixture,
    replica:()=>{
     if(fracture)return fracturePanel(m,this.atlas.off,id);
     const part=m.art.batch.replica(m.art,this.atlas.off,id);
     this.plant?.attach(m,part);
     if(m.finishLayer){
      const {range,material}=m.finishLayer,leaves=range.batch.replica(range,material,id);
      leaves.visible=true;part.add(leaves)
     }
     return part
    },
    release:loose=>{
     m.art.batch.hide(m.art,loose);
     if(m.glazing)m.glazing.batch.hide(m.glazing,loose);
     if(m.finishLayer)m.finishLayer.range.batch.hide(m.finishLayer.range,loose);
     this.radiance.hide(m,loose);
     this.signals.hide(m,loose);
    }});
  }
  for(const m of this.members){
   const supports=m.bearings.map(p=>p.part!);
   if(m.anchor){
    const {actor,point}=m.anchor;
    const near=city.near(point,3.6).filter(c=>c.actor===actor&&!c.harbour&&c.kind==='architecture')
     .sort((a,b)=>a.box.distanceToPoint(point)-b.box.distanceToPoint(point));
    if(near.length){supports.push(near[0]);external++}else unmatched++;
   }
   if(supports.length)city.bear(m.part!,supports,m.minimum);
  }
  const support=connectOriginal(city);
  return {support,lots:this.lots.size,sections:this.members.length,batches:this.batches.size+this.windows.size,
   glazed:this.members.filter(m=>!!m.glazing).length,
   triangles:this.triangleCount,collision:this.collisionTriangles,external,unmatched,
   roles:Object.fromEntries([...new Set(this.members.map(m=>m.role))].map(k=>[k,this.members.filter(m=>m.role===k).length]))};
 }
}
