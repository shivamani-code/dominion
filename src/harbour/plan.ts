import type {Lot} from './buildings.ts';

// Streets, the four siege sites, the basketball court, west skate park and
// the pedestrian loop keep their actual coordinates. The heights and gaps
// are authored so each district reads from the air and has its own passage.
export const parcels:Lot[]=[
 // Central block. A 4.35 m through lane separates the western stronghold.
 {id:201,atrium:true,link:{side:2,floor:7},name:'Hikari Exchange',x:-5.6,z:20.1,w:23,d:16,levels:15,front:2,mark:2,style:'glass',step:6,setback:2,entrances:[0,2],antenna:true},
 {id:202,atrium:true,name:'Quay market',x:55.1,z:-34.6,w:16.6,d:13.6,levels:3,front:0,mark:1,style:'loft',entrances:[0,2]},
 // Garden and the stepped hotel at the outer west loop.
 {id:210,atrium:true,name:'West archive',x:-99.9,z:-42,w:27,d:30,levels:12,front:1,mark:0,style:'civic',step:5,setback:4,poster:true,antenna:true,entrances:[1,2]},
 {id:211,name:'Koyo garden tower',x:-98.9,z:24.2,w:25.4,d:24,levels:10,front:1,mark:4,style:'hotel',step:4,setback:3.6,poster:true,pad:true},
 {id:212,atrium:true,name:'Koyo annex',x:-100.6,z:46.8,w:20,d:14,levels:6,front:1,mark:1,style:'loft',entrances:[0,1]},
 {id:213,name:'Orchid baths',x:-98,z:66,w:19,d:17.8,levels:4,front:1,mark:2,style:'lab',poster:true},
 {id:214,name:'Pier supply',x:-162.3,z:15,w:15,d:23,levels:5,front:1,mark:1,style:'loft',entrances:[1,3],poster:true},
 {id:215,name:'West substation',x:-161.5,z:-52,w:15,d:19.5,levels:7,front:1,mark:6,style:'works'},
 {id:216,atrium:true,name:'Breakwater House',x:-159,z:-83,w:20,d:27,levels:10,front:1,mark:3,style:'lab',step:6,setback:2,antenna:true},
 {id:217,name:'Marine chapel',x:-162,z:-12,w:14,d:16,levels:3,front:1,mark:7,style:'civic'},
 // North spires. Alternate setbacks and split the previous solid wall of
 // inaccessible skyscrapers into streets with a clear line to the bay.
 {id:220,name:'Seawall logistics',x:-156,z:-129,w:22,d:30,levels:13,front:1,mark:5,style:'office',step:8,setback:3,poster:true},
 {id:221,atrium:true,name:'Flux Foundry',x:-123,z:-129,w:25.5,d:28,levels:17,front:0,mark:1,style:'lab',step:5,setback:3.5,antenna:true},
 {id:222,atrium:true,name:'Arcade North',x:-86,z:-133,w:29,d:29,levels:24,front:0,mark:0,style:'glass',step:9,setback:4.7,antenna:true,poster:true},
 {id:223,name:'Hana bank',x:-55,z:-131,w:23,d:27,levels:15,front:0,mark:4,style:'hotel',step:6,setback:2.4,pad:true},
 {id:224,name:'Cobalt',x:-23,z:-145,w:25,d:30,levels:28,front:0,mark:3,style:'office',step:4,setback:2.35,poster:true,pad:true},
 {id:225,atrium:true,name:'Meridian',x:15,z:-134,w:30,d:31,levels:34,front:0,mark:7,style:'glass',step:13,setback:5.4,antenna:true,poster:true},
 {id:226,name:'Rail headquarters',x:50,z:-134,w:26,d:21,levels:19,front:0,mark:5,style:'lab',step:5,setback:3.1,poster:true},
 {id:227,name:'Tidal west',link:{side:1,floor:18},x:83,z:-139,w:23,d:32,levels:23,front:0,mark:0,style:'glass',step:7,setback:2.6,pad:true},
 {id:228,name:'Tidal east',link:{side:3,floor:18},x:120,z:-139,w:23,d:32,levels:23,front:0,mark:0,style:'glass',step:7,setback:2.6,antenna:true},
 {id:229,name:'Botanical institute',x:133,z:-88,w:22,d:29,levels:6,front:3,mark:6,style:'civic',entrances:[3,0]},
 // Gardens and bayfront. A grand gallery fills the hollow museum parcel.
 {id:230,atrium:true,name:'Gallery north wing',x:131,z:-40,w:25,d:30,levels:4,front:3,entrances:[0,3],mark:7,style:'civic',noShop:true},
 {id:231,atrium:true,name:'Gallery south wing',x:131,z:32,w:25,d:30,levels:4,front:3,entrances:[2,3],mark:7,style:'civic',noShop:true},
 {id:232,name:'Sea research lab',x:131,z:91,w:26,d:27,levels:6,front:3,mark:3,style:'lab',step:4,setback:2.5,pad:true},
 {id:233,name:'Canal dining',x:103,z:94,w:14,d:17,levels:4,front:3,mark:1,style:'loft',poster:true},
 {id:234,atrium:true,name:'East instrument works',x:128,z:133,w:29,d:21,levels:8,front:3,mark:6,style:'works',step:3,setback:2,poster:true},
 // South shops, bridge and rail terminus.
 {id:240,atrium:true,name:'Arcade cinema',x:23,z:81.8,w:18,d:13.6,levels:5,front:0,mark:2,style:'loft',poster:true},
 {id:241,name:'East station market',x:45,z:81.5,w:18,d:13.6,levels:4,front:0,mark:1,style:'office',poster:true},
 {id:242,name:'Station hotel',x:21,z:135.5,w:22,d:17,levels:5,front:2,mark:4,style:'hotel',poster:true},
 {id:243,atrium:true,name:'Customs depot',x:46,z:136,w:21,d:17.5,levels:4,front:2,mark:5,style:'works',poster:true},
 {id:244,name:'Brickworks',x:69,z:134,w:18,d:21,levels:7,front:2,mark:1,style:'loft',poster:true},
 {id:245,name:'Telecom',x:96,z:134,w:21,d:22,levels:11,front:3,mark:2,style:'office',step:4,setback:2,antenna:true},
 {id:246,atrium:true,name:'Freight market',x:-39,z:138,w:17.6,d:18,levels:5,front:2,mark:0,style:'loft',poster:true},
 {id:247,atrium:true,name:'Central freight hub',x:-98,z:144,w:22,d:18,levels:5,front:2,mark:1,style:'works',poster:true},
 {id:248,name:'Terminal 06',x:-76,z:141,w:15,d:19,levels:7,front:2,mark:3,style:'lab',antenna:true}
];
