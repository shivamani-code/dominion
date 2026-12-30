import * as T from 'three';

export function scuffShader(m:T.MeshStandardMaterial,glass:boolean){
 const old=m.onBeforeCompile,key=m.customProgramCacheKey();
 m.customProgramCacheKey=()=>key+(glass?'/starred2':'/lacquer-loss2');
 m.onBeforeCompile=function(s,r){
  old.call(this,s,r);
  s.vertexShader='attribute vec4 ihHit; varying vec4 ihSurfaceHit;\n'+s.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   ihSurfaceHit=vec4(position-ihHit.xyz,ihHit.w);
  `);
  s.fragmentShader='varying vec4 ihSurfaceHit;\n'+s.fragmentShader.replace('#include <lights_physical_fragment>',`
   if(ihSurfaceHit.w>0.){
    vec3 localHit=ihSurfaceHit.xyz;
    // Project in the struck panel's dominant plane. Front and rear glass
    // need XY, side windows ZY and horizontal panels XZ. The per-instance
    // enable flag is constant across the triangle, including its far edge.
    vec3 ihDx=dFdx(localHit),ihDy=dFdy(localHit);
    vec3 axis=abs(cross(ihDx,ihDy));
    vec2 q=axis.y>max(axis.x,axis.z)?localHit.xz:(axis.z>axis.x?localHit.xy:localHit.zy);
    float footprint=max(length(ihDx),length(ihDy));
    float fine=1.-smoothstep(.009,.042,footprint);
    float radial=length(localHit)/(.35+.76*ihSurfaceHit.w);
    float mask=(1.-smoothstep(.12,1.,radial))*(1.-smoothstep(24.,43.,length(vViewPosition)));
    float a=dot(q,q)>.0000001?atan(q.y,q.x):0.;
    float noise=sin(q.x*85.+q.y*27.)*sin(q.y*67.-q.x*13.);
    ${glass?`
     float cut=abs(sin(a*6.+sin(a*4.)+radial*1.79));
     float grain=min(.26,.56*fwidth(cut));
     float star=(1.-smoothstep(.02,.097+grain,cut))*(.44+.56*fine);
     float ring=1.-smoothstep(.013,.042+min(.061,footprint),abs(radial-.272+.055*sin(8.*a)));
     float core=1.-smoothstep(.039,.112,radial+.012*noise*fine);
     float cracks=mask*max(core,max(star,.69*ring));
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.37,.523,.536),.69*cracks);
     roughnessFactor=mix(roughnessFactor,.64,cracks);
    `:`
     float cut=sin(105.*q.y+18.*q.x+noise*.61+sin(q.x*9.));
     float scratches=mask*mix(.12,smoothstep(.28,.97,cut)*(.49+.38*noise),fine);
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.224,.207,.188),scratches);
     diffuseColor.rgb*=1.-.39*mask;
     roughnessFactor=mix(roughnessFactor,.77,mask*.63+scratches*.35);
     metalnessFactor=mix(metalnessFactor,.83,scratches);
    `}
   }
   #include <lights_physical_fragment>
  `)
 }
}

// Only the instance channel is new. Source vertex/index arrays stay shared.
export function scuffs(){
 const batches:{ids:number[],inv:T.Matrix4,mark:T.InstancedBufferAttribute,source:T.BufferAttribute,version:number}[]=[];
 const inv=new T.Matrix4(),point=new T.Vector3(),q=new T.Vector3();
 function register(mesh:T.InstancedMesh,ids:number[],local:T.Matrix4){
  const src=mesh.geometry,g=new T.BufferGeometry();
  for(const [name,attr] of Object.entries(src.attributes))g.setAttribute(name,attr);
  g.setIndex(src.index);g.setDrawRange(src.drawRange.start,src.drawRange.count);
  const mark=new T.InstancedBufferAttribute(new Float32Array(ids.length*4),4).setUsage(T.DynamicDrawUsage);
  g.setAttribute('ihHit',mark);mesh.geometry=g;
  // Keep hits in simulation order even when the draw order changes.
  batches.push({ids,inv:local.clone().invert(),mark,source:mark.clone(),version:-1})
 }
 function hit(index:number,matrix:T.Matrix4,p:{x:number,y:number,z:number},strength:number){
  if(!Number.isFinite(p.x+p.y+p.z+strength))return;
  point.set(p.x,p.y,p.z).applyMatrix4(inv.copy(matrix).invert());
  for(const b of batches){
   const j=b.ids.indexOf(index);if(j<0)continue;
   q.copy(point).applyMatrix4(b.inv);
   b.source.setXYZW(j,q.x,q.y,q.z,T.MathUtils.clamp(strength,.21,1));b.source.needsUpdate=true
  }
 }
 function clear(index?:number){
  for(const b of batches){
   if(index===undefined)b.source.array.fill(0);
   else {const j=b.ids.indexOf(index);if(j<0)continue;b.source.setW(j,0)}
   b.source.needsUpdate=true
  }
 }
 function pack(rows:Map<number[],{order:Uint32Array}>,reordered:boolean){
  for(const b of batches){
   if(!reordered&&b.version===b.source.version)continue;
   const order=rows.get(b.ids)!.order;
   for(let i=0;i<order.length;i++)b.mark.copyAt(i,b.source,order[i]);
   b.version=b.source.version;b.mark.needsUpdate=true
  }
 }
 return {register,hit,clear,pack}
}
