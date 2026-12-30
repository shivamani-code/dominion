import type {CityWarning} from './city-reaction';
import type {BeamListener} from './beam-sound';
/** Brief, original positional road warning. No alarm soundtrack or loops.
 * One actual responding moving car initiates a single horn event. */
export function createCityWarningSound(){
 let active:{nodes:OscillatorNode[];gain:GainNode;pan:StereoPannerNode}|undefined,issued=0,skipped=0,lastDuration=0,lastPan=0,lastGain=0;
 function stop(){
   const a=active;if(!a)return;active=undefined;
   for(const o of a.nodes){try{o.stop()}catch{}o.disconnect();}
   a.gain.disconnect();a.pan.disconnect();
 }
 function play(ctx:AudioContext|undefined,master:GainNode|undefined,v:CityWarning,listener:BeamListener,enabled:boolean){
   if(!enabled||!ctx||!master||ctx.state!=='running'||active){skipped++;return false;}
   const dx=v.point.x-listener.position.x,dy=v.point.y-listener.position.y,dz=v.point.z-listener.position.z,d=Math.hypot(dx,dy,dz);
   if(!Number.isFinite(d)||d>32){skipped++;return false;}
   const now=ctx.currentTime,duration=.18+.085*v.strength,amp=.23*v.strength/(1+(d/10)**2);
   const pan=ctx.createStereoPanner(),gain=ctx.createGain();
   pan.pan.value=Math.max(-.92,Math.min(.92,(dx*listener.right.x+dy*listener.right.y+dz*listener.right.z)/Math.max(3,d)));
   gain.gain.setValueAtTime(.0001,now);
   gain.gain.exponentialRampToValueAtTime(Math.max(.002,amp),now+.022);
   gain.gain.exponentialRampToValueAtTime(Math.max(.001,amp*.71),now+duration-.06);
   gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
   gain.connect(pan);pan.connect(master);
   const nodes=[ctx.createOscillator(),ctx.createOscillator()];
   for(const [i,o] of nodes.entries()){
     o.type=i?'triangle':'sawtooth';o.frequency.setValueAtTime(i?487:362,now);
     o.frequency.linearRampToValueAtTime(i?474:355,now+duration);o.connect(gain);o.start(now);o.stop(now+duration+.01);
   }
   active={nodes,gain,pan};issued++;lastDuration=duration;lastPan=pan.pan.value;lastGain=amp;
   nodes[1].onended=()=>{if(active?.nodes===nodes){active=undefined;for(const o of nodes)o.disconnect();gain.disconnect();pan.disconnect();}};
   return true;
 }
 return {play,stop,stats:()=>({issued,skipped,active:Number(!!active),lastDuration,lastPan,lastGain})};
}

