import * as T from 'three';

// A blocker is a single solid, front-facing atlas quad, never a gameplay
// hull or building envelope. Test against the actual live draw range so
// demolition, restoration and LOD changes take effect in the same frame.
type Face={g:T.BufferGeometry,i:number,z:boolean,d:number,sign:number,a:number,b:number,y:number,h:number,box:T.Box3,area:number}
type Block={box:T.Box3;maxArea:number;walls:Face[]}
const faces=new WeakMap<T.Scene,Block[]>(),point=new T.Vector3();
export function registerWalls(scene:T.Scene,g:T.BufferGeometry){
 const p=g.getAttribute('position').array,idx=g.index!.array;
 let bank=faces.get(scene);
 if(!bank)faces.set(scene,bank=[]);
 let block:Block|undefined;
 for(let i=0;i<idx.length;i+=6){
  const a=3*idx[i],b=3*idx[i+1],c=3*idx[i+2],d=3*idx[i+5];
  if(Math.abs(p[a+1]-p[c+1])<2.65)continue;
  const z=p[a+2]===p[c+2],u=z?0:2,k=z?2:0;
  if(Math.abs(p[a+u]-p[c+u])<3.5||p[a+k]!==p[b+k]||p[a+k]!==p[c+k]||p[a+k]!==p[d+k])continue;
  const straight=p[a+1]===p[b+1]&&p[c+1]===p[d+1]&&p[a+u]===p[d+u]&&p[b+u]===p[c+u];
  const turned=p[a+1]===p[d+1]&&p[c+1]===p[b+1]&&p[a+u]===p[b+u]&&p[c+u]===p[d+u];
  if(!straight&&!turned)continue;
  const width=p[c+u]-p[a+u],height=p[c+1]-p[a+1],area=Math.abs(width*height);
  if(area<16)continue;
  const box=new T.Box3().setFromPoints([new T.Vector3().fromArray(p,a),new T.Vector3().fromArray(p,c)]);
  // Contiguous faces retain the original tie ordering. The static envelope
  // stays conservative when individual faces are destroyed or repaired.
  if(!block||block.walls.length===32){
   block={box:new T.Box3(),maxArea:0,walls:[]};bank.push(block)
  }
  block.box.union(box);block.maxArea=Math.max(block.maxArea,area);
  block.walls.push({g,i,z,d:p[a+k],sign:Math.sign(width*height)*(z?1:-1)*(straight?1:-1),
   a:Math.min(p[a+u],p[c+u])+.12,b:Math.max(p[a+u],p[c+u])-.12,
   y:box.min.y+.12,h:box.max.y-.12,box,area})
 }
}
export function wallTest(scene:T.Scene){
 const active:Face[]=[],scores=new Float64Array(12);
 const origin=new T.Vector3();
 function prepare(camera:T.Camera,planes:T.Frustum){
  active.length=0;
  const bank=faces.get(scene);
  if(!bank||!(camera as T.PerspectiveCamera).isPerspectiveCamera)return;
  origin.setFromMatrixPosition(camera.matrixWorld);
  for(const block of bank){
   if(!planes.intersectsBox(block.box))continue;
   // The closest possible point and largest area bound every score.
   const cutoff=active.length===scores.length?scores[scores.length-1]:.019;
   if(block.maxArea<cutoff*(1+block.box.clampPoint(origin,point).distanceToSquared(origin)))continue;
   for(const f of block.walls){
   const dist=((f.z?origin.z:origin.x)-f.d)*f.sign;
   if(dist<1||dist>80||f.i<f.g.drawRange.start||f.i+6>f.g.drawRange.start+f.g.drawRange.count)continue;
   const idx=f.g.index!.array;
   if(idx[f.i]===idx[f.i+1])continue;
   const score=f.area/(1+f.box.getCenter(point).distanceToSquared(origin));
   if(score<.019||(active.length===scores.length&&score<=scores[scores.length-1])||!planes.intersectsBox(f.box))continue;
   const near=planes.planes[5],n=near.normal,lo=f.box.min,hi=f.box.max;
   if(near.distanceToPoint(point.set(n.x>0?lo.x:hi.x,n.y>0?lo.y:hi.y,n.z>0?lo.z:hi.z))<.25)continue;
   let slot=active.length;
   while(slot&&score>scores[slot-1])slot--;
   if(slot===scores.length)continue;
   for(let j=Math.min(active.length,scores.length-1);j>slot;j--){active[j]=active[j-1];scores[j]=scores[j-1]}
   active[slot]=f;scores[slot]=score
   }
  }
 }
 // Rays to all eight corners must cross the inset rectangle. The
 // four side inequalities are linear, so their extrema occur at corners.
 function hidden(box:T.Box3){
  const lo=box.min,hi=box.max;
  for(const f of active){
   const z=f.z,s=f.sign,w=z?origin.z:origin.x,u=z?origin.x:origin.z;
   const near=(w-(z?(s>0?hi.z:lo.z):(s>0?hi.x:lo.x)))*s;
   const depth=(w-f.d)*s;
   if(near<depth+.18)continue;
   const far=(w-(z?(s>0?lo.z:hi.z):(s>0?lo.x:hi.x)))*s;
   const l=(z?lo.x:lo.z)-u,r=(z?hi.x:hi.z)-u,b=lo.y-origin.y,t=hi.y-origin.y;
   if(u+l*depth/(l<0?near:far)>f.a&&u+r*depth/(r<0?far:near)<f.b&&
      origin.y+b*depth/(b<0?near:far)>f.y&&origin.y+t*depth/(t<0?far:near)<f.h)return true
  }
  return false
 }
 return {prepare,hidden,get count(){return active.length}}
}
