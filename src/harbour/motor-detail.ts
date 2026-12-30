import * as T from 'three';
import {finishPart} from './surface-parts.ts';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Tinted glazing stays opaque to preserve draw order and the existing
// per-instance damage colour. Trace interior depth in car space, Z up.
export function cabin(m:T.MeshStandardMaterial){
 const prev=m.onBeforeCompile;
 m.customProgramCacheKey=()=>'Harbour / car interior 1';
 m.onBeforeCompile=function(s,r){
  prev.call(this,s,r);
  const head='varying vec3 ihWindow,ihInward;\n';
  s.vertexShader=head+s.vertexShader.replace('#include <project_vertex>',`
    #include <project_vertex>
    ihWindow=transformed;
    #ifdef USE_INSTANCING
      ihInward=mvPosition.xyz*mat3(modelViewMatrix*instanceMatrix);
    #else
      ihInward=mvPosition.xyz*mat3(modelViewMatrix);
    #endif
  `);
  s.fragmentShader=head+s.fragmentShader.replace('#include <emissivemap_fragment>',`
   #include <emissivemap_fragment>
   if(ihWindow.z>.715&&length(vViewPosition)<38.){
    vec3 ray=normalize(ihInward);
    vec3 view=ihWindow+ray*.61;
    float dash=1.-smoothstep(.773,.847,view.z);
    vec3 inside=mix(vec3(.016,.027,.038),vec3(.067,.081,.092),smoothstep(.83,1.26,view.z));
    inside=mix(inside,vec3(.013,.021,.025),dash);
    // Near and far seats have fixed centres. A ray passing over the
    // shoulder catches a contrasting head restraint or the opposite sill.
    for(int j=0;j<4;j++){
     vec3 center=vec3(j<2?-.128:-.866,j%2==0?.37:-.37,.818);
     float t=clamp(dot(center-ihWindow,ray),.0,1.59);
     vec3 p=ihWindow+t*ray-center;
     p.x+=p.z*.197;
     float seat=length(p/vec3(.133,.259,.314));
     float pad=length((p-vec3(0.,0.,.318))/vec3(.095,.159,.103));
     float form=min(seat,pad);
     float seam=smoothstep(.72,.96,form);
     vec3 vinyl=mix(vec3(.017,.023,.026),vec3(.096,.082,.057),seam);
     inside=mix(inside,vinyl,1.-smoothstep(.946,1.045,form));
    }
    float screen=step(.21,view.x)*(1.-smoothstep(.101,.119,abs(view.y)))*(1.-smoothstep(.04,.055,abs(view.z-.866)));
    inside+=vec3(.027,.104,.123)*screen;
    float front=clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
    float weight=smoothstep(.16,.74,front)*(1.-smoothstep(18.,38.,length(vViewPosition)));
    #ifdef USE_INSTANCING_COLOR
     inside*=vColor.rgb;
    #endif
    diffuseColor.rgb=mix(diffuseColor.rgb,inside,.88*weight);
    totalEmissiveRadiance+=inside*.31*weight;
    roughnessFactor=mix(roughnessFactor,.113,weight);
   }
  `);
 };
}

type Cars={model:0|1;lamps:number;damageState:string;travel:number;steering:number};
type Shape={head:T.Vector3;tail:T.Vector3;wheelRadius:number};
function kit(){
 const parts:T.BufferGeometry[]=[];
 function put(g:T.BufferGeometry,colour:number,x=0,y=0,z=0,turn=0){
  if(turn)g.rotateY(turn);
  g.translate(x,y,z);
  const c=new T.Color(colour),array=new Float32Array(g.attributes.position.count*3);
  for(let i=0;i<array.length;i+=3){array[i]=c.r;array[i+1]=c.g;array[i+2]=c.b}
  g.setAttribute('color',new T.BufferAttribute(array,3));parts.push(g);
 }
 const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number,a=0)=>
  put(new T.BoxGeometry(w,h,d),c,x,y,z,a);
 const ring=(r:number,t:number,y:number,c:number)=>put(new T.TorusGeometry(r,t,5,32).rotateX(Math.PI*.5),c,0,y);
 const disk=(r:number,d:number,y:number,c:number)=>put(new T.CylinderGeometry(r,r,d,24),c,0,y);
 const finish=()=>{const geo=mergeGeometries(parts,false)!;for(const part of parts)part.dispose();return geo};
 return {put,box,ring,disk,finish}
}
const bright=0xaab4bd,steel=0x62717c,black=0x171d21;
function hub(){
 const p=kit();
 p.disk(.199,.012,0,0x43494b);p.ring(.201,.009,.013,bright);
 p.ring(.144,.009,.009,steel);p.disk(.066,.032,.026,black);p.disk(.042,.009,.047,bright);
 for(let j=0;j<10;j++){
  const a=j*Math.PI*.2;
  p.box(.126*Math.cos(a),.029,-.126*Math.sin(a),.145,.018,.022,j%2?steel:bright,a+.143);
  p.box(.168*Math.cos(a+.224),.008,-.168*Math.sin(a+.224),.029,.006,.009,black,a+.143);
 }
 return p.finish()
}
function brake(){
 const p=kit();
 p.box(-.143,.017,0,.066,.014,.138,0x943c20);
 p.box(-.146,.026,.014,.043,.006,.053,0xea8253);
 return p.finish()
}
function projector(){
 const p=kit();
 // Normal is +Y in the fixture. The lamp transform turns it onto +X.
 p.disk(.094,.046,0,black);p.ring(.093,.009,.022,bright);
 p.ring(.064,.007,.024,steel);p.disk(.059,.022,.022,0x557a8b);
 for(let k=-2;k<=2;k++)p.box(k*.018,.036,0,.007,.005,.068-.01*Math.abs(k),0xc1d5d6);
 return p.finish()
}
function lightbar(){
 const p=kit();p.box(0,0,0,.231,.042,.093,black);
 for(let i=-2;i<=2;i++)p.box(i*.043,.027,0,.035,.012,.057,0xb51e19);
 return p.finish()
}
export function motorDetail(root:T.Group,cars:Cars[],specs:Record<0|1,Shape>,feet:T.Vector3[][]){
 const scratch=new T.Matrix4(),turn=new T.Matrix4(),wheel=new T.Matrix4();
 const steelFinish=new T.MeshStandardMaterial({vertexColors:true,metalness:.71,roughness:.288});
 const lens=new T.MeshStandardMaterial({vertexColors:true,metalness:.37,roughness:.153});
 finishPart(steelFinish,'steel');finishPart(lens,'lens');
 function batch(g:T.BufferGeometry,mat:T.MeshStandardMaterial,count:number,part:string){
  const m=new T.InstancedMesh(g,mat,Math.max(1,count*cars.length));
  m.name='Harbour / '+part;m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  m.frustumCulled=false;m.receiveShadow=true;m.count=0;root.add(m);
  return m
 }
 const wheels=batch(hub(),steelFinish,4,'slotted rotors and split spokes');
 const calipers=batch(brake(),steelFinish,4,'steering brake callipers');
 const heads=batch(projector(),lens,2,'projector housings');
 const tails=batch(lightbar(),lens,2,'tail lenses');
 const meshes=[wheels,calipers,heads,tails],flip=new T.Matrix4().makeRotationX(Math.PI);
 const side=new T.Matrix4(),oblong=new T.Vector3(1.39,1,.728);
 return (view:T.Camera,world:T.Matrix4[],quality:string)=>{
  for(const m of meshes)m.count=0;
  const max=quality==='high'?54:quality==='low'?0:33;
  for(let i=0;i<cars.length;i++){
   const car=cars[i],body=world[i],e=body.elements,pos=view.position;
   if((e[12]-pos.x)**2+(e[13]-pos.y)**2+(e[14]-pos.z)**2>=max*max)continue;
   const spec=specs[car.model];
   wheel.makeRotationY(car.travel/spec.wheelRadius);
   const footprint=feet[car.model];
   for(let j=0;j<Math.min(4,footprint.length);j++){
    const contact=footprint[j];
    const s=Math.sign(contact.y);
    scratch.makeTranslation(contact.x,contact.y,contact.z+spec.wheelRadius).premultiply(body);
    if(contact.x>0)scratch.multiply(turn.makeRotationZ(car.steering));
    scratch.multiply(side.makeTranslation(0,s*.098,0));
    if(s<0)scratch.multiply(flip);
    calipers.setMatrixAt(calipers.count++,scratch);
    if(s<0)scratch.multiply(flip);
    scratch.multiply(wheel);
    if(s<0)scratch.multiply(flip);
    wheels.setMatrixAt(wheels.count++,scratch)
   }
   if(car.damageState==='disabled')continue;
   for(let j=0;j<2;j++){
    const dir=j?1:-1;
    for(let k=0;k<2;k++){
     if((car.lamps&(1<<(2*k+j)))===0)continue;
     const socket=k?spec.tail:spec.head,m=k?tails:heads;
     scratch.makeRotationZ(k?Math.PI/2:-Math.PI/2);
     if(!k&&car.model===1)scratch.scale(oblong);
     scratch.setPosition(socket.x+(k?.02:-.02),socket.y*dir,socket.z).premultiply(body);
     m.setMatrixAt(m.count++,scratch)
    }
   }
  }
  for(const m of meshes){m.visible=m.count>0;if(m.count)m.instanceMatrix.needsUpdate=true}
 }
}
