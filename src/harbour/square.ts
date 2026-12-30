import type {HarbourKit} from './kit.ts';
import {Tile as A} from './atlas.ts';
import {bronze,blueblack,nickel,pair,steel,coal,rolled} from './sections.ts';

// Original museum sculpture cluster (805), coping (715), map table (679)
// and recessed spots (1414). Their origin, draw grouping and scale stay
// unchanged. Only the masonry underneath them is permanent.
export function tideCourt(kit:HarbourKit){
 const x=92.08,z=-95.91;
 kit.ground([x,.537,z],[8.273,.824,8.412],(p,w,h,d)=>{
  rolled(p,0,-.217,0,w,.391,d,.21,A.precast,steel,4);
  rolled(p,0,.034,0,w-.241,.117,d-.187,.198,A.satin,coal,4);
  rolled(p,0,.235,0,w-.049,.333,d-.06,.168,A.satin,blueblack,4);
  rolled(p,0,.394,0,w,.036,d,.186,A.satin,bronze,4);
  for(const s of pair){
   for(let j=-3;j<=3;j++){
    const u=j*1.119;
    p.face(s===1?0:2,u,.231,s*(d*.5-.022),1.083,.228,A.slat,steel);
    p.face(s===1?1:3,s*(w*.5-.018),.231,u,1.085,.228,A.slat,steel);
    if(j%2===0){
     p.face(s===1?0:2,u,.129,s*(d*.5-.019),.672,.027,A.gold);
     p.face(s===1?1:3,s*(w*.5-.015),.129,u,.672,.027,A.gold)
    }
   }
  }
 });
 // Fill the interior of the existing railing, just under the bronze feet.
 kit.ground([x,1.128,z],[7.821,.36,7.888],(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.precast,blueblack);
  for(let i=0;i<6;i++)for(let j=0;j<6;j++){
   const u=(i-2.5)*w/6,v=(j-2.5)*d/6;
   p.face(4,u,.184,v,w/6-.018,d/6-.018,A.paving,(i*7+j)%4?0x898782:0x797878)
  }
  for(const s of pair){
   p.face(4,s*3.614,.191,0,.081,7.314,A.satin,bronze);
   p.face(4,0,.191,s*3.615,7.14,.081,A.satin,bronze);
   p.face(4,s*3.458,.187,0,.147,6.911,A.grate,coal)
  }
 });
 // Flush map-table pedestal and extended stone footings at the two old
 // spotlight positions. No fence or collision strip across the public walk.
 kit.ground([92.01,.763,-91.427],[1.64,1.264,.671],(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.satin,blueblack);
  p.box(0,-.498,0,w+.058,.25,d+.062,A.precast,steel);
  p.face(0,0,.029,d*.5+.008,1.433,.549,A.pier);
  p.box(0,.518,0,w+.026,.074,d+.034,A.satin,bronze);
  p.face(0,0,.429,d*.5+.004,1.302,.036,A.white)
 });
 for(const v of [-91.791,-99.974]){
  kit.ground([96.166,.612,v],[.861,.978,.877],(p,w,h,d)=>{
   rolled(p,0,-.092,0,w,h-.184,d,.191,A.precast,steel,4);
   rolled(p,0,.348,0,w-.099,.118,d-.108,.163,A.satin,coal,4);
   rolled(p,0,.442,0,w,.094,d,.183,A.satin,nickel,4)
  })
 }
}

