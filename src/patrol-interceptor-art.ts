import * as T from 'three';

type Frame = {
  health:number; charge:number; hit:number; stasis:boolean;
  thrust:number; bank:number; pitch:number; dead:boolean;
};
type Loop = T.Vector3[];
type Paint = number | ((segment:number) => number);
type Axis = 'x' | 'y' | 'z';
const v = (x:number,y:number,z:number) => new T.Vector3(x,y,z);
const tau = Math.PI*2;
const rubber=0x151c25, seam=0x0a1017, slate=0x354451, steel=0x77858e, edge=0xb4bfc3;
const amber=0xff821d, signal=0xff3316, ice=0xbdebff;
const pivotY=-.263, pivotZ=.728, bore=.336;

// Each rigid part gets a single indexed surface. Smooth around rolled lips,
// split normals across machined steps and the chines of the fuselage.
class Surface {
  private xyz:number[] = [];
  private rgb:number[] = [];
  private index:number[] = [];
  private tint = new T.Color();

  private vertices(points:Loop, paint:number) {
    const start=this.xyz.length/3;
    const c=this.tint.setHex(paint);
    for(const p of points){
      this.xyz.push(p.x,p.y,p.z);
      this.rgb.push(c.r,c.g,c.b);
    }
    return start;
  }
  private quad(a:number,b:number,c:number,d:number) {
    this.index.push(a,b,c,a,c,d);
  }
  band(a:Loop,b:Loop,paint:Paint,smooth=false) {
    const n=a.length;
    if(smooth && typeof paint==='number'){
      const lo=this.vertices(a,paint),hi=this.vertices(b,paint);
      for(let i=0;i<n;i++){
        const j=(i+1)%n;
        this.quad(lo+i,lo+j,hi+j,hi+i);
      }
    }else{
      for(let i=0;i<n;i++){
        const j=(i+1)%n;
        const k=this.vertices([a[i],a[j],b[j],b[i]],typeof paint==='number'?paint:paint(i));
        this.quad(k,k+1,k+2,k+3);
      }
    }
  }
  private cap(loop:Loop,paint:number,back=false) {
    const k=this.vertices(loop,paint);
    for(let i=1;i<loop.length-1;i++)
      if(back) this.index.push(k,k+i+1,k+i);
      else this.index.push(k,k+i,k+i+1);
  }
  loft(sections:Loop[], paint:Paint[], ends:number) {
    this.cap(sections[0],ends,true);
    for(let i=1;i<sections.length;i++) this.band(sections[i-1],sections[i],paint[i-1]);
    this.cap(sections[sections.length-1],ends);
  }

  // Radial stations are [axial offset, radius, material on the following band].
  turn(center:T.Vector3,axis:Axis,n:number,rows:[number,number,Paint][],caps?:number) {
    const loops=rows.map(([z,r])=>Array.from({length:n},(_,i)=>{
      const x=r*Math.cos(tau*i/n), y=r*Math.sin(tau*i/n);
      return (axis==='x'?v(z,y,-x):axis==='y'?v(x,z,-y):v(x,y,z)).add(center);
    }));
    for(let i=1;i<rows.length;i++) this.band(loops[i-1],loops[i],rows[i-1][2],true);
    if(caps===undefined) this.band(loops[loops.length-1],loops[0],rows[rows.length-1][2],true);
    else {
      this.cap(loops[0],caps,true);
      this.cap(loops[loops.length-1],caps);
    }
  }
  finish() {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3));
    g.setIndex(this.index);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

// Octagonal station, in half-extents. Top and bottom rails meet the cheeks
// at different angles to leave a deep recess under the nose.
function section(x:number,y:number,z:number,w:number,h:number,b=.28) {
  const u=w*(1-b),t=h*(1-b);
  return [
    v(x-u,y-h,z),v(x+u,y-h,z),v(x+w,y-t,z),v(x+w,y+t,z),
    v(x+u,y+h,z),v(x-u,y+h,z),v(x-w,y+t,z),v(x-w,y-t,z)
  ];
}
function panel(s:Surface,x:number,y:number,z:number,w:number,h:number,d:number,paint:number) {
  s.loft([section(x,y,z-d,w,h),section(x,y,z+d,w,h)],[paint],paint);
}
function fin(x:number,y:number,z:number,w:number,d:number) {
  return section(x,-z,y,w,d,.35).map(p=>v(p.x,p.z,-p.y));
}

function airframe(shell:Surface,metal:Surface,lamps:Surface,ceramic:number,mark:number,id:number) {
  const s=(z:number,w:number,h:number,y:number)=>section(0,y,z,w,h,.38);
  const skin=(i:number)=>i===0?slate:i===1||i===7?steel:ceramic;
  // Exposed keel, removable dorsal fairing, black gaskets, projecting visor.
  shell.loft([s(-.868,.122,.077,.012),s(-.75,.207,.122,.014),s(-.26,.283,.202,.016),
    s(.317,.289,.19,.004),s(.644,.212,.15,-.01),s(.783,.166,.11,-.01)],
    [slate,rubber,slate,rubber,seam],rubber);
  shell.loft([s(-.805,.168,.086,.04),s(-.71,.229,.123,.04),s(-.33,.299,.186,.049),
    s(-.31,.293,.181,.049)],[steel,skin,edge],rubber);
  shell.loft([s(-.295,.298,.185,.049),s(-.269,.307,.19,.049),s(.146,.314,.19,.045),
    s(.162,.307,.183,.045)],[steel,skin,edge],rubber);
  shell.loft([s(.175,.301,.18,.045),s(.216,.305,.179,.044),s(.546,.252,.126,.073),
    s(.821,.185,.041,.108),s(.834,.177,.033,.107)],[mark,skin,skin,edge],ceramic);
  shell.loft([s(-.638,.064,.022,.174),s(-.185,.109,.05,.232),
    s(.19,.101,.048,.219),s(.56,.048,.017,.189)],[slate,steel,slate],rubber);
  for(let i=0;i<5;i++) panel(metal,0,.274+i*.0007,-.152+i*.052,.078,.009,.013,rubber);

  // A single offset rangefinder and two smaller cameras behind the brow.
  metal.loft([s(.699,.194,.092,-.012),s(.79,.174,.081,-.008),
    s(.798,.162,.074,-.008)],[slate,steel],seam);
  for(const [x,y,r] of [[-.044,-.005,.063],[.057,.008,.026],[.114,-.018,.018]]){
    const eyepoint=v(x,y,.798);
    metal.turn(eyepoint,'z',16,[[-.003,r,slate],[.025,r,steel],[.03,r*.89,rubber],
      [.03,r*.73,seam],[-.003,r*.68,seam]]);
    lamps.turn(eyepoint,'z',16,[[.01,r*.65,x<0?signal:amber],[.021,r*.54,signal]],x<0?signal:amber);
  }
  panel(lamps,-.122,.013,.801,.018,.008,.003,signal);
  panel(lamps,0,-.067,.799,.089,.004,.003,signal);

  for(const side of [-1,1]){
    const x=side*.263;
    // Down-swept cheek armor, broken by a narrow recognition stripe.
    const cheek=(z:number,offset:number,y:number,w:number,h:number)=>section(side*offset,y,z,w,h,.4);
    shell.loft([cheek(.02,.267,.01,.066,.103),cheek(.19,.271,-.006,.078,.128),
      cheek(.48,.249,-.025,.063,.111),cheek(.53,.244,-.026,.06,.108),
      cheek(.717,.203,-.038,.043,.069),cheek(.741,.199,-.036,.037,.057)],
      [slate,ceramic,mark,ceramic,steel],rubber);
    panel(lamps,.199*side,-.037,.742,.022,.013,.003,signal);
    panel(metal,.18*side,-.116,.463,.039,.05,.158,slate);
    for(let i=0;i<4;i++) panel(metal,.182*side,-.168,.372+i*.061,.029,.009,.016,seam);
    // Trunnion & pivot arm to the lift duct. Opposite bearings share the axle.
    metal.turn(v(.36*side,.056,.014),'x',16,[[-.103,.095,slate],[-.062,.109,steel],
      [-.04,.109,rubber],[.04,.109,steel],[.062,.109,slate],[.103,.095,seam]],rubber);
    shell.loft([section(x,.04,-.32,.049,.058),section(x,.041,-.148,.088,.099),
      section(x,.046,-.08,.08,.098)],[slate,mark],rubber);
    // Canted tail vanes, inset rudder hinge and alternating painted tips.
    const vane=(height:number,z:number,d:number,w:number)=>fin(side*(.16+.35*height),height+Math.max(0,height-.17)*.30,z,w,d);
    shell.loft([vane(.063,-.531,.25,.044),vane(.166,-.564,.24,.039),
      vane(.42,-.735,.165,.025),vane(.445,-.75,.155,.024),
      vane(.533,-.822,.11,.018),vane(.556,-.832,.092,.013)],
      [slate,ceramic,rubber,mark,edge],steel);
    metal.loft([vane(.182,-.792,.029,.041),vane(.434,-.902,.017,.025)],[slate],steel);
    panel(lamps,side*.348,.634,-.923,.014,.012,.015,amber);
    // Exhaust cowls and protected aft position lights.
    const engine=v(side*.104,.009,0);
    metal.turn(engine,'z',16,[[-.884,.084,steel],[-.866,.096,slate],[-.65,.096,seam],
      [-.65,.067,seam],[-.884,.067,rubber]]);
    lamps.turn(engine,'z',16,[[-.873,.059,amber],[-.864,.059,seam],
      [-.864,.05,seam],[-.873,.05,amber]]);
    panel(metal,side*.102,-.14,-.346,.049,.043,.22,rubber);
    for(let i=0;i<3;i++) panel(metal,side*.102,-.183,-.49+i*.068,.038,.008,.012,steel);
  }
  // Visible from street level. Counted identification bars vary per patrol.
  panel(metal,0,-.174,-.046,.076,.04,.247,rubber);
  for(let i=0;i<=id;i++) panel(shell,0,-.215,-.175+i*.044,.058,.003,.013,mark);
  panel(lamps,0,-.214,.123,.025,.004,.014,amber);
}

// Reuse these buffers across the left and right wings. The blade twist
// and directional markings are mirrored on the counter-rotating fan.
function nacelle(cowl:Surface,fan:Surface,lamps:Surface,ceramic:number,mark:number) {
  const zero=v(0,0,0);
  const stripe=(i:number)=>i%20<3?mark:i%20===3?rubber:ceramic;
  const caution=(i:number)=>i%20<7?(i%2===0?mark:rubber):slate;
  cowl.turn(zero,'y',40,[
    [-.118,.355,caution],[-.118,.395,steel],[-.104,.413,slate],[-.068,.425,rubber],
    [-.055,.423,rubber],[-.051,.418,seam],[-.038,.418,steel],[-.034,.423,stripe],
    [.069,.425,stripe],[.096,.415,edge],[.11,.394,stripe],[.11,.363,steel],
    [.093,.347,rubber],[.069,.341,seam],[-.054,.341,slate],[-.1,.345,steel]
  ]);
  // Eight swept vanes of variable chord with small warning tips. The rotation
  // sweeps radius .333, inside the .341 throat with clearance above the spars.
  for(let k=0;k<8;k++){
    const angle=k*tau/8;
    const blade=(r:number,w:number,sweep:number,y:number)=>{
      const p=(d:number,h:number)=>v(r*Math.cos(angle)-d*Math.sin(angle),y+h,-r*Math.sin(angle)-d*Math.cos(angle));
      return [p(sweep-w,.007),p(sweep+w,-.012),p(sweep+w,-.004),p(sweep-w,.015)];
    };
    fan.loft([blade(.062,.023,0,.019),blade(.192,.046,.002,.015),blade(.283,.033,.042,.009),
      blade(.292,.032,.048,.009),blade(.318,.021,.073,.012)],[rubber,slate,edge,steel],slate);
  }
  fan.turn(zero,'y',24,[[-.049,.076,steel],[-.029,.093,rubber],[.051,.093,steel],
    [.073,.081,ceramic],[.112,.037,edge],[.116,.026,rubber]],rubber);
  cowl.turn(zero,'y',20,[[-.15,.048,steel],[-.142,.07,slate],[-.099,.084,rubber],
    [-.063,.084,steel],[-.05,.07,seam]],rubber);
  lamps.turn(zero,'y',16,[[-.152,.03,amber],[-.148,.037,amber]],amber);
  for(let i=0;i<4;i++){
    const a=i*tau/4+.43;
    const spoke=(x:number,z:number,width:number,depth:number)=>section(x,-.09,z,width,depth)
      .map(p=>v(p.x*Math.cos(a)+z*Math.sin(a),p.y,z*Math.cos(a)-p.x*Math.sin(a)));
    cowl.loft([spoke(0,.061,.018,.02),spoke(.054,.245,.016,.013),
      spoke(.063,.343,.026,.025)],[slate,steel],slate);
  }
  // Front and rear armored signal housings with uninterrupted dark surrounds.
  for(const dir of [-1,1]){
    panel(cowl,0,.003,dir*.414,.111,.055,.022,rubber);
    panel(cowl,0,.011,dir*.435,.096,.034,.006,steel);
    panel(cowl,0,.011,dir*.442,.092,.03,.004,seam);
    panel(lamps,0,.011,dir*.447,.081,.014,.004,dir>0?signal:amber);
    panel(lamps,0,-.034,dir*.438,.029,.005,.004,amber);
  }
}

function weapon(frame:Surface,slide:Surface,barrel:Surface,power:Surface,mark:number) {
  // Suspension yoke sits on the keel, above the stabilized pitch joint.
  frame.loft([section(0,-.151,.156,.1,.064),section(0,-.154,.42,.142,.09),
    section(0,-.173,.663,.147,.078),section(0,-.165,.735,.121,.059)],[slate,rubber,steel],slate);
  // Twin sliding rails keep the barrel clear of the nose at high elevations.
  for(const side of [-1,1]){
    const x=.102*side;
    slide.loft([section(x,.054,-.32,.027,.036),section(x,.054,-.116,.027,.036),
      section(x,.018,-.048,.027,.043),section(x,.018,.025,.027,.043)],[steel,slate,rubber],slate);
  }
  const hub=v(0,0,0);
  barrel.turn(hub,'x',20,[[-.146,.056,steel],[-.14,.072,rubber],[-.104,.077,steel],
    [-.09,.105,slate],[.09,.105,steel],[.104,.077,rubber],[.14,.072,steel],[.146,.056,seam]],rubber);
  for(const side of [-1,1]){
    barrel.turn(v(.146*side,0,0),'x',8,[[-.005,.036,slate],[.005,.036,steel]],steel);
    panel(barrel,side*.057,0,.162,.019,.042,.083,slate);
    panel(power,side*.076,0,.158,.003,.012,.057,0x46adff);
  }
  barrel.turn(hub,'z',16,[[.047,.091,rubber],[.086,.091,steel],[.099,.083,slate],
    [.122,.073,rubber],[.124,.056,steel],[.246,.056,seam]],rubber);
  barrel.turn(hub,'z',20,[[.219,.065,steel],[.232,.077,slate],[.261,.077,mark],
    [.28,.077,slate],[.318,.077,steel],[.329,.069,rubber],[.329,.051,seam],[.219,.051,rubber]]);
  power.turn(hub,'z',20,[[.284,.048,0x308cff],[.327,.048,0x5bacff],
    [bore,.034,ice]],ice);
}

/** Original twin lift-fan patrol craft. Pilot code owns the root transform,
 * visibility, damage, raycast and shot lifecycle. Frame pitch is in radians. */
export function createInterceptorArt(parent:T.Object3D,variant=0) {
  const id=Math.abs(Math.trunc(variant))%3;
  const ceramic=[0xd4d4c7,0xa9bbc5,0xd9c8ad][id];
  const mark=[0xce471d,0xe07323,0xbb311c][id];
  const group=(owner:T.Object3D,name:string)=>{
    const part=new T.Group();
    part.name=name;
    owner.add(part);
    return part;
  };
  const root=group(parent,'Patrol interceptor');
  const body=group(root,'Airframe');
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.39,metalness:.31});
  const alloy=new T.MeshStandardMaterial({vertexColors:true,roughness:.31,metalness:.55});
  const warning=new T.MeshBasicMaterial({vertexColors:true});
  const pulse=new T.MeshBasicMaterial({vertexColors:true});
  const buffers:T.BufferGeometry[]=[];
  function bake(surface:Surface) {
    const geometry=surface.finish();
    buffers.push(geometry);
    return geometry;
  }
  function add(owner:T.Object3D,name:string,geometry:T.BufferGeometry,material:T.Material) {
    const mesh=new T.Mesh(geometry,material);
    mesh.name=name;
    mesh.receiveShadow=material===paint || material===alloy;
    owner.add(mesh);
    return mesh;
  }

  const shell=new Surface(),metal=new Surface(),lamps=new Surface();
  const cowl=new Surface(),fan=new Surface(),running=new Surface();
  const barrel=new Surface(),power=new Surface(),slide=new Surface();
  airframe(shell,metal,lamps,ceramic,mark,id);
  nacelle(cowl,fan,running,ceramic,mark);
  weapon(metal,slide,barrel,power,mark);
  add(body,'Ceramic armor',bake(shell),paint);
  add(body,'Keel and optics',bake(metal),alloy);
  add(body,'Identification lights',bake(lamps),warning);

  const duct=bake(cowl),rotor=bake(fan),nav=bake(running);
  function wing(side:number,name:string) {
    const mount=group(body,name);
    mount.position.set(.807*side,.056,.014);
    // Mirror the complete housing and blade pitch, including the fan motion.
    mount.scale.x=side;
    add(mount,'Lift duct',duct,paint);
    add(mount,'Position lamps',nav,warning);
    return {mount,blades:add(mount,'Impeller',rotor,alloy)};
  }
  const left=wing(-1,'Left nacelle'),right=wing(1,'Right nacelle');
  const stabilizer=group(body,'Stabilized trunnion');
  stabilizer.position.set(0,pivotY,pivotZ);
  add(stabilizer,'Elevator rails',bake(slide),alloy);
  const gun=group(stabilizer,'Chin gun');
  add(gun,'Barrel',bake(barrel),alloy);
  add(gun,'Capacitor',bake(power),pulse);
  const tip=v(0,0,bore);
  let phase=id*1.9,spin=1,fall=0;
  const clamp=T.MathUtils.clamp;
  pulse.color.setScalar(.18);

  function update(dt:number,f:Frame) {
    if(f.stasis&&!f.dead) return;
    const step=clamp(dt,0,.1);
    const health=clamp(f.health,0,1),thrust=clamp(f.thrust,0,1);
    const charge=f.dead?0:clamp(f.charge,0,1),hit=clamp(f.hit,0,1);
    if(f.dead){
      spin*=Math.exp(-4.6*step);
      fall=Math.min(1,fall+step*1.9);
    }else{
      fall=0;
      spin=1;
    }
    const roll=f.bank+fall*.4;
    body.rotation.z=roll;
    // Counter-roll about the actual hinge so the bore still follows the aim ray.
    stabilizer.rotation.z=-roll*(1-fall);
    stabilizer.position.z=pivotZ+.196*T.MathUtils.smoothstep(f.pitch,.46,1.42)*(1-fall);
    gun.rotation.x=-f.pitch*(1-fall)+fall*.87;
    const tilt=.025+.3*thrust-fall*.48;
    const differential=clamp(.2*roll,-.12,.12);
    left.mount.rotation.x=tilt-differential;
    right.mount.rotation.x=tilt+differential;
    phase=(phase+step*spin*(14+21*thrust))%tau;
    left.blades.rotation.y=phase;
    right.blades.rotation.y=phase+.29;
    const soot=f.dead?.29:.56+.44*health;
    paint.color.setScalar(soot);
    alloy.color.setScalar(soot);
    paint.emissive.setRGB(.95*hit,.24*hit,.066*hit);
    alloy.emissive.setRGB(.6*hit,.118*hit,.03*hit);
    warning.color.setScalar(f.dead?0:1.16+.34*health+.65*hit);
    pulse.color.setScalar(f.dead?0:.18+4.65*charge*charge);
  }
  function muzzle(out:T.Vector3) {
    gun.updateWorldMatrix(true,false);
    return out.copy(tip).applyMatrix4(gun.matrixWorld);
  }
  let disposed=false;
  function dispose() {
    if(disposed) return;
    disposed=true;
    root.removeFromParent();
    for(const geometry of buffers) geometry.dispose();
    paint.dispose();
    alloy.dispose();
    warning.dispose();
    pulse.dispose();
  }
  return {root,update,muzzle,dispose};
}
