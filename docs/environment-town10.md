# Town10HD browser map - opt-in evaluation
Default Bistro remains unchanged. Explicit test URL: http://127.0.0.1:5197/?map=town10
Runtime asset: public/assets/environment-town10/town10-v5.gltf (external BIN and 456 referenced texture files, ~142 MB).
Original CC BY 4.0 source and materials: see public/assets/environment-town10/CREDITS.txt and NOTICE.md. V5 conversion, exact original placement and source-screen evidence are in evaluation/carla-town10.

## Navigation and adapter
- Existing environment entry point only routes to Town10 if query map=town10 is present. No main game rewrite.
- Source raw Y-up road centre (22.5,0,26.967) is translated to origin, view +X. Enemy spawn (8,0,.05); original road mesh at y=0.
- Keep GPU-instanced original props/vegetation; extract up to 42 nearest real detachable source groups or individual source instances by original transform (V5 selected 21). Compact original instance matrices to prevent duplication.
- Preserve exact authored road/curb meshes. Selected source architectural triangles are area-filtered to <=480k collision triangles; no whole-building AABB blocks player movement. Initial playable safety bounds ±94m and flight ceiling ~144m. Far skyline remains original rendering, not a guarantee of explorable roof/interior collision. Dynamic debris-only static proxy AABBs are separate.
- Batch nearby unique non-instanced source meshes by material and 32m tile, keep source instancing, hide distant small/foliage groups. This reduces submission count but does not constitute measured FPS.

## Verified V5 geometry-navigation test
`TOWN10_NAV_ONLY=1` mode deliberately skips only town texture decoding to conserve RAM while native UE compiles. Uses real V5 glTF geometry, authentic source transform placements, actual Rapier navigation and actual Doom character GLB; does NOT render screenshots. In PowerShell:
```powershell
$env:TOWN10_NAV_ONLY='1'
$env:TOWN10_TEST_PORT='5197'
node tests/player-town10-browser.mjs
```
Result: docs/qa-town10-player/navigation-only-report.json. Passed; 30,432 combined source placements, 13.69M source placed triangles, 476,382 collision triangles (100,120 source ground plus 376,262 filtered source architecture), 21 detachable source objects, 418 render batches, estimated 1,912 merged draw submissions. Geometry map startup 4.89s; nav+actual character GLB 1.78s (texture decoding intentionally disabled). Walk 9.74m, D strafe 4.84m, jump y=1.13m and land y=.022m, flight y=11.90m / x=12.66m and correct touchdown. No page errors. A favicon 404 is unrelated to map/character asset loading.

For textured map lab remove TOWN10_NAV_ONLY; the lab directly loads original source files and renders screenshots with regular WebGL. For game-wide QA use explicit ?map=town10 launch and existing main integration. Source textured render proof is evaluation/carla-town10/actual-v5-street.jpg, actual-v5-overview.jpg and browser-v5-proof.json; geometry-only controller report is distinct. No claim of actual desktop FPS, whole-map destruction, all interiors/rooftops navigable, or completed production game.

The optional startup `?quality=low` is supported before the first frame (default quality unchanged). Full integrated QA: `node tests/qa-town10-integrated.mjs` opens 1280×720 Edge, real map/character/renderer, samples wall-clock rendered animation intervals and exercises user controls + an explicitly diagnostic blast against a source prop. It refuses to start with less than 2.5GB free physical RAM and closes only its own browser if RAM remains critically low. Native Unreal shader compilation is a separate concurrent load; wait until RAM recovers before testing to avoid freezing the laptop.

## Full actual textured integrated QA (V5)
Passed all 12 QA checks at `?map=town10&quality=low&physics=cpu&mute=1`. See docs/qa-town10-integrated/report.json and 8 genuine browser screenshots. The actual browser selected NVIDIA Ampere WebGPU adapter (non-fallback); game graphics WebGPU; destruction Rapier WASM **CPU** (explicit test parameter, not GPU destruction). 720p Low: 90 wall-clock rAF frame intervals, average 52.35 FPS, p50 16.7 ms, p95 25.1 ms while background UE shader compilation/SSD load was present. Startup 10.86 s, free memory low-water 1.735 GB; no page errors. This is a short sampled run, not a target-hardware performance guarantee. Verified player move x10.24m, flight y10.26m, RMB look, shield cooldown, pulse damaged enemy (100→78), source prop diagnostic blast released 1 actual source object (21 available), reset safe. Bolt input attempted; its short cooldown elapsed before screenshot, so no independent bolt-hit claim. No whole-building collapse or untested map interiors claimed.

Screenshot 01-spawn predates a heading correction (avatar faced camera because initial/reset yaw used an incorrect sign). Screenshots 02-walk and 03-flight show correct rear view. Corrected initial/reset/cast transform to match actual view heading; `node tests/player-heading.mjs` verifies seven yaw directions including Town10 and Bistro; TypeScript, existing collision and actor-camera tests still pass. No repeat textured launch was forced while the user's Chrome opened and available RAM dropped below 2.5 GB.
