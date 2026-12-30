import * as T from 'three';import {buildEnvironment} from '/src/environment.ts';
const scene=new T.Scene;scene.background=new T.Color('#bacddd');const map=await buildEnvironment(scene);map.collisionMesh.updateMatrixWorld(true);
const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(1000,680);r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.12;document.body.append(r.domElement);
const light=new T.DirectionalLight(0xffe8c9,3.1);light.position.set(-15,40,22);scene.add(new T.HemisphereLight(0xddeef8,0xa39c94,1.7),light);const cam=new T.PerspectiveCamera(57,1000/680,.1,400);cam.position.set(0,3.3,14);cam.lookAt(2.2,2.1,-4);r.render(scene,cam);
const ray=new T.Raycaster();
function floor(x,z){ray.set(new T.Vector3(x,1.1,z),new T.Vector3(0,-1,0));ray.far=1.7;const hits=ray.intersectObject(map.collisionMesh,true);return hits[0]?{name:hits[0].object.name,y:hits[0].point.y}:null;}
const rows=[];for(let z=-8;z<=17;z+=2){const row=[];for(let x=-7;x<=8;x+=2){const v=floor(x,z);row.push(v?Math.round(v.y*100):'X');}rows.push([z,row]);}
let tri=0;map.collisionMesh.traverse(o=>{if(o.isMesh)tri+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3});window.environmentTest={spawn:floor(0,8),enemy:floor(1.8,-3),props:map.destructionOptions.objects.map(o=>o.name),calls:r.info.render.calls,triangles:r.info.render.triangles,collisionTriangles:tri,rows};
