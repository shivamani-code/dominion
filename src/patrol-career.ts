import {createCampaign,decodeCampaign,newCampaign,type CampaignRecord} from './patrol-campaign.ts';
import {createDispatch,decodeDispatch,newDispatch,type DispatchRecord} from './patrol-story.ts';
export type PatrolQuality='low'|'medium'|'high';
export type PatrolTime='morning'|'day'|'evening'|'night';
export type PatrolMotion='full'|'reduced'|'off';
export type PatrolSettings={
  quality:PatrolQuality;motion:PatrolMotion;time:PatrolTime;muted:boolean;volume:number;pressure:boolean;
  freecast:boolean;directions:boolean;largeText:boolean;
};
export const statsKeys=['rescues','repairs','wards','interceptors','redirects','revivals','collateral','sorties','sites','recoveries','streak'] as const;
export type Stat=typeof statsKeys[number];
export type RecordBook=Record<Stat,number>;
export type Career={version:1;revision:number;settings:PatrolSettings;stats:RecordBook;found:string[];visited:string[];dispatch:DispatchRecord;campaign:CampaignRecord};
export type StoragePort=Pick<Storage,'getItem'|'setItem'>;
const current='dominion.patrol.v1',prev=current+'.previous';
export const EMPTY:RecordBook={rescues:0,repairs:0,wards:0,interceptors:0,redirects:0,revivals:0,collateral:0,sorties:0,sites:0,recoveries:0,streak:0};
const counter=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<1000000000?v:0;
const safeIds=(v:unknown)=>Array.isArray(v)?[...new Set<string>(v.filter(k=>typeof k==='string'&&/^[a-z0-9-]{1,40}$/.test(k)).slice(0,100))]:[];
export function newCareer(reduced=false):Career{
 return {version:1,revision:0,settings:{quality:'medium',motion:reduced?'reduced':'full',time:'evening',muted:false,volume:.83,pressure:true,freecast:true,directions:true,largeText:false},stats:{...EMPTY},found:[],visited:[],dispatch:newDispatch(),campaign:newCampaign()};
}
export function decodeCareer(raw:string|null,reduced=false){
 if(!raw||raw.length>32768)return null;
 try{
   const value=JSON.parse(raw);
   if(value?.version!==1||!value.stats||typeof value.stats!=='object'||!value.settings||typeof value.settings!=='object'||Array.isArray(value.stats))return null;
   const save=newCareer(reduced),o=value.settings;
   for(const key of statsKeys)save.stats[key]=counter(value.stats[key]);
   for(const k of ['muted','pressure','directions','largeText','freecast'] as const)if(typeof o[k]==='boolean')save.settings[k]=o[k];
   if(typeof o.volume==='number'&&Number.isFinite(o.volume))save.settings.volume=Math.max(0,Math.min(1,o.volume));
   if(['morning','day','evening','night'].includes(o.time))save.settings.time=o.time;
   if(['low','medium','high'].includes(o.quality))save.settings.quality=o.quality;
   if(['full','reduced','off'].includes(o.motion))save.settings.motion=o.motion;
   save.dispatch=decodeDispatch(value.dispatch);save.campaign=decodeCampaign(value.campaign);if(save.campaign.onDuty)save.dispatch.onDuty=false;save.found=safeIds(value.found);save.visited=safeIds(value.visited);
   save.stats.sites=save.found.length;save.revision=counter(value.revision);
   return save;
 }catch{return null}
}
export function createCareer(storage?:StoragePort,reduced=false){
 let state=newCareer(reduced),writable=!!storage,restored=false,failed=false,locked=false;
 let last:string|null=null;
 if(storage)try{
   const raw=storage.getItem(current),primary=decodeCareer(raw,reduced);
   const backup=decodeCareer(storage.getItem(prev),reduced);
   if(raw&&!primary){try{locked=Number(JSON.parse(raw)?.version)>1}catch{}}
   state=primary??backup??state;restored=!!(!primary&&backup);
   last=primary?raw:backup?JSON.stringify(backup):null;
 }catch{writable=false}
 function save(){
   if(!storage||!writable||locked)return false;
   try{
     const disk=storage.getItem(current);
     // A second running tab must not roll back progress from a newer session.
     const other=decodeCareer(disk);
     if(other&&disk!==last&&other.revision>=state.revision){failed=locked=true;return false}
     const next=JSON.stringify({...state,revision:state.revision+1});
     if(last)storage.setItem(prev,last);
     storage.setItem(current,next);
     state.revision++;last=next;failed=false;
     return true;
   }catch{failed=true;return false}
 }
 function add(key:Stat,count=1){
   if(!counter(count)||key==='sites')return;
   state.stats[key]=Math.min(999999999,state.stats[key]+count);save();
 }
 function settings(s:Partial<PatrolSettings>){Object.assign(state.settings,s);save()}
 function find(id:string){
   if(state.found.includes(id)||!safeIds([id]).length)return false;
   state.found.push(id);state.stats.sites=state.found.length;save();return true;
 }
 function visit(id:string){if(!state.visited.includes(id)&&safeIds([id]).length){state.visited.push(id);save();return true}return false}
 function best(streak:number){if(streak>state.stats.streak&&counter(streak)){state.stats.streak=streak;save()}}
 const mode=()=>locked?'conflict':!writable||failed?'session':restored?'restored':'saved';
 const dispatch=createDispatch(()=>state.dispatch,()=>state.stats,()=>{save()});
 const campaign=createCampaign(()=>state.campaign,()=>{save()},()=>state.stats);
 return {state,add,settings,find,visit,best,mode,dispatch,campaign};
}
export type PatrolCareer=ReturnType<typeof createCareer>;
export function rankFor(stats:RecordBook){
 const points=stats.rescues*5+stats.repairs*3+stats.wards+stats.interceptors*2+stats.sites*2+stats.revivals*2;
 const titles=['Warden','Protector','Guardian','Vanguard','Sovereign'];
 const gates=[0,12,35,80,155];
 let i=0;while(i+1<gates.length&&points>=gates[i+1])i++;
 return {level:i+1,title:titles[i],points,floor:gates[i],next:gates[i+1] as number|undefined};
}
export function browserCareer(){
 let storage:StoragePort|undefined;
 try{storage=window.localStorage}catch{}
 return createCareer(storage,matchMedia('(prefers-reduced-motion: reduce)').matches);
}
