export default async function run({page,report,held,choose,aimAt,dragLook,until,first,check,snap,stamp,wait,perf,gpu,leftBegin,leftEnd}){
  report.profiles={};
  async function observe(label) {
    await page.evaluate(name=>window.__doomFrameProbe.start(name,156,31),label);
    await page.waitForFunction(()=>!window.__doomFrameProbe.status().active,null,{timeout:30000});
    const trace=await page.evaluate(()=>window.__doomFrameProbe.read());
    await page.evaluate(name=>window.__doomDrawCensus.request(name),label);
    await page.waitForFunction(()=>window.__doomDrawCensus.status().done);
    const census=await page.evaluate(()=>window.__doomDrawCensus.read());
    report.profiles[label]={trace,census};
    await gpu(label);await stamp(label);
    check(label,trace.rows.length>=156&&census.exactCountCoverage);
  }
  await wait(750);await observe('idle');
  await aimAt([24,3,-28]);await choose(1);await leftBegin();await wait(950);
  await observe('cast');await leftEnd();await wait(525);
  await tapFlight();
  async function tapFlight(){await page.keyboard.press('f');await held(['Space'],1360);await wait(425);await aimAt([-35,1,-12]);await observe('flight')}
}
