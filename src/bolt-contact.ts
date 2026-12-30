import * as T from 'three';
export type BoltContactIdentity={kind:'world'|'actor';mode:'beam'|'tap';sourceId?:string;material?:string};
export type ContactProbe=(origin:T.Vector3,direction:T.Vector3,distance:number)=>number|undefined;
type V=T.Vector3;
type Patch={point:V;normal:V;radius:number};
type Mark=Patch&{age:number;life:number;heat:number;angle:number;material:string;lastCheck:number};
type Puff={p:V;v:V;age:number;life:number;size:number;spin:number;material:string};
type Quality='low'|'medium'|'high';
const cap={low:{marks:4,puffs:20},medium:{marks:7,puffs:36},high:{marks:10,puffs:52}};
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),up=v(0,1,0),front=v(0,0,1);
const clamp=(x:number,a=0,b=1)=>T.MathUtils.clamp(x,a,b),finite=(a:V)=>Number.isFinite(a.x+a.y+a.z);
const rnd=(i:number)=>{const x=Math.sin(i*78.233+12.9898)*43758.5453;return x-Math.floor(x)};
const mats:Record<string,{dust:number;density:number;mark:boolean}>={
 asphalt:{dust:0x68665d,density:.94,mark:true},concrete:{dust:0xaca395,density:1,mark:true},soil:{dust:0x8b725a,density:.90,mark:true},
 wood:{dust:0x8b785c,density:.66,mark:false},foliage:{dust:0x7f8770,density:.58,mark:false},grass:{dust:0x8b9275,density:.52,mark:false},
 metal:{dust:0x8d8e88,density:.24,mark:true},glass:{dust:0xa4b8b7,density:.24,mark:false},unknown:{dust:0x959080,density:.65,mark:true}
};
const material=(m?:string)=>m&&mats[m]?m:'unknown';
function tangent(n:V){return v().crossVectors(n,Math.abs(n.y)>.88?v(1,0,0):up).normalize()}
function query(p:V,dir:V,probe:ContactProbe,back:number,travel:number){
 const a=p.clone().addScaledVector(dir,-back),hit=probe(a,dir,travel);
 return hit!==undefined&&Number.isFinite(hit)&&hit>=.001&&hit<=travel?a.addScaledVector(dir,hit):undefined;
}
/** Fit the actual current collision surface, not the camera-facing ray or an
 * assumed floor. Mark size is validated on the real local patch, including
 * four edges; porous, jagged and missing surfaces deliberately get no decal. */
export function fitContactPatch(point:V,incoming:V,probe:ContactProbe,radius=.34):Patch|undefined{
 if(!finite(point)||!finite(incoming)||incoming.lengthSq()<1e-6)return;
 const dir=incoming.clone().normalize(),center=query(point,dir,probe,.28,.64);
 if(!center||center.distanceTo(point)>.043)return;
 const a=tangent(dir),b=v().crossVectors(dir,a).normalize(),p=(t:V,s:number)=>query(point.clone().addScaledVector(t,s*.10),dir,probe,.28,.64);
 const x=p(a,1),y=p(a,-1),z=p(b,1),w=p(b,-1);if(!x||!y||!z||!w)return;
 const normal=v().crossVectors(x.clone().sub(y),z.clone().sub(w)).normalize();
 if(normal.dot(dir)>0)normal.negate();
 if(normal.lengthSq()<.9||-normal.dot(dir)<.24)return;
 for(const q of [x,y,z,w])if(Math.abs(q.clone().sub(center).dot(normal))>.021)return;
 const t=tangent(normal),s=v().crossVectors(normal,t),toward=normal.clone().negate();
 for(const r of [clamp(radius,.13,.44),.14]){
   let valid=true;
   // Check diagonal corners outside the stamp's alpha footprint (square
   // card), so an edge or hole cannot become a floating dark quadrilateral.
   for(const i of [-1,1])for(const j of [-1,1]){
     const q=center.clone().addScaledVector(t,i*r*.78).addScaledVector(s,j*r*.78);
     const hit=query(q,toward,probe,.09,.19);
     if(!hit||hit.distanceTo(q)>.032)valid=false;
   }
   if(valid)return {point:center,normal,radius:r};
 }
}
export function patchStillSupported(p:Patch,probe:ContactProbe){
 const hit=query(p.point,p.normal.clone().negate(),probe,.07,.16);
 return !!hit&&hit.distanceTo(p.point)<.035;
}
export function createBoltContactState(probe:ContactProbe){
 let clock=0,serial=1,quality:Quality='medium',actualWorld=0,actorIgnored=0,verified=0,rejected=0,invalidated=0,refreshed=0,dustEmitted=0;
 const marks:Mark[]=[],puffs:Puff[]=[];
 let lastDust=-1,lastPoint=v(999,999,999),lastMaterial='';
 const setQuality=(q:Quality)=>{quality=q;while(marks.length>cap[q].marks)marks.shift();while(puffs.length>cap[q].puffs)puffs.shift();};
 function cue(e:{contact?:BoltContactIdentity;point:V;direction?:V;affected?:number;strength?:number}){
   if(!e.contact||!finite(e.point)||!e.direction||!finite(e.direction)||e.direction.lengthSq()<1e-6)return false;
   if(e.contact.kind!=='world'){actorIgnored++;return false;}
   actualWorld++;
   const m=material(e.contact.material),paint=mats[m],dir=e.direction.clone().normalize(),beam=e.contact.mode==='beam',energy=clamp(e.strength??.8,.2,1);
   const same=marks.find(q=>q.material===m&&q.point.distanceToSquared(e.point)<.21*.21);
   let patch:Patch|undefined;
   // An actual detached source can be moving before the next frame. Keep
   // only its real debris/dust; never place a decal on that lost triangle.
   if((e.affected??0)>0&&same){marks.splice(marks.indexOf(same),1);invalidated++;}
   if(paint.mark&&(e.affected??0)===0){
     if(same&&patchStillSupported(same,probe)){same.age=0;same.heat=1;same.lastCheck=clock;patch=same;refreshed++;}
     else{
       if(same){marks.splice(marks.indexOf(same),1);invalidated++;}
       patch=fitContactPatch(e.point,dir,probe,beam?.34:.40);
       if(patch){if(marks.length>=cap[quality].marks)marks.shift();marks.push({...patch,age:0,life:beam?2.2:2.5,heat:1,angle:0,material:m,lastCheck:clock});verified++;}
       else rejected++;
     }
   }
   // A held cast may impact every 0.155s. A tiny independent non-emissive
   // material cloud appears no faster than its real contact, under a fixed
   // pool and no repeated giant flash or cosmetic rigid bodies.
   if(!beam||clock-lastDust>.19||lastPoint.distanceToSquared(e.point)>.34*.34||m!==lastMaterial){
     lastDust=clock;lastPoint.copy(e.point);lastMaterial=m;
     const n=patch?.normal??dir.clone().negate(),a=tangent(n),b=v().crossVectors(n,a),count=Math.max(1,Math.round((beam?4:7)*paint.density*(quality==='low'?.72:1)));
     for(let j=0;j<count;j++){
       if(puffs.length>=cap[quality].puffs)puffs.shift();
       const id=serial++,angle=rnd(id)*Math.PI*2,r=.035+rnd(id+99)*.12,
         p=e.point.clone().addScaledVector(n,.045).addScaledVector(a,r*Math.cos(angle)).addScaledVector(b,r*Math.sin(angle)),
         velocity=n.clone().multiplyScalar(.24+.60*rnd(id+39)).addScaledVector(a,Math.cos(angle)*(.15+.48*rnd(id+51))).addScaledVector(b,Math.sin(angle)*(.14+.43*rnd(id+7))).addScaledVector(up,.24+.20*rnd(id+8));
       puffs.push({p,v:velocity,age:0,life:.50+.80*rnd(id+77),size:(.16+.17*rnd(id+22))*(.7+.50*energy),spin:(rnd(id+18)-.5)*.7,material:m});dustEmitted++;
     }
   }
   return true;
 }
 function update(dt:number){
   dt=clamp(Number.isFinite(dt)?dt:0,0,.12);clock+=dt;
   for(let i=marks.length-1;i>=0;i--){const q=marks[i];q.age+=dt;q.heat=Math.max(0,q.heat-dt*(q.material==='metal'?2.3:1.65));if(q.age>=q.life){marks.splice(i,1);continue}
      // Actual geometry confirmation is repeated while the temporary mark
      // exists. Removed/deformed/repaired surfaces cannot leave floating ink.
      if(clock-q.lastCheck>.24){q.lastCheck=clock;if(!patchStillSupported(q,probe)){marks.splice(i,1);invalidated++;}}
   }
   for(let i=puffs.length-1;i>=0;i--){const q=puffs[i];q.age+=dt;if(q.age>=q.life){puffs.splice(i,1);continue}
      q.p.addScaledVector(q.v,dt);q.v.multiplyScalar(Math.exp(-dt*1.3));q.v.y+=.13*dt;
   }
 }
 const reset=()=>{clock=actualWorld=actorIgnored=verified=rejected=invalidated=refreshed=dustEmitted=0;marks.length=puffs.length=0;serial=1;lastDust=-1;lastPoint.set(999,999,999);lastMaterial=''};
 function clearNear(point:V,radius:number){if(!finite(point)||!(radius>0))return;const r2=radius*radius;for(let i=marks.length-1;i>=0;i--)if(marks[i].point.distanceToSquared(point)<=r2)marks.splice(i,1);for(let i=puffs.length-1;i>=0;i--)if(puffs[i].p.distanceToSquared(point)<=r2)puffs.splice(i,1);}
 return {cue,update,setQuality,reset,clearNear,marks,puffs,stats:()=>({actualWorld,actorIgnored,verified,rejected,invalidated,refreshed,dustEmitted,marks:marks.length,puffs:puffs.length,cap:{...cap[quality]},materials:[...new Set([...marks,...puffs].map(q=>q.material))]})};
}
function tex(kind:'char'|'heat'|'puff'){
 const size=64,data=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const u=(x+.5)/size*2-1,w=(y+.5)/size*2-1,r=Math.hypot(u*.91,w*1.035),phi=Math.atan2(w,u);
   const rag=.78+.08*Math.sin(phi*8+.7)+.07*Math.cos(phi*13)+.06*Math.sin(u*17+w*15),fine=.56+.21*Math.sin(u*49-w*31)+.15*Math.cos(u*71+w*55);
   const edge=clamp((rag-r)*5),core=clamp(1-r*1.28),i=(y*size+x)*4;
   let R=255,G=255,B=255,A=0;
   if(kind==='char'){R=31+Math.round(41*fine);G=25+Math.round(32*fine);B=19+Math.round(28*fine);A=edge*(.35+.44*core)*clamp(.65+fine*.43);}
   else if(kind==='heat'){R=255;G=150+Math.round(94*core);B=43+Math.round(47*core);A=edge*edge*Math.pow(core,2.4)*clamp(fine*1.4-.20);}
   else{const detail=clamp(.55+.28*Math.sin(u*12+w*18)+.18*Math.cos(u*31-w*12));A=edge*edge*detail*.75;}
   data[i]=R;data[i+1]=G;data[i+2]=B;data[i+3]=Math.round(255*clamp(A));
 }
 const texture=new T.DataTexture(data,size,size,T.RGBAFormat);texture.colorSpace=T.SRGBColorSpace;texture.minFilter=T.LinearFilter;texture.magFilter=T.LinearFilter;texture.needsUpdate=true;return texture;
}
/** Three small bounded batches, no new light/shadow, canvas or render pass. */
export function createBoltContactVisual(group:T.Object3D,quality:Quality,probe:ContactProbe){
 const state=createBoltContactState(probe);state.setQuality(quality);
 const geo=new T.PlaneGeometry(1,1),char=tex('char'),heat=tex('heat'),puff=tex('puff');
 const make=(map:T.Texture,max:number,name:string,blending:T.Blending=T.NormalBlending,opacity=1)=>{
   const m=new T.InstancedMesh(geo,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:T.DoubleSide,blending,opacity}),max);
   m.name=name;m.count=0;m.visible=false;m.frustumCulled=false;m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.renderOrder=blending===T.AdditiveBlending?8:6;group.add(m);return m;
 };
 const ink=make(char,cap.high.marks,'Temporary physical contact patch',T.NormalBlending,.88),
 ember=make(heat,cap.high.marks,'Cooling contact embers',T.AdditiveBlending,.72),
 dust=make(puff,cap.high.puffs,'Contact-only non-emissive dust',T.NormalBlending,.46);
 const matrix=new T.Matrix4(),q=new T.Quaternion(),spin=new T.Quaternion(),p=v(),s=v(),color=new T.Color();
 function sync(m:T.InstancedMesh,n:number){m.count=n;m.visible=n>0;if(n){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}}
 function update(dt:number,camera:T.Camera){
   state.update(dt);let a=0,b=0,c=0;
   for(const mark of state.marks){
     const fade=clamp((mark.life-mark.age)/.47),radius=mark.radius*clamp(.53+.47*fade);
     q.setFromUnitVectors(front,mark.normal);p.copy(mark.point).addScaledVector(mark.normal,.009);s.set(radius*2,radius*2,1);matrix.compose(p,q,s);ink.setMatrixAt(a++,matrix);
     if(mark.heat>.025){p.addScaledVector(mark.normal,.004);s.multiplyScalar(.58+.42*mark.heat);matrix.compose(p,q,s);ember.setMatrixAt(b,matrix);color.setRGB(mark.heat*.7,mark.heat*.48,mark.heat*.21);ember.setColorAt(b++,color);}
   }
   for(const f of state.puffs){
     const t=f.age/f.life,fade=clamp((1-t)*3),size=f.size*(.75+t*1.56)*Math.sqrt(fade);
     q.copy(camera.quaternion).multiply(spin.setFromAxisAngle(front,f.spin*f.age));s.set(size,size*1.1,1);matrix.compose(f.p,q,s);dust.setMatrixAt(c,matrix);
     color.setHex(mats[f.material].dust).multiplyScalar(.80+.20*fade);dust.setColorAt(c++,color);
   }
   sync(ink,a);sync(ember,b);sync(dust,c);
 }
 function reset(){state.reset();sync(ink,0);sync(ember,0);sync(dust,0)}
 return {cue:state.cue,update,reset,clearNear:state.clearNear,setQuality:state.setQuality,stats:()=>({...state.stats(),draws:Number(ink.visible)+Number(ember.visible)+Number(dust.visible),markInstances:ink.count,heatInstances:ember.count,dustInstances:dust.count}),dispose(){reset();for(const m of [ink,ember,dust]){m.removeFromParent();m.dispose();(m.material as T.Material).dispose()}geo.dispose();char.dispose();heat.dispose();puff.dispose()}};
}
