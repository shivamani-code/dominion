import * as T from 'three';import {buildEnvironment} from '/src/environment.ts';
const scene=new T.Scene;scene.background=new T.Color('#b9c9d1');const view=await buildEnvironment(scene);
const c=await(await fetch('/assets/environment/manifest.json')).json();const area=new T.Box3(new T.Vector3(-8,0,-24),new T.Vector3(8,18,-12));
const hits=view.colliders.filter(b=>b.intersectsBox(area)).length;const point=view.colliders.filter(b=>b.containsPoint(view.spawn.clone().add(new T.Vector3(0,1.1,0)))).length;
const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(960,640);r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=.88;document.body.append(r.domElement);
const light=new T.DirectionalLight(0xffebd6,2.0);light.position.set(-15,40,22);scene.add(new T.HemisphereLight(0xddeef8,0x808681,1.3),light);const cam=new T.PerspectiveCamera(55,1.5,.1,400);cam.position.set(4,38,57);cam.lookAt(0,4,-13);r.render(scene,cam);
window.environmentTest={label:view.label,spawn:view.spawn.toArray(),spawnOverlaps:point,reservedOverlaps:hits,structures:view.colliders.length,uniqueMeshes:c.models.length,uniqueAssetBytes:c.provenance.reduce((s,b)=>s+b.size,0),drawCallsThisOverview:r.info.render.calls,visibleTrianglesThisOverview:r.info.render.triangles,backend:r.getContext().getParameter(r.getContext().VERSION),camera:cam.position.toArray()};
