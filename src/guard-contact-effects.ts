import * as T from 'three';
type V=T.Vector3;
export type GuardGroundRay=(origin:V,direction:V,distance:number)=>number|undefined;
type Anchor={point:V;normal:V;drift:V};
export type GuardGroundContact={anchors:Anchor[];gap:number;strength:number};
export type BarrierContactPose={feet:V;view:V;ground?:GuardGroundContact};
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),up=v(0,1,0),down=v(0,-1,0);
const clamp=T.MathUtils.clamp;
const finite=(q:V)=>Number.isFinite(q.x+q.y+q.z);
const seed=(i:number)=>{const n=Math.sin(i*12.9898+19.61)*43758.5453;return n-Math.floor(n)};

/** Read-only, finite pressure footprint. Only a real barrier interception
 * calls this with an actual resolved contact. Every anchor is sampled on the
 * existing navigation collision. Unsupported air/ledges never fabricate
 * a ground plane or put particles through an abrupt ledge. No world mutation. */
export function sampleGuardGround(point:V,pose:BarrierContactPose,ray:GuardGroundRay):GuardGroundContact|undefined{
 if(!finite(point)||!finite(pose.feet)||!finite(pose.view))return;
 const limit=1.88,origin=v();
 const at=(dx:number,dz:number)=>{
   origin.copy(point).add(v(dx,.035,dz));let d:number|undefined;try{d=ray(origin,down,limit);}catch{return;}
   if(d===undefined||!Number.isFinite(d)||d<0||d>limit)return;
   return origin.clone().addScaledVector(down,d);
 };
 const center=at(0,0);if(!center)return;
 const gap=point.y-center.y;if(gap<-.035||gap>1.78||center.y>pose.feet.y+.35)return;
 const pad=.16,x1=at(pad,0),x0=at(-pad,0),z1=at(0,pad),z0=at(0,-pad);
 if(!x1||!x0||!z1||!z0||[x1,x0,z1,z0].some(a=>Math.abs(a.y-center.y)>.14))return;
 const normal=v(-(x1.y-x0.y)/(2*pad),1,-(z1.y-z0.y)/(2*pad)).normalize();
 if(normal.y<.81)return;
 const front=point.clone().sub(pose.feet);front.y=0;
 if(front.lengthSq()<.05){front.copy(pose.view);front.y=0;}
 if(front.lengthSq()<1e-5)return;front.normalize();
 const side=v().crossVectors(up,front).normalize();
 const anchors:Anchor[]=[];
 const add=(p:V,dir:V)=>{
   const drift=dir.clone().addScaledVector(normal,-dir.dot(normal));if(drift.lengthSq()<1e-6)return;
   anchors.push({point:p.clone(),normal:normal.clone(),drift:drift.normalize()});
 };
 add(center,front);
 for(let i=0;i<6;i++){
   const ph=(i-2.5)*.69,r=.21+.25*seed(i+8),dir=front.clone().multiplyScalar(Math.cos(ph)).addScaledVector(side,Math.sin(ph));
   const sample=at(r*dir.x,r*dir.z);
   if(!sample)continue;
   const local=sample.clone().sub(center);
   if(Math.abs(local.dot(normal))>.095||Math.abs(sample.y-center.y)>.22)continue;
   add(sample,dir);
 }
 // A real central surface plus one neighboring patch, not an invented plane.
 if(anchors.length<2)return;
 return {anchors,gap:Math.max(0,gap),strength:clamp(1-Math.max(0,gap-.32)*.44,.31,1)};
}

function gritTexture(){
 const n=64,rgba=new Uint8Array(n*n*4);
 const noise=(x:number,y:number,k:number)=>{
  const i=Math.floor(x),j=Math.floor(y),u=x-i,w=y-j,a=u*u*(3-2*u),b=w*w*(3-2*w);
  const h=(p:number,q:number)=>seed(p*37+q*101+k*29);
  return (1-b)*((1-a)*h(i,j)+a*h(i+1,j))+b*((1-a)*h(i,j+1)+a*h(i+1,j+1));
 };
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const u=(x+.5)/n*2-1,w=(y+.5)/n*2-1,
     grain=.60*noise(u*3,w*3,7)+.27*noise(u*8,w*8,8)+.13*noise(u*19,w*19,9),
     r=Math.hypot(u*.97,w*1.14),edge=clamp((.91+.15*(grain-.5)-r)*2.45,0,1),
     opacity=edge*edge*clamp(.38+.9*grain,0,1),i=(y*n+x)*4;
   rgba[i]=Math.round(181+51*grain);rgba[i+1]=Math.round(176+50*grain);rgba[i+2]=Math.round(165+49*grain);rgba[i+3]=Math.round(255*opacity);
 }
 const map=new T.DataTexture(rgba,n,n,T.RGBAFormat);map.colorSpace=T.SRGBColorSpace;map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;return map;
}
/** Short source-local pressure grit, anchored independently of the caster.
 * World-space depth-tested quads; no damage, collider, particle substitute
 * for road fragments or shadow caster. Max 21 quads, only while a true hit
 * had nearby actual support. Neutral street-dust, existing light does spill. */
export function createGuardGroundDust(parent:T.Group){
 const capacity=21,g=new T.BufferGeometry(),p=new T.BufferAttribute(new Float32Array(capacity*12),3).setUsage(T.DynamicDrawUsage),
   c=new T.BufferAttribute(new Float32Array(capacity*16),4).setUsage(T.DynamicDrawUsage),
   uv=new T.BufferAttribute(new Float32Array(capacity*8),2);
 const indices:number[]=[];
 for(let i=0;i<capacity;i++){const a=i*4;indices.push(a,a+1,a+2,a+2,a+1,a+3);for(let j=0;j<4;j++)uv.setXY(a+j,j%2,Math.floor(j/2))}
 g.setAttribute('position',p);g.setAttribute('color',c);g.setAttribute('uv',uv);g.setIndex(indices);
 const map=gritTexture(),mat=new T.MeshBasicMaterial({map,vertexColors:true,transparent:true,depthTest:true,depthWrite:false,side:T.DoubleSide});
 mat.forceSinglePass=true;
 const mesh=new T.Mesh(g,mat);mesh.name='Barrier contact: pressure dust on actual sampled support';mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=5;parent.add(mesh);
 const right=v(1,0,0),top=v(0,1,0),center=v(),edge=v(),cross=v();
 let anchors:Anchor[]=[],age=9,gap=0,strength=0,count=0;
 function clear(){anchors=[];age=9;gap=strength=count=0;g.setDrawRange(0,0);mesh.visible=false;}
 function hit(contact:GuardGroundContact|undefined){
   clear();if(!contact||!Number.isFinite(contact.gap+contact.strength)||contact.gap>1.78||contact.gap<0||contact.strength<=0)return;
   anchors=contact.anchors.slice(0,7).filter(a=>finite(a.point)&&finite(a.normal)&&finite(a.drift)&&a.normal.y>.80)
     .map(a=>({point:a.point.clone(),normal:a.normal.clone(),drift:a.drift.clone()}));
   if(anchors.length<2){clear();return;}
   gap=contact.gap;strength=clamp(contact.strength,0,1);age=0;
 }
 function update(dt:number,camera?:T.Camera){
   age+=clamp(dt,0,.12);count=0;
   if(age>.61||!anchors.length){clear();return;}
   if(camera){right.setFromMatrixColumn(camera.matrixWorld,0).normalize();top.setFromMatrixColumn(camera.matrixWorld,1).normalize();}
   for(let i=0;i<anchors.length;i++)for(let j=0;j<3;j++){
     const a=anchors[i],hash=i*23+j*11,n=seed(hash+41),s=seed(hash+62);
     const delay=.012*i+.018*j,lifetime=.29+.18*n,t=(age-delay)/lifetime;if(t<0||t>=1)continue;
     const alpha=Math.min(1,t*8)*Math.pow(1-t,1.7)*strength*(.41+.23*n);
     if(alpha<.005)continue;
     cross.crossVectors(a.normal,a.drift).normalize();
     center.copy(a.point).addScaledVector(a.normal,.040+(j*.022+.13*n)*Math.sin(t*Math.PI*.85))
       .addScaledVector(a.drift,(.11+.38*n)*t).addScaledVector(cross,(s-.5)*.20*t);
     const width=(.085+.093*n)*(1+1.65*t),height=width*(.43+.40*s);
     const k=count++*4;
     for(let jx=0;jx<4;jx++){
       edge.copy(center).addScaledVector(right,(jx%2?1:-1)*width).addScaledVector(top,(jx<2?-1:1)*height);
       // Do not knowingly put the dust quad center below sampled support.
       if(edge.y<a.point.y+.012)edge.y=a.point.y+.012;
       p.setXYZ(k+jx,edge.x,edge.y,edge.z);c.setXYZW(k+jx,.60+.13*n,.58+.12*n,.53+.11*n,alpha);
     }
   }
   g.setDrawRange(0,count*6);mesh.visible=count>0;
   if(count){for(const a of [p,c]){a.clearUpdateRanges();a.addUpdateRange(0,count*4*a.itemSize);a.needsUpdate=true;}}
 }
 return {hit,update,reset:clear,stats:()=>({groundDustInstances:count,groundDustAnchors:anchors.length,groundDustGap:anchors.length?gap:null}),dispose(){clear();parent.remove(mesh);g.dispose();mat.dispose();map.dispose();}};
}
