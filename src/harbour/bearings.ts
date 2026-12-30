import * as T from 'three';
import type {CityDestructionIndex,CityPart} from '../town10-city-destruction.ts';

// Old shell partitions cut the sloping garage, townhouse floors, parapets
// and the underside of the arcade at arbitrary grid boundaries. Some of
// these pieces have only lateral neighbours. Connect a bearing only to a
// piece with an already-proven path to the ground. This avoids self-support
// through cycles, or transferring loads to unrelated nearby props.
function match(c:CityPart,p:CityPart){
 if(c===p||p.kind!=='architecture')return false;
 if(c.actor===34)return p.actor===33||p.actor===34;
 if(c.actor===43||c.actor===44||c.actor===65)
  return p.actor===c.actor&&p.name==='Retrofit deck'&&p.box.max.y<9.1||p.actor===56&&p.box.max.y>8;
 return !p.harbour&&p.actor===c.actor;
}
const gap=new T.Vector3(),size=new T.Vector3();
function distance(a:T.Box3,b:T.Box3){
 gap.subVectors(a.min,b.max);
 gap.max(size.subVectors(b.min,a.max));gap.clampScalar(0,Infinity);
 return gap.length()
}
function weight(c:CityPart,p:CityPart){
 const a=c.box,b=p.box;
 const width=Math.min(a.max.x,b.max.x)-Math.max(a.min.x,b.min.x);
 const depth=Math.min(a.max.z,b.max.z)-Math.max(a.min.z,b.min.z);
 const area=Math.max(0,width)*Math.max(0,depth);
 const contact=Math.max(width,depth);
 const height=Math.abs(a.min.y-b.max.y);
 const penalty=p.home.y>c.home.y+.03?1.3:0;
 const d=distance(a,b);
 return (area*1.8+Math.max(0,contact)*.44+.035)/(1+penalty+2*d+Math.min(4,height)*.23);
}
export function connectOriginal(city:CityDestructionIndex){
 const seated=new Set(city.parts.filter(c=>!c.supports.length&&c.box.min.y<.48));
 function propagate(){
  const queue=[...seated];
  for(let i=0;i<queue.length;i++)for(const c of queue[i].above){
   if(seated.has(c)||c.supports.filter(b=>seated.has(b)).length<(c.minimumSupports??1))continue;
   seated.add(c);queue.push(c)
  }
 }
 let joined=0;
 for(const epsilon of [.084,.36,1.24,3.24,5.25]){
  for(let pass=0;pass<12;pass++){
   propagate();
   const pending:{c:CityPart,list:CityPart[]}[]=[];
   for(const c of city.parts){
    if(c.harbour||seated.has(c)||c.supports.length)continue;
    const radius=c.box.getSize(size).length()*.5+epsilon;
    const local=city.near(c.home,radius).filter(p=>seated.has(p)&&match(c,p)&&distance(c.box,p.box)<=epsilon);
    if(!local.length)continue;
    const scored=local.map(p=>({p,w:weight(c,p)})).sort((a,b)=>b.w-a.w);
    const list=scored.slice(0,3).filter(x=>x.w>=scored[0].w*.36).map(x=>x.p);
    pending.push({c,list});
   }
   if(!pending.length)break;
   for(const {c,list} of pending){
    city.bear(c,list,list.length===3?2:1);joined++;seated.add(c)
   }
  }
 }
 propagate();
 const floating=city.parts.filter(c=>!seated.has(c));
 return {joined,grounded:seated.size,floating:floating.length,open:floating.slice(0,8).map(c=>[c.id,c.name,c.home.toArray()])};
}

