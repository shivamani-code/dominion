import fs from 'node:fs'
import {createRequire} from 'node:module'
const {jpegjs}=createRequire(import.meta.url)('playwright-core/lib/utilsBundle')
const name=process.argv[2],load=(d,k)=>JSON.parse(fs.readFileSync(name+'/'+d+'/'+k+'.json','utf8'))
const shot=(d,k)=>jpegjs.decode(fs.readFileSync(name+'/'+d+'/'+k+'.jpg'))
const b=load('baseline','run'),a=load('after','run')
const results={}
for(const k of ['spawn','run','cross','rise','flight','hover','reset']){
 const before=shot('baseline',k),after=shot('after',k)
 if(before.width!==after.width||before.height!==after.height)throw Error('mismatched viewport')
 const n=before.width*before.height
 let total=0,changed=0
 for(let i=0;i<n;i++){
  let max=0
  for(let j=4*i;j<4*i+3;j++){
   const delta=Math.abs(before.data[j]-after.data[j])
   total+=delta
   max=Math.max(max,delta)
  }
  if(max>16)changed++
 }
 const dist=p=>Math.hypot(...a.states[k][p].map((v,i)=>v-b.states[k][p][i]))
 results[k]={cameraMetres:+dist('cameraPosition').toFixed(4),heroMetres:+dist('position').toFixed(4),meanRGB:+(total/n/3).toFixed(2),within16Percent:+(100-100*changed/n).toFixed(2)}
}
console.table(results)
fs.writeFileSync(name+'/appearance.json',JSON.stringify(results,null,2))
