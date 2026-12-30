/** Bounded three-light pool. A still-active lamp stays at its real socket;
 * outgoing fixtures dim before relocation. No fourth simultaneous light,
 * interpolated ghost lamps, discontinuous boundary flashes or camera edits. */
type Position={x:number,y:number,z:number};
export type Socket={head:Position,radius:number,kind?:'display'};
export function createPracticalBank(sockets:readonly Socket[],size=3){
 const slots=Array.from({length:size},()=>({source:-1,gain:0})),chosen=new Int32Array(size).fill(-1),scores=new Float64Array(size);
 function select(p:Position,cap:number){
   chosen.fill(-1);scores.fill(Infinity);cap=Math.max(0,Math.min(size,cap));
   for(let i=0;i<sockets.length;i++){const h=sockets[i].head,dx=h.x-p.x,dy=h.y-p.y,dz=h.z-p.z,d2=dx*dx+dy*dy+dz*dz;
      const limit=sockets[i].kind==='display'?sockets[i].radius*2.7+1.8:42;if(d2>=limit*limit)continue;
      // Hysteresis for nearly equidistant fixtures (e.g. two sides of the road).
      const score=d2*(slots.some(s=>s.source===i)?.83:1);
      let k=0;while(k<cap&&score>=scores[k])k++;if(k>=cap)continue;
      for(let j=cap-1;j>k;j--){scores[j]=scores[j-1];chosen[j]=chosen[j-1];}scores[k]=score;chosen[k]=i;
   }
 }
 function step(dt:number){const delta=Math.min(.1,Math.max(0,dt));
   for(const s of slots){
    if(s.source<0||!chosen.includes(s.source)){
      s.gain=Math.max(0,s.gain-delta*7);if(s.gain>0)continue;
      s.source=-1;
      for(const idx of chosen){if(idx>=0&&!slots.some(other=>other.source===idx)){s.source=idx;break;}}
    }
    if(s.source>=0)s.gain=Math.min(1,s.gain+delta*5.2);
   }
   return slots;
 }
 return {select,step,clear(){chosen.fill(-1);for(const s of slots){s.source=-1;s.gain=0;}}};
}
