// Native source-buffer CPU verification: no browser or fabricated car geometry.
import * as T from 'three';
import {createServer} from 'vite';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
const stage=path.resolve('.');
const source='public/assets/environment-town10/town10-v6.gltf',g=JSON.parse(await readFile(source,'utf8')),bin=await readFile(path.join(path.dirname(source),g.buffers[0].uri));
const types={5121:[Uint8Array,1],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]},n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function arr(i){const a=g.accessors[i],v=g.bufferViews[a.bufferView],[C,b]=types[a.componentType],size=n[a.type],offset=bin.byteOffset+(v.byteOffset??0)+(a.byteOffset??0);if(v.byteStride&&v.byteStride!==size*b)throw Error('Interleaved source accessor not covered');return new C(bin.buffer,offset,a.count*size);}
const scene=new T.Scene(),root=new T.Group(),stageRoot=new T.Group();root.name='CARLA Town10HD / original authored layout';scene.add(root);root.add(stageRoot);
const mats=new Map(),sourceCounts=[];const authoredTextureMarkers=new Map();
for(const modelName of ['SM_MiniCooperS','SM_SeatLeon']){
 const m=g.meshes.find(x=>x.name===modelName),parent=new T.Group();parent.name=modelName+'_(-2, -5)';stageRoot.add(parent);let count=0;
 for(const p of m.primitives){
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(arr(p.attributes.POSITION),3));
  if(p.attributes.NORMAL!==undefined)geometry.setAttribute('normal',new T.BufferAttribute(arr(p.attributes.NORMAL),3));
  if(p.attributes.TEXCOORD_0!==undefined)geometry.setAttribute('uv',new T.BufferAttribute(arr(p.attributes.TEXCOORD_0),2));
  geometry.setIndex(new T.BufferAttribute(arr(p.indices),1));count+=geometry.index.count/3;
  let mat=mats.get(p.material);if(!mat){mat=new T.MeshStandardMaterial();mat.name=g.materials[p.material].name;const c=g.materials[p.material].pbrMetallicRoughness?.baseColorFactor;if(c)mat.color.setRGB(...c.slice(0,3));if(/^MI_BodyWStaticMesh[47]$/.test(mat.name)){const md=g.materials[p.material],base=g.images[g.textures[md.pbrMetallicRoughness.baseColorTexture.index].extensions.EXT_texture_webp.source].uri,normal=g.images[g.textures[md.normalTexture.index].extensions.EXT_texture_webp.source].uri;mat.map=new T.Texture();mat.normalMap=new T.Texture();mat.map.name=base;mat.normalMap.name=normal;authoredTextureMarkers.set(mat.name,{mat,base,normal,map:mat.map,normalMap:mat.normalMap})}mats.set(p.material,mat)}
  parent.add(new T.Mesh(geometry,mat));
 }sourceCounts.push(count);
}
scene.updateMatrixWorld(true,true);
const vite=await createServer({root:stage,configFile:false,server:{middlewareMode:true,hmr:false,watch:null}});
const report={checks:{},samples:0,maxSteeringError:0,maxRearSwivel:0,litSockets:0,wrongSockets:0};
try{
 const {createCityTraffic}=await vite.ssrLoadModule('/src/city-traffic.ts');
 const t=createCityTraffic(scene,'medium','day',()=>[],undefined),cam=new T.PerspectiveCamera(60,16/9,.07,350),player=new T.Vector3(0,50,0);
 cam.position.set(0,3,7);cam.lookAt(0,1,0);
 const lamps=scene.getObjectByName('Actual front lamp sockets');
 const m=new T.Matrix4(),mInv=new T.Matrix4(),basis=new T.Matrix4(),axis=new T.Vector3(),q=new T.Quaternion(),v=new T.Vector3(),scale=new T.Vector3(),tint=new T.Color(),orange=new T.Color(0xff9a17);
 const wheels=[0,1].map(model=>Array.from({length:4},(_,k)=>scene.getObjectByName('Traffic actual rotating wheel '+(model?'SM_SeatLeon_':'SM_MiniCooperS_')+k)));
 let max=0,frontSamples=0,rearSamples=0,disabledLightCount=0;
 for(let i=0;i<480;i++){
   t.step(1/30,player);t.render(cam,player);
   if(i%4)continue;
   const bodies=t.navigationBodies(),cars=t.cars(),time=t.stats().time,indices=[0,0];
   for(let j=0;j<cars.length;j++){
     const c=cars[j],b=bodies[j],n=indices[c.model]++;mInv.makeRotationFromQuaternion(b.rotation.clone().invert()); 
     for(let k=0;k<4;k++){const mesh=wheels[c.model][k];mesh.getMatrixAt(n,m);basis.multiplyMatrices(mInv,m);axis.set(0,1,0).transformDirection(basis);
       const swivel=Math.atan2(-axis.x,axis.y);if(k>=2){report.maxSteeringError=Math.max(report.maxSteeringError,Math.abs(swivel-c.steering));frontSamples++;max=Math.max(max,Math.abs(swivel))}
       else{report.maxRearSwivel=Math.max(report.maxRearSwivel,Math.abs(swivel));rearSamples++}
     }
     const blink=((time+c.lampPhase)%.83)<.40;
     for(let side=0;side<2;side++){lamps.getMatrixAt(j*2+side,m);const on=Math.abs(m.determinantAffine())>1e-7;
       const expected=blink&&c.signal===(side?1:-1);
       if(on)report.litSockets++;if(on!==expected)report.wrongSockets++;
       if(on){lamps.getColorAt(j*2+side,tint);if(Math.abs(tint.r-orange.r)+Math.abs(tint.g-orange.g)+Math.abs(tint.b-orange.b)>.0001)report.wrongSockets++;}
     }
     report.samples++;
   }
 }
 report.checks.frontAxlesMatchSim=max>.20&&frontSamples>6000&&report.maxSteeringError<.00002;
 report.checks.rearAxlesDoNotSteer=rearSamples>6000&&report.maxRearSwivel<.00002;
 report.checks.exactSideDayAmber=report.litSockets>100&&report.wrongSockets===0;
 report.checks.noNewDrawBatch=t.stats().batches===41&&t.stats().rotatingWheelBatches===16;
 report.maxObservedSwivel=max;report.sourceTriangles=sourceCounts;
}finally{await vite.close();console.log(JSON.stringify(report,null,2));if(Object.values(report.checks).some(v=>!v))process.exitCode=1;}
