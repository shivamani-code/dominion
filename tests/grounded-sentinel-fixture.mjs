import * as T from 'three';
import {createCombat} from '../src/combat.ts';
import {createMapNavigation} from '../src/player-navigation.ts';
import {createMutableSurface} from '../src/mutable-surface.ts';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
export async function fixture({spawn=V(-7,0,0),player=V(8,0,0),walls=[]}={}){
 const scene=new T.Scene(),parent=new T.Group(),collision=new T.Group();
 const road=new T.Mesh(new T.PlaneGeometry(24,14,12,7),new T.MeshStandardMaterial());road.rotation.x=-Math.PI/2;
 parent.add(road);parent.updateMatrixWorld(true);
 // Compact test-only analogue using precisely the game's real mutable
 // source clipping/collision data and actual Rapier navigation query.
 const patch=createMutableSurface(road,[],new T.Box3(V(-5,-.01,-5),V(5,.01,5)),parent);
 for(const m of patch.staticMeshes)collision.add(new T.Mesh(m.geometry,new T.MeshBasicMaterial()));
 collision.userData.mutableSourceSurface=patch;
 for(const b of walls){const dim=b.getSize(V()),center=b.getCenter(V()),m=new T.Mesh(new T.BoxGeometry(dim.x,dim.y,dim.z),new T.MeshBasicMaterial());m.position.copy(center);collision.add(m)}
 const nav=await createMapNavigation({surface:collision,bounds:new T.Box3(V(-12,-3,-7),V(12,3,7))});
 const forward=V(-1,0,0),eye=()=>player.clone().add(V(0,1.7,0)),actor={position:player,forward,aimPoint:n=>eye().addScaledVector(forward,n),raycastWorld:nav.ray,cast(){},prepareCast(){},releaseCast(){},cancelCast(){},castOrigin:out=>out?.copy(player).add(V(0,1.3,0))??player.clone().add(V(0,1.3,0))};
 const c=createCombat(scene,actor,()=>0,()=>{},()=>walls,spawn,false,{feel:true,sandbox:true,world:true,applyWorldField:()=>({affected:0,released:0,load:0}),releaseWorldField:()=>{}});
 await c.enemyReady;c.toggleSandboxOpponent();
 function sample(){const s=c.getSandboxState(),p=V(...s.robotPosition),ray=nav.ray(p.clone().add(V(0,2.5,0)),V(0,-1,0),5),floor=ray!==undefined?p.y+2.5-ray:null;return {p:p.toArray(),floor,gap:floor===null?null:p.y-floor,phase:s.enemyPhase,health:c.getState().health,active:s.opponentEnabled,ground:s.sentinelGrounding}}
 function advance(n,each=6){const rows=[];for(let i=0;i<n;i++){c.update(1/60);if(i%each===0)rows.push(sample())}return rows;}
 function aimMachine(){const s=c.getSandboxState();forward.copy(V(...s.robotPosition).add(V(0,1.15,0))).sub(eye()).normalize();}
 return {c,scene,actor,patch,nav,sample,advance,aimMachine,dispose(){c.dispose();nav.dispose()}};
}
export async function runFixture(){
 const result={};
 {
 const f=await fixture();try{
  f.patch.deform(V(0,0,0),4.2,1.5);
  const rows=f.advance(720);result.approach={patch:f.patch.stats(),rows,final:f.sample(),maxGap:Math.max(...rows.map(s=>s.gap??0)),minGap:Math.min(...rows.map(s=>s.gap??0))};
 }finally{f.dispose()}
 }
 {
 const f=await fixture({spawn:V(0,0,0),player:V(6.3,0,0)});try{
  const before=f.sample();f.patch.deform(V(0,0,0),3.5,1.4);
  const rows=f.advance(75);result.drop={patch:f.patch.stats(),before,rows,final:f.sample(),maxGap:Math.max(...rows.map(s=>s.gap??0))};
 }finally{f.dispose()}
 }
 return result;
}
