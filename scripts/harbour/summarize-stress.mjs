// node scripts/harbour/summarize-stress.mjs <evidence folder>
import fs from 'node:fs'
const folder=process.argv[2],results={}
const round=n=>+n.toFixed(2),mean=a=>a.reduce((s,n)=>s+n,0)/a.length
const keys=['street','flight','combat','breakage','debris']
function summarize(rows){
 const intervals=rows.map(x=>x.delta).sort((a,b)=>b-a)
 const worst=intervals.slice(0,Math.ceil(intervals.length*.01))
 return {n:rows.length,ms:round(mean(intervals)),fps:round(1000/mean(intervals)),low:round(1000/mean(worst)),max:round(intervals[0]),over:intervals.filter(x=>x>16.67).length,miss:intervals.filter(x=>x>25).length,spikes:intervals.filter(x=>x>50.01).length,
 cpu:round(mean(rows.map(x=>x.cpu))),gpu:round(mean(rows.map(x=>x.gpu).filter(Number.isFinite))),tris:round(mean(rows.map(x=>(x.triangles+12)/4))/1e6),calls:Math.round(mean(rows.map(x=>(x.calls+6)/4)))}
}
for(const version of ['baseline','after']){
 const source=version==='baseline'&&process.argv[3]?process.argv[3]:folder+'/'+version
 const read=k=>JSON.parse(fs.readFileSync(source+'/'+k+'.json','utf8')),run=read('run')
 const data=results[version]={},all=[]
 for(const k of keys){
  const f=read(k+'-frames').slice(1)
  const s=read(k)
  if(s.film.failed||s.film.additionalPasses!==3||s.film.targets[0]!==1920||s.quality!=='medium'||s.film.time!=='day')throw Error('Render path changed')
  all.push(...f)
  data[k]={...summarize(f),released:s.destruction.destroyed,culled:s.townRender.occluded,casts:s.sandbox.castsByPower.join(''),warm:s.destructionAudio.preparedSamples}
 }
 data.all=summarize(all)
 console.log(version,'ready',run.startup.ready,'errors',run.errors.length)
 for(const [k,q] of Object.entries(data))console.log(k,[q.n,q.fps,q.low,q.max,q.over,q.miss,q.spikes,q.cpu,q.gpu,q.tris,q.calls,q.released,q.culled,q.warm].join(' '))
}
fs.writeFileSync(folder+'/comparison.json',JSON.stringify(results,null,2))
