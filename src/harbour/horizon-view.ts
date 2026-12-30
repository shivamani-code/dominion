import {Box3,Vector3} from 'three';
import type {BufferGeometry,Frustum} from 'three';

// Each permanent waterfront tower is already built from atlas facade
// cards. Select the visible orientations in place. Preserve the original
// UVs, actual depth and curved corners as the eye flies around a tower.
// Never compact the index buffer of a breakable or a shadow caster.
export function horizonView(g:BufferGeometry,starts:number[]){
 const index=g.index!,p=g.getAttribute('position'),target=index.array;
 const count=target.length/6,axis=new Uint8Array(count);
 const a=new Vector3(),b=new Vector3(),c=new Vector3(),d=new Vector3();
 const n=new Vector3(),m=new Vector3();
 const clusters:{box:Box3,start:number,end:number,mask:number,used:number}[]=[];
 for(let k=0;k<starts.length;k++){
  const start=starts[k],end=starts[k+1]??count;
  if(start===end)continue;
  const box=new Box3();let used=0;
  for(let q=start;q<end;q++){
   const i=q*4;
   a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);
   c.fromBufferAttribute(p,i+2);d.fromBufferAttribute(p,i+3);
   box.expandByPoint(a).expandByPoint(b).expandByPoint(c).expandByPoint(d);
   b.sub(a);c.sub(a);d.sub(a);n.crossVectors(b,c);m.crossVectors(c,d);
   let key=64;
   for(let j=0;j<3;j++){
    if(b.getComponent(j)||c.getComponent(j)||d.getComponent(j))continue;
    const v=n.getComponent(j);
    if(v*m.getComponent(j)>0)key=1<<(j*2+(v>0?0:1));
   }
   used|=axis[q]=key
  }
  clusters.push({box:box.expandByScalar(.12),start,end,mask:used,used})
 }
 let length=target.length;
 function select(eye:Vector3,planes:Frustum,visible:boolean,perspective=true){
  if(!visible){g.setDrawRange(0,0);return}
  let dirty=false;
  for(const group of clusters){
   const box=group.box,l=box.min,h=box.max;
   const mask=!perspective?group.used:planes.intersectsBox(box)?group.used&(64|
    (eye.x>=l.x?1:0)|(eye.x<=h.x?2:0)|(eye.y>=l.y?4:0)|
    (eye.y<=h.y?8:0)|(eye.z>=l.z?16:0)|(eye.z<=h.z?32:0)):0;
   if(mask!==group.mask){dirty=true;group.mask=mask}
  }
  if(dirty){
   length=0;
   for(const group of clusters){
    if(!group.mask)continue;
    for(let q=group.start;q<group.end;q++)if(axis[q]&group.mask){
     const i=q*4;
     target[length++]=i;target[length++]=i+1;target[length++]=i+2;
     target[length++]=i;target[length++]=i+2;target[length++]=i+3
    }
   }
   if(length){
    index.clearUpdateRanges();index.addUpdateRange(0,length);index.needsUpdate=true
   }
  }
  g.setDrawRange(0,length)
 }
 return {select,get clusters(){return clusters.length},get quads(){return count},get shown(){return g.drawRange.count/6}}
}
