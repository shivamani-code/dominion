import * as T from 'three';
import type {Practicals} from './practicals.ts';
import {Canyon} from './canyon.ts';
import {LightGrid} from './light-grid.ts';
import {hues} from './atlas.ts';
import type {Point,Side,Member} from './kit.ts';
import type {TimeOfDay} from '../lighting.ts';

type Footprint={start:number,count:number};
const c=new T.Color();
// A single depth-tested light layer. Signs have real emissive ink as well.
// The footprint on the sidewalk belongs to the same physical housing and
// loses power on the same frame as its source leaves the facade.
export class Radiance{
 readonly grid=new LightGrid();
 readonly canyon=new Canyon();
 private practicals?:Practicals;
 constructor(practicals?:Practicals){this.practicals=practicals}
 positions:number[]=[];uv:number[]=[];rgb:number[]=[];ids:number[]=[];
 index?:T.BufferAttribute;mat?:T.MeshBasicMaterial;
 sockets=new Map<Member,Footprint>();
 add(owner:Member,center:Point,side:Side,w:number,h:number,tint:number|string,strength=.37,flat=false){
  const ca=[1,0,-1,0][side],sa=[0,1,0,-1][side];
  const first=this.positions.length/3,start=this.ids.length;
  const [x,y,z]=center;
  c.set(typeof tint==='number'?hues[tint]:tint);
  this.practicals?.add(owner,center,side,w,h,c,flat);
  const gain=Math.max(.005,strength);
  this.grid.fixture(owner,center,side,w,h,c,gain,flat);
  for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
   this.positions.push(x+a*w*.5*ca-(flat?sa*b*h*.5:0),y+(flat?0:b*h*.5),z-a*w*.5*sa-(flat?ca*b*h*.5:0));
   this.uv.push((a+1)*.5,(b+1)*.5);
   this.rgb.push(c.r,c.g,c.b,gain*(flat?.52:.81));
  }
  this.ids.push(first,first+1,first+2,first,first+2,first+3);
  const old=this.sockets.get(owner);
  if(!old)this.sockets.set(owner,{start,count:6});
  else {
   if(old.start+old.count!==start)throw Error('Overlapping light ranges');
   old.count+=6;
  }
 }
 hide(owner:Member,hidden:boolean){
  this.grid.power(owner,hidden);
  this.canyon.power(owner,hidden);
  const ref=this.sockets.get(owner);
  if(!this.index||!ref)return;
  const {start,count}=ref;
  if(hidden)this.index.array.fill(0,start,start+count);
  else this.index.array.set(this.ids.slice(start,start+count),start);
  this.index.addUpdateRange(start,count);this.index.needsUpdate=true;
 }
 finish(root:T.Object3D){
  if(typeof document==='undefined'||!this.ids.length)return;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,4));
  this.index=new T.BufferAttribute(this.positions.length/3>65535?new Uint32Array(this.ids):new Uint16Array(this.ids),1);
  this.index.setUsage(T.DynamicDrawUsage);g.setIndex(this.index);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d')!,grad=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [x,a] of [[0,1],[.18,.68],[.4,.32],[.7,.068],[.98,.0],[1,.0]])grad.addColorStop(x,'rgba(255,255,255,'+a+')');
  ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  this.mat=new T.MeshBasicMaterial({vertexColors:true,map,transparent:true,blending:T.AdditiveBlending,
   depthWrite:false,depthTest:true,fog:false,toneMapped:false,side:T.FrontSide});
  const mesh=new T.Mesh(g,this.mat);
  mesh.name='Harbour / sign spill';mesh.renderOrder=3;root.add(mesh);
  this.positions=[];this.uv=[];this.rgb=[];
 }
 setTime(time:TimeOfDay){if(this.mat)this.mat.opacity=({day:.075,morning:.26,evening:.89,night:1})[time]}
}

