import * as T from 'three';
import type {BattleFrame} from './battle-ledger.ts';
import './battle-map.css';
type Pin={id:string;p:readonly number[];hp:number;kind?:'soldier'|'robot'|'mech'|'tank'|'drone'|'heavyDrone'|'gunship'};type Goal={position:{x:number;y:number;z:number};label:string};
/** An original navigational schematic based on actual source collision geometry. */
export function createBattleMap(root:HTMLElement,source:T.Object3D,bounds:T.Box3){
 const el=document.createElement('div');el.className='battle-map';el.innerHTML='<div class="bm-caption"><b>DISTRICT</b><span>N ↑</span></div><canvas width="216" height="216" aria-label="City navigation map"></canvas><div class="bm-scale">CITY WATCH / 75 M</div>';root.appendChild(el);
 const canvas=el.querySelector('canvas')!,ctx=canvas.getContext('2d')!,atlas=document.createElement('canvas');atlas.width=atlas.height=640;const a=atlas.getContext('2d')!;
 const world=bounds.clone(),spanX=world.max.x-world.min.x,spanZ=world.max.z-world.min.z,tx=(v:number)=>(v-world.min.x)/spanX*640,tz=(v:number)=>(v-world.min.z)/spanZ*640;
 const box=new T.Box3(),size=new T.Vector3();let roads=0,structures=0;const footprints:{x:number;y:number;w:number;h:number;kind:0|1|2}[]=[];
 source.updateMatrixWorld(true);source.traverse(o=>{const m=o as T.Mesh;if(!m.isMesh)return;const g=m.geometry;if(!g.boundingBox)g.computeBoundingBox();if(!g.boundingBox)return;box.copy(g.boundingBox).applyMatrix4(m.matrixWorld);if(!box.intersectsBox(world))return;box.getSize(size);const name=String(m.userData.sourceName??m.name??'')+' '+String(m.userData.sourceMaterial??'');if(!Number.isFinite(size.x+size.z+size.y)||size.x<.2||size.z<.2||size.x*size.z>35000)return;let kind:0|1|2;if(/road|lane|asphalt|marking/i.test(name)&&box.min.y<1&&size.y<3){kind=0;roads++}else if(/sidewalk|curb|pave|ground|grass/i.test(name)&&box.min.y<1&&size.y<3){kind=1;roads++}else if(box.min.y<4&&size.y>1.9&&size.x>.5&&size.z>.5&&size.x*size.z<3500){kind=2;structures++}else return;footprints.push({x:tx(box.min.x),y:tz(box.min.z),w:Math.max(.8,tx(box.max.x)-tx(box.min.x)),h:Math.max(.8,tz(box.max.z)-tz(box.min.z)),kind});});
 a.fillStyle='#091716';a.fillRect(0,0,640,640);for(const kind of [1,0,2] as const){a.fillStyle=kind===0?'#2f4942':kind===1?'#21332c':'#0d201a';for(const p of footprints)if(p.kind===kind){a.fillRect(p.x,p.y,p.w,p.h);if(kind===2&&p.w>3&&p.h>3){a.strokeStyle='#677d6f';a.lineWidth=.7;a.strokeRect(p.x,p.y,p.w,p.h)}}}
 let last=0,draws=0;const radius=58;
 function update(now:number,player:T.Vector3,forward:T.Vector3,units:readonly Pin[],battle:BattleFrame,goal?:Goal,paused=false,worldGoal?:Goal){if(paused||now-last<105)return;last=now;draws++;const w=canvas.width,h=canvas.height,range=radius+Math.min(42,Math.max(0,player.y*.55)),scale=w/(range*2),cropW=range*2/spanX*640,cropH=range*2/spanZ*640;
 ctx.fillStyle='#0c1c19';ctx.fillRect(0,0,w,h);ctx.save();ctx.beginPath();ctx.arc(w/2,h/2,w/2-2,0,Math.PI*2);ctx.clip();ctx.drawImage(atlas,tx(player.x)-cropW/2,tz(player.z)-cropH/2,cropW,cropH,0,0,w,h);const pixel=(x:number,z:number)=>[(x-player.x)*scale+w/2,(z-player.z)*scale+h/2];
 ctx.fillStyle='#b35c41';for(const p of battle.ground)if(p.changed>0){const [x,y]=pixel(p.center[0],p.center[2]);ctx.fillRect(x-4,y-3,8,6)}
 const seen=new Set<number>();ctx.fillStyle='#aa6245';for(let i=battle.releases.length-1;i>=0&&seen.size<80;i--){const q=battle.releases[i];if(q.actor===undefined||seen.has(q.actor))continue;seen.add(q.actor);const [x,y]=pixel(q.point[0],q.point[2]);ctx.fillRect(x-2,y-2,4,4)}
 for(const pin of units){
   if(pin.hp<=0)continue;const [x,y]=pixel(pin.p[0],pin.p[2]);ctx.save();ctx.translate(x,y);
   const kind=pin.kind??'drone';ctx.strokeStyle='#171c19';ctx.lineWidth=1.1;
   if(kind==='soldier'){ctx.fillStyle='#f9ba7a';ctx.beginPath();ctx.arc(0,0,2.7,0,Math.PI*2)}
   else if(kind==='robot'){ctx.fillStyle='#f9a15c';ctx.beginPath();ctx.rect(-3,-3,6,6)}
   else if(kind==='tank'){ctx.fillStyle='#e1a061';ctx.beginPath();ctx.rect(-5,-3.5,10,7)}
   else if(kind==='mech'){ctx.fillStyle='#ff633e';ctx.rotate(Math.PI/4);ctx.beginPath();ctx.rect(-4,-4,8,8)}
   else {ctx.fillStyle=kind==='gunship'?'#e95035':kind==='heavyDrone'?'#ff8454':'#ffa76a';const r=kind==='gunship'?6:kind==='heavyDrone'?4.7:3.5;
     ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(r,r*.65);ctx.lineTo(0,r*.3);ctx.lineTo(-r,r*.65);ctx.closePath();}
   ctx.fill();ctx.stroke();ctx.restore();
 }
 if(worldGoal&&(!goal||Math.hypot(worldGoal.position.x-goal.position.x,worldGoal.position.z-goal.position.z)>1)){const [px,py]=pixel(worldGoal.position.x,worldGoal.position.z),dx=px-w/2,dy=py-h/2,d=Math.hypot(dx,dy),k=Math.min(1,(w/2-13)/Math.max(1,d));ctx.save();ctx.translate(w/2+dx*k,h/2+dy*k);ctx.strokeStyle='#ffd392';ctx.lineWidth=1.5;ctx.strokeRect(-4,-4,8,8);ctx.restore()}
 if(goal){const [px,py]=pixel(goal.position.x,goal.position.z),dx=px-w/2,dy=py-h/2,d=Math.hypot(dx,dy),k=Math.min(1,(w/2-13)/Math.max(1,d));ctx.save();ctx.translate(w/2+dx*k,h/2+dy*k);ctx.rotate(Math.PI/4);ctx.fillStyle='#baf5cd';ctx.fillRect(-4,-4,8,8);ctx.restore()}
 ctx.translate(w/2,h/2);ctx.rotate(Math.atan2(forward.x,-forward.z));ctx.fillStyle='#fff5d8';ctx.strokeStyle='#14251d';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(6,7);ctx.lineTo(0,4);ctx.lineTo(-6,7);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
 ctx.strokeStyle='#527464';ctx.lineWidth=2;ctx.beginPath();ctx.arc(w/2,h/2,w/2-2,0,Math.PI*2);ctx.stroke();el.querySelector('.bm-scale')!.textContent='CITY WATCH / '+Math.round(range)+' M';}
 return {update,stats:()=>({roads,structures,draws}),dispose(){el.remove()}};
}
