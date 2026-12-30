import {harbourPresentation} from './presentation.ts';
import * as T from 'three';
import type {Member,Point} from './kit.ts';
import {tileU,tileV,tileSpan,Tile as A,randomUnit} from './atlas.ts';

type Vertex=[number,number];
type Cut=(i:number)=>T.Mesh;
type Body={wake:(v:T.Vector3,w:T.Vector3)=>void,sync:(v:T.Vector3,q:T.Quaternion)=>boolean,remove?:()=>void,assemblyStage?:(stage:0|1|2)=>void};
type Record={mesh:T.Mesh,body:Body,owner:string,age:number};
// Pixel coordinates follow the original artwork even on irregular edges.
// The centre is persistent physical rubble. The surrounding wedges have
// short-lived independent solver bodies, bounded irrespective of city size.
export function fracturePanel(m:Member,material:T.MeshStandardMaterial,id:string){
 const {batch,start,end}=m.art,{side,box}=m,size=box.getSize(new T.Vector3()),origin=box.getCenter(new T.Vector3());
 const across=side%2?size.z:size.x,depth=side%2?size.x:size.z,h=size.y;
 const forward=new T.Vector3([0,1,0,-1][side],0,[1,0,-1,0][side]);
 const right=new T.Vector3(forward.z,0,-forward.x);
 const attrs=batch.geometry.attributes;
 let mirrored=false,uv:Vertex=[0,0],color:Point=[1,1,1],area=0;
 // Find the large outward-facing source quad, ignoring the trim, sill and lamps.
 for(let k=start*4;k<end*4;k+=4){
  const n=attrs.normal;
  if(n.getX(k)*forward.x+n.getZ(k)*forward.z<.99)continue;
  const a=new T.Vector3().fromBufferAttribute(attrs.position,k),b=new T.Vector3().fromBufferAttribute(attrs.position,k+2);
  const s=Math.abs(a.sub(b).dot(right)*a.y);
  if(s<=area)continue;
  area=s;mirrored=attrs.uv.getX(k+1)<attrs.uv.getX(k);uv=[attrs.uv.getX(k),attrs.uv.getY(k)];color=[attrs.color.getX(k),attrs.color.getY(k),attrs.color.getZ(k)];
 }
 if(m.glazing){
  // The opaque frame has its own texture. Cut shards from the real pane.
  mirrored=false;uv=[tileU(A.skylight),tileV(A.skylight)];color=[.5,.74,.82];
 }
 const rim:Vertex[]=[[-.5,-.5],[-.12,-.5],[.5,-.5],[.5,-.11],[.5,.5],[.08,.5],[-.5,.5],[-.5,.07]];
 const random=randomUnit(Math.round(origin.x*500+origin.y*53+origin.z*300));
 const core:Vertex[]=[[-.18,-.18],[-.045,-.24],[.15,-.21],[.24,-.06],[.19,.16],[.027,.24],[-.20,.19],[-.24,.04]];
 const widthFactor=Math.min(1,6.1/across);
 for(const q of core){q[0]*=widthFactor;if(Math.abs(q[1])<.22)q[1]+=(random()-.5)*.056}
 const rock=m.material==='concrete';
 const stone=new T.Color(rock?0x947b6d:0x7593a5).toArray() as Point;
 const cut:Cut=index=>{
  const next=(index+1)%rim.length;
  const loop=index===-1?core:[rim[index],rim[next],core[next],core[index]];
  const n=loop.length,hw=depth*(index<0?.49:rock?.29:.137);
  const pos:number[]=[],tex:number[]=[],rgb:number[]=[],ix:number[]=[];
  const vert=(q:Vertex,t:number,edge=false)=>{
   const p=origin.clone().addScaledVector(right,q[0]*across).addScaledVector(forward,t);
   p.y+=q[1]*h;pos.push(...p.toArray());
   if(edge&&harbourPresentation){
    // Give the cross-section a real UV area across its thickness. Keep
    // exactly the same vertices, indices, solver and original facing UVs.
    const glass=m.glazing||m.material==='glass';
    const slot=rock?A.precast:glass?A.skylight:A.satin;
    const along=(pos.length/3-1)%4>=2?.976:.024;
    tex.push(tileU(slot)+along*tileSpan,tileV(slot)+tileSpan*(t>0?.981:.019));
    const value=(t>0?1.07:.61)*(.93+.12*Math.sin(q[0]*47+q[1]*18+origin.z));
    if(rock)rgb.push(.89*value,.78*value,.69*value);
    else if(glass)rgb.push(.32*value,.91*value,.83*value);
    else rgb.push(.83*value,.89*value,.97*value);
    return
   }
   tex.push((edge?tileU(A.stone):uv[0])+tileSpan*(q[0]+.5)*(mirrored&&!edge?-1:1),(edge?tileV(A.stone):uv[1])+tileSpan*(q[1]+.5));
   rgb.push(...(edge?stone:color));
  };
  for(const d of [hw,-hw])for(const v of loop)vert(v,d);
  for(let i=1;i<n-1;i++)ix.push(0,i,i+1,n,n+i+1,n+i);
  for(let i=0;i<n;i++){
   const j=(i+1)%n,a=pos.length/3;
   vert(loop[i],hw,true);vert(loop[i],-hw,true);vert(loop[j],-hw,true);vert(loop[j],hw,true);
   ix.push(a,a+1,a+2,a,a+2,a+3);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(ix);g.computeVertexNormals();g.computeBoundingBox();
  const mesh=new T.Mesh(g,material);mesh.name=id;mesh.userData.ownedMacroGeometry=true;mesh.userData.cityReplicaId=id;
  mesh.receiveShadow=true;mesh.castShadow=index===-1;
  return mesh;
 };
 const item=cut(-1);
 item.visible=false;item.userData.harbourCut=cut;return item;
}

const cap=24;
export class ShardPool{
 live:Record[]=[];peak=0;count=0;
 release(root:T.Object3D,node:T.Object3D,id:string,velocity:T.Vector3,origin:T.Vector3,box:(p:Point,size:Point)=>Body){
  const cut=node.userData.harbourCut as Cut|undefined;
  if(!cut||!this.live||this.live.length>=cap)return;
  const rand=randomUnit(this.count*157+1491);
  for(let i=0;i<8&&this.live.length<cap;i++){
   const mesh=cut(i),bounds=mesh.geometry.boundingBox!,center=bounds.getCenter(new T.Vector3());
   mesh.geometry.translate(-center.x,-center.y,-center.z);mesh.position.copy(center);
   const size=bounds.getSize(new T.Vector3()).multiplyScalar(.64).max(new T.Vector3(.046,.046,.046));
   const body=box(center.toArray(),size.toArray());
   body.assemblyStage?.(1);
   const kick=center.clone().sub(origin).normalize().multiplyScalar(.8+rand()*2.6);
   kick.addScaledVector(velocity,.62+rand()*.5);kick.y+=.54;
   body.wake(kick,new T.Vector3(rand()-.5,rand()-.5,rand()-.5).multiplyScalar(13.4));
   this.live.push({mesh,body,owner:id,age:0});root.add(mesh);this.count++;
  }
  this.peak=Math.max(this.peak,this.live.length);
 }
 drop(i:number){
  const shard=this.live[i];shard.body.remove?.();shard.mesh.removeFromParent();shard.mesh.geometry.dispose();
  this.live.splice(i,1);
 }
 update(dt:number){
  for(let i=this.live.length-1;i>=0;i--){
   const {mesh,body}=this.live[i];this.live[i].age+=dt;
   const age=this.live[i].age;
   body.sync(mesh.position,mesh.quaternion);
   if(age>=.12&&age-dt<.12)body.assemblyStage?.(2);
   if(age>3.7){this.drop(i);continue}
   if(age>3.18)mesh.scale.setScalar((3.7-age)/.52);
  }
 }
 clear(id?:string){
  for(let i=this.live.length-1;i>=0;i--)if(id===undefined||id===this.live[i].owner)this.drop(i);
  if(id===undefined)this.count=this.peak=0;
 }
 stats(){return {live:this.live.length,peak:this.peak,spawned:this.count,cap}}
}

