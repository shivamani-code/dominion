import * as T from 'three';
import type {CityPart} from './town10-city-destruction';
import type {ImpactMaterial} from './impact-fx';
export type SourceMaterialProfile={dominant:ImpactMaterial;mix:Readonly<Partial<Record<ImpactMaterial,number>>>;area:number;decorativeArea:number};
const keys:ImpactMaterial[]=['concrete','glass','metal','wood','soil','unknown'];
const empty=():Record<ImpactMaterial,number>=>({concrete:0,glass:0,metal:0,wood:0,soil:0,unknown:0});
const masonryNames=/^(?:MI_Block12(?:_v2)?|IM_Block13_F01|MI_Block13Gr|MI_Parking(?:_Ramp)?|MI_Skyscraper_01_Corner|MI_Skyscraper_01_Base)$/i;
const ornamental=/interior|intreior|MI_SkyScraper_(?:ON|OFF)2(?:\b|_)/i;
const bary=[[1/3,1/3,1/3],[.7,.15,.15],[.15,.7,.15],[.15,.15,.7]] as const;
// Audited original m_skyscraper_d.png.webp atlas. Only visibly identified
// pitted concrete, masonry tiles and wood swatches are tagged; unverified
// trim/atlas borders remain unknown. glTF UV rows are top-origin, repeat.
function skyscraperAtlas(u:number,v:number):ImpactMaterial{
 u-=Math.floor(u);v-=Math.floor(v);
 if(u<.49&&v<.665||u>.51&&v<.37||u>.51&&v>.68)return 'concrete';
 if(u>.235&&u<.49&&v>.795)return 'wood';
 return 'unknown';
}
function namedMaterial(name:string):ImpactMaterial|'decorative'|'atlas'{
 if(ornamental.test(name))return 'decorative';
 if(/^MI_SkyNY_Black$/i.test(name))return 'atlas';
 if(/glass|glaz|windshield/i.test(name))return 'glass';
 if(masonryNames.test(name)||/concrete|brick|stone|cement|masonry/i.test(name))return 'concrete';
 if(/metal|steel|alumin|mailbox|barrier|airconditioner|bin|trashcan|cart|bike/i.test(name))return 'metal';
 if(/wood|timber|plank/i.test(name))return 'wood';
 if(/soil|earth/i.test(name))return 'soil';
 return 'unknown';
}
/** Use the real transformed primitive triangles, not concatenated names or
 * coerced averages. Interior room cards are visually decorative and absent
 * from physical material mass. A truly all-glass source remains glass. */
export function sourceMaterialProfile(c:CityPart):SourceMaterialProfile{
 const totals=empty(),a=new T.Vector3(),b=new T.Vector3(),d=new T.Vector3(),ab=new T.Vector3(),ad=new T.Vector3();let decorativeArea=0,area=0;
 for(const q of c.source.pieces){
  const geometry=q.mesh.geometry,p=geometry.attributes.position,uv=geometry.attributes.uv,index=geometry.index,visual=q.sourceVisual??q.mesh,materials=Array.isArray(visual.material)?visual.material:[visual.material];if(!p)continue;
  for(let i=0;i+2<(index?.count??p.count);i+=3){
   const ids=[index?.getX(i)??i,index?.getX(i+1)??i+1,index?.getX(i+2)??i+2];
   a.fromBufferAttribute(p,ids[0]).applyMatrix4(q.matrix);b.fromBufferAttribute(p,ids[1]).applyMatrix4(q.matrix);d.fromBufferAttribute(p,ids[2]).applyMatrix4(q.matrix);
   const surface=ab.subVectors(b,a).cross(ad.subVectors(d,a)).length()*.5;if(!Number.isFinite(surface)||surface<1e-10)continue;
   const group=geometry.groups.find(g=>i>=g.start&&i+2<g.start+g.count),material=materials[group?.materialIndex??0],tag=namedMaterial(material?.name??'');
   if(tag==='decorative'){decorativeArea+=surface;continue}
   area+=surface;
   if(tag==='atlas'&&uv){for(const w of bary){const x=ids.reduce((s,id,k)=>s+uv.getX(id)*w[k],0),y=ids.reduce((s,id,k)=>s+uv.getY(id)*w[k],0);totals[skyscraperAtlas(x,y)]+=surface*.25}}
   else totals[tag==='atlas'?'unknown':tag]+=surface;
  }
 }
 const mix:Partial<Record<ImpactMaterial,number>>={};if(area>0){for(const k of keys)if(totals[k]>0)mix[k]=totals[k]/area}else mix.unknown=1;
 const dominant=area>0?keys.reduce((best,k)=>totals[k]>totals[best]?k:best,'unknown' as ImpactMaterial):'unknown';
 return {dominant,mix:Object.freeze(mix),area,decorativeArea};
}
