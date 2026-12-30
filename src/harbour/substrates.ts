import * as T from 'three';

// One texture unit for five 512px materials and all their mip levels.
// Layers 0..4 hold tangent XY, roughness and cavity. Layers 5..9 store
// multiplicative RGB residuals in linear space, centred on byte 128.
// The five spare alpha planes in the colour layers hold white stencil
// coverage. One bake at load, no decal mesh or additional GPU allocation.
// Each label has a 4:1 layout and clear bands above and below for mips.
function stencils(bytes:Uint8Array){
 if(typeof document==='undefined')return;
 const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
 const g=canvas.getContext('2d',{willReadFrequently:true});if(!g)return;
 const zones=['EX','KY','EA','HC','QY'];
 const names=['EXCHANGE','KOYO','EAST','CENTRAL','QUAY'];
 for(let layer=0;layer<5;layer++){
  g.clearRect(0,0,512,512);g.fillStyle=g.strokeStyle='#fff';
  const stamp=(row:number,title:string,unit:string,id:number)=>{
   g.save();g.translate(22,128*row+18);
   g.lineWidth=4;
   g.strokeRect(4,6,78,78);g.beginPath();
   if(row===0){
    // Insulator and a clipped lightning strike.
    g.moveTo(47,15);g.lineTo(24,49);g.lineTo(42,49);g.lineTo(36,73);
    g.lineTo(65,37);g.lineTo(48,37);g.lineTo(56,15);g.closePath();g.fill();
   }else if(row===1){
    for(let k=0;k<3;k++){
     g.moveTo(18,27+19*k);g.lineTo(40,21+19*k);g.lineTo(68,27+19*k);
    }
    g.stroke()
   }else if(row===2){
    g.arc(43,45,22,0,Math.PI*2);g.stroke();
    g.fillRect(40,13,6,64);g.fillRect(12,42,62,6)
   }else{
    for(let k=0;k<3;k++){
     g.moveTo(18+19*k,22);g.lineTo(29+19*k,45);g.lineTo(18+19*k,68);
    }
    g.stroke()
   }
   g.font='bold 47px Arial, sans-serif';g.fillText(title,102,44,352);
   g.font='bold 23px Consolas, monospace';
   g.fillText(names[layer]+' / '+unit,104,79,231);
   g.fillRect(103,53,350,2);
   const rng=randomUnitStencil(layer*19+id);
   for(let x=351;x<453;){
    const w=2+Math.floor(rng()*6);g.fillRect(x,62,w,18);x+=w+2+Math.floor(rng()*4)
   }
   g.restore()
  };
  stamp(0,'HV  '+zones[layer]+'–12','SWITCH',12);
  stamp(1,'INTAKE   03','FILTER',3);
  stamp(2,zones[layer]+'  17 / B','SURVEY',17);
  stamp(3,'KEEP CLEAR','BAY 04',4);
  const pixels=g.getImageData(0,0,512,512).data;
  let dst=(5+layer)*512*512*4+3;
  for(let i=3;i<pixels.length;i+=4,dst+=4)bytes[dst]=pixels[i]
 }
}
function randomUnitStencil(seed:number){
 return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}

function array(bytes:Uint8Array,size:number){
 const map=new T.DataArrayTexture(bytes,size,size,10);
 map.wrapS=map.wrapT=T.RepeatWrapping;
 map.magFilter=T.LinearFilter;
 map.minFilter=size>1?T.LinearMipmapLinearFilter:T.LinearFilter;
 map.generateMipmaps=size>1;
 map.anisotropy=2;
 map.name='Harbour / mineral and wood library';
 map.needsUpdate=true;
 return map
}
const initial=new Uint8Array(40).fill(128);
for(let i=3;i<40;i+=4)initial[i]=255;
export const substrates={value:array(initial,1)};
export const substrateReady={value:0};
let job:Promise<void>|undefined;
export function loadSubstrates(){
 return job??=(async()=>{
  try{
   const r=await fetch(new URL('./substrates.bin',import.meta.url));
   if(!r.ok)return;
   const bytes=new Uint8Array(await r.arrayBuffer());
   if(bytes.length!==512*512*40)return;
   // Keep the base layers usable even if the platform denies a 2D context.
   try{stencils(bytes)}catch{for(let i=5*512*512*4+3;i<bytes.length;i+=4)bytes[i]=0}
   const old=substrates.value;
   substrates.value=array(bytes,512);substrateReady.value=1;old.dispose()
  }catch{/* Existing local artwork and fine normals remain available offline. */}
 })()
}

