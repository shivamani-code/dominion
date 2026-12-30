// Summarize tracked visual displacement independently of frame speed.
import fs from 'node:fs'
const folder=process.argv[2],summary={}
const round=n=>+n.toFixed(4)
function analyze(rows){
 const travel=[],fov=[],zoom=[],roll=[]
 const arm=row=>row.eye.map((x,i)=>x-row.feet[i])
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1],b=rows[i],d=arm(a)
  travel.push(Math.hypot(...arm(b).map((x,j)=>x-d[j])))
  fov.push(Math.abs(a.fov-b.fov));zoom.push(Math.abs(a.zoom-b.zoom));roll.push(Math.abs(a.roll-b.roll))
 }
 const peak=Math.max(...travel),frame=travel.indexOf(peak)+1
 return {frames:rows.length,minAimDot:round(Math.min(...rows.map(r=>r.aim))),height:round(Math.max(...rows.map(r=>r.feet[1]))),
  peak:round(peak),frame,p95:round(travel.toSorted((a,b)=>a-b)[Math.ceil(travel.length*.95)-1]),
  over1m:travel.filter(v=>v>1).length,peakFov:round(Math.max(...fov)),peakZoom:round(Math.max(...zoom)),peakRoll:round(Math.max(...roll))}
}
for(const dir of ['after','corridors/after','approach/after']){
 const result=summary[dir]={}
 for(const segment of ['street','flight','combat','breakage','debris','tracking']){
  const path=folder+'/'+dir+'/'+segment+'-frames.json'
  if(fs.existsSync(path))result[segment]=analyze(JSON.parse(fs.readFileSync(path)))
 }
}
console.log(summary)
fs.writeFileSync(folder+'/camera.json',JSON.stringify(summary,null,2))
