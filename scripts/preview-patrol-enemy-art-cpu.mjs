import * as T from 'three';import {execFileSync} from 'node:child_process';import fs from 'node:fs';
import {createPatrolEnemyArt,PATROL_ENEMY_DIMENSIONS} from '../src/patrol-enemy-art.ts';
// Diagnostic raster of actual runtime THREE meshes (no browser, no AI image,
// no GPU). The lights below are a neutral mesh-review setup, not game footage.
const flight=process.argv.includes('--flight');const W=flight?1600:1728,H=1080,COLS=flight?2:3,PW=W/COLS,PH=H/2,rgb=Buffer.alloc(W*H*3),zbuf=new Float32Array(W*H);zbuf.fill(Infinity);
const kinds=flight?['heavyDrone','gunship','heavyDrone','gunship']:Object.keys(PATROL_ENEMY_DIMENSIONS),v=()=>new T.Vector3(),out=flight?'docs/qa-town10-world/enemy-flight-art-cpu-rework-20261226':'docs/qa-town10-world/enemy-roster-art-cpu-20261226';fs.mkdirSync(out,{recursive:true});
const key=new T.Vector3(-.42,.74,.52).normalize(),rim=new T.Vector3(.65,.38,-.5).normalize(),f=new T.Vector3(),nm=new T.Matrix3(),normal=new T.Vector3(),position=new T.Vector3(),ndc=new T.Vector3(),half=new T.Vector3(),eyeDir=new T.Vector3();
const srgb=x=>{const t=Math.max(0,Math.min(1,x));return t<=.0031308?t*12.92:1.055*Math.pow(t,1/2.4)-.055;},lin=x=>x<.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
const curve=x=>Math.max(0,Math.min(1,(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14)));
const edge=(a,b,c,d,e,f)=>(c-a)*(f-b)-(d-b)*(e-a);
for(let id=0;id<kinds.length;id++){
 const kind=kinds[id],col=id%COLS,row=Math.floor(id/COLS),x0=col*PW,y0=row*PH,scene=new T.Scene(),art=createPatrolEnemyArt(scene,id,kind);
 const state={health:1,charge:flight?(row===1?.70:.15):kind==='mech'?.55:kind==='soldier'?.30:.15,hit:0,stasis:false,thrust:kind==='gunship'?.16:.30,bank:kind==='heavyDrone'?.13:kind==='gunship'?-.07:0,pitch:kind==='drone'?.08:.03,dead:false,speed:kind==='robot'?1.5:0,exposed:flight?row===1:kind==='gunship',guarded:flight&&row===0,stomp:kind==='mech'};
 for(let i=0;i<23;i++)art.update(1/60,state);
 scene.updateMatrixWorld(true);const box=new T.Box3().setFromObject(art.root),center=box.getCenter(v()),size=box.getSize(v()),max=Math.max(size.x,size.y,size.z),camera=new T.OrthographicCamera(-max*.63,max*.63,max*.63/(PW/PH),-max*.63/(PW/PH),.02,max*8);
 camera.position.copy(center).add((flight?new T.Vector3(row===0?.86:.80,row===0?.70:-.44,row===0?1.32:1.48):new T.Vector3(.82,.36,1.50)).normalize().multiplyScalar(max*2.6));camera.lookAt(center);camera.updateMatrixWorld(true);
 for(let y=y0;y<y0+PH;y++)for(let x=x0;x<x0+PW;x++){const u=(x-x0-PW/2)/(PW*.5),t=(y-y0-PH*.47)/(PH*.5),d=u*u+t*t,k=(y*W+x)*3,a=Math.max(0,1-d*.72);rgb[k]=16+Math.round(19*a);rgb[k+1]=22+Math.round(25*a);rgb[k+2]=28+Math.round(30*a);if(x===x0||y===y0){rgb[k]=68;rgb[k+1]=79;rgb[k+2]=90;}}
 art.root.traverse(o=>{
   if(!o.isMesh||!o.visible)return;let parent=o.parent;while(parent){if(!parent.visible)return;parent=parent.parent;}
   const g=o.geometry,m=o.material,p=g.attributes.position,n=g.attributes.normal,c=g.attributes.color,uv=g.attributes.uv,index=g.index;nm.getNormalMatrix(o.matrixWorld);
   const pts=[],cols=[];
   for(let i=0;i<p.count;i++){
     position.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);ndc.copy(position).project(camera);
     pts.push([x0+(ndc.x*.5+.5)*PW,y0+(.5-ndc.y*.5)*PH,ndc.z]);
     const albedo=[(c?c.getX(i):1)*m.color.r,(c?c.getY(i):1)*m.color.g,(c?c.getZ(i):1)*m.color.b];
     const map=m.map?.image;if(map?.data&&uv){const tx=Math.min(map.width-1,Math.max(0,Math.floor(uv.getX(i)*map.width))),ty=Math.min(map.height-1,Math.max(0,Math.floor(uv.getY(i)*map.height))),value=lin(map.data[(ty*map.width+tx)*4]/255);for(let k=0;k<3;k++)albedo[k]*=value;}
     if(m.isMeshBasicMaterial){cols.push(albedo.map(x=>srgb(Math.min(1,.35+x*1.1))));continue;}
     normal.fromBufferAttribute(n,i).applyMatrix3(nm).normalize();eyeDir.copy(camera.position).sub(position).normalize();half.copy(key).add(eyeDir).normalize();
     const l=Math.max(0,normal.dot(key)),r=Math.max(0,normal.dot(rim)),spec=.18*Math.pow(Math.max(0,normal.dot(half)),17),sky=.26+.13*Math.max(0,normal.y);
     const factors=[sky+l*1.45+r*.72,sky+l*1.30+r*.95,sky+l*1.12+r*1.2];
     cols.push(albedo.map((x,k)=>srgb(curve(x*factors[k]+spec*(k===0?.8:.94)+(m.emissive?.toArray()[k]??0)*.2))));
   }
   for(let j=0;j+2<(index?.count??p.count);j+=3){
     const ij=[0,1,2].map(k=>index?index.getX(j+k):j+k),[a,b,c]=ij.map(i=>pts[i]),cc=ij.map(i=>cols[i]),area=edge(...a.slice(0,2),...b.slice(0,2),...c.slice(0,2));
     if(area>=-.0001&&m.side!==T.DoubleSide||Math.abs(area)<.0001)continue;
     const minX=Math.max(x0,Math.floor(Math.min(a[0],b[0],c[0]))),maxX=Math.min(x0+PW-1,Math.ceil(Math.max(a[0],b[0],c[0]))),minY=Math.max(y0,Math.floor(Math.min(a[1],b[1],c[1]))),maxY=Math.min(y0+PH-1,Math.ceil(Math.max(a[1],b[1],c[1])));
     for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
       const u=edge(b[0],b[1],c[0],c[1],x+.5,y+.5)/area,w=edge(a[0],a[1],b[0],b[1],x+.5,y+.5)/area,t=1-u-w;if(u<0||t<0||w<0)continue;
       const z=a[2]*u+b[2]*t+c[2]*w,k=y*W+x;if(z>=zbuf[k])continue;zbuf[k]=z;
       for(let d=0;d<3;d++)rgb[k*3+d]=Math.max(0,Math.min(255,Math.round((cc[0][d]*u+cc[1][d]*t+cc[2][d]*w)*255)));
     }
   }
 });
 art.dispose();console.log(kind,size.toArray().map(n=>n.toFixed(2)));
}
const labels=kinds.map((k,i)=>"drawtext=fontfile='C\\:/Windows/Fonts/segoeui.ttf':text='"+k.toUpperCase()+"  //  "+PATROL_ENEMY_DIMENSIONS[k].height.toFixed(2)+"m H"+(flight?(i<COLS?" GUARD":" EXPOSED"):"")+"':fontsize=21:fontcolor=white:x="+((i%COLS)*PW+20)+":y="+(Math.floor(i/COLS)*PH+24)).join(',');
try{execFileSync('ffmpeg',['-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',W+'x'+H,'-i','pipe:0','-vf',labels,'-frames:v','1',out+'/actual-mesh-contact-sheet.png'],{input:rgb});}
catch{execFileSync('ffmpeg',['-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',W+'x'+H,'-i','pipe:0','-frames:v','1',out+'/actual-mesh-contact-sheet.png'],{input:rgb});}
console.log(out+'/actual-mesh-contact-sheet.png');