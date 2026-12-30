// Read the renderer's existing bindings after an ordinary draw. No compile,
// pixel readback, texture download, scene edit or query during timed frames.
export function materialReport(){
 const scene=window.profileScene,r=window.profileRenderer
 const records=[],seen=new Set()
 function describe(t){
  if(!t?.isTexture)return
  const p=r.properties.get(t),image=t.image
  return [image?.width??0,image?.height??0,image?.depth??1,t.anisotropy,!!p.__webglTexture]
 }
 scene.traverseVisible(o=>{
  if(!o.isMesh)return
  for(const m of Array.isArray(o.material)?o.material:[o.material]){
   if(seen.has(m))continue
   seen.add(m)
   const p=r.properties.get(m)
   if(!p.currentProgram)continue
   const entry={name:m.name,mesh:o.name,program:p.currentProgram.id,rough:m.roughness,metal:m.metalness,maps:{}}
   for(const k of ['map','normalMap','aoMap','roughnessMap','metalnessMap','emissiveMap','lightMap'])if(m[k])entry.maps[k]=describe(m[k])
   for(const [name,u] of Object.entries(p.uniforms??{}))if(/^(ih|u[A-Z])/.test(name)&&u.value?.isTexture)entry.maps[name]=describe(u.value)
   entry.extra=Object.keys(p.uniforms??{}).filter(k=>k.startsWith('ih'))
   records.push(entry)
  }
 })
 return {environment:describe(scene.environment),intensity:scene.environmentIntensity,visible:seen.size,records}
}
