import * as T from 'three';import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';import {DRACOLoader} from 'three/examples/jsm/loaders/DRACOLoader.js';
const s=new T.Scene;s.background=new T.Color(0xbacddd);
const l=new GLTFLoader;const d=new DRACOLoader;d.setDecoderPath('/assets/environment-bistro/draco/');d.setWorkerLimit(4);l.setDRACOLoader(d);
const b=(await l.loadAsync('/assets/environment-bistro/bistro-exterior.glb')).scene;s.add(b);const camera=new T.PerspectiveCamera(54,1000/680,.1,400);const hemi=new T.HemisphereLight(0xd9ebff,0xa39a8d,1.35);s.add(hemi);const sun=new T.DirectionalLight(0xffe3be,2.85);sun.position.set(-43,51,-26);s.add(sun,sun.target);
const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(1000,680);r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=.91;document.body.append(r.domElement);
function look(x,y,z,ax,ay,az){camera.position.set(x,y,z);camera.lookAt(ax,ay,az);r.render(s,camera);}
window.look=look;look(-6,86,4,0,0,0);window.ready={drawCalls:r.info.render.calls,triangles:r.info.render.triangles,objects:b.children.length,bounds:new T.Box3().setFromObject(b).getSize(new T.Vector3()).toArray()};
