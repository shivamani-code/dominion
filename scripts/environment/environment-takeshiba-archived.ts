import * as THREE from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";

export async function buildEnvironment(scene: THREE.Scene): Promise<{colliders:THREE.Box3[];spawn:THREE.Vector3;label:string}> {
  const district=new THREE.Group(); district.name="Sovereign Quay";
  scene.add(district);
  const colliders:THREE.Box3[]=[];
  const batches=new Map<string,{m:THREE.MeshStandardMaterial,matrices:THREE.Matrix4[]}>();
  function box(x:number,y:number,z:number,w:number,h:number,d:number,hex:string,metal=0,emit=false) {
    const key=hex+"-"+metal+"-"+emit;
    if(!batches.has(key)) batches.set(key,{m:new THREE.MeshStandardMaterial({color:hex,roughness:metal>.6?.4:.84,metalness:metal,emissive:emit?hex:"#000000",emissiveIntensity:emit?.55:0}),matrices:[]});
    batches.get(key)!.matrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion(),new THREE.Vector3(w,h,d)));
  }
  box(0,-.54,0,380,.50,380,"#565b5c");
  box(0,-.22,0,148,.4,148,"#45474a");
  // Four lanes and flush pedestrian plaza; no colliding surfaces in the destruction site.
  for(const side of [-1,1]){
    box(side*17.5,-.013,0,9,.016,132,"#292e34");
    box(0,-.013,side*40,132,.016,9,"#292e34");
    for(let z=-61;z<62;z+=6) if(Math.abs(Math.abs(z)-40)>5)box(side*17.5,.004,z,.10,.008,2.5,"#d2c5a0");
    for(let x=-61;x<62;x+=6) if(Math.abs(Math.abs(x)-17.5)>4)box(x,.004,side*40,2.5,.008,.10,"#d2c5a0");
    for(const z of [-31,30])for(let t=0;t<9;t++)box(side*17.5,.009,z+t*.62,7.9,.009,.29,"#c7c8bf");
    for(const z of [-46,-24,-2,20,42]){
      const x=side*22.5;box(x,2.65,z,.13,5.3,.13,"#3c4953",.70);box(x-side*.62,5.26,z,1.36,.12,.25,"#455461",.7);box(x-side*.63,5.18,z,.96,.038,.14,"#f3d69d",.1,true);
      box(side*23.8,.045,z+1.4,1.4,.09,2,"#73777a");for(let j=0;j<6;j++)box(side*23.8,.095,z+.67+j*.27,1.1,.015,.08,"#40464a");
    }
    for(const x of [-9,0,9])for(const z of [31.6,-30.9])box(x,.043,z,7.4,.032,.12,"#b2a27a",.4);
  }
  
  
  for(const [x,z] of [[-11,9],[11,9],[-11,-4],[11,-4],[-11,24],[11,24]]){
    for(let j=0;j<4;j++)box(x,.46,z+j*.105,2.35,.085,.085,"#986e48");
    for(const k of [-.86,.86])box(x+k,.22,z+.16,.12,.42,.39,"#414d53",.72);
  }

  // Transit stops, bollards and planted beds pattern the perimeter, never the center.
  const shrubs:{x:number;y:number;z:number;s:number;t:number}[]=[];
  for(const side of [-1,1])for(const z of [-29,-8,17,31]){
    const x=side*11.3;box(x,.25,z,2.1,.50,3.8,"#666d72");
    box(x,.508,z,1.93,.02,3.63,"#554c40");
    for(let n=0;n<11;n++){const r=Math.sin(n*77.37+z)*.5+.5;shrubs.push({x:x+(r-.5)*1.4,y:.68+r*.1,z:z-1.44+n*.29,s:.5+r*.25,t:n});}
    for(const zz of [-2.3,2.3]){box(side*12.55,.355,z+zz,.22,.71,.22,"#58656a",.4);box(side*12.55,.60,z+zz,.225,.06,.225,"#c8a45e",.25);}
  }
  const foliage=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.96}),shrubs.length);
  shrubs.forEach((o,i)=>{foliage.setMatrixAt(i,new THREE.Matrix4().compose(new THREE.Vector3(o.x,o.y,o.z),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),o.t*1.8),new THREE.Vector3(o.s,o.s*.73,o.s*.85)));
    foliage.setColorAt(i,new THREE.Color(["#344633","#293a2d","#425439","#35472c","#45533a"][o.t%5]!));});
  foliage.receiveShadow=true;foliage.castShadow=true;district.add(foliage);
  for(const [x,z] of [[23.8,-13],[-23.8,15]]){
    for(const d of [-1.8,1.8])box(x,1.35,z+d,.12,2.7,.12,"#485c60",.6);
    box(x,2.75,z,2.40,.13,4.25,"#435a5b",.52);
    box(x,2.67,z,2.38,.025,4.2,"#ddb77d",.35,true);
    box(x+Math.sign(x)*.43,.59,z,1.05,.10,3.3,"#846a4b");
    for(const d of [-1.2,1.2])box(x+Math.sign(x)*.45,.28,z+d,.12,.54,.36,"#586369",.45);
  }
  function signage(top:string,bottom:string,x:number,z:number,dir:number){
    const c=document.createElement('canvas');c.width=512;c.height=148;const g=c.getContext('2d');if(!g)return;
    g.fillStyle='#193230';g.fillRect(0,0,512,148);g.fillStyle='#d6b97a';g.fillRect(0,0,512,5);g.fillRect(0,0,10,148);
    g.fillStyle='#e9e5d6';g.font='bold 39px Arial';g.fillText(top,20,60);g.fillStyle='#acbdb0';g.font='bold 23px Arial';g.fillText(bottom,21,115);
    const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;const sign=new THREE.Mesh(new THREE.PlaneGeometry(2.7,.78),new THREE.MeshStandardMaterial({map:tex,roughness:.75,side:THREE.DoubleSide}));
    sign.position.set(x,2.21,z);sign.rotation.y=dir;district.add(sign);box(x,1.02,z,.10,1.97,.10,"#465357",.55);
  }
  signage("SOVEREIGN QUAY","01   /   PORT TRANSIT",12.6,-6,.14);signage("WEST GATE","02   /   CIVIC DISTRICT",-12.6,-25,-.14);

  // Original merchant arcades form the detailed street-level layer in front of
  // the surveyed blocks. The source geometry is never sold as an authored shop.
  function arcade(x:number,z:number,yaw:number,title:string,sub:string,palette:string,span:number,bays:number){
    const X=Math.cos(yaw),Z=Math.sin(yaw);const P=(u:number,v:number)=>[x+X*u+Z*v,z-Z*u+X*v];
    const panel=(u:number,y:number,v:number,w:number,h:number,d:number,col:string,met=0,em=false)=>{
      const [xx,zz]=P(u,v);box(xx,y,zz,Math.abs(X)*w+Math.abs(Z)*d,h,Math.abs(Z)*w+Math.abs(X)*d,col,met,em);
    };
    panel(0,.10,-.85,span,.2,2.4,"#797773");panel(0,1.75,-1.18,span,3.5,1.55,"#565754");
    panel(0,3.45,-.03,span+.35,.33,1.28,palette,.33);
    panel(0,3.17,.40,span+.28,.13,1.4,"#565c57",.4);panel(0,3.09,.91,span,.034,.11,"#dab978",.25,true);
    const bw=span/bays;
    for(let i=0;i<bays;i++){const u=-span*.5+bw*(i+.5);
      panel(u,1.62,-.32,bw-.15,2.63,.13,(i%3?"#273d42":"#4c5551"),.48);
      panel(u,2.64,-.22,bw-.28,.43,.06,"#697e80",.45);
      panel(u,2.36,-.13,bw-.12,.07,.13,"#777066",.63);panel(u,1.03,-.16,bw-.14,.045,.09,"#857e6c",.62);
      panel(u-bw*.5,1.61,-.12,.105,2.93,.27,palette,.52);
      if(i%3===0){
        panel(u-.07,1.45,-.10,.052,2.23,.16,"#afa88e",.64);panel(u-.21,1.1,-.007,.044,.50,.060,"#c8ac76",.66);
      }
    }
    for(const u of [-span*.5+.14,span*.5-.14])panel(u,1.7,.09,.25,3.4,.42,"#737771",.22);
    const c=document.createElement('canvas');c.width=960;c.height=128;const g=c.getContext('2d');if(g){
      g.fillStyle=palette;g.fillRect(0,0,960,128);g.fillStyle='#c8ad74';g.fillRect(0,2,960,3);g.fillStyle='#efe3c7';g.textBaseline='middle';g.font='bold 55px Georgia';g.fillText(title,31,64);
      g.fillStyle='#dbcaa5';g.textAlign='right';g.font='24px Arial';g.fillText(sub,936,71);
      const tx=new THREE.CanvasTexture(c);tx.colorSpace=THREE.SRGBColorSpace;tx.anisotropy=4;
      const sign=new THREE.Mesh(new THREE.PlaneGeometry(span*.91,.91),new THREE.MeshStandardMaterial({map:tx,roughness:.69,emissive:0x291e12,emissiveIntensity:.2}));
      const [xx,zz]=P(0,.65);sign.position.set(xx,3.45,zz);sign.rotation.y=yaw;district.add(sign);
    }
    const [xx,zz]=P(0,-.81);colliders.push(new THREE.Box3(new THREE.Vector3(xx-(Math.abs(X)*span+Math.abs(Z)*2)*.5,0,zz-(Math.abs(Z)*span+Math.abs(X)*2)*.5),new THREE.Vector3(xx+(Math.abs(X)*span+Math.abs(Z)*2)*.5,3.65,zz+(Math.abs(Z)*span+Math.abs(X)*2)*.5)));
  }
  arcade(-25,-11,Math.PI/2,"PORT HOUSE","COFFEE   /   06","#323e37",12,5);
  arcade(25,-13,-Math.PI/2,"ATELIER NINE","BOOKS   /   OBJECTS","#59433b",13.5,6);
  arcade(-24,12,Math.PI/2,"METRO HALL","PORT ENTRANCE","#3b4e52",11.5,5);
  arcade(24,15,-Math.PI/2,"QUAY EXCHANGE","EAST DISTRICT","#463f37",11.5,5);
  arcade(-16,-45.4,0,"VALE & CO.","EST.   1962","#334539",13,5);
  arcade(14,-45.4,0,"GALLERY 07","EXHIBITIONS","#534538",12,5);
  const geom=new THREE.BoxGeometry();
  for(const b of batches.values()){const mesh=new THREE.InstancedMesh(geom,b.m,b.matrices.length);b.matrices.forEach((mt,i)=>mesh.setMatrixAt(i,mt));mesh.receiveShadow=true;district.add(mesh);}

  // Photo-scanned CC0 materials projected in metres to preserve real texel density.
  const terrainTextures=new Map<string,{image:THREE.Texture;normal:THREE.Texture}>();
  await Promise.all(["asphalt_04","pavement_04","concrete_floor_02"].map(async name=>{
    const tl=new THREE.TextureLoader();const [image,normal]=await Promise.all(["Diffuse","nor_gl"].map(suf=>tl.loadAsync("/assets/environment/"+name+"-"+suf+".jpg")));
    for(const tx of [image,normal]){tx.wrapS=THREE.RepeatWrapping;tx.wrapT=THREE.RepeatWrapping;tx.anisotropy=4;}
    image.colorSpace=THREE.SRGBColorSpace;terrainTextures.set(name,{image,normal});
  })).catch(()=>console.warn("District ground is using a flat material fallback."));
  function surface(x:number,z:number,w:number,d:number,y:number,key:string,scale:number,tint:number){
    const tex=terrainTextures.get(key);if(!tex)return;
    const geometry=new THREE.PlaneGeometry(w,d);const uv=geometry.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w/scale,uv.getY(i)*d/scale);
    const m=new THREE.MeshStandardMaterial({map:tex.image,normalMap:tex.normal,normalScale:new THREE.Vector2(.38,.38),roughness:.87,color:tint});
    const plane=new THREE.Mesh(geometry,m);plane.rotation.x=-Math.PI*.5;plane.position.set(x,y,z);plane.receiveShadow=true;district.add(plane);
  }
  surface(0,0,380,380,-.274,"asphalt_04",6.0,0x818991);
  surface(0,0,148,148,-.012,"concrete_floor_02",5.5,0xbbbcc0);
  surface(0,0,25.7,71.4,-.008,"pavement_04",3.5,0xffffff);
  for(const side of [-1,1]){
    surface(side*17.5,0,9,132,-.003,"asphalt_04",4.3,0x90949a);
    surface(0,side*40,132,9,-.002,"asphalt_04",4.3,0x90949a);
    surface(side*23.6,0,3,71.4,-.007,"pavement_04",3,0xffffff);
  }
  let label="Sovereign Quay / street layout";
  try {
    const response=await fetch("/assets/environment/manifest.json");if(!response.ok)throw Error("environment asset manifest unavailable");
    const manifest=await response.json() as {models:string[]};if(!manifest.models.length)throw Error("empty city kit");
    const loader=new GLTFLoader();
    const models=await Promise.all(manifest.models.map(async name=>(await loader.loadAsync("/assets/environment/"+name)).scene));
    // Keep human-scale frontages on the inner ring. The larger surveyed
    // office towers sit beyond it instead of being miniaturized as shop houses.
    // [lot x,z, footprint max x,z, yaw, model, maxScale]
    const near=[410,326,406,325,403,324,410,326];
    const far=[197,277,254,311,233,94,129,403];
    const proto=(id:number)=>Math.max(0,manifest.models.indexOf("takeshiba-"+id+".glb"));
    const lots:number[][]=[];
    for(const s of [-1,1])for(const [j,z] of [-52,-28,-8,13,33,55].entries())
      lots.push([s*34.5,z,18,17,s*Math.PI/2,proto(near[(j+(s>0?3:0))%8]),1.1]);
    for(const s of [-1,1])for(const [j,x] of [-15,6,28].entries())
      lots.push([x,s*53.5,18,16,s>0?Math.PI:0,proto(near[(j+(s>0?5:3))%8]),.95]);
    for(const s of [-1,1])for(const [j,z] of [-53,-26,2,29,54].entries())
      lots.push([s*61,z,26,24,s*Math.PI/2,proto(far[(j+(s<0?1:4))%8]),1]);
    for(const s of [-1,1])for(const [j,x] of [-76,-45,-12,23,62].entries())
      lots.push([x,s*(j%2?89:103),32,28,(j%3)*Math.PI*.5,proto(s<0 && j===2?404:far[(j+(s>0?2:0))%8]),1]);
    for(const s of [-1,1])for(const [j,z] of [-60,-16,30,73].entries())
      lots.push([s*(j%2?89:101),z,33,33,j*Math.PI*.5,proto(far[(j+6)%8]),1]);
    lots.forEach(([x,z,w,d,r,id,cap],i)=>{
      const m=models[id%models.length].clone(true);m.rotation.y=r;
      const b=new THREE.Box3().setFromObject(m);const size=b.getSize(new THREE.Vector3());const factor=Math.min(w/size.x,d/size.z,cap);m.scale.setScalar(factor);
      b.setFromObject(m);const c=b.getCenter(new THREE.Vector3());m.position.set(x-c.x,-b.min.y,z-c.z);
      m.traverse(o=>{if(o instanceof THREE.Mesh){o.receiveShadow=true;o.castShadow=i<18;}});
      district.add(m); b.setFromObject(m);colliders.push(b);
    });label="Sovereign Quay / Takeshiba architecture";
  }catch(err){console.warn("Sovereign Quay: source architecture did not load",err);}
  return {colliders,spawn:new THREE.Vector3(0,0,8),label};
}
