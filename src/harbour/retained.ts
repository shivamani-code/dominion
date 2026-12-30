import {closeDetail} from './closeup.ts';
import {trimRing} from './fittings.ts';
import {harbourPolish} from './polish.ts';
import type {HarbourKit,Point,Side,Pen} from './kit.ts';
import {anchored,offset} from './buildings.ts';
import {Tile as A} from './atlas.ts';
import {showcase} from './frontage.ts';
import {curtain} from './boulevard.ts';
import {jacketReturn} from './joinery.ts';
import {bronze,blueblack,coal,nickel,steel,pair,rolled} from './sections.ts';
import {letters} from './lettering.ts';

const id=315;
// The original civic base sits at two different setbacks behind the bus
// shelters. Treat its projecting corner, the main entrance and the flat
// western arcade separately. Each insert is retained by its own V6 bay.
function exchangeFront(kit:HarbourKit){
 const bay=(name:string,c:Point,size:Point,side:Side,paint:Parameters<HarbourKit['member']>[6],mount:Point)=>{
  return anchored(kit.member(id,name,c,size,side,'metal',paint,[],1,true),56,mount)
 };
 const columns=[-47.68,-41.96,-36.24,-30.53,-24.82,-19.11,-13.4,-7.68,-1.97,3.74,9.45];
 for(let j=0;j<10;j++){
  const x=(columns[j]+columns[j+1])*.5,b=columns[j+1]-columns[j];
  if(j<8){
   // Recessed dark spandrel behind the new retail faces. Its four
   // channels run to the underside of the two occupied gallery levels.
   bay('Arcade spandrel',[x,9.452,-27.082],[b-.021,1.329,.534],0,(p,w,h,d)=>{
    p.box(0,0,0,w,h,d,A.satin,blueblack);
    p.face(0,0,-.019,d/2+.011,w-.196,h-.184,A.slat,coal);
    for(const s of pair)p.box(s*(w/2-.165),0,.281,.197,h,.153,A.satin,steel);
    for(let i=-3;i<=3;i++)p.box(.625*i,0,.328,.056,h-.115,.103,A.satin,steel);
    p.box(0,.553,.361,w,.127,.187,A.satin,bronze)
   },[x,8.914,-27.87]);
   if(j>=2&&j<=5){
    // The stairs run outside these bays. Leave the passage beside the
    // stairs continuous. Backlit cases occupy the blind shutter recesses.
    const m=bay('Stationers window',[x,2.226,-27.172],[b-.849,4.083,.289],0,
     (p,w,h,d)=>showcase(p,w,h,d,[0,1,3,2][j-2]),[x,2.26,-28.081]);
    kit.radiance.grid.put(m,[x,2.177,-26.95],0,b-.861,4.89,.694,j%2?'#a5dcef':'#ffbb83')
   }
  }
 }
 // The original strike line at x=1.12 stays open above the lintel.
 // The slender display on the right is clear of the doorway and stairs.
 const gate=bay('Meridian entrance frame',[5.854,6.382,-27.021],[4.098,4.608,.648],0,(p,w,h,d)=>{
  curtain(p,w,h,d,3,false,A.gold);
  p.box(0,-.317,.384,w-.085,.952,.241,A.satin,coal);
  letters(p,'GALLERY',0,-.319,.594,w-.417,.414,A.white,.105,.092)
 },[5.803,6.417,-27.91]);
 kit.radiance.add(gate,[5.841,6.067,-26.403],0,4.91,2.38,'#ffc592',.161);
 for(const [x,w] of [[-1.586,.389],[3.39,.438]]){
  bay('Entry door jamb',[x,2.255,-26.947],[w,4.192,.496],0,(p,w,h,d)=>{
   p.box(0,0,0,w,h,d,A.satin,coal);
   p.box(0,0,.258,w*.426,h,.076,A.satin,bronze);
   p.face(0,0,.223,.301,.053,h-.874,A.white);
   if(closeDetail)p.detail(3,()=>{
    // Paired contactless gates remain on the original gallery piers.
    const y=-h*.5+1.281;
    rolled(p,0,y,.302,w-.065,.569,.198,.06,A.satin,blueblack,4);
    p.face(0,0,y,.405,.219,.443,A.satin,coal);
    trimRing(p,0,y,.409,.235,.455,.023,.024,bronze);
    p.face(0,0,y+.127,.413,.148,.109,x<0?A.way:A.district);
    for(let i=-1;i<=1;i++)p.face(0,.038*i,y-.035,.414,.019,.054-.016*Math.abs(i),A.ice);
    p.box(0,y-.136,.414,.143,.015,.048,A.satin,nickel)
   })
  },[x,2.211,-27.927])
 }
 const jamb=bay('Exchange corner',[8.469,2.22,-24.094],[5.701,4.102,.253],3,(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.satin,blueblack);
  p.face(0,0,0,d/2+.01,w-.183,h-.398,A.room+2);
  for(const a of [-2.616,-1.329,0,1.329,2.616])p.box(a,0,.176,.119,h,.12,A.satin,bronze);
  p.box(0,1.293,.203,w-.063,.691,.223,A.satin,coal);
  if(closeDetail)p.detail(3,()=>{
   for(let j=0;j<4;j++){
    const x=(j-1.5)*1.305;
    trimRing(p,x,-.462,.14,1.179,2.669,.051,.031,steel);
    p.box(x,-1.85,.179,1.239,.085,.238,A.satin,bronze);
    p.face(0,x,-1.85,.303,.841,.031,A.grate,coal)
   }
  });
  letters(p,'METRE',0,1.28,.401,w*.729,.381,A.ice,.111,.083,6)
 },[9.167,2.22,-24.07]);
 kit.radiance.add(jamb,[8.054,3.46,-24.12],3,6.1,2.481,'#72ccf9',.238);
 // Wrap both sides above the shelters, past the old projecting cornice.
 for(const s of pair){
  const c:Point=[12.101+s*3.614,7.674,-24.077];
  const m=bay('Oriel corner return',c,[6.27,5.424,.502],s>0?1:3,(p,w,h,d)=>{
   curtain(p,w,h,d,s>0?1:2,false,A.gold);
   for(const n of pair){
    p.box(0,n*2.457,.25,w,.427,.413,A.satin,blueblack);
    p.face(0,0,n*2.407,.462,w-.169,.052,A.gold)
   }
  },[12.101+s*3.236,7.44,-24.087]);
  kit.radiance.grid.put(m,[c[0]+s*.29,7.064,c[2]],m.side,4.318,7.3,.63,'#ffc383')
 }
 const brow=bay('Oriel brow',[12.11,9.754,-20.675],[7.887,1.233,.873],0,(p,w,h,d)=>{
  rolled(p,0,0,0,w,h,d,.392,A.satin,coal,5);
  p.face(0,0,-.047,.444,w-.895,.817,A.perforated,steel);
  p.box(0,.478,.402,w-.313,.117,.139,A.satin,nickel);
  for(let j=-11;j<=11;j++)p.box(.294*j,-.048,.47,.038,.812,.101,A.satin,bronze)
 },[12.11,9.203,-21.748]);
 kit.signals.strip(brow,[8.743,10.074,-20.138],[15.441,10.074,-20.138],.043,0,6.698,0xffc671,1.769,14,.867);
 // A route marker on the edge of the rounded canopy, with a separate
 // luminous underside for the two existing shelters. No street posts.
 const roof=kit.members.find(m=>m.role==='Corner gallery canopy')!;
 const badge=kit.member(id,'Transit fascia',[11.917,4.329,-19.63],[5.149,.547,.192],0,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.satin,coal);
  p.face(0,-1.952,0,.113,1.087,.447,A.way);
  letters(p,'QUAY  /  09',.487,.014,.166,3.079,.26,A.white,.128,.071,4.59);
  for(const s of pair)p.box(2.472*s,.226,-.124,.089,.238,.324,A.satin,bronze)
 },[roof],1,true);
 kit.radiance.grid.put(badge,[11.84,4,-19.63],0,4.771,6.41,.842,'#ffc080',true);
 // Cantilever carried by the corner canopy. Each stop has its own
 // destination head, inset platform light and animated service indicator.
 // The old stop roofs finish at y=2.89. No new post in the boarding zone.
 const arm=kit.member(id,'Shelter header',[9.97,3.859,-19.955],[.575,1.214,.572],0,'metal',(p,w,h,d)=>{
  for(const s of pair){
   p.box(s*.204,0,0,.131,h,.506,A.satin,steel);
   p.box(0,s*.544,0,.575,.114,.57,A.satin,blueblack)
  }
  p.face(0,0,.017,.257,.114,h-.256,A.gold)
 },[roof],1,true);
 const spar=kit.member(id,'Shelter tie',[8.081,3.344,-20.068],[8.325,.39,.457],0,'metal',(p,w,h,d)=>{
  p.box(0,0,0,w,h,d,A.satin,blueblack);
  for(const s of pair)p.box(0,s*.159,0,w,.061,d+.192,A.satin,nickel);
  p.face(2,0,0,-.237,w-.18,.083,A.gold)
 },[arm],1,true);
 for(const s of pair){
  const x=8.096+2.105*s;
  const top=kit.member(id,'Bus stop valance',[x,3.167,-19.416],[4.161,.442,1.687],0,'metal',(p,w,h,d)=>{
   rolled(p,0,0,0,w,h,d,.264,A.satin,blueblack,5);
   p.face(4,0,.229,0,w-.387,d-.214,A.solar,steel);
   p.face(0,0,0,d/2+.007,w-.484,h-.047,A.satin,coal);
   p.face(0,-1.432,0,d/2+.014,.628,h-.088,s<0?A.way:A.district);
   letters(p,s<0?'VALE':'MIRA',.04,.017,d/2+.046,1.718,.208,A.white,.119,.034,6);
   for(let i=0;i<3;i++)p.box(1.17+i*.164,.026,d/2+.014,.091,.111,.027,A.satin,nickel);
   for(const t of pair)p.face(5,t*.971,-.227,.401,1.675,.057,A.white);
   if(closeDetail)p.detail(3,()=>{
    // Gasketed passenger display, roof service hinges, speaker grilles
    // and shielded lenses tucked inside the two existing shelter roofs.
    for(const k of pair){
     const x=k*1.284;
     p.box(x,.238,0,.072,.042,d-.2,A.satin,steel);
     p.box(k*1.593,-.24,-.051,.377,.063,.514,A.satin,blueblack);
     p.face(5,k*1.593,-.276,-.05,.27,.377,A.perforated,nickel);
     p.box(k*1.52,.133,-d*.5-.008,.318,.053,.079,A.satin,steel);
     p.box(k*.792,-.232,.501,1.554,.031,.037,A.satin,steel)
    }
    trimRing(p,0,0,d/2+.012,w-.423,.414,.023,.024,steel);
    p.box(-s*.311,-.239,-.596,.917,.043,.151,A.satin,coal);
    for(let j=-3;j<=3;j++)p.face(5,j*.117-s*.311,-.264,-.589,.085,.067,j===s?A.gold:A.satin,nickel)
   });
   if(harbourPolish)p.detail(2,()=>{
    // Separate passenger and road faces on the paired shelters. A dark
    // rain channel sits outside the flush route lights on each roof.
    for(const t of pair){
     p.box(t*(w*.5-.244),.241,0,.062,.054,d-.191,A.satin,steel,31);
     p.face(4,t*(w*.5-.244),.272,0,.034,d-.256,A.grate,coal);
     p.face(5,t*.793,-.23,-.181,1.34,.316,A.perforated,steel)
    }
    p.face(2,0,0,-d*.5-.019,w-.428,.308,A.satin,coal);
    p.face(2,0,0,-d*.5-.022,w-.512,.217,A.departures)
   })
  },[spar],1,true);
  kit.signals.strip(top,[x-1.79,3.014,-18.547],[x+1.79,3.014,-18.547],.042,0,3.58,s<0?0xffac5b:0x62e4f4,.927,8,.873);
  kit.radiance.grid.put(top,[x,2.916,-18.639],0,3.87,3.96,.693,s<0?'#ffc282':'#8addf4',true)
 }
}

// Keep the existing breakable walls. There are no unbreakable billboard
// meshes in front of them. Small independent panels tie to each storey.
type Return={actor:number,x:number,z:number,w:number,d:number,base:number,rise:number,n:number};
const blocks:Return[]=[
 {actor:44,x:-40.2,z:-48.75,w:15.77,d:30.59,base:10.74,rise:3.392,n:8},
 {actor:43,x:-15.22,z:-48.75,w:15.77,d:30.59,base:10.74,rise:3.392,n:8},
 {actor:65,x:7.68,z:-48.75,w:15.77,d:30.59,base:10.74,rise:3.392,n:8},
 {actor:25,x:-37.15,z:18.3,w:29.98,d:15.83,base:4.541,rise:3.678,n:5},
 {actor:53,x:49.9,z:20.5,w:29.89,d:14.886,base:4.882,rise:3.566,n:5}
];
// Carry each tower's structural rhythm down the original building, including
// the internal courts. All secondary fittings inherit the existing panel.
function baseCourse(p:Pen,actor:number,w:number,h:number,d:number,col:number,i:number,top:boolean){
 const z=d/2,y=h/2,x=w*.374;
 if(actor===44){
  // Paired archivolts turn the last two floors into a continuous clerestory.
  const v=top||i===6;
  for(const s of pair){
   const u=(v?.353:.414)*s*w;
   p.box(u,0,z+.044,.166,h,.326,A.satin,bronze);
   p.beam([u,y-.794,z+.061],[u-s*.643,y-.119,z+.135],.161,.259,A.satin,bronze)
  }
  p.box(0,y-.146,z+.054,w*.76,.13,.351,A.satin,blueblack)
 }else if(actor===43){
  const u=w*((col+Math.floor(i/2))%2?.248:-.248);
  p.box(u,0,z+.075,.328,h,.329,A.satin,nickel);
  p.face(0,u,0,z+.245,.106,h-.086,A.seam,coal);
  if(i%2)p.box(u,y-.198,z+.168,1.141,.358,.202,A.slat,steel)
 }else if(actor===65){
  // The Sora sunbreak steps back on each alternate floor.
  const lens=i%2?.427:.624;
  rolled(p,0,y-.205,z+.067,w-.452,.182,lens,.177,A.satin,steel,3);
  p.face(5,0,y-.303,z+lens*.36,w*.837,.045,A.white)
 }else if(actor===25){
  for(const k of [-1,0,1]){
   p.box(k*w*.263,0,z+.089,.078,h,.293,A.satin,bronze);
   p.detail(2,()=>p.box(k*w*.263-.157,0,z+.018,.036,h,.178,A.satin,steel))
  }
  p.box(0,y-.269,z+.081,w-.415,.159,.435,A.satin,blueblack)
 }else{
  const u=col%2?-x:x;
  p.box(u,0,z+.043,w*.15,h,.341,A.satin,coal);
  p.face(0,u,0,z+.223,w*.15-.087,h-.15,A.perforated,steel);
  p.box(u*.81,0,z+.131,.113,h,.248,A.satin,nickel);
  if(i%2)p.face(0,u*.81,0,z+.263,.034,h-.112,A.flame)
 }
}

function jacket(kit:HarbourKit,b:Return){
 const museum=b.z<0;
 for(const s of [0,1,2,3] as const){
  // The main southern shop fronts have their own panels, stairs and signs.
  if(!museum&&s===2)continue;
  const broad=s%2?b.d:b.w,reach=(s%2?b.w:b.d)*.5;
  const count=Math.ceil(broad/8.621),pitch=broad/count;
  for(let i=0;i<b.n;i++){
   const y=b.base+b.rise*(i+.5),upper=i===b.n-1;
   const lip=i%3===0||upper;
   for(let col=0;col<count;col++){
    const shift=(col+.5-count/2)*pitch;
    const pt=(v:number):Point=>offset([b.x,y,b.z],s,shift,0,reach+v);
    // Clear the existing lift and bridge attachments at the front.
    if(museum&&s===0&&(i<2||i===5))continue;
    const trim=b.actor===44||b.actor===25?A.gold:A.white;
    anchored(kit.member(id,'Renewed curtain wall',pt(.225),[pitch-.034,b.rise-.02,.556],s,'metal',(p,w,h,d)=>{
     curtain(p,w,h,d,i+col+b.actor,lip,trim);
     baseCourse(p,b.actor,w,h,d,col,i,upper);
     if(harbourPolish&&lip)p.detail(1,()=>{
      // Bridge attachment rows were already excluded above. Return the
      // sill into each surviving bay and cap the visible underside.
      const warm=b.actor===44||b.actor===25;
      const inset=b.actor===65?.65:warm?.91:.758;
      const far=d/2+(b.actor===43?.279:warm?.263:.282);
      const span=w-2*inset,low=-h/2+.126;
      p.box(0,low,far-.138,span,.114,.283,A.satin,warm?bronze:steel,59);
      p.face(4,0,low+.064,far-.132,span-.108,.162,A.grate,coal);
      for(const v of pair){
       const x=v*(span*.5-.122);
       p.beam([x,low+.019,far-.051],[x,low+.286,d/2+.034],.047,.092,A.satin,nickel)
      }
     });
     if(col===0)jacketReturn(p,w,h,-1,trim===A.gold,upper);
     if(col===count-1)jacketReturn(p,w,h,1,trim===A.gold,upper);
     if((col===0||col===count-1)&&s%2===0){
      const v=col===0?-1:1;
      p.box((w*.5-.345)*v,0,.332,.424,h,.263,A.satin,b.actor===65?steel:blueblack);
      p.face(0,(w*.5-.345)*v,.059,.471,.049,h-.209,trim)
     }
     if(upper)p.box(0,h*.5-.111,.177,w,.222,.655,A.satin,nickel)
    },[],1,true),b.actor,pt(-.393))
   }
  }
 }
}
// Original openings and exit lanes stay clear. Rows break at the actual
// corner joints and ramp walls so a lost bay takes its sunshade with it.
function parkingScreen(kit:HarbourKit){
 const shell:[Side,Point,number][]=[
  [3,[21.45,0,-49],8],[1,[41.45,0,-49],8],[2,[31.45,0,-69],4]
 ];
 for(const [side,axis,n] of shell)for(let level=0;level<7;level++){
  for(let k=0;k<n;k++){
   const u=(k+.5-n*.5)*5;
   // The east helix feeds directly into the garage. Below the third
   // floor the west party wall sits against the Exchange's solid base.
   if((side===1&&k>=4)||(side===3&&level<3))continue;
   const y=3.5*level+2.982;
   const sw=level%3===1?bronze:steel;
   const c=offset(axis,side,u,y,.263);
   anchored(kit.member(33,'Ventilated parkade brow',c,[4.967,.998,.566],side,'metal',(p,w,h,d)=>{
    p.box(0,.314,-.083,w,.369,.386,A.satin,blueblack);
    p.face(0,0,.315,.118,w-.102,.237,A.perforated,steel);
    for(const v of [-.416,-.209,-.002]){
     p.box(0,v,.035,w,.073,.476,A.satin,sw);
     p.box(0,v+.017,.264,w,.067,.038,A.satin,nickel)
    }
    for(const s of pair)p.box(s*2.34,0,-.108,.105,h,.338,A.satin,coal);
    p.detail(2,()=>{
     for(const s of pair){
      p.beam([s*2.33,.15,-.102],[s*2.33,-.352,.239],.064,.087,A.satin,nickel);
      p.face(0,s*2.119,.307,.129,.133,.174,A.satin,bronze)
     }
     p.face(5,0,-.463,.099,w*.754,.045,A.white)
    });
    if(closeDetail)p.detail(3,()=>{
     for(const s of pair){
      const u=s*2.339;
      p.box(u,-.171,.249,.113,.636,.131,A.satin,steel);
      for(const y of [-.416,-.209,-.002])p.face(0,u,y,.318,.084,.059,A.satin,nickel);
      p.box(u,.29,.127,.195,.322,.139,A.satin,coal);
      p.face(0,u,.291,.201,.146,.187,A.grate,sw);
     }
     if((k+level)%3===1)for(let i=-2;i<=2;i++){
      p.box(.38*i,.308,.136,.017,.219,.136,A.satin,steel)
     }
    });
    if((k+level)%4===0)p.face(0,-1.26,.313,.129,1.885,.052,level%2?A.gold:A.ice)
   },[],1,true),33,offset(axis,side,u,y,-.351))
  }
 }
}
// The service road turns the corner behind the Exchange. A continuous
// transom lines up the exhibition windows without sealing any loading bay.
function archiveService(kit:HarbourKit){
 const runs:[Point,Side,number][]=[
  [[-16.255,0,-69.99],2,11],[[-54.7,0,-48.68],3,5]
 ];
 for(const [origin,side,n] of runs)for(let j=0;j<n;j++){
  const at=(y:number,z:number)=>offset(origin,side,(j+.5-n/2)*5.712,y,z);
  const brand=side===2?j===2?'ARCHIVE':j===8?'DEPOT':'':j===3?'ORIEL':'';
  const accent=side===2?A.ice:A.gold;
  const shade=anchored(kit.member(id,'Archive high window',at(7.649,.174),[5.676,5.518,.665],side,'metal',(p,w,h,d)=>{
   curtain(p,w,h,d,j+1,j%3===0,accent);
   p.box(0,2.386,.294,w,.619,.472,A.satin,coal);
   p.face(0,0,2.399,.536,w-.168,.394,A.slat,nickel);
   if(closeDetail)p.detail(3,()=>{
    trimRing(p,0,2.396,.541,w-.131,.448,.037,.033,steel);
    for(let i=-3;i<=3;i++){
     p.box(i*.689,2.401,.563,.061,.372,.109,A.satin,coal);
     p.face(0,i*.689,2.399,.622,.036,.241,A.satin,nickel)
    }
    for(const s of pair){
     p.box(s*2.525,-2.59,.786,.213,.129,.324,A.satin,steel);
     p.face(0,s*2.525,-2.59,.952,.141,.041,A.grate,coal)
    }
   });
   p.box(0,-2.186,.383,w,1.125,.492,A.satin,blueblack);
   if(brand){
    letters(p,brand,0,-2.14,.692,w-.75,.503,accent,.098,.094)
   }else{
    for(let k=0;k<6;k++)p.box(k*.881-2.21,-2.169,.657,.062,.92,.17,A.satin,steel);
    p.face(0,0,-2.246,.636,w-.213,.054,accent)
   }
   p.box(0,-2.691,.454,w,.154,1.09,A.satin,steel);
   p.face(5,0,-2.775,.811,w-.357,.078,A.white)
  },[],1,true),56,at(7.635,-1.12));
  kit.radiance.grid.put(shade,at(4.837,.97),side,5.685,5.189,.492,side===2?'#8bc5e1':'#efb575',true)
 }
}
export function retained(kit:HarbourKit){
 kit.lots.set(id,'Exchange and south avenue / building envelopes');
 exchangeFront(kit);
 parkingScreen(kit);
 archiveService(kit);
 for(const b of blocks)jacket(kit,b)
}

