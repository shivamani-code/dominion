import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';import * as T from 'three';import ts from 'typescript';import {pathToFileURL} from 'node:url';import path from 'node:path';
import {roomStyle,ROOM_STYLES,fitRoomUVs,loadRoomLights} from '../src/patrol-room-light.ts';
import {createPracticalBank} from '../src/patrol-practical-bank.ts';
import {TOWN10_DUSK,roomLightTint,roomLightExposure} from '../src/town10-dusk-look.ts';
import {finishTownMaterials,heroSkyExposure} from '../src/city-finish.ts';import {createTownDaylight} from '../src/lighting.ts';
const town=JSON.parse(fs.readFileSync('public/assets/environment-town10/town10-v6.gltf')),cards=JSON.parse(fs.readFileSync('src/assets/white-block-apertures.json'));
test('All six original baked 3D scenes are distinct, dim surfaces and directional practicals survive the real packed WebPs',()=>{
 const ids=new Set(),sizes=[];for(const name of ROOM_STYLES){const f='src/assets/patrol-room-'+name+'.webp',file=fs.readFileSync(f),raw=execFileSync('ffmpeg',['-v','error','-i',f,'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-']);
  assert.equal(raw.length,128*128*3);const green=[];for(let i=1;i<raw.length;i+=3)green.push(raw[i]);green.sort((a,b)=>a-b);
  assert.ok(green[Math.floor(green.length*.95)]-green[Math.floor(green.length*.05)]>67,name);ids.add(crypto.createHash('sha256').update(file).digest('hex'));sizes.push(file.length);}
 const total=sizes.reduce((a,b)=>a+b,0)+fs.statSync('src/assets/patrol-fitted-room-atlas.webp').size;assert.equal(ids.size,6);assert.ok(total<130000,total);console.log('Seven shipped WebPs bytes',total);
});
test('Real glTF ON materials are matched; OFF, shell, glass, detached, and an unrelated emissive fixture are never selected',()=>{
 const names=town.materials.map(m=>m.name),selected=names.filter(roomStyle),not=names.filter(n=>/off|glass/i.test(n));
 assert.ok(selected.length>=12);assert.equal(new Set(selected.map(roomStyle)).size,6);for(const n of [...not,'MI_HotelRoom_02 / severed unpowered source room','M_LightBox','MI_Road_01'])assert.equal(roomStyle(n),undefined,n);
 const primitives=town.meshes.flatMap(m=>m.primitives).filter(p=>roomStyle(names[p.material]));assert.ok(primitives.every(p=>p.attributes.TEXCOORD_0!==undefined));console.log('Matched source card materials/primitives',selected.length,primitives.length);
});
test('Every pane projects onto a shared room within the padded atlas tile, including mirrored source faces',()=>{
 let count=0;for(const e of Object.values(cards))for(const a of e.apertures)for(let tile=0;tile<6;tile++){const uv=fitRoomUVs(a.cards,tile);assert.equal(uv.length,a.cards.length);for(const r of uv){assert.ok(r[0]<r[2]&&r[1]<r[3]);assert.ok(r[0]>(tile%3)/3&&r[2]<(tile%3+1)/3);assert.ok(r[1]>1-(Math.floor(tile/3)+1)/2&&r[3]<1-Math.floor(tile/3)/2);count++;}if(a.cards.length>1)assert.ok(new Set(uv.map(r=>r.join())).size>1);}
 console.log('Per-tile source pane projections checked',count);
});
test('Missing optional room artwork is isolated, existing glass/room geometry remains available',async()=>{
 const art=await loadRoomLights(async url=>{if(url.includes('study')||url.includes('fitted-room'))throw Error('fixture 404');return new T.Texture()});
 assert.equal(art.atlas,undefined);assert.equal(art.rooms.size,5);assert.ok(!art.rooms.has('study'));
});
test('Visible source lamps remain anchored, fade before relocating, and never use more than three physical lights',()=>{
 const sockets=Array.from({length:14},(_,i)=>({head:{x:i*10,y:6,z:0},radius:7})),b=createPracticalBank(sockets);let prev=[],swaps=0;
 for(let frame=0;frame<720;frame++){const p={x:frame*.16,y:0,z:0};if(frame%8===0)b.select(p,3);
  const live=b.step(1/60);assert.ok(live.filter(x=>x.gain>0).length<=3);assert.equal(new Set(live.filter(x=>x.source>=0).map(x=>x.source)).size,live.filter(x=>x.source>=0).length);
  live.forEach((s,i)=>{assert.ok(s.gain<=1&&s.gain>=0);if(prev[i]&&s.source!==prev[i].source){assert.ok(prev[i].gain<.13&&s.gain<.09);swaps++;}});prev=live.map(s=>({...s}));}
 assert.ok(swaps>5);b.clear();assert.ok(b.step(1/60).every(s=>s.gain===0&&s.source===-1));
 b.select({x:22,y:0,z:0},1);for(let i=0;i<70;i++)b.step(1/60);assert.equal(b.step(0).filter(s=>s.gain===1).length,1);
});
test('Evening uses actual measured low solar direction, strongly differentiated warm windows, cool office, realistic distance haze',()=>{
 const rig=createTownDaylight(new T.Scene(),new T.HemisphereLight(),new T.DirectionalLight(),new T.DirectionalLight(),'world','evening');
 const d=rig.stats().direction;assert.ok(d[1]>.08&&d[1]<.13&&d[0]<-.5&&d[2]>.45);
 assert.match(rig.stats().sky,/qwantani_sunset/);
 const p=rig.stats().duskPhotometry,t=dist=>Math.exp(-p.fogDensity*p.fogDensity*dist*dist);
 assert.ok(t(15)>.98&&t(95)>.62&&t(95)<.72&&t(190)<.22);
 const warm=new T.Color(roomLightTint('MI_HotelRoom_01')),cool=new T.Color(roomLightTint('MI_SkyScraper_ON2'));assert.ok(warm.r/warm.b>3&&cool.b/cool.r>1.6);
 assert.ok(roomLightExposure('MI_HotelRoom_01','night',.4)>roomLightExposure('MI_HotelRoom_01','evening',.4));
 assert.ok(TOWN10_DUSK.sunIntensity>=1.5);
});
test('Changing from dusk or night restores the original day shadow, without a second quality switch',()=>{
 const scene=new T.Scene(),h=new T.HemisphereLight(),s=new T.DirectionalLight(),r=new T.DirectionalLight();scene.add(h,s,s.target,r);const rig=createTownDaylight(scene,h,s,r,'world','day');rig.setQuality('medium');const original=[s.shadow.intensity,s.shadow.radius];for(const phase of ['night','evening','morning']){rig.setTime(phase);rig.setTime('day');assert.deepEqual([s.shadow.intensity,s.shadow.radius],original);}
});
test('Actual player finish entry applies only photographic indirect light to existing hero slots, no geometry, source color or emissive change',async()=>{
 const sc=new T.Scene(),actor=new T.Group(),other=new T.Group();actor.name='DoomVisual';sc.add(actor,other);sc.environment=new T.Texture();sc.environmentRotation.y=.72;const cloth=new T.MeshPhysicalMaterial({name:'material_6',color:0x123818}),plate=new T.MeshPhysicalMaterial({name:'material_8',color:0x667070}),wall=new T.MeshStandardMaterial({name:'wall'}),geom=new T.BoxGeometry();actor.add(new T.Mesh(geom,cloth),new T.Mesh(geom,plate));other.add(new T.Mesh(geom,wall));
 const before=cloth.color.getHex(),em=cloth.emissive.getHex();const finish=await finishTownMaterials(sc,'low','evening');assert.equal(cloth.envMap,sc.environment);assert.equal(plate.envMap,sc.environment);assert.equal(cloth.envMapRotation.y,.72);assert.equal(wall.envMap,null);
 assert.ok(cloth.envMapIntensity>plate.envMapIntensity);assert.equal(cloth.envMapIntensity,heroSkyExposure('evening','cloth'));const sky=new T.Texture();sc.environment=sky;await finish.setTime('night');assert.equal(cloth.envMap,sky);
 await finish.setTime('morning');assert.equal(cloth.envMap,null);assert.equal(cloth.color.getHex(),before);assert.equal(cloth.emissive.getHex(),em);assert.ok(actor.children.every(o=>o.geometry===geom));assert.equal(finish.stats().runtimeReflectionCaptures,0);
});
test('Entry module uses one fitted room draw, real source ownership on fracture/repair, clean fallback and exact day/night restoration',async()=>{
 // CPU-only fixture: lower TS and Vite's two static asset imports, without
 // booting the dev server or reading anyone's desktop. Shader/runtime source unmodified.
 const tmp=fs.mkdtempSync(path.resolve('tests/.city-fixture-')),urls=s=>pathToFileURL(path.resolve('src',s)).href;
 function prepare(input,out){let src=fs.readFileSync('src/'+input,'utf8');src=src.replace("from './city-white-windows'","from './white.mjs'").replaceAll(/from '(\.\/[^']+\.ts)'/g,(_,s)=>"from '"+urls(s)+"'").replace("from './assets/white-block-apertures.json'","from '"+urls('assets/white-block-apertures.json')+"' with {type:'json'}");
 const glob=Object.fromEntries(fs.readdirSync('src/assets').filter(n=>n.startsWith('street-display-')&&n.endsWith('.webp')).map(n=>['./assets/'+n,urls('assets/'+n)]));src=src.replace(/import\.meta\.glob\('[^']+',\{[^}]*\}\)/g,JSON.stringify(glob));
 fs.writeFileSync(path.join(tmp,out),ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);}
 const old=T.TextureLoader.prototype.loadAsync;
 T.TextureLoader.prototype.loadAsync=async function(url){const t=new T.Texture();t.name=String(url);return t;};
 try{prepare('city-white-windows.ts','white.mjs');prepare('city-night.ts','night.mjs');const {createCityNight,sourceDisplaySockets}=await import(pathToFileURL(path.join(tmp,'night.mjs')).href),scene=new T.Scene(),root=new T.Group(),stage=new T.Group(),node=new T.Group();root.name='CARLA Town10HD / original authored layout';node.name='SM_block14White_(1, 1)';scene.add(root);root.add(stage);stage.add(node);node.add(new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({name:'IM_Block13_F01'})));const names=town.materials.map(m=>m.name).filter(n=>roomStyle(n)||n==='MI_HotelRoom_02_Off'),mats=names.map(name=>new T.MeshStandardMaterial({name}));for(const m of mats)scene.add(new T.Mesh(new T.PlaneGeometry(),m));
 const sign=new T.Group();sign.name='SM_LightBox1_(0, 0)';stage.add(sign);sign.position.set(1,0,4);
 const ad=new T.Mesh(new T.BoxGeometry(.6,1.3,.5).translate(0,.8,0),new T.MeshStandardMaterial({name:'M_LightBox',map:new T.Texture()}));sign.add(ad);
 const unrelated=sign.clone();unrelated.name='SM_FakeProp';stage.add(unrelated);
 scene.updateMatrixWorld(true);const realDisplay=sourceDisplaySockets(scene);assert.equal(realDisplay.length,1);assert.ok(realDisplay[0].head.distanceTo(new T.Vector3(1,.8,4))<1e-5);
 const part={id:'building:0',source:{node,instance:-1},loose:false},night=await createCityNight(scene,'medium',{parts:[part]});night.setTime('evening');night.update(new T.Vector3(),0,new T.Quaternion());
 const snap=night.stats();assert.equal(snap.sourceDisplaySockets,1);assert.ok(snap.activeLights<=3);const room=scene.children.find(o=>o.userData.cityApertureLighting),before=room.geometry.attributes.position.array.slice();assert.ok(snap.activeTexturedRoomMaterials>10);assert.equal(snap.whiteWindows.drawCalls,1);assert.equal(snap.whiteWindows.fittedRoomAtlas,true);assert.ok(snap.whiteWindows.sourceVisibilityChecks<snap.whiteWindows.renderedCards);
 for(const m of mats){if(roomStyle(m.name))assert.ok(m.emissiveMap?.name.includes(roomStyle(m.name)));else assert.equal(m.emissiveMap,null);}
 part.loose=true;night.update(new T.Vector3(),1,new T.Quaternion());assert.ok(night.stats().whiteWindows.hiddenBySourceDamage>0);assert.equal(night.stats().whiteWindows.activeCards,0);assert.ok(room.geometry.attributes.position.array.every(x=>x===0));
 part.loose=false;night.update(new T.Vector3(),2,new T.Quaternion());assert.deepEqual(room.geometry.attributes.position.array,before);
 night.setTime('day');assert.equal(night.stats().whiteWindows.drawCalls,0);for(const m of mats)assert.equal(m.emissiveMap,null);night.setTime('night');assert.equal(night.stats().activeTexturedRoomMaterials,snap.activeTexturedRoomMaterials);
 }finally{T.TextureLoader.prototype.loadAsync=old;for(const n of ['white.mjs','night.mjs']){const f=path.join(tmp,n);if(fs.existsSync(f))fs.unlinkSync(f);}fs.rmdirSync(tmp);}
});
