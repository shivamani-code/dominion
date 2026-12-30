import fs from 'node:fs'
const folder=process.argv[2]
const load=(d,k)=>JSON.parse(fs.readFileSync(folder+'/'+d+'/'+k+'.json','utf8'))
const mean=a=>a.reduce((t,v)=>t+v,0)/a.length
const round=v=>+v.toFixed(3)
const sum=(a,k)=>a.reduce((s,f)=>s+f[k],0)
const compare={}
for(let d of ['baseline','after']){
 const run=load(d,'run'),samples=[]
 const summary=compare[d]={startup:run.startup,route:{}}
 function stats(rows){
  const times=rows.map(f=>f.delta).sort((a,b)=>a-b)
  // The profiler accumulates Three's four cumulative render counters.
  // Main + (main + 1) + (main + 2) + (main + 3), with two triangles
  // per screen quad. Correct for this when reporting final frame totals.
  const calls=(mean(rows.map(f=>f.calls))+6)/4
  const triangles=(mean(rows.map(f=>f.triangles))+12)/4
  return {n:times.length,ms:round(mean(times)),fps:round(1000/mean(times)),p95:round(times[Math.ceil(.95*times.length)-1]),max:round(times.at(-1)),long:times.filter(t=>t>34).length,gpu:round(mean(rows.map(f=>f.gpu).filter(Number.isFinite))),cpu:round(sum(rows,'cpu')/times.length),draws:Math.round(calls),Mtris:round(triangles/1e6)}
 }
 for(let k of ['street','run','cross','rise','flight','hover']){
  const rows=load(d,k+'-frames').slice(1)
  samples.push(...rows)
  summary.route[k]=stats(rows)
 }
 summary.all=stats(samples)
 const s=load(d,'street')
 if(s.film.additionalPasses!==3||s.film.failed)throw Error('Film configuration mismatch')
 summary.sameLook=[s.film.profile,s.film.quality,s.film.time,s.film.targets,s.feel.mode,s.lighting.shadowMap,s.pixelRatio]
 summary.textures=[s.gpuInfoMemory,load(d,'hover').gpuInfoMemory]
 summary.memory=Object.fromEntries(Object.entries(run.memory).filter(([k])=>['initial','street','hover'].includes(k)))
 summary.errorCount=run.errors.length
}
fs.writeFileSync(folder+'/comparison.json',JSON.stringify(compare,null,2))
for(const k of ['baseline','after']){const o=compare[k];console.log(k,o.startup.ready,o.sameLook);console.table({...o.route,all:o.all})}

