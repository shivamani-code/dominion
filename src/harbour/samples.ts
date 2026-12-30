import {harbourPolish} from './polish.ts';
// Material plates used by the Exchange, high line, hotel and shops.
// The panel edges, frit, cavities and reflected light are separate from
// the actual light sources. Only the latter go into the radiance sheet.
type Layer=CanvasRenderingContext2D;
const tenants=[
 ['K A I L A','AERIAL    /    DEPARTURES','02','#a9efff'],
 ['N I V A','ATELIER   &   OPTICS','09','#eec8a2'],
 ['S E N','CENTRAL   /   BOOKS','17','#efaa8d'],
 ['A R C','SOUND    /    LAB','23','#fa7772'],
 ['Y Ō H A','DINING    /    GARDEN','05','#fddeb1'],
 ['M I R E','ATMOSPHERIC    RESEARCH','27','#abf4df'],
 ['T O K I','TEA   &   CERAMICS','12','#f1e6d5']
];
export function buildSamples(id:number,c:Layer,e:Layer,m:Layer){
 let seed=1421*id;
 const rnd=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
 function rect(g:Layer,x:number,y:number,w:number,h:number,ink:string){
  g.fillStyle=ink;g.fillRect(x,y,w,h)
 }
 function band(x:number,y:number,w:number,h:number,ink:string){rect(c,x,y,w,h,ink)}
 function emit(x:number,y:number,w:number,h:number,ink:string){band(x,y,w,h,ink);rect(e,x,y,w,h,ink)}
 function text(str:string,x:number,y:number,s:number,w:number,ink:string,weight=500,light=true){
  for(const g of light?[c,e]:[c]){
   g.font=weight+' '+s+'px "Bahnschrift", "Segoe UI", Arial, sans-serif';
   g.textAlign='center';g.textBaseline='middle';g.fillStyle=ink;g.fillText(str,x,y,w)
  }
 }
 function wash(y:number,h:number,values:string[]){
  const fade=c.createLinearGradient(0,y,0,y+h);
  values.forEach((value,i)=>fade.addColorStop(i/(values.length-1),value));
  c.fillStyle=fade;c.fillRect(0,y,256,h)
 }
 function stroke(g:Layer,x:number,y:number,u:number,v:number,color:string,width=1){
  g.lineWidth=width;g.strokeStyle=color;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke()
 }
 function disk(g:Layer,x:number,y:number,r:number,color:string){
  g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=color;g.fill()
 }
 const pale='#f7ede0',gold='#e5b379',ice='#86d7e6',umber='#141719';
 band(0,0,256,256,'#12171b');rect(m,0,0,256,256,'#ff6732');
 if(id===100){
  // Satin alloy. Its narrow highlights follow the individual curved normals.
  band(0,0,256,256,'#ebe9e4');
  for(let i=0;i<1190;i++){
   const x=rnd()*370-155,y=rnd()*256;
   band(x,y,rnd()*147+15,rnd()*.69+.18,rnd()>.35?'#27303515':'#ffffff71')
  }
  for(let j=0;j<17;j++){
   const x=rnd()*256,y=rnd()*256;
   stroke(c,x,y,x+rnd()*32,y-rnd()*3,'#716d6129',.55)
  }
 }else if(id===101){
  // Uninterrupted mineral surfaces with fine pores and curing marks.
  band(0,0,256,256,'#cec9bc');
  for(let i=0;i<900;i++){
   band(rnd()*264-16,rnd()*247,1+24*rnd(),1+6*rnd(),rnd()>.6?'#fff9df13':'#4749440a');
  }
  for(let i=0;i<1150;i++)disk(c,256*rnd(),256*rnd(),.17+rnd()**4*1.22,'#30363741');
  if(!harbourPolish)for(const x of [30,128,226])for(const y of [34,221]){
   disk(c,x,y+1,3.3,'#f5f4ed');disk(c,x,y,3.1,'#504e49');disk(c,x+.3,y+.6,2,'#838275');
   const g=c.createLinearGradient(x,y,x,y+60);g.addColorStop(0,'#34291e2a');g.addColorStop(1,'#342b2100');
   c.fillStyle=g;c.fillRect(x-2.4,y+3,5,67);
  }
  if(!harbourPolish)for(const x of [5,250]){band(x,4,1.6,248,'#574f47');band(x+1.6,4,1,248,'#e8e1d5')}
 }else if(id<=105){
  const variant=id-102;
  const cool=variant===2||variant===0;
  wash(0,256,cool?['#1c272e','#4a626f','#35464e','#172731','#25313a']:['#191a1e','#5e554e','#483e37','#272326','#161b20']);
  rect(m,0,0,256,256,'#ff3706');
  for(let j=0;j<4;j++){
   const x=6+j*61;
   const lit=variant===1?j!==2:variant===2?j===2||j===3:variant===3?j===0:false;
   const tint=cool?'#cbe4ec':'#ffd8a1';
   if(lit){
    const glow=e.createLinearGradient(0,18,0,231);
    glow.addColorStop(0,tint+'59');glow.addColorStop(.56,tint+'24');glow.addColorStop(1,'#000000');
    e.fillStyle=glow;e.fillRect(x+2,15,57,221);
    band(x+2,11,57,217,tint+'18');
    emit(x+5,25+4*(j%2),43,2.1,tint);
    for(let i=0;i<3;i++){
     const y=131+rnd()*63,w=12+15*rnd(),u=x+3+rnd()*(54-w);
     for(const g of [e,c])rect(g,u,y,w,233-y,'#111820b2');
    }
    if(j%2===0)for(let k=0;k<9;k++)for(const g of [c,e])rect(g,x+2,44+7*k,57,3.7,'#1c2229ac')
   }
   for(const g of [c,e]){
    rect(g,x,0,2.5,256,'#070f15');rect(g,x,13,61,2,'#0e151b');
    rect(g,x,208,61,3,'#0a1115')
   }
   band(x+2.5,8,.8,225,'#a3a9a780');
   for(let k=0;k<20;k++)band(x+3,174+k*2,56,.45,'#b4bdc146');
   rect(m,x,0,2.5,256,'#ff70a6');
  }
  band(0,231,256,25,'#1e272d');band(0,232,256,2,'#808b91');
  band(0,0,256,10,'#11191d');band(248,6,4,248,'#0b141b');
 }else if(id===106){
  for(let i=0;i<16;i++){
   wash(i*16,15,['#0b1118','#262c2f','#4c5356','#b0aca2','#747679']);
   band(0,i*16+15,256,1,'#141b22')
  }
  for(const x of [8,81,174,246]){band(x,0,3,256,'#1b2124');band(x,0,1,256,'#868887')}
 }else if(id===107){
  band(0,0,256,256,'#b3b2a8');
  for(const y of [5,26,215,245]){
   band(0,y,256,4,'#444846');band(0,y+4,256,1,'#ecece2');
  }
  for(const x of [8,128,246]){
   band(x,7,2,240,'#545653');band(x+2,8,1,238,'#e1e1d8');
   for(const y of [16,35,205,232]){disk(c,x+7,y,2.1,'#555852');disk(c,x+7,y+.7,1.3,'#dbd8cf')}
  }
  for(let i=0;i<14;i++){
   const x=138+i*7,y=50;
   band(x,y,4.1,43,'#313739');band(x,y,4.1,2.8,'#141818')
  }
  text('PT . 103',67,174,13,55,'#434545',600,false);
 }else if(id===108){
  band(0,0,256,256,'#333739');
  for(const y of [25,222])band(0,y,256,4,'#d2b26c');
  for(const x of [30,65,100]){
   for(const sign of [-1,1])stroke(c,x,128+sign*43,x+22,128,'#f2db98',8)
  }
  text('A 9',187,126,47,80,pale,500,false);
 }else if(id===109){
  wash(0,256,['#29231f','#484641','#14191b']);
  rect(m,0,0,256,256,'#ff3a05');
  for(let j=0;j<6;j++){
   const x=j*42+3;
   emit(x,24,33,2.7,'#ffe5b0');band(x,26,36,153,'#dea85e22');
   rect(e,x,27,36,130,'#dfa66c42');
   for(const k of [0,1,2]){
    const y=80+k*35;
    band(x,y+21,35,3,umber);
    for(let i=0;i<5;i++){
     const v=rnd()*17+3;
     band(x+i*6.6,y+21-v,4.66,v,['#c7aea0','#82664c','#2d373e'][Math.floor(rnd()*3)])
    }
    emit(x,y+24,35,1.6,'#f9ca8e')
   }
   band(x,6,2.6,243,umber);
  }
  band(0,188,256,68,'#202123');band(0,188,256,3,'#ae8660');
 }else if(id===110){
  text('BAY  /  09',66,28,20,105,pale,650);
  text('DEPARTURES',192,28,12,96,gold);
  for(let i=0;i<5;i++){
   const y=64+i*37;
   band(10,y-17,236,1,'#50616d');emit(13,y-9,3,18,i%2?ice:gold);
   text(['ARCHIVE','MUSEUM','SEAFRONT','NORTH PIER','KŌYŌ'][i],85,y,13,114,pale);
   text(['01','02','03','01','02'][i],170,y,13,36,ice);
   text(['01','03','08','14','17'][i]+' m',218,y,14,37,gold);
  }
 }else if(id===111){
  band(0,0,256,256,'#2a3438');emit(34,24,188,2,gold);
  text('N   /    E',128,57,24,163,pale);
  text('0 4',128,121,84,206,pale,350);
  text('CENTRAL',128,190,22,194,pale,500);
  text('EXCHANGE   QUARTER',128,220,12,168,gold);
 }else if(id<119){
  const [name,tag,index,ink]=tenants[id-112];
  wash(0,256,['#151a1f','#242627','#14171a']);
  band(0,0,256,14,'#080c10');band(0,243,256,13,'#080c10');
  text(name,128,118,72,210,pale,id%2?400:600);
  text(tag,128,183,21,189,ink,500);
  emit(24,44,69,1.5,ink);emit(164,44,69,1.5,ink);text(index,128,44,18,29,ink);
 }else if(id===119){
  wash(0,256,['#729099','#314951','#28373e','#162027']);
  rect(m,0,0,256,256,'#ff3605');
  for(let y=196;y<252;y+=3)band(0,y,256,.89,'#a6c0be70')
 }else{
  band(0,0,256,256,'#616568');
  for(let j=0;j<32;j++)for(let k=0;k<32;k++){
   const x=8*j+2+(k%2)*4,y=k*8+3;
   disk(c,x,y+.8,2.75,'#a8a8a4');disk(c,x,y,2.75,'#141a1c')
  }
 }
}

