import * as THREE from 'three';
import type {PlayerContact} from './player';

/** Cosmetic feedback only. Combat and the destruction solver own every hit and body. */
export function createFX(scene:THREE.Scene,options:{sandbox?:boolean;reducedMotion?:boolean;world?:boolean}={}) {
  const sandbox=options.sandbox??(typeof location!=='undefined'&&new URLSearchParams(location.search).get('sandbox')==='1'&&new URLSearchParams(location.search).get('feel')==='1');
  const world=sandbox&&(options.world??(typeof location!=='undefined'&&new URLSearchParams(location.search).get('world')==='1'));
  const parent=new THREE.Group();parent.name='Spell feedback (cosmetic)';scene.add(parent);
  const reduced=options.reducedMotion??(typeof window!=='undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const max=reduced?56:176, maxRings=reduced?8:20, maxWards=3;
  const shardGeo=new THREE.OctahedronGeometry(1,0);
  const ringGeo=new THREE.RingGeometry(.955,1,72);
  ringGeo.rotateX(-Math.PI/2);
  const wardGeo=new THREE.IcosahedronGeometry(1,1);
  const shardMat=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:sandbox?.46:.86,depthWrite:false});
  const ringMat=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:sandbox?.29:.64,depthWrite:false,side:THREE.DoubleSide});
  const wardMat=new THREE.MeshBasicMaterial({color:0x98d9b7,transparent:true,opacity:sandbox?.075:.18,depthWrite:false,wireframe:!sandbox});
  const clouds=new THREE.InstancedMesh(shardGeo,shardMat,max);
  const rings=new THREE.InstancedMesh(ringGeo,ringMat,maxRings);
  const wards=new THREE.InstancedMesh(wardGeo,wardMat,maxWards);
  for(const mesh of [clouds,rings,wards]){mesh.frustumCulled=false;mesh.count=0;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);parent.add(mesh);}
  clouds.name=sandbox?'Non-debris magic airflow':'Ember shards';rings.name='Resonance waves';wards.name='Ward facets';
  // Short-lived original soft dust, emitted only at confirmed player
  // contact with an identified dusty surface. Real structural fragments
  // and collision dust continue to be owned by the imported solver.
  const dustMax=reduced?12:32,dustGeo=sandbox?new THREE.PlaneGeometry(1,1):null;
  const dustTex=(()=>{
    if(!sandbox)return null;
    const n=32,data=new Uint8Array(n*n*4);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const u=(x+.5)/n*2-1,v=(y+.5)/n*2-1,r=Math.hypot(u,v);
      const fleck=.76+.12*Math.sin(11*u+5*v)+.12*Math.cos(13*v-8*u);
      const i=(y*n+x)*4;data[i]=data[i+1]=data[i+2]=255;
      data[i+3]=Math.round(220*Math.max(0,1-r)**1.7*fleck);
    }
    const tex=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);tex.needsUpdate=true;tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearFilter;return tex;
  })();
  const dustMat=dustTex?new THREE.MeshBasicMaterial({map:dustTex,color:0xffffff,transparent:true,opacity:.27,depthWrite:false,side:THREE.DoubleSide}):null;
  const contactDust=dustGeo&&dustMat?new THREE.InstancedMesh(dustGeo,dustMat,dustMax):null;
  if(contactDust){contactDust.count=0;contactDust.frustumCulled=false;contactDust.instanceMatrix.setUsage(THREE.DynamicDrawUsage);contactDust.setColorAt(0,new THREE.Color(0xffffff));contactDust.instanceColor!.setUsage(THREE.DynamicDrawUsage);contactDust.name='Confirmed player-contact dust';parent.add(contactDust);}
  const dust=Array.from({length:dustMax},()=>({age:1,life:0,x:0,y:0,z:0,vx:0,vy:0,vz:0,size:0,yaw:0,tint:0}));
  let dustCursor=0,contactBursts=0,fieldCues=0;
  // Original restrained armor-motion exhaust. Each segment is the actual
  // collision-swept root movement, never a projected requested dash.
  const trailMax=reduced?12:38,trailGeo=world?new THREE.CylinderGeometry(.08,.29,1,5,1,true):null;
  const trailMat=trailGeo?new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.23,depthWrite:false,side:THREE.DoubleSide}):null;
  const trail=trailGeo&&trailMat?new THREE.InstancedMesh(trailGeo,trailMat,trailMax):null;
  if(trail){trail.count=0;trail.frustumCulled=false;trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);trail.name='Actual armor dash movement traces';parent.add(trail);}
  const traces=Array.from({length:trailMax},()=>({age:1,life:0,from:new THREE.Vector3(),to:new THREE.Vector3(),offset:new THREE.Vector3(),size:0,tint:0}));
  let trailIndex=0,trailSegments=0,canonicalCues=0;

  const dummy=new THREE.Object3D(), color=new THREE.Color();
  const dir=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),normal=new THREE.Vector3(),q=new THREE.Quaternion(),axis=new THREE.Quaternion();
  let rng=0x56a752e3;
  const random=()=>{rng=(Math.imul(1664525,rng)+1013904223)>>>0;return rng/4294967296;};
  const pools=Array.from({length:max},()=>({age:9,life:0,x:0,y:0,z:0,vx:0,vy:0,vz:0,rx:0,ry:0,rz:0,spin:0,size:0,stretch:1,tint:0,fall:0}));
  const waves=Array.from({length:maxRings},()=>({age:9,life:0,x:0,y:0,z:0,start:0,end:0,tint:0,q:new THREE.Quaternion()}));
  const domes=Array.from({length:maxWards},()=>({age:9,life:0,x:0,y:0,z:0}));
  let shardIndex=0,waveIndex=0,domeIndex=0;
  const burst=(pos:THREE.Vector3,n:number,speed:number,spread:number,size:number,palette:number[],out:THREE.Vector3|undefined,gravity:number)=>{
    const num=reduced?Math.max(2,Math.floor(n*.4)):n;
    for(let i=0;i<num;i++){
      const p=pools[shardIndex++%max];p.age=0;p.life=.25+random()*.45;
      const a=random()*Math.PI*2,side=random()*2-1,b=Math.sqrt(1-side*side);
      normal.set(Math.cos(a)*b,Math.abs(side)*.96+.06,Math.sin(a)*b);
      if(out && out.lengthSq()>.001){dir.copy(out).normalize();normal.multiplyScalar(spread).addScaledVector(dir,1-spread*.55).normalize();}
      const v=speed*(.24+.76*random());p.vx=normal.x*v;p.vy=normal.y*v;p.vz=normal.z*v;
      const d=size*(.1+random()*1.5);p.x=pos.x+normal.x*d;p.y=Math.max(.035,pos.y+normal.y*d);p.z=pos.z+normal.z*d;
      p.rx=random()*6.28;p.ry=random()*6.28;p.rz=random()*6.28;p.spin=(random()-.5)*7;
      p.size=size*(.55+.55*random());p.stretch=1.3+random()*2;p.tint=palette[Math.floor(random()*palette.length)];p.fall=gravity;
    }
  };
  const wave=(pos:THREE.Vector3,start:number,end:number,life:number,tint:number,surface?:THREE.Vector3,offset=0)=>{
    const w=waves[waveIndex++%maxRings];w.age=0;w.life=life;w.x=pos.x;w.y=Math.max(.06,pos.y+offset);w.z=pos.z;w.start=start;w.end=end;w.tint=tint;
    if(surface && surface.lengthSq()>.0001){normal.copy(surface).normalize();w.q.setFromUnitVectors(up,normal);}else w.q.identity();
  };
  const leaf=[0x4aad82,0x96e3b1,0xd9f7d2],silver=[0xa8cbca,0xcbefef,0x5f9299],gold=[0xbf8263,0xe7b88b,0xe8d6b4];
  const airPalette=[0x8eacaa,0xaab9aa,0xc9cbc2];
  const airflow=(pos:THREE.Vector3,n:number,r:number,inward:boolean,direction?:THREE.Vector3,palette=airPalette)=>{
    // These are small air-trace cues only. The count is unrelated to
    // captured objects; actual moving pieces are visible on their own.
    for(let i=0;i<(reduced?Math.min(n,5):n);i++){
      const p=pools[shardIndex++%max],a=random()*Math.PI*2,y=random()*2-1,b=Math.sqrt(1-y*y);
      normal.set(Math.cos(a)*b,y,Math.sin(a)*b);
      const dist=r*(.36+random()*.64),v=(inward?-1:1)*r*(1.6+random()*1.9);
      p.age=0;p.life=.21+random()*.29;
      p.x=pos.x+normal.x*dist;p.y=pos.y+normal.y*dist;p.z=pos.z+normal.z*dist;
      p.vx=normal.x*v;p.vy=normal.y*v;p.vz=normal.z*v;
      if(direction){dir.copy(direction).normalize();p.vx+=dir.x*r*1.2;p.vy+=dir.y*r*1.2;p.vz+=dir.z*r*1.2;}
      p.rx=random()*6.28;p.ry=random()*6.28;p.rz=random()*6.28;p.spin=(random()-.5)*4;
      p.size=.014+random()*.020;p.stretch=1.8+random()*2.1;p.tint=palette[Math.floor(random()*palette.length)];p.fall=0;
    }
  };
  const emitContact=(event:PlayerContact)=>{
    if(world&&trail&&event?.kind==='dashTrail'&&event.from&&event.to){
      const len=event.from.distanceTo(event.to);
      if(!Number.isFinite(len)||len<.02||len>2.6)return false;
      dir.subVectors(event.to,event.from).normalize();normal.crossVectors(dir,up).normalize();
      if(normal.lengthSq()<.1)normal.set(1,0,0);
      // Two narrow exhaust wisps beside the actual armor, not a cloned body.
      for(let i=0;i<(reduced?1:2);i++){
        const p=traces[trailIndex++%trailMax];p.age=0;p.life=reduced?.13:.24;p.from.copy(event.from);p.to.copy(event.to);
        p.offset.copy(normal).multiplyScalar(i===0?-.20:.20);p.offset.y+=.92+i*.18;
        p.size=.18+i*.025;p.tint=i===0?0x316e45:0x8abca2;
      }
      trailSegments++;return true;
    }
    if(!sandbox||!contactDust||!event?.grounded||!Number.isFinite(event.position.x+event.position.y+event.position.z+event.strength)||
      event.normal.y<.40||!['landing','footstep','dash'].includes(event.kind)||!['asphalt','stone','grass'].includes(event.surface))return false;
    const count=event.kind==='landing'?(reduced?3:7):event.kind==='dash'?(reduced?2:4):1;
    let emitted=false;const tint=event.surface==='grass'?0x8e785f:0xa6a29b;
    for(let i=0;i<count;i++){
      let p:typeof dust[number]|undefined;
      for(let k=0;k<dustMax;k++){const q=dust[dustCursor++%dustMax];if(q.age>=q.life){p=q;break;}}
      if(!p)continue;
      const a=random()*Math.PI*2,v=.14+random()*(.20+event.strength*.50),radius=.06+random()*.13;
      p.age=0;p.life=.20+random()*.22;p.x=event.position.x+Math.cos(a)*radius;p.y=event.position.y+.055;p.z=event.position.z+Math.sin(a)*radius;
      p.vx=Math.cos(a)*v;p.vz=Math.sin(a)*v;p.vy=.04+random()*.15;p.size=(event.kind==='footstep'?.09:.14)*(1+event.strength);
      p.yaw=random()*6.28;p.tint=tint;emitted=true;
    }
    if(emitted)contactBursts++;return emitted;
  };
  const emit=(kind:string,pos:THREE.Vector3,direction?:THREE.Vector3)=>{
    if(!pos||!Number.isFinite(pos.x+pos.y+pos.z))return;
    if(world){
      // Canonical Doom science/sorcery vocabulary, not copied elemental
      // spell glyphs. All contact/destruction remains owned by gameplay.
      const sorcery=[0x183426,0x30654a,0x75c697],dark=[0x111c19,0x234538,0x517761],bright=[0x3d9361,0x89d9a0,0xbbf0ca];
      switch(kind){
        case'mysticBolt':canonicalCues++;airflow(pos,7,.24,false,direction,bright);wave(pos,.08,.36,.16,0x65b989,direction);return;
        case'barrierStart':canonicalCues++;airflow(pos,10,.45,true,undefined,sorcery);return;
        case'barrierBlock':canonicalCues++;airflow(pos,13,.62,false,direction,bright);return;
        case'bindAcquire':fieldCues++;canonicalCues++;airflow(pos,10,.68,true,undefined,dark);return;
        case'gravityAcquire':fieldCues++;canonicalCues++;airflow(pos,21,1.7,true,undefined,sorcery);return;
        case'bindHold':fieldCues++;canonicalCues++;airflow(pos,5,.42,true,undefined,dark);return;
        case'gravityPull':fieldCues++;canonicalCues++;airflow(pos,10,1.2,true,undefined,sorcery);return;
        case'bindThrow':case'bindRelease':fieldCues++;canonicalCues++;airflow(pos,12,.75,false,direction,dark);return;
        case'gravityRelease':fieldCues++;canonicalCues++;airflow(pos,19,1.35,false,direction,bright);wave(pos,.17,1.7,.30,0x547d65,direction);return;
        case'absorbEnergy':canonicalCues++;airflow(pos,16,.75,true,undefined,bright);return;
        case'redirectEnergy':canonicalCues++;airflow(pos,15,.35,false,direction,bright);wave(pos,.09,.94,.26,0x76c69d,direction);return;
        case'apparitionSurge':canonicalCues++;airflow(pos,16,.65,false,direction,dark);return;
        case'surgeContact':canonicalCues++;airflow(pos,16,.9,false,direction,dark);return;
        case'stasisStart':canonicalCues++;return;
        case'stasisRelease':canonicalCues++;airflow(pos,7,.42,false,undefined,[0x668d88,0x99c7bc,0xc3dcd6]);return;
        case'sentinelCommand':canonicalCues++;airflow(pos,4,.22,false,direction,sorcery);return;
        // The confirmed slot-8 impact cue owns its energy front. Do not layer
        // a second generic green burst over actual source fracture residue.
        case'amplifiedSorcery':canonicalCues++;return;
      }
    }
    if(sandbox){
      switch(kind){
        case'gravityAcquire':fieldCues++;airflow(pos,18,1.7,true);return;
        case'gravityPull':fieldCues++;airflow(pos,9,1.25,true);return;
        case'gravityRelease':fieldCues++;airflow(pos,18,1.3,false,direction);wave(pos,.13,1.7,.25,0xa9b5b1,direction);return;
        case'chargeBegin':airflow(pos,5,.13,true);return;
        case'chargeRelease':airflow(pos,5,.18,false,direction);return;
        case'rupture':airflow(pos,13,1.1,false,direction);wave(pos,.15,1.5,.28,0xb5b6b0,direction);return;
        case'raze':airflow(pos,14,1.25,false,direction);wave(pos,.18,2.05,.30,0x9ba4a2,direction);return;
        case'reconstruct':airflow(pos,11,1.5,true);wave(pos,1.2,.12,.30,0x9fb9aa);return;
        case'bolt':airflow(pos,4,.12,false,direction);return;
        case'hit':airflow(pos,6,.26,false,direction);return;
        case'enemyHit':airflow(pos,5,.25,false,direction);return;
        case'pulse':airflow(pos,14,1.2,false);wave(pos,.22,2.8,.36,0xb6c0b8);return;
        case'ultimate':airflow(pos,20,1.8,false);wave(pos,.32,4.4,.43,0xb4bcb0);return;
      }
    }
    switch(kind){
      case'bolt':burst(pos,9,4,.35,.034,leaf,direction,1.5);if(direction)wave(pos,.06,.35,.19,0xa8e9ba,direction);break;
      case'hit':burst(pos,17,6,.95,.05,leaf,direction,5);if(direction)wave(pos,.10,.82,.27,0x85d7a9,direction);break;
      case'enemyHit':burst(pos,16,4,.85,.045,gold,direction,5);if(direction)wave(pos,.1,.67,.23,0xcfa887,direction);break;
      case'shield':{const w=domes[domeIndex++%maxWards];w.age=0;w.life=.62;w.x=pos.x;w.y=Math.max(1,pos.y);w.z=pos.z;burst(pos,12,2,.8,.034,silver,undefined,.8);wave(pos,.42,1.32,.4,0xabcdbb);break;}
      case'pulse':wave(pos,.28,5.4,.53,0x9adab0);if(!reduced)wave(pos,.2,3.8,.64,0x508e7c,undefined,.09);burst(pos,26,8,1,.068,leaf,undefined,6);break;
      case'ultimate':wave(pos,.34,9.4,.82,0xb2dbb0);if(!reduced){wave(pos,.28,6.5,.7,0x4e9a78,undefined,.2);wave(pos,.65,7.8,.98,0x789e95,undefined,.09);}
        burst(pos,50,12,1,.088,[...leaf,...silver],undefined,7);break;
    }
  };
  const update=(dt:number)=>{
    const d=Math.min(.08,Math.max(0,Number.isFinite(dt)?dt:0));let i=0;
    for(const p of pools){if(p.age>=p.life)continue;p.age+=d;if(p.age>=p.life)continue;
      const t=p.age/p.life,fade=Math.max(0,1-t*t);p.vy-=p.fall*d;p.vx*=1-d*1.8;p.vz*=1-d*1.8;
      p.x+=p.vx*d;p.y+=p.vy*d;p.z+=p.vz*d;if(p.y<.035){p.y=.035;p.vy=0;p.vx*=.75;p.vz*=.75;}
      p.ry+=d*p.spin;p.rx+=d*p.spin*.7;
      dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(p.rx,p.ry,p.rz);dummy.scale.set(p.size*.65*fade,p.size*p.stretch*fade,p.size*.8*fade);
      dummy.updateMatrix();clouds.setMatrixAt(i,dummy.matrix);color.setHex(p.tint).multiplyScalar(.55+.45*fade);clouds.setColorAt(i,color);i++;
    }
    clouds.count=i;if(i){clouds.instanceMatrix.needsUpdate=true;if(clouds.instanceColor)clouds.instanceColor.needsUpdate=true;}
    i=0;for(const w of waves){if(w.age>=w.life)continue;w.age+=d;if(w.age>=w.life)continue;
      const t=w.age/w.life,r=THREE.MathUtils.lerp(w.start,w.end,1-(1-t)*(1-t));
      dummy.position.set(w.x,w.y,w.z);dummy.quaternion.copy(w.q);dummy.scale.setScalar(r);dummy.updateMatrix();rings.setMatrixAt(i,dummy.matrix);
      color.setHex(w.tint).multiplyScalar(1-.84*t);rings.setColorAt(i,color);i++;
    }
    rings.count=i;if(i){rings.instanceMatrix.needsUpdate=true;if(rings.instanceColor)rings.instanceColor.needsUpdate=true;}
    i=0;for(const w of domes){if(w.age>=w.life)continue;w.age+=d;if(w.age>=w.life)continue;const t=w.age/w.life,s=1.2*Math.min(1,.65+t*3)*(1-.15*t*t);
      dummy.position.set(w.x,w.y,w.z);q.setFromAxisAngle(up,t*.3);axis.setFromAxisAngle(normal.set(1,0,0),.23);dummy.quaternion.copy(q).multiply(axis);dummy.scale.set(s,s*1.12,s);
      dummy.updateMatrix();wards.setMatrixAt(i++,dummy.matrix);
    }wards.count=i;if(i)wards.instanceMatrix.needsUpdate=true;
    if(trail){
      i=0;for(const p of traces){if(p.age>=p.life)continue;p.age+=d;if(p.age>=p.life)continue;
        const t=p.age/p.life,fade=1-t;dir.subVectors(p.to,p.from);const length=dir.length();
        if(length<.01)continue;
        dummy.position.copy(p.from).lerp(p.to,.50).add(p.offset);
        dummy.quaternion.setFromUnitVectors(up,dir.normalize());
        dummy.scale.set(p.size*fade,length*(.6+.4*fade),p.size*fade);dummy.updateMatrix();trail.setMatrixAt(i,dummy.matrix);
        color.setHex(p.tint).multiplyScalar(.45+.55*fade);trail.setColorAt(i++,color);
      }trail.count=i;if(i){trail.instanceMatrix.needsUpdate=true;if(trail.instanceColor)trail.instanceColor.needsUpdate=true;}
    }
    if(contactDust){
      i=0;
      for(const p of dust){
        if(p.age>=p.life)continue;p.age+=d;if(p.age>=p.life)continue;
        const t=p.age/p.life,fade=1-t;p.x+=p.vx*d;p.y+=p.vy*d;p.z+=p.vz*d;
        dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(-.35,p.yaw,.15);
        dummy.scale.set(p.size*(.7+t*1.20)*fade,p.size*(.45+t*.75)*fade,1);
        dummy.updateMatrix();contactDust.setMatrixAt(i,dummy.matrix);color.setHex(p.tint).multiplyScalar(.67+.33*fade);
        contactDust.setColorAt(i++,color);
      }
      contactDust.count=i;if(i){contactDust.instanceMatrix.needsUpdate=true;contactDust.instanceColor!.needsUpdate=true;}
    }
  };
  const reset=()=>{for(const p of [...pools,...waves,...domes,...dust,...traces])p.age=p.life;clouds.count=0;rings.count=0;wards.count=0;if(contactDust)contactDust.count=0;if(trail)trail.count=0;trailIndex=0;trailSegments=0;canonicalCues=0;shardIndex=0;waveIndex=0;domeIndex=0;dustCursor=0;contactBursts=0;fieldCues=0;};
  const stats=()=>({sandbox,world,dashTraces:trail?.count??0,trailSegments,canonicalCues,airMotes:clouds.count,waves:rings.count,wards:wards.count,contactDust:contactDust?.count??0,contactBursts,fieldCues});
  return {emit,emitContact,update,reset,stats,dispose(){reset();scene.remove(parent);for(const m of [clouds,rings,wards])m.dispose();trail?.dispose();trailGeo?.dispose();trailMat?.dispose();contactDust?.dispose();dustGeo?.dispose();dustMat?.dispose();dustTex?.dispose();shardGeo.dispose();ringGeo.dispose();wardGeo.dispose();shardMat.dispose();ringMat.dispose();wardMat.dispose();}};
}
