import * as T from 'three';
import {DOOM_BRACER_SOURCE as source} from './doom-bracer-source.ts';

/** Source-backed reinforcement, not a second skinned arm. Front is the actual
 * user model's connected forearm armor exterior (871 original triangles and
 * unchanged UVs); the 6mm backing/rim closes the detachable solid. It is
 * mounted 14mm above the original shell, leaving the untouched skinned armor
 * underneath when it detaches. No source material/geometry/rig is mutated. */
export function createSourceBracerVisual(root:T.Object3D,plate:T.Group){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(source.positions,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(source.normals,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(source.uv,2));
  g.setIndex(source.indices);g.computeBoundingBox();g.computeBoundingSphere();
  let original:T.MeshStandardMaterial|undefined;
  root.traverse(o=>{
    const m=o as T.Mesh;
    if(!m.isMesh||m.name!==source.mesh)return;
    const materials=Array.isArray(m.material)?m.material:[m.material];
    original=materials.find(a=>a.name===source.material&&(a as T.MeshStandardMaterial).isMeshStandardMaterial) as T.MeshStandardMaterial|undefined;
  });
  const material=original?.clone()??new T.MeshStandardMaterial({color:0x859188,metalness:.24,roughness:.52});
  material.name='User Doom / derived outer forearm reinforcement';
  const mesh=new T.Mesh(g,material);mesh.name='Doom actual source armor reinforcement';mesh.castShadow=true;mesh.receiveShadow=true;
  plate.add(mesh);
  // A trim following the exact extracted plate boundary. Normally dark;
  // illuminated only while the real plate is moving, not a floating rune.
  const seamG=new T.BufferGeometry();seamG.setAttribute('position',new T.Float32BufferAttribute(source.seams,3));
  const seamMaterial=new T.LineBasicMaterial({color:0x72ff99,transparent:true,opacity:0,depthWrite:false,toneMapped:false});
  const seams=new T.LineSegments(seamG,seamMaterial);seams.name='Original armor edge circuit';seams.visible=false;plate.add(seams);
  let intensity=0;
  const energize=(level:number)=>{
    intensity=T.MathUtils.clamp(level,0,1);
    seamMaterial.opacity=intensity*.86;seams.visible=intensity>.025;
    // Preserve the authored PBR texture and reflectivity. Only the short
    // recharge seam has added emissive presentation.
  };
  return {energize,stats:()=>({sourceBacked:true,sourceMaterialMatched:!!original,sourceMaterial:source.material,
    sourceMesh:source.mesh,sourceTriangles:source.sourceTriangles,finishedTriangles:source.indices.length/3,
    sharedTexture:!!original?.map&&material.map===original.map,thickness:source.thickness,offset:source.outwardOffset,
    seamSegments:source.seams.length/6,intensity}),
    dispose(){mesh.removeFromParent();seams.removeFromParent();g.dispose();seamG.dispose();material.dispose();seamMaterial.dispose()}};
}
