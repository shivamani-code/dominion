import {flightView,flightResolve} from './harbour/flight-optics.ts';
import {queueOpeningPrograms} from './harbour/opening-programs.ts';
import * as T from 'three';
import {harbourPolish,harbourCinema} from './harbour/polish.ts';
import {cinemaAnalysis,cinemaSettings} from './harbour/cinema-print.ts';
import {opticalLayer,coastalComposition,coastalContact,type HarbourOptics} from './harbour/optics.ts';
import type {Quality,TimeOfDay} from './lighting';
/** A small actual scene film pipeline, not a global bloom filter. The linear
 * scene is rendered exactly once. A low-resolution depth-aware contact pass
 * derives local occlusion and selected over-range highlight diffusion from
 * actual pixels. Geometry is never rendered into a second mask.
 * DOM HUD remains outside WebGL. The incident-exposure bridge retains its
 * authoritative multiplier by forwarding toneMappingExposure to renderer. */
export function townFilmSettings(time:TimeOfDay,quality:Quality){
 const dusk=time==='evening',night=time==='night';
 return {enabled:quality!=='low',scale:quality==='high'?.42:.32,contact:night?.52:dusk?.46:.32,halation:night?.17:dusk?.14:.065,
  grade:night?1:dusk?.68:0,radius:night?1.45:1.12,threshold:night?1.3:1.52};
}
const vertex=`varying vec2 vUv;
void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const analysisFrag=`varying vec2 vUv;
uniform sampler2D sceneColor,sceneDepth;
uniform mat4 invProjection;
uniform vec2 pixel,projectionScale;
uniform float sampleRadius,threshold;
vec3 pointAt(vec2 uv,float z){
 vec4 p=invProjection*vec4(uv*2.-1.,z*2.-1.,1.);return p.xyz/max(0.00001,p.w);
}
vec3 brightAt(vec2 uv){
 float d=texture2D(sceneDepth,uv).x;
 vec3 c=texture2D(sceneColor,uv).rgb;
 float peak=max(c.r,max(c.g,c.b)),over=smoothstep(threshold,threshold*1.8,peak);
 // Only actual, visible, HDR-positive practical/energy highlights. The sky
 // and broad normal surfaces cannot become a glowing backdrop.
 return d<.99998?min(vec3(2.6),max(vec3(0.),c-threshold*.72))*over:vec3(0.);
}
void main(){
 float d=texture2D(sceneDepth,vUv).r;
 vec3 highlight=brightAt(vUv)*.36;
 highlight+=(brightAt(vUv+vec2(pixel.x,pixel.y)*1.4)+brightAt(vUv+vec2(-pixel.x,pixel.y)*1.4)+brightAt(vUv+vec2(pixel.x,-pixel.y)*1.4)+brightAt(vUv-vec2(pixel.x,pixel.y)*1.4))*.16;
 float occ=0.;
 if(d<.99998){
   vec3 p=pointAt(vUv,d),dx=dFdx(p),dy=dFdy(p),n=cross(dx,dy);
   float nn=length(n);
   if(nn>0.0000001){
     n*=1./nn;if(dot(n,-p)<0.)n=-n;
     vec2 r=min(vec2(.052),projectionScale*sampleRadius/max(1.,-p.z));
     // Fixed angular taps are temporally stable. A true 1-1.5m contact
     // neighborhood, not a distance-screen halo around highrise outlines.
     float weight=0.;
     for(int i=0;i<8;i++){
       float fi=float(i),angle=fi*2.39996323,rr=mix(.36,1.,fi/7.);
       vec2 u=vUv+vec2(cos(angle),sin(angle))*r*rr;
       if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.){
         float sd=texture2D(sceneDepth,u).r;
         if(sd<.99998){
           vec3 delta=pointAt(u,sd)-p;float len=length(delta);
           if(len>.045&&len<sampleRadius*1.35){
              float horizon=max(0.,dot(n,delta)/len-.115),atten=1.-smoothstep(.28,sampleRadius*1.35,len);
              occ+=horizon*atten;weight+=1.;
           }
         }
       }
     }
     occ=clamp(occ/max(2.5,weight)*1.38,0.,.68);
   }
 }
 gl_FragColor=vec4(highlight,occ);
}`;
const composeFrag=`varying vec2 vUv;
uniform sampler2D sceneColor,sceneDepth,analysis;
uniform vec2 analysisPixel;
uniform float contact,halation,grade,nearPlane,farPlane;
float zAt(vec2 uv){float d=texture2D(sceneDepth,uv).r;return nearPlane*farPlane/max(.00001,farPlane-d*(farPlane-nearPlane));}
void main(){
 vec3 c=texture2D(sceneColor,vUv).rgb;
 vec4 center=texture2D(analysis,vUv);
 vec3 glow=center.rgb*.26;
 float z=zAt(vUv),ao=center.a*.38,w=.38;
 for(int k=0;k<4;k++){
   vec2 dir=k==0?vec2(1.,0.):k==1?vec2(-1.,0.):k==2?vec2(0.,1.):vec2(0.,-1.);
   vec2 q=vUv+dir*analysisPixel*1.45;vec4 tap=texture2D(analysis,q);
   glow+=tap.rgb*.185;
   float diff=abs(zAt(q)-z);
   float a=.155*exp(-diff/max(.16,z*.025));ao+=tap.a*a;w+=a;
 }
 // AO only on actual depth, softly weighted at contact; power emissions
 // and window highlights stay intact instead of receiving a dirty outline.
 float l=dot(c,vec3(.2126,.7152,.0722));
 float shadowWeight=(1.-smoothstep(.42,1.35,l));
 if(z<farPlane*.999)c*=1.-clamp(ao/max(.1,w)*contact*shadowWeight,0.,.27);
 // Compact film-lens scatter from the selected real overrange pixels.
 c+=glow*halation;
 // A restrained urban negative/print response. Relieve blue-only shadows
 // toward neutral graphite; carry warm filament highlights, preserve green FX.
 float green=max(0.,c.g-max(c.r,c.b));
 float safe=1.-smoothstep(.12,.74,green);
 l=dot(c,vec3(.2126,.7152,.0722));
 float toe=1.-smoothstep(.025,.4,l),shoulder=smoothstep(.22,.96,l);
 c=mix(c,c*vec3(1.+.17*toe+.09*shoulder,1.025+.012*shoulder,1.-.09*toe-.055*shoulder),grade*safe);
 gl_FragColor=vec4(max(c,vec3(0.)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export function createTownCinematicRenderer(renderer:T.WebGLRenderer,harbour?:HarbourOptics){
 const supported=renderer.extensions.has('EXT_color_buffer_float');
 let preset=townFilmSettings('day','low'),mode:TimeOfDay='day',quality:Quality='low',frames=0,direct=0,width=0,height=0,factorWidth=0,factorHeight=0,failed=false;
 const resolution=new T.Vector2(),sceneTarget=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,format:T.RGBAFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true,stencilBuffer:false});
 sceneTarget.texture.colorSpace=T.LinearSRGBColorSpace;sceneTarget.texture.generateMipmaps=false;
 sceneTarget.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);sceneTarget.depthTexture.minFilter=sceneTarget.depthTexture.magFilter=T.NearestFilter;
 const analysisTarget=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,format:T.RGBAFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false,stencilBuffer:false});
 analysisTarget.texture.colorSpace=T.LinearSRGBColorSpace;analysisTarget.texture.generateMipmaps=false;
 const au={sceneColor:{value:sceneTarget.texture},sceneDepth:{value:sceneTarget.depthTexture},invProjection:{value:new T.Matrix4()},pixel:{value:new T.Vector2()},projectionScale:{value:new T.Vector2()},sampleRadius:{value:1.12},threshold:{value:1.52}};
 const fu={sceneColor:{value:sceneTarget.texture},sceneDepth:{value:sceneTarget.depthTexture},analysis:{value:analysisTarget.texture},analysisPixel:{value:new T.Vector2()},contact:{value:.35},halation:{value:.1},grade:{value:0},nearPlane:{value:.07},farPlane:{value:365}};
 const optics=harbour&&supported?opticalLayer(harbour,{...au,...fu},vertex):undefined;
 const cinematic=!!optics&&harbourCinema;
 if(harbour&&harbourCinema&&!supported)console.warn('Harbour cinema requires float colour targets. Using direct lighting and materials.');
 const options={vertexShader:vertex,depthTest:false,depthWrite:false};
 const taps={value:13};
 const analysisUniforms=cinematic?{...au,nearPlane:fu.nearPlane,farPlane:fu.farPlane,ihTaps:taps}:au;
 const analyze=new T.ShaderMaterial({...options,uniforms:analysisUniforms,
  fragmentShader:cinematic?cinemaAnalysis:optics?coastalContact(analysisFrag):analysisFrag,toneMapped:false});
 const slip={value:new T.Vector3()};
 const composition=optics?coastalComposition(composeFrag):composeFrag;
 const final=new T.ShaderMaterial({...options,uniforms:{...fu,...optics?.bindings,ihSlip:slip},fragmentShader:cinematic?flightResolve(composition):composition,toneMapped:true});
 // Only the prior look uses the two-pass Medium path. For comparison
 // it retains the same targets, taps and tone mapping it previously used.
 const balanced=optics&&!cinematic&&(harbourPolish||!harbour?.full)?{
  analyze:new T.ShaderMaterial({...options,uniforms:au,fragmentShader:coastalContact(analysisFrag,true),toneMapped:false}),
  final:new T.ShaderMaterial({...options,uniforms:{...fu,ihTexel:au.pixel,ihClimate:optics.bindings.ihClimate},
   fragmentShader:coastalComposition(composeFrag,true),toneMapped:true})
 }:undefined;
 let compact=false,configured=false;
 const sceneQuad=new T.Scene(),quad=new T.Mesh(new T.PlaneGeometry(2,2),analyze),ortho=new T.Camera();quad.frustumCulled=false;sceneQuad.add(quad);
 let linkedFamily='';
 function setLook(time:TimeOfDay,q:Quality){
  // The initial state can itself be a saved Low + Day. Never treat that
  // first frame as a no-op or an uninitialised bypass of the HDR path.
  if(configured&&time===mode&&quality===q)return;
  configured=true;mode=time;quality=q;preset=townFilmSettings(time,q);
  compact=!!balanced&&q==='medium';
  if(cinematic&&optics){
   const look=cinemaSettings(time,q);
   preset=look;taps.value=look.taps;optics.setSamples(look.rays,look.beams);
  }else if(optics){
   const dark=time==='night',dusk=time==='evening';
   preset.contact=dark?.62:dusk?.59:.52;
   preset.halation=dark?.205:dusk?.153:.055;
   preset.threshold=dark?1.18:dusk?1.34:1.71;
   preset.grade=dark?.45:dusk?.49:.051;
   if(compact){
    preset.scale=.292;
    preset.halation=dark?.217:dusk?.161:.054
   }
   if(harbourPolish){
    // Harbour has its own linear grade in the same resolve. Avoid the
    // legacy warm shift on top of it. Reflection tracing stays on High.
    preset.grade=0;
    preset.contact=dark?.55:dusk?.52:.57;
    preset.radius=dark?.96:time==='morning'?.91:.815;
    preset.threshold=dark?1.32:dusk?1.47:1.84;
    preset.halation=dark?(compact?.172:.158):dusk?.128:.041;
   }
  }
  au.sampleRadius.value=preset.radius;au.threshold.value=preset.threshold;fu.contact.value=preset.contact;fu.halation.value=preset.halation;fu.grade.value=preset.grade;}
 function render(scene:T.Scene,camera:T.Camera){
   if(!supported||failed||!preset.enabled||renderer.getRenderTarget()||!(camera as T.PerspectiveCamera).isPerspectiveCamera){direct++;renderer.render(scene,camera);return;}
   if(cinematic)slip.value.copy(flightView(scene).slip);
   const cam=camera as T.PerspectiveCamera;renderer.getDrawingBufferSize(resolution);
   const w=Math.max(1,resolution.x),h=Math.max(1,resolution.y),aw=Math.max(1,Math.round(w*preset.scale)),ah=Math.max(1,Math.round(h*preset.scale));
   if(w!==width||h!==height){width=w;height=h;sceneTarget.setSize(w,h);au.pixel.value.set(1/w,1/h);}
   if(aw!==factorWidth||ah!==factorHeight){factorWidth=aw;factorHeight=ah;analysisTarget.setSize(aw,ah);if(!compact)optics?.target.setSize(aw,ah);fu.analysisPixel.value.set(1/aw,1/ah);}
   au.invProjection.value.copy(cam.projectionMatrixInverse);au.projectionScale.value.set(cam.projectionMatrix.elements[0]*.5,cam.projectionMatrix.elements[5]*.5);fu.nearPlane.value=cam.near;fu.farPlane.value=cam.far;
   const auto=renderer.autoClear,reset=renderer.info.autoReset;
   try{
      renderer.autoClear=true;renderer.info.autoReset=false;renderer.info.reset();
      // Material fog remains available to the direct path. During the
      // linear scene pass the whole image receives one height integral
      // in the final shader, including water and original Town10 meshes.
      const fog=cinematic&&scene.fog instanceof T.FogExp2?scene.fog:null;
      const density=fog?.density??0;
      renderer.setRenderTarget(sceneTarget);
      try{
       if(fog)fog.density=0;
       // Dusk introduces emissive windows and transparent panes. Request
       // their links together before the first draw needs any uniforms.
       const family=quality+(mode==='night'||mode==='evening'?'/lit':'/day');
       if(harbour&&linkedFamily!==family){
         queueOpeningPrograms(renderer,scene,camera);
         linkedFamily=family;
       }
       renderer.render(scene,camera);
      }finally{if(fog)fog.density=density;}
      quad.material=compact?balanced!.analyze:analyze;renderer.setRenderTarget(analysisTarget);renderer.render(sceneQuad,ortho);
      if(optics&&!compact){
       if(optics.target.width!==aw||optics.target.height!==ah)optics.target.setSize(aw,ah);
       optics.update(cam,fog);quad.material=optics.material;
       renderer.setRenderTarget(optics.target);renderer.render(sceneQuad,ortho)
      }
      quad.material=compact?balanced!.final:final;renderer.setRenderTarget(null);renderer.render(sceneQuad,ortho);frames++;
   }catch(e){failed=true;renderer.setRenderTarget(null);renderer.render(scene,camera);console.warn('Film pass unavailable; direct renderer remains active.',e);}
   finally{renderer.setRenderTarget(null);renderer.autoClear=auto;renderer.info.autoReset=reset;}
 }
 const bridge={get toneMappingExposure(){return renderer.toneMappingExposure},set toneMappingExposure(v:number){renderer.toneMappingExposure=v},render};
 return {bridge,setLook,stats:()=>({enabled:supported&&!failed&&preset.enabled,
  profile:!supported||failed||!preset.enabled?'direct':cinematic?'harbour-cinema':optics?'harbour-finish':'town',
  ...(cinematic?{cinema:cinemaSettings(mode,quality)}:{}),time:mode,quality,frames,direct,targets:[width,height,factorWidth,factorHeight],additionalPasses:!preset.enabled||!supported||failed?0:optics&&!compact?3:2,fullCityPasses:1,geometryDepthContact:true,selectedOverrangeHighlights:true,failed}),dispose(){optics?.dispose();sceneTarget.dispose();sceneTarget.depthTexture?.dispose();analysisTarget.dispose();analyze.dispose();final.dispose();balanced?.analyze.dispose();balanced?.final.dispose();quad.geometry.dispose();}};
}
