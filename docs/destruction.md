# Meridian Exchange: destruction milestone

**What the player gets.** A four-storey landmark with a readable, local response: a hit breaks bays around the contact and unsupported bays above it; their frames, stone trim, signage and windows travel with them. Detached sections collide, rotate, pile up and stay on the map until reset. This is real rigid-body motion, not a scripted animation or particle disappearance.

**What is actually simulated.** The landmark is centred at `(0,0,-18)` with a 13.2 × 9.4 m facade grid. It contains 56 wall bays, 16 floor quadrants and one mechanical crown (73 sections). A shared box mesh, subdivided material instance batches, procedural material textures and two lettered panels form the visible building. No third-party map, copyrighted architectural design, downloaded texture or character file was used for this part.

## Physics path

- On a secure origin (localhost or HTTPS), `createDestruction` requests a physical WebGPU adapter and an independent GPU device, imports **three-avbd 0.3.0**, advances a test box six fixed steps, reads it back and checks for gravity and validation errors. Only a successful calculation earns the `three-avbd 0.3 / WebGPU` backend label.
- Maintainer repository / MIT licence: [sbobyn/three-avbd](https://github.com/sbobyn/three-avbd). Pinned API: [0.3.0 package](https://www.npmjs.com/package/three-avbd/v/0.3.0). Boot → `World.create` → `addBox` → `setFixed(false)` + `set` → `update` → selective `read`. The active map bodies, ground and debris contacts are simulated in the GPU solver. Only the poses and motion flags needed by rendering and the HUD are read back.
- If hardware/validation is unavailable, [Rapier](https://rapier.rs/) WASM simulates the same section budget. Append `?physics=cpu` to force this path. Do not infer the physics engine from the renderer label: WebGL drawing + real WebGPU compute is possible.
- Both paths use 1/60 s fixed physics steps with bounded catch-up. Intact bodies are fixed. An impact reduces hit points (area-weighted distance to section AABB); zero health releases the body. A small game-authored support graph propagates unsupported upper bays and floor quadrants. The outward nudge on a directly struck bay makes the breach visible. Gravity, ground and mutual rigid collisions take over thereafter.
- The player/raycast uses `colliders()`: intact AABBs disappear immediately on release. **Loose rubble can collide with other physics bodies but is not a walkable player collider.** No live remeshing, arbitrary cutting, vehicle interaction, inter-building damage propagation, dust or city-wide collapse is claimed. This is an arcade damage model, not engineering analysis.
- `getStats().pieces` is the fixed section budget; `destroyed` means detached (not deleted); `active` reflects moving detached bodies. Runtime does not allocate new physics bodies per strike, and `reset` returns all sections to their original exact transforms. `dispose` releases all module-owned materials, geometry and physics resources.

## Reproduce on this laptop

```powershell
cd "$env:USERPROFILE\Documents\ChatGPT\Doom Sandbox"
node tests/destruction-smoke.mjs
```

The fixture opens its own local port 5217 and closes its browser/server when complete. Optional arguments: `auto`, `cpu`. Set `DEBRIS_BROWSER` to another Chromium executable to test a different installed browser. This is a module-level desktop test; see project-wide QA for a playable run and frame timings.

Evidence: `tests/evidence/destruction/auto.json`, `cpu.json`, `auto-before.png`, `auto-after.png`, `cpu-before.png`, `cpu-after.png`. These are **rendered browser screenshots**, not renders of a concept or offline animation. The fixture uses consistent isolated lighting and camera, not the final game HUD. On the RTX 3050 Laptop (4 GiB), Chrome 159.0.8154.113 reported a non-fallback NVIDIA Ampere WebGPU adapter. Both engines passed: 73 initial colliders, zero released by a miss, 10 released on the fixture's local spell, 63 intact afterward, measurable instance motion, exact rest-matrix reset, 10 released when repeated, and 73/73 detachable under a full test pulse. CPU and GPU ragdoll trajectories need not match. The delivered metrics **do not establish a target FPS, phone support or a map-wide destruction benchmark**.

