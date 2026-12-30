import type {SoundscapeMotion} from './motion-soundscape';
const clamp=(n:number,a=0,b=1)=>Math.min(b,Math.max(a,n));
export type FlightAccent={kind:'boost'|'brake';strength:number;speed:number};
/** A short velocity-derived accent in addition to continuous airflow.
 * It cannot be triggered by a held button or collision-stalled motion.
 * Dash already owns its own discrete foley; do not duplicate it. */
export function createFlightAccent(){
 let previousSpeed=0,wasFlying=false,t=0,last=-10,afterDash=0,boosts=0,brakes=0;
 function clear(){previousSpeed=0;wasFlying=false;t=afterDash=0;last=-10}
 function step(dt:number,m:SoundscapeMotion):FlightAccent|undefined{
   const step=clamp(Number.isFinite(dt)?dt:0,0,.10);t+=step;afterDash=Math.max(0,afterDash-step);
   if(!m.flying||m.grounded||!Number.isFinite(m.speed+m.vertical)){previousSpeed=0;wasFlying=false;return}
   const speed=clamp(Math.hypot(m.speed,m.vertical),0,38),was=wasFlying;wasFlying=true;
   const change=speed-previousSpeed,lastSpeed=previousSpeed;previousSpeed=speed;
   if(m.dash){afterDash=.3;return}
   if(step<.01||!was||afterDash>0||t-last<.48)return;
   const acceleration=change/step;
   if(speed>6&&lastSpeed>1.1&&acceleration>8.8){last=t;boosts++;return {kind:'boost',strength:clamp(acceleration/30,.24,.84),speed}}
   if(lastSpeed>8&&speed<lastSpeed&&acceleration< -13){last=t;brakes++;return {kind:'brake',strength:clamp(-acceleration/36,.22,.80),speed}}
 }
 return {step,clear,reset(){clear();boosts=brakes=0},stats:()=>({boosts,brakes,speed:previousSpeed})};
}
