import * as T from 'three';

type V=T.Vector3;
type Shade={pos:V;dir:V;trail:V[];age:number;lane?:number};
type Hold={feet:V;forward:V;progress:number};
type Restraint={kind:'bind'|'surge';base:V;ground:number;age:number};
type VictimCue={point:V;direction?:V;apparitionVictim?:'restrained'|'defeated'};
type Ring=[number,number,number,number,number,number]; // x,y,z, radius-side, radius-depth, density
const up=new T.Vector3(0,1,0),tau=Math.PI*2;
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const clamp=T.MathUtils.clamp,lerp=T.MathUtils.lerp;
const noise=(x:number)=>{const n=Math.sin(x*12.9898+61.4)*43758.5453;return n-Math.floor(n)};
const smooth=(x:number,a:number,b:number)=>T.MathUtils.smoothstep(x,a,b);
const mix=(a:Ring,b:Ring,t:number):Ring=>a.map((x,i)=>lerp(x,b[i],t)) as Ring;

/** Original depth-tested dark spectral cloth/skin and layered smoke atlas.
 * Generated from periodic warped value noise; no source movie pixels or assets. */
function atlas(fog:boolean){
 const N=112, data=new Uint8Array(N*N*4);
 function lattice(x:number,y:number,n:number,seed:number){
  const i=Math.floor(x),j=Math.floor(y),u=x-i,w=y-j,a=u*u*(3-2*u),b=w*w*(3-2*w);
  const h=(u:number,w:number)=>noise(((u%n+n)%n)+n*((w%n+n)%n)+seed*113);
  return (1-b)*((1-a)*h(i,j)+a*h(i+1,j))+b*((1-a)*h(i,j+1)+a*h(i+1,j+1));
 }
 const detail=(u:number,w:number,k:number)=>.56*lattice(u*6,w*6,6,k)+.27*lattice(u*13,w*13,13,k)+.17*lattice(u*31,w*31,31,k);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const u=x/N,h=y/N,wx=u+(detail(u+.2,h,7)-.5)*.27,wy=h+(detail(u,h+.33,9)-.5)*.25;
  const n=detail(wx,wy,13),g=detail(wx+.4,wy-.14,23),o=(y*N+x)*4;
  if(fog){
   const dx=u*2-1,dy=h*2-1,rad=Math.hypot(dx,dy),edge=smooth(1-rad,.045,.48);
   const density=edge*smooth(n,.20,.75)*(.64+.36*g);
   const jade=smooth(n*g,.30,.57);
   data[o]=7+12*jade;data[o+1]=15+34*jade;data[o+2]=19+36*jade;data[o+3]=Math.round(255*density);
  }else{
   // Mostly opaque silhouette at skull/chest/fingers, faint ragged erosion.
   const lit=smooth(n,.29,.76),ridge=smooth(n*g,.23,.61);
   data[o]=Math.round(255*(.55+.33*lit));data[o+1]=Math.round(255*(.57+.37*ridge));
   data[o+2]=Math.round(255*(.60+.38*lit));data[o+3]=Math.round(255*(.82+.18*lit));
  }
 }
 const tex=new T.DataTexture(data,N,N,T.RGBAFormat);tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true;return tex;
}

// One articulated, variable-width vertex batch for torsos, skulls, claw limbs
// and facial landmarks. All sections follow the same actual gameplay anchors;
// no billboard characters, standalone floating orbs or overdraw-heavy lights.
function silhouettes(parent:T.Group){
 const sides=10,max=20000,positions=new T.BufferAttribute(new Float32Array(max*3),3).setUsage(T.DynamicDrawUsage);
 const colors=new T.BufferAttribute(new Float32Array(max*4),4).setUsage(T.DynamicDrawUsage);
 const uvs=new T.BufferAttribute(new Float32Array(max*2),2).setUsage(T.DynamicDrawUsage);
 const index=new T.BufferAttribute(new Uint16Array(max*6),1).setUsage(T.DynamicDrawUsage);
 const g=new T.BufferGeometry();g.setAttribute('position',positions);g.setAttribute('color',colors);g.setAttribute('uv',uvs);g.setIndex(index);
 const tex=atlas(false),mat=new T.MeshBasicMaterial({map:tex,vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide});
 mat.forceSinglePass=true;
 const mesh=new T.Mesh(g,mat);mesh.name='Original anatomical spectral figures';mesh.renderOrder=6;mesh.frustumCulled=false;mesh.visible=false;parent.add(mesh);
 let count=0,nidx=0;
 const tangent=v(),a=v(),b=v(),center=v(),p=v(),previous=v(),next=v(),axis=v();
 function loft(anchor:V,right:V,forward:V,profile:Ring[],scale:number,opacity:number,seed:number,clock:number,tint=0){
  if(opacity<.009||count+profile.length*sides>max)return;
  const base=count;
  const local=(out:V,r:Ring)=>out.copy(anchor).addScaledVector(right,r[0]*scale).addScaledVector(up,r[1]*scale).addScaledVector(forward,r[2]*scale);
  for(let i=0;i<profile.length;i++){
   const r=profile[i];local(center,r);
   local(previous,profile[Math.max(0,i-1)]);local(next,profile[Math.min(profile.length-1,i+1)]);
   tangent.subVectors(next,previous).normalize();
   a.copy(right).addScaledVector(tangent,-right.dot(tangent));
   if(a.lengthSq()<.09)a.copy(forward).addScaledVector(tangent,-forward.dot(tangent));a.normalize();
   b.crossVectors(a,tangent).normalize();
   for(let j=0;j<sides;j++){
    const ph=tau*j/sides,warp=.92+.085*Math.sin(ph*3+i*1.37+seed+clock*.55)+.035*Math.cos(ph*5-i*2.1+seed);
    p.copy(center).addScaledVector(a,Math.cos(ph)*r[3]*scale*warp).addScaledVector(b,Math.sin(ph)*r[4]*scale*warp);
    const k=count++;positions.setXYZ(k,p.x,p.y,p.z);uvs.setXY(k,j/sides+seed*.13,i/(profile.length-1)*1.7+clock*.09);
    const edge=.45+.55*Math.abs(Math.cos(ph)),mottle=.76+.24*noise(j+i*12+seed*4.19);
    // charcoal with icy emerald shading on edges, faint spectral eye slits.
    // Separate a near-black body from cool translucent contours. The skull
    // and actual grasping digit tips retain a brighter carved value, not
    // a beam or glow. All tints use the same original loft/material pass.
    if(tint===1)colors.setXYZW(k,.22,.67,.46,opacity*r[5]);
    else if(tint===2)colors.setXYZW(k,.007,.012,.014,opacity*r[5]);
    else if(tint===3)colors.setXYZW(k,.025+.053*edge,.066+.125*edge,.051+.109*edge,opacity*r[5]);
    else if(tint===4)colors.setXYZW(k,(.021+.073*edge)*mottle,(.041+.115*edge)*mottle,(.047+.122*edge)*mottle,opacity*r[5]);
    else if(tint===5)colors.setXYZW(k,(.009+.044*edge)*mottle,(.023+.080*edge)*mottle,(.025+.081*edge)*mottle,opacity*r[5]);
    else colors.setXYZW(k,(.010+.037*edge)*mottle,(.018+.068*edge)*mottle,(.023+.073*edge)*mottle,opacity*r[5]);
    if(i>0){const old=base+(i-1)*sides+j,old2=base+(i-1)*sides+(j+1)%sides,cur2=base+i*sides+(j+1)%sides;
     index.setXYZ(nidx,old,old2,k);index.setXYZ(nidx+3,k,old2,cur2);nidx+=6;}
   }
  }
 }
 function flush(){g.setDrawRange(0,nidx);mesh.visible=nidx>0;if(nidx)for(const attr of [positions,colors,uvs,index]){attr.clearUpdateRanges();attr.addUpdateRange(0,attr===index?nidx:count*attr.itemSize);attr.needsUpdate=true}}
 return {loft,flush,clear(){count=nidx=0},triangles:()=>nidx/3,dispose(){g.dispose();mat.dispose();tex.dispose();mesh.removeFromParent()}};
}

/** 3 traveling phantoms plus an actual-contact grasp, using bounded batches. */
export function createApparitionVisual(parent:T.Group){
 const root=new T.Group();root.name='Apparition Surge — articulated spectral swarm';parent.add(root);
 const skin=silhouettes(root);
 const smokeTex=atlas(true),plane=new T.PlaneGeometry(1,1),smokeMat=new T.MeshBasicMaterial({map:smokeTex,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,opacity:.83});
 smokeMat.forceSinglePass=true;
 const clouds=new T.InstancedMesh(plane,smokeMat,150);clouds.name='Ragged charcoal and emerald ground fog';clouds.frustumCulled=false;clouds.instanceMatrix.setUsage(T.DynamicDrawUsage);clouds.renderOrder=5;clouds.visible=false;clouds.count=0;root.add(clouds);
 const ghost=()=>({position:v(),dir:v(0,0,1),alpha:0,rise:0,serial:0,age:-1,trail:[] as V[]});
 const swarm=[ghost(),ghost(),ghost()],prep=[ghost(),ghost(),ghost()],graspers=[ghost(),ghost(),ghost()];
 const forward=v(),side=v(),center=v(),scaleVec=v(),smokeRot=new T.Quaternion(),rotation=new T.Quaternion(),mat4=new T.Matrix4(),viewRot=new T.Quaternion();
 const tint=new T.Color(),contact=v(),contactDir=v(),lastRestraint=v();
 let clock=0,cloudCount=0,figures=0,traveling=0,charging=0,grasping=0,contacts=0,defeats=0,contactAge=9,dead=false,hadRestraint=false;
 const life=.85;
 function puff(point:V,width:number,height:number,seed:number,density:number){
   if(density<.015||cloudCount>=150)return;
   // Cloud alpha remains fixed per sprite material, collapse its size while
   // fading; independently varied color/shape avoids a solid fog rectangle.
   scaleVec.set(width*density,height*density,1);
   rotation.setFromAxisAngle(v(0,0,1),seed*2.4+clock*.31);
   smokeRot.copy(viewRot).multiply(rotation);
   mat4.compose(point,smokeRot,scaleVec);clouds.setMatrixAt(cloudCount,mat4);
   tint.setRGB(.52+.27*density,.53+.32*density,.63+.24*density);clouds.setColorAt(cloudCount++,tint);
 }
 // Anatomical silhouettes: hunched tapered torsos, elongated skulls/chins,
 // upper/lower arms with wrist, palm and five independently flexing digits.
 function figure(base:V,dir:V,variant:number,rise:number,alpha:number,reach:number,pose:'charge'|'travel'|'grasp'|'sink',targetHeight=1.1){
   if(alpha<.01||rise<.03)return;
   figures++;
   const seed=variant*4.37+2,ph=clock*5.7+seed;
   forward.copy(dir);forward.y=0;if(forward.lengthSq()<.001)forward.set(0,0,1);forward.normalize();side.crossVectors(up,forward).normalize();
   const kind=variant%3,f=pose==='travel'?1:pose==='charge'?.4:0, r=clamp(rise,0,1),s=1+.085*(kind-1),width=(.89+.12*kind)*s,
     shoulderScale=kind===0?1.03:kind===1?.89:1.095,skullWide=kind===0?1.03:kind===1?.82:1.14,
     jawWide=kind===0?1.08:kind===1?.75:.90;
   const leaning=pose==='travel'?.32:pose==='grasp'?.13:.08;
   const emit=(rings:Ring[],tint=0,offset=0)=>skin.loft(base,side,forward,rings.map(q=>[q[0]*width,q[1]*r,q[2],q[3],q[4],q[5]]) as Ring[],s,alpha,seed+offset,clock,tint);
   const neck=1.24+.035*Math.sin(ph*.65),headFront=leaning+.10+.035*Math.sin(ph*.73);
   emit([
    [0,.035,-.84,.04,.035,.0],[.08,.13,-.57,.16,.13,.35],[-.045,.42,-.34,.20,.16,.76],
    [0,.72,-.035,.255,.22,.94],[0,.98,leaning*.62,.37*shoulderScale,.245,1], [0,1.12,leaning*.81,.38*shoulderScale,.20,1],
    [.025,neck,leaning,.16,.13,.96],[.024,neck+.14,headFront,.13,.12,.91]
   ],5);
   // Distinct elongated asymmetric cranium and a tapered, not spherical jaw.
   const skull=kind===0?.515:kind===1?.665:.55,hx=.035*Math.sin(ph*.39),hy=neck+.08;
   emit([
    [hx,hy,headFront+.055,.045*jawWide,.065,.81],[hx,hy+.085,headFront+.08,.12*jawWide,.135,.96],
    [hx,hy+.19,headFront,.18*jawWide,.17,.99],[hx,hy+.30,headFront-.019,.205*skullWide,.185,1],
    [hx-.018,hy+.42,headFront-.055,.165*skullWide,.165,.95],[hx-.035,hy+skull,headFront-.075,.025,.04,.55]
   ],4,5);
   // Short brow ridge, dark eye hollows and small emerald slits; original face.
   for(const k of [-1,1]){
     const eyeX=hx+k*.073*skullWide,eyeY=hy+.28+(kind===1?.012:0),eyeZ=headFront+.168;
     emit([[eyeX,eyeY-.034,eyeZ,.042,.020,.8],[eyeX,eyeY,eyeZ+.018,.068,.025,1],
       [eyeX,eyeY+.035,eyeZ,.047,.02,.7]],2,6+k);
     emit([[eyeX,eyeY-.011,eyeZ+.029,.021,.012,.6],[eyeX,eyeY+.004,eyeZ+.031,.046,.012,.88],[eyeX,eyeY+.014,eyeZ+.025,.011,.009,.57]],1,8+k);
   }
   for(const k of [-1,1]){
    const stride=Math.sin(ph+k*1.7),shoulder:Ring=[k*.32,1.07,leaning*.76,.125,.135,.98];
    const pinch=pose==='grasp'||pose==='sink';
    // Express reach height in the actual target coordinate, removing the apparent gap on a high lift.
    const reachY=pinch?clamp((targetHeight-.085)/(r*s),.92,3.20):.58+.25*reach+.13*stride+(pose==='charge'?.72:0);
    const elbow:Ring=[k*(.59+.11*stride*f),pinch?lerp(1.18,reachY,.62):.82+.18*stride,leaning+.16+(pinch?.17:.048),.125,.105,1];
    const wrist:Ring=[k*(pinch?.32:.68+.095*stride),reachY,leaning+.49+reach*.24,.061,.066,.99];
    const palm:Ring=[wrist[0]-k*.055,wrist[1]+(pinch?.045:-.075),wrist[2]+.12,.105,.076,1];
    emit([[shoulder[0]*.82,shoulder[1],shoulder[2],.1,.105,.92],shoulder,mix(shoulder,elbow,.43),elbow,
      [lerp(elbow[0],wrist[0],.48),lerp(elbow[1],wrist[1],.48),lerp(elbow[2],wrist[2],.48),.088,.093,.95],wrist,palm],0,k+10);
    // Long claw fingers with two bends, narrow tips, varied length and curl.
    for(let j=0;j<5;j++){
     const finger=j-2,spread=finger*.046,curl=pinch?.20+.12*Math.sin(ph*.7+j):.12+.08*Math.sin(ph+j);
     const start:Ring=[palm[0]+spread,palm[1]-.006,palm[2]+.053,.030,.032,.99];
     const mid:Ring=[start[0]+spread*.56,palm[1]+(pinch?.09:-.065)-Math.abs(finger)*.02,palm[2]+.19+(2-Math.abs(finger))*.025,.022,.026,.91];
     const tip:Ring=[mid[0]-spread*.22,mid[1]-curl,palm[2]+.27-Math.abs(finger)*.019,.004,.007,.62];
     emit([start,mid,tip],pinch?3:0,k*3+j+15);
    }
   }
   // trailing cloth/ectoplasm lobes, fade into ground rather than forming legs.
   for(let j=0;j<5;j++){
    const dx=(j-2)*.12,ph2=ph+j*.82,tailScale=pose==='grasp'||pose==='sink'?.74:pose==='charge'?.88:1;
    emit([[dx,.71,-.17,.12,.13,.83],[dx+Math.cos(ph2)*.16,.31,-.49*tailScale,.11,.10,.65],
      [dx+Math.sin(ph2)*.22*tailScale,.09,(-.85-.13*(j%2))*tailScale,.024,.03,.26],[dx,.035,-1.08*tailScale,.004,.006,.0]],0,30+j);
   }
 }
 function vapor(base:V,dir:V,trail:readonly V[],id:number,alpha:number,rise:number,pose:'charge'|'travel'|'grasp'|'sink'){
   if(alpha<.04)return;side.crossVectors(up,dir).normalize();
   const grasp=pose==='grasp'||pose==='sink';
   // Keep the same 16 bounded puffs on the actual source/trail. Most
   // roll around the lower emerging shape; a few smaller side lobes
   // trace the torso without hiding its face or hand/hostile contact.
   for(let i=0;i<16;i++){
     const n=noise(i+id*37),t=(clock*(.46+.25*n)+noise(i*2+id*35))%1,ang=i*2.399+id*.67+clock*.8,fringe=i>=12;
     const tail=trail[Math.min(trail.length-1,Math.floor(t*trail.length))]??base,
       lateral=fringe?(Math.cos(ang)>=0?1:-1)*(.30+.17*t+.08*n):Math.cos(ang)*(.22+.32*t),
       trailing=(grasp?.67:1)*(-.32*t+.08*Math.sin(ang));
     center.copy(tail).addScaledVector(side,lateral).addScaledVector(dir,trailing);
     center.y+=fringe?.21+rise*(.49+.38*n)*Math.sin(t*Math.PI):.075+rise*(.15+.51*n)*Math.sin(t*Math.PI);
     const a=alpha*(.49+.51*Math.sin(Math.PI*t))*(fringe?.68:grasp?.87:1);
     const w=fringe?.35+.36*n:.56+.56*n,h=fringe?.25+.29*(1-t):.20+.41*(1-t);
     puff(center,w,h,i+id*23,a);
   }
 }
 function cue(e:VictimCue){
   if(!e.apparitionVictim)return;
   contacts++;contact.copy(e.point);contactAge=0;dead=e.apparitionVictim==='defeated';if(dead)defeats++;
   contactDir.copy(e.direction??v(0,0,1));contactDir.y=0;if(contactDir.lengthSq()<.01)contactDir.set(0,0,1);contactDir.normalize();
 }
 function update(dt:number,camera:T.Camera,live:Shade[],hold:Hold|undefined,g:Restraint|undefined){
   dt=clamp(dt,0,.12);clock+=dt;contactAge+=dt;
   camera.getWorldQuaternion(viewRot);cloudCount=figures=traveling=charging=grasping=0;skin.clear();
   const seen=[false,false,false];
   for(const [i,l] of live.entries()){
     const index=l.lane===undefined?i:((l.lane+3)%3),body=swarm[index];if(!body)continue;
     seen[index]=true;
     if(l.age<body.age||body.alpha<.02){body.position.copy(l.pos);body.dir.copy(l.dir);body.alpha=.25}
     // Smooth 24Hz ground samples over a single frame without extrapolating
     // unapproved positions through walls; physical centers stay on the path.
     body.position.lerp(l.pos,1-Math.exp(-40*dt));body.dir.lerp(l.dir,1-Math.exp(-21*dt)).normalize();
     body.rise=.24+.76*smooth(l.age,.022,.20);body.alpha=clamp(body.alpha+dt*9,0,1);
     body.age=l.age;body.trail=l.trail;
   }
   for(const [i,b] of swarm.entries()){
     if(!seen[i]){b.alpha=Math.max(0,b.alpha-dt*3.7);b.rise=Math.max(.13,b.rise-dt*1.9);}
     if(b.alpha>0){traveling+=Number(seen[i]);figure(b.position,b.dir,i,b.rise,b.alpha,.79,'travel');vapor(b.position,b.dir,b.trail,i,b.alpha,b.rise,'travel')}
   }
   for(const [i,b] of prep.entries()){
    if(hold){
     forward.copy(hold.forward);forward.y=0;forward.normalize();if(forward.lengthSq()<.1)forward.set(0,0,1);
     side.crossVectors(up,forward).normalize();
     b.position.copy(hold.feet).addScaledVector(side,(i-1)*.67).addScaledVector(forward,i===1?.80:.32);
     b.dir.copy(forward).addScaledVector(side,(i-1)*.18).normalize();
     // Visually stagger the existing trio's emergence without changing the
     // predetermined actual three launch paths, contact or hold timing.
     const lag=i===1?0:i===0?.085:.14,localProgress=clamp((hold.progress-lag)/(1-lag),0,1);
     b.rise=.15+.56*smooth(localProgress,.07,.90);b.alpha=.38+.49*smooth(localProgress,.03,.83);
    }else{b.alpha=Math.max(0,b.alpha-dt*8);b.rise=Math.max(.04,b.rise-dt*3);}
    if(b.alpha>.02){charging+=Number(!!hold);figure(b.position,b.dir,i,b.rise,b.alpha,.16,'charge');vapor(b.position,b.dir,[],i+3,b.alpha,b.rise,'charge')}
   }
   const snared=g?.kind==='surge';
   if(snared){lastRestraint.copy(g.base);lastRestraint.y=g.ground;contact.copy(lastRestraint);hadRestraint=true;}
   const show=snared||contactAge<life||hadRestraint;
   for(const [i,b] of graspers.entries()){
    if(show&&(snared||contactAge<life)){
     const base=snared?lastRestraint:contact,angle=i*tau/3+.63;
     b.position.copy(base);b.position.x+=Math.cos(angle)*1.02;b.position.z+=Math.sin(angle)*1.02;
     b.dir.subVectors(base,b.position);b.dir.y=0;b.dir.normalize();
     b.alpha=clamp(b.alpha+dt*9,0,1);
     const lower=dead?smooth(contactAge,.34,life):0;
     b.rise=snared?.85+.15*smooth(g.age,0,.26):.87*(1-.78*lower);
     const y=snared?g.base.y-g.ground+1.04:dead?1.10*(1-lower):1.22;
     if(b.alpha>.01){grasping++;figure(b.position,b.dir,i,b.rise,b.alpha,1,dead?'sink':'grasp',y);vapor(b.position,b.dir,[],i+6,b.alpha,b.rise,dead?'sink':'grasp')}
    }else{
     b.alpha=Math.max(0,b.alpha-dt*3.8);b.rise=Math.max(.06,b.rise-dt*2.5);
     if(b.alpha>.01){figure(b.position,b.dir,i,b.rise,b.alpha,.72,'sink',1);vapor(b.position,b.dir,[],i+6,b.alpha,b.rise,'sink')}
    }
   }
   if(!snared)hadRestraint=false;
   skin.flush();clouds.count=cloudCount;clouds.visible=cloudCount>0;
   if(cloudCount){clouds.instanceMatrix.needsUpdate=true;if(clouds.instanceColor)clouds.instanceColor.needsUpdate=true;}
 }
 function reset(){clock=0;contactAge=9;contacts=defeats=0;dead=hadRestraint=false;for(const b of [...swarm,...prep,...graspers]){b.alpha=b.rise=0;b.age=-1;b.trail=[]}skin.clear();skin.flush();clouds.count=0;clouds.visible=false;cloudCount=figures=traveling=charging=grasping=0}
 return {update,cue,reset,stats:()=>({apparitionFigures:figures,apparitionTraveling:traveling,apparitionCharging:charging,apparitionGrasping:grasping,apparitionContacts:contacts,apparitionDefeats:defeats,apparitionFog:cloudCount,apparitionTriangles:skin.triangles()}),
   dispose(){skin.dispose();plane.dispose();smokeMat.dispose();smokeTex.dispose();root.removeFromParent()}};
}
