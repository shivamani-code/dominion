# Harbour repair, 30 December 2026

Development source for the [daytime Harbour scene](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance). The packaged release is separate. This pass did not start a server or run the game.

## Source checkpoints

- Before the repair, [iron-harbour-before-repair-20261230T0431](../../archive/iron-harbour-before-repair-20261230T0431/).
- After the repair, [iron-harbour-repair-20261230T0451](../../archive/iron-harbour-repair-20261230T0451/).

Each folder contains a complete copy of the development source, Harbour notes and selected configuration files. Both depend on the existing assets. Compare individual files against the earlier copy to undo a change selectively and keep later work. Neither copy contains user saves.

## Green cape and presentation

The earlier cloth fragment shader declared `area` twice in the same scope when the fabric relief and weave were combined. ANGLE rejected the assembled cloth program with `'area' : redefinition`. The matching metal program linked. The cloth now uses a distinct surface footprint and fades thread relief at small screen sizes. This addresses a confirmed render failure that could suppress the entire green sheet.

The supplied hood and cape meshes have valid weighted joint indices and normalized skin weights. Both source materials are opaque and two-sided. Runtime cloth retains those settings, with no duplicate mesh. The original skin, actions, cape chains and flight springs remain in place. The rear shoulder correction is local to the runtime copy and retains authored normals away from the join. The extra fabric movement uses body heading, bounded displacement and fixed-step elapsed time. The layer clears transient motion on discontinuities.

## Energy Absorption

1. Select **4** and hold the left mouse button while facing hostile projectile fire. A confirmed frontal interception adds up to 22 reserve, capped at 65. Holding alone adds nothing.
2. Alternatively, use **9** to siphon an eligible hostile machine. Watch the shared reserve and select **4** when ready.
3. Aim and release the left mouse button while holding **4**, or tap the button if energy is already stored. A successful launch spends the reserve. A miss after launch still costs the reserve. An invalid launch keeps it.

Freecast bypasses the ordinary energy fee. Resource mode still charges five energy at the start, then 3.5 per second for up to seven seconds. When interception ends, its catching effect stops. Stored power can still be released. The patrol HUD distinguishes reserve, cooldown, insufficient energy, a closed guard, invalid aim, shot launch, contact and a miss. Contact includes terrain and does not by itself confirm a hostile was damaged.

The redirect traces the reticle and launches from the held left gauntlet. The first shot segment includes nearby cover. Redirect impacts on walls and ground now use the existing local area query with its visibility rules, as direct city impacts already did. Individual shot IDs keep overlapping releases separate. No new energy overlays were added.

## Movement and local effects

- The chase camera eases its reach and height offset, waits for stable clearance before returning to the normal shoulder, and tries short alternate corridors near the hood. Full-motion cast focus uses optical zoom from the collision-checked camera position in Harbour.
- Flight facing blends along a wrapped arc. The performance layer eases the last grounded compression into liftoff and filters local neck and head rotations. A supported horizontal dash no longer automatically triggers a touchdown clip. Rear-facing casts soften arm rotation while the torso catches up.
- Existing character and street materials keep the cinematic environment. Curbs and sidewalks pick up the same nearby action lights. Vehicle glass and paint damage follow the dominant face of each panel with less distant shimmer. Loose glass responds to existing pressure fronts within the current particle caps. No changes to physical debris, structural rules, global grade or skyline.
- The existing `&harbourPresentation=0` switch compares cosmetic layers only. It does not undo the shader repair, camera, control feedback or power fixes.

## Verification boundary

TypeScript was checked with `tsc -p tsconfig.json --noEmit`. Isolated source checks assembled Three.js shader chunks and linked 25 representative program variants through ANGLE, including cloth, plate, atlas, retained materials, asphalt, paving, markings, lobby glass, vehicle panels and impact transfers. The earlier cloth compile failure was reproduced from the before copy. These checks do not exercise game input, live uniform bindings, WebGL driver variations, performance or rendered frames.

No build, gameplay tests, previews or visual comparisons were run. In particular, actual coverage of the cape in motion, contact and damage outcomes in both resource settings, and camera clearance in tight spaces remain unverified.
