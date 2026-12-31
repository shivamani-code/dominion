# DOMINION — The Iron Covenant

## Latest Harbour development build

Install Git LFS before cloning. With Node.js 24, run these commands from the project root.

```powershell
git lfs pull
npm ci
npm run dev -- --port 5220
```

Open [Harbour Free Roam](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance) and select Free Roam. The packaged preview below preserves the earlier Iron Covenant release.

### Vercel deployment

Use the Vite preset, project root, `npm run build` and output directory `dist`. The site root opens Harbour. The production build uses lossless copies in `scripts/deploy` so it also works when the host checks out Git LFS pointers. The build splits both Town10 manifests at geometry boundaries and verifies the environment hashes. Run `node --test tests/deployed-assets.test.mjs` after building to verify the output.

When intentionally replacing a source environment, update the expected SHA-256 in `scripts/deploy/environments.mjs` and run `node scripts/deploy/environments.mjs --pack` with Git LFS files downloaded. Commit the updated archives alongside the source change.

## Current play / preview (selected release, 27 Dec 2026)

**Always use [http://127.0.0.1:5210/?patrol=1](http://127.0.0.1:5210/?patrol=1) for the current playable game.** Do not use ports 5197 or 5198 for normal play: those are older development/production-preview paths and can show the Sentinel four-power prototype.

Start the selected packaged release using either:
- Double-click `Play-Iron-Covenant.cmd` (also used by `Start-Dominion-Play.cmd`).
- From this project directory, run `npm run preview`, then open the exact link above.

The chosen, verified release is `artifacts/Patrol-20261227T043858673Z-48d09ce16486` (HTTP response header `X-Dominion-Release` must match). It is the better-performing tested candidate. The newer 5211 traffic experiment is deliberately not the selected release. This launch does not rebuild or overwrite dist. See [RELEASE.md](docs/qa-town10-world/iron-focus-lane-check-control/RELEASE.md) for current controls, test results and evidence.

The current campaign uses Start Battle / Free Roam, four districts, 84 assigned enemies and eleven power controls. Developer-only Vite mode remains `npm run dev` (5197) and historical dist preview remains `npm run preview:legacy` (5198).

---

## Historical prototype notes (25 Dec; not current play instructions)
# DOMINION — private browser combat/destruction prototype

A local fantasy combat sandbox, inspired by Small Magic's browser interaction and destruction approach. The current recommended city is the **authored CARLA Town10HD V6** map, with the user's actual downloaded Victor von Doom GLB, daylight HDR lighting, original PBR materials, expanded source-authored collision/navigation, and detachable props and source-facade pieces. The older Town10 V5 and authored Amazon Lumberyard Bistro exterior are preserved. This is a private reference study, not an official or commercially licensed Marvel game.

## Run
Node.js 24 is installed on the target laptop. From this directory:
```powershell
npm install
npm run dev
```
Recommended local development: [Town10HD V6 Medium](http://127.0.0.1:5197/?map=town10&quality=medium&physics=cpu). Double-click Start-Dominion.cmd to restart the dev server when it is not already running. To produce a production build: `npm run build`; then use `npm run preview:legacy` and [production preview](http://127.0.0.1:5198/?map=town10&quality=medium&physics=cpu).

- [Low](http://127.0.0.1:5197/?map=town10&quality=low&physics=cpu) for multitasking; [High](http://127.0.0.1:5197/?map=town10&quality=high&physics=cpu) optional. Medium is recommended at 1920×1080 on the tested RTX 3050 laptop.
- Preserved [Town10 V5](http://127.0.0.1:5197/?map=town10&townVersion=5&quality=low&physics=cpu) and [legacy Bistro](http://127.0.0.1:5197/?map=bistro&quality=low&physics=cpu). The no-query URL also retains the original Bistro behavior.
- The recommended URL uses actual RTX WebGPU rendering and verified Rapier CPU destruction. Do not confuse GPU rendering with GPU physics.

Current V6 QA: [actual browser report](docs/qa-town10-quality/final-v6-low/report.json), [CPU navigation report](docs/qa-town10-quality/actual-v6-traversal-geometry.json), and [evidence/budget notes](docs/qa-town10-quality/README.md). No full structural building collapse claimed.

## Controls
WASD / arrows move; Shift sprint; Space jump; right mouse drag or double-click to lock cursor; F toggle flight; Space ascend; C descend. LMB bolt, Q shield, E pulse, R ultimate. H field manual/settings; T restart; M mute/unmute synthesized non-musical sound effects.

## Asset pipeline (legacy Bistro notes retained below; V6 details in QA docs)
- Map: full authored Bistro exterior from NVIDIA ORCA, Amazon Lumberyard, CC BY 4.0. Blender imports source FBX, rebuilds original PBR texture channel assignments and exports a compressed GLB; preserved architectural layout. Runtime optimization uses static material batches; source props selected individually for destruction. See environment notes/credits.
- Hero: original user-provided 131-joint GLB preserved; actual rig used for 4 prototype animations. See docs/character/VICTOR.md.
- Enemy: imported licensed humanoid mech with actual source rig/PBR maps, adapted for magical combat; no firearm object.
- Rendering: Three.js WebGPU, fallback WebGL2; independently validated GPU rigid body solver three-avbd, fallback Rapier WASM. Player navigation uses real authored triangle collision with Rapier kinematic character controller.
- Destruction: selected original map assets physically detach and fall. Selected source architectural element fractures from its original triangles/UVs/material. The rest of the building shells are static, not claimed as complete structural city destruction.
- Local gameplay: movement, flight, 4 fantasy powers, enemy health and AI, defeat/reset, source-prop destruction. Desktop-first, not AAA shipping quality; no multiplayer, no public hosting.
- Older rejected custom city assets are retained in archive/rejected-custom-city, not served by current build.

Full asset attribution: public/assets/CREDITS.txt. Forced fallback test route: http://127.0.0.1:5197/?render=webgl&physics=cpu&mute=1.

## Earlier validated Bistro revision (Dec 25; retained legacy evidence)
- Production preview: http://127.0.0.1:5198/ (run `npm run preview:legacy` after stopping any existing legacy preview). Source development: port 5197.
- Final integrated browser test in docs/qa-realistic/final/realistic-playtest.json: 19/19 checks passed. Both actual character assets loaded, movement/flight, bolt/shield/pulse/ultimate, enemy damage, user-triggered source-object release, reset and UI. No JS errors.
- Actual RTX 3050 browser identified an NVIDIA Ampere WebGPU adapter, and the distinct destruction backend was three-avbd WebGPU. On final recorded 1280x720 test, mean browser animation callback rates 67.4 idle / 61.2 after combat (recording included), not independent GPU-completion or presentation measurements. Earlier direct imported prop/awning CPU fallback separately verified.
- Full production files ~131.4 MB. Whole-building collapse, terrain deformation, additional environments/enemies and mobile touch mode not implemented. Some minor foreground objects and street decal speckle remain. Do not call the game AAA-ready.

