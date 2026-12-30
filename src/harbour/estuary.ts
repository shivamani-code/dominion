import * as T from 'three';
import {Tile as A,randomUnit} from './atlas.ts';
import {type HarbourKit,type Point} from './kit.ts';
import {rolled,wrap,pair} from './sections.ts';

// One continuous coast. The bridge goes ashore at both ends in the
// west. In the south a low shelf behind the container basin climbs back
// into the foothills. The water remains open between the districts.
const tau=2*Math.PI;
const cove=(a:number,heading:number,width:number)=>Math.exp((Math.cos(a-heading)-1)/width);
export function shore(a:number){
 return 353+22*Math.sin(a*5-.6)+17*Math.sin(a*9+1.2)+9*Math.cos(a*16)
   +5.2*Math.sin(29*a)+97*cove(a,-1.54,.056)+38*cove(a,1.33,.127)-47*cove(a,0,.061)
}
const ridge=(a:number)=>57+165*cove(a,1.97,.121)+128*cove(a,-1.23,.063)+75*cove(a,3.36,.058)+
  27*Math.sin(12*a-.56)+12*Math.cos(21*a)+8*Math.sin(49*a)+4*Math.cos(121*a);
const bed=(distance:number,a:number)=>{
 const level=Math.min(1,Math.max(0,distance/21));
 const high=T.MathUtils.smoothstep(distance,85,245);
 const headland=cove(a,-.705,.038)+cove(a,-2.521,.046);
 return -3.7+6.2*level+Math.max(0,distance-21)*.022+high*ridge(a)*.47+
  31*headland*T.MathUtils.smoothstep(distance,16,98)
};
export function tidalBasin(root:T.Group){
 const sections=[-5,1,5,9,14,18,22,27,35,48,62,81,98,116,132,149,166,184,205,231,248,255,286,314,346,392,430,461,505,532,579,617,674,746];
 const rows=sections.length,count=476,position:number[]=[],color:number[]=[],idx:number[]=[];
 const sea=new T.Color(0x23353b),rock=new T.Color(0x665f53),brush=new T.Color(0x253e33),peak=new T.Color(0x485665);
 const tone=new T.Color(),src=randomUnit(3846);
 for(let i=0;i<=count;i++){
  const a=i/count*tau;
  for(let j=0;j<rows;j++){
   const s=sections[j],land=T.MathUtils.smoothstep(s,22,97),mountain=T.MathUtils.smoothstep(s,109,260);
   const wiggle=Math.sin(a*33+s*.024)+Math.cos(a*87+s*.061)*.53+Math.cos(a*207)*.23;
   const r=shore(a)+s+wiggle*1.12;
   let h=bed(s,a)+wiggle*(1.12*(1-land)+mountain*8);
   if(s>251){
    const k=s-251;
    h=bed(250,a)*(1-T.MathUtils.smoothstep(k,0,122))+.88*ridge(a+.42)*T.MathUtils.smoothstep(k,46,244)
     +Math.sin(a*37+k*.033)*11+Math.sin(a*13)*19+wiggle*5+22;
    h+=T.MathUtils.smoothstep(k,196,420)*Math.max(0,ridge(a-.28)-41)*.93
   }
   position.push(r*Math.sin(a),h,r*Math.cos(a));
   tone.copy(sea).lerp(rock,T.MathUtils.smoothstep(h,-1.5,2.05));
   tone.lerp(brush,T.MathUtils.smoothstep(s,16,25)).lerp(peak,T.MathUtils.smoothstep(h,71,197));
   tone.multiplyScalar(.77+src()*.3+wiggle*.097+.067*Math.sin(141*a+s*.074));
   color.push(tone.r,tone.g,tone.b);
   if(i&&j){
    const u=i*rows+j;
    idx.push(u-rows-1,u-rows,u,u-rows-1,u,u-1)
   }
  }
 }
 const g=new T.BufferGeometry();g.setIndex(idx);
 g.setAttribute('position',new T.Float32BufferAttribute(position,3));
 g.setAttribute('color',new T.Float32BufferAttribute(color,3));g.computeVertexNormals();
 const slopes=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
 slopes.name='Estuary / tidal shelf, forest and distant ridges';root.add(slopes)
}
function district(kit:HarbourKit,heading:number,width:number,height:number,seed:number,style:number){
 const rnd=randomUnit(seed);
 const colour=[0x52636b,0x8a8174,0x56626c,0x405363,0x6f7270,0x9a978d];
 const used:[number,number,number][]=[];
 for(let row=0;row<3;row++){
  let a=heading-width*.5+(.022+rnd()*.022);
  while(a<heading+width*.5){
   const run=23+row*3+rnd()*11;
   const distance=43+row*42+rnd()*6;
   const radius=shore(a)+distance;
   const x=Math.sin(a)*radius,z=Math.cos(a)*radius;
   const angle=a;a+=run/radius;
   if(Math.abs(x+295)<34&&z<395&&z>-438||z>0&&Math.abs(x)<132)continue;
   const w=run*(.42+rnd()*.29),d=14+rnd()*8,r=Math.hypot(w,d)*.5;
   if(used.some(([u,v,s])=>(x-u)**2+(z-v)**2<(r+s+.85)**2))continue;
   used.push([x,z,r]);
   const p=kit.pen([x,0,z],0,true);
   const depth=bed(distance,angle),central=Math.exp(-14*((angle-heading)/width)**2);
   const h=9+row*2+Math.pow(rnd(),1.7)*height*(.19+.78*central)*(.55+.25*row);
   const top=Math.max(7,depth+3.12+Math.floor(rnd()*3)*2.7);
   const k=Math.floor(rnd()*6),metal=colour[k],albedo=[0xd0cec4,0xc4c9c6,0x8b9eab,0x969d9e][style];
   const base=top+4;
   p.box(0,top-base*.5,0,w+3,base,d+3,A.stone,metal,15);
   p.box(0,top-.824,0,w+3.4,1.649,d+3.4,A.grille,0x8a9294,31);
   const n=Math.ceil(h/38);
   const dir=rnd()>.5?1:-1;
   for(let j=0;j<n;j++){
    const inset=(j===n-1&&n>1&&k%2===0?1.67:0);
    const u=w-inset*2,v=d-inset*1.1,y=top+j*h/n,offset=dir*inset*.48;
    if(h>47&&(k===2||k===3)){
     const section={x:offset,w:u,d:v,r:Math.min(u,v)*.236,y};
     wrap(p,section,{...section,y:y+h/n},A.skyline+((j+k)%4),albedo,3);
     rolled(p,offset,y+h/n+.18,0,u+.1,.42,v+.1,section.r,A.satin,metal,3,2)
    }else{
     p.box(offset,y+h*.5/n,0,u,h/n,v,A.skyline+(j+k)%4,albedo,15);
     p.box(offset,y+h/n,0,u+.4,.56,v+.4,A.seam,metal,31)
    }
    if(h>31&&k!==2&&k!==3){
     for(const s of pair){
      p.box(offset+u*.383*s,y+h*.5/n,0,k===1?1.67:.83,h/n,v+.84,A.satin,metal,15)
     }
    }
   }
   const roof=top+h;
   p.box(0,roof+1.14,0,w*.56,2.26,d*.68,A.slat,metal,31);
   p.box(-w*.237,roof+2.41,d*.071,w*.33,1.72,d*.48,A.satin,metal,31);
   if(h>73){
    p.box(.23,roof+7.8,0,.43,14.1,.43,A.satin,metal);
    p.box(.23,roof+14.89,0,.438,.58,.438,A.crimson);
    if(k!==3)p.box(0,roof-.88,0,w*.36,.35,d+.52,A.white)
   }
  }
 }
}
// Narrow vertical accents in the relay district. Both high shafts rise
// from the same reinforced wharf. The glazed link is a short usable-scale
// structure in silhouette, not a procession of identical fantasy arches.
function relay(kit:HarbourKit){
 const a=.764,r=shore(a)+74;
 const p=kit.pen([r*Math.sin(a),0,r*Math.cos(a)],0,true);
 p.box(0,5,0,78,18,38,A.precast,0x848782);
 p.box(0,15,0,76,8,35,A.office+2,0x989995);
 for(const k of pair){
  const height=k>0?132:172;
  for(let i=0;i<6;i++){
   const q=i/6,m=(i+1)/6;
   const section=(t:number)=>({x:19*k+4.1*k*t*t,y:19+t*height,w:23-8*t*t,d:29-13*t*t,r:4-t*2});
   const lo=section(q),hi=section(m);
   wrap(p,lo,hi,A.skyline+i%4,0xb9c1c8,3,i===5?2:0);
   for(const s of pair){
    p.beam([lo.x+lo.w*.446*s,lo.y,lo.d*.406],[hi.x+hi.w*.446*s,hi.y,hi.d*.406],1.161,1.301,A.satin,0xbeaf98);
    p.beam([lo.x+lo.w*.446*s,lo.y,-lo.d*.406],[hi.x+hi.w*.446*s,hi.y,-hi.d*.406],1.161,1.301,A.satin,0xa6aba7)
   }
   rolled(p,hi.x,hi.y,0,hi.w+.098,.67,hi.d+.18,hi.r,A.satin,0x888b87,3,0)
  }
  p.box(23*k,21+height,0,11,3.8,14,A.slat,0x47545a,31);
  p.box(23*k,29+height,0,.48,14,.48,A.satin,0x858a87);
  p.box(23*k,36+height,0,.47,.49,.47,A.crimson)
 }
 p.box(0,93,0,22,5.8,6,A.vision+2,0xd8d6c9);
 p.box(0,89.85,0,24,.74,6.3,A.satin,0xabab9f)
}
export function acrossWater(kit:HarbourKit){
 tidalBasin(kit.root);
 district(kit,.52,.33,69,223,1);
 district(kit,1.259,.68,135,913,0);
 district(kit,2.271,.75,72,571,3);
 district(kit,3.43,.89,158,660,2);
 district(kit,-1.599,.54,64,413,1);
 district(kit,-.704,.461,83,401,0);
 relay(kit)
}

