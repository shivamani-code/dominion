import * as T from 'three';
import {harbourPolish,harbourCinema} from './polish.ts';
import {seaAir} from './cinema-light.ts';
import {southBoulevard,arcadeWalks,palaceReturns} from './boulevard.ts';
import {retained} from './retained.ts';
import {afterDark} from './after-dark.ts';
import {finishes} from './finish.ts';
import type {Quality,TimeOfDay} from '../lighting.ts';
import {HarbourKit} from './kit.ts';
import {building} from './buildings.ts';
import {gardenWalk} from './garden-walk.ts';
import {avenueTrees} from './avenue-trees.ts';
import {arcologies,southTowers} from './arcology.ts';
import {crossings,type Crossing} from './crossing.ts';
import {solarium} from './solarium.ts';
import {frontage} from './frontage.ts';
import {exchange} from './exchange.ts';
import {circuit} from './circuit.ts';
import {highLine} from './highline.ts';
import {terminal} from './terminal.ts';
import {railway} from './rail.ts';
import {interiors} from './interiors.ts';
import {streets} from './streets.ts';
import {skyline} from './north.ts';
import {horizon} from './sky.ts';
import {roofscape} from './roofscape.ts';
import {structuralForms} from './structural-forms.ts';
import {tideCourt} from './square.ts';
import {museum} from './meridian.ts';
import {gallery} from './gallery.ts';
import {retrofit} from './retrofit.ts';
import {airLine} from './airline.ts';
import {coast} from './coast.ts';
import {freightYard} from './freight.ts';
import {promenade} from './promenade.ts';
import {parcels} from './plan.ts';
import {rooflines} from './ridgelines.ts';
import {servicePlant} from './plant.ts';
export function constructHarbour(scene:T.Scene,time:TimeOfDay){
 const kit=new HarbourKit(scene);
 const buildings=parcels.map(lot=>building(kit,lot));
 retrofit(kit);
 gallery(kit);
 museum(kit);
 railway(kit);
 terminal(kit);
 horizon(kit,buildings);
 roofscape(kit,buildings);
 skyline(kit,buildings);
 streets(kit,buildings);
 interiors(kit,buildings);
 freightYard(kit);
 promenade(kit);
 const joins=highLine(kit,buildings);
 const oriel=exchange(kit);
 arcologies(kit,buildings,oriel);
 const gardenTree=avenueTrees(kit);
 gardenWalk(kit,buildings,gardenTree);
 frontage(kit);
 const southRoofs=southBoulevard(kit);
 southTowers(kit,southRoofs);
 circuit(kit,buildings,southRoofs,joins);
 retained(kit);
 solarium(kit,buildings.find(b=>b.lot.id===201)!);
 crossings(kit);
 const water=coast(kit,scene),airTraffic=airLine(kit);
 afterDark(kit);
 palaceReturns(kit);
 kit.plant=servicePlant(kit,buildings);
 rooflines(kit,buildings);
 tideCourt(kit);
 structuralForms(kit,buildings);
 const finish=finishes(kit);
 let lighting=time;
 const setTime=(time:TimeOfDay)=>{lighting=time;kit.signals.setTime(time);kit.practicals.setTime(time);finish.setTime(time);kit.atlas.setTime(time);kit.radiance.setTime(time);water.setTime(time)};
 // Keep the other side of the island visible at dusk. Only the patrol
 // reconstruction owns this haze. Time presets retain the existing HDRIs.
 const haze=harbourPolish?{evening:0x997575,night:0x1b314e,day:0xbed1dd,morning:0xd6d9d5}:{evening:0x826d77,night:0x1d3047,day:0xb5c9da,morning:0xc7d2d7};
 const density=harbourPolish?{day:.00266,morning:.00331,evening:.00348,night:.00384}:{day:.00236,morning:.00291,evening:.00332,night:.00358};
 setTime(time);
 return {kit,setTime,buildings,finish,walks:arcadeWalks(),update(position:T.Vector3,_frame:number,dt=0,quality:Quality='medium',
  cars:Parameters<Crossing['update']>[1]=[],people:Parameters<Crossing['update']>[2]=[]){
  kit.practicals.update(position,dt,quality,kit.full);
  kit.breeze.value.x+=dt;kit.breeze.value.y=quality==='high'?1:quality==='medium'?.63:0;
  kit.signals.update(dt);
  kit.signals.crossing.update(dt,cars,people);
  finish.update(dt,quality==='low',quality==='medium'&&(harbourPolish||!kit.full));
  if(scene.fog instanceof T.FogExp2){
   scene.fog.density=harbourCinema?seaAir[lighting].density:
    density[lighting]*(1-(harbourPolish?.23:.14)*T.MathUtils.smoothstep(position.y,4,138));
   scene.fog.color.setHex(harbourCinema?seaAir[lighting].color:haze[lighting]);
  }
  airTraffic(dt);
  water.update(dt,quality)
 }};
}
