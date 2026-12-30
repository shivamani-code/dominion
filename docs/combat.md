# Sable Warden encounter

One original enemy, built specifically for this private prototype. The Sable Warden is an armored sentinel with a floating amber oracle ring, articulated leg and arm segments, a faceted mask, and a chest core. It is not a downloaded or professionally sculpted character.

## The encounter

The Warden begins at (4, 0, -5.5). It closes the distance, slides around simple static colliders, warns with an amber floor ring and charging light, releases an attack, and recovers. Close strikes require proximity and line of sight. A slow magical projectile tracks the player's **position at the start of the warning**, not a moving lock, so flight and sideways movement can evade it. The protagonist has 100 health. A visible emerald shell cancels incoming hits while up. Reaching zero on either side ends the encounter; reset restores both combatants, energy, and cooldowns. Map/physics reset is owned by the parent runtime.

| Ability | Input | What it does | Cooldown | Energy |
|---|---|---|---:|---:|
| Emerald bolt | left click | Fires toward the crosshair; 10 Warden damage, or localized impact affecting nearby breakable chunks. Near surfaces block shots. | 0.32 s | 4 |
| Aegis | Q | Raises a shell for 2.3 s, intercepting hostile strikes/projectiles. | 6.5 s | 16 |
| Telekinetic pulse | E | Pushes from the player, dealing 22 damage within 10 m and breaking sufficiently close structural pieces. | 4.2 s | 19 |
| Rift | R | Marks the surface or foe under the reticle. A 0.72 s charge precedes an 11 m area hit for 42 Warden damage plus large structural impulse. | 19 s | 45 |

Energy recovers at 10/s. Initial aim converges on the nearest collider or character hit by the shoulder-camera sightline. Bolts advance along swept segments, so small targets are not skipped by a slow frame. Player spells use the same destruction callback as the integration tests. Cooldown timers and attacks advance in simulation time. No extra event listeners or audio permissions are created by this module.

## Interface and limits

- src/combat.ts: createCombat(scene, player, blast, emit, getSolids?). The final callback supplies the map and remaining building-piece bounds. health, enemyHealth, and energy are on a 0–100 scale. Cooldowns are remaining seconds in bolt/shield/pulse/ultimate order.
- The state is active, victory, or defeat. The app owns input, pause and reset. For a screen-take without input, the Warden still advances and can defeat a stationary player.
- The Warden has reactive steering, not a baked navmesh; an enclosed courtyard or complex obstacle maze can trap it. Its actor hurt volumes are simple spheres. Static line-of-sight uses axis-aligned collision proxies, not every decorative balcony or moving piece of rubble. Burst attacks are area attacks, not validated structural engineering.
- Test: node --test tests/combat.test.mjs. Ten deterministic tests pass including actual Rapier-backed destruction on the exchange and restoration, ray occlusion, shield, aimed ranged attack, camera convergence, ability cooldowns, victory and defeat. Standalone strict TypeScript compile passes.
- No physical RTX frame-rate or rendered visual judgment is implied by these tests. Use the integrated real-browser playtest for that.
- Isolated browser evidence: tests/combat-visual.mjs runs the Three.js Warden lab and captures [neutral](evidence/combat/warden-neutral.png) and [sweep warning](evidence/combat/warden-sweep-windup.png). The browser check also exercises shield absorption. These are isolated scene captures, not a full match or a hardware benchmark.

## Downloaded enemy alternative (default for browser)

- Source: https://github.com/godotengine/tps-demo/tree/master/player/model, character by Juan Linietsky and Fernando Miguel Calabró (2018), CC BY 3.0: https://github.com/godotengine/tps-demo/blob/master/LICENSE.md. Original Substance Painter material contribution acknowledged there. Author-provided GLB, source textures, and license downloaded from their official repo, stored under docs/evidence/combat/candidate; no third-party audio, game scripts or other assets imported.
- Prepared local asset: public/assets/enemy/sable-mech.glb (14,124,840 bytes). Original deforming meshes/145 joint rig, seven genuine source clips, original PBR albedo, normals, ORM and emissive masks, recolored gunmetal/amber, trimmed animation binary and removed a separate cannon detail. Full original attribution in public/assets/enemy/LICENSE.md and embedded in GLB metadata. Reproducible with node tests/prepare-enemy.mjs.
- Browser enemy is the downloaded mech by default (not a realistic humanoid knight; actual sci-fi robot with intentionally simplified head proportions). No separate visible gun attachment. The source charge animation opens the fantasy mechanical forearm, used for magic telegraph; there is **not** an authored sword/punch animation or distinct melee contact choreography. Death still uses a flinch and root collapse. No extra character mesh geometry was generated.
- createCombat accepts optional sixth Vector3 enemySpawn and seventh boolean useImportedEnemy (browser true, Node false). Combat returns enemyReady: Promise<boolean> and enemyLoaded(): boolean. If import fails, the legacy mesh stays hidden, the simulation remains inactive, and the console reports the failure. Legacy procedural articulation is retained for explicit debug/test only.
- Test: node tests/combat-visual.mjs. Verified six visible skinned mesh draw groups with the 145-joint source rig, load and real animation evaluation, two shield events and health=100, zero page errors. Browser captures: [neutral](evidence/combat/mech-neutral.png) and [windup](evidence/combat/mech-sweep-windup.png). Visual inspection checked both arms and hands remain connected, actual source PBR maps render. This isolated test does not certify complete animation quality inside the imported map or performance on RTX 3050.

### Camera obstruction and encounter spacing

- combat.getCameraColliders() provides a conservative yaw-aware current enemy body AABB exclusively for camera collision; empty during loading, on death, and on dispose. It does not obstruct player navigation or shots.
- Warden pursues to ~2.7m rather than standing directly inside the chase camera, preserves 3.1m melee range and rejects movement deeper than 1.85m separation. If a player forces overlap, the actor backs away even during attack windup, provided terrain allows.
- Two dedicated regression tests cover camera bounds disappearing on victory/dispose and minimum approach spacing plus forced-overlap retreat. All 12 combat tests pass; integrated camera verification is separate.
