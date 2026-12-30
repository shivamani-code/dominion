# Dominion / original Town10 power sandbox (opt-in sandbox=1)

**Preview**: `?map=town10&quality=medium&physics=cpu&feel=1&sandbox=1`. Existing V6 and the single-assembly feel prototype remain selectable without sandbox=1. Sandbox spawn [6, 0.03, −16] facing north (−Z, heading0), validated by the actual Rapier character support query; the nearest authored north bus stop is directly ahead.

## Authentic destruction scope

Seven original source assemblies, with their exact source placement matrices, original material references and original triangle partitions:
- 3 timber pergolas, 84 original authored islands.
- 3 complete bus shelters, 51 logical original parts (actual metal frame posts, rails, canopy, panels, benches and window surfaces across distinct original material primitives).
- 1 **local 10m ×24m, seven-module parking facade bay**, 28 genuine jamb/slab/rail assemblies across two original materials and all original 35,560 source triangles. This is the exterior module bay, not the entire garage or procedural substitute.

Total 163 connected source parts / 304 actual game support dependency edges / 41,506 original connected source triangles. Plus 70 standalone authentic props and 84 existing independently removable architecture/fracture pieces = 317 source candidates. No paid assets, new city buildings, or generated replacement meshes; all source assets still use original CARLA textures.

The source manifest evidence lives under `evaluation/carla-town10/`: `district-small-structures.json`, `district-parking-facade-bay.json`, `district-prop-candidates.json`. Source grouping data compiled into `src/town10-district.ts`, `src/town10-parking.ts`, and verified by exact index partition checks in `src/authored-assembly.ts`.

## Physics systems

- Directional hits choose the closest actual source assembly island rather than radially deleting unrelated connected members. AOE attacks can damage multiple objects; stress persists until reset or repair.
- Every real support failure uses the physical bearing-contact displacement between original and current support transforms (>0.14m) and insufficient remaining authored supports. Secondary lost-support releases start at zero launch speed; real gravity/contact physics determines the collapse. Initial source joinery overlap is filtered only during physical separation of detached assembly islands. Collision is re-enabled after actual displacement/rotation clearance. 
- Actual Rapier solver contact impulses can break another impacted eligible original member, producing impact-driven chain reactions; no timer/scripted rubble animation or pretend explosion is used.
- Grasp pull and its release/repel use actual bounded solver velocity impulses. Strength is acceleration in m/s² (cap32), dt cap .125s, radius cap18m; prop and support stress accumulates while held. Field applies to at most 22 candidates/tick, max3 newly released parts per application. Same original body IDs persist through attraction, repulsion, re-hit and reconstruction. Aimed charged attacks can ray-hit the existing loose solver OBBs. 
- Actual oriented debris collision is synchronized into the player's Rapier query world using stable source body IDs. Compact eligible actual debris proxies follow their solver position and rotation; open railing shells, glass, signage and other broad envelopes are excluded from player navigation to avoid false invisible walls. Original structural navigation remains independently exact triangle collision. 
- Nearby **reconstruction**, not time rewind: source props or entire original fracture/connected assemblies are restored atomically to original matrices/visibility and exact original collision surfaces. Reject unsafe local repair if the restored original volume intersects the player's capsule or unrelated loose body; T remains global exact reset.
- Candidate cap320, concurrently moving cap80, max32 new direct burst releases. Settled pieces become fixed at their solver poses and free active slots. Physical debris colliders are fitted OBB approximations, not true concave or engineering stress-analysis objects. Support graph is explicit game logic, not solver-native breakable welds. Installed MIT three-avbd exposes breakable weld APIs and real contact events; GPU branch supports shared operations, but the validated sandbox uses Rapier CPU physics.

## Actual source CPU evidence

`node --max-old-space-size=1200 tests/town10-sandbox-actual.mjs` uses the full genuine V6 GLTF transforms/triangles, removes only texture references in test memory (no asset change), and runs actual Rapier bodies. **20/20 checks passed**, report `docs/qa-town10-sandbox/actual-source-cpu.json`.

- Stable idle, original source islands/triangle partition, 317 candidate budget.
- Actual bus-shelter node2797: two independently aimed ground posts, real rails/brace/roof cascade; source canopy falls 2.748m. Scoped repair restores the whole actual shelter/source slot.
- Actual parking left-entry jamb, one directed hit: real deck/rails/slabs lose bearing; secondary actual solver impact breaks lower concrete base, opposite jamb then loses its support, original top-floor bay member falls 23.593m, 342 solver contact events. The discrete original bay collapses, not the entire parking garage.
- Same original source trash can: pull moves distance-to-field from 1.7m to 0.513m; repel displaces it 1.335m; actual loose OBB ray/character debris proxy exists; scoped reconstruction restores original body/source slot and position.
- Exact full reset returns all 274 independently removable source colliders, original source transforms and all damage/force counters to idle. Combined source navigation triangle count 454,072 within 480,000 budget.
- CPU resource guard passed; no texture decode, GPU rendering, gameplay key input or screen capture in this report. Independent rendered browser QA and captured real user-input evidence are separate; do not describe CPU-only geometry proof as gameplay footage.

The previous 2 focused destruction regression tests and strict TypeScript check remain passing. The prior V6 production preview is not replaced by this document.

## Scoped reconstruction corrective pass (after rendered QA)

The original native browser test reached 27/28 checks; scoped whole-parking repair correctly refused an overlap but did not explain it. Root-authorized CPU follow-up replaces sequential box-only rejection with a **plan-before-commit local transaction**:

- Prioritize the damaged connected original source frontage under/near the aim. Calculate actual rotated solver-body OBB overlap, rather than translating an axis-aligned home envelope.
- Include complete interfering source groups only when their original destinations are coherent with the local target/radius. Traverse bounded dependencies (maximum 8 groups, 80 loose bodies, 120 members), check every returning source member against the player capsule and external loose bodies, then restore the entire accepted plan. Never restore distant independent sources or claim success for an unrelated prop when the selected structure remains blocked.
- Repair refuses atomically with an explicit HUD reason if a returning source overlaps the player, distant rubble overlaps the destination, the bounded transaction would be excessive, or no damaged source is targeted. Repeated failed attempts show feedback again. Aim misses do not invoke reconstruction. Full T reset remains available.

`node --max-old-space-size=1200 tests/town10-sandbox-repair-cpu.mjs` — **7/7 actual-source CPU checks**. Replays recorded north Raze and parking right-jamb Rupture parameters from `repair-followup-720/report.json`, followed by the same exact safe repair aim/feet: all **28 parking source pieces and two necessary local overlapping source pieces** restored across three groups; all five distant damaged north shelter bodies preserved. All original parking source slots/transforms restored, exact collider count consistent, unsafe player position refuses with zero mutation, no-target and full reset verified. Evidence: `docs/qa-town10-sandbox/repair-transaction-source-cpu.json`.

Final targeted sandbox/destruction tests: **12/12**, strict TypeScript passed; sandbox dev URL and both new runtime modules returned HTTP 200. No production build or additional GPU/browser validation was launched because the laptop GPU was already occupied. This correction is actual-source CPU verified on the recorded scenario, but is not a second rendered 28/28 claim.
