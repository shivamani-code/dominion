import * as T from 'three';
import type {WorldCue} from './world-presentation';

type V=T.Vector3;
export type MachineCircuitSockets={footL:V;footR:V;kneeL:V;kneeR:V;hips:V;chest:V;armL:V;armR:V;optic:V};
type Frame={feet:V;forward:V;machine?:V;rise?:number;machineSockets?:MachineCircuitSockets;armor?:V;armorRecallStatus?:string;docking?:boolean;detached?:boolean};
type Hands={left:V;right:V};
type Action={selected:number;active:boolean;progress:number};
const smooth=(n:number,a=0,b=1)=>T.MathUtils.smoothstep(n,a,b),sat=(n:number)=>T.MathUtils.clamp(n,0,1);
const noise=(i:number)=>{const n=Math.sin(i*12.9898+78.233)*43758.5453;return n-Math.floor(n)};
const up=new T.Vector3(0,1,0),emerald=new T.Color(0x27db74),mint=new T.Color(0xb3ffd0),dark=new T.Color(0x153b30),jade=new T.Color(0x148c5e),amber=new T.Color(0xe3b173);

/** Progress is real Sentinel awaken state, never presentation time. */
export function circuitStage(rise:number){
 const r=sat(rise);
 return {ground:1-smooth(r,.62,1),legs:smooth(r,.08,.34),torso:smooth(r,.29,.66),
   arms:smooth(r,.47,.78),optic:smooth(r,.72,.93)};
}
/** A real instantaneous radial impulse has no delayed damage mechanism.
 * Show the outward front reaching its actual radius in a short expanding sweep,
 * then the three-dimensional compressed edge rolls and dissipates. */
export function pressureStage(age:number,radius:number){
 const a=Math.max(0,age),r=Math.max(0,radius),u=sat(a/(r>7?.30:.032)),front=r*(.12+.88*(1-(1-u)**3));
 const life=sat(a/.52);
 return {front,life,alpha:(1-life)**1.45,roll:.38+.23*Math.sin(Math.PI*life),width:.26+.42*life};
}

function radialTexture(){
 const n=48,data=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const dx=(x+.5)/n*2-1,dy=(y+.5)/n*2-1,d=Math.hypot(dx,dy),a=Math.exp(-d*d*6)*sat((1-d)*3.2);
   const i=(y*n+x)*4;data[i]=data[i+1]=data[i+2]=255;data[i+3]=Math.round(a*255);
 }
 const t=new T.DataTexture(data,n,n,T.RGBAFormat);t.colorSpace=T.SRGBColorSpace;t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true;return t;
}
function pool(parent:T.Group,g:T.BufferGeometry,m:T.Material,n:number,name:string){
 const p=new T.InstancedMesh(g,m,n);p.name=name;p.count=0;p.visible=false;p.frustumCulled=false;p.instanceMatrix.setUsage(T.DynamicDrawUsage);
 parent.add(p);return p;
}
/** A nonuniform, two-sided cross-section envelope; ring surface has no
 * solid tape edge. Pure function keeps alpha, phase and physical envelope
 * deterministic and directly testable independent of GPU/backend. */
export function pressureSurface(angle:number,cross:number,age:number,bright:boolean){
 const lateral=Math.sin(Math.PI*sat(cross));
 const broad=.50+.25*Math.sin(angle*9-age*17)+.17*Math.cos(angle*17+age*19)+.08*Math.sin(angle*29-age*27);
 const turbulent=.58+.26*Math.sin(angle*21+cross*5-age*39)+.16*Math.cos(angle*47-cross*8+age*24);
 const patch=smooth(broad*.75+turbulent*.25,.17,.81);
 const alpha=lateral**(bright?2.5:1.7)*patch*(bright?.8:.53);
 const ripple=(.055*Math.sin(angle*13-age*14)+.035*Math.sin(angle*27+age*22))*lateral;
 const loft=.66+.37*smooth(broad,.14,.84)+.13*Math.sin(angle*18+age*26);
 const glow=smooth(turbulent*.55+broad*.45,.20,.92);
 return {alpha,ripple,loft,glow};
}
function makeFront(parent:T.Group,bright:boolean){
 const segments=128,rows=bright?8:12;
 const verts=new Float32Array((segments+1)*(rows+1)*3),colors=new Float32Array((segments+1)*(rows+1)*4),ix:number[]=[];
 for(let i=0;i<segments;i++)for(let j=0;j<rows;j++){const a=i*(rows+1)+j,b=a+rows+1;ix.push(a,b,a+1,a+1,b,b+1)}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(verts,3).setUsage(T.DynamicDrawUsage));
 // Standard Three/WebGL and WebGPU MeshBasicNodeMaterial both multiply
 // diffuse RGBA by vertexColor(). Alpha provides true feathered edges.
 g.setAttribute('color',new T.BufferAttribute(colors,4).setUsage(T.DynamicDrawUsage));g.setIndex(ix);
 const m=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false,
   blending:bright?T.AdditiveBlending:T.NormalBlending,opacity:0});
 const mesh=new T.Mesh(g,m);mesh.name=bright?'Radial pressure broken ionized crest':'Radial pressure turbulent dense vapor';
 mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=bright?7:5;parent.add(mesh);
 const c=new T.Color(),base=new T.Color(bright?0x176c44:0x081f17),core=new T.Color(bright?0xafffc7:0x3da46c);
 function update(point:V,age:number,radius:number){
   const s=pressureStage(age,radius);mesh.visible=s.alpha>.005&&radius>.05;mesh.position.copy(point);mesh.position.y+=.008;
   m.opacity=s.alpha*(bright?.88:.82);
   for(let i=0;i<=segments;i++){
     const a=2*Math.PI*i/segments;
     for(let j=0;j<=rows;j++){
       const u=j/rows,k=(i*(rows+1)+j)*3,ci=(i*(rows+1)+j)*4;
       // A low, open rolling lip of dense black-green vapor, with a much
       // thinner and discontinuous interior crest. Natural radial noise
       // varies opacity and height, never the authorized maximum radius.
       const cross=bright?(.45+.38*u):u,curve=Math.sin(Math.PI*cross);
       const p=pressureSurface(a,u,age,bright);
       const r=Math.max(.02,Math.min(s.front,s.front-(1-cross)*s.width+p.ripple*curve));
       const height=s.roll*p.loft*curve**1.7*(bright?1.04:1);
       verts[k]=Math.cos(a)*r;verts[k+1]=height;verts[k+2]=Math.sin(a)*r;
       c.copy(base).lerp(core,(bright?.34:.16)+(bright?.55:.44)*p.glow);
       colors[ci]=c.r;colors[ci+1]=c.g;colors[ci+2]=c.b;colors[ci+3]=p.alpha;
     }
   }
   g.attributes.position.needsUpdate=true;g.attributes.color.needsUpdate=true;
   return s;
 }
 return {update,hide(){mesh.visible=false;m.opacity=0},dispose(){mesh.removeFromParent();g.dispose();m.dispose()}};
}

/** Three original technical/pressure visual families. World cues authorize
 * release/contact; actual socket/armor transforms authorize moving effects.
 * This module only observes gameplay, and cannot move or damage anything. */
export function createTechnicalPowerVisual(parent:T.Object3D){
 const group=new T.Group();group.name='Authored technical power presentations';parent.add(group);
 const barG=new T.BoxGeometry(1,1,1),barM=new T.MeshBasicMaterial({color:0xffffff,vertexColors:false,transparent:true,opacity:.89,depthWrite:false,toneMapped:false});
 const bars=pool(group,barG,barM,180,'Machine circuit and physical plate trail');
 const glowTex=radialTexture(),glowG=new T.PlaneGeometry(1,1),glowM=new T.MeshBasicMaterial({map:glowTex,transparent:true,depthWrite:false,
   blending:T.AdditiveBlending,toneMapped:false,opacity:.66});
 const mistM=new T.MeshBasicMaterial({map:glowTex,transparent:true,depthWrite:false,opacity:.27});
 const glows=pool(group,glowG,glowM,48,'Socket current packets and compact charge');
 const mist=pool(group,glowG,mistM,32,'Pressure-front localized dusty air');
 const outer=makeFront(group,false),crest=makeFront(group,true);
 const q=new T.Quaternion(),d=new T.Vector3(),p=new T.Vector3(),size=new T.Vector3(),mat=new T.Matrix4(),col=new T.Color();
 let bi=0,gi=0,mi=0,clock=0,machineSockets=0,wave: {point:V;radius:number;affected:number;age:number}|null=null;
 let command:{point:V;direction?:V;age:number}|null=null,dock:{point:V;age:number}|null=null;
 const trail:{p:V;age:number}[]=[];
 let lastP:V|null=null,acc=0,currentStage=circuitStage(0),waveCount=0,waveRadius=0,peakFront=0,machineCueCount=0,dockCount=0,recallLocator=false,recallWaiting=false;
 function segment(a:V,b:V,w:number,h:number,color:T.Color,strength=1){
   if(bi>=bars.instanceMatrix.count||strength<.012)return;
   d.copy(b).sub(a);const len=d.length();if(len<.004)return;
   q.setFromUnitVectors(up,d.multiplyScalar(1/len));p.copy(a).lerp(b,.5);size.set(w,len,h);mat.compose(p,q,size);
   bars.setMatrixAt(bi,mat);bars.setColorAt(bi,col.copy(color).multiplyScalar(strength));bi++;
 }
 function sprite(kind:'light'|'dust',point:V,w:number,color:T.Color,alpha:number,camera:T.Camera){
   const m=kind==='light'?glows:mist,i=kind==='light'?gi:mi;
   if(i>=m.instanceMatrix.count||alpha<.008)return;
   size.set(w,w,1);mat.compose(point,camera.quaternion,size);m.setMatrixAt(i,mat);m.setColorAt(i,col.copy(color).multiplyScalar(alpha));
   if(kind==='light')gi++;else mi++;
 }
 const point=(center:V,r:number,a:number,y=.02)=>center.clone().add(new T.Vector3(Math.cos(a)*r,y,Math.sin(a)*r));
 function groundCircuit(center:V,r:number,power:number,turn=0){
   // Precision etched polygonal routes, with distinct branches/landing pads
   // and packets travelling toward the real machine, not random lightning.
   for(let i=0;i<12;i++){
     const a=i*Math.PI/6+turn,b=a+Math.PI/9,c=point(center,r,a),e=point(center,r,b);
     segment(c,e,.037,.028,dark,power);
     segment(c,e,.018,.018,emerald,power*(.5+.5*Math.sin(clock*7-i*.64)**2));
     if(i%2===0){const inner=point(center,r*.58,a),pad=point(center,r*.34,a);
       segment(c,inner,.043,.035,jade,power);segment(inner,pad,.025,.022,mint,power*.60);
       const tangent=new T.Vector3(-Math.sin(a),0,Math.cos(a)).multiplyScalar(.095);
       segment(inner.clone().sub(tangent),inner.clone().add(tangent),.076,.035,emerald,power);
     }
   }
 }
 function machineCurrent(f:Frame,camera:T.Camera){
   if(!f.machine)return;
   const base=f.machine,current=f.rise??0;
   currentStage=circuitStage(current);const stage=currentStage,s=f.machineSockets;
   groundCircuit(base,1.46-.32*current,stage.ground*.96);
   if(!s)return;
   const links:[V,V,number][]=[
     [point(base,.72,Math.PI),s.footL,stage.legs],[point(base,.72,0),s.footR,stage.legs],
     [s.footL,s.kneeL,stage.legs],[s.footR,s.kneeR,stage.legs],
     [s.kneeL,s.hips,stage.torso],[s.kneeR,s.hips,stage.torso],
     [s.hips,s.chest,stage.torso],[s.chest,s.armL,stage.arms],[s.chest,s.armR,stage.arms],
     [s.chest,s.optic,stage.optic],
   ];
   for(const [i,[a,b,k]] of links.entries()){
     if(k<.02)continue;machineSockets++;
     const phase=(clock*2.6+i*.17)%1;
     // A small opaque outer track and stronger short moving core follows
     // real rig joints. The current never replaces the imported chassis.
     segment(a,b,.049,.045,dark,k*.85);
     segment(a.clone().lerp(b,Math.max(0,phase-.23)),a.clone().lerp(b,phase),
       .024,.024,emerald,k);
     sprite('light',a.clone().lerp(b,phase),.22,mint,k*.7,camera);
   }
   sprite('light',s.optic,.28,mint,stage.optic,camera);
 }
 function recallCurrent(dt:number,f:Frame,action:Action|null,h:Hands|null,camera:T.Camera){
   recallWaiting=f.armorRecallStatus==='waiting';
   if(f.docking&&f.armor&&!recallWaiting){
     if(!lastP||f.armor.distanceTo(lastP)>.035||acc>.038){trail.push({p:f.armor.clone(),age:0});lastP=f.armor.clone();acc=0}
   }else{lastP=null;acc=0}
   acc+=dt;
   for(const t of trail)t.age+=dt;
   while(trail.length&&(trail[0].age>.29||trail.length>12))trail.shift();
   for(let i=1;i<trail.length;i++){
     const a=trail[i-1],b=trail[i],k=sat(1-a.age/.29);
     // A dark narrow wake with an asymmetric ionized filament exposes
     // the moving source plate instead of replacing it with a green orb.
     segment(a.p,b.p,.043*k+.008,.032*k+.008,dark,k*.8);
     segment(a.p,b.p,.009+.014*k,.010+.012*k,mint,k);
     if(i%2===0){const side=b.p.clone();side.x+=.07*Math.sin(i*2.2+clock*15)*k;side.y+=.045*Math.cos(i*2.6+clock*15)*k;sprite('light',side,.065+.10*k,emerald,k*.44,camera)}
   }
   if(f.armor&&f.detached&&(f.docking||action?.selected===10)){
     // Subtle locator glints straddle the actual fragment silhouette; the
     // source material stays the brightest solid object, not a bloom ball.
     recallLocator=true;const interrupted=recallWaiting||f.armorRecallStatus==='path-blocked'||f.armorRecallStatus==='out-of-range'||f.armorRecallStatus==='timed-out';
     const tint=interrupted?amber:mint,phase=clock*(interrupted?3.5:9);
     // Persistent but local, depth-tested locator on the real detached source
     // when slot 0 is selected; no line through walls or fake returning trail.
     const idle=!f.docking&&!action?.active,alpha=idle?.30:.42;
     for(let i=0;i<2;i++){const a=phase+i*Math.PI,at=f.armor.clone().add(new T.Vector3(.12*Math.cos(a),.062+.068*Math.sin(a),.12*Math.sin(a)));sprite('light',at,.10,tint,alpha,camera)}
     sprite('light',f.armor,.18,interrupted?amber:emerald,idle?.24:.35,camera);
     // Before physical recall begins, a confined signal on the known
     // plate and hand (never an imaginary tether through buildings).
     if(!f.docking&&h&&action?.active)sprite('light',h.left,.16,jade,.45,camera);
   }
 }
 function cue(e:WorldCue){
   if(e.slot===11&&e.kind==='release'){
     wave={point:e.point.clone(),radius:T.MathUtils.clamp(e.radius??3.3,0,20),affected:e.affected??0,age:0};
     waveCount++;waveRadius=wave.radius;peakFront=0;return true;
   }
   if(e.slot===7&&e.kind==='command'){
     command={point:e.point.clone(),direction:e.direction?.clone(),age:0};machineCueCount++;return true;
   }
   if(e.slot===10&&e.kind==='impact'){dock={point:e.point.clone(),age:0};dockCount++;return true;}
   if(e.slot===10&&e.kind==='release')return true;
   return false;
 }
 function update(dt:number,f:Frame|undefined,h:Hands|null,s:Action|null,camera:T.Camera){
   dt=T.MathUtils.clamp(dt,0,.12);clock+=dt;bi=gi=mi=machineSockets=0;currentStage=circuitStage(0);recallLocator=recallWaiting=false;
   if(f){
     machineCurrent(f,camera);recallCurrent(dt,f,s,h,camera);
     if(s?.selected===7&&s.active&&h){
       // A small technical control light, distinct from attack plasma.
       const ch=f.feet.clone().add(new T.Vector3(0,1.32,0));
       const a=h.left.clone().lerp(ch,.24),b=h.left.clone().lerp(ch,.48);
       segment(a,b,.024,.018,jade,.78);sprite('light',h.left,.15,mint,.58,camera);
     }
     if(s?.selected===11&&s.active&&h){
       // Body-centered compression. Two short asymmetrical arcs contract
       // inward along the actual hands towards the torso before release.
       const chest=f.feet.clone().add(new T.Vector3(0,1.18,0)),charge=sat(s.progress);
       for(const [i,hand] of [h.left,h.right].entries()){
         const mid=hand.clone().lerp(chest,.45).add(new T.Vector3(0,.09+.04*i,0));
         segment(hand,mid,.045,.032,dark,.9);segment(mid,chest,.025,.022,jade,.4+.5*charge);
         sprite('light',mid,.16+.14*charge,mint,.52,camera);
       }
       sprite('light',chest,.24+.24*charge,emerald,.55,camera);
     }
   }else{trail.length=0;lastP=null}
   if(command){
     command.age+=dt;
     if(command.age>.56)command=null;
     else{
       // Accepted command target, not a fake explosion or ground stamp in
       // midair. Small bracket facing the command's actual approach ray.
       const k=1-command.age/.56,r=.20+.16*(1-k),axis=(command.direction??up).clone().normalize();
       const side=new T.Vector3().crossVectors(axis,up);
       if(side.lengthSq()<.01)side.set(1,0,0);else side.normalize();
       const vertical=new T.Vector3().crossVectors(side,axis).normalize(),p=command.point;
       for(const u of [-1,1])for(const v of [-1,1]){
         const corner=p.clone().addScaledVector(side,u*r).addScaledVector(vertical,v*r);
         segment(corner,corner.clone().addScaledVector(side,-u*r*.48),.025,.025,emerald,k);
         segment(corner,corner.clone().addScaledVector(vertical,-v*r*.48),.025,.025,mint,k*.82);
       }
       sprite('light',command.point,.20,emerald,k*.48,camera);
     }
   }
   if(dock){
     dock.age+=dt;
     if(dock.age>.24)dock=null;
     else{const k=1-dock.age/.24;sprite('light',dock.point,.12+.16*k,mint,k,camera);}
   }
   if(wave){
     wave.age+=dt;
     if(wave.age>.52){wave=null;outer.hide();crest.hide()}
     else{
       const e=wave,st=outer.update(e.point,e.age,e.radius);crest.update(e.point,e.age,e.radius);
       peakFront=Math.max(peakFront,st.front);
       sprite('light',e.point.clone().add(new T.Vector3(0,.32,0)),.55*(1-st.life)+.14,mint,st.alpha*.75,camera);
       // Dust only where a real radial event affected an actual actor/body;
       // these are short nonphysical air wisps, never presented as rubble.
       const count=e.affected>0?28:16;
       const smokeColor=new T.Color(0x32423b);
       for(let i=0;i<count;i++){
         const angle=i*2.3999632,rad=st.front*(.82+.15*noise(i)),w=.36+.42*st.life;
         const at=point(e.point,rad,angle,.03+.38*noise(i+7)*(1-st.life));
         if(e.affected>0)sprite('dust',at,w,smokeColor,st.alpha*(.26+.34*noise(i+19)),camera);
         if(i%2===0)sprite('light',at,.085+.09*(1-st.life),mint,st.alpha*(.19+.35*noise(i+13)),camera);
       }
     }
   }else{outer.hide();crest.hide()}
   for(const [m,n] of [[bars,bi],[glows,gi],[mist,mi]] as const){m.count=n;m.visible=n>0;if(n){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true}}
 }
 return {cue,update,stats:()=>({technical:{
   circuit:currentStage,machineSockets,machineCueCount,dockCount,recallTrail:trail.length,recallLocator,recallWaiting,radialActive:!!wave,
   radialCount:waveCount,radialRadius:waveRadius,radialPeakFront:peakFront,radialAffected:wave?.affected??0,
   bars:bi,glows:gi,dust:mi}}),
   reset(){wave=command=dock=null;trail.length=0;lastP=null;clock=acc=waveCount=waveRadius=peakFront=machineCueCount=dockCount=0;update(0,undefined,null,null,new T.Camera())},
   dispose(){group.removeFromParent();outer.dispose();crest.dispose();barG.dispose();barM.dispose();glowG.dispose();glowTex.dispose();glowM.dispose();mistM.dispose()}};
}
