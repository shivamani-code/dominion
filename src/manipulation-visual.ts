import * as T from 'three';
import {STASIS_FIELD_RADIUS,type StasisAimPreview} from './doom-powers.ts';

type V=T.Vector3;
export type FieldBodyVisual={id?:string;position:V;rotation:T.Quaternion;half:V;mode?:'bind'|'stasis'|'outgoing';velocity?:V};
type Hands={left:V;right:V};
type FieldAction={selected:number;active:boolean;target?:readonly number[]|null;progress:number;directed?:boolean;load?:number;stasisPreview?:StasisAimPreview|null};
type SceneFrame={bodies:FieldBodyVisual[];restraint?:{kind:'surge'|'bind';base:V;ground:number;age:number};frozenMachine?:V;shots:{pos:V;vel:V;stasisHeld?:boolean;owner?:string}[]};
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),up=v(0,1,0),tau=Math.PI*2,clamp=T.MathUtils.clamp;
const lerp=T.MathUtils.lerp,smooth=T.MathUtils.smoothstep;
const rand=(x:number)=>{const n=Math.sin(x*12.9898+71.2)*43758.5453;return n-Math.floor(n)};
function seed(id:string){let n=0;for(let i=0;i<id.length;i++)n=(Math.imul(n,31)+id.charCodeAt(i))|0;return Math.abs(n%8191)}
const dark=new T.Color(.009,.032,.021),veil=new T.Color(.013,.069,.032),jade=new T.Color(.018,.36,.090),hot=new T.Color(.085,.65,.21),
      ice=new T.Color(.15,.36,.34),pale=new T.Color(.43,.65,.59),previewInk=new T.Color(.26,.46,.41),frozenSheen=new T.Color(.19,.43,.37),frozenVeil=new T.Color(.020,.105,.075);
function texture(){
 const W=160,H=64,rgba=new Uint8Array(W*H*4);
 function noise(x:number,y:number,k:number){
   const i=Math.floor(x),j=Math.floor(y),u=x-i,w=y-j,a=u*u*(3-2*u),b=w*w*(3-2*w);
   const h=(x:number,y:number)=>rand(((x%k+k)%k)+k*((y%k+k)%k)+k*89);
   return (1-b)*((1-a)*h(i,j)+a*h(i+1,j))+b*((1-a)*h(i,j+1)+a*h(i+1,j+1));
 }
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const u=x/W,w=y/H,du=u+.11*(noise(u*7,w*7,7)-.5),dw=w+.18*(noise(u*9,w*9,9)-.5);
   const n=.51*noise(du*8,dw*8,8)+.30*noise(du*19,dw*19,19)+.19*noise(du*45,dw*45,45);
   const ridge=smooth(n,.25,.82),k=4*(y*W+x);
   rgba[k]=Math.round(160+94*ridge);rgba[k+1]=Math.round(171+84*ridge);rgba[k+2]=Math.round(166+88*ridge);
   rgba[k+3]=Math.round(255*(.15+.85*smooth(n,.31,.80)));
 }
 const t=new T.DataTexture(rgba,W,H,T.RGBAFormat);
 t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true;return t;
}
// Bounded depth-tested geometry. Two batches only: wispy charcoal matter /
// emissive accents. No scene-size compositing or screen-space color changes.
function ribbons(root:T.Group,glow:boolean){
 const N=30000,sides=5;
 const p=new T.BufferAttribute(new Float32Array(N*3),3).setUsage(T.DynamicDrawUsage),
       c=new T.BufferAttribute(new Float32Array(N*4),4).setUsage(T.DynamicDrawUsage),
       uv=new T.BufferAttribute(new Float32Array(N*2),2).setUsage(T.DynamicDrawUsage),
       ix=new T.BufferAttribute(new Uint16Array(N*6),1).setUsage(T.DynamicDrawUsage);
 const g=new T.BufferGeometry();g.setAttribute('position',p);g.setAttribute('color',c);g.setAttribute('uv',uv);g.setIndex(ix);
 const tex=glow?null:texture();
 const m=new T.MeshBasicMaterial({map:tex,vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,
    side:T.DoubleSide,blending:glow?T.AdditiveBlending:T.NormalBlending});
 m.forceSinglePass=true;
 const mesh=new T.Mesh(g,m);mesh.name=glow?'Live field veins and fixed spectral locks':'Weighted carbon mantle';mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=glow?7:5;root.add(mesh);
 const axis=v(),x=v(),y=v(),q=v(),pt=v();
 let count=0,indices=0;
 /** All endpoints are exact world points, no displaced fake collision.
  * A bowed irregular braid can have weight/tension; straight static lock
  * bars deliberately never use time or moving noise. */
 function thread(a:V,b:V,width:number,color:T.Color,alpha:number,phase:number,bow:number,flow:number,segments=12,taper=1,offset=0,fractured=false){
  if(alpha<.006||width<.002||count+(segments+1)*sides>N)return;
  axis.subVectors(b,a);const len=axis.length();if(len<.008)return;
  axis.divideScalar(len);x.set(0,1,0);if(Math.abs(axis.y)>.91)x.set(1,0,0);
  x.cross(axis).normalize();y.crossVectors(axis,x);
  const base=count;
  for(let i=0;i<=segments;i++){
   const t=i/segments,envelope=Math.sin(Math.PI*t),ph=phase+flow+t*9.5;
   const bend=bow*envelope;
   q.copy(a).lerp(b,t).addScaledVector(up,-bend*(.39+.25*Math.cos(ph*.47))).addScaledVector(x,bend*(.51*Math.sin(ph)+.17*Math.sin(ph*2.31))).addScaledVector(y,bend*.24*Math.cos(ph*1.39));
   const w=width*(taper?(.12+.88*Math.pow(Math.max(0,envelope),.58)):(.92+.08*Math.cos(t*2.9)))*(bow>0?.74+.18*Math.sin(ph*1.7)+.105*Math.cos(ph*3.01):1);
   for(let j=0;j<sides;j++){
    const angle=tau*j/sides+offset+flow*.26;
    pt.copy(q).addScaledVector(x,Math.cos(angle)*w).addScaledVector(y,Math.sin(angle)*w);
    const k=count++;p.setXYZ(k,pt.x,pt.y,pt.z);c.setXYZW(k,color.r,color.g,color.b,alpha*(taper?Math.min(1,.30+envelope*3.8):1)*(fractured?(.12+.88*smooth(.5+.5*Math.sin(t*24+phase+flow*.8),.42,.80)):1));
    uv.setXY(k,t*Math.max(.7,len*.73)+flow*.094,j/sides+offset);
    if(i){const old=base+(i-1)*sides+j,old2=base+(i-1)*sides+(j+1)%sides,n=base+i*sides+(j+1)%sides;ix.setXYZ(indices,old,old2,k);ix.setXYZ(indices+3,k,old2,n);indices+=6}
   }
  }
 }
 function flush(){g.setDrawRange(0,indices);mesh.visible=indices>0;if(indices){for(const a of [p,c,uv,ix]){a.clearUpdateRanges();a.addUpdateRange(0,a===ix?indices:count*a.itemSize);a.needsUpdate=true}}}
 return {thread,flush,clear(){count=indices=0},triangles:()=>indices/3,dispose(){root.remove(mesh);g.dispose();m.dispose();tex?.dispose()}};
}

/** Read-only presentation of actual bound and suspended physics bodies. */
export function createManipulationVisual(parent:T.Group){
 const root=new T.Group();root.name='Object-anchored Bind and Stasis';parent.add(root);
 const smoke=ribbons(root,false),veins=ribbons(root,true);
 const center=v(),a=v(),b=v(),c=v(),d=v(),q=v(),tmp=v(),axis=v(),offset=v();
 
 let clock=0,bindCount=0,stasisCount=0,actorLocks=0,projectileLocks=0,tetherCount=0,dustCount=0,arcs=0,releaseAge=9,priorBind=false,releasedCount=0,fieldVisible=false,previewVisible=false,previewArcs=0;
 const actorBody={id:'hostile-mech',position:v(),half:v(.54,1.18,.43),rotation:new T.Quaternion(),mode:'bind' as const};
 const actorFrozen={id:'frozen-mech',position:v(),half:v(.56,1.20,.46),rotation:new T.Quaternion(),mode:'stasis' as const};
 const projectileBody={id:'projectile',position:v(),half:v(.16,.16,.16),rotation:new T.Quaternion(),mode:'stasis' as const};
 const shape=(out:V,obj:FieldBodyVisual,x:number,y:number,z:number)=>out.set(x*obj.half.x,y*obj.half.y,z*obj.half.z).applyQuaternion(obj.rotation).add(obj.position);
 const size=(obj:FieldBodyVisual)=>clamp(Math.cbrt(Math.max(.001,8*obj.half.x*obj.half.y*obj.half.z)),.13,2.7);
 function wrap(obj:FieldBodyVisual,i:number,alpha:number,tail=false){
   const key=seed(obj.id??''+i),mass=size(obj),k=i%2?1:-1,ph=key*.17+clock*(.72+mass*.13);
   // Sparse organic bands wrapping local corners, rotating with the real
   // object instead of billboard outlines. Edges hug actual body transforms.
   const z=(i%3?1:-1)*.98,y=.35+.48*rand(key+23);
   shape(a,obj,-k*.87,-y,z);shape(b,obj,k*.56,-.83,z*1.05);shape(c,obj,k*.98,.47,z*.31);shape(d,obj,k*.78,.89,-z*.65);
   const w=.029+.037*Math.min(1.7,mass);
   for(const [from,to,n] of [[a,b,1],[b,c,2],[c,d,3]] as const){
     if(from.distanceTo(to)<.05)continue;
     smoke.thread(from,to,w*1.85,tail?veil:dark,.72*alpha,ph+n,.04+.06*mass,ph*.8,7,1);
     veins.thread(from,to,w*.26,n%2?jade:hot,.45*alpha,ph+n,.026+.036*mass,ph*.43,8,1,.3,true);
   }
   for(let j=0;j<2;j++){
     const ph2=key*.13+j*2.399+clock*2.8,t=(clock*.37+j*.31+rand(key+j))%1;
     shape(a,obj,Math.cos(ph2)*(1.06+.05*t),Math.sin(ph2*.73)*1.09,Math.sin(ph2)*1.06);
     b.copy(a).addScaledVector(up,.045+.09*mass).addScaledVector(obj.velocity??tmp.set(0,0,0),-.011);
     veins.thread(a,b,.012+.007*mass,hot,.34*alpha*Math.sin(Math.PI*t),ph2,0,0,2,1);
   }
 }
 function tether(hand:V,obj:FieldBodyVisual,i:number,alpha:number,load:number,breaking=false){
   const hash=seed(obj.id??''+i),k=i%2?1:-1,mass=size(obj);
   // Grip on an actual lower-facing hull rather than all strands to the
   // geometric center. Body pose and hand socket both change every frame.
   shape(a,obj,k*.72,-.72,k*.50);
   const span=hand.distanceTo(a);if(span<.16)return;
   const w=clamp(.052+.044*mass+.0015*load,.072,.19),ph=hash*.37+clock*(2.1+.31*mass);
   const sag=Math.min(.69,span*(.070+.016*Math.min(1.8,mass)))*(1-.28*clamp(load/42,0,1));
   if(breaking){
     const u=clamp(releaseAge/.22,0,1);b.copy(hand).lerp(a,.22+.72*u);tetherCount++;
     smoke.thread(b,a,w*(1-u*.7),dark,.56*alpha,ph,sag*.62,ph*.8,13);
     veins.thread(b,a,w*.16,hot,.40*alpha,ph,sag*.58,ph*.8,14,1,0,true);return
   }
   tetherCount++;
   smoke.thread(hand,a,w*1.58,dark,.65*alpha,ph,sag,ph*.55,19,1);
   smoke.thread(hand,a,w*.82,veil,.57*alpha,ph+1.27,sag*.83,ph*.69,18,1);
   // A few interrupted jade veins wind along the dark load-bearing ribbon.
   veins.thread(hand,a,w*.19,jade,.48*alpha,ph+.35,sag*.80,ph*.62,19,1,0,true);
   q.copy(hand).lerp(a,.43+.12*rand(hash));shape(b,obj,-k*.72,.36,-k*.52);
   smoke.thread(q,b,w*.82,dark,.60*alpha,ph+2.1,sag*.65,ph*.64,11,1);
   veins.thread(q,b,w*.14,hot,.38*alpha,ph+2.03,sag*.58,ph*.64,11,1,0,true);
 }
 function lock(obj:FieldBodyVisual,i:number,alpha:number){
   const mass=size(obj),w=clamp(.011+.008*mass,.012,.031),hash=seed(obj.id??''+i);
   // Fixed corner clamps on the exact transformed bounds. No moving wiggles,
   // animated rings or long palm connections in a stasis field.
   for(const sign of [-1,1]){
     const k=sign*((hash%2)?1:-1);
     shape(a,obj,k*1.10,sign*1.08,sign*1.09);
     shape(b,obj,k*.40,sign*1.08,sign*1.09);shape(c,obj,k*1.10,sign*.27,sign*1.09);shape(d,obj,k*1.10,sign*1.08,sign*.30);
     for(const [j,end] of [b,c,d].entries()){
       const span=a.distanceTo(end);if(span<.025)continue;
       // A short veil crease along each real transformed corner, never
       // long uniform glowing clamps across an entire large facade piece.
       // Static seed bends and interrupted tips signal stillness.
       const length=clamp(.19+.15*mass,.22,.59)*(.71+.28*rand(hash+j*13));
       tmp.copy(a).lerp(end,Math.min(.90,length/span));
       const bend=.024+.030*mass;
       veins.thread(a,tmp,w,frozenSheen,alpha*(.30+.12*rand(hash+j*7)),hash+j*11,bend*.82,0,4,1,0,true);
       smoke.thread(a,tmp,w*2.8,frozenVeil,alpha*.50,hash+17+j*13,bend*.86,0,4,1);
     }
   }
   // Stationary fine debris/dust: generated at stable ID-relative positions,
   // remains static in both world and body coordinates while actually paused.
   for(let j=0;j<9;j++){
     const phi=j*2.399+hash*.13,r=1.20+.43*rand(j+hash);
     shape(a,obj,Math.cos(phi)*r,(-1+2*rand(j*4+hash))*1.27,Math.sin(phi)*r);
     const grain=.009+.006*rand(j+hash)+.002*Math.min(1.4,mass);
     b.copy(a).add(v(.012+.014*rand(j+hash),.014+.013*rand(j+hash+3),.010));
     veins.thread(a,b,grain,j%3===0?pale:frozenSheen,alpha*(.38+.22*rand(j+hash+7)),hash,0,0,1,0);dustCount++;
   }
 }
 function boundary(at:V,r:number,alpha:number,preview=false){
   // Broken, rigid arcs and geometric axis marks establish the bounded
   // volume without an opaque sphere or a Sorcerous-Barrier copy.
   for(let ring=0;ring<3;ring++){
    for(let j=0;j<48;j++){
     if(preview?(j+ring*5)%12>2:(j+ring*7)%11>6)continue;
     const t1=tau*j/48,t2=tau*(j+1)/48;
     const put=(out:V,ph:number)=>{if(ring===0)out.set(r*Math.cos(ph),r*Math.sin(ph),0);else if(ring===1)out.set(0,r*Math.sin(ph),r*Math.cos(ph));else out.set(r*Math.cos(ph),0,r*Math.sin(ph));out.add(at)};
     put(a,t1);put(b,t2);if(Math.min(a.y,b.y)<.045)continue;
     if(preview){
       // Exact pre-existing player-facing prospective reach/aim readout.
       veins.thread(a,b,.022,previewInk,alpha*(ring===2?.32:.46),ring,0,0,2,0);previewArcs++;
     }else{
       // The held field uses subdued short soft-ended contour traces
       // instead of a continuous bright wireframe over source geometry.
       c.copy(a);const trim=.10+.11*rand(ring*113+j*7);
       a.lerp(b,trim);b.lerp(c,trim);
       veins.thread(a,b,.014,frozenSheen,alpha*(ring===2?.26:.37)*(.68+.32*rand(ring*43+j)),ring,0,0,2,1);arcs++;
       if(j%8===0){c.copy(a).lerp(at,.025);veins.thread(a,c,.014,ice,alpha*.28,ring,0,0,2,1)}
     }
    }
   }
 }
 function aimPreview(p:StasisAimPreview){
   if(p.point.length!==3||!p.point.every(Number.isFinite)||p.radius!==STASIS_FIELD_RADIUS)return;
   center.fromArray(p.point);previewVisible=true;
   // Sparse depth-tested preview marks the nominal sphere before the cast.
   // No particles or object highlights until gameplay actually locks them.
   boundary(center,p.radius,.66,true);
   for(const ax of [v(1,0,0),up,v(0,0,1)])for(const sign of [-1,1]){
     a.copy(center).addScaledVector(ax,.14*sign);b.copy(center).addScaledVector(ax,.34*sign);
     veins.thread(a,b,.019,previewInk,.80,0,0,0,1,0);
   }
 }
 function clear(){
   clock=0;priorBind=false;releaseAge=9;bindCount=stasisCount=actorLocks=projectileLocks=tetherCount=dustCount=arcs=releasedCount=0;fieldVisible=previewVisible=false;previewArcs=0;
   smoke.clear();veins.clear();smoke.flush();veins.flush();
 }
 function update(dt:number,s:FieldAction|null,h:Hands|null,f:SceneFrame|undefined){
   dt=clamp(dt,0,.12);clock+=dt;smoke.clear();veins.clear();
   bindCount=stasisCount=actorLocks=projectileLocks=tetherCount=dustCount=arcs=releasedCount=0;fieldVisible=previewVisible=false;previewArcs=0;
   const bind=!!(s?.active&&s.selected===3&&h&&f&&s.target),stasis=!!(s?.active&&s.selected===6&&s.target&&f);
   if(priorBind&&!bind)releaseAge=0;else releaseAge+=dt;priorBind=bind;
   if(bind&&h&&f&&s?.target){
     const actual=f.bodies.filter(p=>p.mode==='bind'||p.mode===undefined);
     if(f.restraint?.kind==='bind'){actorBody.position.copy(f.restraint.base).addScaledVector(up,1.18);actual.push(actorBody)}
     bindCount=actual.length;fieldVisible=bindCount>0;
     // Pick a stable subset of large, separated real pieces for major tethers,
     // retain organic wraps on all active IDs. Weight controls tether thickness.
     const bySize=[...actual].sort((a,b)=>size(b)-size(a)||String(a.id).localeCompare(String(b.id)));
     const representatives:FieldBodyVisual[]=[];
     for(const obj of bySize){
       if(representatives.length>=6)break;
       if(representatives.length<2||representatives.every(x=>obj.position.distanceTo(x.position)>.28))representatives.push(obj)
     }
     const load=s.load??Math.min(45,actual.reduce((m,p)=>m+size(p),0));
     for(const [i,obj] of representatives.entries())tether(i%2?h.left:h.right,obj,i,1,load);
     for(const [i,obj] of actual.slice(0,33).entries()){
       wrap(obj,i,.85);
     }
     // Intent before contact: only quiet narrow wrist knots; no fake debris,
     // no full beam toward an empty field. h hands already carry real pose.
     if(!bindCount){
       for(const hand of [h.left,h.right]){
         a.copy(hand);b.copy(hand).addScaledVector(up,.11+.04*s.progress);
         smoke.thread(a,b,.058,dark,.30,clock,0,0,4);veins.thread(a,b,.018,jade,.35,clock,0,0,4)
       }
     }
   }
   if(!bind&&releaseAge<.26&&h&&f){
     const actual=f.bodies.filter(p=>p.mode==='outgoing');
     if(actual.length){const alpha=(1-releaseAge/.26)**1.4;releasedCount=actual.length;
       for(const [i,obj] of actual.slice(0,30).entries()){wrap(obj,i,.64*alpha,true);if(i<5)tether(i%2?h.left:h.right,obj,i,alpha,0,true)}
     }
   }
   if(s?.selected===6&&!s.active&&s.stasisPreview)aimPreview(s.stasisPreview);
   if(stasis&&f&&s?.target){
     center.fromArray(s.target);fieldVisible=true;boundary(center,STASIS_FIELD_RADIUS,.61);
     const bodies=f.bodies.filter(p=>p.mode==='stasis'||p.mode===undefined);stasisCount=bodies.length;
     for(const [i,obj] of bodies.slice(0,32).entries())lock(obj,i,.91);
     if(f.frozenMachine){actorFrozen.position.copy(f.frozenMachine).addScaledVector(up,1.18);lock(actorFrozen,33,.98);actorLocks++}
     for(const projectile of f.shots.filter(p=>p.stasisHeld).slice(0,12)){
       projectileBody.position.copy(projectile.pos);lock(projectileBody,34+projectileLocks,.98);projectileLocks++;
       // The actual stopped shot has a short fixed core instead of an
       // advancing trail/moving ignition. Not a spawned collision actor.
       a.copy(projectile.pos).addScaledVector(up,-.052);b.copy(projectile.pos).addScaledVector(up,.052);
       veins.thread(a,b,.085,projectile.owner==='enemy'?new T.Color(.50,.73,1):hot,.82,0,0,0,3,0);
     }
   }
   smoke.flush();veins.flush();
 }
 return {update,reset:clear,stats:()=>({bindBodies:bindCount,bindTethers:tetherCount,bindReleaseBodies:releasedCount,stasisBodiesVisual:stasisCount,stasisActorLocks:actorLocks,stasisProjectileLocks:projectileLocks,stasisStationaryDust:dustCount,stasisBoundarySegments:arcs,stasisPreviewVisible:previewVisible,stasisPreviewSegments:previewArcs,stasisPreviewRadius:previewVisible?STASIS_FIELD_RADIUS:0,manipulationVisible:fieldVisible,manipulationTriangles:smoke.triangles()+veins.triangles()}),
   dispose(){smoke.dispose();veins.dispose();root.removeFromParent()}};
}
