import {closeDetail} from './closeup.ts';

// Generate the actual geometric relief of each printed joint. Fine dirt
// and aggregate are added separately in metres so scaling a slab does
// not enlarge the grain. Text/sign artwork is deliberately flat.
const side=256,square=side*side,depth=new Float32Array(square);
const flat=(id:number)=>id>=32&&id<56||id>=64&&id<=79||id>=87&&id<=97||id>=102&&id<=105||id>=108&&id<=119;
// Bake only occlusion from the tile's own relief. Never bake silhouettes
// onto another member. The finished material and detached pieces share ORM.
// Two additional radii approximate the horizon beyond the immediate lip.
// The strongest response wins, keeping the existing crease out of albedo.
function horizon(a:number,x:number,y:number,h:number){
 const l=a-Math.min(x,3),r=a+Math.min(255-x,3);
 const t=a-side*Math.min(y,3),b=a+side*Math.min(255-y,3);
 const near=Math.max(0,depth[l]-h)+Math.max(0,depth[r]-h)+
            Math.max(0,depth[t]-h)+Math.max(0,depth[b]-h);
 const u=a-side*Math.min(y,7),v=a+side*Math.min(255-y,7);
 const x0=Math.min(x,7),x1=Math.min(255-x,7);
 const far=Math.max(0,depth[u-x0]-h)+Math.max(0,depth[u+x1]-h)+
           Math.max(0,depth[v-x0]-h)+Math.max(0,depth[v+x1]-h);
 return Math.min(.29,near*.101+far*.043)
}
const cap=(x:number)=>x<0?0:x>255?255:x;
type Layer=CanvasRenderingContext2D;
export function relief(id:number,x:number,y:number,paint:Layer,orm:Layer,normals:Layer){
 if(flat(id))return;
 const rgb=paint.getImageData(x,y,side,side),color=rgb.data;
 const packed=orm.getImageData(x,y,side,side),channels=packed.data;
 const slope=normals.createImageData(side,side),out=slope.data;
 const facade=id>=8&&id<32,brick=id>=16&&id<=19;
 const bank=id>=56&&id<=59;
 const metal=id===0||id===4||id===5||id===7||id===63||id===81||id===82||id===83||id===86||id===98||id===106||id===107||id===120||id===100;
 const soft=id===84||id===80;
 const cavities=closeDetail&&(facade||metal||id===101||id===85||id===62||id===3);
 for(let a=0;a<square;a++){
  const i=a*4;
  const lum=(color[i]*.28+color[i+1]*.57+color[i+2]*.15);
  const glass=facade&&channels[i+1]===63;
  // Recess all the panes by the same amount, independent of room light.
  depth[a]=glass?.075:bank?.4:facade?.31+lum*.0026:lum/255;
  if(glass||id===99){
   channels[i+1]=id===99?51:54;
   channels[i+2]=0;
  }else if(id===6){
   channels[i+1]=60;channels[i+2]=0;
  }else{
   channels[i+1]=cap((id===100?101:metal?132:soft?194:bank?102:207)+(127-lum)*.32);
   channels[i+2]=id===100?188:metal&&lum>146&&id!==81&&id!==82?218:0;
  }
 }
 for(let j=0;j<side;j++)for(let k=0;k<side;k++){
  const a=j*side+k,i=a*4;
  const left=depth[k?a-1:a],right=depth[k<255?a+1:a],top=depth[j?a-side:a],bottom=depth[j<255?a+side:a];
  const strength=soft?.44:brick?1.17:facade?.88:metal?.79:1.28;
  const dx=(left-right)*strength,dy=(bottom-top)*strength;
  const nz=1/Math.sqrt(1+dx*dx+dy*dy);
  out[i]=127.5+127.5*dx*nz;out[i+1]=127.5+127.5*dy*nz;out[i+2]=127.5+127.5*nz;out[i+3]=255;
  const cavity=Math.max(-.22,Math.min(.48,(left+right+top+bottom)*.25-depth[a]));
  const glass=facade&&channels[i+1]===54;
  const recess=cavities?horizon(a,k,j,depth[a]):0;
  channels[i]=cap(255-Math.max(257*Math.max(cavity,0),255*recess,glass?13:0));
  if(glass)continue;
  channels[i+1]=cap(channels[i+1]+cavity*94);
  const wear=Math.max(0,-cavity-.04)*(metal?.49:.23);
  if(metal&&wear>.068)channels[i+2]=255;
  const shade=closeDetail?1:1-.32*Math.max(0,cavity);
  for(let t=0;t<3;t++)color[i+t]=color[i+t]*shade+wear*157;
 }
 paint.putImageData(rgb,x,y);orm.putImageData(packed,x,y);normals.putImageData(slope,x,y)
}
