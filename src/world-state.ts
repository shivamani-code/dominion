import {Box3, Vector3, MathUtils} from 'three';

/** Fictional, game-only material response. Energy is normalized gameplay
 * intensity; these are not physical temperature, combustion or real-world
 * engineering parameters. Original map source IDs own the persistent state. */
export type ReactiveMaterial='grass'|'foliage'|'wood'|'soil'|'asphalt'|'concrete'|'metal'|'glass';
export interface WorldImpact {
  point:Vector3;
  radius:number;
  energy:number;
  sourceId?:string;
  kind:'bolt'|'surge'|'amplified'|'absorption'|'stasis'|string;
}
export interface ReactiveState {
  readonly heat:number; readonly fuel:number; readonly char:number;
  readonly burning:boolean; readonly frozen:boolean;
}
export interface WorldReactiveSource {
  id:string; material:ReactiveMaterial; bounds:Box3;
  apply:(state:ReactiveState)=>void;
}
const rules:Record<ReactiveMaterial,{fuel:number;ignite:number;burn:number;scorch:number;heat:number}>={
  grass:{fuel:1,ignite:.28,burn:.29,scorch:.63,heat:1.45},
  foliage:{fuel:1,ignite:.37,burn:.19,scorch:.46,heat:1.35},
  wood:{fuel:1,ignite:.51,burn:.12,scorch:.40,heat:1.14},
  soil:{fuel:0,ignite:2,burn:0,scorch:.58,heat:.73},
  asphalt:{fuel:0,ignite:2,burn:0,scorch:.48,heat:.66},
  concrete:{fuel:0,ignite:2,burn:0,scorch:.39,heat:.58},
  metal:{fuel:0,ignite:2,burn:0,scorch:.14,heat:.40},
  glass:{fuel:0,ignite:2,burn:0,scorch:.025,heat:.15},
};
const clamp=(n:number,a=0,b=1)=>MathUtils.clamp(Number.isFinite(n)?n:0,a,b);
const vegetation=(m:ReactiveMaterial)=>m==='grass'||m==='foliage';
const ground=(m:ReactiveMaterial)=>m==='soil'||m==='asphalt'||m==='concrete';
export const WORLD_LEAF_HIDE_CHAR=.60;
interface RecordEntry {
  id:string; material:ReactiveMaterial; bounds:Box3; point:Vector3; apply:WorldReactiveSource['apply'];
  heat:number; fuel:number; char:number; burning:boolean; frozenUntil:number;
  lastChar:number; lastBurning:boolean; lastFrozen:boolean;
}
const distanceSqToBox=(p:Vector3,b:Box3)=>{
  const dx=Math.max(b.min.x-p.x,0,p.x-b.max.x),dy=Math.max(b.min.y-p.y,0,p.y-b.max.y),dz=Math.max(b.min.z-p.z,0,p.z-b.max.z);
  return dx*dx+dy*dy+dz*dz;
};
const aabbDistanceSq=(a:Box3,b:Box3)=>{
  const dx=Math.max(a.min.x-b.max.x,b.min.x-a.max.x,0),dy=Math.max(a.min.y-b.max.y,b.min.y-a.max.y,0),dz=Math.max(a.min.z-b.max.z,b.min.z-a.max.z,0);
  return dx*dx+dy*dy+dz*dz;
};
export type WorldState=ReturnType<typeof createWorldState>;
/** Fixed-rate persistent damage field. Limited radius per event, bounded
 * active queue and source count. No particles or renderer drive damage. */
export function createWorldState(opts:{cellSize?:number;maxSources?:number;maxActive?:number;tickSeconds?:number}={}){
  const cellSize=clamp(opts.cellSize??4,1,10);
  const maxSources=Math.floor(clamp(opts.maxSources??7000,1,12000));
  const maxActive=Math.floor(clamp(opts.maxActive??1300,1,3000));
  const tickTime=clamp(opts.tickSeconds??.1,.05,.25);
  const entries=new Map<string,RecordEntry>(),cells=new Map<string,Set<RecordEntry>>(),active=new Set<RecordEntry>();
  let clock=0,debt=0,spreadDebt=0,events=0,repaired=0,spreadEvents=0,dropped=0;
  let lastImpact:{kind:string;point:number[];affected:number;energy:number;radius:number;sourceId?:string}|undefined;
  const scratch=new Vector3();
  function cellIds(b:Box3,pad=0){
    const x0=Math.floor((b.min.x-pad)/cellSize),x1=Math.floor((b.max.x+pad)/cellSize),z0=Math.floor((b.min.z-pad)/cellSize),z1=Math.floor((b.max.z+pad)/cellSize);
    const keys:string[]=[];
    for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++)keys.push(x+':'+z);
    return keys;
  }
  function queryBox(b:Box3,pad=0){
    const result=new Set<RecordEntry>();
    for(const key of cellIds(b,pad))for(const e of cells.get(key)??[])result.add(e);
    return result;
  }
  function state(e:RecordEntry):ReactiveState{return {heat:e.heat,fuel:e.fuel,char:e.char,burning:e.burning,frozen:e.frozenUntil>clock}}
  function publish(e:RecordEntry,force=false){
    const st=state(e);
    if(force||Math.abs(st.char-e.lastChar)>=.012||st.burning!==e.lastBurning||st.frozen!==e.lastFrozen||
      (e.lastChar<WORLD_LEAF_HIDE_CHAR&&st.char>=WORLD_LEAF_HIDE_CHAR)||(e.lastChar>=WORLD_LEAF_HIDE_CHAR&&st.char<WORLD_LEAF_HIDE_CHAR)){
      e.lastChar=st.char;e.lastBurning=st.burning;e.lastFrozen=st.frozen;e.apply(st);
    }
  }
  function activate(e:RecordEntry){
    if(active.has(e))return true;
    if(active.size>=maxActive){dropped++;return false}
    active.add(e);return true;
  }
  function register(source:WorldReactiveSource){
    if(entries.has(source.id))throw Error('Duplicate authored world source '+source.id);
    if(entries.size>=maxSources){dropped++;return false}
    if(source.bounds.isEmpty()||!source.bounds.min.toArray().every(Number.isFinite)||!source.bounds.max.toArray().every(Number.isFinite))return false;
    // Reject unexpectedly enormous source bounds instead of flooding spatial bins.
    if(source.bounds.getSize(scratch).x>50||scratch.z>50){dropped++;return false}
    const b=source.bounds.clone(),r=rules[source.material];
    const e:RecordEntry={id:source.id,material:source.material,bounds:b,point:b.getCenter(new Vector3()),apply:source.apply,
      heat:0,fuel:r.fuel,char:0,burning:false,frozenUntil:0,lastChar:0,lastBurning:false,lastFrozen:false};
    entries.set(e.id,e);
    for(const key of cellIds(b)){let bucket=cells.get(key);if(!bucket){bucket=new Set();cells.set(key,bucket)}bucket.add(e)}
    return true;
  }
  function addHeat(e:RecordEntry,amount:number,direct=false){
    const r=rules[e.material];
    if(e.frozenUntil>clock)return false;
    if(!activate(e))return false;
    e.heat=clamp(e.heat+amount*r.heat);
    if(direct)e.char=clamp(e.char+amount*r.scorch);
    if(e.fuel>0&&e.heat>=r.ignite)e.burning=true;
    publish(e);
    return true;
  }
  function impact(event:WorldImpact){
    const p=event.point,radius=clamp(event.radius,.18,20),strength=clamp(event.energy);
    if(!p.toArray().every(Number.isFinite)||!Number.isFinite(event.radius)||event.radius<=0||strength===0)return {affected:0,ignited:0,cooled:0,stasis:0};
    const area=new Box3(p.clone().addScalar(-radius),p.clone().addScalar(radius));
    const candidates=[...queryBox(area)].map(e=>({e,d2:distanceSqToBox(p,e.bounds)})).filter(v=>v.d2<=radius*radius)
      .sort((a,b)=>a.d2-b.d2||a.e.id.localeCompare(b.e.id));
    let affected=0,ignited=0,cooled=0,stasis=0;
    for(const {e,d2}of candidates){
      const falloff=clamp(1-Math.sqrt(d2)/radius);
      // At the true outer edge a source is unchanged, not at a fixed
      // minimum damage value; keep actual area-contact semantics.
      // A direct foliage hit heats its contacted source first. Overlapping
      // combustible slots receive only radiant heat until spread reaches them.
      const adjacent=event.kind==='bolt'&&event.sourceId&&event.sourceId!==e.id&&rules[e.material].fuel>0;
      const amount=strength*falloff*(adjacent?.13:1);
      if(amount<.018)continue;
      if(event.kind==='absorption'){
        const before=e.heat;e.heat=clamp(e.heat-amount*1.7);
        if(e.heat<rules[e.material].ignite*.75)e.burning=false;
        if(before!==e.heat){cooled++;affected++;publish(e)}
        continue;
      }
      if(event.kind==='stasis'){
        // Local thermal-state suspension is an explicit game adaptation.
        // It doesn't restore char, heal vegetation, or purport to rewind.
        if(e.heat>.02||e.burning){
          if(!activate(e))continue;
          e.frozenUntil=Math.max(e.frozenUntil,clock+.28+amount*.82);
          stasis++;affected++;publish(e);
        }
        continue;
      }
      const before=e.burning;
      if(addHeat(e,amount,true)){affected++;if(!before&&e.burning)ignited++}
    }
    events++;lastImpact={kind:event.kind,point:p.toArray(),radius,energy:strength,affected,sourceId:event.sourceId};
    return {affected,ignited,cooled,stasis};
  }
  function step(dt:number){
    clock+=dt;spreadDebt+=dt;
    const spread=spreadDebt>=.29;
    if(spread)spreadDebt%=.29;
    const neighborHeat=new Map<RecordEntry,number>();
    for(const e of [...active]){
      const r=rules[e.material];
      if(e.frozenUntil>clock){publish(e);continue}
      if(e.burning){
        // Contacted combustible source consumes its own finite state; no
        // infinite flame and no fuel on asphalt, concrete, metal or glass.
        e.fuel=clamp(e.fuel-r.burn*dt);
        e.char=clamp(Math.max(e.char,1-e.fuel));
        e.heat=clamp(e.heat+dt*.23-r.burn*dt*.18);
        if(e.fuel<=.002){e.fuel=0;e.burning=false}
        if(spread&&e.burning){
          for(const n of queryBox(e.bounds,1.5)){
            if(n===e||n.frozenUntil>clock||aabbDistanceSq(e.bounds,n.bounds)>1.5*1.5)continue;
            // Thermal spread only to compatible nearby source fuel; hard
            // surfaces can acquire a secondary stain but never ignite.
            if(rules[n.material].fuel>0&&n.fuel>.01){
              const distance=Math.sqrt(aabbDistanceSq(e.bounds,n.bounds));
              const amt=.135*(1-distance/1.6);
              if(amt>.005)neighborHeat.set(n,Math.max(neighborHeat.get(n)??0,amt));
            }else if(ground(n.material)&&e.material!=='wood'){
              const amt=.021*(1-Math.sqrt(aabbDistanceSq(e.bounds,n.bounds))/1.6);
              if(amt>.004)neighborHeat.set(n,Math.max(neighborHeat.get(n)??0,amt));
            }
          }
        }
      }else{
        e.heat=clamp(e.heat-dt*(r.fuel>0?.105:.19));
      }
      publish(e);
      if(!e.burning&&e.heat<.012){e.heat=0;active.delete(e);publish(e,true)}
    }
    if(spread)for(const [e,amount]of neighborHeat){
      const before=e.burning;
      if(addHeat(e,amount,true)&&!before&&e.burning)spreadEvents++;
    }
  }
  function update(dt:number){
    debt+=clamp(dt,0,.5);let count=0;
    while(debt>=tickTime&&count<5){step(tickTime);debt-=tickTime;count++}
    if(count===5)debt=Math.min(debt,tickTime);
  }
  function restore(e:RecordEntry){
    const changed=e.heat>0||e.char>0||e.burning||e.frozenUntil>clock||e.fuel!==rules[e.material].fuel;
    if(!changed)return false;
    e.heat=0;e.char=0;e.fuel=rules[e.material].fuel;e.burning=false;e.frozenUntil=0;active.delete(e);publish(e,true);return true;
  }
  function repair(point:Vector3,radius:number){
    if(!point.toArray().every(Number.isFinite)||!Number.isFinite(radius)||radius<=0)return {restored:0};
    const r=clamp(radius,.1,30),box=new Box3(point.clone().addScalar(-r),point.clone().addScalar(r));
    let count=0;
    for(const e of queryBox(box)){if(distanceSqToBox(point,e.bounds)<=r*r&&restore(e))count++}
    repaired+=count;return {restored:count};
  }
  function reset(){
    let restored=0;
    for(const e of entries.values())if(restore(e))restored++;
    active.clear();clock=0;debt=0;spreadDebt=0;events=0;repaired=0;spreadEvents=0;dropped=0;lastImpact=undefined;
    return{restored};
  }
  function hotspots(limit=24){
    return [...active].filter(e=>e.burning||e.heat>.15).sort((a,b)=>Number(b.burning)-Number(a.burning)||b.heat-a.heat||a.id.localeCompare(b.id))
      .slice(0,Math.floor(clamp(limit,0,32))).map(e=>({id:e.id,material:e.material,point:e.point.clone(),heat:e.heat,burning:e.burning,char:e.char,frozen:e.frozenUntil>clock}));
  }
  function snapshot(){
    const registeredByMaterial:Partial<Record<ReactiveMaterial,number>>={},charredByMaterial:Partial<Record<ReactiveMaterial,number>>={};
    let burning=0,charred=0,scorchedGround=0,hiddenVegetation=0,stasis=0;
    for(const e of entries.values()){
      registeredByMaterial[e.material]=(registeredByMaterial[e.material]??0)+1;
      if(e.burning)burning++;
      if(e.frozenUntil>clock)stasis++;
      if(e.char>.025){charred++;charredByMaterial[e.material]=(charredByMaterial[e.material]??0)+1;if(ground(e.material))scorchedGround++}
      if(vegetation(e.material)&&e.char>=WORLD_LEAF_HIDE_CHAR)hiddenVegetation++;
    }
    return{sources:entries.size,registeredByMaterial,active:active.size,burning,charred,charredByMaterial,scorchedGround,hiddenVegetation,stasis,impacts:events,spreadEvents,repaired,dropped,lastImpact};
  }
  function inspect(id:string){const e=entries.get(id);return e?{...state(e),id:e.id,material:e.material,bounds:e.bounds.clone(),point:e.point.clone()}:undefined;}
  function sourcesNear(point:Vector3,radius=3,limit=12){
    const r=clamp(radius,.1,25),b=new Box3(point.clone().addScalar(-r),point.clone().addScalar(r));
    return [...queryBox(b)].map(e=>({e,d2:distanceSqToBox(point,e.bounds)})).filter(x=>x.d2<=r*r).sort((a,b)=>a.d2-b.d2||a.e.id.localeCompare(b.e.id)).slice(0,Math.floor(clamp(limit,0,100)))
      .map(({e})=>({id:e.id,material:e.material,point:e.point.toArray(),bounds:[e.bounds.min.toArray(),e.bounds.max.toArray()],...state(e)}));
  }
  return{register,impact,update,repair,reset,hotspots,snapshot,inspect,sourcesNear};
}



