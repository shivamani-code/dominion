import{r as l}from"./index-DhQjXN9P.js";var ls=3e38,e=`
const T_NONE = 0;

const MAX_COLORS = 64u;
const NO_COLOR = 255u;
const PENDING = 256u;

const C_PAIRS = 0u;
const C_CONTACTS = 1u;
const C_PREV_CONTACTS = 2u;
const C_OVERFLOW = 3u;
const C_CLASHES = 4u;
const C_NUM_COLORS = 5u;

const IA_PAIRS = 0u;
const IA_CONTACTS = 3u;
const IA_PREV = 6u;
const IA_CONSTRAINTS = 9u;
const IA_COLOR = 12u;

const WG = 64u;
const COLOR_WG = 256u;

const BIG = 3e38;
const HARD = 1e30;

fn groupsFor(n: u32) -> u32 {
  return (n + WG - 1u) / WG;
}

/** lowbias32 integer hash (same as the CPU colouring priorities). */
fn hash32(v: u32) -> u32 {
  var x = v;
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}
`,t=`
// Shared by every 2D module (layout.ts)
${e}
const T_JOINT = 1;
const T_SPRING = 2;
const T_MOTOR = 3;

const PENALTY_MIN = 1.0;
const PENALTY_MAX = 1e9;
const STICK_THRESH = 0.01;
const COLLISION_MARGIN = 0.0005;

const FLAG_VBD = 1u;
const FLAG_RESCALE = 2u;
const FLAG_POST_STABILIZE = 4u;
const FLAG_MATCH_NEAREST = 8u;
const NEAREST_FRACTION = 0.05;

struct Body {
  pose: vec4f,      // x, y, angle, friction
  initial: vec4f,   // pose at the start of the step (x-)
  inertial: vec4f,  // inertial target y
  vel: vec4f,
  prevVel: vec4f,
  shape: vec4f,     // width, height, mass, moment
}

struct Joint {
  pen: vec4f,       // per-row penalty (stiffness parameter k)
  lam: vec4f,       // per-row dual variable
  stiff: vec4f,     // per-row material stiffness (>= HARD: hard constraint)
  fmin: vec4f,
  fmax: vec4f,
  frac: vec4f,      // per-row fracture threshold on |lambda|
  c0: vec4f,        // C(x-)
  anchors: vec4f,   // rA.xy (world point for world joints), rB.xy
  param: vec4f,     // joint: restAngle, torqueArm; spring: rest; motor: speed
}

struct Contact {
  ids: vec4u,       // bodyA, bodyB (A > B), feature key, stick flag
  pl: vec4f,        // penalty normal/tangent, lambda normal/tangent
  anchors: vec4f,   // rA.xy, rB.xy in body-local space
  geo: vec4f,       // C0 normal, C0 tangent, normal.xy (B to A)
  misc: vec4f,      // friction
}

struct Params {
  dt: f32,
  gravity: f32,
  beta: f32,
  gamma: f32,
  alpha: f32,
  vbdStiffness: f32,
  flags: u32,
  bodyCount: u32,
  jointCount: u32,
  colorCap: u32,
  cellSize: f32,
  tableMask: u32,
  maxSmallRadius: f32,
  largeCount: u32,
  noCollideCount: u32,
  pairCapacity: u32,
  contactCapacity: u32,
  hashMask: u32,
  adjFillOffset: u32,
  adjListOffset: u32,
  gridCursorOffset: u32,
  gridSortedOffset: u32,
  gridCellOffset: u32,
  stateBOffset: u32,
  colorHistOffset: u32,   // per (colour, workgroup) body counts, scanned into slot offsets
  colorStartOffset: u32,
  colorGroups: u32,       // workgroups of COLOR_WG bodies covering the body capacity
  colorBodiesOffset: u32,
  rounds: u32,
  pad0: u32,
  pad1: u32,
  pad2: u32,
}

/**
 * (cos x, sin x) to ~1e-7. WGSL promises the built-ins only to 2^-11 absolute and GPUs differ:
 * on an M1 Pro, stiff springs (Spring Ratio) drifted 9 cm from the CPU in 60 steps and a
 * single friction step missed by 1.2e-4, where the M4 Max tracked to 1.6e-4 and 4e-6; rounding
 * the built-ins to 2^-13 on the M4 reproduced it. Cody-Waite reduction by pi/2 (three-part
 * constant) and the Cephes single-precision polynomials on [-pi/4, pi/4].
 */
fn cosSin(x: f32) -> vec2f {
  let q = floor(x * 0.63661977236 + 0.5);
  // fma keeps the three parts apart: written as subtractions, fast math folded them back into
  // one rounded pi/2 and the error grew with the angle (2.8e-6 at 100 rad)
  let r = fma(-q, 7.549789954891882e-8, fma(-q, 4.837512969970703e-4, fma(-q, 1.5703125, x)));
  let z = r * r;
  let s = r + r * z * (-1.6666654611e-1 + z * (8.3321608736e-3 + z * -1.9515295891e-4));
  let c = 1.0 - 0.5 * z + z * z * (4.1666645683e-2 + z * (-1.3887316255e-3 + z * 2.4433157468e-5));
  switch (u32(i32(q)) & 3u) {
    case 0u: { return vec2f(c, s); }
    case 1u: { return vec2f(-s, c); }
    case 2u: { return vec2f(-c, -s); }
    default: { return vec2f(s, -c); }
  }
}

fn rot(angle: f32, v: vec2f) -> vec2f {
  let cs = cosSin(angle);
  return vec2f(cs.x * v.x - cs.y * v.y, cs.y * v.x + cs.x * v.y);
}

`,i=(e,t={counter:`C_CONTACTS`,prevCounter:`C_PREV_CONTACTS`,capacity:`params.contactCapacity`})=>`
${e}
${t.colorThreads??`fn colorThreads(bodies: u32) -> u32 { return bodies; }`}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> counters: array<u32>;
@group(0) @binding(2) var<storage, read> color: array<u32>;
@group(0) @binding(3) var<storage, read_write> args: array<u32>;

fn setArgs(at: u32, count: u32) {
  args[at] = groupsFor(count);
  args[at + 1u] = 1u;
  args[at + 2u] = 1u;
}

@compute @workgroup_size(1)
fn argsPrev() {
  setArgs(IA_PREV, counters[${t.prevCounter}]);
}

@compute @workgroup_size(1)
fn argsPairs() {
  setArgs(IA_PAIRS, min(counters[C_PAIRS], params.pairCapacity));
}

@compute @workgroup_size(1)
fn argsContacts() {
  let items = min(counters[${t.counter}], ${t.capacity});
  setArgs(IA_CONTACTS, items);
  setArgs(IA_CONSTRAINTS, params.jointCount + items);
}

@compute @workgroup_size(64)
fn argsColors(@builtin(local_invocation_id) lid: vec3u) {
  let c = lid.x;
  setArgs(IA_COLOR + 3u * c, colorThreads(color[params.colorStartOffset + c + 1u] - color[params.colorStartOffset + c]));
}
`;i(t);var a=[`collision`,`adjacency`,`coloring`,`solve`],o=0x80000000,s=`
// Shared by every 3D module (avbd3d/gpu/layout.ts)
${e}
const T_JOINT = 1;
const T_SPRING = 2;

const PENALTY_MIN = 1.0;
const PENALTY_MAX = 1e10;
// Least LDLᵀ pivot of the primal solve, relative to its diagonal (wgsl-solve.ts finishBody)
const PIVOT_FLOOR = 1e-5;
const COLLISION_MARGIN = 0.01;
const STICK_THRESH = 0.00001;

const SHAPE_SPHERE = 1.0;
const SHAPE_SAIL = 2.0;
const SHAPE_HULL = 3.0;
const STICK_BIT = ${o}u;
const C_MANIFOLDS = 6u;
const C_PREV_MANIFOLDS = 7u;
/** Feature key of every contact involving a sphere (one contact per pair). */
const SPHERE_FEATURE = 3u << 24u;

const FLAG_MATCH_NEAREST = 1u;
const FLAG_FACE_BIAS = 2u;
const FLAG_REUSE_CONTACTS = 4u;
const FLAG_START_AT_REST = 8u;
const FLAG_MASS_PENALTY = 16u;
const REST_SPEED = 0.1;
const NEAREST_FRACTION = 0.05;

struct Body {
  pos: vec4f,          // xyz, w: friction
  rot: vec4f,          // orientation quaternion (x, y, z, w)
  initialPos: vec4f,   // pose at the start of the step (x-)
  initialRot: vec4f,
  size: vec4f,         // full widths, w: mass (0 = static)
  moment: vec4f,       // principal moments, w: bounding radius
  inertialPos: vec4f,  // inertial target y, w: step it last moved from its reference pose (u32)
  inertialRot: vec4f,
  vel: vec4f,          // xyz, w: previous step's velocity along up (adaptive warm start)
  angVel: vec4f,       // xyz, w: shape (SHAPE_BOX, SHAPE_SPHERE, SHAPE_SAIL, or SHAPE_HULL + hull offset)
}

struct Joint {
  penLin: vec4f,  // xyz, w: linear stiffness (>= HARD: hard); spring: its stiffness
  penAng: vec4f,  // xyz, w: angular stiffness
  lamLin: vec4f,  // xyz, w: fracture threshold on |lamAng| (negative: on |lamLin| too)
  lamAng: vec4f,  // xyz, w: torque arm
  c0Lin: vec4f,   // C(x-)
  c0Ang: vec4f,   // xyz: C(x-), w: yield threshold on |lamAng| (BIG: never yields)
  rA: vec4f,      // xyz: anchor on A (world point when A is the world), w: spring rest length
  rB: vec4f,      // xyz: anchor on B, w: bend limit in radians (BIG: a plastic joint never breaks on it)
  rest: vec4f,    // the relative rotation the angle lock holds: rotB = rotA·rest (quaternion x, y, z, w)
  restStart: vec4f, // the rest it was made with: its bend is the turn from this to rest
}

struct Manifold {
  ids: vec4u,     // bodyA, bodyB (A > B), first contact, count | generation step << 4
  geo: vec4f,     // normal (B to A), friction
}

fn pairCount(m: Manifold) -> u32 {
  return m.ids.w & 15u;
}

struct Contact {
  rA: vec3f,      // body-local anchors
  key: u32,       // feature | STICK_BIT
  rB: vec3f,
  c0x: f32,       // C(x-) in the pair's basis, including the collision margin
  pen: vec3f,     // normal, tangent, tangent
  c0y: f32,
  lam: vec3f,
  c0z: f32,
}

struct Params {
  dt: f32,
  gravity: f32,         // acceleration along up (m/s², negative: down)
  betaLin: f32,
  betaAng: f32,
  gamma: f32,
  alpha: f32,
  flags: u32,
  bodyCount: u32,
  jointCount: u32,
  colorCap: u32,
  cellSize: f32,
  tableMask: u32,
  maxSmallRadius: f32,
  largeCount: u32,
  noCollideCount: u32,
  pairCapacity: u32,
  contactCapacity: u32,
  hashMask: u32,
  adjFillOffset: u32,
  adjListOffset: u32,
  gridCursorOffset: u32,
  gridSortedOffset: u32,
  gridCellOffset: u32,
  stateBOffset: u32,
  colorHistOffset: u32,
  colorStartOffset: u32,
  colorGroups: u32,
  colorBodiesOffset: u32,
  rounds: u32,
  manifoldCapacity: u32,
  step: u32,           // steps since the solver was created (from 1)
  primalLanes: u32,    // bytes 0-2: log2 of the colour sizes from which 1, 2, 4 lanes per body suffice
  wind: vec4f,         // xyz: wind velocity (m/s), w: air pressure coefficient ½ρC_d
  gust: vec4f,         // x: gust strength (fraction of the wind)
  up: vec4f,           // xyz: which way is up (unit)
}

fn qmul(a: vec4f, b: vec4f) -> vec4f {
  return vec4f(
    a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z);
}

fn qconj(q: vec4f) -> vec4f {
  return vec4f(-q.xyz, q.w);
}

/** The demo's quat - quat: 2·vec(a·b⁻¹), a small-angle rotation vector. */
fn qsub(a: vec4f, b: vec4f) -> vec3f {
  return qmul(a, qconj(b) / dot(b, b)).xyz * 2.0;
}

/** The demo's quat + float3: integrate a rotation vector, normalize(a + (v, 0)·a·½). */
fn qadd(a: vec4f, v: vec3f) -> vec4f {
  return normalize(a + qmul(vec4f(v, 0.0), a) * 0.5);
}

fn qrotate(q: vec4f, v: vec3f) -> vec3f {
  let t = cross(q.xyz, v) * 2.0;
  return v + t * q.w + cross(q.xyz, t);
}

/** Contact basis rows (n, t1, t2), as maths.h orthonormal(). */
fn orthonormal(n: vec3f) -> mat3x3f {
  var t1 = select(vec3f(0.0, -n.z, n.y), vec3f(-n.y, n.x, 0.0), abs(n.x) > abs(n.z));
  t1 = normalize(t1);
  // Columns of the WGSL matrix are the basis rows
  return mat3x3f(n, t1, cross(n, t1));
}
`,c=`
alias TopoItem = Manifold;

/** A body pair has one manifold, so the other body alone orders a body's contacts. */
fn topoSecondary(i: u32) -> u32 {
  return 0u;
}

fn topoCount() -> u32 {
  return min(atomicLoad(&counters[C_MANIFOLDS]), params.manifoldCapacity);
}

fn dynamicBody(i: i32) -> bool {
  return i >= 0 && bodies[i].size.w > 0.0;
}

/** A joint or spring takes part unless disabled (fracture, released drag): stiffness zeroed. */
fn jointActive(j: u32) -> bool {
  let k = joints[j];
  return info[j].x != T_NONE && (k.penLin.w != 0.0 || k.penAng.w != 0.0);
}
`,n=`
fn lanesFor(bodies: u32) -> u32 {
  let rule = params.primalLanes;
  if (bodies >= (1u << (rule & 255u))) { return 1u; }
  if (bodies >= (1u << ((rule >> 8u) & 255u))) { return 2u; }
  if (bodies >= (1u << ((rule >> 16u) & 255u))) { return 4u; }
  return 8u;
}

fn colorThreads(bodies: u32) -> u32 {
  return bodies * lanesFor(bodies);
}
`,u={counter:`C_MANIFOLDS`,prevCounter:`C_PREV_MANIFOLDS`,capacity:`params.manifoldCapacity`,colorThreads:n},d=(e=0,t=0,n=0)=>Float64Array.of(e,t,n),f=(e=0,t=0,n=0,r=1)=>Float64Array.of(e,t,n,r),p=()=>new Float64Array(9),m=e=>e<0?-1:+(e>0),h=(e,t)=>e<t?e:t,g=(e,t,n)=>((e,t)=>e>t?e:t)(t,h(n,e)),_=(e,t)=>e[0]*t[0]+e[1]*t[1]+e[2]*t[2],v=e=>_(e,e),y=e=>Math.sqrt(v(e));function b(e,t,n,r){return e[0]=t,e[1]=n,e[2]=r,e}var x=(e,t,n)=>b(e,t[0]+n[0],t[1]+n[1],t[2]+n[2]),S=(e,t,n)=>b(e,t[0]-n[0],t[1]-n[1],t[2]-n[2]),C=(e,t,n)=>b(e,t[0]*n,t[1]*n,t[2]*n),ee=(e,t,n)=>b(e,t[0]/n,t[1]/n,t[2]/n),w=(e,t)=>b(e,-t[0],-t[1],-t[2]),te=(e,t)=>b(e,Math.abs(t[0]),Math.abs(t[1]),Math.abs(t[2])),T=(e,t,n,r)=>b(e,t[0]+n[0]*r,t[1]+n[1]*r,t[2]+n[2]*r),E=(e,t,n)=>b(e,t[1]*n[2]-t[2]*n[1],t[2]*n[0]-t[0]*n[2],t[0]*n[1]-t[1]*n[0]);function D(e,t,n,r,i){return e[0]=t,e[1]=n,e[2]=r,e[3]=i,e}function O(e,t,n){let r=t[0],i=t[1],a=t[2],o=t[3],s=n[0],c=n[1],l=n[2],u=n[3];return D(e,o*s+r*u+i*l-a*c,o*c-r*l+i*u+a*s,o*l+r*c-i*s+a*u,o*u-r*s-i*c-a*l)}var ne=(e,t)=>D(e,-t[0],-t[1],-t[2],t[3]),re=e=>v(e)+e[3]*e[3];function k(e,t){let n=Math.sqrt(re(t));return D(e,t[0]/n,t[1]/n,t[2]/n,t[3]/n)}var A=new Float64Array(4),j=new Float64Array(4);function M(e,t,n){return O(A,t,function(e,t){let n=re(t);return D(e,-t[0]/n,-t[1]/n,-t[2]/n,t[3]/n)}(A,n)),b(e,A[0]*2,A[1]*2,A[2]*2)}function ie(e,t,n=0,r=0){if(e[n]===t[r]&&e[n+1]===t[r+1]&&e[n+2]===t[r+2]&&e[n+3]===t[r+3])return 0;let i=-e[n],a=-e[n+1],o=-e[n+2],s=e[n+3],c=t[r],l=t[r+1],u=t[r+2],d=t[r+3],f=s*c+i*d+a*u-o*l,p=s*l-i*u+a*d+o*c,m=s*u+i*l-a*c+o*d,h=s*d-i*c-a*l-o*u;return 2*Math.atan2(Math.sqrt(f*f+p*p+m*m),Math.abs(h))}function N(e,t,n){return D(j,n[0],n[1],n[2],0),O(j,j,t),k(e,D(e,t[0]+j[0]*.5,t[1]+j[1]*.5,t[2]+j[2]*.5,t[3]+j[3]*.5))}function P(e,t,n){let r=t[0],i=t[1],a=t[2],o=t[3],s=(i*n[2]-a*n[1])*2,c=(a*n[0]-r*n[2])*2,l=(r*n[1]-i*n[0])*2;return b(e,n[0]+s*o+(i*l-a*c),n[1]+c*o+(a*s-r*l),n[2]+l*o+(r*c-i*s))}var ae=new Float64Array(3);function F(e,t,n,r){return P(ae,n,r),x(e,ae,t)}function oe(e,t,n){return P(e,ne(A,t),n)}function I(e,t,n,r){return e.fill(0),e[0]=t,e[4]=n,e[8]=r,e}function se(e,t){return e[0]=0,e[1]=-t[2],e[2]=t[1],e[3]=t[2],e[4]=0,e[5]=-t[0],e[6]=-t[1],e[7]=t[0],e[8]=0,e}function ce(e,t){let n=t[1],r=t[2],i=t[5];return e[0]=t[0],e[1]=t[3],e[2]=t[6],e[3]=n,e[4]=t[4],e[5]=t[7],e[6]=r,e[7]=i,e[8]=t[8],e}function L(e,t,n){let r=t[0],i=t[1],a=t[2],o=t[3],s=t[4],c=t[5],l=t[6],u=t[7],d=t[8],f=n[0],p=n[1],m=n[2],h=n[3],g=n[4],_=n[5],v=n[6],y=n[7],b=n[8];return e[0]=r*f+i*h+a*v,e[1]=r*p+i*g+a*y,e[2]=r*m+i*_+a*b,e[3]=o*f+s*h+c*v,e[4]=o*p+s*g+c*y,e[5]=o*m+s*_+c*b,e[6]=l*f+u*h+d*v,e[7]=l*p+u*g+d*y,e[8]=l*m+u*_+d*b,e}function R(e,t,n){let r=n[0],i=n[1],a=n[2];return b(e,t[0]*r+t[1]*i+t[2]*a,t[3]*r+t[4]*i+t[5]*a,t[6]*r+t[7]*i+t[8]*a)}function z(e,t){for(let n=0;n<9;n++)e[n]+=t[n];return e}function B(e,t,n){for(let r=0;r<9;r++)e[r]=t[r]*n;return e}function le(e,t,n){for(let r=0;r<3;r++)for(let i=0;i<3;i++)e[r*3+i]=n[i]*t[r];return e}function ue(e,t,n,r,i,a,o){let s=e[0],c=e[3],l=e[4],u=e[6],d=e[7],f=e[8],p=n[0],m=n[1],h=n[2],g=t[0],_=n[3],v=n[4],y=n[5],b=t[3],x=t[4],S=n[6],C=n[7],ee=n[8],w=t[6],te=t[7],T=t[8],E=c/s,D=u/s,O=p/s,ne=_/s,re=S/s,k=l-E*E*s,A=(d-E*D*s)/k,j=(m-E*O*s)/k,M=(v-E*ne*s)/k,ie=(C-E*re*s)/k,N=f-(D*D*s+A*A*k),P=(h-D*O*s-A*j*k)/N,ae=(y-D*ne*s-A*M*k)/N,F=(ee-D*re*s-A*ie*k)/N,oe=g-(O*O*s+j*j*k+P*P*N),I=(b-O*ne*s-j*M*k-P*ae*N)/oe,se=(w-O*re*s-j*ie*k-P*F*N)/oe,ce=x-(ne*ne*s+M*M*k+ae*ae*N+I*I*oe),L=(te-ne*re*s-M*ie*k-ae*F*N-I*se*oe)/ce,R=T-(re*re*s+ie*ie*k+F*F*N+se*se*oe+L*L*ce),z=r[0],B=r[1]-E*z,le=r[2]-D*z-A*B,ue=i[0]-O*z-j*B-P*le,de=i[1]-ne*z-M*B-ae*le-I*ue,et=i[2]-re*z-ie*B-F*le-se*ue-L*de,tt=z/s,nt=B/k,rt=le/N,it=ue/oe,at=de/ce;o[2]=et/R,o[1]=at-L*o[2],o[0]=it-I*o[1]-se*o[2],a[2]=rt-P*o[0]-ae*o[1]-F*o[2],a[1]=nt-A*a[2]-j*o[0]-M*o[1]-ie*o[2],a[0]=tt-E*a[1]-D*a[2]-O*o[0]-ne*o[1]-re*o[2]}function de(e,t,n){let r=t*40,i=n??{linear:0,angular:0,broken:!1,rest:[0,0,0,1],bend:0};i.linear=Math.hypot(e[r+8],e[r+8+1],e[r+8+2]),i.angular=Math.hypot(e[r+12],e[r+12+1],e[r+12+2]),i.broken=e[r+0+3]===0&&e[r+4+3]===0;for(let t=0;t<4;t++)i.rest[t]=e[r+32+t];return i.bend=function(e,t){let n=t*40;return ie(e,e,n+36,n+32)}(e,t),i}var et=512,tt=`
struct ScanParams {
  offset: u32,  // first element of the range in data
  n: u32,       // elements in the range
  pad0: u32,
  pad1: u32,
}

@group(0) @binding(0) var<uniform> sp: ScanParams;
@group(0) @binding(1) var<storage, read_write> data: array<u32>;
@group(0) @binding(2) var<storage, read_write> sums: array<u32>;

var<workgroup> partial: array<u32, 256>;

fn load(i: u32) -> u32 {
  if (i < sp.n) { return data[sp.offset + i]; }
  return 0u;
}

@compute @workgroup_size(256)
fn scanBlocks(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_id) lid: vec3u) {
  let base = wid.x * ${et}u + lid.x * 2u;
  let a = load(base);
  let b = load(base + 1u);
  let own = a + b;
  partial[lid.x] = own;
  workgroupBarrier();
  // Hillis-Steele inclusive scan of the 256 pair sums
  for (var d = 1u; d < 256u; d *= 2u) {
    var v = 0u;
    if (lid.x >= d) { v = partial[lid.x - d]; }
    workgroupBarrier();
    partial[lid.x] += v;
    workgroupBarrier();
  }
  let exclusive = partial[lid.x] - own;
  if (base < sp.n) { data[sp.offset + base] = exclusive; }
  if (base + 1u < sp.n) { data[sp.offset + base + 1u] = exclusive + a; }
  if (lid.x == 255u) { sums[wid.x] = partial[255]; }
}

@compute @workgroup_size(256)
fn addBlocks(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_id) lid: vec3u) {
  let add = sums[wid.x];
  let base = wid.x * ${et}u + lid.x * 2u;
  if (base < sp.n) { data[sp.offset + base] += add; }
  if (base + 1u < sp.n) { data[sp.offset + base + 1u] += add; }
}
`,nt=class{levels=[];buffers=[];scanPipeline;addPipeline;constructor(e,t,n,r){let i=e.createShaderModule({label:`prefix scan`,code:tt}),a=e.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:`uniform`}},{binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:`storage`}},{binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:`storage`}}]}),o=e.createPipelineLayout({bindGroupLayouts:[a]});this.scanPipeline=e.createComputePipeline({label:`scanBlocks`,layout:o,compute:{module:i,entryPoint:`scanBlocks`}}),this.addPipeline=e.createComputePipeline({label:`addBlocks`,layout:o,compute:{module:i,entryPoint:`addBlocks`}});let s=t,c=n,l=r;for(;;){let t=Math.max(1,Math.ceil(l/et)),n=e.createBuffer({label:`scan sums ${this.levels.length}`,size:Math.max(t,4)*4,usage:GPUBufferUsage.STORAGE}),r=e.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM,mappedAtCreation:!0});new Uint32Array(r.getMappedRange()).set([c,l,0,0]),r.unmap(),this.buffers.push(n,r);let i=e.createBindGroup({layout:a,entries:[{binding:0,resource:{buffer:r}},{binding:1,resource:{buffer:s}},{binding:2,resource:{buffer:n}}]});if(this.levels.push({n:l,blocks:t,group:i}),t===1)break;s=n,c=0,l=t}}encode(e){e.setPipeline(this.scanPipeline);for(let t of this.levels)e.setBindGroup(0,t.group),e.dispatchWorkgroups(t.blocks);e.setPipeline(this.addPipeline);for(let t=this.levels.length-2;t>=0;t--)e.setBindGroup(0,this.levels[t].group),e.dispatchWorkgroups(this.levels[t].blocks)}destroy(){for(let e of this.buffers)e.destroy()}},rt=(e,t)=>`
${e}
${t}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;
@group(0) @binding(2) var<storage, read> joints: array<Joint>;
@group(0) @binding(3) var<storage, read> info: array<vec4i>;
@group(0) @binding(4) var<storage, read> contacts: array<TopoItem>;
@group(0) @binding(5) var<storage, read_write> counters: array<atomic<u32>>;
// Adjacency: degree -> start[bodies + 1] | fill[bodies] | list
@group(0) @binding(6) var<storage, read_write> adj: array<atomic<u32>>;
// Colours: stateA[bodies] | stateB[bodies] | start[65] | bodies[bodies] | hist[64 * groups + 1]
@group(0) @binding(7) var<storage, read_write> color: array<atomic<u32>>;


fn endpoints(id: u32) -> vec2i {
  if (id < params.jointCount) { return info[id].yz; }
  let ids = contacts[id - params.jointCount].ids;
  return vec2i(i32(ids.x), i32(ids.y));
}

// --- Adjacency ----------------------------------------------------------------------------

fn countEndpoints(id: u32) {
  let e = endpoints(id);
  if (dynamicBody(e.x)) { atomicAdd(&adj[e.x], 1u); }
  if (dynamicBody(e.y)) { atomicAdd(&adj[e.y], 1u); }
}

fn fillEndpoints(id: u32) {
  let e = endpoints(id);
  for (var s = 0; s < 2; s++) {
    let x = e[s];
    if (!dynamicBody(x)) { continue; }
    let slot = atomicLoad(&adj[x]) + atomicAdd(&adj[params.adjFillOffset + u32(x)], 1u);
    atomicStore(&adj[params.adjListOffset + slot], id);
  }
}

@compute @workgroup_size(64)
fn degreeJoints(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= params.jointCount || !jointActive(gid.x)) { return; }
  countEndpoints(gid.x);
}

@compute @workgroup_size(64)
fn degreeContacts(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= topoCount()) { return; }
  countEndpoints(params.jointCount + gid.x);
}

@compute @workgroup_size(64)
fn fillJoints(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= params.jointCount || !jointActive(gid.x)) { return; }
  fillEndpoints(gid.x);
}

@compute @workgroup_size(64)
fn fillContacts(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= topoCount()) { return; }
  fillEndpoints(params.jointCount + gid.x);
}

/**
 * Where constraint \`id\` goes in body b's list, independent of run-to-run order: joints first
 * by id, then contacts by the other body and topoSecondary. (Contact ids are the order the
 * narrowphase appended them in, which atomics make vary from run to run.)
 */
fn adjKey(b: u32, id: u32) -> vec2u {
  if (id < params.jointCount) { return vec2u(0u, id); }
  let e = endpoints(id);
  let other = select(e.x, e.y, e.x == i32(b));
  return vec2u(u32(other + 2), topoSecondary(id - params.jointCount));
}

fn keyLess(a: vec2u, b: vec2u) -> bool {
  return a.x < b.x || (a.x == b.x && a.y < b.y);
}

/**
 * Sort each body's list (insertion sort: a body has a few dozen constraints at most). The
 * atomic fill leaves them in a different order each run, and the primal solve sums them in
 * list order: floating point then rounds differently, and a chaotic pile of bodies amplifies
 * that into a different outcome. Sorted, the same scene steps to the same bits every time.
 */
@compute @workgroup_size(64)
fn sortAdjacency(@builtin(global_invocation_id) gid: vec3u) {
  let b = gid.x;
  if (b >= params.bodyCount) { return; }
  let lo = atomicLoad(&adj[b]);
  let hi = atomicLoad(&adj[b + 1u]);
  let list = params.adjListOffset;
  for (var i = lo + 1u; i < hi; i++) {
    let id = atomicLoad(&adj[list + i]);
    let key = adjKey(b, id);
    var j = i;
    loop {
      if (j <= lo) { break; }
      let prev = atomicLoad(&adj[list + j - 1u]);
      if (!keyLess(key, adjKey(b, prev))) { break; }
      atomicStore(&adj[list + j], prev);
      j--;
    }
    atomicStore(&adj[list + j], id);
  }
}

// --- Colouring ----------------------------------------------------------------------------

fn priority(i: u32) -> u32 {
  return hash32(i + 0x9e3779b9u);
}

fn beats(i: u32, j: u32) -> bool {
  let pi = priority(i);
  let pj = priority(j);
  return pi > pj || (pi == pj && i > j);
}

fn neighbour(b: u32, e: u32) -> i32 {
  let ends = endpoints(atomicLoad(&adj[params.adjListOffset + e]));
  let other = select(ends.x, ends.y, ends.x == i32(b));
  return select(-1, other, dynamicBody(other));
}

fn state(offset: u32, i: u32) -> u32 {
  return atomicLoad(&color[offset + i]);
}

/**
 * Smallest colour not used by b's neighbours (optionally skipping pending ones); colorCap or
 * more when every colour below the cap is taken.
 */
fn smallestFree(b: u32, src: u32, skipPending: bool) -> u32 {
  var lo = 0u;
  var hi = 0u;
  for (var e = atomicLoad(&adj[b]); e < atomicLoad(&adj[b + 1u]); e++) {
    let j = neighbour(b, e);
    if (j < 0) { continue; }
    let s = state(src, u32(j));
    if (skipPending && (s & PENDING) != 0u) { continue; }
    let col = s & 0xffu;
    if (col == NO_COLOR) { continue; }
    if (col < 32u) { lo |= 1u << col; } else { hi |= 1u << (col - 32u); }
  }
  var free = MAX_COLORS - 1u;
  if (~lo != 0u) { free = countTrailingZeros(~lo); }
  else if (~hi != 0u) { free = 32u + countTrailingZeros(~hi); }
  return free;
}

// 1. Compaction: a body whose priority beats all neighbours may drop to a smaller free colour.
@compute @workgroup_size(64)
fn colorCompact(@builtin(global_invocation_id) gid: vec3u) {
  let b = gid.x;
  if (b >= params.bodyCount) { return; }
  let dst = params.stateBOffset;
  if (!dynamicBody(i32(b))) { atomicStore(&color[dst + b], NO_COLOR); return; }
  var col = state(0u, b) & 0xffu;
  if (col != NO_COLOR) {
    var isMax = true;
    for (var e = atomicLoad(&adj[b]); e < atomicLoad(&adj[b + 1u]) && isMax; e++) {
      let j = neighbour(b, e);
      if (j >= 0 && !beats(b, u32(j))) { isMax = false; }
    }
    if (isMax) { col = min(col, smallestFree(b, 0u, false)); }
  }
  atomicStore(&color[dst + b], col);
}

// 2. Pending: no colour, or the same colour as a higher-priority neighbour.
@compute @workgroup_size(64)
fn colorMark(@builtin(global_invocation_id) gid: vec3u) {
  let b = gid.x;
  if (b >= params.bodyCount) { return; }
  let src = params.stateBOffset;
  let col = state(src, b) & 0xffu;
  if (!dynamicBody(i32(b))) { atomicStore(&color[b], NO_COLOR); return; }
  var pending = col == NO_COLOR;
  for (var e = atomicLoad(&adj[b]); e < atomicLoad(&adj[b + 1u]) && !pending; e++) {
    let j = neighbour(b, e);
    if (j >= 0 && (state(src, u32(j)) & 0xffu) == col && beats(u32(j), b)) { pending = true; }
  }
  atomicStore(&color[b], col | select(0u, PENDING, pending));
}

// 3. Jones-Plassmann round: a pending body beating all pending neighbours takes the smallest
// colour its settled neighbours leave free. Winners are never adjacent.
fn round(b: u32, src: u32, dst: u32) {
  let s = state(src, b);
  if ((s & PENDING) == 0u) { atomicStore(&color[dst + b], s); return; }
  var isMax = true;
  for (var e = atomicLoad(&adj[b]); e < atomicLoad(&adj[b + 1u]) && isMax; e++) {
    let j = neighbour(b, e);
    if (j >= 0 && (state(src, u32(j)) & PENDING) != 0u && !beats(b, u32(j))) { isMax = false; }
  }
  if (isMax) {
    // No colour left below the cap: take the last one but stay pending, so the clash is
    // counted and the host grows the cap (committing it hid clashes between neighbours)
    let free = smallestFree(b, src, true);
    atomicStore(&color[dst + b], select(free, (params.colorCap - 1u) | PENDING, free >= params.colorCap));
  } else { atomicStore(&color[dst + b], s); }
}

@compute @workgroup_size(64)
fn colorRoundAB(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= params.bodyCount) { return; }
  round(gid.x, 0u, params.stateBOffset);
}

@compute @workgroup_size(64)
fn colorRoundBA(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= params.bodyCount) { return; }
  round(gid.x, params.stateBOffset, 0u);
}

// 4-6. Bucket bodies by colour, keeping each colour's bodies in (chunked) index order so a
// colour's primal pass reads memory coherently (measured 4-21% faster than an atomic scatter).
// Each workgroup of COLOR_WG bodies counts its bodies per colour; a prefix scan over the
// colour-major (colour, workgroup) counts turns them into slot offsets and colour starts; then
// each workgroup writes its bodies contiguously.

var<workgroup> hist: array<atomic<u32>, 64>;
var<workgroup> chunkColors: array<u32, 256>;

// 4. Per-workgroup colour histogram; each body's rank within it goes to stateB. Bodies still
// pending keep a clashing colour (counted). Dispatched over the whole capacity so every
// histogram entry is rewritten each step.
@compute @workgroup_size(256)
fn colorCount(@builtin(global_invocation_id) gid: vec3u, @builtin(local_invocation_id) lid: vec3u, @builtin(workgroup_id) wid: vec3u) {
  if (lid.x < MAX_COLORS) { atomicStore(&hist[lid.x], 0u); }
  let b = gid.x;
  var col = NO_COLOR;
  if (b < params.bodyCount && dynamicBody(i32(b))) {
    let s = state(0u, b);
    col = s & 0xffu;
    if ((s & PENDING) != 0u) { atomicAdd(&counters[C_CLASHES], 1u); }
    if (col == NO_COLOR) { col = params.colorCap - 1u; }
    atomicStore(&color[b], col);
    atomicMax(&counters[C_NUM_COLORS], col + 1u);
  }
  chunkColors[lid.x] = col;
  workgroupBarrier();
  if (col != NO_COLOR) {
    // Stable rank: same-colour bodies earlier in this chunk (keeps index order in the bucket)
    var rank = 0u;
    for (var j = 0u; j < lid.x; j++) { rank += select(0u, 1u, chunkColors[j] == col); }
    atomicStore(&color[params.stateBOffset + b], rank);
    atomicAdd(&hist[col], 1u);
  }
  workgroupBarrier();
  if (lid.x < MAX_COLORS) {
    atomicStore(&color[params.colorHistOffset + lid.x * params.colorGroups + wid.x], atomicLoad(&hist[lid.x]));
  }
  // The entry after the last one becomes the total once scanned
  if (gid.x == 0u) { atomicStore(&color[params.colorHistOffset + MAX_COLORS * params.colorGroups], 0u); }
}

// 5. After the histogram scan: colour c starts at its first workgroup's offset.
@compute @workgroup_size(64)
fn colorStarts(@builtin(local_invocation_id) lid: vec3u) {
  let c = lid.x;
  atomicStore(&color[params.colorStartOffset + c], atomicLoad(&color[params.colorHistOffset + c * params.colorGroups]));
  if (c == 0u) {
    atomicStore(&color[params.colorStartOffset + MAX_COLORS], atomicLoad(&color[params.colorHistOffset + MAX_COLORS * params.colorGroups]));
  }
}

// 6. Scatter: workgroup offset for the body's colour plus its rank within the workgroup.
@compute @workgroup_size(256)
fn colorScatter(@builtin(global_invocation_id) gid: vec3u, @builtin(workgroup_id) wid: vec3u) {
  let b = gid.x;
  if (b >= params.bodyCount || !dynamicBody(i32(b))) { return; }
  let col = state(0u, b) & 0xffu;
  let slot = atomicLoad(&color[params.colorHistOffset + col * params.colorGroups + wid.x]) + state(params.stateBOffset, b);
  atomicStore(&color[params.colorBodiesOffset + slot], b);
}
`;rt(t,`
alias TopoItem = Contact;

fn topoCount() -> u32 {
  return min(atomicLoad(&counters[C_CONTACTS]), params.contactCapacity);
}

/** Tells apart a body pair's contacts (up to two per pair in 2D): the contact's feature key. */
fn topoSecondary(i: u32) -> u32 {
  return contacts[i].ids.z;
}

fn dynamicBody(i: i32) -> bool {
  return i >= 0 && bodies[i].shape.z > 0.0;
}

/** A joint takes part unless it was disabled (fracture, released drag). */
fn jointActive(j: u32) -> bool {
  let s = joints[j].stiff;
  return info[j].x != T_NONE && (s.x != 0.0 || s.y != 0.0 || s.z != 0.0);
}
`);var it=1e10,at=.01,ot=1e-5,st=class{solver;forces=[];positionLin;positionAng=f();initialLin=d();initialAng=f();inertialLin=d();inertialAng=f();velocityLin;velocityAng=d();prevVelocityLin;size;mass;moment;friction;radius;constructor(e,t,n,r,i,a=[0,0,0]){this.solver=e,this.size=d(t[0],t[1],t[2]),this.friction=r,this.positionLin=d(i[0],i[1],i[2]),this.velocityLin=d(a[0],a[1],a[2]),this.prevVelocityLin=d(a[0],a[1],a[2]);let[o,s,c]=this.size;this.mass=o*s*c*n,this.moment=d((s*s+c*c)/12*this.mass,(o*o+c*c)/12*this.mass,(o*o+s*s)/12*this.mass),this.radius=y([o*.5,s*.5,c*.5]),e.bodies.push(this)}constrainedTo(e){for(let t of this.forces)if(t.bodyA===this&&t.bodyB===e||t.bodyA===e&&t.bodyB===this)return!0;return!1}},ct=class{solver;bodyA;bodyB;constructor(e,t,n){this.solver=e,this.bodyA=t,this.bodyB=n,e.forces.push(this),t?.forces.push(this),n.forces.push(this)}destroy(){let e=this.solver.forces,t=e.indexOf(this);t>=0&&e.splice(t,1),this.unlinkFromBodies()}unlinkFromBodies(){for(let e of[this.bodyA,this.bodyB]){if(!e)continue;let t=e.forces.indexOf(this);t>=0&&e.forces.splice(t,1)}}},lt=f(),ut=f(),V=p(),dt=p(),en=p(),tn=p(),nn=p(),rn=p(),H=p(),an=p(),on=p(),U=d(),W=d(),G=d(),sn=d(),cn=d();function ln(e,t,n){return I(e,-n[t],-n[t],-n[t]),e[t]+=n[0],e[3+t]+=n[1],e[6+t]+=n[2],e}var un=(e,t,n)=>b(e,h(t[0],n),h(t[1],n),h(t[2],n)),dn=class extends ct{rA;rB;C0Lin=d();C0Ang=d();penaltyLin=d();penaltyAng=d();lambdaLin=d();lambdaAng=d();stiffnessLin;stiffnessAng;fracture;torqueArm;broken=!1;fractureLinear=!1;rest=null;yield=1/0;restStart=null;breakBend=1/0;constructor(e,t,n,r,i,a=1/0,o=0,s=1/0){super(e,t,n),this.rA=d(r[0],r[1],r[2]),this.rB=d(i[0],i[1],i[2]),this.stiffnessLin=a,this.stiffnessAng=o,this.fracture=s;let c=t?t.size:[0,0,0];this.torqueArm=v([c[0]+n.size[0],c[1]+n.size[1],c[2]+n.size[2]])}evaluateLin(e){let{bodyA:t,bodyB:n}=this;return t?F(sn,t.positionLin,t.positionAng,this.rA):sn.set(this.rA),S(e,sn,F(cn,n.positionLin,n.positionAng,this.rB))}evaluateAng(e){let t=this.bodyA?this.bodyA.positionAng:lt,n=this.bodyB.positionAng,r=this.rest?O(ut,t,this.rest):t;return M(e,r,n),r[0]*n[0]+r[1]*n[1]+r[2]*n[2]+r[3]*n[3]<0&&w(e,e),C(e,e,this.torqueArm)}holdCurrentRotation(){k(ut,O(ut,ne(ut,this.bodyA?this.bodyA.positionAng:lt),this.bodyB.positionAng)),(this.rest??=f()).set(ut)}get bend(){return this.restStart?ie(this.restStart,this.rest??lt):0}initialize(){let{solver:e}=this;this.evaluateLin(this.C0Lin),this.evaluateAng(this.C0Ang);for(let t=0;t<3;t++)this.lambdaLin[t]=this.lambdaLin[t]*e.alpha*e.gamma,this.lambdaAng[t]=this.lambdaAng[t]*e.alpha*e.gamma,this.penaltyLin[t]=g(this.penaltyLin[t]*e.gamma,1,it),this.penaltyAng[t]=g(this.penaltyAng[t]*e.gamma,1,it);return un(this.penaltyLin,this.penaltyLin,this.stiffnessLin),un(this.penaltyAng,this.penaltyAng,this.stiffnessAng),!this.broken}updatePrimal(e,t,n){let r=e===this.bodyA;if(v(this.penaltyLin)>0){I(V,this.penaltyLin[0],this.penaltyLin[1],this.penaltyLin[2]),this.evaluateLin(U),this.stiffnessLin===1/0&&T(U,U,this.C0Lin,-t),R(W,V,U),T(W,W,this.lambdaLin,1);let e=r?1:-1;I(dt,e,e,e),r?se(en,w(G,P(G,this.bodyA.positionAng,this.rA))):se(en,P(G,this.bodyB.positionAng,this.rB)),ce(tn,dt),ce(nn,en),L(rn,nn,V),z(n.lhsLin,L(H,L(H,tn,V),dt)),z(n.lhsAng,L(H,rn,en)),z(n.lhsCross,L(H,rn,dt)),r?P(G,this.bodyA.positionAng,this.rA):w(G,P(G,this.bodyB.positionAng,this.rB)),B(an,ln(on,0,G),W[0]),z(an,B(on,ln(on,1,G),W[1])),z(an,B(on,ln(on,2,G),W[2])),z(n.lhsAng,function(e,t){return I(e,Math.sqrt(t[0]*t[0]+t[3]*t[3]+t[6]*t[6]),Math.sqrt(t[1]*t[1]+t[4]*t[4]+t[7]*t[7]),Math.sqrt(t[2]*t[2]+t[5]*t[5]+t[8]*t[8]))}(H,an)),T(n.rhsLin,n.rhsLin,R(G,tn,W),1),T(n.rhsAng,n.rhsAng,R(G,nn,W),1)}if(v(this.penaltyAng)>0){I(V,this.penaltyAng[0],this.penaltyAng[1],this.penaltyAng[2]),this.evaluateAng(U),this.stiffnessAng===1/0&&T(U,U,this.C0Ang,-t),R(W,V,U),T(W,W,this.lambdaAng,1);let e=(r?1:-1)*this.torqueArm;I(en,e,e,e),ce(nn,en),z(n.lhsAng,L(H,L(H,nn,V),en)),T(n.rhsAng,n.rhsAng,R(G,nn,W),1)}}updateDual(e){let{solver:t}=this;v(this.penaltyLin)>0&&(I(V,this.penaltyLin[0],this.penaltyLin[1],this.penaltyLin[2]),this.evaluateLin(U),this.stiffnessLin===1/0&&(T(U,U,this.C0Lin,-e),R(W,V,U),T(this.lambdaLin,W,this.lambdaLin,1)),T(this.penaltyLin,this.penaltyLin,te(G,U),t.betaLin),un(this.penaltyLin,this.penaltyLin,h(this.stiffnessLin,it)));let n=!1;if(v(this.penaltyAng)>0){if(I(V,this.penaltyAng[0],this.penaltyAng[1],this.penaltyAng[2]),this.evaluateAng(U),this.stiffnessAng===1/0){T(U,U,this.C0Ang,-e),R(W,V,U),T(this.lambdaAng,W,this.lambdaAng,1);let t=v(this.lambdaAng);t>this.yield*this.yield&&t<=this.fracture*this.fracture&&(this.restStart??=this.rest?Float64Array.from(this.rest):f(),this.holdCurrentRotation(),this.C0Ang.fill(0),C(this.lambdaAng,this.lambdaAng,this.yield/Math.sqrt(t)),n=!0)}n||(T(this.penaltyAng,this.penaltyAng,te(G,U),t.betaAng),un(this.penaltyAng,this.penaltyAng,h(this.stiffnessAng,it)))}(v(this.lambdaAng)>this.fracture*this.fracture||this.fractureLinear&&v(this.lambdaLin)>this.fracture*this.fracture||n&&this.bend>this.breakBend)&&(this.penaltyLin.fill(0),this.penaltyAng.fill(0),this.lambdaLin.fill(0),this.lambdaAng.fill(0),this.broken=!0)}},er=class extends ct{rA;rB;rest;stiffness;constructor(e,t,n,r,i,a,o=-1){super(e,t,n),this.rA=d(r[0],r[1],r[2]),this.rB=d(i[0],i[1],i[2]),this.stiffness=a,this.rest=o,this.rest<0&&(F(sn,t.positionLin,t.positionAng,this.rA),F(cn,n.positionLin,n.positionAng,this.rB),this.rest=y(S(U,sn,cn)))}initialize(){return!0}updatePrimal(e,t,n){let r=this.bodyA,i=this.bodyB;F(sn,r.positionLin,r.positionAng,this.rA),F(cn,i.positionLin,i.positionAng,this.rB);let a=S(U,sn,cn),o=y(a);if(o<=1e-6)return;let s=ee(W,a,o),c=o-this.rest,l=this.stiffness*c,u=sn,d=cn;e===r?(P(G,r.positionAng,this.rA),u.set(s),E(d,G,s)):(P(G,i.positionAng,this.rB),w(u,s),w(d,E(d,G,s))),z(n.lhsLin,B(H,le(H,u,u),this.stiffness)),z(n.lhsAng,B(H,le(H,d,d),this.stiffness)),z(n.lhsCross,B(H,le(H,d,u),this.stiffness)),T(n.rhsLin,n.rhsLin,C(G,u,l),1),T(n.rhsAng,n.rhsAng,C(G,d,l),1)}updateDual(){}},tr=class extends ct{initialize(){return!0}updatePrimal(){}updateDual(){}},nr=8,rr=16,ir=1e-6,ar=1e-5,or=1e-6,sr=0,cr=1,lr=2;function ur(e){let t=e.positionAng;return{center:e.positionLin,half:C(d(),e.size,.5),axis:[P(d(),t,[1,0,0]),P(d(),t,[0,1,0]),P(d(),t,[0,0,1])]}}var dr=(e,t)=>Math.abs(_(e,t));function ei(e,t){let n=_(t,e.axis[0])>=0?1:-1,r=_(t,e.axis[1])>=0?1:-1,i=_(t,e.axis[2])>=0?1:-1,a=T(d(),e.center,e.axis[0],e.half[0]*n);return T(a,a,e.axis[1],e.half[1]*r),T(a,a,e.axis[2],e.half[2]*i)}function ti(e,t){return t===0?{u:e.axis[1],v:e.axis[2],extentU:e.half[1],extentV:e.half[2]}:t===1?{u:e.axis[0],v:e.axis[2],extentU:e.half[0],extentV:e.half[2]}:{u:e.axis[0],v:e.axis[1],extentU:e.half[0],extentV:e.half[1]}}function ni(e,t,n){let r=[];if(e.length===0)return r;let i=e[e.length-1],a=_(t,i)-n;for(let o of e){let e=_(t,o)-n,s=a<=ar,c=e<=ar;if(s!==c){let t=0,n=a-e;Math.abs(n)>ir&&(t=g(a/n,0,1)),r.length<rr&&r.push(T(d(),i,S(d(),o,i),t))}c&&r.length<rr&&r.push(o),i=o,a=e}return r}var ri=class{contacts=[];midpoints=[];bodyA;bodyB;constructor(e,t){this.bodyA=e,this.bodyB=t}add(e,t,n){let r=C(d(),x(d(),e,t),.5);for(let e of this.midpoints)if(v(S(d(),r,e))<or)return;if(this.contacts.length>=nr)return;let{bodyA:i,bodyB:a}=this;this.contacts.push({feature:n,rA:oe(d(),i.positionAng,S(d(),e,i.positionLin)),rB:oe(d(),a.positionAng,S(d(),t,a.positionLin))}),this.midpoints.push(r)}};function ii(e,t,n,r,i,a,o,s){let c=v(r);if(c<ir)return!0;let l=1/Math.sqrt(c),u=C(d(),r,l);_(u,n)<0&&w(u,u);let f=Math.abs(_(n,u))-(e.half[0]*dr(u,e.axis[0])+e.half[1]*dr(u,e.axis[1])+e.half[2]*dr(u,e.axis[2])+(t.half[0]*dr(u,t.axis[0])+t.half[1]*dr(u,t.axis[1])+t.half[2]*dr(u,t.axis[2])));return f>0?!1:((!s.valid||f>s.separation)&&(s.valid=!0,s.type=i,s.indexA=a,s.indexB=o,s.separation=f,s.normalAB=u),!0)}function ai(e,t,n){let r=(t+1)%3,i=(t+2)%3,a=_(n,e.axis[r])>=0?1:-1,o=_(n,e.axis[i])>=0?1:-1,s=T(d(),e.center,e.axis[r],e.half[r]*a);T(s,s,e.axis[i],e.half[i]*o);let c=C(d(),e.axis[t],e.half[t]);return[S(d(),s,c),x(d(),s,c)]}function oi(e,t,n,r,i,a,o){let s=i?n:r,c=i?r:n,l=function(e,t,n){let r=_(n,e.axis[t])>=0?1:-1,i=C(d(),e.axis[t],r);return{normal:i,center:T(d(),e.center,i,e.half[t]),...ti(e,t)}}(s,a,i?o:w(d(),o)),u=function(e,t){let n=0,r=-34028234663852886e22;for(let i=0;i<3;i++){let a=dr(e.axis[i],t);a>r&&(r=a,n=i)}return n}(c,l.normal),f=function(e,t,n){let r=_(e.axis[t],n)>0?-1:1,i=C(d(),e.axis[t],r),a=T(d(),e.center,i,e.half[t]),{u:o,v:s,extentU:c,extentV:l}=ti(e,t),u=(e,t)=>{let n=T(d(),a,o,e*c);return T(n,n,s,t*l)};return[u(1,1),u(-1,1),u(-1,-1),u(1,-1)]}(c,u,l.normal),p=[[l.u,l.extentU],[w(d(),l.u),l.extentU],[l.v,l.extentV],[w(d(),l.v),l.extentV]];for(let[e,t]of p)if(!(f=ni(f,e,_(e,l.center)+t)).length)return[];let m=new ri(e,t),h=(i?sr:cr)<<24|(a&255)<<16|(u&255)<<8;for(let e=0;e<f.length&&m.contacts.length<nr;e++){let t=f[e],n=_(S(d(),t,l.center),l.normal);if(n>ar)continue;let r=T(d(),t,l.normal,-n),a=i?r:t,o=i?t:r;m.add(a,o,h|e&255)}return m.contacts.length||m.add(ei(n,o),ei(r,w(d(),o)),h),m.contacts}var si=d(),ci=d(),li=d(),ui=d(),di=d(),ea=d(),ta=p(),na=p(),ra=p(),ia=p(),aa=p(),oa=p(),sa=p(),ca=p(),K=d(),q=d(),la=d(),ua=d(),da=d(),eo=d(),to=0,no=0;function ro(e,t,n){for(let r=0;r<3;r++)ua[0]=n[r*3],ua[1]=n[r*3+1],ua[2]=n[r*3+2],E(ua,t,ua),e[r*3]=ua[0],e[r*3+1]=ua[1],e[r*3+2]=ua[2];return e}var io=class extends ct{contacts=[];basis=p();friction=0;constructor(e,t,n){super(e,t,n)}get numContacts(){return this.contacts.length}initialize(){let e=this.bodyA,t=this.bodyB,{solver:n}=this;this.friction=Math.sqrt(e.friction*t.friction);let r=this.contacts;this.contacts=function(e,t,n){let r=ur(e),i=ur(t),a=S(d(),i.center,r.center),o={type:sr,indexA:0,indexB:0,separation:-34028234663852886e22,normalAB:d(),valid:!1},s={type:lr,indexA:0,indexB:0,separation:-34028234663852886e22,normalAB:d(),valid:!1};for(let e=0;e<3;e++)if(!ii(r,i,a,r.axis[e],sr,e,-1,o))return[];for(let e=0;e<3;e++)if(!ii(r,i,a,i.axis[e],cr,-1,e,o))return[];let c=d();for(let e=0;e<3;e++)for(let t=0;t<3;t++)if(E(c,r.axis[e],i.axis[t]),!ii(r,i,a,c,lr,e,t,s))return[];if(!o.valid)return[];let l=o;return s.valid&&.95*s.separation>o.separation+.01&&(l=s),function(e,t){let n=Math.abs(t[0])>Math.abs(t[2])?d(-t[1],t[0],0):d(0,-t[2],t[1]);ee(n,n,y(n));let r=E(d(),t,n);return e[0]=t[0],e[1]=t[1],e[2]=t[2],e.set(n,3),e.set(r,6),e}(n,w(d(),l.normalAB)),l.type===lr?function(e,t,n,r,i,a,o){let[s,c]=ai(n,i,o),[l,u]=ai(r,a,w(d(),o)),[f,p]=function(e,t,n,r){let i=S(d(),t,e),a=S(d(),r,n),o=S(d(),e,n),s=_(i,i),c=_(a,a),l=_(a,o),u=0,f=0;if(s<=ir&&c<=ir)return[e,n];if(s<=ir)f=g(l/c,0,1);else{let e=_(i,o);if(c<=ir)u=g(-e/s,0,1);else{let t=_(i,a),n=s*c-t*t;Math.abs(n)>ir&&(u=g((t*l-e*c)/n,0,1)),(f=(t*u+l)/c)<0?(f=0,u=g(-e/s,0,1)):f>1&&(f=1,u=g((t-e)/s,0,1))}}return[T(d(),e,i,u),T(d(),n,a,f)]}(s,c,l,u),m=new ri(e,t),h=lr<<24|(i&255)<<8|a&255;return m.add(f,p,h),m.contacts.length||m.add(ei(n,o),ei(r,w(d(),o)),h),m.contacts}(e,t,r,i,l.indexA,l.indexB,l.normalAB):l.type===sr?oi(e,t,r,i,!0,l.indexA,l.normalAB):oi(e,t,r,i,!1,l.indexB,l.normalAB)}(e,t,this.basis).map(e=>{let t=r.find(t=>t.feature===e.feature);return t?{feature:e.feature,rA:t.stick?t.rA:e.rA,rB:t.stick?t.rB:e.rB,C0:d(),penalty:t.penalty.slice(),lambda:t.lambda.slice(),stick:t.stick}:{feature:e.feature,rA:e.rA,rB:e.rB,C0:d(),penalty:d(),lambda:d(),stick:!1}});for(let r of this.contacts){F(da,e.positionLin,e.positionAng,r.rA),F(eo,t.positionLin,t.positionAng,r.rB),R(r.C0,this.basis,S(la,da,eo)),r.C0[0]+=at;for(let e=0;e<3;e++)r.lambda[e]=r.lambda[e]*n.alpha*n.gamma,r.penalty[e]=g(r.penalty[e]*n.gamma,1,it)}return this.contacts.length>0}evaluate(e,t){let n=this.bodyA,r=this.bodyB,i=this.basis;P(di,n.positionAng,e.rA),P(ea,r.positionAng,e.rB),function(e,t){for(let n=0;n<9;n++)e[n]=-t[n];return e}(ta,i),ro(na,di,i),ro(ra,ea,ta),I(ia,e.penalty[0],e.penalty[1],e.penalty[2]),C(K,e.C0,1-t),T(K,K,R(la,i,si),1),T(K,K,R(la,ta,li),1),T(K,K,R(la,na,ci),1),T(K,K,R(la,ra,ui),1),R(q,ia,K),T(q,q,e.lambda,1),q[0]=h(q[0],0),no=Math.abs(q[0])*this.friction,(to=Math.sqrt(q[1]*q[1]+q[2]*q[2]))>no&&to>0&&(q[1]*=no/to,q[2]*=no/to)}computeDisplacements(){let e=this.bodyA,t=this.bodyB;S(si,e.positionLin,e.initialLin),M(ci,e.positionAng,e.initialAng),S(li,t.positionLin,t.initialLin),M(ui,t.positionAng,t.initialAng)}updatePrimal(e,t,n){this.computeDisplacements();let r=e===this.bodyA;for(let e of this.contacts){this.evaluate(e,t);let i=r?this.basis:ta,a=r?na:ra;ce(aa,i),ce(oa,a),L(sa,oa,ia),z(n.lhsLin,L(ca,L(ca,aa,ia),i)),z(n.lhsAng,L(ca,sa,a)),z(n.lhsCross,L(ca,sa,i)),T(n.rhsLin,n.rhsLin,R(la,aa,q),1),T(n.rhsAng,n.rhsAng,R(la,oa,q),1)}}updateDual(e){let{solver:t}=this;this.computeDisplacements();for(let n of this.contacts)this.evaluate(n,e),n.lambda.set(q),q[0]<0&&(n.penalty[0]=h(n.penalty[0]+t.betaLin*Math.abs(K[0]),it)),to<=no&&(n.penalty[1]=h(n.penalty[1]+t.betaLin*Math.abs(K[1]),it),n.penalty[2]=h(n.penalty[2]+t.betaLin*Math.abs(K[2]),it),n.stick=Math.sqrt(K[1]*K[1]+K[2]*K[2])<ot)}},ao=()=>({dt:1/60,gravity:-10,iterations:10,betaLin:1e4,betaAng:100,alpha:.99,gamma:.999}),oo=class{dt=1/60;gravity=-10;iterations=10;alpha=.99;betaLin=1e4;betaAng=100;gamma=.999;bodies=[];forces=[];constructor(){this.defaultParams()}defaultParams(){Object.assign(this,ao())}clear(){this.forces=[],this.bodies=[]}pick(e,t){let n=null,r=d(),i=d();for(let a=this.bodies.length-1;a>=0;a--){let o=this.bodies[a];if(o.mass<=0)continue;oe(r,o.positionAng,S(r,e,o.positionLin)),oe(i,o.positionAng,t);let s=0,c=1/0,l=!0;for(let e=0;e<3&&l;e++){let t=o.size[e]*.5;if(Math.abs(i[e])<1e-6){(r[e]<-t||r[e]>t)&&(l=!1);continue}let n=1/i[e],a=(-t-r[e])*n,u=(t-r[e])*n;a>u&&([a,u]=[u,a]),s=Math.max(s,a),c=Math.min(c,u),s>c&&(l=!1)}if(!l)continue;let u=s>=0?s:c;u<0||(!n||u<n.t)&&(n={body:o,local:T(d(),r,i,u),t:u})}return n}sys={lhsLin:p(),lhsAng:p(),lhsCross:p(),rhsLin:d(),rhsAng:d()};dxLin=d();dxAng=d();dp=d();accel=d();step(){let{dt:e,gravity:t,bodies:n,sys:r,dp:i}=this;for(let e=n.length-1;e>=0;e--){let t=n[e];for(let r=e-1;r>=0;r--){let e=n[r];S(i,t.positionLin,e.positionLin);let a=t.radius+e.radius;_(i,i)<=a*a&&!t.constrainedTo(e)&&new io(this,t,e)}}let a=[];for(let e of this.forces)e.initialize()?a.push(e):e.unlinkFromBodies();this.forces=a;for(let r=n.length-1;r>=0;r--){let i=n[r];T(i.inertialLin,i.positionLin,i.velocityLin,e),i.mass>0&&(i.inertialLin[2]+=e*e*t),N(i.inertialAng,i.positionAng,co(i.velocityAng,e)),ee(this.accel,S(this.accel,i.velocityLin,i.prevVelocityLin),e);let a=g(this.accel[2]*m(t)/Math.abs(t),0,1);Number.isFinite(a)||(a=0),i.initialLin.set(i.positionLin),i.initialAng.set(i.positionAng),i.mass>0&&(T(i.positionLin,i.positionLin,i.velocityLin,e),i.positionLin[2]+=t*(a*e*e),N(i.positionAng,i.positionAng,co(i.velocityAng,e)))}for(let t=0;t<this.iterations;t++){for(let t=n.length-1;t>=0;t--){let a=n[t];if(a.mass<=0)continue;let o=a.mass,s=a.moment;I(r.lhsLin,o/(e*e),o/(e*e),o/(e*e)),I(r.lhsAng,s[0]/(e*e),s[1]/(e*e),s[2]/(e*e)),r.lhsCross.fill(0),R(r.rhsLin,r.lhsLin,S(i,a.positionLin,a.inertialLin)),R(r.rhsAng,r.lhsAng,M(i,a.positionAng,a.inertialAng));let c=a.forces;for(let e=c.length-1;e>=0;e--)c[e].updatePrimal(a,this.alpha,r);ue(r.lhsLin,r.lhsAng,r.lhsCross,w(r.rhsLin,r.rhsLin),w(r.rhsAng,r.rhsAng),this.dxLin,this.dxAng),T(a.positionLin,a.positionLin,this.dxLin,1),N(a.positionAng,a.positionAng,this.dxAng)}for(let e of this.forces)e.updateDual(this.alpha)}for(let t of n)t.prevVelocityLin.set(t.velocityLin),t.mass>0&&(ee(t.velocityLin,S(t.velocityLin,t.positionLin,t.initialLin),e),ee(t.velocityAng,M(t.velocityAng,t.positionAng,t.initialAng),e))}},so=d(),co=(e,t)=>C(so,e,t),J=(e,t)=>[e[0]-t[0],e[1]-t[1],e[2]-t[2]],Y=(e,t)=>e[0]*t[0]+e[1]*t[1]+e[2]*t[2],lo=(e,t)=>[e[1]*t[2]-e[2]*t[1],e[2]*t[0]-e[0]*t[2],e[0]*t[1]-e[1]*t[0]],X=e=>Math.sqrt(Y(e,e));function uo(e){let t=0;for(let n=0;n<e.length;n++)t=Math.max(t,Math.abs(e[n]));let n=Math.max(t,1e-9)*1e-6,r=new Set,i=[];for(let t=0;t+2<e.length;t+=3){let a=[e[t],e[t+1],e[t+2]],o=a.map(e=>Math.round(e/n)).join(`,`);r.has(o)||(r.add(o),i.push(a))}if(i.length<4)return null;let a=Math.max(t,1e-9)*1e-10,o=0;for(let e=1;e<i.length;e++)i[e][0]<i[o][0]&&(o=e);let s=-1,c=0;for(let e=0;e<i.length;e++){let t=X(J(i[e],i[o]));t>c&&(c=t,s=e)}if(s<0||c<a)return null;let l=-1;c=0;let u=J(i[s],i[o]);for(let e=0;e<i.length;e++){let t=X(lo(u,J(i[e],i[o])));t>c&&(c=t,l=e)}if(l<0||c<a*X(u))return null;let d=lo(u,J(i[l],i[o])),f=-1;c=0;for(let e=0;e<i.length;e++){let t=Math.abs(Y(d,J(i[e],i[o])));t>c&&(c=t,f=e)}if(f<0||c<a*X(d))return null;let p=[],m=(e,t,n)=>{let r=lo(J(i[t],i[e]),J(i[n],i[e])),a=X(r)||1,o=[r[0]/a,r[1]/a,r[2]/a];return{v:[e,t,n],n:o,d:Y(o,i[e])}},h=Y(d,J(i[f],i[o]))>0?[o,l,s]:[o,s,l];p.push(m(h[0],h[1],h[2])),p.push(m(h[0],f,h[1])),p.push(m(h[1],f,h[2])),p.push(m(h[2],f,h[0]));let g=new Set([o,s,l,f]),_=i.map((e,t)=>t).filter(e=>!g.has(e)),v=[o,s,l,f].reduce((e,t)=>[e[0]+i[t][0]/4,e[1]+i[t][1]/4,e[2]+i[t][2]/4],[0,0,0]);_.sort((e,t)=>X(J(i[t],v))-X(J(i[e],v)));for(let e of _){let t=p.filter(t=>Y(t.n,i[e])-t.d>a);if(!t.length)continue;let n=new Map;for(let e of p)for(let t=0;t<3;t++)n.set(`${e.v[t]},${e.v[(t+1)%3]}`,e);let r=new Set(t),o=[...t];for(;o.length;){let t=o.pop();for(let s=0;s<3;s++){let c=n.get(`${t.v[(s+1)%3]},${t.v[s]}`);c&&!r.has(c)&&Y(c.n,i[e])-c.d>-a&&(r.add(c),o.push(c))}}let s=[...r],c=new Set;for(let e of s)for(let t=0;t<3;t++)c.add(`${e.v[t]},${e.v[(t+1)%3]}`);let l=[];for(let e of s)for(let t=0;t<3;t++){let n=e.v[t],r=e.v[(t+1)%3];c.has(`${r},${n}`)||l.push([n,r])}for(let e of s)p.splice(p.indexOf(e),1);for(let[t,n]of l)p.push(m(t,n,e))}return function(e,t){let n=[];for(let t=0;t+2<e.length;t+=3)n.push([e[t],e[t+1],e[t+2]]);let r=0;for(let e of n)r=Math.max(r,Math.abs(e[0]),Math.abs(e[1]),Math.abs(e[2]));let i=Math.max(r,1e-9)*1e-5,a=[];for(let e=0;e+2<t.length;e+=3){let r=[t[e],t[e+1],t[e+2]],i=lo(J(n[r[1]],n[r[0]]),J(n[r[2]],n[r[0]])),o=X(i);if(!(o>0))continue;let s=[i[0]/o,i[1]/o,i[2]/o];a.push({v:r,n:s,d:Y(s,n[r[0]])})}let o=new Map;a.forEach((e,t)=>{for(let n=0;n<3;n++)o.set(`${e.v[n]},${e.v[(n+1)%3]}`,t)});let s=Array(a.length).fill(-1),c=[];a.forEach((e,t)=>{if(s[t]>=0)return;let r=[t];s[t]=c.length;for(let t=0;t<r.length;t++){let l=a[r[t]];for(let t=0;t<3;t++){let u=o.get(`${l.v[(t+1)%3]},${l.v[t]}`);if(u===void 0||s[u]>=0)continue;let d=a[u];Y(e.n,d.n)>.99999&&d.v.every(t=>Math.abs(Y(e.n,n[t])-e.d)<=i)&&(s[u]=c.length,r.push(u))}}c.push(r)});let l=[];for(let e of c){let t=new Set;for(let n of e)for(let e=0;e<3;e++)t.add(`${a[n].v[e]},${a[n].v[(e+1)%3]}`);let r=new Map;for(let n of e)for(let e=0;e<3;e++){let i=a[n].v[e],o=a[n].v[(e+1)%3];if(!t.has(`${o},${i}`)){if(r.has(i))return null;r.set(i,o)}}let i=[0,0,0];for(let t of e){let e=a[t],r=lo(J(n[e.v[1]],n[e.v[0]]),J(n[e.v[2]],n[e.v[0]]));i[0]+=r[0],i[1]+=r[1],i[2]+=r[2]}let o=X(i)||1,s=r.keys().next().value,c=[s];for(let e=r.get(s);e!==s&&c.length<=r.size;e=r.get(e))c.push(e);if(c.length!==r.size)return null;l.push({n:[i[0]/o,i[1]/o,i[2]/o],verts:c})}let u=new Map,d=[];for(let e of l)for(let t of e.verts)u.has(t)||(u.set(t,d.length),d.push(n[t]));for(let e of l)e.verts=e.verts.map(e=>u.get(e));let f=new Set,p=0;for(let e of l)e.verts.forEach((t,n)=>{f.add(`${t},${e.verts[(n+1)%e.verts.length]}`),p++});if(f.size!==p||![...f].every(e=>{let[t,n]=e.split(`,`);return f.has(`${n},${t}`)})||d.length-f.size/2+l.length!==2)return null;let m=0,h=[0,0,0],g=[0,0,0,0,0,0];for(let e of l){let t=d[e.verts[0]];for(let n=1;n+1<e.verts.length;n++){let r=d[e.verts[n]],i=d[e.verts[n+1]],a=Y(t,lo(r,i));m+=a/6;for(let e=0;e<3;e++)h[e]+=a/24*(t[e]+r[e]+i[e]);let o=(e,n)=>a/120*(t[e]*t[n]+r[e]*r[n]+i[e]*i[n]+(t[e]+r[e]+i[e])*(t[n]+r[n]+i[n]));g[0]+=o(0,0),g[1]+=o(1,1),g[2]+=o(2,2),g[3]+=o(0,1),g[4]+=o(0,2),g[5]+=o(1,2)}}if(!(m>0))return null;for(let e=0;e<3;e++)h[e]/=m;g[0]-=m*h[0]*h[0],g[1]-=m*h[1]*h[1],g[2]-=m*h[2]*h[2],g[3]-=m*h[0]*h[1],g[4]-=m*h[0]*h[2],g[5]-=m*h[1]*h[2];let _=g[0]+g[1]+g[2],{values:v,vectors:y}=function(e){let t=e.map(e=>[...e]),n=[[1,0,0],[0,1,0],[0,0,1]];for(let e=0;e<50&&!(t[0][1]**2+t[0][2]**2+t[1][2]**2<1e-30*(t[0][0]**2+t[1][1]**2+t[2][2]**2+1e-300));e++)for(let e=0;e<3;e++)for(let r=e+1;r<3;r++){if(Math.abs(t[e][r])<1e-300)continue;let i=(t[r][r]-t[e][e])/(2*t[e][r]),a=Math.sign(i||1)/(Math.abs(i)+Math.sqrt(i*i+1)),o=1/Math.sqrt(a*a+1),s=a*o;for(let n=0;n<3;n++){let i=t[n][e],a=t[n][r];t[n][e]=o*i-s*a,t[n][r]=s*i+o*a}for(let n=0;n<3;n++){let i=t[e][n],a=t[r][n];t[e][n]=o*i-s*a,t[r][n]=s*i+o*a}for(let t=0;t<3;t++){let i=n[t][e],a=n[t][r];n[t][e]=o*i-s*a,n[t][r]=s*i+o*a}}let r=[n[0][0],n[1][0],n[2][0]],i=[n[0][1],n[1][1],n[2][1]],a=lo(r,i),o=[[r[0],i[0],a[0]],[r[1],i[1],a[1]],[r[2],i[2],a[2]]];return{values:[t[0][0],t[1][1],t[2][2]],vectors:o}}([[_-g[0],-g[3],-g[4]],[-g[3],_-g[1],-g[5]],[-g[4],-g[5],_-g[2]]]),b=y,x=d.map(e=>{let t=J(e,h);return[b[0][0]*t[0]+b[1][0]*t[1]+b[2][0]*t[2],b[0][1]*t[0]+b[1][1]*t[1]+b[2][1]*t[2],b[0][2]*t[0]+b[1][2]*t[1]+b[2][2]*t[2]]}),S=new Float32Array(x.flat()),C=l.map(e=>{let t=e.n,n=[b[0][0]*t[0]+b[1][0]*t[1]+b[2][0]*t[2],b[0][1]*t[0]+b[1][1]*t[1]+b[2][1]*t[2],b[0][2]*t[0]+b[1][2]*t[1]+b[2][2]*t[2]],r=-1/0;for(let t of e.verts)r=Math.max(r,Y(n,x[t]));return{normal:n,d:r,verts:e.verts}}),ee=new Map;C.forEach((e,t)=>e.verts.forEach((n,r)=>ee.set(`${n},${e.verts[(r+1)%e.verts.length]}`,t)));let w=[];C.forEach((e,t)=>e.verts.forEach((n,r)=>{let i=e.verts[(r+1)%e.verts.length],a=ee.get(`${i},${n}`);n<i&&a!==void 0&&w.push([n,i,t,a])}));let te=[0,0,0],T=0;for(let e of x){for(let t=0;t<3;t++)te[t]=Math.max(te[t],2*Math.abs(e[t]));T=Math.max(T,X(e))}return{vertices:S,faces:C,edges:w,volume:m,moments:[v[0],v[1],v[2]],size:te,radius:T,center:h,rotation:function(e){let t=e[0][0]+e[1][1]+e[2][2],n,r,i,a;if(t>0){let o=.5/Math.sqrt(t+1);a=.25/o,n=(e[2][1]-e[1][2])*o,r=(e[0][2]-e[2][0])*o,i=(e[1][0]-e[0][1])*o}else if(e[0][0]>e[1][1]&&e[0][0]>e[2][2]){let t=2*Math.sqrt(1+e[0][0]-e[1][1]-e[2][2]);a=(e[2][1]-e[1][2])/t,n=.25*t,r=(e[0][1]+e[1][0])/t,i=(e[0][2]+e[2][0])/t}else if(e[1][1]>e[2][2]){let t=2*Math.sqrt(1+e[1][1]-e[0][0]-e[2][2]);a=(e[0][2]-e[2][0])/t,n=(e[0][1]+e[1][0])/t,r=.25*t,i=(e[1][2]+e[2][1])/t}else{let t=2*Math.sqrt(1+e[2][2]-e[0][0]-e[1][1]);a=(e[1][0]-e[0][1])/t,n=(e[0][2]+e[2][0])/t,r=(e[1][2]+e[2][1])/t,i=.25*t}let o=Math.hypot(n,r,i,a);return[n/o,r/o,i/o,a/o]}(b)}}(i.flat(),p.flatMap(e=>e.v))}var es=new WeakSet,ts=e=>es.has(e),ns=new WeakSet;function rs(e,t,n,r,i,a=[0,0,0]){let o=new st(e,[2*t,2*t,2*t],n,r,i,a);o.mass=n>0?4/3*Math.PI*t*t*t*n:0;let s=.4*o.mass*t*t;return o.moment.set([s,s,s]),o.radius=t,es.add(o),o}var is=new WeakMap;function as(e,t,n,r,i,a=[0,0,0,1],o=[0,0,0]){if(t.vertices.length/3>32||t.faces.length>255||t.edges.length>255)throw Error(`hull: ${t.vertices.length/3} vertices, ${t.faces.length} faces, ${t.edges.length} edges (at most 32 vertices, 255 faces and edges)`);let s=new st(e,t.size,n,r,i,o);return s.positionAng.set([a[0],a[1],a[2],a[3]]),s.mass=n>0?t.volume*n:0,s.moment.set(t.moments.map(e=>e*Math.max(n,0))),s.radius=t.radius,is.set(s,t),s}var os=`
const MAX_CLIP = 64u;
const NO_HULL = 0xffffffffu;

/** A convex shape as the hull code sees it: a box (hull = NO_HULL, extents h) or a hull. */
struct Poly {
  c: vec3f,
  q: vec4f,
  h: vec3f,
  hull: u32,
  vs: u32, nv: u32, fs: u32, nf: u32, es: u32, ne: u32, is: u32,
}

// Box topology: vertex v has signs (bit 0: x, 1: y, 2: z); faces +x -x +y -y +z -z as vertex
// loops; edges as vertex a, vertex b, the two faces they separate.
var<private> BOX_FACE_VERTS: array<u32, 24> = array<u32, 24>(1u, 3u, 7u, 5u, 0u, 2u, 6u, 4u, 2u, 3u, 7u, 6u, 0u, 1u, 5u, 4u, 4u, 5u, 7u, 6u, 0u, 1u, 3u, 2u);
var<private> BOX_EDGES: array<vec4u, 12> = array<vec4u, 12>(
  vec4u(0u, 1u, 3u, 5u), vec4u(2u, 3u, 2u, 5u), vec4u(4u, 5u, 3u, 4u), vec4u(6u, 7u, 2u, 4u),
  vec4u(0u, 2u, 1u, 5u), vec4u(1u, 3u, 0u, 5u), vec4u(4u, 6u, 1u, 4u), vec4u(5u, 7u, 0u, 4u),
  vec4u(0u, 4u, 1u, 3u), vec4u(1u, 5u, 0u, 3u), vec4u(2u, 6u, 1u, 2u), vec4u(3u, 7u, 0u, 2u));

fn isHull(i: u32) -> bool {
  return bodies[i].angVel.w >= SHAPE_HULL;
}

fn polyOf(i: u32) -> Poly {
  var P: Poly;
  P.c = bodies[i].pos.xyz;
  P.q = bodies[i].rot;
  P.h = bodies[i].size.xyz * 0.5;
  P.hull = NO_HULL;
  P.nv = 8u; P.nf = 6u; P.ne = 12u;
  if (isHull(i)) {
    let h = u32(bodies[i].angVel.w - SHAPE_HULL + 0.5);
    let h0 = hulls[h];
    let h1 = hulls[h + 1u];
    P.hull = h;
    P.vs = h0.x; P.nv = h0.y; P.fs = h0.z; P.nf = h0.w;
    P.es = h1.x; P.ne = h1.y; P.is = h1.z;
  }
  return P;
}

fn vertLocal(P: Poly, v: u32) -> vec3f {
  if (P.hull == NO_HULL) {
    return vec3f(select(-P.h.x, P.h.x, (v & 1u) != 0u), select(-P.h.y, P.h.y, (v & 2u) != 0u), select(-P.h.z, P.h.z, (v & 4u) != 0u));
  }
  return bitcast<vec4f>(hulls[P.vs + v]).xyz;
}

fn vert(P: Poly, v: u32) -> vec3f {
  return P.c + qrotate(P.q, vertLocal(P, v));
}

/** Face f's world plane: outward normal (xyz) and offset (w). */
fn facePlane(P: Poly, f: u32) -> vec4f {
  var nl: vec3f;
  var d: f32;
  if (P.hull == NO_HULL) {
    let k = f / 2u;
    let s = select(1.0, -1.0, (f & 1u) != 0u);
    nl = vec3f(0.0);
    nl[k] = s;
    d = P.h[k];
  } else {
    let p = bitcast<vec4f>(hulls[P.fs + 2u * f]);
    nl = p.xyz;
    d = p.w;
  }
  let n = qrotate(P.q, nl);
  return vec4f(n, d + dot(n, P.c));
}

fn faceVertCount(P: Poly, f: u32) -> u32 {
  if (P.hull == NO_HULL) { return 4u; }
  return hulls[P.fs + 2u * f + 1u].y;
}

fn faceVert(P: Poly, f: u32, j: u32) -> u32 {
  if (P.hull == NO_HULL) { return BOX_FACE_VERTS[f * 4u + j]; }
  let k = hulls[P.fs + 2u * f + 1u].x + j;
  return hulls[P.is + k / 4u][k % 4u];
}

fn edgeOf(P: Poly, e: u32) -> vec4u {
  if (P.hull == NO_HULL) { return BOX_EDGES[e]; }
  return hulls[P.es + e];
}

fn polySupport(P: Poly, dir: vec3f) -> vec3f {
  let l = qrotate(qconj(P.q), dir);
  if (P.hull == NO_HULL) { return P.c + qrotate(P.q, select(-P.h, P.h, l >= vec3f(0.0))); }
  var best = -3.4e38;
  var at = vec3f(0.0);
  for (var v = 0u; v < P.nv; v++) {
    let p = bitcast<vec4f>(hulls[P.vs + v]).xyz;
    let s = dot(p, l);
    if (s > best) { best = s; at = p; }
  }
  return P.c + qrotate(P.q, at);
}

struct FaceQuery { sep: f32, face: u32 }

/** The face of A whose plane B sticks out of least (largest separation). */
fn queryFaces(A: Poly, B: Poly) -> FaceQuery {
  var out = FaceQuery(-3.4e38, 0u);
  for (var f = 0u; f < A.nf; f++) {
    let p = facePlane(A, f);
    let s = dot(p.xyz, polySupport(B, -p.xyz)) - p.w;
    if (s > out.sep) { out = FaceQuery(s, f); }
  }
  return out;
}

/** The edges' Gauss-map arcs (a-b on A's, c-d on B's negated) cross: their cross product is a candidate axis. */
fn minkowskiFace(a: vec3f, b: vec3f, c: vec3f, d: vec3f) -> bool {
  let bxa = cross(b, a);
  let dxc = cross(d, c);
  let cba = dot(c, bxa);
  let dba = dot(d, bxa);
  let adc = dot(a, dxc);
  let bdc = dot(b, dxc);
  return cba * dba < 0.0 && adc * bdc < 0.0 && cba * bdc > 0.0;
}

struct EdgeQuery { sep: f32, ea: u32, eb: u32, n: vec3f, valid: bool }

/** Face f's outward normal in the shape's own frame. */
fn faceNormalLocal(P: Poly, f: u32) -> vec3f {
  if (P.hull == NO_HULL) {
    var n = vec3f(0.0);
    n[f / 2u] = select(1.0, -1.0, (f & 1u) != 0u);
    return n;
  }
  return bitcast<vec4f>(hulls[P.fs + 2u * f]).xyz;
}

fn queryEdges(A: Poly, B: Poly) -> EdgeQuery {
  var out: EdgeQuery;
  out.sep = -3.4e38;
  // The Gauss-map test in B's frame: A's normals turned once per A edge, B's read as stored
  let toB = qmul(qconj(B.q), A.q);
  for (var i = 0u; i < A.ne; i++) {
    let ea = edgeOf(A, i);
    let a = qrotate(toB, faceNormalLocal(A, ea.z));
    let b = qrotate(toB, faceNormalLocal(A, ea.w));
    for (var j = 0u; j < B.ne; j++) {
      let eb = edgeOf(B, j);
      if (!minkowskiFace(a, b, -faceNormalLocal(B, eb.z), -faceNormalLocal(B, eb.w))) { continue; }
      let pa = vert(A, ea.x);
      let qa = vert(A, ea.y);
      let pb = vert(B, eb.x);
      let qb = vert(B, eb.y);
      var n = cross(qa - pa, qb - pb);
      let l = length(n);
      // Parallel edges: their faces' normals already cover the axis
      if (l < 1e-5 * length(qa - pa) * length(qb - pb)) { continue; }
      n /= l;
      if (dot(n, pa - A.c) < 0.0) { n = -n; }
      let s = dot(n, pb - pa);
      if (s > out.sep) { out = EdgeQuery(s, i, j, n, true); }
    }
  }
  return out;
}

/** Clip poly (n points) to dot(pn, x) <= offset. */
fn clipHull(src: ptr<function, array<vec3f, 64>>, n: u32, dst: ptr<function, array<vec3f, 64>>, pn: vec3f, offset: f32) -> u32 {
  if (n == 0u) { return 0u; }
  var count = 0u;
  var a = (*src)[n - 1u];
  var da = dot(pn, a) - offset;
  for (var i = 0u; i < n; i++) {
    let b = (*src)[i];
    let db = dot(pn, b) - offset;
    if ((da <= PLANE_EPSILON) != (db <= PLANE_EPSILON)) {
      var t = 0.0;
      if (abs(da - db) > SAT_AXIS_EPSILON) { t = clamp(da / (da - db), 0.0, 1.0); }
      if (count < MAX_CLIP) { (*dst)[count] = a + (b - a) * t; count++; }
    }
    if (db <= PLANE_EPSILON && count < MAX_CLIP) { (*dst)[count] = b; count++; }
    a = b;
    da = db;
  }
  return count;
}

/** Face contact: A's (refIsA) or B's face refFace is the reference face; the other shape's is clipped to it. */
fn hullFaceContact(A: Poly, B: Poly, refIsA: bool, refFace: u32) -> Found {
  var found: Found;
  var R = B;
  var I = A;
  if (refIsA) { R = A; I = B; }
  let plane = facePlane(R, refFace);
  let rn = plane.xyz;
  // Incident face: the other shape's most anti-parallel among those with its deepest vertex. The
  // most anti-parallel of all may not touch that vertex on an irregular hull (it does on a box), and
  // clipping it would then leave the deepest corner without a contact.
  var deepest = 0u;
  var low = 3.4e38;
  for (var v = 0u; v < I.nv; v++) {
    let d = dot(vert(I, v), rn);
    if (d < low) { low = d; deepest = v; }
  }
  var inc = 0u;
  var least = 3.4e38;
  for (var f = 0u; f < I.nf; f++) {
    var touches = false;
    for (var j = 0u; j < faceVertCount(I, f); j++) { if (faceVert(I, f, j) == deepest) { touches = true; break; } }
    if (!touches) { continue; }
    let d = dot(facePlane(I, f).xyz, rn);
    if (d < least) { least = d; inc = f; }
  }
  var poly: array<vec3f, 64>;
  var tmp: array<vec3f, 64>;
  var n = min(faceVertCount(I, inc), MAX_CLIP);
  for (var j = 0u; j < n; j++) { poly[j] = vert(I, faceVert(I, inc, j)); }
  // Side planes of the reference face, outward from its centre
  let k = faceVertCount(R, refFace);
  var centre = vec3f(0.0);
  for (var j = 0u; j < k; j++) { centre += vert(R, faceVert(R, refFace, j)); }
  centre /= f32(k);
  for (var j = 0u; j < k && n > 0u; j++) {
    let v0 = vert(R, faceVert(R, refFace, j));
    let v1 = vert(R, faceVert(R, refFace, (j + 1u) % k));
    var s = cross(v1 - v0, rn);
    let l = length(s);
    if (l < SAT_AXIS_EPSILON) { continue; }
    s /= l;
    if (dot(s, centre - v0) > 0.0) { s = -s; }
    n = clipHull(&poly, n, &tmp, s, dot(s, v0));
    for (var m = 0u; m < n; m++) { poly[m] = tmp[m]; }
  }
  // Points on or below the reference plane; at most MAX_CONTACTS, the deepest first then the
  // farthest from those chosen (the patch's extent is what keeps a resting shape upright)
  // (feature keys use the point's index in the clipped polygon, as faceManifold does: stable from
  // step to step, so warm starts and static-friction anchors stay with their point)
  var depth: array<f32, 64>;
  var index: array<u32, 64>;
  var keep = 0u;
  for (var m = 0u; m < n; m++) {
    let dist = dot(rn, poly[m]) - plane.w;
    if (dist <= PLANE_EPSILON) { tmp[keep] = poly[m]; depth[keep] = dist; index[keep] = m; keep++; }
  }
  let prefix = (select(AXIS_FACE_B, AXIS_FACE_A, refIsA) << 24u) | (min(refFace, 255u) << 16u) | (min(inc, 255u) << 8u);
  var chosen: array<bool, 64>;
  for (var c = 0u; c < min(keep, MAX_CONTACTS); c++) {
    var pick = 0u;
    var bestScore = -3.4e38;
    for (var m = 0u; m < keep; m++) {
      if (chosen[m]) { continue; }
      var score = -depth[m];
      if (c > 0u) {
        score = 3.4e38;
        for (var o = 0u; o < keep; o++) { if (chosen[o]) { score = min(score, dot(tmp[m] - tmp[o], tmp[m] - tmp[o])); } }
      }
      if (score > bestScore) { bestScore = score; pick = m; }
    }
    chosen[pick] = true;
    let p = tmp[pick];
    let onRef = p - rn * depth[pick];
    addFound(&found, select(p, onRef, refIsA), select(onRef, p, refIsA), prefix | min(index[pick], 255u));
  }
  if (found.count == 0u) {
    let nAB = select(-rn, rn, refIsA);
    addFound(&found, polySupport(A, nAB), polySupport(B, -nAB), prefix);
  }
  return found;
}

fn hullEdgeContact(A: Poly, B: Poly, q: EdgeQuery) -> Found {
  var found: Found;
  let ea = edgeOf(A, q.ea);
  let eb = edgeOf(B, q.eb);
  let p0 = vert(A, ea.x);
  let q0 = vert(B, eb.x);
  let d1 = vert(A, ea.y) - p0;
  let d2 = vert(B, eb.y) - q0;
  let r = p0 - q0;
  let a = dot(d1, d1);
  let e = dot(d2, d2);
  let f = dot(d2, r);
  let c = dot(d1, r);
  let b = dot(d1, d2);
  let denom = a * e - b * b;
  var s = 0.0;
  if (abs(denom) > SAT_AXIS_EPSILON * a * e) { s = clamp((b * f - c * e) / denom, 0.0, 1.0); }
  var t = (b * s + f) / max(e, SAT_AXIS_EPSILON);
  if (t < 0.0) { t = 0.0; s = clamp(-c / max(a, SAT_AXIS_EPSILON), 0.0, 1.0); }
  else if (t > 1.0) { t = 1.0; s = clamp((b - c) / max(a, SAT_AXIS_EPSILON), 0.0, 1.0); }
  addFound(&found, p0 + d1 * s, q0 + d2 * t, (AXIS_EDGE << 24u) | (min(q.ea, 255u) << 8u) | min(q.eb, 255u));
  return found;
}

/** Collide two convex shapes (at least one a hull); sat.n from A towards B. */
fn collidePoly(A: Poly, B: Poly, sat: ptr<function, Sat>) -> Found {
  var none: Found;
  let fa = queryFaces(A, B);
  if (fa.sep > 0.0) { return none; }
  let fb = queryFaces(B, A);
  if (fb.sep > 0.0) { return none; }
  let eq = queryEdges(A, B);
  if (eq.valid && eq.sep > 0.0) { return none; }
  // Faces are preferred (stabler manifolds) unless an edge axis is clearly better, as in collide
  let faceSep = max(fa.sep, fb.sep);
  var edgeWins = eq.valid && eq.sep > 0.95 * faceSep + 0.01;
  if ((params.flags & FLAG_FACE_BIAS) == 0u) { edgeWins = eq.valid && 0.95 * eq.sep > faceSep + 0.01; }
  if (edgeWins) {
    *sat = Sat(AXIS_EDGE, eq.ea, eq.eb, eq.sep, eq.n, true);
    return hullEdgeContact(A, B, eq);
  }
  // A's face unless B's separates more, as collide does
  if (fb.sep > fa.sep) {
    *sat = Sat(AXIS_FACE_B, 0u, fb.face, fb.sep, -facePlane(B, fb.face).xyz, true);
    return hullFaceContact(A, B, false, fb.face);
  }
  *sat = Sat(AXIS_FACE_A, fa.face, 0u, fa.sep, facePlane(A, fa.face).xyz, true);
  return hullFaceContact(A, B, true, fa.face);
}

/** Closest point of segment ab to p. */
fn segmentPoint(a: vec3f, b: vec3f, p: vec3f) -> vec3f {
  let d = b - a;
  return a + d * clamp(dot(p - a, d) / max(dot(d, d), 1e-20), 0.0, 1.0);
}

/** Sphere S (centre c, radius r) against hull X: as sphereBox (n from the sphere towards X). */
fn sphereHull(c: vec3f, r: f32, X: Poly) -> SphereBoxHit {
  var out: SphereBoxHit;
  var deepest = -3.4e38;
  var deepFace = 0u;
  for (var f = 0u; f < X.nf; f++) {
    let s = dot(facePlane(X, f).xyz, c) - facePlane(X, f).w;
    if (s > deepest) { deepest = s; deepFace = f; }
  }
  if (deepest > r) { return out; }
  if (deepest <= 0.0) {
    // Centre inside: out through the face it is least deep behind
    let n = facePlane(X, deepFace).xyz;
    out.hit = true;
    out.n = -n;
    out.onBox = c - n * deepest;
    out.onSphere = c - n * r;
    return out;
  }
  // Outside: the closest point is on a face the centre is in front of
  var best = vec3f(0.0);
  var bestDist = 3.4e38;
  for (var f = 0u; f < X.nf; f++) {
    let plane = facePlane(X, f);
    let s = dot(plane.xyz, c) - plane.w;
    if (s <= 0.0) { continue; }
    var p = c - plane.xyz * s;
    let k = faceVertCount(X, f);
    var centre = vec3f(0.0);
    for (var j = 0u; j < k; j++) { centre += vert(X, faceVert(X, f, j)); }
    centre /= f32(k);
    var inside = true;
    var edgeBest = vec3f(0.0);
    var edgeDist = 3.4e38;
    for (var j = 0u; j < k; j++) {
      let v0 = vert(X, faceVert(X, f, j));
      let v1 = vert(X, faceVert(X, f, (j + 1u) % k));
      var side = cross(v1 - v0, plane.xyz);
      if (dot(side, centre - v0) > 0.0) { side = -side; }
      if (dot(side, p - v0) > 0.0) { inside = false; }
      let q = segmentPoint(v0, v1, c);
      let dq = dot(q - c, q - c);
      if (dq < edgeDist) { edgeDist = dq; edgeBest = q; }
    }
    if (!inside) { p = edgeBest; }
    let dist = length(p - c);
    if (dist < bestDist) { bestDist = dist; best = p; }
  }
  if (bestDist > r) { return out; }
  var n = vec3f(0.0, 0.0, 1.0);
  if (bestDist > 0.0) { n = (c - best) / bestDist; }  // from the hull towards the sphere
  out.hit = true;
  out.n = -n;
  out.onBox = best;
  out.onSphere = c - n * r;
  return out;
}
`,ss=`
${s}

struct RefPose {
  pos: vec4f,
  rot: vec4f,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> bodies: array<Body>;
@group(0) @binding(2) var<storage, read_write> refs: array<RefPose>;

@compute @workgroup_size(64)
fn updateRefs(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.bodyCount) { return; }
  let pos = bodies[i].pos.xyz;
  let rot = bodies[i].rot;
  let last = refs[i];
  // A zero quaternion marks a body without a reference yet
  let moved = dot(last.rot, last.rot) == 0.0
    || length(pos - last.pos.xyz) > 0.002
    || length(qsub(rot, last.rot)) > 0.002;
  if (moved) {
    refs[i] = RefPose(vec4f(pos, 0.0), rot);
    bodies[i].inertialPos.w = bitcast<f32>(params.step);
  }
}
`,cs=`
${s}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;
// Grid: bucketStart[tableMask + 2] | cursor[tableMask + 1] | sorted[bodies] | cell[3 * bodies]
@group(0) @binding(2) var<storage, read_write> grid: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read_write> pairs: array<vec2u>;
@group(0) @binding(4) var<storage, read_write> counters: array<atomic<u32>>;
// Static: large body indices[largeCount] | noCollide (hi, lo, joint) triples, sorted by (hi, lo)
@group(0) @binding(5) var<storage, read> statics: array<u32>;
@group(0) @binding(6) var<storage, read> joints: array<Joint>;
// Per body: its collision groups and the groups it collides with (GpuSolver3D.setFilters)
@group(0) @binding(7) var<storage, read> filters: array<vec2u>;

@compute @workgroup_size(1)
fn beginFrame() {
  // Last step's pairs and contacts become "previous" (they sit in the other ping-pong buffers)
  atomicStore(&counters[C_PREV_MANIFOLDS], min(atomicLoad(&counters[C_MANIFOLDS]), params.manifoldCapacity));
  atomicStore(&counters[C_PREV_CONTACTS], min(atomicLoad(&counters[C_CONTACTS]), params.contactCapacity));
  atomicStore(&counters[C_MANIFOLDS], 0u);
  atomicStore(&counters[C_CONTACTS], 0u);
  atomicStore(&counters[C_PAIRS], 0u);
  atomicStore(&counters[C_OVERFLOW], 0u);
  atomicStore(&counters[C_CLASHES], 0u);
  atomicStore(&counters[C_NUM_COLORS], 0u);
}

fn radius(i: u32) -> f32 {
  return bodies[i].moment.w;
}

fn isLarge(i: u32) -> bool {
  return radius(i) > params.maxSmallRadius;
}

fn cellOf(i: u32) -> vec3i {
  return vec3i(floor(bodies[i].pos.xyz / params.cellSize));
}

fn cellHash(c: vec3i) -> u32 {
  return ((u32(c.x) * 73856093u) ^ (u32(c.y) * 19349663u) ^ (u32(c.z) * 83492791u)) & params.tableMask;
}

@compute @workgroup_size(64)
fn gridCount(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.bodyCount || isLarge(i)) { return; }
  let c = cellOf(i);
  for (var k = 0u; k < 3u; k++) { atomicStore(&grid[params.gridCellOffset + 3u * i + k], bitcast<u32>(c[k])); }
  atomicAdd(&grid[cellHash(c)], 1u);
}

@compute @workgroup_size(64)
fn gridScatter(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.bodyCount || isLarge(i)) { return; }
  let h = cellHash(cellOf(i));
  let slot = atomicLoad(&grid[h]) + atomicAdd(&grid[params.gridCursorOffset + h], 1u);
  atomicStore(&grid[params.gridSortedOffset + slot], i);
}

/** Binary search of the (hi, lo) no-collide list; false if every connecting joint has broken. */
fn ignored(hi: u32, lo: u32) -> bool {
  let base = params.largeCount;
  var first = 0u;
  var count = params.noCollideCount;
  while (count > 0u) {
    let step = count / 2u;
    let mid = first + step;
    let mh = statics[base + 3u * mid];
    let ml = statics[base + 3u * mid + 1u];
    if (mh < hi || (mh == hi && ml < lo)) {
      first = mid + 1u;
      count -= step + 1u;
    } else {
      count = step;
    }
  }
  for (var k = first; k < params.noCollideCount; k++) {
    if (statics[base + 3u * k] != hi || statics[base + 3u * k + 1u] != lo) { break; }
    let j = statics[base + 3u * k + 2u];
    if (j == 0xffffffffu) { return true; }
    if (joints[j].penLin.w != 0.0 || joints[j].penAng.w != 0.0) { return true; }
  }
  return false;
}

/** Body i as the broadphase sees it: world axes and half extents (a sphere: its radius). */
struct Shape {
  ax: array<vec3f, 3>,
  h: vec3f,
  sphere: bool,
}

fn shapeOf(i: u32) -> Shape {
  let q = bodies[i].rot;
  var s: Shape;
  s.h = bodies[i].size.xyz * 0.5;
  s.sphere = bodies[i].angVel.w == SHAPE_SPHERE;
  s.ax[0] = qrotate(q, vec3f(1.0, 0.0, 0.0));
  s.ax[1] = qrotate(q, vec3f(0.0, 1.0, 0.0));
  s.ax[2] = qrotate(q, vec3f(0.0, 0.0, 1.0));
  return s;
}

/** Half width of a shape along unit axis n. */
fn extent(s: Shape, n: vec3f) -> f32 {
  if (s.sphere) { return s.h.x; }
  return s.h.x * abs(dot(n, s.ax[0])) + s.h.y * abs(dot(n, s.ax[1])) + s.h.z * abs(dot(n, s.ax[2]));
}

/** Half extents of a shape's world-space bounding box. */
fn aabbHalf(s: Shape) -> vec3f {
  if (s.sphere) { return vec3f(s.h.x); }
  return abs(s.ax[0]) * s.h.x + abs(s.ax[1]) * s.h.y + abs(s.ax[2]) * s.h.z;
}

/**
 * A face axis of either shape separates them by more than 1 mm (d: centre A minus centre B).
 * The narrowphase rejects any pair a separating axis finds (it tests these axes and the edge
 * axes), so this only drops pairs it would drop; the millimetre keeps round-off out of it.
 */
fn faceSeparated(A: Shape, B: Shape, d: vec3f) -> bool {
  for (var k = 0u; k < 3u; k++) {
    if (abs(dot(d, A.ax[k])) - extent(A, A.ax[k]) - extent(B, A.ax[k]) > 1e-3) { return true; }
    if (abs(dot(d, B.ax[k])) - extent(A, B.ax[k]) - extent(B, B.ax[k]) > 1e-3) { return true; }
  }
  return false;
}

/** What the pair tests need of the body a findPairs thread starts from, loaded once. */
struct Probe {
  index: u32,
  pos: vec3f,
  radius: f32,
  aabb: vec3f,
  dynamic: bool,
  shape: Shape,
}

fn probeOf(i: u32) -> Probe {
  let shape = shapeOf(i);
  return Probe(i, bodies[i].pos.xyz, radius(i), aabbHalf(shape), bodies[i].size.w > 0.0, shape);
}

fn testPair(P: Probe, j: u32) {
  if (!P.dynamic && bodies[j].size.w <= 0.0) { return; }
  // Each in a group the other collides with
  let fi = filters[P.index];
  let fj = filters[j];
  if ((fi.x & fj.y) == 0u || (fj.x & fi.y) == 0u) { return; }
  let d = P.pos - bodies[j].pos.xyz;
  let r = P.radius + radius(j);
  if (dot(d, d) > r * r) { return; }
  // Bounding spheres of boxes overlap far more often than the boxes do (neighbouring
  // columns, rows of bricks); world AABBs are a cheap, conservative second test (with a
  // small pad for f32 round-off), and face axes a third: rings of bricks and piles sent
  // 48-72% of their pairs to the narrowphase only to be found apart.
  let B = shapeOf(j);
  if (any(abs(d) > P.aabb + aabbHalf(B) + vec3f(1e-4))) { return; }
  if (faceSeparated(P.shape, B, d)) { return; }
  let a = max(P.index, j);
  let b = min(P.index, j);
  if (ignored(a, b)) { return; }
  let slot = atomicAdd(&counters[C_PAIRS], 1u);
  if (slot >= params.pairCapacity) {
    atomicOr(&counters[C_OVERFLOW], 1u);
    return;
  }
  pairs[slot] = vec2u(a, b);
}

@compute @workgroup_size(64)
fn findPairs(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.bodyCount) { return; }
  let small = !isLarge(i);
  let P = probeOf(i);
  if (small) {
    // Every overlapping small pair is in the same or an adjacent cell; emit from the higher index
    let c = cellOf(i);
    for (var oz = -1; oz <= 1; oz++) {
      for (var oy = -1; oy <= 1; oy++) {
        for (var ox = -1; ox <= 1; ox++) {
          let cell = c + vec3i(ox, oy, oz);
          let h = cellHash(cell);
          let end = atomicLoad(&grid[h + 1u]);
          for (var k = atomicLoad(&grid[h]); k < end; k++) {
            let j = atomicLoad(&grid[params.gridSortedOffset + k]);
            if (j >= i) { continue; }
            // Different cells can share a bucket; only accept bodies really in this cell
            let o = params.gridCellOffset + 3u * j;
            let cj = vec3i(bitcast<i32>(atomicLoad(&grid[o])), bitcast<i32>(atomicLoad(&grid[o + 1u])), bitcast<i32>(atomicLoad(&grid[o + 2u])));
            if (any(cj != cell)) { continue; }
            testPair(P, j);
          }
        }
      }
    }
  }
  // Large bodies against everything (large-large pairs once, from the larger index)
  for (var k = 0u; k < params.largeCount; k++) {
    let l = statics[k];
    if (l == i || (!small && l < i)) { continue; }
    testPair(P, l);
  }
}
`,r=e=>`
${s}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;
@group(0) @binding(2) var<storage, read> pairs: array<vec2u>;
@group(0) @binding(3) var<storage, read_write> contacts: array<Contact>;
@group(0) @binding(4) var<storage, read> prevContacts: array<Contact>;
@group(0) @binding(5) var<storage, read_write> manifolds: array<Manifold>;
@group(0) @binding(6) var<storage, read> prevManifolds: array<Manifold>;
@group(0) @binding(7) var<storage, read_write> table: array<atomic<u32>>;
@group(0) @binding(8) var<storage, read_write> counters: array<atomic<u32>>;
${e?`@group(0) @binding(9) var<storage, read> hulls: array<vec4u>;`:``}

fn pairHash(a: u32, b: u32) -> u32 {
  return hash32((a * 0x9e3779b1u) ^ hash32(b));
}

/**
 * Last step's pairs into the table (slot value = pair index + 1), linear probing. Slots are
 * claimed by atomicExchange, not compare-exchange (Safari's Metal backend fails to compile
 * atomicCompareExchangeWeak, github issue 1): a taken slot's occupant is swapped out and
 * carried on to the next slot, which keeps it on its own probe chain.
 */
@compute @workgroup_size(64)
fn hashInsert(@builtin(global_invocation_id) gid: vec3u) {
  let m = gid.x;
  if (m >= atomicLoad(&counters[C_PREV_MANIFOLDS])) { return; }
  let ids = prevManifolds[m].ids;
  var h = pairHash(ids.x, ids.y) & params.hashMask;
  var value = m + 1u;
  for (var probe = 0u; probe <= params.hashMask; probe++) {
    value = atomicExchange(&table[h], value);
    if (value == 0u) { return; }
    h = (h + 1u) & params.hashMask;
  }
}

/** Index of last step's pair (a, b), or -1. */
fn hashFind(a: u32, b: u32) -> i32 {
  var h = pairHash(a, b) & params.hashMask;
  for (var probe = 0u; probe <= params.hashMask; probe++) {
    let v = atomicLoad(&table[h]);
    if (v == 0u) { return -1; }
    let ids = prevManifolds[v - 1u].ids;
    if (ids.x == a && ids.y == b) { return i32(v - 1u); }
    h = (h + 1u) & params.hashMask;
  }
  return -1;
}

// --- Narrowphase: OBB SAT + clipping (../ref/collide.ts) -----------------------------------

const MAX_CONTACTS = 8u;
const MAX_POLY = 8u;
const SAT_AXIS_EPSILON = 1.0e-6;
const PLANE_EPSILON = 1.0e-5;
const CONTACT_MERGE_DIST_SQ = 1.0e-6;
const AXIS_FACE_A = 0u;
const AXIS_FACE_B = 1u;
const AXIS_EDGE = 2u;

struct Box {
  c: vec3f,
  h: vec3f,
  ax: array<vec3f, 3>,
}

struct Sat {
  kind: u32,
  ia: u32,
  ib: u32,
  sep: f32,
  n: vec3f,  // from A towards B
  valid: bool,
}

struct Found {
  feature: array<u32, 8>,
  xA: array<vec3f, 8>,
  xB: array<vec3f, 8>,
  count: u32,
}

fn makeBox(i: u32) -> Box {
  let q = bodies[i].rot;
  var b: Box;
  b.c = bodies[i].pos.xyz;
  b.h = bodies[i].size.xyz * 0.5;
  b.ax[0] = qrotate(q, vec3f(1.0, 0.0, 0.0));
  b.ax[1] = qrotate(q, vec3f(0.0, 1.0, 0.0));
  b.ax[2] = qrotate(q, vec3f(0.0, 0.0, 1.0));
  return b;
}

fn projRadius(b: Box, n: vec3f) -> f32 {
  return b.h.x * abs(dot(n, b.ax[0])) + b.h.y * abs(dot(n, b.ax[1])) + b.h.z * abs(dot(n, b.ax[2]));
}

/** SAT test of one axis; false when it separates the boxes. Tracks the least-separated axis. */
fn testAxis(A: Box, B: Box, delta: vec3f, axis: vec3f, kind: u32, ia: u32, ib: u32, best: ptr<function, Sat>) -> bool {
  let lenSq = dot(axis, axis);
  if (lenSq < SAT_AXIS_EPSILON) { return true; }
  var n = axis * inverseSqrt(lenSq);
  if (dot(n, delta) < 0.0) { n = -n; }
  let sep = abs(dot(delta, n)) - (projRadius(A, n) + projRadius(B, n));
  if (sep > 0.0) { return false; }
  if (!(*best).valid || sep > (*best).sep) { *best = Sat(kind, ia, ib, sep, n, true); }
  return true;
}

fn support(b: Box, dir: vec3f) -> vec3f {
  let s = select(vec3f(-1.0), vec3f(1.0), vec3f(dot(dir, b.ax[0]), dot(dir, b.ax[1]), dot(dir, b.ax[2])) >= vec3f(0.0));
  return b.c + b.ax[0] * (b.h.x * s.x) + b.ax[1] * (b.h.y * s.y) + b.ax[2] * (b.h.z * s.z);
}

fn addFound(f: ptr<function, Found>, xA: vec3f, xB: vec3f, feature: u32) {
  let mid = (xA + xB) * 0.5;
  for (var i = 0u; i < (*f).count; i++) {
    let d = mid - ((*f).xA[i] + (*f).xB[i]) * 0.5;
    if (dot(d, d) < CONTACT_MERGE_DIST_SQ) { return; }
  }
  if ((*f).count >= MAX_CONTACTS) { return; }
  (*f).feature[(*f).count] = feature;
  (*f).xA[(*f).count] = xA;
  (*f).xB[(*f).count] = xB;
  (*f).count++;
}

/**
 * Sutherland-Hodgman: clip src (n verts) against dot(pn, x) <= offset into dst. A quad
 * clipped by four planes has at most 8 vertices (the reference allows 16 but never needs them),
 * and the vertex order is the reference's, so contact indices (feature keys) match.
 */
fn clipPlane(src: ptr<function, array<vec3f, 8>>, n: u32, dst: ptr<function, array<vec3f, 8>>, pn: vec3f, offset: f32) -> u32 {
  if (n == 0u) { return 0u; }
  var count = 0u;
  var a = (*src)[n - 1u];
  var da = dot(pn, a) - offset;
  for (var i = 0u; i < n; i++) {
    let b = (*src)[i];
    let db = dot(pn, b) - offset;
    let aIn = da <= PLANE_EPSILON;
    let bIn = db <= PLANE_EPSILON;
    if (aIn != bIn) {
      var t = 0.0;
      let denom = da - db;
      if (abs(denom) > SAT_AXIS_EPSILON) { t = clamp(da / denom, 0.0, 1.0); }
      if (count < MAX_POLY) { (*dst)[count] = a + (b - a) * t; count++; }
    }
    if (bIn && count < MAX_POLY) { (*dst)[count] = b; count++; }
    a = b;
    da = db;
  }
  return count;
}

/** Face-axis (u, v) extents: axis 0 -> (1, 2), 1 -> (0, 2), 2 -> (0, 1). */
fn faceU(k: u32) -> u32 { return select(0u, 1u, k == 0u); }
fn faceV(k: u32) -> u32 { return select(1u, 2u, k != 2u); }

fn faceManifold(A: Box, B: Box, refIsA: bool, refAxis: u32, nAB: vec3f) -> Found {
  var found: Found;
  var R = B;
  var I = A;
  if (refIsA) {
    R = A;
    I = B;
  }
  let outward = select(-nAB, nAB, refIsA);

  // Reference face
  let rs = select(-1.0, 1.0, dot(outward, R.ax[refAxis]) >= 0.0);
  let rn = R.ax[refAxis] * rs;
  let rc = R.c + rn * R.h[refAxis];
  let ru = R.ax[faceU(refAxis)];
  let rv = R.ax[faceV(refAxis)];
  let eu = R.h[faceU(refAxis)];
  let ev = R.h[faceV(refAxis)];

  // Incident face: the incident box's face most anti-parallel to the reference normal
  var incAxis = 0u;
  var bestDot = -1.0;
  for (var k = 0u; k < 3u; k++) {
    let d = abs(dot(I.ax[k], rn));
    if (d > bestDot) { bestDot = d; incAxis = k; }
  }
  let is = select(1.0, -1.0, dot(I.ax[incAxis], rn) > 0.0);
  let ic = I.c + I.ax[incAxis] * (is * I.h[incAxis]);
  let iu = I.ax[faceU(incAxis)] * I.h[faceU(incAxis)];
  let iv = I.ax[faceV(incAxis)] * I.h[faceV(incAxis)];
  var poly: array<vec3f, 8>;
  var tmp: array<vec3f, 8>;
  poly[0] = ic + iu + iv;
  poly[1] = ic - iu + iv;
  poly[2] = ic - iu - iv;
  poly[3] = ic + iu - iv;
  var n = 4u;
  n = clipPlane(&poly, n, &tmp, ru, dot(ru, rc) + eu);
  n = clipPlane(&tmp, n, &poly, -ru, dot(-ru, rc) + eu);
  n = clipPlane(&poly, n, &tmp, rv, dot(rv, rc) + ev);
  n = clipPlane(&tmp, n, &poly, -rv, dot(-rv, rc) + ev);
  if (n == 0u) { return found; }

  let prefix = (select(AXIS_FACE_B, AXIS_FACE_A, refIsA) << 24u) | (refAxis << 16u) | (incAxis << 8u);
  for (var i = 0u; i < n && found.count < MAX_CONTACTS; i++) {
    let p = poly[i];
    let dist = dot(p - rc, rn);
    if (dist > PLANE_EPSILON) { continue; }
    let onRef = p - rn * dist;
    addFound(&found, select(p, onRef, refIsA), select(onRef, p, refIsA), prefix | i);
  }
  if (found.count == 0u) { addFound(&found, support(A, nAB), support(B, -nAB), prefix); }
  return found;
}

fn supportEdge(b: Box, k: u32, dir: vec3f) -> array<vec3f, 2> {
  let k1 = (k + 1u) % 3u;
  let k2 = (k + 2u) % 3u;
  let s1 = select(-1.0, 1.0, dot(dir, b.ax[k1]) >= 0.0);
  let s2 = select(-1.0, 1.0, dot(dir, b.ax[k2]) >= 0.0);
  let c = b.c + b.ax[k1] * (b.h[k1] * s1) + b.ax[k2] * (b.h[k2] * s2);
  let e = b.ax[k] * b.h[k];
  return array<vec3f, 2>(c - e, c + e);
}

fn edgeContact(A: Box, B: Box, ia: u32, ib: u32, nAB: vec3f) -> Found {
  var found: Found;
  let ea = supportEdge(A, ia, nAB);
  let eb = supportEdge(B, ib, -nAB);
  // Closest points between the two segments
  let p0 = ea[0];
  let q0 = eb[0];
  let d1 = ea[1] - p0;
  let d2 = eb[1] - q0;
  let r = p0 - q0;
  let a = dot(d1, d1);
  let e = dot(d2, d2);
  let f = dot(d2, r);
  var s = 0.0;
  var t = 0.0;
  if (a <= SAT_AXIS_EPSILON && e <= SAT_AXIS_EPSILON) {
    // both degenerate: s = t = 0
  } else if (a <= SAT_AXIS_EPSILON) {
    t = clamp(f / e, 0.0, 1.0);
  } else {
    let c = dot(d1, r);
    if (e <= SAT_AXIS_EPSILON) {
      s = clamp(-c / a, 0.0, 1.0);
    } else {
      let b = dot(d1, d2);
      let denom = a * e - b * b;
      if (abs(denom) > SAT_AXIS_EPSILON) { s = clamp((b * f - c * e) / denom, 0.0, 1.0); }
      t = (b * s + f) / e;
      if (t < 0.0) {
        t = 0.0;
        s = clamp(-c / a, 0.0, 1.0);
      } else if (t > 1.0) {
        t = 1.0;
        s = clamp((b - c) / a, 0.0, 1.0);
      }
    }
  }
  let key = (AXIS_EDGE << 24u) | (ia << 8u) | ib;
  addFound(&found, p0 + d1 * s, q0 + d2 * t, key);
  if (found.count == 0u) { addFound(&found, support(A, nAB), support(B, -nAB), key); }
  return found;
}

// --- Spheres (GPU-only extension, ../shapes.ts) -------------------------------------------

/** Sphere against sphere: one contact, normal along the centre line. */
fn sphereSphere(A: Box, B: Box, sat: ptr<function, Sat>) -> Found {
  var found: Found;
  let d = B.c - A.c;
  let dist = length(d);
  if (dist > A.h.x + B.h.x) { return found; }
  var n = vec3f(0.0, 0.0, 1.0);
  if (dist > 0.0) { n = d / dist; }
  (*sat).n = n;
  addFound(&found, A.c + n * A.h.x, B.c - n * B.h.x, SPHERE_FEATURE);
  return found;
}

struct SphereBoxHit {
  hit: bool,
  onSphere: vec3f,
  onBox: vec3f,
  n: vec3f,  // from the sphere towards the box
}

/** Sphere S against box X: closest point of the box, or the shallowest face when inside. */
fn sphereBox(S: Box, X: Box, qX: vec4f) -> SphereBoxHit {
  var out: SphereBoxHit;
  let p = qrotate(qconj(qX), S.c - X.c);
  let q = clamp(p, -X.h, X.h);
  let r = S.h.x;
  var nLocal: vec3f;  // from the box towards the sphere, box frame
  var onBox = q;
  if (any(p != q)) {
    let d = p - q;
    let dist = length(d);
    if (dist > r) { return out; }
    nLocal = d / dist;
  } else {
    // Centre inside the box: push out through the face of least penetration
    let depth = X.h - abs(p);
    var k = 0u;
    if (depth.y < depth[k]) { k = 1u; }
    if (depth.z < depth[k]) { k = 2u; }
    let s = select(-1.0, 1.0, p[k] >= 0.0);
    nLocal = vec3f(0.0);
    nLocal[k] = s;
    onBox[k] = s * X.h[k];
  }
  let n = qrotate(qX, nLocal);
  out.hit = true;
  out.n = -n;
  out.onBox = X.c + qrotate(qX, onBox);
  out.onSphere = S.c - n * r;
  return out;
}

/** Collide boxes a and b; the contact normal (B to A) is -sat.n. */
fn collide(A: Box, B: Box, sat: ptr<function, Sat>) -> Found {
  var none: Found;
  let delta = B.c - A.c;
  var face: Sat;
  var edge: Sat;
  for (var i = 0u; i < 3u; i++) { if (!testAxis(A, B, delta, A.ax[i], AXIS_FACE_A, i, 0u, &face)) { return none; } }
  for (var i = 0u; i < 3u; i++) { if (!testAxis(A, B, delta, B.ax[i], AXIS_FACE_B, 0u, i, &face)) { return none; } }
  for (var i = 0u; i < 3u; i++) {
    for (var j = 0u; j < 3u; j++) {
      if (!testAxis(A, B, delta, cross(A.ax[i], B.ax[j]), AXIS_EDGE, i, j, &edge)) { return none; }
    }
  }
  if (!face.valid) { return none; }
  // Prefer a face axis unless an edge axis is clearly better (stabler manifolds). The demo
  // scales the edge separation by 0.95, which for penetrating boxes (negative separations)
  // favours the edge: a box sunk 0.7 into another, faces aligned, gets a single edge contact
  // and never recovers (docs/FINDINGS.md). FLAG_FACE_BIAS scales the face separation instead
  // (as Box2D does), so an edge must beat the face by a margin that grows with penetration.
  var best = face;
  if (edge.valid) {
    var edgeWins = 0.95 * edge.sep > face.sep + 0.01;
    if ((params.flags & FLAG_FACE_BIAS) != 0u) { edgeWins = edge.sep > 0.95 * face.sep + 0.01; }
    if (edgeWins) { best = edge; }
  }
  *sat = best;
  if (best.kind == AXIS_EDGE) { return edgeContact(A, B, best.ia, best.ib, best.n); }
  return faceManifold(A, B, best.kind == AXIS_FACE_A, select(best.ib, best.ia, best.kind == AXIS_FACE_A), best.n);
}

/**
 * Keep pair (a, b)'s contact points from last step, skipping SAT and clipping, when they were
 * computed no earlier than both bodies last moved beyond the reuse tolerance (refsWGSL). The
 * points keep their warm-start data; C(x-) is recomputed from the current poses. Returns
 * false when the pair must go through the narrowphase.
 */
/**
 * A contact's least normal penalty with FLAG_MASS_PENALTY: the lighter dynamic body's mass over
 * dt², its inertia term in the primal Hessian. From the demo's PENALTY_MIN the ramp (β|C| an
 * iteration) takes many steps to catch up with a heavy body, which sinks through the floor
 * meanwhile; at m/dt² a contact removes about half its error an iteration from the start,
 * whatever the mass. Not in the paper; for unit-scale bodies it is ~10³, below where their
 * penalties settle anyway. Friction rows keep the demo's ramp (Coulomb stopping distances).
 */
fn contactPenaltyMin(a: u32, b: u32) -> f32 {
  if ((params.flags & FLAG_MASS_PENALTY) == 0u) { return PENALTY_MIN; }
  let mA = select(bodies[a].size.w, 3.4e38, bodies[a].size.w <= 0.0);
  let mB = select(bodies[b].size.w, 3.4e38, bodies[b].size.w <= 0.0);
  return clamp(min(mA, mB) / (params.dt * params.dt), PENALTY_MIN, PENALTY_MAX);
}

fn reuseContacts(a: u32, b: u32) -> bool {
  let pm = hashFind(a, b);
  if (pm < 0) { return false; }
  let prev = prevManifolds[pm];
  let count = pairCount(prev);
  let generated = prev.ids.w >> 4u;
  let moved = max(bitcast<u32>(bodies[a].inertialPos.w), bitcast<u32>(bodies[b].inertialPos.w));
  if (count == 0u || generated < moved) { return false; }

  let m = atomicAdd(&counters[C_MANIFOLDS], 1u);
  if (m >= params.manifoldCapacity) {
    atomicOr(&counters[C_OVERFLOW], 4u);
    return true;
  }
  let base = atomicAdd(&counters[C_CONTACTS], count);
  if (base + count > params.contactCapacity) {
    atomicOr(&counters[C_OVERFLOW], 2u);
    manifolds[m] = Manifold(vec4u(a, b, base, prev.ids.w & ~15u), prev.geo);
    return true;
  }
  manifolds[m] = Manifold(vec4u(a, b, base, prev.ids.w), prev.geo);

  let pA = bodies[a].pos.xyz;
  let qA = bodies[a].rot;
  let pB = bodies[b].pos.xyz;
  let qB = bodies[b].rot;
  let basis = orthonormal(prev.geo.xyz);
  for (var i = 0u; i < count; i++) {
    var k = prevContacts[prev.ids.z + i];
    // C(x-) at the current poses, then the usual warm start (Eq. 19)
    let d = (qrotate(qA, k.rA) + pA) - (qrotate(qB, k.rB) + pB);
    k.c0x = dot(basis[0], d) + COLLISION_MARGIN;
    k.c0y = dot(basis[1], d);
    k.c0z = dot(basis[2], d);
    k.lam = k.lam * params.alpha * params.gamma;
    k.pen = clamp(k.pen * params.gamma, vec3f(PENALTY_MIN), vec3f(PENALTY_MAX));
    k.pen.x = max(k.pen.x, contactPenaltyMin(a, b));
    contacts[base + i] = k;
  }
  return true;
}

${e?os:`fn isHull(i: u32) -> bool { return false; }`}

@compute @workgroup_size(64)
fn narrowphase(@builtin(global_invocation_id) gid: vec3u) {
  let p = gid.x;
  if (p >= min(atomicLoad(&counters[C_PAIRS]), params.pairCapacity)) { return; }
  let a = pairs[p].x;
  let b = pairs[p].y;
  if ((params.flags & FLAG_REUSE_CONTACTS) != 0u && reuseContacts(a, b)) { return; }
  let A = makeBox(a);
  let B = makeBox(b);
  var sat: Sat;
  var found: Found;
  let sphereA = bodies[a].angVel.w == SHAPE_SPHERE;
  let sphereB = bodies[b].angVel.w == SHAPE_SPHERE;
  if (sphereA && sphereB) {
    found = sphereSphere(A, B, &sat);
  }${e?` else if (isHull(a) || isHull(b)) {
    if (sphereA || sphereB) {
      // sat.n points from A towards B
      if (sphereA) {
        let h = sphereHull(A.c, A.h.x, polyOf(b));
        sat.n = h.n;
        if (h.hit) { addFound(&found, h.onSphere, h.onBox, SPHERE_FEATURE); }
      } else {
        let h = sphereHull(B.c, B.h.x, polyOf(a));
        sat.n = -h.n;
        if (h.hit) { addFound(&found, h.onBox, h.onSphere, SPHERE_FEATURE); }
      }
    } else {
      found = collidePoly(polyOf(a), polyOf(b), &sat);
    }
  }`:``} else if (sphereA || sphereB) {
    // sat.n points from A towards B
    var h: SphereBoxHit;
    if (sphereA) {
      h = sphereBox(A, B, bodies[b].rot);
      sat.n = h.n;
      if (h.hit) { addFound(&found, h.onSphere, h.onBox, SPHERE_FEATURE); }
    } else {
      h = sphereBox(B, A, bodies[a].rot);
      sat.n = -h.n;
      if (h.hit) { addFound(&found, h.onBox, h.onSphere, SPHERE_FEATURE); }
    }
  } else {
    found = collide(A, B, &sat);
  }
  if (found.count == 0u) { return; }

  // Reserve the pair record and its consecutive contact points
  let m = atomicAdd(&counters[C_MANIFOLDS], 1u);
  if (m >= params.manifoldCapacity) {
    atomicOr(&counters[C_OVERFLOW], 4u);
    return;
  }
  let base = atomicAdd(&counters[C_CONTACTS], found.count);
  var count = found.count;
  if (base + count > params.contactCapacity) {
    atomicOr(&counters[C_OVERFLOW], 2u);
    count = 0u;
  }
  let n = -sat.n;
  manifolds[m] = Manifold(vec4u(a, b, base, count | (params.step << 4u)), vec4f(n, sqrt(bodies[a].pos.w * bodies[b].pos.w)));
  if (count == 0u) { return; }

  let qA = bodies[a].rot;
  let qB = bodies[b].rot;
  let basis = orthonormal(n);
  let anySphere = sphereA || sphereB;
  // Last step's contacts of this pair (at most 8, consecutive)
  var prevFirst = 0u;
  var prevCount = 0u;
  let pm = hashFind(a, b);
  if (pm >= 0) {
    prevFirst = prevManifolds[pm].ids.z;
    prevCount = pairCount(prevManifolds[pm]);
  }
  let matchNearest = (params.flags & FLAG_MATCH_NEAREST) != 0u;
  let minSide = min(min(min(A.h.x, A.h.y), A.h.z), min(min(B.h.x, B.h.y), B.h.z)) * 2.0;
  let penaltyMin = contactPenaltyMin(a, b);

  for (var i = 0u; i < count; i++) {
    var rA = qrotate(qconj(qA), found.xA[i] - A.c);
    var rB = qrotate(qconj(qB), found.xB[i] - B.c);
    var pen = vec3f(0.0);
    var lam = vec3f(0.0);
    var stick = 0u;

    // Warm start from last step's point with this feature; with matchNearest, fall back to
    // the pair's previous point nearest in A-local anchor position
    var j = -1;
    for (var c = prevFirst; c < prevFirst + prevCount; c++) {
      if ((prevContacts[c].key & ~STICK_BIT) == found.feature[i]) { j = i32(c); break; }
    }
    if (j < 0 && matchNearest) {
      var bestDist = NEAREST_FRACTION * minSide;
      for (var c = prevFirst; c < prevFirst + prevCount; c++) {
        let dist = length(prevContacts[c].rA - rA);
        if (dist <= bestDist) {
          bestDist = dist;
          j = i32(c);
        }
      }
    }
    if (j >= 0) {
      let prev = prevContacts[j];
      pen = prev.pen;
      lam = prev.lam;
      stick = prev.key & STICK_BIT;
      // Static friction last step: keep the old anchors. Not for spheres: their contact point
      // moves over both surfaces as they roll, and pinned anchors would rotate away with them
      if (stick != 0u && !anySphere) {
        rA = prev.rA;
        rB = prev.rB;
      }
    }

    // C(x-) in the contact basis, plus the collision margin on the normal row
    let d = (qrotate(qA, rA) + A.c) - (qrotate(qB, rB) + B.c);
    let c0 = vec3f(dot(basis[0], d) + COLLISION_MARGIN, dot(basis[1], d), dot(basis[2], d));

    // Warm start the dual variables and penalty parameters (Eq. 19)
    lam = lam * params.alpha * params.gamma;
    pen = clamp(pen * params.gamma, vec3f(PENALTY_MIN), vec3f(PENALTY_MAX));
    pen.x = max(pen.x, penaltyMin);

    contacts[base + i] = Contact(rA, found.feature[i] | stick, rB, c0.x, pen, c0.y, lam, c0.z);
  }
}
`,us=r(!1),ds=r(!0),ec=`
${s}
${n}

// Per-dispatch constants, selected with a dynamic uniform offset
struct PassConstants {
  color: u32,   // colour solved by this primal dispatch
  alpha: f32,   // stabilization for this iteration
  pad0: u32,
  pad1: u32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> bodies: array<Body>;
@group(0) @binding(2) var<storage, read_write> joints: array<Joint>;
@group(0) @binding(3) var<storage, read> info: array<vec4i>;  // type, bodyA (-1 = world), bodyB
@group(0) @binding(4) var<storage, read_write> contacts: array<Contact>;
@group(0) @binding(8) var<storage, read> manifolds: array<Manifold>;
@group(0) @binding(5) var<storage, read> adj: array<u32>;
@group(0) @binding(6) var<storage, read> color: array<u32>;
@group(0) @binding(7) var<storage, read> counters: array<u32>;
@group(1) @binding(0) var<uniform> pc: PassConstants;

fn manifoldCount() -> u32 {
  return min(counters[C_MANIFOLDS], params.manifoldCapacity);
}

/** outer(u, v): row i, column j = u[i] v[j] (WGSL matrices are column-major). */
fn outer(u: vec3f, v: vec3f) -> mat3x3f {
  return mat3x3f(u * v.x, u * v.y, u * v.z);
}

/**
 * One body's Newton system [lin crossᵀ; cross ang]·dx = rhs. cross holds row = angular
 * index, column = linear index.
 */
struct Acc {
  lin: mat3x3f,
  ang: mat3x3f,
  cross: mat3x3f,
  rLin: vec3f,
  rAng: vec3f,
}

/** Fold one constraint row in: Jacobian (l, a) w.r.t. the body, stiffness k and force f. */
fn addRow(acc: ptr<function, Acc>, l: vec3f, a: vec3f, k: f32, f: f32) {
  (*acc).lin += outer(l, l) * k;
  (*acc).ang += outer(a, a) * k;
  (*acc).cross += outer(a, l) * k;
  (*acc).rLin += l * f;
  (*acc).rAng += a * f;
}

// --- Joints and springs -----------------------------------------------------------------------

fn anchorA(k: Joint, a: i32) -> vec3f {
  if (a < 0) { return k.rA.xyz; }
  return qrotate(bodies[a].rot, k.rA.xyz) + bodies[a].pos.xyz;
}

fn rotA(a: i32) -> vec4f {
  if (a < 0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  return bodies[a].rot;
}

fn jointLinC(k: Joint, a: i32, b: i32) -> vec3f {
  return anchorA(k, a) - (qrotate(bodies[b].rot, k.rB.xyz) + bodies[b].pos.xyz);
}

/**
 * The angle lock's error: the turn from rotB to rotA·rest (the demo's qsub, 2·vec(q·rotB⁻¹)), in
 * length units by the torque arm. The identity rest gives the demo's qsub(rotA, rotB). q and -q
 * are one rotation, so the quaternion between them is taken in the hemisphere with w >= 0: the
 * short way round, and always restoring (rest, or the two bodies' quaternions, may carry either sign).
 */
fn jointAngC(k: Joint, a: i32, b: i32) -> vec3f {
  let qb = bodies[b].rot;
  var d = qmul(qmul(rotA(a), k.rest), qconj(qb) / dot(qb, qb));
  d = select(d, -d, d.w < 0.0);
  return d.xyz * 2.0 * k.lamAng.w;
}

/** Stabilized linear / angular constraints (Eq. 18 on hard rows). */
fn jointLinRows(k: Joint, a: i32, b: i32, alpha: f32) -> vec3f {
  return jointLinC(k, a, b) - select(vec3f(0.0), k.c0Lin.xyz * alpha, k.penLin.w >= HARD);
}

fn jointAngRows(k: Joint, a: i32, b: i32, alpha: f32) -> vec3f {
  return jointAngC(k, a, b) - select(vec3f(0.0), k.c0Ang.xyz * alpha, k.penAng.w >= HARD);
}

fn addJoint(acc: ptr<function, Acc>, j: u32, alpha: f32, i: u32) {
  let t = info[j].x;
  let a = info[j].y;
  let b = info[j].z;
  let k = joints[j];
  let isA = i32(i) == a;
  let sg = select(-1.0, 1.0, isA);

  if (t == T_SPRING) {
    let rAW = qrotate(bodies[a].rot, k.rA.xyz);
    let rBW = qrotate(bodies[b].rot, k.rB.xyz);
    let d = (rAW + bodies[a].pos.xyz) - (rBW + bodies[b].pos.xyz);
    let len = length(d);
    if (len <= 1.0e-6) { return; }
    let n = d / len;
    let stiffness = k.penLin.w;
    let r = select(rBW, rAW, isA);
    addRow(acc, n * sg, cross(r, n) * sg, stiffness, stiffness * (len - k.rA.w));
    return;
  }

  // Ball-socket rows
  if (dot(k.penLin.xyz, k.penLin.xyz) > 0.0) {
    let F = k.penLin.xyz * jointLinRows(k, a, b, alpha) + k.lamLin.xyz;
    // Jacobian: sg·I (linear) and skew(-rA) for A, skew(rB) for B (angular); rows below
    var r: vec3f;
    if (isA) { r = qrotate(bodies[a].rot, k.rA.xyz); }
    else { r = -qrotate(bodies[b].rot, k.rB.xyz); }
    // Row m of skew(-r): (-r) × e_m... written out: skew(v) rows (0,-vz,vy), (vz,0,-vx), (-vy,vx,0)
    let v = -r;
    addRow(acc, vec3f(sg, 0.0, 0.0), vec3f(0.0, -v.z, v.y), k.penLin.x, F.x);
    addRow(acc, vec3f(0.0, sg, 0.0), vec3f(v.z, 0.0, -v.x), k.penLin.y, F.y);
    addRow(acc, vec3f(0.0, 0.0, sg), vec3f(-v.y, v.x, 0.0), k.penLin.z, F.z);
    // Diagonally lumped geometric stiffness (Sec. 3.5): column norms of -(r·F) I + r Fᵀ
    let rf = dot(r, F);
    let g = vec3f(
      length(r * F.x - vec3f(rf, 0.0, 0.0)),
      length(r * F.y - vec3f(0.0, rf, 0.0)),
      length(r * F.z - vec3f(0.0, 0.0, rf)));
    (*acc).ang += mat3x3f(vec3f(g.x, 0.0, 0.0), vec3f(0.0, g.y, 0.0), vec3f(0.0, 0.0, g.z));
  }

  // Angle-lock rows: Jacobian sg·torqueArm·I on the angular part
  if (dot(k.penAng.xyz, k.penAng.xyz) > 0.0) {
    let F = k.penAng.xyz * jointAngRows(k, a, b, alpha) + k.lamAng.xyz;
    let s = sg * k.lamAng.w;
    addRow(acc, vec3f(0.0), vec3f(s, 0.0, 0.0), k.penAng.x, F.x);
    addRow(acc, vec3f(0.0), vec3f(0.0, s, 0.0), k.penAng.y, F.y);
    addRow(acc, vec3f(0.0), vec3f(0.0, 0.0, s), k.penAng.z, F.z);
  }
}

// --- Contacts ---------------------------------------------------------------------------------

/** What a contact needs of one body, loaded once per pair: rotation and displacement since x-. */
struct PairBody {
  index: u32,
  rot: vec4f,
  dLin: vec3f,
  dAng: vec3f,
}

fn pairBody(i: u32) -> PairBody {
  let rot = bodies[i].rot;
  return PairBody(i, rot, bodies[i].pos.xyz - bodies[i].initialPos.xyz, qsub(rot, bodies[i].initialRot));
}

/**
 * One contact point evaluated at the current poses: C, the force and the lever arms (callers
 * rebuild their own angular Jacobian rows from these; keeping all six rows live cost
 * registers, and the primal ran 60% slower on mixed piles).
 */
struct ContactEval {
  rAW: vec3f,
  rBW: vec3f,
  C: vec3f,
  F: vec3f,        // cone-clamped force
  frictionScale: f32,
  bounds: f32,
}

fn evalContact(k: Contact, basis: mat3x3f, friction: f32, A: PairBody, B: PairBody, alpha: f32) -> ContactEval {
  // Lever arms at the current rotation, as the reference does for boxes. Sphere contacts use
  // the step-start rotation instead (the Taylor point x-): a rolling sphere turns ~0.1 rad per
  // step, and a lever arm rotated with it puts a false separation into the normal row, so the
  // sphere sank through the ground while gaining energy.
  var rotA = A.rot;
  var rotB = B.rot;
  if ((k.key & ~STICK_BIT) == SPHERE_FEATURE) {
    rotA = bodies[A.index].initialRot;
    rotB = bodies[B.index].initialRot;
  }
  var e: ContactEval;
  e.rAW = qrotate(rotA, k.rA);
  e.rBW = qrotate(rotB, k.rB);

  // Taylor series approximation of C(x) about x- (Sec. 4), one row per basis vector l, with
  // angular Jacobians rA × l and rB × (-l)
  let n = basis[0];
  let t1 = basis[1];
  let t2 = basis[2];
  let keep = 1.0 - alpha;
  e.C = vec3f(
    k.c0x * keep + dot(n, A.dLin) - dot(n, B.dLin) + dot(cross(e.rAW, n), A.dAng) + dot(cross(e.rBW, -n), B.dAng),
    k.c0y * keep + dot(t1, A.dLin) - dot(t1, B.dLin) + dot(cross(e.rAW, t1), A.dAng) + dot(cross(e.rBW, -t1), B.dAng),
    k.c0z * keep + dot(t2, A.dLin) - dot(t2, B.dLin) + dot(cross(e.rAW, t2), A.dAng) + dot(cross(e.rBW, -t2), B.dAng));
  var F = k.pen * e.C + k.lam;
  // Normal pushes only; friction is clamped to the cone
  F.x = min(F.x, 0.0);
  e.bounds = abs(F.x) * friction;
  e.frictionScale = length(F.yz);
  if (e.frictionScale > e.bounds && e.frictionScale > 0.0) {
    F = vec3f(F.x, F.yz * (e.bounds / e.frictionScale));
  }
  e.F = F;
  return e;
}

// --- Warm start -------------------------------------------------------------------------------

@compute @workgroup_size(64)
fn warmStartJoints(@builtin(global_invocation_id) gid: vec3u) {
  let j = gid.x;
  if (j >= params.jointCount || info[j].x != T_JOINT) { return; }
  let k = joints[j];
  let a = info[j].y;
  let b = info[j].z;
  // Only the fields that change are stored back (not the anchors or the rests: a joint record is
  // 160 bytes, and a joint-heavy scene runs this over every one)
  joints[j].c0Lin = vec4f(jointLinC(k, a, b), 0.0);
  joints[j].c0Ang = vec4f(jointAngC(k, a, b), k.c0Ang.w);
  let decay = params.alpha * params.gamma;
  joints[j].lamLin = vec4f(k.lamLin.xyz * decay, k.lamLin.w);
  joints[j].lamAng = vec4f(k.lamAng.xyz * decay, k.lamAng.w);
  // Penalties decay, stay within bounds, and never exceed the material stiffness
  joints[j].penLin = vec4f(min(clamp(k.penLin.xyz * params.gamma, vec3f(PENALTY_MIN), vec3f(PENALTY_MAX)), vec3f(k.penLin.w)), k.penLin.w);
  joints[j].penAng = vec4f(min(clamp(k.penAng.xyz * params.gamma, vec3f(PENALTY_MIN), vec3f(PENALTY_MAX)), vec3f(k.penAng.w)), k.penAng.w);
}

/**
 * The wind on a sail (a thin plate): pressure drag ½ρC_d A (n·u)|n·u| along its normal n, u
 * the wind relative to the plate, plus skin friction along the plate (6% of that
 * coefficient), which streams a flag out downwind. The wind gusts in time and across space,
 * sideways too (a few travelling sines), so a flag lying along it still catches it and
 * ripples. The pressure is linearised implicitly in the plate's normal speed (divided by
 * 1 + dt ∂a/∂v): a light plate in real air is stiff, and explicit drag would blow up.
 */
fn windAccel(i: u32, x: vec3f, rot: vec4f, v: vec3f) -> vec3f {
  let t = f32(params.step) * params.dt;
  let w = params.wind.xyz;
  let speed = length(w);
  // Gusts travel downwind: phases in the wind's frame (a downwind, c across)
  let d = select(vec3f(1.0, 0.0, 0.0), w / speed, speed > 1e-6);
  let side = vec3f(-d.y, d.x, 0.0);
  let a = dot(x, d);
  let c = dot(x, side);
  let along = 0.5 * sin(1.1 * t - 0.35 * a + 0.2 * c) + 0.3 * sin(2.9 * t - 0.8 * a + 0.6 * x.z)
    + 0.2 * sin(6.1 * t - 1.7 * a + 1.3 * x.z + 0.9 * c);
  let across = 0.6 * sin(1.7 * t - 0.6 * a + 0.4 * x.z) + 0.4 * sin(4.3 * t - 1.3 * a - 0.7 * x.z);
  let lift = sin(2.3 * t - 0.9 * a + 1.1 * c);
  let g = params.gust.x;
  let u = w * (1.0 + g * along) + (side * (0.25 * across) + vec3f(0.0, 0.0, 0.1 * lift)) * (g * speed) - v;
  let n = qrotate(rot, vec3f(0.0, 0.0, 1.0));
  let size = bodies[i].size;
  let k = params.wind.w * size.x * size.y / size.w; // ½ρC_d A / m
  let un = dot(u, n);
  let ut = u - n * un;
  return n * (k * un * abs(un) / (1.0 + 2.0 * params.dt * k * abs(un))) + ut * (0.06 * k * length(ut));
}

@compute @workgroup_size(64)
fn warmStartBodies(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.bodyCount) { return; }
  // Field-wise loads and stores: only the poses change (whole-record copies moved 320 bytes)
  let pos = bodies[i].pos;
  let rot = bodies[i].rot;
  let vel = bodies[i].vel;
  let angVel = bodies[i].angVel.xyz;
  let dt = params.dt;
  let g = params.gravity;
  let dynamic = bodies[i].size.w > 0.0;

  // Inertial target (Eq. 2), with the wind's push on sails as a second external force
  var inertialPos = pos.xyz + vel.xyz * dt;
  if (dynamic) { inertialPos += params.up.xyz * (g * (dt * dt)); }
  if (dynamic && bodies[i].angVel.w == SHAPE_SAIL) { inertialPos += windAccel(i, pos.xyz, rot, vel.xyz) * (dt * dt); }
  bodies[i].inertialPos = vec4f(inertialPos, bodies[i].inertialPos.w);
  bodies[i].inertialRot = qadd(rot, angVel * dt);

  // Adaptive warm start (original VBD paper), along up; vel.w holds last step's velocity along up. With
  // FLAG_START_AT_REST a body slower than REST_SPEED starts from x- instead: at few
  // iterations a resting stack never corrects the extrapolated guess, which pumps tall walls
  // until they buckle (docs/FINDINGS.md, Stage 8m)
  var w = 0.0;
  if (abs(g) > 0.0) { w = clamp((dot(vel.xyz, params.up.xyz) - vel.w) / dt * sign(g) / abs(g), 0.0, 1.0); }
  let slow = length(vel.xyz) + length(angVel) * bodies[i].moment.w < REST_SPEED;
  let atRest = (params.flags & FLAG_START_AT_REST) != 0u && slow;

  bodies[i].initialPos = pos;
  bodies[i].initialRot = rot;
  if (dynamic && !atRest) {
    bodies[i].pos = vec4f(pos.xyz + vel.xyz * dt + params.up.xyz * (g * (w * dt * dt)), pos.w);
    bodies[i].rot = qadd(rot, angVel * dt);
  }
  // A fixed body with a velocity is kinematic: it moves by it over the step, from where it
  // started (initialPos), so what it touches sees it slide and is pushed and carried along
  if (!dynamic && (any(vel.xyz != vec3f(0.0)) || any(angVel != vec3f(0.0)))) {
    bodies[i].pos = vec4f(pos.xyz + vel.xyz * dt, pos.w);
    bodies[i].rot = qadd(rot, angVel * dt);
  }
}

// --- Primal: one colour -----------------------------------------------------------------------

/** A partial system per body slot handed between lanes (primal). */
var<workgroup> partials: array<Acc, 32>;

/**
 * One colour's bodies, lanesFor(colour size) threads per body: each lane accumulates every
 * lanes-th adjacency entry, the partial systems are summed in workgroup memory (halving the
 * lanes each round), and lane 0 solves. Bodies of one colour share no constraint, so writing
 * poses in place never races with a neighbour's read (bodies left clashing by the colouring
 * are the only, counted, exception).
 */
@compute @workgroup_size(64)
fn primal(@builtin(local_invocation_id) lid: vec3u, @builtin(workgroup_id) wid: vec3u) {
  let start = color[params.colorStartOffset + pc.color];
  let count = color[params.colorStartOffset + pc.color + 1u] - start;
  let lanes = lanesFor(count);
  let slot = lid.x / lanes;
  let lane = lid.x % lanes;
  let k = wid.x * (64u / lanes) + slot;
  let live = k < count;
  var i = 0u;
  var acc: Acc;
  if (live) {
    i = color[params.colorBodiesOffset + start + k];
    acc = accumulate(i, lane, lanes);
  }
  // Lanes s..2s-1 hand their sums to lanes 0..s-1 (constant bounds keep the barriers uniform)
  for (var s = 4u; s > 0u; s >>= 1u) {
    let merging = s < lanes;
    if (merging && lane >= s && lane < 2u * s) { partials[slot * s + lane - s] = acc; }
    workgroupBarrier();
    if (merging && lane < s) {
      let other = partials[slot * s + lane];
      acc.lin += other.lin;
      acc.ang += other.ang;
      acc.cross += other.cross;
      acc.rLin += other.rLin;
      acc.rAng += other.rAng;
    }
    workgroupBarrier();
  }
  if (live && lane == 0u) { finishBody(i, acc); }
}

/**
 * Body i's Newton system from adjacency entries lane, lane + lanes, ... (lane 0 also adds the
 * inertia terms); lanes > 1 split a body's constraints across threads.
 */
fn accumulate(i: u32, lane: u32, lanes: u32) -> Acc {
  let pos = bodies[i].pos;
  let rot = bodies[i].rot;
  let dt2 = params.dt * params.dt;
  let m = bodies[i].size.w / dt2;
  let I = bodies[i].moment.xyz / dt2;
  var acc: Acc;
  if (lane == 0u) {
    acc.lin = mat3x3f(vec3f(m, 0.0, 0.0), vec3f(0.0, m, 0.0), vec3f(0.0, 0.0, m));
    acc.ang = mat3x3f(vec3f(I.x, 0.0, 0.0), vec3f(0.0, I.y, 0.0), vec3f(0.0, 0.0, I.z));
    acc.rLin = m * (pos.xyz - bodies[i].inertialPos.xyz);
    acc.rAng = I * qsub(rot, bodies[i].inertialRot);
  }

  // One flat loop over joints and contact points: each iteration handles one point, loading
  // its pair when the previous pair runs out. Only what the point needs stays live across
  // iterations (partner and own rotation/displacement, the normal): live registers limit
  // how many threads hide memory latency, and mixed piles run in small, latency-bound
  // per-colour dispatches.
  var e = adj[i] + lane;
  let end = adj[i + 1u];
  var c = 0u;
  var cEnd = 0u;
  var A: PairBody;
  var B: PairBody;
  var normal = vec3f(0.0);
  var friction = 0.0;
  var isA = false;
  loop {
    if (c == cEnd) {
      if (e >= end) { break; }
      let id = adj[params.adjListOffset + e];
      e += lanes;
      if (id < params.jointCount) {
        addJoint(&acc, id, pc.alpha, i);
        continue;
      }
      let mf = manifolds[id - params.jointCount];
      isA = i == mf.ids.x;
      A = pairBody(mf.ids.x);
      B = pairBody(mf.ids.y);
      normal = mf.geo.xyz;
      friction = mf.geo.w;
      c = mf.ids.z;
      cEnd = mf.ids.z + pairCount(mf);
      if (c == cEnd) { continue; }
    }
    let k = contacts[c];
    c++;
    let basis = orthonormal(normal);
    let ev = evalContact(k, basis, friction, A, B, pc.alpha);
    // This body's rows: linear ±l, angular r × (±l)
    let sg = select(-1.0, 1.0, isA);
    let r = select(ev.rBW, ev.rAW, isA);
    let l0 = basis[0] * sg;
    let l1 = basis[1] * sg;
    let l2 = basis[2] * sg;
    addRow(&acc, l0, cross(r, l0), k.pen.x, ev.F.x);
    addRow(&acc, l1, cross(r, l1), k.pen.y, ev.F.y);
    addRow(&acc, l2, cross(r, l2), k.pen.z, ev.F.z);
  }
  return acc;
}

/** Solve body i's 6x6 system and apply the update (Eq. 4). */
fn finishBody(i: u32, acc: Acc) {
  let pos = bodies[i].pos;
  let rot = bodies[i].rot;
  // LDLᵀ solve of the 6x6 SPD system (maths.h solve), lower triangle only. Each pivot is floored
  // at 1e-5 of its diagonal: in f32 a direction held only by a light body's inertia, under
  // contacts near PENALTY_MAX (a sliver on its edge under a slab), cancels to noise and can come
  // out negative, and the step then climbs until the body is Inf, then NaN. The floor stiffens
  // just that direction, and only when it is that ill-conditioned (pivot.gpu.test.ts).
  let A11 = acc.lin[0][0];
  let A21 = acc.lin[0][1]; let A22 = acc.lin[1][1];
  let A31 = acc.lin[0][2]; let A32 = acc.lin[1][2]; let A33 = acc.lin[2][2];
  let A41 = acc.cross[0][0]; let A42 = acc.cross[1][0]; let A43 = acc.cross[2][0]; let A44 = acc.ang[0][0];
  let A51 = acc.cross[0][1]; let A52 = acc.cross[1][1]; let A53 = acc.cross[2][1]; let A54 = acc.ang[0][1]; let A55 = acc.ang[1][1];
  let A61 = acc.cross[0][2]; let A62 = acc.cross[1][2]; let A63 = acc.cross[2][2]; let A64 = acc.ang[0][2]; let A65 = acc.ang[1][2]; let A66 = acc.ang[2][2];

  let D1 = A11;
  let L21 = A21 / D1;
  let L31 = A31 / D1;
  let L41 = A41 / D1;
  let L51 = A51 / D1;
  let L61 = A61 / D1;
  let D2 = max(A22 - L21 * L21 * D1, A22 * PIVOT_FLOOR);
  let L32 = (A32 - L21 * L31 * D1) / D2;
  let L42 = (A42 - L21 * L41 * D1) / D2;
  let L52 = (A52 - L21 * L51 * D1) / D2;
  let L62 = (A62 - L21 * L61 * D1) / D2;
  let D3 = max(A33 - (L31 * L31 * D1 + L32 * L32 * D2), A33 * PIVOT_FLOOR);
  let L43 = (A43 - L31 * L41 * D1 - L32 * L42 * D2) / D3;
  let L53 = (A53 - L31 * L51 * D1 - L32 * L52 * D2) / D3;
  let L63 = (A63 - L31 * L61 * D1 - L32 * L62 * D2) / D3;
  let D4 = max(A44 - (L41 * L41 * D1 + L42 * L42 * D2 + L43 * L43 * D3), A44 * PIVOT_FLOOR);
  let L54 = (A54 - L41 * L51 * D1 - L42 * L52 * D2 - L43 * L53 * D3) / D4;
  let L64 = (A64 - L41 * L61 * D1 - L42 * L62 * D2 - L43 * L63 * D3) / D4;
  let D5 = max(A55 - (L51 * L51 * D1 + L52 * L52 * D2 + L53 * L53 * D3 + L54 * L54 * D4), A55 * PIVOT_FLOOR);
  let L65 = (A65 - L51 * L61 * D1 - L52 * L62 * D2 - L53 * L63 * D3 - L54 * L64 * D4) / D5;
  let D6 = max(A66 - (L61 * L61 * D1 + L62 * L62 * D2 + L63 * L63 * D3 + L64 * L64 * D4 + L65 * L65 * D5), A66 * PIVOT_FLOOR);

  let y1 = acc.rLin.x;
  let y2 = acc.rLin.y - L21 * y1;
  let y3 = acc.rLin.z - L31 * y1 - L32 * y2;
  let y4 = acc.rAng.x - L41 * y1 - L42 * y2 - L43 * y3;
  let y5 = acc.rAng.y - L51 * y1 - L52 * y2 - L53 * y3 - L54 * y4;
  let y6 = acc.rAng.z - L61 * y1 - L62 * y2 - L63 * y3 - L64 * y4 - L65 * y5;

  let w3 = y6 / D6;
  let w2 = y5 / D5 - L65 * w3;
  let w1 = y4 / D4 - L54 * w2 - L64 * w3;
  let v3 = y3 / D3 - L43 * w1 - L53 * w2 - L63 * w3;
  let v2 = y2 / D2 - L32 * v3 - L42 * w1 - L52 * w2 - L62 * w3;
  let v1 = y1 / D1 - L21 * v2 - L31 * v3 - L41 * w1 - L51 * w2 - L61 * w3;

  // dx = -A⁻¹ rhs (Eq. 4)
  bodies[i].pos = vec4f(pos.xyz - vec3f(v1, v2, v3), pos.w);
  bodies[i].rot = qadd(rot, -vec3f(w1, w2, w3));
}

// --- Dual -------------------------------------------------------------------------------------

fn dualJoint(j: u32) {
  let t = info[j].x;
  if (t != T_JOINT) { return; }
  let a = info[j].y;
  let b = info[j].z;
  let k = joints[j];
  let alpha = pc.alpha;
  var penLin = k.penLin;
  var penAng = k.penAng;
  var lamLin = k.lamLin;
  var lamAng = k.lamAng;
  if (dot(penLin.xyz, penLin.xyz) > 0.0) {
    let C = jointLinRows(k, a, b, alpha);
    if (penLin.w >= HARD) { lamLin = vec4f(penLin.xyz * C + lamLin.xyz, lamLin.w); }
    penLin = vec4f(min(penLin.xyz + abs(C) * params.betaLin, vec3f(min(penLin.w, PENALTY_MAX))), penLin.w);
  }
  let frac = lamLin.w;
  let limit = abs(frac);
  var yielded = false;
  if (dot(penAng.xyz, penAng.xyz) > 0.0) {
    let C = jointAngRows(k, a, b, alpha);
    if (penAng.w >= HARD) {
      lamAng = vec4f(penAng.xyz * C + lamAng.xyz, lamAng.w);
      // Yield (a plastic joint, see layout.ts J_YIELD): the force asked of a rigid angle lock
      // is past yield but short of fracture, so the bend becomes the new rest (the error and
      // the step's reference error with it: else stabilization, Eq. 18, would pull 99% of the
      // bend back) and the force carried is cut back to yield. Perfectly plastic: the joint
      // holds the bend with nothing more than yield, and lets the rest go on bending.
      let yieldForce = k.c0Ang.w;
      if (yieldForce < BIG) {
        let force = length(lamAng.xyz);
        if (force > yieldForce && !(limit < BIG && force > limit)) {
          lamAng = vec4f(lamAng.xyz * (yieldForce / force), lamAng.w);
          yielded = true;
        }
      }
    }
    // A yielding row is at its bound, as a clamped force: its penalty is not ramped
    if (!yielded) {
      penAng = vec4f(min(penAng.xyz + abs(C) * params.betaAng, vec3f(min(penAng.w, PENALTY_MAX))), penAng.w);
    }
  }
  // A joint that gave moves its rest to where the bodies are. If it has then bent past its limit
  // (layout.ts J_BREAK_BEND: the turn from the rest it started with to this one) it breaks, which
  // is how a sustained overload tears a plastic joint: yield cuts its force back before the
  // fracture test below sees more than a sudden jump
  var rest = k.rest;
  var bentOff = false;
  if (yielded) {
    rest = normalize(qmul(qconj(rotA(a)), bodies[b].rot));
    if (k.rB.w < BIG) {
      let d = qmul(qconj(k.restStart), rest);
      bentOff = 2.0 * atan2(length(d.xyz), abs(d.w)) > k.rB.w;
    }
  }
  // Fracture: the joint stops acting for good (the CPU deletes it). A negative threshold (not in
  // the paper: GpuSolver3D.appendJoints) breaks on the linear force too, at the same limit
  let linear = frac < 0.0 && dot(lamLin.xyz, lamLin.xyz) > limit * limit;
  if ((limit < BIG && (dot(lamAng.xyz, lamAng.xyz) > limit * limit || linear)) || bentOff) {
    penLin = vec4f(0.0);
    penAng = vec4f(0.0);
    lamLin = vec4f(0.0, 0.0, 0.0, frac);
    lamAng = vec4f(0.0, 0.0, 0.0, lamAng.w);
  }
  joints[j].penLin = penLin;
  joints[j].penAng = penAng;
  joints[j].lamLin = lamLin;
  joints[j].lamAng = lamAng;
  if (yielded) {
    joints[j].rest = rest;
    joints[j].c0Ang = vec4f(0.0, 0.0, 0.0, k.c0Ang.w);
  }
}

fn dualManifold(m: u32) {
  let mf = manifolds[m];
  let A = pairBody(mf.ids.x);
  let B = pairBody(mf.ids.y);
  let basis = orthonormal(mf.geo.xyz);
  let end = mf.ids.z + pairCount(mf);
  for (var c = mf.ids.z; c < end; c++) {
    let k = contacts[c];
    let e = evalContact(k, basis, mf.geo.w, A, B, pc.alpha);
    // Write back only what changes (lambda, penalty, stick): the dual is bandwidth-bound
    contacts[c].lam = e.F;
    // Ramp the penalty where the force is within its bounds (Eq. 16)
    var pen = k.pen;
    if (e.F.x < 0.0) { pen.x = min(pen.x + params.betaLin * abs(e.C.x), PENALTY_MAX); }
    if (e.frictionScale <= e.bounds) {
      pen.y = min(pen.y + params.betaLin * abs(e.C.y), PENALTY_MAX);
      pen.z = min(pen.z + params.betaLin * abs(e.C.z), PENALTY_MAX);
      let stick = length(e.C.yz) < STICK_THRESH;
      contacts[c].key = (k.key & ~STICK_BIT) | select(0u, STICK_BIT, stick);
    }
    contacts[c].pen = pen;
  }
}

/** Dual update of every constraint: joints first, then contact pairs (one dispatch). */
@compute @workgroup_size(64)
fn dual(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid.x;
  if (id < params.jointCount) { dualJoint(id); }
  else if (id - params.jointCount < manifoldCount()) { dualManifold(id - params.jointCount); }
}

@compute @workgroup_size(64)
fn updateVelocities(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.bodyCount) { return; }
  // This step's starting velocity along up, for the next step's adaptive warm start
  let prevUp = dot(bodies[i].vel.xyz, params.up.xyz);
  if (bodies[i].size.w > 0.0) {
    bodies[i].vel = vec4f((bodies[i].pos.xyz - bodies[i].initialPos.xyz) / params.dt, prevUp);
    bodies[i].angVel = vec4f(qsub(bodies[i].rot, bodies[i].initialRot) / params.dt, bodies[i].angVel.w);
  } else {
    bodies[i].vel.w = prevUp;
  }
}
`;function tc(e,t){let n=0,r=e.length-1;for(;n<r;){let i=e[t],a=n,o=r;do{for(;e[a]<i;)a++;for(;i<e[o];)o--;if(a<=o){let t=e[a];e[a]=e[o],e[o]=t,a++,o--}}while(a<=o);o<t&&(n=a),t<a&&(r=o)}return e[t]}function nc(e){let t=e.length,n=t>0?tc(e,t>>1):1,r=0;for(let i=0;i<t;i++)e[i]<=2*n&&(r=Math.max(r,e[i]));return t>64&&(r=Math.max(r,tc(e,t-64-1))),r}var Z=e=>e===1/0?ls:e===-1/0?-ls:e,Q=e=>Math.ceil(e/64),rc=e=>2**Math.ceil(Math.log2(Math.max(e,2)));function ic(e){e[11]=ls,e[23]=ls,e[31]=ls,e[35]=1,e[39]=1}function ac(e,t){let n=e.length===4?Math.hypot(e[0],e[1],e[2],e[3]):NaN;if(!(n>0)||!Number.isFinite(n))throw Error(`${t}: a rotation is four finite numbers (x, y, z, w), not all zero`);return[e[0]/n,e[1]/n,e[2]/n,e[3]/n]}function oc(e,t){if(e!==1/0&&!(e>=0&&e<=Math.PI))throw Error(`${t}: breakBend is an angle from 0 to π (rad), not ${e}`)}var sc=8,cc=3,lc=8,uc=1.6,dc=.8,el=2,tl=[0,0,1],nl=()=>({...ao(),matchNearest:!0,faceBias:!0,reuseContacts:!0,startAtRest:!0,massPenalty:!0,windSpeed:0,windAngle:0,windGust:.4,windPressure:.72,up:[0,1,0]}),rl=.001,$=()=>GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,il=class{device;params=nl();bodyCount=0;bodyCapacity;bodies=[];hulls;hullBuffer;get hullStorage(){return this.hullBuffer}hullCapacity=4096;hullTop=0;hullSlots=new Map;contactShaders;hullShaders=!1;hullFree=[];refToGpu;jointCount=0;jointCapacity=0;info=new Int32Array;pairCapacity=0;manifoldCapacity=0;contactCapacity=0;colorCap=12;fixedColors=null;primalLanes=[2**31,2**15,4096];splitPasses=!1;shrinkVotes=0;colorRounds;get colorHistOffset(){return 3*this.bodyCapacity+65}bodyBuffer;ownsBodyBuffer;jointBuffer;infoBuffer;contactBuffers;manifoldBuffers;pairBuffer;tableBuffer;gridBuffer;staticBuffer=null;filterBuffer;get filterStorage(){return this.filterBuffer}counterBuffer;get contactStorage(){let e=1-this.parity;return{manifolds:this.manifoldBuffers[e],contacts:this.contactBuffers[e],counters:this.counterBuffer}}argsBuffer;adjBuffer=null;colorBuffer;paramsBuffer;refBuffer;stepCount=0;passBuffer=null;passEntries=0;parity=0;tableSize;hashSize=0;cellSize=1;maxSmallRadius=0;largeCount=0;noCollideCount=0;radiiDirty=!0;noCollideDirty=!0;large=[];entries=[];pendingEntries=[];releasedSlots=new Set;freeSlots=[];layouts;pipes={};groups;passGroup=null;gridScan;colorHistScan;colorGroups;adjScan=null;timing;timingCallback=null;timingBusy=!1;destroyed=!1;constructor(e,t,n={}){this.device=e;let{dt:r,gravity:i,iterations:o,alpha:s,betaLin:c,betaAng:l,gamma:u}=t;if(Object.assign(this.params,{dt:r,gravity:i,iterations:o,alpha:s,betaLin:c,betaAng:l,gamma:u,up:tl}),this.bodyCount=t.bodies.length,this.colorRounds=n.colorRounds??16,this.ownsBodyBuffer=!n.bodyBuffer,this.bodyCapacity=n.bodyBuffer?Math.floor(n.bodyBuffer.size/160):Math.max(n.bodyCapacity??this.bodyCount+1024,this.bodyCount,1),this.bodyCapacity<this.bodyCount)throw Error(`body buffer too small`);this.bodyBuffer=n.bodyBuffer??e.createBuffer({label:`bodies 3d`,size:(e=>Math.max(e,1)*40*4)(this.bodyCapacity),usage:$()}),this.filterBuffer=e.createBuffer({label:`collision filters`,size:Math.max(this.bodyCapacity,1)*8,usage:$()}),e.queue.writeBuffer(this.filterBuffer,0,new Uint32Array(Math.max(this.bodyCapacity,1)*2).fill(0xffffffff));let f=this.bodyCapacity;this.tableSize=rc(2*f),this.gridBuffer=e.createBuffer({label:`grid 3d`,size:(2*this.tableSize+1+4*f)*4,usage:$()}),this.counterBuffer=e.createBuffer({label:`counters`,size:64,usage:$()}),this.argsBuffer=e.createBuffer({label:`indirect args`,size:816,usage:$()|GPUBufferUsage.INDIRECT}),this.colorGroups=Math.ceil(f/256),this.colorBuffer=e.createBuffer({label:`colours`,size:(3*f+65+64*this.colorGroups+1)*4,usage:$()}),this.paramsBuffer=e.createBuffer({label:`params 3d`,size:176,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),this.refBuffer=e.createBuffer({label:`reference poses`,size:f*32,usage:$()}),this.hulls=(n.hulls??!0)&&e.limits.maxStorageBuffersPerShaderStage>=9,this.hullBuffer=e.createBuffer({label:`hulls`,size:this.hullCapacity*16,usage:$()}),e.queue.writeBuffer(this.colorBuffer,0,new Uint32Array(f).fill(255));let p=2*a.length;this.timing=e.features.has(`timestamp-query`)?{querySet:e.createQuerySet({type:`timestamp`,count:p}),resolve:e.createBuffer({size:p*8,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC}),read:e.createBuffer({size:p*8,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})}:null,this.layouts=this.createLayouts(),this.createPipelines(n.shaders??{}),this.gridScan=new nt(e,this.gridBuffer,0,this.tableSize+1),this.colorHistScan=new nt(e,this.colorBuffer,this.colorHistOffset,64*this.colorGroups+1);let m=n.spatialSort===!1?t.bodies.map((e,t)=>t):function(e){let t=[1/0,1/0,1/0],n=[-1/0,-1/0,-1/0];for(let r of e)for(let e=0;e<3;e++)t[e]=Math.min(t[e],r.positionLin[e]),n[e]=Math.max(n[e],r.positionLin[e]);let r=e=>{let t=e&1023;return t=(t|t<<16)&50331903,t=(t|t<<8)&50393103,t=(t|t<<4)&51130563,t=(t|t<<2)&0x9249249},i=e.map(e=>{let i=[0,1,2].map(r=>Math.min(1023,Math.floor((e.positionLin[r]-t[r])/Math.max(n[r]-t[r],1e-9)*1024)));return(r(i[0])|r(i[1])<<1|r(i[2])<<2)>>>0});return e.map((e,t)=>t).sort((e,t)=>i[e]-i[t]||e-t)}(t.bodies);this.refToGpu=new Int32Array(m.length),m.forEach((e,t)=>this.refToGpu[e]=t);let h=new Map(t.bodies.map((e,t)=>[e,this.refToGpu[t]])),g=t.forces.filter(e=>e instanceof dn||e instanceof er);for(let e of t.forces){if(!(e instanceof tr))continue;let t=h.get(e.bodyA),n=h.get(e.bodyB);this.pendingEntries.push([Math.max(t,n),Math.min(t,n),0xffffffff])}this.allocateJoints(Math.max(g.length+256,n.capacity?.joints??0));for(let e of g)this.writeJoint(this.jointCount++,e,h);let _=new Int32Array(t.bodies.length),{pairs:v,touching:y}=function(e,t){let n=e.length,r=e.map(e=>[0,1,2].map(t=>{let n=[0,0,0];return n[t]=1,P(d(),e.positionAng,n)})),i=e.map((e,t)=>{if(ts(e))return[e.radius,e.radius,e.radius];let n=[0,0,0];for(let i=0;i<3;i++)for(let a=0;a<3;a++)n[a]+=e.size[i]*.5*Math.abs(r[t][i][a]);return n}),a=nc(Float64Array.from(e,e=>e.radius)),o=Math.max(2*a,.001),s=(t,n)=>{let r=e[t],a=e[n];if(r.mass<=0&&a.mass<=0)return!1;let o=[0,1,2].map(e=>r.positionLin[e]-a.positionLin[e]),s=r.radius+a.radius;return o[0]*o[0]+o[1]*o[1]+o[2]*o[2]>s*s?!1:o.every((e,r)=>Math.abs(e)<=i[t][r]+i[n][r])},c=(e,t)=>e[0]*t[0]+e[1]*t[1]+e[2]*t[2],l=(t,n)=>{let i=e[t],a=e[n],o=[0,1,2].map(e=>a.positionLin[e]-i.positionLin[e]),[s,l]=[ts(i),ts(a)];if(s&&l)return Math.hypot(o[0],o[1],o[2])<=i.radius+a.radius+rl;if(s||l){let[l,u,d]=s?[n,i.radius,-1]:[t,a.radius,1],f=0;for(let t=0;t<3;t++){let n=Math.abs(d*c(o,r[l][t]))-e[l].size[t]*.5;n>0&&(f+=n*n)}return f<=(u+rl)**2}let u=(t,n)=>e[t].size[0]*.5*Math.abs(c(r[t][0],n))+e[t].size[1]*.5*Math.abs(c(r[t][1],n))+e[t].size[2]*.5*Math.abs(c(r[t][2],n)),d=e=>{let r=Math.hypot(e[0],e[1],e[2]);return r<1e-6?!1:Math.abs(c(o,e))-u(t,e)-u(n,e)>rl*r};for(let e=0;e<3;e++)if(d(r[t][e])||d(r[n][e]))return!1;for(let e of r[t])for(let t of r[n])if(d([e[1]*t[2]-e[2]*t[1],e[2]*t[0]-e[0]*t[2],e[0]*t[1]-e[1]*t[0]]))return!1;return!0},u=new Set,f=new Map,p=(e,t,n)=>(e*73856093^t*19349663^n*83492791)>>>0,m=t=>[0,1,2].map(n=>Math.floor(e[t].positionLin[n]/o));for(let t=0;t<n;t++){if(e[t].radius>a){u.add(t);continue}let[n,r,i]=m(t),o=p(n,r,i),s=f.get(o);s?s.push(t):f.set(o,[t])}let h=0,g=0;for(let e=0;e<n;e++){if(u.has(e))continue;let[n,r,i]=m(e);for(let a=-1;a<=1;a++)for(let o=-1;o<=1;o++)for(let c=-1;c<=1;c++)for(let u of f.get(p(n+c,r+o,i+a))??[])u<e&&s(e,u)&&(h++,l(e,u)&&(g++,t[e]++,t[u]++))}for(let e of u)for(let r=0;r<n;r++)r!==e&&(!u.has(r)||r<e)&&s(e,r)&&(h++,l(e,r)&&(g++,t[e]++,t[r]++));return{pairs:h,touching:g}}(t.bodies,_),b=new Map(t.bodies.map((e,t)=>[e,t]));for(let e of g)e.bodyA&&_[b.get(e.bodyA)]++,_[b.get(e.bodyB)]++;let x=0;t.bodies.forEach((e,t)=>{e.mass>0&&(x=Math.max(x,_[t]))}),this.colorCap=Math.min(64,Math.max(lc,x+1+cc,n.capacity?.colors??0));let S=n.capacity??{};this.allocateContacts(Math.max(8192,4*f,sc*y,S.contacts??0),Math.max(4096,4*f,2*v,S.pairs??0),Math.max(4096,f,uc*y,S.manifolds??0)),this.writeBodies(0,m.map(e=>t.bodies[e]))}gpuIndex(e){return e<this.refToGpu.length?this.refToGpu[e]:e}createLayouts(){let e=this.device,t=(t,n)=>e.createBindGroupLayout({label:t,entries:n.map((e,t)=>({binding:t,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}))}),n=`read-only-storage`,r=`storage`,i=`uniform`;return{broad:t(`broadphase 3d`,[i,n,r,r,r,n,n,n]),contacts:t(`contacts 3d`,[i,n,n,r,n,r,n,r,r,...this.hulls?[n]:[]]),topo:t(`topology 3d`,[i,n,n,n,n,r,r,r]),solve:t(`solve 3d`,[i,r,r,n,r,n,n,n,n]),pass:e.createBindGroupLayout({label:`pass`,entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:`uniform`,hasDynamicOffset:!0,minBindingSize:16}}]}),args:t(`args 3d`,[i,n,n,r]),refs:t(`refs 3d`,[i,r,r])}}createPipelines(e){let t=this.device,n=(e,n,r)=>{let i=t.createShaderModule({code:e}),a=t.createPipelineLayout({bindGroupLayouts:n});for(let e of r)this.pipes[e]=t.createComputePipeline({label:e,layout:a,compute:{module:i,entryPoint:e}})},r=this.layouts;n(cs,[r.broad],[`beginFrame`,`gridCount`,`gridScatter`,`findPairs`]),n(ss,[r.refs],[`updateRefs`]),n(e.contacts??us,[r.contacts],[`hashInsert`,`narrowphase`]),this.contactShaders={make:e=>n(e,[r.contacts],[`hashInsert`,`narrowphase`]),custom:!!e.contacts},n(rt(s,c),[r.topo],[`degreeJoints`,`degreeContacts`,`fillJoints`,`fillContacts`,`sortAdjacency`,`colorCompact`,`colorMark`,`colorRoundAB`,`colorRoundBA`,`colorCount`,`colorStarts`,`colorScatter`]),n(e.solve??ec,[r.solve,r.pass],[`warmStartJoints`,`warmStartBodies`,`primal`,`dual`,`updateVelocities`]),n(i(s,u),[r.args],[`argsPrev`,`argsPairs`,`argsContacts`,`argsColors`])}allocateJoints(e){let t=this.device,n=t.createBuffer({label:`joints 3d`,size:Math.max(e,1)*40*4,usage:$()}),r=t.createBuffer({label:`joint info`,size:Math.max(e,1)*16,usage:$()});if(this.jointBuffer){let e=t.createCommandEncoder();e.copyBufferToBuffer(this.jointBuffer,0,n,0,this.jointCapacity*40*4),e.copyBufferToBuffer(this.infoBuffer,0,r,0,this.jointCapacity*16),t.queue.submit([e.finish()]),this.jointBuffer.destroy(),this.infoBuffer.destroy()}let i=new Int32Array(e*4);i.set(this.info.subarray(0,Math.min(this.info.length,i.length))),this.info=i,this.jointBuffer=n,this.infoBuffer=r,this.jointCapacity=e,this.contactBuffers&&this.rebuildBindings()}allocateContacts(e,t,n){let r=this.device,i=r.limits.maxStorageBufferBindingSize,a=Math.min(Math.ceil(e),Math.floor(i/64)),o=Math.min(Math.ceil(t),Math.floor(i/8)),s=Math.min(Math.ceil(n),o,Math.floor(i/32)),c={contacts:this.contactBuffers,manifolds:this.manifoldBuffers,contactCapacity:this.contactCapacity,manifoldCapacity:this.manifoldCapacity};for(let e of[this.pairBuffer,this.tableBuffer])e?.destroy();if(this.contactCapacity=a,this.pairCapacity=o,this.manifoldCapacity=s,this.hashSize=rc(2*s),this.pairBuffer=r.createBuffer({label:`pairs`,size:o*8,usage:$()}),this.tableBuffer=r.createBuffer({label:`manifold hash`,size:this.hashSize*4,usage:$()}),this.contactBuffers=[0,1].map(e=>r.createBuffer({label:`contacts 3d ${e}`,size:a*16*4,usage:$()})),this.manifoldBuffers=[0,1].map(e=>r.createBuffer({label:`manifolds 3d ${e}`,size:s*8*4,usage:$()})),c.contacts){let e=r.createCommandEncoder(),t=Math.min(c.contactCapacity,a)*16*4,n=Math.min(c.manifoldCapacity,s)*8*4;c.contacts.forEach((n,r)=>e.copyBufferToBuffer(n,0,this.contactBuffers[r],0,t)),c.manifolds.forEach((t,r)=>e.copyBufferToBuffer(t,0,this.manifoldBuffers[r],0,n)),r.queue.submit([e.finish()]),[...c.contacts,...c.manifolds].forEach(e=>e.destroy())}this.rebuildBindings()}rebuildBindings(){let e=this.device,t=this.bodyCapacity;this.adjBuffer?.destroy(),this.adjBuffer=e.createBuffer({label:`adjacency`,size:(2*t+1+2*(this.jointCapacity+this.manifoldCapacity))*4,usage:$()}),this.adjScan?.destroy(),this.adjScan=new nt(e,this.adjBuffer,0,this.bodyCount+1),this.staticBuffer??=e.createBuffer({label:`statics`,size:16,usage:$()});let n=(t,n)=>e.createBindGroup({layout:t,entries:n.map((e,t)=>({binding:t,resource:{buffer:e}}))}),r=this.paramsBuffer,[i,a]=this.contactBuffers,[o,s]=this.manifoldBuffers,c=this.adjBuffer,l=this.tableBuffer,u=this.counterBuffer;this.groups={broad:n(this.layouts.broad,[r,this.bodyBuffer,this.gridBuffer,this.pairBuffer,u,this.staticBuffer,this.jointBuffer,this.filterBuffer]),contacts:[n(this.layouts.contacts,[r,this.bodyBuffer,this.pairBuffer,i,a,o,s,l,u,...this.hulls?[this.hullBuffer]:[]]),n(this.layouts.contacts,[r,this.bodyBuffer,this.pairBuffer,a,i,s,o,l,u,...this.hulls?[this.hullBuffer]:[]])],topo:[o,s].map(e=>n(this.layouts.topo,[r,this.bodyBuffer,this.jointBuffer,this.infoBuffer,e,u,c,this.colorBuffer])),solve:[0,1].map(e=>n(this.layouts.solve,[r,this.bodyBuffer,this.jointBuffer,this.infoBuffer,[i,a][e],c,this.colorBuffer,u,[o,s][e]])),args:n(this.layouts.args,[r,this.counterBuffer,this.colorBuffer,this.argsBuffer]),refs:n(this.layouts.refs,[r,this.bodyBuffer,this.refBuffer])}}writeBodies(e,t){let n=new Float32Array(Math.max(t.length,1)*40);t.forEach((t,r)=>{let i=this.pack(t,n,r*40,this.bodies[e+r]?.hull);this.bodies[e+r]?.radius!==i.radius&&(this.radiiDirty=!0),this.bodies[e+r]=i}),this.device.queue.writeBuffer(this.bodyBuffer,e*40*4,n,0,t.length*40)}rewriteFixed(e,t,n,r,i){if(!e.length)return;let a=new Float32Array(40),o={positionLin:[0,0,0],positionAng:[0,0,0,1],initialLin:[0,0,0],initialAng:[0,0,0,1],inertialLin:[0,0,0],inertialAng:[0,0,0,1],velocityLin:[0,0,0],prevVelocityLin:[0,0,0],velocityAng:[0,0,0],size:[n[0],n[1],n[2]],mass:0,moment:[0,0,0],friction:r,radius:Math.hypot(n[0]/2,n[1]/2,n[2]/2)},s=this.pack(o,a,0);for(let n=0;n<e.length;){let r=n+1;for(;r<e.length&&e[r]===e[r-1]+1;)r++;let o=new Float32Array((r-n)*40);for(let c=n;c<r;c++){let r=(c-n)*40;o.set(a,r);for(let e=0;e<3;e++)o[r+0+e]=t[3*c+e];if(i)for(let e=0;e<4;e++)o[r+4+e]=i[4*c+e];let l=this.bodies[e[c]];l?.radius!==s.radius&&(this.radiiDirty=!0),l?.hull&&this.releaseHull(l.hull),this.bodies[e[c]]={...s,size:[...s.size]}}this.device.queue.writeBuffer(this.bodyBuffer,e[n]*40*4,o),this.device.queue.writeBuffer(this.colorBuffer,e[n]*4,new Uint32Array(r-n).fill(255)),n=r}}pack(e,t,n,r){{t.set(e.positionLin,n+0),t[n+0+3]=e.friction,t.set(e.positionAng,n+4),t.set(e.size,n+16),t[n+16+3]=e.mass,t.set(e.moment,n+20),t[n+20+3]=e.radius,t.set(e.initialLin,n+8),t.set(e.initialAng,n+12),t.set(e.inertialLin,n+24),t.set(e.inertialAng,n+28),t.set(e.velocityLin,n+32);let i=this.params.up;t[n+32+3]=e.prevVelocityLin[0]*i[0]+e.prevVelocityLin[1]*i[1]+e.prevVelocityLin[2]*i[2],t.set(e.velocityAng,n+36);let a=ts(e),o=this.hulls?(e=>is.get(e))(e):void 0;r&&r!==o&&this.releaseHull(r);let s=o?r===o?this.hullSlots.get(o).offset:this.acquireHull(o):-1;return t[n+36+3]=a?1:s>=0?3+s:(e=>ns.has(e))(e)?2:0,{radius:e.radius,dynamic:e.mass>0,sphere:a,size:[e.size[0],e.size[1],e.size[2]],hull:o}}}writeJoint(e,t,n){let r=new Float32Array(40),i=t.bodyA?n.get(t.bodyA):-1,a=n.get(t.bodyB);t instanceof dn?(r.set(t.penaltyLin,0),r[3]=Z(t.broken?0:t.stiffnessLin),r.set(t.penaltyAng,4),r[7]=Z(t.broken?0:t.stiffnessAng),r.set(t.lambdaLin,8),r[11]=t.fractureLinear?-Z(t.fracture):Z(t.fracture),r.set(t.lambdaAng,12),r[15]=t.torqueArm,r.set(t.C0Lin,16),r.set(t.C0Ang,20),r[23]=Z(t.yield),r[31]=Z(t.breakBend),r.set(t.rest??[0,0,0,1],32),r.set(t.restStart??t.rest??[0,0,0,1],36),r.set(t.rA,24)):(r[3]=t.stiffness,r.set(t.rA,24),r[27]=t.rest),r.set(t.rB,28),this.info.set([t instanceof dn?1:2,i,a,0],e*4),this.device.queue.writeBuffer(this.jointBuffer,e*40*4,r),this.device.queue.writeBuffer(this.infoBuffer,e*16,this.info,e*4,4),this.noCollide(i,a,e)}noCollide(e,t,n){e<0||(this.pendingEntries.push([Math.max(e,t),Math.min(e,t),n]),this.noCollideDirty=!0)}uploadStatics(){if(this.radiiDirty){let e=this.bodyCount,t=new Float64Array(e);for(let n=0;n<e;n++)t[n]=this.bodies[n].radius;let n=nc(t),r=1/0;for(let i=0;i<e;i++)t[i]>n&&(r=Math.min(r,t[i]));let i=r===1/0?n*1.5:(n+r)/2;this.maxSmallRadius=i,this.cellSize=Math.max(2*n*1.0001,.001),this.large=[];for(let t=0;t<e;t++)this.bodies[t].radius>i&&this.large.push(t);this.radiiDirty=!1}if(this.noCollideDirty){let e=(e,t)=>e[0]-t[0]||e[1]-t[1],t=this.releasedSlots.size?this.entries.filter(e=>!this.releasedSlots.has(e[2])):this.entries;this.releasedSlots.clear();let n=this.pendingEntries.sort(e);this.pendingEntries=[];let r=[];for(let i=0,a=0;i<t.length||a<n.length;)a>=n.length||i<t.length&&e(t[i],n[a])<=0?r.push(t[i++]):r.push(n[a++]);this.entries=r,this.noCollideDirty=!1}let{large:e,entries:t}=this;this.largeCount=e.length,this.noCollideCount=t.length;let n=new Uint32Array(Math.max(e.length+3*t.length,4));n.set(e,0),t.forEach((t,r)=>n.set(t,e.length+3*r)),this.staticBuffer.size<n.byteLength&&(this.staticBuffer.destroy(),this.staticBuffer=this.device.createBuffer({label:`statics`,size:n.byteLength,usage:$()}),this.rebuildBindings()),this.device.queue.writeBuffer(this.staticBuffer,0,n)}seedFrom(e){if(this.refToGpu.some((e,t)=>e!==t))throw Error(`seedFrom needs spatialSort: false`);let t=new Map(e.bodies.map((e,t)=>[e,t]));this.writeBodies(0,e.bodies);let n=0;for(let r of e.forces)(r instanceof dn||r instanceof er)&&this.writeJoint(n++,r,t);if(n!==this.jointCount)throw Error(`seedFrom: joints differ from the reference`);let r=e.forces.filter(e=>e instanceof io),i=r.reduce((e,t)=>e+t.contacts.length,0);if(i>this.contactCapacity||r.length>this.manifoldCapacity)throw Error(`seedFrom: too many contacts`);let a=new ArrayBuffer(Math.max(i,1)*16*4),s=new Uint32Array(a),c=new Float32Array(a),l=new ArrayBuffer(Math.max(r.length,1)*8*4),u=new Uint32Array(l),d=new Float32Array(l),f=0;r.forEach((e,n)=>{u.set([t.get(e.bodyA),t.get(e.bodyB),f,e.contacts.length],n*8),d.set([e.basis[0],e.basis[1],e.basis[2],e.friction],n*8+4);for(let t of e.contacts){let e=f++*16;c.set(t.rA,e+0),s[e+0+3]=t.feature>>>0|(t.stick?o:0),c.set([...t.rB,t.C0[0]],e+4),c.set([...t.penalty,t.C0[1]],e+8),c.set([...t.lambda,t.C0[2]],e+12)}}),this.device.queue.writeBuffer(this.contactBuffers[1-this.parity],0,a),this.device.queue.writeBuffer(this.manifoldBuffers[1-this.parity],0,l);let p=new Uint32Array(16);p[1]=i,p[6]=r.length,this.device.queue.writeBuffer(this.counterBuffer,0,p)}sequentialColors(){let e=new Uint32Array(this.bodyCount).fill(255),t=0;for(let n=this.bodyCount-1;n>=0;n--)this.bodies[n].dynamic&&(e[n]=t++);if(t>64)throw Error(`sequentialColors: ${t} dynamic bodies, at most 64`);return e}acquireHull(e){!this.hullShaders&&!this.contactShaders.custom&&(this.contactShaders.make(ds),this.hullShaders=!0);let t=this.hullSlots.get(e);if(t)return t.refs++,t.offset;let n=2+e.vertices.length/3+2*e.faces.length+Math.ceil(e.faces.reduce((e,t)=>e+t.verts.length,0)/4)+e.edges.length,r=-1,i=this.hullFree.findIndex(e=>e.size>=n);if(i>=0){let e=this.hullFree[i];r=e.offset,e.size===n?this.hullFree.splice(i,1):Object.assign(e,{offset:e.offset+n,size:e.size-n})}else r=this.hullTop,this.hullTop+=n,this.hullTop>this.hullCapacity&&this.growHulls(this.hullTop);if(r+3>=2**24)throw Error(`hull buffer beyond 2^24 vec4s`);return this.device.queue.writeBuffer(this.hullBuffer,r*16,function(e,t){let n=e.vertices.length/3,r=e.faces.length,i=e.faces.reduce((e,t)=>e+t.verts.length,0),a=Math.ceil(i/4),o=e.edges.length,s=new Float32Array((2+n+2*r+a+o)*4),c=new Uint32Array(s.buffer),l=t+2,u=l+n,d=u+2*r,f=d+a;c.set([l,n,u,r,f,o,d,0],0);for(let t=0;t<n;t++)s.set(e.vertices.subarray(t*3,t*3+3),(2+t)*4);let p=0;return e.faces.forEach((e,t)=>{let i=(2+n+2*t)*4;s.set(e.normal,i),s[i+3]=e.d,c[i+4]=p,c[i+5]=e.verts.length;for(let t of e.verts)c[(2+n+2*r)*4+p++]=t}),e.edges.forEach((e,t)=>c.set(e,(2+n+2*r+a+t)*4)),s}(e,r)),this.hullSlots.set(e,{offset:r,size:n,refs:1}),r}releaseHull(e){let t=this.hullSlots.get(e);if(!t||--t.refs>0)return;this.hullSlots.delete(e),this.hullFree.push({offset:t.offset,size:t.size}),this.hullFree.sort((e,t)=>e.offset-t.offset);let n=[];for(let e of this.hullFree){let t=n[n.length-1];t&&t.offset+t.size===e.offset?t.size+=e.size:n.push({...e})}this.hullFree=n}growHulls(e){let t=this.hullCapacity;for(;t<e;)t*=2;let n=this.device.createBuffer({label:`hulls`,size:t*16,usage:$()}),r=this.device.createCommandEncoder();r.copyBufferToBuffer(this.hullBuffer,0,n,0,this.hullCapacity*16),this.device.queue.submit([r.finish()]),this.hullBuffer.destroy(),this.hullBuffer=n,this.hullCapacity=t,this.contactBuffers&&this.rebuildBindings()}addBody(e){return this.addBodies([e])}addBodies(e){let t=Math.min(e.length,this.bodyCapacity-this.bodyCount);if(t<=0)return-1;let n=this.bodyCount;return this.bodyCount+=t,this.writeBodies(n,e.slice(0,t)),this.device.queue.writeBuffer(this.colorBuffer,n*4,new Uint32Array(t).fill(255)),this.adjScan.destroy(),this.adjScan=new nt(this.device,this.adjBuffer,0,this.bodyCount+1),n}appendJoint(e,t,n,r,i,a){let o=this.jointCount;o>=this.jointCapacity&&this.allocateJoints(this.jointCapacity*2),this.jointCount++;let s=new Float32Array(40);ic(s),s[3]=Z(i),s[7]=Z(a),s.set([n[0],n[1],n[2]],24),s.set([r[0],r[1],r[2]],28);let c=e>=0?this.bodies[e].size:[0,0,0],l=this.bodies[t].size;return s[15]=(c[0]+l[0])**2+(c[1]+l[1])**2+(c[2]+l[2])**2,this.info.set([1,e,t,0],o*4),this.device.queue.writeBuffer(this.jointBuffer,o*40*4,s),this.device.queue.writeBuffer(this.infoBuffer,o*16,this.info,o*4,4),this.noCollide(e,t,o),o}appendJoints(e,t=1/0,n=!1){let r=e.map(e=>e.rest?ac(e.rest,`appendJoints: rest`):null),i=this.bodyCount;for(let[n,r]of e.entries()){for(let[e,t]of[[`a`,r.a],[`b`,r.b]])if(!(Number.isInteger(t)&&t>=0&&t<i))throw Error(`appendJoints: spec ${n}: ${e} must be the index of a body in the solver (an integer below ${i}), not ${t}`);let e=r.fracture??t;if(!(e>=0))throw Error(`appendJoints: fracture is a force of at least 0 (a pull is limited with linear), not ${e}`);if(r.rest&&r.angular===0)throw Error(`appendJoints: rest needs an angle lock to hold it: a ball joint (angular: 0) has none`);if(r.breakBend!==void 0&&(oc(r.breakBend,`appendJoints`),r.breakBend<1/0&&!(r.yield!==void 0&&r.yield<1/0)))throw Error(`appendJoints: breakBend limits how far a plastic joint bends: it needs a yield`);if(r.yield!==void 0){if(!(r.yield>=0))throw Error(`appendJoints: yield is a force of at least 0, not ${r.yield}`);if(r.angular!==void 0)throw Error(`appendJoints: yield needs a rigid angle lock (leave angular out): a ball joint has none to bend`)}}return this.appendConstraints(e.length,(i,a)=>{let o=e[i],{a:s,b:c,rA:l,rB:u,angular:d}=o;ic(a),a[3]=ls,a[7]=d===void 0?ls:Z(d);let f=Z(o.fracture??t);a[11]=o.linear??n?-f:f,o.yield!==void 0&&(a[23]=Z(o.yield)),o.breakBend!==void 0&&(a[31]=Z(o.breakBend));let p=r[i];p&&(a.set(p,32),a.set(p,36)),a.set([l[0],l[1],l[2]],24),a.set([u[0],u[1],u[2]],28);let[m,h]=[this.bodies[s].size,this.bodies[c].size];return a[15]=(m[0]+h[0])**2+(m[1]+h[1])**2+(m[2]+h[2])**2,[1,s,c]})}appendSprings(e){return this.appendConstraints(e.length,(t,n)=>{let{a:r,b:i,rA:a,rB:o,stiffness:s,rest:c}=e[t];return n[3]=Z(s),n.set([a[0],a[1],a[2],c],24),n.set([o[0],o[1],o[2]],28),[2,r,i]})}appendConstraints(e,t){let n=[];if(this.freeSlots.length)for(this.freeSlots.sort((e,t)=>t-e);n.length<e&&this.freeSlots.length;)n.push(this.freeSlots.pop());let r=e-n.length,i=this.jointCapacity;for(;this.jointCount+r>i;)i*=2;i>this.jointCapacity&&this.allocateJoints(i);for(let e=0;e<r;e++)n.push(this.jointCount++);let a=new Float32Array(e*40);for(let r=0;r<e;r++){let[e,i,o]=t(r,a.subarray(r*40,(r+1)*40));this.info.set([e,i,o,0],n[r]*4),this.releasedSlots.delete(n[r]),this.noCollide(i,o,n[r])}for(let t=0;t<e;){let r=t+1;for(;r<e&&n[r]===n[r-1]+1;)r++;this.device.queue.writeBuffer(this.jointBuffer,n[t]*40*4,a,t*40,(r-t)*40),this.device.queue.writeBuffer(this.infoBuffer,n[t]*16,this.info,n[t]*4,(r-t)*4),t=r}return n}releaseJoints(e){let t=[...new Set(Array.from(e))].filter(e=>e<this.jointCount&&this.info[e*4]!==0).sort((e,t)=>e-t);if(!t.length)return;for(let e of t)this.info.set([0,-1,-1,0],e*4),this.releasedSlots.add(e),this.freeSlots.push(e);let n=new Float32Array;for(let e=0;e<t.length;){let r=e+1;for(;r<t.length&&t[r]===t[r-1]+1;)r++;n.length<(r-e)*40&&(n=new Float32Array((r-e)*40)),this.device.queue.writeBuffer(this.jointBuffer,t[e]*40*4,n,0,(r-e)*40),this.device.queue.writeBuffer(this.infoBuffer,t[e]*16,this.info,t[e]*4,(r-e)*4),e=r}this.noCollideDirty=!0}rewriteBodies(e,t){for(let n=0;n<e.length;){let r=n+1;for(;r<e.length&&e[r]===e[r-1]+1;)r++;this.writeBodies(e[n],t.slice(n,r)),this.device.queue.writeBuffer(this.colorBuffer,e[n]*4,new Uint32Array(r-n).fill(255)),n=r}}setFilters(e,t,n){for(let r=0;r<e.length;){let i=r+1;for(;i<e.length&&e[i]===e[i-1]+1;)i++;let a=new Uint32Array(2*(i-r));for(let e=r;e<i;e++)a.set([t[e]>>>0,n[e]>>>0],2*(e-r));this.device.queue.writeBuffer(this.filterBuffer,e[r]*8,a),r=i}}setWorldAnchor(e,t){this.device.queue.writeBuffer(this.jointBuffer,(e*40+24)*4,new Float32Array([t[0],t[1],t[2]]))}disableConstraint(e){this.device.queue.writeBuffer(this.jointBuffer,(e*40+0)*4,new Float32Array(8)),this.device.queue.writeBuffer(this.jointBuffer,(e*40+8)*4,new Float32Array(3)),this.device.queue.writeBuffer(this.jointBuffer,(e*40+12)*4,new Float32Array(3))}profileNextStep(e){this.timing&&!this.timingBusy&&(this.timingCallback=e)}writeParams(){let e=this.params,t=this.bodyCapacity,n=new ArrayBuffer(176),r=new Float32Array(n),i=new Uint32Array(n);r[0]=e.dt,r[1]=e.gravity,r[2]=e.betaLin,r[3]=e.betaAng,r[4]=e.gamma,r[5]=e.alpha,i[6]=+!!e.matchNearest|(e.faceBias?2:0)|(e.reuseContacts?4:0)|(e.startAtRest?8:0)|(e.massPenalty?16:0),i[7]=this.bodyCount,i[8]=this.jointCount,i[9]=this.colorCap,r[10]=this.cellSize,i[11]=this.tableSize-1,r[12]=this.maxSmallRadius,i[13]=this.largeCount,i[14]=this.noCollideCount,i[15]=this.pairCapacity,i[16]=this.contactCapacity,i[17]=this.hashSize-1,i[18]=t+1,i[19]=2*t+1,i[20]=this.tableSize+1,i[21]=2*this.tableSize+1,i[22]=2*this.tableSize+1+t,i[23]=t,i[24]=this.colorHistOffset,i[25]=2*t,i[26]=this.colorGroups,i[27]=2*t+65,i[28]=this.colorRounds,i[29]=this.manifoldCapacity,i[30]=this.stepCount;let a=e=>Math.min(31,Math.max(0,Math.round(Math.log2(e))));i[31]=a(this.primalLanes[0])|a(this.primalLanes[1])<<8|a(this.primalLanes[2])<<16,r.set([e.windSpeed*Math.cos(e.windAngle),e.windSpeed*Math.sin(e.windAngle),0,e.windPressure,e.windGust],32),r.set([e.up[0],e.up[1],e.up[2],0],40),this.device.queue.writeBuffer(this.paramsBuffer,0,n)}writePassConstants(e,t){let n=this.colorCap+1,r=Math.max(e*n,1);(r>this.passEntries||!this.passGroup)&&(this.passBuffer?.destroy(),this.passBuffer=this.device.createBuffer({label:`pass constants`,size:r*256,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),this.passEntries=r,this.passGroup=this.device.createBindGroup({layout:this.layouts.pass,entries:[{binding:0,resource:{buffer:this.passBuffer,size:16}}]}));let i=new ArrayBuffer(r*256),a=new Uint32Array(i),o=new Float32Array(i);for(let r=0;r<e;r++)for(let e=0;e<=this.colorCap;e++){let i=(r*n+e)*256/4;a[i]=e,o[i+1]=t}this.device.queue.writeBuffer(this.passBuffer,0,i)}step(){(this.radiiDirty||this.noCollideDirty)&&this.uploadStatics();let e=this.params;this.fixedColors&&(this.device.queue.writeBuffer(this.colorBuffer,0,this.fixedColors),this.colorCap=Math.max(1,...this.fixedColors.map(e=>e===255?0:e+1))),this.stepCount++,this.writeParams(),this.writePassConstants(e.iterations,e.alpha);let t=this.parity,n=this.bodyCapacity,r=this.bodyCount,i=this.jointCount,o=this.device.createCommandEncoder({label:`avbd3d step`});o.clearBuffer(this.gridBuffer,0,(2*this.tableSize+1)*4),o.clearBuffer(this.tableBuffer),o.clearBuffer(this.adjBuffer,0,(2*n+1)*4);let s=this.timingCallback!==null&&this.timing!==null,c,l=0,u=s||this.splitPasses,d=()=>{(!c||u)&&(c?.end(),c=o.beginComputePass({label:u?a[l]:`avbd3d step`,timestampWrites:s?{querySet:this.timing.querySet,beginningOfPassWriteIndex:2*l,endOfPassWriteIndex:2*l+1}:void 0}),l++)},f=this.groups,p=(e,t,n)=>{n<=0||(c.setPipeline(this.pipes[e]),c.setBindGroup(0,t),c.dispatchWorkgroups(n))},m=(e,t,n)=>{c.setPipeline(this.pipes[e]),c.setBindGroup(0,t),c.dispatchWorkgroupsIndirect(this.argsBuffer,n*4)};if(d(),p(`beginFrame`,f.broad,1),e.reuseContacts&&p(`updateRefs`,f.refs,Q(r)),p(`argsPrev`,f.args,1),m(`hashInsert`,f.contacts[t],6),p(`gridCount`,f.broad,Q(r)),this.gridScan.encode(c),p(`gridScatter`,f.broad,Q(r)),p(`findPairs`,f.broad,Q(r)),p(`argsPairs`,f.args,1),m(`narrowphase`,f.contacts[t],0),p(`argsContacts`,f.args,1),d(),p(`degreeJoints`,f.topo[t],Q(i)),m(`degreeContacts`,f.topo[t],3),this.adjScan.encode(c),p(`fillJoints`,f.topo[t],Q(i)),m(`fillContacts`,f.topo[t],3),p(`sortAdjacency`,f.topo[t],Q(r)),d(),!this.fixedColors){p(`colorCompact`,f.topo[t],Q(r)),p(`colorMark`,f.topo[t],Q(r));for(let e=0;e<this.colorRounds;e++)p(e%2==0?`colorRoundAB`:`colorRoundBA`,f.topo[t],Q(r))}p(`colorCount`,f.topo[t],this.colorGroups),this.colorHistScan.encode(c),p(`colorStarts`,f.topo[t],1),p(`argsColors`,f.args,1),p(`colorScatter`,f.topo[t],this.colorGroups),d();let h=this.colorCap+1,g=e=>c.setBindGroup(1,this.passGroup,[e*256]);c.setBindGroup(0,f.solve[t]),g(0),i>0&&(c.setPipeline(this.pipes.warmStartJoints),c.dispatchWorkgroups(Q(i))),c.setPipeline(this.pipes.warmStartBodies),c.dispatchWorkgroups(Q(r));for(let t=0;t<e.iterations;t++){c.setPipeline(this.pipes.primal);for(let e=0;e<this.colorCap;e++)g(t*h+e),c.dispatchWorkgroupsIndirect(this.argsBuffer,(12+3*e)*4);g(t*h+this.colorCap),c.setPipeline(this.pipes.dual),c.dispatchWorkgroupsIndirect(this.argsBuffer,36)}c.setPipeline(this.pipes.updateVelocities),c.dispatchWorkgroups(Q(r)),c.end();let _=2*a.length;if(s){let{querySet:e,resolve:t,read:n}=this.timing;o.resolveQuerySet(e,0,_,t,0),o.copyBufferToBuffer(t,0,n,0,_*8)}if(this.device.queue.submit([o.finish()]),this.parity=1-t,s){let e=this.timingCallback;this.timingCallback=null,this.timingBusy=!0;let t=this.timing.read;t.mapAsync(GPUMapMode.READ).then(()=>{let n=new BigUint64Array(t.getMappedRange()).slice();if(t.unmap(),this.timingBusy=!1,this.destroyed)return this.releaseTiming();let r=(e,t)=>Number(n[t]-n[e])/1e6,i={total:r(0,_-1)};a.forEach((e,t)=>i[e]=r(2*t,2*t+1)),e(i)},()=>{this.timingBusy=!1,this.destroyed&&this.releaseTiming()})}}async readBodies(){return new Float32Array(await this.read(this.bodyBuffer,this.bodyCount*40*4))}async readJoints(){return new Float32Array(await this.read(this.jointBuffer,this.jointCount*40*4))}async readCounters(){let e=new Uint32Array(await this.read(this.counterBuffer,64));return{pairs:e[0],contacts:e[1],manifolds:e[6],overflow:e[3],clashes:e[4],colors:e[5]}}async readContactList(){let e=await this.readCounters(),t=Math.min(e.manifolds,this.manifoldCapacity),n=Math.min(e.contacts,this.contactCapacity),r=1-this.parity,[i,a]=await Promise.all([this.read(this.manifoldBuffers[r],t*8*4),this.read(this.contactBuffers[r],n*16*4)]),s=new Uint32Array(i),c=new Float32Array(i),l=new Uint32Array(a),u=new Float32Array(a),d=[];for(let e=0;e<t;e++){let t=e*8,n=[...c.subarray(t+4,t+4+3)];for(let e=s[t+2];e<s[t+2]+(s[t+3]&15);e++){let r=e*16,i=l[r+0+3];d.push({a:s[t],b:s[t+1],feature:(i&~o)>>>0,stick:(i&o)!==0,rA:[...u.subarray(r+0,r+0+3)],rB:[...u.subarray(r+4,r+4+3)],pen:[...u.subarray(r+8,r+8+3)],lam:[...u.subarray(r+12,r+12+3)],normal:n})}}return d}async readPairs(){let{pairs:e}=await this.readCounters();return new Uint32Array(await this.read(this.pairBuffer,Math.min(e,this.pairCapacity)*8))}jointInfo(){return this.info.subarray(0,this.jointCount*4)}adapt(e){if(this.fixedColors)return;let t=e.colors;e.clashes>0&&(this.colorRounds=Math.min(32,this.colorRounds*2)),e.clashes>0||this.colorCap-t<2?(this.colorCap=Math.min(64,Math.max(t+cc+2,this.colorCap+4)),this.shrinkVotes=0):t+cc+2<this.colorCap||this.colorRounds>4?++this.shrinkVotes>=3&&(this.colorCap=Math.min(64,t+cc),this.colorRounds=Math.max(4,this.colorRounds-4),this.shrinkVotes=0):this.shrinkVotes=0;let n=(t,n,r)=>(e.overflow&r)!==0||t>dc*n?Math.max(el*t,1.25*n):n,r=n(e.contacts,this.contactCapacity,2),i=n(e.pairs,this.pairCapacity,1),a=n(e.manifolds,this.manifoldCapacity,4);this.capacityCanGrow(r,i,a)&&this.allocateContacts(r,i,a)}capacityCanGrow(e,t,n){let r=this.device.limits.maxStorageBufferBindingSize;return Math.min(e,r/64)>this.contactCapacity||Math.min(t,r/8)>this.pairCapacity||Math.min(n,t,r/32)>this.manifoldCapacity}async read(e,t){if(t===0)return new ArrayBuffer(0);let n=this.device.createBuffer({size:t,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),r=this.device.createCommandEncoder();r.copyBufferToBuffer(e,0,n,0,t),this.device.queue.submit([r.finish()]),await n.mapAsync(GPUMapMode.READ);let i=n.getMappedRange().slice(0);return n.unmap(),n.destroy(),i}releaseTiming(){this.timing?.resolve.destroy(),this.timing?.read.destroy(),this.timing?.querySet.destroy()}destroy(){this.ownsBodyBuffer&&this.bodyBuffer.destroy();let e=[this.jointBuffer,this.infoBuffer,...this.contactBuffers,...this.manifoldBuffers,this.pairBuffer,this.tableBuffer,this.gridBuffer,this.staticBuffer,this.counterBuffer,this.argsBuffer,this.adjBuffer,this.colorBuffer,this.paramsBuffer,this.refBuffer,this.hullBuffer,this.passBuffer,this.filterBuffer];for(let t of e)t?.destroy();this.destroyed=!0,this.timingBusy||this.releaseTiming(),this.gridScan.destroy(),this.colorHistScan.destroy(),this.adjScan?.destroy()}},al=4,ol=3,sl=`
struct Manifold { ids: vec4u, geo: vec4f }   // a, b (a > b), first contact, count (low 4 bits); normal (b to a)
struct Contact { rA: vec3f, key: u32, rB: vec3f, c0x: f32, pen: vec3f, c0y: f32, lam: vec3f, c0z: f32 }
struct Params { prev: u32, now: u32, mask: u32, capacity: u32, pairs: u32, step: u32, dt: f32, pad: u32 }

@group(0) @binding(0) var<storage, read> bodies: array<vec4f>;
@group(0) @binding(1) var<storage, read> manifolds: array<Manifold>;
@group(0) @binding(2) var<storage, read> contacts: array<Contact>;
@group(0) @binding(3) var<storage, read> counters: array<u32>;
@group(0) @binding(4) var<storage, read> watch: array<u32>;
@group(0) @binding(5) var<storage, read_write> table: array<atomic<u32>>;   // head, then two sets: per slot a + 1, b
@group(0) @binding(6) var<storage, read_write> events: array<vec4f>;
@group(0) @binding(7) var<uniform> params: Params;

const STRIDE = 10u;

fn hash32(x0: u32) -> u32 {
  var x = x0;
  x = (x ^ (x >> 16u)) * 0x7feb352du;
  x = (x ^ (x >> 15u)) * 0x846ca68bu;
  return x ^ (x >> 16u);
}

fn turn(q: vec4f, v: vec3f) -> vec3f {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

fn slotOf(base: u32, h: u32) -> u32 {
  return ${al}u + 2u * (base + h);
}

fn insert(base: u32, a: u32, b: u32) {
  var h = hash32((a * 0x9e3779b1u) ^ hash32(b)) & params.mask;
  for (var probe = 0u; probe <= 2u * params.mask + 1u; probe++) {
    let s = slotOf(base, h);
    let r = atomicCompareExchangeWeak(&table[s], 0u, a + 1u);
    if (r.exchanged) {
      atomicStore(&table[s + 1u], b);
      return;
    }
    // (A weak exchange can fail with the slot still empty: try it again)
    if (r.old_value != 0u) { h = (h + 1u) & params.mask; }
  }
  atomicOr(&table[1], 1u);
}

fn has(base: u32, a: u32, b: u32) -> bool {
  var h = hash32((a * 0x9e3779b1u) ^ hash32(b)) & params.mask;
  for (var probe = 0u; probe <= params.mask; probe++) {
    let s = slotOf(base, h);
    let k = atomicLoad(&table[s]);
    if (k == 0u) { return false; }
    if (k == a + 1u && atomicLoad(&table[s + 1u]) == b) { return true; }
    h = (h + 1u) & params.mask;
  }
  return false;
}

fn emit(kind: u32, a: u32, b: u32, point: vec3f, impulse: f32, normal: vec3f) {
  let e = atomicAdd(&table[0], 1u);
  if (e >= params.capacity) { return; }
  events[${ol}u * e] = bitcast<vec4f>(vec4u(kind, a, b, params.step));
  events[${ol}u * e + 1u] = vec4f(point, impulse);
  events[${ol}u * e + 2u] = vec4f(normal, 0.0);
}

/** Per pair this step: into this step's set, and a begin if it wasn't in last step's. */
@compute @workgroup_size(64)
fn touching(@builtin(global_invocation_id) id: vec3u) {
  let m = id.x;
  if (m >= min(counters[6u], params.pairs)) { return; }
  let mf = manifolds[m];
  let count = mf.ids.w & 15u;
  let a = mf.ids.x;
  let b = mf.ids.y;
  if (count == 0u || (watch[a] | watch[b]) == 0u) { return; }
  insert(params.now, a, b);
  if (has(params.prev, a, b)) { return; }
  // Where (the points' average, on a) and how hard (the normal force over the step)
  let pA = bodies[a * STRIDE + 0u].xyz;
  let qA = bodies[a * STRIDE + 1u];
  var point = vec3f(0.0);
  var force = 0.0;
  for (var i = 0u; i < count; i++) {
    let k = contacts[mf.ids.z + i];
    point += turn(qA, k.rA) + pA;
    force += k.lam.x;
  }
  emit(1u, a, b, point / f32(count), abs(force) * params.dt, mf.geo.xyz);
}

/** Per slot of last step's set: an end if the pair isn't in this step's. */
@compute @workgroup_size(64)
fn ended(@builtin(global_invocation_id) id: vec3u) {
  if (id.x > params.mask) { return; }
  let s = slotOf(params.prev, id.x);
  let k = atomicLoad(&table[s]);
  if (k == 0u) { return; }
  let b = atomicLoad(&table[s + 1u]);
  if (!has(params.now, k - 1u, b)) { emit(2u, k - 1u, b, vec3f(0.0), 0.0, vec3f(0.0)); }
}
`,cl=class{device;pipelines;layout;watch;table;events;params;setSlots;capacity;group=null;bound=[];flip=0;bodies;constructor(e,t,n,r,i){this.device=e,this.bodies=t,this.capacity=i,this.setSlots=2**Math.ceil(Math.log2(Math.max(64,2*r)));let a=e.createShaderModule({label:`contact events`,code:sl}),o=[`read-only-storage`,`read-only-storage`,`read-only-storage`,`read-only-storage`,`read-only-storage`,`storage`,`storage`,`uniform`];this.layout=e.createBindGroupLayout({label:`contact events`,entries:o.map((e,t)=>({binding:t,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}))});let s=e.createPipelineLayout({bindGroupLayouts:[this.layout]}),c=t=>e.createComputePipeline({label:`contact events ${t}`,layout:s,compute:{module:a,entryPoint:t}});this.pipelines={touching:c(`touching`),ended:c(`ended`)};let l=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC;this.watch=e.createBuffer({label:`contact watch`,size:Math.max(16,n*4),usage:l}),this.table=e.createBuffer({label:`contact sets`,size:(al+4*this.setSlots)*4,usage:l}),this.events=e.createBuffer({label:`contact events`,size:i*ol*16,usage:l}),this.params=e.createBuffer({label:`contact params`,size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})}setWatched(e,t){e.forEach((e,n)=>this.device.queue.writeBuffer(this.watch,e*4,new Uint32Array([+!!t[n]])))}run(e,t,n,r){let i=this.device,a=[this.bodies,e.manifolds,e.contacts,e.counters,this.watch,this.table,this.events,this.params];(!this.group||a.some((e,t)=>e!==this.bound[t]))&&(this.bound=a,this.group=i.createBindGroup({layout:this.layout,entries:a.map((e,t)=>({binding:t,resource:{buffer:e}}))})),this.flip=1-this.flip;let[o,s]=this.flip?[0,this.setSlots]:[this.setSlots,0],c=new Uint32Array([o,s,this.setSlots-1,this.capacity,t,n,0,0]);new Float32Array(c.buffer)[6]=r,i.queue.writeBuffer(this.params,0,c);let l=i.createCommandEncoder({label:`contact events`});l.clearBuffer(this.table,(al+2*s)*4,2*this.setSlots*4);let u=l.beginComputePass({label:`contact events`});u.setBindGroup(0,this.group),u.setPipeline(this.pipelines.touching),u.dispatchWorkgroups(Math.max(1,Math.ceil(t/64))),u.setPipeline(this.pipelines.ended),u.dispatchWorkgroups(Math.ceil(this.setSlots/64)),u.end(),i.queue.submit([l.finish()])}async read(){let e=this.device,t=16+this.capacity*ol*16,n=e.createBuffer({size:t,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),r=e.createCommandEncoder({label:`read contact events`});r.copyBufferToBuffer(this.table,0,n,0,16),r.copyBufferToBuffer(this.events,0,n,16,t-16),r.clearBuffer(this.table,0,16),e.queue.submit([r.finish()]),await n.mapAsync(GPUMapMode.READ);let i=n.getMappedRange().slice(0);n.unmap(),n.destroy();let a=new Uint32Array(i),o=new Float32Array(i),s=Math.min(a[0],this.capacity),c=[];for(let e=0;e<s;e++){let t=4+e*ol*4;c.push({kind:a[t],a:a[t+1],b:a[t+2],step:a[t+3],point:[o[t+4],o[t+5],o[t+6]],impulse:o[t+7],normal:[o[t+8],o[t+9],o[t+10]]})}return c.sort((e,t)=>e.step-t.step),{events:c,dropped:a[0]-s,full:a[1]!==0}}destroy(){for(let e of[this.watch,this.table,this.events,this.params])e.destroy()}},ll=12,ul=`
struct Push {
  lin: vec4f,      // xyz: the whole linear impulse, w: the body (bits)
  offLin: vec4f,   // xyz: the part applied at points
  moment: vec4f,   // xyz: those parts' moment about the origin, plus angular impulses
}
@group(0) @binding(0) var<storage, read_write> bodies: array<vec4f>;
@group(0) @binding(1) var<storage, read> pushes: array<Push>;
@group(0) @binding(2) var<uniform> count: vec4u;

fn turn(q: vec4f, v: vec3f) -> vec3f {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= count.x) { return; }
  let p = pushes[id.x];
  let b = bitcast<u32>(p.lin.w) * 10u;
  let mass = bodies[b + 4u].w;
  if (mass <= 0.0) { return; }
  let v = bodies[b + 8u];
  bodies[b + 8u] = vec4f(v.xyz + p.lin.xyz / mass, v.w);
  // The angular impulse about the centre of mass, where the GPU has it now
  let L = p.moment.xyz - cross(bodies[b + 0u].xyz, p.offLin.xyz);
  let q = bodies[b + 1u];
  let local = turn(vec4f(-q.xyz, q.w), L) / max(bodies[b + 5u].xyz, vec3f(1e-12));
  let w = bodies[b + 9u];
  bodies[b + 9u] = vec4f(w.xyz + turn(q, local), w.w);
}
`,dl=()=>({lin:[0,0,0],offLin:[0,0,0],moment:[0,0,0]});function eu(e,t,n){for(let n=0;n<3;n++)e.lin[n]+=t[n];if(n){for(let n=0;n<3;n++)e.offLin[n]+=t[n];e.moment[0]+=n[1]*t[2]-n[2]*t[1],e.moment[1]+=n[2]*t[0]-n[0]*t[2],e.moment[2]+=n[0]*t[1]-n[1]*t[0]}}var tu=class{device;bodies;pipeline;count;buffer=null;group=null;capacity=0;constructor(e,t){this.device=e,this.bodies=t,this.pipeline=e.createComputePipeline({layout:`auto`,compute:{module:e.createShaderModule({label:`pushes`,code:ul}),entryPoint:`main`}}),this.count=e.createBuffer({label:`push count`,size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})}apply(e){let t=e.size;if(!t)return;t>this.capacity&&(this.buffer?.destroy(),this.capacity=Math.max(t,2*this.capacity,64),this.buffer=this.device.createBuffer({label:`pushes`,size:this.capacity*ll*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),this.group=this.device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.bodies}},{binding:1,resource:{buffer:this.buffer}},{binding:2,resource:{buffer:this.count}}]}));let n=new Float32Array(t*ll),r=new Uint32Array(n.buffer),i=0;for(let[t,a]of e){let e=i++*ll;n.set(a.lin,e),r[e+3]=t,n.set(a.offLin,e+4),n.set(a.moment,e+8)}this.device.queue.writeBuffer(this.buffer,0,n),this.device.queue.writeBuffer(this.count,0,new Uint32Array([t,0,0,0]));let a=this.device.createCommandEncoder({label:`pushes`}),o=a.beginComputePass({label:`pushes`});o.setPipeline(this.pipeline),o.setBindGroup(0,this.group),o.dispatchWorkgroups(Math.ceil(t/64)),o.end(),this.device.queue.submit([a.finish()])}destroy(){this.buffer?.destroy(),this.count.destroy()}},nu=65535,ru=`
struct Ray { o: vec4f, d: vec4f }   // o.w: the most distance, d: unit direction
struct Params { bodies: u32, rays: u32, ignored: u32, mask: u32, ignore: array<vec4u, 4> }
struct Hit { t: f32, n: vec3f }

@group(0) @binding(0) var<storage, read> bodies: array<vec4f>;
@group(0) @binding(1) var<storage, read> hulls: array<vec4u>;
@group(0) @binding(2) var<storage, read> rays: array<Ray>;
@group(0) @binding(3) var<storage, read_write> best: array<atomic<u32>>;   // per ray: distance bits, body
@group(0) @binding(4) var<storage, read_write> hits: array<vec4f>;         // per ray: normal + distance, body bits
@group(0) @binding(5) var<uniform> params: Params;
@group(0) @binding(6) var<storage, read> filters: array<vec2u>;          // per body: groups, collides with

const STRIDE = 10u;
const NONE = 0xffffffffu;
const MISS = Hit(-1.0, vec3f(0.0));

fn turn(q: vec4f, v: vec3f) -> vec3f {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

fn ignored(b: u32) -> bool {
  if ((filters[b].x & params.mask) == 0u) { return true; }
  for (var i = 0u; i < params.ignored; i++) {
    if (params.ignore[i / 4u][i % 4u] == b) { return true; }
  }
  return false;
}

/** Ray r against body b: the distance to its surface (0 from inside) and the normal there, in the body's frame. */
fn trace(b: u32, r: Ray) -> Hit {
  let base = b * STRIDE;
  let q = bodies[base + 1u];
  let size = bodies[base + 4u].xyz;
  let shape = bodies[base + 9u].w;
  let inv = vec4f(-q.xyz, q.w);
  let o = turn(inv, r.o.xyz - bodies[base + 0u].xyz);
  let d = turn(inv, r.d.xyz);
  var t: f32;
  var n: vec3f;
  if (abs(shape - 1.0) < 0.5) {
    let radius = size.x * 0.5;
    let bh = dot(o, d);
    let c = dot(o, o) - radius * radius;
    let disc = bh * bh - c;
    if (disc < 0.0) { return MISS; }
    t = -bh - sqrt(disc);
    if (c <= 0.0) { t = 0.0; } else if (t < 0.0) { return MISS; }
    n = select(normalize(o + d * t), -d, c <= 0.0);
  } else {
    // A convex shape as planes: entering through the last plane crossed inwards, out at the first crossed outwards
    var tin = -3.0e38;
    var tout = 3.0e38;
    let isHull = shape > 3.0 - 0.5;
    var faces = 6u;
    var fs = 0u;
    if (isHull) {
      let head = hulls[u32(shape - 3.0 + 0.5)];
      fs = head.z;
      faces = head.w;
    }
    for (var k = 0u; k < faces; k++) {
      var plane: vec4f;
      if (isHull) { plane = bitcast<vec4f>(hulls[fs + 2u * k]); }
      else {
        // A box's faces: +x -x +y -y +z -z, half its size out
        let axis = k / 2u;
        var e = vec3f(0.0);
        e[axis] = select(-1.0, 1.0, k % 2u == 0u);
        plane = vec4f(e, size[axis] * 0.5);
      }
      let denom = dot(plane.xyz, d);
      let dist = plane.w - dot(plane.xyz, o);
      if (abs(denom) < 1.0e-12) {
        if (dist < 0.0) { return MISS; }
        continue;
      }
      let s = dist / denom;
      if (denom < 0.0) {
        if (s > tin) { tin = s; n = plane.xyz; }
      } else {
        tout = min(tout, s);
      }
      if (tin > tout) { return MISS; }
    }
    if (tout < 0.0) { return MISS; }
    t = tin;
    if (t <= 0.0) { t = 0.0; n = -d; }
  }
  if (t > r.o.w) { return MISS; }
  // (Never -0: its bits would sort as a huge distance)
  return Hit(select(t, 0.0, t <= 0.0), n);
}

@compute @workgroup_size(64)
fn nearest(@builtin(global_invocation_id) id: vec3u) {
  let b = id.x;
  if (b >= params.bodies || ignored(b)) { return; }
  let h = trace(b, rays[id.y]);
  if (h.t >= 0.0) { atomicMin(&best[2u * id.y], bitcast<u32>(h.t)); }
}

@compute @workgroup_size(64)
fn owner(@builtin(global_invocation_id) id: vec3u) {
  let b = id.x;
  if (b >= params.bodies || ignored(b)) { return; }
  let h = trace(b, rays[id.y]);
  if (h.t >= 0.0 && bitcast<u32>(h.t) == atomicLoad(&best[2u * id.y])) { atomicMin(&best[2u * id.y + 1u], b); }
}

@compute @workgroup_size(64)
fn finish(@builtin(global_invocation_id) id: vec3u) {
  let r = id.x;
  if (r >= params.rays) { return; }
  let b = atomicLoad(&best[2u * r + 1u]);
  if (b == NONE) {
    hits[2u * r] = vec4f(0.0, 0.0, 0.0, -1.0);
    return;
  }
  let h = trace(b, rays[r]);
  let q = bodies[b * STRIDE + 1u];
  hits[2u * r] = vec4f(normalize(turn(q, h.n)), h.t);
  hits[2u * r + 1u] = vec4f(bitcast<f32>(b), 0.0, 0.0, 0.0);
}
`,iu=class{device;pipelines;layout;constructor(e){this.device=e;let t=e.createShaderModule({label:`raycast`,code:ru}),n=e=>({visibility:GPUShaderStage.COMPUTE,buffer:{type:e}});this.layout=e.createBindGroupLayout({label:`raycast`,entries:[n(`read-only-storage`),n(`read-only-storage`),n(`read-only-storage`),n(`storage`),n(`storage`),n(`uniform`),n(`read-only-storage`)].map((e,t)=>({...e,binding:t}))});let r=e.createPipelineLayout({bindGroupLayouts:[this.layout]}),i=n=>e.createComputePipeline({label:`raycast ${n}`,layout:r,compute:{module:t,entryPoint:n}});this.pipelines={nearest:i(`nearest`),owner:i(`owner`),finish:i(`finish`)}}async cast(e,t,n,r,i,a=[],o=0xffffffff){let s=i.length;if(!s)return[];if(a.length>16)throw Error(`raycast: at most 16 bodies to ignore`);if(s>65535)throw Error(`raycast: at most ${nu} rays a call`);let c=this.device,l=new Float32Array(s*8),u=[];i.forEach((e,t)=>{let n=Math.hypot(e.direction[0],e.direction[1],e.direction[2])||1,r=[e.direction[0]/n,e.direction[1]/n,e.direction[2]/n];u.push(r),l.set([e.origin[0],e.origin[1],e.origin[2],e.maxDistance??3e38,r[0],r[1],r[2],0],t*8)});let d=new Uint32Array(20);d.set([r,s,a.length,o>>>0]),d.set(a,4);let f=new Uint32Array(2*s);for(let e=0;e<s;e++)f.set([0x7f800000,0xffffffff],2*e);let p=(e,t)=>{let n=c.createBuffer({size:Math.max(16,e.byteLength),usage:t|GPUBufferUsage.COPY_DST});return c.queue.writeBuffer(n,0,e),n},m=p(l,GPUBufferUsage.STORAGE),h=p(f,GPUBufferUsage.STORAGE),g=c.createBuffer({size:s*32,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),_=p(d,GPUBufferUsage.UNIFORM),v=c.createBuffer({size:s*32,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),y=c.createBindGroup({layout:this.layout,entries:[e,t,m,h,g,_,n].map((e,t)=>({binding:t,resource:{buffer:e}}))}),b=c.createCommandEncoder({label:`raycast`}),x=b.beginComputePass({label:`raycast`});x.setBindGroup(0,y);let S=Math.max(1,Math.ceil(r/64));for(let e of[`nearest`,`owner`])x.setPipeline(this.pipelines[e]),x.dispatchWorkgroups(S,s);x.setPipeline(this.pipelines.finish),x.dispatchWorkgroups(Math.ceil(s/64)),x.end(),b.copyBufferToBuffer(g,0,v,0,s*32),c.queue.submit([b.finish()]),await v.mapAsync(GPUMapMode.READ);let C=new Float32Array(v.getMappedRange().slice(0));v.unmap();for(let e of[m,h,g,_,v])e.destroy();let ee=new Uint32Array(C.buffer);return i.map((e,t)=>{let n=C[t*8+3];if(n<0)return null;let r=u[t];return{index:ee[t*8+4],distance:n,point:[e.origin[0]+r[0]*n,e.origin[1]+r[1]*n,e.origin[2]+r[2]*n],normal:[C[t*8],C[t*8+1],C[t*8+2]]}})}},au=10,ou=1e5,su={density:1,friction:.5};function cu(e){let t=Math.hypot(e[0],e[1],e[2],e[3])||1;return[e[0]/t,e[1]/t,e[2]/t,e[3]/t]}function lu(e,t){return[e[3]*t[0]+e[0]*t[3]+e[1]*t[2]-e[2]*t[1],e[3]*t[1]-e[0]*t[2]+e[1]*t[3]+e[2]*t[0],e[3]*t[2]+e[0]*t[1]-e[1]*t[0]+e[2]*t[3],e[3]*t[3]-e[0]*t[0]-e[1]*t[1]-e[2]*t[2]]}function uu(e,t){let[n,r,i,a]=[e[0],e[1],e[2],e[3]],o=[2*(r*t[2]-i*t[1]),2*(i*t[0]-n*t[2]),2*(n*t[1]-r*t[0])];return[t[0]+a*o[0]+(r*o[2]-i*o[1]),t[1]+a*o[1]+(i*o[0]-n*o[2]),t[2]+a*o[2]+(n*o[1]-r*o[0])]}var du=class{world;index;shape;hull;size;density;friction;state;written=0;addedAt=0;reports;groups;mask;isFixed;isAlive=!0;constructor(e,t,n,r,i,a=null){this.world=e,this.index=t,this.shape=n,this.hull=a,this.size=r,this.density=i.density??su.density,this.friction=i.friction??su.friction,this.isFixed=i.fixed??!1,this.groups=i.group??1,this.mask=i.collidesWith??0xffffffff,this.reports=i.reportContacts??!1,this.state={position:i.position??[0,0,0],rotation:i.rotation??[0,0,0,1],velocity:i.velocity??[0,0,0],angularVelocity:i.angularVelocity??[0,0,0]}}get fixed(){return this.isFixed}get group(){return this.groups}get collidesWith(){return this.mask}setCollisionGroups(e,t=this.mask){this.groups=e,this.mask=t,this.world.refilter(this)}get reportContacts(){return this.reports}set reportContacts(e){this.reports=e,this.world.rewatch(this)}get alive(){return this.isAlive}get position(){return this.world.stateOf(this,0,3)}get rotation(){return this.world.stateOf(this,4,4)}get velocity(){return this.world.stateOf(this,32,3)}get angularVelocity(){return this.world.stateOf(this,36,3)}set(e){this.state={position:e.position??this.position,rotation:e.rotation??this.rotation,velocity:e.velocity??this.velocity,angularVelocity:e.angularVelocity??this.angularVelocity},this.world.write(this)}moveTo(e,t){if(this.isAlive){if(!this.isFixed)return this.set({position:e,rotation:t});this.world.move(this,e,t??this.state.rotation)}}target=null;setFixed(e){e!==this.isFixed&&(this.state={position:this.position,rotation:this.rotation,velocity:[0,0,0],angularVelocity:[0,0,0]},this.isFixed=e,this.world.write(this))}applyImpulse(e,t){this.isAlive&&eu(this.world.pushesOf(this,!1),e,t)}applyAngularImpulse(e){this.isAlive&&this.world.pushesOf(this,!1).moment.forEach((t,n,r)=>r[n]+=e[n])}applyForce(e,t){this.isAlive&&eu(this.world.pushesOf(this,!0),e,t)}applyTorque(e){this.isAlive&&this.world.pushesOf(this,!0).moment.forEach((t,n,r)=>r[n]+=e[n])}clearForces(){this.world.clearForces(this)}remove(){this.isAlive&&(this.isAlive=!1,this.world.removeBody(this))}},ed=class{world;a;b;type;anchorA;anchorB;breakForce;breakOnPull;restRotation;yieldForce;breakBend;stiffness;rest;slot=-1;placed=0;state=`held`;pull=0;torque=0;bent=0;constructor(e,t,n,r){this.world=e,this.a=t,this.b=n,this.type=r.spring?`spring`:r.type??`fixed`,this.anchorA=r.anchorA??[0,0,0],this.anchorB=r.anchorB??[0,0,0],this.breakForce=r.spring?1/0:r.breakForce??1/0,this.breakOnPull=r.breakOnPull??!1,this.restRotation=r.restRotation??null,this.yieldForce=r.yieldForce??1/0,this.breakBend=r.breakBend??1/0,this.stiffness=r.stiffness??1/0,this.rest=r.restLength??0}get force(){return{linear:this.pull,angular:this.torque}}get bend(){return this.bent}get breakable(){return this.breakForce<1/0||this.breakBend<1/0}update(e){this.pull=e.linear,this.torque=e.angular,this.bent=e.bend}get broken(){return this.state===`broken`}get holding(){return this.state===`held`}remove(){this.state===`held`&&(this.state=`removed`,this.world.removeJoint(this))}markBroken(){this.state=`broken`}},td=class e{solver;device;bodyAttribute;maxBodies;maxSubsteps=4;readbackEvery=0;slots=[];free=[];appends=[];rewrites=new Set;pendingJoints=[];joints=new Set;placements=0;warned=new Set;scratch=new oo;breakListeners=new Set;contactListeners=new Set;contactWatch=null;rewatches=new Set;reporting=new Set;contactsLive=!1;droppedEvents=0;gone=[];contactOptions;refilters=new Set;moves=new Set;sliding=new Map;stepsThisUpdate=1;impulses=new Map;forces=new Map;pusher;raycaster=null;snapshot;readAt;tracked=null;writes=0;steps=0;owed=0;reading=null;jointsWanted=!1;adapting=!1;liveVersion=0;constructor(e,t,n,r){this.device=e,this.maxBodies=t.maxBodies,this.bodyAttribute=n,this.solver=new il(e,this.scratch,{bodyBuffer:r,bodyCapacity:t.maxBodies}),Object.assign(this.solver.params,nl(),{dt:t.dt??1/60,iterations:t.iterations??10}),this.gravity=t.gravity??[0,-9.81,0],this.pusher=new tu(e,this.solver.bodyBuffer),this.snapshot=new Float32Array(t.maxBodies*40),this.readAt=new Float64Array(t.maxBodies).fill(-1),this.contactOptions={pairs:t.maxContactPairs??8192,events:t.maxContactEvents??4096}}static async create(t){if(!(t.maxBodies>0))throw Error(`World.create: maxBodies must be positive`);if(t.renderer){let n=t.renderer;await n.init();let r=n.backend;if(!r.device)throw Error(`World.create: the renderer has no WebGPU device (WebGPU unavailable, or the WebGL fallback in use)`);let i=new l(new Float32Array(t.maxBodies*40),4);r.createStorageAttribute(i);let a=r.get(i).buffer;if(!a)throw Error(`World.create: Three.js made no GPU buffer for the bodies`);return new e(r.device,t,i,a)}if(!t.device)throw Error(`World.create: pass a renderer or a device`);return new e(t.device,t,null,void 0)}get gravity(){let{up:e,gravity:t}=this.solver.params;return[e[0]*t,e[1]*t,e[2]*t]}set gravity(e){let t=Math.hypot(e[0],e[1],e[2]),n=this.solver.params;n.gravity=-t,t>0&&(n.up=[-e[0]/t,-e[1]/t,-e[2]/t])}get dt(){return this.solver.params.dt}set dt(e){this.solver.params.dt=e}get iterations(){return this.solver.params.iterations}set iterations(e){this.solver.params.iterations=e}addBox(e){return this.add(`box`,e.size,e)}addSphere(e){let t=2*e.radius;return this.add(`sphere`,[t,t,t],e)}addHull(e){let t=e.shape??(e.points?function(e){let t=uo(e);return!t||t.vertices.length/3<=32?t:uo(function(e,t){let[n,r,i,a]=e.rotation,o=t=>{let o=[2*(r*t[2]-i*t[1]),2*(i*t[0]-n*t[2]),2*(n*t[1]-r*t[0])];return[t[0]+a*o[0]+(r*o[2]-i*o[1])+e.center[0],t[1]+a*o[1]+(i*o[0]-n*o[2])+e.center[1],t[2]+a*o[2]+(n*o[1]-r*o[0])+e.center[2]]},s=[];for(let t=0;t<e.vertices.length;t+=3)s.push(o([e.vertices[t],e.vertices[t+1],e.vertices[t+2]]));let c=0;s.forEach((t,n)=>{X(J(t,e.center))>X(J(s[c],e.center))&&(c=n)});let l=[c],u=s.map(e=>X(J(e,s[c])));for(;l.length<t;){let e=0;u.forEach((t,n)=>{t>u[e]&&(e=n)}),l.push(e),s.forEach((t,n)=>{u[n]=Math.min(u[n],X(J(t,s[e])))})}return l.flatMap(e=>s[e])}(t,32))}(e.points):null);if(!t)throw Error(`addHull: no hull (pass a shape, or points that aren't flat or all in one place)`);let n=e.rotation??[0,0,0,1],r=e.position??[0,0,0],i=uu(n,t.center),a=[r[0]+i[0],r[1]+i[1],r[2]+i[2]],o=lu(n,t.rotation);return this.add(`hull`,t.size,{...e,position:a,rotation:o},t)}get hullsEnabled(){return this.solver.hulls}add(e,t,n,r=null){let i=this.free.length?this.free.pop():this.solver.bodyCount+this.appends.length;if(i>=this.maxBodies)return null;let a=new du(this,i,e,[t[0],t[1],t[2]],n,r);for(let e of this.rewrites)e.index===i&&this.rewrites.delete(e);return this.slots[i]=a,a.written=++this.writes,a.addedAt=this.steps+1,a.reportContacts&&this.rewatches.add(a),i>=this.solver.bodyCount?this.appends.push(a):this.rewrites.add(a),this.refilters.add(a),this.liveVersion++,a}get bodies(){return this.slots.filter(e=>e!=null)}get version(){return this.liveVersion}write(e){e.alive&&(e.written=++this.writes,this.appends.includes(e)||this.rewrites.add(e))}removeBody(e){for(let t of[...this.joints,...this.pendingJoints])(t.a===e||t.b===e)&&t.remove();this.impulses.delete(e),this.forces.delete(e),this.slots[e.index]=null,this.gone[e.index]=e,this.free.push(e.index),e.reportContacts&&this.rewatches.add(e),e.state={position:[ou+2*e.index,ou,ou],rotation:[0,0,0,1],velocity:[0,0,0],angularVelocity:[0,0,0]},e.written=++this.writes,this.rewrites.add(e),this.liveVersion++}addJoint(e,t,n={}){this.checkPair(e,t,`addJoint`);let{rest:r,yieldForce:i,breakBend:a,...o}=n;if(n.type===`ball`&&(r!==void 0||i!==void 0||a!==void 0))throw Error(`addJoint: a ball joint has no angle lock to hold a turn or to bend: 'rest', 'yieldForce' and 'breakBend' are for fixed joints`);if(i!==void 0&&!(i>=0))throw Error(`addJoint: yieldForce is a force of at least 0, not ${i}`);if(a!==void 0&&(oc(a,`addJoint`),a<1/0&&!(i!==void 0&&i<1/0)))throw Error(`addJoint: breakBend limits how far a plastic joint bends: it needs a yieldForce`);let s=n.breakForce??1/0;if(!(s>=0))throw Error(`addJoint: breakForce is a force of at least 0, not ${s}`);let c=r==null?void 0:r===`current`?ac(function(e,t){return cu(lu([-e[0],-e[1],-e[2],e[3]],t))}(e.rotation,t.rotation),`addJoint: rest 'current' (from the bodies' rotations)`):ac(r,`addJoint: rest`);i!==void 0&&i<1/0&&s<1/0&&(i>=s?this.warnOnce(`never yields`,`addJoint: yieldForce (${i}) is not below breakForce (${s}), so the joint breaks before it can yield and never bends: lower yieldForce, or raise breakForce`):!n.breakOnPull&&!(a!==void 0&&a<1/0)&&this.warnOnce(`sudden jumps only`,`addJoint: breakForce (${s}) is above yieldForce (${i}), and a joint that yields is cut back to its yield every iteration: it breaks only on a sudden jump of its torque, never under a sustained overload. Add breakBend (the bend, in radians, past which it breaks) or breakOnPull (breakForce then limits its pull too, in newtons) to have a load tear it`));let l=new ed(this,e,t,{...o,restRotation:c,yieldForce:i,breakBend:a});return this.pendingJoints.push(l),l}addSpring(e,t,n){this.checkPair(e,t,`addSpring`);let r=n.anchorA??[0,0,0],i=n.anchorB??[0,0,0],a=(e,t)=>{let n=uu(e.rotation,t),r=e.position;return[r[0]+n[0],r[1]+n[1],r[2]+n[2]]},[o,s]=[a(e,r),a(t,i)],c=n.rest??Math.hypot(o[0]-s[0],o[1]-s[1],o[2]-s[2]),l=new ed(this,e,t,{anchorA:r,anchorB:i,stiffness:n.stiffness,restLength:c,spring:!0});return this.pendingJoints.push(l),l}warnOnce(e,t){this.warned.has(e)||(this.warned.add(e),console.warn(`three-avbd: ${t}`))}checkPair(e,t,n){if(!e.alive||!t.alive)throw Error(`${n}: both bodies must be in the world`);if(e.world!==this||t.world!==this)throw Error(`${n}: bodies of another world`)}onBreak(e){return this.breakListeners.add(e),()=>this.breakListeners.delete(e)}onContact(e){return this.contactListeners.add(e),()=>this.contactListeners.delete(e)}get droppedContactEvents(){return this.droppedEvents}rewatch(e){e.alive&&this.rewatches.add(e)}removeJoint(e){e.slot<0?this.pendingJoints=this.pendingJoints.filter(t=>t!==e):(this.joints.delete(e),this.solver.releaseJoints([e.slot]))}get stepCount(){return this.steps}update(e){this.owed+=Math.max(0,e),this.stepsThisUpdate=Math.max(1,Math.min(this.maxSubsteps,Math.floor(this.owed/this.dt)));let t=0;for(;this.owed>=this.dt&&t<this.maxSubsteps;)this.step(),this.owed-=this.dt,t++;return this.stepsThisUpdate=1,this.owed=Math.min(this.owed,this.dt),t}step(){this.flush(),this.push(),this.solver.step(),this.steps++,this.contactWatch&&(this.reporting.size||this.contactsLive)&&(this.contactWatch.run(this.solver.contactStorage,this.solver.manifoldCapacity,this.steps,this.dt),this.contactsLive=this.reporting.size>0),this.steps%au===0&&!this.adapting&&(this.adapting=!0,this.solver.readCounters().then(e=>this.solver.adapt(e)).finally(()=>this.adapting=!1)),this.readbackEvery>0&&this.steps%this.readbackEvery===0&&!this.reading&&this.read(this.tracked??void 0)}pushesOf(e,t){let n=t?this.forces:this.impulses,r=n.get(e);return r||n.set(e,r=dl()),r}move(e,t,n){this.appends.includes(e)||this.rewrites.has(e)?(e.state={...e.state,position:t,rotation:n},e.written=++this.writes):(e.target={position:t,rotation:cu(n)},this.moves.add(e))}refilter(e){e.alive&&this.refilters.add(e)}clearForces(e){this.forces.delete(e)}push(){if(!this.impulses.size&&!this.forces.size)return;let e=new Map;for(let[t,n]of this.impulses)e.set(t.index,n);let t=this.dt;for(let[n,r]of this.forces){let i=e.get(n.index)??dl();for(let e=0;e<3;e++)i.lin[e]+=r.lin[e]*t,i.offLin[e]+=r.offLin[e]*t,i.moment[e]+=r.moment[e]*t;e.set(n.index,i)}this.pusher.apply(e),this.impulses.clear()}flush(){if(this.appends.length){if(this.solver.addBodies(this.appends.map(e=>this.rigid(e)))!==this.appends[0].index)throw Error(`three-avbd: body slots out of step with the solver`);this.appends=[]}if(this.rewrites.size){let e=[...this.rewrites].sort((e,t)=>e.index-t.index);this.solver.rewriteBodies(e.map(e=>e.index),e.map(e=>this.rigid(e))),this.rewrites.clear()}if(this.slide(),this.rewatches.size){let e=[...this.rewatches];this.contactWatch??=new cl(this.device,this.solver.bodyBuffer,this.maxBodies,this.contactOptions.pairs,this.contactOptions.events);let t=e.map(e=>e.alive&&e.reportContacts);this.contactWatch.setWatched(e.map(e=>e.index),t),e.forEach((e,n)=>t[n]?this.reporting.add(e):this.reporting.delete(e)),this.rewatches.clear()}if(this.refilters.size){let e=[...this.refilters].filter(e=>e.alive).sort((e,t)=>e.index-t.index);this.solver.setFilters(e.map(e=>e.index),e.map(e=>e.group),e.map(e=>e.collidesWith)),this.refilters.clear()}if(this.pendingJoints.length){let e=this.pendingJoints;this.pendingJoints=[];try{let t=e.filter(e=>e.type===`spring`),n=e.filter(e=>e.type!==`spring`),r=(e,t)=>e.forEach((e,n)=>{e.slot=t[n],e.placed=++this.placements,this.joints.add(e)});n.length&&r(n,this.solver.appendJoints(n.map(e=>({a:e.a.index,b:e.b.index,rA:e.anchorA,rB:e.anchorB,angular:e.type===`ball`?0:void 0,fracture:e.breakForce,linear:e.breakOnPull,rest:e.restRotation??void 0,yield:e.yieldForce<1/0?e.yieldForce:void 0,breakBend:e.breakBend<1/0?e.breakBend:void 0})))),t.length&&r(t,this.solver.appendSprings(t.map(e=>({a:e.a.index,b:e.b.index,rA:e.anchorA,rB:e.anchorB,stiffness:e.stiffness,rest:e.rest}))))}finally{for(let t of e)t.slot<0&&t.remove()}}}slide(){let e=this.solver.bodyBuffer,t=(t,n,r)=>{let i=t.index*40;this.device.queue.writeBuffer(e,(i+32)*4,new Float32Array([n[0],n[1],n[2]])),this.device.queue.writeBuffer(e,(i+36)*4,new Float32Array([r[0],r[1],r[2]]))};for(let[e,n]of this.sliding)n>1?this.sliding.set(e,n-1):(this.sliding.delete(e),e.alive&&!this.moves.has(e)&&(t(e,[0,0,0],[0,0,0]),e.state={...e.state,velocity:[0,0,0],angularVelocity:[0,0,0]}));for(let e of this.moves){if(!e.alive||!e.target)continue;let n=this.stepsThisUpdate*this.dt,[r,i]=[e.state.position,e.state.rotation],{position:a,rotation:o}=e.target,s=[(a[0]-r[0])/n,(a[1]-r[1])/n,(a[2]-r[2])/n],c=lu(o,[-i[0],-i[1],-i[2],i[3]]);c[3]<0&&(c=[-c[0],-c[1],-c[2],-c[3]]);let l=[2*c[0]/n,2*c[1]/n,2*c[2]/n];t(e,s,l),e.state={position:a,rotation:o,velocity:s,angularVelocity:l},e.written=++this.writes,e.target=null,this.sliding.set(e,this.stepsThisUpdate)}this.moves.clear()}rigid(e){let t=!e.alive,n=e.fixed||t?0:e.density,{position:r,rotation:i,velocity:a,angularVelocity:o}=e.state,s=t?new st(this.scratch,[.1,.1,.1],0,0,r):e.shape===`sphere`?rs(this.scratch,e.size[0]/2,n,e.friction,r,a):e.hull?as(this.scratch,e.hull,n,e.friction,r,i,a):new st(this.scratch,e.size,n,e.friction,r,a);return s.positionAng.set(cu(i)),t||s.velocityAng.set(o),this.scratch.bodies.length=0,s}async raycast(e,t,n={}){return(await this.raycasts([{origin:e,direction:t,maxDistance:n.maxDistance}],n))[0]}async raycasts(e,t={}){return this.flush(),this.raycaster??=new iu(this.device),(await this.raycaster.cast(this.solver.bodyBuffer,this.solver.hullStorage,this.solver.filterStorage,this.solver.bodyCount,e,(t.ignore??[]).map(e=>e.index),t.collidesWith??0xffffffff)).map(e=>e?{body:this.slots[e.index]??null,distance:e.distance,point:e.point,normal:e.normal}:null)}read(e){if(this.reading)return this.reading;this.flush();let t=this.writes,n=this.jointsWanted||[...this.joints].some(e=>e.breakable||e.yieldForce<1/0);this.jointsWanted=!1;let r=this.placements;return this.reading=(async()=>{let[,i,a]=await Promise.all([this.readBodies(e,t),n?this.solver.readJoints():Promise.resolve(null),this.contactWatch?.read()??Promise.resolve(null)]);if(i){let e=[],t={linear:0,angular:0,broken:!1,rest:[0,0,0,1],bend:0};for(let n of this.joints)n.type===`spring`||n.placed>r||(de(i,n.slot,t),n.update(t),t.broken&&n.breakable&&e.push(n));if(e.length){for(let t of e)this.joints.delete(t),t.markBroken();this.solver.releaseJoints(e.map(e=>e.slot));for(let t of e)for(let e of this.breakListeners)e(t)}}if(a){this.droppedEvents+=a.dropped;let e=(e,t)=>{let n=this.slots[e];if(n&&n.addedAt<=t)return n;let r=this.gone[e];return r&&r.addedAt<=t?r:null};for(let t of a.events){let n=t.kind===1?t.step:t.step-1,[r,i]=[e(t.a,n),e(t.b,n)];if(!r||!i)continue;let a={type:t.kind===1?`begin`:`end`,a:r,b:i,point:t.point,normal:t.normal,impulse:t.impulse,step:t.step};for(let e of this.contactListeners)e(a)}}})().finally(()=>this.reading=null),this.reading}async readJoints(){for(;this.reading;)await this.reading;this.jointsWanted=!0,await this.read([])}track(e){this.tracked=e}async readBodies(e,t){if(!e){let e=await this.solver.readBodies();this.snapshot.set(e),this.readAt.fill(t,0,e.length/40);return}let n=[...new Set(e.filter(e=>e.alive&&e.index<this.solver.bodyCount).map(e=>e.index))].sort((e,t)=>e-t);if(!n.length)return;let r=this.device.createBuffer({size:n.length*160,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),i=this.device.createCommandEncoder({label:`read bodies`});for(let e=0;e<n.length;){let t=e+1;for(;t<n.length&&n[t]===n[t-1]+1;)t++;i.copyBufferToBuffer(this.solver.bodyBuffer,n[e]*160,r,e*160,(t-e)*160),e=t}this.device.queue.submit([i.finish()]),await r.mapAsync(GPUMapMode.READ);let a=new Float32Array(r.getMappedRange().slice(0));r.unmap(),r.destroy(),n.forEach((e,n)=>{this.snapshot.set(a.subarray(n*40,(n+1)*40),e*40),this.readAt[e]=t})}stateOf(e,t,n){if(this.readAt[e.index]>=e.written){let r=e.index*40+t;return Array.from(this.snapshot.subarray(r,r+n))}let{position:r,rotation:i,velocity:a,angularVelocity:o}=e.state;return[...t===0?r:t===4?i:t===32?a:o]}destroy(){this.pusher.destroy(),this.contactWatch?.destroy(),this.solver.destroy()}};export{td as World};