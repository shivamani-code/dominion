// QA camera, never included by the game. Normal input creates the ray and its
// consequences. Only the camera handed to the WebGPU draw is substituted.
export async function mountObserver(page,beam){
 if(!beam)throw Error('No live ray to observe');
 await page.evaluate(async b=>{
   const url=performance.getEntriesByType('resource').map(e=>e.name).find(x=>/\/three_webgpu\.js(?:\?|$)/.test(x));
   if(!url)throw Error('Could not locate the native renderer module');
   const {WebGPURenderer:R,Vector3:V,PerspectiveCamera:C}=await import(url);
   const p=R.prototype,own=Object.hasOwn(p,'render'),render=p.render;
   const a=new V().fromArray(b.start),end=new V().fromArray(b.point),axis=end.clone().sub(a),length=axis.length();axis.normalize();
   const center=a.clone().lerp(end,.44);center.y-=.16;
   const side=axis.clone().cross(new V(0,1,0)).normalize(),cam=new C(50,1,.07,290);
   cam.position.copy(center).addScaledVector(side,Math.max(7,length*.79)).addScaledVector(axis,-length*.28);cam.position.y+=1.8;
   cam.lookAt(center);cam.updateMatrixWorld(true);let frames=0;
   p.render=function(scene,normal){if(!scene?.isScene||!normal?.isPerspectiveCamera)return render.call(this,scene,normal);
     if(cam.aspect!==normal.aspect){cam.aspect=normal.aspect;cam.updateProjectionMatrix();}
     frames++;return render.call(this,scene,cam);
   };
   window.__laserObserverDone=()=>{if(own)p.render=render;else delete p.render;delete window.__laserObserverDone;
     return {frames,origin:a.toArray(),target:end.toArray(),distance:length,camera:cam.position.toArray(),cameraOnly:true,
       note:'Developer observation angle on the live native world; normal gameplay aim, simulation, lights, and presenter remain active. Not the playable follow camera.'};
   };
 },beam);
}
