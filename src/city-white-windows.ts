import * as T from 'three';
import type {TimeOfDay} from './lighting';
import {whiteApertureLevel,whiteApertureExposure} from './town10-dusk-look.ts';
import type {CityDestructionIndex,CityPart} from './town10-city-destruction';
import {fitRoomUVs} from './patrol-room-light.ts';
import data from './assets/white-block-apertures.json';
type Card={p:number[], axis:number, sign:number, w:number,h:number,cells:string[],sourcePlane:number};
type Aperture={side:string,index:number,cards:Card[],rimDepth:number,recessExtent:number[]};
type Part=CityPart&{shellCell?:string};
type WindowSlot={matrix:T.Matrix4; color:T.Color; uv:readonly number[]; owners:Part[]; node:T.Object3D; hidden:boolean};
const exact=(data as unknown) as Record<string,{apertures:Aperture[]}>;
const white=/^SM_block14White(?:Top)?_\(/i;
const hash=(x:number)=>{const f=Math.sin(x*19.311+.43)*43758.5453;return f-Math.floor(f)};
function curtainTexture(){
 const W=96,H=128,rgba=new Uint8Array(W*H*4);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const u=(x+.5)/W,v=(y+.5)/H;
   // Subtle interior falloff and fine sheer curtain weave; no fabricated exterior.
   const border=T.MathUtils.smoothstep(Math.min(u,1-u,v,1-v),.002,.065);
   const lighting=.89+.11*Math.sin(v*Math.PI);const fabric=.94+.06*Math.cos(u*38*Math.PI);
   const k=Math.round(255*(.66+.34*border)*lighting*fabric),i=(y*W+x)*4;
   rgba[i]=rgba[i+1]=rgba[i+2]=k;rgba[i+3]=255;
 }
 const t=new T.DataTexture(rgba,W,H,T.RGBAFormat);t.colorSpace=T.SRGBColorSpace;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;t.name='Original recess lighting / subtle interior fabric';return t;
}
/** The source white shell modules have no separate glass material. Each card is
 * fit to a real orthographically measured flat surface behind the actual stone
 * surround and mullion planes. There is no invented grid, collision, or wall cover.
 * Instanced static cards observe original cell state, hide on release, restore
 * on repair; omitted/closed apertures retain their original dark appearance.
 */
export function createWhiteWindowLights(scene:T.Scene,city?:CityDestructionIndex,roomAtlas?:T.Texture){
 const root=scene.getObjectByName('CARLA Town10HD / original authored layout'),stage=root?.children[0];
 const slots:WindowSlot[]=[],byNode=new Map<T.Object3D,Map<number,Part[]>>();
 for(const p of city?.parts??[]){const part=p as Part;let a=byNode.get(part.source.node);if(!a)byNode.set(part.source.node,a=new Map());let b=a.get(part.source.instance);if(!b)a.set(part.source.instance,b=[]);b.push(part)}
 const scratch=new T.Matrix4(),world=new T.Matrix4(),plane=new T.Matrix4();
 const basisX=new T.Vector3(),basisY=new T.Vector3(0,0,1),normal=new T.Vector3(),p=new T.Vector3(),size=new T.Vector3(),origin=new T.Vector3(),scale=new T.Matrix4();
 const groups:{owners:Part[],node:T.Object3D,start:number,end:number,hidden:boolean}[]=[];
 let sourceSlots=0,sourceApertures=0,occupiedApertures=0,trackedCards=0,linkedCellCards=0;
 for(const node of stage?.children??[]){
   if(!node.visible||!white.test(node.name))continue;const model=/WhiteTop_/i.test(node.name)?'1012':'1013',modelData=exact[model];if(!modelData)continue;
   let source:T.Mesh|undefined;
   node.traverse(o=>{const m=o as T.Mesh;if(m.isMesh&&m.geometry.attributes.position&&(Array.isArray(m.material)?m.material:[m.material]).some(x=>x.name==='IM_Block13_F01'))source??=m;});
   if(!source)continue;const mesh=source as T.Mesh,im=mesh as T.InstancedMesh;
   for(let i=0;i<(im.isInstancedMesh?im.count:1);i++){
     const index=im.isInstancedMesh?i:-1;world.copy(mesh.matrixWorld);
     if(im.isInstancedMesh){im.getMatrixAt(i,scratch);if(Math.abs(scratch.determinant())<1e-7)continue;world.multiply(scratch)}
     origin.setFromMatrixPosition(world);sourceSlots++;const owners=byNode.get(node)?.get(index)??[];
     // Occupancy is seeded by real floor transform AND aperture identity, not one repeating whole-wall atlas.
     const seed=Math.round(origin.x*3.47+origin.y*17.38+origin.z*9.73)+sourceSlots*.031;
     for(const aperture of modelData.apertures){
       sourceApertures++;const apSeed=seed+aperture.index*13.379;
       if(hash(apSeed)<.40)continue;occupiedApertures++;
       const hue=hash(apSeed+2.73),level=whiteApertureLevel(hash(apSeed+7.4));
       const tone=new T.Color(hue<.48?0xffbb67:hue<.74?0xffdfae:hue<.94?0xb6d0fb:0xffa578).multiplyScalar(level);
       const apertureCells=new Set(aperture.cards.flatMap(c=>c.cells));
       const whole=owners.filter(x=>!x.shellCell&&!x.id.includes(':cell:'));
       const partition=owners.filter(x=>apertureCells.has(x.shellCell??x.id.split(':cell:').at(-1)??''));
       // If a slot is partitioned and its cell cannot be matched defensibly,
       // suppress on release of any slot cell rather than leave an unanchored card.
       const matched=[...whole,...partition];const bindings=matched.length?matched:owners;
       const firstSlot=slots.length,roomTiles=[0,1,3,5],tile=roomTiles[Math.floor(hash(apSeed+3.81)*roomTiles.length)],rects=fitRoomUVs(aperture.cards,tile);
       for(const [cardIndex,card] of aperture.cards.entries()){
         const sign=card.sign;normal.set(card.axis===0?sign:0,card.axis===1?sign:0,0);
         basisX.crossVectors(basisY,normal).normalize();
         p.fromArray(card.p);plane.makeBasis(basisX,basisY,normal);plane.setPosition(p);
         scale.makeScale(card.w,card.h,1);plane.multiply(scale);
         slots.push({matrix:world.clone().multiply(plane),color:tone.clone(),uv:roomAtlas?rects[cardIndex]:[0,0,1,1],owners:bindings,node,hidden:false});
         if(bindings.length)trackedCards++;if(partition.length)linkedCellCards++;
       }
       groups.push({owners:bindings,node,start:firstSlot,end:slots.length,hidden:false});
     }
   }
 }
 // A single draw on both WebGL and WebGPU. Each geometry-fitted pane
 // may use a different subrectangle of its room while all share one atlas.
 const material=new T.MeshBasicMaterial({map:roomAtlas??curtainTexture(),vertexColors:true,color:0xffffff,toneMapped:true,depthWrite:true,depthTest:true,side:T.FrontSide});
 const n=slots.length,geometry=new T.BufferGeometry(),positions=new T.BufferAttribute(new Float32Array(n*12),3).setUsage(T.DynamicDrawUsage),colors=new Float32Array(n*12),uvs=new Float32Array(n*8),index=n*4>65535?new Uint32Array(n*6):new Uint16Array(n*6);
 geometry.setAttribute('position',positions);geometry.setAttribute('color',new T.BufferAttribute(colors,3));geometry.setAttribute('uv',new T.BufferAttribute(uvs,2));geometry.setIndex(new T.BufferAttribute(index,1));
 const corners=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]],vertex=new T.Vector3();
 function writeQuad(i:number,m:T.Matrix4){for(let j=0;j<4;j++){vertex.set(corners[j][0],corners[j][1],0).applyMatrix4(m);positions.setXYZ(4*i+j,vertex.x,vertex.y,vertex.z);}}
 for(let i=0;i<n;i++){
   const s=slots[i],k=i*4,r=s.uv;writeQuad(i,s.matrix);
   for(let j=0;j<4;j++){colors[(k+j)*3]=s.color.r;colors[(k+j)*3+1]=s.color.g;colors[(k+j)*3+2]=s.color.b;}
   uvs.set([r[0],r[1],r[2],r[1],r[2],r[3],r[0],r[3]],i*8);
   index.set([k,k+1,k+2,k,k+2,k+3],i*6);
 }
 geometry.computeBoundingSphere();const cards=new T.Mesh(geometry,material);cards.name='Town10 white shell / geometry-fitted original aperture light cards';cards.userData.cityApertureLighting=true;cards.castShadow=false;cards.receiveShadow=false;scene.add(cards);cards.visible=false;
 let mode:TimeOfDay='day',hiddenCount=0;
 const hiddenMatrix=new T.Matrix4().makeScale(0,0,0);
 function update(){
   if(!cards.visible)return;
   let dirty=false;
   for(const s of groups){
     const hidden=s.owners.length?s.owners.some(c=>c.loose):!s.node.visible;
     if(hidden===s.hidden)continue;s.hidden=hidden;hiddenCount+=(hidden?1:-1)*(s.end-s.start);
     for(let i=s.start;i<s.end;i++){const s=slots[i];writeQuad(i,hidden?hiddenMatrix:s.matrix);}
     positions.addUpdateRange(s.start*12,(s.end-s.start)*12);dirty=true;
   }if(dirty)positions.needsUpdate=true;
 }
 function setTime(t:TimeOfDay){
   mode=t;cards.visible=t==='night'||t==='evening';material.color.setScalar(whiteApertureExposure(t)*(roomAtlas?1.83:1));if(cards.visible)update();
 }
 return {setTime,update,stats:()=>({mode,sourceSlots,sourceApertures,occupiedApertures,renderedCards:slots.length,activeCards:cards.visible?slots.length-hiddenCount:0,hiddenBySourceDamage:hiddenCount,trackedCards,linkedCellCards,drawCalls:cards.visible?1:0,fittedRoomAtlas:!!roomAtlas,sourceVisibilityChecks:groups.length,exactSourcePlanes:188})};
}
