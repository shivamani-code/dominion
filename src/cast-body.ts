import type { DoomCastProfile, WorldCastState } from './player';

// Drop, lateral shift and forward shift in metres. Pelvis turn, chest pitch,
// bank and airborne knee lift in radians. Positive pitch leans into the cast.
type Beat=readonly [number,number,number,number,number,number,number];
type Motion={duration:number;load:Beat;drive:Beat};
const motions:Record<DoomCastProfile,Motion>={
 'mystic-bolt':{duration:.32,load:[.063,.038,-.043,.10,-.04,-.028,.15],drive:[.083,-.035,.081,-.12,.119,.048,.26]},
 'sorcerous-barrier':{duration:.26,load:[.136,-.054,.075,-.115,.128,.042,.33],drive:[.066,.021,-.041,.052,-.074,-.022,.12]},
 'mystic-bind':{duration:.54,load:[.142,.042,-.093,.116,-.135,-.064,.37],drive:[.096,-.056,.112,-.158,.175,.072,.24]},
 'energy-absorption':{duration:.42,load:[.092,-.061,-.062,-.108,-.084,.065,.22],drive:[.121,.052,.091,.146,.142,-.073,.36]},
 'apparition-surge':{duration:.51,load:[.085,.072,-.054,.18,-.063,-.085,.21],drive:[.185,-.062,.095,-.185,.183,.103,.4]},
 'stasis-field':{duration:.49,load:[.068,-.024,.024,-.054,.036,.024,.19],drive:[.117,.018,.055,.059,.095,-.021,.26]},
 'sentinel-command':{duration:.28,load:[.046,.035,-.026,.088,-.03,-.036,.12],drive:[.077,-.045,.066,-.11,.087,.036,.19]},
 'amplified-sorcery':{duration:1.04,load:[.156,.018,-.097,.085,-.15,-.027,.4],drive:[.204,-.027,.118,-.105,.206,.04,.48]},
 'power-siphon':{duration:.61,load:[.105,-.055,-.077,-.128,-.108,.071,.27],drive:[.055,.046,-.016,.104,-.044,-.051,.18]},
 'banish':{duration:.35,load:[.068,-.048,.064,-.104,.06,.041,.20],drive:[.104,.063,-.079,.168,-.105,-.084,.33]},
 'radial-burst':{duration:.5,load:[.218,0,-.053,0,.188,0,.52],drive:[.028,0,.037,0,-.136,0,.09]}
};

export function createCastBody(){
 const pose=new Float64Array(7);
 const smooth=(x:number)=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
 function step(dt:number,id:DoomCastProfile,state:WorldCastState,time:number,speed:number,air:boolean,dash:boolean){
   const m=motions[id],firing=state==='release'||state==='recover';
   const t=state==='recover'?time+.095:time;
   const active=state!=='idle'&&!dash;
   const hold=smooth(time/m.duration);
   const intensity=air?1:1-.72*smooth(speed/4);
   // Preserve continuity across rapid taps and interrupted casts. Let the
   // pelvis lead, then carry the shoulders through the strike.
   for(let i=0;i<pose.length;i++){
     const lag=i>=4?.036:0;
     let target=0;
     if(active&&firing){
       const u=Math.max(0,t-lag);
       const drive=1-smooth((u-.105)/.25);
       const rebound=Math.sin(Math.PI*smooth((u-.12)/.28));
       target=m.drive[i]*drive+(i===0?.045:-m.drive[i]*.31)*rebound;
     }else if(active){
       const breath=.036*Math.sin(time*3.55+i*.39)*hold;
       const stretch=id==='amplified-sorcery'&&i===0?.078*smooth((time-.56)/.61):0;
       target=m.load[i]*(.24+.76*hold+breath)-stretch;
       if(id==='mystic-bolt'&&time>.54){
         const pulse=Math.sin((time-.54)*Math.PI*2/.155);
         if(i===2)target-=.022*pulse;
         if(i===4)target+=.033*pulse;
       }
     }
     const rate=firing?(i>=4?18:25):active?14:19;
     pose[i]+=(target*intensity-pose[i])*(1-Math.exp(-dt*rate));
     if(!active&&Math.abs(pose[i])<.0001)pose[i]=0;
   }
   return pose;
 }
 return {step,pose,reset(){pose.fill(0)}};
}
