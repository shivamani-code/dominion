import * as T from 'three';
import type {Quality} from '../lighting.ts';

// The original vertex order is also the city's fracture/repair address
// space. Sort the six indices for each quad ONCE, never the vertices.
// A draw range then selects a prefix without new meshes, allocations or
// per-frame index uploads. All faces of one fitting use the same tier.
export function fitting(a:number,b:number,c=0){
 // Second largest extent. A long thin sign face stays visible until its
 // lettering is subpixel. Even a very thin floor or pane stays solid.
 const width=Math.max(Math.min(a,b),Math.min(Math.max(a,b),c));
 const reach=Math.max(a,b,c);
 if(width>=.264||reach>=7.7)return 0;
 if(width>=.141||reach>=3.85)return 1;
 if(width>=.082||reach>=2.1)return 2;
 if(width>=.049||reach>=.84)return 3;
 return 4
}

type Address=Uint16Array|Uint32Array;
// The first band is structural. Preserve it at every distance; only
// simplify secondary fittings, with the closest band unchanged.
const limits=[0,112,70,47,34];
const tmp=new T.Vector3();
// A strip is a contiguous part of the original index buffer, including
// every vertex of every quad. Broken quads degenerate inside these bounds.
// The camera and the light can reject different prefixes and suffixes
// without changing draw order, re-uploading buffers or dropping a caster.
const stripQuads=128,stripIndices=stripQuads*6;
const lightPlanes=new T.Frustum(),lightClip=new T.Matrix4(),identity=new T.Matrix4();
function draw(g:T.BufferGeometry,start:number,end:number){
 if(g.drawRange.start!==start||g.drawRange.count!==end-start)g.setDrawRange(start,end-start)
}

export class DetailBands {
 private strips:T.Box3[]=[];
 private mainStart=0;
 private rank:number[]=[];
 private order!:Address;
 private stops=new Uint32Array(5);
 private lo=new Uint32Array(5);
 private hi=new Uint32Array(5);
 private bounds=new T.Box3();
 private shown=4;
 private shadowEnd=0;
 private closeShadows=true;
 private distantShadows=false;
 private mainEnd=0;
 private count=0;
 private full=false;
 add(band:number){this.rank.push(band)}
 pack(g:T.BufferGeometry,index:T.BufferAttribute){
  const tiers=this.rank,n=tiers.length;
  const order=this.order=n<=65535?new Uint16Array(n):new Uint32Array(n);
  const cursor=new Uint32Array(5);
  for(let i=0;i<n;i++)this.stops[tiers[i]]++;
  for(let k=1;k<5;k++){
   cursor[k]=this.stops[k-1];
   this.stops[k]+=cursor[k]
  }
  // Bounds use just the reducible detail. A foundation or a riverbank
  // spanning the entire block must not pin its trim at full resolution.
  const p=g.getAttribute('position');
  this.strips=n>=stripQuads*2?Array.from({length:Math.ceil(n/stripQuads)},()=>new T.Box3()):[];
  for(let i=0;i<n;i++){
   const tier=tiers[i],j=order[i]=cursor[tier]++;
   const q=i*4;
   const strip=this.strips[Math.floor(j/stripQuads)];
   if(tier||strip)for(let v=q;v<q+4;v++){
    tmp.fromBufferAttribute(p,v);
    if(tier)this.bounds.expandByPoint(tmp);
    if(strip)strip.expandByPoint(tmp)
   }
   const a=index.array,h=j*6;
   a[h]=a[h+3]=q;a[h+1]=q+1;a[h+2]=a[h+4]=q+2;a[h+5]=q+3
  }
  this.rank=[];
  for(const strip of this.strips)strip.expandByScalar(.1);
  this.mainEnd=this.count=6*n;
  this.shadowEnd=6*this.stops[2];
  g.setDrawRange(0,this.count)
 }
 // Stable bucket ordering makes a damaged range at most five contiguous
 // writes, independent of how many bevels or letters belong to the part.
 hide(index:T.BufferAttribute,start:number,end:number,hidden:boolean){
  const a=index.array,stops=this.stops,lo=this.lo,hi=this.hi;
  lo.fill(this.count);hi.fill(0);
  for(let i=start;i<end;i++){
   const j=this.order[i],h=j*6,v=i*4;
   const tier=j<stops[1]?(j<stops[0]?0:1):j<stops[2]?2:j<stops[3]?3:4;
   if(h<lo[tier])lo[tier]=h;
   hi[tier]=h+6;
   if(hidden)a.fill(v,h,h+6);
   else{
    a[h]=a[h+3]=v;a[h+1]=v+1;a[h+2]=a[h+4]=v+2;a[h+5]=v+3
   }
  }
  for(let i=0;i<5;i++)if(hi[i]>lo[i])index.addUpdateRange(lo[i],hi[i]-lo[i]);
  index.needsUpdate=true
 }
 private submit(g:T.BufferGeometry,end:number,planes?:T.Frustum){
  let start=0;
  if(planes&&end>0&&this.strips.length){
   let lo=0,hi=Math.ceil(end/stripIndices);
   while(lo<hi&&!planes.intersectsBox(this.strips[lo]))lo++;
   while(hi>lo&&!planes.intersectsBox(this.strips[hi-1]))hi--;
   if(lo===hi)end=0;
   else{start=lo*stripIndices;end=Math.min(end,hi*stripIndices)}
  }
  draw(g,start,end)
 }
 // Clip only entire strips behind one intact opaque panel. Work on the
 // color span after selecting this frame's active wall faces. Never
 // shrink the underlying address space or the light's independent span.
 trim(g:T.BufferGeometry,hidden:(box:T.Box3)=>boolean){
  if(!this.strips.length||!g.drawRange.count)return 0;
  const before=g.drawRange.count;
  let lo=Math.floor(this.mainStart/stripIndices),hi=Math.ceil(this.mainEnd/stripIndices);
  while(lo<hi&&hidden(this.strips[lo]))lo++;
  while(hi>lo&&hidden(this.strips[hi-1]))hi--;
  this.mainStart=lo===hi?0:lo*stripIndices;
  this.mainEnd=lo===hi?0:Math.min(this.mainEnd,hi*stripIndices);
  draw(g,this.mainStart,this.mainEnd);
  return (before-g.drawRange.count)/3
 }
 shadows(mesh:T.Mesh){
  // Keep large casters outside the picture. Tiny trim is below the
  // directional shadow texel size and can shimmer when seen in motion.
  const g=mesh.geometry;
  mesh.onBeforeShadow=(_renderer,_scene,_view,light)=>{
   const cast=this.full?this.count:Math.min(this.count,this.distantShadows?6*this.stops[0]:this.shadowEnd);
   if(!light||!mesh.matrixWorld.equals(identity)){draw(g,0,cast);return}
   lightPlanes.setFromProjectionMatrix(lightClip.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse),light.coordinateSystem);
   if(g.boundingBox&&!lightPlanes.intersectsBox(g.boundingBox))draw(g,0,0);
   else this.submit(g,cast,lightPlanes)
  };
  mesh.onAfterShadow=()=>draw(g,this.mainStart,this.mainEnd)
 }
 select(g:T.BufferGeometry,eye:T.Vector3,scale:number,full:boolean,visible:boolean,planes?:T.Frustum){
  this.full=full;
  // Even a block behind the camera may cast a shadow into the frame.
  const distance=this.bounds.distanceToPoint(eye)/scale;
  // Keep the local contact shadows of fittings. At distance a fine
  // occluder can cost more than the whole rail it is mounted to.
  // Keep large sections and the first tier in the shadow map, even
  // on blocks outside the camera. Full detail bypasses both thresholds.
  if(!full){
   this.distantShadows=distance>(this.distantShadows?85:96);
   if(this.closeShadows&&distance>53){
    this.closeShadows=false;
    this.shadowEnd=6*this.stops[1]
   }else if(!this.closeShadows&&distance<46){
    this.closeShadows=true;
    this.shadowEnd=6*this.stops[2]
   }
  }
  let tier=this.shown;
  if(full)tier=4;
  else{
   // Hysteresis avoids repeated changes while walking along block edges.
   while(tier>0&&distance>limits[tier]*1.045)tier--;
   while(tier<4&&distance<limits[tier+1]*.955)tier++
  }
  if(tier!==this.shown){
   this.shown=tier;
   this.count=this.stops[tier]*6;
  }
  // A broad building can intersect the view while all its trim lies
  // outside it. Keep the independent shadow range intact.
  const trimOutside=visible&&tier>0&&planes&&!this.bounds.isEmpty()&&!planes.intersectsBox(this.bounds);
  this.submit(g,visible?(trimOutside?6*this.stops[0]:this.count):0,planes);
  this.mainStart=g.drawRange.start;
  this.mainEnd=this.mainStart+g.drawRange.count
 }
}
export function viewScale(camera:T.Camera,quality:Quality){
 const focal=Math.abs(camera.projectionMatrix.elements[5]);
 return T.MathUtils.clamp(focal*.601,.78,2.4)*(quality==='low'?.79:quality==='high'?1.38:1)
}

