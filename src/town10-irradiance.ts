import * as T from 'three';
import type {CityDestructionIndex,CityPart} from './town10-city-destruction';
import type {TimeOfDay} from './lighting';
/** A native PBR irradiance atlas, never a plane on the street. Source-color
 * and material AO still enter Three's indirect-diffuse path. Ground deformation
 * retains world-XZ UV3, and source scorch vertex colors still modulate lighting.
 * The atlas describes estimated local diffuse lamp energy, not SSR or ray tracing. */
export type IrradianceSource={head:T.Vector3,ground:T.Vector3,color:T.Color,radius:number,yaw:number,kind?:'display'};
type Settings={extent:number,resolution:number};
const standardSettings:Settings={extent:192,resolution:768};
const MAP_MAX=12;
const road=/^(?:MI_(?:Road_01|Asphalt08|Sidewalk(?:_|$)|Concrete_0[123]$)|M_(?:Asphalt01|Road_03_LM[YW]))/i;
type Blocker={part:CityPart;cells:number[];loose:boolean};
type LightField={source:IrradianceSource,x0:number,x1:number,z0:number,z1:number,height:number,field:Float32Array,radius:number};
const smooth=(x:number)=>x*x*(3-2*x);
export function createTownIrradiance(sources:readonly IrradianceSource[],city?:CityDestructionIndex,settings:Settings=standardSettings){
 const n=settings.resolution,H=settings.extent*2,c=H/n,min=-settings.extent;
 const linear=new Float32Array(n*n*3),data=new Uint8Array(n*n*4),detail=new Uint8Array(n*n*4),best=new Float32Array(n*n),bestSource=new Int16Array(n*n),occupied=new Uint16Array(n*n),blockers:Blocker[]=[],fields:LightField[]=[],dirty=new Set<number>();
 const tex=new T.DataTexture(data,n,n,T.RGBAFormat,T.UnsignedByteType);tex.name='Town10 / original socket irradiance on authored surfaces';tex.colorSpace=T.LinearSRGBColorSpace;tex.channel=3;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearFilter;tex.generateMipmaps=false;
 const detailTexture=new T.DataTexture(detail,n,n,T.RGBAFormat,T.UnsignedByteType);detailTexture.name='Town10 / actual dominant socket vector and incident energy';detailTexture.colorSpace=T.NoColorSpace;detailTexture.magFilter=detailTexture.minFilter=T.NearestFilter;detailTexture.generateMipmaps=false;
 const at=(x:number,z:number)=>Math.floor((z-min)/c)*n+Math.floor((x-min)/c);
 const pixel=(v:number)=>Math.max(0,Math.min(n-1,Math.floor((v-min)/c)));
 const v=[new T.Vector3(),new T.Vector3(),new T.Vector3()],a=new T.Vector3(),b=new T.Vector3(),ends:T.Vector3[]=[];
 // Low vertical obstruction witness: exact source triangle intersections
 // with 0.8m and 1.8m height slices. Thin walls rasterise as bounded cells.
 // These are lighting occluders only; never enter gameplay nav or physics.
 function raster(part:CityPart){
   const cells=new Set<number>();for(const p of part.source.pieces){
      if(p.bounds.min.y>1.8||p.bounds.max.y<.65)continue;const g=p.mesh.geometry,position=g.attributes.position,index=g.index;if(!position)continue;
      for(let i=0;i+2<(index?.count??position.count);i+=3){
        for(let j=0;j<3;j++)v[j].fromBufferAttribute(position,index?index.getX(i+j):i+j).applyMatrix4(p.matrix);
        for(const h of [.8,1.8]){
          if(Math.max(v[0].y,v[1].y,v[2].y)<h||Math.min(v[0].y,v[1].y,v[2].y)>h)continue;
          ends.length=0;
          for(let j=0;j<3;j++){a.copy(v[j]);b.copy(v[(j+1)%3]);const dy=b.y-a.y;if(Math.abs(dy)<1e-6)continue;const t=(h-a.y)/dy;if(t<0||t>1)continue;ends.push(new T.Vector3(a.x+(b.x-a.x)*t,h,a.z+(b.z-a.z)*t));}
          if(ends.length<2)continue;const [p0,p1]=ends,steps=Math.max(1,Math.ceil(p0.distanceTo(p1)/(c*.40)));
          for(let j=0;j<=steps;j++){const t=j/steps,x=p0.x+(p1.x-p0.x)*t,z=p0.z+(p1.z-p0.z)*t;if(x<min||x>=min+H||z<min||z>=min+H)continue;cells.add(at(x,z));}
        }
      }
   }return [...cells];
 }
 for(const part of city?.parts??[]){
   if(part.kind!=='architecture'||part.box.min.y>1.8||part.box.max.y<2.8)continue;
   const s=part.box.getSize(v[0]);if(s.x>80||s.z>80||part.box.min.x>min+H||part.box.max.x<min||part.box.min.z>min+H||part.box.max.z<min)continue;
   const cells=raster(part);if(!cells.length)continue;
   const loose=part.loose;for(const b of cells){if(!loose)occupied[b]++;}
   blockers.push({part,cells,loose});
 }
 function blocked(px:number,pz:number,f:LightField){
    const hx=f.source.head.x,hz=f.source.head.z,dx=hx-px,dz=hz-pz,dist=Math.hypot(dx,dz);
    if(dist<c*1.25)return 1;
    // A sampled receiver-to-socket ray near the actual wall height.
    // Higher rays pass above the lower-slice blocker; use attenuation
    // instead of black pixels because upper floors and bounce remain.
    const stop=Math.min(.88,2.0/Math.max(.5,f.height)),steps=Math.ceil(dist*stop/(c*.75));
    for(let i=0;i<=steps;i++){const t=steps?i/steps*stop:0,x=px+dx*t,z=pz+dz*t;if(x<min||x>=min+H||z<min||z>=min+H)continue;if(occupied[at(x,z)]>0)return .13;}
    return 1;
 }
 function contact(ix:number,iz:number){let count=0;for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){if(ix+dx<0||ix+dx>=n||iz+dz<0||iz+dz>=n)continue;if(occupied[(iz+dz)*n+ix+dx])count++;}
 return Math.max(.47,1-count*.12);}
 for(const s of sources){
   const height=Math.max(.7,s.head.y-s.ground.y),radius=s.kind==='display'?5.5:Math.max(6,s.radius*1.52);
   if(s.head.x+radius<min||s.head.x-radius>min+H||s.head.z+radius<min||s.head.z-radius>min+H)continue;
   const x0=pixel(s.head.x-radius),x1=pixel(s.head.x+radius),z0=pixel(s.head.z-radius),z1=pixel(s.head.z+radius);
   fields.push({source:s,x0,x1,z0,z1,height,radius,field:new Float32Array((x1-x0+1)*(z1-z0+1))});
 }
 function recalc(f:LightField){
    const s=f.source,sy=Math.sin(s.yaw),cy=Math.cos(s.yaw),h2=f.height*f.height,display=s.kind==='display',peak=display?2.5:8.2;
    let j=0;for(let iz=f.z0;iz<=f.z1;iz++)for(let ix=f.x0;ix<=f.x1;ix++){
      const x=min+(ix+.5)*c,z=min+(iz+.5)*c,dx=x-s.head.x,dz=z-s.head.z,worldLong=dx*sy+dz*cy,worldAcross=dx*cy-dz*sy;
      const d2=display?dx*dx+dz*dz:worldLong*worldLong+worldAcross*worldAcross*1.63;
      const r=Math.sqrt(d2)/f.radius,fade=smooth(Math.max(0,Math.min(1,(1-r)/.32)));
      const value=fade>0?peak*Math.pow(h2/(h2+d2),1.42)*fade*blocked(x,z,f)*contact(ix,iz):0;
      const delta=value-f.field[j];f.field[j++]=value;
      const q=(iz*n+ix)*3;linear[q]+=s.color.r*delta;linear[q+1]+=s.color.g*delta;linear[q+2]+=s.color.b*delta;
    }
 }
 function encode(x0=0,x1=n-1,z0=0,z1=n-1){
   for(let iz=z0;iz<=z1;iz++){best.fill(0,iz*n+x0,iz*n+x1+1);bestSource.fill(-1,iz*n+x0,iz*n+x1+1);}
   for(let i=0;i<fields.length;i++){
      const f=fields[i],loX=Math.max(x0,f.x0),hiX=Math.min(x1,f.x1),loZ=Math.max(z0,f.z0),hiZ=Math.min(z1,f.z1),width=f.x1-f.x0+1;
      if(loX>hiX||loZ>hiZ)continue;
      for(let z=loZ;z<=hiZ;z++)for(let x=loX;x<=hiX;x++){const p=z*n+x,energy=f.field[(z-f.z0)*width+x-f.x0];if(energy>best[p]){best[p]=energy;bestSource[p]=i;}}
   }
   const byte=(v:number)=>Math.round(Math.max(0,Math.min(255,v*255)));
   for(let iz=z0;iz<=z1;iz++)for(let ix=x0;ix<=x1;ix++){
      const p=iz*n+ix;for(let ch=0;ch<3;ch++)data[p*4+ch]=byte(linear[p*3+ch]/MAP_MAX);data[p*4+3]=255;
      const i=bestSource[p];if(i>=0){const s=fields[i].source,x=min+(ix+.5)*c,z=min+(iz+.5)*c;
        detail[p*4]=byte(.5+(s.head.x-x)/48);detail[p*4+1]=byte(.5+(s.head.z-z)/48);detail[p*4+2]=byte((s.head.y+2)/20);detail[p*4+3]=byte(best[p]/MAP_MAX);
      }else{detail[p*4]=128;detail[p*4+1]=128;detail[p*4+2]=0;detail[p*4+3]=0;}
   }tex.needsUpdate=detailTexture.needsUpdate=true;
 }
 for(const f of fields)recalc(f);encode();
 let revisions=0,lastPoll=-100,changes=0,occluderCells=occupied.reduce((a,v)=>a+(v>0?1:0),0);
 function update(frame:number,force=false){
   if(!force&&frame-lastPoll>=0&&frame-lastPoll<8)return;
   lastPoll=frame;
   for(const p of blockers){if(p.loose===p.part.loose)continue;p.loose=p.part.loose;changes++;
      for(const i of p.cells){if(p.loose){if(occupied[i]>0){occupied[i]--;if(!occupied[i])occluderCells--;}}else{if(!occupied[i])occluderCells++;occupied[i]++;}}
      const lo=p.part.box.min,hi=p.part.box.max,x0=pixel(lo.x-c),x1=pixel(hi.x+c),z0=pixel(lo.z-c),z1=pixel(hi.z+c);
      fields.forEach((f,i)=>{if(f.x0<=x1&&f.x1>=x0&&f.z0<=z1&&f.z1>=z0)dirty.add(i)});
   }
   if(!dirty.size)return;
   let x0=n,x1=0,z0=n,z1=0,worked=0;for(const i of dirty){const f=fields[i];dirty.delete(i);recalc(f);x0=Math.min(x0,f.x0);x1=Math.max(x1,f.x1);z0=Math.min(z0,f.z0);z1=Math.max(z1,f.z1);if(++worked>=(force?fields.length:10))break;}
   if(worked){encode(x0,x1,z0,z1);revisions++;}
 }
 return {texture:tex,detailTexture,uv:(x:number,z:number)=>[(x-min)/H,(z-min)/H] as const,
  sample:(x:number,z:number)=>{if(x<min||x>=min+H||z<min||z>=min+H)return [0,0,0];const k=at(x,z)*4;return [data[k],data[k+1],data[k+2]].map(v=>v*MAP_MAX/255)},
  update,stats:()=>({sources:fields.length,occluderParts:blockers.length,occluderCells,atlasResolution:n,atlasBytes:data.byteLength,reflectionDetailBytes:detail.byteLength,dirtyLights:dirty.size,revisions,occluderChanges:changes,sampleBudget:fields.reduce((a,f)=>a+f.field.length,0),noExtraDrawCalls:true})};
}
/** WebGL material enhancement, on the authored rough road only. Shared
 * socket lookup provides the actual source-to-fragment vector. Three's normal
 * map, roughness and Fresnel/GGX functions evaluate the view-dependent glint.
 * Native WebGPU ignores onBeforeCompile and keeps the direct point lights and
 * cross-backend lightMap diffuse path. No extra pass, surfaces or bloom.
 */
export function addTownRoadReflections(m:T.MeshStandardMaterial,atlas:ReturnType<typeof createTownIrradiance>){
  const previous=m.onBeforeCompile,priorKey=m.customProgramCacheKey();
  m.onBeforeCompile=(shader,renderer)=>{
    previous.call(m,shader,renderer);
    shader.uniforms.townRoadSocket={value:atlas.detailTexture};
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying float vTownRoadY;')
       .replace('#include <project_vertex>','#include <project_vertex>\nvTownRoadY=(modelMatrix*vec4(transformed,1.0)).y;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D townRoadSocket; varying float vTownRoadY;')
       .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
#ifdef USE_LIGHTMAP
 if(lightMapIntensity > 0.001){
   vec4 townSocket=texture2D(townRoadSocket,vLightMapUv);
   if(townSocket.a>0.008){
     vec2 delta=(townSocket.rg-vec2(0.5))*48.0;
     float dy=max(0.25,townSocket.b*20.0-2.0-vTownRoadY);
     vec3 townDirection=normalize(mat3(viewMatrix)*vec3(delta.x,dy,delta.y));
     vec3 tint=texture2D(lightMap,vLightMapUv).rgb;
     tint=tint/max(0.001,max(tint.r,max(tint.g,tint.b)));
     float e=townSocket.a*lightMapIntensity;
     vec3 reflected=BRDF_GGX(townDirection,geometryViewDir,geometryNormal,material)*tint*e*0.76;
     #ifdef USE_COLOR
       // Charred source vertices are darker/somewhat rougher, not wet gloss.
       reflected *= mix(0.20,1.0,clamp(dot(vColor.rgb,vec3(0.2126,0.7152,0.0722)),0.0,1.0));
     #endif
     reflectedLight.directSpecular+=clamp(reflected,vec3(0.0),vec3(1.18));
   }
 }
#endif
`);
  };
  m.customProgramCacheKey=()=>priorKey+'|Town10SocketReflection-v1';
  m.needsUpdate=true;
}
export function fitTownIrradiance(scene:T.Object3D,atlas:ReturnType<typeof createTownIrradiance>){
 const mats=new Set<T.MeshStandardMaterial>(),receivers=new Set<T.Mesh>(),base=new Map<T.BufferGeometry,T.Matrix4>(),variants=new Map<T.Material,T.MeshStandardMaterial>();
 const bounds=new T.Box3(),pos=new T.Vector3(),norm=new T.Vector3(),nm=new T.Matrix3();let vertices=0,skipped=0,reflectiveRoadMats=0;
 scene.updateWorldMatrix(true,true);
 scene.traverseVisible(o=>{
   const mesh=o as T.Mesh;if(!mesh.isMesh||(mesh as T.InstancedMesh).isInstancedMesh||Array.isArray(mesh.material))return;
   const m=mesh.material as T.MeshStandardMaterial;if(!m.isMeshStandardMaterial||m.lightMap||!road.test(m.name))return;
   let g=mesh.geometry,p=g.attributes.position,n=g.attributes.normal;if(!p||!n||g.attributes.uv3&&!base.has(g)){skipped++;return}
   if(!g.boundingBox)g.computeBoundingBox();if(!g.boundingBox)return;bounds.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld);
   // The same concrete material can be shared by rooftop or wall geometry.
   // Only low, largely upward-facing surfaces get this street irradiance.
   if(bounds.max.y>3.1||bounds.min.y< -4||bounds.max.y-bounds.min.y>4.8){skipped++;return;}
   let up=0,total=0;nm.getNormalMatrix(mesh.matrixWorld);
   for(let i=0;i<n.count;i+=Math.max(1,Math.floor(n.count/48))){norm.fromBufferAttribute(n,i).applyMatrix3(nm).normalize();if(norm.y>.55)up++;total++;}
   if(up<total*.58){skipped++;return;}
   if(vertices+p.count>2_000_000){skipped++;return;}
   if(base.has(g)&&!base.get(g)!.equals(mesh.matrixWorld)){
      // Only the new world UV channel is per placement. The original source
      // position/color/normal/index buffers stay shared so damage/repair
      // continues updating the exact same attributes observed by the world.
      const source=g,copy=new T.BufferGeometry();copy.name=source.name;copy.userData=source.userData;
      for(const [k,a] of Object.entries(source.attributes))if(k!=='uv3')copy.setAttribute(k,a);
      copy.setIndex(source.index);for(const group of source.groups)copy.addGroup(group.start,group.count,group.materialIndex);
      copy.setDrawRange(source.drawRange.start,source.drawRange.count);copy.boundingBox=source.boundingBox?.clone()??null;copy.boundingSphere=source.boundingSphere?.clone()??null;
      g=copy;mesh.geometry=g;p=g.attributes.position;
   }
   base.set(g,mesh.matrixWorld.clone());
   const uv=new Float32Array(p.count*2);for(let i=0;i<p.count;i++){pos.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld);const t=atlas.uv(pos.x,pos.z);uv[i*2]=t[0];uv[i*2+1]=t[1];}
   g.setAttribute('uv3',new T.BufferAttribute(uv,2));
   let lm=variants.get(m);if(!lm){lm=m.clone();lm.lightMap=atlas.texture;lm.lightMapIntensity=0;if(/^(?:MI_Road_01|MI_Asphalt08|M_Asphalt01)$/i.test(m.name)){addTownRoadReflections(lm,atlas);reflectiveRoadMats++;}variants.set(m,lm);mats.add(lm);}
   mesh.material=lm;receivers.add(mesh);vertices+=p.count;
 });
 let mode:TimeOfDay='day';
 return {setTime(next:TimeOfDay){mode=next;const intensity=next==='night'?MAP_MAX:next==='evening'?MAP_MAX*.83:0;for(const m of mats)m.lightMapIntensity=intensity;},
 stats:()=>({...atlas.stats(),mode,receivers:receivers.size,litMaterials:mats.size,mappedVertices:vertices,uvBytes:vertices*8,reflectiveRoadMats,skipped,active:mode==='night'||mode==='evening',empty:receivers.size===0})};
}
