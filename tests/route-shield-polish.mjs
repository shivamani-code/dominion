// Shield-only visual/behavior regression. Read-only diagnostics, normal combat,
// no synthetic impact injection or page/renderer mutations by this route.
export default async function run({report,tap,choose,aimAt,dragLook,until,check,snap,stamp,reset,wait,beginCapture,endCapture,perf,leftBegin,leftEnd}){
 const v=s=>s.worldVFX?.barrierVisual;
 const rival=[9,1.25,-14],away=[-8,1,-1];
 await reset();await aimAt(rival);await choose(2);
 await perf('idle-uncaptured',90);
 await leftBegin();await until(s=>v(s)?.alpha>.97,1500);
 const held=await stamp('shield-held');await perf('shield-held-uncaptured',90);
 check('heldHexAndEmbers',held.sandbox.active&&held.worldVFX.barrier&&v(held).cellCount>6&&v(held).particles>0&&v(held).particles<=58);
 await dragLook(215,0);const turned=await stamp('shield-turned');
 const alignment=held.forward.reduce((sum,c,i)=>sum+c*turned.forward[i],0);
 check('turnWhileHeld',alignment<.98&&turned.sandbox.active&&v(turned).alpha>.95&&v(turned).particles>0);
 await leftEnd();const faded=await until(s=>!s.worldVFX?.barrier&&v(s)?.particles===0,1600);await stamp('shield-released');
 check('releaseClearsShellAndParticles',!faded.sandbox.active&&!faded.worldVFX.barrier&&v(faded).alpha<.01&&v(faded).particles===0);
 await reset();await aimAt(rival);await tap('x');await choose(2);await beginCapture('shield-front');
 await leftBegin();await wait(300);
 const negative=await snap();
 const guarded=await until(s=>s.sandbox.barrierBlocks>0&&v(s)?.impacts>0,5100);
 await stamp('shield-impact');await wait(420);await leftEnd();await wait(580);await endCapture();
 check('frontActuallyIntercepts',guarded.sandbox.barrierBlocks>0&&guarded.combat.health===100&&guarded.sandbox.storedEnergy===0);
 check('contactEmitsExtraParticles',v(negative).impacts===0&&v(guarded).impacts>=1&&v(guarded).particles>58&&v(guarded).particles<=105);
 await reset();await aimAt(away);await tap('x');await choose(2);await leftBegin();
 const rear=await until(s=>s.combat.health<100,4800);await stamp('shield-rear-control');await leftEnd();
 check('rearActuallyPenetrates',rear.combat.health<100&&rear.sandbox.barrierBlocks===0&&v(rear).impacts===0);
 const cleaned=await reset();check('resetClearsParticles',!cleaned.worldVFX.barrier&&v(cleaned).particles===0&&v(cleaned).impacts===0);
 report.shieldEvidence={held:v(held),turned:v(turned),turnDot:alignment,hit:v(guarded),rear:v(rear),recovery:v(faded),frontHealth:guarded.combat.health,rearHealth:rear.combat.health};
}
