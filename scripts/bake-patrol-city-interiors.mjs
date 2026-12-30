// Original DOMINION set dressing. Small closed-set ray caster, not external art.
// Offline only. Unit metres, x across, y up, +z into a room. Six distinct
// miniature scenes seen from outside. No renderer runtime, network, copied
// Cinderglass pixels or newly traversable building interiors.
import fs from 'node:fs';import {execFileSync} from 'node:child_process';
const N=128,pad=4,t=N+pad*2,kinds=['study','hotel','office','lounge','reception','dining'],atlasW=3*t,atlas=Buffer.alloc(atlasW*2*t*3);
function build(name){
 const os=[],ls=[]; const solid=(x,y,z,X,Y,Z,col,em=0,surf='plain')=>os.push({a:[x,y,z],b:[X,Y,Z],col,em,surf});
 const light=(x,y,z,p,r,g,b)=>ls.push({p:[x,y,z],power:p,c:[r,g,b]});
 const ceiling=[.76,.76,.72],wall=[.75,.67,.56],wood=[.23,.145,.093],dark=[.07,.08,.077],linen=[.87,.81,.67];
 solid(-3,-.09,-.02,3,0,5,[.32,.24,.17],0,'floor');solid(-3,3,-.04,3,3.12,5,ceiling);
 solid(-3.07,0,-.02,-3,3,5,wall);solid(3,0,-.02,3.07,3,5,[.68,.67,.61]);solid(-3,0,4.40,3,3,4.52,wall,0,'plaster');
 solid(-3,.03,4.33,3,.16,4.40,wood);solid(-3,2.91,4.34,3,2.98,4.4,linen);
 const putLamp=(x,y,z)=>{solid(x-.28,y+.06,z-.23,x+.28,y+.1,z+.23,dark);solid(x-.035,y+.1,z-.035,x+.035,y+.64,z+.035,[.31,.27,.15]);solid(x-.30,y+.58,z-.23,x+.30,y+.91,z+.23,[1,.82,.49],1.9);light(x,y+1.06,z,5.6,1,.81,.55)};
 const picture=(x,y,w,h)=>{solid(x-w,y-h,4.29,x+w,y+h,4.37,dark);solid(x-w+.055,y-h+.055,4.23,x+w-.055,y+h-.055,4.29,[.65,.56,.42]);solid(x-w*.65,y-h*.62,4.19,x+w*.11,y+h*.51,4.23,[.19,.33,.32]);solid(x+w*.18,y-h*.33,4.20,x+w*.69,y+h*.54,4.24,[.47,.29,.19]);};
 const consoleAt=(x,y,z,w)=>{solid(x-w,y-.12,z-.30,x+w,y,z+.30,wood);for(const a of [-1,1])solid(x+a*w-.045,.01,z-.16,x+a*w+.045,y,z+.17,dark)};
 const shade=(x,width)=>{solid(x-width,.22,.12,x+width,2.97,.21,[.48,.42,.31],0,'curtain')};
 const screen=(x,y,z)=>{solid(x-.45,y,z,x+.45,y+.54,z+.085,dark);solid(x-.38,y+.06,z-.012,x+.38,y+.47,z,[.23,.44,.60],.55);solid(x-.045,y-.22,z,x+.045,y,z+.065,dark)};
 if(name==='office'||name==='reception'){
  for(const x of [-1.75,.85]){solid(x-.49,2.94,1.25,x+.49,2.975,2.12,[.95,1,1],4);light(x,2.82,1.7,6,.86,.94,1);}
  if(name==='office'){for(const x of [-1.1,1.29]){consoleAt(x,1.02,2.55,.89);screen(x,1.24,2.65);solid(x-.3,.58,2.07,x+.3,1.05,2.20,[.12,.18,.20]);}picture(-1.3,1.96,.74,.38);}
  else {solid(-1.98,.02,2.66,1.22,1.22,3.37,[.23,.19,.16],0,'panel');solid(-2.01,1.22,2.62,1.25,1.29,3.4,linen);picture(.3,2.1,1.08,.46);putLamp(1.95,.78,3.7);consoleAt(1.95,.84,3.68,.45);}
 }else if(name==='hotel'){solid(-1.33,.02,2.55,1.22,.55,4.22,[.38,.28,.19]);solid(-1.33,.55,2.52,1.22,.77,4.18,linen);solid(-1.40,.53,4.18,1.28,1.46,4.28,[.29,.21,.16],0,'panel');picture(0,2.00,.70,.33);putLamp(-1.9,.70,3.55);consoleAt(-1.9,.76,3.55,.49);shade(2.6,.4);}
 else if(name==='study'){consoleAt(.62,1.05,2.62,.92);putLamp(1.14,1.05,2.62);for(const y of [.32,.91,1.5,2.09]){solid(-2.43,y,3.59,-.88,y+.07,4.24,wood);for(let j=0;j<8;j++){const x=-2.35+j*.17;solid(x,y+.07,3.83,x+.11,y+.16+.25*(.5+.5*Math.sin(j*1.6+y)),4.19,[.15+j*.027,.20+.04*(j%3),.19]);}}picture(.65,1.91,.64,.4);shade(-2.81,.24);}
 else if(name==='lounge'){solid(-1.85,.03,3,1.62,.46,3.93,[.21,.30,.28]);solid(-1.85,.42,3.87,1.62,1.08,4.18,[.32,.39,.34]);for(const x of [-1.7,1.48])solid(x-.14,.40,2.9,x+.14,.76,4.0,wood);consoleAt(-.22,.56,2.15,.78);putLamp(2.19,.74,3.5);consoleAt(2.19,.8,3.5,.48);picture(-.55,2.0,.82,.43);shade(-2.4,.4);}
 else{consoleAt(.08,1.04,2.58,1.2);for(const x of [-1.0,.09,1.1])solid(x-.26,.5,3.1,x+.26,1.31,3.22,[.32,.22,.14]);solid(-.41,2.15,2.46,.41,2.30,2.92,[1,.75,.38],2.4);solid(-.025,2.30,2.65,.025,3,2.7,dark);light(0,2.08,2.65,8,1,.82,.60);picture(.15,1.93,.68,.45);shade(2.61,.22);}
 if(!['office','reception'].includes(name))light(-.8,2.68,1,3.7,1,.90,.76);
 return {os,ls};}
function hit(os,o,d,max=1e8){let best=max,obj=null,ax=2,sign=1;for(const s of os){let t0=-1e10,t1=max,axis=0,n=0;for(let a=0;a<3;a++){const inv=1/(d[a]||1e-13),v=(s.a[a]-o[a])*inv,w=(s.b[a]-o[a])*inv,m=Math.min(v,w),M=Math.max(v,w);if(m>t0){t0=m;axis=a;n=inv<0?1:-1;}t1=Math.min(t1,M);if(t1<t0)break;}if(t0>1e-5&&t0<best&&t0<=t1){best=t0;obj=s;ax=axis;sign=n;}}return obj?{best,obj,ax,sign}:null;}
const byte=x=>Math.round(255*Math.min(.985,Math.max(0,x)<=.0031308?12.92*x:1.055*Math.pow(x,1/2.4)-.055));
for(const [idx,name] of kinds.entries()){
 const {os,ls}=build(name),tile=Buffer.alloc(N*N*3),o=[-.30+.11*idx,1.42+(idx%2)*.13,-3.1];let total=0;
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){const v=[0,0,0];for(const [sx,sy] of [[.25,.25],[.75,.75]]){
 const x=-1.68+3.36*(i+sx)/N,y=2.78-2.55*(j+sy)/N,d=[x-o[0],y-o[1],-o[2]],res=hit(os,o,d);
 if(!res)continue;const {best,obj,ax,sign}=res,p=o.map((n,a)=>n+best*d[a]);p[ax]+=.0002*sign;
 let grain=1;if(obj.surf==='floor')grain=.9+.08*Math.sin(4*p[0]+.3*Math.sin(p[2]))+.04*Math.cos(14*p[2]);if(obj.surf==='curtain')grain=.73+.22*Math.cos(p[0]*18);if(obj.surf==='panel')grain=.86+.07*Math.cos(p[0]*13);
 const sky=.18+.09*(p[1]/3),illum=[sky,sky*.98,sky*.94];
 for(const l of ls){const L=l.p.map((n,a)=>n-p[a]),ds=L.reduce((s,n)=>s+n*n,0),r=Math.sqrt(ds),nl=sign*L[ax]/r;if(nl<=0||hit(os,p,L,.999))continue;for(let c=0;c<3;c++)illum[c]+=l.c[c]*(.18+nl*.82)*l.power/(1.8+ds);}
 for(let c=0;c<3;c++){const rad=obj.col[c]*(illum[c]*grain+obj.em);v[c]+=1-Math.exp(-rad*1.42);}
 }const ptr=(j*N+i)*3;for(let c=0;c<3;c++)tile[ptr+c]=byte(v[c]*.5);total+=tile[ptr+1];}
 const file='src/assets/patrol-room-'+name+'.webp';execFileSync('ffmpeg',['-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',N+'x'+N,'-i','pipe:0','-frames:v','1','-c:v','libwebp','-lossless','1',file],{input:tile});
 for(let y=0;y<t;y++)for(let x=0;x<t;x++){const p=(Math.min(N-1,Math.max(0,y-pad))*N+Math.min(N-1,Math.max(0,x-pad)))*3,a=((Math.floor(idx/3)*t+y)*atlasW+(idx%3)*t+x)*3;tile.copy(atlas,a,p,p+3);} console.log(name,(total/(N*N)).toFixed(1),fs.statSync(file).size);
}execFileSync('ffmpeg',['-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',atlasW+'x'+(2*t),'-i','pipe:0','-frames:v','1','-c:v','libwebp','-lossless','1','src/assets/patrol-fitted-room-atlas.webp'],{input:atlas});