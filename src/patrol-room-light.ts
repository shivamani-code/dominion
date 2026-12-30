import * as T from 'three';
/** Room lightmaps are original 3D set bakes, installed only on existing occupied
 * CARLA room-card materials. Absent source data leaves original shading intact. */
export const ROOM_STYLES=['study','hotel','office','lounge','reception','dining'] as const;
type Kind=(typeof ROOM_STYLES)[number];
export function roomStyle(name:string):Kind|undefined{
 if(/_off|severed/i.test(name))return;
 if(/^MI_HotelReception$/i.test(name))return 'reception';
 if(/^MI_HotelRoom_0[12](?:_Inst)?$/i.test(name))return 'hotel';
 if(/^MI_(?:IntreiorBlock14_01|Ap_Interior02)$/i.test(name))return 'lounge';
 if(/^MI_(?:IntreiorBlock12_01|FakeInterior_01_Inst)$/i.test(name))return 'study';
 if(/^MI_FakeInterior_02(?:_2|_Inst1)?$/i.test(name))return 'dining';
 if(/^MI_(?:SkyScraper_ON2|Interior_01|FakeInterior_01|FakeInterior_02_Inst2)$/i.test(name))return 'office';
 return;
}
const atlasUrl=new URL('./assets/patrol-fitted-room-atlas.webp',import.meta.url).href;
const styleURLs={
 study:new URL('./assets/patrol-room-study.webp',import.meta.url).href,hotel:new URL('./assets/patrol-room-hotel.webp',import.meta.url).href,
 office:new URL('./assets/patrol-room-office.webp',import.meta.url).href,lounge:new URL('./assets/patrol-room-lounge.webp',import.meta.url).href,
 reception:new URL('./assets/patrol-room-reception.webp',import.meta.url).href,dining:new URL('./assets/patrol-room-dining.webp',import.meta.url).href
} as const;
export async function loadRoomLights(load=(url:string)=>new T.TextureLoader().loadAsync(url)){
 const map=new Map<Kind,T.Texture>();
 const fetchOne=async(url:string)=>{try{return await load(url)}catch{return undefined}};
 const [atlas]=await Promise.all([fetchOne(atlasUrl),...ROOM_STYLES.map(async k=>{
   const tex=await fetchOne(styleURLs[k]);if(!tex)return;
   tex.flipY=false;tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.name='DOMINION / original '+k+' lighting';map.set(k,tex);
 })]);
 if(atlas){atlas.flipY=true;atlas.colorSpace=T.SRGBColorSpace;atlas.name='DOMINION / aperture lightmap atlas';}
 return {atlas,rooms:map};
}
export type RoomCard={p:number[],axis:number,sign:number,w:number,h:number};
export function fitRoomUVs(cards:RoomCard[],tile:number){
 // Use one coherent projection across the entire original opening, not one
 // tiny duplicate room behind each pane. Horizontal vector is UP x NORMAL.
 const rects=cards.map(c=>{const x=c.axis===0?c.sign*c.p[1]:-c.sign*c.p[0],y=c.p[2];return [x-c.w/2,y-c.h/2,x+c.w/2,y+c.h/2]});
 const left=Math.min(...rects.map(r=>r[0])),right=Math.max(...rects.map(r=>r[2])),bottom=Math.min(...rects.map(r=>r[1])),top=Math.max(...rects.map(r=>r[3]));
 const t=Math.min(5,Math.max(0,Math.floor(tile))),x=(t%3)*136,y=Math.floor(t/3)*136;
 const U=(v:number)=>(x+4.5+127*(v-left)/Math.max(.0001,right-left))/408;
 const V=(v:number)=>1-(y+4.5+127*(top-v)/Math.max(.0001,top-bottom))/272;
 return rects.map(r=>[U(r[0]),V(r[1]),U(r[2]),V(r[3])] as const);
}