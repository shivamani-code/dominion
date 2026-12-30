# Imported Bistro destruction adapter

The imported-map route does **not** add Meridian Exchange or any generated replacement building. It uses named nodes in the licensed, downloaded Amazon Lumberyard Bistro exterior, the same original source geometry and materials delivered by the map pipeline. The old destruction prototype remains isolated in `src/destruction.ts`.

## API

```ts
createImportedDestruction(scene, {
  objects: [sourceTable, sourceChair, sourceVespa],
  fracture: [{ mesh: authoredAwning, cellSize: .65, maxCells: 18 }],
  staticColliders: nearbyStaticBoxes,
  groundY: 0, maxDynamic: 128
})
```

The contract matches the original game subsystem: `blast`, `update`, `reset`, `colliders`, `getStats`, `dispose`. No UI changes are necessary. Source selections must be non-overlapping. For a curated list, `selectImportedObjects` filters by source names, world-space bounds, size, range and maximum count. The environment is responsible for excluding movable source objects from its fixed player colliders to avoid invisible walls.

### Rigid motion

Authored node material references, geometry and local TRS are untouched. The adapter records original parents, sibling indices, matrices and world transforms. At release, the authored node moves into a rigid-body wrapper centred at its actual world-space bound with position and rotation driven by three-avbd WebGPU or Rapier WASM. All original meshes are retained; no cube is shown to the player. Proxies are axis-aligned collision volumes in their initial pose and then rotate with their body. This is approximate collision, not triangle-mesh simulation. Static authored obstacle proxies and ground provide rigid collisions. Restore reinserts original nodes and original matrix modes; no GLB reload is required.

### Bounded source-geometry fracture

Optional fracture is explicit, never applied indiscriminately to the map buildings. A static selected mesh can be partitioned by three-dimensional cells. Actual triangles are clipped at cell boundaries while retaining/interpolating attributes (e.g. UVs, normals, tangents, colors) and preserving material indices. The original remains visible until the first fragment releases; then only that mesh is substituted with its own original-surface fragments. No AI concepts, generic meshes or particles are substituted. Original surfaces are not solid-cut/capped, so this is a brittle arcade surface-fracture approximation. It doesn't support skinned, instanced or morph-target geometry and doesn't model building structural integrity, fabric tension, masonry interiors, or engineering stresses. It is appropriate for authored awnings, panels and architectural attachments, not a whole merged exterior shell.

### Recheck

The test fixture uses a private port and real Chrome browser; it does not replace the imported map. For purely synthetic tests run:

```powershell
node tests/imported-destruction-smoke.mjs auto
node tests/imported-destruction-smoke.mjs cpu
```

For genuine downloaded source geometry:
```powershell
$env:DEBRIS_ASSET='/assets/environment-bistro/bistro-exterior.glb'
$env:DEBRIS_NEAR='0,0,-1'
node tests/imported-destruction-smoke.mjs auto
node tests/imported-destruction-smoke.mjs cpu
```

Evidence paths: `tests/evidence/imported-destruction/bistro` and `fixture`. Actual source verification checks named nodes and original material identities, motion, release counts, miss, parent/sibling/world-matrix restoration, repeat, and full detachment. The module independently validates GPU gravity+readback on startup before enabling the WebGPU physics backend, while `?physics=cpu` forces Rapier. This is a limited local physics test, not a measured full-game frame budget. See project-wide QA for rendering backend and playability.


## Verified on the actual source asset

Chrome 159 on the laptop's non-fallback NVIDIA Ampere WebGPU adapter loaded the 62.9 MB source-derived Bistro GLB with local Draco decoding. The test selected 44 original props and one `Bistro_Research_Exterior_Paris_BistroAwning_02B6_4125` source mesh partitioned into 13 fragments (57 bodies total). Its 13 pieces preserved the original material reference and UV attribute. A prop test detached the original scooter; a separate awning test detached 13 source fragments, with 8 still moving at 2.25 seconds of simulated time. Reset restored the source awning visibility, original parent indices and original local/world matrices of the props. Repeat hit and full-release checks also passed. `bistro/auto-panel-in-motion.png` is a genuine in-browser frame during that awning fracture. The whole-masonry building shell remains intact; complete structural destruction was not implemented.
