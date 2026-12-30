# Doom player / chase camera

Module: `src/player.ts`. Scene units are metres, Y is up; `position` is the world-space feet point. The source art is loaded from `assets/character/doom.glb` and uses its embedded animation tracks. If the asset fails to load, `loaded()` is false and `assetError()` explains the failure: the game does not present a replacement actor as the original.

## Controls
- WASD or arrows: move relative to camera; Shift: sprint / faster flight.
- Space: jump on the ground; F: toggle flight. Hold Space / C in flight to rise / descend.
- Right mouse drag: aim without taking over the cursor. Double-click the playfield for pointer lock; Escape releases.
- Mouse/ability input and pointer-lock release on menus are wired by the game shell. Typing, visible modal dialogs, game menu events and loss of focus clear player input. The controller exposes optional virtual move/lift/look methods for an independent touch HUD.

## Implementation
- Height 1.88 m and radius 0.34 m axis-swept envelope, independently resolved along each axis. Static map boxes and the current destruction proxies are read on each step. Players can land on standing roofs and fall when support is removed. No claim of dynamic ragdoll/debris contact.
- In-place GLB clips blend among Idle, Run, Fly and Cast through Three.js AnimationMixer; runtime code never scales wrists, bones, or limbs. Continuous velocity smoothing prevents a frame-long switch from zero to full running speed.
- The spring-follow camera sits on the right shoulder, retracts toward the character before it crosses a box, and always looks along the center reticle. `aimPoint(range)` converges on first crosshair-visible solid/ground inside range to correct close-range third-person parallax. Actual projectile, AI and damage simulation live in combat.ts.
- Play area safety bounds are ±70 m in X/Z and 38 m height. These limits should be revisited if the arena is expanded.

## Reproduction
From the project folder, on Node 24:
```
node tests/player-collision.mjs
node tests/player-browser.mjs
```
The first test checks four high-speed collision approaches, wall slide, rooftop landing/traversal, overhead clearance, falling after support removal, and world bounds. The second starts a temporary loopback Vite server, opens the isolated controller harness in Chromium and drives actual DOM events. It verifies crosshair contact, walking into a wall, strafe, jump/land, flight ascent/descent, RMB look, and menu/blur input release. It reports whether the actual GLB loaded. These are isolated controller tests, not evidence of game-wide GPU performance.

## Authored Bistro map navigation (replacement map)
The controller optionally accepts a sixth argument:
```ts
{surface: environment.collisionMesh, bounds: environment.navigationBounds,
 heading: environment.spawnHeading, getDynamicColliders: () => destruction.colliders()}
```
The collider surface must contain real authored mesh triangles in their world transforms (or a faithful authored collision-only export). It must not use solid boxes across arches or entire occupied blocks. The separate CPU Rapier kinematic capsule resolves those surfaces, including small steps and sloping roads; a 0.32m autostep and 0.27m ground snap are disabled in flight. The spawn is ray-snapped to actual nearby walkable geometry and validated for capsule clearance, failing visibly if invalid. Missing floor below the map triggers reset. The optional world bounds explicitly limit edges of the playable authored map. Nearby removable destruction objects remain separate dynamic Box3 proxies; static whole-building AABBs are not used to block player movement. A sphere sweep retracts the camera before authored surfaces, and aiming uses those surface intersections. No bone/animation scale changes.

Tests:
- `node tests/player-navigation.mjs`: deterministic triangle fixture with real doorway, 20cm stairs, wall, roof, removable collider, camera sphere sweep, aiming ray, vertical flight. Passed.
- `node tests/player-bistro-browser.mjs`: browser imports the current real environment GLB and Doom GLB via the actual loaders, drives real keyboard events and verifies navigation. Passed on the downloaded Amazon Lumberyard Bistro exterior with spawn near (0,0,8), heading .5 radians. The player's grounded height was .1516m, W walked 9.63m, D strafed 6.06m, jump reached 1.256m then landed at .1516m, flight lifted to 11.84m and traveled ~15.34m, touchdown at a different road height .1670m, and reset returned to the authored spawn. Startup camera retracts in the rear geometry then extends along the route. This test admits no generic substitute map or actor.
- The older collision and standalone player-input tests still pass; fallback is preserved only for projects with no authored collision surface.

Limitations: these checks cover tested routes and fixture stairs/walls, not every street, map interior, roof, dynamic rubble contact or real-time GPU frame rate. The full-game rendered integration test is separate. Rapier navigation is CPU even if rendering/destruction uses WebGPU.

### Moving-actor and foreground-prop camera pass
The integrated app now provides `getCameraColliders` separately from player movement. This includes visible living enemy body bounds and foreground camera props. The chase camera casts an inflated actor corridor, chooses an alternate shoulder if heavily obstructed, validates the eased pose, and uses an emergency clear side pose if an enemy enters close contact. Enemy bounds never block the player's movement. Browser regression `node tests/player-camera-browser.mjs` verified actual Doom GLB loaded, immediate camera retraction from z=4.149m to z=1.480m with a rear actor, alternate side x=±1.35m in close overlap, no camera position inside the padded actor bounds over the 90-frame cases, and recovery to normal distance. `node tests/player-camera-actors.mjs` verifies the underlying corridor logic. The final integrated spawn was moved to (2.4,.13,3.6), one of three independently tested candidates with 4.196m original authored-geometry camera clearance. The final rendered scene and AI test are separate from these controlled camera regessions.
