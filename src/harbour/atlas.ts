import * as T from 'three';
import {closeDetail} from './closeup.ts';
import {harbourPolish} from './polish.ts';
import {screen} from './art.ts';
import {buildSamples} from './samples.ts';
import {relief} from './relief.ts';
import type {TimeOfDay} from '../lighting';

// Original vector artwork. Shared albedo, emission, packed surface and
// tangent-normal sheets also cover interiors exposed by a blast.
export const Tile={
 metal:0, stone:1, floor:2, roof:3, grille:4, fan:5, solar:6, shutter:7,
 blue:8, bronze:12, brick:16, ivory:20, shops:24, office:28,
 jade:32, flame:33, rose:34, ice:35, gold:36, crimson:37, chartreuse:38, white:39,
 banner:40, board:48, skyline:56, helipad:60, hazard:61, door:62, rail:63, billboard:64, room:68, marquee:72, foliage:80,
 cargo:81, seal:82, decking:83, cedar:84, paving:85, grate:86, network:87, freight:88, boarding:89,
 tenant:90, pier:96, crane:97, cooling:98, skylight:99,
 // Logical subtiles packed into the existing wood and shrub cells by Batch.
 bark:121, blade:122,
 satin:100, precast:101, vision:102, slat:106, seam:107, way:108, concourse:109,
 departures:110, district:111, business:112, frit:119, perforated:120
} as const;
export const hues=['#5ce6d6','#ff8958','#fc5781','#66caff','#ffcc85','#ff513f','#bfdd9e','#fff5e8'];
export const districtMarks=[
 ['海港','HARBOUR','H9'],['夜市','NIGHT MARKET','24'],['光速','PHOTON','02'],['星港','STARPORT','S4'],
 ['金龍','GOLDEN DRAGON','08'],['急行','EXPRESS','R1'],['電力','VOLT','P3'],['美術館','ART MUSEUM','01']
];
const boardMarks=[
 ['KAI   /   海','MARINE TECHNOLOGIES'],['NIGHT   MARKET','深夜食堂    •    OPEN 24 H'],
 ['HIKARI','光通信     /     NETWORK'],['SKYPORT','旅客ターミナル     ↗     04'],
 ['KŌYŌ','金龍飯店      •      HOTEL'],['BAY  LINE','湾岸線     /     EXPRESS'],
 ['VOLT   +','電力供給     •     SUBSTATION'],['MUSEUM','市立美術館     /     GALLERY']
];
export function randomUnit(seed:number){
 let s=seed|0;
 return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
}
export const atlasSize=11;
const S=256,P=5,N=atlasSize;
export const tileU=(id:number)=>((id%N)*S+P+.5)/(N*S);
export const tileV=(id:number)=>1-((Math.floor(id/N)+1)*S-P-.5)/(N*S);
export const tileSpan=(S-2*P-1)/(S*N);
function paint(){
 const ctx=()=>{
  const c=document.createElement('canvas');c.width=c.height=S*N;
  const g=c.getContext('2d',{willReadFrequently:true});if(!g)throw Error('2D material atlas unavailable');return g;
 };
 const color=ctx(),bloom=ctx(),orm=ctx();
 const normals=ctx();
 normals.fillStyle='#8080ff';normals.fillRect(0,0,S*N,S*N);
 const maps=[color,bloom,orm];
 const rnd=randomUnit(9104);
 const rect=(g:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,c:string)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
 const box=(x:number,y:number,w:number,h:number,c:string)=>rect(color,x,y,w,h,c);
 const lit=(x:number,y:number,w:number,h:number,c:string)=>{rect(bloom,x,y,w,h,c);box(x,y,w,h,c)};
 const fade=(x:number,y:number,w:number,h:number,top:string,bot:string)=>{
  const g=color.createLinearGradient(x,y,x,y+h);g.addColorStop(0,top);g.addColorStop(1,bot);color.fillStyle=g;color.fillRect(x,y,w,h)
 };
 const stroke=(g:CanvasRenderingContext2D,x:number,y:number,x2:number,y2:number,w:number,c:string)=>{
  g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(x2,y2);g.stroke()
 };
 const arc=(g:CanvasRenderingContext2D,x:number,y:number,r:number,w:number,c:string,end=Math.PI*2)=>{
  g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.arc(x,y,r,0,end);g.stroke()
 };
 const type=(text:string,x:number,y:number,size:number,width:number,ink:string,on=true)=>{
  for(const g of on?[color,bloom]:[color]){
   g.font='900 '+size+'px "Arial Black", "Yu Gothic", "Microsoft JhengHei", sans-serif';
   g.fillStyle=ink;g.textAlign='center';g.textBaseline='middle';
   g.fillText(text,x,y,width);
  }
 };
 const pane=(x:number,y:number,w:number,h:number,k:number,warm:boolean)=>{
  // Recessed windows with parapets, ceiling strips, blinds and silhouettes.
  box(x-2,y-2,w+4,h+5,'#111a24');
  fade(x,y,w,h,warm?'#594639':'#34465a',warm?'#2a252b':'#12202c');
  rect(orm,x,y,w,h,'#ff3f9c');
  const lamps=['#d7935f','#ffd598','#85b8c5','#b7d1df','#f9e4bd','#dba478'];
  if(k){
   const lamp=lamps[k%lamps.length];
   box(x,y,w,h,lamp+'35');rect(bloom,x,y,w,h,lamp+'59');
   lit(x+w*.08,y+h*.08,w*.69,h*.035,lamp);
   for(let i=0;i<4;i++){
    const left=x+rnd()*.8*w,s=(.14+rnd()*.11)*w,a=h*(.046+rnd()*.16);
    for(const g of [bloom,color])rect(g,left,y+h-a,s,a,'#080e18a0');
   }
   if(rnd()<.73)for(let j=0;j<8;j++)for(const g of [bloom,color])rect(g,x,y+j*h*.064,w,.023*h,'#0b172680');
  }
  // Deep rebate, reflected horizon and gasket. Keep the inner face
  // pitched towards the sky, with a shadow beneath the lintel.
  const sky=color.createLinearGradient(0,y,0,y+h);
  sky.addColorStop(0,'#071626aa');sky.addColorStop(.09,'#91bcda3a');
  sky.addColorStop(.51,'#7097ae27');sky.addColorStop(.54,'#21304a22');sky.addColorStop(1,'#03081062');
  color.fillStyle=sky;color.fillRect(x,y,w,h);
  box(x+1,y,1,h,'#a3c1cd80');box(x+w-2,y,2,h,'#121a2daa');
  box(x,y,w,Math.max(2,h*.025),'#00061288');box(x,y+h-1,w,1,'#97acb887');
  box(x,y,Math.max(1,w*.035),h,'#b1ccdb22');
 };
 for(let id=0;id<N*N;id++){
  const ox=id%N*S,oy=Math.floor(id/N)*S;
  for(const g of maps){g.save();g.translate(ox,oy);g.beginPath();g.rect(0,0,S,S);g.clip()}
  box(0,0,S,S,'#afb4b7');rect(bloom,0,0,S,S,'#000000');rect(orm,0,0,S,S,id===0?'#ff8c95':'#ffdb07');
  if(id<4){
   const n=[2,4,6,4][id],h=S/n;
   for(let a=0;a<n;a++)for(let b=0;b<n;b++){
    box(a*h,b*h,h,h,['#c6cacf','#c6c1b9','#adb6b9','#747e85'][id]);
    const variation=rnd();
    if(harbourPolish)continue;
    box(a*h,b*h,h,h,'rgba(3,16,22,'+(variation*.12)+')');
    box(a*h,b*h,h,1.4,'#08162066');box(a*h,b*h,1,h,'#0c1d2e80');
    box(a*h+1,b*h+1,h-2,1,'#e3ecf969');
    if(id!==2)for(const u of [4,h-6])for(const v of [4,h-6])box(a*h+u,b*h+v,2,2,'#39445199');
   }
   for(let j=0;j<190;j++)box(rnd()*S,0,rnd()*3,rnd()*S,'#28354008');
  }else if(id===4||id===7){
   for(let j=0;j<S;j+=id===4?6:11)fade(0,j,S,id===4?6:11,id===4?'#0f161d':'#5a6977',id===4?'#45505d':'#bbc1c2');
   for(const x of [4,126,248])box(x,0,4,S,'#343d46');
   if(id===7){box(0,190,256,11,'#172331');box(0,202,256,3,'#e69239')}
  }else if(id===5){
   box(0,0,S,S,'#7f8889');arc(color,128,128,57,112,'#161d23');
   for(let i=0;i<9;i++){const r=i*Math.PI*2/9;stroke(color,128,128,128+85*Math.cos(r),128+85*Math.sin(r),27,'#343d46')}
   for(let i=14;i<113;i+=7)arc(color,128,128,i,1,'#69737c');
   for(let j=0;j<4;j++){const r=j*Math.PI/2+.785;stroke(color,128,128,128+112*Math.cos(r),128+112*Math.sin(r),4,'#151c21')}
   arc(color,128,128,108,6,'#a5a9a8');arc(color,128,128,12,22,'#68717a');
  }else if(id===6){
   box(0,0,256,256,'#122645');for(let i=0;i<=256;i+=16){box(i,0,1,256,'#566f93');box(0,i,256,1,'#425577')}
   for(let j=0;j<256;j+=64)box(j,0,3,256,'#adb4bd');rect(orm,0,0,S,S,'#ff45ab');
  }else if(id<32){
   const family=Math.floor((id-8)/4),variation=id%4;
   const brick=family===2,shop=family===4,wall=brick||family===3;
   if(brick){
    for(let j=0;j<S;j+=5)for(let i=-5;i<S;i+=10){
     const l=i+(j%10?5:0);
     box(l,j,10,5,'#574c48');box(l+.56,j+.67,9.44,4.33,rnd()>.5?'#9d6554':'#855046');
    }
   }else fade(0,0,S,S,['#2d4050','#59453c','#88503a','#c3b9a9','#42414a','#646e77'][family],['#1e303f','#353337','#674642','#929396','#22272d','#39424b'][family]);
   const nx=wall?3:shop?4:5,dy=wall?30:shop?48:13,hh=wall?174:shop?188:201;
   for(let i=0;i<nx;i++){
    const pad=wall?13:3,l=7+i*242/nx+pad,w=242/nx-pad*2;
    pane(l,dy,w,hh,(shop?i%2===1||variation!==0:
     variation===0?false:variation===1?i===0||i===3:variation===2?i===1||i===2||i===4:i===nx-1)?1+Math.floor(rnd()*5):0,brick||family===1||shop);
    if(wall){box(l-4,dy+hh+2,w+8,8,brick?'#ba9781':'#d5d3cf');box(l-6,dy-8,w+12,8,'#454343')}
    for(const g of [color,bloom]){
     rect(g,l,dy+hh*.27,w,4,'#1b252d');if(wall||shop)rect(g,l+w*.52,dy,2,hh,'#20282e');
    }
   }
   if(!wall){box(0,219,256,4,'#182331');box(0,225,256,2,'#99a0a5');box(0,242,256,5,'#101e27')}
   if(shop){box(0,0,S,44,'#101722');lit(0,34,256,4,hues[variation]);type(['KAI','NOODLES','KIOSK','RELAY'][variation],128,21,21,198,'#dfded9')}
  }else if(id<40){
   lit(0,0,S,S,hues[id-32]);box(0,128,S,3,'#f8efe622');
  }else if(id<56){
   const k=id%8,ink=hues[k],pale='#fff4df';
   box(0,0,S,S,'#141a20');rect(orm,0,0,S,S,'#ff682a');
   for(let y=0;y<S;y+=3)box(0,y,S,.61,'#ffffff0b');
   const letter=(str:string,x:number,y:number,size:number,width:number,c:string,bold=500)=>{
    for(const g of [color,bloom]){
     g.font=bold+' '+size+'px "Bahnschrift","Yu Gothic","Microsoft YaHei",sans-serif';
     g.textAlign='center';g.textBaseline='middle';g.fillStyle=c;g.fillText(str,x,y,width)
    }
   };
   if(id<48){
    const [glyph,label,num]=districtMarks[k];
    letter(num,128,28,18,155,ink);
    [...glyph].forEach((s,i)=>letter(s,128,49+(i+.5)*139/glyph.length,132/glyph.length,156,pale));
    letter(label,128,217,18,195,ink,600);
    lit(28,236,201,1.4,ink)
   }else{
    const [name,tag]=boardMarks[k];
    letter(name,128,109,81,220,pale,600);letter(tag,128,189,24,210,ink);
    lit(19,32,76,2,ink);lit(161,32,76,2,ink);
    letter(districtMarks[k][2],128,34,25,39,ink)
   }
  }else if(id<60){
   const k=id-56;box(0,0,S,S,['#1c2934','#3c3938','#17202b','#354450'][k]);
   for(let j=0;j<16;j++)for(let i=0;i<10;i++){
    const x=6+i*24.5,y=6+j*15.3;
    if(rnd()<.28){const col=rnd()<.58?'#e2a965':'#789cb5';rect(bloom,x,y,18,8,col+'a0');box(x,y,18,8,col+'ae')}
    else box(x,y,19,10,'#0c182399');
   }
   if(k===2)box(6,0,2,S,'#98a6b2');
  }else if(id===60){
   box(0,0,S,S,'#455459');arc(color,128,128,103,6,'#ead98c');arc(color,128,128,96,2,'#ffffcc');type('H',128,138,136,126,'#e3e4db',false);
   for(let a=0;a<12;a++){const v=a*Math.PI/6;lit(125+114*Math.cos(v),125+114*Math.sin(v),5,5,hues[0])}
  }else if(id===61){
   box(0,0,256,256,'#26313a');for(let j=-128;j<300;j+=36)stroke(color,j,256,j+128,0,17,'#e2a638')
  }else if(id===62){
   box(0,0,S,S,'#38495b');box(8,8,240,239,'#657484');box(127,8,3,240,'#192331');
   for(const x of [24,147]){box(x,44,82,63,'#152638');lit(x,40,82,3,'#ffc766');box(x+33,131,31,5,'#2d3c42')}
   box(0,232,256,20,'#242e34');type('SERVICES',128,23,13,179,'#f3efdf',false);
  }else if(id===63){
   box(0,0,256,256,'#48515b');for(let j=0;j<256;j+=27)box(0,j,256,11,'#22282b');
   for(const i of [36,105,151,220]){box(i-6,0,12,256,'#2d3436');box(i-3,0,6,256,'#bcbeb9')}
  }else if(id===80){
   box(0,0,S,S,'#11272b');
   for(let j=0;j<1650;j++){
    const a=rnd()*S,b=rnd()*S;
    color.fillStyle=['#266346','#458356','#203e38','#1d5337','#5f9350'][j%5];
    color.beginPath();color.ellipse(a,b,3+rnd()*5,1+rnd()*4,rnd()*3.14,0,Math.PI*2);color.fill()
   }
  }else if(id===81||id===82){
   // Baked corrugations work even on the small end doors of a stack.
   rect(orm,0,0,S,S,'#ff9d69');
   const step=id===81?12:36;
   for(let i=0;i<S;i+=step){
    box(i,0,step,S,'#d1d6d9');box(i+step*.64,0,step*.36,S,'#7a898f');
    box(i+step*.6,0,step*.08,S,'#f2f1ec');box(i+step*.92,0,step*.08,S,'#4d5863');
   }
   for(const y of [7,242])box(0,y,S,7,'#414957');
   for(let j=0;j<94;j++)box(rnd()*S,14,1+rnd()*2,rnd()*110,'#432a1c26');
   if(id===82){
    box(124,4,8,248,'#242d36');
    for(const x of [23,99,153,229]){
     box(x-4,12,12,234,'#3a414d');box(x-3,12,6,231,'#e9edf2');
     for(const y of [41,154,208])box(x-6,y,16,7,'#444d59');
    }
    box(158,23,66,36,'#243542');type('DH • 814',191,41,14,59,'#fffde6',false);
    box(36,126,56,44,'#ffcb4b');type('4.2 M',64,150,16,46,'#30271f',false);
   }
  }else if(id===83||id===84){
   const wood=id===84;
   box(0,0,S,S,wood?'#473328':'#232d39');
   for(let i=0;i<12;i++){
    const z=i*22;
    box(0,z,S,20,wood?['#aa7655','#926346','#ad8058'][i%3]:'#657280');
    box(0,z,S,1,'#dfcebb88');
    for(let j=0;j<16;j++){
     if(wood)box(rnd()*S-30,z+rnd()*20,26+rnd()*62,.6,'#39282755');
     else stroke(color,j*17,z+(i%2?4:16),j*17+9,z+(i%2?16:4),2.3,'#c8d3d8');
    }
    for(const x of [12,242])box(x,z+8,3,3,'#272625bb')
   }
  }else if(id===85){
   box(0,0,S,S,'#333c45');
   for(let i=0;i<10;i++)for(let j=-1;j<5;j++){
    const x=j*53+(i%2)*26,y=i*26;
    box(x,y,52,25,['#a29787','#b1b3ad','#9f9e97','#888a87'][Math.floor(4*rnd())]);
    box(x,y,52,1,'#d8cec2');box(x,y+23,52,2,'#33353c66')
   }
  }else if(id===86||id===98){
   box(0,0,S,S,'#172634');
   for(let i=0;i<32;i++){
    box(i*8,0,2,S,'#566879');box(0,i*8,S,2,'#6a7784');
   }
   if(id===98){
    for(let j=0;j<4;j++){
     const v=24+j*55;
     for(let i=0;i<6;i++)box(16,v+i*7,224,4,'#b1c1c7');
     box(16,v,7,39,'#d7dcda');box(234,v,7,39,'#d7dcda');
    }
    box(0,210,256,5,'#242833');lit(22,239,41,3,hues[0])
   }
  }else if(id===87){
   box(0,0,S,S,'#0e2431');
   for(let i=0;i<16;i++){box(0,i*16,S,1,'#273d48');box(i*16,0,1,S,'#273d48')}
   lit(12,10,232,35,hues[0]);type('BAY   /   港湾線',128,28,20,213,'#11333b',false);
   for(const [i,n] of ['NORTH PIER','MUSEUM','EAST AVE','WEST BLVD','CENTRAL'].entries()){
    const y=65+39*i,x=i===0?38:i<3?70:42;
    if(i)for(const g of [color,bloom])stroke(g,x,y,i===1?38:i===3?70:x,y-39,4,hues[3]);
    lit(x-5,y-5,10,10,i===0?hues[2]:hues[7]);
    type(n,157,y,14,120,'#ffeeda')
   }
  }else if(id>=88&&id<=97){
   const [first,last,k]=([
    ['KAI  /  09','MARINE FREIGHT',1],['NORTH   PIER','北埠頭    /    FERRY   04',0],
    ['TSUKI','COFFEE   •   月',4],['RIN   /   倫','VINYL    +    RADIO',2],['MORI','植物    /    FLORIST',0],
    ['MISOYA','味噌屋    •    24 H',1],['NAMI','PHARMACY    +    薬',3],['KASUMI','霞    /    SAKÉ',5],
    ['04','BOARDING    /    乗船',3],['09','KAI   /   LIFT',4]
   ] as [string,string,number][])[id-88];
   const light=hues[k],decal=id===88||id===97;
   box(0,0,S,S,decal?'#193348':'#0c1b26');rect(orm,0,0,S,S,'#ff8a39');
   for(const g of decal?[color]:[bloom,color]){
    rect(g,8,8,240,10,light);rect(g,8,235,240,10,light);
    for(let i=0;i<5;i++)stroke(g,19+12*i,52,25+12*i,32,6,light);
    rect(g,149,37,82,6,light)
   }
   type(first,128,id>=96?119:121,id>=96?149:82,216,'#fff4df',!decal);
   type(last,128,205,27,213,light,!decal);
  }else if(id===99){
   fade(0,0,S,S,'#93bfca','#2c4b67');rect(orm,0,0,S,S,'#ff3c88');
   for(let j=0;j<6;j++){box(j*49+4,0,5,S,'#23384a');box(j*49+9,0,2,S,'#a2ccd8')}
   for(let j=0;j<3;j++)box(0,7+119*j,S,5,'#293e53');
   for(let j=0;j<6;j++)stroke(color,j*5,256,187+j*5,0,4,'#eae9fe20');
   lit(10,239,231,3,hues[3]);
  }else if(id>=100){buildSamples(id,color,bloom,orm)}
  else if(id>=68&&id<72){buildSamples(109,color,bloom,orm)}
  else{screen(color,id,false);screen(bloom,id,true);rect(orm,0,0,S,S,'#ff5573')}
  if(closeDetail&&(id===80||id===84)){
   // Isolate live bark from milled cedar and individual blades from hedge
   // clusters. Leave a full mip gutter either side of the centre line.
   const fibre=randomUnit(8200+id);
   if(id===84){
    box(128,0,128,S,'#bfb4a5');
    for(let j=0;j<94;j++){
     const x=132+fibre()*121,y=fibre()*273-49;
     stroke(color,x,y,x+2*fibre()-1,y+12+fibre()*90,.7+fibre()*1.9,
       j%3?'#65534334':'#dacfb54d');
    }
   }else{
    // The botanical quad runs from the stem at lower left to the tip
    // at upper right. This tissue is multiplied by each cultivar's tint.
    box(128,0,128,S,'#c5cead');
    for(let i=1;i<=18;i++){
     const a=i/19,x=133+116*a,y=248-240*a;
     stroke(color,x,y,Math.min(251,x+52),Math.max(3,y-8),1.3,'#6b814148');
     stroke(color,x,y,x+6,Math.max(4,y-93),1.4,'#768f5f63');
    }
    stroke(color,132,250,250,6,4.1,'#7d925d');
    stroke(color,134,250,252,6,1.8,'#ebdfb6')
   }
  }
  if(id<32||id>=56){
   const data=color.getImageData(ox,oy,S,S),a=data.data;
   for(let i=0;i<a.length;i+=4){const d=(rnd()-.5)*(id<4?(harbourPolish?13:25):9);a[i]+=d;a[i+1]+=d;a[i+2]+=d}
   color.putImageData(data,ox,oy);
  }
  if(id<4||id===7||id>=16&&id<24||id===81||id===82||id===85){
   // Rain washes uncapped joints into the face below, with a few
   // oxidised streaks on plated steel and salt bloom on masonry.
   for(let j=0;j<48;j++){
    const u=7+rnd()*239,v=id<4?Math.floor(rnd()*4)*64:12,span=7+rnd()*102;
    const g=color.createLinearGradient(u,v,u,v+span);
    g.addColorStop(0,id===81||id===0?'#672b1946':'#171b222a');g.addColorStop(1,'#39322b00');
    color.fillStyle=g;color.fillRect(u,v,.52+rnd()*2.5,span);
   }
  }
  for(const g of maps)g.restore();
  relief(id,ox,oy,color,orm,normals);
 }
 return [...maps,normals].map((g,i)=>{const t=new T.CanvasTexture(g.canvas);t.name='Harbour '+['albedo','radiance','AO / roughness / metal','tangent normals'][i];t.anisotropy=4;if(i<2)t.colorSpace=T.SRGBColorSpace;return t});
}
export function createAtlas(){
 const [map,emissiveMap,orm,normalMap]=typeof document==='undefined'?[]:paint();
 const surface=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:1,metalness:orm?1:.14,emissive:0xffffff});
 if(map){surface.map=map;surface.emissiveMap=emissiveMap;surface.roughnessMap=surface.metalnessMap=surface.aoMap=orm;
  surface.normalMap=normalMap;surface.normalScale.setScalar(.73);surface.aoMapIntensity=.92;}
 surface.name='Harbour | enamel, masonry and curtain wall';
 const setTime=(time:TimeOfDay)=>{surface.emissiveIntensity=emissiveMap?({day:.23,morning:.27,evening:1.66,night:2.27})[time]:0};
 const off=surface.clone();off.name='Harbour / isolated circuit';off.emissiveIntensity=0;
 return {surface,setTime,off};
}
