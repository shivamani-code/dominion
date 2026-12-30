import * as T from 'three';
import {atlasSize} from './atlas.ts';

const neutral=new T.DataTexture(new Uint8Array([128,128,128,0]),1,1);
neutral.needsUpdate=true;
export const micro={value:neutral};
let pending:Promise<void>|undefined;
export function loadMicro(){
 return pending??=(async()=>{
  try{
   const response=await fetch(new URL('./micro-1280.bin',import.meta.url));
   if(!response.ok)return;
   const bytes=new Uint8Array(await response.arrayBuffer());
   if(bytes.length!==1024*1024*4)return;
   const tex=new T.DataTexture(bytes,1024,1024);
   tex.name='Harbour / 1.28 m packed relief';
   tex.wrapS=tex.wrapT=T.RepeatWrapping;
   tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;
   tex.magFilter=T.LinearFilter;tex.anisotropy=4;tex.needsUpdate=true;
   micro.value=tex;neutral.dispose()
  }catch{ /* Full-size original materials are still available. */ }
 })()
}

// Position and UV gradients are taken before any material branch. For the
// Harbour kit the vertex position is in the original assembly's metres even
// after detachment. Carry it to the shader so the grain never slides off.
export function relief(kind:'skin'|'road'|'block',paving:string,glass:boolean,lining=false){
 const ground=kind==='road',skin=kind==='skin',loose=paving==='loose';
 const hard=paving==='asphalt',curb=paving==='curb';
 const scanned=skin||(!glass&&(ground||!lining||paving==='concrete'));
 return `
 float ihOcclusion=1.;
 {
  vec3 rest=${skin?'ihAssembly':'ihPos'};
  vec3 px=dFdx(rest),py=dFdy(rest);
  vec3 vx=-dFdx(vViewPosition),vy=-dFdy(vViewPosition);
  vec3 faceN=cross(px,py);
  faceN*=inversesqrt(max(1.e-18,dot(faceN,faceN)));
  // Fixed planar projection is continuous across the triangles of a quad.
  // Do not project with a perturbed or interpolated shading normal.
  vec3 axis=abs(faceN.y)>.73?vec3(0.,0.,1.):vec3(0.,1.,0.);
  vec3 ihTx=cross(axis,faceN);
  ihTx*=inversesqrt(max(1.e-12,dot(ihTx,ihTx)));
  vec3 ihTy=cross(faceN,ihTx);
  vec2 st=vec2(dot(ihTx,rest),dot(ihTy,rest));
  vec2 dx=vec2(dot(ihTx,px),dot(ihTy,px)),dy=vec2(dot(ihTx,py),dot(ihTy,py));
  float area=max(length(px),length(py));
  float nearFade=(1.-smoothstep(15.,54.,ihDistance))*(1.-smoothstep(.010,.059,area));
  bool eligible=${skin?'!ihScreen&&ihId!=80.&&ihId!=6.&&ihId!=99.&&!(ihId>=56.&&ihId<60.)':'true'};
  ${skin?`
   // Invert the panel's UV Jacobian to find its physical dimensions. A
   // short identifier stays 32 cm wide even on a two-storey service door.
   vec2 udx=vec2(ihDx.x,-ihDx.y)*${atlasSize}.*(256./245.);
   vec2 udy=vec2(ihDy.x,-ihDy.y)*${atlasSize}.*(256./245.);
   float det=udx.x*udy.y-udx.y*udy.x;
   float invDet=sign(det)/max(abs(det),1.e-12);
   vec3 panelU=(px*udy.y-py*udx.y)*invDet;
   vec3 panelV=(py*udx.x-px*udy.x)*invDet;
   vec2 panelSize=vec2(length(panelU),length(panelV));
   vec2 panelUV=clamp((ihPx-5.5)/245.,0.,1.);
   vec3 center=rest+panelU*(.5-panelUV.x)+panelV*(.5-panelUV.y);
   bool livingWood=ihId==84.&&ihPx.x>128.;
  `:''}
  if(nearFade>.001&&eligible){
   float pane=${skin||glass?'ihPane':'0.'},plate=${skin||lining?'ihPlate':curb?'.21':'0.'};
   vec2 suv=st/1.28;
   vec4 stone=textureGrad(ihMicro,suv,dx/1.28,dy/1.28);
   vec2 delta=stone.rg-.5;
   float albedo=stone.b-.5;
   float body=clamp(1.-max(plate,pane),0.,1.);
   float coat=${hard?'ihRoadBed*(1.-.86*ihDamp)':'1.'};
   vec2 slope=delta*body*${hard?'.34':ground?'.297':'.236'}*coat;
   float relief=albedo*.135*body*coat;
   float rough=albedo*.078*body*coat;
   ${scanned?`
    float layer=${skin?'livingWood?4.:ihId==85.?3.:ihId==1.?2.:1.':hard?'0.':paving==='walk'?'3.':paving==='stone'?'2.':'1.'};
    float mineral=${skin?'(ihId==1.||ihId==2.||ihId==3.||livingWood||ihId==85.||ihId==101.)?1.:0.':'1.'};
    if(mineral*ihScanReady*coat>.001){
     float span=layer==0.?3.:layer==1.?2.5:layer==2.?2.3:layer==3.?2.24:1.;
     vec3 uvw=vec3(st/span,layer);
     vec4 samplePbr=textureGrad(ihLibrary,uvw,dx/span,dy/span);
     vec3 tint=textureGrad(ihLibrary,uvw+vec3(0.,0.,5.),dx/span,dy/span).rgb*(255./128.);
     // The town already owns its slab joints. Suppress the downloaded
     // tiles' mortar lines where the scan cavity is deeper than the face.
     float mortar=(layer==2.||layer==3.)?smoothstep(.57,.94,samplePbr.a):1.;
     float influence=body*coat*mortar;
     float fine=1.-smoothstep(.005,.032,area);
     slope+=influence*(samplePbr.rg*2.-1.)*(layer==4.?.74:.46)*(.55+.45*fine);
     diffuseColor.rgb*=mix(vec3(1.),clamp(tint,vec3(.35),vec3(1.75)),nearFade*influence*(layer==4.?.56:.315));
     float mean=layer==2.?.54:layer==4.?.90:.77;
     rough+=influence*(.48*(samplePbr.b-mean)+.14*(mean-roughnessFactor));
     ihOcclusion=1.-nearFade*influence*clamp(.39*(1.-samplePbr.a),0.,.24);
    }
   `:''}
   if(plate>.06){
    vec2 grind=vec2(.162,2.92);
    vec4 mill=textureGrad(ihMicro,st*grind,dx*grind,dy*grind);
    float stroke=mill.b-.5;
    float graze=(1.-smoothstep(.002,.014,area))*plate;
    slope+=vec2(.014,.116)*(mill.rg-.5)*graze;
    rough+=stroke*.233*graze;
    relief+=.176*stroke*graze;
   }
   if(pane>.025){
    // Low-amplitude roller haze and wipe variation on laminated panes.
    vec2 pull=vec2(.73,.107);
    vec3 wipe=textureGrad(ihMicro,st*pull,dx*pull,dy*pull).rgb-.5;
    slope+=wipe.rg*(pane*.018);
    rough+=pane*(.073*wipe.b+.016*albedo);
   }
   ${skin?`
    vec2 bounds=min(panelUV,1.-panelUV)*panelSize;
    float inset=min(bounds.x,bounds.y);
    float edgeMask=(1.-smoothstep(.011,.067,inset))*(1.-pane);
    float rim=(1.-smoothstep(.007,.021,inset))*smoothstep(.001,.006,inset);
    float corner=(1.-smoothstep(.017,.102,length(bounds)))*body;
    float wall=smoothstep(.63,.889,1.-abs(faceN.y));
    float coast=1.-smoothstep(0.,32.,min(min(150.-rest.x,rest.x+173.),min(166.-rest.z,rest.z+177.)));
    float spray=coast*(1.-smoothstep(.6,4.7,rest.y));
    float garden=(1.-smoothstep(-94.,-54.,rest.x))*smoothstep(-19.,13.,rest.z)*(1.-smoothstep(71.,102.,rest.z));
    float service=smoothstep(64.,95.,rest.z)*(1.-coast);
    vec2 streakScale=vec2(.84,.069);
    float drip=textureGrad(ihMicro,st*streakScale,dx*streakScale,dy*streakScale).b;
    float track=smoothstep(.53,.78,drip)*wall*(1.-smoothstep(.026,.73,panelUV.y*panelSize.y));
    float toe=(1.-smoothstep(.04,1.41,rest.y))*wall;
    float patina=clamp(track*.64+edgeMask*.53+toe*.29,0.,1.)*(1.-pane);
    float salt=patina*spray*smoothstep(.28,.72,stone.b);
    float moss=toe*garden*smoothstep(.41,.73,stone.b)*body;
    vec3 dye=vec3(.932,.946,.961)-service*vec3(.071,.063,.052);
    diffuseColor.rgb*=mix(vec3(1.),dye,nearFade*patina);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.47,.51,.48),nearFade*salt*.109);
    diffuseColor.rgb*=mix(vec3(1.),vec3(.839,.957,.796),nearFade*moss*.57);
    rough+=.096*patina+.12*salt+.061*moss+.045*corner-.052*plate*rim;
    relief+=plate*rim*.135-.065*corner;
    if(ihId==84.&&!livingWood){
     vec2 plank=vec2(.106,1.184);
     float grain=textureGrad(ihMicro,st*plank,dx*plank,dy*plank).b-.5;
     relief+=grain*.394;rough+=grain*.169;
    }
    bool enamel=ihId==7.||ihId==81.||ihId==82.||ihId==98.||ihId==62.;
    if(enamel){
     float rubbed=rim*smoothstep(.36,.73,stone.b);
     float bare=smoothstep(.52,.83,metalnessFactor);
     float paint=nearFade*(1.-bare);
     metalnessFactor=mix(metalnessFactor,.05+.64*rubbed,paint*.81);
     rough+=.44*(.423-roughnessFactor)*paint+.046*stone.g-.137*rubbed;
     relief+=rubbed*.133;
    }
    // Select service-facing panels, never windows, doors or road paint.
    // The assembly coordinate remains constant under rigid-body motion.
    float printRow=ihId==81.||ihId==7.?3.:ihId==98.||ihId==4.?1.:
                   ihId==82.||ihId==106.?0.:ihId==101.||ihId==3.?2.:-1.;
    if(ihScanReady>.5&&printRow>=0.&&area<.021&&panelSize.x>.61&&panelSize.y>.39&&
       (wall>.84||faceN.y>.94)&&abs(det)>.00000001){
     float chance=ihSeed(floor(center.xz*2.+.23)+vec2(ihId,3.1*floor(center.y*2.)));
     float chanceCut=printRow==2.?.923:printRow==3.?.64:.782;
     if(chance>chanceCut){
      float zone=coast>.53?4.:center.z>68.?3.:center.x>44.?2.:center.x< -61.?1.:0.;
      float width=printRow==3.?min(.68,panelSize.x*.68):.32;
      vec2 mark=vec2(width,width*.25);
      vec2 anchor=vec2(.086,min(.115,panelSize.y*.27));
      vec2 uv=(panelUV*panelSize-anchor)/mark;
      if(all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.)))){
       float uvFlip=step(0.,dot(cross(panelU,panelV),faceN));
       uv.x=mix(uv.x,1.-uv.x,uvFlip);
       vec2 sub=vec2(1.,.25);
       float ink=textureGrad(ihLibrary,vec3((uv+vec2(0.,printRow))*sub,5.+zone),
        udx*panelSize*sub/mark,udy*panelSize*sub/mark).a;
       ink*=.83*(1.-smoothstep(.004,.020,area))*(.81+.19*stone.b);
       vec3 enamelInk=printRow==3.?vec3(.92,.462,.075):
        dot(diffuseColor.rgb,vec3(.21,.72,.07))>.31?vec3(.038,.069,.079):vec3(.80,.841,.754);
       diffuseColor.rgb=mix(diffuseColor.rgb,enamelInk,ink*nearFade);
       rough+=ink*(.57-roughnessFactor);
       metalnessFactor*=1.-ink*nearFade;
      }
     }
    }
   `:''}
   ${curb?`
    float sole=1.-smoothstep(.024,.119,ihPos.y);
    float crown=smoothstep(.08,.166,ihPos.y);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.263,.258,.229),.347*crown);
    relief+=.091*crown-.204*sole;
    rough-=.122*ihClimate.y*sole;
    slope+=delta*.142;
   `:''}
   ${loose?'':`
   if(max(plate,pane)>.14&&ihClimate.y>.34&&ihWall>.55){
    float shelter=ihProbe(ihPos+ihN*.49).a;
    float damp=smoothstep(.36,.89,ihClimate.y)*(1.-shelter)*max(plate,pane);
    vec2 uv=suv+vec2(.376,.188);
    vec2 texel=vec2(.000977,0.);
    float bead=textureGrad(ihMicro,uv,dx/1.28,dy/1.28).a;
    vec2 flow=vec2(textureGrad(ihMicro,uv+texel.xy,dx/1.28,dy/1.28).a,
                   textureGrad(ihMicro,uv+texel.yx,dx/1.28,dy/1.28).a)-bead;
    slope-=flow*damp*.499;
    rough-=bead*damp*.086;
    relief+=bead*damp*.177;
   }
   `}
   vec3 tangent=vx*dy.y-vy*dx.y;
   tangent*=inversesqrt(max(1.e-20,dot(tangent,tangent)));
   vec3 bitangent=cross(normal,tangent);
   normal=normalize(normal+(slope.x*tangent+slope.y*bitangent)*nearFade);
   diffuseColor.rgb*=1.+nearFade*relief;
   roughnessFactor=clamp(roughnessFactor+nearFade*rough,.069,.977);
  }
 }
`
}
export const utilityDetail=`
 vec2 ihLidGrad=vec2(dFdx(lid),dFdy(lid));
 if(hardware>.006){
  // Follow the existing signed distance bake. There are no repeated
  // fasteners or rectilinear section divisions on the asphalt itself.
  float ring=1.-smoothstep(.003,.009+soft,abs(lid-.313));
  float key=1.-smoothstep(.007,.019+soft,abs(lid-.22));
  vec2 flank=ihLidGrad;
  float lip=ring*clamp(.5+dot(flank,vec2(.48,.61))/max(.003,footprint),0.,1.);
  float holes=smoothstep(.21,.56,slots)*(1.-smoothstep(.343,.446,drain))*inlet;
  float crosscut=smoothstep(.41,.77,ribs)*rim*(1.-smoothstep(.216,.256,lid));
  float closeIron=1.-smoothstep(.018,.061,footprint);
  binder*=1.+closeIron*(.67*lip-.182*key-.58*holes-.33*crosscut);
  binder+=vec3(.043,.039,.032)*closeIron*rim*ring;
 }
`;
