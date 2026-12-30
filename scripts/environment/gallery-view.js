import * as T from 'three';import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
const fs=await(await fetch('/assets/environment/manifest.json')).json();const r=new T.WebGLRenderer({preserveDrawingBuffer:true,antialias:true});r.setSize(350,280);r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1;const gl=new GLTFLoader;
for(const file of fs.models){
 const s=new T.Scene;s.background=new T.Color(0xb2c5d4);s.add(new T.HemisphereLight(0xfff3e5,0x5d6776,1.5));const light=new T.DirectionalLight(0xffeccf,2.2);light.position.set(-4,5,4);s.add(light);
 const b=(await gl.loadAsync('/assets/environment/'+file)).scene;s.add(b);const bb=new T.Box3().setFromObject(b),sz=bb.getSize(new T.Vector3),c=bb.getCenter(new T.Vector3);
 const fr=Math.max(sz.x*.73+sz.z*.41,sz.y*.9);const cam=new T.PerspectiveCamera(38,350/280,.1,5000);cam.position.copy(c).add(new T.Vector3(.68,.18,1).normalize().multiplyScalar(fr*1.9));cam.lookAt(c);r.render(s,cam);
 const fig=document.createElement('figure'),img=document.createElement('img'),cap=document.createElement('figcaption');img.src=r.domElement.toDataURL('image/jpeg',.8);cap.textContent=file;fig.append(img,cap);document.body.append(fig);
}
document.body.dataset.done="1";
