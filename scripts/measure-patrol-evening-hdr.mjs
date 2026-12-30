import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';import {DataUtils} from 'three';import fs from 'node:fs';import {execFileSync} from 'node:child_process';
for(const file of ['public/assets/lighting/qwantani_sunset_puresky_2k.hdr','src/assets/qwantani_dusk_2_puresky_2k.hdr','src/assets/qwantani_moon_noon_puresky_2k.hdr']){
 const b=fs.readFileSync(file),im=new HDRLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)),w=im.width,h=im.height,p=im.data;
 const rgb=(x,y)=>[0,1,2].map(c=>DataUtils.fromHalfFloat(p[(y*w+x)*4+c])),med=l=>l.sort((a,b)=>a-b)[Math.round((l.length-1)*.5)],median=(a,b)=>[0,1,2].map(c=>{let l=[];for(let y=Math.floor(h*a);y<h*b;y+=2)for(let x=0;x<w;x+=3)l.push(rgb(x,y)[c]);return med(l)});
 console.log(file,JSON.stringify([median(.47,.5),median(.22,.26),median(.01,.06),median(.39,.43)]));
 for(const exp of [.08,.16,.27,.42]){
 const W=768,H=384,buf=Buffer.alloc(W*H*3);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const color=rgb(Math.min(w-1,Math.floor(w*x/W)),Math.min(h-1,Math.floor(h*y/H)));for(let c=0;c<3;c++){const val=color[c]*exp,t=Math.max(0,Math.min(1,(val*(2.51*val+.03))/(val*(2.43*val+.59)+.14)));buf[(y*W+x)*3+c]=Math.round(255*(t<.0031308?t*12.92:1.055*Math.pow(t,1/2.4)-.055));}}
 execFileSync('ffmpeg',['-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',W+'x'+H,'-i','pipe:0','-frames:v','1',process.env.TEMP+'\\dominion-'+file.split('/').at(-1)+'-'+exp+'.png'],{input:buf});
 }
}