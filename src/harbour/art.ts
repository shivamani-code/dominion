// Print fallback for the four photo campaigns, plus blade signs and
// small counter displays. Their frames stay dark even at full exposure.
type Context=CanvasRenderingContext2D;
export const screenInk=['#ff674e','#64c5ff','#92ddbe','#efb374','#a8c8e2','#f0ba86','#9ddfd6','#e59c90'];
const signs=[
 ['N I V A','OPTICS','01'],['A R C','AUDIO','02'],['M I R E','BOTANICS','03'],['K A I L A','MOBILITY','04'],
 ['K Ō Y Ō','GARDEN','05'],['V A L E','HOTEL','06'],['K A I','MARINE','07'],['R I N','RECORDS','08']
];
// Blade artwork has a 1:2 physical aspect ratio. Draw the emblem in
// square units and compensate here, before the atlas is wrapped on the sign.
const marks=[
 'M-66 0 Q-3 -78 66 0 Q3 78 -66 0 Z M-22 0 A22 22 0 1 0 22 0 A22 22 0 1 0 -22 0 M36 -44 L57 -52',
 'M-60 -4 V15 M-40 -25 V35 M-20 -13 V18 M0 -53 V53 M20 -32 V23 M40 -12 V40 M60 -9 V7',
 'M0 54 Q-6 0 0 -45 M-6 14 Q-50 16 -53 -40 Q-8 -36 -6 14 M3 28 Q47 26 55 -24 Q14 -21 3 28 M0 -53 L8 -42',
 'M-54 41 L-6 -49 L46 41 L18 41 L-6 -1 L-28 41 Z M-30 -43 L-58 10 M22 -43 L58 15',
 'M-62 27 L-22 -33 L8 6 L27 -18 L64 27 Z M-46 43 H47 M8 -39 A12 12 0 1 1 32 -39 A12 12 0 1 1 8 -39',
 'M-65 -40 H-33 L0 11 L33 -40 H65 L0 55 Z M-9 -44 L0 -30 L9 -44 M-51 13 L-19 52 M51 13 L19 52',
 'M-53 14 Q-34 -10 -12 4 T38 4 Q47 0 55 -8 M-51 37 Q-33 16 -12 28 T36 27 M-38 -15 Q-6 -75 38 -24 M-24 -16 L-7 -29 L2 -20',
 'M-52 0 A52 52 0 1 1 52 0 A52 52 0 1 1 -52 0 M-10 0 A10 10 0 1 1 10 0 A10 10 0 1 1 -10 0 M-37 2 Q-36 -29 -7 -35 M6 35 Q35 30 37 5'
];
export function screen(g:Context,id:number,emission:boolean){
 const k=id%8,ink=screenInk[k],plate=id>=72;
 const [title,tag,num]=signs[k];
 const paper=emission?'#e9dcc5':'#fff8e5';
 const dark=emission?'#000000':'#191f24';
 const rect=(x:number,y:number,w:number,h:number,c:string)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
 const text=(s:string,y:number,size:number,width:number,c:string,bold=false)=>{
  g.font=(bold?'600 ':'400 ')+size+'px "Bahnschrift","Segoe UI",Arial,sans-serif';
  g.textAlign='center';g.textBaseline='middle';g.fillStyle=c;g.fillText(s,128,y,width)
 };
 rect(0,0,256,256,dark);
 if(!plate){
  const x=128,y=107;
  for(let i=0;i<15;i++){
   g.strokeStyle=ink;g.globalAlpha=.35+.6*i/15;
   g.beginPath();g.ellipse(x,y,69,28+i*1.54,i*.155+k,0,Math.PI*2);g.lineWidth=1.19;g.stroke()
  }
  g.globalAlpha=1;text(title,205,35,193,paper);return
 }
 g.save();
 g.translate(128,82);g.scale(1.18,.58);g.lineJoin='round';g.lineCap='round';
 g.lineWidth=7.25;g.strokeStyle=k%3===1?paper:ink;
 g.stroke(new Path2D(marks[k]));
 g.restore();
 rect(29,19,198,1.09,ink);rect(29,236,198,1.05,ink);
 rect(30,20,2,7,ink);rect(225,229,2,7,ink);
 text(title,148,37,196,paper,true);text(tag,176,15,137,ink);
 rect(50,215,43,1.9,ink);rect(163,215,43,1.9,ink);
 text(num,216,14,53,paper,true);
 if(!emission)for(let i=0;i<128;i++)rect(5,3+i*2,246,.47,'#06090939')
}
