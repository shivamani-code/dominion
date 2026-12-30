import type {Pen,Point} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {face,bronze,nickel,coal} from './sections.ts';

// Individual channel letters for the large tenants. Units are tenths of
// cap height. Each stroke has a metal return and a separate translucent cap.
type Trace=number[];
const circle=[4,0,6.1,.5,7.5,2.2,8,4.9,7.5,7.8,6,9.5,4,10,2,9.5,.5,7.8,0,4.9,.5,2.2,1.9,.5,4,0];
const b=[0,0,0,10,4.4,10,6.1,9.6,7,8.6,7,6.9,6.1,5.8,4.2,5.3,0,5.3];
const figures:Record<string,Trace[]>={
 A:[[0,0,4,10,8,0],[1.5,3.5,6.5,3.5]],
 B:[b,[4.2,5.3,6.4,4.7,7.5,3.5,7.5,1.7,6.4,.45,4.4,0,0,0]],
 C:[[7.7,8.5,...circle.slice(10,26),6.1,.5,7.7,1.5]],
 D:[[0,0,0,10,3.7,10,5.9,9.5,7.5,7.7,8,5,7.5,2.3,5.9,.5,3.7,0,0,0]],
 E:[[7.5,0,0,0,0,10,7.5,10],[0,5.2,5.9,5.2]],
 F:[[0,0,0,10,7.5,10],[0,5.2,5.9,5.2]],
 G:[[7.7,8.5,...circle.slice(10,26),6,.5,7.7,1.4,7.7,4.4,4.4,4.4]],
 H:[[0,0,0,10],[8,0,8,10],[0,5.2,8,5.2]],I:[[1,0,1,10]],J:[[7,10,7,2,6,.65,4,0,1.8,.5,.5,1.8]],
 K:[[0,0,0,10],[0,3.1,7.5,10],[3.1,6,8,0]],L:[[0,10,0,0,7.4,0]],
 M:[[0,0,0,10,4.5,2.2,9,10,9,0]],N:[[0,0,0,10,8,0,8,10]],O:[circle],P:[b],
 Q:[circle,[5.6,2.6,9,-.6]],R:[b,[3.9,5.3,7.7,0]],
 S:[[7.4,8.5,5.8,9.7,3.7,10,1.5,9.6,.3,8.5,.3,7,1.4,6,6.3,4.3,7.6,3.1,7.6,1.8,6.1,.4,4,0,1.5,.45,0,1.6]],
 T:[[0,10,8,10],[4,0,4,10]],U:[[0,10,0,3.4,.52,1.5,1.9,.4,4,0,6.1,.4,7.48,1.5,8,3.4,8,10]],
 V:[[0,10,4,0,8,10]],W:[[0,10,2.3,0,5.6,7.7,8.9,0,11.2,10]],X:[[0,0,8,10],[0,10,8,0]],
 Y:[[0,10,4,4.75,8,10],[4,4.75,4,0]],Z:[[0,10,8,10,0,0,8,0]],
 '0':[circle,[1.3,1.7,6.7,8.3]],'1':[[0,8,3,10,3,0]],'2':[[.5,8.3,2,9.7,4,10,6,9.7,7.5,8.4,7.5,6.7,0,0,8,0]],
 '4':[[6.35,0,6.35,10,0,3.4,8,3.4]],'9':[[2,0,6.3,4.7,7,6.2,7,8,5.7,9.5,3.5,10,1.3,9.5,.2,8,.2,6.2,1.5,4.6,3.5,4,6.3,4.7]],
 '/':[[0,-.5,4,10.5]],' ':[]
};
export function letters(p:Pen,label:string,x:number,y:number,z:number,maxWidth:number,height:number,tile:number=A.white,weight=.107,emboss=.105,tracking=3.6){
 const content=Array.from(label.toUpperCase()),widths=content.map(g=>g===' '?3:g==='I'?2:g==='M'?9:g==='W'?11.2:g==='1'?3:g==='/'?4:8);
 const units=widths.reduce((sum,w)=>sum+w,0)+tracking*(content.length-1);
 const sy=Math.min(height*.1,maxWidth/units),sx=Math.min(maxWidth/units,sy*1.31);
 let start=x-units*sx*.5;
 const half=weight*sy*5;
 for(let j=0;j<content.length;j++){
  for(const t of figures[content[j]]??[]){
   const left:Point[]=[],right:Point[]=[];
   for(let k=0;k<t.length;k+=2){
    const prev=k===0?0:k-2,next=k===t.length-2?k:k+2;
    const u=start+t[k]*sx,v=y+(t[k+1]-5)*sy;
    const dir=Math.atan2((t[next+1]-t[prev+1])*sy,(t[next]-t[prev])*sx);
    const end=k===0?-1:k===t.length-2?1:0;
    const ax=(t[k]-t[prev])*sx,ay=(t[k+1]-t[prev+1])*sy;
    const bevel=end?half:half/Math.max(.5,Math.cos(dir-Math.atan2(ay,ax)));
    const l=Math.sin(dir)*bevel,h=Math.cos(dir)*bevel;
    const cx=u+end*half*.7*Math.cos(dir),cy=v+end*half*.7*Math.sin(dir);
    left.push([cx-l,cy+h,z]);right.push([cx+l,cy-h,z])
   }
   const back=(q:Point):Point=>[q[0],q[1],q[2]-emboss];
   for(let k=1;k<left.length;k++){
    const a=right[k-1],b=right[k],c=left[k],d=left[k-1];
    face(p,a,b,c,d,tile,0xffffff);
    face(p,back(a),back(b),b,a,A.satin,bronze);
    face(p,back(c),back(d),d,c,A.satin,nickel);
    if(k===1)face(p,back(d),back(a),a,d,A.satin,coal);
    if(k===left.length-1)face(p,back(b),back(c),c,b,A.satin,bronze)
   }
  }
  start+=(widths[j]+tracking)*sx
 }
}

